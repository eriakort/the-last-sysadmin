#!/usr/bin/env node
// DMVPN: NHRP registration, multicast mapping, phases 1/2/3 with EIGRP,
// OSPF network types on mGRE, and routing over point-to-point GRE.
const M = require('./net-model'); const { ip } = M;
const { makeCLI } = require('./net-cli');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name + '\n      ' + e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
const has = (s, sub, m) => { if (!String(s).includes(sub)) throw new Error(`${m}: ${JSON.stringify(String(s).slice(0, 700))} lacks ${JSON.stringify(sub)}`); };
const link = (a, ai, b, bi) => ({ a: [a, ai], b: [b, bi], up: true });
const router = id => ({ id, kind: 'router', ifaces: { eth0: { up: true }, eth1: { up: true }, eth2: { up: true } }, routes: [], acls: [] });
const host = (id, a, gw) => ({ id, kind: 'host', ifaces: { eth0: { ip: ip(a), mask: 24, up: true } }, routes: [{ dest: 0, mask: 0, via: ip(gw) }] });
function lab() {
  const net = { devices: { inet: router('inet'), hub: router('hub'), s1: router('s1'), s2: router('s2'), hq: host('hq', '10.0.0.10', '10.0.0.1'), h1: host('h1', '10.1.0.10', '10.1.0.1'), h2: host('h2', '10.2.0.10', '10.2.0.1') },
    links: [link('hub', 'eth0', 'inet', 'eth0'), link('s1', 'eth0', 'inet', 'eth1'), link('s2', 'eth0', 'inet', 'eth2'), link('hq', 'eth0', 'hub', 'eth1'), link('h1', 'eth0', 's1', 'eth1'), link('h2', 'eth0', 's2', 'eth1')] };
  const inner = makeCLI(net, 'hub'), c = { net, on: d => inner.on(d), run: l => inner.run(l) };
  c.cfg = (dev, cmds) => { c.on(dev); for (const l of ['enable', 'configure terminal', ...cmds, 'end']) { const r = c.run(l); if (r.code) throw new Error(dev + '# ' + l + ' -> ' + r.out); } };
  c.show = (dev, q) => { c.on(dev); c.run('enable'); return c.run(q).out; };
  c.cfg('inet', ['interface eth0', 'ip address 203.0.113.2 255.255.255.252', 'interface eth1', 'ip address 198.51.100.2 255.255.255.252', 'interface eth2', 'ip address 192.0.2.2 255.255.255.252']);
  const site = (d, wan, gw, lan) => c.cfg(d, ['interface eth0', 'ip address ' + wan + ' 255.255.255.252', 'interface eth1', 'ip address ' + lan + ' 255.255.255.0', 'ip route 0.0.0.0 0.0.0.0 ' + gw]);
  site('hub', '203.0.113.1', '203.0.113.2', '10.0.0.1'); site('s1', '198.51.100.1', '198.51.100.2', '10.1.0.1'); site('s2', '192.0.2.1', '192.0.2.2', '10.2.0.1');
  c.cfg('hub', ['interface tunnel 0', 'ip address 172.16.0.1 255.255.255.0', 'tunnel source eth0', 'tunnel mode gre multipoint', 'tunnel key 100',
    'ip nhrp network-id 1', 'ip nhrp authentication DMVPNkey', 'ip nhrp map multicast dynamic']);
  return c;
}
const spoke = (c, d, tip, mode) => c.cfg(d, ['interface tunnel 0', 'ip address ' + tip + ' 255.255.255.0', 'tunnel source eth0', 'tunnel key 100', 'ip nhrp network-id 1', 'ip nhrp authentication DMVPNkey', 'ip nhrp nhs 172.16.0.1',
  ...(mode === 'mgre' ? ['tunnel mode gre multipoint', 'ip nhrp map 172.16.0.1 203.0.113.1', 'ip nhrp map multicast 203.0.113.1'] : ['tunnel destination 203.0.113.1'])]);
const eigrp = (c, d) => c.cfg(d, ['router eigrp 100', 'network 10.0.0.0', 'network 172.16.0.0 0.0.0.255']);
const pathOf = (c, a, b) => { const r = M.ping(c.net, a, ip(b)); return r.ok ? r.forward.path.join(' > ') : 'FAIL: ' + r.reason; };

test('phase 1: spokes register, EIGRP needs split horizon off on the hub, traffic goes through the hub', () => {
  const c = lab(); spoke(c, 's1', '172.16.0.2'); spoke(c, 's2', '172.16.0.3');
  for (const d of ['hub', 's1', 's2']) eigrp(c, d);
  has(c.show('hub', 'show dmvpn'), 'Type:Hub, NHRP Peers:2', 'two spokes registered');
  has(c.show('s1', 'show ip nhrp nhs'), '172.16.0.1       RE', 'the NHS responds');
  eq(M.EIGRP.neighbors(c.net, 'hub').length, 2, 'the hub has two EIGRP neighbors over the tunnel');
  has(c.show('s1', 'show ip route eigrp'), '10.0.0.0/24', 'spokes learn the hub LAN');
  eq(/10\.2\.0\.0/.test(c.show('s1', 'show ip route eigrp')), false, 'split horizon on the hub hides the other spoke');
  c.cfg('hub', ['interface tunnel 0', 'no ip split-horizon eigrp 100']);
  has(c.show('s1', 'show ip route eigrp'), 'D        10.2.0.0/24 [90/', 'now the spokes learn each other');
  eq(pathOf(c, 'h1', '10.2.0.10'), 'h1 > s1 > hub > s2 > h2', 'phase 1 traffic hairpins through the hub');
});

