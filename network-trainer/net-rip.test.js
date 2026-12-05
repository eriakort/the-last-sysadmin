#!/usr/bin/env node
// RIPv2 route exchange, metric limits, split horizon and triggered poisoning.
const M = require('./net-model');
const C = require('./net-checks');
const { makeCLI } = require('./net-cli');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name + '\n      ' + e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(m + ': got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b)); };
const has = (s, sub, m) => { if (!String(s).includes(sub)) throw new Error(m + ': ' + JSON.stringify(String(s)) + ' lacks ' + JSON.stringify(sub)); };
const link = (a, ai, b, bi) => ({ a: [a, ai], b: [b, bi], up: true });
const router = id => ({ id, kind: 'router', ifaces: { eth0: { up: true }, eth1: { up: true } }, routes: [], acls: [], nat: [] });

function topology() {
  const net = { devices: { r1: router('r1'), r2: router('r2'), r3: router('r3') },
    links: [link('r1', 'eth0', 'r2', 'eth0'), link('r2', 'eth1', 'r3', 'eth0')] };
  const inner = makeCLI(net, 'r1');
  const c = { net, on: d => inner.on(d), run: l => inner.run(l) };
  c.cfg = (dev, cmds) => {
    c.on(dev);
    for (const l of ['enable', 'configure terminal', ...cmds, 'end']) {
      const r = c.run(l); if (r.code) throw new Error(dev + '# ' + l + ' -> ' + r.out);
    }
  };
  c.show = (dev, q) => { c.on(dev); c.run('enable'); return c.run(q).out; };
  c.cfg('r1', ['interface eth0', 'ip address 10.0.12.1 255.255.255.0',
    'interface eth1', 'ip address 192.168.1.1 255.255.255.0',
    'router rip', 'version 2', 'network 10.0.0.0', 'network 192.168.1.0', 'no auto-summary']);
  c.cfg('r2', ['interface eth0', 'ip address 10.0.12.2 255.255.255.0',
    'interface eth1', 'ip address 10.0.23.2 255.255.255.0',
    'router rip', 'version 2', 'network 10.0.0.0', 'no auto-summary']);
  c.cfg('r3', ['interface eth0', 'ip address 10.0.23.3 255.255.255.0',
    'interface eth1', 'ip address 192.168.3.1 255.255.255.0',
    'router rip', 'version 2', 'network 10.0.0.0', 'network 192.168.3.0', 'no auto-summary']);
  return c;
}
const findRoute = (c, dev, prefix) => M.RIP.routes(c.net, dev).find(r => M.ipStr(r.dest) + '/' + r.mask === prefix);
const findAd = (c, dev, prefix, iface, kind) => M.RIP.advertisements(c.net, dev).find(a =>
  M.ipStr(a.dest) + '/' + a.mask === prefix && a.iface === iface && (!kind || a.kind === kind));

test('RIPv2 learns classless prefixes with hop-count metrics and installs them in the RIB', () => {
  const c = topology(), r = findRoute(c, 'r1', '192.168.3.0/24');
  eq(!!r, true, 'r1 learns r3 LAN');
  eq(r.metric, 3, 'three router-to-network hops');
  eq(M.ipStr(r.via), '10.0.12.2', 'next hop is r2');
  eq(r.iface, 'eth0', 'learned interface');
  has(c.show('r1', 'show ip route rip'), 'R        192.168.3.0/24 [120/3] via 10.0.12.2, eth0', 'RIP route table entry');
  has(c.show('r1', 'show ip rip database'), '192.168.3.0/24 [metric 3]', 'RIP database');
  has(c.show('r1', 'show ip protocols'), 'Routing Protocol is "rip"', 'protocol status');
  has(c.show('r1', 'show running-config'), 'router rip\n version 2\n network 10.0.0.0', 'RIP configuration persists');
  eq(M.RIP.maxMetric, 16, 'RIP infinity is metric 16');
});

test('split horizon suppresses learned routes on the interface they arrived on', () => {
  const c = topology();
  eq(findAd(c, 'r2', '192.168.1.0/24', 'eth0'), undefined, 'r2 does not advertise r1 LAN back to r1');
  c.cfg('r2', ['interface eth0', 'no ip split-horizon']);
  const ad = findAd(c, 'r2', '192.168.1.0/24', 'eth0', 'update');
  eq(!!ad, true, 'disabling split horizon permits the advertisement');
  eq(ad.metric, 2, 'advertised metric remains unchanged');
});

test('passive interfaces receive routes but do not send updates', () => {
  const c = topology();
  c.cfg('r2', ['router rip', 'passive-interface eth0']);
  eq(!!findRoute(c, 'r2', '192.168.1.0/24'), true, 'r2 can still receive the route from r1');
  eq(findRoute(c, 'r1', '192.168.3.0/24'), undefined, 'r2 does not advertise routes out its passive interface');
  eq(findAd(c, 'r2', '192.168.3.0/24', 'eth0'), undefined, 'no outbound update is shown');
});

test('poison reverse advertises metric 16 back toward the route source', () => {
  const c = topology();
  c.cfg('r2', ['interface eth0', 'ip rip poison-reverse']);
  const ad = findAd(c, 'r2', '192.168.1.0/24', 'eth0', 'poison-reverse');
  eq(!!ad, true, 'poison reverse is emitted toward r1');
  eq(ad.metric, 16, 'poison reverse uses infinity');
  has(c.show('r2', 'show ip rip'), 'metric 16 (poison-reverse)', 'show output explains the advertisement');
});

test('a failed connected prefix generates triggered metric-16 poison and is withdrawn downstream', () => {
  const c = topology();
  eq(!!findRoute(c, 'r1', '192.168.3.0/24'), true, 'route exists before failure');
  eq(C.ripPoison(c.net, 'r3', '192.168.3.0/24', 'eth0').ok, false, 'no poison exists before the route is invalidated');
  c.cfg('r3', ['interface eth1', 'shutdown']);
  eq(findRoute(c, 'r1', '192.168.3.0/24'), undefined, 'stale route is removed from r1');
  // Force another topology fingerprint/recompute after the initial invalidation.
  // Triggered poison evidence must survive unrelated simulator recomputations.
  c.net.devices.r1.hostname = 'r1-recomputed';
  const sourcePoison = findAd(c, 'r3', '192.168.3.0/24', 'eth0', 'triggered-poison');
  const relayPoison = findAd(c, 'r2', '192.168.3.0/24', 'eth0', 'triggered-poison');
  eq(!!sourcePoison, true, 'origin router poisons the failed connected prefix');
  eq(sourcePoison.metric, 16, 'origin poison metric');
  eq(C.ripPoison(c.net, 'r3', '192.168.3.0/24', 'eth0').ok, true, 'declarative poison check recognizes the source update');
  eq(!!relayPoison, true, 'intermediate router propagates its invalidated route');
  eq(relayPoison.metric, 16, 'relay poison metric');
  eq(C.ripPoison(c.net, 'r2', '192.168.3.0/24', 'eth0').ok, true, 'declarative poison check recognizes the relayed update');
  has(c.show('r2', 'show ip rip'), 'metric 16 (triggered-poison)', 'IOS show output exposes triggered update');
  c.cfg('r3', ['interface eth1', 'no shutdown']);
  eq(!!findRoute(c, 'r1', '192.168.3.0/24'), true, 'route is relearned after recovery');
  eq(C.ripPoison(c.net, 'r3', '192.168.3.0/24', 'eth0').ok, false, 'triggered poison clears when the route is restored');
});

test('RIPv1 is rejected explicitly instead of silently behaving like RIPv2', () => {
  const c = topology();
  c.on('r1'); c.run('enable'); c.run('configure terminal'); c.run('router rip');
  const result = c.run('version 1');
  eq(result.code, 1, 'unsupported version returns an error');
  has(result.out, 'Only RIPv2 is simulated', 'clear limitation');
});

console.log('\n' + passed + ' passed, ' + failed + ' failed, ' + (passed + failed) + ' total.');
if (failed) process.exit(1);
