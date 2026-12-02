#!/usr/bin/env node
// QoS (MQC: classification, marking, policing, LLQ/CBWFQ, shaping,
// hierarchical policies) and NetFlow (traditional and Flexible), driven
// through the IOS CLI and iperf3 on hosts.
const M = require('./net-model'); const { ip } = M;
const { makeCLI } = require('./net-cli');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name + '\n      ' + e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
const has = (s, sub, m) => { if (!String(s).includes(sub)) throw new Error(`${m}: ${JSON.stringify(String(s).slice(0, 900))} lacks ${JSON.stringify(sub)}`); };
const near = (a, b, m) => { if (Math.abs(a - b) > 0.5) throw new Error(`${m}: got ${a}, want about ${b}`); };
const f = (a, p, x = {}) => ({ ip: ip(a), mask: p, up: true, ...x });
const host = (id, a, gw) => ({ id, kind: 'host', ifaces: { eth0: f(a, 24) }, routes: [{ dest: 0, mask: 0, via: ip(gw) }] });

// h1 - r1 ==(2 Mbit/s WAN)== r2 - h2 ; r2 - nms (flow collector)
function lab(wanKbps = 2000) {
  const net = { devices: {
    h1: host('h1', '10.1.0.10', '10.1.0.1'), h2: host('h2', '10.2.0.10', '10.2.0.1'), nms: host('nms', '10.9.0.10', '10.9.0.1'),
    r1: { id: 'r1', kind: 'router', ifaces: { eth0: f('10.1.0.1', 24), eth1: f('10.0.12.1', 30, { rateKbps: wanKbps }) }, routes: [{ dest: 0, mask: 0, via: ip('10.0.12.2') }], acls: [] },
    r2: { id: 'r2', kind: 'router', ifaces: { eth0: f('10.2.0.1', 24), eth1: f('10.0.12.2', 30), eth2: f('10.9.0.1', 24) }, routes: [{ dest: ip('10.1.0.0'), mask: 24, via: ip('10.0.12.1') }], acls: [] } },
    links: [{ a: ['h1', 'eth0'], b: ['r1', 'eth0'], up: true }, { a: ['r1', 'eth1'], b: ['r2', 'eth1'], up: true }, { a: ['h2', 'eth0'], b: ['r2', 'eth0'], up: true }, { a: ['nms', 'eth0'], b: ['r2', 'eth2'], up: true }],
    traffic: [{ id: 'voice', src: 'h1', dst: 'h2', proto: 'udp', dport: 16384, dscp: 46, kbps: 256 }, { id: 'video', src: 'h1', dst: 'h2', proto: 'udp', dport: 5004, dscp: 34, kbps: 600 },
      { id: 'backup', src: 'h1', dst: 'h2', proto: 'tcp', dport: 445, dscp: 0, kbps: 3000 }] };
  const inner = makeCLI(net, 'r1'), c = { net, on: d => inner.on(d), run: l => inner.run(l) };
  c.cfg = (dev, cmds) => { c.on(dev); for (const l of ['enable', 'configure terminal', ...cmds, 'end']) { const r = c.run(l); if (r.code) throw new Error(dev + '# ' + l + ' -> ' + r.out); } };
  c.show = (dev, q) => { c.on(dev); c.run('enable'); return c.run(q).out; };
  c.fail = (dev, pre, cmd) => { c.on(dev); for (const l of ['enable', 'configure terminal', ...pre]) c.run(l); const r = c.run(cmd); c.run('end'); return r; };
  return c;
}
const fl = (c, id) => M.QOS.flowResult(c.net, id);
const llq = c => c.cfg('r1', ['class-map match-any VOICE', 'match dscp ef', 'class-map match-any VIDEO', 'match dscp af41', 'exit',
  'policy-map WAN-EDGE', 'class VOICE', 'priority 512', 'class VIDEO', 'bandwidth 800', 'class class-default', 'fair-queue', 'exit', 'exit']);

