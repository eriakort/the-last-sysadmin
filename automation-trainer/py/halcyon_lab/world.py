"""The Halcyon Freight lab world: a deterministic starting state for every mock.

Everything is generated from fixed data (no randomness), so a mission check
always sees the same organisation, devices, clients and router. Missions can
adjust it with a scenario dict (see apply_scenario).
"""
from __future__ import annotations

import copy
import hashlib
from datetime import datetime, timezone

# The lab's "now": Monday 14 December 2026, 08:00 UTC. Clocks in the mocks start here.
NOW = int(datetime(2026, 12, 14, 8, 0, tzinfo=timezone.utc).timestamp())

KEYS = {
    "MERAKI_DASHBOARD_API_KEY": "hf7c41d0a9e2b84f6f9d03a1c5b7e2f4a8d6c0b1e3",
    "MERAKI_OLD_KEY": "0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c",
    "WEBEX_TOKEN": "HFwbx-NjQ1ZDY3ZTItYmM2OS00ZDQ5LTk0ZjUtYTkzZmQ2YjE",
    "CATC_USERNAME": "netops-svc",
    "CATC_PASSWORD": "Halcyon!Assure26",
    "RESTCONF_USERNAME": "automation",
    "RESTCONF_PASSWORD": "Rtr-Conf!2026",
    "HALCYON_API_KEY": "hfk_rw_3d9a51c0e7b24f88",
    "HALCYON_READONLY_KEY": "hfk_ro_77c2e0a14b9d3f51",
    "OAUTH_CLIENT_ID": "halcyon-sync-svc",
    "OAUTH_CLIENT_SECRET": "hfsec_oauth_9c4e18b2d5a0",
    "WEBHOOK_SECRET": "whsec_halcyon_6f2b9e41d8a7",
}

HOSTS = {
    "api.meraki.com": "Cisco Meraki Dashboard API v1 (mock)",
    "catalyst.halcyon-freight.example": "Cisco Catalyst Center (mock)",
    "edge-rtr1.halcyon-freight.example": "Cisco IOS XE router, RESTCONF (mock)",
    "webexapis.com": "Webex REST API (mock)",
    "api.halcyon-freight.example": "Halcyon Freight internal inventory API (mock)",
}

ORG_ID = "804137"

SITES = [
    # code, network name, city, appliance, switches, aps, cameras
    ("MXP", "MXP Hub", "Milan Malpensa", "MX250", 4, 14, 2),
    ("LIN", "LIN Depot", "Milan Linate", "MX85", 2, 8, 1),
    ("BGY", "BGY Warehouse", "Bergamo", "MX85", 3, 10, 2),
    ("FCO", "FCO Office", "Rome Fiumicino", "MX105", 2, 9, 1),
    ("TRN", "TRN Crossdock", "Turin", "MX75", 2, 6, 1),
    ("VCE", "VCE Yard", "Venice", "MX75", 1, 5, 1),
    ("NAP", "NAP Depot", "Naples", "MX75", 1, 5, 0),
    ("BLQ", "BLQ Warehouse", "Bologna", "MX85", 2, 7, 1),
    ("GOA", "GOA Port Office", "Genoa", "MX75", 1, 4, 1),
    ("PSA", "PSA Depot", "Pisa", "MX68", 1, 3, 0),
    ("CTA", "CTA Depot", "Catania", "MX68", 1, 3, 0),
    ("BRI", "BRI Depot", "Bari", "MX68", 1, 3, 0),
]

# Devices that are not online at NOW: serial-name suffix -> status.
NOT_ONLINE = {
    "bgy-ms-02": "offline",
    "bgy-mr-07": "offline",
    "fco-mr-04": "offline",
    "trn-mx-01": "offline",
    "goa-mr-02": "offline",
    "bri-ms-01": "offline",
    "mxp-mr-11": "alerting",
    "lin-ms-02": "alerting",
    "blq-mv-01": "alerting",
    "psa-mr-03": "dormant",
    "cta-mr-02": "dormant",
}


def _h(*parts, n=8):
    return hashlib.sha1("|".join(str(p) for p in parts).encode()).hexdigest()[:n]


