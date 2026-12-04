#!/usr/bin/env node
// OSPF depth: costs, areas, ABR/ASBR behaviour, adjacency checks and route
// selection by administrative distance, driven through the IOS CLI.
const M = require('./net-model'); const { ip } = M;
const { makeCLI } = require('./net-cli');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name + '\n      ' + e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
const has = (s, sub, m) => { if (!String(s).includes(sub)) throw new Error(`${m}: ${JSON.stringify(String(s).slice(0, 600))} lacks ${JSON.stringify(sub)}`); };
const lacks = (s, sub, m) => { if (String(s).includes(sub)) throw new Error(`${m}: output still contains ${JSON.stringify(sub)}`); };
const link = (a, ai, b, bi) => ({ a: [a, ai], b: [b, bi], up: true });
const router = id => ({ id, kind: 'router', ifaces: { eth0: { up: true }, eth1: { up: true }, eth2: { up: true } }, routes: [], acls: [], nat: [] });
function cli(net) {
  const inner = makeCLI(net, Object.keys(net.devices)[0]);
  const c = { on: d => inner.on(d), run: l => inner.run(l) };
  c.cfg = (dev, cmds) => { c.on(dev); for (const l of ['enable', 'configure terminal', ...cmds, 'end']) { const r = c.run(l); if (r.code) throw new Error(dev + '# ' + l + ' -> ' + r.out); } };
  c.show = (dev, q) => { c.on(dev); c.run('enable'); return c.run(q).out; };
  return c;
}
const route = (net, dev, cidr) => { const [a, p] = cidr.split('/'); return M.allRoutes(net, dev).filter(r => r.dest === ip(a) && r.mask === Number(p)); };

// r1 —(area 1)— r2 —(area 0)— r3 —(area 2)— r4 ; r1 and r4 carry LAN loopbacks.
function chain() {
  const net = { devices: { r1: router('r1'), r2: router('r2'), r3: router('r3'), r4: router('r4') },
    links: [link('r1', 'eth0', 'r2', 'eth0'), link('r2', 'eth1', 'r3', 'eth0'), link('r3', 'eth1', 'r4', 'eth0')] };
  const c = cli(net);
  c.cfg('r1', ['interface eth0', 'ip address 10.0.12.1 255.255.255.0', 'interface loopback1', 'ip address 10.1.1.1 255.255.255.0', 'ip ospf network point-to-point',
    'interface loopback2', 'ip address 10.1.2.1 255.255.255.0', 'ip ospf network point-to-point',
    'router ospf 1', 'router-id 1.1.1.1', 'network 10.0.0.0 0.255.255.255 area 1']);
  c.cfg('r2', ['interface eth0', 'ip address 10.0.12.2 255.255.255.0', 'interface eth1', 'ip address 10.0.23.2 255.255.255.0',
    'router ospf 1', 'router-id 2.2.2.2', 'network 10.0.12.0 0.0.0.255 area 1', 'network 10.0.23.0 0.0.0.255 area 0']);
  c.cfg('r3', ['interface eth0', 'ip address 10.0.23.3 255.255.255.0', 'interface eth1', 'ip address 10.0.34.3 255.255.255.0', 'interface eth2', 'ip address 192.168.3.1 255.255.255.0',
    'ip route 172.16.0.0 255.255.0.0 192.168.3.10',
    'router ospf 1', 'router-id 3.3.3.3', 'network 10.0.23.0 0.0.0.255 area 0', 'network 10.0.34.0 0.0.0.255 area 2', 'redistribute static subnets']);
  c.cfg('r4', ['interface eth0', 'ip address 10.0.34.4 255.255.255.0', 'interface loopback0', 'ip address 10.4.4.4 255.255.255.255',
    'router ospf 1', 'router-id 4.4.4.4', 'network 10.0.0.0 0.255.255.255 area 2']);
  return { net, c };
}
// Triangle r1, r2, r3 in area 0 with a LAN behind r3.
function triangle() {
  const net = { devices: { r1: router('r1'), r2: router('r2'), r3: router('r3') },
    links: [link('r1', 'eth0', 'r2', 'eth0'), link('r1', 'eth1', 'r3', 'eth0'), link('r2', 'eth1', 'r3', 'eth1')] };
  const c = cli(net);
  c.cfg('r1', ['interface eth0', 'ip address 10.0.12.1 255.255.255.0', 'interface eth1', 'ip address 10.0.13.1 255.255.255.0', 'router ospf 1', 'router-id 1.1.1.1', 'network 10.0.0.0 0.255.255.255 area 0']);
  c.cfg('r2', ['interface eth0', 'ip address 10.0.12.2 255.255.255.0', 'interface eth1', 'ip address 10.0.23.2 255.255.255.0', 'router ospf 1', 'router-id 2.2.2.2', 'network 10.0.0.0 0.255.255.255 area 0']);
  c.cfg('r3', ['interface eth0', 'ip address 10.0.13.3 255.255.255.0', 'interface eth1', 'ip address 10.0.23.3 255.255.255.0', 'interface eth2', 'ip address 10.3.3.1 255.255.255.0', 'router ospf 1', 'router-id 3.3.3.3', 'network 10.0.0.0 0.255.255.255 area 0']);
  return { net, c };
}
// Two routers on one segment, for adjacency checks.
function pair() {
  const net = { devices: { r1: router('r1'), r2: router('r2') }, links: [link('r1', 'eth0', 'r2', 'eth0')] };
  const c = cli(net);
  c.cfg('r1', ['interface eth0', 'ip address 10.0.12.1 255.255.255.0', 'interface eth1', 'ip address 10.1.0.1 255.255.255.0', 'router ospf 1', 'router-id 1.1.1.1', 'network 10.0.0.0 0.255.255.255 area 0']);
  c.cfg('r2', ['interface eth0', 'ip address 10.0.12.2 255.255.255.0', 'interface eth1', 'ip address 10.2.0.1 255.255.255.0', 'router ospf 1', 'router-id 2.2.2.2', 'network 10.0.0.0 0.255.255.255 area 0']);
  return { net, c };
}
const state = net => (M.ospfNeighbors(net, 'r1')[0] || {}).state || 'none';
const learns = (net, cidr) => route(net, 'r1', cidr).some(r => r.proto === 'ospf');

