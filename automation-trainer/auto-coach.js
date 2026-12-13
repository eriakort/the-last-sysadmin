// Automation Sysadmin — Mistake Coach, HTTP curl formatter, and Practice Sandbox presets.
// Shared by the browser workspace and Node unit tests.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AutoCoach = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const tip = (category, title, reason, next, action) =>
    action ? { category, title, reason, next, action } : { category, title, reason, next };

  function diagnoseAutomationError(rawOutput, meta = {}) {
    const msg = String(rawOutput || '').trim();
    const lastReqs = Array.isArray(meta.requests) ? meta.requests : [];
    const lastReq = lastReqs.length ? lastReqs[lastReqs.length - 1] : null;
    if (!msg && !(lastReq && lastReq.status >= 400)) return null;
    const low = msg.toLowerCase();

    // 1. Lab sandbox / host boundaries
    if (/outside this lab|could not resolve host/.test(low)) {
      return tip(
        'network',
        'Host outside simulated lab APIs',
        'Browser security blocks arbitrary outbound calls, so this lab routes only the five documented Halcyon/Cisco mock hostnames.',
        'Use api.meraki.com, catalyst.halcyon-freight.example, edge-rtr1.halcyon-freight.example, webexapis.com, or api.halcyon-freight.example (see Help & settings → Lab reference).'
      );
    }

    // 2. Python library / syntax / data parsing errors
    if (/modulenotfounderror:\s+no module named ['"](meraki|dnacentersdk|webexpythonsdk|ncclient|netmiko|pyats|ansible)/i.test(msg)) {
      const m = /no module named ['"]([^'"]+)/i.exec(msg);
      return tip(
        'python',
        `SDK '${m ? m[1] : 'package'}' is not installed`,
        'This offline lab intentionally ships requests, urllib3, and PyYAML so you learn the underlying REST endpoints, headers, and status codes directly.',
        'Replace the SDK import with `import requests` and build the HTTP request URL, auth header, and JSON body explicitly.'
      );
    }
    if (/syntaxerror|indentationerror|taberror/i.test(msg)) {
      return tip(
        'syntax',
        'Python syntax or indentation error',
        'Python rejected the code structure before running it—often a missing colon, unclosed bracket/quote, or mixed indentation.',
        'Inspect the line number and caret (^) in the traceback above, and use Tab / Shift+Tab in the editor to keep 4-space indentation.'
      );
    }
    if (/json\.decoder\.jsondecodeerror|jsondecodeerror/i.test(msg)) {
      return tip(
        'parsing',
        'Invalid or empty JSON response body',
        'r.json() failed because the response was empty (such as 204 No Content), HTML/plain text, or an error page without JSON.',
        'Check r.status_code and r.headers.get("Content-Type") before calling r.json(), or open the API traffic tab to inspect the raw response.' + '',
        lastReqs.length ? { label: 'Open API traffic', tab: 'api' } : undefined
      );
    }
    if (/yaml\.scanner\.|yaml\.parser\.|yamlerror/i.test(msg)) {
      return tip(
        'parsing',
        'YAML syntax or indentation error',
        'PyYAML uses strict space indentation (no tabs) and requires matching quotes and colons (`key: value`).',
        'Check the line and column reported by yaml.safe_load() for tabs, missing spaces after colons, or unquoted special characters.'
      );
    }
    if (/elementtree\.parseerror|xml\.etree\.elementtree\.parseerror/i.test(msg)) {
      return tip(
        'parsing',
        'Malformed XML payload',
        'The XML parser hit mismatched tags, unescaped characters like &, or missing namespace/closing tags.',
        'Verify opening and closing tags match cleanly and check whether NETCONF/XML namespaces (`{uri}tag`) are needed when querying elements.'
      );
    }
    if (/jinja2\.exceptions\.(templatesyntaxerror|templatenotfound|undefinederror)/i.test(msg)) {
      return tip(
        'parsing',
        'Jinja2 template error',
        'Jinja2 hit an unclosed `{% ... %}`/`{{ ... }}` block, a missing template file under `FileSystemLoader("templates")`, or an undefined variable.',
        'Match every `{% for %}`/`{% endfor %}` and `{% if %}`/`{% endif %}`, pass all context keys to `.render(...)`, and verify `templates/<name>.j2` path.'
      );
    }
    if (/keyerror:/i.test(msg)) {
      const m = /KeyError:\s*(.+)/.exec(msg);
      return tip(
        'python',
        `Missing dictionary key ${m ? m[1].trim() : ''}`.trim(),
        'The dictionary does not contain that key—either an optional field is absent on some objects or an API error returned `{"errors": ...}` instead of the expected shape.',
        'Use `d.get("key")` for optional fields, print `d.keys()`, or inspect the JSON payload in the API traffic tab.',
        lastReqs.length ? { label: 'Open API traffic', tab: 'api' } : undefined
      );
    }
    if (/typeerror:\s*(?:string|list) indices must be integers|attributeerror:\s*'list' object has no attribute 'get'|attributeerror:\s*'nonetype' object/i.test(msg)) {
      return tip(
        'python',
        'JSON shape mismatch (list vs dict or None)',
        'Your code indexed a list with a string key or called `.get()` on a list/None returned by the API.',
        'Check whether the endpoint wraps items in `{"response": [...]}` (Catalyst Center) vs returning a top-level JSON array `[...]` (Meraki).'
      );
    }
    if (/assertionerror|failed \(failures=|failed \(errors=/i.test(msg)) {
      return tip(
        'testing',
        'Unit test assertion failed',
        'unittest ran your test cases and at least one assertion did not match the function’s actual return value or raised an unexpected exception.',
        'Compare expected vs actual values shown in the FAIL block above and check edge cases (empty lists, missing keys, boundary numbers).'
      );
    }

    // 3. HTTP / REST / curl errors (either from traceback text, curl output, or recorded API status)
    const httpMatch = /\b(401|403|404|406|409|415|422|429|500|502|503)\b/.exec(msg);
    const httpCode = httpMatch ? Number(httpMatch[1]) : (lastReq && lastReq.status >= 400 ? lastReq.status : null);
    if (httpCode === 401) {
      return tip(
        'auth',
        'HTTP 401 Unauthorized',
        'The mock API rejected or did not see the expected authentication header/token for this platform.',
        'Check which auth scheme the endpoint requires: Meraki & Webex use `Authorization: Bearer <key>`, Halcyon v2 uses `X-API-Key`, RESTCONF uses HTTP Basic (`auth=(u, p)`), and Catalyst Center fetches a token via Basic POST to `/dna/system/api/v1/auth/token` then sends `X-Auth-Token`.',
        lastReqs.length ? { label: 'Inspect 401 in API traffic', tab: 'api' } : undefined
      );
    }
    if (httpCode === 403) {
      return tip(
        'auth',
        'HTTP 403 Forbidden',
        'Credentials were accepted, but this token or role lacks permission for the requested resource or action.',
        'Verify you are using the intended token/role and targeting an allowed org, room, or resource.',
        lastReqs.length ? { label: 'Inspect 403 in API traffic', tab: 'api' } : undefined
      );
    }
    if (httpCode === 404) {
      return tip(
        'http',
        'HTTP 404 Not Found',
        'The URL path, API version prefix, or resource ID does not match any route on the mock server.',
        'Compare your path with the Lab reference (e.g. `/api/v1/...`, `/dna/intent/api/v1/...`, `/restconf/data/...`) and check IDs returned by the earlier GET.',
        lastReqs.length ? { label: 'Inspect 404 in API traffic', tab: 'api' } : undefined
      );
    }
    if (httpCode === 406) {
      return tip(
        'http',
        'HTTP 406 Not Acceptable',
        'RESTCONF (RFC 8040) rejects requests whose `Accept` header does not match YANG media types.',
        'Set `Accept: application/yang-data+json` (or `application/yang-data+xml`) on your RESTCONF request.',
        lastReqs.length ? { label: 'Inspect 406 in API traffic', tab: 'api' } : undefined
      );
    }
    if (httpCode === 415) {
      return tip(
        'http',
        'HTTP 415 Unsupported Media Type',
        'The server rejected the request `Content-Type` header for this endpoint.',
        'For RESTCONF PUT/PATCH/POST send `Content-Type: application/yang-data+json`; for REST JSON APIs send `Content-Type: application/json` (avoid plain `curl -d` without `-H` or `--json`).',
        lastReqs.length ? { label: 'Inspect 415 in API traffic', tab: 'api' } : undefined
      );
    }
    if (httpCode === 409 || httpCode === 422) {
      return tip(
        'http',
        `HTTP ${httpCode} Validation / Conflict`,
        'The payload syntax was valid JSON/YANG, but field values conflict with server state or fail schema validation.',
        'Open the API traffic tab to read the server’s JSON error message and check required fields or idempotency keys.',
        lastReqs.length ? { label: 'Inspect response in API traffic', tab: 'api' } : undefined
      );
    }
    if (httpCode === 429) {
      return tip(
        'rate-limit',
        'HTTP 429 Too Many Requests',
        'You hit the endpoint rate limit. Simply retrying immediately will keep getting 429 responses.',
        'Read `int(r.headers.get("Retry-After", 1))`, call `time.sleep(...)` (which advances the lab clock immediately), and retry in a bounded loop.',
        lastReqs.length ? { label: 'Inspect 429 headers', tab: 'api' } : undefined
      );
    }
    if (/token_expired|invalid_token|unsupported_grant_type|invalid_client/.test(low)) {
      return tip(
        'auth',
        'OAuth 2.0 token or client-credentials error',
        'The OAuth server rejected the token request or expired Bearer token (`token_expired` after 60s, or wrong `grant_type=client_credentials` / client credentials).',
        'POST form data `data={"grant_type": "client_credentials", "client_id": ..., "client_secret": ...}` to `/oauth/token`, and refresh the Bearer token automatically when `/oauth/deployments` returns 401.',
        lastReqs.length ? { label: 'Inspect OAuth traffic', tab: 'api' } : undefined
      );
    }
    if (/(?:-32700|-32600|-32601|-32602|-32001|-32002)/.test(msg) || (/jsonrpc/.test(low) && /\berror\b/.test(low))) {
      return tip(
        'rpc',
        'JSON-RPC 2.0 procedure or envelope error',
        'JSON-RPC returns HTTP 200 even when a method returns an `"error"` object (for example -32601 unknown method, -32602 bad params, or -32002 unknown port).',
        'Check `if "error" in item:` on each response object correlated by `"id"`, and ensure requests carry `"jsonrpc": "2.0"` and `"method"`.',
        lastReqs.length ? { label: 'Inspect RPC response', tab: 'api' } : undefined
      );
    }

    // 4. Git simulator errors
    if (/not a git repository/i.test(msg)) {
      return tip(
        'git',
        'Not inside a Git repository',
        'There is no `.git` metadata directory in the current folder.',
        'Check `pwd` / `ls -a` to move into the repo directory (`cd ...`), or initialize one with `git init`.',
        { label: 'Run ls -a', cmd: 'ls -a' }
      );
    }
    if (/non-fast-forward|fetch first|rejected\]/i.test(msg)) {
      return tip(
        'git',
        'Push rejected (remote has newer commits)',
        'The remote branch contains commits that your local branch does not have yet.',
        'Run `git pull` (or `git fetch` then inspect/merge), resolve any conflicts if prompted, and then push again.',
        { label: 'Run git pull', cmd: 'git pull' }
      );
    }
    if (/fix conflicts and then commit|merge_head exists|unmerged paths/i.test(msg)) {
      return tip(
        'git',
        'Unresolved Git merge conflict',
        'Git paused the merge because the same lines changed in both branches and inserted `<<<<<<<`, `=======`, `>>>>>>>` markers.',
        'Open the conflicted file in the editor, keep the right code without conflict markers, then run `git add <file>` and `git commit`.',
        { label: 'Run git status', cmd: 'git status' }
      );
    }
    if (/nothing added to commit|no changes added to commit/i.test(msg)) {
      return tip(
        'git',
        'Nothing staged for commit',
        'Modified or untracked files are still only in your working tree, not in the staging index.',
        'Inspect changes with `git status` and stage files with `git add <file>` before running `git commit -m "..."`.',
        { label: 'Run git status', cmd: 'git status' }
      );
    }
    if (/detached head/i.test(msg)) {
      return tip(
        'git',
        'Detached HEAD state',
        'HEAD points directly to a commit instead of a branch name, so new commits will not advance `main` or a feature branch.',
        'Run `git switch -c <branch>` to save work on a branch, or `git switch main` to return.',
        { label: 'Run git status', cmd: 'git status' }
      );
    }
    if (/please tell me who you are/i.test(msg)) {
      return tip(
        'git',
        'Git user.name / user.email not configured',
        'Git needs author metadata before creating a commit.',
        'Run `git config user.name "NetOps"` and `git config user.email "netops@halcyon-freight.example"`.'
      );
    }

    return null;
  }

  function buildCurlCommand(req) {
    if (!req || !req.url) return '';
    const q = s => `'${String(s).replace(/'/g, "'\\''")}'`;
    const parts = ['curl', '-i'];
    const method = String(req.method || 'GET').toUpperCase();
    if (method !== 'GET') parts.push('-X', method);
    const headers = req.headers || {};
    for (const [k, v] of Object.entries(headers)) {
      if (/^(user-agent|content-length)$/i.test(k)) continue;
      parts.push('-H', q(`${k}: ${v}`));
    }
    if (req.body) parts.push('-d', q(req.body));
    parts.push(q(req.url));
    return parts.join(' ');
  }

  const SANDBOX_PRESETS = [
    {
      id: 'meraki-ops',
      name: 'Meraki Dashboard API v1 Lab',
      summary: 'Explore Halcyon Freight Meraki organizations, networks, device statuses, switch/appliance VLANs, and client lists using `requests` or `curl`.',
      env: ['MERAKI_DASHBOARD_API_KEY'],
      open: 'explore_meraki.py',
      files: {
        'explore_meraki.py': `import os
import requests

BASE = "https://api.meraki.com/api/v1"
HDR = {"Authorization": "Bearer " + os.environ["MERAKI_DASHBOARD_API_KEY"]}

orgs = requests.get(f"{BASE}/organizations", headers=HDR)
orgs.raise_for_status()
for org in orgs.json():
    print(f"Org {org['id']}: {org['name']}")
    nets = requests.get(f"{BASE}/organizations/{org['id']}/networks", headers=HDR).json()
    for net in nets:
        print(f"  - {net['id']} ({net['name']}): {', '.join(net.get('productTypes', []))}")
`
      },
      starters: [
        { label: 'Run starter script', cmd: 'python explore_meraki.py' },
        { label: 'curl orgs', cmd: 'curl -s -H "Authorization: Bearer $MERAKI_DASHBOARD_API_KEY" https://api.meraki.com/api/v1/organizations' },
        { label: 'Inspect API env', cmd: 'env | grep MERAKI' }
      ]
    },
    {
      id: 'catalyst-ops',
      name: 'Catalyst Center Auth, Inventory & Tasks',
      summary: 'Authenticate with Basic credentials to mint an `X-Auth-Token`, inspect network devices, trigger a resync, and poll async task status.',
      env: ['CATALYST_USER', 'CATALYST_PASSWORD'],
      open: 'catalyst_sandbox.py',
      files: {
        'catalyst_sandbox.py': `import os
import requests

BASE = "https://catalyst.halcyon-freight.example"
auth_r = requests.post(
    f"{BASE}/dna/system/api/v1/auth/token",
    auth=(os.environ["CATALYST_USER"], os.environ["CATALYST_PASSWORD"]),
)
auth_r.raise_for_status()
token = auth_r.json()["Token"]

inv = requests.get(
    f"{BASE}/dna/intent/api/v1/network-device",
    headers={"X-Auth-Token": token},
)
inv.raise_for_status()
for dev in inv.json()["response"]:
    print(dev["hostname"], dev["managementIpAddress"], dev["reachabilityStatus"])
`
      },
      starters: [
        { label: 'Run inventory script', cmd: 'python catalyst_sandbox.py' },
        { label: 'curl auth token', cmd: 'curl -s -X POST -u "$CATALYST_USER:$CATALYST_PASSWORD" https://catalyst.halcyon-freight.example/dna/system/api/v1/auth/token' }
      ]
    },
    {
      id: 'restconf-ops',
      name: 'IOS XE RESTCONF & YANG Explorer',
      summary: 'Query and update `edge-rtr1` interfaces and hostname over RFC 8040 RESTCONF with `application/yang-data+json` headers.',
      env: ['RESTCONF_USER', 'RESTCONF_PASSWORD'],
      open: 'restconf_sandbox.py',
      files: {
        'restconf_sandbox.py': `import os
import requests

BASE = "https://edge-rtr1.halcyon-freight.example/restconf/data"
AUTH = (os.environ["RESTCONF_USER"], os.environ["RESTCONF_PASSWORD"])
HDR = {
    "Accept": "application/yang-data+json",
    "Content-Type": "application/yang-data+json",
}

r = requests.get(f"{BASE}/ietf-interfaces:interfaces", auth=AUTH, headers=HDR)
r.raise_for_status()
for iface in r.json()["ietf-interfaces:interfaces"]["interface"]:
    print(iface["name"], "enabled=" + str(iface.get("enabled")), iface.get("description", ""))
`
      },
      starters: [
        { label: 'Run RESTCONF GET', cmd: 'python restconf_sandbox.py' },
        { label: 'curl interfaces', cmd: 'curl -s -u "$RESTCONF_USER:$RESTCONF_PASSWORD" -H "Accept: application/yang-data+json" https://edge-rtr1.halcyon-freight.example/restconf/data/ietf-interfaces:interfaces' }
      ]
    },
    {
      id: 'webex-ops',
      name: 'Webex ChatOps & Webhooks Sandbox',
      summary: 'List Webex rooms, send markdown alerts, inspect memberships, or test webhook payloads with `WEBEX_ACCESS_TOKEN`.',
      env: ['WEBEX_ACCESS_TOKEN'],
      open: 'webex_sandbox.py',
      files: {
        'webex_sandbox.py': `import os
import requests

BASE = "https://webexapis.com/v1"
HDR = {"Authorization": "Bearer " + os.environ["WEBEX_ACCESS_TOKEN"]}

me = requests.get(f"{BASE}/people/me", headers=HDR).json()
print("Bot identity:", me.get("displayName"), me.get("emails"))

rooms = requests.get(f"{BASE}/rooms", headers=HDR).json()
for room in rooms.get("items", []):
    print("-", room["id"], room["title"])
`
      },
      starters: [
        { label: 'Run Webex script', cmd: 'python webex_sandbox.py' },
        { label: 'curl rooms', cmd: 'curl -s -H "Authorization: Bearer $WEBEX_ACCESS_TOKEN" https://webexapis.com/v1/rooms' }
      ]
    },
    {
      id: 'blank-lab',
      name: 'Clean Python & Git Scratchpad',
      summary: 'Empty lab workspace with all mock API keys exported into the environment and Git ready for `git init`.',
      env: ['MERAKI_DASHBOARD_API_KEY', 'CATALYST_USER', 'CATALYST_PASSWORD', 'RESTCONF_USER', 'RESTCONF_PASSWORD', 'WEBEX_ACCESS_TOKEN', 'HALCYON_API_KEY', 'OAUTH_CLIENT_ID', 'OAUTH_CLIENT_SECRET'],
      open: 'scratch.py',
      files: {
        'scratch.py': `# Experiment freely with Python, requests, PyYAML, unittest, or Git.\nprint("Ready in ~/lab")\n`
      },
      starters: [
        { label: 'Run scratch.py', cmd: 'python scratch.py' },
        { label: 'Init Git repo', cmd: 'git init && git status' },
        { label: 'Show API env', cmd: 'env' }
      ]
    }
  ];

  const AUTOMATION_PATTERNS = [
    {
      id: 'meraki-paging',
      category: 'Meraki API',
      kind: 'python',
      title: 'Follow Link header pagination',
      code: `url = "https://api.meraki.com/api/v1/organizations/804137/devices?perPage=5"
headers = {"Authorization": "Bearer " + os.environ["MERAKI_DASHBOARD_API_KEY"]}
items = []
while url:
    r = requests.get(url, headers=headers)
    r.raise_for_status()
    items.extend(r.json())
    url = r.links.get("next", {}).get("url")`,
      note: 'requests parses RFC 8288 Link headers into r.links["next"]["url"] automatically.'
    },
    {
      id: 'retry-429',
      category: 'HTTP & Limits',
      kind: 'python',
      title: 'Bounded retry with Retry-After on HTTP 429',
      code: `for attempt in range(5):
    r = requests.get(url, headers=headers)
    if r.status_code != 429:
        r.raise_for_status()
        break
    wait = int(r.headers.get("Retry-After", 1))
    time.sleep(wait)`,
      note: 'Always cap retry attempts and sleep the server-advised Retry-After seconds before retrying.'
    },
    {
      id: 'catc-token-task',
      category: 'Catalyst Center',
      kind: 'python',
      title: 'Mint X-Auth-Token and poll async task',
      code: `BASE = "https://catalyst.halcyon-freight.example"
tok = requests.post(
    f"{BASE}/dna/system/api/v1/auth/token",
    auth=(os.environ["CATALYST_USER"], os.environ["CATALYST_PASSWORD"]),
)
tok.raise_for_status()
hdr = {"X-Auth-Token": tok.json()["Token"]}
task_id = requests.get(f"{BASE}/dna/intent/api/v1/task/{tid}", headers=hdr).json()["response"]`,
      note: 'Catalyst Center exchanges Basic credentials for a token sent in X-Auth-Token and wraps payloads in {"response": ...}.'
    },
    {
      id: 'restconf-yang',
      category: 'RESTCONF / YANG',
      kind: 'python',
      title: 'Read or PATCH IOS XE config over RESTCONF',
      code: `BASE = "https://edge-rtr1.halcyon-freight.example/restconf/data"
AUTH = (os.environ["RESTCONF_USER"], os.environ["RESTCONF_PASSWORD"])
HDR = {"Accept": "application/yang-data+json", "Content-Type": "application/yang-data+json"}
r = requests.get(f"{BASE}/ietf-interfaces:interfaces", auth=AUTH, headers=HDR)
r.raise_for_status()`,
      note: 'RFC 8040 requires application/yang-data+json for Accept and Content-Type (otherwise 406 or 415 is returned).'
    },
    {
      id: 'webex-post',
      category: 'Webex ChatOps',
      kind: 'python',
      title: 'Post markdown alert to a Webex room',
      code: `r = requests.post(
    "https://webexapis.com/v1/messages",
    headers={"Authorization": "Bearer " + os.environ["WEBEX_ACCESS_TOKEN"]},
    json={"roomId": room_id, "markdown": "**Alert:** Link flap on edge-rtr1"},
)
r.raise_for_status()`,
      note: 'Using json= automatically serialises the dict and sets Content-Type: application/json.'
    },
    {
      id: 'webhook-hmac',
      category: 'Security',
      kind: 'python',
      title: 'Verify webhook HMAC-SHA256 signature safely',
      code: `import hashlib, hmac
expected = hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
if not hmac.compare_digest(expected, received_sig):
    raise ValueError("Invalid signature")`,
      note: 'Use hmac.compare_digest() for constant-time signature checks against raw request bytes.'
    },
    {
      id: 'unittest-raises',
      category: 'Testing',
      kind: 'python',
      title: 'Assert exceptions with unittest.assertRaises',
      code: `import unittest
class TestValidator(unittest.TestCase):
    def test_rejects_bad_vlan(self):
        with self.assertRaises(ValueError):
            validate_vlan(4095)`,
      note: 'Run unit tests from the terminal with python -m unittest.'
    },
    {
      id: 'curl-restconf',
      category: 'RESTCONF / YANG',
      kind: 'curl',
      title: 'Inspect RESTCONF interfaces via curl',
      code: `curl -s -u "$RESTCONF_USER:$RESTCONF_PASSWORD" -H "Accept: application/yang-data+json" https://edge-rtr1.halcyon-freight.example/restconf/data/ietf-interfaces:interfaces`,
      note: 'Stage directly in the terminal to inspect headers and YANG-modeled JSON payloads.'
    },
    {
      id: 'git-safe-sync',
      category: 'Git',
      kind: 'git',
      title: 'Fetch, inspect upstream, and pull cleanly',
      code: `git fetch && git status && git pull`,
      note: 'Download remote updates first before merging into your branch to avoid non-fast-forward push errors.'
    },
    {
      id: 'jinja2-render',
      category: 'Templates & IaC',
      kind: 'python',
      title: 'Render IOS CLI config cleanly with Jinja2',
      code: `from jinja2 import Environment, FileSystemLoader
env = Environment(loader=FileSystemLoader("templates"), trim_blocks=True, lstrip_blocks=True)
cfg = env.get_template("router.j2").render(hostname="mxp-rtr-01")`,
      note: 'trim_blocks and lstrip_blocks remove blank lines left behind by {% for %} and {% if %} tags.'
    },
    {
      id: 'graphql-query',
      category: 'GraphQL / API Styles',
      kind: 'python',
      title: 'Request exact nested fields with GraphQL',
      code: `q = '{ sites { code devices(status: "offline") { name model } } }'
r = requests.post(
    "https://api.halcyon-freight.example/api/v2/graphql",
    headers={"X-API-Key": os.environ["HALCYON_API_KEY"]},
    json={"query": q},
)
r.raise_for_status()
sites = r.json()["data"]["sites"]`,
      note: 'GraphQL avoids over-fetching unused fields and collapses multi-endpoint REST loops into one POST query.'
    },
    {
      id: 'ipv6-validation',
      category: 'IPv6 & Subnets',
      kind: 'python',
      title: 'Validate /64 prefixes and fe80:: link-local next-hops',
      code: `import ipaddress
site = ipaddress.ip_network("2001:db8:11::/48")
vlan = ipaddress.ip_network("2001:db8:11:10::/64")
nh = ipaddress.ip_address("fe80::1")
assert vlan.prefixlen == 64 and vlan.subnet_of(site) and nh.is_link_local`,
      note: 'IPv6 LANs use /64 prefixes, routers often use fe80::/10 link-local next-hops, and IPv6 has no broadcast address.'
    },
    {
      id: 'oauth-token',
      category: 'HTTP & Limits',
      kind: 'python',
      title: 'Exchange OAuth 2.0 client credentials and refresh on 401',
      code: `BASE = "https://api.halcyon-freight.example/api/v2"
tok = requests.post(f"{BASE}/oauth/token", data={
    "grant_type": "client_credentials",
    "client_id": os.environ["OAUTH_CLIENT_ID"],
    "client_secret": os.environ["OAUTH_CLIENT_SECRET"],
}).json()["access_token"]
r = requests.get(f"{BASE}/oauth/deployments", headers={"Authorization": f"Bearer {tok}"})`,
      note: 'OAuth 2.0 token endpoints expect form-encoded grant_type=client_credentials; refresh and retry when a token expires (401).'
    },
    {
      id: 'json-rpc',
      category: 'GraphQL / API Styles',
      kind: 'python',
      title: 'Send batched JSON-RPC 2.0 calls and correlate by id',
      code: `batch = [
    {"jsonrpc": "2.0", "method": "device.checkPort", "params": {"device": "bgy-dist-01", "port": "Gi1/0/24"}, "id": 1}
]
r = requests.post("https://api.halcyon-freight.example/api/v2/rpc", headers={"X-API-Key": os.environ["HALCYON_API_KEY"]}, json=batch)
for item in r.json():
    print(item.get("result") or item.get("error"))`,
      note: 'JSON-RPC wraps outcomes inside HTTP 200 envelopes: match responses by "id" and check "error" before reading "result".'
    },
    {
      id: 'sqlite-param',
      category: 'Security',
      kind: 'python',
      title: 'Prevent SQL injection and XSS in Python handlers',
      code: `import html, sqlite3
rows = conn.execute("SELECT hostname, description FROM devices WHERE site = ?", (site,)).fetchall()
html_rows = [f"<tr><td>{html.escape(h, quote=True)}</td><td>{html.escape(d, quote=True)}</td></tr>" for h, d in rows]`,
      note: 'Never format untrusted input into SQL queries or HTML strings: bind SQL parameters (?, %s) and escape HTML output.'
    }
  ];

  const api = { diagnoseAutomationError, buildCurlCommand, SANDBOX_PRESETS, AUTOMATION_PATTERNS };
  return api;
});