def _serial(name):
    raw = hashlib.sha1(name.encode()).hexdigest().upper()
    alpha = "".join(c if c.isalpha() else "ABCDEFGHJK"[int(c)] for c in raw)
    return "Q2" + alpha[0:2] + "-" + alpha[2:6] + "-" + alpha[6:10]


def _mac(name, prefix="e0:55:3d"):
    h = hashlib.md5(name.encode()).hexdigest()
    return prefix + ":" + ":".join(h[i:i + 2] for i in range(0, 6, 2))


def meraki_world():
    networks, devices = [], []
    for i, (code, net_name, city, mx, ms, mr, mv) in enumerate(SITES, start=1):
        net_id = f"N_6681052{i:02d}"
        types = ["appliance", "switch", "wireless"] + (["camera"] if mv else [])
        networks.append({
            "id": net_id,
            "organizationId": ORG_ID,
            "name": net_name,
            "productTypes": types,
            "timeZone": "Europe/Rome",
            "tags": ["hub"] if code == "MXP" else ["depot"],
            "enrollmentString": None,
            "url": f"https://n149.meraki.com/{code}-Hub/n/{_h(net_id)}/manage/usage/list",
            "notes": f"{city} site",
            "isBoundToConfigTemplate": False,
        })
        site_devices = [("mx", mx, "appliance", 1)]
        site_devices += [("ms", "MS390-48UX" if code == "MXP" else "MS130-24P", "switch", ms)]
        site_devices += [("mr", "MR46", "wireless", mr)]
        if mv:
            site_devices += [("mv", "MV63", "camera", mv)]
        octet = 10 + i
        host = 1
        for kind, model, ptype, count in site_devices:
            for n in range(1, count + 1):
                name = f"{code.lower()}-{kind}-{n:02d}"
                devices.append({
                    "name": name,
                    "lat": 45.0 + i / 10,
                    "lng": 9.0 + i / 10,
                    "address": f"{city}, Italy",
                    "notes": "",
                    "tags": [code.lower()],
                    "networkId": net_id,
                    "serial": _serial(name),
                    "model": model,
                    "mac": _mac(name),
                    "lanIp": f"10.{octet}.0.{host}" if ptype != "appliance" else None,
                    "firmware": {"appliance": "wired-19-1-7", "switch": "switch-17-2-1", "wireless": "wireless-31-1-6", "camera": "camera-6-2-1"}[ptype],
                    "productType": ptype,
                    "details": [],
                })
                host += 1
    # Statuses are a separate resource in the real API.
    statuses = []
    for d in devices:
        st = NOT_ONLINE.get(d["name"], "online")
        statuses.append({
            "name": d["name"],
            "serial": d["serial"],
            "mac": d["mac"],
            "publicIp": "93.41.%d.%d" % (int(d["networkId"][-2:]), 10),
            "networkId": d["networkId"],
            "status": st,
            "lastReportedAt": _iso(NOW - (86400 * 3 if st in ("offline", "dormant") else 40)),
            "productType": d["productType"],
            "model": d["model"],
            "tags": d["tags"],
            "lanIp": d["lanIp"],
        })
    clients = {}
    clients[networks[0]["id"]] = _clients("MXP", 64, "e")
    clients[networks[1]["id"]] = _clients("LIN", 23, "f")
    vlans = {
        networks[0]["id"]: [
            {"id": "10", "networkId": networks[0]["id"], "name": "Corp", "subnet": "10.11.10.0/24", "applianceIp": "10.11.10.1"},
            {"id": "20", "networkId": networks[0]["id"], "name": "Scanners", "subnet": "10.11.20.0/24", "applianceIp": "10.11.20.1"},
        ],
        networks[1]["id"]: [
            {"id": "10", "networkId": networks[1]["id"], "name": "Corp", "subnet": "10.12.10.0/24", "applianceIp": "10.12.10.1"},
        ],
    }
    orgs = [
        {"id": ORG_ID, "name": "Halcyon Freight", "url": "https://n149.meraki.com/o/Hf9a2b/manage/organization/overview", "api": {"enabled": True}},
        {"id": "804138", "name": "Halcyon Labs Sandbox", "url": "https://n149.meraki.com/o/Hf9a2c/manage/organization/overview", "api": {"enabled": True}},
    ]
    return {"orgs": orgs, "networks": networks, "devices": devices, "statuses": statuses, "clients": clients, "vlans": vlans}


