"""Small HTTP helpers shared by the mock platforms.

A mock handler receives a Request and returns a Response. Nothing here opens
a socket: the trainer answers every request inside the browser.
"""
from __future__ import annotations

import json
from http import HTTPStatus
from urllib.parse import parse_qs, urlsplit, unquote


class Request:
    def __init__(self, method, url, headers=None, body=None):
        self.method = (method or "GET").upper()
        self.url = url
        parts = urlsplit(url)
        self.scheme = parts.scheme
        self.host = (parts.hostname or "").lower()
        self.port = parts.port
        self.raw_path = parts.path or "/"
        self.path = unquote(self.raw_path)
        self.query_string = parts.query
        self.query = parse_qs(parts.query, keep_blank_values=True)
        # urllib3's emscripten request capitalises header names; compare lower-case.
        self.headers = {str(k).lower(): str(v) for k, v in (headers or {}).items()}
        if body is None:
            self.body = b""
        elif isinstance(body, bytes):
            self.body = body
        elif isinstance(body, str):
            self.body = body.encode("utf-8")
        elif hasattr(body, "read"):
            data = body.read()
            self.body = data.encode("utf-8") if isinstance(data, str) else bytes(data)
        else:
            self.body = bytes(body)

    def q(self, name, default=None):
        v = self.query.get(name)
        return v[-1] if v else default

    def q_list(self, name):
        return self.query.get(name, []) + self.query.get(name + "[]", [])

    @property
    def content_type(self):
        return self.headers.get("content-type", "").split(";")[0].strip().lower()

    def json(self):
        """The parsed JSON body. Raises ValueError when the body is not JSON."""
        if not self.body:
            raise ValueError("empty body")
        return json.loads(self.body.decode("utf-8"))


class Response:
    def __init__(self, status=200, body=b"", headers=None, content_type=None):
        self.status = int(status)
        self.headers = dict(headers or {})
        if isinstance(body, str):
            body = body.encode("utf-8")
        self.body = body or b""
        if content_type and self.body:
            self.headers.setdefault("Content-Type", content_type)

    @property
    def reason(self):
        try:
            return HTTPStatus(self.status).phrase
        except ValueError:
            return ""


def json_response(status, obj, headers=None, content_type="application/json"):
    body = json.dumps(obj, indent=2).encode("utf-8")
    return Response(status, body, headers, content_type)


def empty(status, headers=None):
    return Response(status, b"", headers)


def segments(path, prefix):
    """Split a path below a prefix into its segments ('' prefix means the whole path)."""
    if not path.startswith(prefix):
        return None
    rest = path[len(prefix):].strip("/")
    return [s for s in rest.split("/")] if rest else []


def bearer(req):
    auth = req.headers.get("authorization", "")
    if auth[:7].lower() == "bearer ":
        return auth[7:].strip()
    return None


def basic(req):
    import base64
    auth = req.headers.get("authorization", "")
    if auth[:6].lower() != "basic ":
        return None
    try:
        user, _, pw = base64.b64decode(auth[6:].strip()).decode("utf-8").partition(":")
    except Exception:
        return None
    return user, pw
