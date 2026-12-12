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
    if req.method != "GET":
        return err(405, "This lab's Catalyst Center mock is read-only")
    devs = w["devices"]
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
