#!/usr/bin/env node
// MPLS: LDP neighbors and labels, LSPs, and MPLS L3VPN (VPNv4, route
// targets, VRF import/export, OSPF as the PE-CE protocol).
const M = require('./net-model'); const { ip } = M;
const { makeCLI } = require('./net-cli');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name + '\n      ' + e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
const has = (s, sub, m) => { if (!String(s).includes(sub)) throw new Error(`${m}: ${JSON.stringify(String(s).slice(0, 900))} lacks ${JSON.stringify(sub)}`); };
const lacks = (s, sub, m) => { if (String(s).includes(sub)) throw new Error(`${m}: output still contains ${JSON.stringify(sub)}`); };
const link = (a, ai, b, bi) => ({ a: [a, ai], b: [b, bi], up: true });
const router = id => ({ id, kind: 'router', ifaces: { eth0: { up: true }, eth1: { up: true }, eth2: { up: true } }, routes: [], acls: [], nat: [] });
const host = (id, a, gw) => ({ id, kind: 'host', ifaces: { eth0: { ip: ip(a), mask: 24, up: true } }, routes: [{ dest: 0, mask: 0, via: ip(gw) }] });

// Customer A: h1 - ce1 - [pe1 - p - pe2] - ce2 - h2. Customer B uses the
// same addresses on ceb1/ceb2.
function lab() {
  const ids = ['pe1', 'p', 'pe2', 'ce1', 'ce2', 'ceb1', 'ceb2'];
  const net = { devices: Object.fromEntries(ids.map(id => [id, router(id)])), links: [
    link('pe1', 'eth0', 'p', 'eth0'), link('p', 'eth1', 'pe2', 'eth0'),
    link('pe1', 'eth1', 'ce1', 'eth0'), link('pe2', 'eth1', 'ce2', 'eth0'), link('pe1', 'eth2', 'ceb1', 'eth0'), link('pe2', 'eth2', 'ceb2', 'eth0'),
    link('h1', 'eth0', 'ce1', 'eth1'), link('h2', 'eth0', 'ce2', 'eth1'), link('hb1', 'eth0', 'ceb1', 'eth1'), link('hb2', 'eth0', 'ceb2', 'eth1')] };
  Object.assign(net.devices, { h1: host('h1', '172.16.1.10', '172.16.1.1'), h2: host('h2', '172.16.2.10', '172.16.2.1'), hb1: host('hb1', '172.16.1.10', '172.16.1.1'), hb2: host('hb2', '172.16.2.10', '172.16.2.1') });
  const inner = makeCLI(net, 'pe1'), c = { net, on: d => inner.on(d), run: l => inner.run(l) };
  c.cfg = (dev, cmds) => { c.on(dev); for (const l of ['enable', 'configure terminal', ...cmds, 'end']) { const r = c.run(l); if (r.code) throw new Error(dev + '# ' + l + ' -> ' + r.out); } };
  c.show = (dev, q) => { c.on(dev); c.run('enable'); return c.run(q).out; };
  const core = (dev, lo, ifs) => c.cfg(dev, ['interface loopback0', 'ip address ' + lo + ' 255.255.255.255', ...ifs.flatMap(([i, a]) => ['interface ' + i, 'ip address ' + a + ' 255.255.255.252']),
    'router ospf 1', 'network 10.0.0.0 0.255.255.255 area 0', 'network ' + lo + ' 0.0.0.0 area 0']);
  core('pe1', '1.1.1.1', [['eth0', '10.0.13.1']]);
  core('p', '3.3.3.3', [['eth0', '10.0.13.2'], ['eth1', '10.0.23.1']]);
  core('pe2', '2.2.2.2', [['eth0', '10.0.23.2']]);
  const ce = (dev, wan, gw, lan) => c.cfg(dev, ['interface eth0', 'ip address ' + wan + ' 255.255.255.252', 'interface eth1', 'ip address ' + lan + ' 255.255.255.0', 'ip route 0.0.0.0 0.0.0.0 ' + gw]);
  ce('ce1', '192.168.1.2', '192.168.1.1', '172.16.1.1'); ce('ce2', '192.168.2.2', '192.168.2.1', '172.16.2.1');
  // Customer B reuses A's addresses; the CLI refuses a duplicate address anywhere in the lab, so set them directly.
  for (const [d, wan, gw, lan] of [['ceb1', '192.168.1.2', '192.168.1.1', '172.16.1.1'], ['ceb2', '192.168.2.2', '192.168.2.1', '172.16.2.1']])
    Object.assign(net.devices[d], { ifaces: { eth0: { ip: ip(wan), mask: 30, up: true }, eth1: { ip: ip(lan), mask: 24, up: true } }, routes: [{ dest: 0, mask: 0, via: ip(gw) }] });
  return c;
}
const ldp = c => { for (const d of ['pe1', 'p', 'pe2']) c.cfg(d, ['router ospf 1', 'mpls ldp autoconfig']); };
// PE: VRFs A (RT 65000:1) and B (RT 65000:2), static routes to the CE LANs, VPNv4 to the other PE.
function vpn(c, pe, peer, n) {
  c.cfg(pe, ['vrf definition A', 'rd 65000:1' + n, 'address-family ipv4', 'route-target both 65000:1', 'exit-address-family',
    'vrf definition B', 'rd 65000:2' + n, 'address-family ipv4', 'route-target both 65000:2', 'exit-address-family',
    'interface eth1', 'vrf forwarding A', 'ip address 192.168.' + n + '.1 255.255.255.252', 'interface eth2', 'vrf forwarding B', 'ip address 192.168.' + n + '.1 255.255.255.252',
    'ip route vrf A 172.16.' + n + '.0 255.255.255.0 192.168.' + n + '.2', 'ip route vrf B 172.16.' + n + '.0 255.255.255.0 192.168.' + n + '.2',
    'router bgp 65000', 'no bgp default ipv4-unicast', 'neighbor ' + peer + ' remote-as 65000', 'neighbor ' + peer + ' update-source loopback0',
    'address-family vpnv4', 'neighbor ' + peer + ' activate', 'exit-address-family',
    'address-family ipv4 vrf A', 'redistribute connected', 'redistribute static', 'exit-address-family',
    'address-family ipv4 vrf B', 'redistribute connected', 'redistribute static', 'exit-address-family']);
}
const both = c => { vpn(c, 'pe1', '2.2.2.2', 1); vpn(c, 'pe2', '1.1.1.1', 2); };
const pathOf = (c, a, b) => { const r = M.ping(c.net, a, ip(b)); return r.ok ? r.forward.path.join(' > ') : 'FAIL: ' + r.reason; };

