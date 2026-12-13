"""Checks for each mission, registered by mission id.

Each check returns (ok, label, detail) tuples. They compute the expected
answer from the mission's data or the lab world instead of hard-coding it
where they can, and code missions are re-run on changed input so a script
that prints remembered answers does not pass.
"""
from __future__ import annotations

import csv
import fnmatch
import hashlib
import hmac
import io
import json
import re

import yaml

from . import world
from .checks import check, crash_detail, has_secret_literal, imports, lines_match, read_lab, uses_call

K = world.KEYS
ORG = world.ORG_ID
MXP_NET = "N_668105201"
ROOT = "https://git.halcyon-freight.example/netops/"


def ran(r, name):
    return (not r.crashed(), f"{name} runs without an error", crash_detail(r) if r.crashed() else "")


def no_secrets(ctx, path):
    return (not has_secret_literal(ctx.tree(path)), f"{path} contains no API key, token or password",
            "Read secrets from os.environ instead of typing them into the script.")


# ---------------- Chapter 1 ----------------

@check("smoke")
def smoke(ctx):
    r = ctx.run("hello.py")
    return [(r.code == 0 and "hello" in r.out, "hello.py prints hello", r.err)]


@check("au-json")
def au_json(ctx):
    data = json.loads(ctx.text("inventory.json"))
    want = sorted(d["hostname"] for d in data if d["role"] == "scanner" and d["site"] == "MXP")
    r = ctx.run("scanners.py")
    out = [ran(r, "scanners.py")]
    ok, detail = lines_match(r, want)
    out.append((ok, f"prints the {len(want)} MXP scanners, sorted A to Z", detail))
    t = ctx.tree("scanners.py")
    out.append((uses_call(t, "json.load") or uses_call(t, "json.loads"), "reads inventory.json with the json module", "Use json.load(f)."))
    other = [
        {"hostname": "mxp-hh-120", "site": "MXP", "role": "scanner", "model": "Zebra TC52", "ip": "10.11.20.140"},
        {"hostname": "mxp-hh-042", "site": "MXP", "role": "scanner", "model": "Zebra TC52", "ip": "10.11.20.62"},
        {"hostname": "lin-hh-050", "site": "LIN", "role": "scanner", "model": "Zebra TC52", "ip": "10.12.20.70"},
        {"hostname": "mxp-prn-09", "site": "MXP", "role": "printer", "model": "Brother", "ip": "10.11.10.59"},
    ]
    r2 = ctx.run("scanners.py", files={"inventory.json": json.dumps(other)})
    ok2, d2 = lines_match(r2, ["mxp-hh-042", "mxp-hh-120"], "With a different inventory, the output")
    out.append((ok2 and not r2.crashed(), "gives the right answer for a different inventory too (nothing hard-coded)", d2 or crash_detail(r2)))
    return out


def _vlan_rows(text):
    data = yaml.safe_load(text)
    rows = [{"site": s, "vlan": v["id"], "name": v["name"], "subnet": v["subnet"]} for s, vl in data["sites"].items() for v in vl]
    return sorted(rows, key=lambda r: (r["site"], r["vlan"]))


@check("au-yaml")
def au_yaml(ctx):
    want = _vlan_rows(ctx.text("vlans.yaml"))
    r = ctx.run("convert.py")
    out = [ran(r, "convert.py")]
    text = read_lab("vlans.json")
    got = None
    if text is not None:
        try:
            got = json.loads(text)
        except ValueError as e:
            got = e
    out.append((isinstance(got, list), "vlans.json exists and is a JSON list",
                "Run python convert.py to create it." if text is None else f"vlans.json is not a JSON list: {got}"))
    out.append((got == want, f"vlans.json lists all {len(want)} VLANs with site, vlan, name and subnet, sorted by site then VLAN",
                "" if got == want else f"First expected entry: {json.dumps(want[0])}"))
    t = ctx.tree("convert.py")
    out.append((uses_call(t, "safe_load") and not uses_call(t, "yaml.load"), "reads the YAML with yaml.safe_load()", "Use yaml.safe_load(f), not yaml.load()."))
    other = "sites:\n  TRN:\n    - {id: 50, name: Dock, subnet: 10.15.50.0/24}\n  FCO:\n    - {id: 10, name: Corp, subnet: 10.14.10.0/24}\n"
    r2 = ctx.run("convert.py", files={"vlans.yaml": other})
    try:
        got2 = json.loads(read_lab("vlans.json") or "null")
    except ValueError:
        got2 = None
    out.append((got2 == _vlan_rows(other), "converts a different plan correctly too (nothing hard-coded)", crash_detail(r2) if r2.crashed() else ""))
    ctx.run("convert.py")  # leave vlans.json matching the real plan
    return out


NS_IF = "urn:ietf:params:xml:ns:yang:ietf-interfaces"


def _down(xml_text):
    import xml.etree.ElementTree as ET
    root = ET.fromstring(xml_text)
    ns = {"if": NS_IF}
    res = []
    for i in root.findall(".//if:interface", ns):
        if i.findtext("if:enabled", namespaces=ns) == "true" and i.findtext("if:oper-status", namespaces=ns) == "down":
            res.append(f"{i.findtext('if:name', namespaces=ns)} ({i.findtext('if:description', namespaces=ns)})")
    return res


@check("au-xml")
def au_xml(ctx):
    want = _down(ctx.text("interfaces.xml"))
    r = ctx.run("down.py")
    out = [ran(r, "down.py")]
    ok, d = lines_match(r, want)
    out.append((ok, "prints the enabled interfaces that are down, as NAME (DESCRIPTION)", d))
    other = ('<rpc-reply xmlns="urn:ietf:params:xml:ns:netconf:base:1.0" message-id="7"><data>'
             f'<interfaces xmlns="{NS_IF}">'
             '<interface><name>TenGigabitEthernet0/1/0</name><description>To DC</description><enabled>true</enabled><oper-status>down</oper-status></interface>'
             '<interface><name>GigabitEthernet9</name><description>Old</description><enabled>false</enabled><oper-status>down</oper-status></interface>'
             '</interfaces></data></rpc-reply>')
    r2 = ctx.run("down.py", files={"interfaces.xml": other})
    ok2, d2 = lines_match(r2, ["TenGigabitEthernet0/1/0 (To DC)"], "With a different reply, the output")
    out.append((ok2, "works on a different NETCONF reply too (nothing hard-coded)", d2 or crash_detail(r2)))
    return out


MAC_CASES = [
    ("AABB.CC00.0101", "aa:bb:cc:00:01:01"), ("a4-5e-60-11-22-33", "a4:5e:60:11:22:33"),
    ("E0:55:3D:AA:BB:CC", "e0:55:3d:aa:bb:cc"), ("701f53000a0b", "70:1f:53:00:0a:0b"),
]
BAD_MACS = ["zz:zz:zz:00:11:22", "aa:bb:cc:dd:ee", "aa:bb:cc:dd:ee:ff:00", "", "hello"]


@check("au-functions")
def au_functions(ctx):
    out = []
    if ctx.text("netutils.py") is None:
        return [(False, "netutils.py exists", "Create netutils.py next to report.py (New file in the editor).")]
    mod = ctx.load_module("netutils.py", "netutils")
    if isinstance(mod, BaseException):
        return [(False, "netutils.py imports without an error", repr(mod))]
    nm, vo = getattr(mod, "normalize_mac", None), getattr(mod, "vlan_ok", None)
    out.append((callable(nm) and callable(vo), "netutils.py defines normalize_mac() and vlan_ok()", ""))
    if callable(nm):
        bad = []
        for raw, want in MAC_CASES:
            try:
                got = nm(raw)
            except Exception as e:  # noqa: BLE001
                got = f"raised {type(e).__name__}"
            if got != want:
                bad.append(f"normalize_mac({raw!r}) returned {got!r}, expected {want!r}")
        out.append((not bad, "normalize_mac() handles the Cisco, Windows, Linux and bare spellings", "; ".join(bad[:2])))
        wrong = []
        for raw in BAD_MACS:
            try:
                got = nm(raw)
                wrong.append(f"normalize_mac({raw!r}) returned {got!r} instead of raising ValueError")
            except ValueError:
                pass
            except Exception as e:  # noqa: BLE001
                wrong.append(f"normalize_mac({raw!r}) raised {type(e).__name__}, not ValueError")
        out.append((not wrong, "normalize_mac() raises ValueError for invalid addresses", "; ".join(wrong[:2])))
    if callable(vo):
        cases = {1: False, 2: True, 1001: True, 1002: False, 1005: False, 1006: True, 4094: True, 4095: False, 0: False}
        bad = [f"vlan_ok({k}) returned {vo(k)!r}" for k, v in cases.items() if vo(k) is not v]
        out.append((not bad, "vlan_ok() accepts 2–1001 and 1006–4094 only", "; ".join(bad[:3])))
    t = ctx.tree("report.py")
    out.append((imports(t, "netutils"), "report.py imports from netutils", "Use: from netutils import normalize_mac, vlan_ok"))
    r = ctx.run("report.py")
    want = ["Gi1/0/1 aa:bb:cc:00:01:01 vlan 10", "Gi1/0/2 a4:5e:60:11:22:33 vlan 20", "Gi1/0/3 e0:55:3d:aa:bb:cc vlan 1  <-- check VLAN",
            "Gi1/0/4 INVALID vlan 20", "Gi1/0/5 70:1f:53:00:0a:0b vlan 1003  <-- check VLAN"]
    ok, d = lines_match(r, want, "report.py's output")
    out.append((ok and not r.crashed(), "report.py prints clean MACs, INVALID for the bad one, and flags VLANs 1 and 1003", d or crash_detail(r)))
    return out


HIDDEN_TESTS = '''
import unittest
from subnets import usable_hosts
class Hidden(unittest.TestCase):
    def test_given(self):
        for cidr, n in [("10.11.20.0/24", 254), ("10.0.255.0/30", 2), ("10.0.255.4/31", 2), ("10.255.0.1/32", 1), ("10.0.0.8/29", 6), ("172.16.0.0/16", 65534)]:
            self.assertEqual(usable_hosts(cidr), n, cidr)
    def test_errors(self):
        for bad in ("10.11.20.7/24", "not-an-ip", "10.0.0.0/33"):
            with self.assertRaises(ValueError):
                usable_hosts(bad)
if __name__ == "__main__":
    unittest.main()
'''


@check("au-tdd")
def au_tdd(ctx):
    r = ctx.run("unittest", module=True)
    passed = r.code == 0 and re.search(r"^OK", r.err, re.M) is not None
    ran_n = re.search(r"Ran (\d+) test", r.err)
    out = [(passed, "python -m unittest passes", (r.err.strip().splitlines() or ["(no output)"])[-1])]
    out.append((bool(ran_n) and int(ran_n.group(1)) >= 5, "all five of Marco's tests ran", "Keep test_subnets.py and its five tests."))
    r2 = ctx.run("hidden_check.py", files={"hidden_check.py": HIDDEN_TESTS})
    out.append((r2.code == 0, "usable_hosts() also passes the checker's own cases (/29, /16, invalid input)",
                (r2.err.strip().splitlines() or [""])[-1] if r2.code else ""))
    return out


# ----- Git helpers -----

def _repo(ctx, d):
    return (ctx.git or {}).get("repos", {}).get(d)


def _server(ctx, name):
    return (ctx.git or {}).get("servers", {}).get(ROOT + name)


