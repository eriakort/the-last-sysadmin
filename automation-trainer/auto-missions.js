// Automation Sysadmin — mission data.
// Same shape as the Linux, Network and SQL missions: a ticket, a story, a
// diagnose question, three hints and a debrief. A mission also has starting
// files, the environment variables it provides, optional Git set-up, optional
// interpret questions (`questions`) and a Python check id (`check`, see
// py/halcyon_lab/mission_checks.py). Reference solutions live in
// auto-solutions.js, which only the tests load.
(function (global) {
  'use strict';

  // The six domains of the 200-901 CCNAAUTO v1.1 exam topics, with their weights.
  const DOMAINS = [
    { id: '1.0', name: 'Software Development and Design', weight: 15 },
    { id: '2.0', name: 'Understanding and Using APIs', weight: 20 },
    { id: '3.0', name: 'Cisco Platforms and Development', weight: 15 },
    { id: '4.0', name: 'Application Deployment and Security', weight: 15 },
    { id: '5.0', name: 'Infrastructure and Automation', weight: 20 },
    { id: '6.0', name: 'Network Fundamentals', weight: 15 },
  ];

  const MERAKI = ['MERAKI_DASHBOARD_API_KEY'];
  const ROOT = 'https://git.halcyon-freight.example/netops/';
  const DANA = { name: 'Dana Ricci', email: 'dana.ricci@halcyon-freight.example' };
  const MARCO = { name: 'Marco Bellini', email: 'marco.bellini@halcyon-freight.example' };

  const CHAPTERS = [
    {
      id: 'au-c1', n: 1, domain: '1.0', name: 'First day on the automation desk', topic: 'Data formats, code structure, tests and Git',
      intro: 'Monday 14 December, 08:30. Priya Nair, Halcyon Freight\'s CTO, has moved you from the Linux team to the new automation desk. "Dana built half our scripts before she left, and nobody knows how they work. Start with the data files, then get everything into Git." Your laptop runs Python 3.14, requests and PyYAML, and a terminal with Git.',
      outro: 'Chapter 1 complete. You can read JSON, YAML and XML into Python, you split code into reusable functions with tests, and the scripts are in Git with branches, merges and a shared remote. Next: Priya wants the network itself to answer questions through its APIs.',
    },
    {
      id: 'au-c2', n: 2, domain: '2.0', name: 'The API on-call week', topic: 'REST, authentication, errors, paging, limits and webhooks',
      intro: 'Your first on-call week. Halcyon runs 120 Meraki devices across 12 Italian sites, plus its own inventory API. Every ticket this week is an HTTP problem: a request, a response, and a status code that tells you what went wrong. All hostnames in this lab are answered by mock servers inside your browser: no request leaves it.',
      outro: 'Chapter 2 complete. You authenticate with API keys and tokens, read status codes before you read bodies, page through large lists, back off on 429, poll asynchronous jobs and verify webhook signatures. Next: the Cisco platforms themselves.',
    },
    {
      id: 'au-c3', n: 3, domain: '3.0', name: 'Platforms, not screens', topic: 'Catalyst Center, Meraki, Webex and IOS XE RESTCONF',
      intro: 'Priya: "Stop logging in to things." Halcyon runs Cisco Catalyst Center for the campus, the Meraki dashboard for the depots, Webex for the team, and IOS XE edge routers with RESTCONF. Each one has an API, and the exam expects you to know what each platform is for and to write code against them.',
      outro: 'Chapter 3 complete. You authenticated to a controller with a token, paged through Meraki clients, posted to Webex, changed device tags safely, and read and changed a router through RESTCONF and a YANG model. Next: getting automation into production safely.',
    },
    {
      id: 'au-c4', n: 4, domain: '4.0', name: 'Ship it safely', topic: 'Tests, containers, secrets, CI/CD, OWASP and Bash',
      intro: 'The scripts work. Elena Conti from Security has questions: where do they run, who can read their secrets, what stops a broken change from reaching every site, and what happens when someone types something nasty into the NetOps portal?',
      outro: 'Chapter 4 complete. Your code has tests that catch real bugs, the container image is clean and cache-friendly, secrets stay out of code and logs, the pipeline tests before it deploys, and you can spot the common web risks. Next: managing infrastructure itself as code.',
    },
    {
      id: 'au-c5', n: 5, domain: '5.0', name: 'Infrastructure as code', topic: 'Ansible, NETCONF, diffs, reconciliation, Terraform and flows',
      intro: 'Halcyon wants every change to the network to start as a change in Git. That means reading other people\'s automation (Ansible playbooks, Terraform plans, diffs and diagrams) as fluently as your own Python, and writing jobs that make devices match the intent.',
      outro: 'Chapter 5 complete. You predicted a playbook, parsed NETCONF counters, reviewed a config diff, reconciled a router with its intended state and read a Terraform plan and a sequence diagram. Last stop: the network fundamentals underneath it all.',
    },
    {
      id: 'au-c6', n: 6, domain: '6.0', name: 'Back to the wire', topic: 'Addressing, ports, planes and network constraints',
      intro: 'Every API call rides on IP addressing, routing, DNS, NAT and firewall rules. When automation fails, the cause is often in the network itself. Two last tickets, one with Python and one with your troubleshooting instincts.',
      outro: 'Campaign complete. You have worked through all six domains of the CCNA Automation (200-901) exam topics at Halcyon Freight. Use the Exam practice quiz for the topics that are only described, not done, and try your code on real gear in the Cisco DevNet Sandbox or Cisco Modeling Labs.',
    },
  ];

  const missions = [
    // ---------------- Chapter 1: Software Development and Design ----------------
    {
      id: 'au-json', ch: 'au-c1', topics: ['1.2'], kind: 'code',
      title: 'Which scanners are at MXP?',
      ticket: { id: 'AUT-101', from: 'Luca · MXP warehouse', priority: 'P3', symptom: 'We are ordering new batteries for the handheld scanners at Malpensa. How many do we have, and what are they called?' },
      story: 'Dana kept the device inventory in `inventory.json`. Priya: "Don\'t count them by hand. Write the script once and we can ask it again next month."',
      objective: 'Complete `scanners.py` so it loads `inventory.json` with the `json` module and prints the hostname of every device with role `scanner` at site `MXP`, one per line, sorted A to Z. Run it with `python scanners.py`.',
      learn: {
        concept: 'JSON maps directly onto Python data: objects become dicts, arrays become lists, strings, numbers, true/false and null become str, int/float, True/False and None. `json.load(f)` reads from an open file; `json.loads(text)` reads from a string. Filter with a list comprehension and sort with `sorted()`.',
        example: 'import json\n\nwith open("inventory.json") as f:\n    devices = json.load(f)          # a list of dicts\n\nprinters = [d["hostname"] for d in devices if d["role"] == "printer"]\nfor name in sorted(printers):\n    print(name)',
      },
      diagnose: {
        q: '`inventory.json` starts with `[` and each entry looks like `{"hostname": "mxp-hh-014", "site": "MXP", ...}`. What does `json.load()` return for it?',
        options: ['A list of dicts', 'A dict of lists', 'A list of strings, one per line of the file', 'A string you still have to parse'],
        answer: 0,
        because: 'A JSON array (`[...]`) becomes a Python list, and each JSON object (`{...}`) inside it becomes a dict, so `devices[0]["hostname"]` works.',
      },
      hints: [
        'Open the file with `with open("inventory.json") as f:` and call `json.load(f)`.',
        'Keep the devices where `d["role"] == "scanner" and d["site"] == "MXP"`, and collect `d["hostname"]`.',
        'Loop over `sorted(names)` and print each one. Do not type the hostnames into the script: the check runs it on a different inventory too.',
      ],
      files: {
        'scanners.py': '"""List the handheld scanners at one site."""\nimport json\n\n# TODO: load inventory.json, keep role "scanner" at site "MXP",\n# and print the hostnames sorted A to Z, one per line.\n',
        'inventory.json': JSON.stringify([
          { hostname: 'mxp-hh-014', site: 'MXP', role: 'scanner', model: 'Zebra TC52', ip: '10.11.20.34' },
          { hostname: 'lin-hh-002', site: 'LIN', role: 'scanner', model: 'Zebra TC52', ip: '10.12.20.22' },
          { hostname: 'mxp-prn-03', site: 'MXP', role: 'printer', model: 'Brother TD-4550DNWB', ip: '10.11.10.53' },
          { hostname: 'mxp-hh-003', site: 'MXP', role: 'scanner', model: 'Honeywell CT40', ip: '10.11.20.23' },
          { hostname: 'bgy-hh-011', site: 'BGY', role: 'scanner', model: 'Honeywell CT40', ip: '10.13.20.31' },
          { hostname: 'mxp-lap-21', site: 'MXP', role: 'laptop', model: 'Dell Latitude 5450', ip: '10.11.10.121' },
          { hostname: 'mxp-hh-027', site: 'MXP', role: 'scanner', model: 'Zebra TC52', ip: '10.11.20.47' },
          { hostname: 'mxp-hh-009', site: 'MXP', role: 'scanner', model: 'Zebra TC52', ip: '10.11.20.29' },
          { hostname: 'lin-prn-01', site: 'LIN', role: 'printer', model: 'Brother TD-4550DNWB', ip: '10.12.10.51' },
          { hostname: 'mxp-hh-001', site: 'MXP', role: 'scanner', model: 'Honeywell CT40', ip: '10.11.20.21' },
        ], null, 2) + '\n',
      },
      open: 'scanners.py',
      check: 'au-json',
      debrief: 'Five scanners at MXP: mxp-hh-001, -003, -009, -014 and -027. Because the script reads the data instead of containing it, it gives the right answer for any inventory, which is the point of automating it.',
    },
    {
      id: 'au-yaml', ch: 'au-c1', topics: ['1.1', '1.2'], kind: 'code',
      title: 'From YAML plan to JSON payload',
      ticket: { id: 'AUT-102', from: 'Marco · Network engineering', priority: 'P3', symptom: 'The VLAN plan lives in vlans.yaml, but the provisioning tool only takes JSON. Can you convert it?' },
      story: 'Network engineers like YAML because it is easy to read and edit. APIs and many tools want JSON. Marco needs one flat JSON list he can feed to the provisioning tool.',
      objective: 'Complete `convert.py` so it reads `vlans.yaml` with `yaml.safe_load()` and writes `vlans.json`: a JSON list of objects with the keys `site`, `vlan`, `name` and `subnet`, sorted by site and then by VLAN number. Run it, then open `vlans.json` to check it.',
      learn: {
        concept: 'YAML, JSON and XML can all describe the same data. YAML uses indentation, `key: value` pairs and `-` for list items; JSON uses braces, brackets and quotes; XML uses nested tags. In Python, `yaml.safe_load()` turns YAML into dicts and lists and `json.dump()` writes them back out as JSON. Use `safe_load`: plain `yaml.load()` without a safe Loader can build arbitrary Python objects from untrusted input.',
        example: 'import json, yaml\n\nwith open("hosts.yaml") as f:\n    data = yaml.safe_load(f)\n\nrows = [{"host": h, "ip": ip} for h, ip in data["hosts"].items()]\nwith open("hosts.json", "w") as f:\n    json.dump(rows, f, indent=2)',
      },
      diagnose: {
        q: 'Why should a script that reads YAML from other people use `yaml.safe_load()` rather than `yaml.load()` with the full loader?',
        options: ['safe_load only builds plain data (dicts, lists, strings, numbers) and cannot be tricked into creating arbitrary Python objects', 'safe_load is faster because it skips comments', 'safe_load converts YAML to JSON automatically', 'safe_load accepts tabs for indentation'],
        answer: 0,
        because: 'Full YAML loaders can construct Python objects named in the document, which untrusted input can abuse. `safe_load` restricts the output to standard YAML types.',
      },
      hints: [
        '`yaml.safe_load(f)` returns a dict with one key, `sites`, whose value maps each site code to a list of VLAN dicts.',
        'Loop `for site, vlans in data["sites"].items():` and then over each VLAN, building `{"site": site, "vlan": v["id"], "name": v["name"], "subnet": v["subnet"]}`.',
        'Sort with `rows.sort(key=lambda r: (r["site"], r["vlan"]))` and write with `json.dump(rows, f, indent=2)`.',
      ],
      files: {
        'convert.py': '"""Convert the YAML VLAN plan into the JSON list the provisioning tool expects."""\nimport json\n\nimport yaml\n\n# TODO: read vlans.yaml with yaml.safe_load(), build a list of\n# {"site": ..., "vlan": ..., "name": ..., "subnet": ...} sorted by site then vlan,\n# and write it to vlans.json with json.dump().\n',
        'vlans.yaml': '# VLAN plan per site. Owned by NetOps: change it with a merge request.\nsites:\n  MXP:\n    - {id: 20, name: Scanners, subnet: 10.11.20.0/24}\n    - {id: 10, name: Corp, subnet: 10.11.10.0/24}\n  BGY:\n    - id: 10\n      name: Corp\n      subnet: 10.13.10.0/24\n    - id: 40\n      name: Cameras\n      subnet: 10.13.40.0/24\n  LIN:\n    - id: 30\n      name: Voice\n      subnet: 10.12.30.0/24\n    - id: 10\n      name: Corp\n      subnet: 10.12.10.0/24\n',
      },
      open: 'convert.py',
      check: 'au-yaml',
      debrief: 'Six VLANs, sorted BGY, LIN, MXP. The flow-style lines (`{id: 20, ...}`) and the block style under BGY and LIN load to exactly the same Python dicts: YAML has two notations for the same data.',
    },
    {
      id: 'au-xml', ch: 'au-c1', topics: ['1.2', '5.10'], kind: 'code',
      title: 'Up in the config, down on the wire',
      ticket: { id: 'AUT-103', from: 'NOC', priority: 'P2', symptom: 'edge-rtr2 sent us its interface data as XML. Which interfaces are enabled but not passing traffic?' },
      story: 'A NETCONF reply from edge-rtr2 is saved in `interfaces.xml`. An interface that is administratively enabled but operationally down is a cable, optic or far-end problem, and the NOC wants the list.',
      objective: 'Complete `down.py` so it parses `interfaces.xml` with `xml.etree.ElementTree` and prints `NAME (DESCRIPTION)` for every interface whose `enabled` is `true` and whose `oper-status` is `down`, in the order they appear.',
      learn: {
        concept: 'XML elements can belong to a namespace, declared with `xmlns="..."`. ElementTree includes the namespace in each tag, so `find("interface")` finds nothing when the document uses a default namespace. Pass a prefix map: `root.iter("{urn:...}interface")` or `findall(".//if:interface", {"if": "urn:..."})`.',
        example: 'import xml.etree.ElementTree as ET\n\nNS = {"if": "urn:ietf:params:xml:ns:yang:ietf-interfaces"}\nroot = ET.parse("reply.xml").getroot()\nfor intf in root.findall(".//if:interface", NS):\n    print(intf.findtext("if:name", namespaces=NS))',
      },
      diagnose: {
        q: 'The reply declares `<interfaces xmlns="urn:ietf:params:xml:ns:yang:ietf-interfaces">`. Why does `root.findall(".//interface")` return an empty list?',
        options: ['Every element inside inherits that default namespace, so its real tag is {urn:...}interface, not interface', 'findall only searches the direct children of the root', 'ElementTree cannot read NETCONF replies', 'The file must be loaded with json first'],
        answer: 0,
        because: 'A default namespace applies to the element and all its descendants. ElementTree stores tags as `{namespace}localname`, so searches must use the namespace too.',
      },
      hints: [
        'Use `NS = {"if": "urn:ietf:params:xml:ns:yang:ietf-interfaces"}` and `root.findall(".//if:interface", NS)`.',
        'Read the leaves with `intf.findtext("if:enabled", namespaces=NS)`; they are strings like "true" and "down".',
        'Print `f"{name} ({description})"` only when enabled is "true" and oper-status is "down".',
      ],
      files: {
        'down.py': '"""Report interfaces that are enabled but operationally down."""\nimport xml.etree.ElementTree as ET\n\n# TODO: parse interfaces.xml and print "NAME (DESCRIPTION)" for each interface\n# with enabled = true and oper-status = down.\n',
        'interfaces.xml': '<rpc-reply xmlns="urn:ietf:params:xml:ns:netconf:base:1.0" message-id="101">\n  <data>\n    <interfaces xmlns="urn:ietf:params:xml:ns:yang:ietf-interfaces">\n      <interface>\n        <name>GigabitEthernet1</name>\n        <description>WAN to TIM (circuit TI-55120)</description>\n        <enabled>true</enabled>\n        <oper-status>up</oper-status>\n      </interface>\n      <interface>\n        <name>GigabitEthernet2</name>\n        <description>Uplink to mxp-core-02</description>\n        <enabled>true</enabled>\n        <oper-status>down</oper-status>\n      </interface>\n      <interface>\n        <name>GigabitEthernet3</name>\n        <description>Spare</description>\n        <enabled>false</enabled>\n        <oper-status>down</oper-status>\n      </interface>\n      <interface>\n        <name>GigabitEthernet4</name>\n        <description>Cross-connect to edge-rtr1</description>\n        <enabled>true</enabled>\n        <oper-status>down</oper-status>\n      </interface>\n      <interface>\n        <name>Loopback0</name>\n        <description>Router ID</description>\n        <enabled>true</enabled>\n        <oper-status>up</oper-status>\n      </interface>\n    </interfaces>\n  </data>\n</rpc-reply>\n',
      },
      open: 'down.py',
      check: 'au-xml',
      debrief: 'GigabitEthernet2 and GigabitEthernet4 are enabled but down; GigabitEthernet3 is down because it is shut, which is expected. The same `ietf-interfaces` data appears in RESTCONF as JSON later in this course.',
    },
    {
      id: 'au-functions', ch: 'au-c1', topics: ['1.5', '1.6'], kind: 'code',
      title: 'One function, many scripts',
      ticket: { id: 'AUT-104', from: 'Priya Nair · CTO', priority: 'P3', symptom: 'Three of Dana\'s scripts each have their own copy of the MAC-address clean-up code, and they disagree. Fix it once.' },
      story: 'MAC addresses arrive in three spellings: Cisco\'s `aabb.ccdd.eeff`, Windows\' `AA-BB-CC-DD-EE-FF` and Linux\'s `aa:bb:cc:dd:ee:ff`. Priya wants one module that every script imports.',
      objective: 'Create `netutils.py` with two functions. `normalize_mac(mac)` returns the address as lower-case `aa:bb:cc:dd:ee:ff` for any of the three spellings (or 12 bare hex digits), and raises `ValueError` for anything else. `vlan_ok(vid)` returns `True` only for VLAN numbers you may create on a Cisco switch: 2–1001 and 1006–4094. Then make `report.py` import and use both: `normalize_mac` for the MAC column (print `INVALID` when it raises `ValueError`) and `vlan_ok` to decide which lines get the `  <-- check VLAN` flag.',
      learn: {
        concept: 'A module is a `.py` file; `import netutils` or `from netutils import normalize_mac` reuses its functions in any script in the same folder. Functions should validate their input and raise an exception (here `ValueError`) instead of returning a half-right answer. Code under `if __name__ == "__main__":` runs only when the file is executed directly, not when it is imported.',
        example: '# hostutils.py\ndef fqdn(host, domain="halcyon-freight.example"):\n    if not host or "." in host:\n        raise ValueError(f"not a short hostname: {host!r}")\n    return f"{host}.{domain}"\n\n# any_script.py\nfrom hostutils import fqdn\nprint(fqdn("edge-rtr1"))',
      },
      diagnose: {
        q: 'Which VLAN numbers can you not create or delete on a Cisco IOS switch, so `vlan_ok` must reject them?',
        options: ['1 and 1002–1005, the default VLANs', 'Only 0 and 4095', 'Every VLAN above 1005', 'Only VLAN 1'],
        answer: 0,
        because: 'VLAN 1 and VLANs 1002–1005 (the legacy FDDI and Token Ring defaults) always exist and cannot be created or removed. 0 and 4095 are reserved by 802.1Q. 1006–4094 is the extended range, which you can use.',
      },
      hints: [
        'Strip the separators first: `digits = mac.replace(":", "").replace("-", "").replace(".", "").lower()`.',
        'Check `len(digits) == 12 and all(c in "0123456789abcdef" for c in digits)`, else `raise ValueError(...)`. Then join pairs: `":".join(digits[i:i+2] for i in range(0, 12, 2))`.',
        'In `report.py`, replace the local clean-up code with `from netutils import normalize_mac, vlan_ok`.',
      ],
      files: {
        'report.py': '"""Print each switch-port client with a clean MAC address and flag bad VLANs."""\n\n# TODO: import normalize_mac and vlan_ok from netutils instead of this copy.\ndef clean(mac):\n    return mac.lower().replace("-", ":")\n\n\nwith open("ports.txt") as f:\n    for line in f:\n        if not line.strip():\n            continue\n        port, mac, vlan = line.split()\n        try:\n            mac = clean(mac)\n        except ValueError:\n            mac = "INVALID"\n        flag = "" if int(vlan) > 1 else "  <-- check VLAN"\n        print(f"{port} {mac} vlan {vlan}{flag}")\n',
        'ports.txt': 'Gi1/0/1 AABB.CC00.0101 10\nGi1/0/2 a4-5e-60-11-22-33 20\nGi1/0/3 e0:55:3d:aa:bb:cc 1\nGi1/0/4 zz:zz:zz:00:11:22 20\nGi1/0/5 70:1F:53:00:0A:0B 1003\n',
      },
      open: 'report.py',
      check: 'au-functions',
      debrief: 'One tested function now serves every script, and a bad MAC raises an error instead of slipping through. Pulling repeated logic into a module is the first step towards the design patterns on the exam, such as MVC, which separates data, logic and presentation.',
    },
    {
      id: 'au-tdd', ch: 'au-c1', topics: ['1.3', '4.5'], kind: 'code',
      title: 'Make the tests pass',
      ticket: { id: 'AUT-105', from: 'Marco · Network engineering', priority: 'P3', symptom: 'The IP-plan tool says our point-to-point /31 links have zero usable addresses, so it refuses to assign them.' },
      story: 'Marco has already written the tests in `test_subnets.py`, test-driven style: they describe what `usable_hosts()` must return. Two of them fail. Your job is to change the code until every test passes, without editing the tests.',
      objective: 'Fix `usable_hosts(cidr)` in `subnets.py` so `python -m unittest` passes: /24 has 254 usable hosts, /30 has 2, a /31 point-to-point link has 2 (RFC 3021), a /32 host route has 1, and a network written with host bits set (like `10.11.20.7/24`) raises `ValueError`.',
      learn: {
        concept: 'In test-driven development you write a failing test first, then the simplest code that makes it pass, then tidy up. Python\'s `unittest` finds classes that subclass `unittest.TestCase` and runs their `test_*` methods; `python -m unittest` discovers `test*.py` files in the current folder. A run ends with `OK` or `FAILED (failures=N)`.',
        example: 'import unittest\nfrom mymodule import double\n\nclass DoubleTest(unittest.TestCase):\n    def test_two(self):\n        self.assertEqual(double(2), 4)\n\n    def test_rejects_text(self):\n        with self.assertRaises(TypeError):\n            double("x")',
      },
      diagnose: {
        q: 'Why does a /31 have 2 usable addresses instead of 0?',
        options: ['RFC 3021 lets point-to-point links use both addresses, because they need no network or broadcast address', 'Because /31 is an IPv6 prefix', 'Because routers always reserve one address for the gateway', 'It does not: a /31 has 0 usable addresses'],
        answer: 0,
        because: 'On a link with exactly two ends, a broadcast address is pointless, so RFC 3021 allows both addresses of a /31 to be assigned. A /32 identifies a single host (for example a loopback).',
      },
      hints: [
        'Run `python -m unittest` first and read which tests fail and what they expected.',
        '`ipaddress.ip_network(cidr)` already raises `ValueError` when host bits are set; keep using it.',
        'Return `net.num_addresses` when `net.prefixlen >= 31`, otherwise `net.num_addresses - 2`.',
      ],
      files: {
        'subnets.py': '"""Address-plan helpers."""\nimport ipaddress\n\n\ndef usable_hosts(cidr):\n    """Number of assignable host addresses in an IPv4 network such as "10.0.0.0/24"."""\n    net = ipaddress.ip_network(cidr)\n    return net.num_addresses - 2\n',
        'test_subnets.py': 'import unittest\n\nfrom subnets import usable_hosts\n\n\nclass UsableHostsTest(unittest.TestCase):\n    def test_slash_24(self):\n        self.assertEqual(usable_hosts("10.11.20.0/24"), 254)\n\n    def test_slash_30(self):\n        self.assertEqual(usable_hosts("10.0.255.0/30"), 2)\n\n    def test_point_to_point_slash_31(self):\n        self.assertEqual(usable_hosts("10.0.255.4/31"), 2)\n\n    def test_host_route_slash_32(self):\n        self.assertEqual(usable_hosts("10.255.0.1/32"), 1)\n\n    def test_rejects_host_bits(self):\n        with self.assertRaises(ValueError):\n            usable_hosts("10.11.20.7/24")\n\n\nif __name__ == "__main__":\n    unittest.main()\n',
      },
      open: 'subnets.py',
      check: 'au-tdd',
      debrief: 'All five tests pass, and the checker\'s own extra cases (/29, /16 and nonsense input) pass too. The tests now protect the fix: if anyone breaks /31 handling again, `python -m unittest` will say so before the tool reaches production.',
    },
    {
      id: 'au-git-first', ch: 'au-c1', topics: ['1.7', '1.8'], kind: 'git',
      title: 'Put the scripts in Git, but not the password',
      ticket: { id: 'AUT-106', from: 'Elena Conti · Security', priority: 'P2', symptom: 'Dana\'s scripts only exist on one laptop, and that folder also holds secrets.env with the router password. Version them, safely.' },
      story: 'Version control gives you history, blame, review and a way back when a change breaks something. But anything you commit stays in the history forever, so secrets must never enter it. Elena\'s rule: credentials live in environment variables or a vault, never in a repository.',
      objective: 'In the terminal: create a Git repository in `~/lab`, add a `.gitignore` that ignores `secrets.env` and the `__pycache__/` folder, and commit `README.md`, `backup_configs.py` and `.gitignore` in one commit. `secrets.env` must not be in any commit, and the working tree must be clean afterwards.',
      learn: {
        concept: '`git init` creates a repository. `git status` shows what changed; `git add` stages files for the next commit; `git commit -m "..."` records the staged snapshot. A `.gitignore` lists patterns Git should not track: `secrets.env` matches that file anywhere, and `__pycache__/` matches any folder of that name. `git log` shows the history.',
        example: '$ git init\n$ printf "*.log\\nbuild/\\n" > .gitignore\n$ git add .gitignore app.py\n$ git status\n$ git commit -m "Add the app"\n$ git log --oneline',
      },
      diagnose: {
        q: 'You committed a token by mistake, then deleted the file and committed again. Is the token gone?',
        options: ['No: it is still in the earlier commit, so you must also revoke and replace the token', 'Yes: Git only keeps the latest version of each file', 'Yes, once you run git status', 'Only if the repository is private'],
        answer: 0,
        because: 'Every commit is a full snapshot that stays in the history. Anyone with the repository can check out the old commit. Treat a committed secret as leaked: revoke it, then clean the history if needed.',
      },
      hints: [
        'Start with `git init`, then `git status` to see the untracked files.',
        'Create the ignore file in the editor (New file → `.gitignore`) or with `printf "secrets.env\\n__pycache__/\\n" > .gitignore`.',
        '`git add .gitignore README.md backup_configs.py`, then `git commit -m "Add backup script"`, then `git status` should say the tree is clean.',
      ],
      files: {
        'README.md': '# NetOps scripts\n\nScripts the automation desk runs against Halcyon Freight\'s network.\n\n- `backup_configs.py` saves the running configuration of the edge routers.\n\nCredentials come from environment variables; see secrets.env on the jump host (never commit it).\n',
        'backup_configs.py': '"""Save the running configuration of each edge router (RESTCONF)."""\nimport os\n\nimport requests\n\nROUTERS = ["edge-rtr1.halcyon-freight.example"]\nAUTH = (os.environ.get("RESTCONF_USERNAME", ""), os.environ.get("RESTCONF_PASSWORD", ""))\n\nfor host in ROUTERS:\n    r = requests.get(f"https://{host}/restconf/data/Cisco-IOS-XE-native:native/hostname",\n                     auth=AUTH, headers={"Accept": "application/yang-data+json"})\n    print(host, r.status_code)\n',
        'secrets.env': 'RESTCONF_USERNAME=automation\nRESTCONF_PASSWORD=Rtr-Conf!2026\n',
      },
      git: 'empty',
      check: 'au-git-first',
      debrief: 'The repository has one commit with the script, the README and the ignore rules, and `git status` stays quiet about secrets.env. In real life you would also add a pre-commit secret scanner, because .gitignore only stops files it knows about.',
    },
    {
      id: 'au-git-branch', ch: 'au-c1', topics: ['1.7', '1.8'], kind: 'git',
      title: 'A branch for review',
      ticket: { id: 'AUT-107', from: 'Marco · Network engineering', priority: 'P3', symptom: 'BGY needs VLAN 40 for the new cameras. Please push it on a branch so I can review it before it reaches main.' },
      story: 'You already cloned `site-configs` from Halcyon\'s Git server into `~/lab/site-configs`. Changes to main go through review: you push a feature branch, a colleague reviews it, and only then is it merged.',
      objective: 'In `site-configs`: create and switch to a branch named `bgy-vlan40`, add VLAN 40 named `Cameras` with subnet `10.13.40.0/24` to `sites/bgy.yaml`, commit it, and push the branch to `origin`, setting its upstream. Leave `main` unchanged on the server.',
      learn: {
        concept: 'A branch is a movable name for a line of commits. `git switch -c NAME` creates one from where you are and moves to it. Commits on it do not touch main. `git push -u origin NAME` uploads the branch and records `origin/NAME` as its upstream, so later a plain `git push` or `git pull` knows where to go.',
        example: '$ cd site-configs\n$ git switch -c fix-typo\n# ...edit a file...\n$ git commit -am "Fix the typo in the README"\n$ git push -u origin fix-typo\n$ git branch -a',
      },
      diagnose: {
        q: 'Why push a branch instead of committing straight to main?',
        options: ['So a colleague can review and test the change before it is merged into the shared main branch', 'Because Git cannot push main', 'Because branches make the repository smaller', 'Because commits on main cannot be undone'],
        answer: 0,
        because: 'A feature branch isolates work in progress. The branch becomes a merge (pull) request: reviewers comment, automated tests run, and main only receives changes that passed both.',
      },
      hints: [
        '`cd site-configs`, then `git switch -c bgy-vlan40`.',
        'Edit `sites/bgy.yaml` in the editor: add `- {id: 40, name: Cameras, subnet: 10.13.40.0/24}` under `vlans:`, matching the other lines.',
        '`git commit -am "Add camera VLAN 40 at BGY"`, then `git push -u origin bgy-vlan40`.',
      ],
      files: {},
      git: 'site-configs',
      check: 'au-git-branch',
      debrief: 'The server now has `bgy-vlan40` with your commit, and main is untouched until the review is done. `git branch -vv` would show your local branch tracking `origin/bgy-vlan40`.',
    },
    {
      id: 'au-git-conflict', ch: 'au-c1', topics: ['1.8'], kind: 'git',
      title: 'Two people, one NTP line',
      ticket: { id: 'AUT-108', from: 'Priya Nair · CTO', priority: 'P2', symptom: 'Marco\'s NTP branch and Dana\'s last change both edited the same line of the router template. Merge them, and use the new servers.' },
      story: 'In `router-templates`, Dana changed the NTP line on main just before she left, while Marco replaced the NTP servers on his `ntp-update` branch. The agreed result is the new primary server with `prefer` and the new secondary: `ntp server 10.0.0.123 prefer` and `ntp server 10.0.0.124`.',
      objective: 'In `router-templates`, merge `origin/ntp-update` into `main`. When Git reports a conflict, edit `base.cfg` so its NTP section is exactly the two agreed lines with no conflict markers left, stage it, commit the merge, and push `main`.',
      learn: {
        concept: 'Git merges changes to different lines automatically. When both sides changed the same lines, it stops and writes both versions into the file between conflict markers: `<<<<<<< HEAD` (your side), `=======`, and `>>>>>>> other` (theirs). You decide the final text, delete the markers, `git add` the file to mark it resolved, and `git commit` to finish the merge.',
        example: '$ git merge feature\nCONFLICT (content): Merge conflict in app.cfg\n# edit app.cfg: keep the right lines, delete <<<<<<<, ======= and >>>>>>>\n$ git add app.cfg\n$ git commit --no-edit',
      },
      diagnose: {
        q: 'After you edit away the conflict markers, why do you still need `git add base.cfg`?',
        options: ['Staging the file is how you tell Git the conflict in it is resolved; until then git commit refuses', 'git add downloads Marco\'s version again', 'git add deletes the merge', 'It is optional: git commit stages every file'],
        answer: 0,
        because: 'During a merge, conflicted files are marked unmerged in the index. `git add` records your resolution and clears that mark; then `git commit` can create the merge commit.',
      },
      hints: [
        '`cd router-templates`, then `git merge origin/ntp-update`. Git will report the conflict.',
        'Open `router-templates/base.cfg` in the editor. Replace everything from `<<<<<<<` to `>>>>>>>` with the two agreed lines.',
        '`git add base.cfg`, `git commit --no-edit` (this lab has no commit editor), then `git push`.',
      ],
      files: {},
      git: 'router-templates',
      check: 'au-git-conflict',
      debrief: 'Main now has a merge commit with both histories, and the template carries the agreed NTP servers. `git log --oneline` shows Dana\'s commit, Marco\'s commit and your merge.',
    },
    {
      id: 'au-git-teammate', ch: 'au-c1', topics: ['1.8'], kind: 'git',
      title: 'Rejected: someone pushed first',
      ticket: { id: 'AUT-109', from: 'Luca · Operations', priority: 'P3', symptom: 'The Turin crossdock (TRN) is open. Please add it to the site list.' },
      story: 'You have a clone of `site-list` in `~/lab/site-list`. What you don\'t know yet: Marco pushed a change to the same repository a few minutes ago. Shared branches move while you work.',
      objective: 'In `site-list`, add `  - TRN` at the end of the list in `sites.yaml`, commit it, and push. When the push is rejected, bring in Marco\'s work with `git pull`, then push again. The server\'s `main` must end up with both Marco\'s commit and yours.',
      learn: {
        concept: '`git push` only moves the server\'s branch forward if your commits are built on top of it (a fast-forward). If someone pushed first, Git rejects your push. `git pull` = `git fetch` (download their commits) + `git merge` (combine them with yours). After the merge, your branch contains both lines of work and the push succeeds.',
        example: '$ git push\n ! [rejected]        main -> main (fetch first)\n$ git pull\nMerge made by the \'ort\' strategy.\n$ git push',
      },
      diagnose: {
        q: 'Git rejected your push with "(fetch first)". What is the safe next step?',
        options: ['git pull, check the result, then push again', 'git push --force, because your version is newer', 'Delete your clone and clone again, losing your commit', 'Wait: Git retries the push automatically'],
        answer: 0,
        because: 'The server has commits you do not have. Pulling merges them with yours; force-pushing would delete your colleague\'s work from the shared branch.',
      },
      hints: [
        '`cd site-list`, add the line in the editor, then `git commit -am "Add TRN"`.',
        '`git push` will be rejected. Read the hint lines Git prints.',
        'Run `git pull` (this lab merges on pull), then `git push`. `git log --oneline` shows the merge.',
      ],
      files: {},
      git: 'site-list',
      check: 'au-git-teammate',
      debrief: 'The server has Marco\'s owners file and your TRN line, joined by a merge commit. Pull before you start work and push small changes often, and this happens less.',
    },
    {
      id: 'au-oop', ch: 'au-c1', topics: ['1.5', '1.6'], kind: 'code',
      title: 'Model devices with classes and MVC',
      ticket: { id: 'AUT-110', from: 'Priya Nair · CTO', priority: 'P3', symptom: 'Every script passes raw JSON dicts around and breaks on a typo. Split the inventory code into a clean Device class and MVC layers.' },
      story: 'The Model-View-Controller (MVC) pattern separates data and rules (Model), output formatting (View), and workflow coordination (Controller). Using a Python `Device` class gives every record predictable attributes and methods.',
      objective: 'Complete `device_mvc.py`: finish the `Device` class (`hostname`, `site`, `role`, `status`, plus `is_healthy()` returning `True` only when `status == "online"`, and `summary()` returning `"HOSTNAME (SITE, ROLE): STATUS"`), `load_devices(path)` returning `[Device(...), ...]` (Model), `format_unhealthy(devices)` returning sorted summary lines for non-online devices (View), and `run_report(path)` printing them (Controller).',
      learn: {
        concept: 'A Python `class` bundles state (attributes on `self` set in `__init__`) with behaviour (methods taking `self`). Software design patterns describe reusable ways to split responsibilities: **MVC** separates Model (data and domain logic), View (presentation) and Controller (coordination); **Observer** lets subscribers receive notifications when state changes (like webhooks).',
        example: 'class Interface:\n    def __init__(self, name, enabled):\n        self.name = name\n        self.enabled = enabled\n\n    def status_label(self):\n        return "up" if self.enabled else "admin-down"',
      },
      diagnose: {
        q: 'In the Model-View-Controller (MVC) pattern, which component formats output strings for the user without owning database queries or API calls?',
        options: ['The View', 'The Model', 'The Controller', 'The Transport'],
        answer: 0,
        because: 'The View presents data supplied by the Controller; the Model owns data structure and domain rules; the Controller coordinates input, model updates and views.',
      },
      hints: [
        '`is_healthy(self)` should return `self.status == "online"`. `summary(self)` returns `f"{self.hostname} ({self.site}, {self.role}): {self.status}"`.',
        'In `load_devices(path)`, open `path`, parse JSON with `json.load(f)`, and build `Device(d["hostname"], d["site"], d["role"], d["status"])` for each row.',
        'In `format_unhealthy(devices)`, keep `d for d in devices if not d.is_healthy()`, sort by `d.hostname`, and return `[d.summary() for d in ...]`.',
      ],
      files: {
        'device_mvc.py': '"""Inventory report split cleanly into Model (Device), View and Controller."""\nimport json\n\n\nclass Device:\n    """Model representing one managed network device."""\n\n    def __init__(self, hostname: str, site: str, role: str, status: str):\n        self.hostname = hostname\n        self.site = site\n        self.role = role\n        self.status = status\n\n    def is_healthy(self) -> bool:\n        # TODO: return True only when status == "online"\n        return True\n\n    def summary(self) -> str:\n        # TODO: return "HOSTNAME (SITE, ROLE): STATUS"\n        return ""\n\n\ndef load_devices(path: str) -> list[Device]:\n    """Model loader: read JSON inventory into Device objects."""\n    # TODO: read path with json.load() and return a list of Device instances\n    return []\n\n\ndef format_unhealthy(devices: list[Device]) -> list[str]:\n    """View: render sorted summary lines for devices that are not online."""\n    # TODO: filter with is_healthy(), sort by hostname, call .summary()\n    return []\n\n\ndef run_report(path: str = "devices.json") -> None:\n    """Controller: coordinate loading the model and printing the view."""\n    for line in format_unhealthy(load_devices(path)):\n        print(line)\n\n\nif __name__ == "__main__":\n    run_report()\n',
        'devices.json': JSON.stringify([
          { hostname: 'mxp-core-01', site: 'MXP', role: 'core', status: 'online' },
          { hostname: 'bgy-ms-02', site: 'BGY', role: 'switch', status: 'offline' },
          { hostname: 'lin-ms-02', site: 'LIN', role: 'switch', status: 'alerting' },
          { hostname: 'fco-mr-04', site: 'FCO', role: 'ap', status: 'offline' },
          { hostname: 'mxp-dist-01', site: 'MXP', role: 'distribution', status: 'online' },
        ], null, 2) + '\n',
      },
      open: 'device_mvc.py',
      check: 'au-oop',
      debrief: 'Three unhealthy devices printed cleanly, and changing how the table renders means editing only `format_unhealthy()` without touching `load_devices()` or `Device`. Separating Model, View and Controller keeps automation code testable.',
    },
    {
      id: 'au-git-rollback', ch: 'au-c1', topics: ['1.7', '1.8'], kind: 'git',
      title: 'Inspect history and undo a broken push',
      ticket: { id: 'AUT-111', from: 'Elena Conti · Security', priority: 'P1', symptom: 'Someone pushed an "emergency" permit-any rule to edge-acls on main. Find out which commit did it and revert acl.cfg safely.' },
      story: 'You have a clone of `edge-acls` in `~/lab/edge-acls`. Earlier, Marco added the monitoring host cleanly, then a later commit introduced a dangerous `5 permit ip any any` rule and pushed it to `main`. Never rewrite shared history on `main`: restore the known-good file into a new commit and push.',
      objective: 'In `edge-acls`: inspect history with `git log -p`, restore `acl.cfg` from the parent commit (`HEAD~1`) while preserving Marco\'s monitoring rule (`10.0.0.51`), commit the fix on `main` and `git push`.',
      learn: {
        concept: '`git log -p` shows every commit\'s diff. `git diff HEAD~1` compares the previous commit with the current state. When a bad commit is already pushed to a shared branch, keep the audit trail intact by restoring the earlier file (`git restore --source HEAD~1 file`) and making a new forward commit, rather than rewriting history with `git reset --hard` and `push --force`.',
        example: '$ cd edge-acls\n$ git log --oneline -p\n$ git restore --source HEAD~1 acl.cfg\n$ git commit -am "Restore safe management ACL"\n$ git push',
      },
      diagnose: {
        q: 'Why restore the good file in a new commit instead of running `git reset --hard HEAD~1` and `git push --force` on main?',
        options: ['Resetting shared branches deletes history for everyone else; a forward revert commit repairs main while preserving the audit trail', 'git restore deletes the Git repository', 'A new commit is compressed smaller than reset', 'git log stops working after a commit'],
        answer: 0,
        because: 'Rewriting published history breaks every teammate\'s clone and erases who approved what. Fixing forward keeps the history linear and auditable.',
      },
      hints: [
        '`cd edge-acls` then run `git log -p` to see the three commits and spot which one added `5 permit ip any any`.',
        'Run `git restore --source HEAD~1 acl.cfg` (or edit out the bad rule cleanly) and verify with `git diff`.',
        'Run `git commit -am "Remove emergency permit-any rule"` and then `git push`.',
      ],
      files: {},
      git: 'acl-history',
      check: 'au-git-rollback',
      debrief: 'Main is clean again with 4 commits in the audit log: baseline, Marco\'s SNMP addition, the mistake, and your fix. Inspecting `git log -p` and restoring from an earlier revision is how version control turns a P1 outage into a 30-second recovery.',
    },
    {
      id: 'au-observer', ch: 'au-c1', topics: ['1.6', '1.5', '1.3'], kind: 'code',
      title: 'Broadcast telemetry with the Observer pattern',
      ticket: { id: 'AUT-112', from: 'Priya Nair · CTO', priority: 'P3', symptom: 'Our polling loop hard-codes Slack alerts, pager hooks, and log writes in one giant if/else block. Build an Observer EventBus so features subscribe cleanly.' },
      story: 'Beyond **MVC**, the **Observer pattern** lets one publisher broadcast events to any number of independent subscribers without knowing what each subscriber does. When a link flaps, the telemetry collector emits `"link.down"` and every registered listener reacts automatically.',
      objective: 'Complete `EventBus` in `observer.py`: `subscribe(event_type, handler)` adds `handler` once per `event_type` (preserving order without duplicates); `unsubscribe(event_type, handler)` removes `handler` cleanly (no error if missing); `publish(event_type, payload)` calls every subscriber for `event_type` in subscription order with `payload`. Keep the sample wiring in `__main__` working.',
      learn: {
        concept: 'In the **Observer pattern**, a subject keeps a list of callback functions (observers) keyed by event name. Publishers call `publish(event, data)` without hard-coding callers; observers can attach (`subscribe`) and detach (`unsubscribe`) at runtime. This mirrors how message brokers, Cisco Webex webhooks, and GUI callbacks decouple emitters from listeners.',
        example: 'class Notifier:\n    def __init__(self):\n        self._subs = {}\n\n    def subscribe(self, topic, fn):\n        lst = self._subs.setdefault(topic, [])\n        if fn not in lst:\n            lst.append(fn)\n\n    def publish(self, topic, msg):\n        for fn in list(self._subs.get(topic, [])):\n            fn(msg)',
      },
      diagnose: {
        q: 'Which problem does the Observer pattern solve compared with calling slack_alert(), email_ops(), and write_audit() directly inside check_links()?',
        options: ['It decouples event producers from consumers so new reactions can subscribe or unsubscribe without editing check_links()', 'It compiles Python functions into C', 'It replaces TCP sockets with UDP multicast', 'It removes the need for error handling in handlers'],
        answer: 0,
        because: 'The link checker just publishes "link.down"; alert sinks come and go via subscribe/unsubscribe without modifying the publisher.',
      },
      hints: [
        'Store subscribers in `self._handlers: dict[str, list]` initialised in `__init__`.',
        'In `subscribe`, check `if handler not in handlers: handlers.append(handler)`; in `unsubscribe`, remove only if present (`if handler in handlers: handlers.remove(handler)`).',
        'In `publish`, iterate over `list(self._handlers.get(event_type, []))` and invoke `handler(payload)` for each subscriber.',
      ],
      files: {
        'observer.py': '"""Decoupled NetOps event bus implementing the Observer pattern."""\nfrom __future__ import annotations\n\n\nclass EventBus:\n    """Subject that manages event subscribers and notifies them on publish."""\n\n    def __init__(self):\n        self._handlers: dict[str, list] = {}\n\n    def subscribe(self, event_type: str, handler) -> None:\n        """Register handler for event_type (ignore duplicates)."""\n        # TODO: store handler under self._handlers[event_type]\n        pass\n\n    def unsubscribe(self, event_type: str, handler) -> None:\n        """Detach handler from event_type without failing if not registered."""\n        # TODO: remove handler from self._handlers[event_type] if present\n        pass\n\n    def publish(self, event_type: str, payload: dict) -> None:\n        """Notify every handler registered for event_type in order."""\n        # TODO: invoke each subscriber with payload\n        pass\n\n\ndef log_alert(payload: dict) -> None:\n    print(f"LOG {payload[\'device\']} {payload[\'port\']} -> {payload[\'reason\']}")\n\n\ndef page_oncall(payload: dict) -> None:\n    if payload.get("severity") == "critical":\n        print(f"PAGE on-call for {payload[\'device\']} ({payload[\'reason\']})")\n\n\nif __name__ == "__main__":\n    bus = EventBus()\n    bus.subscribe("link.down", log_alert)\n    bus.subscribe("link.down", page_oncall)\n    bus.subscribe("link.down", log_alert)  # duplicate subscribe must not double-log\n    bus.publish("link.down", {"device": "mxp-core-01", "port": "Te1/1/1", "reason": "LOS", "severity": "critical"})\n    bus.unsubscribe("link.down", page_oncall)\n    bus.publish("link.down", {"device": "bgy-dist-01", "port": "Gi1/0/48", "reason": "admin-down", "severity": "critical"})\n',
      },
      open: 'observer.py',
      check: 'au-observer',
      debrief: 'Two events fired cleanly: duplicate registration was ignored on the first event, and detaching `page_oncall` stopped the page on the second event without touching any event producer code.',
    },

    // ---------------- Chapter 2: Understanding and Using APIs ----------------
    {
      id: 'au-first-get', ch: 'au-c2', topics: ['2.1', '2.7', '2.9'], kind: 'code',
      title: 'Hello, Meraki',
      ticket: { id: 'AUT-201', from: 'Priya Nair · CTO', priority: 'P3', symptom: 'Before we automate anything: which Meraki organizations can our API key see?' },
      story: 'The Meraki Dashboard API key is in the environment variable `MERAKI_DASHBOARD_API_KEY` (type `env` in the terminal). The documented call is `GET https://api.meraki.com/api/v1/organizations` with the header `Authorization: Bearer <key>`.',
      objective: 'Complete `orgs.py` so it reads the key from the environment, calls `GET /organizations` with the `requests` library and a Bearer `Authorization` header, and prints one line per organization: `ID NAME`. Do not write the key into the script.',
      learn: {
        concept: 'A REST request has a method (GET reads, POST creates, PUT/PATCH change, DELETE removes), a URL, headers and an optional body. `requests.get(url, headers={...})` returns a Response: check `r.status_code` (200 means OK), then `r.json()` parses the body. Reading secrets with `os.environ["NAME"]` keeps them out of your code.',
        example: 'import os\nimport requests\n\ntoken = os.environ["WEBEX_TOKEN"]\nr = requests.get("https://webexapis.com/v1/people/me",\n                 headers={"Authorization": f"Bearer {token}"})\nr.raise_for_status()           # stop here on 4xx/5xx\nprint(r.json()["displayName"])',
      },
      diagnose: {
        q: 'Which part of the HTTP request carries the API key here?',
        options: ['A request header: Authorization: Bearer <key>', 'The URL path, after /organizations', 'The JSON body of the GET request', 'A cookie set by the dashboard login page'],
        answer: 0,
        because: 'The Dashboard API v1 documentation specifies the standard Authorization header with the Bearer scheme. Keys in URLs end up in logs and browser history, which is why APIs prefer headers.',
      },
      hints: [
        '`key = os.environ["MERAKI_DASHBOARD_API_KEY"]` and `headers = {"Authorization": f"Bearer {key}"}`.',
        '`r = requests.get("https://api.meraki.com/api/v1/organizations", headers=headers)`, then `r.raise_for_status()`.',
        'Loop `for org in r.json():` and `print(org["id"], org["name"])`.',
      ],
      files: {
        'orgs.py': '"""List the Meraki organizations our API key can access."""\nimport os\n\nimport requests\n\nBASE = "https://api.meraki.com/api/v1"\n\n# TODO: read the key from MERAKI_DASHBOARD_API_KEY, GET {BASE}/organizations\n# with an "Authorization: Bearer <key>" header, and print "ID NAME" per organization.\n',
      },
      env: MERAKI,
      open: 'orgs.py',
      check: 'au-first-get',
      debrief: 'Two organizations: 804137 Halcyon Freight and 804138 Halcyon Labs Sandbox. Almost every later call needs the organization ID, so scripts usually start exactly like this one. You can try the same call with curl in the terminal.',
    },
    {
      id: 'au-401', ch: 'au-c2', topics: ['2.5', '2.7'], kind: 'code',
      title: '401 after the key rotation',
      ticket: { id: 'AUT-202', from: 'NOC', priority: 'P2', symptom: 'The device-count dashboard shows 0 since Friday. The script log says "401".' },
      story: 'Elena rotated the Meraki API key on Friday and revoked the old one. Dana\'s `device_count.py` still has the old key typed into it, and it uses the older header name. The new key is in `MERAKI_DASHBOARD_API_KEY`.',
      objective: 'Fix `device_count.py`: read the key from the environment and send it as `Authorization: Bearer <key>`, find the organization named `Halcyon Freight` by name, and print exactly `Halcyon Freight: N devices` with the number of devices from `GET /organizations/{organizationId}/devices`. Run it and read the response bodies if anything fails.',
      learn: {
        concept: '401 Unauthorized means the server did not accept who you are: missing, wrong, expired or revoked credentials. 403 Forbidden means it knows who you are but you may not do this. Read the response body: APIs usually explain the error there. Never hard-code keys: when a key is rotated, every copy must change.',
        example: 'r = requests.get(url, headers=headers)\nif r.status_code == 401:\n    print("Check the API key:", r.text)\nr.raise_for_status()',
      },
      diagnose: {
        q: 'The response is `401 Unauthorized` with the body `{"errors": ["Invalid API key (this key was revoked)"]}`. What does that tell you?',
        options: ['The credentials were rejected: fix the key, not the URL or the payload', 'The endpoint does not exist', 'You sent too many requests', 'Your key is valid but lacks permission for this organization'],
        answer: 0,
        because: '401 is about authentication. A 404 would mean a wrong path, 429 too many requests, and 403 a valid identity without permission.',
      },
      hints: [
        'Run it first: `python device_count.py`. Note the status code and body.',
        'Replace the hard-coded key with `os.environ["MERAKI_DASHBOARD_API_KEY"]` and the header with `{"Authorization": f"Bearer {key}"}`.',
        'Find the org with `next(o for o in orgs if o["name"] == "Halcyon Freight")`, then `GET {BASE}/organizations/{org["id"]}/devices` and print `len(...)`.',
      ],
      files: {
        'device_count.py': '"""How many Meraki devices does Halcyon Freight have?"""\nimport requests\n\nBASE = "https://api.meraki.com/api/v1"\nHEADERS = {"X-Cisco-Meraki-API-Key": "0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c"}\n\norgs = requests.get(f"{BASE}/organizations", headers=HEADERS)\nprint(orgs.status_code)\norg_id = orgs.json()[0]["id"]\ndevices = requests.get(f"{BASE}/organizations/{org_id}/devices", headers=HEADERS).json()\nprint(f"Halcyon Freight: {len(devices)} devices")\n',
      },
      env: MERAKI,
      open: 'device_count.py',
      check: 'au-401',
      debrief: '120 devices. The fix was the credential, not the code path: a 401 points at authentication. Looking the organization up by name also stops the script from silently counting the sandbox organization if the list order changes.',
    },
    {
      id: 'au-status', ch: 'au-c2', topics: ['2.4', '2.5', '2.6'], kind: 'interpret',
      title: 'Read the log before the code',
      ticket: { id: 'AUT-203', from: 'Marco · Network engineering', priority: 'P3', symptom: 'The night jobs failed in five different ways. Here is the HTTP log. What went wrong in each?' },
      story: 'Marco exported the night\'s HTTP traffic to `night-jobs.log`. Each entry shows a request and the response: status line, headers and body. Answer the questions below from the log. You can reproduce any call with `curl -i` in the terminal.',
      objective: 'Open `night-jobs.log` and answer every question correctly. Each answer is a status code or header you will meet every week.',
      learn: {
        concept: 'Status classes: 2xx success (200 OK, 201 Created, 202 Accepted, 204 No Content), 3xx redirection, 4xx client errors you can fix (400 Bad Request, 401 Unauthorized, 403 Forbidden, 404 Not Found, 405 Method Not Allowed, 409 Conflict, 415 Unsupported Media Type, 429 Too Many Requests), 5xx server errors (500, 502, 503, 504). Headers such as `Location`, `Retry-After`, `Allow` and `Content-Type` tell you what to do next.',
        example: '$ curl -i -X PUT https://api.halcyon-freight.example/api/v2/sites -H "X-API-Key: $HALCYON_API_KEY"\nHTTP/1.1 405 Method Not Allowed\nAllow: GET, POST',
      },
      diagnose: {
        q: 'Which status class means "the problem is in my request, so retrying it unchanged will not help"?',
        options: ['4xx', '2xx', '3xx', '5xx'],
        answer: 0,
        because: '4xx codes are client errors: fix the request first. The exception is 429, where waiting (Retry-After) and retrying is the fix. 5xx means the server failed and a later retry may work.',
      },
      hints: [
        'Read the status line first, then the headers, then the body.',
        'A 201 or 202 usually comes with a `Location` header that says where the new resource or the job status lives.',
        '415 is about the Content-Type of what you sent; 405 lists the allowed methods in `Allow`.',
      ],
      files: {
        'night-jobs.log': `# Night jobs, 14 December 2026 (times are CET)

## 01:00 add-site job
POST /api/v2/sites HTTP/1.1
Host: api.halcyon-freight.example
X-API-Key: hfk_ro_77c2e0a14b9d3f51
Content-Type: application/json

{"code": "VCE", "name": "VCE Yard", "city": "Venice", "country": "IT"}

HTTP/1.1 403 Forbidden
Content-Type: application/json

{"error": "forbidden", "message": "This key is read-only: it can GET but not change anything"}

## 01:05 add-site job, second try
POST /api/v2/sites HTTP/1.1
Host: api.halcyon-freight.example
X-API-Key: hfk_rw_3d9a51c0e7b24f88
Content-Type: application/x-www-form-urlencoded

code=VCE&name=VCE+Yard&city=Venice&country=IT

HTTP/1.1 415 Unsupported Media Type
Content-Type: application/json

{"error": "unsupported_media_type", "message": "Send the body as JSON with Content-Type: application/json (got application/x-www-form-urlencoded)"}

## 01:10 add-site job, third try
POST /api/v2/sites HTTP/1.1
Host: api.halcyon-freight.example
X-API-Key: hfk_rw_3d9a51c0e7b24f88
Content-Type: application/json

{"code": "VCE", "name": "VCE Yard", "city": "Venice", "country": "IT"}

HTTP/1.1 409 Conflict
Content-Type: application/json

{"error": "conflict", "message": "Site VCE already exists", "location": "https://api.halcyon-freight.example/api/v2/sites/VCE"}

## 02:00 device export
POST /api/v2/exports HTTP/1.1
Host: api.halcyon-freight.example
X-API-Key: hfk_rw_3d9a51c0e7b24f88
Content-Type: application/json

{"type": "devices"}

HTTP/1.1 202 Accepted
Location: https://api.halcyon-freight.example/api/v2/jobs/job-0007
Retry-After: 2
Content-Type: application/json

{"jobId": "job-0007", "status": "queued"}

## 03:00 Meraki status sync
GET /api/v1/organizations/804137/devices/statuses HTTP/1.1
Host: api.meraki.com
Authorization: Bearer hf7c41d0...

HTTP/1.1 429 Too Many Requests
Retry-After: 2
Content-Type: application/json

{"errors": ["API rate limit exceeded for organization"]}
`,
      },
      open: 'night-jobs.log',
      questions: [
        { q: 'The 01:00 job got `403 Forbidden`. What should change for the next try?', options: ['Use the read-write API key: this key is valid but not allowed to make changes', 'Send the key in the URL instead of a header', 'Retry the same request after a few seconds', 'Change the method from POST to PUT'], answer: 0, because: '403 means the server knows the caller (the key is valid) but refuses the action. The body says the key is read-only.' },
        { q: 'The 01:05 retry got `415 Unsupported Media Type`. What was wrong?', options: ['The body was form-encoded, but the API only accepts JSON (Content-Type: application/json)', 'The API key was wrong', 'The site code was too long', 'The server was overloaded'], answer: 0, because: '415 refers to the format of the request body, declared by Content-Type. In Python, `requests.post(url, json=data)` sends JSON and sets that header for you.' },
        { q: 'The 01:10 try got `409 Conflict`. Is the job broken?', options: ['No: VCE already exists (an earlier attempt or a colleague created it), so the job should treat this as done or update the existing site', 'Yes: 409 means the server crashed', 'Yes: the JSON was malformed', 'No: 409 means the request is still being processed'], answer: 0, because: '409 says the request conflicts with the current state of the resource. An idempotent job checks first (GET) or handles 409 as "already there".' },
        { q: 'The 02:00 export returned `202 Accepted` with `Location: .../jobs/job-0007`. What does the client do next?', options: ['Poll GET .../jobs/job-0007 (waiting Retry-After seconds between polls) until the job reports it has finished', 'The export is complete: read the CSV from the 202 body', 'Repeat the POST until it returns 200', 'Nothing: 202 means the request was refused'], answer: 0, because: '202 means accepted for processing, not finished. This is the asynchronous API pattern: the Location header points to a status resource you poll.' },
        { q: 'The 03:00 Meraki sync got `429` with `Retry-After: 2`. What is the correct reaction?', options: ['Wait at least 2 seconds, then retry the same request', 'Retry immediately in a loop until it works', 'Switch to a different API key to avoid the limit', 'Give up: 429 means the endpoint is gone'], answer: 0, because: 'Meraki documents 429 with a Retry-After header giving the seconds to wait. Retrying immediately only burns more of the shared budget.' },
      ],
      check: null,
      debrief: 'Five failures, five different fixes: a key with the wrong rights (403), the wrong body format (415), a resource that already existed (409), an asynchronous job that needed polling (202) and a rate limit (429). Status codes tell you where to look before you open the code.',
    },
    {
      id: 'au-paging', ch: 'au-c2', topics: ['2.3', '2.9'], kind: 'code',
      title: 'All 120, not the first page',
      ticket: { id: 'AUT-204', from: 'Sara · Finance', priority: 'P3', symptom: 'Our asset export must list every Meraki device with its serial and model for the auditors.' },
      story: 'Large lists in the Meraki API are paged (RFC 5988 Link headers): each response carries a `Link` header with `rel=next` pointing to the next page, until there is no next page. To test the paging with Halcyon\'s 120 devices, the export must request `perPage=50`, which gives three pages.',
      objective: 'Complete `export_devices.py`: call `GET /organizations/804137/devices` with `perPage=50`, follow the `rel=next` link until there is none, write `devices.csv` with the header `serial,name,model` and one row per device, and print `Total devices: N`.',
      learn: {
        concept: 'Pagination keeps responses small. The Meraki API puts the links in the `Link` header; `requests` parses it into `r.links`, a dict keyed by `rel`: `r.links["next"]["url"]` is the full URL of the next page (it already contains perPage and startingAfter). Stop when `"next"` is missing. The `csv` module writes rows with correct quoting.',
        example: 'url, params, items = f"{BASE}/networks/{net}/clients", {"perPage": 100}, []\nwhile url:\n    r = requests.get(url, headers=H, params=params)\n    r.raise_for_status()\n    items += r.json()\n    url = r.links.get("next", {}).get("url")\n    params = None   # the next URL already has the parameters',
      },
      diagnose: {
        q: 'Why set `params = None` after the first request?',
        options: ['The next-page URL from the Link header already contains perPage and startingAfter; adding params again would duplicate them', 'requests cannot send params twice in one script', 'The second page must be fetched without authentication', 'params only works for POST requests'],
        answer: 0,
        because: 'The server builds the next link with every query parameter it needs. Re-adding perPage would send it twice in the query string.',
      },
      hints: [
        'Start with `url = f"{BASE}/organizations/804137/devices"` and `params = {"perPage": 50}`.',
        'In a `while url:` loop, extend your list with `r.json()` and set `url = r.links.get("next", {}).get("url")`.',
        'Write with `csv.writer(f)`: `w.writerow(["serial", "name", "model"])` and one row per device. Open the file with `newline=""`.',
      ],
      files: {
        'export_devices.py': '"""Export every Meraki device for the asset audit."""\nimport csv\nimport os\n\nimport requests\n\nBASE = "https://api.meraki.com/api/v1"\nHEADERS = {"Authorization": f"Bearer {os.environ[\'MERAKI_DASHBOARD_API_KEY\']}"}\n\nr = requests.get(f"{BASE}/organizations/804137/devices", headers=HEADERS, params={"perPage": 50})\nr.raise_for_status()\ndevices = r.json()\n\n# TODO: follow r.links["next"] until there is no next page, then write devices.csv\n# (serial,name,model) and print "Total devices: N".\nprint(f"Total devices: {len(devices)}")\n',
      },
      env: MERAKI,
      open: 'export_devices.py',
      check: 'au-paging',
      debrief: 'Three requests, 120 devices. The first version only saw the first 50: the bug was silent, which is why paging is on the exam. The same pattern works for any Link-header API, including Webex.',
    },
    {
      id: 'au-ratelimit', ch: 'au-c2', topics: ['2.3', '2.5'], kind: 'code',
      title: 'Back off on 429',
      ticket: { id: 'AUT-205', from: 'NOC', priority: 'P2', symptom: 'The offline-device alert crashes every morning at 03:00 when the other sync jobs run.' },
      story: 'At 03:00 several jobs share the organization\'s API budget, so the Dashboard answers some calls with `429 Too Many Requests` and a `Retry-After` header. `offline.py` assumes every call succeeds.',
      objective: 'Make `offline.py` retry `GET /organizations/804137/devices/statuses?statuses[]=offline` when it gets 429: wait the number of seconds in `Retry-After` with `time.sleep()`, then try again, up to 5 attempts. Then print the names of the offline devices, sorted, one per line. It must not retry before the wait is over.',
      learn: {
        concept: 'Rate limits protect shared APIs. A well-behaved client checks for 429, reads `Retry-After` (seconds) and sleeps that long before retrying, with a maximum number of attempts so a broken API cannot hang the job forever. In this lab `time.sleep()` advances a simulated clock instantly, but the API sees the time pass.',
        example: 'for attempt in range(5):\n    r = requests.get(url, headers=H)\n    if r.status_code != 429:\n        break\n    time.sleep(int(r.headers.get("Retry-After", "1")))\nr.raise_for_status()',
      },
      diagnose: {
        q: 'Why cap the retries at a fixed number of attempts?',
        options: ['So a persistent failure ends the job with an error instead of looping forever', 'Because Meraki blocks clients after their sixth request', 'Because time.sleep only works five times', 'To make the job finish faster when the API is healthy'],
        answer: 0,
        because: 'Retries handle temporary problems. If the API keeps refusing, the job should fail loudly (raise_for_status) so a person notices.',
      },
      hints: [
        'Wrap the request in `for attempt in range(5):`.',
        'If `r.status_code == 429`, call `time.sleep(int(r.headers["Retry-After"]))` and `continue`; otherwise `break`.',
        'After the loop, `r.raise_for_status()`, then print `sorted(d["name"] for d in r.json())`, one per line.',
      ],
      files: {
        'offline.py': '"""Alert on Meraki devices that are offline."""\nimport os\nimport time\n\nimport requests\n\nBASE = "https://api.meraki.com/api/v1"\nHEADERS = {"Authorization": f"Bearer {os.environ[\'MERAKI_DASHBOARD_API_KEY\']}"}\nURL = f"{BASE}/organizations/804137/devices/statuses"\n\n# TODO: retry on 429, waiting Retry-After seconds, up to 5 attempts.\nr = requests.get(URL, headers=HEADERS, params={"statuses[]": "offline"})\nr.raise_for_status()\nfor name in sorted(d["name"] for d in r.json()):\n    print(name)\n',
      },
      env: MERAKI,
      scenario: { 'meraki.throttle': { match: '/devices/statuses', first: 1, retryAfter: 2 } },
      open: 'offline.py',
      check: 'au-ratelimit',
      debrief: 'Six devices are offline, and the script waited exactly as long as the API asked. The checker also ran it against two 429s in a row with a 3-second Retry-After, so your loop handles more than the one case you saw.',
    },
    {
      id: 'au-post', ch: 'au-c2', topics: ['2.1', '2.6'], kind: 'code',
      title: 'Create, and create again safely',
      ticket: { id: 'AUT-206', from: 'Marco · Network engineering', priority: 'P2', symptom: 'MXP needs the Voice and Cameras VLANs on its appliance. The job will run every night, so it must not fail when they already exist.' },
      story: 'The new VLANs are listed in `new_vlans.yaml`. The Meraki operation is `POST /networks/{networkId}/appliance/vlans` with a JSON body containing `id`, `name`, `subnet` and `applianceIp`; it answers `201 Created`. Running the same POST again would fail, so a nightly job must first look at what exists (`GET` on the same path).',
      objective: 'Complete `vlan_sync.py` for the MXP network (`N_668105201`): GET the existing VLANs, POST each VLAN from `new_vlans.yaml` that is missing, and print `created ID` or `exists ID` for each. Running it twice must create nothing the second time and get no errors.',
      learn: {
        concept: 'POST creates a resource and is not idempotent: sending it twice tries to create two. PUT and DELETE are idempotent: repeating them leaves the same result. Automation that runs repeatedly should be idempotent as a whole: read the current state, then change only what differs. `requests.post(url, json=body)` serialises the body and sets `Content-Type: application/json`.',
        example: 'existing = {v["id"] for v in requests.get(url, headers=H).json()}\nfor v in wanted:\n    if str(v["id"]) in existing:\n        continue\n    r = requests.post(url, headers=H, json=v)\n    print(r.status_code, r.json())',
      },
      diagnose: {
        q: 'Which HTTP method is not idempotent by definition?',
        options: ['POST', 'GET', 'PUT', 'DELETE'],
        answer: 0,
        because: 'RFC 9110 defines GET, PUT and DELETE (and HEAD, OPTIONS, TRACE) as idempotent: repeating them has the same effect as doing them once. POST is not.',
      },
      hints: [
        'Load the file with `yaml.safe_load(f)["vlans"]`. The API returns VLAN ids as strings, so compare with `str(v["id"])`.',
        'Use `requests.post(url, headers=HEADERS, json={"id": str(v["id"]), "name": v["name"], "subnet": v["subnet"], "applianceIp": v["applianceIp"]})` and check for 201.',
        'Print `created 30` or `exists 30`. Run the script twice in the terminal to prove the second run is quiet.',
      ],
      files: {
        'vlan_sync.py': '"""Make sure the MXP appliance has every VLAN in new_vlans.yaml."""\nimport os\n\nimport requests\nimport yaml\n\nBASE = "https://api.meraki.com/api/v1"\nHEADERS = {"Authorization": f"Bearer {os.environ[\'MERAKI_DASHBOARD_API_KEY\']}"}\nNETWORK = "N_668105201"  # MXP Hub\nURL = f"{BASE}/networks/{NETWORK}/appliance/vlans"\n\n# TODO: GET the existing VLANs, then POST each missing one from new_vlans.yaml\n# and print "created ID" or "exists ID".\n',
        'new_vlans.yaml': 'vlans:\n  - id: 30\n    name: Voice\n    subnet: 10.11.30.0/24\n    applianceIp: 10.11.30.1\n  - id: 40\n    name: Cameras\n    subnet: 10.11.40.0/24\n    applianceIp: 10.11.40.1\n  - id: 20\n    name: Scanners\n    subnet: 10.11.20.0/24\n    applianceIp: 10.11.20.1\n',
      },
      env: MERAKI,
      open: 'vlan_sync.py',
      check: 'au-post',
      debrief: 'VLANs 30 and 40 were created (201) and 20 was skipped; the second run only printed "exists". Read-then-change is what makes Ansible modules and Terraform plans safe to re-run, too.',
    },
    {
      id: 'au-async', ch: 'au-c2', topics: ['2.8', '2.4'], kind: 'code',
      title: 'Accepted is not finished',
      ticket: { id: 'AUT-207', from: 'Sara · Finance', priority: 'P3', symptom: 'The inventory export script saves an empty file every time.' },
      story: 'Halcyon\'s inventory API exports asynchronously: `POST /api/v2/exports` with `{"type": "devices"}` answers `202 Accepted` with a `Location` header pointing to a job. You poll the job until its `status` is `succeeded`; it then has a `resultUrl` with the CSV. The current script saves the 202 body.',
      objective: 'Fix `export.py`: POST the export, poll the job URL from the `Location` header, sleeping `Retry-After` seconds between polls, until the status is `succeeded`. Then download `resultUrl`, save it to `devices_export.csv`, and print `Saved N devices` (rows without the header).',
      learn: {
        concept: 'Synchronous APIs answer with the result in the same response. Asynchronous APIs accept work and let you check on it later: 202 Accepted + a status URL (polling), or a webhook that calls you back when it is done. Poll politely: wait between requests and stop after a timeout.',
        example: 'r = requests.post(url, headers=H, json=job)\njob_url = r.headers["Location"]\nwhile True:\n    status = requests.get(job_url, headers=H)\n    body = status.json()\n    if body["status"] in ("succeeded", "failed"):\n        break\n    time.sleep(int(status.headers.get("Retry-After", "2")))',
      },
      diagnose: {
        q: 'What is the main difference between polling a job URL and receiving a webhook?',
        options: ['With polling your client keeps asking; with a webhook the server sends an HTTP request to your URL when the event happens', 'Polling is only for GET, webhooks only for POST', 'Webhooks are synchronous and polling is asynchronous', 'There is no difference: webhook is another name for polling'],
        answer: 0,
        because: 'Both handle asynchronous work. Polling is simple but wastes requests; webhooks push the event to you but need a reachable HTTPS endpoint that can verify the sender.',
      },
      hints: [
        'Keep the 202 response: `job_url = r.headers["Location"]`.',
        'Poll in a loop with a limit (for example 30 tries); break when `body["status"] == "succeeded"`; otherwise `time.sleep(int(resp.headers.get("Retry-After", "2")))`.',
        'Download with `requests.get(body["resultUrl"], headers=HEADERS)`, write `r.text` to the file, and count `len(r.text.splitlines()) - 1` rows.',
      ],
      files: {
        'export.py': '"""Export the device inventory to CSV."""\nimport os\nimport time\n\nimport requests\n\nBASE = "https://api.halcyon-freight.example/api/v2"\nHEADERS = {"X-API-Key": os.environ["HALCYON_API_KEY"]}\n\nr = requests.post(f"{BASE}/exports", headers=HEADERS, json={"type": "devices"})\nprint(r.status_code)\nwith open("devices_export.csv", "w") as f:\n    f.write(r.text)  # BUG: this is the 202 job description, not the export\n',
      },
      env: ['HALCYON_API_KEY'],
      open: 'export.py',
      check: 'au-async',
      debrief: 'The job went queued → running → succeeded and the CSV has all 120 devices. 202 + Location is how many controllers run long tasks; Catalyst Center\'s Intent API returns a task ID for changes in the same spirit.',
    },
    {
      id: 'au-graphql', ch: 'au-c2', topics: ['2.8', '2.1', '2.9'], kind: 'code',
      title: 'Query exact fields with GraphQL',
      ticket: { id: 'AUT-211', from: 'Priya Nair · CTO', priority: 'P3', symptom: 'Our morning offline-device check makes multiple REST calls and discards 90% of every JSON object. Use Halcyon\'s GraphQL endpoint to fetch only the fields we need in one call.' },
      story: 'Unlike REST—where each resource lives at its own URL and returns fixed fields—**GraphQL** sends a structured query to a single endpoint (`POST https://api.halcyon-freight.example/api/v2/graphql`) and asks for the exact nested shape and fields needed, avoiding both **over-fetching** and **under-fetching** round trips. Read `schema.graphql` for the available fields and arguments.',
      objective: 'Complete `offline_gql.py`: send **one** `POST https://api.halcyon-freight.example/api/v2/graphql` request with `X-API-Key` (`HALCYON_API_KEY`) querying `sites` for only `code` and nested `devices(status: "offline")` for only `name` and `model` (do not over-fetch extra fields like `serial`, `mac`, `firmware`, or `city`). Print `SITE_CODE: NAME (MODEL)` for every offline device, sorted by site code then hostname.',
      learn: {
        concept: 'Compare API architectural styles: **REST** models resources at URLs with HTTP verbs; **RPC** (JSON-RPC, XML-RPC, gRPC) invokes named procedures; **GraphQL** exposes one endpoint where the client sends `{"query": "..."}` via `POST` specifying the exact fields and nested relationships to return inside `{"data": ...}` (or `{"errors": [...]}`).',
        example: 'q = """{\n  sites(code: "MXP") {\n    code\n    devices(status: "online") { name model }\n  }\n}"""\nr = requests.post(f"{BASE}/graphql", headers=HEADERS, json={"query": q})\ndata = r.json()["data"]["sites"]',
      },
      diagnose: {
        q: 'Which problem does GraphQL solve compared with querying several fixed REST endpoints?',
        options: ['Over-fetching unused fields and under-fetching across multiple HTTP round trips, because the client requests exact nested fields in one query', 'GraphQL replaces HTTPS encryption and removes authentication', 'GraphQL forces every API to return XML over SSH port 830', 'GraphQL eliminates HTTP status codes completely'],
        answer: 0,
        because: 'A GraphQL query returns only the requested fields across related objects (such as sites and their offline devices) in a single POST.',
      },
      hints: [
        'Send `requests.post("https://api.halcyon-freight.example/api/v2/graphql", headers=HEADERS, json={"query": query})`.',
        'Ask only for `sites { code devices(status: "offline") { name model } }` so unused fields are never transmitted.',
        'Collect `(site["code"], dev["name"], dev["model"])`, sort them, and print `f"{code}: {name} ({model})"`.',
      ],
      files: {
        'offline_gql.py': '"""Fetch only offline device hostnames and models per site in one GraphQL call."""\nimport os\n\nimport requests\n\nURL = "https://api.halcyon-freight.example/api/v2/graphql"\nHEADERS = {"X-API-Key": os.environ["HALCYON_API_KEY"]}\n\n# TODO: send ONE POST with a GraphQL query requesting only sites.code and\n# nested devices(status: "offline") { name model }, then print "SITE: NAME (MODEL)" sorted.\n',
        'schema.graphql': '# Halcyon Freight internal GraphQL schema (POST /api/v2/graphql)\n\ntype Query {\n  sites(status: String, code: String): [Site!]!\n  devices(site: String, status: String, productType: String): [Device!]!\n}\n\ntype Site {\n  code: String!\n  name: String!\n  city: String!\n  country: String!\n  status: String!\n  deviceCount(status: String, productType: String): Int!\n  devices(status: String, productType: String): [Device!]!\n}\n\ntype Device {\n  name: String!\n  serial: String!\n  model: String!\n  mac: String!\n  lanIp: String\n  firmware: String!\n  productType: String!\n  status: String!\n  site: String!\n}\n',
      },
      env: ['HALCYON_API_KEY'],
      open: 'offline_gql.py',
      check: 'au-graphql',
      debrief: 'One POST returned six offline devices across BGY and FCO with zero wasted `serial`, `mac`, or `firmware` fields—and the checker swapped offline devices to verify your query handles live state dynamically. REST still excels for cacheable resource CRUD and HTTP semantics, RPC suits remote actions, and GraphQL shines for tailored client queries.',
    },
    {
      id: 'au-troubleshoot', ch: 'au-c2', topics: ['2.5', '2.6', '2.7'], kind: 'code',
      title: 'Three errors in a row',
      ticket: { id: 'AUT-208', from: 'Luca · Operations', priority: 'P2', symptom: 'add_site.py fails when I add TRN. First it said 403, now something else.' },
      story: 'Luca\'s script registers a new site in Halcyon\'s inventory API. It has three bugs, and each one shows up as a different status code once the previous one is fixed. The API documentation is in the comment at the top of the script.',
      objective: 'Make `add_site.py` create site TRN (`name` "TRN Crossdock", `city` "Turin", `country` "IT") and print the status code and the `Location` header of the 201 response. Fix one error at a time by reading each response.',
      learn: {
        concept: 'Troubleshoot API calls in order: authentication and permission (401/403), then the request format (415, 400 with a JSON parse error), then the content (400 validation errors, 409 conflicts). Print `r.status_code` and `r.text` while debugging: the body usually names the exact field or header at fault.',
        example: 'r = requests.post(url, headers=H, json=payload)\nif not r.ok:\n    print(r.status_code, r.reason, r.text)\nr.raise_for_status()\nprint(r.headers["Location"])',
      },
      diagnose: {
        q: '`requests.post(url, data=json.dumps(payload))` sends the right JSON text, but the API answers 415. Why?',
        options: ['With data= requests sends no application/json Content-Type, so the server does not know the body is JSON; json=payload sets it', 'json.dumps produces invalid JSON', 'data= sends the request as GET', 'The API key must be in the body'],
        answer: 0,
        because: 'The Content-Type header declares the body\'s format. `json=` both serialises the payload and sets `Content-Type: application/json`.',
      },
      hints: [
        'Run it and read the first error: the 403 body says the key is read-only. Which environment variable holds the read-write key?',
        'Next comes 415: send the payload with `json=payload` instead of `data=json.dumps(payload)`.',
        'Then 400: the body names the field. The documentation says country is a two-letter ISO code.',
      ],
      files: {
        'add_site.py': '"""Register a new site in the Halcyon inventory API.\n\nAPI: POST https://api.halcyon-freight.example/api/v2/sites\n  Header X-API-Key: a read-write key (HALCYON_API_KEY). HALCYON_READONLY_KEY can only GET.\n  JSON body: code (3 capital letters), name, city, country (two-letter ISO code, e.g. IT)\n  201 Created with a Location header on success.\n"""\nimport json\nimport os\n\nimport requests\n\nURL = "https://api.halcyon-freight.example/api/v2/sites"\nHEADERS = {"X-API-Key": os.environ["HALCYON_READONLY_KEY"]}\npayload = {"code": "TRN", "name": "TRN Crossdock", "city": "Turin", "country": "Italy"}\n\nr = requests.post(URL, headers=HEADERS, data=json.dumps(payload))\nprint(r.status_code, r.text)\n',
      },
      env: ['HALCYON_API_KEY', 'HALCYON_READONLY_KEY'],
      open: 'add_site.py',
      check: 'au-troubleshoot',
      debrief: 'Authorisation (403), format (415) and content (400), each fixed from what the response said. The 201 came with `Location: .../sites/TRN`, the URL of the new resource.',
    },
    {
      id: 'au-webhook', ch: 'au-c2', topics: ['2.2', '4.8'], kind: 'code',
      title: 'Only trust signed webhooks',
      ticket: { id: 'AUT-209', from: 'Elena Conti · Security', priority: 'P1', symptom: 'Our webhook receiver acts on any POST it gets. Someone could send fake "device offline" events and page the on-call engineer at 3 a.m.' },
      story: 'Halcyon\'s monitoring sends webhooks: an HTTPS POST with a JSON body and a header `X-Halcyon-Signature: sha256=<hex>`, where the hex is HMAC-SHA256 of the raw body with a shared secret (`WEBHOOK_SECRET`). Elena wants every request without a valid signature rejected before anything else happens.',
      objective: 'In `receiver.py`, implement `verify(body, signature, secret)`: return `True` only when `signature` is `sha256=` followed by the correct HMAC-SHA256 hex digest of `body` (bytes) with `secret`, compared with `hmac.compare_digest`. Implement `action(event)`: `"page"` for `device.offline` events on a device whose `role` is `core`, `"ticket"` for other `device.offline` events, and `"ignore"` for everything else.',
      learn: {
        concept: 'A webhook is an HTTP request the service sends to your URL when an event happens, instead of you polling. Because anyone can POST to a public URL, providers sign the body with a shared secret (HMAC) and you recompute the signature over the exact bytes you received. `hmac.compare_digest` compares in constant time so the check does not leak timing information.',
        example: 'import hashlib, hmac\n\ndef sign(body: bytes, secret: str) -> str:\n    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()\n\nok = hmac.compare_digest(sign(body, secret), received_hex)',
      },
      diagnose: {
        q: 'Why must the signature be computed over the raw body bytes, not over the JSON after parsing and re-encoding it?',
        options: ['Re-encoding can change spacing or key order, so the bytes and the HMAC would differ even for the same data', 'json.loads removes the signature', 'HMAC only works on dictionaries', 'Parsing JSON first is slower'],
        answer: 0,
        because: 'HMAC is over bytes. `{"a":1}` and `{"a": 1}` are the same data but different bytes. Verify first on what you received, then parse.',
      },
      hints: [
        'Compute `expected = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()`.',
        'Reject anything that does not start with `"sha256="`; compare the rest with `hmac.compare_digest(expected, signature[7:])`.',
        'In `action`, read `event.get("type")` and `event.get("device", {}).get("role")`.',
      ],
      files: {
        'receiver.py': '"""Webhook receiver for Halcyon monitoring events."""\nimport hashlib\nimport hmac\nimport json\nimport os\n\n\ndef verify(body: bytes, signature: str, secret: str) -> bool:\n    """True if signature is "sha256=<hex>" and <hex> is HMAC-SHA256(body, secret)."""\n    return True  # TODO: this accepts everything\n\n\ndef action(event: dict) -> str:\n    """"page" for core devices going offline, "ticket" for other devices going offline, else "ignore"."""\n    return "page"  # TODO\n\n\nif __name__ == "__main__":\n    with open("sample_event.json", "rb") as f:\n        body = f.read()\n    sig = "sha256=" + hmac.new(os.environ["WEBHOOK_SECRET"].encode(), body, hashlib.sha256).hexdigest()\n    print("valid signature:", verify(body, sig, os.environ["WEBHOOK_SECRET"]))\n    print("tampered body:", verify(body.replace(b"bgy", b"mxp"), sig, os.environ["WEBHOOK_SECRET"]))\n    print("action:", action(json.loads(body)))\n',
        'sample_event.json': '{"type": "device.offline", "occurredAt": "2026-12-14T02:58:11Z", "device": {"name": "bgy-ms-02", "role": "access", "site": "BGY"}}\n',
      },
      env: ['WEBHOOK_SECRET'],
      open: 'receiver.py',
      check: 'au-webhook',
      debrief: 'Valid signatures pass, tampered bodies and missing prefixes fail, and only core devices page someone. Webex and Meraki webhooks use the same idea: Webex signs with HMAC-SHA1 in `X-Spark-Signature` when you set a secret on the webhook.',
    },
    {
      id: 'au-webex-webhook', ch: 'au-c2', topics: ['2.2', '3.4', '2.9'], kind: 'code',
      title: 'Register the ChatOps webhook once',
      ticket: { id: 'AUT-210', from: 'Priya Nair · CTO', priority: 'P3', symptom: 'Instead of polling Webex for slash commands, register our bot webhook with a signing secret—and make sure re-running the script doesn\'t make duplicates.' },
      story: 'The Webex REST API manages webhooks at `https://webexapis.com/v1/webhooks`. Passing a `secret` lets the bot verify incoming deliveries, while listing existing webhooks before creating one keeps setup scripts idempotent.',
      objective: 'Complete `register_webhook.py`: `GET /v1/webhooks`, check whether a webhook named `Halcyon NOC Messages` already exists; if missing, `POST /v1/webhooks` with `name`, `targetUrl` (`https://bot.halcyon-freight.example/hooks/webex`), `resource` (`messages`), `event` (`created`) and `secret` from `WEBHOOK_SECRET`. Print `created <id>` when created or `exists <id>` when already present.',
      learn: {
        concept: 'Registering a webhook replaces polling loops with event-driven pushes. Because `POST` creates a new subscription each time it is called, automated setup scripts list existing resources (`GET`) first so running twice does not fire duplicate alerts.',
        example: 'hooks = requests.get("https://webexapis.com/v1/webhooks", headers=H).json()["items"]\nhit = next((w for w in hooks if w["name"] == NAME), None)\nif not hit:\n    hit = requests.post("https://webexapis.com/v1/webhooks", headers=H, json=payload).json()',
      },
      diagnose: {
        q: 'What happens if a deployment script blindly runs `POST /v1/webhooks` on every CI deploy without checking `GET /v1/webhooks` first?',
        options: ['Webex creates another webhook each time, so every user message triggers duplicate callbacks', 'Webex updates the existing webhook automatically with HTTP 204', 'POST webhooks is idempotent by default', 'The bot token is revoked'],
        answer: 0,
        because: 'POST on a collection creates a new webhook object each run; duplicate webhooks make your ChatOps bot reply multiple times to the same event.',
      },
      hints: [
        'Use `Authorization: Bearer <WEBEX_TOKEN>` on both `GET` and `POST`.',
        'Lookup: `hit = next((h for h in r.json()["items"] if h["name"] == HOOK_NAME), None)`.',
        'If `hit` exists print `f"exists {hit[\'id\']}"`; otherwise `POST`, `raise_for_status()`, and print `f"created {created[\'id\']}"`.',
      ],
      files: {
        'register_webhook.py': '"""Idempotently register the Webex webhook for Halcyon NOC messages."""\nimport os\n\nimport requests\n\nWEBEX = "https://webexapis.com/v1"\nHOOK_NAME = "Halcyon NOC Messages"\nTARGET_URL = "https://bot.halcyon-freight.example/hooks/webex"\n\n# TODO: GET {WEBEX}/webhooks; if HOOK_NAME exists print "exists <id>",\n# otherwise POST {WEBEX}/webhooks with resource="messages", event="created",\n# secret=os.environ["WEBHOOK_SECRET"] and print "created <id>".\n',
      },
      env: ['WEBEX_TOKEN', 'WEBHOOK_SECRET'],
      open: 'register_webhook.py',
      check: 'au-webex-webhook',
      debrief: 'First run registers the signed webhook; second run prints `exists <id>` and makes zero writes. Combined with the receiver verification from AUT-209, your ChatOps pipeline is event-driven end to end.',
    },
    {
      id: 'au-openapi-oauth', ch: 'au-c2', topics: ['2.1', '2.7', '2.6'], kind: 'code',
      title: 'Follow an OpenAPI spec with OAuth 2.0',
      ticket: { id: 'AUT-212', from: 'Elena Conti · Security', priority: 'P2', symptom: 'We retired static keys on the deployment tracker in favour of short-lived OAuth 2.0 client credentials. Read openapi.yaml and fetch every drifted site.' },
      story: 'Machine-to-machine APIs frequently describe their paths and authentication in an **OpenAPI** specification (`openapi.yaml`) and issue short-lived bearer tokens via **OAuth 2.0 Client Credentials** (`POST /oauth/token`). When a token expires (60 seconds here) and a call returns `401`, the client automatically refreshes the token and retries.',
      objective: 'Complete `OAuthDeploymentClient` in `oauth_sync.py`: parse `openapi.yaml` (`servers[0].url`, `tokenUrl`, and the deployments path) with `yaml.safe_load`, implement `fetch_token()` (`POST` `grant_type=client_credentials` using `OAUTH_CLIENT_ID` and `OAUTH_CLIENT_SECRET`), and implement `get_deployments(status=None)` sending `Authorization: Bearer <token>` and refreshing once automatically on `401`. Running the script prints drifted deployments sorted by `id`: `ID SITE TEMPLATE VERSION STATUS`.',
      learn: {
        concept: 'An **OpenAPI 3.0** YAML/JSON file is a machine-readable contract listing servers, security schemes, paths, parameters, and response schemas. In **OAuth 2.0 Client Credentials**, your script exchanges `client_id` and `client_secret` (`application/x-www-form-urlencoded`, `grant_type=client_credentials`) at `tokenUrl` for a temporary `access_token`, caches it until expiry (`401`), then requests another.',
        example: 'r = requests.post(token_url, data={\n    "grant_type": "client_credentials",\n    "client_id": cid,\n    "client_secret": csec,\n})\nr.raise_for_status()\ntoken = r.json()["access_token"]',
      },
      diagnose: {
        q: 'In an OAuth 2.0 client-credentials flow, what happens after `expires_in` seconds pass and your script reuses the old `access_token`?',
        options: ['The resource server rejects the call with 401 Unauthorized, so the client requests a fresh token from tokenUrl and retries', 'The client extends expires_in locally without contacting the auth server', 'The server switches to Basic auth automatically', 'OpenAPI rewrites the password in YAML'],
        answer: 0,
        because: 'Short-lived bearer tokens expire on the server; catching 401 and calling /oauth/token keeps long-running automation resilient.',
      },
      hints: [
        'Read `openapi.yaml` with `yaml.safe_load`: `base = spec["servers"][0]["url"].rstrip("/")`, `token_path = spec["components"]["securitySchemes"]["halcyonOAuth2"]["flows"]["clientCredentials"]["tokenUrl"]`, and pick the deployments path from `spec["paths"]`.',
        'In `fetch_token()`, `requests.post(self.token_url, data={"grant_type": "client_credentials", "client_id": self.client_id, "client_secret": self.client_secret})` sets `self.token = r.json()["access_token"]`.',
        'In `get_deployments(status=None)`, call `self.fetch_token()` if `self.token is None`, then `GET` with `params={"status": status}` when set; if `r.status_code == 401`, refresh `self.fetch_token()` and retry the `GET` once.',
      ],
      files: {
        'openapi.yaml': `openapi: "3.0.3"
info:
  title: Halcyon Deployment Tracker API
  version: "2.1.0"
servers:
  - url: https://api.halcyon-freight.example/api/v2
components:
  securitySchemes:
    halcyonOAuth2:
      type: oauth2
      flows:
        clientCredentials:
          tokenUrl: /oauth/token
          scopes:
            deployments:read: Read device config deployment drift
paths:
  /oauth/deployments:
    get:
      summary: List router/switch template deployment statuses
      security:
        - halcyonOAuth2: [deployments:read]
      parameters:
        - name: status
          in: query
          required: false
          schema:
            type: string
            enum: [synced, drifted]
      responses:
        "200":
          description: Matching deployments wrapped in {items, count}
        "401":
          description: Missing, invalid, or expired bearer access token
`,
        'oauth_sync.py': '"""OAuth 2.0 client-credentials consumer configured from openapi.yaml."""\nfrom __future__ import annotations\n\nimport os\n\nimport requests\nimport yaml\n\n\nclass OAuthDeploymentClient:\n    def __init__(self, client_id: str, client_secret: str, spec_path: str = "openapi.yaml"):\n        self.client_id = client_id\n        self.client_secret = client_secret\n        self.token: str | None = None\n        with open(spec_path) as f:\n            spec = yaml.safe_load(f)\n        base = spec["servers"][0]["url"].rstrip("/")\n        # TODO: read tokenUrl and the deployments path from spec\n        self.token_url = f"{base}/wrong-token-path"\n        self.deployments_url = f"{base}/wrong-deployments-path"\n\n    def fetch_token(self) -> str:\n        """Request a fresh Bearer token with grant_type=client_credentials."""\n        # TODO: POST self.token_url and store self.token\n        return ""\n\n    def get_deployments(self, status: str | None = None) -> list[dict]:\n        """GET deployments filtered by optional status; refresh token once on 401."""\n        # TODO: ensure token exists, GET self.deployments_url, refresh and retry on 401\n        return []\n\n\nif __name__ == "__main__":\n    client = OAuthDeploymentClient(os.environ["OAUTH_CLIENT_ID"], os.environ["OAUTH_CLIENT_SECRET"])\n    rows = sorted(client.get_deployments(status="drifted"), key=lambda d: d["id"])\n    for d in rows:\n        print(f"{d[\'id\']} {d[\'site\']} {d[\'template\']} {d[\'version\']} {d[\'status\']}")\n',
      },
      env: ['OAUTH_CLIENT_ID', 'OAUTH_CLIENT_SECRET'],
      open: 'oauth_sync.py',
      check: 'au-openapi-oauth',
      debrief: 'Every endpoint came straight from `openapi.yaml`, the token cached cleanly across calls, and the hidden expiry check saw your client transparently catch HTTP 401 and mint a new token.',
    },
    {
      id: 'au-rpc', ch: 'au-c2', topics: ['2.8', '3.6', '2.1'], kind: 'code',
      title: 'Batch port diagnostics over JSON-RPC 2.0',
      ticket: { id: 'AUT-213', from: 'Marco · Network engineering', priority: 'P3', symptom: 'Checking uplink CRC errors across three hubs with one REST request per port takes too long. Use the new /api/v2/rpc batch endpoint.' },
      story: 'Whereas REST exposes nouns at separate URLs, **RPC** (Remote Procedure Call—such as JSON-RPC 2.0, XML-RPC, or gRPC/Protocol Buffers) sends a `method` name and `params` to a single endpoint. Note that JSON-RPC returns **HTTP 200** even when individual procedures return an `"error"` object (just like GraphQL errors or gRPC status codes).',
      objective: 'Complete `rpc_probe.py`: send one `system.ping` JSON-RPC 2.0 call to `POST https://api.halcyon-freight.example/api/v2/rpc` (header `X-API-Key: HALCYON_API_KEY`), verify `result["ok"]` is `True`, then send **one batch array** of `device.checkPort` JSON-RPC requests for every entry in `targets.yaml`. Correlate results by `id` in `targets.yaml` order: print `DEVICE PORT: STATE crc=N speed=M` (`STATE` is `"up"` or `"down"`) on `"result"`, or `DEVICE PORT: ERROR CODE MESSAGE` on `"error"`.',
      learn: {
        concept: 'Every **JSON-RPC 2.0** request object carries `{"jsonrpc": "2.0", "method": "...", "params": {...}, "id": 1}`. A server responds with `{"jsonrpc": "2.0", "result": ..., "id": 1}` OR `{"jsonrpc": "2.0", "error": {"code": -32002, "message": "..."}, "id": 1}`. Sending an array of requests invokes them in one HTTP round trip; responses are matched via `"id"`. In **gRPC**, the same RPC concept runs over HTTP/2 with binary **Protocol Buffers** contracts.',
        example: 'batch = [\n    {"jsonrpc": "2.0", "method": "device.checkPort", "params": t, "id": idx}\n    for idx, t in enumerate(targets, start=10)\n]\nr = requests.post(URL, headers={"X-API-Key": key}, json=batch)\nby_id = {item["id"]: item for item in r.json()}',
      },
      diagnose: {
        q: 'Why must your client inspect `"error" in item` on a JSON-RPC 2.0 batch response even when `r.status_code == 200`?',
        options: ['The HTTP transport succeeded (200), while individual RPC calls in the batch report procedure failures inside each JSON item\'s "error" object', 'HTTP 200 means every batch call succeeded', 'requests converts JSON-RPC errors into ConnectionError automatically', 'JSON-RPC only uses HTTP 404 for unknown ports'],
        answer: 0,
        because: 'RPC layers sit on top of HTTP: HTTP 200 delivers the JSON-RPC envelope, and each procedure response either holds "result" or "error".',
      },
      hints: [
        'Use `requests.post(URL, headers=HEADERS, json=...)`: check `ping = requests.post(..., json={"jsonrpc": "2.0", "method": "system.ping", "id": 1}).json()["result"]["ok"]`.',
        'Build `batch = [{"jsonrpc": "2.0", "method": "device.checkPort", "params": {"device": t["device"], "port": t["port"]}, "id": i} for i, t in enumerate(targets, 1)]`.',
        'Map `by_id = {resp["id"]: resp for resp in r.json()}` and branch on `if "error" in resp:` vs `res = resp["result"]`.',
      ],
      files: {
        'targets.yaml': `targets:
  - device: mxp-core-01
    port: Gi1/0/48
  - device: bgy-dist-01
    port: Gi1/0/24
  - device: lin-core-01
    port: Gi1/0/2
  - device: mxp-core-01
    port: Gi9/9/9
`,
        'rpc_probe.py': '"""Batch uplink diagnostics over Halcyon JSON-RPC 2.0."""\nfrom __future__ import annotations\n\nimport os\n\nimport requests\nimport yaml\n\nURL = "https://api.halcyon-freight.example/api/v2/rpc"\nHEADERS = {"X-API-Key": os.environ["HALCYON_API_KEY"]}\n\n# TODO:\n# 1) POST single JSON-RPC call {"jsonrpc": "2.0", "method": "system.ping", "id": 1} and assert result["ok"] is True.\n# 2) Read targets.yaml and POST ONE JSON-RPC batch list of "device.checkPort" calls.\n# 3) Match each response by id and print:\n#    "DEVICE PORT: STATE crc=N speed=M"  (STATE = "up" if up else "down")\n#    or "DEVICE PORT: ERROR CODE MESSAGE" when "error" is present.\n',
      },
      env: ['HALCYON_API_KEY'],
      open: 'rpc_probe.py',
      check: 'au-rpc',
      debrief: 'Four port checks plus an unknown-port error completed in one batch HTTP POST. Notice how JSON-RPC keeps transport errors (HTTP 401/415) separate from application errors (-32002 Unknown port)—just like GraphQL and gRPC.',
    },

    // ---------------- Chapter 3: Cisco Platforms and Development ----------------
    {
      id: 'au-catc', ch: 'au-c3', topics: ['3.9', '3.2', '2.7'], kind: 'code',
      title: 'Ask Catalyst Center, not the CLI',
      ticket: { id: 'AUT-301', from: 'Priya Nair · CTO', priority: 'P2', symptom: 'I need the campus device list with management IPs and reachability before the 10:00 call. Nobody has time to log in to ten switches.' },
      story: 'The campus switches and routers are managed by Cisco Catalyst Center (formerly DNA Center) at `https://catalyst.halcyon-freight.example`. Its documented flow: `POST /dna/system/api/v1/auth/token` with HTTP Basic authentication returns `{"Token": "..."}`; every other call sends that token in the `X-Auth-Token` header. The service account is in `CATC_USERNAME` and `CATC_PASSWORD`.',
      objective: 'Complete `catc_inventory.py`: get one token, call `GET /dna/intent/api/v1/network-device`, and print `HOSTNAME IP REACHABILITY` for every device (the `hostname`, `managementIpAddress` and `reachabilityStatus` fields), sorted by hostname. Request the token only once.',
      learn: {
        concept: 'Controllers expose an API for the whole network, so one call replaces a login per device. Catalyst Center uses a custom-token scheme: exchange the username and password once for a token (valid for an hour), then send the token on each call. Intent API answers are wrapped in `{"response": ..., "version": "1.0"}`.',
        example: 'import requests\nfrom requests.auth import HTTPBasicAuth\n\nr = requests.post(f"{BASE}/dna/system/api/v1/auth/token", auth=HTTPBasicAuth(user, password))\nr.raise_for_status()\nheaders = {"X-Auth-Token": r.json()["Token"]}\ncount = requests.get(f"{BASE}/dna/intent/api/v1/network-device/count", headers=headers).json()["response"]',
      },
      diagnose: {
        q: 'Why request the token once and reuse it, instead of requesting a new one before every call?',
        options: ['Each token request is an extra authentication round trip and creates another session; one token is valid for an hour and covers every call', 'Catalyst Center rejects a second token request from the same user for 24 hours', 'Tokens can only be used for one request', 'Reusing a token makes the request body smaller'],
        answer: 0,
        because: 'The token is a reusable credential for its lifetime. Fetching one per call doubles the requests and the authentication load for no benefit; refresh it only when it expires (a 401).',
      },
      hints: [
        '`requests.post(f"{BASE}/dna/system/api/v1/auth/token", auth=(user, password))` sends Basic authentication; the token is `r.json()["Token"]`.',
        'Call `requests.get(f"{BASE}/dna/intent/api/v1/network-device", headers={"X-Auth-Token": token})`; the devices are in `.json()["response"]`.',
        'Sort with `sorted(devices, key=lambda d: d["hostname"])` and print the three fields separated by spaces.',
      ],
      files: {
        'catc_inventory.py': '"""Campus inventory from Catalyst Center."""\nimport os\n\nimport requests\n\nBASE = "https://catalyst.halcyon-freight.example"\nUSER = os.environ["CATC_USERNAME"]\nPASSWORD = os.environ["CATC_PASSWORD"]\n\n# TODO: POST /dna/system/api/v1/auth/token with Basic auth to get a token,\n# GET /dna/intent/api/v1/network-device with the X-Auth-Token header,\n# and print "HOSTNAME IP REACHABILITY" sorted by hostname.\n',
      },
      env: ['CATC_USERNAME', 'CATC_PASSWORD'],
      open: 'catc_inventory.py',
      check: 'au-catc',
      debrief: 'Ten devices, two of them unreachable: fco-access-01 and edge-rtr2. One token, one inventory call. The same pattern works with Catalyst Center\'s Python SDK (dnacentersdk), which wraps these calls; this lab uses requests so you see the HTTP underneath.',
    },
    {
      id: 'au-clients', ch: 'au-c3', topics: ['3.9', '2.3'], kind: 'code',
      title: 'Who is eating the uplink?',
      ticket: { id: 'AUT-302', from: 'NOC', priority: 'P2', symptom: 'The MXP internet uplink has been saturated for the last two hours. Which clients are using it?' },
      story: 'Meraki\'s `GET /networks/{networkId}/clients` lists clients seen in the last `timespan` seconds, with their traffic in `usage.sent` and `usage.recv`. MXP Hub is network `N_668105201`. Careful: this operation returns only 10 clients per page unless you ask for more, and it pages with the `Link` header like the device list.',
      objective: 'Complete `top_talkers.py`: fetch every MXP client seen in the last 2 hours (`timespan=7200`), following the pages, and print the three clients with the most traffic (`sent + recv`), highest first, as `DESCRIPTION IP TOTAL` with the total as a whole number.',
      learn: {
        concept: 'Each API operation documents its own query parameters and defaults. For getNetworkClients, `timespan` is in seconds (default 1 day, up to 31 days) and `perPage` defaults to 10 (3 to 5000). A script that ignores paging silently analyses the first 10 clients only.',
        example: 'params = {"timespan": 3600, "perPage": 100}\nurl, clients = f"{BASE}/networks/{net}/clients", []\nwhile url:\n    r = requests.get(url, headers=H, params=params)\n    clients += r.json()\n    url, params = r.links.get("next", {}).get("url"), None\ntop = sorted(clients, key=lambda c: c["usage"]["recv"], reverse=True)[:5]',
      },
      diagnose: {
        q: 'Your script prints a top three from the first response only. Why could the answer be wrong even though the call returned 200?',
        options: ['The first page holds at most perPage clients (10 by default); the heaviest clients may be on a later page', 'Meraki sorts clients by traffic, so the first page is always right', 'A 200 response means every client was returned', 'timespan limits the response to three clients'],
        answer: 0,
        because: 'Pages are not sorted by usage. You must collect every page (or request a large enough perPage) before sorting.',
      },
      hints: [
        'Start with `params = {"timespan": 7200, "perPage": 100}` or follow `r.links["next"]` until it is gone (or both).',
        'Total traffic per client: `c["usage"]["sent"] + c["usage"]["recv"]`.',
        'Sort with `sorted(clients, key=total, reverse=True)[:3]` and print `f"{c[\'description\']} {c[\'ip\']} {int(total(c))}"`.',
      ],
      files: {
        'top_talkers.py': '"""Top three MXP clients by traffic over the last two hours."""\nimport os\n\nimport requests\n\nBASE = "https://api.meraki.com/api/v1"\nHEADERS = {"Authorization": f"Bearer {os.environ[\'MERAKI_DASHBOARD_API_KEY\']}"}\nNETWORK = "N_668105201"  # MXP Hub\n\n# TODO: GET {BASE}/networks/{NETWORK}/clients with timespan=7200, follow the pages,\n# then print the top three by sent + recv as "DESCRIPTION IP TOTAL".\n',
      },
      env: MERAKI,
      open: 'top_talkers.py',
      check: 'au-clients',
      debrief: 'Two laptops syncing dashcam footage top the list, far ahead of the scanners. Without paging, the script would have looked at 10 of the 26 clients. Clients can also be listed from Catalyst Center Assurance on the campus side.',
    },
    {
      id: 'au-webex', ch: 'au-c3', topics: ['3.9', '3.3', '2.9'], kind: 'code',
      title: 'Tell the team in Webex',
      ticket: { id: 'AUT-303', from: 'Priya Nair · CTO', priority: 'P3', symptom: 'I don\'t want to read dashboards. When devices are offline, post it in the NetOps Alerts space.' },
      story: 'ChatOps: scripts report to the place people already talk. The Webex REST API lists spaces with `GET https://webexapis.com/v1/rooms` (results in `items`) and posts with `POST /v1/messages` and a JSON body with `roomId` and `markdown`. The bot\'s token is in `WEBEX_TOKEN`. Two spaces have "NetOps Alerts" in their title; only one is live.',
      objective: 'Complete `webex_alert.py`: get the offline devices from Meraki (`GET /organizations/804137/devices/statuses` with `statuses[]=offline`), find the Webex space titled exactly `NetOps Alerts`, and post one markdown message whose first line is `**N Meraki devices offline**` followed by one `- NAME` line per device, sorted.',
      learn: {
        concept: 'Webex spaces are called rooms in the API. Messages accept `text` or `markdown`; markdown renders bold (`**...**`) and lists (`- item`). Look a room up by its exact title, or better by its `roomId` once you know it, because titles are not unique.',
        example: 'H = {"Authorization": f"Bearer {token}"}\nrooms = requests.get("https://webexapis.com/v1/rooms", headers=H).json()["items"]\nroom = next(r for r in rooms if r["title"] == "Halcyon NOC")\nrequests.post("https://webexapis.com/v1/messages", headers=H,\n              json={"roomId": room["id"], "markdown": "**Backup done**"})',
      },
      diagnose: {
        q: 'Why match the room title with `==` instead of `"NetOps Alerts" in title`?',
        options: ['Another space, "NetOps Alerts (archived 2024)", also contains those words; a substring match could post to the wrong space', 'Webex titles are case-insensitive, so == is required', 'The in operator does not work on strings', 'Webex returns only one room per request'],
        answer: 0,
        because: 'Titles are free text and not unique. Matching exactly (or by roomId) avoids posting to an archived or unrelated space.',
      },
      hints: [
        'Two APIs, two headers: Meraki gets the Meraki key, Webex gets `Authorization: Bearer <WEBEX_TOKEN>`.',
        '`room = next(r for r in rooms if r["title"] == "NetOps Alerts")`.',
        'Build the text with `"\\n".join([f"**{len(names)} Meraki devices offline**"] + [f"- {n}" for n in sorted(names)])`.',
      ],
      files: {
        'webex_alert.py': '"""Post offline Meraki devices to the NetOps Alerts space in Webex."""\nimport os\n\nimport requests\n\nMERAKI = "https://api.meraki.com/api/v1"\nWEBEX = "https://webexapis.com/v1"\nMERAKI_HEADERS = {"Authorization": f"Bearer {os.environ[\'MERAKI_DASHBOARD_API_KEY\']}"}\n\n# TODO: 1) offline devices from Meraki, 2) the room titled exactly "NetOps Alerts",\n# 3) POST one markdown message: "**N Meraki devices offline**" then "- NAME" lines.\n',
      },
      env: ['MERAKI_DASHBOARD_API_KEY', 'WEBEX_TOKEN'],
      open: 'webex_alert.py',
      check: 'au-webex',
      debrief: 'One message in the live space, none in the archived one. A webhook from Meraki could trigger this script instead of a schedule, and the Python SDK `webexpythonsdk` (the successor of `webexteamssdk`) wraps the same two calls.',
    },
    {
      id: 'au-tags', ch: 'au-c3', topics: ['2.1', '3.2'], kind: 'code',
      title: 'Tag them for the site visit',
      ticket: { id: 'AUT-304', from: 'Luca · Operations', priority: 'P3', symptom: 'The field technician needs a list in the dashboard: tag every offline device "needs-visit". Do not remove the site tags; the reports use them.' },
      story: 'A Meraki device\'s tags are a list, for example `["bgy"]`. `PUT /devices/{serial}` with `{"tags": [...]}` replaces the whole list. Sending only `["needs-visit"]` would delete the site tag.',
      objective: 'Complete `tag_offline.py`: for each offline device in organization 804137, `PUT /devices/{serial}` with its existing tags plus `needs-visit`. Keep every existing tag, add `needs-visit` only once even if the script runs twice, and leave online devices alone.',
      learn: {
        concept: 'PUT replaces the representation of the resource (or, as in many APIs, the fields you send) with what you send. For a list field, send the complete new list: read, modify, write. Make the change idempotent by checking whether the value is already there.',
        example: 'dev = requests.get(f"{BASE}/devices/{serial}", headers=H).json()\ntags = dev["tags"]\nif "audit-2026" not in tags:\n    requests.put(f"{BASE}/devices/{serial}", headers=H, json={"tags": tags + ["audit-2026"]})',
      },
      diagnose: {
        q: 'A device has tags `["bgy"]`. You send `PUT /devices/Q2XX... {"tags": ["needs-visit"]}`. What are its tags afterwards?',
        options: ['["needs-visit"]: PUT replaced the list', '["bgy", "needs-visit"]: PUT merges lists', '["bgy"]: tags cannot be changed by PUT', 'The request fails with 409'],
        answer: 0,
        because: 'The tags field is replaced by the value you send. To add a tag, send the old tags plus the new one.',
      },
      hints: [
        'The statuses list has each device\'s `serial`, `name` and current `tags`.',
        'Build `new = tags + ["needs-visit"]` only when `"needs-visit" not in tags`.',
        '`requests.put(f"{BASE}/devices/{serial}", headers=HEADERS, json={"tags": new})`, then `raise_for_status()`.',
      ],
      files: {
        'tag_offline.py': '"""Tag every offline Meraki device needs-visit, keeping its other tags."""\nimport os\n\nimport requests\n\nBASE = "https://api.meraki.com/api/v1"\nHEADERS = {"Authorization": f"Bearer {os.environ[\'MERAKI_DASHBOARD_API_KEY\']}"}\n\nr = requests.get(f"{BASE}/organizations/804137/devices/statuses", headers=HEADERS, params={"statuses[]": "offline"})\nr.raise_for_status()\nfor d in r.json():\n    # BUG: this replaces the site tag instead of adding to it, and runs every time.\n    requests.put(f"{BASE}/devices/{d[\'serial\']}", headers=HEADERS, json={"tags": ["needs-visit"]})\n    print("tagged", d["name"])\n',
      },
      env: MERAKI,
      open: 'tag_offline.py',
      check: 'au-tags',
      debrief: 'Six devices now carry their site tag plus needs-visit, and a second run changes nothing. Read-modify-write on list fields is a common source of real outages: the API did exactly what it was told.',
    },
    {
      id: 'au-restconf-get', ch: 'au-c3', topics: ['3.6', '3.8', '5.10'], kind: 'code',
      title: 'RESTCONF: the router as an API',
      ticket: { id: 'AUT-305', from: 'Marco · Network engineering', priority: 'P3', symptom: 'Can we read edge-rtr1\'s interfaces without screen-scraping show commands?' },
      story: 'IOS XE exposes its configuration and state through RESTCONF (RFC 8040) on HTTPS, structured by YANG models. The interfaces live at `https://edge-rtr1.halcyon-freight.example/restconf/data/ietf-interfaces:interfaces`. RESTCONF has its own media types: ask for JSON with `Accept: application/yang-data+json`. Credentials: `RESTCONF_USERNAME`, `RESTCONF_PASSWORD` (Basic authentication).',
      objective: 'Complete `interfaces.py` so it GETs the interfaces as JSON and prints `NAME STATE ADDRESS` per interface, in the router\'s order: STATE is `enabled` or `disabled`, ADDRESS is the first IPv4 address as `IP/PREFIX` (for example `10.0.255.1/24`), or `-` when there is none.',
      learn: {
        concept: 'YANG defines the data (containers, lists, leaves); RESTCONF maps it to URLs and HTTP methods; JSON keys are prefixed with the module name at the top level, like `ietf-interfaces:interfaces`, and for nodes from another module, like `ietf-ip:ipv4`. Without an Accept header this router answers in XML. `ipaddress.ip_network("0.0.0.0/255.255.255.0").prefixlen` converts a netmask to a prefix length.',
        example: 'r = requests.get(f"{BASE}/restconf/data/Cisco-IOS-XE-native:native/hostname",\n                 auth=(user, password), headers={"Accept": "application/yang-data+json"})\nprint(r.json()["Cisco-IOS-XE-native:hostname"])',
      },
      diagnose: {
        q: 'You GET the URL with `Accept: application/json` and get `406 Not Acceptable`. Why?',
        options: ['RESTCONF uses its own media types, application/yang-data+json and application/yang-data+xml; the server cannot produce plain application/json', 'The credentials are wrong', 'The interface does not exist', 'RESTCONF only supports POST'],
        answer: 0,
        because: 'RFC 8040 defines the yang-data media types, and a server answers 406 when it cannot produce any media type you accept.',
      },
      hints: [
        'Use `headers={"Accept": "application/yang-data+json"}` and `auth=(user, password)`.',
        'The list is `r.json()["ietf-interfaces:interfaces"]["interface"]`; addresses are under `intf.get("ietf-ip:ipv4", {}).get("address", [])`.',
        'Prefix from a netmask: `ipaddress.ip_network(f"0.0.0.0/{netmask}").prefixlen`.',
      ],
      files: {
        'interfaces.py': '"""List edge-rtr1\'s interfaces over RESTCONF."""\nimport ipaddress\nimport os\n\nimport requests\n\nBASE = "https://edge-rtr1.halcyon-freight.example"\nAUTH = (os.environ["RESTCONF_USERNAME"], os.environ["RESTCONF_PASSWORD"])\n\n# TODO: GET {BASE}/restconf/data/ietf-interfaces:interfaces as yang-data+json\n# and print "NAME enabled|disabled IP/PREFIX" (or "-" without an address).\n',
      },
      env: ['RESTCONF_USERNAME', 'RESTCONF_PASSWORD'],
      open: 'interfaces.py',
      check: 'au-restconf-get',
      debrief: 'Four interfaces, and GigabitEthernet2, the uplink, is disabled. Device-level APIs like this exist on IOS XE (RESTCONF, NETCONF, gNMI) and NX-OS (NX-API, RESTCONF, NETCONF); controllers such as Catalyst Center sit one level above them.',
    },
    {
      id: 'au-restconf-patch', ch: 'au-c3', topics: ['3.8', '5.1'], kind: 'code',
      title: 'Bring the uplink up with PATCH',
      ticket: { id: 'AUT-306', from: 'NOC', priority: 'P1', symptom: 'edge-rtr1 GigabitEthernet2 is still shut after the maintenance. Bring it up and label it.' },
      story: 'With RESTCONF you change exactly the leaves you send. `PATCH` on one interface (`.../ietf-interfaces:interfaces/interface=GigabitEthernet2`) merges your JSON into it; the router answers `204 No Content`. A `PUT` would replace the interface with only what you sent.',
      objective: 'Complete `uplink_up.py`: PATCH GigabitEthernet2 with `enabled: true` and `description: "Uplink to mxp-core-01"` (Content-Type `application/yang-data+json`), check for 204, then GET the interface again and print `GigabitEthernet2 enabled=True description=Uplink to mxp-core-01`. Change nothing else.',
      learn: {
        concept: 'RESTCONF methods: GET reads; POST creates a child resource (201); PUT creates or replaces the target (201 or 204); PATCH merges into an existing target (204); DELETE removes it (204). The body\'s top-level key is the resource\'s module-qualified name, for example `{"ietf-interfaces:interface": {...}}`. Booleans are JSON `true`/`false`, not strings.',
        example: 'url = f"{BASE}/restconf/data/ietf-interfaces:interfaces/interface=Loopback0"\nr = requests.patch(url, auth=AUTH,\n                   headers={"Content-Type": "application/yang-data+json", "Accept": "application/yang-data+json"},\n                   json={"ietf-interfaces:interface": {"description": "Router ID"}})\nassert r.status_code == 204',
      },
      diagnose: {
        q: 'Why PATCH here instead of PUT to the same URL with `{"ietf-interfaces:interface": {"name": "GigabitEthernet2", "enabled": true}}`?',
        options: ['PUT would replace the whole interface entry, dropping its IP address because it is not in the body; PATCH only changes the leaves you send', 'PUT is not allowed on interfaces', 'PATCH is faster on IOS XE', 'PUT requires XML'],
        answer: 0,
        because: 'PUT means replace: anything you leave out of the body is removed from that resource. PATCH merges, so unspecified leaves (like the IPv4 address) stay as they are.',
      },
      hints: [
        'URL: `f"{BASE}/restconf/data/ietf-interfaces:interfaces/interface=GigabitEthernet2"`.',
        'Body: `{"ietf-interfaces:interface": {"enabled": True, "description": "Uplink to mxp-core-01"}}` with `json=`, plus the Content-Type header.',
        'Then GET the same URL with the Accept header and read `["ietf-interfaces:interface"]`.',
      ],
      files: {
        'uplink_up.py': '"""Enable and label edge-rtr1 GigabitEthernet2 over RESTCONF."""\nimport os\n\nimport requests\n\nBASE = "https://edge-rtr1.halcyon-freight.example"\nAUTH = (os.environ["RESTCONF_USERNAME"], os.environ["RESTCONF_PASSWORD"])\nURL = f"{BASE}/restconf/data/ietf-interfaces:interfaces/interface=GigabitEthernet2"\n\n# TODO: PATCH enabled=true and the description, expect 204, then GET and print\n# "GigabitEthernet2 enabled=True description=Uplink to mxp-core-01".\n',
      },
      env: ['RESTCONF_USERNAME', 'RESTCONF_PASSWORD'],
      open: 'uplink_up.py',
      check: 'au-restconf-patch',
      debrief: 'GigabitEthernet2 is enabled, labelled and operationally up, and its IP address is untouched. On a real router you would also save the configuration (or rely on a controller that does) and record the change in Git.',
    },
    {
      id: 'au-yang', ch: 'au-c3', topics: ['5.11', '3.8'], kind: 'interpret',
      title: 'Read the YANG, write the payload',
      ticket: { id: 'AUT-307', from: 'Marco · Network engineering', priority: 'P3', symptom: 'Our NSO-style site service uses a YANG model. Can you write the RESTCONF payload for the new Bari depot?' },
      story: 'Halcyon\'s site service is modelled in `halcyon-site.yang`. The model is the contract: it says which fields exist, which are mandatory, their types and defaults. Bari (BRI Depot) is planned, and must use NTP 10.0.0.123 first and 10.0.0.124 second.',
      objective: 'Answer the questions about the model, then write `bri.json`: the body of a RESTCONF `POST` to `/restconf/data/halcyon-site:sites` that creates the site BRI with its name and the two NTP servers in that order. Follow the model exactly.',
      learn: {
        concept: 'YANG building blocks: `container` (a group), `list` (repeated entries, identified by a `key`), `leaf` (one value with a `type`), `leaf-list` (several values), `typedef` (a reusable type), plus `mandatory`, `default`, `pattern` and `enumeration`. In RESTCONF JSON (RFC 7951), top-level names are qualified with the module name: `halcyon-site:...`. POST to a container sends the new child, for a list as `{"module:list": [ {entry} ]}`.',
        example: '# For: container library { list artist { key name; leaf name { type string; } } }\n# POST /restconf/data/example-jukebox:jukebox/library\n{\n  "example-jukebox:artist": [ { "name": "Foo Fighters" } ]\n}',
      },
      diagnose: {
        q: 'In a YANG `list`, what is the `key` for?',
        options: ['It names the leaf (or leaves) whose value identifies each entry uniquely, and it appears in the URL as list=value', 'It is the password for changing the list', 'It sorts the list alphabetically', 'It marks the leaf as optional'],
        answer: 0,
        because: 'List entries are addressed by their key, for example `.../site=MXP` in RESTCONF. Key leaves are always required.',
      },
      hints: [
        'Read the model top to bottom: container `sites` → list `site` (key `code`) → its leaves.',
        'Which leaf is `mandatory`? Which one has a `default`, so you can leave it out?',
        'The file should look like `{"halcyon-site:site": [{"code": ..., "name": ..., "ntp-server": [...]}]}`.',
      ],
      files: {
        'halcyon-site.yang': `module halcyon-site {
  yang-version 1.1;
  namespace "urn:halcyon-freight:yang:site";
  prefix hsite;

  import ietf-inet-types {
    prefix inet;
  }

  organization "Halcyon Freight NetOps";
  description "Sites and the shared services they use.";

  revision 2026-11-30 {
    description "Initial revision.";
  }

  typedef site-code {
    type string {
      pattern '[A-Z]{3}';
    }
    description "Three capital letters, such as MXP.";
  }

  container sites {
    list site {
      key "code";
      leaf code {
        type site-code;
      }
      leaf name {
        type string;
        mandatory true;
      }
      leaf status {
        type enumeration {
          enum planned;
          enum active;
          enum closed;
        }
        default "planned";
      }
      leaf-list ntp-server {
        type inet:ipv4-address;
        max-elements 2;
        ordered-by user;
        description "Preferred server first.";
      }
      container contact {
        leaf email {
          type string;
        }
        leaf phone {
          type string;
        }
      }
    }
  }
}
`,
        'bri.json': '{\n}\n',
      },
      open: 'halcyon-site.yang',
      questions: [
        { q: 'Which leaf identifies each site?', options: ['code, because it is the list key', 'name, because it is mandatory', 'status, because it has a default', 'ntp-server, because it is a leaf-list'], answer: 0, because: '`key "code"` makes code the identifier: RESTCONF addresses an entry as `.../site=BRI`.' },
        { q: 'You leave `status` out of the payload. What will the router store?', options: ['planned, the default', 'Nothing: status will be missing', 'The request is rejected because status is mandatory', 'active'], answer: 0, because: 'A leaf with a `default` takes that value when it is not set.' },
        { q: 'What does `ordered-by user` on `ntp-server` mean here?', options: ['The order you send the addresses in is kept, so the preferred server can be first', 'The servers are sorted numerically by the device', 'Only the user can read the list', 'Each user gets their own list'], answer: 0, because: 'By default a leaf-list is ordered by the system; `ordered-by user` keeps the client\'s order, which matters for a preference list.' },
        { q: 'Which of these `code` values does the model accept?', options: ['BRI', 'bri', 'BRI1', 'Bari'], answer: 0, because: 'The typedef pattern `[A-Z]{3}` allows exactly three capital letters. YANG patterns are anchored to the whole value.' },
      ],
      check: 'au-yang',
      debrief: 'Your payload matches the model: three-letter key, the mandatory name, two ordered IPv4 NTP servers, and status left to its default. Tools such as NSO, pyang and the YANG Suite use the same model to validate payloads before they reach a device.',
    },
    {
      id: 'au-catc-task', ch: 'au-c3', topics: ['3.2', '3.9', '2.8'], kind: 'code',
      title: 'Resync unreachable switches via Catalyst Center tasks',
      ticket: { id: 'AUT-308', from: 'NOC', priority: 'P2', symptom: 'fco-access-01 and edge-rtr2 came back online after the fiber repair, but Catalyst Center still marks them Unreachable. Trigger an inventory resync and wait for the task.' },
      story: 'Many write and operational actions on Cisco Catalyst Center are asynchronous: you send the IDs, get back `202 Accepted` with a `taskId`, and poll `GET /dna/intent/api/v1/task/{taskId}` until `endTime` is populated.',
      objective: 'Complete `catc_resync.py`: authenticate once (`X-Auth-Token`), `GET /dna/intent/api/v1/network-device?reachabilityStatus=Unreachable`, `PUT /dna/intent/api/v1/network-device/sync` with a JSON list of their sorted device `id`s, poll `/dna/intent/api/v1/task/{taskId}` every 2 seconds (`time.sleep(2)`) until `endTime` is present and `isError` is false, then print each synced `hostname` (sorted) followed by the final task `progress` line.',
      learn: {
        concept: 'Catalyst Center asynchronous workflows return `{"response": {"taskId": "...", "url": "/dna/intent/api/v1/task/..."}, "version": "1.0"}`. Poll `/task/{taskId}` with a sleep between attempts until `"endTime"` appears on `response` (not `None`), then inspect `"isError"` and `"progress"`.',
        example: 'r = requests.put(f"{BASE}/dna/intent/api/v1/network-device/sync", headers=H, json=ids)\ntid = r.json()["response"]["taskId"]\nfor _ in range(10):\n    t = requests.get(f"{BASE}/dna/intent/api/v1/task/{tid}", headers=H).json()["response"]\n    if t.get("endTime") is not None:\n        break\n    time.sleep(2)',
      },
      diagnose: {
        q: 'In Catalyst Center\'s Task API response, which field tells you the asynchronous task has finished running?',
        options: ['endTime is present and not null', 'taskId becomes empty', 'HTTP status changes from 202 to 201', 'startTime equals zero'],
        answer: 0,
        because: 'A running task returns 200 OK with startTime and progress, while endTime only appears once execution completes; isError tells you whether it succeeded or failed.',
      },
      hints: [
        'Sort the unreachable devices by hostname before building `ids = [d["id"] for d in devs]`.',
        '`PUT /dna/intent/api/v1/network-device/sync` takes `json=ids` (a plain JSON array of UUID strings, not a dict) and returns `202`.',
        'Poll `GET /dna/intent/api/v1/task/{taskId}`, sleeping `2` seconds if `task.get("endTime") is None`, then print each hostname and finally `task["progress"]`.',
      ],
      files: {
        'catc_resync.py': '"""Trigger and await a Catalyst Center device resync task."""\nimport os\nimport time\n\nimport requests\n\nBASE = "https://catalyst.halcyon-freight.example"\nAUTH = (os.environ["CATC_USERNAME"], os.environ["CATC_PASSWORD"])\n\n# TODO: 1) authenticate, 2) GET Unreachable devices, 3) PUT /dna/intent/api/v1/network-device/sync\n# with sorted device IDs, 4) poll /dna/intent/api/v1/task/{taskId} until endTime appears,\n# 5) print each sorted hostname, then task["progress"].\n',
      },
      env: ['CATC_USERNAME', 'CATC_PASSWORD'],
      open: 'catc_resync.py',
      check: 'au-catc-task',
      debrief: 'Both unreachable devices resynced through Catalyst Center\'s asynchronous Task API. Notice how the `url` field inside the `202` payload points straight to the status resource so you never have to hard-code the polling path.',
    },
    {
      id: 'au-meraki-vlans', ch: 'au-c3', topics: ['3.2', '3.9', '2.1'], kind: 'code',
      title: 'Reconcile LIN depot appliance VLANs',
      ticket: { id: 'AUT-309', from: 'Marco · Network engineering', priority: 'P2', symptom: 'LIN Depot\'s VLAN 10 should be called Corporate, VLAN 20 Scanners is missing, and a temporary lab VLAN 99 keeps creeping back.' },
      story: 'Meraki exposes per-network MX appliance VLANs at `/networks/{networkId}/appliance/vlans`: `GET` lists them, `POST` creates a new VLAN, `PUT .../vlans/{vlanId}` updates an existing one, and `DELETE .../vlans/{vlanId}` removes an unwanted one.',
      objective: 'Complete `lin_vlans.py`: look up `LIN Depot` under org `804137` dynamically, read `lin_target.yaml`, and converge LIN\'s appliance VLANs with `GET`/`PUT`/`POST`/`DELETE` (create missing, update changed `name`/`subnet`/`applianceIp`, delete any extra VLAN not in the target). Print `created ID`, `updated ID`, `deleted ID` or `ok ID` sorted by VLAN ID. A second run must make zero writes.',
      learn: {
        concept: 'Full resource reconciliation maps collection state by key (here `str(vlan["id"])`): keys only in desired → `POST`; keys in both that differ → `PUT`; keys only in actual → `DELETE`; identical keys → do nothing. Looking up the network ID by name avoids hard-coding environment-specific IDs.',
        example: 'nets = requests.get(f"{BASE}/organizations/804137/networks", headers=H).json()\nnet_id = next(n["id"] for n in nets if n["name"] == "LIN Depot")\nactual = {v["id"]: v for v in requests.get(f"{BASE}/networks/{net_id}/appliance/vlans", headers=H).json()}',
      },
      diagnose: {
        q: 'Which HTTP method and URL updates the name of VLAN 10 on network `N_668105202` in Meraki Dashboard API v1?',
        options: ['PUT /networks/N_668105202/appliance/vlans/10', 'POST /networks/N_668105202/appliance/vlans', 'PATCH /organizations/804137/vlans/10', 'DELETE /networks/N_668105202/appliance/vlans/10'],
        answer: 0,
        because: 'Meraki updates a single VLAN via PUT on `/appliance/vlans/{vlanId}`. POST to the collection creates a new VLAN and fails with 400 if ID 10 already exists.',
      },
      hints: [
        'Convert target YAML IDs with `str(v["id"])` to match Meraki\'s string `"id"` field.',
        'Compare `name`, `subnet` and `applianceIp` to decide whether an existing VLAN needs a `PUT` to `.../appliance/vlans/{vid}`.',
        'Also check `set(actual) - set(desired)`: delete any extra VLAN with `DELETE .../appliance/vlans/{vid}`.',
      ],
      files: {
        'lin_vlans.py': '"""Reconcile LIN Depot appliance VLANs against lin_target.yaml."""\nimport os\n\nimport requests\nimport yaml\n\nBASE = "https://api.meraki.com/api/v1"\nHEADERS = {"Authorization": f"Bearer {os.environ[\'MERAKI_DASHBOARD_API_KEY\']}"}\n\n# TODO: load lin_target.yaml, find LIN Depot networkId, GET existing VLANs,\n# POST missing ones, PUT changed ones, DELETE extra ones, print actions sorted by VLAN id.\n',
        'lin_target.yaml': 'network: LIN Depot\nvlans:\n  - {id: 10, name: Corporate, subnet: 10.12.10.0/24, applianceIp: 10.12.10.1}\n  - {id: 20, name: Scanners, subnet: 10.12.20.0/24, applianceIp: 10.12.20.1}\n',
      },
      env: MERAKI,
      scenario: { 'meraki.stale_lin_vlan': true },
      open: 'lin_vlans.py',
      check: 'au-meraki-vlans',
      debrief: 'VLAN 10 updated, VLAN 20 created, stale VLAN 99 deleted, and re-running prints `ok 10` / `ok 20` with zero HTTP writes. Full CRUD reconciliation in ~30 lines of Python.',
    },
    {
      id: 'au-restconf-crud', ch: 'au-c3', topics: ['3.6', '3.8', '2.1', '2.4'], kind: 'code',
      title: 'Create, replace and delete a RESTCONF loopback',
      ticket: { id: 'AUT-310', from: 'Marco · Network engineering', priority: 'P3', symptom: 'Automation needs an idempotent probe Loopback50 on edge-rtr1, and we must retire any leftover Loopback99 across routers.' },
      story: 'RFC 8040 distinguishes `POST` on the interfaces collection (create child, returns `201 Created` + `Location` or `409 data-exists` if already present), `PUT` on a single entry (create or replace, `201`/`204`), and `DELETE` (`204` or `404` if already absent).',
      objective: 'Complete `loopback.py`: `POST` `Loopback50` (`description: "NetOps Probe"`, `enabled: true`, IP `10.255.50.1`, netmask `255.255.255.255`) to `/restconf/data/ietf-interfaces:interfaces`; if that returns `409`, `PUT` the same payload to `.../interface=Loopback50` instead. Then `DELETE` `.../interface=Loopback99` (accepting `204` or `404`), and finish with a `GET` of `Loopback50` printing `Loopback50 <enabled> <ip>`.',
      learn: {
        concept: 'In RESTCONF, `POST` to a parent collection fails with `409 Conflict` (`error-tag: data-exists`) when the key already exists. Falling back to `PUT` on the item URI makes creation idempotent. Send `Content-Type: application/yang-data+json` on writes and `Accept: application/yang-data+json` on reads.',
        example: 'payload = {"ietf-interfaces:interface": {"name": "Loopback50", "description": "Probe", "type": "iana-if-type:softwareLoopback", "enabled": True, "ietf-ip:ipv4": {"address": [{"ip": "10.255.50.1", "netmask": "255.255.255.255"}]}}}\nr = requests.post(f"{BASE}/ietf-interfaces:interfaces", auth=AUTH, headers=H, json=payload)\nif r.status_code == 409:\n    requests.put(f"{BASE}/ietf-interfaces:interfaces/interface=Loopback50", auth=AUTH, headers=H, json=payload)',
      },
      diagnose: {
        q: 'You `POST` a new `Loopback50` to `/restconf/data/ietf-interfaces:interfaces`, and it already exists on the router. Which HTTP status does RFC 8040 specify?',
        options: ['409 Conflict (with error-tag data-exists)', '204 No Content', '302 Found', '415 Unsupported Media Type'],
        answer: 0,
        because: 'RFC 8040 returns 409 Conflict with error-tag data-exists when POST tries to create a list entry whose key already exists. PUT replaces or creates it cleanly.',
      },
      hints: [
        'Set `"type": "iana-if-type:softwareLoopback"`, `"enabled": True`, and `"ietf-ip:ipv4": {"address": [{"ip": "10.255.50.1", "netmask": "255.255.255.255"}]}`.',
        'Check `if r.status_code == 409:` then `PUT` to `f"{BASE}/ietf-interfaces:interfaces/interface=Loopback50"`; otherwise call `r.raise_for_status()`.',
        'For `DELETE .../interface=Loopback99`, call `raise_for_status()` only when `del_resp.status_code != 404`.',
      ],
      files: {
        'loopback.py': '"""Idempotently provision Loopback50 and clean up Loopback99 over RESTCONF."""\nimport os\n\nimport requests\n\nBASE = "https://edge-rtr1.halcyon-freight.example/restconf/data"\nAUTH = (os.environ["RESTCONF_USERNAME"], os.environ["RESTCONF_PASSWORD"])\nYJ = "application/yang-data+json"\nHEADERS = {"Accept": YJ, "Content-Type": YJ}\n\n# TODO: POST Loopback50 (10.255.50.1 / 255.255.255.255, "NetOps Probe"),\n# fall back to PUT on 409, DELETE Loopback99 (allowing 204 or 404),\n# then GET Loopback50 and print "Loopback50 <enabled> <ip>".\n',
      },
      env: ['RESTCONF_USERNAME', 'RESTCONF_PASSWORD'],
      scenario: { 'restconf.stale_loopback': true },
      open: 'loopback.py',
      check: 'au-restconf-crud',
      debrief: 'On the first run, POST returned 201 and DELETE removed the stale Loopback99 (204). On a dirty router where Loopback50 already exists, POST gets 409 and falls back to PUT (204), while DELETE handles 404 gracefully.',
    },
    {
      id: 'au-cisco-apis', ch: 'au-c3', topics: ['3.1', '3.3', '3.4', '3.5', '3.7'], kind: 'interpret',
      title: 'Choose the right Cisco API, SDK and DevNet lab',
      ticket: { id: 'AUT-311', from: 'Priya Nair · CTO', priority: 'P3', symptom: 'Before we green-light next quarter\'s automation projects, match each requirement to the right Cisco API, SDK and DevNet resource.' },
      story: 'Exam questions expect you to pick the right Cisco API across Networking, Compute, Collaboration and Security, explain when vendor SDKs beat raw HTTP, and choose the right DevNet learning or sandbox tool. Review `api-catalog.txt` and answer the questions.',
      objective: 'Read `api-catalog.txt` and answer every question correctly.',
      learn: {
        concept: 'Know the Cisco platform APIs by domain: Collaboration uses **CUCM AXL** (SOAP/XML provisioning), **UDS** (REST directory) and **Webex REST / RoomOS xAPI**; Security uses **ISE ERS** (identity/endpoint CRUD) & **pxGrid** (context sharing), **FMC REST API** (Firepower policy), **Umbrella** (DNS security) and **Secure Malware Analytics / XDR**; Compute uses **Intersight** (cloud SaaS REST API) and **UCS Manager** (on-prem XML API); DevNet offers **Sandbox** (real/virtual gear), **Learning Labs** (tutorials) and **Code Exchange** (curated GitHub repos).',
        example: '# Raw HTTP vs SDK:\n# Raw requests: explicit URLs, auth, paging loops, 429 retries\n# Official SDK (e.g. meraki, dnacentersdk): wraps auth, rate-limit backoff & typed methods',
      },
      diagnose: {
        q: 'Which statement accurately compares calling a vendor Python SDK against calling the REST API directly with `requests`?',
        options: ['The SDK wraps the same HTTP calls in Python methods and handles boilerplate such as auth, paging and retries, while still requiring credentials and network access', 'An SDK bypasses HTTPS and talks directly to switch ASICs', 'An SDK removes the need for rate limits or API keys', 'Vendor APIs can only be called through an SDK'],
        answer: 0,
        because: 'An SDK sits on top of the vendor REST API—saving boilerplate—not around authentication or network transport.',
      },
      hints: [
        'In CUCM, AXL writes/provisions phones and lines over SOAP/XML, while UDS reads user/directory info over REST.',
        'For 802.1X endpoints and network devices, ISE exposes ERS; for sharing security telemetry context, pxGrid.',
        'Sandbox provides live labs to run code against real or virtual gear; Code Exchange curates sample code.',
      ],
      files: {
        'api-catalog.txt': `Halcyon Freight — Q1 Platform Automation Requirements

1. Onboarding automation: create new IP phones, extensions and device profiles in Cisco Unified Communications Manager (CUCM), plus control Webex Room Kits in the MXP boardroom.
2. NAC & firewall automation: quarantine compromised warehouse scanners in Cisco Identity Services Engine (ISE), share threat context across tools, and update access rules on Firepower firewalls.
3. Server lifecycle: manage UCS blades across depots from a cloud SaaS console versus managing Fabric Interconnects locally on premises.
4. Developer workflow: replace 40 lines of custom pagination and 429-retry boilerplate with a Cisco-supported Python library, and test scripts safely against free real/virtual Cisco gear before buying hardware.
`,
      },
      open: 'api-catalog.txt',
      questions: [
        { q: 'For requirement 1, which combination of APIs matches provisioning CUCM phones/lines and sending commands to a Webex Room Kit?', options: ['CUCM AXL (Administrative XML) for provisioning phones/lines, and Webex xAPI for controlling RoomOS devices', 'CUCM UDS for provisioning phones, and Catalyst Center Intent API for RoomOS', 'NETCONF for phones, and SNMP for Webex rooms', 'Meraki Dashboard API for CUCM, and AXL for Webex'], answer: 0, because: 'AXL is CUCM\'s SOAP/XML provisioning interface; UDS is read-oriented REST user directory data. Webex hardware devices expose xAPI for commands and status.' },
        { q: 'For requirement 2, which Cisco security APIs handle ISE endpoint/policy CRUD, context exchange and central Firepower policy?', options: ['ISE ERS API, pxGrid, and Firepower Management Center (FMC) REST API', 'CUCM AXL, Webex webhooks, and Intersight', 'UCS Manager XML API and NSO NEDs', 'Cisco Modeling Labs and pyATS'], answer: 0, because: 'ISE ERS manages identity objects over REST, pxGrid shares real-time context between security tools, and FMC\'s REST API automates Firepower Threat Defense policy.' },
        { q: 'For requirement 3, how do Cisco\'s two UCS compute APIs differ?', options: ['Intersight provides a cloud SaaS REST API across distributed infrastructure, while UCS Manager exposes a local XML API on each domain\'s Fabric Interconnects', 'Intersight only supports NETCONF, while UCS Manager uses JSON-RPC', 'Both require a Catalyst Center licence and have no API of their own', 'UCS Manager is cloud-only, while Intersight runs locally on each blade'], answer: 0, because: 'Intersight is SaaS management via REST/JSON (with OpenAPI schema); UCS Manager runs on the on-premises Fabric Interconnects and exposes an XML object model.' },
        { q: 'For requirement 4, which DevNet resource gives you free access to real or virtual Cisco environments to test your SDK scripts?', options: ['Cisco DevNet Sandbox (alongside DevNet Learning Labs for guided tutorials)', 'Cisco Code Exchange alone', 'The Meraki billing portal', 'Only purchasing physical hardware'], answer: 0, because: 'DevNet Sandbox provides always-on and reservable live/virtual testbeds; Learning Labs give structured walkthroughs; Code Exchange indexes community and Cisco GitHub sample repositories.' },
      ],
      check: null,
      debrief: 'Every platform follows the same rule: pick the controller or service API that owns that domain, wrap boilerplate in a clean client or vendor SDK, and test against a DevNet Sandbox before touching production.',
    },

    // ---------------- Chapter 4: Application Deployment and Security ----------------
    {
      id: 'au-unittest', ch: 'au-c4', topics: ['4.5', '1.3'], kind: 'code',
      title: 'Tests that catch bugs',
      ticket: { id: 'AUT-401', from: 'Marco · Network engineering', priority: 'P3', symptom: 'parse_ping() feeds our reachability report and has no tests. Last month a typo swapped sent and received and nobody noticed for a week.' },
      story: '`netcheck.py` parses the summary line of a Cisco IOS `ping`, for example `Success rate is 80 percent (4/5), round-trip min/avg/max = 1/2/4 ms`. It looks correct today. Your tests must prove it stays correct: they should pass on this version and fail on any of the classic bugs.',
      objective: 'Write `test_netcheck.py` with `unittest` tests for `parse_ping(text)`: it returns `{"sent": 5, "received": 4, "percent": 80}` for the example line, handles `0 percent (0/5)` and `100 percent (5/5)`, and raises `ValueError` when there is no summary line. `python -m unittest` must pass. The checker then runs your tests against four broken versions of `netcheck.py`; each one must make a test fail.',
      learn: {
        concept: 'A good unit test checks behaviour, including edge cases and errors, not just one happy path. One way to measure tests is mutation testing: introduce small bugs and see whether the tests notice. `assertEqual`, `assertRaises` and `subTest` cover most needs.',
        example: 'class ParseTest(unittest.TestCase):\n    def test_values(self):\n        for text, want in [("a=1", 1), ("a=0", 0)]:\n            with self.subTest(text=text):\n                self.assertEqual(parse(text), want)\n\n    def test_garbage(self):\n        with self.assertRaises(ValueError):\n            parse("")',
      },
      diagnose: {
        q: 'Your tests only check the 80 percent example. Which bug could they miss?',
        options: ['A version that crashes or returns wrong numbers for 0 percent (0/5)', 'A version that swaps sent and received', 'A version that returns the wrong percent for 80', 'None: one example is enough'],
        answer: 0,
        because: 'Edge cases such as zero and full success are where parsing code breaks; a single example only proves one path works.',
      },
      hints: [
        'Import with `from netcheck import parse_ping` and subclass `unittest.TestCase`.',
        'Assert the whole dict: `self.assertEqual(parse_ping(line), {"sent": 5, "received": 4, "percent": 80})`, and the same for 0/5 and 5/5.',
        'Add `with self.assertRaises(ValueError): parse_ping("Type escape sequence to abort.")`.',
      ],
      files: {
        'netcheck.py': '"""Parse Cisco IOS ping output."""\nimport re\n\nSUMMARY = re.compile(r"Success rate is (\\d+) percent \\((\\d+)/(\\d+)\\)")\n\n\ndef parse_ping(text):\n    """Return {"sent", "received", "percent"} from an IOS ping summary line."""\n    m = SUMMARY.search(text)\n    if not m:\n        raise ValueError("no ping summary line found")\n    percent, received, sent = (int(x) for x in m.groups())\n    return {"sent": sent, "received": received, "percent": percent}\n',
        'test_netcheck.py': 'import unittest\n\nfrom netcheck import parse_ping\n\n\nclass ParsePingTest(unittest.TestCase):\n    # TODO: write tests for the 80%, 0% and 100% summaries and for text without a summary.\n    pass\n\n\nif __name__ == "__main__":\n    unittest.main()\n',
        'sample_ping.txt': 'edge-rtr1#ping 10.0.255.2\nType escape sequence to abort.\nSending 5, 100-byte ICMP Echos to 10.0.255.2, timeout is 2 seconds:\n!!.!!\nSuccess rate is 80 percent (4/5), round-trip min/avg/max = 1/2/4 ms\n',
      },
      open: 'test_netcheck.py',
      check: 'au-unittest',
      debrief: 'Your tests pass on the real parser and caught all four mutants: swapped counters, a broken zero case, a missing error, and a percent returned as a fraction (0.8 instead of 80). In a CI pipeline these tests now run on every push.',
    },
    {
      id: 'au-dockerfile', ch: 'au-c4', topics: ['4.6', '4.7', '4.3', '4.8'], kind: 'interpret',
      title: 'A Dockerfile with a secret inside',
      ticket: { id: 'AUT-402', from: 'Elena Conti · Security', priority: 'P1', symptom: 'The webhook-receiver image in our registry contains the Webex bot token. Also, builds take five minutes for a one-line change.' },
      story: 'Dana containerised the webhook receiver. A container image is built in layers, one per instruction; anyone who can pull the image can read every layer and the image configuration, including `ENV` values. Docker cannot run in this browser, so read the Dockerfile and fix it by hand.',
      objective: 'Answer the questions, then fix `Dockerfile`: remove the token (it will come from the runtime environment), copy and install `requirements.txt` before copying the rest of the code so the dependency layer is cached, and run the app as a non-root user with a `USER` instruction. Keep the base image, port and command.',
      learn: {
        concept: '`FROM` picks the base image; `WORKDIR` sets the folder; `COPY` adds files; `RUN` executes at build time; `ENV` sets variables baked into the image; `EXPOSE` documents a port; `USER` sets who runs the process; `CMD` is the default command at start. Docker reuses a cached layer until an instruction or the files it copies change, and every later layer is rebuilt. `docker run -p HOST:CONTAINER` publishes a port.',
        example: 'FROM python:3.12-slim\nWORKDIR /app\nCOPY requirements.txt .\nRUN pip install --no-cache-dir -r requirements.txt\nCOPY . .\nUSER 10001\nCMD ["python", "app.py"]\n# docker build -t halcyon/app:1.0 .\n# docker run -p 8443:8080 -e WEBEX_TOKEN halcyon/app:1.0',
      },
      diagnose: {
        q: 'How is a container different from a virtual machine?',
        options: ['A container shares the host\'s kernel and isolates processes; a VM runs its own operating system kernel on virtual hardware', 'A container includes its own kernel, a VM does not', 'Containers only run on bare-metal servers', 'There is no difference: Docker is a hypervisor'],
        answer: 0,
        because: 'Containers are isolated processes on a shared kernel, so they start fast and are small. A VM virtualises hardware and boots a full guest OS through a hypervisor.',
      },
      hints: [
        'Delete the `ENV WEBEX_TOKEN=...` line; at run time use `docker run -e WEBEX_TOKEN ...` or a secret store.',
        'Order: `COPY requirements.txt .`, then `RUN pip install ...`, then `COPY . .`.',
        'Add `USER 10001` (any non-root user) before `CMD`.',
      ],
      files: {
        'Dockerfile': 'FROM python:3.12-slim\nENV WEBEX_TOKEN=HFwbx-NjQ1ZDY3ZTItYmM2OS00ZDQ5LTk0ZjUtYTkzZmQ2YjE\nWORKDIR /app\nCOPY . .\nRUN pip install --no-cache-dir -r requirements.txt\nEXPOSE 8080\nCMD ["python", "receiver.py"]\n',
        'requirements.txt': 'requests==2.33.1\nflask==3.1.2\n',
        'receiver.py': '"""Webhook receiver (see the earlier mission)."""\nprint("listening on :8080")\n',
      },
      open: 'Dockerfile',
      questions: [
        { q: 'The image is started with `docker run -p 8443:8080 halcyon/receiver`. Which port do clients on the network connect to?', options: ['8443 on the Docker host; Docker forwards it to 8080 in the container', '8080 on the Docker host', '8443 inside the container', 'Both 8443 and 8080 on the host'], answer: 0, because: '`-p HOST:CONTAINER` publishes the container port on the host port. EXPOSE alone publishes nothing; it documents the port.' },
        { q: 'Why does changing one line of receiver.py make the build reinstall every Python package?', options: ['COPY . . comes before RUN pip install, so any code change invalidates that layer and every layer after it', 'pip always reinstalls packages', 'Docker never caches RUN instructions', 'The python:3.12-slim image is downloaded again each time'], answer: 0, because: 'The cache is checked instruction by instruction. Copying only requirements.txt first lets the pip layer be reused until the requirements change.' },
        { q: 'Where can someone who pulls this image find the token?', options: ['In the image configuration and history (for example docker image inspect or docker history), because ENV is stored in the image', 'Nowhere: ENV values are encrypted', 'Only inside a running container', 'Only in the Dockerfile in Git'], answer: 0, because: 'ENV values are part of the image metadata, readable by anyone with the image. Secrets belong in the runtime environment or a secret manager.' },
        { q: 'Why add a USER instruction?', options: ['So the process does not run as root inside the container, which limits the damage if the app is compromised', 'Because Docker refuses to start images without a USER', 'To make the image smaller', 'So the container can bind to port 80'], answer: 0, because: 'Least privilege applies to containers too: a compromised app running as root has far more power over the container and, through misconfigurations, the host.' },
      ],
      check: 'au-dockerfile',
      debrief: 'The image no longer carries the token, rebuilds after a code change reuse the dependency layer, and the app runs unprivileged. The leaked token must still be revoked: removing it from new images does not remove it from the old ones.',
    },
    {
      id: 'au-secrets', ch: 'au-c4', topics: ['4.8', '2.7'], kind: 'code',
      title: 'The script that leaked its own token',
      ticket: { id: 'AUT-403', from: 'Elena Conti · Security', priority: 'P1', symptom: 'The nightly backup report prints the Webex token into the job log, has the token in the code, and turns off TLS verification.' },
      story: '`nightly_report.py` posts "Nightly backup OK" to the NetOps Alerts space. It works, which is how it survived review. Elena has listed three problems: a hard-coded secret, the secret written to the log, and `verify=False`, which accepts any certificate and so allows a man-in-the-middle.',
      objective: 'Fix `nightly_report.py`: read the token from `WEBEX_TOKEN`, never print it, and remove `verify=False` (certificate checking is on by default). It must still post the message and print the HTTP status code.',
      learn: {
        concept: 'Secrets (keys, tokens, passwords) belong in environment variables, a secret manager or a vault: never in code, images or logs. Logs are copied to many places with weaker protection. TLS certificate verification proves you are talking to the real server; `verify=False` disables that proof. If a private CA is used, pass its bundle with `verify="/path/ca.pem"` instead.',
        example: 'import os, logging\ntoken = os.environ["SERVICE_TOKEN"]\nlogging.info("calling the API with a token ending in %s", token[-4:])  # never the whole token\nr = requests.get(url, headers={"Authorization": f"Bearer {token}"})  # verify=True by default',
      },
      diagnose: {
        q: 'What does `verify=False` actually change?',
        options: ['requests stops checking the server\'s TLS certificate, so an attacker in the path can impersonate the server and read the token', 'The request is sent without encryption', 'The server stops checking the token', 'Nothing in production, only in tests'],
        answer: 0,
        because: 'The connection is still encrypted, but to whoever answered. Without certificate verification, encryption does not prove who is on the other end.',
      },
      hints: [
        'Replace the literal with `os.environ["WEBEX_TOKEN"]` (import os).',
        'Delete the DEBUG print, or print something that does not contain the token.',
        'Remove `verify=False` from the `requests.post(...)` call.',
      ],
      files: {
        'nightly_report.py': '"""Post the nightly backup result to Webex."""\nimport requests\n\nTOKEN = "HFwbx-NjQ1ZDY3ZTItYmM2OS00ZDQ5LTk0ZjUtYTkzZmQ2YjE"\nROOM = "Y2lzY29zcGFyazovL3VzL1JPT00vaGYtbmV0b3BzLWFsZXJ0cw"  # NetOps Alerts\n\nprint(f"DEBUG: posting with token {TOKEN}")\nr = requests.post("https://webexapis.com/v1/messages",\n                  headers={"Authorization": f"Bearer {TOKEN}"},\n                  json={"roomId": ROOM, "markdown": "Nightly backup OK"},\n                  verify=False)\nprint(r.status_code)\n',
      },
      env: ['WEBEX_TOKEN'],
      open: 'nightly_report.py',
      check: 'au-secrets',
      debrief: 'The script still posts (200) but the token lives only in the environment, the log is clean and TLS is verified. Because the old version printed the token into job logs, Elena will rotate it too.',
    },
    {
      id: 'au-cicd', ch: 'au-c4', topics: ['4.4', '5.4', '4.12'], kind: 'interpret',
      title: 'A pipeline that tests before it deploys',
      ticket: { id: 'AUT-404', from: 'Priya Nair · CTO', priority: 'P2', symptom: 'Every merge to main pushes configs to all sites immediately. Last week an untested change took down the BGY Wi-Fi.' },
      story: 'The configs repository has a GitLab CI pipeline in `.gitlab-ci.yml`. Jobs run in stages; a job in a later stage only starts if every job in the earlier stages succeeded. Priya wants unit tests in the pipeline and a human to press the button before configs reach the sites.',
      objective: 'Answer the questions, then edit `.gitlab-ci.yml`: add a job `unit-tests` in stage `test` (image `python:3.12-slim`) whose script runs `python -m unittest discover -s tests`, and make `deploy-configs` a manual job by adding `when: manual` to its rule. Keep the YAML valid.',
      learn: {
        concept: 'Continuous integration runs builds and tests on every change; continuous delivery keeps the result deployable, with a manual approval before production; continuous deployment releases automatically. In GitLab CI, `stages` sets the order; each job names its `stage`, `image` and `script`; `rules` decide when a job is added to a pipeline, and `when: manual` inside a rule makes it wait for someone to start it.',
        example: 'stages: [build, test]\n\nbuild:\n  stage: build\n  script:\n    - python -m compileall .\n\ntest:\n  stage: test\n  script:\n    - python -m unittest discover -s tests',
      },
      diagnose: {
        q: 'The `lint` job fails. What happens to `deploy-configs` in the same pipeline?',
        options: ['It does not start: jobs in later stages only run when the earlier stages succeeded', 'It runs anyway because it is in a different stage', 'It runs first, then lint is retried', 'It is deleted from the YAML'],
        answer: 0,
        because: 'GitLab marks the pipeline failed and does not start jobs in later stages, which is exactly why tests belong in an earlier stage than deploy.',
      },
      hints: [
        'Copy the shape of the `lint` job for `unit-tests`, with `stage: test`.',
        'Under `deploy-configs`, the rule becomes `- if: $CI_COMMIT_BRANCH == "main"` with `when: manual` indented under it, at the same level as `if`.',
        'Check the YAML parses: `python -c "import yaml; print(yaml.safe_load(open(\'.gitlab-ci.yml\')))"`.',
      ],
      files: {
        '.gitlab-ci.yml': 'stages:\n  - lint\n  - test\n  - deploy\n\nlint:\n  stage: lint\n  image: python:3.12-slim\n  script:\n    - pip install ruff\n    - ruff check .\n\ndeploy-configs:\n  stage: deploy\n  image: python:3.12-slim\n  script:\n    - python deploy.py --all-sites\n  rules:\n    - if: $CI_COMMIT_BRANCH == "main"\n',
        'tests/test_templates.py': 'import unittest\n\n\nclass TemplateTest(unittest.TestCase):\n    def test_placeholder(self):\n        self.assertTrue(True)\n',
      },
      open: '.gitlab-ci.yml',
      questions: [
        { q: 'In which order do the stages run?', options: ['lint, then test, then deploy, as listed under stages', 'Alphabetically: deploy, lint, test', 'All at the same time', 'In the order the jobs appear in the file'], answer: 0, because: 'The `stages` list defines the order. Jobs in the same stage can run in parallel.' },
        { q: 'A merge request pipeline runs on the branch `fix-acl`. Is `deploy-configs` added to it?', options: ['No: its rule only matches when the branch is main', 'Yes: every job runs on every pipeline', 'Yes, but it is skipped at the end', 'Only if lint fails'], answer: 0, because: '`rules: - if: $CI_COMMIT_BRANCH == "main"` adds the job only for pipelines on main.' },
        { q: 'Which describes continuous delivery (rather than continuous deployment)?', options: ['Every change is built and tested automatically, and a person approves the release to production', 'Developers merge once a month', 'Every change goes to production automatically with no approval', 'Tests run only on the release day'], answer: 0, because: 'Continuous delivery keeps every change releasable but leaves the final push to a human, which is what the manual deploy job gives Priya.' },
      ],
      check: 'au-cicd',
      debrief: 'The pipeline now lints, runs the unit tests and waits for a person before deploying. In network automation the test stage often also renders templates and checks them against a lab (CML, pyATS or a NetDevOps test suite) before anything touches production.',
    },
    {
      id: 'au-owasp', ch: 'au-c4', topics: ['4.10', '4.9', '4.8'], kind: 'interpret',
      title: 'A security review of the NetOps portal',
      ticket: { id: 'AUT-405', from: 'Elena Conti · Security', priority: 'P2', symptom: 'Before the NetOps portal goes on the intranet, review these snippets and tell me what an attacker would do with each.' },
      story: 'Elena has extracted four snippets from the portal in `portal_snippets.py`, plus the network diagram notes in `deployment.txt`. Map each problem to the OWASP risk it belongs to and choose the fix.',
      objective: 'Read both files and answer every question correctly.',
      learn: {
        concept: 'Common web risks (OWASP): injection (SQL, command), where input is executed as code; cross-site scripting (XSS), where input is rendered as HTML or script in someone else\'s browser; server-side request forgery (SSRF), where the server fetches a URL the attacker chooses; broken access control, where the server trusts the client about who may do what. Fixes: parameterised queries, output encoding, allow-lists for outbound URLs, and authorisation checks on the server.',
        example: '# Parameterised query: the driver passes the value separately from the SQL text.\ncur.execute("SELECT * FROM devices WHERE site = %s", (site,))\n\n# Output encoding before inserting text into HTML:\nfrom html import escape\nhtml = f"<td>{escape(description)}</td>"',
      },
      diagnose: {
        q: 'What do injection flaws have in common?',
        options: ['Untrusted input ends up being interpreted as part of a command or query', 'They only affect databases', 'They require a stolen password', 'They are prevented by HTTPS'],
        answer: 0,
        because: 'SQL injection, command injection and similar flaws all mix data into code. Keeping them separate (parameters, safe APIs) prevents the whole class.',
      },
      hints: [
        'Look at where user input goes: into SQL text, into HTML, into a URL the server fetches, or into a decision about permissions.',
        'TLS termination and forwarding are the job of a reverse proxy or load balancer.',
        '169.254.169.254 is the address cloud platforms use for instance metadata, often including credentials.',
      ],
      files: {
        'portal_snippets.py': `# 1) Device search
def search(db, site):
    return db.execute(f"SELECT hostname, ip FROM devices WHERE site = '{site}'")

# 2) Status page: device descriptions come from the network (anyone can set one)
def status_row(device):
    return f"<tr><td>{device['name']}</td><td>{device['description']}</td></tr>"

# 3) "Import a config from a URL" feature
def import_config(url):
    return requests.get(url, timeout=5).text

# 4) Deleting a site
def delete_site(request, db):
    if request.form.get("is_admin") == "yes":
        db.execute("DELETE FROM sites WHERE code = %s", (request.form["code"],))
`,
        'deployment.txt': 'Browser --HTTPS 443--> [ nginx on dmz-proxy-01 ] --HTTP 8080--> [ portal app on app-01, app-02 ]\n                          terminates TLS, adds X-Forwarded-For,\n                          spreads requests across app-01 and app-02\nDNS: portal.halcyon-freight.example -> dmz-proxy-01 (10.20.0.10)\n',
      },
      open: 'portal_snippets.py',
      questions: [
        { q: 'Snippet 1: a user searches for the site `x\' OR \'1\'=\'1`. What happens, and what is the fix?', options: ['SQL injection returns every device; use a parameterised query with the site passed separately', 'Nothing: f-strings escape quotes automatically', 'XSS; escape the HTML', 'The database rejects it because of HTTPS'], answer: 0, because: 'The input closes the string and adds a condition that is always true. Parameters keep data out of the SQL text.' },
        { q: 'Snippet 2: someone sets a switch port description to `<script>...</script>`. What is the risk?', options: ['Stored XSS: the script runs in the browser of every admin who opens the status page; encode the description before inserting it into HTML', 'SQL injection in the switch', 'The switch reboots', 'None, because descriptions come from the network, not from users'], answer: 0, because: 'Data from devices is still untrusted input. Output encoding (or a template engine that escapes by default) neutralises it.' },
        { q: 'Snippet 3: what can an attacker do with "import from URL"?', options: ['SSRF: make the server fetch internal URLs it can reach, such as http://169.254.169.254/ or internal admin APIs, and return the result', 'Only download public web pages', 'Nothing, because of the 5-second timeout', 'Change the portal\'s DNS name'], answer: 0, because: 'The server has network access the attacker lacks. Restrict outbound fetches to an allow-list of hosts and schemes.' },
        { q: 'Snippet 4: why is this broken access control?', options: ['The server trusts a form field the client controls to decide who is an admin; it must check the logged-in user\'s role on the server', 'DELETE is the wrong SQL verb', 'The query is not parameterised', 'Admins should not be able to delete sites'], answer: 0, because: 'Anyone can send is_admin=yes. Authorisation decisions must come from server-side identity and roles.' },
        { q: 'In deployment.txt, which component terminates TLS and spreads load across the app servers?', options: ['nginx on dmz-proxy-01, acting as reverse proxy and load balancer', 'The DNS server', 'app-01', 'The browser'], answer: 0, because: 'A reverse proxy accepts client connections, can terminate TLS and forward requests to back-end servers, balancing them; X-Forwarded-For carries the original client address.' },
      ],
      check: null,
      debrief: 'Injection, XSS, SSRF and broken access control: four of the most common web risks, all from treating input as trustworthy. The proxy in front helps with TLS and load, but it does not fix any of them.',
    },
    {
      id: 'au-sqli', ch: 'au-c4', topics: ['4.10', '4.8', '4.5'], kind: 'code',
      title: 'Patch SQL injection and XSS in the portal DB',
      ticket: { id: 'AUT-408', from: 'Elena Conti · Security', priority: 'P1', symptom: 'Pen-testers dumped all devices with `\' OR \'1\'=\'1` and popped an alert box from a switch port description. Fix portal_db.py before deploy.' },
      story: 'Understanding OWASP risks is step one; shipping the fix in code is step two. `portal_db.py` backs Halcyon\'s intranet inventory page with Python\'s built-in `sqlite3`, and currently formats untrusted user and SNMP strings straight into SQL queries and HTML markup.',
      objective: 'Remediate both vulnerabilities in `portal_db.py`: update `search_devices(conn, site)` to execute a **parameterized** `sqlite3` query (`WHERE site = ?`, returning sorted `(hostname, ip, description)` tuples) so quotes and SQL metacharacters are treated strictly as data; and update `render_status_table(rows)` to HTML-escape every cell (`hostname`, `ip`, `description`) with `html.escape(..., quote=True)` inside `<tr><td>...</td><td>...</td><td>...</td></tr>`. Keep `__main__` printing the benign search, SQLi attempt row count, and escaped table.',
      learn: {
        concept: 'In **SQLite** (`sqlite3`), placeholders use `?` and a tuple of parameters: `conn.execute("SELECT ... WHERE site = ?", (site,))` (PostgreSQL/psycopg uses `%s`). Never build SQL with `+` or f-strings. For **XSS**, call `html.escape(text, quote=True)` (or use Jinja2 autoescaping) before placing untrusted strings into HTML tags so `<script>` becomes inert `&lt;script&gt;`.',
        example: 'import html, sqlite3\n\nrows = conn.execute("SELECT hostname, ip, description FROM devices WHERE site = ? ORDER BY hostname", (site,)).fetchall()\nfor h, ip, desc in rows:\n    print(f"<tr><td>{html.escape(h, quote=True)}</td><td>{html.escape(ip, quote=True)}</td><td>{html.escape(desc, quote=True)}</td></tr>")',
      },
      diagnose: {
        q: 'If you strip single quotes `site.replace("\'", "")` instead of using parameterized queries (`WHERE site = ?`), what can still go wrong?',
        options: ['Numeric fields, encodings, and backslash/comment tricks can still break out—whereas placeholders separate SQL code from data structurally', 'Quotes are the only characters SQL parsers use', 'sqlite3 refuses queries containing ?', 'html.escape prevents SQL injection inside sqlite3'],
        answer: 0,
        because: 'Ad-hoc string sanitization misses edge cases and corrupts valid inputs; bound parameters ensure the database driver never parses parameter values as SQL.',
      },
      hints: [
        'In `search_devices(conn, site)`, use `conn.execute("SELECT hostname, ip, description FROM devices WHERE site = ? ORDER BY hostname", (site,)).fetchall()`.',
        'Import `html` at the top and escape each column with `html.escape(str(val), quote=True)` in `render_status_table(rows)`.',
        'Return `rows` ordered by hostname cleanly so the self-test in `__main__` sees `SQLi rows: 0` and `&lt;script&gt;` in the HTML output.',
      ],
      files: {
        'portal_db.py': `"""NetOps intranet inventory query and HTML table renderer (PATCH VULNERABILITIES)."""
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
    # VULNERABLE: f-string SQL injection! Replace with parameterized query (? placeholder).
    sql = f"SELECT hostname, ip, description FROM devices WHERE site = '{site}' ORDER BY hostname"
    return conn.execute(sql).fetchall()


def render_status_table(rows: list[tuple[str, str, str]]) -> str:
    """Render rows into safe HTML table rows without XSS."""
    # VULNERABLE: raw interpolation allows <script> XSS! Escape each cell with html.escape(..., quote=True).
    trs = []
    for hostname, ip, desc in rows:
        trs.append(f"<tr><td>{hostname}</td><td>{ip}</td><td>{desc}</td></tr>")
    return "\\n".join(trs)


if __name__ == "__main__":
    db = init_sample_db()
    mxp = search_devices(db, "MXP")
    sqli = search_devices(db, "x' OR '1'='1")
    print(f"MXP rows: {len(mxp)}")
    print(f"SQLi rows: {len(sqli)}")
    print(render_status_table(mxp))
`,
      },
      open: 'portal_db.py',
      check: 'au-sqli',
      debrief: 'Bound parameters neutralized `\' OR \'1\'=\'1` and `DROP TABLE` attacks completely, and `html.escape(..., quote=True)` converted `<script>` into harmless text. Elena signed off for production.',
    },
    {
      id: 'au-bash', ch: 'au-c4', topics: ['4.11', '5.9'], kind: 'interpret',
      title: 'What does this Bash script do?',
      ticket: { id: 'AUT-406', from: 'Marco · Network engineering', priority: 'P3', symptom: 'Dana\'s backup.sh runs every night on the jump host. Before we change it, explain what it does.' },
      story: 'Bash still glues a lot of automation together. Bash scripts cannot run in this browser, so read `backup.sh` line by line. `routers.txt` is the input file it reads.',
      objective: 'Answer every question about `backup.sh` correctly.',
      learn: {
        concept: '`set -e` exits on the first failing command (except in conditions such as `if`); `set -u` treats unset variables as errors; `set -o pipefail` makes a pipeline fail if any command in it fails. `$(...)` substitutes a command\'s output; `"$VAR"` keeps spaces intact; `>&2` writes to standard error; `while read -r line; do ... done < file` loops over lines; `chmod 700` gives only the owner access.',
        example: '#!/usr/bin/env bash\nset -euo pipefail\nfor f in *.cfg; do\n  if grep -q "snmp-server community public" "$f"; then\n    echo "WEAK SNMP: $f" >&2\n  fi\ndone',
      },
      diagnose: {
        q: 'What does `set -u` add to a script?',
        options: ['Using a variable that was never set stops the script with an error instead of silently expanding to nothing', 'It runs the script as an unprivileged user', 'It updates the system before running', 'It turns on Unicode output'],
        answer: 0,
        because: 'Without -u, a typo such as $BACKUPDIR expands to an empty string, which can turn `rm -rf "$BACKUPDIR/"` into something dangerous.',
      },
      hints: [
        'Read the curl options: `-s` silent, `-f` fail on HTTP errors, `-u` credentials, `-o` output file.',
        'Inside `if ...; then`, a failing command does not trigger `set -e`.',
        '`[[ -z "$host" || "$host" == \\#* ]] && continue` skips some lines.',
      ],
      files: {
        'backup.sh': `#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="/srv/backups/$(date +%F)"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

while read -r host; do
  [[ -z "$host" || "$host" == \\#* ]] && continue
  if curl -sf -u "$RESTCONF_USERNAME:$RESTCONF_PASSWORD" \\
       -H "Accept: application/yang-data+json" \\
       "https://$host/restconf/data/Cisco-IOS-XE-native:native" \\
       -o "$BACKUP_DIR/$host.json"; then
    echo "OK   $host"
  else
    echo "FAIL $host" >&2
  fi
done < routers.txt

find /srv/backups -mindepth 1 -maxdepth 1 -type d -mtime +30 -exec rm -rf {} +
`,
        'routers.txt': '# edge routers\nedge-rtr1.halcyon-freight.example\n\nedge-rtr2.halcyon-freight.example\n',
      },
      open: 'backup.sh',
      questions: [
        { q: 'The script runs on 14 December 2026. Where are the backups saved?', options: ['/srv/backups/2026-12-14/', '/srv/backups/$(date +%F)/', '/srv/backups/14-12-2026/', 'The current directory'], answer: 0, because: '`$(date +%F)` is replaced by the date in ISO format (YYYY-MM-DD).' },
        { q: 'edge-rtr2 answers HTTP 401. What happens?', options: ['curl -f exits non-zero, the else branch prints FAIL edge-rtr2 to standard error, and the loop continues', 'set -e stops the whole script immediately', 'An empty edge-rtr2.json is saved and OK is printed', 'curl retries until it succeeds'], answer: 0, because: '-f makes curl fail on HTTP errors (400 and above). Because the curl is the condition of an if, set -e does not exit.' },
        { q: 'How many routers does it contact?', options: ['Two: the comment line and the empty line are skipped', 'Four: one per line of routers.txt', 'One: it stops at the empty line', 'None: routers.txt is never read'], answer: 0, because: 'The [[ ... ]] test skips lines that are empty or start with #, and `< routers.txt` feeds the file to the while loop.' },
        { q: 'What does the find line at the end do?', options: ['Deletes backup folders in /srv/backups that were modified more than 30 days ago', 'Deletes every backup older than 30 minutes', 'Lists old backups without deleting them', 'Deletes /srv/backups itself'], answer: 0, because: '-mtime +30 matches items modified more than 30 days ago; -mindepth 1 -maxdepth 1 -type d limits it to the dated folders; -exec rm -rf {} + deletes them.' },
        { q: 'Why `chmod 700` on the backup folder?', options: ['Router configurations contain sensitive data, so only the owner may read the folder', 'To make the backups executable', 'So the web server can serve them', 'It is required by curl'], answer: 0, because: '700 gives the owner read, write and execute (enter) and nobody else anything.' },
      ],
      check: null,
      debrief: 'A careful script: strict mode, quoted variables, per-router failure handling and retention. The one thing to change is the credentials in environment variables on a shared jump host; a vault or a controller-based backup would be better.',
    },
    {
      id: 'au-hosting', ch: 'au-c4', topics: ['4.1', '4.2', '4.3', '1.4'], kind: 'interpret',
      title: 'Edge compute, cloud models and Agile delivery',
      ticket: { id: 'AUT-407', from: 'Elena Conti · Architecture & Delivery', priority: 'P3', symptom: 'Review our deployment RFP: where should the depot collector run, which cloud model fits our split workload, and how should the team deliver releases?' },
      story: 'Deploying an automation app is not only writing a Dockerfile: you also decide **where** the workload lives (edge, private cloud, public cloud, or hybrid) and **how** the engineering team iterates on features.',
      objective: 'Read `deployment-rfp.txt` and answer every question correctly.',
      learn: {
        concept: '**Edge computing** runs workloads close to where data originates (e.g. Cisco IOx / Docker app hosting directly on a Catalyst 9300 switch or IR router) to cut WAN bandwidth and latency. **Cloud models**: private (single organisation), public (multi-tenant provider), **hybrid** (combining private on-premises and public cloud). **Delivery methods**: **Waterfall** locks sequential phases upfront; **Agile** ships working increments in short iterations with frequent feedback; **Lean** focuses on eliminating waste and shortening flow.',
        example: '# Hybrid deployment:\n# - PII / customs ledger -> on-prem private cluster\n# - Burst telemetry analytics -> public cloud\n# - Barcode pre-filter -> edge container on depot switch (IOx)',
      },
      diagnose: {
        q: 'Why run a lightweight telemetry filter directly on a depot switch (Cisco IOx / edge compute) instead of streaming raw frames over the 4G WAN to headquarters?',
        options: ['Edge processing reduces latency and WAN backhaul by filtering or acting on data close to its source', 'Switches have unlimited disk space compared with cloud object storage', 'Edge containers do not need security patches', 'Edge computing replaces IP routing'],
        answer: 0,
        because: 'Processing near the source drops unnecessary WAN traffic and cuts round-trip latency—vital for depots on cellular or constrained links.',
      },
      hints: [
        'Hybrid combines on-premises/private infrastructure with public cloud services.',
        'Waterfall finishes requirements, design and coding sequentially before testing; Agile works in short feedback loops.',
        'Lean specifically targets waste (idle queues, unnecessary handoffs, over-production) across the delivery stream.',
      ],
      files: {
        'deployment-rfp.txt': `Halcyon Architecture & Delivery Notes

Workload placement:
- Depot scanner & camera pre-aggregation: runs in an app-hosting container directly on the MXP/BGY Catalyst 9300 switches (Cisco IOx) before sending compact JSON summaries.
- Core customs & PII records: stay inside Halcyon's private VMware cluster in Milan; burst route-optimisation jobs run on public cloud instances connected over VPN.

Software delivery cadence:
- Earlier NetOps projects spent 4 months writing specs before anyone ran code against a router (Waterfall), only to discover API mismatches during cutover.
- Today the team works in 2-week sprints demonstrating working scripts to NOC stakeholders (Agile) while trimming manual approval queues (Lean).
`,
      },
      open: 'deployment-rfp.txt',
      questions: [
        { q: 'Which cloud deployment model describes keeping customs/PII in Milan\'s private cluster while bursting analytics into a public cloud provider?', options: ['Hybrid cloud', 'Private cloud only', 'Public cloud only', 'Bare-metal single host'], answer: 0, because: 'Hybrid cloud links private (on-premises or dedicated) infrastructure with public cloud services so each workload sits where compliance or elasticity requires.' },
        { q: 'Why did switching from Waterfall to Agile help Halcyon\'s NetOps automation scripts?', options: ['Short iterations test against real APIs early and adapt to NOC feedback instead of discovering assumptions months later', 'Agile eliminates the need for version control or testing', 'Waterfall cannot produce Python code', 'Agile skips design and security reviews completely'], answer: 0, because: 'Agile trades long closed phases for frequent working increments and stakeholder feedback, catching API and operational surprises early.' },
        { q: 'Which practice specifically focuses on removing wasted steps, waiting queues and unnecessary handoffs from delivery?', options: ['Lean software development', 'Waterfall phase-gating', 'Bare-metal hosting', 'Monolithic architecture'], answer: 0, because: 'Lean optimises end-to-end flow by cutting waste (unneeded work, waiting and slow handoffs) so value reaches users faster.' },
        { q: 'What distinguishes running that depot collector in a container (Docker/IOx) vs a traditional virtual machine?', options: ['The container shares the host Linux kernel and starts quickly with low memory overhead, whereas a VM boots its own guest OS kernel', 'A container includes a separate hardware BIOS and full OS kernel', 'Containers can only run in a public cloud', 'VMs cannot run Python applications'], answer: 0, because: 'Containers virtualise at the OS process level on a shared kernel, making them compact enough for switch app-hosting like Cisco IOx.' },
      ],
      check: null,
      debrief: 'Architecture and process fit together: edge app hosting saves WAN bandwidth, hybrid cloud balances control and scale, and Agile + Lean keep automation aligned with operations.',
    },

    // ---------------- Chapter 5: Infrastructure and Automation ----------------
    {
      id: 'au-ansible', ch: 'au-c5', topics: ['5.6', '5.8', '5.5'], kind: 'interpret',
      title: 'Predict the playbook',
      ticket: { id: 'AUT-501', from: 'Marco · Network engineering', priority: 'P2', symptom: 'I am about to run site.yml against production. Before I press enter: which switches does it touch, and what happens if I run it twice?' },
      story: 'Ansible is agentless: from a control node it connects to each device (for IOS over SSH with the `network_cli` connection) and runs modules that compare the wanted state with the current one. The inventory is in `inventory.ini`, the playbook in `site.yml`. Ansible cannot run in a browser, so predict what it will do.',
      objective: 'Read `inventory.ini` and `site.yml` and answer every question correctly.',
      learn: {
        concept: 'Inventory: hosts in groups. Playbook: a list of plays; each play targets `hosts` and runs `tasks` in order on every host, using modules such as `cisco.ios.ios_config` (lines of config) and resource modules such as `cisco.ios.ios_vlans` (`state: merged`). `when` skips a task for hosts where the condition is false. `notify` queues a handler, which runs once at the end of the play, only if a notifying task reported a change. Modules are idempotent: a second run reports ok rather than changed when nothing needs changing.',
        example: '- name: Banner on all routers\n  hosts: routers\n  gather_facts: false\n  tasks:\n    - name: Login banner\n      cisco.ios.ios_banner:\n        banner: login\n        text: Authorised access only\n        state: present',
      },
      diagnose: {
        q: 'What does "agentless" mean for Ansible?',
        options: ['Nothing has to be installed on the managed devices; Ansible connects to them (SSH, NETCONF or an API) from the control node', 'Ansible works without any network connection', 'An agent on each switch pulls the playbook every 30 minutes', 'Ansible only manages servers, not network devices'],
        answer: 0,
        because: 'Ansible pushes from a control node over existing management protocols, unlike pull-based tools that need an agent on each managed node.',
      },
      hints: [
        'The play\'s `hosts:` line names a group from the inventory.',
        '`inventory_hostname` is the name in the inventory, so `startswith(\'bgy\')` is true for one host only.',
        'A handler runs when notified by a task that reported "changed".',
      ],
      files: {
        'inventory.ini': '[access]\nbgy-access-01 ansible_host=10.0.3.11\nfco-access-01 ansible_host=10.0.4.11\nfco-access-02 ansible_host=10.0.4.12\n\n[core]\nmxp-core-01 ansible_host=10.0.0.1\nmxp-core-02 ansible_host=10.0.0.2\n\n[all:vars]\nansible_network_os=cisco.ios.ios\nansible_connection=ansible.netcommon.network_cli\n',
        'site.yml': `- name: Baseline for access switches
  hosts: access
  gather_facts: false
  tasks:
    - name: Set the NTP servers
      cisco.ios.ios_config:
        lines:
          - ntp server 10.0.0.123 prefer
          - ntp server 10.0.0.124
      notify: Save configuration

    - name: Add the camera VLAN at BGY only
      cisco.ios.ios_vlans:
        config:
          - vlan_id: 40
            name: Cameras
        state: merged
      when: inventory_hostname.startswith('bgy')

  handlers:
    - name: Save configuration
      cisco.ios.ios_config:
        save_when: modified
`,
      },
      open: 'site.yml',
      questions: [
        { q: 'Which devices does "Set the NTP servers" run on?', options: ['bgy-access-01, fco-access-01 and fco-access-02', 'All five devices', 'Only bgy-access-01', 'mxp-core-01 and mxp-core-02'], answer: 0, because: 'The play targets the access group, which has three hosts. The core switches are in another group.' },
        { q: 'On how many devices does "Add the camera VLAN at BGY only" make changes on the first run?', options: ['One: the condition is false for the two FCO switches, so the task is skipped there', 'Three', 'Five', 'None: when only works with facts'], answer: 0, because: '`when` is evaluated per host; only bgy-access-01 has a name starting with bgy.' },
        { q: 'When does the "Save configuration" handler run?', options: ['Once per host at the end of the play, and only on hosts where the NTP task reported changed', 'Immediately after every task', 'Before the tasks start', 'Only if a task fails'], answer: 0, because: 'notify queues the handler; queued handlers run after all tasks in the play, once each, on the hosts that notified them.' },
        { q: 'Marco runs the playbook a second time right after the first. What should Ansible report for the NTP task?', options: ['ok (no change), because the lines are already in the configuration', 'changed on every host again', 'failed, because the servers already exist', 'skipped on every host'], answer: 0, because: 'ios_config compares the lines with the running config and only sends what is missing. Idempotent runs are why Ansible is safe to re-run.' },
      ],
      check: null,
      debrief: 'Three access switches, the VLAN only at BGY, the save only where something changed, and a second run that changes nothing. Terraform and Cisco NSO share the same declarative idea: describe the wanted state and let the tool work out the changes.',
    },
    {
      id: 'au-netconf', ch: 'au-c5', topics: ['5.10', '3.8', '1.2'], kind: 'code',
      title: 'Counting errors in a NETCONF reply',
      ticket: { id: 'AUT-502', from: 'NOC', priority: 'P2', symptom: 'Users at FCO complain about slow file transfers. edge-rtr2\'s interface counters came back as a NETCONF reply. Where are the errors?' },
      story: 'NETCONF (RFC 6241) runs over SSH (TCP port 830) and returns XML; this lab cannot open SSH connections, so the `<get>` reply was saved to `counters.xml`. It uses the ietf-interfaces model, where each interface has a `statistics` container with counters such as `in-errors`.',
      objective: 'Complete `errors.py`: parse `counters.xml` and print `NAME IN_ERRORS` for each interface with more than 0 `in-errors`, most errors first. Then print `Total input errors: N`.',
      learn: {
        concept: 'NETCONF operations include `<get>` (config and state), `<get-config>`, `<edit-config>` and `<commit>`; it supports datastores such as running and candidate and transactions with locks, which RESTCONF lacks. The XML follows the YANG model: here interface → statistics → in-errors. Counters are text in XML; convert with `int()`.',
        example: 'import xml.etree.ElementTree as ET\nNS = {"if": "urn:ietf:params:xml:ns:yang:ietf-interfaces"}\nroot = ET.parse("reply.xml").getroot()\nfor i in root.iterfind(".//if:interface", NS):\n    drops = int(i.findtext("if:statistics/if:out-discards", default="0", namespaces=NS))',
      },
      diagnose: {
        q: 'Which feature does NETCONF have that RESTCONF does not?',
        options: ['Multiple datastores such as candidate, with locking and an explicit commit of a whole set of changes', 'JSON encoding', 'Use of YANG models', 'HTTPS transport'],
        answer: 0,
        because: 'NETCONF supports a candidate datastore, locks and network-wide transactions. RESTCONF is stateless over HTTP, edits one resource per request and supports both JSON and XML.',
      },
      hints: [
        'Same namespace as before: `urn:ietf:params:xml:ns:yang:ietf-interfaces`.',
        'Path inside each interface: `if:statistics/if:in-errors`.',
        'Collect `(name, errors)` pairs, keep `errors > 0`, sort with `key=lambda x: x[1], reverse=True`.',
      ],
      files: {
        'errors.py': '"""Interfaces with input errors, from a NETCONF <get> reply."""\nimport xml.etree.ElementTree as ET\n\n# TODO: print "NAME IN_ERRORS" for interfaces with in-errors > 0, most first,\n# then "Total input errors: N".\n',
        'counters.xml': `<rpc-reply xmlns="urn:ietf:params:xml:ns:netconf:base:1.0" message-id="204">
  <data>
    <interfaces xmlns="urn:ietf:params:xml:ns:yang:ietf-interfaces">
      <interface>
        <name>GigabitEthernet1</name>
        <oper-status>up</oper-status>
        <statistics>
          <discontinuity-time>2026-11-02T03:14:00+00:00</discontinuity-time>
          <in-octets>918273645512</in-octets>
          <in-errors>0</in-errors>
          <out-errors>0</out-errors>
        </statistics>
      </interface>
      <interface>
        <name>GigabitEthernet2</name>
        <oper-status>up</oper-status>
        <statistics>
          <discontinuity-time>2026-11-02T03:14:00+00:00</discontinuity-time>
          <in-octets>51234098811</in-octets>
          <in-errors>18233</in-errors>
          <out-errors>0</out-errors>
        </statistics>
      </interface>
      <interface>
        <name>GigabitEthernet3</name>
        <oper-status>up</oper-status>
        <statistics>
          <discontinuity-time>2026-11-02T03:14:00+00:00</discontinuity-time>
          <in-octets>7712309</in-octets>
          <in-errors>12</in-errors>
          <out-errors>0</out-errors>
        </statistics>
      </interface>
      <interface>
        <name>GigabitEthernet4</name>
        <oper-status>up</oper-status>
        <statistics>
          <discontinuity-time>2026-11-02T03:14:00+00:00</discontinuity-time>
          <in-octets>3310012004</in-octets>
          <in-errors>941</in-errors>
          <out-errors>3</out-errors>
        </statistics>
      </interface>
    </interfaces>
  </data>
</rpc-reply>
`,
      },
      open: 'errors.py',
      check: 'au-netconf',
      debrief: 'GigabitEthernet2 has 18,233 input errors, far more than anything else: typical of a duplex mismatch or a bad cable on the FCO uplink. Model-driven telemetry can stream these same YANG counters continuously instead of polling.',
    },
    {
      id: 'au-diff', ch: 'au-c5', topics: ['5.12', '5.13'], kind: 'interpret',
      title: 'Review the ACL change',
      ticket: { id: 'AUT-503', from: 'Elena Conti · Security', priority: 'P2', symptom: 'Change CR-412 updates the management ACL. Please review it before tonight\'s window.' },
      story: 'The change is the difference between `acl_before.cfg` and `acl_after.cfg`. In the terminal run `diff -u acl_before.cfg acl_after.cfg` (or `git diff`-style reading): lines starting with `-` are removed, `+` are added, and a space means unchanged context.',
      objective: 'Run `diff -u acl_before.cfg acl_after.cfg` in the terminal, read the unified diff, and answer every question correctly.',
      learn: {
        concept: 'A unified diff has a header (`--- old`, `+++ new`) and hunks. A hunk header `@@ -12,7 +12,8 @@` means: this hunk covers 7 lines starting at line 12 of the old file and 8 lines starting at line 12 of the new file. Code review is reading these hunks critically: what changed, why, and what could break.',
        example: '@@ -1,4 +1,4 @@\n ip access-list extended WEB\n- 10 permit tcp any host 10.0.0.5 eq 80\n+ 10 permit tcp any host 10.0.0.5 eq 443\n 20 deny ip any any log',
      },
      diagnose: {
        q: 'In the hunk header `@@ -1,6 +1,7 @@`, what does `+1,7` mean?',
        options: ['In the new file, the hunk starts at line 1 and spans 7 lines', 'Seven lines were added', 'Line 1 was changed seven times', 'The new file has 7 lines in total'],
        answer: 0,
        because: 'The - part describes the old file and the + part the new file: start line, then number of lines in the hunk (context included).',
      },
      hints: [
        'Count only the lines that start with `-` or `+`, not the `---`/`+++` header lines.',
        'ACLs are evaluated top-down; the first match wins.',
        'Compare the SNMP line before and after carefully.',
      ],
      files: {
        'acl_before.cfg': 'ip access-list extended MGMT-IN\n 10 permit tcp 10.0.10.0 0.0.0.255 any eq 22\n 20 permit tcp 10.0.10.0 0.0.0.255 any eq 443\n 30 permit udp host 10.0.0.50 any eq 161\n 40 deny ip any any log\n!\nip access-list extended SCANNERS-IN\n 10 permit udp 10.11.20.0 0.0.0.255 host 10.0.0.53 eq 53\n 20 permit tcp 10.11.20.0 0.0.0.255 host 10.20.1.15 eq 443\n 30 deny ip any any\n',
        'acl_after.cfg': 'ip access-list extended MGMT-IN\n 10 permit tcp 10.0.10.0 0.0.0.255 any eq 22\n 20 permit tcp 10.0.10.0 0.0.0.255 any eq 443\n 30 permit udp host 10.0.0.51 any eq 161\n 35 permit ip any any\n 40 deny ip any any log\n!\nip access-list extended SCANNERS-IN\n 10 permit udp 10.11.20.0 0.0.0.255 host 10.0.0.53 eq 53\n 20 permit tcp 10.11.20.0 0.0.0.255 host 10.20.1.15 eq 443\n 30 deny ip any any\n',
      },
      open: 'acl_after.cfg',
      questions: [
        { q: 'How many lines does the change remove and add?', options: ['1 removed, 2 added', '0 removed, 1 added', '2 removed, 2 added', '1 removed, 1 added'], answer: 0, because: 'The old SNMP line (- 30 ... 10.0.0.50) is replaced by a new one (+ 30 ... 10.0.0.51), and line 35 is new.' },
        { q: 'Which change should the reviewer block?', options: ['35 permit ip any any: it matches everything before the deny, so MGMT-IN would allow all traffic', 'The SNMP host change from 10.0.0.50 to 10.0.0.51', 'Nothing: the diff only adds lines', 'The SCANNERS-IN list'], answer: 0, because: 'ACL entries are checked in order and the first match wins. A permit any any above the deny turns the whole list into allow-all.' },
        { q: 'What does the SNMP change do on its own?', options: ['Polling is now allowed from 10.0.0.51 instead of 10.0.0.50; the old poller will be blocked by the deny', 'Both pollers are allowed', 'SNMP is disabled', 'It changes the SNMP port to 51'], answer: 0, because: 'The line was replaced, not duplicated, so only the new host matches entry 30. If the old poller still runs, it will start failing, which the change notes should mention.' },
        { q: 'The diff shows the line `ip access-list extended SCANNERS-IN` but none of its entries. Why?', options: ['That line is one of the 3 unchanged context lines after the change; the entries are unchanged and further away, so they are left out', 'diff hides access-list entries', 'The SCANNERS-IN entries were deleted', 'diff -u only shows the first line of each ACL'], answer: 0, because: 'Unified diffs show 3 lines of unchanged context before and after each change by default; unchanged lines further away are left out.' },
      ],
      check: null,
      debrief: 'Approve the SNMP move (with a note about the old poller), block entry 35. Reviewing diffs instead of whole files is how both code and configuration changes are checked in a merge request.',
    },
    {
      id: 'au-drift', ch: 'au-c5', topics: ['5.5', '5.1', '5.2'], kind: 'code',
      title: 'Infrastructure as code: fix the drift',
      ticket: { id: 'AUT-504', from: 'Priya Nair · CTO', priority: 'P2', symptom: 'intended.yaml in Git says what edge-rtr1\'s interfaces should look like. The router has drifted. Make it match, and make the job safe to run every hour.' },
      story: 'Infrastructure as code: the wanted state lives in version control (`intended.yaml`), and automation makes the devices match it. Reading the current state first and changing only what differs (reconciliation) is what makes the job idempotent. edge-rtr1 is reached over RESTCONF.',
      objective: 'Complete `reconcile.py`: GET the interfaces, compare `description` and `enabled` of each interface in `intended.yaml`, PATCH only the interfaces that differ (only the leaves that differ), and print `fixed NAME: FIELD, FIELD` or `in sync NAME` for each, in the file\'s order. A second run must PATCH nothing.',
      learn: {
        concept: 'Declarative automation describes the end state; the tool computes the changes. Controller-level tools (Catalyst Center, Meraki, NSO) hold the intent for many devices; device-level APIs (RESTCONF, NETCONF) change one device. Either way, a reconciliation loop is: read actual, diff against intended, apply the difference, verify.',
        example: 'actual = {i["name"]: i for i in get_interfaces()}\nfor name, want in intended.items():\n    have = actual[name]\n    delta = {k: v for k, v in want.items() if have.get(k) != v}\n    if delta:\n        patch_interface(name, delta)',
      },
      diagnose: {
        q: 'Why PATCH only the changed leaves instead of PUT-ting every interface from the YAML each hour?',
        options: ['Fewer and smaller changes, no needless writes to devices, and a clear record of what actually drifted', 'PUT is not supported by RESTCONF', 'PATCH is the only method that works with YAML', 'There is no difference'], answer: 0,
        because: 'Re-writing everything hides real drift in noise and risks replacing data the YAML does not describe. A minimal diff is safer and auditable.',
      },
      hints: [
        'Load the YAML (`yaml.safe_load`) and the interfaces (`r.json()["ietf-interfaces:interfaces"]["interface"]`), then index the latter by name.',
        'For each interface, `delta = {k: v for k, v in want.items() if have.get(k) != v}`.',
        'PATCH `{"ietf-interfaces:interface": delta}` to `.../interface=NAME` and print the sorted delta keys joined by ", ".',
      ],
      files: {
        'reconcile.py': '"""Make edge-rtr1\'s interfaces match intended.yaml."""\nimport os\n\nimport requests\nimport yaml\n\nBASE = "https://edge-rtr1.halcyon-freight.example/restconf/data"\nAUTH = (os.environ["RESTCONF_USERNAME"], os.environ["RESTCONF_PASSWORD"])\nJSON = "application/yang-data+json"\nHEADERS = {"Accept": JSON, "Content-Type": JSON}\n\n# TODO: read intended.yaml, GET ietf-interfaces:interfaces, PATCH only the differing\n# leaves of each interface, and print "fixed NAME: FIELD, FIELD" or "in sync NAME".\n',
        'intended.yaml': '# Wanted state of edge-rtr1. Change it with a merge request.\ninterfaces:\n  GigabitEthernet1:\n    description: WAN to Fastweb (circuit FW-88213)\n    enabled: true\n  GigabitEthernet2:\n    description: Uplink to mxp-core-01\n    enabled: true\n  GigabitEthernet3:\n    description: Spare - do not use\n    enabled: false\n  Loopback0:\n    description: Router ID\n    enabled: true\n',
      },
      env: ['RESTCONF_USERNAME', 'RESTCONF_PASSWORD'],
      open: 'reconcile.py',
      check: 'au-drift',
      debrief: 'Two interfaces drifted and were fixed with two small PATCHes; the second run changed nothing. Run hourly from CI, this is the core of network infrastructure as code.',
    },
    {
      id: 'au-terraform', ch: 'au-c5', topics: ['5.6', '5.5'], kind: 'interpret',
      title: 'Read the Terraform plan',
      ticket: { id: 'AUT-505', from: 'Marco · Network engineering', priority: 'P2', symptom: 'terraform plan for the inventory workspace says "1 to destroy". I only changed a subnet. Should I apply?' },
      story: 'Halcyon manages its site inventory with Terraform and an internal provider (`halcyon`). `terraform plan` compares the configuration with the state file and the real objects, and shows what `apply` would do. The saved output is in `plan.txt`.',
      objective: 'Read `plan.txt` and answer every question correctly.',
      learn: {
        concept: 'Terraform is declarative: `.tf` files describe resources; the state (`terraform.tfstate`) maps them to real objects; `plan` shows the difference with symbols `+` create, `~` update in place, `-` destroy and `-/+` destroy and re-create (replace). Some attribute changes cannot be made in place and force replacement. `(known after apply)` marks values the provider only learns when it creates the object.',
        example: '$ terraform init     # download providers\n$ terraform plan     # show the changes\n$ terraform apply    # make them (asks for confirmation)\n\nPlan: 1 to add, 0 to change, 0 to destroy.',
      },
      diagnose: {
        q: 'What does Terraform compare to build a plan?',
        options: ['The configuration you wrote with the recorded state, refreshed from the real infrastructure', 'Only the two most recent Git commits', 'The configuration with the provider\'s documentation', 'Nothing: plan just lists the resources in the files'],
        answer: 0,
        because: 'Plan reconciles desired configuration against known state (refreshed from the provider\'s API) and proposes the actions needed to make reality match the code.',
      },
      hints: [
        'Look at the symbol in front of each resource: +, ~ or -/+.',
        'A replacement counts once in "to add" and once in "to destroy".',
        'Read the comment after the changed subnet line.',
      ],
      files: {
        'plan.txt': `halcyon_site.mxp: Refreshing state... [id=MXP]
halcyon_site.vce: Refreshing state... [id=VCE]
halcyon_vlan.bgy_40: Refreshing state... [id=bgy-40]

Terraform used the selected providers to generate the following execution
plan. Resource actions are indicated with the following symbols:
  + create
  ~ update in-place
-/+ destroy and then create replacement

Terraform will perform the following actions:

  # halcyon_site.trn will be created
  + resource "halcyon_site" "trn" {
      + city    = "Turin"
      + code    = "TRN"
      + country = "IT"
      + id      = (known after apply)
      + name    = "TRN Crossdock"
      + status  = "planned"
    }

  # halcyon_site.vce will be updated in-place
  ~ resource "halcyon_site" "vce" {
        id      = "VCE"
        name    = "VCE Yard"
      ~ status  = "planned" -> "active"
        # (2 unchanged attributes hidden)
    }

  # halcyon_vlan.bgy_40 must be replaced
-/+ resource "halcyon_vlan" "bgy_40" {
      ~ id      = "bgy-40" -> (known after apply)
        name    = "Cameras"
      ~ subnet  = "10.13.40.0/25" -> "10.13.40.0/24" # forces replacement
        # (2 unchanged attributes hidden)
    }

Plan: 2 to add, 1 to change, 1 to destroy.
`,
      },
      open: 'plan.txt',
      questions: [
        { q: 'What will apply do to halcyon_vlan.bgy_40?', options: ['Destroy the VLAN and create a new one with the /24 subnet, because changing the subnet forces replacement', 'Change the subnet in place without interruption', 'Nothing: it is only refreshed', 'Delete it permanently'], answer: 0, because: '-/+ and "forces replacement" mean the provider cannot update that attribute in place. Expect a short outage for anything using the VLAN.' },
        { q: 'Why does the plan say "2 to add" when only TRN is new?', options: ['The replacement of bgy_40 counts as one add (and one destroy) in addition to the new TRN site', 'Terraform counts the state file as a resource', 'It is a display bug', 'VCE is also re-created'], answer: 0, because: 'A replacement is a destroy plus a create, so it appears in both counts.' },
        { q: 'What does `id = (known after apply)` on the new TRN site mean?', options: ['The provider assigns the id when it creates the object, so Terraform cannot know it yet', 'The id is secret', 'Terraform failed to read the id', 'The site will have no id'], answer: 0, because: 'Computed attributes are filled in by the provider during apply and then saved to state.' },
        { q: 'Where does Terraform record which real objects it manages?', options: ['In the state, by default the terraform.tfstate file (often kept in a shared remote backend)', 'In the provider\'s cloud only', 'In the .tf files', 'In plan.txt'], answer: 0, because: 'State maps resource addresses such as halcyon_site.vce to real ids. Teams store it remotely with locking so two people cannot apply at once.' },
      ],
      check: null,
      debrief: 'Apply only in the change window: the camera VLAN will be destroyed and re-created. Ansible (procedural tasks, idempotent modules), Terraform (declarative resources with state) and NSO (a transactional service model over device YANG) all appear on the exam; know what each is good at.',
    },
    {
      id: 'au-sequence', ch: 'au-c5', topics: ['5.14', '2.2', '2.8'], kind: 'interpret',
      title: 'Follow the sequence diagram',
      ticket: { id: 'AUT-506', from: 'Priya Nair · CTO', priority: 'P3', symptom: 'Explain the ChatOps bot design to me using the diagram the architects drew.' },
      story: '`chatops-sequence.txt` is a sequence diagram: each column is a system, time runs down the page, and each arrow is one API call or response, numbered in order. The bot receives a Meraki alert, looks the switch up in Catalyst Center, and posts to Webex.',
      objective: 'Read `chatops-sequence.txt` and answer every question correctly.',
      learn: {
        concept: 'Sequence diagrams show who calls whom, in what order, and what comes back. Look for the trigger (often a webhook), authentication steps, the data each call needs from an earlier response, and where the flow is synchronous (wait for an answer) or asynchronous (acknowledge now, work later).',
        example: 'Client          API\n  | 1 GET /x     |\n  |------------->|\n  | 2 200 {...}  |\n  |<-------------|',
      },
      diagnose: {
        q: 'In a sequence diagram, what does the vertical direction show?',
        options: ['Time: messages lower on the page happen later', 'Network distance between systems', 'The size of each message', 'Priority: the most important call is at the top'],
        answer: 0,
        because: 'Lifelines run down the page; arrows are ordered top to bottom (and usually numbered) in the order they happen.',
      },
      hints: [
        'The trigger is the first arrow, and it comes from outside the bot.',
        'Step 5 needs something returned by step 4.',
        'If authentication fails, every call that needs the token cannot happen.',
      ],
      files: {
        'chatops-sequence.txt': `ChatOps bot: a Meraki switch goes offline

 Meraki cloud         NetOps bot            Catalyst Center          Webex
      |                    |                       |                    |
      | 1 POST /hooks/meraki (alert JSON, signed)  |                    |
      |------------------->|                       |                    |
      | 2 200 OK           |                       |                    |
      |<-------------------|                       |                    |
      |                    | 3 POST /dna/system/api/v1/auth/token (Basic)
      |                    |---------------------->|                    |
      |                    | 4 200 {"Token": "..."}|                    |
      |                    |<----------------------|                    |
      |                    | 5 GET /dna/intent/api/v1/network-device?hostname=fco-access-01
      |                    |   X-Auth-Token: <token from 4>             |
      |                    |---------------------->|                    |
      |                    | 6 200 {"response": [...]}                  |
      |                    |<----------------------|                    |
      |                    | 7 POST /v1/messages (Bearer bot token)     |
      |                    |------------------------------------------->|
      |                    | 8 200 {"id": "..."}   |                    |
      |                    |<-------------------------------------------|
`,
      },
      open: 'chatops-sequence.txt',
      questions: [
        { q: 'Which message is the webhook?', options: ['1: Meraki cloud calls the bot\'s URL when the alert fires', '3: the bot asks for a token', '5: the bot queries Catalyst Center', '7: the bot posts to Webex'], answer: 0, because: 'A webhook is the provider making an HTTP request to your endpoint because an event happened.' },
        { q: 'Why does the bot answer 200 OK (step 2) before doing the rest of the work?', options: ['Webhook senders expect a quick 2xx and may retry or record a failure if the receiver is slow; the bot acknowledges, then works asynchronously', 'Because Catalyst Center requires it', 'Because Meraki waits for the Webex message', 'It is a mistake: 200 should come after step 8'], answer: 0, because: 'Acknowledging fast and processing afterwards keeps the sender happy and decouples the slow downstream calls.' },
        { q: 'What does step 5 need from an earlier step?', options: ['The token returned in step 4, sent as X-Auth-Token', 'The Webex message id from step 8', 'The Meraki API key', 'Nothing'], answer: 0, because: 'Catalyst Center\'s Intent API calls are authorised by the token obtained in the authentication call.' },
        { q: 'Step 4 returns 401 instead of 200. Which steps cannot happen?', options: ['5, 6, 7 and 8 (unless the bot still posts an error to Webex without device details)', 'Only step 8', 'Steps 1 and 2', 'None: the bot retries step 3 forever'], answer: 0, because: 'Without a token there is no device lookup. A robust bot would still report the failure, with a bounded number of retries.' },
      ],
      check: null,
      debrief: 'Trigger, acknowledge, authenticate, look up, notify. Reading flows like this is how you spot missing error handling before writing code.',
    },
    {
      id: 'au-telemetry', ch: 'au-c5', topics: ['5.3', '5.1', '5.10', '5.11'], kind: 'interpret',
      title: 'Validate in CML and stream telemetry',
      ticket: { id: 'AUT-507', from: 'Marco · Network engineering', priority: 'P3', symptom: 'NOC wants sub-minute interface counters without killing router CPUs with SNMP polling, and wants every BGP change tested in simulation first.' },
      story: 'Modern NetDevOps pairs **Cisco Modeling Labs (CML)** and **pyATS** for pre-production topology testing with **model-driven telemetry** (gRPC/gNMI) streaming YANG `config false` operational state instead of periodic CLI or SNMP polling.',
      objective: 'Read `cml-validation.txt` and answer every question correctly.',
      learn: {
        concept: '**Cisco Modeling Labs (CML)** runs virtual IOS XE, NX-OS and ASA nodes to simulate multi-router topologies before production changes. **pyATS / Genie** parses device state into structured Python data and compares before/after snapshots in CI. **Model-driven telemetry** pushes YANG-modelled operational data (`config false` nodes) on a cadence or on-change via gRPC/gNMI instead of heavy SNMP polling loops.',
        example: '# Telemetry subscription (gNMI / MDT):\n#   xpath: /ietf-interfaces:interfaces/interface/statistics\n#   sample-interval: 10000 ms (dial-out gRPC push to collector)',
      },
      diagnose: {
        q: 'Why does a switch or router handle model-driven telemetry at 10-second intervals better than SNMP `snmpwalk` or CLI screen-scraping every 10 seconds?',
        options: ['The device streams structured YANG operational data directly on a schedule or on-change without spawning SSH logins or repeatedly parsing text/MIB trees', 'Telemetry disables TCP congestion control', 'SNMP is encrypted only on UDP 22', 'Screen-scraping uses gRPC underneath'],
        answer: 0,
        because: 'Model-driven telemetry avoids SSH session churn and unstructured CLI text parsing, streaming typed YANG counters efficiently over persistent gRPC/gNMI sessions.',
      },
      hints: [
        'Look at the two pre-change steps in `cml-validation.txt`: topology simulation vs structured state assertion.',
        'In YANG, `ro` (`config false`) identifies operational counters you can read or subscribe to, not configure.',
        'Dial-out telemetry means the router initiates a connection to the collector; dial-in means the collector subscribes to the router.',
      ],
      files: {
        'cml-validation.txt': `NetDevOps Pre-Change & Telemetry Standard

1. Pre-flight lab (CI stage: validate)
   - Spin up 4-node topology in Cisco Modeling Labs (CML): C8000v + Cat9000v images via CML REST API.
   - Run pyATS "learn bgp interface" baseline -> push RESTCONF delta -> run pyATS diff test suite.
   - Tear down virtual lab automatically if all pyATS assertions pass.

2. Production telemetry subscription (YANG tree excerpt)
   module: ietf-interfaces
     +--rw interfaces
        +--rw interface* [name]
           +--rw name          string
           +--rw enabled?      boolean
           +--ro oper-status   enumeration   <-- config false (operational state)
           +--ro statistics
              +--ro in-errors?   yang:counter64
`,
      },
      open: 'cml-validation.txt',
      questions: [
        { q: 'What role does Cisco Modeling Labs (CML) play in that CI pipeline?', options: ['It boots virtual IOS XE/NX-OS network topologies so configs and automation are validated before production', 'It replaces Git as the source of truth', 'It deploys containers to Meraki APs', 'It acts as an external DNS resolver'], answer: 0, because: 'CML provides virtual Cisco images and an API so CI pipelines can verify routing and config changes on a realistic simulated topology.' },
        { q: 'What is `pyATS` (with Genie) doing after the config is applied in the virtual lab?', options: ['Capturing structured device operational state and running automated pass/fail assertions comparing before and after', 'Compiling YANG modules into Docker images', 'Acting as a Webex bot listener', 'Signing RESTCONF TLS certificates'], answer: 0, because: 'pyATS + Genie turns CLI/NETCONF outputs into Python objects and diffs state automatically to catch missing peers or downed links.' },
        { q: 'In the YANG tree, what do `+--rw` and `+--ro` mean on `enabled` versus `oper-status`?', options: ['enabled is read-write configuration (config true); oper-status is read-only operational state (config false)', 'Both can be modified over RESTCONF PATCH', 'ro means route-only; rw means restart-required', 'enabled is a telemetry-only counter'], answer: 0, because: 'In `pyang -f tree`, `rw` marks writable config leaves while `ro` (`config false`) marks runtime state reported by the device or telemetry.' },
        { q: 'Which direction does a **dial-out** model-driven telemetry session open its connection?', options: ['From the network device outward to the telemetry collector', 'From the collector polling each switch via SSH every 10 seconds', 'From Catalyst Center to Webex over webhooks', 'Over UDP 161 from an NMS poller'], answer: 0, because: 'With dial-out MDT, routers initiate the transport session to the configured collector; with dial-in (such as gNMI Subscribe), the collector dials the device.' },
      ],
      check: null,
      debrief: 'Simulate the topology in CML, assert the operational state with pyATS, and stream `+--ro` counters continuously via model-driven telemetry. You test changes like software before packets touch production.',
    },
    {
      id: 'au-concurrent', ch: 'au-c5', topics: ['5.7', '3.1', '2.3', '6.9'], kind: 'code',
      title: 'Tame chatty API loops with sessions and batching',
      ticket: { id: 'AUT-508', from: 'NOC', priority: 'P2', symptom: 'inventory_report.py takes 125 HTTP round trips sequentially just to count models across our 12 Meraki networks. Clean it up into a reusable client class and answer the concurrency questions.' },
      story: 'Making N separate per-device or per-network `requests.get()` calls in a loop adds N network round-trip latencies and exhausts rate limits. The first fix is **batching / bulk endpoints** plus reusing one `requests.Session()` inside a small client wrapper (the same idea behind vendor SDKs); the second is knowing when **parallel execution** helps versus when it trips rate limits.',
      objective: 'Rewrite `fast_inventory.py`: build a tiny `MerakiClient` wrapper backed by `requests.Session()` (setting the `Bearer` header once), fetch all devices for organization `804137` using the org-wide `GET /organizations/804137/devices` endpoint with `perPage=50` (following `Link` headers instead of querying each network/device one by one!), and print `MODEL COUNT` sorted by model name (3 HTTP calls total instead of 13+!). Also answer the API execution strategy questions.',
      learn: {
        concept: '**Sequential** API loops wait for one round trip before starting the next (`N * RTT`). **Parallel** execution (`concurrent.futures.ThreadPoolExecutor` or `asyncio`) overlaps waits across workers, cutting wall-clock time on independent requests—but still obeys the server\'s rate limit (e.g. Meraki\'s 10 req/s cap). Best of all: call a **bulk/collection endpoint** with a persistent `requests.Session()` so TCP/TLS and headers are reused across few requests.',
        example: 'class MerakiClient:\n    def __init__(self, key):\n        self.s = requests.Session()\n        self.s.headers["Authorization"] = f"Bearer {key}"\n\n    def get_all(self, url, params=None):\n        rows = []\n        while url:\n            r = self.s.get(url, params=params, timeout=10)\n            r.raise_for_status()\n            rows += r.json()\n            url, params = r.links.get("next", {}).get("url"), None\n        return rows',
      },
      diagnose: {
        q: 'Why does reusing a single `requests.Session()` improve a multi-request automation script over calling `requests.get()` in a loop?',
        options: ['Session reuses the underlying TCP/TLS connection and stores shared headers across requests', 'Session automatically runs every request on a separate CPU thread', 'Session disables rate limiting on Meraki', 'requests.get() ignores HTTP status codes'],
        answer: 0,
        because: 'Plain `requests.get()` opens and tears down a connection (TCP + TLS handshake) each call; `Session()` pools connections and applies default headers once.',
      },
      hints: [
        'Use `self.session = requests.Session()` inside `MerakiClient.__init__` and use it for every `GET`.',
        'Call `GET /organizations/804137/devices` with `perPage=50` and follow `r.links.get("next", {}).get("url")` — NOT per-network `/networks/{id}/devices` calls.',
        'Count with `collections.Counter(d["model"] for d in devices)` and print `f"{model} {count}"` sorted by model name.',
      ],
      files: {
        'fast_inventory.py': '"""Replace chatty sequential per-network calls with a Session-based org query."""\nfrom collections import Counter\nimport os\n\nimport requests\n\nBASE = "https://api.meraki.com/api/v1"\n\n# Slow starter: fetches org networks, then fetches /networks/{id}/devices one by one!\nclass MerakiClient:\n    def __init__(self, api_key: str):\n        self.api_key = api_key\n        # TODO: create self.session = requests.Session() with Bearer header\n\n    def org_devices(self, org_id: str) -> list[dict]:\n        # TODO: use GET /organizations/{org_id}/devices with perPage=50 and Link paging\n        headers = {"Authorization": f"Bearer {self.api_key}"}\n        nets = requests.get(f"{BASE}/organizations/{org_id}/networks", headers=headers).json()\n        devices = []\n        for net in nets:\n            devices += requests.get(f"{BASE}/networks/{net[\'id\']}/devices", headers=headers).json()\n        return devices\n\n\nif __name__ == "__main__":\n    client = MerakiClient(os.environ["MERAKI_DASHBOARD_API_KEY"])\n    counts = Counter(d["model"] for d in client.org_devices("804137"))\n    for model, n in sorted(counts.items()):\n        print(f"{model} {n}")\n',
      },
      env: MERAKI,
      open: 'fast_inventory.py',
      questions: [
        { q: 'You must call 40 independent RESTCONF routers that have 150 ms round-trip latency and no shared rate limit. Which execution strategy finishes soonest?', options: ['Bounded parallel requests (for example a thread pool or async tasks) overlapping the network waits', 'Pure sequential calls with an extra 1-second sleep after each', 'Using HTTP GET inside a shell loop without timeouts', 'Dropping Session reuse so each call uses a fresh TCP port'], answer: 0, because: 'Independent I/O waits overlap in parallel execution, cutting total wait from `40 * 150ms` (~6s) to a fraction of a second.' },
        { q: 'Why must parallel API workers against a cloud controller like Meraki use a **bounded** pool (and respect 429 Retry-After)?', options: ['Firing hundreds of concurrent requests at once exhausts the shared per-organization rate limit and causes cascading 429 failures', 'Python lists cannot store responses from more than 5 threads', 'TLS breaks above 4 parallel connections', 'Meraki returns 404 when two requests run in the same second'], answer: 0, because: 'Parallel calls burst fast through rate limits; bounding concurrency (plus 429 backoff) balances throughput and stability.' },
      ],
      check: 'au-concurrent',
      debrief: 'From 13 sequential requests down to 3 paged calls sharing one `requests.Session()` inside `MerakiClient`. Reduce call count first, reuse connections second, and use bounded parallelism with rate-limit backoff when independent device calls remain.',
    },
    {
      id: 'au-jinja', ch: 'au-c5', topics: ['5.5', '5.8', '1.2'], kind: 'code',
      title: 'Render device configs with Jinja2',
      ticket: { id: 'AUT-509', from: 'Marco · Network engineering', priority: 'P2', symptom: 'Hand-editing router configs from spreadsheets always leaves a typo. Render each router configuration from sites.yaml using templates/router.j2.' },
      story: 'Tools such as Ansible and Nornir rely on **Jinja2** templates to combine a reusable text skeleton with structured YAML variables (`host_vars` / `group_vars`). In Jinja2, `{{ expr }}` prints a value, `{% ... %}` runs control statements (`for`, `if`), `{# ... #}` is a comment, and `|` applies filters such as `upper`.',
      objective: 'Fix `templates/router.j2` and complete `render_configs.py`: read `sites.yaml` with `yaml.safe_load()`, configure `jinja2.Environment(loader=FileSystemLoader("templates"), trim_blocks=True, lstrip_blocks=True)`, render `router.j2` for every router into `out/<hostname>.cfg`, and print `rendered <hostname>` in file order. In `templates/router.j2`: loop over `ntp_servers`, render the interface `ip address` and either `shutdown` (if `uplink.shutdown` is true) or `no shutdown` (otherwise), and render each VLAN block (`vlan ID` and ` name NAME|upper`).',
      learn: {
        concept: 'Jinja2 turns structured YAML/JSON data into consistent CLI configurations cleanly: `{{ var }}` substitutes variables, `{% for item in list %}...{% endfor %}` repeats stanzas, `{% if cond %}...{% else %}...{% endif %}` toggles blocks, and filters (`{{ name | upper }}`) format values. Setting `trim_blocks=True` and `lstrip_blocks=True` on `Environment` strips stray blank lines left by `{% ... %}` tags.',
        example: 'from jinja2 import Environment, FileSystemLoader\n\nenv = Environment(loader=FileSystemLoader("templates"), trim_blocks=True, lstrip_blocks=True)\ntpl = env.get_template("router.j2")\ncfg = tpl.render(hostname="mxp-rtr-01", ntp_servers=["10.0.0.123"])',
      },
      diagnose: {
        q: 'In a Jinja2 template (used directly in Python or inside an Ansible `template` task), what do `{{ }}` versus `{% %}` mean?',
        options: ['{{ }} evaluates an expression and outputs its value; {% %} runs control flow such as for-loops and if-statements', '{{ }} runs Python statements; {% %} outputs JSON comments', 'Both render literal curly braces to Cisco IOS CLI', '{% %} only works on integer variables'],
        answer: 0,
        because: 'Double braces `{{ ... }}` output expressions; `{% ... %}` encloses statements like `{% for %}` and `{% if %}`; `{# ... #}` writes comments.',
      },
      hints: [
        'In `render_configs.py`: `os.makedirs("out", exist_ok=True)`, load `sites.yaml`, load `"router.j2"` once, and write `out/{r["hostname"]}.cfg`.',
        'In `templates/router.j2`: wrap `{% if uplink.shutdown %}` / ` shutdown` / `{% else %}` / ` no shutdown` / `{% endif %}` inside the interface stanza.',
        'For VLANs, use `{% for v in vlans %}` followed by `vlan {{ v.id }}` and ` name {{ v.name | upper }}`.',
      ],
      files: {
        'render_configs.py': '"""Render per-router CLI configs from sites.yaml using Jinja2."""\nimport os\n\nfrom jinja2 import Environment, FileSystemLoader\nimport yaml\n\n# TODO: load sites.yaml with yaml.safe_load(), set up Jinja2 FileSystemLoader("templates")\n# with trim_blocks=True and lstrip_blocks=True, render router.j2 for each entry in routers,\n# write out/<hostname>.cfg, and print "rendered <hostname>".\n',
        'templates/router.j2': 'hostname {{ hostname }}\n!\n{% for srv in ntp_servers %}\nntp server {{ srv }}\n{% endfor %}\n!\ninterface Loopback0\n ip address {{ loopback }} 255.255.255.255\n!\ninterface {{ uplink.name }}\n description {{ uplink.desc }}\n ip address {{ uplink.ip }} {{ uplink.mask }}\n {# TODO: render "shutdown" if uplink.shutdown else "no shutdown" #}\n!\n{# TODO: loop over vlans and render "vlan ID" then " name NAME" (uppercase with | upper) #}\nend\n',
        'sites.yaml': 'routers:\n  - hostname: mxp-rtr-01\n    loopback: 10.255.0.11\n    ntp_servers: [10.0.0.123, 10.0.0.124]\n    uplink:\n      name: GigabitEthernet0/0/1\n      desc: WAN to Milan Core\n      ip: 10.0.255.1\n      mask: 255.255.255.252\n      shutdown: false\n    vlans:\n      - {id: 10, name: Corp}\n      - {id: 20, name: Scanners}\n  - hostname: bgy-rtr-01\n    loopback: 10.255.0.13\n    ntp_servers: [10.0.0.123, 10.0.0.124]\n    uplink:\n      name: GigabitEthernet0/0/1\n      desc: WAN to Bergamo Depot\n      ip: 10.0.255.5\n      mask: 255.255.255.252\n      shutdown: false\n    vlans:\n      - {id: 10, name: Corp}\n      - {id: 40, name: Cameras}\n  - hostname: trn-rtr-01\n    loopback: 10.255.0.15\n    ntp_servers: [10.0.0.123]\n    uplink:\n      name: GigabitEthernet0/0/1\n      desc: Staging WAN\n      ip: 10.0.255.9\n      mask: 255.255.255.252\n      shutdown: true\n    vlans:\n      - {id: 10, name: Corp}\n',
      },
      open: 'templates/router.j2',
      check: 'au-jinja',
      debrief: 'Three clean router configs generated in `out/` from one template and one YAML file—and the checker re-ran your code against a brand-new router definition to confirm zero hardcoding. Ansible `template` tasks work on the exact same Jinja2 engine.',
    },

    // ---------------- Chapter 6: Network Fundamentals ----------------
    {
      id: 'au-subnets', ch: 'au-c6', topics: ['6.2', '6.3'], kind: 'code',
      title: 'Check the new sites\' address plan',
      ticket: { id: 'AUT-601', from: 'Marco · Network engineering', priority: 'P2', symptom: 'Before we order circuits for six new sites, check plan.yaml. Last time a gateway was outside its own subnet.' },
      story: 'Each new site gets one subnet and a default gateway address in `plan.yaml`. A gateway must be a usable host address inside its subnet (not the network or broadcast address), and no two sites may overlap. Python\'s `ipaddress` module does the binary maths for you.',
      objective: 'Complete `check_plan.py`: for each site in file order, print one line per problem, in this order of checks: `SITE: gateway G is outside S`, `SITE: gateway G is the network address of S`, `SITE: gateway G is the broadcast address of S`, and `SITE: S overlaps OTHER T` (against each earlier site). Finish with `N problems found`.',
      learn: {
        concept: '`ipaddress.ip_network("10.15.0.0/22")` gives `.network_address`, `.broadcast_address`, `.num_addresses` and `.overlaps(other)`; `ip_address(g) in net` tests membership. A /22 covers four /24s (10.15.0.0–10.15.3.255). The gateway (default router) is where hosts send traffic for other subnets.',
        example: 'import ipaddress\nnet = ipaddress.ip_network("10.20.0.0/23")\ngw = ipaddress.ip_address("10.20.1.254")\nprint(gw in net, net.broadcast_address)   # True 10.20.1.255\nprint(net.overlaps(ipaddress.ip_network("10.20.1.0/24")))  # True',
      },
      diagnose: {
        q: 'Which addresses are in 10.15.0.0/22?',
        options: ['10.15.0.0 to 10.15.3.255', '10.15.0.0 to 10.15.0.255', '10.15.0.0 to 10.15.22.255', '10.15.0.0 to 10.15.7.255'],
        answer: 0,
        because: 'A /22 leaves 10 host bits: 1024 addresses, four /24 blocks starting at 10.15.0.0.',
      },
      hints: [
        'Load the sites with `yaml.safe_load(f)["sites"]` (a dict keeps the file order).',
        'Keep a list of `(site, network)` already seen to test overlaps against earlier sites.',
        'Count every printed problem and print the total at the end.',
      ],
      files: {
        'check_plan.py': '"""Validate the address plan for new sites."""\nimport ipaddress\n\nimport yaml\n\n# TODO: print each problem (outside / network / broadcast / overlap) and "N problems found".\n',
        'plan.yaml': 'sites:\n  TRN: {subnet: 10.15.0.0/22, gateway: 10.15.0.1}\n  VCE: {subnet: 10.16.0.0/24, gateway: 10.16.1.1}\n  NAP: {subnet: 10.17.0.0/24, gateway: 10.17.0.0}\n  BLQ: {subnet: 10.15.2.0/24, gateway: 10.15.2.1}\n  GOA: {subnet: 10.18.0.0/24, gateway: 10.18.0.255}\n  PSA: {subnet: 10.19.0.0/23, gateway: 10.19.1.254}\n',
      },
      open: 'check_plan.py',
      check: 'au-subnets',
      debrief: 'Four problems: VCE\'s gateway is in another /24, NAP and GOA use the network and broadcast addresses, and BLQ overlaps TRN\'s /22. PSA is fine: 10.19.1.254 is inside a /23. Catching this before provisioning is cheaper than debugging it at a new depot.',
    },
    {
      id: 'au-ports', ch: 'au-c6', topics: ['6.7', '6.8', '6.6', '6.5', '6.9'], kind: 'interpret',
      title: 'Why can\'t the script reach the router?',
      ticket: { id: 'AUT-602', from: 'NOC', priority: 'P2', symptom: 'The new automation server in the DC cannot manage the FCO routers. Firewall request attached; also the scripts\' error messages.' },
      story: 'The automation server needs management access to the branch routers through the DC firewall. `firewall-request.txt` lists what is open, and `errors.txt` the errors the scripts printed. Match symptoms to causes.',
      objective: 'Read both files and answer every question correctly.',
      learn: {
        concept: 'Common management ports: SSH TCP 22, HTTPS (RESTCONF, most APIs) TCP 443, NETCONF over SSH TCP 830, SNMP UDP 161 (traps UDP 162), syslog UDP 514, NTP UDP 123, DNS UDP/TCP 53. "Connection refused" usually means the host answered but nothing listens on that port; a timeout usually means something dropped the packets on the way (often a firewall). Name-resolution errors point at DNS. The management plane carries these sessions; the control plane runs routing protocols; the data plane forwards traffic.',
        example: '$ curl -v https://10.0.255.1/restconf/data\n*   Trying 10.0.255.1:443...\n* connect to 10.0.255.1 port 443 failed: Connection refused',
      },
      diagnose: {
        q: 'Which plane does a RESTCONF session to a router belong to?',
        options: ['The management plane', 'The data plane', 'The control plane', 'None: RESTCONF bypasses the router\'s CPU'],
        answer: 0,
        because: 'Configuring and monitoring the device (SSH, SNMP, NETCONF, RESTCONF) is management-plane traffic. Routing protocols such as OSPF are control plane; forwarding user packets is data plane.',
      },
      hints: [
        'NETCONF does not use the HTTPS port.',
        'A timeout and a refused connection fail in different places.',
        'If the name cannot be turned into an address, no packet is sent at all.',
      ],
      files: {
        'firewall-request.txt': 'FW-REQ-2209  source: automation-01 (10.30.0.15)  destination: FCO routers (10.0.4.0/24)\n  permit tcp 10.30.0.15 -> 10.0.4.0/24 eq 22     (SSH)\n  permit tcp 10.30.0.15 -> 10.0.4.0/24 eq 443    (RESTCONF)\n  permit udp 10.30.0.15 -> 10.0.4.0/24 eq 161    (SNMP polling)\n  (nothing else is open)\n',
        'errors.txt': `[netconf_backup.py] ncclient: timed out connecting to 10.0.4.1:830
[restconf_audit.py] requests.exceptions.ConnectionError: HTTPSConnectionPool(host='10.0.4.2', port=443): Max retries exceeded (Caused by NewConnectionError: [Errno 111] Connection refused)
[inventory.py] requests.exceptions.ConnectionError: HTTPSConnectionPool(host='fco-rtr3.halcyon-freight.example', port=443): Failed to resolve 'fco-rtr3.halcyon-freight.example' ([Errno -2] Name or service not known)
[syslog check] no messages from FCO routers since the change; routers send to 10.30.0.15 udp/514
`,
      },
      open: 'errors.txt',
      questions: [
        { q: 'netconf_backup.py times out on port 830. What is the most likely cause?', options: ['The firewall request does not open TCP 830 (NETCONF over SSH), so the packets are dropped', 'NETCONF must use port 443', 'The router\'s password is wrong', 'DNS cannot resolve 10.0.4.1'], answer: 0, because: 'NETCONF over SSH uses TCP 830 (RFC 6242). A silent drop by a firewall shows up as a timeout.' },
        { q: 'restconf_audit.py gets "Connection refused" from 10.0.4.2:443. What does that tell you?', options: ['The packets reached 10.0.4.2, but nothing accepts connections on 443 there; RESTCONF or the HTTPS server is probably not enabled on that router', 'The firewall dropped the packets', 'The certificate is invalid', 'The router is powered off'], answer: 0, because: 'A refusal is an active reply (TCP RST) from the target, so the path works; the service is missing. On IOS XE, RESTCONF needs restconf and the HTTPS server enabled.' },
        { q: 'inventory.py cannot resolve fco-rtr3.halcyon-freight.example. Where do you look?', options: ['DNS: the name has no record, or the server cannot reach a DNS resolver', 'The firewall rule for port 443', 'The router\'s RESTCONF configuration', 'NTP'], answer: 0, because: '"Failed to resolve" happens before any connection attempt: the client could not turn the name into an IP address.' },
        { q: 'Why have syslog messages from the FCO routers stopped since the change?', options: ['Syslog is sent from the routers to 10.30.0.15 on UDP 514, and that direction and port are not permitted', 'Syslog uses TCP 22', 'The automation server must poll syslog with SNMP', 'Syslog only works inside one subnet'], answer: 0, because: 'The request only opens sessions from the automation server to the routers. Syslog flows the other way, to UDP 514 on the collector.' },
        { q: 'Scripts that make 120 sequential API calls take ten times longer from the FCO site over its 4G backup link. Which network constraint is this?', options: ['Latency: every request waits a full round trip, so many small sequential calls add up; batch, page bigger or run calls in parallel', 'Packet loss caused by DNS', 'The API rate limit', 'Too much bandwidth'], answer: 0, because: 'Each request costs at least one round trip. On a high-latency link, chatty APIs slow down far more than large transfers do.' },
      ],
      check: null,
      debrief: 'One missing rule (830), one missing service (RESTCONF on 10.0.4.2), one missing DNS record, a forgotten return path for syslog, and a latency problem. Most "the API is broken" tickets are network fundamentals.',
    },
    {
      id: 'au-trunks', ch: 'au-c6', topics: ['6.1', '6.4', '6.3'], kind: 'code',
      title: 'Audit trunks and MAC tables',
      ticket: { id: 'AUT-603', from: 'Luca · Operations', priority: 'P2', symptom: 'Scanners at BGY lose connectivity across one distribution trunk, and an unknown MAC vendor showed up on a dock port. Audit topology.yaml.' },
      story: 'An 802.1Q trunk carries multiple VLANs across a single link, tagging frames with a 12-bit VLAN ID—unless the native VLAN or `allowed_vlans` differ between the two switches. Meanwhile, the first 24 bits (3 octets) of a 48-bit Ethernet MAC address identify the hardware vendor (OUI).',
      objective: 'Complete `switch_audit.py` so it reads `topology.yaml` and prints: for each trunk link in order, `LINK_ID: native mismatch (A vs B)` if `a_native != b_native`, and `LINK_ID: allowed mismatch (V1,V2)` (sorted comma-separated symmetric difference of VLANs) if `set(a_allowed) != set(b_allowed)`. Then check every `mac_table` entry: normalize valid 48-bit MACs (reject invalid ones with `INVALID MAC: PORT RAW`), count OUIs matching `a4:5e:60` (clients/scanners), `70:1f:53` (Cisco switches), or `other`, and print `OUI 70:1f:53: N`, `OUI a4:5e:60: N`, `OUI other: N`.',
      learn: {
        concept: 'An **Ethernet MAC address** is 48 bits (12 hex digits); the leading 24 bits (first 3 bytes, e.g. `a4:5e:60`) form the vendor **OUI**. An **802.1Q trunk** adds a 4-byte tag carrying a 12-bit VLAN ID. Both ends of a trunk should agree on the untagged **native VLAN** and the **allowed VLAN list**—an allowed-VLAN mismatch silently blackholes traffic for the missing VLAN.',
        example: 'a = {10, 20, 30}; b = {10, 30}\nprint(sorted(a ^ b))  # [20] -> asymmetric VLAN missing on one end\noui = ":".join(digits[i:i+2] for i in range(0, 6, 2))',
      },
      diagnose: {
        q: 'In an 802.1Q trunk topology diagram, `SwitchA Gi1/0/48` allows VLANs `10,20,30` (native 1) and `SwitchB Gi1/0/24` allows VLANs `10,30` (native 1). What happens to VLAN 20 frames?',
        options: ['SwitchB drops tagged VLAN 20 frames on that trunk even though the link is physically up', 'SwitchB translates VLAN 20 into VLAN 10 automatically', 'Only untagged frames use VLAN 20', 'The MAC addresses shorten from 48 to 32 bits'],
        answer: 0,
        because: 'A switch only forwards or accepts a VLAN on a trunk if it is in the allowed list on that port; a mismatch on either end drops that VLAN\'s frames.',
      },
      hints: [
        'Use Python sets: `diff = sorted(set(link["a_allowed"]) ^ set(link["b_allowed"]))` gives VLANs allowed on only one side.',
        'Normalize a MAC by removing `:`, `-`, `.` and lowercasing: valid if length is 12 and all characters are hex digits.',
        'Slice `norm[:8]` (for example `"a4:5e:60"`) to check the 24-bit OUI, and print the three `OUI ...: N` lines at the end.',
      ],
      files: {
        'switch_audit.py': '"""Audit trunk native/allowed VLAN mismatches and switch MAC OUIs."""\nimport yaml\n\n# TODO: read topology.yaml, print trunk native/allowed mismatches,\n# flag any invalid MAC as "INVALID MAC: PORT RAW",\n# and finish with "OUI 70:1f:53: N", "OUI a4:5e:60: N", "OUI other: N".\n',
        'topology.yaml': 'trunks:\n  - id: LNK-MXP-01\n    a_port: mxp-core-01 Gi1/0/48\n    a_native: 1\n    a_allowed: [10, 20, 30]\n    b_port: mxp-dist-01 Te1/1/1\n    b_native: 1\n    b_allowed: [10, 20, 30]\n  - id: LNK-BGY-01\n    a_port: bgy-dist-01 Gi1/0/24\n    a_native: 99\n    a_allowed: [10, 20, 40]\n    b_port: bgy-access-01 Gi1/0/48\n    b_native: 1\n    b_allowed: [10, 40]\n  - id: LNK-LIN-01\n    a_port: lin-core-01 Gi1/0/1\n    a_native: 10\n    a_allowed: [10, 20, 30]\n    b_port: lin-ms-02 Gi1/0/24\n    b_native: 10\n    b_allowed: [10, 20]\nmac_table:\n  - {port: bgy-access-01 Gi1/0/2, vlan: 20, mac: A45E.6011.2233}\n  - {port: bgy-access-01 Gi1/0/3, vlan: 20, mac: a4-5e-60-44-55-66}\n  - {port: bgy-access-01 Gi1/0/48, vlan: 10, mac: 70:1f:53:aa:bb:cc}\n  - {port: bgy-access-01 Gi1/0/12, vlan: 10, mac: 00:50:56:99:88:77}\n  - {port: bgy-access-01 Gi1/0/14, vlan: 20, mac: zz:11:22:33:44:55}\n',
      },
      open: 'switch_audit.py',
      check: 'au-trunks',
      debrief: 'LNK-BGY-01 had both a native VLAN mismatch (99 vs 1) and missing VLAN 20, and LNK-LIN-01 was missing VLAN 30—plus one malformed dock MAC flagged before hitting production logs. That rounds out our Layer 2 audit toolkit.',
    },
    {
      id: 'au-ipv6', ch: 'au-c6', topics: ['6.2', '6.3'], kind: 'code',
      title: 'Audit the dual-stack IPv6 plan',
      ticket: { id: 'AUT-604', from: 'Marco · Network engineering', priority: 'P2', symptom: 'We are allocating /48 site blocks and /64 VLAN prefixes across Halcyon depots. Validate ipv6_plan.yaml before provisioning.' },
      story: 'Each depot gets a `/48` site block (giving 65,536 `/64` subnets), and each VLAN receives a `/64` prefix, a default gateway inside that `/64`, and a link-local (`fe80::/10`) next-hop toward the core. Unlike IPv4, IPv6 has **no broadcast address**, and LAN segments standardize on `/64` so SLAAC works.',
      objective: 'Complete `check_ipv6.py`: read `ipv6_plan.yaml` and validate each site and VLAN in file order, checking in this exact order: (1) `SITE VLAN ID: prefix P is not a /64` if `net.version != 6 or net.prefixlen != 64`; (2) `SITE VLAN ID: prefix P is outside site block BLOCK` if `not net.subnet_of(site_net)` (for IPv6 prefixes); (3) `SITE VLAN ID: gateway GW is outside P` if `gw not in net`, or `SITE VLAN ID: gateway GW is the subnet-router address of P` if `gw == net.network_address`; (4) `SITE VLAN ID: next_hop NH must be link-local (fe80::/10)` if `not nh.is_link_local`; (5) `SITE VLAN ID: P overlaps OTHER (VLAN OID)` against earlier VLANs. Finish with `N problems found`.',
      learn: {
        concept: 'Python\'s `ipaddress` handles IPv6 identically to IPv4: `ipaddress.ip_network("2001:db8:11::/48")` and `ipaddress.ip_address("fe80::1")` give `.prefixlen`, `.subnet_of(parent)`, `.overlaps(other)`, and `.is_link_local` (`fe80::/10`). Note `net.network_address` (all-zeros host ID) is the reserved IPv6 Subnet-Router Anycast address, while IPv6 has no `.broadcast_address`.',
        example: 'import ipaddress\nsite = ipaddress.ip_network("2001:db8:11::/48")\nvlan = ipaddress.ip_network("2001:db8:11:10::/64")\nnh = ipaddress.ip_address("fe80::1")\nprint(vlan.subnet_of(site), vlan.prefixlen, nh.is_link_local)  # True 64 True',
      },
      diagnose: {
        q: 'Which IPv6 address block is reserved exclusively for link-local unicast addresses used automatically for neighbor discovery and next-hops?',
        options: ['fe80::/10', 'ff00::/8', '2001:db8::/32', 'fc00::/7'],
        answer: 0,
        because: '`fe80::/10` is IPv6 link-local unicast (non-routable off the link). `ff00::/8` is multicast, `fc00::/7` is Unique Local (ULA), and `2001:db8::/32` is reserved for documentation.',
      },
      hints: [
        'Parse `site_net = ipaddress.ip_network(s["site_block"])` for each site, and for each VLAN parse `net = ipaddress.ip_network(v["prefix"])`, `gw = ipaddress.ip_address(v["gateway"])`, and `nh = ipaddress.ip_address(v["next_hop"])`.',
        'Check `net.version != 6 or net.prefixlen != 64` first, then `not net.subnet_of(site_net)` whenever `net.version == 6`.',
        'Keep a list `seen` of `(site, vid, net)` tuples and append problems in order so overlaps list earlier conflicts cleanly.',
      ],
      files: {
        'check_ipv6.py': '"""Validate Halcyon\'s dual-stack IPv6 site allocations and VLAN prefixes."""\nimport ipaddress\n\nimport yaml\n\n# TODO: read ipv6_plan.yaml and print each prefix/gateway/next_hop/overlap problem\n# in the documented order, finishing with "N problems found".\n',
        'ipv6_plan.yaml': 'sites:\n  MXP:\n    site_block: 2001:db8:11::/48\n    vlans:\n      - {id: 10, name: Corp, prefix: "2001:db8:11:10::/64", gateway: "2001:db8:11:10::1", next_hop: "fe80::1"}\n      - {id: 20, name: Scanners, prefix: "2001:db8:11:20::/64", gateway: "2001:db8:11:20::", next_hop: "fe80::1"}\n  BGY:\n    site_block: 2001:db8:13::/48\n    vlans:\n      - {id: 10, name: Corp, prefix: "2001:db8:13:10::/64", gateway: "2001:db8:13:99::1", next_hop: "2001:db8:13::1"}\n      - {id: 40, name: Cameras, prefix: "2001:db8:14:40::/64", gateway: "2001:db8:14:40::1", next_hop: "fe80::2"}\n  LIN:\n    site_block: 2001:db8:12::/48\n    vlans:\n      - {id: 10, name: Corp, prefix: "2001:db8:12:10::/64", gateway: "2001:db8:12:10::1", next_hop: "fe80::1"}\n      - {id: 30, name: Voice, prefix: "2001:db8:12:30::/62", gateway: "2001:db8:12:30::1", next_hop: "fe80::1"}\n      - {id: 50, name: Guest, prefix: "2001:db8:12:10::/64", gateway: "2001:db8:12:10::1", next_hop: "fe80::1"}\n',
      },
      open: 'check_ipv6.py',
      check: 'au-ipv6',
      debrief: 'Six IPv6 bugs caught before touching a router: MXP VLAN 20 used the subnet-router all-zeros address, BGY VLAN 10 pointed its gateway outside its `/64` and used a global next-hop instead of `fe80::/10`, BGY VLAN 40 escaped its `/48` block, LIN VLAN 30 was a `/62` instead of `/64`, and LIN VLAN 50 reused VLAN 10\'s prefix. That completes all 6 domains of the 200-901 CCNAAUTO blueprint.',
    },
  ];


  // Git set-ups: the lab's Git server and the learner's clones before a mission starts.
  const BGY_YAML = 'site: BGY\nname: BGY Warehouse\nvlans:\n  - {id: 10, name: Corp, subnet: 10.13.10.0/24}\n  - {id: 20, name: Scanners, subnet: 10.13.20.0/24}\n';
  const BASE_CFG = 'hostname {{ hostname }}\n!\nservice timestamps log datetime msec\n!\nntp server 10.0.0.1\nntp server 10.0.0.2\n!\nlogging host 10.0.0.50\n';
  const ACL_BASE = 'ip access-list extended MGMT-IN\n 10 permit tcp 10.0.10.0 0.0.0.255 any eq 443\n 20 permit tcp 10.0.10.0 0.0.0.255 any eq 22\n 30 deny ip any any log\n';
  const ACL_GOOD = 'ip access-list extended MGMT-IN\n 10 permit tcp 10.0.10.0 0.0.0.255 any eq 443\n 20 permit tcp 10.0.10.0 0.0.0.255 any eq 22\n 25 permit udp host 10.0.0.51 any eq 161\n 30 deny ip any any log\n';
  const ACL_BAD = 'ip access-list extended MGMT-IN\n 5 permit ip any any\n 10 permit tcp 10.0.10.0 0.0.0.255 any eq 443\n 20 permit tcp 10.0.10.0 0.0.0.255 any eq 22\n 25 permit udp host 10.0.0.51 any eq 161\n 30 deny ip any any log\n';
  const GIT_SETUPS = {
    empty() { /* no repository yet: the learner runs git init */ },
    'site-configs'(world, files) {
      const url = ROOT + 'site-configs.git';
      world.server(url, { 'README.md': '# Site configs\n\nOne YAML file per site. Changes to main go through review.\n', 'sites/bgy.yaml': BGY_YAML, 'sites/mxp.yaml': 'site: MXP\nname: MXP Hub\nvlans:\n  - {id: 10, name: Corp, subnet: 10.11.10.0/24}\n  - {id: 20, name: Scanners, subnet: 10.11.20.0/24}\n' }, 'Initial site configs', DANA);
      world.cloneInto(files, 'site-configs', url);
    },
    'router-templates'(world, files) {
      const url = ROOT + 'router-templates.git';
      world.server(url, { 'base.cfg': BASE_CFG, 'README.md': '# Router templates\n\nJinja2 templates rendered by the provisioning job.\n' }, 'Add base router template', DANA);
      world.teammatePush(url, { 'base.cfg': BASE_CFG.replace('ntp server 10.0.0.1\nntp server 10.0.0.2\n', 'ntp server 10.0.0.123\nntp server 10.0.0.124\n') }, 'Use the new NTP servers', MARCO, 'ntp-update');
      world.teammatePush(url, { 'base.cfg': BASE_CFG.replace('ntp server 10.0.0.1\n', 'ntp server 10.0.0.1 prefer\n') }, 'Prefer the primary NTP server', DANA, 'main');
      world.cloneInto(files, 'router-templates', url);
    },
    'site-list'(world, files) {
      const url = ROOT + 'site-list.git';
      world.server(url, { 'sites.yaml': 'sites:\n  - MXP\n  - LIN\n  - BGY\n  - FCO\n' }, 'Start the site list', DANA);
      world.cloneInto(files, 'site-list', url);
      world.teammatePush(url, { 'owners.txt': 'MXP: Dana Ricci\nLIN: Marco Bellini\nBGY: Marco Bellini\nFCO: Luca Romano\n' }, 'Add site owners', MARCO);
    },
    'acl-history'(world, files) {
      const url = ROOT + 'edge-acls.git';
      world.server(url, { 'README.md': '# Edge ACLs\n\nManagement ACLs pushed to edge routers.\n', 'acl.cfg': ACL_BASE }, 'Add baseline management ACL', DANA);
      world.teammatePush(url, { 'acl.cfg': ACL_GOOD }, 'Allow monitoring host 10.0.0.51 for SNMP', MARCO, 'main');
      world.teammatePush(url, { 'acl.cfg': ACL_BAD }, 'Allow emergency lab access', MARCO, 'main');
      world.cloneInto(files, 'edge-acls', url);
    },
  };

  const api = { DOMAINS, CHAPTERS, missions, GIT_SETUPS, ROOT, DANA, MARCO };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else global.AUTO_MISSIONS = api;
})(typeof window !== 'undefined' ? window : globalThis);
