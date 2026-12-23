#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const targets = [
  {
    label: 'Linux platform',
    file: 'index.html',
    // Keep the platform transfer-size ceiling bounded for the editor additions.
    // HUD update animations (c649469): +0.7 KiB gzip; budget +1 KiB.
    // Topic guide entry points (menu item, "Read about this" button, loader tag):
    // +0.2 KiB gzip; budget +1 KiB. The notes themselves load on demand.
    // Student project hub (item rows, Continue, opens-at): +0.5 KiB gzip; budget +1 KiB.
    // Teacher class switcher and titled progress: +0.3 KiB Brotli; budget +1 KiB.
    // Due badges and assignment removal: +0.2 KiB gzip; budget +1 KiB.
    // Assignment edit and missing-item rows: +0.8 KiB gzip, +0.5 KiB Brotli; budget +1 KiB.
    gzipBudget: 247 * 1024,
    brotliBudget: 202 * 1024
  },
  {
    label: 'Network Trainer',
    file: 'network-trainer/index.html',
    // 234 KiB until the CCNP command batches. Batch 1 (+12.6 KiB gzip, +9.4 KiB
    // Brotli) adds the IOS engine module (router bgp, prefix-lists, IOS NAT,
    // tunnels and crypto, IPv6 routing, interface OSPF) and per-device command
    // scoping, IOS manual pages and the IOS-migrated missions. Each later batch
    // raises this by what it adds. The device-scope surfaces (+1.5 KiB gzip,
    // +0.7 KiB Brotli) add the per-OS side-panel vocabulary, the device-scoped
    // Command help dialog and the OS filter in the command library.
    // CCNP batch 2 (+12.9 KiB gzip, +10.4 KiB Brotli) adds the OSPF link-state
    // model (net-ospf.js: SPF costs, ABR/ASBR, stub/NSSA, DR election, adjacency
    // checks), administrative-distance route selection, the OSPF IOS commands
    // and show views, and five ENARSI OSPF/route-selection missions.
    // CCNP batch 3 (+10.6 KiB gzip, +8.4 KiB Brotli) adds the BGP path-vector
    // model (net-bgp.js: sessions, best-path selection, route reflection,
    // aggregation, communities), route-maps, AS-path and community lists, the
    // BGP IOS commands and show views, and four ENARSI BGP missions.
    // CCNP batch 4 (+7.1 KiB gzip, +5.5 KiB Brotli) adds the EIGRP model
    // (net-eigrp.js: composite metric, successors, feasible successors,
    // variance, stub, summaries, redistribution), key chains, the EIGRP IOS
    // commands and show views, and three ENARSI EIGRP missions.
    // CCNP batch 5 (+7.8 KiB gzip, +6.1 KiB Brotli) adds Layer 3 switching
    // (ip routing, SVIs with autostate, routed ports), DTP negotiation, BPDU
    // guard with errdisable recovery, root guard, CDP/LLDP, STP mode, voice
    // VLAN, storm-control and SPAN, and three switching missions.
    // CCNP batch 6 (+5.7 KiB gzip, +4.5 KiB Brotli) adds IP SLA and object
    // tracking (static routes, HSRP, VRRP), policy-based routing, VRF-lite,
    // their IOS commands and show views, and three ENARSI missions.
    // CCNP batch 7 (+6.0 KiB gzip, +4.6 KiB Brotli) adds OSPFv3 and EIGRP for
    // IPv6 (net-ipv6-routing.js: router IDs, EUI-64 link-local next hops,
    // areas, costs, redistribution), the IPv6 routing table with
    // administrative distance, their IOS commands and two missions.
    // CCNP batch 8 (+7.7 KiB gzip, +6.4 KiB Brotli) adds device access
    // (net-access.js: SSH/Telnet logins with their real failure modes, SNMP
    // polling), AAA, vty and console lines, RSA keys, SNMP agent, type 7
    // password encryption, debug, the Linux ssh/telnet/snmp clients and two
    // missions.
    // CCNP batch 9 (+3.6 KiB gzip, +2.8 KiB Brotli) adds GRE/DMVPN overlays
    // (NHRP registration, multicast maps, phases 1-3, routing over tunnels),
    // OSPF point-to-multipoint, EIGRP split-horizon/next-hop-self control,
    // show dmvpn / show ip nhrp, and two DMVPN missions.
    // CCNP batch 10 (budget +2 KiB gzip, +1 KiB Brotli; it was 0.7 KiB over)
    // adds OSPF per VRF, overlapping VRF addresses, route leaking (global
    // next hops, interface static routes) and one VRF mission.
    // CCNP batch 11 (+8.3 KiB gzip, +6.2 KiB Brotli) adds MPLS: LDP
    // (sessions, bindings, LFIB, LSPs), MPLS L3VPN (route targets, VPNv4,
    // VRF address families, OSPF PE-CE redistribution), the MPLS show
    // commands and two missions.
    // CCNP batch 12 (+14.1 KiB gzip, +11.6 KiB Brotli; budget +14/+12) adds a traffic and
    // QoS model (MQC classification, marking, policing, LLQ/CBWFQ, fair-queue,
    // shaping, hierarchical policies), iperf3 on hosts, traditional and
    // Flexible NetFlow, and three missions.
    // CCNP batch 13 (+8.9 KiB gzip, +7.0 KiB Brotli) adds MST (regions,
    // instances, per-instance roots, pending-edit mode) and IP multicast
    // (IGMP, PIM-SM with a static RP, SSM, dense mode, RPF, mroute shows,
    // multicast ping) and two missions.
    // CCNP batch 14 (+2.0 KiB gzip, +1.6 KiB Brotli) adds spanning-tree
    // path costs and port priority (802.1D election, speed-based short/long
    // costs, per-VLAN and per-MST costs) and one mission.
    // CCNP batch 15 (+4.9 KiB gzip, +4.2 KiB Brotli) adds BGP between PE
    // and CE inside VRFs (as-override, allowas-in), Auto-RP and BSR, WRED,
    // and two missions.
    // Build: New build button (+0.7 KiB) and drawing colours and fills
    // (+1.7 KiB gzip, +1.3 KiB Brotli): budget +2 KiB / +1.5 KiB.
    // CCNA PortFast + BPDU Guard mission (+0.1 KiB gzip, +0.1 KiB Brotli).
    // Extra 1 KiB margin for CI zlib variation.
    // CCNA Root Guard / OSPF passive / IPv6 batch (+1.2 KiB gzip).
    // DHCP Snooping + DAI (+0.3 KiB).
    // OSPFv3 adjacency mission (+0.2 KiB gzip).
    // OSPF area-range mission (+0.7 KiB gzip).
    // The 256-byte tolerance covers gzip metadata variation at the boundary.
    gzipBudget: 360 * 1024,
    // The batch 4 quiz-asset fingerprint shifts page Brotli output by 118 bytes
    // locally; keep the existing 256-byte toolchain cushion above that variance.
    // HUD update animations (c649469): +0.2 KiB Brotli; budget +0.5 KiB.
    // Topic guide entry points (Knowledge card, mission button, loader tag):
    // +0.1 KiB Brotli; budget +1 KiB. The notes themselves load on demand.
    brotliBudget: 288 * 1024
  }
];