def _ignored(gitignore, path):
    """A small .gitignore matcher (enough for these missions)."""
    hit = False
    for line in (gitignore or "").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        neg = line.startswith("!")
        if neg:
            line = line[1:]
        dir_only = line.endswith("/")
        pat = line.rstrip("/").lstrip("/")
        parts = path.split("/")
        cands = parts if "/" not in pat else ["/".join(parts[: i + 1]) for i in range(len(parts))]
        for i, c in enumerate(cands):
            name_is_dir = i < len(cands) - 1
            if fnmatch.fnmatchcase(c, pat) and (not dir_only or name_is_dir):
                hit = not neg
    return hit


@check("au-git-first")
def au_git_first(ctx):
    repo = _repo(ctx, "")
    if not repo:
        return [(False, "~/lab is a Git repository", "Run git init in ~/lab.")]
    out = [(True, "~/lab is a Git repository", "")]
    log = repo["log"]
    out.append((bool(log), "there is at least one commit", "Stage files with git add, then git commit -m \"...\"."))
    if not log:
        return out
    head = log[0]["files"]
    need = ["README.md", "backup_configs.py", ".gitignore"]
    missing = [f for f in need if f not in head]
    out.append((not missing, "the latest commit contains README.md, backup_configs.py and .gitignore", "Missing: " + ", ".join(missing) if missing else ""))
    leaked = [c["id"][:7] for c in log if "secrets.env" in c["files"]]
    out.append((not leaked, "secrets.env is in no commit", f"Commit(s) {', '.join(leaked)} contain secrets.env. Start again: rm -rf .git, then git init." if leaked else ""))
    gi = head.get(".gitignore", "")
    out.append((_ignored(gi, "secrets.env") and _ignored(gi, "tools/__pycache__/x.pyc"), ".gitignore ignores secrets.env and __pycache__/ folders",
                "Add the lines secrets.env and __pycache__/ to .gitignore."))
    work = {p: t for p, t in ctx.files.items()}
    dirty = [p for p, t in head.items() if work.get(p) != t] + [p for p in work if p not in head and not _ignored(gi, p)]
    staged_diff = [p for p in set(repo["index"]) | set(head) if repo["index"].get(p) != head.get(p)]
    out.append((not dirty and not staged_diff, "the working tree is clean (git status shows nothing to commit)",
                ("Changed or untracked: " + ", ".join(sorted(set(dirty + staged_diff)))) if dirty or staged_diff else ""))
    return out


@check("au-git-branch")
def au_git_branch(ctx):
    srv = _server(ctx, "site-configs.git")
    out = []
    branches = srv["branches"] if srv else {}
    out.append(("bgy-vlan40" in branches, "the server has the branch bgy-vlan40", "Push with git push -u origin bgy-vlan40."))
    if "bgy-vlan40" in branches:
        tip = srv["log"]["bgy-vlan40"][0]["files"]
        try:
            vl = yaml.safe_load(tip.get("sites/bgy.yaml", "")) or {}
        except yaml.YAMLError as e:
            vl = {"error": str(e)}
        vlans = {v.get("id"): v for v in vl.get("vlans", []) if isinstance(v, dict)} if isinstance(vl, dict) else {}
        v40 = vlans.get(40, {})
        out.append((v40.get("name") == "Cameras" and v40.get("subnet") == "10.13.40.0/24", "on that branch, sites/bgy.yaml has VLAN 40 Cameras 10.13.40.0/24",
                    "sites/bgy.yaml on the branch: " + (json.dumps(v40) if v40 else "no VLAN 40 (or the YAML does not parse)")))
        out.append((10 in vlans and 20 in vlans, "VLANs 10 and 20 are still in sites/bgy.yaml", ""))
    main = srv["log"]["main"][0] if srv else None
    out.append((main is not None and len(srv["log"]["main"]) == 1, "main on the server is unchanged (the change waits for review)", "Do not merge or push to main for this ticket."))
    repo = _repo(ctx, "site-configs")
    tr = (repo or {}).get("tracking", {}).get("bgy-vlan40")
    out.append((bool(tr) and tr.get("remote") == "origin" and tr.get("merge") == "bgy-vlan40", "your local bgy-vlan40 tracks origin/bgy-vlan40 (pushed with -u)",
                "Use git push -u origin bgy-vlan40 (or --set-upstream)."))
    return out


AGREED_NTP = ["ntp server 10.0.0.123 prefer", "ntp server 10.0.0.124"]


@check("au-git-conflict")
def au_git_conflict(ctx):
    srv = _server(ctx, "router-templates.git")
    repo = _repo(ctx, "router-templates")
    out = []
    out.append((repo is not None and not repo["merging"], "the merge is finished (no merge in progress)",
                "Resolve the conflict, git add base.cfg, then git commit --no-edit." if repo and repo["merging"] else ""))
    tip = srv["log"]["main"][0]
    cfg = tip["files"].get("base.cfg", "")
    markers = any(m in cfg for m in ("<<<<<<<", "=======", ">>>>>>>"))
    out.append((not markers, "base.cfg on the server has no conflict markers", "Delete the <<<<<<<, ======= and >>>>>>> lines." if markers else ""))
    ntp = [l.strip() for l in cfg.splitlines() if l.strip().startswith("ntp ")]
    out.append((ntp == AGREED_NTP, "the NTP lines are exactly the agreed ones", f"Found: {ntp}"))
    others = [l for l in cfg.splitlines() if not l.strip().startswith("ntp ")]
    out.append((others == ["hostname {{ hostname }}", "!", "service timestamps log datetime msec", "!", "!", "logging host 10.0.0.50"],
                "the rest of the template is unchanged", ""))
    msgs = [c["message"].split("\n")[0] for c in srv["log"]["main"]]
    out.append((len(tip["parents"]) == 2 and "Use the new NTP servers" in msgs and "Prefer the primary NTP server" in msgs,
                "main on the server contains both Dana's and Marco's commits, joined by your merge", "Merge origin/ntp-update, then git push."))
    return out


@check("au-git-teammate")
def au_git_teammate(ctx):
    srv = _server(ctx, "site-list.git")
    log = srv["log"]["main"]
    tip = log[0]["files"]
    out = []
    try:
        sites = (yaml.safe_load(tip.get("sites.yaml", "")) or {}).get("sites")
    except yaml.YAMLError:
        sites = None
    out.append((sites == ["MXP", "LIN", "BGY", "FCO", "TRN"], "sites.yaml on the server lists MXP, LIN, BGY, FCO and TRN", f"Server sites.yaml: {sites}"))
    out.append(("owners.txt" in tip and any(c["message"].startswith("Add site owners") for c in log), "Marco's commit (owners.txt) is still on the server's main", "Never force-push over a colleague's work."))
    out.append((any(c["author"] == "NetOps Learner" for c in log), "your commit is on the server's main", "Commit your change, pull, then push."))
    repo = _repo(ctx, "site-list")
    out.append((repo is not None and repo["head"] == srv["branches"]["main"], "your local main and the server's main are the same commit", "Run git push after git pull."))
    return out


# ---------------- Chapter 2 ----------------

def meraki_calls(r, path_part=None, method=None):
    return [q for q in r.calls(method=method, host="api.meraki.com") if path_part is None or path_part in q["path"]]


def bearer_ok(calls, key):
    return bool(calls) and all(q["headers"].get("authorization") == f"Bearer {key}" for q in calls)


@check("au-first-get")
def au_first_get(ctx):
    r = ctx.run("orgs.py")
    want = [f"{o['id']} {o['name']}" for o in world.meraki_world()["orgs"]]
    out = [ran(r, "orgs.py")]
    ok, d = lines_match(r, want)
    out.append((ok, "prints ID NAME for each organization", d))
    calls = meraki_calls(r, "/organizations", "GET")
    out.append((bearer_ok(calls, K["MERAKI_DASHBOARD_API_KEY"]), "calls GET /organizations with Authorization: Bearer <key>",
                "No GET /api/v1/organizations request with a Bearer header was made." if not calls else "Use headers={'Authorization': f'Bearer {key}'}."))
    out.append(no_secrets(ctx, "orgs.py"))
    return out


@check("au-401")
def au_401(ctx):
    r = ctx.run("device_count.py")
    out = [ran(r, "device_count.py")]
    n = len(world.meraki_world()["devices"])
    out.append((bool(r.lines) and r.lines[-1] == f"Halcyon Freight: {n} devices", f"prints Halcyon Freight: {n} devices", f"Last line: {r.lines[-1] if r.lines else '(none)'}"))
    calls = meraki_calls(r)
    out.append((bearer_ok(calls, K["MERAKI_DASHBOARD_API_KEY"]), "every Meraki call uses the new key as a Bearer token", ""))
    out.append((not any(q["status"] == 401 for q in calls), "no request was rejected with 401", ""))
    out.append(no_secrets(ctx, "device_count.py"))
    # Order of organizations must not matter.
    return out


@check("au-paging")
def au_paging(ctx):
    devices = world.meraki_world()["devices"]
    r = ctx.run("export_devices.py")
    out = [ran(r, "export_devices.py")]
    out.append((f"Total devices: {len(devices)}" in r.lines, f"prints Total devices: {len(devices)}", f"Output: {r.lines[-1] if r.lines else '(none)'}"))
    text = read_lab("devices.csv")
    rows = list(csv.reader(io.StringIO(text))) if text else []
    out.append((bool(rows) and rows[0] == ["serial", "name", "model"], "devices.csv starts with the header serial,name,model", "devices.csv is missing" if not rows else f"Header: {rows[0]}"))
    want = {(d["serial"], d["name"], d["model"]) for d in devices}
    got = {tuple(x) for x in rows[1:]}
    out.append((got == want and len(rows) == len(devices) + 1, f"devices.csv has one row per device ({len(devices)} rows)", f"{len(rows) - 1 if rows else 0} data rows"))
    calls = meraki_calls(r, "/organizations/%s/devices" % ORG, "GET")
    calls = [q for q in calls if not q["path"].endswith("/statuses")]
    pages = len(calls)
    first = calls[0]["query"].get("perPage", [""])[0] if calls else ""
    out.append((pages >= 3 and first == "50", "requests pages of 50 and follows the Link header (3 requests)",
                f"{pages} request(s) to /devices; first perPage={first or '(not set)'}"))
    return out


def _offline():
    return sorted(s["name"] for s in world.meraki_world()["statuses"] if s["status"] == "offline")


@check("au-ratelimit")
def au_ratelimit(ctx):
    out = []
    for sc, label in ((ctx.scenario, "one 429 with Retry-After: 2"), ({"meraki.throttle": {"match": "/devices/statuses", "first": 2, "retryAfter": 3}}, "two 429s in a row with Retry-After: 3")):
        r = ctx.run("offline.py", scenario=sc)
        thr = r.state.get("meraki_throttle", {})
        ok, d = lines_match(r, _offline())
        out.append((not r.crashed() and ok, f"after {label}, prints the offline devices", d or crash_detail(r)))
        out.append((thr.get("early", 0) == 0 and sum(r.sleeps) >= sc["meraki.throttle"]["retryAfter"] * sc["meraki.throttle"]["first"],
                    f"waits Retry-After seconds before each retry ({label})",
                    f"{thr.get('early', 0)} request(s) arrived before the wait was over; slept {sum(r.sleeps):g}s in total"))
    t = ctx.tree("offline.py")
    out.append((uses_call(t, "time.sleep") or uses_call(t, "sleep"), "uses time.sleep() to wait", ""))
    return out