test('a congested FIFO interface hurts every flow alike', () => {
  const c = lab();
  near(fl(c, 'voice').lossPct, 48.1, 'voice loses about half');
  eq(fl(c, 'voice').lowDelay, false, 'and waits in the queue');
  near(fl(c, 'backup').lossPct, 48.1, 'same share for bulk traffic');
});

test('LLQ and CBWFQ protect voice and video; class-default takes the rest', () => {
  const c = lab(); llq(c);
  c.cfg('r1', ['interface eth1', 'service-policy output WAN-EDGE']);
  eq(fl(c, 'voice').lossPct, 0, 'voice is not dropped'); eq(fl(c, 'voice').lowDelay, true, 'and is not queued');
  eq(fl(c, 'video').lossPct, 0, 'video within its guarantee');
  near(fl(c, 'backup').delivered, 1144, 'backup gets what is left');
  const s = c.show('r1', 'show policy-map interface eth1');
  has(s, 'Service-policy output: WAN-EDGE', 'policy shown');
  has(s, 'Class-map: VOICE (match-any)\n      30 second offered rate 256000 bps, drop rate 0 bps\n      Match: dscp ef (46)\n      Priority: 512 kbps', 'voice class');
  has(s, 'Class-map: class-default (match-any)\n      30 second offered rate 3000000 bps, drop rate 1856000 bps', 'class-default drops');
  has(c.show('r1', 'show class-map VOICE'), 'Class Map match-any VOICE (id 1)\n   Match dscp ef (46)', 'show class-map');
  has(c.show('r1', 'show policy-map WAN-EDGE'), '    Class VOICE\n      priority 512', 'show policy-map');
  const run = c.show('r1', 'show running-config');
  has(run, 'class-map match-any VOICE\n match dscp ef', 'class-map in running-config');
  has(run, 'policy-map WAN-EDGE\n class VOICE\n  priority 512\n class VIDEO\n  bandwidth 800\n class class-default\n  fair-queue', 'policy-map in running-config');
  has(run, ' service-policy output WAN-EDGE', 'service-policy in running-config');
});

test('policy checks: reservations, direction, units, NBAR and switches', () => {
  const c = lab(); llq(c);
  c.cfg('r1', ['policy-map BIG', 'class VOICE', 'priority 1500', 'class VIDEO', 'bandwidth 800']);
  has(c.fail('r1', ['interface eth1'], 'service-policy output BIG').out, 'class VIDEO requested bandwidth 800 (kbps), available only 500 (kbps)', 'over-reservation');
  has(c.fail('r1', ['interface eth0'], 'service-policy input WAN-EDGE').out, 'supported only in the output direction', 'queuing on input');
  has(c.fail('r1', ['policy-map WAN-EDGE', 'class class-default'], 'bandwidth percent 30').out, 'consistent units', 'mixed units');
  has(c.fail('r1', ['class-map X'], 'match protocol rtp').out, 'NBAR', 'NBAR refused');
  has(c.fail('r1', ['policy-map WAN-EDGE', 'class VOICE'], 'police 128000 conform-action transmit exceed-action set-dscp-transmit af11').out, 'not simulated', 'remarking refused');
  const net = { devices: { sw: { id: 'sw', kind: 'switch', ipRouting: true, ifaces: { Gi1: { up: true } }, routes: [] } }, links: [] };
  const s = makeCLI(net, 'sw'); s.run('enable'); s.run('configure terminal');
  eq(s.run('class-map VOICE').code, 1, 'this simulator offers MQC on routers only');
});

