#!/usr/bin/env node
// EIGRP: neighbors, the composite metric, DUAL successors and feasible
// successors, variance, stub, summarisation, redistribution and distance.
const M = require('./net-model'); const { ip } = M;
const { makeCLI } = require('./net-cli');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name + '\n      ' + e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
const has = (s, sub, m) => { if (!String(s).includes(sub)) throw new Error(`${m}: ${JSON.stringify(String(s).slice(0, 700))} lacks ${JSON.stringify(sub)}`); };
const lacks = (s, sub, m) => { if (String(s).includes(sub)) throw new Error(`${m}: output still contains ${JSON.stringify(sub)}`); };
const link = (a, ai, b, bi) => ({ a: [a, ai], b: [b, bi], up: true });
const router = id => ({ id, kind: 'router', ifaces: { eth0: { up: true }, eth1: { up: true }, eth2: { up: true } }, routes: [], acls: [], nat: [] });
const routes = (net, dev, cidr) => { const [a, p] = cidr.split('/'); return M.allRoutes(net, dev).filter(r => r.dest === ip(a) && r.mask === Number(p)); };

// Triangle r1, r2, r3; r2 and r3 carry LANs.
function triangle() {
  const net = { devices: { r1: router('r1'), r2: router('r2'), r3: router('r3') },
    links: [link('r1', 'eth0', 'r2', 'eth0'), link('r1', 'eth1', 'r3', 'eth0'), link('r2', 'eth1', 'r3', 'eth1')] };
  const inner = makeCLI(net, 'r1'), c = { net, on: d => inner.on(d), run: l => inner.run(l) };
  c.cfg = (dev, cmds) => { c.on(dev); for (const l of ['enable', 'configure terminal', ...cmds, 'end']) { const r = c.run(l); if (r.code) throw new Error(dev + '# ' + l + ' -> ' + r.out); } };
  c.show = (dev, q) => { c.on(dev); c.run('enable'); return c.run(q).out; };
  c.cfg('r1', ['interface eth0', 'ip address 10.0.12.1 255.255.255.0', 'interface eth1', 'ip address 10.0.13.1 255.255.255.0', 'router eigrp 100', 'network 10.0.0.0']);
  c.cfg('r2', ['interface eth0', 'ip address 10.0.12.2 255.255.255.0', 'interface eth1', 'ip address 10.0.23.2 255.255.255.0', 'interface eth2', 'ip address 10.2.0.1 255.255.255.0', 'router eigrp 100', 'network 10.0.0.0']);
  c.cfg('r3', ['interface eth0', 'ip address 10.0.13.3 255.255.255.0', 'interface eth1', 'ip address 10.0.23.3 255.255.255.0', 'interface eth2', 'ip address 10.3.0.1 255.255.255.0', 'router eigrp 100', 'network 10.0.0.0']);
  return c;
}

test('neighbors form and the classic metric matches IOS values', () => {
  const c = triangle();
  eq(M.EIGRP.neighbors(c.net, 'r1').length, 2, 'r1 has two neighbors');
  has(c.show('r1', 'show ip eigrp neighbors'), '10.0.12.2               eth0', 'neighbor table');
  has(c.show('r1', 'show ip route eigrp'), 'D        10.3.0.0/24 [90/3072] via 10.0.13.3, eth1', 'gigabit one hop away: 256 × (10 + 2) = 3072');
  has(c.show('r1', 'show ip eigrp topology'), 'P 10.0.13.0/24, 1 successors, FD is 2816\n        via Connected, eth1', 'connected FD 2816');
  eq(routes(c.net, 'r1', '10.0.23.0/24').length, 2, 'equal-cost paths are both installed');
  eq(M.ping(c.net, 'r1', ip('10.3.0.1')).ok, true, 'forwarding follows EIGRP');
});

