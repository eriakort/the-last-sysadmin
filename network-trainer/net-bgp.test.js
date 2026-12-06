#!/usr/bin/env node
// BGP depth: sessions, attributes, best-path selection, policy, route
// reflection, aggregation and redistribution, driven through the IOS CLI.
const M = require('./net-model'); const { ip } = M;
const { makeCLI } = require('./net-cli');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name + '\n      ' + e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
const has = (s, sub, m) => { if (!String(s).includes(sub)) throw new Error(`${m}: ${JSON.stringify(String(s).slice(0, 700))} lacks ${JSON.stringify(sub)}`); };
const lacks = (s, sub, m) => { if (String(s).includes(sub)) throw new Error(`${m}: output still contains ${JSON.stringify(sub)}`); };
const link = (a, ai, b, bi) => ({ a: [a, ai], b: [b, bi], up: true });
const router = id => ({ id, kind: 'router', ifaces: { eth0: { up: true }, eth1: { up: true }, eth2: { up: true }, eth3: { up: true } }, routes: [], acls: [], nat: [] });
function lab(ids, links) {
  const net = { devices: Object.fromEntries(ids.map(id => [id, router(id)])), links };
  const inner = makeCLI(net, ids[0]);
  const c = { on: d => inner.on(d), run: l => inner.run(l), net };
  c.cfg = (dev, cmds) => { c.on(dev); for (const l of ['enable', 'configure terminal', ...cmds, 'end']) { const r = c.run(l); if (r.code) throw new Error(dev + '# ' + l + ' -> ' + r.out); } };
  c.show = (dev, q) => { c.on(dev); c.run('enable'); return c.run(q).out; };
  return c;
}
const best = (c, dev, cidr) => {
  const [a, p] = cidr.split('/');
  return M.BGP.table(c.net, dev).find(x => x.best && x.dest === ip(a) && x.mask === Number(p)) || null;
};
const session = (c, dev, peer) => M.bgpSessions(c.net, dev).find(s => M.ipStr(s.ip) === peer) || {};

// AS65001 r1 —iBGP over loopbacks (OSPF)— r2 ; r2 —eBGP— r3 (AS65002)
function ibgpLab() {
  const c = lab(['r1', 'r2', 'r3'], [link('r1', 'eth0', 'r2', 'eth0'), link('r2', 'eth1', 'r3', 'eth0')]);
  c.cfg('r1', ['interface eth0', 'ip address 10.0.12.1 255.255.255.0', 'interface loopback0', 'ip address 1.1.1.1 255.255.255.255', 'interface eth2', 'ip address 10.1.0.1 255.255.255.0',
    'router ospf 1', 'network 10.0.12.0 0.0.0.255 area 0', 'network 1.1.1.1 0.0.0.0 area 0',
    'router bgp 65001', 'neighbor 2.2.2.2 remote-as 65001', 'neighbor 2.2.2.2 update-source loopback0', 'network 10.1.0.0 mask 255.255.255.0']);
  c.cfg('r2', ['interface eth0', 'ip address 10.0.12.2 255.255.255.0', 'interface loopback0', 'ip address 2.2.2.2 255.255.255.255', 'interface eth1', 'ip address 192.0.2.1 255.255.255.252',
    'router ospf 1', 'network 10.0.12.0 0.0.0.255 area 0', 'network 2.2.2.2 0.0.0.0 area 0',
    'router bgp 65001', 'neighbor 1.1.1.1 remote-as 65001', 'neighbor 1.1.1.1 update-source loopback0', 'neighbor 192.0.2.2 remote-as 65002', 'network 192.0.2.0 mask 255.255.255.252']);
  c.cfg('r3', ['interface eth0', 'ip address 192.0.2.2 255.255.255.252', 'interface eth2', 'ip address 203.0.113.1 255.255.255.0',
    'router bgp 65002', 'neighbor 192.0.2.1 remote-as 65001', 'network 203.0.113.0 mask 255.255.255.0']);
  return c;
}
// r1 (AS65001) dual-homed to r2 (AS65002) and r3 (AS65003), which both reach r4 (AS65004).
function dualHomed() {
  const c = lab(['r1', 'r2', 'r3', 'r4'], [link('r1', 'eth0', 'r2', 'eth0'), link('r1', 'eth1', 'r3', 'eth0'), link('r2', 'eth1', 'r4', 'eth0'), link('r3', 'eth1', 'r4', 'eth1')]);
  c.cfg('r1', ['interface eth0', 'ip address 10.0.12.1 255.255.255.252', 'interface eth1', 'ip address 10.0.13.1 255.255.255.252', 'interface eth2', 'ip address 10.1.0.1 255.255.255.0',
    'router bgp 65001', 'neighbor 10.0.12.2 remote-as 65002', 'neighbor 10.0.13.2 remote-as 65003', 'network 10.1.0.0 mask 255.255.255.0']);
  c.cfg('r2', ['interface eth0', 'ip address 10.0.12.2 255.255.255.252', 'interface eth1', 'ip address 10.0.24.1 255.255.255.252',
    'router bgp 65002', 'neighbor 10.0.12.1 remote-as 65001', 'neighbor 10.0.24.2 remote-as 65004']);
  c.cfg('r3', ['interface eth0', 'ip address 10.0.13.2 255.255.255.252', 'interface eth1', 'ip address 10.0.34.1 255.255.255.252',
    'router bgp 65003', 'neighbor 10.0.13.1 remote-as 65001', 'neighbor 10.0.34.2 remote-as 65004']);
  c.cfg('r4', ['interface eth0', 'ip address 10.0.24.2 255.255.255.252', 'interface eth1', 'ip address 10.0.34.2 255.255.255.252', 'interface eth2', 'ip address 198.51.100.1 255.255.255.0',
    'router bgp 65004', 'neighbor 10.0.24.1 remote-as 65002', 'neighbor 10.0.34.1 remote-as 65003', 'network 198.51.100.0 mask 255.255.255.0']);
  return c;
}

