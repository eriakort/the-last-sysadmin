"""Mock of RESTCONF (RFC 8040) on a Cisco IOS XE router, for two YANG modules:
ietf-interfaces (with ietf-ip) and the hostname leaf of Cisco-IOS-XE-native.

Status codes follow RFC 8040: GET 200, PUT 201 (created) or 204 (replaced),
PATCH 204, POST 201 with Location, DELETE 204, unknown resource 404 with
error-tag invalid-value, unsupported Accept 406, unsupported Content-Type 415.
Errors use the ietf-restconf:errors structure. With no Accept header (or */*)
this router answers in XML, which RFC 8040 leaves to the server's preference.
"""
from __future__ import annotations

import copy
import json
from urllib.parse import unquote
from xml.sax.saxutils import escape

from .http import Response, basic
from .world import KEYS

JSON = "application/yang-data+json"
XML = "application/yang-data+xml"
IF_NS = "urn:ietf:params:xml:ns:yang:ietf-interfaces"
IP_NS = "urn:ietf:params:xml:ns:yang:ietf-ip"


def rc_error(status, tag, message, etype="application", path=None):
    e = {"error-type": etype, "error-tag": tag, "error-message": message}
    if path:
        e["error-path"] = path
    body = json.dumps({"ietf-restconf:errors": {"error": [e]}}, indent=2)
    return Response(status, body, {"Content-Type": JSON})


def _accept(req):
    a = req.headers.get("accept", "").lower()
    if not a or "*/*" in a:
        return XML
    if JSON in a:
        return JSON
    if XML in a:
        return XML
    return None


def _iface_xml(i):
    v4 = i.get("ietf-ip:ipv4", {}).get("address", [])
    addr = "".join(f"<address><ip>{a['ip']}</ip><netmask>{a['netmask']}</netmask></address>" for a in v4)
    t = i["type"].split(":", 1)[1]
    return (f"<interface><name>{escape(i['name'])}</name><description>{escape(i.get('description', ''))}</description>"
            f'<type xmlns:ianaift="urn:ietf:params:xml:ns:yang:iana-if-type">ianaift:{t}</type>'
            f"<enabled>{'true' if i['enabled'] else 'false'}</enabled>"
            f'<ipv4 xmlns="{IP_NS}">{addr}</ipv4><ipv6 xmlns="{IP_NS}"/></interface>')


def _ok(req, media, obj, xml):
    if media == JSON:
        return Response(200, json.dumps(obj, indent=2), {"Content-Type": JSON})
    return Response(200, xml, {"Content-Type": XML})


def _validate_iface(body, name=None):
    if not isinstance(body, dict):
        return "the interface must be a JSON object"
    if name is not None and body.get("name", name) != name:
        return f"the key leaf 'name' ({body.get('name')!r}) does not match the URI ({name!r})"
    if "enabled" in body and not isinstance(body["enabled"], bool):
        return "leaf 'enabled' is a boolean: use true or false, not a string"
    if "description" in body and not isinstance(body["description"], str):
        return "leaf 'description' must be a string"
    unknown = sorted(set(body) - {"name", "description", "type", "enabled", "ietf-ip:ipv4", "ietf-ip:ipv6"})
    if unknown:
        return "unknown element(s) for ietf-interfaces:interface: " + ", ".join(unknown)
    return None