test('delay steers the path; feasible successors and variance', () => {
  const c = triangle();
  c.cfg('r1', ['interface eth1', 'delay 3']);
  const r = routes(c.net, 'r1', '10.3.0.0/24');
  eq(r.length, 1, 'one successor'); eq(r[0].via, ip('10.0.12.2'), 'via r2 (3328) beats the direct link (3584)');
  has(c.show('r1', 'show ip eigrp topology'), 'P 10.3.0.0/24, 1 successors, FD is 3328\n        via 10.0.12.2 (3328/3072), eth0\n        via 10.0.13.3 (3584/2816), eth1', 'the direct path is a feasible successor (RD 2816 < FD 3328)');
  c.cfg('r1', ['router eigrp 100', 'variance 2']);
  const both = routes(c.net, 'r1', '10.3.0.0/24');
  eq(both.length, 2, 'variance 2 installs the feasible successor'); eq(both.map(x => x.metric).sort().join(), '3328,3584', 'with their own metrics');
  c.cfg('r1', ['interface eth1', 'delay 100', 'router eigrp 100', 'variance 2']);
  eq(routes(c.net, 'r1', '10.3.0.0/24').length, 1, 'a path above variance × FD is not installed');
  has(c.show('r1', 'show ip eigrp topology all-links'), 'via 10.0.13.3 (28416/2816), eth1', 'all-links shows it');
});

test('neighbor checks: AS number, K values, authentication and passive interfaces', () => {
  const c = triangle();
  const n = () => M.EIGRP.neighbors(c.net, 'r1').map(x => M.ipStr(x.ip)).sort().join();
  c.cfg('r2', ['router eigrp 100', 'metric weights 0 1 1 1 0 0']);
  eq(n(), '10.0.13.3', 'K-value mismatch drops r2');
  has(M.EIGRP.problems(c.net, 'r1').map(p => p.reason).join(), 'K-value mismatch', 'the reason is reported');
  c.cfg('r2', ['router eigrp 100', 'no metric weights']);
  c.cfg('r1', ['key chain EIGRP-KEYS', 'key 1', 'key-string Cisco!1', 'exit', 'exit', 'interface eth0', 'ip authentication mode eigrp 100 md5', 'ip authentication key-chain eigrp 100 EIGRP-KEYS']);
  eq(n(), '10.0.13.3', 'authentication on one side only');
  c.cfg('r2', ['key chain EIGRP-KEYS', 'key 1', 'key-string Cisco!1', 'exit', 'exit', 'interface eth0', 'ip authentication mode eigrp 100 md5', 'ip authentication key-chain eigrp 100 EIGRP-KEYS']);
  eq(n(), '10.0.12.2,10.0.13.3', 'matching key chains');
  c.cfg('r1', ['router eigrp 100', 'passive-interface eth1']);
  eq(n(), '10.0.12.2', 'passive interface forms no neighbor');
  has(c.show('r1', 'show ip route eigrp'), '10.3.0.0/24', 'but routes still arrive through r2');
  c.cfg('r3', ['no router eigrp 100', 'router eigrp 200', 'network 10.0.0.0']);
  eq(M.EIGRP.neighbors(c.net, 'r2').length, 1, 'AS mismatch drops r3');
});

test('stub routers advertise only what the stub type allows', () => {
  const c = triangle();
  c.cfg('r1', ['interface eth0', 'shutdown']);
  has(c.show('r1', 'show ip route eigrp'), '10.2.0.0/24', 'r3 is transit for r2\'s LAN');
  c.cfg('r3', ['router eigrp 100', 'eigrp stub']);
  lacks(c.show('r1', 'show ip route eigrp'), '10.2.0.0/24', 'a stub does not pass learned routes');
  has(c.show('r1', 'show ip route eigrp'), '10.3.0.0/24', 'it still advertises connected networks');
  c.cfg('r3', ['router eigrp 100', 'eigrp stub receive-only']);
  lacks(c.show('r1', 'show ip route eigrp'), '10.3.0.0/24', 'receive-only advertises nothing');
  has(c.show('r3', 'show ip protocols'), 'Stub, receive-only', 'show ip protocols');
});

function classfulBoundary(autoSummary = true) {
  const net = { devices: { r1: router('r1'), r2: router('r2') }, links: [link('r1', 'eth0', 'r2', 'eth0')] };
  const inner = makeCLI(net, 'r1'), c = { net, on: d => inner.on(d), run: l => inner.run(l) };
  c.cfg = (dev, cmds) => { c.on(dev); for (const l of ['enable', 'configure terminal', ...cmds, 'end']) { const r = c.run(l); if (r.code) throw new Error(dev + '# ' + l + ' -> ' + r.out); } };
  c.show = (dev, q) => { c.on(dev); c.run('enable'); return c.run(q).out; };
  c.cfg('r1', ['interface eth0', 'ip address 172.16.12.1 255.255.255.0', 'router eigrp 100', 'network 172.16.0.0']);
  c.cfg('r2', ['interface eth0', 'ip address 172.16.12.2 255.255.255.0', 'interface eth1', 'ip address 10.2.1.1 255.255.255.0', 'interface loopback1', 'ip address 10.3.1.1 255.255.255.0',
    'router eigrp 100', 'network 172.16.0.0', 'network 10.0.0.0', ...(autoSummary ? ['auto-summary'] : ['no auto-summary'])]);
  return c;
}

