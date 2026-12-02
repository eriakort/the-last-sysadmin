#!/usr/bin/env node
// IP SLA and object tracking, policy-based routing and VRF-lite.
const M = require('./net-model'); const { ip } = M;
const { makeCLI } = require('./net-cli');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name + '\n      ' + e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
const has = (s, sub, m) => { if (!String(s).includes(sub)) throw new Error(`${m}: ${JSON.stringify(String(s).slice(0, 700))} lacks ${JSON.stringify(sub)}`); };
const link = (a, ai, b, bi) => ({ a: [a, ai], b: [b, bi], up: true });
const router = id => ({ id, kind: 'router', ifaces: { eth0: { up: true }, eth1: { up: true }, eth2: { up: true }, eth3: { up: true } }, routes: [], acls: [] });
const host = (id, a, gw) => ({ id, kind: 'host', ifaces: { eth0: { ip: ip(a), mask: 24, up: true } }, routes: gw ? [{ dest: 0, mask: 0, via: ip(gw) }] : [] });
function lab(devices, links) {
  const net = { devices, links }, inner = makeCLI(net, Object.keys(devices)[0]);
  const c = { net, on: d => inner.on(d), run: l => inner.run(l) };
  c.cfg = (dev, cmds) => { c.on(dev); for (const l of ['enable', 'configure terminal', ...cmds, 'end']) { const r = c.run(l); if (r.code) throw new Error(dev + '# ' + l + ' -> ' + r.out); } };
  c.show = (dev, q) => { c.on(dev); c.run('enable'); return c.run(q).out; };
  return c;
}
const defaultVia = (c, dev) => { const r = M.allRoutes(c.net, dev).find(x => x.mask === 0); return r ? M.ipStr(r.via) : null; };

// r1 dual-homed: isp1 (10.0.1.0/30) and isp2 (10.0.2.0/30); isp1 has a far-side network 198.51.100.0/24.
function dualIsp() {
  const c = lab({ r1: router('r1'), isp1: router('isp1'), isp2: router('isp2'), far: host('far', '198.51.100.1', '198.51.100.254') },
    [link('r1', 'eth0', 'isp1', 'eth0'), link('r1', 'eth1', 'isp2', 'eth0'), link('isp1', 'eth1', 'far', 'eth0')]);
  c.cfg('r1', ['interface eth0', 'ip address 10.0.1.1 255.255.255.252', 'interface eth1', 'ip address 10.0.2.1 255.255.255.252']);
  c.cfg('isp1', ['interface eth0', 'ip address 10.0.1.2 255.255.255.252', 'interface eth1', 'ip address 198.51.100.254 255.255.255.0']);
  c.cfg('isp2', ['interface eth0', 'ip address 10.0.2.2 255.255.255.252']);
  return c;
}

test('IP SLA tracks a remote target and fails the default route over to the backup', () => {
  const c = dualIsp();
  c.cfg('r1', ['ip route 198.51.100.1 255.255.255.255 10.0.1.2', 'ip sla 1', 'icmp-echo 198.51.100.1 source-interface eth0', 'frequency 5', 'exit', 'ip sla schedule 1 life forever start-time now',
    'track 1 ip sla 1 reachability', 'delay down 10 up 10', 'exit', 'ip route 0.0.0.0 0.0.0.0 10.0.1.2 track 1', 'ip route 0.0.0.0 0.0.0.0 10.0.2.2 10']);
  eq(defaultVia(c, 'r1'), '10.0.1.2', 'primary default while the probe succeeds');
  has(c.show('r1', 'show ip sla summary'), '*1           icmp-echo   198.51.100.1      OK', 'SLA summary');
  has(c.show('r1', 'show track 1'), 'Reachability is Up', 'track is up');
  c.cfg('isp1', ['interface eth1', 'shutdown']);
  eq(defaultVia(c, 'r1'), '10.0.2.2', 'a failure beyond the link moves the default to the backup');
  has(c.show('r1', 'show ip sla summary'), 'Timeout', 'SLA reports the timeout');
  has(c.show('r1', 'show track brief'), 'reachability     Down', 'track is down');
  const run = c.show('r1', 'show running-config');
  for (const l of ['ip sla 1', ' icmp-echo 198.51.100.1 source-interface eth0', '  frequency 5', 'ip sla schedule 1 life forever start-time now', 'track 1 ip sla 1 reachability', ' delay down 10 up 10', 'ip route 0.0.0.0 0.0.0.0 10.0.1.2 track 1'])
    has(run, l, 'running-config keeps ' + l);
});