test('iBGP over loopbacks needs update-source and next-hop-self', () => {
  const c = ibgpLab();
  eq(session(c, 'r1', '2.2.2.2').up, true, 'loopback peering with update-source comes up');
  const p = M.BGP.table(c.net, 'r1').find(x => x.dest === ip('203.0.113.0'));
  eq(p.valid, false, 'the eBGP next hop is unreachable inside AS 65001');
  has(c.show('r1', 'show ip bgp 203.0.113.0'), '192.0.2.2 (inaccessible) from 2.2.2.2', 'the detail view says the next hop is inaccessible');
  c.cfg('r2', ['router bgp 65001', 'no network 192.0.2.0 mask 255.255.255.252', 'neighbor 1.1.1.1 next-hop-self']);
  has(c.show('r1', 'show ip bgp'), ' *>i 203.0.113.0/24   2.2.2.2                  0    100      0 65002 i', 'next-hop-self makes the path usable');
  has(c.show('r1', 'show ip route bgp'), 'B        203.0.113.0/24 [200/0] via 10.0.12.2, eth0', 'iBGP routes resolve recursively, distance 200');
  c.cfg('r2', ['router bgp 65001', 'no neighbor 1.1.1.1 update-source loopback0']);
  has(session(c, 'r1', '2.2.2.2').reason, 'update-source', 'without update-source the peer sources from the wrong address');
});

test('session checks: remote-as, password, eBGP multihop and shutdown', () => {
  const c = dualHomed();
  eq(session(c, 'r1', '10.0.12.2').up, true, 'baseline eBGP session');
  c.cfg('r1', ['router bgp 65001', 'neighbor 10.0.12.2 remote-as 65009']);
  has(session(c, 'r1', '10.0.12.2').reason, 'peer is AS 65002', 'remote-as mismatch');
  c.cfg('r1', ['router bgp 65001', 'neighbor 10.0.12.2 remote-as 65002', 'neighbor 10.0.12.2 password S3cret']);
  has(session(c, 'r1', '10.0.12.2').reason, 'MD5 password mismatch', 'password on one side only');
  c.cfg('r2', ['router bgp 65002', 'neighbor 10.0.12.1 password S3cret']);
  eq(session(c, 'r1', '10.0.12.2').up, true, 'matching passwords');
  c.cfg('r2', ['router bgp 65002', 'neighbor 10.0.12.1 shutdown']);
  has(c.show('r1', 'show ip bgp summary'), 'Idle (peer shut the session down)', 'summary shows the shutdown');
  // eBGP between loopbacks two hops apart
  const d = lab(['a', 'b'], [link('a', 'eth0', 'b', 'eth0')]);
  d.cfg('a', ['interface eth0', 'ip address 10.9.0.1 255.255.255.252', 'interface loopback0', 'ip address 9.9.9.1 255.255.255.255', 'ip route 9.9.9.2 255.255.255.255 10.9.0.2',
    'router bgp 65101', 'neighbor 9.9.9.2 remote-as 65102', 'neighbor 9.9.9.2 update-source loopback0']);
  d.cfg('b', ['interface eth0', 'ip address 10.9.0.2 255.255.255.252', 'interface loopback0', 'ip address 9.9.9.2 255.255.255.255', 'ip route 9.9.9.1 255.255.255.255 10.9.0.1',
    'router bgp 65102', 'neighbor 9.9.9.1 remote-as 65101', 'neighbor 9.9.9.1 update-source loopback0']);
  has(session(d, 'a', '9.9.9.2').reason, 'ebgp-multihop', 'eBGP to a loopback needs multihop');
  d.cfg('a', ['router bgp 65101', 'neighbor 9.9.9.2 ebgp-multihop 2']);
  has(session(d, 'a', '9.9.9.2').reason, 'ebgp-multihop', 'one side is not enough');
  d.cfg('b', ['router bgp 65102', 'neighbor 9.9.9.1 ebgp-multihop 2']);
  eq(session(d, 'a', '9.9.9.2').up, true, 'multihop on both sides');
});