@check("au-post")
def au_post(ctx):
    wanted = yaml.safe_load(ctx.text("new_vlans.yaml"))["vlans"]
    existing = {v["id"] for v in world.meraki_world()["vlans"][MXP_NET]}
    r1 = ctx.run("vlan_sync.py")
    out = [ran(r1, "vlan_sync.py")]
    vl = {v["id"]: v for v in r1.state["meraki"]["vlans"][MXP_NET]}
    good = all(str(w["id"]) in vl and vl[str(w["id"])]["subnet"] == w["subnet"] and vl[str(w["id"])]["applianceIp"] == w["applianceIp"] and vl[str(w["id"])]["name"] == w["name"] for w in wanted)
    out.append((good, "MXP has VLANs 30 (Voice) and 40 (Cameras) with the right subnet and appliance IP", "VLANs now: " + ", ".join(sorted(vl))))
    posts = meraki_calls(r1, "/appliance/vlans", "POST")
    expect_new = [str(w["id"]) for w in wanted if str(w["id"]) not in existing]
    out.append((len(posts) == len(expect_new) and all(p["status"] == 201 for p in posts), f"the first run makes {len(expect_new)} POST requests, each 201 Created",
                f"{len(posts)} POST(s): statuses {[p['status'] for p in posts]}"))
    lines = set(r1.lines)
    out.append(({f"created {i}" for i in expect_new} | {f"exists {i}" for i in existing & {str(w['id']) for w in wanted}} <= lines, "prints created/exists for each VLAN", ""))
    before = len(r1.requests)
    r2 = ctx.run("vlan_sync.py", keep=True)
    again = r2.requests[before:]
    errors = [q for q in again if q["status"] and q["status"] >= 400]
    out.append((not r2.crashed() and not [q for q in again if q["method"] == "POST"] and not errors, "a second run creates nothing and gets no errors (idempotent)",
                f"second run: {len([q for q in again if q['method'] == 'POST'])} POST(s), errors {[q['status'] for q in errors]}" if again else crash_detail(r2)))
    t = ctx.tree("vlan_sync.py")
    out.append((imports(t, "yaml"), "reads the VLANs from new_vlans.yaml", ""))
    return out


@check("au-async")
def au_async(ctx):
    r = ctx.run("export.py")
    out = [ran(r, "export.py")]
    n = len(world.meraki_world()["devices"])
    text = read_lab("devices_export.csv") or ""
    rows = text.splitlines()
    out.append((bool(rows) and rows[0] == "serial,name,model,network,status" and len(rows) == n + 1, f"devices_export.csv is the finished export ({n} devices)",
                f"devices_export.csv starts with: {rows[0][:60] if rows else '(empty)'}"))
    out.append((f"Saved {n} devices" in r.lines, f"prints Saved {n} devices", ""))
    polls = [q for q in r.calls(host="api.halcyon-freight.example", method="GET") if "/jobs/" in q["path"]]
    out.append((len(polls) >= 2 and not any(q["status"] == 429 for q in polls), "polls the job URL from the Location header, without being throttled",
                f"{len(polls)} poll(s); statuses {[q['status'] for q in polls][:6]}"))
    out.append((sum(r.sleeps) >= 4, "waits between polls (Retry-After)", f"slept {sum(r.sleeps):g}s in total"))
    return out


@check("au-troubleshoot")
def au_troubleshoot(ctx):
    r = ctx.run("add_site.py")
    out = [ran(r, "add_site.py")]
    site = next((s for s in r.state["internal"]["sites"] if s["code"] == "TRN"), None)
    out.append((site is not None and site["name"] == "TRN Crossdock" and site["city"] == "Turin" and site["country"] == "IT", "the inventory has site TRN (TRN Crossdock, Turin, IT)", json.dumps(site) if site else "no site TRN"))
    posts = r.calls(method="POST", host="api.halcyon-freight.example")
    ok = [p for p in posts if p["status"] == 201]
    out.append((bool(ok) and ok[-1]["headers"].get("x-api-key") == K["HALCYON_API_KEY"] and ok[-1]["headers"].get("content-type", "").startswith("application/json"),
                "the POST uses the read-write key and a JSON body", f"statuses: {[p['status'] for p in posts]}"))
    loc = "https://api.halcyon-freight.example/api/v2/sites/TRN"
    out.append(("201" in r.out and loc in r.out, "prints 201 and the Location of the new site", ""))
    out.append(no_secrets(ctx, "add_site.py"))
    return out


@check("au-webhook")
def au_webhook(ctx):
    mod = ctx.load_module("receiver.py", "receiver")
    if isinstance(mod, BaseException):
        return [(False, "receiver.py imports without an error", repr(mod))]
    out = []
    secret = K["WEBHOOK_SECRET"]
    body = b'{"type": "device.offline", "device": {"name": "mxp-core-01", "role": "core"}}'
    good = "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    cases = [
        ("a correct signature", body, good, True),
        ("a tampered body", body.replace(b"core-01", b"core-02"), good, False),
        ("a signature made with another secret", body, "sha256=" + hmac.new(b"guess", body, hashlib.sha256).hexdigest(), False),
        ("the hex digest without the sha256= prefix", body, good[7:], False),
        ("a sha1= signature", body, "sha1=" + hmac.new(secret.encode(), body, hashlib.sha1).hexdigest(), False),
        ("an empty header", body, "", False),
    ]
    bad = []
    for label, b, sig, want in cases:
        try:
            got = mod.verify(b, sig, secret)
        except Exception as e:  # noqa: BLE001
            got = f"raised {type(e).__name__}"
        if got is not want:
            bad.append(f"{label}: returned {got!r}")
    out.append((not bad, "verify() accepts only a correct sha256= HMAC of the exact body", "; ".join(bad[:2])))
    out.append((uses_call(ctx.tree("receiver.py"), "compare_digest"), "compares with hmac.compare_digest()", "Compare signatures in constant time."))
    acts = [({"type": "device.offline", "device": {"role": "core"}}, "page"), ({"type": "device.offline", "device": {"role": "access"}}, "ticket"),
            ({"type": "device.online", "device": {"role": "core"}}, "ignore"), ({"type": "device.offline"}, "ticket"), ({}, "ignore")]
    wrong = []
    for ev, want in acts:
        try:
            got = mod.action(ev)
        except Exception as e:  # noqa: BLE001
            got = f"raised {type(e).__name__}"
        if got != want:
            wrong.append(f"action({json.dumps(ev)}) returned {got!r}, expected {want!r}")
    out.append((not wrong, "action() pages for core devices, opens a ticket for others, and ignores other events", "; ".join(wrong[:2])))
    r = ctx.run("receiver.py")
    out.append(("valid signature: True" in r.lines and "tampered body: False" in r.lines and "action: ticket" in r.lines, "the sample run prints True, False and ticket", crash_detail(r) if r.crashed() else ""))
    return out


# ---------------- Chapter 3 ----------------

CATC = "catalyst.halcyon-freight.example"
RTR = "edge-rtr1.halcyon-freight.example"
YJ = "application/yang-data+json"


@check("au-catc")
def au_catc(ctx):
    devs = sorted(world.catalyst_world()["devices"], key=lambda d: d["hostname"])
    want = [f"{d['hostname']} {d['managementIpAddress']} {d['reachabilityStatus']}" for d in devs]
    r = ctx.run("catc_inventory.py")
    out = [ran(r, "catc_inventory.py")]
    ok, d = lines_match(r, want)
    out.append((ok, f"prints HOSTNAME IP REACHABILITY for all {len(want)} devices, sorted by hostname", d))
    toks = r.calls(method="POST", host=CATC, path="/dna/system/api/v1/auth/token")
    out.append((len(toks) == 1 and toks[0]["status"] == 200, "requests exactly one token, with Basic authentication",
                f"{len(toks)} token request(s); statuses {[t['status'] for t in toks]}"))
    gets = [q for q in r.calls(method="GET", host=CATC) if "/network-device" in q["path"]]
    out.append((bool(gets) and all(q["status"] == 200 and q["headers"].get("x-auth-token") for q in gets), "calls /dna/intent/api/v1/network-device with the X-Auth-Token header",
                "No successful network-device call with X-Auth-Token." if gets else "No call to network-device."))
    out.append(no_secrets(ctx, "catc_inventory.py"))
    return out


def _top3():
    clients = world.meraki_world()["clients"][MXP_NET]
    recent = [c for c in clients if c["lastSeen"] >= world.NOW - 7200]
    tot = lambda c: c["usage"]["sent"] + c["usage"]["recv"]  # noqa: E731
    top = sorted(recent, key=tot, reverse=True)[:3]
    return [f"{c['description']} {c['ip']} {int(tot(c))}" for c in top], len(recent)


@check("au-clients")
def au_clients(ctx):
    want, n = _top3()
    r = ctx.run("top_talkers.py")
    out = [ran(r, "top_talkers.py")]
    ok, d = lines_match(r, want)
    out.append((ok, "prints the top three clients by sent + recv, highest first", d))
    calls = meraki_calls(r, f"/networks/{MXP_NET}/clients", "GET")
    out.append((bool(calls) and all(q["query"].get("timespan", [""])[0] in ("7200", "7200.0") for q in calls), "asks for the last 2 hours (timespan=7200)", ""))
    last = calls[-1] if calls else None
    complete = bool(last) and last["status"] == 200 and "rel=next" not in last.get("responseHeaders", {}).get("Link", "")
    out.append((complete, f"reads every page of clients ({n} in the last 2 hours, 10 per page by default)",
                "The last clients response still had a rel=next link: follow it." if last else ""))
    return out


ALERTS = next(r["id"] for r in world.webex_world()["rooms"] if r["title"] == "NetOps Alerts")


@check("au-webex")
def au_webex(ctx):
    r = ctx.run("webex_alert.py")
    out = [ran(r, "webex_alert.py")]
    posts = r.calls(method="POST", host="webexapis.com", path="/v1/messages")
    good = [p for p in posts if p["status"] == 200]
    out.append((len(good) == 1, "posts exactly one message", f"{len(good)} message(s) posted; statuses {[p['status'] for p in posts]}"))
    if good:
        body = good[0]["json"] or {}
        out.append((body.get("roomId") == ALERTS, "posts to the live NetOps Alerts space (not the archived one)", f"roomId {body.get('roomId')}"))
        names = _offline()
        lines = [l.rstrip() for l in (body.get("markdown") or "").splitlines() if l.strip()]
        want = [f"**{len(names)} Meraki devices offline**"] + [f"- {n}" for n in names]
        out.append((lines == want, "the markdown is the count line followed by one - NAME line per offline device, sorted",
                    f"Expected first line {want[0]!r}; got {lines[0] if lines else '(empty)'!r}"))
        out.append((good[0]["headers"].get("authorization") == f"Bearer {K['WEBEX_TOKEN']}", "authenticates to Webex with the bot token as Bearer", ""))
    out.append((bool(meraki_calls(r, "/devices/statuses", "GET")), "reads the offline devices from Meraki", ""))
    out.append(no_secrets(ctx, "webex_alert.py"))
    return out