test('an unscheduled SLA keeps its track down, and interface tracking follows the link', () => {
  const c = dualIsp();
  c.cfg('r1', ['ip sla 2', 'icmp-echo 10.0.1.2', 'exit', 'track 2 ip sla 2', 'exit', 'track 3 interface eth0 line-protocol', 'exit']);
  eq(M.trackUp(c.net, 'r1', '2'), false, 'not scheduled, not up');
  eq(M.trackUp(c.net, 'r1', '3'), true, 'line protocol up');
  c.cfg('isp1', ['interface eth0', 'shutdown']);
  eq(M.trackUp(c.net, 'r1', '3'), false, 'the far end going down drops line protocol');
});

test('HSRP priority follows a track object', () => {
  const c = lab({ r1: router('r1'), r2: router('r2'), up1: router('up1'), sw: { id: 'sw', kind: 'switch', ifaces: { p1: { up: true }, p2: { up: true } } } },
    [link('r1', 'eth0', 'sw', 'p1'), link('r2', 'eth0', 'sw', 'p2'), link('r1', 'eth1', 'up1', 'eth0')]);
  c.cfg('up1', ['interface eth0', 'ip address 10.9.0.2 255.255.255.252']);
  c.cfg('r1', ['interface eth1', 'ip address 10.9.0.1 255.255.255.252', 'exit', 'track 5 interface eth1 line-protocol', 'exit',
    'interface eth0', 'ip address 10.0.0.2 255.255.255.0', 'standby 1 ip 10.0.0.1', 'standby 1 priority 110', 'standby 1 preempt', 'standby 1 track 5 decrement 20']);
  c.cfg('r2', ['interface eth0', 'ip address 10.0.0.3 255.255.255.0', 'standby 1 ip 10.0.0.1', 'standby 1 preempt']);
  eq(M.hsrpStatus(c.net, 'r1', 'eth0').state, 'Active', 'r1 active while its uplink is up');
  c.cfg('up1', ['interface eth0', 'shutdown']);
  eq(M.hsrpStatus(c.net, 'r2', 'eth0').state, 'Active', 'r2 takes over when track 5 goes down (110 - 20 < 100)');
  has(c.show('r1', 'show running-config'), ' standby 1 track 5 decrement 20', 'running-config');
});

test('policy-based routing sends matching traffic to another next hop', () => {
  const c = dualIsp();
  c.net.devices.guest = host('guest', '10.2.0.10', '10.2.0.1'); c.net.devices.staff = host('staff', '10.3.0.10', '10.3.0.1');
  c.net.links.push(link('guest', 'eth0', 'r1', 'eth2'), link('staff', 'eth0', 'r1', 'eth3'));
  c.cfg('r1', ['interface eth2', 'ip address 10.2.0.1 255.255.255.0', 'interface eth3', 'ip address 10.3.0.1 255.255.255.0', 'exit', 'ip route 0.0.0.0 0.0.0.0 10.0.1.2',
    'ip access-list extended GUEST', 'permit ip 10.2.0.0 0.0.0.255 any', 'exit', 'route-map GUEST-OUT permit 10', 'match ip address GUEST', 'set ip next-hop 10.0.2.2', 'exit',
    'interface eth2', 'ip policy route-map GUEST-OUT', 'interface eth3', 'ip policy route-map GUEST-OUT']);
  c.cfg('isp2', ['interface eth1', 'ip address 203.0.113.1 255.255.255.0', 'ip route 10.2.0.0 255.255.255.0 10.0.2.1']);
  c.cfg('isp1', ['ip route 10.0.0.0 255.0.0.0 10.0.1.1']);
  const g = M.ping(c.net, 'guest', ip('203.0.113.1'));
  eq(g.ok, true, 'guest traffic reaches the second ISP'); eq(g.forward.path.includes('isp2'), true, 'through isp2');
  const s = M.ping(c.net, 'staff', ip('198.51.100.1'));
  eq(s.ok, true, 'staff traffic follows the routing table'); eq(s.forward.path.includes('isp1'), true, 'through isp1');
  has(c.show('r1', 'show route-map GUEST-OUT'), 'Policy routing matches:', 'route-map shows matches');
  has(c.show('r1', 'show ip policy'), 'eth2           GUEST-OUT', 'show ip policy');
  c.cfg('isp2', ['interface eth0', 'shutdown']);
  eq(M.ping(c.net, 'guest', ip('198.51.100.1')).forward.path.includes('isp1'), true, 'an unreachable PBR next hop falls back to normal routing');
});

