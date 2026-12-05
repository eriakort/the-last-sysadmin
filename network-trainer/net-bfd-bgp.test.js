'use strict';
const assert = require('node:assert/strict');
const M = require('./net-model');
const { makeCLI } = require('./net-cli');

const net = { devices: {
  r1: { kind: 'router', ifaces: { eth0: { up: true }, loopback0: { up: true } }, routes: [], acls: [], nat: [] },
  r2: { kind: 'router', ifaces: { eth0: { up: true }, loopback0: { up: true } }, routes: [], acls: [], nat: [] }
}, links: [{ a: ['r1', 'eth0'], b: ['r2', 'eth0'], up: true }] };
const cli = makeCLI(net, 'r1');
function cfg(dev, commands) {
  cli.on(dev);
  for (const command of ['enable', 'configure terminal', ...commands, 'end']) {
    const result = cli.run(command);
    assert.equal(result.code, 0, dev + ' ' + command + ': ' + result.out);
  }
}
cfg('r1', ['interface eth0', 'ip address 10.0.12.1 255.255.255.252',
  'router bgp 65001', 'neighbor 10.0.12.2 remote-as 65002']);
cfg('r2', ['interface eth0', 'ip address 10.0.12.2 255.255.255.252',
  'interface loopback0', 'ip address 198.51.100.2 255.255.255.255',
  'router bgp 65002', 'neighbor 10.0.12.1 remote-as 65001',
  'network 198.51.100.2 mask 255.255.255.255']);

const prefix = M.ip('198.51.100.2');
const learned = () => M.allRoutes(net, 'r1').some(r => r.proto === 'bgp' && r.dest === prefix);
assert.equal(M.BGP.sessions(net, 'r1')[0].up, true, 'BGP session starts Established');
assert.equal(learned(), true, 'remote BGP prefix is installed');

const local = { interval: 100, minRx: 100, multiplier: 3 };
const peer = { interval: 100, minRx: 100, multiplier: 3 };
const metadata = { protocol: 'BGP', local: 'r1', peer: 'r2', localIface: 'eth0', peerIface: 'eth0' };
M.bfdEstablish(net, 'r1-r2/BGP', local, peer, 0, metadata);
assert.equal(M.BGP.sessions(net, 'r1')[0].up, true, 'Up BFD preserves BGP session');
assert.equal(learned(), true, 'Up BFD preserves learned BGP route');

M.bfdAdvance(net, 300);
assert.equal(M.bfdSessionStatus(net, 'r1-r2/BGP').state, 'Down');
assert.equal(M.BGP.sessions(net, 'r1')[0].reason, 'Active (BFD session Down)', 'BFD Down is visible in BGP session status');
assert.equal(learned(), false, 'BFD Down withdraws BGP-learned route');

M.bfdEstablish(net, 'r1-r2/BGP', local, peer, 301, metadata);
assert.equal(M.BGP.sessions(net, 'r1')[0].up, true, 'new Up BFD session restores BGP session');
assert.equal(learned(), true, 'BGP route is relearned after recovery');

 // A Down BFD session for a different interface is not a dependency of this
 // BGP peer and must not tear down the Established session or its route.
M.bfdEstablish(net, 'r1-r2/BGP-wrong-iface', local, peer, 400, {
  protocol: 'BGP', local: 'r1', peer: 'r2', localIface: 'eth9', peerIface: 'eth9'
});
M.bfdReceive(net, 'r1-r2/BGP', 401);
M.bfdAdvance(net, 700);
assert.equal(M.bfdSessionStatus(net, 'r1-r2/BGP-wrong-iface').state, 'Down');
assert.equal(M.BGP.sessions(net, 'r1')[0].up, true,
  'a Down BFD session bound to the wrong interfaces cannot reset BGP');
assert.equal(learned(), true, 'the unrelated BFD failure cannot withdraw the BGP route');

// Protocol metadata is also part of the match: an OSPF BFD failure must not
// reset a BGP peer that happens to use the same router/interface pair.
M.bfdEstablish(net, 'r1-r2/OSPF-on-bgp-link', local, peer, 901, {
  protocol: 'OSPF', local: 'r1', peer: 'r2', localIface: 'eth0', peerIface: 'eth0'
});
M.bfdReceive(net, 'r1-r2/BGP', 902);
M.bfdAdvance(net, 1201);
assert.equal(M.bfdSessionStatus(net, 'r1-r2/OSPF-on-bgp-link').state, 'Down');
assert.equal(M.BGP.sessions(net, 'r1')[0].up, true,
  'a Down OSPF BFD session cannot reset BGP');
assert.equal(learned(), true, 'the unrelated OSPF BFD failure preserves the BGP route');

console.log('BFD BGP fallover: 15 assertions passed');
