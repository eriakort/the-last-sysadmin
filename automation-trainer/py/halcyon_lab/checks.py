"""Mission checks for Automation Sysadmin.

Each check is a function taking a Ctx and returning a list of
(ok, label, detail) tuples. ctx.run(path) runs a learner's script the way
`python path` would, in a fresh copy of the mission's world, and captures its
output and every HTTP request it made, so checks never depend on what the
learner happened to run before.
"""
from __future__ import annotations

import ast
import contextlib
import io
import json
import os
import re

import halcyon_lab as lab
from . import world

CHECKS = {}


def check(mid):
    def deco(fn):
        CHECKS[mid] = fn
        return fn
    return deco


class Run:
    def __init__(self, code, out, err, state):
        self.code, self.out, self.err, self.state = code, out, err, state
        self.requests = state["requests"]
        self.sleeps = state["sleeps"]

    def calls(self, method=None, host=None, path=None, contains=None):
        out = []
        for r in self.requests:
            if method and r["method"] != method:
                continue
            if host and r["host"] != host:
                continue
            if path is not None and (path.match(r["path"]) is None if hasattr(path, "match") else r["path"] != path):
                continue
            if contains and contains not in r["path"]:
                continue
            out.append(r)
        return out

    @property
    def lines(self):
        return [l.rstrip() for l in self.out.splitlines() if l.strip()]

    def crashed(self):
        return self.code != 0


class Ctx:
    def __init__(self, data):
        self.files = data.get("files") or {}
        self.git = data.get("git")
        self.env = data.get("env") or {}
        self.scenario = data.get("scenario") or {}
        self.cwd = data.get("cwd") or ""

    def text(self, path):
        return self.files.get(path)

    def tree(self, path):
        src = self.files.get(path)
        if src is None:
            return None
        try:
            return ast.parse(src)
        except SyntaxError:
            return None

    def run(self, path, argv=(), scenario=None, env=None, module=False, files=None, keep=False):
        """Run a script in a fresh world (keep=True continues from the last run's world).
        files={path: text} temporarily replaces workspace files for this run."""
        if not keep:
            lab.reset(scenario if scenario is not None else self.scenario)
        saved = {}
        for p, t in (files or {}).items():
            full = os.path.join(lab.LAB, p)
            saved[full] = open(full).read() if os.path.exists(full) else None
            os.makedirs(os.path.dirname(full), exist_ok=True)
            with open(full, "w") as fh:
                fh.write(t)
        out, err = io.StringIO(), io.StringIO()
        merged = dict(self.env)
        merged.update(env or {})
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            if module:
                code = lab.run_module(path, list(argv), lab.LAB + ("/" + self.cwd if self.cwd else ""), merged)
            else:
                code = lab.run_file(path, list(argv), lab.LAB + ("/" + self.cwd if self.cwd else ""), merged)
        for full, old in saved.items():
            if old is None:
                os.remove(full)
            else:
                with open(full, "w") as fh:
                    fh.write(old)
        # Scripts may have changed os.environ; put the mission's environment back.
        for k in list(os.environ):
            if k in world.KEYS and k not in self.env:
                del os.environ[k]
        return Run(code, out.getvalue(), err.getvalue(), json.loads(lab.dump()))

    def load_module(self, path, name="learner_module"):
        """Import a learner's module file in isolation and return it (or the exception)."""
        import importlib.util
        lab._forget_lab_modules()
        spec = importlib.util.spec_from_file_location(name, os.path.join(lab.LAB, path))
        mod = importlib.util.module_from_spec(spec)
        out = io.StringIO()
        try:
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
                spec.loader.exec_module(mod)
        except BaseException as e:  # noqa: BLE001
            return e
        return mod


def crash_detail(run):
    last = (run.err.strip().splitlines() or ["(no error output)"])[-1]
    return f"The script stopped with an error: {last}"


def lines_match(run, expected, what="The output"):
    got = run.lines
    if got == expected:
        return True, ""
    for i, (g, e) in enumerate(zip(got, expected)):
        if g != e:
            return False, f"{what} differs at line {i + 1}: expected {e!r}, got {g!r}"
    if len(got) < len(expected):
        return False, f"{what} has {len(got)} line(s); expected {len(expected)}. Missing: {expected[len(got)]!r}"
    return False, f"{what} has extra line(s), starting with {got[len(expected)]!r}"


def read_lab(path):
    full = os.path.join(lab.LAB, path)
    if not os.path.exists(full):
        return None
    with open(full) as fh:
        return fh.read()


def first_error_line(run):
    return (run.err.strip().splitlines() or [""])[-1]


def uses_call(tree, dotted):
    """True when the tree calls something whose dotted name ends with `dotted` (e.g. 'requests.get', 'json.load')."""
    if tree is None:
        return False
    for node in ast.walk(tree):
        if isinstance(node, ast.Call):
            name = _dotted(node.func)
            if name and (name == dotted or name.endswith("." + dotted)):
                return True
    return False


def _dotted(node):
    parts = []
    while isinstance(node, ast.Attribute):
        parts.append(node.attr)
        node = node.value
    if isinstance(node, ast.Name):
        parts.append(node.id)
        return ".".join(reversed(parts))
    return None


def imports(tree, module):
    if tree is None:
        return False
    for node in ast.walk(tree):
        if isinstance(node, ast.Import) and any(a.name == module or a.name.startswith(module + ".") for a in node.names):
            return True
        if isinstance(node, ast.ImportFrom) and node.module and (node.module == module or node.module.startswith(module + ".")):
            return True
    return False


def literal_strings(tree):
    if tree is None:
        return []
    return [n.value for n in ast.walk(tree) if isinstance(n, ast.Constant) and isinstance(n.value, str)]


def has_secret_literal(tree):
    secrets = [v for k, v in world.KEYS.items() if k not in ("CATC_USERNAME", "RESTCONF_USERNAME")]
    return any(any(s in lit for s in secrets) for lit in literal_strings(tree))


def run_check(mid, data_json):
    data = json.loads(data_json)
    fn = CHECKS.get(mid)
    if fn is None:
        return json.dumps([{"ok": False, "label": "This mission has no check", "detail": mid}])
    ctx = Ctx(data)
    try:
        results = fn(ctx)
    except Exception as e:  # a failing check must say so, never crash the UI
        import traceback
        results = [(False, "The checker itself failed", "".join(traceback.format_exception_only(type(e), e)).strip())]
    return json.dumps([{"ok": bool(ok), "label": label, "detail": detail or ""} for ok, label, detail in results])


def curl_request(method, url, headers, body):
    """One request for the lab's curl command: the raw response, not through requests."""
    try:
        resp = lab.dispatch(method, url, dict(headers), body)
    except lab.OutsideLab as e:
        return {"error": str(e)}
    return {"status": resp.status, "reason": resp.reason, "headers": dict(resp.headers), "body": resp.body.decode("utf-8", "replace")}


# Mission checks are defined in the mission modules below and registered with @check.
from . import mission_checks  # noqa: E402,F401
