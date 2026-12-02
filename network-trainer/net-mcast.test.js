#!/usr/bin/env node
// IP multicast: IGMP membership, PIM neighbors, RPF, PIM-SM with a static
// RP, SSM with IGMPv3, dense mode, and multicast ping on IOS.
const M = require('./net-model'); const { ip } = M;
const { makeCLI } = require('./net-cli');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name + '\n      ' + e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
const has = (s, sub, m) => { if (!String(s).includes(sub)) throw new Error(`${m}: ${JSON.stringify(String(s).slice(0, 900))} lacks ${JSON.stringify(sub)}`); };
const f = (a, p, x = {}) => ({ ip: ip(a), mask: p, up: true, ...x });
const rt = (d, m, v) => ({ dest: ip(d), mask: m, via: ip(v) });

// src - r1 - r2 (RP, Loopback0 2.2.2.2) - r3 - rcv
function lab() {
  const net = { devices: {
    src: { id: 'src', kind: 'host', ifaces: { eth0: f('10.1.0.10', 24) }, routes: [rt('0.0.0.0', 0, '10.1.0.1')] },
    rcv: { id: 'rcv', kind: 'host', ifaces: { eth0: f('10.3.0.10', 24) }, routes: [rt('0.0.0.0', 0, '10.3.0.1')], mcastJoins: [{ group: '239.1.1.1' }, { group: '232.1.1.1', source: '10.1.0.10' }] },
    r1: { id: 'r1', kind: 'router', ifaces: { eth0: f('10.1.0.1', 24), eth1: f('10.0.12.1', 30) }, routes: [rt('0.0.0.0', 0, '10.0.12.2')], acls: [] },
    r2: { id: 'r2', kind: 'router', ifaces: { eth0: f('10.0.12.2', 30), eth1: f('10.0.23.1', 30), Loopback0: f('2.2.2.2', 32, { kind: 'loopback' }) }, routes: [rt('10.1.0.0', 24, '10.0.12.1'), rt('10.3.0.0', 24, '10.0.23.2')], acls: [] },
    r3: { id: 'r3', kind: 'router', ifaces: { eth0: f('10.0.23.2', 30), eth1: f('10.3.0.1', 24) }, routes: [rt('0.0.0.0', 0, '10.0.23.1')], acls: [] } },
    links: [{ a: ['src', 'eth0'], b: ['r1', 'eth0'], up: true }, { a: ['r1', 'eth1'], b: ['r2', 'eth0'], up: true }, { a: ['r2', 'eth1'], b: ['r3', 'eth0'], up: true }, { a: ['r3', 'eth1'], b: ['rcv', 'eth0'], up: true }],
    mcastSources: [{ dev: 'src', group: '239.1.1.1' }, { dev: 'src', group: '232.1.1.1' }] };
  const inner = makeCLI(net, 'r1'), c = { net, on: d => inner.on(d), run: l => inner.run(l) };
  c.cfg = (dev, cmds) => { c.on(dev); for (const l of ['enable', 'configure terminal', ...cmds, 'end']) { const r = c.run(l); if (r.code) throw new Error(dev + '# ' + l + ' -> ' + r.out); } };
  c.show = (dev, q) => { c.on(dev); c.run('enable'); return c.run(q).out; };
  return c;
}
const pim = (c, mode = 'sparse', rp = true) => {
  c.cfg('r1', ['ip multicast-routing', ...(rp ? ['ip pim rp-address 2.2.2.2'] : []), 'interface eth0', 'ip pim ' + mode + '-mode', 'interface eth1', 'ip pim ' + mode + '-mode']);
  c.cfg('r2', ['ip multicast-routing', ...(rp ? ['ip pim rp-address 2.2.2.2'] : []), 'interface eth0', 'ip pim ' + mode + '-mode', 'interface eth1', 'ip pim ' + mode + '-mode', 'interface loopback0', 'ip pim ' + mode + '-mode']);
  c.cfg('r3', ['ip multicast-routing', ...(rp ? ['ip pim rp-address 2.2.2.2'] : []), 'interface eth0', 'ip pim ' + mode + '-mode', 'interface eth1', 'ip pim ' + mode + '-mode']);
};
const got = (c, g) => (M.MCAST.deliver(c.net, 'src', ip(g)).find(d => d.receiver === 'rcv') || { ok: false, reason: 'no receiver state' });