test('EIGRP-to-OSPF redistribution filters tagged feedback and preserves unrelated routes', () => {
  const { net, c } = triangle();
  c.cfg('r3', ['interface eth2', 'ip address 192.168.33.1 255.255.255.0',
    'ip route 172.16.0.0 255.255.0.0 192.168.33.254',
    'route-map TAG-STATIC permit 10', 'set tag 65010',
    'router eigrp 100', 'network 10.0.23.0 0.0.0.255',
    'network 192.168.33.0 0.0.0.255', 'redistribute static route-map TAG-STATIC']);
  c.cfg('r2', ['router eigrp 100', 'network 10.0.23.0 0.0.0.255']);
  c.cfg('r1', ['router ospf 1', 'network 10.0.12.0 0.0.0.255 area 0']);
  c.cfg('r2', ['route-map BLOCK-EIGRP permit 10', 'set tag 65020',
    'router ospf 1', 'network 10.0.12.0 0.0.0.255 area 0',
    'network 10.0.23.0 0.0.0.255 area 0',
    'redistribute eigrp 100 subnets route-map BLOCK-EIGRP']);
  const onR1 = () => M.allRoutes(net, 'r1');
  eq(onR1().some(r => r.proto === 'ospf' && r.dest === ip('172.16.0.0') && r.mask === 16), true,
    'a permit-all retagging policy still feeds the tagged EIGRP route into OSPF');
  c.cfg('r2', ['no route-map BLOCK-EIGRP permit 10',
    'route-map BLOCK-EIGRP deny 10', 'match tag 65010',
    'route-map BLOCK-EIGRP permit 20', 'set tag 65020']);
  eq(onR1().some(r => r.proto === 'ospf' && r.dest === ip('172.16.0.0') && r.mask === 16), false,
    'tagged EIGRP external route is denied before entering OSPF');
  eq(onR1().some(r => r.proto === 'ospf' && r.dest === ip('192.168.33.0') && r.mask === 24), true,
    'unrelated EIGRP connected route remains eligible for OSPF');
  const fresh = onR1().find(r => r.proto === 'ospf' && r.dest === ip('192.168.33.0') && r.mask === 24);
  eq(fresh && fresh.tag, 65020, 'permitted route is retagged on OSPF external origination');
  has(c.show('r2', 'show running-config'), 'redistribute eigrp 100 subnets route-map BLOCK-EIGRP',
    'running-config retains EIGRP redistribution policy');
  c.on('r2'); c.run('enable'); c.run('configure terminal'); c.run('router ospf 1');
  const rejected = c.run('redistribute eigrp 200 subnets');
  eq(rejected.code, 1, 'a nonexistent local EIGRP AS is rejected');
});