test('automatic summarization collapses discontiguous classful routes at a major-network boundary', () => {
  const c = classfulBoundary(true);
  const routes = c.show('r1', 'show ip route eigrp');
  has(routes, 'D        10.0.0.0/8', 'the remote subnets are summarized to their classful major network');
  lacks(routes, '10.2.1.0/24', 'component subnet is suppressed');
  lacks(routes, '10.3.1.0/24', 'second component subnet is suppressed');
  has(c.show('r2', 'show ip route'), 'D        10.0.0.0/8 is a summary, Null0', 'originating router installs a discard route');
});

test('no auto-summary preserves specific routes and does not create a classful discard route', () => {
  const c = classfulBoundary(false);
  const routes = c.show('r1', 'show ip route eigrp');
  has(routes, '10.2.1.0/24', 'specific subnet remains advertised');
  has(routes, '10.3.1.0/24', 'second specific subnet remains advertised');
  lacks(routes, '10.0.0.0/8', 'no classful summary is advertised');
  lacks(c.show('r2', 'show ip route'), '10.0.0.0/8 is a summary, Null0', 'no automatic discard route is installed');
});

test('auto-summary does not summarize across interfaces in the same classful major network', () => {
  const c = triangle();
  c.cfg('r3', ['interface loopback1', 'ip address 10.3.1.1 255.255.255.0', 'router eigrp 100', 'network 10.0.0.0', 'auto-summary']);
  const routes = c.show('r1', 'show ip route eigrp');
  has(routes, '10.3.0.0/24', 'same-major-network route keeps its specific mask');
  lacks(routes, '10.0.0.0/8', 'same classful major network does not trigger a summary');
});

test('interface summary replaces components and installs a Null0 discard route', () => {
  const c = triangle();
  c.cfg('r3', ['interface loopback1', 'ip address 10.3.1.1 255.255.255.0', 'router eigrp 100', 'network 10.0.0.0', 'interface eth0', 'ip summary-address eigrp 100 10.3.0.0 255.255.252.0']);
  const r1 = c.show('r1', 'show ip route eigrp');
  has(r1, 'D        10.3.0.0/22 [90/3072] via 10.0.13.3, eth1', 'the summary arrives on the summarised interface');
  has(c.show('r3', 'show ip route'), 'D        10.3.0.0/22 is a summary, Null0', 'the summarising router installs the discard route');
  has(c.show('r3', 'show running-config'), ' ip summary-address eigrp 100 10.3.0.0 255.255.252.0', 'running-config');
});

test('redistribution: static uses its interface metric, OSPF needs a seed metric', () => {
  const c = triangle();
  c.cfg('r3', ['ip route 172.16.0.0 255.255.0.0 10.3.0.254', 'router eigrp 100', 'redistribute static']);
  has(c.show('r1', 'show ip route eigrp'), 'D EX     172.16.0.0/16 [170/3072] via 10.0.13.3', 'external route with distance 170');
  has(c.show('r3', 'show ip eigrp topology'), 'via Rstatic (2816/0)', 'topology marks it Rstatic');
  c.cfg('r2', ['interface eth2', 'ip ospf 1 area 0', 'router eigrp 100', 'redistribute ospf 1']);
  c.cfg('r3', ['interface eth2', 'ip ospf 1 area 0']);
  c.cfg('r2', ['router eigrp 100', 'redistribute ospf 1 metric 100000 10 255 1 1500']);
  has(c.show('r2', 'show running-config'), ' redistribute ospf 1 metric 100000 10 255 1 1500', 'running-config keeps the seed metric');
});

test('administrative distance: internal EIGRP 90 beats OSPF 110', () => {
  const c = triangle();
  for (const d of ['r1', 'r2', 'r3']) c.cfg(d, ['router ospf 1', 'network 10.0.0.0 0.255.255.255 area 0']);
  eq(routes(c.net, 'r1', '10.3.0.0/24')[0].proto, 'eigrp', 'EIGRP wins');
  c.cfg('r1', ['router eigrp 100', 'distance eigrp 120 170']);
  eq(routes(c.net, 'r1', '10.3.0.0/24')[0].proto, 'ospf', 'raising the EIGRP distance hands the prefix to OSPF');
});