test('PIM sparse mode with a static RP delivers the group', () => {
  const c = lab();
  eq(got(c, '239.1.1.1').ok, false, 'nothing without multicast routing');
  pim(c);
  const d = got(c, '239.1.1.1');
  eq(d.ok, true, 'delivered: ' + d.reason); eq(d.mode, 'sparse', 'sparse mode');
  has(c.show('r2', 'show ip pim neighbor'), '10.0.12.1         eth0', 'r2 sees r1');
  has(c.show('r2', 'show ip pim neighbor'), '10.0.23.2         eth1', 'and r3');
  has(c.show('r3', 'show ip igmp groups'), '239.1.1.1       eth1               rcv', 'IGMP membership');
  const mr = c.show('r3', 'show ip mroute 239.1.1.1');
  has(mr, '(*, 239.1.1.1), RP 2.2.2.2, flags: SC\n  Incoming interface: eth0, RPF nbr 10.0.23.1\n  Outgoing interface list:\n    eth1, Forward/Sparse', 'shared tree on the last hop');
  has(mr, '(10.1.0.10, 239.1.1.1), flags: T', 'switched to the source tree');
  has(c.show('r1', 'show ip mroute 239.1.1.1'), '(10.1.0.10, 239.1.1.1), flags: FT\n  Incoming interface: eth0', 'first hop registers');
  has(c.show('r3', 'show ip rpf 10.1.0.10'), 'RPF interface: eth0\n  RPF neighbor: ? (10.0.23.1)', 'RPF');
  has(c.show('r3', 'show ip pim rp mapping'), 'RP: 2.2.2.2', 'RP mapping');
  const run = c.show('r2', 'show running-config');
  has(run, 'ip multicast-routing', 'global'); has(run, 'ip pim rp-address 2.2.2.2', 'rp'); has(run, ' ip pim sparse-mode', 'interface');
});

test('RPF and RP problems are reported where they happen', () => {
  const c = lab(); pim(c);
  c.cfg('r2', ['interface eth1', 'no ip pim sparse-mode']);
  has(got(c, '239.1.1.1').reason, 'r3: RPF neighbor 10.0.23.1 (r2) is not a PIM neighbor on eth0', 'missing PIM on the RPF neighbor');
  c.cfg('r2', ['interface eth1', 'ip pim sparse-mode']); c.cfg('r1', ['no ip pim rp-address 2.2.2.2']);
  has(got(c, '239.1.1.1').reason, 'r1 (first hop) has no RP to register with', 'first hop without an RP');
  c.cfg('r1', ['ip pim rp-address 3.3.3.3']);
  has(got(c, '239.1.1.1').reason, 'RP mismatch', 'different RPs');
  c.on('r1'); c.run('enable'); c.run('configure terminal');
  has(c.run('ip pim bidir-enable').out, 'not simulated', 'bidir refused');
});

test('SSM needs IGMPv3 on the receiver segment, and no RP', () => {
  const c = lab(); pim(c, 'sparse', false);
  for (const d of ['r1', 'r2', 'r3']) c.cfg(d, ['ip pim ssm default']);
  has(got(c, '232.1.1.1').reason, 'runs IGMPv2', 'IGMPv2 cannot carry the source');
  c.cfg('r3', ['interface eth1', 'ip igmp version 3']);
  const d = got(c, '232.1.1.1');
  eq(d.ok, true, 'SSM delivered: ' + d.reason); eq(d.mode, 'ssm', 'ssm');
  has(c.show('r3', 'show ip mroute 232.1.1.1'), '(10.1.0.10, 232.1.1.1), flags: sT', 'only (S,G) state');
  eq(got(c, '239.1.1.1').ok, false, 'ASM groups still need an RP');
});

test('dense mode floods along the RPF path', () => {
  const c = lab(); pim(c, 'dense', false);
  eq(got(c, '239.1.1.1').ok, true, 'dense mode delivers without an RP');
  has(c.show('r3', 'show ip pim interface'), 'v2/D', 'dense interfaces');
});