test('intra-area, inter-area and external routes carry their codes and costs', () => {
  const { net, c } = chain();
  const r1 = c.show('r1', 'show ip route');
  has(r1, 'O IA     10.0.34.0/24 [110/3] via 10.0.12.2, eth0', 'inter-area cost is the ABR cost plus the summary metric');
  has(r1, 'O IA     10.4.4.4/32 [110/4]', 'a loopback is advertised as a host route');
  has(r1, 'O E2     172.16.0.0/16 [110/20] via 10.0.12.2', 'redistributed static arrives as E2 with seed metric 20');
  has(c.show('r3', 'show ip route'), 'O IA     10.1.1.0/24 [110/3]', 'a point-to-point loopback keeps its real mask');
  has(c.show('r2', 'show ip ospf'), 'It is an area border router', 'r2 reports ABR status');
  has(c.show('r3', 'show ip ospf'), 'It is an autonomous system boundary router', 'r3 reports ASBR status');
  eq(M.ping(net, 'r1', ip('10.4.4.4')).ok, true, 'end-to-end forwarding follows the OSPF routes');
});

test('area range summarises an area at the ABR, and not-advertise hides it', () => {
  const { net, c } = chain();
  c.cfg('r2', ['router ospf 1', 'area 1 range 10.1.0.0 255.255.0.0']);
  const r4 = c.show('r4', 'show ip route ospf');
  has(r4, '10.1.0.0/16', 'the summary reaches area 2'); lacks(r4, '10.1.1.0/24', 'component routes are suppressed');
  has(c.show('r3', 'show ip ospf database'), '10.1.0.0        2.2.2.2', 'the summary LSA is in the database');
  c.cfg('r2', ['router ospf 1', 'area 1 range 10.1.0.0 255.255.0.0 not-advertise']);
  lacks(c.show('r4', 'show ip route ospf'), '10.1.', 'not-advertise suppresses the range');
  has(c.show('r2', 'show running-config'), ' area 1 range 10.1.0.0 255.255.0.0 not-advertise', 'running-config keeps the range');
});

test('stub and totally stubby areas replace externals and summaries with a default', () => {
  const { net, c } = chain();
  c.cfg('r2', ['router ospf 1', 'area 1 stub']);
  eq(state(net), 'none', 'a stub flag on one side only breaks the adjacency');
  has(M.OSPF.problems(net, 'r1').map(p => p.reason).join(), 'stub area flag mismatch', 'the reason is reported');
  c.cfg('r1', ['router ospf 1', 'area 1 stub']);
  let r1 = c.show('r1', 'show ip route');
  has(r1, 'O*IA     0.0.0.0/0 [110/2]', 'the ABR injects a default route'); lacks(r1, 'O E2', 'no externals in a stub area');
  has(r1, 'O IA     10.0.34.0/24', 'summaries still enter a stub area');
  c.cfg('r2', ['router ospf 1', 'area 1 stub no-summary', 'area 1 default-cost 15']);
  r1 = c.show('r1', 'show ip route');
  lacks(r1, 'O IA     10.', 'totally stubby areas drop summaries'); has(r1, 'O*IA     0.0.0.0/0 [110/16]', 'default-cost sets the default metric');
  eq(M.ping(net, 'r1', ip('10.4.4.4')).ok, true, 'the default route still reaches the rest of the domain');
});

