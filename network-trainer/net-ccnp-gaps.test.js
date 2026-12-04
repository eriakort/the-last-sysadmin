#!/usr/bin/env node
// Unit tests for remaining CCNP Enterprise engine gaps:
// IPv6 ACL + IPv6 FHS, RSPAN + ERSPAN, BFD (OSPF/BGP), and On-Box EEM.
const M = require('./net-model'); const { ip } = M;
const C = require('./net-checks');
const { evalCheck } = require('./net-mission');
const { makeCLI } = require('./net-cli');

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.error('  ✗ ' + name + '\n      ' + e.message); } };
const eq = (a, b, m) => { if (a !== b) throw new Error(`${m}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`); };
const has = (s, sub, m) => { if (!String(s).includes(sub)) throw new Error(`${m}: ${JSON.stringify(String(s).slice(0, 700))} lacks ${JSON.stringify(sub)}`); };
const link = (a, ai, b, bi) => ({ a: [a, ai], b: [b, bi], up: true });
const router = id => ({ id, kind: 'router', ifaces: { eth0: { up: true }, eth1: { up: true }, eth2: { up: true } }, routes: [], routes6: [], acls: [] });
const sw = id => ({ id, kind: 'switch', vlans: [1], ifaces: { eth0: { up: true, mode: 'access', vlan: 1 }, eth1: { up: true, mode: 'access', vlan: 1 }, eth2: { up: true, mode: 'access', vlan: 1 } } });
const host = (id, a, gw) => ({ id, kind: 'host', ifaces: { eth0: { ip: a ? ip(a) : undefined, mask: a ? 24 : undefined, up: true } }, routes: gw ? [{ dest: 0, mask: 0, via: ip(gw) }] : [], routes6: [] });

function runCfg(net, dev, cmds) {
  const cli = makeCLI(net, dev);
  for (const l of ['enable', 'configure terminal', ...cmds, 'end']) {
    const r = cli.run(l);
    if (r.code) throw new Error(`${dev}# ${l} -> ${r.out}`);
  }
  return cli;
}
function show(net, dev, cmd) {
  const cli = makeCLI(net, dev); cli.run('enable'); return cli.run(cmd).out;
}

test('IPv6 named ACLs, traffic-filter in/out, and IPv6 FHS RA/DHCPv6 guard', () => {
  const net = {
    devices: { r1: router('r1'), sw1: sw('sw1'), h1: host('h1'), h2: host('h2') },
    links: [link('h1', 'eth0', 'sw1', 'eth0'), link('sw1', 'eth1', 'r1', 'eth0'), link('r1', 'eth1', 'h2', 'eth0')]
  };
  net.devices.h1.ifaces.eth0.ip6 = '2001:db8:1::10'; net.devices.h1.ifaces.eth0.mask6 = 64;
  net.devices.h1.routes6 = [{ dest: '::', prefix: 0, via: '2001:db8:1::1' }];
  net.devices.h2.ifaces.eth0.ip6 = '2001:db8:2::10'; net.devices.h2.ifaces.eth0.mask6 = 64;
  net.devices.h2.routes6 = [{ dest: '::', prefix: 0, via: '2001:db8:2::1' }];
  runCfg(net, 'r1', [
    'ipv6 unicast-routing',
    'interface eth0', 'ipv6 address 2001:db8:1::1/64', 'exit',
    'interface eth1', 'ipv6 address 2001:db8:2::1/64', 'exit',
    'ipv6 access-list EDGE-V6',
    'deny tcp 2001:db8:1::/64 host 2001:db8:2::10 eq 23',
    'permit ipv6 any any',
    'exit',
    'interface eth0', 'ipv6 traffic-filter EDGE-V6 in'
  ]);
  runCfg(net, 'sw1', [
    'interface eth0', 'ipv6 nd raguard', 'ipv6 dhcp guard', 'exit',
    'interface eth1', 'ipv6 nd raguard attach-policy ROUTER-UPLINK', 'ipv6 dhcp guard attach-policy SERVER-UPLINK'
  ]);
  eq(C.ipv6AclBlocks(net, 'h1', '2001:db8:2::10', { proto: 'tcp', dport: 23 }).ok, true, 'TCP 23 blocked by IPv6 ACL');
  eq(C.reachable6(net, 'h1', 'h2', { proto: 'tcp', dport: 443 }).ok, true, 'TCP 443 allowed by IPv6 ACL');
  eq(C.ipv6Fhs(net, 'sw1', 'eth0', 'ra').ok, true, 'host port blocks rogue RA');
  eq(C.ipv6Fhs(net, 'sw1', 'eth0', 'dhcpv6').ok, true, 'host port blocks rogue DHCPv6 server');
  eq(C.ipv6Fhs(net, 'sw1', 'eth1', 'ra').ok, false, 'trusted router port allows RA');
  eq(C.ipv6Fhs(net, 'sw1', 'eth1', 'dhcpv6').ok, false, 'trusted server port allows DHCPv6');
  has(show(net, 'r1', 'show ipv6 access-lists'), 'EDGE-V6', 'show ipv6 access-lists');
  has(show(net, 'sw1', 'show ipv6 nd raguard'), 'eth0', 'show ipv6 nd raguard');
  has(show(net, 'sw1', 'show ipv6 dhcp guard'), 'eth0', 'show ipv6 dhcp guard');
});

