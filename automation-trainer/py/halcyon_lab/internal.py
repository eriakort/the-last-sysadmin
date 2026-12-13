"""Halcyon Freight's own inventory API (fictional): https://api.halcyon-freight.example/api/v2

Used to practise HTTP itself: API-key authentication with read-only and
read-write keys, 201 + Location, 400/403/405/409/415 errors, and an
asynchronous export job (202 Accepted + Location, then polling).
"""
from __future__ import annotations

import base64
import csv
import hashlib
import io
import re
from urllib.parse import parse_qs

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

    if seg == ["oauth", "token"]:
        return _handle_oauth_token(state, req)
    if seg == ["oauth", "deployments"]:
        return _handle_oauth_deployments(state, req)

    key = req.headers.get("x-api-key")
    if not key:
        return err(401, "missing_api_key", "Send your key in the X-API-Key header")
    if key not in (KEYS["HALCYON_API_KEY"], KEYS["HALCYON_READONLY_KEY"]):
        return err(401, "invalid_api_key", "The API key is not valid")
    m = req.method
    writes = m in ("POST", "PUT", "PATCH", "DELETE")
    if writes and seg not in (["graphql"], ["rpc"]) and key == KEYS["HALCYON_READONLY_KEY"]:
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

    if seg == ["graphql"]:
        if m != "POST":
            return err(405, "method_not_allowed", f"{m} is not allowed on /graphql", {"Allow": "POST"})
        b, e = body()
        if e:
            return e
        return _handle_graphql(state, b, is_readonly=(key == KEYS["HALCYON_READONLY_KEY"]))

    if seg == ["rpc"]:
        if m != "POST":
            return err(405, "method_not_allowed", f"{m} is not allowed on /rpc", {"Allow": "POST"})
        if req.content_type != "application/json":
            return err(415, "unsupported_media_type",
                       f"Send JSON-RPC with Content-Type: application/json (got {req.content_type or 'no Content-Type'})")
        try:
            raw_b = req.json()
        except ValueError:
            return json_response(400, {"jsonrpc": "2.0", "error": {"code": -32700, "message": "Parse error: invalid JSON"}, "id": None})
        return _handle_rpc(state, raw_b)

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


class _GqlError(Exception):
    pass


_GQL_TOK = re.compile(
    r'\s*(?:#[^\n]*(?:\n|$)|\.\.\.|[{}\(\):\[\],=!@$]|"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?|[A-Za-z_][A-Za-z0-9_]*)'
)


def _gql_tokenize(src):
    tokens, pos, n = [], 0, len(src)
    while pos < n:
        while pos < n and (src[pos] in " \t\r\n," or src[pos] == "#"):
            if src[pos] == "#":
                nl = src.find("\n", pos)
                pos = n if nl == -1 else nl + 1
            else:
                pos += 1
        if pos >= n:
            break
        ch = src[pos]
        if ch in "{}():[]=!@$":
            tokens.append(ch)
            pos += 1
        elif ch == '"':
            m = re.match(r'"(?:\\.|[^"\\])*"', src[pos:])
            if not m:
                raise _GqlError("Unterminated string literal in GraphQL query")
            tokens.append(m.group(0))
            pos += len(m.group(0))
        elif re.match(r"-?\d", src[pos:]):
            m = re.match(r"-?\d+(?:\.\d+)?", src[pos:])
            tokens.append(m.group(0))
            pos += len(m.group(0))
        elif re.match(r"[A-Za-z_]", ch):
            m = re.match(r"[A-Za-z_][A-Za-z0-9_]*", src[pos:])
            tokens.append(m.group(0))
            pos += len(m.group(0))
        else:
            raise _GqlError(f"Unexpected character {ch!r} in GraphQL query")
    return tokens


