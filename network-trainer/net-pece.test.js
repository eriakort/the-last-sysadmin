#!/usr/bin/env node
// BGP between PE and CE inside a VRF: sessions, VPNv4 export of CE routes,
// AS paths across the provider, as-override and allowas-in.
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


// CEs run BGP to their PE instead of static routes.
function peCe(c, asA1 = 65101, asA2 = 65102) {
  ldp(c); both(c);
  for (const [pe, n] of [['pe1', 1], ['pe2', 2]]) c.cfg(pe, ['no ip route vrf A 172.16.' + n + '.0 255.255.255.0 192.168.' + n + '.2', 'router bgp 65000', 'address-family ipv4 vrf A', 'no redistribute static',
    'neighbor 192.168.' + n + '.2 remote-as ' + (n === 1 ? asA1 : asA2), 'neighbor 192.168.' + n + '.2 activate']);
  for (const [ce, n, as] of [['ce1', 1, asA1], ['ce2', 2, asA2]]) c.cfg(ce, ['no ip route 0.0.0.0 0.0.0.0 192.168.' + n + '.1', 'router bgp ' + as, 'neighbor 192.168.' + n + '.1 remote-as 65000', 'network 172.16.' + n + '.0 mask 255.255.255.0']);
}
const bgpPath = (c, dev, cidr) => { const r = M.allRoutes(c.net, dev).find(x => x.proto === 'bgp' && M.ipStr(x.dest) + '/' + x.mask === cidr); return r ? r.asPath.join(' ') : null; };

test('eBGP between PE and CE: CE routes cross the provider with their AS path', () => {
  const c = lab(); peCe(c);
  has(c.show('pe1', 'show ip bgp vpnv4 vrf A summary'), '192.168.1.2     4        65101  1', 'PE sees its CE and one prefix');
  has(c.show('pe1', 'show ip route vrf A'), 'B        172.16.1.0/24 [20/0] via 192.168.1.2', 'CE route in the VRF (eBGP, distance 20)');
  has(c.show('pe1', 'show ip route vrf A'), 'B        172.16.2.0/24 [200/0] via 2.2.2.2', 'remote CE route over VPNv4');
  eq(bgpPath(c, 'ce1', '172.16.2.0/24'), '65000 65102', 'ce1 sees the remote site behind the provider AS');
  eq(pathOf(c, 'h1', '172.16.2.10'), 'h1 > ce1 > pe1 > p > pe2 > ce2 > h2', 'end to end');
  has(c.show('pe1', 'show ip bgp vpnv4 vrf A'), '172.16.1.0/24    192.168.1.2', 'CE route with the CE as next hop');
  has(c.show('pe1', 'show ip bgp vpnv4 vrf A'), '65102 i', 'remote route keeps its AS path');
  has(c.show('ce1', 'show ip bgp summary'), '192.168.1.1', 'the CE side session');
  has(c.show('pe1', 'show running-config'), ' address-family ipv4 vrf A\n  neighbor 192.168.1.2 remote-as 65101\n  neighbor 192.168.1.2 activate', 'running-config');
});

test('both sites in one AS: the loop check drops them until as-override or allowas-in', () => {
  const c = lab(); peCe(c, 65100, 65100);
  eq(bgpPath(c, 'ce1', '172.16.2.0/24'), null, 'ce1 drops 172.16.2.0/24: its own AS is in the path');
  eq(M.ping(c.net, 'h1', ip('172.16.2.10')).ok, false, 'so the sites cannot reach each other');
  c.cfg('pe1', ['router bgp 65000', 'address-family ipv4 vrf A', 'neighbor 192.168.1.2 as-override']);
  c.cfg('pe2', ['router bgp 65000', 'address-family ipv4 vrf A', 'neighbor 192.168.2.2 as-override']);
  eq(bgpPath(c, 'ce1', '172.16.2.0/24'), '65000 65000', 'as-override replaces the customer AS');
  eq(pathOf(c, 'h1', '172.16.2.10'), 'h1 > ce1 > pe1 > p > pe2 > ce2 > h2', 'end to end');
  has(c.show('pe1', 'show running-config'), '  neighbor 192.168.1.2 as-override', 'running-config');
  const d = lab(); peCe(d, 65100, 65100);
  d.cfg('ce1', ['router bgp 65100', 'neighbor 192.168.1.1 allowas-in']); d.cfg('ce2', ['router bgp 65100', 'neighbor 192.168.2.1 allowas-in']);
  eq(bgpPath(d, 'ce1', '172.16.2.0/24'), '65000 65100', 'allowas-in on the CE accepts its own AS');
  has(d.show('ce1', 'show running-config'), ' neighbor 192.168.1.1 allowas-in', 'running-config');
  d.on('ce1'); d.run('enable'); d.run('configure terminal'); d.run('router bgp 65100');
  has(d.run('neighbor 192.168.1.1 as-override').out, 'address-family ipv4 vrf', 'as-override belongs on the PE');
});

test('a wrong remote-as keeps the PE-CE session down', () => {
  const c = lab(); peCe(c);
  c.cfg('pe1', ['router bgp 65000', 'address-family ipv4 vrf A', 'neighbor 192.168.1.2 remote-as 65999']);
  has(c.show('pe1', 'show ip bgp vpnv4 vrf A summary'), 'Idle (remote-as 65999 but peer is AS 65101)', 'reason');
  eq(bgpPath(c, 'ce2', '172.16.1.0/24'), null, 'site 1 disappears at site 2');
});

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total.`);
if (failed) process.exit(1);
