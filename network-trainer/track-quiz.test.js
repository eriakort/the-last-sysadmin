#!/usr/bin/env node
// Unit tests for all 5 track knowledge banks (>= 172 in expanded tracks) and
// the Test Your Knowledge engine (filtering, option shuffling, scoring, persistence).
'use strict';
const assert = require('node:assert/strict');

const fs = require('node:fs');
const path = require('node:path');

require('./track-quiz-bank-core');
require('./track-quiz-bank-network-ext');
require('./track-quiz-bank-ccnp');
require('./track-quiz-bank-expansion');
require('./track-quiz-bank-ccna-v2');
require('./track-quiz-bank-ip-services-v6');
require('./track-quiz-bank-ccna-cyber');
const Engine = require('./track-quiz');

const TRACKS = ['network', 'ccna', 'ccna-sec', 'ccnp-ent', 'ccnp-sec'];
// Minimum totals per track. CCNA includes the v1.1 bank, the v2.0 delta set and the
// IPv6 IP Services counterparts, so a missing bank file fails here instead of
// silently shrinking the quiz.
const MINIMUMS = { network: 302, ccna: 255, 'ccna-sec': 135, 'ccnp-ent': 192, 'ccnp-sec': 236 };

for (const trackId of TRACKS) {
  const bank = Engine.getTrackBank(trackId);
  const minimum = MINIMUMS[trackId];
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

// Every question must keep exam-style structure, whatever id scheme it uses.
for (const trackId of TRACKS) {
  const bank = Engine.getTrackBank(trackId);
  const ids = bank.map(q => q.id);
  assert.equal(new Set(ids).size, ids.length, `${trackId} contains duplicate IDs`);
  for (const q of bank) {
    assert.ok(Array.isArray(q.options) && q.options.length === 4, `${q.id} must have 4 options`);
    assert.ok(q.because && q.because.length > 15, `Missing rationale on ${q.id}`);
  }
  const normalizedPrompts = bank.map(q => q.q.trim().toLowerCase().replace(/\s+/g, ' '));
  assert.equal(new Set(normalizedPrompts).size, normalizedPrompts.length, `${trackId} contains duplicate normalized prompts`);
}

// Option shuffling must spread the correct answer across all four positions. Source
// banks may author the answer first, which is harmless only while shuffling works.
for (const trackId of TRACKS) {
  const session = Engine.buildSessionQuestions(trackId, { count: 40, seed: 7 });
  const positions = [0, 0, 0, 0];
  session.forEach(q => positions[q.displayAnswer]++);
  assert.ok(positions.every(p => p > 0), `${trackId} shuffled answers must use all four positions, got ${JSON.stringify(positions)}`);
}

// Guard against silent question loss: every bank file on disk must be loaded by
// index.html, otherwise its questions never reach the app and the totals above
// still pass because they only read the module registry.
{
  const bankFiles = fs.readdirSync(__dirname).filter(f => /^track-quiz-bank-.*\.js$/.test(f)).sort();
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const referenced = new Set([...html.matchAll(/track-quiz-bank-[a-z0-9-]+\.js/g)].map(m => m[0]));
  for (const file of bankFiles) {
    assert.ok(referenced.has(file), `index.html does not load ${file}; its questions never reach the app`);
  }
  console.log(`  ✓ index.html loads all ${bankFiles.length} quiz bank files`);
}

// CCNA Cybersecurity follows the 200-201 CCNACBR v1.2 blueprint: exactly its five domains, and no retired IINS domains.
const CBR_DOMAINS = ['1.0 Security Concepts', '2.0 Security Monitoring', '3.0 Host-Based Analysis', '4.0 Network Intrusion Analysis', '5.0 Security Policies and Procedures'];
const cbrBank = Engine.getTrackBank('ccna-sec');
assert.ok(cbrBank.every(q => CBR_DOMAINS.includes(q.domain)), 'Every ccna-sec question must map to a 200-201 v1.2 domain');
for (const d of CBR_DOMAINS) assert.ok(cbrBank.filter(q => q.domain === d).length >= 20, `200-201 domain ${d} needs at least 20 questions`);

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
