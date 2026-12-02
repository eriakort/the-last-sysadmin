#!/usr/bin/env node
// Routing inside VRFs: an OSPF process per VRF, overlapping customer
// addresses, and route leaking between a VRF and the global table.
const M = require('./net-model'); const { ip } = M;
const { makeCLI } = require('./net-cli');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name + '\n      ' + e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
const has = (s, sub, m) => { if (!String(s).includes(sub)) throw new Error(`${m}: ${JSON.stringify(String(s).slice(0, 700))} lacks ${JSON.stringify(sub)}`); };
const link = (a, ai, b, bi) => ({ a: [a, ai], b: [b, bi], up: true });
const f = (a, p, extra = {}) => ({ ip: ip(a), mask: p, up: true, ...extra });
const host = (id, a, gw) => ({ id, kind: 'host', ifaces: { eth0: f(a, 24) }, routes: [{ dest: 0, mask: 0, via: ip(gw) }] });
const ce = (id, wan, lan, ospfOn = true) => ({ id, kind: 'router', ifaces: { eth0: f(wan, 30, ospfOn ? { ospf: '0' } : {}), eth1: f(lan, 24, ospfOn ? { ospf: '0' } : {}) }, routes: [], acls: [],
  ospf: { processId: 1, networks: [{ address: ip('10.0.0.0'), wildcard: ip('0.255.255.255'), area: '0' }], passiveInterfaces: ['eth1'] } });
// One PE, two customers with identical addressing: sites 1 (10.1.0.0/24) and 2 (10.2.0.0/24).
function lab() {
  const net = { devices: {
    pe: { id: 'pe', kind: 'router', routes: [], acls: [], vrfs: { A: { rd: '65000:1', ipv4: true }, B: { rd: '65000:2', ipv4: true } }, ifaces: {
      eth0: f('10.0.1.1', 30, { vrf: 'A' }), eth1: f('10.0.2.1', 30, { vrf: 'A' }), eth2: f('10.0.1.1', 30, { vrf: 'B' }), eth3: f('10.0.2.1', 30, { vrf: 'B' }), eth4: f('203.0.113.1', 30) } },
    ceA1: ce('ceA1', '10.0.1.2', '10.1.0.1'), ceA2: ce('ceA2', '10.0.2.2', '10.2.0.1'), ceB1: ce('ceB1', '10.0.1.2', '10.1.0.1'), ceB2: ce('ceB2', '10.0.2.2', '10.2.0.1'),
    hA1: host('hA1', '10.1.0.10', '10.1.0.1'), hA2: host('hA2', '10.2.0.10', '10.2.0.1'), hB1: host('hB1', '10.1.0.10', '10.1.0.1'), hB2: host('hB2', '10.2.0.10', '10.2.0.1'),
    isp: { id: 'isp', kind: 'router', routes: [{ dest: ip('10.0.0.0'), mask: 8, via: ip('203.0.113.1') }], acls: [], ifaces: { eth0: f('203.0.113.2', 30), eth1: f('198.51.100.1', 24) } },
  }, links: [link('pe', 'eth0', 'ceA1', 'eth0'), link('pe', 'eth1', 'ceA2', 'eth0'), link('pe', 'eth2', 'ceB1', 'eth0'), link('pe', 'eth3', 'ceB2', 'eth0'), link('pe', 'eth4', 'isp', 'eth0'),
    link('hA1', 'eth0', 'ceA1', 'eth1'), link('hA2', 'eth0', 'ceA2', 'eth1'), link('hB1', 'eth0', 'ceB1', 'eth1'), link('hB2', 'eth0', 'ceB2', 'eth1')] };
  const inner = makeCLI(net, 'pe'), c = { net, on: d => inner.on(d), run: l => inner.run(l) };
  c.cfg = (dev, cmds) => { c.on(dev); for (const l of ['enable', 'configure terminal', ...cmds, 'end']) { const r = c.run(l); if (r.code) throw new Error(dev + '# ' + l + ' -> ' + r.out); } };
  c.show = (dev, q) => { c.on(dev); c.run('enable'); return c.run(q).out; };
  return c;
}
const vrfOspf = c => c.cfg('pe', ['router ospf 10 vrf A', 'network 10.0.0.0 0.255.255.255 area 0', 'exit', 'router ospf 20 vrf B', 'network 10.0.0.0 0.255.255.255 area 0']);
const pathOf = (c, a, b) => { const r = M.ping(c.net, a, ip(b)); return r.ok ? r.forward.path.join(' > ') : 'FAIL: ' + r.reason; };