test('AS_PATH length decides, prepending moves traffic, and loops are rejected', () => {
  const c = dualHomed();
  const p = best(c, 'r1', '198.51.100.0/24');
  eq(M.BGP.asPathText(p), '65002 65004', 'equal length: lowest router ID / neighbor address wins');
  c.cfg('r4', ['route-map PREPEND permit 10', 'set as-path prepend 65004 65004', 'router bgp 65004', 'neighbor 10.0.24.1 route-map PREPEND out']);
  eq(M.BGP.asPathText(best(c, 'r1', '198.51.100.0/24')), '65003 65004', 'prepending toward AS65002 makes AS65003 shorter');
  has(c.show('r2', 'show ip bgp'), '65004 65004 65004 i', 'the prepended path is visible');
  eq(M.BGP.table(c.net, 'r1').filter(x => x.dest === ip('10.1.0.0') && x.src !== 'local').length, 0, 'r1 drops its own prefix coming back with 65001 in the path');
});

test('weight and local preference override the AS path', () => {
  const c = dualHomed();
  c.cfg('r1', ['router bgp 65001', 'neighbor 10.0.13.2 weight 200']);
  eq(best(c, 'r1', '198.51.100.0/24').fromIp, ip('10.0.13.2'), 'higher weight wins');
  c.cfg('r1', ['router bgp 65001', 'no neighbor 10.0.13.2 weight', 'ip prefix-list ISP4 seq 5 permit 198.51.100.0/24',
    'route-map FROM-R2 permit 10', 'match ip address prefix-list ISP4', 'set local-preference 250', 'route-map FROM-R2 permit 20',
    'router bgp 65001', 'neighbor 10.0.12.2 route-map FROM-R2 in']);
  const p = best(c, 'r1', '198.51.100.0/24');
  eq(p.localPref, 250, 'route-map sets local preference'); eq(p.fromIp, ip('10.0.12.2'), 'and the higher local preference wins');
  has(c.show('r1', 'show route-map FROM-R2'), 'route-map FROM-R2, permit, sequence 10\n  Match clauses:\n    ip address prefix-lists: ISP4\n  Set clauses:\n    local-preference 250', 'show route-map');
  c.cfg('r1', ['no route-map FROM-R2 permit 20']);
  eq(M.BGP.table(c.net, 'r1').filter(x => x.fromIp === ip('10.0.12.2') && x.dest !== ip('198.51.100.0')).length, 0, 'the implicit deny drops what the route-map does not permit');
});