class _GqlParser:
    def __init__(self, tokens, variables):
        self.t = tokens
        self.i = 0
        self.vars = variables

    def peek(self):
        return self.t[self.i] if self.i < len(self.t) else None

    def pop(self, expected=None):
        tok = self.peek()
        if tok is None:
            raise _GqlError(f"Unexpected end of GraphQL query (expected {expected or 'token'})")
        if expected is not None and tok != expected:
            raise _GqlError(f"Expected {expected!r}, got {tok!r}")
        self.i += 1
        return tok

    def parse_document(self):
        tok = self.peek()
        if tok in ("query", "mutation", "subscription"):
            op = self.pop()
            if op != "query":
                raise _GqlError(f"Operation {op!r} is not supported on this read-only GraphQL endpoint")
            if self.peek() and self.peek() not in ("(", "{"):
                self.pop()  # optional operation name
            if self.peek() == "(":
                self._skip_parens()
        sel = self.parse_selection_set()
        if self.peek() is not None:
            raise _GqlError(f"Unexpected token {self.peek()!r} after query")
        return sel

    def _skip_parens(self):
        depth = 0
        while True:
            tok = self.pop()
            if tok == "(":
                depth += 1
            elif tok == ")":
                depth -= 1
                if depth == 0:
                    return

    def parse_selection_set(self):
        self.pop("{")
        fields = []
        while self.peek() != "}":
            if self.peek() is None:
                raise _GqlError("Unclosed '{' in GraphQL query")
            name = self.pop()
            if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", name):
                raise _GqlError(f"Expected field name, got {name!r}")
            alias = name
            if self.peek() == ":":
                self.pop(":")
                alias = name
                name = self.pop()
                if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", name):
                    raise _GqlError(f"Expected field name after alias {alias!r}, got {name!r}")
            args = self.parse_args() if self.peek() == "(" else {}
            sub = self.parse_selection_set() if self.peek() == "{" else None
            fields.append((alias, name, args, sub))
        self.pop("}")
        if not fields:
            raise _GqlError("Selection set cannot be empty")
        return fields

    def parse_args(self):
        self.pop("(")
        args = {}
        while self.peek() != ")":
            if self.peek() is None:
                raise _GqlError("Unclosed '(' in arguments")
            k = self.pop()
            self.pop(":")
            args[k] = self.parse_value()
        self.pop(")")
        return args

    def parse_value(self):
        tok = self.peek()
        if tok == "$":
            self.pop("$")
            vname = self.pop()
            return self.vars.get(vname)
        if tok == "[":
            self.pop("[")
            arr = []
            while self.peek() != "]":
                arr.append(self.parse_value())
            self.pop("]")
            return arr
        self.pop()
        if tok.startswith('"'):
            import json as _json
            return _json.loads(tok)
        if tok == "true":
            return True
        if tok == "false":
            return False
        if tok == "null":
            return None
        if re.fullmatch(r"-?\d+", tok):
            return int(tok)
        if re.fullmatch(r"-?\d+\.\d+", tok):
            return float(tok)
        return tok


SITE_SCALARS = {"code", "name", "city", "country", "status"}
DEVICE_SCALARS = {"name", "serial", "model", "mac", "lanIp", "firmware", "productType", "status", "site"}


def _build_devices(state):
    nets = {n["id"]: n["name"].split()[0] for n in state["meraki"]["networks"]}
    statuses = {s["serial"]: s["status"] for s in state["meraki"]["statuses"]}
    out = []
    for d in state["meraki"]["devices"]:
        out.append({
            "name": d["name"],
            "serial": d["serial"],
            "model": d["model"],
            "mac": d["mac"],
            "lanIp": d["lanIp"],
            "firmware": d["firmware"],
            "productType": d["productType"],
            "status": statuses.get(d["serial"], "online"),
            "site": nets.get(d["networkId"], ""),
        })
    return out


def _select_device(dev, fields):
    if not fields:
        raise _GqlError("Field 'devices' requires a selection set of subfields (e.g. { name model })")
    row = {}
    for alias, fname, args, sub in fields:
        if sub is not None:
            raise _GqlError(f"Field '{fname}' on Device is a scalar and cannot have subfields")
        if fname not in DEVICE_SCALARS:
            raise _GqlError(f"Cannot query field '{fname}' on type 'Device'")
        if args:
            raise _GqlError(f"Field '{fname}' on type 'Device' does not accept arguments")
        row[alias] = dev[fname]
    return row