test('ping a group from IOS: routers that joined it reply', () => {
  const c = lab(); pim(c);
  c.cfg('r3', ['interface eth1', 'ip igmp join-group 239.2.2.2']);
  c.on('r1'); c.run('enable');
  has(c.run('ping 239.2.2.2').out, 'Reply to request 0 from 10.3.0.1', 'reply');
  has(c.show('r3', 'show running-config'), ' ip igmp join-group 239.2.2.2', 'running-config');
  c.on('r1'); c.run('enable'); c.run('configure terminal'); c.run('no ip multicast-routing'); c.run('interface eth0');
  has(c.run('ip pim sparse-mode').out, 'WARNING: "ip multicast-routing" is not configured', 'IOS warning');
});


test('BSR: a bootstrap router floods the candidate RP to every PIM router', () => {
  const c = lab(); pim(c, 'sparse', false);
  eq(got(c, '239.1.1.1').ok, false, 'no RP yet');
  c.cfg('r2', ['ip pim bsr-candidate loopback0', 'ip pim rp-candidate loopback0']);
  const d = got(c, '239.1.1.1');
  eq(d.ok, true, 'delivered: ' + d.reason);
  has(c.show('r3', 'show ip pim rp mapping'), 'RP 2.2.2.2 (?), v2\n    Info source: 2.2.2.2 (?), via bootstrap', 'learned via bootstrap');
  has(c.show('r1', 'show ip pim bsr-router'), 'BSR address: 2.2.2.2', 'BSR known on r1');
  has(c.show('r2', 'show running-config'), 'ip pim bsr-candidate Loopback0', 'running-config');
});

test('a dynamic RP beats a static one unless override', () => {
  const c = lab(); pim(c, 'sparse', false);
  c.cfg('r2', ['ip pim bsr-candidate loopback0', 'ip pim rp-candidate loopback0']);
  c.cfg('r3', ['ip pim rp-address 9.9.9.9']);
  eq(got(c, '239.1.1.1').ok, true, 'the BSR-learned RP wins over a wrong static one');
  has(c.show('r3', 'show ip pim rp mapping'), 'RP in use: 2.2.2.2 (bootstrap)', 'which RP is in use');
  c.cfg('r3', ['ip pim rp-address 9.9.9.9 override']);
  eq(got(c, '239.1.1.1').ok, false, 'override forces the wrong static RP');
  has(c.show('r3', 'show running-config'), 'ip pim rp-address 9.9.9.9 override', 'running-config');
});

test('Auto-RP needs dense flooding: sparse-mode networks need the listener', () => {
  const c = lab(); pim(c, 'sparse', false);
  c.cfg('r2', ['ip pim send-rp-announce loopback0 scope 16', 'ip pim send-rp-discovery loopback0 scope 16']);
  has(got(c, '239.1.1.1').reason, 'has no RP', 'pure sparse mode: the discovery never reaches r1 and r3');
  has(c.show('r3', 'show ip pim autorp'), 'no discovery received', 'the Auto-RP view says why');
  for (const d of ['r1', 'r2', 'r3']) c.cfg(d, ['ip pim autorp listener']);
  eq(got(c, '239.1.1.1').ok, true, 'autorp listener floods 224.0.1.39/40 over sparse interfaces');
  has(c.show('r3', 'show ip pim rp mapping'), 'elected via Auto-RP', 'learned via Auto-RP');
  const e = lab(); pim(e, 'sparse-dense', false);
  e.cfg('r2', ['ip pim send-rp-announce loopback0 scope 16', 'ip pim send-rp-discovery loopback0 scope 16']);
  eq(got(e, '239.1.1.1').ok, true, 'sparse-dense mode works too');
  has(e.show('r3', 'show ip pim interface'), 'v2/SD', 'sparse-dense interfaces');
  e.cfg('r2', ['ip pim bsr-candidate loopback0', 'ip pim rp-candidate loopback0']);
  has(e.show('r3', 'show ip pim rp mapping'), 'both Auto-RP and BSR', 'both methods at once is reported');
  eq(got(e, '239.1.1.1').mode, 'dense', 'with no usable RP, sparse-dense interfaces fall back to dense mode');
});

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total.`);
if (failed) process.exit(1);
