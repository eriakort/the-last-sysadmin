'use strict';

// Deterministic, side-effect-free BFD single-hop timer model.
// Time is supplied by the simulator in milliseconds; this module never schedules
// wall-clock timers. A session is viewed from the local receiver's perspective.

const MIN_INTERVAL_MS = 50;
const MAX_INTERVAL_MS = 999;
const MIN_MULTIPLIER = 3;
const MAX_MULTIPLIER = 50;

function validateEndpoint(config, label) {
  if (!config || typeof config !== 'object') throw new TypeError(label + ' BFD configuration is required');
  for (const key of ['interval', 'minRx']) {
    const value = config[key];
    if (!Number.isInteger(value) || value < MIN_INTERVAL_MS || value > MAX_INTERVAL_MS)
      throw new RangeError(label + ' ' + key + ' must be an integer from ' + MIN_INTERVAL_MS + ' to ' + MAX_INTERVAL_MS + ' ms');
  }
  if (!Number.isInteger(config.multiplier) || config.multiplier < MIN_MULTIPLIER || config.multiplier > MAX_MULTIPLIER)
    throw new RangeError(label + ' multiplier must be an integer from ' + MIN_MULTIPLIER + ' to ' + MAX_MULTIPLIER);
  return { interval: config.interval, minRx: config.minRx, multiplier: config.multiplier };
}

// RFC 5880 asynchronous-mode interval negotiation. The local receive deadline
// uses the peer's detection multiplier and the negotiated peer->local interval.
function negotiate(localConfig, peerConfig) {
  const local = validateEndpoint(localConfig, 'Local');
  const peer = validateEndpoint(peerConfig, 'Peer');
  const txIntervalMs = Math.max(local.interval, peer.minRx);
  const rxIntervalMs = Math.max(peer.interval, local.minRx);
  return Object.freeze({
    txIntervalMs,
    rxIntervalMs,
    detectionMultiplier: peer.multiplier,
    detectionTimeMs: rxIntervalMs * peer.multiplier
  });
}

function createSession(localConfig, peerConfig, now = 0) {
  if (!Number.isFinite(now) || now < 0) throw new RangeError('Session start time must be a non-negative finite number');
  const timers = negotiate(localConfig, peerConfig);
  return Object.freeze({
    state: 'Up',
    startedAt: now,
    lastAdvancedAt: now,
    lastRxAt: now,
    deadlineAt: now + timers.detectionTimeMs,
    timers,
    downReason: null
  });
}

function assertMonotonic(session, now) {
  if (!session || !Number.isFinite(now) || now < session.lastAdvancedAt)
    throw new RangeError('BFD virtual time must be finite and monotonic');
}

function advance(session, now) {
  assertMonotonic(session, now);
  if (session.state === 'Down' || now < session.deadlineAt)
    return Object.freeze({ ...session, lastAdvancedAt: now });
  return Object.freeze({
    ...session,
    state: 'Down',
    lastAdvancedAt: now,
    downReason: 'Detection time expired after ' + session.timers.detectionTimeMs + ' ms without a control packet'
  });
}

function receiveControl(session, now) {
  assertMonotonic(session, now);
  if (session.state === 'Down') return session;
  return Object.freeze({
    ...session,
    lastAdvancedAt: now,
    lastRxAt: now,
    deadlineAt: now + session.timers.detectionTimeMs
  });
}

module.exports = {
  MIN_INTERVAL_MS, MAX_INTERVAL_MS, MIN_MULTIPLIER, MAX_MULTIPLIER,
  negotiate, createSession, advance, receiveControl
};
