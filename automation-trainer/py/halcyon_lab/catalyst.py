"""Mock of part of the Cisco Catalyst Center (formerly DNA Center) Intent API.

Follows the public documentation: POST /dna/system/api/v1/auth/token with
HTTP Basic authentication returns {"Token": ...}; every other call sends that
token in the X-Auth-Token header (valid for one hour); Intent API answers
are wrapped as {"response": ..., "version": "1.0"}. Error texts are the
trainer's own wording.
"""
from __future__ import annotations

import hashlib

from .http import json_response, segments, basic
from .world import KEYS


def err(status, message):
    return json_response(status, {"response": {"errorCode": f"HF{status}", "message": message}, "version": "1.0"})


def handle(state, req):
    w = state["catalyst"]
    if req.path.rstrip("/") == "/dna/system/api/v1/auth/token":
        if req.method != "POST":
            return json_response(405, {"error": "Use POST to request a token"}, {"Allow": "POST"})
        creds = basic(req)
        if not creds:
            return json_response(401, {"error": "Authentication required: send the username and password with HTTP Basic authentication"})
        if creds != (KEYS["CATC_USERNAME"], KEYS["CATC_PASSWORD"]):
            return json_response(401, {"error": "Authentication has failed. Please provide valid credentials."})
        n = len(w["tokens"]) + 1
        token = "eyJhbGciOiJIUzI1NiJ9." + hashlib.sha256(f"catc-token-{n}".encode()).hexdigest()[:48]
        w["tokens"][token] = state["clock"] + 3600
        return json_response(200, {"Token": token})

    seg = segments(req.path, "/dna/intent/api/v1")
    if seg is None:
        return err(404, f"{req.path} is not an operation of this lab's Catalyst Center mock")
    token = req.headers.get("x-auth-token")
    if not token:
        return err(401, "Missing X-Auth-Token header: request a token from /dna/system/api/v1/auth/token first")
    exp = w["tokens"].get(token)
    if exp is None:
        return err(401, "Invalid X-Auth-Token")
    if state["clock"] >= exp:
        return err(401, "The token has expired: request a new one")
    from .world import _iso
    devs = w["devices"]
    if seg == ["network-device", "sync"]:
        if req.method != "PUT":
            return err(405, f"{req.method} is not allowed on /network-device/sync; use PUT", )
        try:
            ids = req.json()
        except ValueError:
            return err(400, "The request body must be a JSON array of device IDs")
        if not isinstance(ids, list) or not ids or not all(isinstance(x, str) for x in ids):
            return err(400, "Send a non-empty JSON array of device ID strings")
        known = {d["id"] for d in devs}
        unknown = [x for x in ids if x not in known]
        if unknown:
            return err(404, f"Unknown network device ID(s): {', '.join(unknown[:3])}")
        n = w.get("next_task", 1)
        w["next_task"] = n + 1
        tid = hashlib.sha1(f"catc-task-{n}".encode()).hexdigest()[:16]
        w.setdefault("tasks", {})[tid] = {
            "id": tid,
            "deviceIds": list(ids),
            "createdAt": state["clock"],
            "startTime": int(state["clock"] * 1000),
            "applied": False,
        }
        url = f"/dna/intent/api/v1/task/{tid}"
        return json_response(202, {"response": {"taskId": tid, "url": url}, "version": "1.0"})
    if len(seg) == 2 and seg[0] == "task":
        if req.method != "GET":
            return err(405, f"{req.method} is not allowed on /task/{seg[1]}; use GET")
        task = w.get("tasks", {}).get(seg[1])
        if not task:
            return err(404, f"No task with id {seg[1]}")
        age = state["clock"] - task["createdAt"]
        if age < 4:
            return json_response(200, {
                "response": {
                    "id": task["id"],
                    "startTime": task["startTime"],
                    "isError": False,
                    "progress": "Inventory resync in progress",
                },
                "version": "1.0",
            })
        if not task["applied"]:
            task["applied"] = True
            stamp = _iso(state["clock"])[:19].replace("T", " ")
            target = set(task["deviceIds"])
            for d in devs:
                if d["id"] in target:
                    d["lastUpdated"] = stamp
        return json_response(200, {
            "response": {
                "id": task["id"],
                "startTime": task["startTime"],
                "endTime": int((task["createdAt"] + 4) * 1000),
                "isError": False,
                "progress": f"Device resync succeeded for {len(task['deviceIds'])} device(s)",
            },
            "version": "1.0",
        })
    if req.method != "GET":
        return err(405, f"{req.method} is not allowed on {req.path}")
    if seg == ["network-device"]:
        rows = devs
        for field in ("hostname", "managementIpAddress", "family", "role", "reachabilityStatus", "platformId", "softwareVersion"):
            want = req.q_list(field)
            if want:
                rows = [d for d in rows if d.get(field) in want]
        try:
            offset = int(req.q("offset", "1"))
            limit = int(req.q("limit", "500"))
        except ValueError:
            return err(400, "offset and limit must be integers")
        if offset < 1 or not 1 <= limit <= 500:
            return err(400, "offset starts at 1 and limit must be from 1 to 500")
        return json_response(200, {"response": rows[offset - 1: offset - 1 + limit], "version": "1.0"})
    if seg == ["network-device", "count"]:
        return json_response(200, {"response": len(devs), "version": "1.0"})
    if len(seg) == 2 and seg[0] == "network-device":
        dev = next((d for d in devs if d["id"] == seg[1]), None)
        if not dev:
            return err(404, f"No network device with id {seg[1]}")
        return json_response(200, {"response": dev, "version": "1.0"})
    return err(404, f"{req.path} is not an operation of this lab's Catalyst Center mock")