const format = bytes => `${(bytes / 1024).toFixed(1)} KiB (${bytes.toLocaleString('en-US')} bytes)`;
const isWithinBudget = (actual, budget) => actual <= budget;

function checkBudget(label, encoding, actual, budget) {
  const status = isWithinBudget(actual, budget) ? 'PASS' : 'FAIL';
  console.log(`${status} ${label} ${encoding}: ${format(actual)} / ${format(budget)} budget`);
  if (!isWithinBudget(actual, budget)) {
    console.error(`PERFORMANCE BUDGET EXCEEDED: ${label} ${encoding} is ${format(actual - budget)} over budget`);
    return false;
  }
  return true;
}

function run() {
  let failed = false;

  for (const target of targets) {
    const file = path.resolve(__dirname, '..', target.file);
    if (!fs.existsSync(file)) {
      console.error(`PERFORMANCE CHECK FAILED: missing generated page ${target.file}`);
      failed = true;
      continue;
    }

    const content = fs.readFileSync(file);
    const gzip = zlib.gzipSync(content, { level: 9 });
    const brotli = zlib.brotliCompressSync(content, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 }
    });

    console.log(`Performance baseline — ${target.label}: raw ${format(content.length)}`);
    if (!checkBudget(target.label, 'gzip-9', gzip.length, target.gzipBudget)) failed = true;
    if (!checkBudget(target.label, 'Brotli-11', brotli.length, target.brotliBudget)) failed = true;
  }

  if (failed) process.exitCode = 1;
}

if (require.main === module) run();

module.exports = { isWithinBudget, targets };
