#!/usr/bin/env node
// MST (802.1s): VLAN-to-instance mapping, per-instance roots, the region
// check and its pending-edit configuration mode.
const M = require('./net-model');
const { makeCLI } = require('./net-cli');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name + '\n      ' + e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
const has = (s, sub, m) => { if (!String(s).includes(sub)) throw new Error(`${m}: ${JSON.stringify(String(s).slice(0, 800))} lacks ${JSON.stringify(sub)}`); };
const sw = id => ({ id, kind: 'switch', vlans: [1, 10, 20], ifaces: { p1: { up: true, mode: 'trunk' }, p2: { up: true, mode: 'trunk' } } });
// Triangle: sw1-sw2, sw2-sw3, sw3-sw1.
function lab() {
  const net = { devices: { sw1: sw('sw1'), sw2: sw('sw2'), sw3: sw('sw3') }, links: [
    { a: ['sw1', 'p1'], b: ['sw2', 'p1'], up: true }, { a: ['sw2', 'p2'], b: ['sw3', 'p1'], up: true }, { a: ['sw3', 'p2'], b: ['sw1', 'p2'], up: true }] };
  const inner = makeCLI(net, 'sw1'), c = { net, on: d => inner.on(d), run: l => inner.run(l) };
  c.cfg = (dev, cmds) => { c.on(dev); for (const l of ['enable', 'configure terminal', ...cmds, 'end']) { const r = c.run(l); if (r.code) throw new Error(dev + '# ' + l + ' -> ' + r.out); } };
  c.show = (dev, q) => { c.on(dev); c.run('enable'); return c.run(q).out; };
  return c;
}
const region = ['spanning-tree mode mst', 'spanning-tree mst configuration', 'name CAMPUS', 'revision 1', 'instance 1 vlan 10', 'instance 2 vlan 20', 'exit'];
const root = (c, vlan) => M.spanningTree(c.net, vlan).switches.sw3.root;
const blocked = (c, vlan) => Object.entries(M.spanningTree(c.net, vlan).switches).flatMap(([id, s]) => Object.entries(s.ports).filter(([, p]) => p.state === 'blocking').map(([p]) => id + '/' + p)).join(',');

test('one region, two instances: each VLAN group gets its own root and blocked port', () => {
  const c = lab();
  for (const d of ['sw1', 'sw2', 'sw3']) c.cfg(d, region);
  c.cfg('sw1', ['spanning-tree mst 1 priority 4096']); c.cfg('sw2', ['spanning-tree mst 2 root primary']);
  eq(root(c, 10), 'sw1', 'instance 1 (VLAN 10) root'); eq(root(c, 20), 'sw2', 'instance 2 (VLAN 20) root');
  if (blocked(c, 10) === blocked(c, 20)) throw new Error('the instances should block different links: ' + blocked(c, 10));
  const s = c.show('sw3', 'show spanning-tree mst 2');
  has(s, '##### MST2    vlans mapped:   20', 'instance header');
  has(s, 'Root          address sw2  priority      24576', 'instance root');
  has(c.show('sw1', 'show spanning-tree mst configuration'), 'Name      [CAMPUS]\nRevision  1     Instances configured 3', 'region');
  has(c.show('sw1', 'show spanning-tree mst configuration'), '1         10', 'mapping');
  has(c.show('sw1', 'show running-config'), 'spanning-tree mode mst\n!\nspanning-tree mst configuration\n name CAMPUS\n revision 1\n instance 1 vlan 10\n instance 2 vlan 20\n!\nspanning-tree mst 1 priority 4096', 'running-config');
  has(c.show('sw1', 'show spanning-tree vlan 20'), 'MST0002 (VLAN 20)', 'show spanning-tree in MST mode');
});

test('a region mismatch puts every VLAN on the CIST', () => {
  const c = lab();
  for (const d of ['sw1', 'sw2', 'sw3']) c.cfg(d, region);
  c.cfg('sw2', ['spanning-tree mst 2 priority 4096', 'spanning-tree mst 0 priority 61440']);
  eq(root(c, 20), 'sw2', 'sw2 is root of instance 2');
  c.cfg('sw3', ['spanning-tree mst configuration', 'revision 2', 'exit']);
  eq(root(c, 20), 'sw1', 'revision mismatch: VLAN 20 follows the CIST, whose root is sw1');
  has(c.show('sw2', 'show spanning-tree mst 2'), 'region boundary', 'the instance view says why');
});

test('MST configuration mode edits are pending until exit; abort discards them', () => {
  const c = lab();
  c.on('sw1'); c.run('enable'); c.run('configure terminal'); c.run('spanning-tree mode mst'); c.run('spanning-tree mst configuration'); c.run('instance 1 vlan 10,20');
  has(c.run('show pending').out, '1         10,20', 'pending shows the edit');
  eq(M.mstInstanceOf(c.net.devices.sw1, 20), 0, 'not applied yet');
  c.run('abort');
  eq(M.mstInstanceOf(c.net.devices.sw1, 20), 0, 'abort discards');
  c.run('spanning-tree mst configuration'); c.run('instance 1 vlan 10-20'); c.run('instance 2 vlan 20'); c.run('end');
  eq(M.mstInstanceOf(c.net.devices.sw1, 20), 2, 'a VLAN moves to the instance it was mapped to last');
  eq(M.mstInstanceOf(c.net.devices.sw1, 15), 1, 'ranges');
});

test('priority rules and routers', () => {
  const c = lab();
  c.on('sw1'); c.run('enable'); c.run('configure terminal');
  has(c.run('spanning-tree mst 1 priority 5000').out, 'increments of 4096', 'priority step');
  has(c.run('spanning-tree mst 1 cost 10').out, 'is an interface command', 'port cost belongs on the interface');
  const net = { devices: { r: { id: 'r', kind: 'router', ifaces: {}, routes: [] } }, links: [] };
  const r = makeCLI(net, 'r'); r.run('enable'); r.run('configure terminal');
  eq(r.run('spanning-tree mst configuration').code, 1, 'routers have no spanning tree');
});

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total.`);
if (failed) process.exit(1);