@check("au-tags")
def au_tags(ctx):
    base = {d["serial"]: d for d in world.meraki_world()["devices"]}
    offline = {s["serial"] for s in world.meraki_world()["statuses"] if s["status"] == "offline"}
    r1 = ctx.run("tag_offline.py")
    out = [ran(r1, "tag_offline.py")]
    devs = {d["serial"]: d for d in r1.state["meraki"]["devices"]}
    wrong = [devs[s]["name"] for s in offline if devs[s]["tags"] != base[s]["tags"] + ["needs-visit"]]
    out.append((not wrong, "every offline device has its site tag plus needs-visit", "Wrong tags on: " + ", ".join(sorted(wrong)[:4]) if wrong else ""))
    touched = [devs[s]["name"] for s in base if s not in offline and devs[s]["tags"] != base[s]["tags"]]
    out.append((not touched, "online devices keep their tags unchanged", ", ".join(touched[:4])))
    before = len(r1.requests)
    r2 = ctx.run("tag_offline.py", keep=True)
    puts = [q for q in r2.requests[before:] if q["method"] == "PUT"]
    devs2 = {d["serial"]: d for d in r2.state["meraki"]["devices"]}
    dup = [devs2[s]["name"] for s in offline if devs2[s]["tags"].count("needs-visit") != 1]
    out.append((not r2.crashed() and not puts and not dup, "a second run changes nothing (needs-visit appears once, no PUT)",
                f"second run: {len(puts)} PUT(s); duplicates on {', '.join(dup[:3])}" if puts or dup else crash_detail(r2)))
    return out


def _rc_lines(ifaces):
    import ipaddress
    out = []
    for i in ifaces:
        addrs = i.get("ietf-ip:ipv4", {}).get("address", [])
        a = f"{addrs[0]['ip']}/{ipaddress.ip_network('0.0.0.0/' + addrs[0]['netmask']).prefixlen}" if addrs else "-"
        out.append(f"{i['name']} {'enabled' if i['enabled'] else 'disabled'} {a}")
    return out


@check("au-restconf-get")
def au_restconf_get(ctx):
    want = _rc_lines(world.restconf_world()["interfaces"])
    r = ctx.run("interfaces.py")
    out = [ran(r, "interfaces.py")]
    ok, d = lines_match(r, want)
    out.append((ok, "prints NAME enabled|disabled IP/PREFIX for each interface", d))
    gets = [q for q in r.calls(method="GET", host=RTR) if q["path"].startswith("/restconf/data/ietf-interfaces:interfaces")]
    out.append((bool(gets) and all(YJ in q["headers"].get("accept", "") for q in gets) and all(q["status"] == 200 for q in gets),
                "GETs ietf-interfaces:interfaces with Accept: application/yang-data+json", "" if gets else "No GET to /restconf/data/ietf-interfaces:interfaces."))
    out.append(no_secrets(ctx, "interfaces.py"))
    return out


@check("au-restconf-patch")
def au_restconf_patch(ctx):
    orig = {i["name"]: i for i in world.restconf_world()["interfaces"]}
    r = ctx.run("uplink_up.py")
    out = [ran(r, "uplink_up.py")]
    ifs = {i["name"]: i for i in r.state["restconf"]["interfaces"]}
    g2 = ifs.get("GigabitEthernet2", {})
    out.append((g2.get("enabled") is True and g2.get("description") == "Uplink to mxp-core-01", "GigabitEthernet2 is enabled with the description Uplink to mxp-core-01",
                f"enabled={g2.get('enabled')!r} description={g2.get('description')!r}"))
    out.append((g2.get("ietf-ip:ipv4") == orig["GigabitEthernet2"]["ietf-ip:ipv4"], "its IPv4 address is unchanged", ""))
    others = [n for n in orig if n != "GigabitEthernet2" and ifs.get(n) != orig[n]]
    out.append((not others, "no other interface changed", ", ".join(others)))
    patches = [q for q in r.calls(method="PATCH", host=RTR) if q["path"].endswith("interface=GigabitEthernet2")]
    other_writes = [q for q in r.requests if q["host"] == RTR and q["method"] in ("PUT", "POST", "DELETE")]
    out.append((any(p["status"] == 204 and p["headers"].get("content-type", "").startswith(YJ) for p in patches) and not other_writes,
                "uses PATCH on interface=GigabitEthernet2 (yang-data+json, 204) and no PUT, POST or DELETE",
                f"PATCH statuses {[p['status'] for p in patches]}; other writes: {[q['method'] for q in other_writes]}"))
    out.append(("GigabitEthernet2 enabled=True description=Uplink to mxp-core-01" in r.lines, "prints the verified state from a GET after the change", ""))
    out.append(no_secrets(ctx, "uplink_up.py"))
    return out


@check("au-yang")
def au_yang(ctx):
    import ipaddress
    text = ctx.text("bri.json") or ""
    try:
        doc = json.loads(text)
    except ValueError as e:
        return [(False, "bri.json is valid JSON", str(e))]
    out = [(True, "bri.json is valid JSON", "")]
    keys = list(doc) if isinstance(doc, dict) else []
    out.append((keys == ["halcyon-site:site"], 'the top-level member is "halcyon-site:site" (module name, then the list)', f"Top-level keys: {keys}"))
    entries = doc.get("halcyon-site:site") if isinstance(doc, dict) else None
    ok_list = isinstance(entries, list) and len(entries) == 1 and isinstance(entries[0], dict)
    out.append((ok_list, "it holds a list with one site entry", ""))
    if not ok_list:
        return out
    e = entries[0]
    allowed = {"code", "name", "status", "ntp-server", "contact"}
    out.append((set(e) <= allowed, "only leaves from the model are used", "Unknown: " + ", ".join(sorted(set(e) - allowed))))
    out.append((e.get("code") == "BRI" and re.fullmatch(r"[A-Z]{3}", str(e.get("code"))) is not None, "code is BRI (three capital letters)", f"code={e.get('code')!r}"))
    out.append((e.get("name") == "BRI Depot", "the mandatory name is BRI Depot", f"name={e.get('name')!r}"))
    out.append((e.get("status", "planned") == "planned", "status is planned (or left to its default)", f"status={e.get('status')!r}"))
    ntp = e.get("ntp-server")
    valid = isinstance(ntp, list) and len(ntp) <= 2 and all(isinstance(a, str) for a in ntp)
    if valid:
        try:
            [ipaddress.IPv4Address(a) for a in ntp]
        except ValueError:
            valid = False
    out.append((valid and ntp == ["10.0.0.123", "10.0.0.124"], "ntp-server is a JSON array of the two IPv4 addresses, preferred first", f"ntp-server={ntp!r}"))
    return out


# ---------------- Chapter 4 ----------------

NETCHECK_OK = '''import re
SUMMARY = re.compile(r"Success rate is (\\d+) percent \\((\\d+)/(\\d+)\\)")
def parse_ping(text):
    m = SUMMARY.search(text)
    if not m:
        raise ValueError("no ping summary line found")
    percent, received, sent = (int(x) for x in m.groups())
    return {"sent": sent, "received": received, "percent": percent}
'''
MUTANTS = {
    "sent and received swapped": NETCHECK_OK.replace('{"sent": sent, "received": received', '{"sent": received, "received": sent'),
    "0 percent not recognised": NETCHECK_OK.replace("(\\d+) percent", "([1-9]\\d*) percent"),
    "no ValueError without a summary line": NETCHECK_OK.replace('raise ValueError("no ping summary line found")', 'return {"sent": 0, "received": 0, "percent": 0}'),
    "percent returned as a fraction": NETCHECK_OK.replace('"percent": percent}', '"percent": percent / 100}'),
}


@check("au-unittest")
def au_unittest(ctx):
    assert all(m != NETCHECK_OK for m in MUTANTS.values())
    r = ctx.run("unittest", module=True, files={"netcheck.py": NETCHECK_OK})
    n = re.search(r"Ran (\d+) test", r.err)
    out = [(r.code == 0 and n is not None and int(n.group(1)) >= 2, "python -m unittest passes on the correct parse_ping()",
            (r.err.strip().splitlines() or ["(no output)"])[-1] if r.code else ("Write at least two tests." if not n or int(n.group(1)) < 2 else ""))]
    if r.code != 0:
        return out
    for label, src in MUTANTS.items():
        m = ctx.run("unittest", module=True, files={"netcheck.py": src})
        out.append((m.code != 0, f"a test fails when {label}", "Your tests still pass on this broken version: add a test for that case." if m.code == 0 else ""))
    return out


def _docker_instructions(text):
    out, buf = [], ""
    for raw in text.splitlines():
        line = raw.rstrip()
        if not buf and (not line.strip() or line.lstrip().startswith("#")):
            continue
        if line.endswith("\\"):
            buf += line[:-1] + " "
            continue
        line = (buf + line).strip()
        buf = ""
        parts = line.split(None, 1)
        out.append((parts[0].upper(), parts[1].strip() if len(parts) > 1 else ""))
    return out


@check("au-dockerfile")
def au_dockerfile(ctx):
    text = ctx.text("Dockerfile") or ""
    ins = _docker_instructions(text)
    names = [i[0] for i in ins]
    out = []
    out.append((K["WEBEX_TOKEN"] not in text and not any(i[0] in ("ENV", "ARG") and "TOKEN" in i[1].upper() for i in ins), "the Dockerfile contains no token (no ENV or ARG with it)", ""))
    out.append((bool(ins) and ins[0] == ("FROM", "python:3.12-slim"), "the base image is still python:3.12-slim", ""))

    def idx(pred):
        return next((n for n, i in enumerate(ins) if pred(i)), None)
    c_req = idx(lambda i: i[0] == "COPY" and i[1].split()[0] == "requirements.txt")
    run_pip = idx(lambda i: i[0] == "RUN" and "pip install" in i[1])
    c_all = idx(lambda i: i[0] == "COPY" and i[1].split()[:1] == ["."])
    out.append((None not in (c_req, run_pip, c_all) and c_req < run_pip < c_all, "COPY requirements.txt, then RUN pip install, then COPY . . (so dependencies are cached)",
                f"order found: {[n for n in names]}"))
    user = idx(lambda i: i[0] == "USER")
    cmd = idx(lambda i: i[0] == "CMD")
    out.append((user is not None and cmd is not None and user < cmd and ins[user][1].split(":")[0] not in ("root", "0"), "a USER instruction runs the app as a non-root user", ""))
    out.append((("EXPOSE", "8080") in ins and cmd is not None and ins[cmd][1].replace(" ", "") == '["python","receiver.py"]', "the port (8080) and the command are unchanged", ""))
    return out


@check("au-secrets")
def au_secrets(ctx):
    import ast as _ast
    r = ctx.run("nightly_report.py")
    out = [ran(r, "nightly_report.py")]
    posts = r.calls(method="POST", host="webexapis.com", path="/v1/messages")
    out.append((any(p["status"] == 200 for p in posts), "still posts the message (200)", f"statuses {[p['status'] for p in posts]}"))
    out.append((K["WEBEX_TOKEN"] not in r.out + r.err, "the output does not contain the token", "Remove the DEBUG line that prints it."))
    out.append(no_secrets(ctx, "nightly_report.py"))
    t = ctx.tree("nightly_report.py")
    off = t is not None and any(isinstance(n, _ast.keyword) and n.arg == "verify" and isinstance(n.value, _ast.Constant) and n.value.value is False for n in _ast.walk(t))
    out.append((t is not None and not off, "TLS certificate verification is on (no verify=False)", ""))
    return out