test('VRF-lite keeps customer tables apart on one router', () => {
  const c = lab({ r1: router('r1'), hA: host('hA', '10.1.0.10', '10.1.0.1'), hB: host('hB', '10.2.0.10', '10.2.0.1'), hG: host('hG', '10.9.0.10', '10.9.0.1') },
    [link('hA', 'eth0', 'r1', 'eth0'), link('hB', 'eth0', 'r1', 'eth1'), link('hG', 'eth0', 'r1', 'eth2')]);
  c.cfg('r1', ['interface eth0', 'ip address 10.1.0.1 255.255.255.0', 'interface eth1', 'ip address 10.2.0.1 255.255.255.0', 'interface eth2', 'ip address 10.9.0.1 255.255.255.0']);
  eq(M.ping(c.net, 'hA', ip('10.2.0.10')).ok, true, 'before VRFs the router routes between them');
  c.on('r1'); c.run('enable'); c.run('configure terminal'); c.run('vrf definition CUST-A'); c.run('rd 65000:1'); c.run('address-family ipv4'); c.run('exit-address-family'); c.run('exit');
  c.run('vrf definition CUST-B'); c.run('rd 65000:2'); c.run('exit'); c.run('interface eth0');
  has(c.run('vrf forwarding CUST-A').out, '% Interface eth0 IPv4 disabled and address(es) removed due to enabling VRF CUST-A', 'enabling a VRF removes the address');
  c.run('end');
  c.cfg('r1', ['interface eth0', 'ip address 10.1.0.1 255.255.255.0', 'interface eth1', 'vrf forwarding CUST-B', 'ip address 10.2.0.1 255.255.255.0']);
  eq(M.ping(c.net, 'hA', ip('10.1.0.1')).ok, true, 'hosts reach their own VRF gateway');
  eq(M.ping(c.net, 'hA', ip('10.2.0.10')).ok, false, 'CUST-A cannot reach CUST-B');
  eq(M.ping(c.net, 'hA', ip('10.9.0.10')).ok, false, 'nor the global table');
  eq(M.ping(c.net, 'hG', ip('10.9.0.1')).ok, true, 'the global table still works');
  has(c.show('r1', 'show ip route vrf CUST-A'), 'C        10.1.0.0/24 is directly connected, eth0', 'per-VRF routing table');
  has(c.show('r1', 'show ip vrf'), 'CUST-B                           65000:2               eth1', 'show ip vrf');
  has(c.show('r1', 'ping vrf CUST-A 10.1.0.10'), 'Success rate is 100 percent (5/5)', 'ping vrf');
  has(c.show('r1', 'ping vrf CUST-B 10.1.0.10'), 'Success rate is 0 percent', 'ping vrf into the other VRF fails');
  c.cfg('r1', ['ip route vrf CUST-A 172.16.0.0 255.255.0.0 10.1.0.10']);
  has(c.show('r1', 'show ip route vrf CUST-A'), 'S        172.16.0.0/16 [1/0] via 10.1.0.10', 'VRF static route');
  const run = c.show('r1', 'show running-config');
  for (const l of ['vrf definition CUST-A', ' rd 65000:1', ' address-family ipv4', 'interface eth0\n vrf forwarding CUST-A', 'ip route vrf CUST-A 172.16.0.0 255.255.0.0 10.1.0.10']) has(run, l, 'running-config keeps ' + l);
});

test('OSPF ignores interfaces that are in a VRF', () => {
  const c = lab({ r1: router('r1'), r2: router('r2') }, [link('r1', 'eth0', 'r2', 'eth0')]);
  c.cfg('r1', ['vrf definition MGMT', 'exit', 'interface eth0', 'ip address 10.0.12.1 255.255.255.0', 'router ospf 1', 'network 10.0.0.0 0.255.255.255 area 0']);
  c.cfg('r2', ['interface eth0', 'ip address 10.0.12.2 255.255.255.0', 'router ospf 1', 'network 10.0.0.0 0.255.255.255 area 0']);
  eq(M.ospfNeighbors(c.net, 'r1').length, 1, 'global interface forms an adjacency');
  c.cfg('r1', ['interface eth0', 'vrf forwarding MGMT', 'ip address 10.0.12.1 255.255.255.0']);
  eq(M.ospfNeighbors(c.net, 'r1').length, 0, 'the global OSPF process does not run on a VRF interface');
});

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total.`);
if (failed) process.exit(1);