test('marking at the edge: an ACL classifies unmarked voice, then LLQ honours it', () => {
  const c = lab(); llq(c);
  c.net.traffic.push({ id: 'softphone', src: 'h1', dst: 'h2', proto: 'udp', dport: 16500, dscp: 0, kbps: 100 });
  c.cfg('r1', ['ip access-list extended SOFTPHONE', 'permit udp any any eq 16500', 'exit', 'class-map match-all MARK-VOICE', 'match access-group name SOFTPHONE', 'exit',
    'policy-map MARK', 'class MARK-VOICE', 'set dscp ef', 'exit', 'exit', 'interface eth0', 'service-policy input MARK', 'interface eth1', 'service-policy output WAN-EDGE']);
  eq(fl(c, 'softphone').dscpAt[2], 46, 'marked EF leaving r1');
  eq(fl(c, 'softphone').lossPct, 0, 'and carried in the priority queue');
  has(c.show('r1', 'show policy-map interface eth0'), 'QoS Set\n        dscp ef', 'marking shown');
});

test('hierarchical shaping keeps the provider policer from dropping voice', () => {
  const c = lab(1000000); llq(c);
  c.cfg('r2', ['policy-map CIR', 'class class-default', 'police 2000000 conform-action transmit exceed-action drop', 'exit', 'exit', 'interface eth1', 'service-policy input CIR']);
  c.cfg('r1', ['interface eth1', 'service-policy output WAN-EDGE']);
  near(fl(c, 'voice').lossPct, 48.1, 'gigabit port: no congestion at r1, the provider polices everything alike');
  has(c.show('r2', 'show policy-map interface eth1'), 'police:\n          cir 2000000 bps', 'policer shown');
  c.cfg('r1', ['interface eth1', 'no service-policy output WAN-EDGE', 'exit', 'policy-map SHAPE-2M', 'class class-default', 'shape average 2000000', 'service-policy WAN-EDGE', 'exit', 'exit', 'interface eth1', 'service-policy output SHAPE-2M']);
  eq(fl(c, 'voice').lossPct, 0, 'shaped to the CIR, the child policy decides what waits');
  eq(fl(c, 'voice').lowDelay, true, 'voice stays in the priority queue');
  has(c.show('r1', 'show policy-map interface eth1'), 'Service-policy : WAN-EDGE', 'child policy shown');
  has(c.show('r1', 'show running-config'), 'policy-map SHAPE-2M\n class class-default\n  shape average 2000000\n  service-policy WAN-EDGE', 'running-config');
});

test('iperf3 measures loss and throughput against the background traffic', () => {
  const c = lab();
  c.on('h1'); eq(c.run('iperf3 -c 10.2.0.10 -u -b 300K').code, 1, 'no server yet');
  c.on('h2'); has(c.run('iperf3 -s -D').out, 'Server listening on 5201', 'server');
  c.on('h1');
  const before = c.run('iperf3 -c 10.2.0.10 -u -b 300K -S 184').out;
  if (/ 0\/\d+ \(0%\)  receiver/.test(before)) throw new Error('congested FIFO should lose datagrams: ' + before);
  llq(c); c.cfg('r1', ['interface eth1', 'service-policy output WAN-EDGE']);
  c.on('h1');
  const after = c.run('iperf3 -c 10.2.0.10 -u -b 200K -S 184').out;
  has(after, '(0%)  receiver', 'EF-marked probe inside the priority rate: no loss');
  has(c.run('iperf3 -c 10.2.0.10').out, '574 Kbits/sec   receiver', 'TCP shares class-default fairly with the backup flow (fair-queue)');
});