test('NSSA carries local externals as N2, translates them to E2 and can originate a default', () => {
  const { net, c } = chain();
  c.cfg('r4', ['interface eth1', 'ip address 192.168.4.1 255.255.255.0', 'ip route 172.20.0.0 255.255.0.0 192.168.4.10', 'router ospf 1', 'area 2 nssa', 'redistribute static subnets']);
  c.cfg('r3', ['router ospf 1', 'area 2 nssa']);
  has(c.show('r3', 'show ip route'), 'O N2     172.20.0.0/16 [110/20] via 10.0.34.4', 'the NSSA ABR sees a type-7 route');
  has(c.show('r1', 'show ip route'), 'O E2     172.20.0.0/16', 'other areas see the translated type-5 route');
  const r4 = c.show('r4', 'show ip route');
  lacks(r4, 'O E2', 'type-5 externals stay out of the NSSA');
  has(r4, 'O N2     172.16.0.0/16 [110/20] via 10.0.34.3', 'an ABR that is also an ASBR originates its externals into the NSSA as type 7');
  c.cfg('r3', ['router ospf 1', 'area 2 nssa default-information-originate']);
  has(c.show('r4', 'show ip route'), 'O*N2     0.0.0.0/0 [110/1]', 'the NSSA ABR originates a type-7 default');
  c.cfg('r3', ['router ospf 1', 'area 2 nssa no-summary']);
  has(c.show('r4', 'show ip route'), 'O*IA     0.0.0.0/0', 'NSSA no-summary adds a type-3 default');
  has(c.show('r4', 'show ip ospf database'), 'Type-7 AS External Link States (Area 2)', 'the database lists type-7 LSAs');
});

test('interface cost, reference bandwidth and equal-cost paths steer traffic', () => {
  const { net, c } = triangle();
  has(c.show('r1', 'show ip route ospf'), 'O        10.3.3.0/24 [110/2] via 10.0.13.3, eth1', 'the direct link is the shortest path');
  c.cfg('r1', ['interface eth1', 'ip ospf cost 10']);
  has(c.show('r1', 'show ip route ospf'), '10.3.3.0/24 [110/3] via 10.0.12.2, eth0', 'a higher cost moves traffic to the other path');
  c.cfg('r1', ['interface eth1', 'ip ospf cost 2']);
  const both = route(net, 'r1', '10.3.3.0/24');
  eq(both.length, 2, 'equal-cost paths are both installed');
  has(c.show('r1', 'show ip route ospf'), '[110/3] via 10.0.13.3, eth1', 'the second path is listed under the first');
  c.cfg('r1', ['interface eth1', 'no ip ospf cost', 'router ospf 1', 'auto-cost reference-bandwidth 10000']);
  has(c.show('r1', 'show ip ospf interface eth0'), 'Cost: 10', 'reference bandwidth 10 Gbit/s gives gigabit links cost 10');
  c.cfg('r1', ['interface eth0', 'bandwidth 100000']);
  has(c.show('r1', 'show ip ospf interface brief'), 'eth0         1     0               10.0.12.1/24       100', 'cost follows the interface bandwidth');
});

test('hello checks: timers, authentication, area auth and duplicate router IDs', () => {
  const { net, c } = pair();
  eq(state(net), 'FULL', 'baseline adjacency');
  c.cfg('r1', ['interface eth0', 'ip ospf hello-interval 5']);
  eq(state(net), 'none', 'hello mismatch drops the neighbor');
  c.cfg('r2', ['interface eth0', 'ip ospf hello-interval 5']);
  eq(state(net), 'FULL', 'matching timers (dead follows hello) restore it');
  c.cfg('r1', ['interface eth0', 'ip ospf authentication message-digest', 'ip ospf message-digest-key 1 md5 Cisco123']);
  eq(state(net), 'none', 'authentication on one side only');
  c.cfg('r2', ['interface eth0', 'ip ospf authentication message-digest', 'ip ospf message-digest-key 1 md5 cisco123']);
  eq(M.OSPF.problems(net, 'r1')[0].reason, 'authentication key mismatch', 'keys are case-sensitive');
  c.cfg('r2', ['interface eth0', 'ip ospf message-digest-key 1 md5 Cisco123']);
  eq(state(net), 'FULL', 'matching MD5 keys');
  has(c.show('r1', 'show ip ospf interface eth0'), 'Cryptographic authentication enabled', 'interface shows MD5');
  c.cfg('r1', ['interface eth0', 'no ip ospf authentication', 'router ospf 1', 'area 0 authentication message-digest']);
  eq(state(net), 'FULL', 'area-wide MD5 authentication matches the interface setting');
  c.cfg('r2', ['router ospf 1', 'router-id 1.1.1.1']);
  eq(M.OSPF.problems(net, 'r1')[0].reason, 'duplicate router ID', 'duplicate router IDs block the adjacency');
});

