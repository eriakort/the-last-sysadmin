#!/usr/bin/env node
// Unit tests for all 5 track knowledge banks (>= 172 in expanded tracks) and
// the Test Your Knowledge engine (filtering, option shuffling, scoring, persistence).
'use strict';
const assert = require('node:assert/strict');

require('./track-quiz-bank-core');
require('./track-quiz-bank-ccnp');
require('./track-quiz-bank-expansion');
const Engine = require('./track-quiz');

const TRACKS = ['network', 'ccna', 'ccna-sec', 'ccnp-ent', 'ccnp-sec'];

for (const trackId of TRACKS) {
  const bank = Engine.getTrackBank(trackId);
  const minimum = trackId === 'ccna-sec' ? 102 : 172;
  assert.ok(Array.isArray(bank) && bank.length >= minimum, `${trackId} must contain at least ${minimum} questions, got ${bank && bank.length}`);

  const seenIds = new Set();
  const seenPrompts = new Set();
  for (const item of bank) {
    assert.ok(item.id && !seenIds.has(item.id), `Duplicate or missing id on ${trackId}: ${item.id}`);
    seenIds.add(item.id);
    assert.ok(item.domain && typeof item.domain === 'string', `Missing domain on ${item.id}`);
    assert.ok(item.topic && typeof item.topic === 'string', `Missing topic on ${item.id}`);
    assert.ok(item.command && typeof item.command === 'string', `Missing command on ${item.id}`);
    assert.ok(item.difficulty === 'core' || item.difficulty === 'exam', `Invalid difficulty on ${item.id}: ${item.difficulty}`);
    assert.ok(item.q && typeof item.q === 'string' && !seenPrompts.has(item.q), `Duplicate or empty prompt on ${item.id}`);
    seenPrompts.add(item.q);
    assert.ok(Array.isArray(item.options) && item.options.length === 4, `${item.id} must have 4 options`);
    assert.equal(new Set(item.options).size, 4, `${item.id} must have four distinct options`);
    assert.ok(Number.isInteger(item.answer) && item.answer >= 0 && item.answer < 4, `${item.id} answer out of bounds`);
    assert.ok(item.because && typeof item.because === 'string' && item.because.length > 15, `Missing rationale on ${item.id}`);
  }

  const domains = Engine.listDomains(trackId);
  assert.ok(domains.length >= 5, `${trackId} must cover multiple domains, got ${domains.length}`);
  console.log(`  ✓ ${trackId}: ${bank.length} questions across ${domains.length} domains verified`);
}

// New expansion entries must be unique and retain exam-style answer/rationale structure.
for (const trackId of TRACKS) {
  const bank = Engine.getTrackBank(trackId);
  const ids = bank.map(q => q.id);
  assert.equal(new Set(ids).size, ids.length, `${trackId} contains duplicate IDs`);
  const added = bank.filter(q => Number(q.id.split('-').pop()) >= 73);
  const expectedAdded = trackId === 'ccna-sec' ? 30 : 100;
  assert.equal(added.length, expectedAdded, `${trackId} must include ${expectedAdded} expansion questions`);
  assert.ok(added.every(q => q.options.length === 4 && q.because.length > 15));
  const batchStart = trackId === 'ccna-sec' ? 93 : 163;
  const batchEnd = trackId === 'ccna-sec' ? 102 : 172;
  const latestBatch = added.filter(q => Number(q.id.split('-').pop()) >= batchStart && Number(q.id.split('-').pop()) <= batchEnd);
  assert.equal(latestBatch.length, 10, `${trackId} must include ten questions in the latest batch`);
  const answerCounts = [0, 0, 0, 0];
  latestBatch.forEach(q => answerCounts[q.answer]++);
  assert.ok(answerCounts.every(count => count >= 2 && count <= 3), `${trackId} latest-batch answers should be distributed across A/B/C/D, got ${JSON.stringify(answerCounts)}`);
  const normalizedPrompts = bank.map(q => q.q.trim().toLowerCase().replace(/\s+/g, ' '));
  assert.equal(new Set(normalizedPrompts).size, normalizedPrompts.length, `${trackId} contains duplicate normalized prompts`);
}


// CCNA Security's second expansion batch is a 20-question set with current CCNA security-fundamentals coverage.
const csecBatch2 = Engine.getTrackBank('ccna-sec').filter(q => /^q-csec-(8[3-9]|9[0-9]|10[0-2])$/.test(q.id));
assert.equal(csecBatch2.length, 20, 'CCNA Security batch 2 must contain questions 83-102');
assert.ok(csecBatch2.every(q => q.domain === '5.0 Security Fundamentals'), 'CCNA Security batch 2 must map to security fundamentals');

// CCNP new banks should also distribute native answer indices evenly
for (const ccnpTrack of ['ccnp-ent', 'ccnp-sec']) {
  const counts = [0, 0, 0, 0];
  for (const q of Engine.getTrackBank(ccnpTrack)) counts[q.answer]++;
  assert.ok(counts.every(c => c >= 12), `${ccnpTrack} native answers should be balanced across A/B/C/D, got ${JSON.stringify(counts)}`);
}

// Verify option presentation shuffling preserves the exact correct answer text
const sampleBank = Engine.getTrackBank('ccna');
const sampleSession = Engine.buildSessionQuestions('ccna', { count: 25, seed: 424242 });
assert.equal(sampleSession.length, 25, 'buildSessionQuestions respects requested count');
for (const q of sampleSession) {
  const orig = sampleBank.find(x => x.id === q.id);
  assert.equal(q.displayOptions[q.displayAnswer], orig.options[orig.answer], `Shuffled displayAnswer must match original correct option on ${q.id}`);
}

// Verify domain + difficulty + missed-only filtering & scoring
const prog = { xp: 0, streak: 0 };
const entDomains = Engine.listDomains('ccnp-ent');
const firstDom = entDomains[0].domain;
const filtered = Engine.filterBankQuestions('ccnp-ent', { domain: firstDom, difficulty: 'exam' }, prog);
assert.ok(filtered.length > 0 && filtered.every(q => q.domain === firstDom && q.difficulty === 'exam'));

const twoQs = Engine.buildSessionQuestions('ccnp-ent', { count: 2, seed: 99 }, prog);
const store = Engine.ensureQuizStore(prog, 'ccnp-ent');
store.questions[twoQs[0].id] = { correct: true, selected: twoQs[0].displayAnswer, rewarded: true, answeredAt: Date.now() };
store.questions[twoQs[1].id] = { correct: false, selected: (twoQs[1].displayAnswer + 1) % 4, rewarded: false, answeredAt: Date.now() };

const missedOnly = Engine.filterBankQuestions('ccnp-ent', { focus: 'missed' }, prog);
assert.deepEqual(missedOnly.map(x => x.id), [twoQs[1].id], 'Missed filter returns only incorrectly answered questions');

const score = Engine.scoreQuizSession(twoQs, {
  [twoQs[0].id]: twoQs[0].displayAnswer,
  [twoQs[1].id]: (twoQs[1].displayAnswer + 1) % 4
});
assert.equal(score.total, 2);
assert.equal(score.correct, 1);
assert.equal(score.missed, 1);
assert.equal(score.pct, 50);

const summary = Engine.summarizeTrackQuizProgress(prog, 'ccnp-ent');
assert.equal(summary.mastered, 1);
assert.equal(summary.missed, 1);
assert.equal(summary.total, Engine.getTrackBank('ccnp-ent').length);

console.log('Track quiz banks and engine tests passed.');