def _iso(ts):
    return datetime.fromtimestamp(ts, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000000Z")


_OS = [("Zebra Technologies", "Android", "Zebra TC52 scanner"), ("Apple", "iOS", "iPhone"), ("Dell", "Windows 11", "Latitude laptop"),
       ("Honeywell", "Android", "Honeywell CT40 scanner"), ("Lenovo", "Windows 11", "ThinkPad"), ("Brother", None, "Label printer")]


def _clients(code, count, idprefix):
    out = []
    for n in range(count):
        manu, os_, kind = _OS[n % len(_OS)]
        # Spread lastSeen over the past 3 days: the first third were seen in the last hour.
        age = 300 + n * 3300 if n % 3 else 120 + n * 30
        sent = (n * 7919) % 90000 + 500
        recv = (n * 104729) % 400000 + 1500
        if code == "MXP" and n in (20, 38):
            # The two laptops syncing dashcam footage in the story: heavy and seen minutes ago.
            recv, sent = (2_950_000, 118_000) if n == 20 else (1_480_000, 64_000)
            age = 600 + n
        ssid = None if kind in ("Latitude laptop", "ThinkPad", "Label printer") and n % 2 else "Halcyon-Ops"
        out.append({
            "id": f"k{idprefix}{_h(code, n, n=5)}",
            "mac": _mac(f"{code}-client-{n}", "a4:5e:60"),
            "description": f"{code}-{kind.split()[0].upper()}-{n:03d}",
            "ip": f"10.{11 if code == 'MXP' else 12}.{20 if 'scanner' in kind else 10}.{20 + n}",
            "user": None if "scanner" in kind or kind == "Label printer" else f"user{n:03d}",
            "firstSeen": NOW - 86400 * 40 - n * 100,
            "lastSeen": NOW - age,
            "manufacturer": manu,
            "os": os_,
            "recentDeviceSerial": _serial(f"{code.lower()}-mr-{(n % 8) + 1:02d}") if ssid else _serial(f"{code.lower()}-ms-01"),
            "recentDeviceName": f"{code.lower()}-mr-{(n % 8) + 1:02d}" if ssid else f"{code.lower()}-ms-01",
            "recentDeviceConnection": "Wireless" if ssid else "Wired",
            "ssid": ssid,
            "vlan": "20" if "scanner" in kind else "10",
            "switchport": None if ssid else str(n % 24 + 1),
            "usage": {"sent": float(sent), "recv": float(recv)},
            "status": "Online" if age < 3600 else "Offline",
            "notes": None,
        })
    return out


def catalyst_world():
    rows = [
        ("mxp-core-01", "C9500-48Y4C", "Switches and Hubs", "CORE", "10.0.0.1", "17.12.4", "Reachable"),
        ("mxp-core-02", "C9500-48Y4C", "Switches and Hubs", "CORE", "10.0.0.2", "17.12.4", "Reachable"),
        ("mxp-dist-01", "C9300-48U", "Switches and Hubs", "DISTRIBUTION", "10.0.1.1", "17.12.4", "Reachable"),
        ("mxp-dist-02", "C9300-48U", "Switches and Hubs", "DISTRIBUTION", "10.0.1.2", "17.9.5", "Reachable"),
        ("fco-access-01", "C9200L-24P-4G", "Switches and Hubs", "ACCESS", "10.0.4.11", "17.9.5", "Unreachable"),
        ("fco-access-02", "C9200L-24P-4G", "Switches and Hubs", "ACCESS", "10.0.4.12", "17.12.4", "Reachable"),
        ("edge-rtr1", "C8300-1N1S-6T", "Routers", "BORDER ROUTER", "10.0.255.1", "17.12.4", "Reachable"),
        ("edge-rtr2", "C8300-1N1S-6T", "Routers", "BORDER ROUTER", "10.0.255.2", "17.12.4", "Unreachable"),
        ("mxp-wlc-01", "C9800-40-K9", "Wireless Controller", "ACCESS", "10.0.2.10", "17.12.4", "Reachable"),
        ("bgy-access-01", "C9200L-48P-4G", "Switches and Hubs", "ACCESS", "10.0.3.11", "17.6.6", "Reachable"),
    ]
    devices = []
    for n, (host, platform, family, role, ip, ver, reach) in enumerate(rows):
        uid = "%s-%s-%s-%s-%s" % (_h(host, 1, n=8), _h(host, 2, n=4), _h(host, 3, n=4), _h(host, 4, n=4), _h(host, 5, n=12))
        devices.append({
            "id": uid,
            "hostname": host,
            "managementIpAddress": ip,
            "platformId": platform,
            "softwareType": "IOS-XE",
            "softwareVersion": ver,
            "family": family,
            "role": role,
            "reachabilityStatus": reach,
            "serialNumber": "FOC" + _h(host, n=8).upper(),
            "macAddress": _mac(host, "70:1f:53"),
            "upTime": "41 days, 3:12:07.00" if reach == "Reachable" else None,
            "lastUpdated": _iso(NOW - 900)[:19].replace("T", " "),
            "type": "Cisco Catalyst 9500 Switch" if platform.startswith("C9500") else platform,
            "series": "Cisco Catalyst 9000 Series" if platform.startswith("C9") else "Cisco Catalyst 8300 Series Edge Platforms",
        })
    return {"devices": devices, "tokens": {}, "tasks": {}, "next_task": 1}


def restconf_world():
    return {
        "hostname": "edge-rtr1",
        "interfaces": [
            {"name": "GigabitEthernet1", "description": "WAN to Fastweb (circuit FW-88213)", "type": "iana-if-type:ethernetCsmacd", "enabled": True,
             "ietf-ip:ipv4": {"address": [{"ip": "93.41.7.2", "netmask": "255.255.255.252"}]}, "ietf-ip:ipv6": {}},
            {"name": "GigabitEthernet2", "description": "", "type": "iana-if-type:ethernetCsmacd", "enabled": False,
             "ietf-ip:ipv4": {"address": [{"ip": "10.0.255.1", "netmask": "255.255.255.0"}]}, "ietf-ip:ipv6": {}},
            {"name": "GigabitEthernet3", "description": "Spare", "type": "iana-if-type:ethernetCsmacd", "enabled": False,
             "ietf-ip:ipv4": {}, "ietf-ip:ipv6": {}},
            {"name": "Loopback0", "description": "Router ID", "type": "iana-if-type:softwareLoopback", "enabled": True,
             "ietf-ip:ipv4": {"address": [{"ip": "10.255.0.1", "netmask": "255.255.255.255"}]}, "ietf-ip:ipv6": {}},
        ],
        "stats": {
            "GigabitEthernet1": {"oper-status": "up", "in-errors": 0, "out-errors": 0},
            "GigabitEthernet2": {"oper-status": "down", "in-errors": 0, "out-errors": 0},
            "GigabitEthernet3": {"oper-status": "down", "in-errors": 0, "out-errors": 0},
            "Loopback0": {"oper-status": "up", "in-errors": 0, "out-errors": 0},
        },
    }


def webex_world():
    me = {"id": "Y2lzY29zcGFyazovL3VzL1BFT1BMRS9oZi1uZXRvcHMtYm90", "emails": ["netops-bot@halcyon-freight.example"],
          "displayName": "Halcyon NetOps Bot", "type": "bot"}
    rooms = [
        {"id": "Y2lzY29zcGFyazovL3VzL1JPT00vaGYtbm9j", "title": "Halcyon NOC", "type": "group", "isLocked": False},
        {"id": "Y2lzY29zcGFyazovL3VzL1JPT00vaGYtbmV0b3BzLWFsZXJ0cw", "title": "NetOps Alerts", "type": "group", "isLocked": False},
        {"id": "Y2lzY29zcGFyazovL3VzL1JPT00vaGYtY2Fi", "title": "Change Advisory Board", "type": "group", "isLocked": True},
        {"id": "Y2lzY29zcGFyazovL3VzL1JPT00vaGYtbmV0b3BzLWFsZXJ0cy1vbGQ", "title": "NetOps Alerts (archived 2024)", "type": "group", "isLocked": True},
    ]
    for n, r in enumerate(rooms):
        r.update({"lastActivity": _iso(NOW - 3600 * (n + 1)), "creatorId": me["id"], "created": _iso(NOW - 86400 * 400)})
    return {"me": me, "rooms": rooms, "messages": [], "memberships": [], "webhooks": []}


def internal_world():
    sites = []
    # TRN is missing on purpose: registering it is a mission. VCE exists (see the night-jobs log).
    for code, net_name, city, *_ in SITES:
        if code in ("MXP", "LIN", "BGY", "FCO", "VCE", "NAP"):
            sites.append({"code": code, "name": net_name, "city": city, "country": "IT", "status": "active"})
    deployments = [
        {"id": "dep-mxp-core", "site": "MXP", "template": "iosxe-edge-v4", "version": "17.12.4", "status": "synced"},
        {"id": "dep-bgy-dist", "site": "BGY", "template": "cat-dist-v3", "version": "17.9.5", "status": "drifted"},
        {"id": "dep-lin-edge", "site": "LIN", "template": "iosxe-edge-v4", "version": "17.9.5", "status": "drifted"},
        {"id": "dep-fco-wan", "site": "FCO", "template": "iosxe-edge-v4", "version": "17.12.4", "status": "synced"},
    ]
    port_checks = {
        "mxp-core-01": {"Gi1/0/48": {"up": True, "crcErrors": 0, "speedMbps": 10000}, "Te1/1/1": {"up": True, "crcErrors": 2, "speedMbps": 10000}},
        "bgy-dist-01": {"Gi1/0/24": {"up": True, "crcErrors": 41, "speedMbps": 1000}, "Gi1/0/48": {"up": False, "crcErrors": 0, "speedMbps": 0}},
        "lin-core-01": {"Gi1/0/1": {"up": True, "crcErrors": 0, "speedMbps": 1000}, "Gi1/0/2": {"up": False, "crcErrors": 18, "speedMbps": 0}},
    }
    return {"sites": sites, "jobs": {}, "next_job": 1, "deployments": deployments, "oauth_tokens": {}, "port_checks": port_checks}


def build(scenario=None):
    state = {
        "clock": NOW,
        "requests": [],
        "sleeps": [],
        "meraki": meraki_world(),
        "catalyst": catalyst_world(),
        "restconf": restconf_world(),
        "webex": webex_world(),
        "internal": internal_world(),
        "scenario": {},
    }
    apply_scenario(state, scenario or {})
    return state


def apply_scenario(state, scenario):
    """Scenario flags change the world for one mission, e.g. {"meraki.statuses_429": 2}."""
    state["scenario"] = copy.deepcopy(scenario)
    if state["scenario"].get("restconf.stale_loopback"):
        ifs = state["restconf"]["interfaces"]
        if not any(i["name"] == "Loopback99" for i in ifs):
            ifs.append({
                "name": "Loopback99",
                "description": "Old test loopback",
                "type": "iana-if-type:softwareLoopback",
                "enabled": True,
                "ietf-ip:ipv4": {"address": [{"ip": "10.255.99.1", "netmask": "255.255.255.255"}]},
                "ietf-ip:ipv6": {},
            })
            state["restconf"]["stats"]["Loopback99"] = {"oper-status": "up", "in-errors": 0, "out-errors": 0}
    if state["scenario"].get("meraki.stale_lin_vlan"):
        lin_vlans = state["meraki"]["vlans"].setdefault("N_668105202", [])
        if not any(v["id"] == "99" for v in lin_vlans):
            lin_vlans.append({"id": "99", "networkId": "N_668105202", "name": "Temp-Guest", "subnet": "10.12.99.0/24", "applianceIp": "10.12.99.1"})
    offline_override = state["scenario"].get("meraki.offline")
    if isinstance(offline_override, list):
        want_off = set(offline_override)
        for s in state["meraki"]["statuses"]:
            s["status"] = "offline" if s["name"] in want_off else "online"
    rpc_override = state["scenario"].get("internal.port_checks")
    if isinstance(rpc_override, dict):
        state["internal"]["port_checks"] = copy.deepcopy(rpc_override)
    dep_override = state["scenario"].get("internal.deployments")
    if isinstance(dep_override, list):
        state["internal"]["deployments"] = copy.deepcopy(dep_override)
    return state
