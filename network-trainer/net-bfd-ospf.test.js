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
  'interface loopback0', 'ip address 10.1.1.1 255.255.255.255',
  'router ospf 1', 'router-id 1.1.1.1', 'network 10.0.12.0 0.0.0.3 area 0', 'network 10.1.1.1 0.0.0.0 area 0']);
cfg('r2', ['interface eth0', 'ip address 10.0.12.2 255.255.255.252',
  'interface loopback0', 'ip address 10.2.2.2 255.255.255.255',
  'router ospf 1', 'router-id 2.2.2.2', 'network 10.0.12.0 0.0.0.3 area 0', 'network 10.2.2.2 0.0.0.0 area 0']);

const prefix = M.ip('10.2.2.2');
assert.equal(M.ospfNeighbors(net, 'r1').length, 1, 'OSPF adjacency starts FULL');
assert.ok(M.allRoutes(net, 'r1').some(r => r.proto === 'ospf' && r.dest === prefix), 'remote loopback is learned');

const local = { interval: 100, minRx: 100, multiplier: 3 };
const peer = { interval: 100, minRx: 100, multiplier: 3 };
const metadata = { protocol: 'OSPF', local: 'r1', peer: 'r2', localIface: 'eth0', peerIface: 'eth0' };
M.bfdEstablish(net, 'r1-r2/OSPF', local, peer, 0, metadata);
assert.equal(M.ospfNeighbors(net, 'r1').length, 1, 'Up BFD session preserves OSPF adjacency');
assert.ok(M.allRoutes(net, 'r1').some(r => r.proto === 'ospf' && r.dest === prefix), 'Up BFD preserves learned route');

M.bfdAdvance(net, 300);
assert.equal(M.bfdSessionStatus(net, 'r1-r2/OSPF').state, 'Down');
assert.equal(M.ospfNeighbors(net, 'r1').length, 0, 'BFD Down removes OSPF adjacency');
assert.ok(!M.allRoutes(net, 'r1').some(r => r.proto === 'ospf' && r.dest === prefix), 'BFD Down withdraws OSPF-learned route');

M.bfdEstablish(net, 'r1-r2/OSPF', local, peer, 301, metadata);
assert.equal(M.ospfNeighbors(net, 'r1').length, 1, 'new Up BFD session restores OSPF adjacency');
assert.ok(M.allRoutes(net, 'r1').some(r => r.proto === 'ospf' && r.dest === prefix), 'OSPF route is relearned after recovery');

// A Down BFD session for the wrong interface is unrelated and must not
// suppress this OSPF adjacency (negative/fault-injection coverage).
M.bfdEstablish(net, 'r1-r2/OSPF-wrong-iface', local, peer, 400, {
  protocol: 'OSPF', local: 'r1', peer: 'r2', localIface: 'eth9', peerIface: 'eth9'
});
M.bfdReceive(net, 'r1-r2/OSPF', 401);
M.bfdAdvance(net, 700);
assert.equal(M.bfdSessionStatus(net, 'r1-r2/OSPF-wrong-iface').state, 'Down');
assert.equal(M.ospfNeighbors(net, 'r1').length, 1,
  'a Down BFD session bound to the wrong interfaces cannot remove the OSPF adjacency');
assert.ok(M.allRoutes(net, 'r1').some(r => r.proto === 'ospf' && r.dest === prefix),
  'the unrelated BFD failure cannot withdraw the OSPF route');

// A reverse-direction metadata record is still the same peer/interface
// relationship; a Down session in that orientation must suppress adjacency.
M.bfdEstablish(net, 'r2-r1/OSPF-reverse', local, peer, 901, {
  protocol: 'OSPF', local: 'r2', peer: 'r1', localIface: 'eth0', peerIface: 'eth0'
});
M.bfdReceive(net, 'r1-r2/OSPF', 902);
M.bfdAdvance(net, 1201);
assert.equal(M.ospfNeighbors(net, 'r1').length, 0,
  'reverse-oriented matching BFD metadata also suppresses OSPF adjacency');

console.log('BFD OSPF fallover: 12 assertions passed');
