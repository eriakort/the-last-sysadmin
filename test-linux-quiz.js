#!/usr/bin/env node
// Unit tests for the Linux Sysadmin Test Knowledge question bank and quiz engine.
'use strict';
const assert = require('node:assert/strict');
const bank = require('./linux-quiz-bank.js');
const quiz = require('./linux-quiz.js');

assert.ok(Array.isArray(bank.DOMAINS) && bank.DOMAINS.length === 6, 'Linux quiz bank must define 6 domains');
assert.ok(Array.isArray(bank.QUESTIONS) && bank.QUESTIONS.length >= 100, `Linux quiz bank must contain >= 100 questions, got ${bank.QUESTIONS && bank.QUESTIONS.length}`);

const ids = new Set();
const prompts = new Set();
for (const q of bank.QUESTIONS) {
  assert.ok(q.id && !ids.has(q.id), `Duplicate or missing id: ${q.id}`);
  ids.add(q.id);
  assert.ok(bank.DOMAINS.some(d => d.id === q.domain), `Unknown domain on ${q.id}: ${q.domain}`);
  assert.ok(q.topic && typeof q.topic === 'string', `Missing topic on ${q.id}`);
  assert.ok(q.command && typeof q.command === 'string', `Missing command on ${q.id}`);
  assert.ok(q.difficulty === 'core' || q.difficulty === 'exam', `Invalid difficulty on ${q.id}: ${q.difficulty}`);
  const norm = String(q.q || '').trim().toLowerCase().replace(/\s+/g, ' ');
  assert.ok(norm.length > 10 && !prompts.has(norm), `Duplicate or short prompt on ${q.id}`);
  prompts.add(norm);
  assert.ok(Array.isArray(q.options) && q.options.length === 4, `${q.id} must have 4 options`);
  assert.equal(new Set(q.options).size, 4, `${q.id} must have 4 distinct options`);
  assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4, `${q.id} answer out of range`);
  assert.ok(q.because && q.because.length > 15, `Missing rationale on ${q.id}`);
}

for (const d of bank.DOMAINS) {
  const n = bank.QUESTIONS.filter(q => q.domain === d.id).length;
  assert.ok(n >= 15, `Domain ${d.id} has too few questions (${n})`);
}

// Verify deterministic option shuffling spreads displayAnswer across all 4 slots.
const session = quiz.buildSessionQuestions({ count: 40, seed: 2026 });
assert.equal(session.length, 40);
const pos = [0, 0, 0, 0];
for (const q of session) {
  const orig = bank.QUESTIONS.find(x => x.id === q.id);
  assert.equal(q.displayOptions[q.displayAnswer], orig.options[orig.answer], `Shuffled displayAnswer mismatch on ${q.id}`);
  pos[q.displayAnswer]++;
}
assert.ok(pos.every(c => c > 0), `Shuffled display answers should use all 4 slots, got ${JSON.stringify(pos)}`);

// Filtering and scoring
const store = {
  questions: {
    [session[0].id]: { correct: true, selected: session[0].displayAnswer },
    [session[1].id]: { correct: false, selected: (session[1].displayAnswer + 1) % 4 }
  }
};
const missed = quiz.filterQuestions({ focus: 'missed' }, store);
assert.deepEqual(missed.map(x => x.id), [session[1].id]);

const score = quiz.scoreSession(session.slice(0, 2), {
  [session[0].id]: session[0].displayAnswer,
  [session[1].id]: (session[1].displayAnswer + 1) % 4
});
assert.equal(score.total, 2);
assert.equal(score.correct, 1);
assert.equal(score.missed, 1);
assert.equal(score.pct, 50);

console.log(`Linux quiz bank and engine tests passed (${bank.QUESTIONS.length} questions across ${bank.DOMAINS.length} domains).`);
