"""Halcyon Freight's own inventory API (fictional): https://api.halcyon-freight.example/api/v2

Used to practise HTTP itself: API-key authentication with read-only and
read-write keys, 201 + Location, 400/403/405/409/415 errors, and an
asynchronous export job (202 Accepted + Location, then polling).
"""
from __future__ import annotations

import csv
import io
import re

from .http import Response, json_response, segments
from .world import KEYS

BASE = "https://api.halcyon-freight.example/api/v2"


def err(status, code, message, headers=None, **extra):
    body = {"error": code, "message": message}
    body.update(extra)
    return json_response(status, body, headers)


def handle(state, req):
    w = state["internal"]
    seg = segments(req.path, "/api/v2")
    if seg is None:
        return err(404, "not_found", "This API lives under /api/v2")
    key = req.headers.get("x-api-key")
    if not key:
        return err(401, "missing_api_key", "Send your key in the X-API-Key header")
    if key not in (KEYS["HALCYON_API_KEY"], KEYS["HALCYON_READONLY_KEY"]):
        return err(401, "invalid_api_key", "The API key is not valid")
    m = req.method
    writes = m in ("POST", "PUT", "PATCH", "DELETE")
    if writes and key == KEYS["HALCYON_READONLY_KEY"]:
        return err(403, "forbidden", "This key is read-only: it can GET but not change anything")

    def body():
        if req.content_type != "application/json":
            return None, err(415, "unsupported_media_type",
                             f"Send the body as JSON with Content-Type: application/json (got {req.content_type or 'no Content-Type'})")
        try:
            b = req.json()
        except ValueError:
            return None, err(400, "invalid_json", "The body is not valid JSON")
        if not isinstance(b, dict):
            return None, err(400, "invalid_json", "The body must be a JSON object")
        return b, None

    if seg == ["sites"]:
        if m == "GET":
            rows = w["sites"]
            if req.q("status"):
                rows = [s for s in rows if s["status"] == req.q("status")]
            return json_response(200, {"items": rows, "count": len(rows)})
        if m == "POST":
            b, e = body()
            if e:
                return e
            problem = _validate_site(b, partial=False)
            if problem:
                return err(400, "validation_failed", problem[1], field=problem[0])
            if any(s["code"] == b["code"] for s in w["sites"]):
                return err(409, "conflict", f"Site {b['code']} already exists", location=f"{BASE}/sites/{b['code']}")
            site = {"code": b["code"], "name": b["name"], "city": b["city"], "country": b["country"], "status": b.get("status", "planned")}
            w["sites"].append(site)
            return json_response(201, site, {"Location": f"{BASE}/sites/{site['code']}"})
        return err(405, "method_not_allowed", f"{m} is not allowed on /sites", {"Allow": "GET, POST"})

    if len(seg) == 2 and seg[0] == "sites":
        site = next((s for s in w["sites"] if s["code"] == seg[1]), None)
        if not site:
            return err(404, "not_found", f"No site with code {seg[1]}")
        if m == "GET":
            return json_response(200, site)
        if m == "PATCH":
            b, e = body()
            if e:
                return e
            problem = _validate_site(b, partial=True)
            if problem:
                return err(400, "validation_failed", problem[1], field=problem[0])
            if "code" in b and b["code"] != site["code"]:
                return err(400, "validation_failed", "The site code cannot be changed", field="code")
            site.update(b)
            return json_response(200, site)
        if m == "DELETE":
            w["sites"].remove(site)
            return Response(204)
        return err(405, "method_not_allowed", f"{m} is not allowed on a site", {"Allow": "GET, PATCH, DELETE"})

    if seg == ["exports"] and m == "POST":
        b, e = body()
        if e:
            return e
        if b.get("type") not in ("devices", "sites"):
            return err(400, "validation_failed", "type must be 'devices' or 'sites'", field="type")
        jid = f"job-{w['next_job']:04d}"
        w["next_job"] += 1
        w["jobs"][jid] = {"jobId": jid, "type": b["type"], "createdAt": state["clock"], "polls": 0, "lastPollClock": None, "fastPolls": 0}
        return json_response(202, {"jobId": jid, "status": "queued"}, {"Location": f"{BASE}/jobs/{jid}", "Retry-After": "2"})

    if len(seg) == 2 and seg[0] == "jobs" and m == "GET":
        job = w["jobs"].get(seg[1])
        if not job:
            return err(404, "not_found", f"No job {seg[1]}")
        job["polls"] += 1
        if job["lastPollClock"] == state["clock"]:
            job["fastPolls"] += 1
        else:
            job["fastPolls"] = 0
        job["lastPollClock"] = state["clock"]
        if job["fastPolls"] >= 5:
            return err(429, "too_many_requests", "Polling too fast: wait for Retry-After seconds between polls", {"Retry-After": "2"})
        age = state["clock"] - job["createdAt"]
        status = "queued" if age < 1 else "running" if age < 5 else "succeeded"
        out = {"jobId": job["jobId"], "status": status}
        if status == "succeeded":
            out["resultUrl"] = f"{BASE}/exports/{job['jobId']}/result"
            return json_response(200, out)
        return json_response(200, out, {"Retry-After": "2"})

    if len(seg) == 3 and seg[0] == "exports" and seg[2] == "result" and m == "GET":
        job = w["jobs"].get(seg[1])
        if not job:
            return err(404, "not_found", f"No export {seg[1]}")
        if state["clock"] - job["createdAt"] < 5:
            return err(409, "not_ready", "The export is still running: poll the job until it succeeds")
        buf = io.StringIO()
        if job["type"] == "devices":
            wr = csv.writer(buf, lineterminator="\n")
            wr.writerow(["serial", "name", "model", "network", "status"])
            nets = {n["id"]: n["name"] for n in state["meraki"]["networks"]}
            st = {s["serial"]: s["status"] for s in state["meraki"]["statuses"]}
            for d in sorted(state["meraki"]["devices"], key=lambda d: d["name"]):
                wr.writerow([d["serial"], d["name"], d["model"], nets[d["networkId"]], st[d["serial"]]])
        else:
            wr = csv.writer(buf, lineterminator="\n")
            wr.writerow(["code", "name", "city", "country", "status"])
            for s in w["sites"]:
                wr.writerow([s["code"], s["name"], s["city"], s["country"], s["status"]])
        return Response(200, buf.getvalue(), {"Content-Type": "text/csv; charset=utf-8"})

    return err(404, "not_found", f"{m} {req.path} is not an operation of the Halcyon inventory API")


def _validate_site(b, partial):
    rules = {
        "code": (lambda v: isinstance(v, str) and re.fullmatch(r"[A-Z]{3}", v), "code must be three capital letters, like MXP"),
        "name": (lambda v: isinstance(v, str) and v.strip(), "name must be a non-empty string"),
        "city": (lambda v: isinstance(v, str) and v.strip(), "city must be a non-empty string"),
        "country": (lambda v: isinstance(v, str) and re.fullmatch(r"[A-Z]{2}", v), "country must be a two-letter ISO code, like IT"),
        "status": (lambda v: v in ("planned", "active", "closed"), "status must be planned, active or closed"),
    }
    for k in b:
        if k not in rules:
            return k, f"unknown field {k!r}"
    for k, (ok, msg) in rules.items():
        if k in b:
            if not ok(b[k]):
                return k, msg
        elif not partial and k != "status":
            return k, f"{k} is required"
    return None