@check("au-cicd")
def au_cicd(ctx):
    try:
        doc = yaml.safe_load(ctx.text(".gitlab-ci.yml") or "")
    except yaml.YAMLError as e:
        return [(False, ".gitlab-ci.yml is valid YAML", str(e).splitlines()[0])]
    if not isinstance(doc, dict):
        return [(False, ".gitlab-ci.yml is valid YAML", "The file must be a mapping of jobs.")]
    out = [(True, ".gitlab-ci.yml is valid YAML", "")]
    out.append((doc.get("stages") == ["lint", "test", "deploy"], "the stages are still lint, test, deploy", f"stages: {doc.get('stages')}"))
    ut = doc.get("unit-tests") if isinstance(doc.get("unit-tests"), dict) else {}
    script = ut.get("script") if isinstance(ut.get("script"), list) else [ut.get("script")] if ut.get("script") else []
    out.append((ut.get("stage") == "test" and ut.get("image") == "python:3.12-slim", "a unit-tests job runs in stage test with image python:3.12-slim", ""))
    out.append((any(isinstance(s, str) and "python -m unittest discover -s tests" in s for s in script), "unit-tests runs python -m unittest discover -s tests", f"script: {script}"))
    dep = doc.get("deploy-configs") if isinstance(doc.get("deploy-configs"), dict) else {}
    rules = dep.get("rules") if isinstance(dep.get("rules"), list) else []
    manual = any(isinstance(r, dict) and r.get("when") == "manual" and '$CI_COMMIT_BRANCH == "main"' in str(r.get("if", "")) for r in rules)
    out.append((manual, 'deploy-configs has when: manual in its rule for main', f"rules: {rules}"))
    out.append((dep.get("stage") == "deploy" and dep.get("script") == ["python deploy.py --all-sites"], "deploy-configs still deploys in stage deploy", ""))
    out.append((isinstance(doc.get("lint"), dict) and doc["lint"].get("stage") == "lint", "the lint job is still there", ""))
    return out


# ---------------- Chapter 5 ----------------

def _errors(xml_text):
    import xml.etree.ElementTree as ET
    ns = {"if": NS_IF}
    rows = []
    for i in ET.fromstring(xml_text).iterfind(".//if:interface", ns):
        n = int(i.findtext("if:statistics/if:in-errors", default="0", namespaces=ns))
        if n > 0:
            rows.append((i.findtext("if:name", namespaces=ns), n))
    rows.sort(key=lambda x: x[1], reverse=True)
    return [f"{a} {b}" for a, b in rows] + [f"Total input errors: {sum(b for _, b in rows)}"]


@check("au-netconf")
def au_netconf(ctx):
    r = ctx.run("errors.py")
    out = [ran(r, "errors.py")]
    ok, d = lines_match(r, _errors(ctx.text("counters.xml")))
    out.append((ok, "prints NAME IN_ERRORS (most first) and the total", d))
    other = (f'<rpc-reply xmlns="urn:ietf:params:xml:ns:netconf:base:1.0" message-id="9"><data><interfaces xmlns="{NS_IF}">'
             '<interface><name>Te1/1/1</name><statistics><in-errors>5</in-errors></statistics></interface>'
             '<interface><name>Te1/1/2</name><statistics><in-errors>0</in-errors></statistics></interface>'
             '<interface><name>Te1/1/3</name><statistics><in-errors>70</in-errors></statistics></interface>'
             '</interfaces></data></rpc-reply>')
    r2 = ctx.run("errors.py", files={"counters.xml": other})
    ok2, d2 = lines_match(r2, _errors(other), "With other counters, the output")
    out.append((ok2, "works on other counters too (nothing hard-coded)", d2 or crash_detail(r2)))
    return out


@check("au-drift")
def au_drift(ctx):
    intended = yaml.safe_load(ctx.text("intended.yaml"))["interfaces"]
    actual = {i["name"]: i for i in world.restconf_world()["interfaces"]}
    want_lines, drift = [], {}
    for name, w in intended.items():
        delta = {k: v for k, v in w.items() if actual[name].get(k) != v}
        if delta:
            drift[name] = delta
            want_lines.append(f"fixed {name}: {', '.join(sorted(delta))}")
        else:
            want_lines.append(f"in sync {name}")
    r1 = ctx.run("reconcile.py")
    out = [ran(r1, "reconcile.py")]
    ifs = {i["name"]: i for i in r1.state["restconf"]["interfaces"]}
    bad = [n for n, w in intended.items() if any(ifs[n].get(k) != v for k, v in w.items())]
    out.append((not bad, "every interface now matches intended.yaml", "Still different: " + ", ".join(bad)))
    patches = r1.calls(method="PATCH", host=RTR)
    targets = sorted(q["path"].rsplit("=", 1)[-1] for q in patches)
    out.append((targets == sorted(drift), f"PATCHes only the drifted interfaces ({', '.join(sorted(drift))})", f"PATCHed: {targets}"))
    exact = all(set(((q["json"] or {}).get("ietf-interfaces:interface") or {}).keys()) - {"name"} == set(drift.get(q["path"].rsplit("=", 1)[-1], {})) for q in patches)
    out.append((bool(patches) and exact, "each PATCH sends only the leaves that differ", ""))
    out.append((not [q for q in r1.requests if q["method"] in ("PUT", "POST", "DELETE")], "uses no PUT, POST or DELETE", ""))
    ok, d = lines_match(r1, want_lines)
    out.append((ok, "prints fixed/in sync for each interface, in the file's order", d))
    before = len(r1.requests)
    r2 = ctx.run("reconcile.py", keep=True)
    again = [q for q in r2.requests[before:] if q["method"] == "PATCH"]
    out.append((not r2.crashed() and not again and all(l.startswith("in sync") for l in r2.lines), "a second run PATCHes nothing and reports everything in sync",
                f"second run: {len(again)} PATCH(es)" if again else crash_detail(r2)))
    out.append(no_secrets(ctx, "reconcile.py"))
    return out


# ---------------- Chapter 6 ----------------

def _plan_problems(text):
    import ipaddress
    sites = yaml.safe_load(text)["sites"]
    seen, out = [], []
    for site, v in sites.items():
        net, gw = ipaddress.ip_network(v["subnet"]), ipaddress.ip_address(v["gateway"])
        if gw not in net:
            out.append(f"{site}: gateway {gw} is outside {net}")
        elif gw == net.network_address:
            out.append(f"{site}: gateway {gw} is the network address of {net}")
        elif gw == net.broadcast_address:
            out.append(f"{site}: gateway {gw} is the broadcast address of {net}")
        for other, onet in seen:
            if net.overlaps(onet):
                out.append(f"{site}: {net} overlaps {other} {onet}")
        seen.append((site, net))
    return out + [f"{len(out)} problems found"]


@check("au-subnets")
def au_subnets(ctx):
    r = ctx.run("check_plan.py")
    out = [ran(r, "check_plan.py")]
    ok, d = lines_match(r, _plan_problems(ctx.text("plan.yaml")))
    out.append((ok, "prints every problem in the specified order and the total", d))
    other = "sites:\n  AAA: {subnet: 192.168.0.0/23, gateway: 192.168.1.255}\n  BBB: {subnet: 192.168.1.0/24, gateway: 192.168.1.1}\n  CCC: {subnet: 172.16.5.0/24, gateway: 172.16.5.1}\n"
    r2 = ctx.run("check_plan.py", files={"plan.yaml": other})
    ok2, d2 = lines_match(r2, _plan_problems(other), "With another plan, the output")
    out.append((ok2, "works on another plan too (nothing hard-coded)", d2 or crash_detail(r2)))
    return out


# ---------------- Expansion Missions (Exam Blueprint Coverage) ----------------

@check("au-oop")
def au_oop(ctx):
    mod = ctx.load_module("device_mvc.py", "device_mvc")
    if isinstance(mod, BaseException):
        return [(False, "device_mvc.py imports without an error", repr(mod))]
    out = []
    cls = getattr(mod, "Device", None)
    loader = getattr(mod, "load_devices", None)
    formatter = getattr(mod, "format_unhealthy", None)
    out.append((isinstance(cls, type) and callable(loader) and callable(formatter),
                "device_mvc.py defines Device, load_devices() and format_unhealthy()", ""))
    if isinstance(cls, type):
        try:
            d_ok = cls("sw1", "MXP", "switch", "online")
            d_bad = cls("sw2", "LIN", "switch", "offline")
            methods_ok = (
                d_ok.is_healthy() is True
                and d_bad.is_healthy() is False
                and d_bad.summary() == "sw2 (LIN, switch): offline"
            )
            detail = "" if methods_ok else f"is_healthy={d_ok.is_healthy()!r}/{d_bad.is_healthy()!r}, summary={d_bad.summary()!r}"
        except Exception as e:  # noqa: BLE001
            methods_ok, detail = False, repr(e)
        out.append((methods_ok, "Device.is_healthy() and Device.summary() return the expected values", detail))
    if isinstance(cls, type) and callable(formatter):
        try:
            sample = [cls("z-ok", "MXP", "core", "online"), cls("b-ap", "LIN", "ap", "offline"), cls("a-sw", "BGY", "switch", "alerting")]
            got = formatter(sample)
            want = ["a-sw (BGY, switch): alerting", "b-ap (LIN, ap): offline"]
            fmt_ok = got == want
            detail = "" if fmt_ok else f"expected {want!r}, got {got!r}"
        except Exception as e:  # noqa: BLE001
            fmt_ok, detail = False, repr(e)
        out.append((fmt_ok, "format_unhealthy() filters unhealthy Device objects and sorts by hostname", detail))
    r1 = ctx.run("device_mvc.py")
    want1 = [
        "bgy-ms-02 (BGY, switch): offline",
        "fco-mr-04 (FCO, ap): offline",
        "lin-ms-02 (LIN, switch): alerting",
    ]
    out.append(ran(r1, "device_mvc.py"))
    ok1, d1 = lines_match(r1, want1)
    out.append((ok1, "prints sorted summaries for the unhealthy devices in devices.json", d1))
    other = json.dumps([
        {"hostname": "vce-ap-02", "site": "VCE", "role": "ap", "status": "offline"},
        {"hostname": "mxp-ok-01", "site": "MXP", "role": "core", "status": "online"},
        {"hostname": "trn-rtr-01", "site": "TRN", "role": "core", "status": "degraded"},
    ])
    r2 = ctx.run("device_mvc.py", files={"devices.json": other})
    ok2, d2 = lines_match(r2, ["trn-rtr-01 (TRN, core): degraded", "vce-ap-02 (VCE, ap): offline"], "With another devices.json, the output")
    out.append((ok2 and not r2.crashed(), "works on a different inventory file too", d2 or crash_detail(r2)))
    return out


@check("au-git-rollback")
def au_git_rollback(ctx):
    srv = _server(ctx, "edge-acls.git")
    repo = _repo(ctx, "edge-acls")
    log = srv["log"]["main"] if srv else []
    out = [(len(log) >= 4, "main on the server has a new forward commit (history not rewritten)", f"{len(log)} commit(s) on main")]
    tip_cfg = log[0]["files"].get("acl.cfg", "") if log else ""
    out.append(("permit ip any any" not in tip_cfg, "acl.cfg on main no longer allows 'permit ip any any'", "5 permit ip any any is still present." if "permit ip any any" in tip_cfg else ""))
    has_base = (
        "10 permit tcp 10.0.10.0 0.0.0.255 any eq 443" in tip_cfg
        and "20 permit tcp 10.0.10.0 0.0.0.255 any eq 22" in tip_cfg
        and "25 permit udp host 10.0.0.51 any eq 161" in tip_cfg
        and "30 deny ip any any log" in tip_cfg
    )
    out.append((has_base, "Marco's SNMP rule (10.0.0.51) and baseline rules are preserved in acl.cfg", ""))
    msgs = [c["message"].split("\n")[0] for c in log]
    audit_ok = (
        "Add baseline management ACL" in msgs
        and "Allow monitoring host 10.0.0.51 for SNMP" in msgs
        and "Allow emergency lab access" in msgs
    )
    out.append((audit_ok, "earlier commits remain intact in main's audit log", ""))
    clean = False
    if repo and log:
        head_files = log[0]["files"]
        work_acl = ctx.files.get("edge-acls/acl.cfg")
        idx_acl = repo["index"].get("acl.cfg")
        clean = repo["head"] == srv["branches"]["main"] and work_acl == head_files.get("acl.cfg") and idx_acl == head_files.get("acl.cfg")
    out.append((clean, "local edge-acls repo matches origin/main with a clean working tree", "Commit and git push after restoring acl.cfg."))
    return out