test('automatic summarization is configurable and visible in protocol state', () => {
  const c = triangle();
  c.on('r1'); c.run('enable'); c.run('configure terminal');
  eq(c.run('router eigrp 100').code, 0, 'enter router eigrp');
  eq(c.run('auto-summary').code, 0, 'enable automatic summarization');
  c.run('end');
  has(c.show('r1', 'show running-config'), ' auto-summary', 'running-config records auto-summary');
  has(c.show('r1', 'show ip protocols'), 'Automatic summarization is in effect', 'protocol state reports enabled');
  c.cfg('r1', ['router eigrp 100', 'no auto-summary']);
  lacks(c.show('r1', 'show running-config'), ' auto-summary', 'default no-auto-summary is omitted');
  has(c.show('r1', 'show ip protocols'), 'Automatic summarization is not in effect', 'protocol state reports disabled');
  c.on('r1'); c.run('enable'); c.run('configure terminal');
  eq(c.run('router eigrp CORP').code, 1, 'rejects switching to named mode while classic AS is already active');
  c.run('end');
  c.cfg('r1', ['router eigrp 100', 'eigrp router-id 1.1.1.1', 'variance 3', 'eigrp stub connected summary', 'interface eth0', 'delay 20', 'ip hello-interval eigrp 100 10', 'ip hold-time eigrp 100 30']);
  const run = c.show('r1', 'show running-config');
  for (const l of ['router eigrp 100', ' eigrp router-id 1.1.1.1', ' network 10.0.0.0 0.255.255.255', ' variance 3', ' eigrp stub connected summary', ' delay 20', ' ip hello-interval eigrp 100 10', ' ip hold-time eigrp 100 30']) has(run, l, 'running-config keeps' + l);
  has(c.show('r2', 'show ip eigrp neighbors'), '10.0.12.1               eth0                     30', 'the neighbor uses r1\'s hold time');
  has(c.show('r1', 'show ip protocols'), 'Metric weight K1=1, K2=0, K3=1, K4=0, K5=0', 'show ip protocols');
});

test('EIGRP redistribution route-map filters and tags external routes', () => {
  const c = triangle();
  c.cfg('r3', ['ip route 172.16.0.0 255.255.0.0 10.3.0.254',
    'route-map BLOCK-STATIC deny 10', 'match tag 0',
    'router eigrp 100', 'redistribute static route-map BLOCK-STATIC']);
  eq(routes(c.net, 'r1', '172.16.0.0/16').some(r => r.proto === 'eigrp'), false, 'deny route-map prevents the static route entering EIGRP');
  c.cfg('r3', ['route-map TAG-STATIC permit 10', 'match tag 0', 'set tag 65020',
    'router eigrp 100', 'redistribute static route-map TAG-STATIC']);
  const learned = routes(c.net, 'r1', '172.16.0.0/16').find(r => r.proto === 'eigrp');
  eq(learned && learned.tag, 65020, 'route-map sets the external route tag and it survives EIGRP propagation');
  const run = c.show('r3', 'show running-config');
  has(run, 'redistribute static route-map TAG-STATIC', 'running-config retains EIGRP redistribution policy');
});

test('OSPF-to-EIGRP redistribution denies previously tagged routes but permits and retags new routes', () => {
  const c = triangle();
  c.cfg('r3', ['interface eth1', 'ip ospf 1 area 0',
    'interface loopback1', 'ip address 172.17.1.1 255.255.255.0', 'ip ospf 1 area 0',
    'ip route 172.16.0.0 255.255.0.0 10.0.23.254',
    'route-map TAG-STATIC permit 10', 'set tag 65010',
    'router ospf 1', 'redistribute static subnets route-map TAG-STATIC']);
  c.cfg('r2', ['interface eth1', 'ip ospf 1 area 0',
    'route-map BLOCK-RETURN deny 10', 'match tag 65010',
    'route-map BLOCK-RETURN permit 20', 'set tag 65020',
    'router eigrp 100', 'redistribute ospf 1 metric 100000 10 255 1 1500 route-map BLOCK-RETURN']);

  const returned = routes(c.net, 'r1', '172.16.0.0/16').filter(r => r.proto === 'eigrp');
  eq(returned.length, 0, 'OSPF external route tagged 65010 is not fed back into EIGRP');
  const fresh = routes(c.net, 'r1', '172.17.1.1/32').find(r => r.proto === 'eigrp');
  eq(!!fresh, true, 'an untagged OSPF internal route remains eligible for redistribution');
  eq(fresh && fresh.tag, 65020, 'permitted route is retagged to mark its new redistribution domain');
  has(c.show('r2', 'show running-config'), 'redistribute ospf 1 metric 100000 10 255 1 1500 route-map BLOCK-RETURN',
    'running-config retains the loop-prevention policy');
});