def _select_site(site, all_devices, fields):
    if not fields:
        raise _GqlError("Field 'sites' requires a selection set of subfields (e.g. { code name })")
    site_devs = [d for d in all_devices if d["site"] == site["code"]]
    row = {}
    for alias, fname, args, sub in fields:
        if fname in SITE_SCALARS:
            if sub is not None:
                raise _GqlError(f"Scalar field '{fname}' on Site cannot have subfields")
            if args:
                raise _GqlError(f"Field '{fname}' on type 'Site' does not accept arguments")
            row[alias] = site[fname]
        elif fname == "deviceCount":
            if sub is not None:
                raise _GqlError("Scalar field 'deviceCount' on Site cannot have subfields")
            row[alias] = len(_filter_devices(site_devs, args, allow_site=False))
        elif fname == "devices":
            filtered = _filter_devices(site_devs, args, allow_site=False)
            row[alias] = [_select_device(d, sub) for d in filtered]
        else:
            raise _GqlError(f"Cannot query field '{fname}' on type 'Site'")
    return row


def _filter_devices(devs, args, allow_site=True):
    allowed = {"status", "productType"} | ({"site"} if allow_site else set())
    unknown = set(args) - allowed
    if unknown:
        raise _GqlError(f"Unknown argument(s) on devices: {', '.join(sorted(unknown))}")
    res = devs
    if args.get("site") is not None:
        res = [d for d in res if d["site"] == args["site"]]
    if args.get("status") is not None:
        res = [d for d in res if d["status"] == args["status"]]
    if args.get("productType") is not None:
        res = [d for d in res if d["productType"] == args["productType"]]
    return res


def _handle_graphql(state, payload, is_readonly=False):
    query = payload.get("query")
    if not isinstance(query, str) or not query.strip():
        return json_response(400, {"errors": [{"message": "Request JSON must include a non-empty 'query' string"}]})
    variables = payload.get("variables")
    if variables is None:
        variables = {}
    if not isinstance(variables, dict):
        return json_response(400, {"errors": [{"message": "'variables' must be a JSON object when provided"}]})
    try:
        tokens = _gql_tokenize(query)
        root_fields = _GqlParser(tokens, variables).parse_document()
        all_devices = _build_devices(state)
        data = {}
        for alias, fname, args, sub in root_fields:
            if fname == "sites":
                unknown = set(args) - {"status", "code"}
                if unknown:
                    raise _GqlError(f"Unknown argument(s) on sites: {', '.join(sorted(unknown))}")
                rows = state["internal"]["sites"]
                if args.get("status") is not None:
                    rows = [s for s in rows if s["status"] == args["status"]]
                if args.get("code") is not None:
                    rows = [s for s in rows if s["code"] == args["code"]]
                data[alias] = [_select_site(s, all_devices, sub) for s in rows]
            elif fname == "devices":
                filtered = _filter_devices(all_devices, args, allow_site=True)
                data[alias] = [_select_device(d, sub) for d in filtered]
            else:
                raise _GqlError(f"Cannot query field '{fname}' on type 'Query'")
        return json_response(200, {"data": data})
    except _GqlError as exc:
        return json_response(200, {"errors": [{"message": str(exc)}]})


def _handle_oauth_token(state, req):
    if req.method != "POST":
        return err(405, "method_not_allowed", f"{req.method} is not allowed on /oauth/token", {"Allow": "POST"})
    form = {}
    if req.content_type == "application/x-www-form-urlencoded":
        raw_text = req.body.decode("utf-8", errors="replace") if isinstance(req.body, (bytes, bytearray)) else (req.body or "")
        parsed = parse_qs(raw_text, keep_blank_values=True)
        form = {k: vals[-1] for k, vals in parsed.items()}
    elif req.content_type == "application/json":
        try:
            j = req.json()
            if isinstance(j, dict):
                form = j
        except ValueError:
            return err(400, "invalid_request", "Body must be form-encoded or valid JSON")
    else:
        return err(415, "unsupported_media_type",
                   "Send application/x-www-form-urlencoded (e.g. data={'grant_type': 'client_credentials'})")

    grant = form.get("grant_type")
    if grant != "client_credentials":
        return err(400, "unsupported_grant_type", "grant_type must be 'client_credentials'")

    cid = form.get("client_id")
    csec = form.get("client_secret")
    auth = req.headers.get("authorization") or ""
    if auth.lower().startswith("basic "):
        try:
            raw = base64.b64decode(auth.split(" ", 1)[1].strip()).decode("utf-8")
            cid, csec = raw.split(":", 1)
        except Exception:
            return err(401, "invalid_client", "Malformed HTTP Basic authorization header")

    if cid != KEYS["OAUTH_CLIENT_ID"] or csec != KEYS["OAUTH_CLIENT_SECRET"]:
        return err(401, "invalid_client", "Invalid client_id or client_secret")

    w = state["internal"]
    seq = len(w["oauth_tokens"]) + 1
    digest = hashlib.sha256(f"{cid}:{state['clock']}:{seq}".encode()).hexdigest()[:24]
    token = f"hf_oauth_{digest}"
    expires_in = 60
    w["oauth_tokens"][token] = {"issuedAt": state["clock"], "expiresAt": state["clock"] + expires_in, "scope": "deployments:read"}
    return json_response(200, {
        "access_token": token,
        "token_type": "Bearer",
        "expires_in": expires_in,
        "scope": "deployments:read",
    })