@check("au-webex-webhook")
def au_webex_webhook(ctx):
    r1 = ctx.run("register_webhook.py")
    out = [ran(r1, "register_webhook.py")]
    hooks = r1.state["webex"]["webhooks"]
    target = next((h for h in hooks if h.get("name") == "Halcyon NOC Messages"), None)
    posts = r1.calls(method="POST", host="webexapis.com", path="/v1/webhooks")
    out.append((len(posts) == 1 and posts[0]["status"] == 200, "creates the webhook on the first run (POST /v1/webhooks -> 200)",
                f"{len(posts)} POST(s); statuses {[p['status'] for p in posts]}"))
    fields_ok = (
        target is not None
        and target.get("targetUrl") == "https://bot.halcyon-freight.example/hooks/webex"
        and target.get("resource") == "messages"
        and target.get("event") == "created"
        and target.get("secret") == K["WEBHOOK_SECRET"]
    )
    out.append((fields_ok, "webhook targets the bot URL for messages/created with WEBHOOK_SECRET", json.dumps(target) if target else "Webhook not found."))
    ok1, d1 = lines_match(r1, [f"created {target['id']}"] if target else ["created <id>"])
    out.append((ok1, "first run prints created <id>", d1))
    before = len(r1.requests)
    r2 = ctx.run("register_webhook.py", keep=True)
    again_posts = [q for q in r2.requests[before:] if q["method"] == "POST"]
    ok2, d2 = lines_match(r2, [f"exists {target['id']}"] if target else ["exists <id>"], "Second run output")
    out.append((not r2.crashed() and not again_posts and ok2, "second run makes no POST and prints exists <id> (idempotent)",
                d2 or (f"{len(again_posts)} duplicate POST(s)" if again_posts else crash_detail(r2))))
    out.append(no_secrets(ctx, "register_webhook.py"))
    return out


@check("au-catc-task")
def au_catc_task(ctx):
    unreach = sorted([d for d in world.catalyst_world()["devices"] if d["reachabilityStatus"] == "Unreachable"], key=lambda d: d["hostname"])
    want_ids = [d["id"] for d in unreach]
    want_lines = [d["hostname"] for d in unreach] + [f"Device resync succeeded for {len(unreach)} device(s)"]
    r = ctx.run("catc_resync.py")
    out = [ran(r, "catc_resync.py")]
    toks = r.calls(method="POST", host=CATC, path="/dna/system/api/v1/auth/token")
    out.append((len(toks) == 1 and toks[0]["status"] == 200, "requests one auth token with Basic auth", ""))
    syncs = r.calls(method="PUT", host=CATC, path="/dna/intent/api/v1/network-device/sync")
    out.append((len(syncs) == 1 and syncs[0]["status"] == 202 and syncs[0]["json"] == want_ids,
                f"sends PUT /network-device/sync with the {len(want_ids)} sorted Unreachable device IDs (202)",
                f"PUT payload: {syncs[0]['json'] if syncs else '(none)'}"))
    polls = [q for q in r.calls(method="GET", host=CATC) if q["path"].startswith("/dna/intent/api/v1/task/")]
    out.append((len(polls) >= 2 and sum(r.sleeps) >= 4 and polls[-1]["status"] == 200,
                "polls /dna/intent/api/v1/task/{taskId} with sleep until endTime is set",
                f"{len(polls)} poll(s), slept {sum(r.sleeps):g}s"))
    ok, d = lines_match(r, want_lines)
    out.append((ok, "prints sorted hostnames and the completed task progress message", d))
    out.append(no_secrets(ctx, "catc_resync.py"))
    return out


@check("au-meraki-vlans")
def au_meraki_vlans(ctx):
    lin_net = "N_668105202"
    target = yaml.safe_load(ctx.text("lin_target.yaml"))["vlans"]
    r1 = ctx.run("lin_vlans.py")
    out = [ran(r1, "lin_vlans.py")]
    out.append((bool(meraki_calls(r1, f"/organizations/{ORG}/networks", "GET")), "looks up LIN Depot's network ID dynamically via /organizations/804137/networks", ""))
    final_vl = {v["id"]: v for v in r1.state["meraki"]["vlans"][lin_net]}
    want_vl = {str(v["id"]): v for v in target}
    matched = (
        set(final_vl) == set(want_vl)
        and all(final_vl[k]["name"] == want_vl[k]["name"] and final_vl[k]["subnet"] == want_vl[k]["subnet"] and final_vl[k]["applianceIp"] == want_vl[k]["applianceIp"] for k in want_vl)
    )
    out.append((matched, "LIN Depot VLANs now match lin_target.yaml (10 Corporate, 20 Scanners, stale 99 removed)", "Final VLANs: " + json.dumps(list(final_vl.values()))))
    puts = meraki_calls(r1, f"/networks/{lin_net}/appliance/vlans/10", "PUT")
    posts = meraki_calls(r1, f"/networks/{lin_net}/appliance/vlans", "POST")
    dels = meraki_calls(r1, f"/networks/{lin_net}/appliance/vlans/99", "DELETE")
    out.append((any(p["status"] == 200 for p in puts) and any(p["status"] == 201 for p in posts) and any(p["status"] == 204 for p in dels),
                "uses PUT on VLAN 10, POST on VLAN 20, and DELETE on VLAN 99",
                f"PUT={len(puts)} POST={len(posts)} DELETE={len(dels)}"))
    ok1, d1 = lines_match(r1, ["updated 10", "created 20", "deleted 99"])
    out.append((ok1, "prints updated 10, created 20, deleted 99 sorted by VLAN ID", d1))
    before = len(r1.requests)
    r2 = ctx.run("lin_vlans.py", keep=True)
    again = r2.requests[before:]
    writes = [q for q in again if q["method"] in ("POST", "PUT", "DELETE")]
    ok2, d2 = lines_match(r2, ["ok 10", "ok 20"], "Second run output")
    out.append((not r2.crashed() and not writes and ok2, "second run makes zero writes and prints ok 10, ok 20",
                d2 or (f"{len(writes)} write(s)" if writes else crash_detail(r2))))
    out.append(no_secrets(ctx, "lin_vlans.py"))
    return out


@check("au-restconf-crud")
def au_restconf_crud(ctx):
    r1 = ctx.run("loopback.py")
    out = [ran(r1, "loopback.py")]
    ifs = {i["name"]: i for i in r1.state["restconf"]["interfaces"]}
    lo50 = ifs.get("Loopback50")
    addrs = (lo50 or {}).get("ietf-ip:ipv4", {}).get("address", [])
    lo50_ok = (
        lo50 is not None
        and lo50.get("enabled") is True
        and lo50.get("description") == "NetOps Probe"
        and addrs == [{"ip": "10.255.50.1", "netmask": "255.255.255.255"}]
    )
    out.append((lo50_ok and "Loopback99" not in ifs, "Loopback50 exists with IP 10.255.50.1/255.255.255.255 and Loopback99 is deleted", json.dumps(lo50) if lo50 else "No Loopback50"))
    posts1 = r1.calls(method="POST", host=RTR, path="/restconf/data/ietf-interfaces:interfaces")
    dels1 = [q for q in r1.calls(method="DELETE", host=RTR) if q["path"].endswith("interface=Loopback99")]
    out.append((any(p["status"] == 201 for p in posts1) and any(d["status"] == 204 for d in dels1),
                "first run POSTs Loopback50 (201) and DELETEs Loopback99 (204)",
                f"POST={[p['status'] for p in posts1]} DELETE={[d['status'] for d in dels1]}"))
    ok1, d1 = lines_match(r1, ["Loopback50 True 10.255.50.1"])
    out.append((ok1, "prints Loopback50 True 10.255.50.1 from the final GET", d1))
    before = len(r1.requests)
    r2 = ctx.run("loopback.py", keep=True)
    again = r2.requests[before:]
    posts2 = [q for q in again if q["method"] == "POST"]
    puts2 = [q for q in again if q["method"] == "PUT" and q["path"].endswith("interface=Loopback50")]
    dels2 = [q for q in again if q["method"] == "DELETE" and q["path"].endswith("interface=Loopback99")]
    ok2, d2 = lines_match(r2, ["Loopback50 True 10.255.50.1"], "Second run output")
    out.append((not r2.crashed() and any(p["status"] == 409 for p in posts2) and any(p["status"] in (200, 204) for p in puts2) and any(d["status"] == 404 for d in dels2) and ok2,
                "second run handles POST 409 -> PUT fallback and DELETE 404 without crashing",
                d2 or (crash_detail(r2) if r2.crashed() else f"POST={[p['status'] for p in posts2]} PUT={[p['status'] for p in puts2]} DELETE={[d['status'] for d in dels2]}")))
    out.append(no_secrets(ctx, "loopback.py"))
    return out


@check("au-concurrent")
def au_concurrent(ctx):
    from collections import Counter
    mod = ctx.load_module("fast_inventory.py", "fast_inventory")
    if isinstance(mod, BaseException):
        return [(False, "fast_inventory.py imports without an error", repr(mod))]
    out = [(isinstance(getattr(mod, "MerakiClient", None), type), "defines the MerakiClient class", "")]
    t = ctx.tree("fast_inventory.py")
    out.append((uses_call(t, "Session") or uses_call(t, "requests.Session"), "uses requests.Session() inside MerakiClient", "Instantiate self.session = requests.Session() in MerakiClient."))
    r = ctx.run("fast_inventory.py")
    out.append(ran(r, "fast_inventory.py"))
    org_gets = [q for q in meraki_calls(r, f"/organizations/{ORG}/devices", "GET") if not q["path"].endswith("/statuses")]
    net_gets = [q for q in meraki_calls(r, "/networks/", "GET") if q["path"].endswith("/devices")]
    first_pp = org_gets[0]["query"].get("perPage", [""])[0] if org_gets else ""
    out.append((len(org_gets) == 3 and first_pp == "50" and not net_gets,
                "uses org-wide GET /organizations/804137/devices?perPage=50 (3 paged calls, 0 per-network calls)",
                f"org calls={len(org_gets)} (first perPage={first_pp!r}), per-network calls={len(net_gets)}"))
    counts = Counter(d["model"] for d in world.meraki_world()["devices"])
    want = [f"{model} {n}" for model, n in sorted(counts.items())]
    ok, d = lines_match(r, want)
    out.append((ok, f"prints MODEL COUNT for all {len(world.meraki_world()['devices'])} devices sorted by model", d))
    out.append(no_secrets(ctx, "fast_inventory.py"))
    return out