test('named-mode EIGRP peers with classic EIGRP and configures af-interface and topology base', () => {
  const net = { devices: { r1: router('r1'), r2: router('r2'), r3: router('r3') },
    links: [link('r1', 'eth0', 'r2', 'eth0'), link('r1', 'eth1', 'r3', 'eth0'), link('r2', 'eth1', 'r3', 'eth1')] };
  const inner = makeCLI(net, 'r1'), c = { net, on: d => inner.on(d), run: l => inner.run(l) };
  c.cfg = (dev, cmds) => { c.on(dev); for (const l of ['enable', 'configure terminal', ...cmds, 'end']) { const r = c.run(l); if (r.code) throw new Error(dev + '# ' + l + ' -> ' + r.out); } };
  c.show = (dev, q) => { c.on(dev); c.run('enable'); return c.run(q).out; };

  c.cfg('r1', ['interface eth0', 'ip address 10.0.12.1 255.255.255.0',
    'interface eth1', 'ip address 10.0.13.1 255.255.255.0', 'delay 3',
    'interface eth2', 'ip address 10.1.0.1 255.255.255.0',
    'key chain NAMED-KEYS', 'key 1', 'key-string LabPass1', 'exit', 'exit',
    'router eigrp CORP', 'address-family ipv4 unicast autonomous-system 100',
    'eigrp router-id 1.1.1.1', 'network 10.0.0.0 0.255.255.255',
    'af-interface eth2', 'passive-interface', 'exit-af-interface',
    'af-interface eth0', 'authentication mode md5', 'authentication key-chain NAMED-KEYS', 'hello-interval 10', 'hold-time 30', 'exit-af-interface',
    'topology base', 'variance 2', 'exit-af-topology',
    'exit-address-family']);

  c.cfg('r2', ['key chain CLASSIC-KEYS', 'key 1', 'key-string LabPass1', 'exit', 'exit',
    'interface eth0', 'ip address 10.0.12.2 255.255.255.0', 'ip authentication mode eigrp 100 md5', 'ip authentication key-chain eigrp 100 CLASSIC-KEYS',
    'interface eth1', 'ip address 10.0.23.2 255.255.255.0',
    'interface eth2', 'ip address 10.2.0.1 255.255.255.0',
    'router eigrp 100', 'network 10.0.0.0']);

  c.cfg('r3', ['interface eth0', 'ip address 10.0.13.3 255.255.255.0',
    'interface eth1', 'ip address 10.0.23.3 255.255.255.0',
    'interface eth2', 'ip address 10.3.0.1 255.255.255.0',
    'router eigrp 100', 'network 10.0.0.0']);

  eq(M.EIGRP.neighbors(c.net, 'r1').length, 2, 'named-mode router forms adjacencies with both classic neighbors');
  eq(routes(c.net, 'r1', '10.3.0.0/24').length, 2, 'topology base variance 2 enables unequal-cost load sharing');
  const passiveIf = M.EIGRP.interfaces(c.net, 'r1').find(x => x.name === 'eth2');
  eq(passiveIf && passiveIf.passive, true, 'af-interface passive-interface sets passive state');
  has(c.show('r1', 'show ip protocols'), 'EIGRP-IPv4 VR(CORP) Address-Family Topology(base) AS(100)', 'show ip protocols reflects named mode');
  const run = c.show('r1', 'show running-config');
  for (const l of ['router eigrp CORP', ' address-family ipv4 unicast autonomous-system 100', '  af-interface eth0', '   authentication mode md5', '   authentication key-chain NAMED-KEYS', '  topology base', '   variance 2']) {
    has(run, l, 'running-config emits ' + l);
  }
});

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total.`);
if (failed) process.exit(1);