test('RSPAN across switches and ERSPAN over routed underlay', () => {
  const net = {
    devices: { sw1: sw('sw1'), sw2: sw('sw2'), r1: router('r1'), r2: router('r2'), cap: host('cap', '10.9.9.10', '10.9.9.1') },
    links: [link('sw1', 'eth1', 'sw2', 'eth0'), link('r1', 'eth0', 'r2', 'eth0'), link('r2', 'eth1', 'cap', 'eth0')]
  };
  runCfg(net, 'sw1', ['vlan 99', 'remote-span', 'exit', 'monitor session 1 source interface eth0', 'monitor session 1 destination remote vlan 99']);
  runCfg(net, 'sw2', ['vlan 99', 'remote-span', 'exit', 'monitor session 1 source remote vlan 99', 'monitor session 1 destination interface eth2']);
  eq(evalCheck(net, { type: 'span_session', dev: 'sw1', session: 1, sources: ['eth0'], remoteVlan: 99 }).ok, true, 'RSPAN source check');
  eq(evalCheck(net, { type: 'span_session', dev: 'sw2', session: 1, sourceRemoteVlan: 99, destination: 'eth2' }).ok, true, 'RSPAN dest check');
  has(show(net, 'sw1', 'show monitor session 1'), 'Destination RSPAN VLAN : 99', 'show monitor RSPAN');

  runCfg(net, 'r1', [
    'interface eth0', 'ip address 10.0.12.1 255.255.255.252', 'exit',
    'ip route 10.9.9.0 255.255.255.0 10.0.12.2',
    'monitor session 5 type erspan-source',
    'source interface eth1',
    'destination', 'erspan-id 55', 'ip address 10.9.9.10', 'origin ip address 10.0.12.1', 'exit',
    'no shutdown'
  ]);
  runCfg(net, 'r2', ['interface eth0', 'ip address 10.0.12.2 255.255.255.252', 'exit', 'interface eth1', 'ip address 10.9.9.1 255.255.255.0']);
  const erCheck = { type: 'span_session', dev: 'r1', session: 5, sources: ['eth1'], erspan: { id: 55, dstIp: '10.9.9.10', originIp: '10.0.12.1' } };
  eq(evalCheck(net, erCheck).ok, true, 'ERSPAN active and reachable');
  has(show(net, 'r1', 'show monitor session 5'), 'Status                 : Admin Enabled', 'show monitor ERSPAN');
});

