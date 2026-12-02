#!/usr/bin/env node
// Spanning-tree path costs and port priority: the 802.1D election by root
// path cost, sender bridge ID and port IDs; port speed, per-VLAN and per-MST
// costs; short and long cost methods.
const M = require('./net-model');
const { makeCLI } = require('./net-cli');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name + '\n      ' + e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
const has = (s, sub, m) => { if (!String(s).includes(sub)) throw new Error(`${m}: ${JSON.stringify(String(s).slice(0, 800))} lacks ${JSON.stringify(sub)}`); };
const sw = (id, ports = ['p1', 'p2', 'p3']) => ({ id, kind: 'switch', vlans: [1, 10, 20], ifaces: Object.fromEntries(ports.map(p => [p, { up: true, mode: 'trunk' }])) });
const L = (a, ap, b, bp) => ({ a: [a, ap], b: [b, bp], up: true });
function lab(devs, links) {
  const net = { devices: Object.fromEntries(devs.map(d => [d.id, d])), links };
  const inner = makeCLI(net, devs[0].id), c = { net, on: d => inner.on(d), run: l => inner.run(l) };
  c.cfg = (dev, cmds) => { c.on(dev); for (const l of ['enable', 'configure terminal', ...cmds, 'end']) { const r = c.run(l); if (r.code) throw new Error(dev + '# ' + l + ' -> ' + r.out); } };
  c.show = (dev, q) => { c.on(dev); c.run('enable'); return c.run(q).out; };
  c.cfg(devs[0].id, ['spanning-tree vlan 1 priority 4096', 'spanning-tree vlan 10 priority 4096', 'spanning-tree vlan 20 priority 4096']);
  return c;
}
// sw1 (root) - sw2, sw1 - sw3, sw2 - sw3
const triangle = () => lab([sw('sw1'), sw('sw2'), sw('sw3')], [L('sw1', 'p1', 'sw2', 'p1'), L('sw1', 'p2', 'sw3', 'p1'), L('sw2', 'p2', 'sw3', 'p2')]);
const st = (c, id, vlan = 1) => M.spanningTree(c.net, vlan).switches[id];

test('equal gigabit links: direct root ports, the higher bridge ID blocks the cross link', () => {
  const c = triangle();
  eq(st(c, 'sw3').rootPort, 'p1', 'sw3 root port'); eq(st(c, 'sw3').cost, 4, 'one gigabit hop costs 4');
  eq(st(c, 'sw3').ports.p2.role, 'alternate', 'sw3 blocks toward sw2');
  eq(st(c, 'sw2').ports.p2.role, 'designated', 'sw2 is designated on the cross link');
});

test('a slow link loses to two fast hops', () => {
  const c = triangle();
  c.cfg('sw1', ['interface p2', 'speed 100']); c.cfg('sw3', ['interface p1', 'speed 100']);
  eq(st(c, 'sw3').rootPort, 'p2', 'sw3 now reaches the root through sw2');
  eq(st(c, 'sw3').cost, 8, '4 + 4 beats 19');
  eq(st(c, 'sw3').ports.p1.role, 'alternate', 'the 100 Mbit/s link blocks at sw3');
  has(c.show('sw3', 'show spanning-tree vlan 1'), 'Root path cost: 8 via p2', 'show spanning-tree');
  has(c.show('sw3', 'show spanning-tree vlan 1'), 'p1  alternate  blocking  to sw1/p2  cost 19  128.1', 'port row with cost and port ID');
  c.cfg('sw3', ['interface p2', 'spanning-tree cost 100']);
  eq(st(c, 'sw3').rootPort, 'p1', 'raising the cost on sw3 p2 moves the root port back');
  has(c.show('sw3', 'show running-config'), 'interface p2\n', 'running-config');
  has(c.show('sw3', 'show running-config'), ' spanning-tree cost 100', 'cost in running-config');
  has(c.show('sw3', 'show running-config'), ' speed 100', 'speed in running-config');
});

test('parallel links: the upstream switch\'s port priority picks the root port', () => {
  const c = lab([sw('sw1'), sw('sw2')], [L('sw1', 'p1', 'sw2', 'p1'), L('sw1', 'p3', 'sw2', 'p3')]);
  eq(st(c, 'sw2').rootPort, 'p1', 'lower sender port ID (128.1) wins');
  c.cfg('sw2', ['interface p3', 'spanning-tree port-priority 64']);
  eq(st(c, 'sw2').rootPort, 'p1', 'priority on the receiving switch does not matter here');
  c.cfg('sw1', ['interface p3', 'spanning-tree port-priority 64']);
  eq(st(c, 'sw2').rootPort, 'p3', 'priority on the sending (designated) port does');
  c.on('sw1'); c.run('enable'); c.run('configure terminal'); c.run('interface p1');
  has(c.run('spanning-tree port-priority 100').out, 'increments of 16', 'priority steps');
});

test('per-VLAN costs, the long method, and EtherChannel', () => {
  const c = triangle();
  c.cfg('sw3', ['interface p1', 'spanning-tree vlan 20 cost 50']);
  eq(st(c, 'sw3', 20).rootPort, 'p2', 'VLAN 20 goes via sw2'); eq(st(c, 'sw3', 10).rootPort, 'p1', 'VLAN 10 is unchanged');
  has(c.show('sw3', 'show running-config'), ' spanning-tree vlan 20 cost 50', 'per-VLAN cost line');
  for (const d of ['sw1', 'sw2', 'sw3']) c.cfg(d, ['spanning-tree pathcost method long']);
  eq(st(c, 'sw3', 10).cost, 20000, 'long method: gigabit costs 20000');
  eq(M.stpDefaultCost(2000, false), 3, 'short method for a 2-gigabit bundle (approximate)');
  eq(M.stpDefaultCost(10000, true), 2000, 'long method: 10 Gbit/s');
  const e = lab([sw('sw1'), sw('sw2')], [L('sw1', 'p1', 'sw2', 'p1'), L('sw1', 'p2', 'sw2', 'p2')]);
  for (const d of ['sw1', 'sw2']) { e.net.devices[d].ifaces.p1.channelGroup = 1; e.net.devices[d].ifaces.p2.channelGroup = 1; }
  eq(st(e, 'sw2').cost, 3, 'a 2 x 1G bundle costs 3 with the short method');
});

test('MST: costs per instance', () => {
  const c = triangle();
  for (const d of ['sw1', 'sw2', 'sw3']) c.cfg(d, ['spanning-tree mode mst', 'spanning-tree mst configuration', 'name A', 'instance 1 vlan 10', 'instance 2 vlan 20', 'exit']);
  c.cfg('sw1', ['spanning-tree mst 0-2 priority 4096']);
  eq(st(c, 'sw3', 10).cost, 20000, 'MST uses long costs');
  c.cfg('sw3', ['interface p1', 'spanning-tree mst 2 cost 50000']);
  eq(st(c, 'sw3', 20).rootPort, 'p2', 'instance 2 (VLAN 20) moves'); eq(st(c, 'sw3', 10).rootPort, 'p1', 'instance 1 stays');
  has(c.show('sw3', 'show spanning-tree mst 2'), 'port    p2  cost          40000', 'instance view');
  has(c.show('sw3', 'show running-config'), ' spanning-tree mst 2 cost 50000', 'running-config');
});

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total.`);
if (failed) process.exit(1);