def _trunk_audit(text):
    data = yaml.safe_load(text)
    out = []
    for link in data.get("trunks", []):
        if link["a_native"] != link["b_native"]:
            out.append(f"{link['id']}: native mismatch ({link['a_native']} vs {link['b_native']})")
        diff = sorted(set(link["a_allowed"]) ^ set(link["b_allowed"]))
        if diff:
            out.append(f"{link['id']}: allowed mismatch ({','.join(str(v) for v in diff)})")
    counts = {"701f53": 0, "a45e60": 0, "other": 0}
    for row in data.get("mac_table", []):
        raw = str(row["mac"])
        digits = raw.replace(":", "").replace("-", "").replace(".", "").lower()
        if len(digits) == 12 and all(ch in "0123456789abcdef" for ch in digits):
            oui = digits[:6]
            counts[oui if oui in ("701f53", "a45e60") else "other"] += 1
        else:
            out.append(f"INVALID MAC: {row['port']} {raw}")
    out.append(f"OUI 70:1f:53: {counts['701f53']}")
    out.append(f"OUI a4:5e:60: {counts['a45e60']}")
    out.append(f"OUI other: {counts['other']}")
    return out


@check("au-trunks")
def au_trunks(ctx):
    r1 = ctx.run("switch_audit.py")
    out = [ran(r1, "switch_audit.py")]
    ok1, d1 = lines_match(r1, _trunk_audit(ctx.text("topology.yaml")))
    out.append((ok1, "reports every trunk mismatch, invalid MAC, and OUI total on topology.yaml", d1))
    other = (
        "trunks:\n"
        "  - {id: LNK-TRN-01, a_port: trn-1 Gi1/0/1, a_native: 10, a_allowed: [10, 20], b_port: trn-2 Gi1/0/2, b_native: 20, b_allowed: [10, 30]}\n"
        "mac_table:\n"
        "  - {port: trn-2 Gi1/0/5, vlan: 10, mac: 701f.5311.2233}\n"
        "  - {port: trn-2 Gi1/0/6, vlan: 10, mac: bad-mac}\n"
    )
    r2 = ctx.run("switch_audit.py", files={"topology.yaml": other})
    ok2, d2 = lines_match(r2, _trunk_audit(other), "With another topology.yaml, the output")
    out.append((ok2 and not r2.crashed(), "works on a different topology.yaml too (nothing hard-coded)", d2 or crash_detail(r2)))
    return out


def _gql_offline_lines(state):
    nets = {n["id"]: n["name"].split()[0] for n in state["meraki"]["networks"]}
    site_codes = {s["code"] for s in state["internal"]["sites"]}
    off = {s["serial"] for s in state["meraki"]["statuses"] if s["status"] == "offline"}
    rows = []
    for d in state["meraki"]["devices"]:
        code = nets.get(d["networkId"], "")
        if code in site_codes and d["serial"] in off:
            rows.append((code, d["name"], d["model"]))
    return [f"{c}: {n} ({m})" for c, n, m in sorted(rows)]


@check("au-graphql")
def au_graphql(ctx):
    r1 = ctx.run("offline_gql.py")
    out = [ran(r1, "offline_gql.py")]
    gql_calls = r1.calls(method="POST", host="api.halcyon-freight.example", path="/api/v2/graphql")
    other_calls = [q for q in r1.requests if not (q["host"] == "api.halcyon-freight.example" and q["path"] == "/api/v2/graphql")]
    out.append((len(gql_calls) == 1 and gql_calls[0]["status"] == 200 and not other_calls,
                "sends one POST /api/v2/graphql request (200) and zero extra REST calls",
                f"graphql calls={len(gql_calls)}, other calls={len(other_calls)}"))
    no_overfetch = False
    if gql_calls:
        try:
            body = json.loads(gql_calls[0]["responseBody"])
        except ValueError:
            body = {}
        sites = (body.get("data") or {}).get("sites")
        if isinstance(sites, list) and not body.get("errors"):
            site_keys = {k for s in sites if isinstance(s, dict) for k in s}
            dev_keys = {k for s in sites if isinstance(s, dict) for d in (s.get("devices") or []) if isinstance(d, dict) for k in d}
            no_overfetch = (
                bool(dev_keys)
                and site_keys <= {"code", "devices"}
                and dev_keys <= {"name", "model"}
            )
    out.append((no_overfetch, "selects only code and nested devices { name model } (no over-fetching)",
                "Query only sites { code devices(status: \"offline\") { name model } } without unused fields."))
    ok1, d1 = lines_match(r1, _gql_offline_lines(r1.state))
    out.append((ok1, "prints sorted SITE: NAME (MODEL) lines for every offline device", d1))
    r2 = ctx.run("offline_gql.py", scenario={"meraki.offline": ["mxp-ms-01", "vce-mr-02"]})
    ok2, d2 = lines_match(r2, ["MXP: mxp-ms-01 (MS390-48UX)", "VCE: vce-mr-02 (MR46)"], "With different offline devices, the output")
    out.append((not r2.crashed() and ok2, "adapts to changing device statuses dynamically (nothing hard-coded)", d2 or crash_detail(r2)))
    out.append(no_secrets(ctx, "offline_gql.py"))
    return out


def _expected_router_lines(r):
    lines = [f"hostname {r['hostname']}", "!"]
    for srv in r["ntp_servers"]:
        lines.append(f"ntp server {srv}")
    lines += [
        "!",
        "interface Loopback0",
        f" ip address {r['loopback']} 255.255.255.255",
        "!",
        f"interface {r['uplink']['name']}",
        f" description {r['uplink']['desc']}",
        f" ip address {r['uplink']['ip']} {r['uplink']['mask']}",
        " shutdown" if r["uplink"]["shutdown"] else " no shutdown",
        "!",
    ]
    for v in r["vlans"]:
        lines += [f"vlan {v['id']}", f" name {str(v['name']).upper()}", "!"]
    lines.append("end")
    return lines


@check("au-jinja")
def au_jinja(ctx):
    routers = yaml.safe_load(ctx.text("sites.yaml"))["routers"]
    r1 = ctx.run("render_configs.py")
    out = [ran(r1, "render_configs.py")]
    t = ctx.tree("render_configs.py")
    out.append((imports(t, "jinja2") and imports(t, "yaml"), "render_configs.py imports jinja2 and yaml", "Use jinja2 Environment + FileSystemLoader and yaml.safe_load."))
    ok1, d1 = lines_match(r1, [f"rendered {r['hostname']}" for r in routers])
    out.append((ok1, "prints rendered <hostname> in sites.yaml order", d1))
    bad_cfgs = []
    for router in routers:
        txt = read_lab(f"out/{router['hostname']}.cfg")
        if txt is None:
            bad_cfgs.append(f"out/{router['hostname']}.cfg missing")
            continue
        if "{{" in txt or "{%" in txt or "{#" in txt:
            bad_cfgs.append(f"out/{router['hostname']}.cfg still contains unrendered Jinja tags")
            continue
        got_lines = [line.rstrip() for line in txt.splitlines() if line.strip()]
        want_lines = _expected_router_lines(router)
        if got_lines != want_lines:
            diff_idx = next((i for i, (g, w) in enumerate(zip(got_lines, want_lines)) if g != w), min(len(got_lines), len(want_lines)))
            g_ex = got_lines[diff_idx] if diff_idx < len(got_lines) else "<EOF>"
            w_ex = want_lines[diff_idx] if diff_idx < len(want_lines) else "<EOF>"
            bad_cfgs.append(f"out/{router['hostname']}.cfg line {diff_idx + 1}: expected {w_ex!r}, got {g_ex!r}")
    out.append((not bad_cfgs, "renders every out/<hostname>.cfg cleanly with NTP, no/shutdown, and uppercase VLAN names", "; ".join(bad_cfgs[:2])))
    other_yaml = (
        "routers:\n"
        "  - hostname: vce-rtr-01\n"
        "    loopback: 10.255.0.16\n"
        "    ntp_servers: [10.0.0.124]\n"
        "    uplink:\n"
        "      name: GigabitEthernet0/0/2\n"
        "      desc: WAN to Venice\n"
        "      ip: 10.0.255.13\n"
        "      mask: 255.255.255.252\n"
        "      shutdown: true\n"
        "    vlans:\n"
        "      - {id: 90, name: Yard}\n"
    )
    r2 = ctx.run("render_configs.py", files={"sites.yaml": other_yaml})
    vce_cfg = read_lab("out/vce-rtr-01.cfg")
    vce_ok = not r2.crashed() and vce_cfg is not None and [l.rstrip() for l in vce_cfg.splitlines() if l.strip()] == _expected_router_lines(yaml.safe_load(other_yaml)["routers"][0])
    out.append((vce_ok, "renders a different sites.yaml dynamically (nothing hard-coded)", crash_detail(r2) if r2.crashed() else ("out/vce-rtr-01.cfg mismatch" if not vce_ok else "")))
    ctx.run("render_configs.py")
    return out


def _ipv6_problems(text):
    import ipaddress
    sites = yaml.safe_load(text)["sites"]
    problems, seen = [], []
    for site, cfg in sites.items():
        site_net = ipaddress.ip_network(cfg["site_block"])
        for v in cfg["vlans"]:
            vid = v["id"]
            net = ipaddress.ip_network(v["prefix"])
            gw = ipaddress.ip_address(v["gateway"])
            nh = ipaddress.ip_address(v["next_hop"])
            if net.version != 6 or net.prefixlen != 64:
                problems.append(f"{site} VLAN {vid}: prefix {net} is not a /64")
            if net.version == 6 and not net.subnet_of(site_net):
                problems.append(f"{site} VLAN {vid}: prefix {net} is outside site block {site_net}")
            if gw not in net:
                problems.append(f"{site} VLAN {vid}: gateway {gw} is outside {net}")
            elif gw == net.network_address:
                problems.append(f"{site} VLAN {vid}: gateway {gw} is the subnet-router address of {net}")
            if not nh.is_link_local:
                problems.append(f"{site} VLAN {vid}: next_hop {nh} must be link-local (fe80::/10)")
            for other, ovid, onet in seen:
                if net.overlaps(onet):
                    problems.append(f"{site} VLAN {vid}: {net} overlaps {other} (VLAN {ovid})")
            seen.append((site, vid, net))
    return problems + [f"{len(problems)} problems found"]


@check("au-ipv6")
def au_ipv6(ctx):
    r1 = ctx.run("check_ipv6.py")
    out = [ran(r1, "check_ipv6.py")]
    out.append((imports(ctx.tree("check_ipv6.py"), "ipaddress"), "uses Python's ipaddress module", "Import ipaddress to parse IPv6Network and IPv6Address."))
    ok1, d1 = lines_match(r1, _ipv6_problems(ctx.text("ipv6_plan.yaml")))
    out.append((ok1, "reports every prefix size, block boundary, gateway, link-local, and overlap error", d1))
    other = (
        "sites:\n"
        "  TRN:\n"
        "    site_block: 2001:db8:15::/48\n"
        "    vlans:\n"
        "      - {id: 10, name: Corp, prefix: '2001:db8:15:10::/64', gateway: '2001:db8:15:10::1', next_hop: 'fe80::1'}\n"
        "      - {id: 20, name: Dock, prefix: '2001:db8:15:2000::/56', gateway: '2001:db8:15:2000::1', next_hop: 'fc00::1'}\n"
    )
    r2 = ctx.run("check_ipv6.py", files={"ipv6_plan.yaml": other})
    ok2, d2 = lines_match(r2, _ipv6_problems(other), "With another ipv6_plan.yaml, the output")
    out.append((not r2.crashed() and ok2, "works on a different ipv6_plan.yaml too (nothing hard-coded)", d2 or crash_detail(r2)))
    return out