test('an OSPF process per VRF peers with the customer routers', () => {
  const c = lab(); vrfOspf(c);
  has(c.show('pe', 'show ip ospf neighbor'), '(VRF A)', 'VRF A neighbors are listed');
  eq(M.ospfNeighbors(M.vrfNet(c.net), 'pe@A').length, 2, 'two CE neighbors in VRF A');
  has(c.show('pe', 'show ip route vrf A'), 'O        10.2.0.0/24 [110/2] via 10.0.2.2, eth1', 'VRF A learns site 2 over OSPF');
  has(c.show('ceA1', 'show ip route ospf'), '10.2.0.0/24', 'the CE learns the other site through the PE');
  const run = c.show('pe', 'show running-config');
  has(run, 'router ospf 10 vrf A\n network 10.0.0.0 0.255.255.255 area 0', 'running-config');
});

test('overlapping customer addresses stay separate', () => {
  const c = lab(); vrfOspf(c);
  eq(pathOf(c, 'hA1', '10.2.0.10'), 'hA1 > ceA1 > pe > ceA2 > hA2', 'customer A reaches its own site 2');
  eq(pathOf(c, 'hB1', '10.2.0.10'), 'hB1 > ceB1 > pe > ceB2 > hB2', 'customer B, same addresses, reaches its own site 2');
  has(c.show('pe', 'show ip route vrf B'), 'O        10.1.0.0/24 [110/2] via 10.0.1.2, eth2', 'VRF B has its own copy of 10.1.0.0/24');
});

test('route leaking: a VRF default route into the global table, and the return route', () => {
  const c = lab(); vrfOspf(c);
  c.cfg('ceA1', ['ip route 0.0.0.0 0.0.0.0 10.0.1.1']);
  c.cfg('ceB1', ['ip route 0.0.0.0 0.0.0.0 10.0.1.1']);
  eq(M.ping(c.net, 'hA1', ip('198.51.100.1')).ok, false, 'no leak yet');
  c.cfg('pe', ['ip route vrf A 0.0.0.0 0.0.0.0 203.0.113.2 global', 'ip route 10.1.0.0 255.255.255.0 eth0 10.0.1.2']);
  has(c.show('pe', 'show ip route vrf A'), 'S*       0.0.0.0/0 [1/0] via 203.0.113.2 (global)', 'the VRF default resolves in the global table');
  eq(pathOf(c, 'hA1', '198.51.100.1'), 'hA1 > ceA1 > pe > isp', 'customer A reaches the Internet');
  eq(M.ping(c.net, 'hB1', ip('198.51.100.1')).ok, false, 'customer B does not');
  has(c.show('pe', 'show running-config'), 'ip route vrf A 0.0.0.0 0.0.0.0 203.0.113.2 global', 'running-config keeps the leak');
  has(c.show('pe', 'show running-config'), 'ip route 10.1.0.0 255.255.255.0 eth0 10.0.1.2', 'and the return route');
});

test('a VRF OSPF process refuses the global process ID and unknown VRFs', () => {
  const c = lab();
  c.cfg('pe', ['router ospf 1', 'network 203.0.113.0 0.0.0.3 area 0']);
  c.on('pe'); c.run('enable'); c.run('configure terminal');
  has(c.run('router ospf 1 vrf A').out, 'is the global OSPF process', 'process 1 is global');
  has(c.run('router ospf 30 vrf C').out, 'VRF C not configured', 'unknown VRF');
});

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total.`);
if (failed) process.exit(1);
