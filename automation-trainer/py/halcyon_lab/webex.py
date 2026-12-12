"""Mock of part of the Webex REST API (https://webexapis.com/v1).

Follows the public documentation for Bearer-token authentication, list
responses wrapped as {"items": [...]}, and the rooms, messages, memberships,
people/me and webhooks resources. Error texts are the trainer's own wording.
"""
from __future__ import annotations

import base64
from urllib.parse import urlsplit

from .http import Response, json_response, segments, bearer
from .world import KEYS, _iso

RESOURCES = {"messages", "memberships", "rooms", "attachmentActions", "meetings", "all"}
EVENTS = {"created", "updated", "deleted", "started", "ended", "joined", "left", "all"}


def err(status, message):
    tid = "HF_" + base64.b16encode(message[:8].encode()).decode()[:12]
    return json_response(status, {"message": message, "errors": [{"description": message}], "trackingId": tid})


def _id(kind, n):
    return base64.b64encode(f"ciscospark://us/{kind}/hf-{n:04d}".encode()).decode().rstrip("=")


def handle(state, req):
    w = state["webex"]
    seg = segments(req.path, "/v1")
    if seg is None:
        return err(404, "Use the v1 API: https://webexapis.com/v1/...")
    if bearer(req) != KEYS["WEBEX_TOKEN"]:
        return err(401, "The request requires a valid access token set in the Authorization request header.")
    m = req.method
    now = _iso(state["clock"])

    def body():
        try:
            b = req.json()
        except ValueError:
            return None
        return b if isinstance(b, dict) else None

    if seg == ["people", "me"] and m == "GET":
        return json_response(200, w["me"])

    if seg[:1] == ["rooms"]:
        if len(seg) == 1 and m == "GET":
            rows = w["rooms"]
            if req.q("type"):
                rows = [r for r in rows if r["type"] == req.q("type")]
            mx = int(req.q("max", "100"))
            return json_response(200, {"items": rows[:mx]})
        if len(seg) == 1 and m == "POST":
            b = body()
            if not b or not str(b.get("title", "")).strip():
                return err(400, "title is required")
            room = {"id": _id("ROOM", len(w["rooms"]) + 1), "title": b["title"], "type": "group", "isLocked": False,
                    "lastActivity": now, "creatorId": w["me"]["id"], "created": now}
            w["rooms"].append(room)
            return json_response(200, room)
        if len(seg) == 2 and m == "GET":
            room = next((r for r in w["rooms"] if r["id"] == seg[1]), None)
            return json_response(200, room) if room else err(404, "The requested resource could not be found.")

    if seg[:1] == ["messages"]:
        if len(seg) == 1 and m == "GET":
            rid = req.q("roomId")
            if not rid:
                return err(400, "roomId is required")
            rows = [x for x in reversed(w["messages"]) if x["roomId"] == rid]
            return json_response(200, {"items": rows[: int(req.q("max", "50"))]})
        if len(seg) == 1 and m == "POST":
            b = body()
            if b is None:
                return err(400, "The request body must be JSON")
            if not (b.get("roomId") or b.get("toPersonEmail")):
                return err(400, "Either roomId or toPersonEmail is required")
            if not (b.get("text") or b.get("markdown")):
                return err(400, "Either text or markdown is required")
            room = next((r for r in w["rooms"] if r["id"] == b.get("roomId")), None)
            if b.get("roomId") and not room:
                return err(404, "Could not find a room with the provided roomId")
            if room and room["isLocked"]:
                return err(403, "This space is moderated (locked): only moderators can post here")
            msg = {"id": _id("MESSAGE", len(w["messages"]) + 1), "roomId": b.get("roomId") or _id("ROOM", 900),
                   "roomType": "group" if room else "direct", "text": b.get("text") or _plain(b.get("markdown", "")),
                   "personId": w["me"]["id"], "personEmail": w["me"]["emails"][0], "created": now}
            if b.get("markdown"):
                msg["markdown"] = b["markdown"]
            if b.get("toPersonEmail"):
                msg["toPersonEmail"] = b["toPersonEmail"]
            w["messages"].append(msg)
            if room:
                room["lastActivity"] = now
            return json_response(200, msg)
        if len(seg) == 2 and m == "DELETE":
            msg = next((x for x in w["messages"] if x["id"] == seg[1]), None)
            if not msg:
                return err(404, "The requested resource could not be found.")
            w["messages"].remove(msg)
            return Response(204)

    if seg == ["memberships"] and m == "POST":
        b = body()
        if not b or not b.get("roomId") or not (b.get("personEmail") or b.get("personId")):
            return err(400, "roomId and personEmail (or personId) are required")
        if not any(r["id"] == b["roomId"] for r in w["rooms"]):
            return err(404, "Could not find a room with the provided roomId")
        mem = {"id": _id("MEMBERSHIP", len(w["memberships"]) + 1), "roomId": b["roomId"], "personEmail": b.get("personEmail"),
               "isModerator": bool(b.get("isModerator", False)), "created": now}
        w["memberships"].append(mem)
        return json_response(200, mem)

    if seg[:1] == ["webhooks"]:
        if len(seg) == 1 and m == "GET":
            return json_response(200, {"items": w["webhooks"]})
        if len(seg) == 1 and m == "POST":
            b = body()
            if not b:
                return err(400, "The request body must be JSON")
            missing = [k for k in ("name", "targetUrl", "resource", "event") if not b.get(k)]
            if missing:
                return err(400, "Missing required field(s): " + ", ".join(missing))
            if urlsplit(b["targetUrl"]).scheme not in ("http", "https"):
                return err(400, "targetUrl must be an http(s) URL that Webex can reach")
            if b["resource"] not in RESOURCES:
                return err(400, f"Unknown resource {b['resource']!r}")
            if b["event"] not in EVENTS:
                return err(400, f"Unknown event {b['event']!r}")
            hook = {"id": _id("WEBHOOK", len(w["webhooks"]) + 1), "name": b["name"], "targetUrl": b["targetUrl"],
                    "resource": b["resource"], "event": b["event"], "status": "active", "created": now}
            if b.get("filter"):
                hook["filter"] = b["filter"]
            if b.get("secret"):
                hook["secret"] = b["secret"]
            w["webhooks"].append(hook)
            return json_response(200, hook)
        if len(seg) == 2 and m == "DELETE":
            hook = next((x for x in w["webhooks"] if x["id"] == seg[1]), None)
            if not hook:
                return err(404, "The requested resource could not be found.")
            w["webhooks"].remove(hook)
            return Response(204)
    return err(404, f"{m} {req.path} is not an operation of this lab's Webex mock")


def _plain(md):
    for ch in "*_`#>":
        md = md.replace(ch, "")
    return md.strip()
