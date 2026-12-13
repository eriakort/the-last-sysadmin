// Reference solutions for the Automation Sysadmin missions. Only the tests
// load this file (it is not served to learners): each solution is a list of
// steps, { write: {path: text} } or { sh: 'command line' }, run through the
// real lab shell and Python, after which every check must pass.
'use strict';

const S = String.raw;

module.exports = {
  'au-json': [{ write: { 'scanners.py': S`import json

with open("inventory.json") as f:
    devices = json.load(f)

names = [d["hostname"] for d in devices if d["role"] == "scanner" and d["site"] == "MXP"]
for name in sorted(names):
    print(name)
` } }, { sh: 'python scanners.py' }],

  'au-yaml': [{ write: { 'convert.py': S`import json

import yaml

with open("vlans.yaml") as f:
    plan = yaml.safe_load(f)

rows = []
for site, vlans in plan["sites"].items():
    for v in vlans:
        rows.append({"site": site, "vlan": v["id"], "name": v["name"], "subnet": v["subnet"]})
rows.sort(key=lambda r: (r["site"], r["vlan"]))

with open("vlans.json", "w") as f:
    json.dump(rows, f, indent=2)
print(f"Wrote {len(rows)} VLANs")
` } }, { sh: 'python convert.py' }],

  'au-xml': [{ write: { 'down.py': S`import xml.etree.ElementTree as ET

NS = {"if": "urn:ietf:params:xml:ns:yang:ietf-interfaces"}
root = ET.parse("interfaces.xml").getroot()
for intf in root.findall(".//if:interface", NS):
    enabled = intf.findtext("if:enabled", namespaces=NS)
    oper = intf.findtext("if:oper-status", namespaces=NS)
    if enabled == "true" and oper == "down":
        print(f"{intf.findtext('if:name', namespaces=NS)} ({intf.findtext('if:description', namespaces=NS)})")
` } }],

  'au-functions': [{ write: {
    'netutils.py': S`"""Shared helpers for NetOps scripts."""

HEX = set("0123456789abcdef")


def normalize_mac(mac):
    digits = mac.replace(":", "").replace("-", "").replace(".", "").lower()
    if len(digits) != 12 or not set(digits) <= HEX:
        raise ValueError(f"not a MAC address: {mac!r}")
    return ":".join(digits[i:i + 2] for i in range(0, 12, 2))


def vlan_ok(vid):
    return 2 <= vid <= 1001 or 1006 <= vid <= 4094
`,
    'report.py': S`"""Print each switch-port client with a clean MAC address and flag bad VLANs."""
from netutils import normalize_mac, vlan_ok

with open("ports.txt") as f:
    for line in f:
        if not line.strip():
            continue
        port, mac, vlan = line.split()
        try:
            mac = normalize_mac(mac)
        except ValueError:
            mac = "INVALID"
        flag = "" if vlan_ok(int(vlan)) else "  <-- check VLAN"
        print(f"{port} {mac} vlan {vlan}{flag}")
` } }, { sh: 'python report.py' }],

  'au-tdd': [{ write: { 'subnets.py': S`"""Address-plan helpers."""
import ipaddress


def usable_hosts(cidr):
    """Number of assignable host addresses in an IPv4 network such as "10.0.0.0/24"."""
    net = ipaddress.ip_network(cidr)
    if net.prefixlen >= 31:
        return net.num_addresses  # RFC 3021 point-to-point /31 and /32 host routes
    return net.num_addresses - 2
` } }, { sh: 'python -m unittest' }],

  'au-git-first': [
    { sh: 'git init' },
    { write: { '.gitignore': 'secrets.env\n__pycache__/\n' } },
    { sh: 'git status' },
    { sh: 'git add .gitignore README.md backup_configs.py' },
    { sh: 'git commit -m "Add the router backup script"' },
    { sh: 'git status' },
  ],

  'au-git-branch': [
    { sh: 'cd site-configs' },
    { sh: 'git switch -c bgy-vlan40' },
    { write: { 'site-configs/sites/bgy.yaml': 'site: BGY\nname: BGY Warehouse\nvlans:\n  - {id: 10, name: Corp, subnet: 10.13.10.0/24}\n  - {id: 20, name: Scanners, subnet: 10.13.20.0/24}\n  - {id: 40, name: Cameras, subnet: 10.13.40.0/24}\n' } },
    { sh: 'git commit -am "Add camera VLAN 40 at BGY"' },
    { sh: 'git push -u origin bgy-vlan40' },
  ],

  'au-git-conflict': [
    { sh: 'cd router-templates' },
    { sh: 'git merge origin/ntp-update', expectCode: 1 },
    { write: { 'router-templates/base.cfg': 'hostname {{ hostname }}\n!\nservice timestamps log datetime msec\n!\nntp server 10.0.0.123 prefer\nntp server 10.0.0.124\n!\nlogging host 10.0.0.50\n' } },
    { sh: 'git add base.cfg' },
    { sh: 'git commit --no-edit' },
    { sh: 'git push' },
  ],

  'au-git-teammate': [
    { sh: 'cd site-list' },
    { write: { 'site-list/sites.yaml': 'sites:\n  - MXP\n  - LIN\n  - BGY\n  - FCO\n  - TRN\n' } },
    { sh: 'git commit -am "Add TRN"' },
    { sh: 'git push', expectCode: 1 },
    { sh: 'git pull' },
    { sh: 'git push' },
  ],

  'au-first-get': [{ write: { 'orgs.py': S`import os

import requests

BASE = "https://api.meraki.com/api/v1"
key = os.environ["MERAKI_DASHBOARD_API_KEY"]
r = requests.get(f"{BASE}/organizations", headers={"Authorization": f"Bearer {key}"})
r.raise_for_status()
for org in r.json():
    print(org["id"], org["name"])
` } }, { sh: 'python orgs.py' }],

  'au-401': [{ write: { 'device_count.py': S`import os

import requests

BASE = "https://api.meraki.com/api/v1"
HEADERS = {"Authorization": f"Bearer {os.environ['MERAKI_DASHBOARD_API_KEY']}"}

orgs = requests.get(f"{BASE}/organizations", headers=HEADERS)
orgs.raise_for_status()
org = next(o for o in orgs.json() if o["name"] == "Halcyon Freight")
r = requests.get(f"{BASE}/organizations/{org['id']}/devices", headers=HEADERS)
r.raise_for_status()
print(f"Halcyon Freight: {len(r.json())} devices")
` } }, { sh: 'python device_count.py' }],

  'au-status': [{ answers: [0, 0, 0, 0, 0] }],

  'au-paging': [{ write: { 'export_devices.py': S`import csv
import os

import requests

BASE = "https://api.meraki.com/api/v1"
HEADERS = {"Authorization": f"Bearer {os.environ['MERAKI_DASHBOARD_API_KEY']}"}

url, params, devices = f"{BASE}/organizations/804137/devices", {"perPage": 50}, []
while url:
    r = requests.get(url, headers=HEADERS, params=params)
    r.raise_for_status()
    devices += r.json()
    url = r.links.get("next", {}).get("url")
    params = None

with open("devices.csv", "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(["serial", "name", "model"])
    for d in devices:
        w.writerow([d["serial"], d["name"], d["model"]])
print(f"Total devices: {len(devices)}")
` } }, { sh: 'python export_devices.py' }],

  'au-ratelimit': [{ write: { 'offline.py': S`import os
import time

import requests

BASE = "https://api.meraki.com/api/v1"
HEADERS = {"Authorization": f"Bearer {os.environ['MERAKI_DASHBOARD_API_KEY']}"}
URL = f"{BASE}/organizations/804137/devices/statuses"

for attempt in range(5):
    r = requests.get(URL, headers=HEADERS, params={"statuses[]": "offline"})
    if r.status_code != 429:
        break
    time.sleep(int(r.headers.get("Retry-After", "1")))
r.raise_for_status()
for name in sorted(d["name"] for d in r.json()):
    print(name)
` } }, { sh: 'python offline.py' }],

  'au-post': [{ write: { 'vlan_sync.py': S`import os

import requests
import yaml

BASE = "https://api.meraki.com/api/v1"
HEADERS = {"Authorization": f"Bearer {os.environ['MERAKI_DASHBOARD_API_KEY']}"}
NETWORK = "N_668105201"  # MXP Hub
URL = f"{BASE}/networks/{NETWORK}/appliance/vlans"

with open("new_vlans.yaml") as f:
    wanted = yaml.safe_load(f)["vlans"]

r = requests.get(URL, headers=HEADERS)
r.raise_for_status()
existing = {v["id"] for v in r.json()}

for v in wanted:
    vid = str(v["id"])
    if vid in existing:
        print("exists", vid)
        continue
    r = requests.post(URL, headers=HEADERS, json={"id": vid, "name": v["name"], "subnet": v["subnet"], "applianceIp": v["applianceIp"]})
    r.raise_for_status()
    print("created", vid)
` } }, { sh: 'python vlan_sync.py' }, { sh: 'python vlan_sync.py' }],

  'au-async': [{ write: { 'export.py': S`import os
import time

import requests

BASE = "https://api.halcyon-freight.example/api/v2"
HEADERS = {"X-API-Key": os.environ["HALCYON_API_KEY"]}

r = requests.post(f"{BASE}/exports", headers=HEADERS, json={"type": "devices"})
r.raise_for_status()
job_url = r.headers["Location"]

for _ in range(30):
    resp = requests.get(job_url, headers=HEADERS)
    resp.raise_for_status()
    body = resp.json()
    if body["status"] == "succeeded":
        break
    time.sleep(int(resp.headers.get("Retry-After", "2")))
else:
    raise SystemExit("the export did not finish")

result = requests.get(body["resultUrl"], headers=HEADERS)
result.raise_for_status()
with open("devices_export.csv", "w") as f:
    f.write(result.text)
print(f"Saved {len(result.text.splitlines()) - 1} devices")
` } }, { sh: 'python export.py' }],

  'au-troubleshoot': [{ write: { 'add_site.py': S`import os

import requests

URL = "https://api.halcyon-freight.example/api/v2/sites"
HEADERS = {"X-API-Key": os.environ["HALCYON_API_KEY"]}
payload = {"code": "TRN", "name": "TRN Crossdock", "city": "Turin", "country": "IT"}

r = requests.post(URL, headers=HEADERS, json=payload)
print(r.status_code, r.headers.get("Location"))
r.raise_for_status()
` } }, { sh: 'python add_site.py' }],

  'au-webhook': [{ write: { 'receiver.py': S`"""Webhook receiver for Halcyon monitoring events."""
import hashlib
import hmac
import json
import os


def verify(body: bytes, signature: str, secret: str) -> bool:
    if not signature or not signature.startswith("sha256="):
        return False
    expected = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature[len("sha256="):])


def action(event: dict) -> str:
    if event.get("type") != "device.offline":
        return "ignore"
    return "page" if event.get("device", {}).get("role") == "core" else "ticket"


if __name__ == "__main__":
    with open("sample_event.json", "rb") as f:
        body = f.read()
    sig = "sha256=" + hmac.new(os.environ["WEBHOOK_SECRET"].encode(), body, hashlib.sha256).hexdigest()
    print("valid signature:", verify(body, sig, os.environ["WEBHOOK_SECRET"]))
    print("tampered body:", verify(body.replace(b"bgy", b"mxp"), sig, os.environ["WEBHOOK_SECRET"]))
    print("action:", action(json.loads(body)))
` } }, { sh: 'python receiver.py' }],
  'au-catc': [{ write: { 'catc_inventory.py': S`import os

import requests

BASE = "https://catalyst.halcyon-freight.example"
r = requests.post(f"{BASE}/dna/system/api/v1/auth/token", auth=(os.environ["CATC_USERNAME"], os.environ["CATC_PASSWORD"]))
r.raise_for_status()
headers = {"X-Auth-Token": r.json()["Token"]}

r = requests.get(f"{BASE}/dna/intent/api/v1/network-device", headers=headers)
r.raise_for_status()
for d in sorted(r.json()["response"], key=lambda d: d["hostname"]):
    print(d["hostname"], d["managementIpAddress"], d["reachabilityStatus"])
` } }, { sh: 'python catc_inventory.py' }],

  'au-clients': [{ write: { 'top_talkers.py': S`import os

import requests

BASE = "https://api.meraki.com/api/v1"
HEADERS = {"Authorization": f"Bearer {os.environ['MERAKI_DASHBOARD_API_KEY']}"}
NETWORK = "N_668105201"

url, params, clients = f"{BASE}/networks/{NETWORK}/clients", {"timespan": 7200}, []
while url:
    r = requests.get(url, headers=HEADERS, params=params)
    r.raise_for_status()
    clients += r.json()
    url, params = r.links.get("next", {}).get("url"), None


def total(c):
    return c["usage"]["sent"] + c["usage"]["recv"]


for c in sorted(clients, key=total, reverse=True)[:3]:
    print(c["description"], c["ip"], int(total(c)))
` } }, { sh: 'python top_talkers.py' }],

  'au-webex': [{ write: { 'webex_alert.py': S`import os

import requests

MERAKI = "https://api.meraki.com/api/v1"
WEBEX = "https://webexapis.com/v1"
MERAKI_HEADERS = {"Authorization": f"Bearer {os.environ['MERAKI_DASHBOARD_API_KEY']}"}
WEBEX_HEADERS = {"Authorization": f"Bearer {os.environ['WEBEX_TOKEN']}"}

r = requests.get(f"{MERAKI}/organizations/804137/devices/statuses", headers=MERAKI_HEADERS, params={"statuses[]": "offline"})
r.raise_for_status()
names = sorted(d["name"] for d in r.json())

rooms = requests.get(f"{WEBEX}/rooms", headers=WEBEX_HEADERS)
rooms.raise_for_status()
room = next(x for x in rooms.json()["items"] if x["title"] == "NetOps Alerts")

text = "\n".join([f"**{len(names)} Meraki devices offline**"] + [f"- {n}" for n in names])
m = requests.post(f"{WEBEX}/messages", headers=WEBEX_HEADERS, json={"roomId": room["id"], "markdown": text})
m.raise_for_status()
print("posted", m.json()["id"])
` } }, { sh: 'python webex_alert.py' }],

  'au-tags': [{ write: { 'tag_offline.py': S`import os

import requests

BASE = "https://api.meraki.com/api/v1"
HEADERS = {"Authorization": f"Bearer {os.environ['MERAKI_DASHBOARD_API_KEY']}"}

r = requests.get(f"{BASE}/organizations/804137/devices/statuses", headers=HEADERS, params={"statuses[]": "offline"})
r.raise_for_status()
for d in r.json():
    if "needs-visit" in d["tags"]:
        print("already tagged", d["name"])
        continue
    p = requests.put(f"{BASE}/devices/{d['serial']}", headers=HEADERS, json={"tags": d["tags"] + ["needs-visit"]})
    p.raise_for_status()
    print("tagged", d["name"])
` } }, { sh: 'python tag_offline.py' }, { sh: 'python tag_offline.py' }],

  'au-restconf-get': [{ write: { 'interfaces.py': S`import ipaddress
import os

import requests

BASE = "https://edge-rtr1.halcyon-freight.example"
AUTH = (os.environ["RESTCONF_USERNAME"], os.environ["RESTCONF_PASSWORD"])

r = requests.get(f"{BASE}/restconf/data/ietf-interfaces:interfaces", auth=AUTH, headers={"Accept": "application/yang-data+json"})
r.raise_for_status()
for intf in r.json()["ietf-interfaces:interfaces"]["interface"]:
    addrs = intf.get("ietf-ip:ipv4", {}).get("address", [])
    if addrs:
        prefix = ipaddress.ip_network(f"0.0.0.0/{addrs[0]['netmask']}").prefixlen
        address = f"{addrs[0]['ip']}/{prefix}"
    else:
        address = "-"
    print(intf["name"], "enabled" if intf["enabled"] else "disabled", address)
` } }, { sh: 'python interfaces.py' }],

  'au-restconf-patch': [{ write: { 'uplink_up.py': S`import os

import requests

BASE = "https://edge-rtr1.halcyon-freight.example"
AUTH = (os.environ["RESTCONF_USERNAME"], os.environ["RESTCONF_PASSWORD"])
URL = f"{BASE}/restconf/data/ietf-interfaces:interfaces/interface=GigabitEthernet2"
HEADERS = {"Content-Type": "application/yang-data+json", "Accept": "application/yang-data+json"}

r = requests.patch(URL, auth=AUTH, headers=HEADERS,
                   json={"ietf-interfaces:interface": {"enabled": True, "description": "Uplink to mxp-core-01"}})
if r.status_code != 204:
    raise SystemExit(f"PATCH failed: {r.status_code} {r.text}")

intf = requests.get(URL, auth=AUTH, headers=HEADERS).json()["ietf-interfaces:interface"]
print(f"{intf['name']} enabled={intf['enabled']} description={intf['description']}")
` } }, { sh: 'python uplink_up.py' }],

  'au-yang': [{ answers: [0, 0, 0, 0] }, { write: { 'bri.json': '{\n  "halcyon-site:site": [\n    {\n      "code": "BRI",\n      "name": "BRI Depot",\n      "ntp-server": ["10.0.0.123", "10.0.0.124"]\n    }\n  ]\n}\n' } }],

  'au-unittest': [{ write: { 'test_netcheck.py': S`import unittest

from netcheck import parse_ping


class ParsePingTest(unittest.TestCase):
    def test_partial_success(self):
        line = "Success rate is 80 percent (4/5), round-trip min/avg/max = 1/2/4 ms"
        self.assertEqual(parse_ping(line), {"sent": 5, "received": 4, "percent": 80})

    def test_edges(self):
        self.assertEqual(parse_ping("Success rate is 0 percent (0/5)"), {"sent": 5, "received": 0, "percent": 0})
        self.assertEqual(parse_ping("Success rate is 100 percent (5/5), round-trip min/avg/max = 1/1/2 ms"),
                         {"sent": 5, "received": 5, "percent": 100})

    def test_sample_file(self):
        with open("sample_ping.txt") as f:
            self.assertEqual(parse_ping(f.read())["received"], 4)

    def test_no_summary(self):
        with self.assertRaises(ValueError):
            parse_ping("Type escape sequence to abort.")


if __name__ == "__main__":
    unittest.main()
` } }, { sh: 'python -m unittest' }],

  'au-dockerfile': [{ answers: [0, 0, 0, 0] }, { write: { 'Dockerfile': 'FROM python:3.12-slim\nWORKDIR /app\nCOPY requirements.txt .\nRUN pip install --no-cache-dir -r requirements.txt\nCOPY . .\nUSER 10001\nEXPOSE 8080\nCMD ["python", "receiver.py"]\n' } }],

  'au-secrets': [{ write: { 'nightly_report.py': S`import os

import requests

ROOM = "Y2lzY29zcGFyazovL3VzL1JPT00vaGYtbmV0b3BzLWFsZXJ0cw"  # NetOps Alerts
token = os.environ["WEBEX_TOKEN"]

r = requests.post("https://webexapis.com/v1/messages",
                  headers={"Authorization": f"Bearer {token}"},
                  json={"roomId": ROOM, "markdown": "Nightly backup OK"})
print(r.status_code)
` } }, { sh: 'python nightly_report.py' }],

  'au-cicd': [{ answers: [0, 0, 0] }, { write: { '.gitlab-ci.yml': 'stages:\n  - lint\n  - test\n  - deploy\n\nlint:\n  stage: lint\n  image: python:3.12-slim\n  script:\n    - pip install ruff\n    - ruff check .\n\nunit-tests:\n  stage: test\n  image: python:3.12-slim\n  script:\n    - python -m unittest discover -s tests\n\ndeploy-configs:\n  stage: deploy\n  image: python:3.12-slim\n  script:\n    - python deploy.py --all-sites\n  rules:\n    - if: $CI_COMMIT_BRANCH == "main"\n      when: manual\n' } }],

  'au-owasp': [{ answers: [0, 0, 0, 0, 0] }],
  'au-bash': [{ answers: [0, 0, 0, 0, 0] }],
  'au-ansible': [{ answers: [0, 0, 0, 0] }],

  'au-netconf': [{ write: { 'errors.py': S`import xml.etree.ElementTree as ET

NS = {"if": "urn:ietf:params:xml:ns:yang:ietf-interfaces"}
rows = []
for intf in ET.parse("counters.xml").getroot().iterfind(".//if:interface", NS):
    errors = int(intf.findtext("if:statistics/if:in-errors", default="0", namespaces=NS))
    if errors > 0:
        rows.append((intf.findtext("if:name", namespaces=NS), errors))
for name, errors in sorted(rows, key=lambda x: x[1], reverse=True):
    print(name, errors)
print(f"Total input errors: {sum(e for _, e in rows)}")
` } }, { sh: 'python errors.py' }],

  'au-diff': [{ sh: 'diff -u acl_before.cfg acl_after.cfg', expectCode: 1 }, { answers: [0, 0, 0, 0] }],

  'au-drift': [{ write: { 'reconcile.py': S`import os

import requests
import yaml

BASE = "https://edge-rtr1.halcyon-freight.example/restconf/data"
AUTH = (os.environ["RESTCONF_USERNAME"], os.environ["RESTCONF_PASSWORD"])
JSON = "application/yang-data+json"
HEADERS = {"Accept": JSON, "Content-Type": JSON}

with open("intended.yaml") as f:
    intended = yaml.safe_load(f)["interfaces"]

r = requests.get(f"{BASE}/ietf-interfaces:interfaces", auth=AUTH, headers=HEADERS)
r.raise_for_status()
actual = {i["name"]: i for i in r.json()["ietf-interfaces:interfaces"]["interface"]}

for name, want in intended.items():
    have = actual[name]
    delta = {k: v for k, v in want.items() if have.get(k) != v}
    if not delta:
        print("in sync", name)
        continue
    p = requests.patch(f"{BASE}/ietf-interfaces:interfaces/interface={name}", auth=AUTH, headers=HEADERS,
                       json={"ietf-interfaces:interface": delta})
    p.raise_for_status()
    print(f"fixed {name}: {', '.join(sorted(delta))}")
` } }, { sh: 'python reconcile.py' }, { sh: 'python reconcile.py' }],

  'au-terraform': [{ answers: [0, 0, 0, 0] }],
  'au-sequence': [{ answers: [0, 0, 0, 0] }],

  'au-subnets': [{ write: { 'check_plan.py': S`import ipaddress

import yaml

with open("plan.yaml") as f:
    sites = yaml.safe_load(f)["sites"]

problems, seen = [], []
for site, v in sites.items():
    net = ipaddress.ip_network(v["subnet"])
    gw = ipaddress.ip_address(v["gateway"])
    if gw not in net:
        problems.append(f"{site}: gateway {gw} is outside {net}")
    elif gw == net.network_address:
        problems.append(f"{site}: gateway {gw} is the network address of {net}")
    elif gw == net.broadcast_address:
        problems.append(f"{site}: gateway {gw} is the broadcast address of {net}")
    for other, onet in seen:
        if net.overlaps(onet):
            problems.append(f"{site}: {net} overlaps {other} {onet}")
    seen.append((site, net))

for p in problems:
    print(p)
print(f"{len(problems)} problems found")
` } }, { sh: 'python check_plan.py' }],

  'au-ports': [{ answers: [0, 0, 0, 0, 0] }],

  'au-oop': [{ write: { 'device_mvc.py': S`"""Inventory report split cleanly into Model (Device), View and Controller."""
import json


class Device:
    """Model representing one managed network device."""

    def __init__(self, hostname: str, site: str, role: str, status: str):
        self.hostname = hostname
        self.site = site
        self.role = role
        self.status = status

    def is_healthy(self) -> bool:
        return self.status == "online"

    def summary(self) -> str:
        return f"{self.hostname} ({self.site}, {self.role}): {self.status}"


def load_devices(path: str) -> list[Device]:
    with open(path) as f:
        rows = json.load(f)
    return [Device(d["hostname"], d["site"], d["role"], d["status"]) for d in rows]


def format_unhealthy(devices: list[Device]) -> list[str]:
    bad = sorted((d for d in devices if not d.is_healthy()), key=lambda d: d.hostname)
    return [d.summary() for d in bad]


def run_report(path: str = "devices.json") -> None:
    for line in format_unhealthy(load_devices(path)):
        print(line)


if __name__ == "__main__":
    run_report()
` } }, { sh: 'python device_mvc.py' }],

  'au-git-rollback': [
    { sh: 'cd edge-acls' },
    { sh: 'git log -p' },
    { sh: 'git restore --source HEAD~1 acl.cfg' },
    { sh: 'git commit -am "Revert emergency permit-any rule"' },
    { sh: 'git push' },
  ],

  'au-webex-webhook': [{ write: { 'register_webhook.py': S`import os

import requests

WEBEX = "https://webexapis.com/v1"
HOOK_NAME = "Halcyon NOC Messages"
TARGET_URL = "https://bot.halcyon-freight.example/hooks/webex"
HEADERS = {"Authorization": f"Bearer {os.environ['WEBEX_TOKEN']}"}

r = requests.get(f"{WEBEX}/webhooks", headers=HEADERS)
r.raise_for_status()
hit = next((h for h in r.json()["items"] if h["name"] == HOOK_NAME), None)
if hit:
    print(f"exists {hit['id']}")
else:
    c = requests.post(
        f"{WEBEX}/webhooks",
        headers=HEADERS,
        json={
            "name": HOOK_NAME,
            "targetUrl": TARGET_URL,
            "resource": "messages",
            "event": "created",
            "secret": os.environ["WEBHOOK_SECRET"],
        },
    )
    c.raise_for_status()
    print(f"created {c.json()['id']}")
` } }, { sh: 'python register_webhook.py' }, { sh: 'python register_webhook.py' }],

  'au-catc-task': [{ write: { 'catc_resync.py': S`import os
import time

import requests

BASE = "https://catalyst.halcyon-freight.example"
AUTH = (os.environ["CATC_USERNAME"], os.environ["CATC_PASSWORD"])

tok = requests.post(f"{BASE}/dna/system/api/v1/auth/token", auth=AUTH)
tok.raise_for_status()
headers = {"X-Auth-Token": tok.json()["Token"]}

r = requests.get(
    f"{BASE}/dna/intent/api/v1/network-device",
    headers=headers,
    params={"reachabilityStatus": "Unreachable"},
)
r.raise_for_status()
devs = sorted(r.json()["response"], key=lambda d: d["hostname"])
ids = [d["id"] for d in devs]

sync = requests.put(f"{BASE}/dna/intent/api/v1/network-device/sync", headers=headers, json=ids)
sync.raise_for_status()
tid = sync.json()["response"]["taskId"]

task = {}
for _ in range(10):
    t = requests.get(f"{BASE}/dna/intent/api/v1/task/{tid}", headers=headers)
    t.raise_for_status()
    task = t.json()["response"]
    if task.get("endTime") is not None:
        break
    time.sleep(2)

for d in devs:
    print(d["hostname"])
print(task["progress"])
` } }, { sh: 'python catc_resync.py' }],

  'au-meraki-vlans': [{ write: { 'lin_vlans.py': S`import os

import requests
import yaml

BASE = "https://api.meraki.com/api/v1"
HEADERS = {"Authorization": f"Bearer {os.environ['MERAKI_DASHBOARD_API_KEY']}"}

with open("lin_target.yaml") as f:
    target = yaml.safe_load(f)

nets = requests.get(f"{BASE}/organizations/804137/networks", headers=HEADERS)
nets.raise_for_status()
net_id = next(n["id"] for n in nets.json() if n["name"] == target["network"])

vlans_url = f"{BASE}/networks/{net_id}/appliance/vlans"
cur = requests.get(vlans_url, headers=HEADERS)
cur.raise_for_status()
actual = {v["id"]: v for v in cur.json()}
desired = {str(v["id"]): v for v in target["vlans"]}

actions = []
for vid in sorted(set(actual) | set(desired), key=int):
    if vid in desired and vid not in actual:
        w = desired[vid]
        requests.post(vlans_url, headers=HEADERS, json={"id": vid, "name": w["name"], "subnet": w["subnet"], "applianceIp": w["applianceIp"]}).raise_for_status()
        actions.append(f"created {vid}")
    elif vid in actual and vid not in desired:
        requests.delete(f"{vlans_url}/{vid}", headers=HEADERS).raise_for_status()
        actions.append(f"deleted {vid}")
    else:
        w, h = desired[vid], actual[vid]
        if any(h.get(k) != w[k] for k in ("name", "subnet", "applianceIp")):
            requests.put(f"{vlans_url}/{vid}", headers=HEADERS, json={"name": w["name"], "subnet": w["subnet"], "applianceIp": w["applianceIp"]}).raise_for_status()
            actions.append(f"updated {vid}")
        else:
            actions.append(f"ok {vid}")

for line in actions:
    print(line)
` } }, { sh: 'python lin_vlans.py' }, { sh: 'python lin_vlans.py' }],

  'au-restconf-crud': [{ write: { 'loopback.py': S`import os

import requests

BASE = "https://edge-rtr1.halcyon-freight.example/restconf/data"
AUTH = (os.environ["RESTCONF_USERNAME"], os.environ["RESTCONF_PASSWORD"])
YJ = "application/yang-data+json"
HEADERS = {"Accept": YJ, "Content-Type": YJ}

payload = {
    "ietf-interfaces:interface": {
        "name": "Loopback50",
        "description": "NetOps Probe",
        "type": "iana-if-type:softwareLoopback",
        "enabled": True,
        "ietf-ip:ipv4": {"address": [{"ip": "10.255.50.1", "netmask": "255.255.255.255"}]},
    }
}

r = requests.post(f"{BASE}/ietf-interfaces:interfaces", auth=AUTH, headers=HEADERS, json=payload)
if r.status_code == 409:
    r = requests.put(f"{BASE}/ietf-interfaces:interfaces/interface=Loopback50", auth=AUTH, headers=HEADERS, json=payload)
r.raise_for_status()

d = requests.delete(f"{BASE}/ietf-interfaces:interfaces/interface=Loopback99", auth=AUTH, headers=HEADERS)
if d.status_code != 404:
    d.raise_for_status()

g = requests.get(f"{BASE}/ietf-interfaces:interfaces/interface=Loopback50", auth=AUTH, headers=HEADERS)
g.raise_for_status()
intf = g.json()["ietf-interfaces:interface"]
ip = intf["ietf-ip:ipv4"]["address"][0]["ip"]
print(f"{intf['name']} {intf['enabled']} {ip}")
` } }, { sh: 'python loopback.py' }, { sh: 'python loopback.py' }],

  'au-cisco-apis': [{ answers: [0, 0, 0, 0] }],

  'au-hosting': [{ answers: [0, 0, 0, 0] }],

  'au-telemetry': [{ answers: [0, 0, 0, 0] }],

  'au-concurrent': [
    { answers: [0, 0] },
    { write: { 'fast_inventory.py': S`from collections import Counter
import os

import requests

BASE = "https://api.meraki.com/api/v1"


class MerakiClient:
    def __init__(self, api_key: str):
        self.session = requests.Session()
        self.session.headers["Authorization"] = f"Bearer {api_key}"

    def org_devices(self, org_id: str) -> list[dict]:
        url, params, devices = f"{BASE}/organizations/{org_id}/devices", {"perPage": 50}, []
        while url:
            r = self.session.get(url, params=params)
            r.raise_for_status()
            devices += r.json()
            url = r.links.get("next", {}).get("url")
            params = None
        return devices


if __name__ == "__main__":
    client = MerakiClient(os.environ["MERAKI_DASHBOARD_API_KEY"])
    counts = Counter(d["model"] for d in client.org_devices("804137"))
    for model, n in sorted(counts.items()):
        print(f"{model} {n}")
` } },
    { sh: 'python fast_inventory.py' },
  ],

  'au-trunks': [{ write: { 'switch_audit.py': S`import yaml

HEX = set("0123456789abcdef")

with open("topology.yaml") as f:
    topo = yaml.safe_load(f)

for link in topo.get("trunks", []):
    if link["a_native"] != link["b_native"]:
        print(f"{link['id']}: native mismatch ({link['a_native']} vs {link['b_native']})")
    diff = sorted(set(link["a_allowed"]) ^ set(link["b_allowed"]))
    if diff:
        print(f"{link['id']}: allowed mismatch ({','.join(str(v) for v in diff)})")

counts = {"701f53": 0, "a45e60": 0, "other": 0}
for row in topo.get("mac_table", []):
    raw = str(row["mac"])
    digits = raw.replace(":", "").replace("-", "").replace(".", "").lower()
    if len(digits) == 12 and set(digits) <= HEX:
        oui = digits[:6]
        counts[oui if oui in ("701f53", "a45e60") else "other"] += 1
    else:
        print(f"INVALID MAC: {row['port']} {raw}")

print(f"OUI 70:1f:53: {counts['701f53']}")
print(f"OUI a4:5e:60: {counts['a45e60']}")
print(f"OUI other: {counts['other']}")
` } }, { sh: 'python switch_audit.py' }],

  'au-graphql': [{ write: { 'offline_gql.py': S`import os

import requests

URL = "https://api.halcyon-freight.example/api/v2/graphql"
HEADERS = {"X-API-Key": os.environ["HALCYON_API_KEY"]}
QUERY = """
{
  sites {
    code
    devices(status: "offline") {
      name
      model
    }
  }
}
"""

r = requests.post(URL, headers=HEADERS, json={"query": QUERY})
r.raise_for_status()
body = r.json()
rows = []
for site in body["data"]["sites"]:
    for dev in site["devices"]:
        rows.append((site["code"], dev["name"], dev["model"]))
for code, name, model in sorted(rows):
    print(f"{code}: {name} ({model})")
` } }, { sh: 'python offline_gql.py' }],

  'au-jinja': [{ write: {
    'templates/router.j2': S`hostname {{ hostname }}
!
{% for srv in ntp_servers %}
ntp server {{ srv }}
{% endfor %}
!
interface Loopback0
 ip address {{ loopback }} 255.255.255.255
!
interface {{ uplink.name }}
 description {{ uplink.desc }}
 ip address {{ uplink.ip }} {{ uplink.mask }}
 {% if uplink.shutdown %}
 shutdown
 {% else %}
 no shutdown
 {% endif %}
!
{% for v in vlans %}
vlan {{ v.id }}
 name {{ v.name | upper }}
!
{% endfor %}
end
`,
    'render_configs.py': S`import os

from jinja2 import Environment, FileSystemLoader
import yaml

with open("sites.yaml") as f:
    routers = yaml.safe_load(f)["routers"]

env = Environment(loader=FileSystemLoader("templates"), trim_blocks=True, lstrip_blocks=True)
tpl = env.get_template("router.j2")
os.makedirs("out", exist_ok=True)

for router in routers:
    cfg = tpl.render(**router)
    with open(f"out/{router['hostname']}.cfg", "w") as out:
        out.write(cfg)
    print(f"rendered {router['hostname']}")
` } }, { sh: 'python render_configs.py' }],

  'au-ipv6': [{ write: { 'check_ipv6.py': S`import ipaddress

import yaml

with open("ipv6_plan.yaml") as f:
    sites = yaml.safe_load(f)["sites"]

problems = []
seen = []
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

for p in problems:
    print(p)
print(f"{len(problems)} problems found")
` } }, { sh: 'python check_ipv6.py' }],

  'au-observer': [{ write: { 'observer.py': S`"""Decoupled NetOps event bus implementing the Observer pattern."""
from __future__ import annotations


class EventBus:
    """Subject that manages event subscribers and notifies them on publish."""

    def __init__(self):
        self._handlers: dict[str, list] = {}

    def subscribe(self, event_type: str, handler) -> None:
        """Register handler for event_type (ignore duplicates)."""
        lst = self._handlers.setdefault(event_type, [])
        if handler not in lst:
            lst.append(handler)

    def unsubscribe(self, event_type: str, handler) -> None:
        """Detach handler from event_type without failing if not registered."""
        lst = self._handlers.get(event_type)
        if lst and handler in lst:
            lst.remove(handler)

    def publish(self, event_type: str, payload: dict) -> None:
        """Notify every handler registered for event_type in order."""
        for handler in list(self._handlers.get(event_type, [])):
            handler(payload)


def log_alert(payload: dict) -> None:
    print(f"LOG {payload['device']} {payload['port']} -> {payload['reason']}")


def page_oncall(payload: dict) -> None:
    if payload.get("severity") == "critical":
        print(f"PAGE on-call for {payload['device']} ({payload['reason']})")


if __name__ == "__main__":
    bus = EventBus()
    bus.subscribe("link.down", log_alert)
    bus.subscribe("link.down", page_oncall)
    bus.subscribe("link.down", log_alert)  # duplicate subscribe must not double-log
    bus.publish("link.down", {"device": "mxp-core-01", "port": "Te1/1/1", "reason": "LOS", "severity": "critical"})
    bus.unsubscribe("link.down", page_oncall)
    bus.publish("link.down", {"device": "bgy-dist-01", "port": "Gi1/0/48", "reason": "admin-down", "severity": "critical"})
` } }, { sh: 'python observer.py' }],

  'au-openapi-oauth': [{ write: { 'oauth_sync.py': S`"""OAuth 2.0 client-credentials consumer configured from openapi.yaml."""
from __future__ import annotations

import os

import requests
import yaml


class OAuthDeploymentClient:
    def __init__(self, client_id: str, client_secret: str, spec_path: str = "openapi.yaml"):
        self.client_id = client_id
        self.client_secret = client_secret
        self.token: str | None = None
        with open(spec_path) as f:
            spec = yaml.safe_load(f)
        base = spec["servers"][0]["url"].rstrip("/")
        oauth = spec["components"]["securitySchemes"]["halcyonOAuth2"]["flows"]["clientCredentials"]
        tok_path = oauth["tokenUrl"]
        self.token_url = tok_path if tok_path.startswith("http") else f"{base}{tok_path}"
        dep_path = next(p for p in spec["paths"] if "deployment" in p)
        self.deployments_url = dep_path if dep_path.startswith("http") else f"{base}{dep_path}"

    def fetch_token(self) -> str:
        """Request a fresh Bearer token with grant_type=client_credentials."""
        r = requests.post(
            self.token_url,
            data={
                "grant_type": "client_credentials",
                "client_id": self.client_id,
                "client_secret": self.client_secret,
            },
        )
        r.raise_for_status()
        self.token = r.json()["access_token"]
        return self.token

    def get_deployments(self, status: str | None = None) -> list[dict]:
        """GET deployments filtered by optional status; refresh token once on 401."""
        if not self.token:
            self.fetch_token()
        params = {"status": status} if status else {}
        r = requests.get(self.deployments_url, headers={"Authorization": f"Bearer {self.token}"}, params=params)
        if r.status_code == 401:
            self.fetch_token()
            r = requests.get(self.deployments_url, headers={"Authorization": f"Bearer {self.token}"}, params=params)
        r.raise_for_status()
        return r.json()["items"]


if __name__ == "__main__":
    client = OAuthDeploymentClient(os.environ["OAUTH_CLIENT_ID"], os.environ["OAUTH_CLIENT_SECRET"])
    rows = sorted(client.get_deployments(status="drifted"), key=lambda d: d["id"])
    for d in rows:
        print(f"{d['id']} {d['site']} {d['template']} {d['version']} {d['status']}")
` } }, { sh: 'python oauth_sync.py' }],

  'au-rpc': [{ write: { 'rpc_probe.py': S`"""Batch uplink diagnostics over Halcyon JSON-RPC 2.0."""
from __future__ import annotations

import os

import requests
import yaml

URL = "https://api.halcyon-freight.example/api/v2/rpc"
HEADERS = {"X-API-Key": os.environ["HALCYON_API_KEY"]}

ping = requests.post(URL, headers=HEADERS, json={"jsonrpc": "2.0", "method": "system.ping", "id": 1})
ping.raise_for_status()
assert ping.json()["result"]["ok"] is True

with open("targets.yaml") as f:
    targets = yaml.safe_load(f)["targets"]

batch = [
    {"jsonrpc": "2.0", "method": "device.checkPort", "params": {"device": t["device"], "port": t["port"]}, "id": i}
    for i, t in enumerate(targets, start=1)
]
r = requests.post(URL, headers=HEADERS, json=batch)
r.raise_for_status()
by_id = {item["id"]: item for item in r.json()}

for i, t in enumerate(targets, start=1):
    item = by_id[i]
    dev, port = t["device"], t["port"]
    if "error" in item:
        err = item["error"]
        print(f"{dev} {port}: ERROR {err['code']} {err['message']}")
    else:
        res = item["result"]
        state = "up" if res["up"] else "down"
        print(f"{dev} {port}: {state} crc={res['crcErrors']} speed={res['speedMbps']}")
` } }, { sh: 'python rpc_probe.py' }],

  'au-sqli': [{ write: { 'portal_db.py': S`"""NetOps intranet inventory query and HTML table renderer (PATCHED)."""
from __future__ import annotations

import html
import sqlite3


def init_sample_db() -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:")
    conn.execute("CREATE TABLE devices (site TEXT, hostname TEXT, ip TEXT, description TEXT)")
    conn.executemany(
        "INSERT INTO devices (site, hostname, ip, description) VALUES (?, ?, ?, ?)",
        [
            ("MXP", "mxp-core-01", "10.0.0.1", "Core uplink"),
            ("MXP", "mxp-ms-01", "10.11.0.2", "<script>alert('xss')</script>"),
            ("BGY", "bgy-dist-01", "10.0.3.1", "Dock & Staging \"A\""),
        ],
    )
    return conn


def search_devices(conn: sqlite3.Connection, site: str) -> list[tuple[str, str, str]]:
    """Return sorted (hostname, ip, description) rows matching site cleanly."""
    return conn.execute(
        "SELECT hostname, ip, description FROM devices WHERE site = ? ORDER BY hostname",
        (site,),
    ).fetchall()


def render_status_table(rows: list[tuple[str, str, str]]) -> str:
    """Render rows into safe HTML table rows without XSS."""
    trs = []
    for hostname, ip, desc in rows:
        trs.append(
            f"<tr><td>{html.escape(str(hostname), quote=True)}</td>"
            f"<td>{html.escape(str(ip), quote=True)}</td>"
            f"<td>{html.escape(str(desc), quote=True)}</td></tr>"
        )
    return "\n".join(trs)


if __name__ == "__main__":
    db = init_sample_db()
    mxp = search_devices(db, "MXP")
    sqli = search_devices(db, "x' OR '1'='1")
    print(f"MXP rows: {len(mxp)}")
    print(f"SQLi rows: {len(sqli)}")
    print(render_status_table(mxp))
` } }, { sh: 'python portal_db.py' }],
};

