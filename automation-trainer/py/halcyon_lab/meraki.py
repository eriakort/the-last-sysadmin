"""Mock of a small part of the Cisco Meraki Dashboard API v1 (https://api.meraki.com/api/v1).

Follows the public documentation for: Bearer authentication (the older
X-Cisco-Meraki-API-Key header is accepted too), RFC 5988 Link-header
pagination with perPage/startingAfter/endingBefore, 429 with Retry-After, and
the JSON shapes of the operations below. Error message texts are the
trainer's own wording.
"""
from __future__ import annotations

import ipaddress
from urllib.parse import urlencode

from .http import Response, json_response, segments, bearer
from .world import KEYS

BASE = "https://api.meraki.com/api/v1"
SENTINEL = "zzzzzzzzzzzz"


def errors(status, *msgs, headers=None):
    return json_response(status, {"errors": list(msgs)}, headers)


def _int(req, name, default, lo, hi):
    raw = req.q(name)
    if raw is None or raw == "":
        return default, None
    try:
        v = int(float(raw))
    except ValueError:
        return None, errors(400, f"'{name}' must be an integer")
    if v < lo or v > hi:
        return None, errors(400, f"'{name}' must be between {lo} and {hi}")
    return v, None


def paginate(req, items, key, default_per_page, max_per_page):
    """Return (page, link_header) or (None, error_response)."""
    per_page, err = _int(req, "perPage", default_per_page, 3, max_per_page)
    if err:
        return None, err
    items = sorted(items, key=lambda x: x[key])
    after, before = req.q("startingAfter"), req.q("endingBefore")
    if after is not None:
        rest = [x for x in items if x[key] > after]
        page = rest[:per_page]
    elif before is not None:
        rest = [x for x in items if x[key] < before]
        page = rest[-per_page:]
    else:
        page = items[:per_page]
    keep = {k: v for k, v in req.query.items() if k not in ("perPage", "startingAfter", "endingBefore")}

    def url(**extra):
        q = [(k, x) for k, vals in keep.items() for x in vals]
        q.append(("perPage", per_page))
        q += list(extra.items())
        return f"<{BASE}{req.path[len('/api/v1'):]}?{urlencode(q)}>"

    links = [url(startingAfter="0") + "; rel=first"]
    if page and page[0] is not items[0]:
        links.append(url(endingBefore=page[0][key]) + "; rel=prev")
    if page and page[-1] is not items[-1]:
        links.append(url(startingAfter=page[-1][key]) + "; rel=next")
    links.append(url(endingBefore=SENTINEL) + "; rel=last")
    return page, ", ".join(links)


def _throttle(state, req):
    """Scenario 'meraki.throttle': {"match": "/devices/statuses", "first": 1, "retryAfter": 2}."""
    t = state["scenario"].get("meraki.throttle")
    if not t or t.get("match", "") not in req.path:
        return None
    m = state.setdefault("meraki_throttle", {"served": 0, "until": None, "early": 0})
    if m["until"] is not None and state["clock"] < m["until"]:
        m["early"] += 1
        wait = max(1, int(round(m["until"] - state["clock"])))
        return errors(429, "API rate limit exceeded for organization", headers={"Retry-After": str(wait)})
    if m["served"] < t.get("first", 1):
        m["served"] += 1
        m["until"] = state["clock"] + t.get("retryAfter", 2)
        return errors(429, "API rate limit exceeded for organization", headers={"Retry-After": str(t.get("retryAfter", 2))})
    return None


def handle(state, req):
    w = state["meraki"]
    seg = segments(req.path, "/api/v1")
    if seg is None:
        return errors(404, "Only API version 1 is available here: use https://api.meraki.com/api/v1/...")
    key = bearer(req) or req.headers.get("x-cisco-meraki-api-key")
    if not key:
        return errors(401, "Missing API key: send it as 'Authorization: Bearer <key>'")
    if key == KEYS["MERAKI_OLD_KEY"]:
        return errors(401, "Invalid API key (this key was revoked)")
    if key != KEYS["MERAKI_DASHBOARD_API_KEY"]:
        return errors(401, "Invalid API key")
    limited = _throttle(state, req)
    if limited:
        return limited
    m, n = req.method, len(seg)

    if seg[:1] == ["organizations"]:
        if n == 1 and m == "GET":
            return json_response(200, w["orgs"])
        org = next((o for o in w["orgs"] if n > 1 and o["id"] == seg[1]), None)
        if not org:
            return errors(404, "Organization not found")
        if n == 2 and m == "GET":
            return json_response(200, org)
        nets = [x for x in w["networks"] if x["organizationId"] == org["id"]]
        net_ids = {x["id"] for x in nets}
        if seg[2:] == ["networks"] and m == "GET":
            page, link = paginate(req, nets, "id", 1000, 100000)
            return link if page is None else json_response(200, page, {"Link": link})
        if seg[2:] == ["devices"] and m == "GET":
            devs = [d for d in w["devices"] if d["networkId"] in net_ids]
            devs = _filter(req, devs)
            page, link = paginate(req, devs, "serial", 1000, 1000)
            return link if page is None else json_response(200, page, {"Link": link})
        if seg[2:] == ["devices", "statuses"] and m == "GET":
            sts = [s for s in w["statuses"] if s["networkId"] in net_ids]
            want = [s.lower() for s in req.q_list("statuses")]
            if want:
                sts = [s for s in sts if s["status"] in want]
            sts = _filter(req, sts)
            page, link = paginate(req, sts, "serial", 1000, 1000)
            return link if page is None else json_response(200, page, {"Link": link})
        return _not_here(req)

    if seg[:1] == ["networks"] and n >= 2:
        net = next((x for x in w["networks"] if x["id"] == seg[1]), None)
        if not net:
            return errors(404, "Network not found")
        if n == 2 and m == "GET":
            return json_response(200, net)
        if seg[2:] == ["devices"] and m == "GET":
            return json_response(200, [d for d in w["devices"] if d["networkId"] == net["id"]])
        if seg[2:] == ["clients"] and m == "GET":
            return _clients(state, req, net)
        if seg[2:4] == ["appliance", "vlans"]:
            return _vlans(w, req, net, seg[4:], m)
        return _not_here(req)

    if seg[:1] == ["devices"] and n == 2:
        dev = next((d for d in w["devices"] if d["serial"] == seg[1]), None)
        if not dev:
            return errors(404, "Device not found")
        if m == "GET":
            return json_response(200, dev)
        if m == "PUT":
            try:
                body = req.json()
            except ValueError:
                return errors(400, "The request body must be JSON")
            allowed = {"name", "tags", "lat", "lng", "address", "notes", "moveMapMarker"}
            bad = sorted(set(body) - allowed)
            if bad:
                return errors(400, "Unknown field(s): " + ", ".join(bad))
            if "tags" in body and not (isinstance(body["tags"], list) and all(isinstance(t, str) for t in body["tags"])):
                return errors(400, "'tags' must be an array of strings")
            for k in ("name", "tags", "lat", "lng", "address", "notes"):
                if k in body:
                    dev[k] = body[k]
            for s in w["statuses"]:
                if s["serial"] == dev["serial"]:
                    s["name"], s["tags"] = dev["name"], dev["tags"]
            return json_response(200, dev)
        return _method(req, "GET, PUT")
    return _not_here(req)