test('phase 2: mGRE spokes and no next-hop-self go spoke to spoke', () => {
  const c = lab(); spoke(c, 's1', '172.16.0.2', 'mgre'); spoke(c, 's2', '172.16.0.3', 'mgre');
  for (const d of ['hub', 's1', 's2']) eigrp(c, d);
  c.cfg('hub', ['interface tunnel 0', 'no ip split-horizon eigrp 100', 'no ip next-hop-self eigrp 100']);
  has(c.show('s1', 'show ip route eigrp'), '10.2.0.0/24 [90/', 'route present');
  has(c.show('s1', 'show ip route eigrp'), 'via 172.16.0.3', 'next hop is the other spoke');
  eq(pathOf(c, 'h1', '10.2.0.10'), 'h1 > s1 > s2 > h2', 'traffic goes spoke to spoke');
  has(c.show('s1', 'show dmvpn'), '172.16.0.3', 'the spoke-to-spoke peer appears');
});

test('phase 3: redirect and shortcut bypass the hub while routes point at it', () => {
  const c = lab(); spoke(c, 's1', '172.16.0.2', 'mgre'); spoke(c, 's2', '172.16.0.3', 'mgre');
  for (const d of ['hub', 's1', 's2']) eigrp(c, d);
  c.cfg('hub', ['interface tunnel 0', 'no ip split-horizon eigrp 100']);
  eq(pathOf(c, 'h1', '10.2.0.10'), 'h1 > s1 > hub > s2 > h2', 'next-hop-self keeps traffic on the hub');
  c.cfg('hub', ['interface tunnel 0', 'ip nhrp redirect']);
  for (const d of ['s1', 's2']) c.cfg(d, ['interface tunnel 0', 'ip nhrp shortcut']);
  has(c.show('s1', 'show ip route eigrp'), 'via 172.16.0.1', 'the route still points to the hub');
  eq(pathOf(c, 'h1', '10.2.0.10'), 'h1 > s1 > s2 > h2', 'NHRP shortcut sends traffic direct');
});

test('missing multicast maps and NHRP authentication mismatches break DMVPN', () => {
  const c = lab(); spoke(c, 's1', '172.16.0.2', 'mgre');
  for (const d of ['hub', 's1']) eigrp(c, d);
  eq(M.EIGRP.neighbors(c.net, 'hub').length, 1, 'baseline adjacency');
  c.cfg('s1', ['interface tunnel 0', 'no ip nhrp map multicast 203.0.113.1']);
  eq(M.EIGRP.neighbors(c.net, 'hub').length, 0, 'without a multicast map the spoke cannot send hellos to the hub');
  c.cfg('s1', ['interface tunnel 0', 'ip nhrp map multicast 203.0.113.1', 'ip nhrp authentication wrong']);
  eq(M.nhrpTable(c.net, 'hub', 'Tunnel0').length, 0, 'an NHRP authentication mismatch blocks registration');
  has(c.show('s1', 'show dmvpn'), 'NHRP  I', 'the hub entry stays incomplete');
});

test('OSPF on mGRE: point-to-point fails with several spokes, point-to-multipoint works', () => {
  const c = lab(); spoke(c, 's1', '172.16.0.2', 'mgre'); spoke(c, 's2', '172.16.0.3', 'mgre');
  for (const d of ['hub', 's1', 's2']) c.cfg(d, ['router ospf 1', 'network 10.0.0.0 0.255.255.255 area 0', 'network 172.16.0.0 0.0.0.255 area 0']);
  has(M.OSPF.problems(c.net, 'hub').map(p => p.reason).join(), 'point-to-point network type with several neighbors', 'the default tunnel type cannot hold two spokes');
  for (const d of ['hub', 's1', 's2']) c.cfg(d, ['interface tunnel 0', 'ip ospf network point-to-multipoint']);
  has(c.show('hub', 'show ip ospf interface Tunnel0'), 'Network Type POINT_TO_MULTIPOINT', 'network type');
  has(c.show('hub', 'show ip ospf interface Tunnel0'), 'Hello 30, Dead 120', 'point-to-multipoint timers');
  has(c.show('s1', 'show ip route ospf'), '10.2.0.0/24', 'spokes learn each other');
  eq(pathOf(c, 'h1', '10.2.0.10'), 'h1 > s1 > hub > s2 > h2', 'point-to-multipoint routes through the hub');
});

test('OSPF over a point-to-point GRE tunnel across the Internet', () => {
  const c = lab();
  c.cfg('hub', ['no interface tunnel 0', 'interface tunnel 1', 'ip address 172.17.0.1 255.255.255.252', 'tunnel source eth0', 'tunnel destination 198.51.100.1', 'router ospf 1', 'network 10.0.0.0 0.255.255.255 area 0', 'network 172.17.0.0 0.0.0.3 area 0']);
  c.cfg('s1', ['interface tunnel 1', 'ip address 172.17.0.2 255.255.255.252', 'tunnel source eth0', 'tunnel destination 203.0.113.1', 'router ospf 1', 'network 10.0.0.0 0.255.255.255 area 0', 'network 172.17.0.0 0.0.0.3 area 0']);
  has(c.show('s1', 'show ip ospf neighbor'), 'FULL/  -', 'adjacency over GRE (point-to-point by default)');
  has(c.show('s1', 'show ip route ospf'), '10.0.0.0/24 [110/1001] via 172.17.0.1, Tunnel1', 'tunnel cost 1000 + LAN 1');
  eq(M.ping(c.net, 'h1', ip('10.0.0.10')).ok, true, 'LAN to LAN over the tunnel');
  const run = c.show('hub', 'show running-config');
  has(run, 'interface Tunnel1', 'running-config');
});

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total.`);
if (failed) process.exit(1);