test('LDP forms over the core and binds labels; the penultimate hop pops', () => {
  const c = lab();
  eq(c.show('pe1', 'show mpls ldp neighbor'), '', 'no LDP before it is enabled');
  c.cfg('pe1', ['interface eth0', 'mpls ip']);
  eq(M.MPLS.neighbors(c.net, 'pe1').length, 0, 'one side only: no hello adjacency');
  c.cfg('p', ['interface eth0', 'mpls ip', 'interface eth1', 'mpls ip']); c.cfg('pe2', ['interface eth0', 'mpls ip']);
  const n = c.show('pe1', 'show mpls ldp neighbor');
  has(n, 'Peer LDP Ident: 3.3.3.3:0; Local LDP Ident 1.1.1.1:0', 'LDP session to p');
  has(n, 'eth0, Src IP addr: 10.0.13.2', 'discovery source');
  has(c.show('p', 'show mpls forwarding-table'), 'Pop Label  2.2.2.2/32', 'p pops toward pe2 (implicit-null)');
  const fib = c.show('pe1', 'show mpls forwarding-table');
  const row = fib.split('\n').find(l => l.includes('2.2.2.2/32'));
  has(row, 'eth0', 'pe1 label-switches to 2.2.2.2 via eth0');
  if (!/^\d+\s+\d+\s+2\.2\.2\.2\/32/.test(row)) throw new Error('pe1 should push a label for 2.2.2.2/32: ' + row);
  has(c.show('pe1', 'show mpls interfaces'), 'eth0                   Yes (ldp)', 'show mpls interfaces');
  has(c.show('pe1', 'show running-config'), 'interface eth0\n', 'running-config');
  has(c.show('pe1', 'show running-config'), ' mpls ip', 'mpls ip in running-config');
});

test('mpls ldp autoconfig enables LDP on OSPF interfaces; a missing transport route stops the session', () => {
  const c = lab(); ldp(c);
  eq(M.MPLS.neighbors(c.net, 'p').filter(n => n.up).length, 2, 'p peers with both PEs');
  has(c.show('p', 'show running-config'), ' mpls ldp autoconfig\n', 'running-config');
  c.cfg('pe2', ['router ospf 1', 'no network 2.2.2.2 0.0.0.0 area 0']);
  has(c.show('p', 'show mpls ldp discovery'), 'LDP Id: 2.2.2.2:0; no route', 'discovery sees pe2 but cannot reach its LDP router ID');
  lacks(c.show('p', 'show mpls ldp neighbor'), '2.2.2.2:0', 'no session with pe2');
  c.cfg('pe2', ['mpls ldp router-id eth0 force']);
  has(c.show('p', 'show mpls ldp neighbor'), 'Peer LDP Ident: 10.0.23.2:0', 'router ID on a reachable interface fixes it');
});