@check("au-observer")
def au_observer(ctx):
    mod = ctx.load_module("observer.py", "observer")
    if isinstance(mod, BaseException):
        return [(False, "observer.py imports without an error", repr(mod))]
    bus_cls = getattr(mod, "EventBus", None)
    if not isinstance(bus_cls, type):
        return [(False, "defines the EventBus class", "Keep class EventBus in observer.py.")]
    out = [(True, "defines the EventBus class", "")]
    bus = bus_cls()
    seen_a, seen_b, other_topic = [], [], []
    ha = lambda p: seen_a.append(p["n"])  # noqa: E731
    hb = lambda p: seen_b.append(p["n"])  # noqa: E731
    hc = lambda p: other_topic.append(p["n"])  # noqa: E731
    try:
        bus.subscribe("link.up", ha)
        bus.subscribe("link.up", hb)
        bus.subscribe("link.up", ha)  # duplicate
        bus.subscribe("bgp.down", hc)
        bus.publish("link.up", {"n": 1})
        bus.unsubscribe("link.up", hb)
        bus.unsubscribe("link.up", hb)  # removing twice must not fail
        bus.publish("link.up", {"n": 2})
        bus.publish("unregistered", {"n": 99})
        behavior_ok = (seen_a == [1, 2] and seen_b == [1] and other_topic == [])
        detail = "" if behavior_ok else f"got seen_a={seen_a}, seen_b={seen_b}, other={other_topic}"
    except Exception as e:  # noqa: BLE001
        behavior_ok = False
        detail = repr(e)
    out.append((behavior_ok, "subscribe (deduplicated), publish (per event topic), and unsubscribe work cleanly", detail))
    r = ctx.run("observer.py")
    out.append(ran(r, "observer.py"))
    want = [
        "LOG mxp-core-01 Te1/1/1 -> LOS",
        "PAGE on-call for mxp-core-01 (LOS)",
        "LOG bgy-dist-01 Gi1/0/48 -> admin-down",
    ]
    ok, d = lines_match(r, want)
    out.append((ok, "the sample script notifies deduplicated subscribers then stops paging after unsubscribe", d))
    return out


OAUTH_EXPIRY_PROBE = """import os, time
from oauth_sync import OAuthDeploymentClient
c = OAuthDeploymentClient(os.environ["OAUTH_CLIENT_ID"], os.environ["OAUTH_CLIENT_SECRET"])
d1 = [x["id"] for x in sorted(c.get_deployments(status="drifted"), key=lambda r: r["id"])]
time.sleep(65)
d2 = [x["id"] for x in sorted(c.get_deployments(status="synced"), key=lambda r: r["id"])]
print("DRIFTED:", ",".join(d1))
print("SYNCED:", ",".join(d2))
"""


@check("au-openapi-oauth")
def au_openapi_oauth(ctx):
    r1 = ctx.run("oauth_sync.py")
    out = [ran(r1, "oauth_sync.py")]
    t = ctx.tree("oauth_sync.py")
    out.append((imports(t, "yaml") and uses_call(t, "safe_load"), "parses openapi.yaml with yaml.safe_load()", "Read tokenUrl and paths from openapi.yaml using yaml.safe_load()."))
    want_drifted = [
        f"{d['id']} {d['site']} {d['template']} {d['version']} {d['status']}"
        for d in sorted(world.internal_world()["deployments"], key=lambda x: x["id"])
        if d["status"] == "drifted"
    ]
    ok1, d1 = lines_match(r1, want_drifted)
    out.append((ok1, "prints all drifted deployments sorted by ID", d1))
    toks1 = r1.calls(method="POST", host="api.halcyon-freight.example", path="/api/v2/oauth/token")
    deps1 = r1.calls(method="GET", host="api.halcyon-freight.example", path="/api/v2/oauth/deployments")
    out.append((any(q["status"] == 200 for q in toks1) and any(q["status"] == 200 and q["headers"].get("authorization", "").startswith("Bearer ") for q in deps1),
                "fetches an OAuth 2.0 Bearer token and calls GET /oauth/deployments",
                f"token calls={len(toks1)} {[q['status'] for q in toks1]}, deployment calls={len(deps1)} {[q['status'] for q in deps1]}"))
    swapped = [
        {"id": "dep-vce-wan", "site": "VCE", "template": "iosxe-edge-v4", "version": "17.12.4", "status": "drifted"},
        {"id": "dep-nap-core", "site": "NAP", "template": "cat-dist-v3", "version": "17.12.4", "status": "synced"},
    ]
    r2 = ctx.run("hidden_oauth.py", files={"hidden_oauth.py": OAUTH_EXPIRY_PROBE}, scenario={"internal.deployments": swapped})
    toks2 = r2.calls(method="POST", host="api.halcyon-freight.example", path="/api/v2/oauth/token")
    deps2 = r2.calls(method="GET", host="api.halcyon-freight.example", path="/api/v2/oauth/deployments")
    expired_seen = any(q["status"] == 401 for q in deps2)
    ok2, d2 = lines_match(r2, ["DRIFTED: dep-vce-wan", "SYNCED: dep-nap-core"], "After token expiry, output")
    out.append((not r2.crashed() and ok2 and len([q for q in toks2 if q["status"] == 200]) >= 2 and expired_seen,
                "handles 401 token expiry by requesting a new token and retrying against dynamic deployments",
                d2 or crash_detail(r2) if r2.crashed() else f"tokens={len(toks2)}, 401_seen={expired_seen}"))
    out.append(no_secrets(ctx, "oauth_sync.py"))
    return out


def _expected_rpc_lines(targets_yaml, port_checks):
    targets = yaml.safe_load(targets_yaml)["targets"]
    lines = []
    for t in targets:
        dev, port = t["device"], t["port"]
        if dev not in port_checks:
            lines.append(f"{dev} {port}: ERROR -32001 Unknown device {dev!r}")
        elif port not in port_checks[dev]:
            lines.append(f"{dev} {port}: ERROR -32002 Unknown port {port!r} on {dev}")
        else:
            info = port_checks[dev][port]
            st = "up" if info["up"] else "down"
            lines.append(f"{dev} {port}: {st} crc={info['crcErrors']} speed={info['speedMbps']}")
    return lines


@check("au-rpc")
def au_rpc(ctx):
    r1 = ctx.run("rpc_probe.py")
    out = [ran(r1, "rpc_probe.py")]
    rpcs = r1.calls(method="POST", host="api.halcyon-freight.example", path="/api/v2/rpc")
    ping_ok = any(isinstance(q.get("json"), dict) and q["json"].get("method") == "system.ping" and q["status"] == 200 for q in rpcs)
    batch_reqs = [q for q in rpcs if isinstance(q.get("json"), list)]
    out.append((ping_ok and len(batch_reqs) == 1 and len(rpcs) <= 2,
                "calls system.ping then sends all port checks in ONE JSON-RPC 2.0 batch POST",
                f"rpc posts={len(rpcs)}, ping_ok={ping_ok}, batch_calls={len(batch_reqs)}"))
    ok1, d1 = lines_match(r1, _expected_rpc_lines(ctx.text("targets.yaml"), world.internal_world()["port_checks"]))
    out.append((ok1, "prints port status lines and handles JSON-RPC error objects cleanly", d1))
    other_targets = "targets:\n  - device: vce-edge-01\n    port: Gi0/0/1\n  - device: mxp-core-01\n    port: Te1/1/1\n  - device: vce-edge-01\n    port: missing\n"
    other_checks = {
        "vce-edge-01": {"Gi0/0/1": {"up": True, "crcErrors": 7, "speedMbps": 1000}},
        "mxp-core-01": {"Te1/1/1": {"up": False, "crcErrors": 0, "speedMbps": 0}},
    }
    r2 = ctx.run("rpc_probe.py", files={"targets.yaml": other_targets}, scenario={"internal.port_checks": other_checks})
    ok2, d2 = lines_match(r2, _expected_rpc_lines(other_targets, other_checks), "With different targets, the output")
    out.append((not r2.crashed() and ok2, "adapts dynamically to different targets.yaml and RPC responses", d2 or crash_detail(r2)))
    out.append(no_secrets(ctx, "rpc_probe.py"))
    return out


@check("au-sqli")
def au_sqli(ctx):
    import sqlite3
    mod = ctx.load_module("portal_db.py", "portal_db")
    if isinstance(mod, BaseException):
        return [(False, "portal_db.py imports without an error", repr(mod))]
    search = getattr(mod, "search_devices", None)
    render = getattr(mod, "render_status_table", None)
    if not callable(search) or not callable(render):
        return [(False, "defines search_devices() and render_status_table()", "")]
    out = []
    conn = sqlite3.connect(":memory:")
    conn.execute("CREATE TABLE devices (site TEXT, hostname TEXT, ip TEXT, description TEXT)")
    conn.executemany(
        "INSERT INTO devices (site, hostname, ip, description) VALUES (?, ?, ?, ?)",
        [
            ("VCE", "vce-ms-02", "10.16.0.12", "Floor <img src=x onerror=\"alert(1)\"> & 'test'"),
            ("VCE", "vce-core-01", "10.16.0.1", "Uplink"),
            ("NAP", "nap-edge-01", "10.17.0.1", "WAN"),
        ],
    )
    try:
        good = search(conn, "VCE")
        inj1 = search(conn, "x' OR '1'='1")
        inj2 = search(conn, "VCE'; DROP TABLE devices;--")
        nap = search(conn, "NAP")
        sqli_ok = (
            good == [("vce-core-01", "10.16.0.1", "Uplink"), ("vce-ms-02", "10.16.0.12", "Floor <img src=x onerror=\"alert(1)\"> & 'test'")]
            and inj1 == []
            and inj2 == []
            and len(nap) == 1
        )
        sqli_detail = "" if sqli_ok else f"good={good!r}, inj1={inj1!r}, inj2={inj2!r}, nap={nap!r}"
    except Exception as e:  # noqa: BLE001
        sqli_ok = False
        sqli_detail = f"search_devices raised {e!r} (parameterized queries never choke on quotes)"
    out.append((sqli_ok, "search_devices() uses parameterized SQL so quotes and ' OR '1'='1 return zero rows", sqli_detail))

    try:
        html_out = render(good if sqli_ok else [("h1", "1.1.1.1", "<script>alert(1)</script>")])
        xss_ok = (
            "<script" not in html_out.lower()
            and "<img" not in html_out.lower()
            and "&lt;img" in html_out
            and "&amp;" in html_out
            and html_out.startswith("<tr><td>vce-core-01</td>")
        )
        xss_detail = "" if xss_ok else f"Rendered HTML was not safely escaped: {html_out[:120]!r}"
    except Exception as e:  # noqa: BLE001
        xss_ok = False
        xss_detail = repr(e)
    out.append((xss_ok, "render_status_table() HTML-escapes cell content with html.escape(..., quote=True)", xss_detail))

    r = ctx.run("portal_db.py")
    out.append(ran(r, "portal_db.py"))
    out.append(("MXP rows: 2" in r.lines and "SQLi rows: 0" in r.lines and "&lt;script&gt;" in r.out and "<script>" not in r.out,
                "__main__ prints MXP rows: 2, SQLi rows: 0, and escaped HTML", r.out.strip()))
    return out


