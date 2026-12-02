#!/usr/bin/env node
// OSPFv3 and EIGRP for IPv6: router IDs, link-local next hops, areas,
// costs, redistribution and administrative distance.
const M = require('./net-model');
const { makeCLI } = require('./net-cli');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name + '\n      ' + e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
const has = (s, sub, m) => { if (!String(s).includes(sub)) throw new Error(`${m}: ${JSON.stringify(String(s).slice(0, 700))} lacks ${JSON.stringify(sub)}`); };
const link = (a, ai, b, bi) => ({ a: [a, ai], b: [b, bi], up: true });
const router = id => ({ id, kind: 'router', ifaces: { eth0: { up: true }, eth1: { up: true }, eth2: { up: true } }, routes: [], routes6: [], acls: [] });
const host6 = (id, a, gw) => ({ id, kind: 'host', ifaces: { eth0: { ip6: a, mask6: 64, up: true } }, routes6: [{ dest: '::', prefix: 0, via: gw }] });
function lab() {
  const net = { devices: { r1: router('r1'), r2: router('r2'), r3: router('r3'), h1: host6('h1', '2001:db8:1::10', '2001:db8:1::1'), h3: host6('h3', '2001:db8:3::10', '2001:db8:3::1') },
    links: [link('r1', 'eth0', 'r2', 'eth0'), link('r2', 'eth1', 'r3', 'eth0'), link('h1', 'eth0', 'r1', 'eth2'), link('h3', 'eth0', 'r3', 'eth2')] };
  const inner = makeCLI(net, 'r1'), c = { net, on: d => inner.on(d), run: l => inner.run(l) };
  c.cfg = (dev, cmds) => { c.on(dev); for (const l of ['enable', 'configure terminal', ...cmds, 'end']) { const r = c.run(l); if (r.code) throw new Error(dev + '# ' + l + ' -> ' + r.out); } };
  c.show = (dev, q) => { c.on(dev); c.run('enable'); return c.run(q).out; };
  c.cfg('r1', ['ipv6 unicast-routing', 'interface eth0', 'ipv6 address 2001:db8:12::1/64', 'interface eth2', 'ipv6 address 2001:db8:1::1/64']);
  c.cfg('r2', ['ipv6 unicast-routing', 'interface eth0', 'ipv6 address 2001:db8:12::2/64', 'interface eth1', 'ipv6 address 2001:db8:23::2/64']);
  c.cfg('r3', ['ipv6 unicast-routing', 'interface eth0', 'ipv6 address 2001:db8:23::3/64', 'interface eth2', 'ipv6 address 2001:db8:3::1/64']);
  return c;
}
const ospf3 = c => {
  c.cfg('r1', ['ipv6 router ospf 1', 'exit', 'interface eth0', 'ipv6 ospf 1 area 0', 'interface eth2', 'ipv6 ospf 1 area 0']);
  c.cfg('r2', ['ipv6 router ospf 1', 'exit', 'interface eth0', 'ipv6 ospf 1 area 0', 'interface eth1', 'ipv6 ospf 1 area 1']);
  c.cfg('r3', ['ipv6 router ospf 1', 'exit', 'interface eth0', 'ipv6 ospf 1 area 1', 'interface eth2', 'ipv6 ospf 1 area 1']);
};

test('IPv6 routing protocols need ipv6 unicast-routing', () => {
  const net = { devices: { r9: router('r9') }, links: [] }, c = makeCLI(net, 'r9');
  c.run('enable'); c.run('configure terminal');
  has(c.run('ipv6 router ospf 1').out, 'IPv6 routing not enabled', 'OSPFv3');
  has(c.run('ipv6 router eigrp 10').out, 'IPv6 routing not enabled', 'EIGRP IPv6');
  has(c.run('router ospfv3 1').out, 'address-family mode is not simulated', 'OSPFv3 AF mode is refused honestly');
});

test('an IPv6-only OSPFv3 router needs a router ID', () => {
  const c = lab(); ospf3(c);
  has(c.show('r1', 'show ipv6 ospf'), '%OSPFv3-4-NORTRID', 'no IPv4 address, no router ID');
  eq(M.V6R.o3Neighbors(c.net, 'r1').length, 0, 'no neighbors without a router ID');
  for (const [d, id] of [['r1', '1.1.1.1'], ['r2', '2.2.2.2'], ['r3', '3.3.3.3']]) c.cfg(d, ['ipv6 router ospf 1', 'router-id ' + id]);
  has(c.show('r1', 'show ipv6 ospf neighbor'), '2.2.2.2           1   FULL/DR', 'adjacency over link-local');
  const n = M.V6R.o3Neighbors(c.net, 'r1')[0];
  eq(/^fe80::[0-9a-f]+:[0-9a-f]+ff:fe[0-9a-f]+:[0-9a-f]+$/.test(n.ll), true, 'the neighbor is known by its EUI-64 link-local address');
});

