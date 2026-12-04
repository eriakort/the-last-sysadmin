'use strict';
const assert = require('node:assert/strict');
const BFD = require('./net-bfd');

const local = { interval: 100, minRx: 150, multiplier: 3 };
const peer = { interval: 200, minRx: 100, multiplier: 4 };

assert.deepEqual(BFD.negotiate(local, peer), {
  txIntervalMs: 100,
  rxIntervalMs: 200,
  detectionMultiplier: 4,
  detectionTimeMs: 800
});

let session = BFD.createSession(local, peer, 1000);
assert.equal(session.state, 'Up');
assert.equal(session.deadlineAt, 1800);
session = BFD.receiveControl(session, 1500);
assert.equal(session.deadlineAt, 2300);
session = BFD.advance(session, 2299);
assert.equal(session.state, 'Up', 'session remains Up immediately before deadline');
session = BFD.advance(session, 2300);
assert.equal(session.state, 'Down', 'session expires exactly at deadline');
assert.match(session.downReason, /Detection time expired/);
assert.equal(BFD.receiveControl(session, 2400).state, 'Down', 'a down session requires explicit re-establishment');

const asymmetric = BFD.negotiate(
  { interval: 300, minRx: 500, multiplier: 3 },
  { interval: 100, minRx: 200, multiplier: 5 }
);
assert.equal(asymmetric.txIntervalMs, 300);
assert.equal(asymmetric.rxIntervalMs, 500);
assert.equal(asymmetric.detectionTimeMs, 2500);

assert.throws(() => BFD.negotiate({ ...local, interval: 49 }, peer), /interval/);
assert.throws(() => BFD.negotiate(local, { ...peer, multiplier: 2 }), /multiplier/);
assert.throws(() => BFD.advance(BFD.createSession(local, peer, 10), 9), /monotonic/);
assert.throws(() => BFD.createSession(local, peer, -1), /start time/);

console.log('BFD timer engine: 14 assertions passed');