test('MED is compared between paths from the same neighbouring AS', () => {
  const c = lab(['r1', 'r2', 'r3'], [link('r1', 'eth0', 'r2', 'eth0'), link('r1', 'eth1', 'r2', 'eth1'), link('r2', 'eth2', 'r3', 'eth0')]);
  c.cfg('r1', ['interface eth0', 'ip address 10.0.1.1 255.255.255.252', 'interface eth1', 'ip address 10.0.2.1 255.255.255.252',
    'router bgp 65001', 'neighbor 10.0.1.2 remote-as 65002', 'neighbor 10.0.2.2 remote-as 65002']);
  c.cfg('r2', ['interface eth0', 'ip address 10.0.1.2 255.255.255.252', 'interface eth1', 'ip address 10.0.2.2 255.255.255.252', 'interface eth2', 'ip address 10.2.0.1 255.255.255.0',
    'route-map MED50 permit 10', 'set metric 50', 'route-map MED10 permit 10', 'set metric 10',
    'router bgp 65002', 'neighbor 10.0.1.1 remote-as 65001', 'neighbor 10.0.2.1 remote-as 65001', 'network 10.2.0.0 mask 255.255.255.0',
    'neighbor 10.0.1.1 route-map MED50 out', 'neighbor 10.0.2.1 route-map MED10 out']);
  const p = best(c, 'r1', '10.2.0.0/24');
  eq(p.fromIp, ip('10.0.2.2'), 'lower MED wins'); eq(p.med, 10, 'MED value');
});

test('communities: send-community, no-export, community-lists and new-format display', () => {
  const c = ibgpLab();
  c.cfg('r2', ['router bgp 65001', 'no network 192.0.2.0 mask 255.255.255.252', 'neighbor 1.1.1.1 next-hop-self']);
  c.cfg('r3', ['route-map TAG permit 10', 'set community 65002:100 no-export', 'router bgp 65002', 'neighbor 192.0.2.1 route-map TAG out']);
  eq(best(c, 'r2', '203.0.113.0/24').communities.length, 0, 'without send-community nothing is carried');
  c.cfg('r3', ['router bgp 65002', 'neighbor 192.0.2.1 send-community']);
  has(c.show('r2', 'show ip bgp 203.0.113.0'), 'Community: 4259971172 no-export', 'old format prints the 32-bit value');
  c.cfg('r2', ['ip bgp-community new-format']);
  has(c.show('r2', 'show ip bgp 203.0.113.0'), 'Community: 65002:100 no-export', 'new-format prints aa:nn');
  eq(best(c, 'r1', '203.0.113.0/24').communities.length, 0, 'r2 does not send communities to r1 by default');
  c.cfg('r2', ['router bgp 65001', 'neighbor 1.1.1.1 send-community', 'ip community-list standard CUST permit 65002:100',
    'route-map LP permit 10', 'match community CUST', 'set local-preference 300', 'route-map LP permit 20', 'router bgp 65001', 'neighbor 192.0.2.2 route-map LP in']);
  eq(best(c, 'r1', '203.0.113.0/24').localPref, 300, 'a community-list match sets local preference, carried over iBGP');
  // no-export: an extra eBGP peer of r2 must not receive the route.
  c.net.devices.r4 = router('r4'); c.net.links.push(link('r2', 'eth2', 'r4', 'eth0'));
  c.cfg('r2', ['interface eth2', 'ip address 192.0.2.5 255.255.255.252', 'router bgp 65001', 'neighbor 192.0.2.6 remote-as 65005']);
  c.cfg('r4', ['interface eth0', 'ip address 192.0.2.6 255.255.255.252', 'router bgp 65005', 'neighbor 192.0.2.5 remote-as 65001']);
  eq(best(c, 'r4', '203.0.113.0/24'), null, 'no-export keeps the route inside AS 65001');
  eq(!!best(c, 'r4', '10.1.0.0/24'), true, 'other routes still reach the eBGP peer');
});

test('route reflector reflects client routes, and iBGP split horizon applies otherwise', () => {
  const c = lab(['rr', 'c1', 'c2'], [link('rr', 'eth0', 'c1', 'eth0'), link('rr', 'eth1', 'c2', 'eth0')]);
  c.cfg('rr', ['interface eth0', 'ip address 10.0.1.1 255.255.255.0', 'interface eth1', 'ip address 10.0.2.1 255.255.255.0',
    'router ospf 1', 'network 10.0.0.0 0.255.255.255 area 0', 'router bgp 65001', 'neighbor 10.0.1.2 remote-as 65001', 'neighbor 10.0.2.2 remote-as 65001']);
  c.cfg('c1', ['interface eth0', 'ip address 10.0.1.2 255.255.255.0', 'interface eth1', 'ip address 172.16.1.1 255.255.255.0',
    'router ospf 1', 'network 10.0.0.0 0.255.255.255 area 0', 'router bgp 65001', 'neighbor 10.0.1.1 remote-as 65001', 'network 172.16.1.0 mask 255.255.255.0']);
  c.cfg('c2', ['interface eth0', 'ip address 10.0.2.2 255.255.255.0', 'router ospf 1', 'network 10.0.0.0 0.255.255.255 area 0',
    'router bgp 65001', 'neighbor 10.0.2.1 remote-as 65001']);
  eq(best(c, 'c2', '172.16.1.0/24'), null, 'iBGP routes are not passed to other iBGP peers');
  c.cfg('rr', ['router bgp 65001', 'neighbor 10.0.1.2 route-reflector-client', 'neighbor 10.0.2.2 route-reflector-client']);
  const p = best(c, 'c2', '172.16.1.0/24');
  eq(!!p, true, 'the route reflector reflects client routes'); eq(p.nextHop, ip('10.0.1.2'), 'the next hop is unchanged');
  has(c.show('rr', 'show ip bgp neighbors 10.0.2.2'), 'Route-Reflector Client', 'neighbor view');
});