test('MTU mismatch sticks in EXSTART until the smaller-MTU side ignores it', () => {
  const { net, c } = pair();
  c.cfg('r1', ['interface eth0', 'ip mtu 1400']);
  eq(state(net), 'EXSTART', 'MTU mismatch'); eq(learns(net, '10.2.0.0/24'), false, 'no routes while stuck');
  c.cfg('r2', ['interface eth0', 'ip ospf mtu-ignore']);
  eq(state(net), 'EXSTART', 'ignoring the MTU on the larger side does not help');
  c.cfg('r1', ['interface eth0', 'ip ospf mtu-ignore']);
  eq(state(net), 'FULL', 'mtu-ignore on the smaller side completes the exchange');
  eq(learns(net, '10.2.0.0/24'), true, 'routes are learned');
});

test('network types, DR/BDR election and priority 0', () => {
  const { net, c } = pair();
  has(c.show('r1', 'show ip ospf neighbor'), '2.2.2.2           1   FULL/DR', 'highest router ID becomes DR');
  c.cfg('r2', ['interface eth0', 'ip ospf priority 0']);
  has(c.show('r1', 'show ip ospf neighbor'), 'FULL/DROTHER', 'priority 0 never becomes DR');
  has(c.show('r1', 'show ip ospf interface eth0'), 'State DR, Priority 1', 'r1 becomes DR');
  c.cfg('r1', ['interface eth0', 'ip ospf priority 0']);
  eq(state(net), '2WAY', 'with no DR candidates the routers stop at 2WAY'); eq(learns(net, '10.2.0.0/24'), false, 'and exchange no routes');
  c.cfg('r1', ['interface eth0', 'ip ospf network point-to-point']);
  c.cfg('r2', ['interface eth0', 'no ip ospf priority']);
  eq(state(net), 'FULL', 'point-to-point on one side still forms FULL');
  eq(learns(net, '10.2.0.0/24'), false, 'but mismatched network types install no routes');
  c.cfg('r2', ['interface eth0', 'ip ospf network point-to-point']);
  has(c.show('r1', 'show ip ospf neighbor'), 'FULL/  -', 'point-to-point neighbors have no DR role');
  eq(learns(net, '10.2.0.0/24'), true, 'matching types install routes');
});

test('re-addressing an interface re-evaluates OSPF network statements', () => {
  const { net, c } = triangle();
  eq(learns(net, '10.3.3.0/24'), true, 'eth2 starts inside network 10.0.0.0/8 and is advertised');
  c.cfg('r3', ['interface eth2', 'ip address 192.168.33.1 255.255.255.0']);
  eq(net.devices.r3.ifaces.eth2.ospf, undefined, 'the new address no longer matches, so eth2 leaves OSPF');
  eq(learns(net, '192.168.33.0/24'), false, 'the new subnet is not advertised into OSPF');
  c.cfg('r3', ['interface eth2', 'ip address 10.33.0.1 255.255.255.0']);
  eq(net.devices.r3.ifaces.eth2.ospf, '0', 'moving back inside the network statement rejoins area 0');
  eq(learns(net, '10.33.0.0/24'), true, 'and the subnet is advertised again');
});

test('passive-interface default with an exception', () => {
  const { net, c } = pair();
  c.cfg('r1', ['router ospf 1', 'passive-interface default']);
  eq(state(net), 'none', 'every interface is passive');
  c.cfg('r1', ['router ospf 1', 'no passive-interface eth0']);
  eq(state(net), 'FULL', 'the exception forms an adjacency');
  has(c.show('r1', 'show ip ospf interface eth1'), 'No Hellos (Passive interface)', 'the LAN stays passive');
  const run = c.show('r1', 'show running-config');
  has(run, ' passive-interface default\n no passive-interface eth0', 'running-config shows the default and the exception');
});

