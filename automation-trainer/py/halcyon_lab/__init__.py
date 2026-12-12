"""The Automation Sysadmin lab runtime (runs inside Pyodide).

* install() routes every HTTP request made by requests/urllib3 to the mock
  platforms in this package. It replaces only urllib3's emscripten transport
  function (send_request); requests and urllib3 themselves are the real,
  unmodified libraries. Nothing leaves the browser.
* time.sleep() advances the lab's clock instead of blocking, and time.time()
  and time.monotonic() follow that clock, so retry and polling code runs
  instantly but behaves as if it had waited.
* run_file() runs a learner's script like `python file.py`.
"""
from __future__ import annotations

import builtins
import json
import os
import sys
import time as _time
import traceback
from http import HTTPStatus

from . import catalyst, internal, meraki, restconf, webex, world
from .http import Request, Response

LAB = "/home/netops/lab"
STATE = None
_REAL_TIME = _time.time
_REAL_MONO = _time.monotonic
_RUN_START = [_REAL_MONO()]

HANDLERS = {
    "api.meraki.com": meraki.handle,
    "catalyst.halcyon-freight.example": catalyst.handle,
    "edge-rtr1.halcyon-freight.example": restconf.handle,
    "webexapis.com": webex.handle,
    "api.halcyon-freight.example": internal.handle,
}


def reset(scenario=None):
    global STATE
    STATE = world.build(scenario)
    return STATE


def load(state_json, scenario=None):
    global STATE
    STATE = json.loads(state_json) if state_json else world.build(scenario)
    return STATE


def dump():
    return json.dumps(STATE)


class OutsideLab(Exception):
    pass


def dispatch(method, url, headers=None, body=None):
    """Answer one HTTP request from the mocks and record it in STATE['requests']."""
    req = Request(method, url, headers, body)
    handler = HANDLERS.get(req.host)
    entry = {
        "method": req.method, "url": url, "host": req.host, "path": req.path, "query": req.query,
        "headers": req.headers, "clock": STATE["clock"],
    }
    try:
        entry["json"] = req.json() if req.body else None
    except Exception:
        entry["json"] = None
    entry["body"] = req.body.decode("utf-8", "replace")[:4000]
    if handler is None:
        entry["status"] = None
        _log(entry)
        known = ", ".join(sorted(HANDLERS))
        raise OutsideLab(f"{req.host or url} is outside this lab. This trainer never contacts real servers; "
                         f"the hosts it answers are: {known}.")
    try:
        resp = handler(STATE, req)
    except Exception as e:  # a bug in a mock must never look like the learner's fault
        resp = Response(500, json.dumps({"error": "mock_failure", "message": f"The trainer's mock failed: {e!r}"}), {"Content-Type": "application/json"})
    resp.headers.setdefault("Content-Length", str(len(resp.body)))
    resp.headers.setdefault("Date", _time.strftime("%a, %d %b %Y %H:%M:%S GMT", _time.gmtime(STATE["clock"])))
    entry["status"] = resp.status
    entry["responseHeaders"] = dict(resp.headers)
    entry["responseBody"] = resp.body.decode("utf-8", "replace")[:4000] if isinstance(resp.body, (bytes, bytearray)) else str(resp.body or "")[:4000]
    _log(entry)
    return resp


def _log(entry):
    reqs = STATE["requests"]
    reqs.append(entry)
    if len(reqs) > 600:
        del reqs[: len(reqs) - 600]


def lab_sleep(seconds):
    s = float(seconds)
    if s < 0:
        raise ValueError("sleep length must be non-negative")
    STATE["sleeps"].append(s)
    STATE["clock"] += s


def lab_time():
    return STATE["clock"] + (_REAL_MONO() - _RUN_START[0])


def lab_monotonic():
    return 1_000_000.0 + (STATE["clock"] - world.NOW) + (_REAL_MONO() - _RUN_START[0])


def _no_input(prompt=""):
    raise EOFError("input() is not available here: lab scripts run without a keyboard. "
                   "Pass values with sys.argv or os.environ instead.")


_installed = [False]