test('aggregate-address summary-only and as-set', () => {
  const c = dualHomed();
  c.cfg('r1', ['interface eth3', 'ip address 10.1.1.1 255.255.255.0', 'router bgp 65001', 'network 10.1.1.0 mask 255.255.255.0', 'aggregate-address 10.1.0.0 255.255.254.0']);
  eq(!!best(c, 'r4', '10.1.0.0/23') && !!best(c, 'r4', '10.1.1.0/24'), true, 'aggregate plus components');
  c.cfg('r1', ['router bgp 65001', 'aggregate-address 10.1.0.0 255.255.254.0 summary-only']);
  eq(!!best(c, 'r4', '10.1.0.0/23'), true, 'aggregate still sent'); eq(best(c, 'r4', '10.1.1.0/24'), null, 'summary-only suppresses components');
  has(c.show('r1', 'show ip bgp'), ' s>  10.1.1.0/24', 'suppressed components are marked s');
});

test('as-path filter-list with Cisco regex, default-originate and clear ip bgp', () => {
  const c = dualHomed();
  c.cfg('r1', ['ip as-path access-list 1 permit ^65002$', 'router bgp 65001', 'neighbor 10.0.12.2 filter-list 1 in']);
  eq(M.BGP.table(c.net, 'r1').filter(x => x.fromIp === ip('10.0.12.2')).length, 0, '^65002$ only allows routes originated by AS65002');
  c.cfg('r1', ['no ip as-path access-list 1', 'ip as-path access-list 1 permit _65004$']);
  eq(!!M.BGP.table(c.net, 'r1').find(x => x.fromIp === ip('10.0.12.2') && x.dest === ip('198.51.100.0')), true, '_65004$ matches routes originated in AS65004');
  has(c.show('r1', 'show ip as-path-access-list'), 'AS path access list 1\n    permit _65004$', 'show the list');
  c.cfg('r1', ['router bgp 65001', 'no neighbor 10.0.12.2 filter-list 1 in']);
  c.cfg('r2', ['router bgp 65002', 'neighbor 10.0.12.1 default-originate']);
  eq(best(c, 'r1', '0.0.0.0/0').fromIp, ip('10.0.12.2'), 'default-originate sends a default route');
  c.on('r1'); c.run('enable');
  eq(c.run('clear ip bgp * soft').code, 0, 'clear ip bgp * soft is accepted');
  has(c.run('clear ip bgp 10.9.9.9').out, 'Use clear ip bgp', 'unknown neighbor is rejected');
  has(c.show('r1', 'show ip bgp neighbors 10.0.12.2 received-routes'), 'Inbound soft reconfiguration not enabled', 'received-routes needs soft-reconfiguration');
  has(c.show('r1', 'show ip bgp neighbors 10.0.13.2 advertised-routes'), '10.1.0.0/24', 'advertised-routes lists what was sent');
});

test('redistribution between OSPF and BGP', () => {
  const c = ibgpLab();
  c.cfg('r2', ['router bgp 65001', 'redistribute ospf 1']);
  has(c.show('r3', 'show ip bgp'), '1.1.1.1/32', 'internal OSPF routes enter BGP with origin incomplete');
  has(c.show('r3', 'show ip bgp'), '65001 ?', 'origin code ?');
  c.cfg('r2', ['router ospf 1', 'redistribute bgp 65001 subnets']);
  has(c.show('r1', 'show ip route ospf'), 'O E2     203.0.113.0/24 [110/20]', 'eBGP routes enter OSPF as E2');
  has(c.show('r2', 'show running-config'), ' redistribute bgp 65001 subnets', 'running-config keeps it');
  const run = c.show('r2', 'show running-config');
  has(run, ' redistribute ospf 1', 'BGP redistribution saved');
});