test('MPLS L3VPN: VPNv4 routes import by route target and traffic is label-switched', () => {
  const c = lab(); ldp(c); both(c);
  has(c.show('pe1', 'show bgp vpnv4 unicast all summary'), '2.2.2.2         4        65000  4', 'VPNv4 session: connected and static routes of VRFs A and B');
  has(c.show('pe1', 'show ip route vrf A'), 'B        172.16.2.0/24 [200/0] via 2.2.2.2', 'remote site in VRF A');
  const tbl = c.show('pe1', 'show ip bgp vpnv4 all');
  has(tbl, 'Route Distinguisher: 65000:11 (default for vrf A)', 'RD section');
  has(tbl, ' *>i 172.16.2.0/24', 'imported route');
  eq(pathOf(c, 'h1', '172.16.2.10'), 'h1 > ce1 > pe1 > p > pe2 > ce2 > h2', 'customer A, end to end');
  eq(pathOf(c, 'hb1', '172.16.2.10'), 'hb1 > ceb1 > pe1 > p > pe2 > ceb2 > hb2', 'customer B, same addresses, its own sites');
  has(c.show('p', 'show ip route'), '2.2.2.2', 'p knows the PEs');
  lacks(c.show('p', 'show ip route'), '172.16.', 'but no customer routes: a BGP-free core');
  has(c.show('pe1', 'show mpls forwarding-table vrf A'), '172.16.1.0/24[V]', 'VPN label for the local site');
  const run = c.show('pe1', 'show running-config');
  has(run, 'vrf definition A\n rd 65000:11\n !\n address-family ipv4\n  route-target export 65000:1\n  route-target import 65000:1\n exit-address-family', 'VRF route targets');
  has(run, ' no bgp default ipv4-unicast', 'no default ipv4');
  has(run, ' address-family vpnv4\n  neighbor 2.2.2.2 activate\n  neighbor 2.2.2.2 send-community extended\n exit-address-family', 'vpnv4 block');
  has(run, ' address-family ipv4 vrf A\n  redistribute connected\n  redistribute static\n exit-address-family', 'vrf block');
});

test('without labels the VPN breaks; route targets keep customers apart', () => {
  const c = lab(); both(c);
  const r = M.ping(c.net, 'h1', ip('172.16.2.10'));
  eq(r.ok, false, 'no LDP: no LSP');
  has(r.reason, 'MPLS: pe1 has no outgoing label for 2.2.2.2/32', 'the reason names the missing label');
  ldp(c);
  c.cfg('pe2', ['vrf definition B', 'address-family ipv4', 'no route-target import 65000:2', 'route-target import 65000:1']);
  has(c.show('pe2', 'show ip route vrf B'), 'B        172.16.1.0/24 [200/0] via 1.1.1.1', 'pe2 VRF B now imports A\'s route instead of B\'s');
  const lost = M.ping(c.net, 'hb2', ip('172.16.1.10'));
  eq(lost.forward.path.join(' > '), 'hb2 > ceb2 > pe2 > p > pe1 > ce1 > h1', 'B\'s traffic lands at customer A');
  has(lost.reason, 'delivered to h2', 'and A answers to its own host with that address');
});

test('OSPF between PE and CE: redistribution both ways', () => {
  const c = lab(); ldp(c); both(c);
  c.cfg('ce2', ['no ip route 0.0.0.0 0.0.0.0 192.168.2.1', 'router ospf 1', 'network 172.16.2.0 0.0.0.255 area 0', 'network 192.168.2.0 0.0.0.3 area 0']);
  c.cfg('pe2', ['no ip route vrf A 172.16.2.0 255.255.255.0 192.168.2.2', 'router ospf 20 vrf A', 'network 192.168.2.0 0.0.0.3 area 0', 'redistribute bgp 65000 subnets', 'exit',
    'router bgp 65000', 'address-family ipv4 vrf A', 'redistribute ospf 20']);
  has(c.show('ce2', 'show ip route'), '172.16.1.0/24', 'the CE learns the remote site from OSPF');
  has(c.show('pe1', 'show ip route vrf A'), 'B        172.16.2.0/24 [200/', 'pe1 learns the OSPF site over VPNv4');
  eq(pathOf(c, 'h1', '172.16.2.10'), 'h1 > ce1 > pe1 > p > pe2 > ce2 > h2', 'end to end');
  has(c.show('pe2', 'show running-config'), ' address-family ipv4 vrf A\n  redistribute connected\n  redistribute static\n  redistribute ospf 20', 'running-config');
});

test('refusals: VRF neighbor options, address families and switches', () => {
  const c = lab(); both(c);
  c.on('pe1'); c.run('enable'); c.run('configure terminal'); c.run('router bgp 65000'); c.run('address-family ipv4 vrf A');
  has(c.run('neighbor 192.168.1.2 update-source loopback0').out, 'not simulated inside a VRF', 'VRF neighbor options outside the model');
  c.run('exit-address-family');
  has(c.run('address-family ipv4 vrf C').out, 'VRF C not configured', 'unknown VRF');
  has(c.run('address-family vpnv6').out, 'not simulated', 'vpnv6');
  const net = { devices: { sw: { id: 'sw', kind: 'switch', ipRouting: true, ifaces: { Gi1: { up: true } }, routes: [] } }, links: [] };
  const s = makeCLI(net, 'sw'); s.run('enable'); s.run('configure terminal'); s.run('interface Gi1');
  eq(s.run('mpls ip').code, 1, 'a Catalyst access/distribution switch in this simulator does not offer MPLS');
});

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total.`);
if (failed) process.exit(1);