def _handle_oauth_deployments(state, req):
    if req.method != "GET":
        return err(405, "method_not_allowed", f"{req.method} is not allowed on /oauth/deployments", {"Allow": "GET"})
    auth = req.headers.get("authorization") or ""
    if not auth.lower().startswith("bearer "):
        return err(401, "invalid_token", "Send your OAuth 2.0 token as Authorization: Bearer <access_token>")
    tok = auth.split(" ", 1)[1].strip()
    rec = state["internal"]["oauth_tokens"].get(tok)
    if not rec:
        return err(401, "invalid_token", "OAuth access token is unknown or invalid")
    if state["clock"] >= rec["expiresAt"]:
        return err(401, "token_expired", "OAuth access token has expired: request a fresh token from /oauth/token")
    rows = state["internal"]["deployments"]
    if req.q("status"):
        rows = [r for r in rows if r["status"] == req.q("status")]
    return json_response(200, {"items": rows, "count": len(rows)})


def _rpc_dispatch(state, call):
    if not isinstance(call, dict):
        return {"jsonrpc": "2.0", "error": {"code": -32600, "message": "Invalid Request"}, "id": None}
    req_id = call.get("id")
    if call.get("jsonrpc") != "2.0" or not isinstance(call.get("method"), str):
        return {"jsonrpc": "2.0", "error": {"code": -32600, "message": "Request must include jsonrpc='2.0' and string method"}, "id": req_id}
    method = call["method"]
    params = call.get("params")
    if params is None:
        params = {}
    if not isinstance(params, dict):
        return {"jsonrpc": "2.0", "error": {"code": -32602, "message": "params must be a JSON object when provided"}, "id": req_id}

    w = state["internal"]
    if method == "system.ping":
        return {"jsonrpc": "2.0", "result": {"ok": True, "server": "halcyon-rpc"}, "id": req_id}
    if method == "sites.list":
        status_f = params.get("status")
        rows = w["sites"]
        if status_f is not None:
            rows = [s for s in rows if s["status"] == status_f]
        return {"jsonrpc": "2.0", "result": [s["code"] for s in rows], "id": req_id}
    if method == "device.checkPort":
        dev = params.get("device")
        port = params.get("port")
        if not dev or not port:
            return {"jsonrpc": "2.0", "error": {"code": -32602, "message": "device and port parameters are required"}, "id": req_id}
        devs = w["port_checks"]
        if dev not in devs:
            return {"jsonrpc": "2.0", "error": {"code": -32001, "message": f"Unknown device {dev!r}"}, "id": req_id}
        if port not in devs[dev]:
            return {"jsonrpc": "2.0", "error": {"code": -32002, "message": f"Unknown port {port!r} on {dev}"}, "id": req_id}
        info = devs[dev][port]
        return {"jsonrpc": "2.0", "result": {"device": dev, "port": port, **info}, "id": req_id}
    return {"jsonrpc": "2.0", "error": {"code": -32601, "message": f"Method not found: {method}"}, "id": req_id}


def _handle_rpc(state, payload):
    if isinstance(payload, list):
        if not payload:
            return json_response(400, {"jsonrpc": "2.0", "error": {"code": -32600, "message": "Empty JSON-RPC batch"}, "id": None})
        return json_response(200, [_rpc_dispatch(state, c) for c in payload])
    if not isinstance(payload, dict):
        return json_response(400, {"jsonrpc": "2.0", "error": {"code": -32600, "message": "Invalid Request"}, "id": None})
    return json_response(200, _rpc_dispatch(state, payload))