test('running-config records BGP neighbor options and policy objects', () => {
  const c = dualHomed();
  c.cfg('r1', ['ip community-list 10 permit 65001:1', 'route-map OUT permit 10', 'set community 65001:1 additive', 'set as-path prepend 65001',
    'router bgp 65001', 'neighbor 10.0.12.2 send-community both', 'neighbor 10.0.12.2 route-map OUT out', 'neighbor 10.0.12.2 weight 10', 'bgp default local-preference 150']);
  const run = c.show('r1', 'show running-config');
  for (const l of [' neighbor 10.0.12.2 send-community both', ' neighbor 10.0.12.2 route-map OUT out', ' neighbor 10.0.12.2 weight 10', ' bgp default local-preference 150',
    'ip community-list 10 permit 65001:1', 'route-map OUT permit 10', ' set community 65001:1 additive', ' set as-path prepend 65001']) has(run, l, 'running-config keeps' + l);
  c.on('r1'); c.run('enable'); c.run('configure terminal');
  eq(c.run('route-map OUT permit 20').code, 0, 'enter route-map mode'); eq(c.run('match as-path 7').code, 0, 'match in route-map mode');
  has(c.run('set colour red').out, 'Use set', 'unknown set clause');
});

test('redistribution from EIGRP into BGP preserves tags for route-maps and persists in running-config', () => {
  const c = lab(['e1', 'br', 'isp'], [link('e1', 'eth0', 'br', 'eth0'), link('br', 'eth1', 'isp', 'eth0')]);
  c.cfg('e1', ['interface eth0', 'ip address 10.10.0.1 255.255.255.252',
    'interface eth1', 'ip address 172.20.1.1 255.255.255.0',
    'interface eth2', 'ip address 172.20.2.1 255.255.255.0',
    'ip route 192.168.99.0 255.255.255.0 172.20.1.254',
    'route-map TAG-99 permit 10', 'set tag 999',
    'router eigrp 100', 'network 10.10.0.0 0.0.0.3', 'network 172.20.1.0 0.0.0.255', 'network 172.20.2.0 0.0.0.255',
    'redistribute static route-map TAG-99']);
  c.cfg('br', ['interface eth0', 'ip address 10.10.0.2 255.255.255.252',
    'interface eth1', 'ip address 198.51.100.1 255.255.255.252',
    'router eigrp 100', 'network 10.10.0.0 0.0.0.3',
    'ip prefix-list ALLOW-CORP seq 5 permit 172.20.1.0/24',
    'route-map EIGRP-TO-BGP deny 10', 'match tag 999',
    'route-map EIGRP-TO-BGP permit 20', 'match ip address prefix-list ALLOW-CORP',
    'router bgp 65001', 'neighbor 198.51.100.2 remote-as 65002', 'redistribute eigrp 100 route-map EIGRP-TO-BGP']);
  c.cfg('isp', ['interface eth0', 'ip address 198.51.100.2 255.255.255.252',
    'router bgp 65002', 'neighbor 198.51.100.1 remote-as 65001']);
  eq(!!best(c, 'isp', '172.20.1.0/24'), true, 'permitted EIGRP prefix enters BGP and reaches eBGP peer');
  eq(best(c, 'isp', '172.20.2.0/24'), null, 'unmatched EIGRP prefix is filtered by route-map');
  eq(best(c, 'isp', '192.168.99.0/24'), null, 'tagged EIGRP external route is blocked by match tag 999');
  has(c.show('br', 'show running-config'), ' redistribute eigrp 100 route-map EIGRP-TO-BGP', 'running-config saves EIGRP redistribution');
});

test('BGP computation is cached between lookups on an unchanged network', () => {
  const c = dualHomed(), t = Date.now();
  for (let i = 0; i < 40; i++) M.ping(c.net, 'r1', ip('198.51.100.1'));
  const per = (Date.now() - t) / 40;
  if (per > 40) throw new Error('ping across BGP took ' + per.toFixed(1) + ' ms');
});

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total.`);
if (failed) process.exit(1);