test('BFD sub-second timers for OSPF and BGP', () => {
  const net = { devices: { r1: router('r1'), r2: router('r2') }, links: [link('r1', 'eth0', 'r2', 'eth0')] };
  runCfg(net, 'r1', [
    'interface eth0', 'ip address 10.0.12.1 255.255.255.252', 'bfd interval 100 min_rx 100 multiplier 3', 'exit',
    'router ospf 1', 'network 10.0.12.0 0.0.0.3 area 0', 'bfd all-interfaces', 'exit',
    'router bgp 65001', 'neighbor 10.0.12.2 remote-as 65002', 'neighbor 10.0.12.2 fall-over bfd'
  ]);
  runCfg(net, 'r2', [
    'interface eth0', 'ip address 10.0.12.2 255.255.255.252', 'exit',
    'router ospf 1', 'network 10.0.12.0 0.0.0.3 area 0', 'bfd all-interfaces', 'exit',
    'router bgp 65002', 'neighbor 10.0.12.1 remote-as 65001'
  ]);
  eq(C.bfdNeighbor(net, 'r1', 'r2', 'OSPF').ok, false, 'OSPF BFD down without peer bfd interval');
  eq(C.bfdNeighbor(net, 'r1', 'r2', 'BGP').ok, false, 'BGP BFD down without peer fall-over bfd');
  runCfg(net, 'r2', [
    'interface eth0', 'bfd interval 100 min_rx 100 multiplier 3', 'exit',
    'router bgp 65002', 'neighbor 10.0.12.1 fall-over bfd'
  ]);
  eq(C.bfdNeighbor(net, 'r1', 'r2', 'OSPF').ok, true, 'OSPF BFD Up');
  eq(C.bfdNeighbor(net, 'r1', 'r2', 'BGP').ok, true, 'BGP BFD Up');
  const out = show(net, 'r1', 'show bfd neighbors details');
  has(out, '10.0.12.2', 'show bfd shows peer IP');
  has(out, 'Up', 'show bfd shows Up state');
});

test('On-box EEM applets trigger on syslog and track changes without recursion', () => {
  const net = { devices: { r1: router('r1'), r2: router('r2') }, links: [link('r1', 'eth0', 'r2', 'eth0')] };
  runCfg(net, 'r1', [
    'interface eth0', 'ip address 10.0.12.1 255.255.255.252', 'exit',
    'event manager applet RECOVER-ETH0',
    'event syslog pattern "LINK-5-CHANGED.*eth0.*administratively down"',
    'action 1.0 syslog msg "Auto-recovering eth0"',
    'action 1.5 cli command "configure terminal"',
    'action 2.0 cli command "interface eth0"',
    'action 3.0 cli command "no shutdown"'
  ]);
  // Shutting down eth0 triggers syslog LINK-5-CHANGED -> EEM runs and brings eth0 back up!
  runCfg(net, 'r1', ['interface eth0', 'shutdown']);
  eq(net.devices.r1.ifaces.eth0.up, true, 'EEM auto-recovered shut interface');
  eq(net.devices.r1.eem['RECOVER-ETH0'].runCount, 1, 'EEM ran once without infinite loop');
  eq(C.eemApplet(net, 'r1', 'RECOVER-ETH0', { eventType: 'syslog', pattern: 'LINK-5-CHANGED', actionCmd: 'no shutdown', minRuns: 1 }).ok, true, 'eemApplet check passes');
  has(show(net, 'r1', 'show event manager policy registered'), 'RECOVER-ETH0', 'show event manager policy registered');

  // Track-triggered applet + manual event manager run
  runCfg(net, 'r1', [
    'track 10 interface eth0 line-protocol', 'exit',
    'event manager applet MANUAL-LOG', 'event none', 'action 1.0 syslog msg "Manual EEM ran"'
  ]);
  const cli = makeCLI(net, 'r1'); cli.run('enable');
  eq(cli.run('event manager run MANUAL-LOG').code, 0, 'event manager run executes event none applet');
  eq(net.devices.r1.eem['MANUAL-LOG'].runCount, 1, 'manual runCount incremented');
});

console.log(`\n${passed} passed, ${failed} failed, ${passed + failed} total.`);
if (failed) process.exit(1);
