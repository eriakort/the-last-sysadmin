'use strict';
const assert = require('node:assert/strict');
const Model = require('./net-model');

const net = { devices: {}, links: [] };
const local = { interval: 100, minRx: 100, multiplier: 3 };
const peer = { interval: 100, minRx: 100, multiplier: 3 };

const started = Model.bfdEstablish(net, 'r1-r2/OSPF', local, peer, 0, {
  local: 'r1', peer: 'r2', protocol: 'OSPF'
});
assert.equal(started.state, 'Up');
assert.equal(Model.bfdSessionStatus(net, 'r1-r2/OSPF').state, 'Up');

// A received control packet refreshes the deadline independently of OSPF state.
const refreshed = Model.bfdReceive(net, 'r1-r2/OSPF', 200);
assert.equal(refreshed.deadlineAt, 500);
assert.deepEqual(Model.bfdAdvance(net, 499), []);
assert.equal(Model.bfdSessionStatus(net, 'r1-r2/OSPF').state, 'Up');

// Silent loss expires at the negotiated detection deadline; session remains
// in the registry and retains peer/protocol metadata for operational display.
const transitions = Model.bfdAdvance(net, 500);
assert.equal(transitions.length, 1);
assert.equal(transitions[0].key, 'r1-r2/OSPF');
assert.equal(transitions[0].state, 'Down');
assert.equal(transitions[0].metadata.protocol, 'OSPF');
assert.equal(Model.bfdSessionStatus(net, 'r1-r2/OSPF').state, 'Down');

// Further clock advances do not emit duplicate transitions.
assert.deepEqual(Model.bfdAdvance(net, 900), []);
assert.equal(Model.bfdSessionStatus(net, 'r1-r2/OSPF').state, 'Down');

// Recovery is an explicit new session establishment, not an implicit packet
// received by a Down session.
assert.equal(Model.bfdReceive(net, 'r1-r2/OSPF', 901).state, 'Down');
assert.equal(Model.bfdEstablish(net, 'r1-r2/OSPF', local, peer, 901, { protocol: 'OSPF' }).state, 'Up');
assert.equal(Model.bfdSessionStatus(net, 'r1-r2/OSPF').state, 'Up');

assert.throws(() => Model.bfdReceive(net, 'missing', 1), /Unknown BFD session/);
assert.throws(() => Model.bfdAdvance(net, -1), /virtual time/);
console.log('BFD network-model integration: 12 assertions passed');