test('Flexible NetFlow: record, exporter, monitor; the cache shows the flows', () => {
  const c = lab();
  c.cfg('r1', ['flow record APP', 'match ipv4 source address', 'match ipv4 destination address', 'match transport destination-port', 'match ipv4 dscp', 'collect counter bytes long', 'collect counter packets long', 'exit',
    'flow exporter NMS', 'destination 10.9.0.10', 'source eth1', 'transport udp 2055', 'exit', 'flow monitor WAN', 'record APP', 'exporter NMS', 'exit', 'interface eth0', 'ip flow monitor WAN input']);
  const cache = c.show('r1', 'show flow monitor WAN cache format table');
  has(cache, 'IPV4 SRC ADDR', 'columns');
  has(cache, '10.1.0.10        10.2.0.10        16384            0x2e', 'voice flow with DSCP EF');
  eq(M.QOS.exportsTo(c.net, 'r1', ip('10.9.0.10')).ok, true, 'exports to the collector');
  has(c.show('r1', 'show flow exporter NMS'), 'Destination Port:       2055', 'exporter');
  has(c.show('r1', 'show flow interface'), 'monitor:         WAN', 'interface');
  const run = c.show('r1', 'show running-config');
  has(run, 'flow record APP\n match ipv4 source address', 'record');
  has(run, 'flow exporter NMS\n destination 10.9.0.10\n source eth1\n transport udp 2055', 'exporter');
  has(run, 'flow monitor WAN\n exporter NMS\n record APP', 'monitor');
  has(run, ' ip flow monitor WAN input', 'interface line');
  c.cfg('r1', ['flow exporter NMS', 'destination 10.99.0.10']);
  eq(M.QOS.exportsTo(c.net, 'r1', ip('10.99.0.10')).ok, false, 'an unreachable collector receives nothing');
  has(c.show('r1', 'show flow exporter NMS'), 'unreachable', 'and the exporter says so');
});

test('traditional NetFlow: ip flow ingress and ip flow-export', () => {
  const c = lab();
  c.cfg('r1', ['interface eth0', 'ip flow ingress', 'exit', 'ip flow-export version 9', 'ip flow-export destination 10.9.0.10 9996']);
  has(c.show('r1', 'show ip cache flow'), 'eth0          10.1.0.10       eth1          10.2.0.10       11', 'cache');
  has(c.show('r1', 'show ip flow export'), 'Flow export v9 is enabled for main cache', 'export');
  eq(M.QOS.exportsTo(c.net, 'r1', ip('10.9.0.10')).ok, true, 'exports');
  has(c.show('r1', 'show running-config'), 'ip flow-export destination 10.9.0.10 9996', 'running-config');
});


test('WRED: within a congested class, higher drop precedence loses first', () => {
  const c = lab();
  c.net.traffic = [{ id: 'gold', src: 'h1', dst: 'h2', proto: 'tcp', dport: 1001, dscp: 10, kbps: 1500 }, { id: 'bronze', src: 'h1', dst: 'h2', proto: 'tcp', dport: 1003, dscp: 14, kbps: 1500 }];
  c.cfg('r1', ['policy-map WAN', 'class class-default', 'fair-queue', 'exit', 'exit', 'interface eth1', 'service-policy output WAN']);
  near(fl(c, 'gold').lossPct, fl(c, 'bronze').lossPct, 'fair-queue alone: equal loss');
  c.cfg('r1', ['policy-map WAN', 'class class-default', 'no fair-queue', 'random-detect dscp-based']);
  if (!(fl(c, 'bronze').lossPct > fl(c, 'gold').lossPct + 5)) throw new Error('AF13 should lose more than AF11: ' + fl(c, 'bronze').lossPct + ' vs ' + fl(c, 'gold').lossPct);
  near(fl(c, 'gold').delivered + fl(c, 'bronze').delivered, 2000, 'the link is still full');
  const sh = c.show('r1', 'show policy-map interface eth1');
  has(sh, 'af11', 'per-DSCP WRED rows'); has(sh, 'Minimum thresh', 'WRED table');
  c.cfg('r1', ['policy-map WAN', 'class class-default', 'random-detect dscp af11 20 40 10']);
  if (!(fl(c, 'gold').lossPct > fl(c, 'bronze').lossPct)) throw new Error('with AF11 min 20 < AF13 default 24, AF11 now drops first');
  has(c.show('r1', 'show running-config'), '  random-detect dscp-based\n  random-detect dscp af11 20 40 10', 'running-config');
  has(c.fail('r1', ['policy-map WAN', 'class class-default'], 'random-detect ecn').out, 'not simulated', 'ECN refused');
});

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total.`);
if (failed) process.exit(1);