test('administrative distance chooses between static, OSPF and floating statics', () => {
  const { net, c } = pair();
  c.cfg('r1', ['ip route 10.2.0.0 255.255.255.0 10.0.12.2 120']);
  eq(route(net, 'r1', '10.2.0.0/24')[0].proto, 'ospf', 'OSPF (110) beats a static with distance 120');
  has(c.show('r1', 'show ip route'), 'O        10.2.0.0/24 [110/2]', 'only the OSPF route is shown');
  c.cfg('r1', ['router ospf 1', 'distance 130']);
  has(c.show('r1', 'show ip route'), 'S        10.2.0.0/24 [120/0] via 10.0.12.2', 'raising the OSPF distance hands the prefix to the static');
  c.cfg('r1', ['router ospf 1', 'no distance', 'no router ospf 1']);
  has(c.show('r1', 'show ip route'), 'S        10.2.0.0/24 [120/0]', 'the floating static takes over when OSPF is gone');
  has(c.show('r1', 'show running-config'), 'ip route 10.2.0.0 255.255.255.0 10.0.12.2 120', 'the distance is saved');
});

test('default-information originate needs a default route unless always is set', () => {
  const { net, c } = pair();
  c.cfg('r2', ['router ospf 1', 'default-information originate']);
  eq(learns(net, '0.0.0.0/0'), false, 'no default without a default route');
  c.cfg('r2', ['ip route 0.0.0.0 0.0.0.0 10.2.0.254']);
  has(c.show('r1', 'show ip route'), 'O*E2     0.0.0.0/0 [110/1]', 'a default route is originated');
  has(c.show('r1', 'show ip route'), 'Gateway of last resort is 10.0.12.2 to network 0.0.0.0', 'it becomes the gateway of last resort');
  c.cfg('r2', ['no ip route 0.0.0.0 0.0.0.0 10.2.0.254', 'router ospf 1', 'default-information originate always metric 5 metric-type 1']);
  has(c.show('r1', 'show ip route'), 'O*E1     0.0.0.0/0 [110/6]', 'E1 adds the internal cost to the metric');
});

test('ip ospf <pid> area keeps working with the new model, and running-config records tuning', () => {
  const { c } = pair();
  c.cfg('r1', ['interface eth0', 'ip ospf cost 7', 'ip ospf network point-to-point', 'ip ospf hello-interval 5', 'ip ospf dead-interval 20', 'bandwidth 50000', 'ip mtu 1400', 'ip ospf mtu-ignore']);
  const run = c.show('r1', 'show running-config');
  for (const line of [' ip ospf cost 7', ' ip ospf network point-to-point', ' ip ospf hello-interval 5', ' ip ospf dead-interval 20', ' bandwidth 50000', ' ip mtu 1400', ' ip ospf mtu-ignore']) has(run, line, 'running-config keeps' + line);
  c.on('r1'); c.run('configure terminal'); c.run('router ospf 1');
  has(c.run('area 0 stub').out, 'Backbone can not be configured as stub', 'the backbone cannot be a stub area');
});

test('the OSPF model stays fast enough for interactive forwarding', () => {
  const { net } = chain();
  const t = Date.now();
  for (let i = 0; i < 50; i++) M.ping(net, 'r1', ip('10.4.4.4'));
  const per = (Date.now() - t) / 50;
  if (per > 40) throw new Error('ping across four OSPF routers took ' + per.toFixed(1) + ' ms');
});

test('OSPF redistribution route-map filters and tags external routes', () => {
  const { net, c } = chain();
  c.cfg('r3', ['route-map BLOCK-STATIC deny 10', 'match tag 0',
    'router ospf 1', 'redistribute static subnets route-map BLOCK-STATIC']);
  eq(route(net, 'r1', '172.16.0.0/16').some(r => r.proto === 'ospf'), false, 'deny route-map prevents the static route entering OSPF');
  c.cfg('r3', ['route-map TAG-STATIC permit 10', 'match tag 0', 'set tag 65010',
    'router ospf 1', 'redistribute static subnets route-map TAG-STATIC']);
  const learned = route(net, 'r1', '172.16.0.0/16').find(r => r.proto === 'ospf');
  eq(learned && learned.tag, 65010, 'route-map sets the external route tag and it survives flooding');
  const run = c.show('r3', 'show running-config');
  has(run, 'redistribute static subnets route-map TAG-STATIC', 'running-config retains OSPF redistribution policy');
  has(run, 'match tag 0', 'running-config retains route-tag match');
  has(run, 'set tag 65010', 'running-config retains route-tag set');
});
console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total.`);
if (failed) process.exit(1);