def _filter(req, rows):
    nets = req.q_list("networkIds")
    if nets:
        rows = [r for r in rows if r["networkId"] in nets]
    types = req.q_list("productTypes")
    if types:
        rows = [r for r in rows if r["productType"] in types]
    return rows


def _clients(state, req, net):
    if req.q("t0") is not None and req.q("timespan") is not None:
        return errors(400, "Specify either 't0' or 'timespan', not both")
    span, err = _int(req, "timespan", 86400, 1, 2678400)
    if err:
        return err
    now = state["clock"]
    rows = [c for c in state["meraki"]["clients"].get(net["id"], []) if c["lastSeen"] >= now - span]
    want = req.q_list("statuses")
    if want:
        rows = [c for c in rows if c["status"] in want]
    page, link = paginate(req, rows, "id", 10, 5000)
    return link if page is None else json_response(200, page, {"Link": link})


def _vlans(w, req, net, rest, m):
    if "appliance" not in net["productTypes"]:
        return errors(400, "This network has no appliance")
    vlans = w["vlans"].setdefault(net["id"], [])
    if not rest:
        if m == "GET":
            return json_response(200, vlans)
        if m == "POST":
            try:
                body = req.json()
            except ValueError:
                return errors(400, "The request body must be JSON")
            if not isinstance(body, dict):
                return errors(400, "The request body must be a JSON object")
            problems = []
            vid = str(body.get("id", "")).strip()
            if not vid.isdigit() or not 1 <= int(vid) <= 4094:
                problems.append("'id' is required and must be a VLAN number from 1 to 4094")
            if not str(body.get("name", "")).strip():
                problems.append("'name' is required")
            subnet = body.get("subnet")
            if subnet is not None:
                try:
                    netw = ipaddress.ip_network(subnet, strict=True)
                except ValueError:
                    problems.append(f"'subnet' {subnet!r} is not a valid network address in CIDR notation")
                    netw = None
                gw = body.get("applianceIp")
                if netw is not None and gw is not None:
                    try:
                        if ipaddress.ip_address(gw) not in netw:
                            problems.append(f"'applianceIp' {gw} is not inside {subnet}")
                    except ValueError:
                        problems.append(f"'applianceIp' {gw!r} is not a valid IP address")
            if problems:
                return errors(400, *problems)
            if any(v["id"] == vid for v in vlans):
                return errors(400, f"VLAN {vid} already exists in this network")
            new = {"id": vid, "networkId": net["id"], "name": str(body["name"]), "subnet": subnet, "applianceIp": body.get("applianceIp")}
            vlans.append(new)
            vlans.sort(key=lambda v: int(v["id"]))
            return json_response(201, new)
        return _method(req, "GET, POST")
    vlan = next((v for v in vlans if v["id"] == rest[0]), None)
    if not vlan:
        return errors(404, "VLAN not found")
    if m == "GET":
        return json_response(200, vlan)
    if m == "PUT":
        try:
            body = req.json()
        except ValueError:
            return errors(400, "The request body must be JSON")
        for k in ("name", "subnet", "applianceIp"):
            if k in body:
                vlan[k] = body[k]
        return json_response(200, vlan)
    if m == "DELETE":
        vlans.remove(vlan)
        return Response(204)
    return _method(req, "GET, PUT, DELETE")


def _method(req, allow):
    return errors(405, f"{req.method} is not allowed on this resource", headers={"Allow": allow})


def _not_here(req):
    return errors(404, f"{req.method} {req.path} is not an operation of this lab's Meraki mock. See the mission's API notes.")