def install():
    if _installed[0]:
        return
    import urllib3.contrib.emscripten.connection as conn
    from urllib3.contrib.emscripten.fetch import _RequestError
    from urllib3.contrib.emscripten.response import EmscriptenHttpResponseWrapper, EmscriptenResponse

    def send_request(request):
        try:
            resp = dispatch(request.method, request.url, request.headers, request.body)
        except OutsideLab as e:
            raise _RequestError(str(e), request=request) from None
        return EmscriptenResponse(status_code=resp.status, headers=resp.headers, body=resp.body, request=request)

    class Wrapper(EmscriptenHttpResponseWrapper):
        # On CPython the reason phrase comes from the status line; set it the same way.
        def __init__(self, internal_response, url=None, connection=None):
            super().__init__(internal_response, url, connection)
            try:
                self.reason = HTTPStatus(internal_response.status_code).phrase
            except ValueError:
                pass

    conn.send_request = send_request
    conn.send_streaming_request = lambda request: None
    conn.EmscriptenHttpResponseWrapper = Wrapper
    _time.sleep = lab_sleep
    _time.time = lab_time
    _time.monotonic = lab_monotonic
    builtins.input = _no_input
    os.makedirs(LAB, exist_ok=True)
    _installed[0] = True


def _forget_lab_modules():
    for name, mod in list(sys.modules.items()):
        f = getattr(mod, "__file__", None) or ""
        if f.startswith(LAB) or (f and not f.startswith("/") and not f.startswith("<")):
            del sys.modules[name]


def _print_exception(exc):
    tb = traceback.TracebackException.from_exception(exc)
    tb.stack = traceback.StackSummary.from_list(
        [f for f in tb.stack if "/lib/python3" not in f.filename and "halcyon_lab" not in f.filename and not f.filename.startswith("<frozen")] or tb.stack[-1:])
    sys.stderr.write("".join(tb.format()))


def run_file(path, argv=(), cwd=None, env=None):
    """Run a script like `python path argv...`. Returns the exit status."""
    import runpy
    cwd = cwd or LAB
    os.chdir(cwd)
    if env:
        os.environ.update(env)
    _forget_lab_modules()
    sys.argv = [path, *argv]
    here = os.path.dirname(os.path.abspath(path))
    sys.path[:] = [p for p in sys.path if not (p.startswith(LAB) or p in ("", "."))]
    sys.path.insert(0, here)
    _RUN_START[0] = _REAL_MONO()
    try:
        runpy.run_path(path, run_name="__main__")
        return 0
    except SystemExit as e:
        if e.code is None:
            return 0
        if isinstance(e.code, int):
            return e.code
        sys.stderr.write(str(e.code) + "\n")
        return 1
    except BaseException as e:  # noqa: BLE001 - show any error like the interpreter would
        _print_exception(e)
        return 1
    finally:
        sys.stdout.flush()
        sys.stderr.flush()


def run_code(code, argv=(), cwd=None, env=None):
    """Run `python -c CODE argv...`."""
    cwd = cwd or LAB
    os.chdir(cwd)
    if env:
        os.environ.update(env)
    _forget_lab_modules()
    sys.argv = ["-c", *argv]
    sys.path[:] = [p for p in sys.path if not (p.startswith(LAB) or p in ("", "."))]
    sys.path.insert(0, cwd)
    _RUN_START[0] = _REAL_MONO()
    try:
        exec(compile(code, "<string>", "exec"), {"__name__": "__main__", "__builtins__": builtins})
        return 0
    except SystemExit as e:
        return e.code if isinstance(e.code, int) else (0 if e.code is None else 1)
    except BaseException as e:  # noqa: BLE001
        _print_exception(e)
        return 1
    finally:
        sys.stdout.flush()
        sys.stderr.flush()


def run_module(module, argv=(), cwd=None, env=None):
    """Run `python -m module argv...` (used for unittest)."""
    import runpy
    cwd = cwd or LAB
    os.chdir(cwd)
    if env:
        os.environ.update(env)
    _forget_lab_modules()
    sys.argv = [module, *argv]
    sys.path[:] = [p for p in sys.path if not (p.startswith(LAB) or p in ("", "."))]
    sys.path.insert(0, cwd)
    _RUN_START[0] = _REAL_MONO()
    try:
        runpy.run_module(module, run_name="__main__", alter_sys=True)
        return 0
    except SystemExit as e:
        return e.code if isinstance(e.code, int) else (0 if e.code is None else 1)
    except BaseException as e:  # noqa: BLE001
        _print_exception(e)
        return 1
    finally:
        sys.stdout.flush()
        sys.stderr.flush()