test('OSPFv3 intra- and inter-area routes use link-local next hops and carry traffic', () => {
  const c = lab(); ospf3(c);
  for (const [d, id] of [['r1', '1.1.1.1'], ['r2', '2.2.2.2'], ['r3', '3.3.3.3']]) c.cfg(d, ['ipv6 router ospf 1', 'router-id ' + id]);
  const r1 = c.show('r1', 'show ipv6 route ospf');
  has(r1, 'OI  2001:db8:3::/64 [110/3]', 'inter-area route through the ABR');
  has(r1, 'via fe80::', 'next hop is a link-local address');
  has(c.show('r2', 'show ipv6 route'), 'O   2001:db8:1::/64 [110/2]', 'intra-area route');
  eq(M.ping6(c.net, 'h1', '2001:db8:3::10').ok, true, 'IPv6 traffic follows OSPFv3');
  c.cfg('r3', ['ipv6 route 2001:db8:99::/48 2001:db8:3::10', 'ipv6 router ospf 1', 'redistribute static']);
  has(c.show('r1', 'show ipv6 route'), 'OE2 2001:db8:99::/48 [110/20]', 'redistributed static as OE2');
  c.cfg('r1', ['interface eth0', 'ipv6 ospf cost 50']);
  has(c.show('r1', 'show ipv6 route ospf'), 'OI  2001:db8:3::/64 [110/52]', 'interface cost changes the metric');
});

test('OSPFv3 neighbors do not need matching IPv6 subnets', () => {
  const c = lab(); ospf3(c);
  for (const [d, id] of [['r1', '1.1.1.1'], ['r2', '2.2.2.2'], ['r3', '3.3.3.3']]) c.cfg(d, ['ipv6 router ospf 1', 'router-id ' + id]);
  c.cfg('r2', ['interface eth0', 'no ipv6 address', 'ipv6 address 2001:db8:fff::2/64']);
  eq(M.V6R.o3Neighbors(c.net, 'r1').length, 1, 'the adjacency forms over link-local addresses');
});

test('EIGRP for IPv6: router ID, metric, shutdown, redistribution and distance', () => {
  const c = lab();
  for (const d of ['r1', 'r2', 'r3']) c.cfg(d, ['ipv6 router eigrp 10', 'exit', 'interface eth0', 'ipv6 eigrp 10', 'interface eth1', 'ipv6 eigrp 10', 'interface eth2', 'ipv6 eigrp 10']);
  has(c.show('r1', 'show ipv6 eigrp neighbors'), 'no router ID', 'IPv6-only EIGRP needs a router ID');
  for (const [d, id] of [['r1', '1.1.1.1'], ['r2', '2.2.2.2'], ['r3', '3.3.3.3']]) c.cfg(d, ['ipv6 router eigrp 10', 'eigrp router-id ' + id]);
  has(c.show('r1', 'show ipv6 eigrp neighbors'), 'Link-local address:\n    fe80::', 'neighbor by link-local address');
  has(c.show('r1', 'show ipv6 route eigrp'), 'D   2001:db8:3::/64 [90/3328]', 'classic metric over two gigabit hops');
  eq(M.ping6(c.net, 'h1', '2001:db8:3::10').ok, true, 'traffic follows EIGRP');
  has(c.show('r1', 'show ipv6 eigrp topology'), 'P 2001:db8:3::/64, 1 successors, FD is 3328', 'topology table');
  ospf3(c);
  for (const [d, id] of [['r1', '1.1.1.1'], ['r2', '2.2.2.2'], ['r3', '3.3.3.3']]) c.cfg(d, ['ipv6 router ospf 1', 'router-id ' + id]);
  has(c.show('r1', 'show ipv6 route'), 'D   2001:db8:3::/64 [90/', 'EIGRP (90) beats OSPFv3 (110)');
  c.cfg('r2', ['ipv6 router eigrp 10', 'shutdown']);
  has(c.show('r1', 'show ipv6 route'), 'OI  2001:db8:3::/64 [110/', 'with EIGRP shut down on r2, OSPFv3 takes over');
  c.cfg('r2', ['ipv6 router eigrp 10', 'no shutdown']);
  c.cfg('r3', ['ipv6 route 2001:db8:77::/48 2001:db8:3::10', 'ipv6 router eigrp 10', 'redistribute static']);
  has(c.show('r1', 'show ipv6 route eigrp'), 'EX  2001:db8:77::/48 [170/', 'external EIGRP route');
});

test('running-config keeps IPv6 routing configuration', () => {
  const c = lab(); ospf3(c);
  c.cfg('r1', ['ipv6 router ospf 1', 'router-id 1.1.1.1', 'passive-interface eth2', 'ipv6 router eigrp 10', 'eigrp router-id 1.1.1.1', 'interface eth0', 'ipv6 eigrp 10', 'ipv6 ospf cost 5', 'ipv6 address fe80::1 link-local']);
  const run = c.show('r1', 'show running-config');
  for (const l of ['ipv6 router ospf 1', ' router-id 1.1.1.1', ' passive-interface eth2', 'ipv6 router eigrp 10', ' eigrp router-id 1.1.1.1', ' ipv6 ospf 1 area 0', ' ipv6 ospf cost 5', ' ipv6 eigrp 10', ' ipv6 address fe80::1 link-local']) has(run, l, 'running-config keeps ' + l);
  eq(M.V6R.linkLocal(c.net, 'r1', 'eth0'), 'fe80::1', 'a configured link-local address replaces the EUI-64 one');
});

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total.`);
if (failed) process.exit(1);