def handle(state, req):
    w = state["restconf"]
    creds = basic(req)
    if creds != (KEYS["RESTCONF_USERNAME"], KEYS["RESTCONF_PASSWORD"]):
        r = rc_error(401, "access-denied", "Authentication required: send the router's username and password with HTTP Basic authentication", "protocol")
        r.headers["WWW-Authenticate"] = 'Basic realm="restconf"'
        return r
    path = req.path.rstrip("/")
    if path == "/restconf":
        return Response(200, json.dumps({"ietf-restconf:restconf": {"data": {}, "operations": {}, "yang-library-version": "2016-06-21"}}), {"Content-Type": JSON})
    if not path.startswith("/restconf/data"):
        return rc_error(404, "invalid-value", "Only the /restconf/data resource is available on this lab router")
    media = _accept(req)
    if media is None:
        return rc_error(406, "invalid-value", "Unsupported Accept media type: use application/yang-data+json or application/yang-data+xml", "protocol")
    rest = path[len("/restconf/data"):].lstrip("/")
    m = req.method

    if m in ("PUT", "PATCH", "POST"):
        if req.content_type not in (JSON, XML):
            return rc_error(415, "invalid-value", f"Unsupported Content-Type {req.content_type or '(none)'!r}: send application/yang-data+json", "protocol")
        if req.content_type == XML:
            return rc_error(415, "invalid-value", "This lab router accepts request bodies as application/yang-data+json only", "protocol")
        try:
            body = req.json()
        except ValueError:
            return rc_error(400, "malformed-message", "The request body is not valid JSON", "rpc")

    if rest == "Cisco-IOS-XE-native:native/hostname":
        if m == "GET":
            return _ok(req, media, {"Cisco-IOS-XE-native:hostname": w["hostname"]},
                       f'<hostname xmlns="http://cisco.com/ns/yang/Cisco-IOS-XE-native">{w["hostname"]}</hostname>')
        if m in ("PUT", "PATCH"):
            v = body.get("Cisco-IOS-XE-native:hostname") if isinstance(body, dict) else None
            if not isinstance(v, str) or not v:
                return rc_error(400, "invalid-value", "Expected {\"Cisco-IOS-XE-native:hostname\": \"<name>\"}")
            w["hostname"] = v
            return Response(204)
        return rc_error(405, "operation-not-supported", f"{m} is not supported on this leaf", "protocol")

    if rest == "ietf-interfaces:interfaces":
        ifs = w["interfaces"]
        if m == "GET":
            xml = f'<interfaces xmlns="{IF_NS}">' + "".join(_iface_xml(i) for i in ifs) + "</interfaces>"
            return _ok(req, media, {"ietf-interfaces:interfaces": {"interface": copy.deepcopy(ifs)}}, xml)
        if m == "POST":
            new = body.get("ietf-interfaces:interface") if isinstance(body, dict) else None
            problem = _validate_iface(new) if new is not None else "Expected {\"ietf-interfaces:interface\": {...}}"
            if problem:
                return rc_error(400, "invalid-value", problem)
            if not new.get("name", "").startswith("Loopback"):
                return rc_error(400, "invalid-value", "Only Loopback interfaces can be created on this lab router")
            if any(i["name"] == new["name"] for i in ifs):
                return rc_error(409, "data-exists", f"Interface {new['name']} already exists", path=f"/ietf-interfaces:interfaces/interface[name='{new['name']}']")
            new.setdefault("description", ""); new.setdefault("enabled", True); new.setdefault("type", "iana-if-type:softwareLoopback")
            new.setdefault("ietf-ip:ipv4", {}); new.setdefault("ietf-ip:ipv6", {})
            ifs.append(new)
            w["stats"][new["name"]] = {"oper-status": "up" if new["enabled"] else "down", "in-errors": 0, "out-errors": 0}
            return Response(201, b"", {"Location": f"https://edge-rtr1.halcyon-freight.example/restconf/data/ietf-interfaces:interfaces/interface={new['name']}"})
        return rc_error(405, "operation-not-supported", f"{m} on the whole interfaces container is not supported on this lab router: address one interface", "protocol")

    prefix = "ietf-interfaces:interfaces/interface="
    if rest.startswith(prefix):
        name = unquote(rest[len(prefix):])
        sub = None
        if "/" in name:
            name, sub = name.split("/", 1)
        iface = next((i for i in w["interfaces"] if i["name"] == name), None)
        if sub is not None:
            if iface is None or sub not in ("description", "enabled"):
                return rc_error(404, "invalid-value", "Uri path not found")
            if m == "GET":
                return _ok(req, media, {f"ietf-interfaces:{sub}": iface[sub]}, f'<{sub} xmlns="{IF_NS}">{str(iface[sub]).lower() if sub == "enabled" else escape(iface[sub])}</{sub}>')
            return rc_error(405, "operation-not-supported", "Change leaves through the interface resource in this lab", "protocol")
        if m == "GET":
            if not iface:
                return rc_error(404, "invalid-value", "Uri path not found")
            return _ok(req, media, {"ietf-interfaces:interface": copy.deepcopy(iface)}, _iface_xml(iface).replace("<interface>", f'<interface xmlns="{IF_NS}">', 1))
        if m == "DELETE":
            if not iface:
                return rc_error(404, "invalid-value", "Uri path not found")
            if not name.startswith("Loopback"):
                return rc_error(400, "invalid-value", "Physical interfaces cannot be deleted")
            w["interfaces"].remove(iface)
            return Response(204)
        if m in ("PATCH", "PUT"):
            data = body.get("ietf-interfaces:interface") if isinstance(body, dict) else None
            if isinstance(data, list) and len(data) == 1:
                data = data[0]
            if data is None:
                return rc_error(400, "invalid-value", "Expected {\"ietf-interfaces:interface\": {...}} for this resource")
            problem = _validate_iface(data, name)
            if problem:
                return rc_error(400, "invalid-value", problem)
            if m == "PATCH":
                if not iface:
                    return rc_error(404, "invalid-value", "Uri path not found: PATCH can only change an existing interface")
                for k, v in data.items():
                    iface[k] = v
                _sync_oper(w, iface)
                return Response(204)
            # PUT replaces (or creates) the whole interface entry.
            if not iface:
                if not name.startswith("Loopback"):
                    return rc_error(400, "invalid-value", "Only Loopback interfaces can be created on this lab router")
                new = {"name": name, "description": "", "type": "iana-if-type:softwareLoopback", "enabled": True, "ietf-ip:ipv4": {}, "ietf-ip:ipv6": {}}
                new.update(data)
                w["interfaces"].append(new)
                w["stats"][name] = {"oper-status": "down", "in-errors": 0, "out-errors": 0}
                _sync_oper(w, new)
                return Response(201)
            keep_type = iface["type"]
            iface.clear()
            iface.update({"name": name, "type": keep_type, "description": "", "enabled": True, "ietf-ip:ipv4": {}, "ietf-ip:ipv6": {}})
            iface.update(data)
            _sync_oper(w, iface)
            return Response(204)
        return rc_error(405, "operation-not-supported", f"{m} is not supported here", "protocol")
    return rc_error(404, "invalid-value", "Uri path not found")


def _sync_oper(w, iface):
    st = w["stats"].setdefault(iface["name"], {"oper-status": "down", "in-errors": 0, "out-errors": 0})
    # In the lab every enabled interface with a cable comes up; GigabitEthernet3 has no cable.
    st["oper-status"] = "up" if iface["enabled"] and iface["name"] != "GigabitEthernet3" else "down"
