// The AI Security exam practice bank is well formed, covers every objective of
// both exams in proportion to their published weights, and gives a test-taker
// no shortcut: the correct option is not systematically the longest one, and
// absolute words ("always", "never") do not mark the wrong ones.
'use strict';
const assert = require('node:assert/strict');
const { EXAMS, DOMAINS, OBJECTIVES, QUESTIONS } = require('./aisec-quiz.js');

const ok = (m) => console.log('  ✓ ' + m);

// Structure
const ids = new Set();
const prompts = new Set();
for (const q of QUESTIONS) {
  assert.ok(!ids.has(q.id), `duplicate id ${q.id}`); ids.add(q.id);
  const norm = q.q.trim().toLowerCase().replace(/\s+/g, ' ');
  assert.ok(!prompts.has(norm), `duplicate question ${q.id}`); prompts.add(norm);
  assert.ok(EXAMS.some((e) => e.id === q.exam), `${q.id}: exam ${q.exam}`);
  const dom = DOMAINS.find((d) => d.id === q.d);
  assert.ok(dom && dom.exam === q.exam, `${q.id}: domain ${q.d} does not belong to ${q.exam}`);
  assert.ok(OBJECTIVES[q.t], `${q.id}: objective ${q.t} is not in the outline`);
  const objDomain = q.exam === 'secai' ? 'S' + q.t[0] : q.t.slice(0, 2);
  assert.equal(objDomain, q.d, `${q.id}: objective ${q.t} is not in domain ${q.d}`);
  assert.ok(Array.isArray(q.options) && q.options.length === 4, `${q.id}: four options`);
  assert.equal(new Set(q.options).size, 4, `${q.id}: duplicate options`);
  assert.ok(q.options.every((o) => typeof o === 'string' && o.trim().length > 0), `${q.id}: empty option`);
  assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4, `${q.id}: answer index`);
  assert.ok(q.q.length > 15 && q.because.length >= 70, `${q.id}: question or explanation too short`);
  assert.ok(!/\b(option|answer) [A-D]\b|all of the above|none of the above/i.test(q.options.join(' ')), `${q.id}: options must stand alone when shuffled`);
}
ok(`${QUESTIONS.length} questions, each tied to its exam, domain and objective, with four distinct options`);

// Size and coverage
assert.ok(QUESTIONS.length >= 400, `expected at least 400 questions, got ${QUESTIONS.length}`);
for (const t of Object.keys(OBJECTIVES)) {
  const n = QUESTIONS.filter((q) => q.t === t).length;
  assert.ok(n >= 10, `objective ${t} has only ${n} questions`);
}
for (const e of EXAMS) {
  const pool = QUESTIONS.filter((q) => q.exam === e.id);
  assert.ok(pool.length >= e.questions * 1.8, `${e.id}: the bank should hold well over one full mock (${pool.length})`);
  for (const d of DOMAINS.filter((x) => x.exam === e.id)) {
    const share = pool.filter((q) => q.d === d.id).length / pool.length * 100;
    assert.ok(Math.abs(share - d.weight) <= 4, `${d.id}: ${share.toFixed(1)}% of the bank vs ${d.weight}% of the exam`);
    // A full mock draws weight x questions from the domain; the domain must have enough.
    assert.ok(pool.filter((q) => q.d === d.id).length >= Math.ceil(d.weight / 100 * e.questions), `${d.id}: too few for a full mock`);
  }
}
ok('every objective has at least 10 questions and each domain\'s share matches its exam weight within 4 points');

// No length shortcut: where the correct option ranks by length is spread out.
const rank = [0, 0, 0, 0];
const ratios = [];
for (const q of QUESTIONS) {
  const L = q.options.map((o) => o.length);
  rank[L.filter((x) => x > L[q.answer]).length]++;
  const others = L.filter((_, i) => i !== q.answer);
  ratios.push(L[q.answer] / (others.reduce((a, b) => a + b, 0) / 3));
}
ratios.sort((a, b) => a - b);
const longestShare = rank[0] / QUESTIONS.length;
const median = ratios[ratios.length >> 1];
assert.ok(longestShare <= 0.4, `the correct option is the longest in ${(longestShare * 100).toFixed(0)}% of questions`);
assert.ok(rank.every((n) => n / QUESTIONS.length >= 0.1), `length ranks are lopsided: ${rank.join('/')}`);
assert.ok(median > 0.85 && median < 1.15, `correct options are ${median.toFixed(2)}x the length of the others (median)`);
ok(`picking the longest option is no shortcut (correct = longest in ${(longestShare * 100).toFixed(0)}%, median length ratio ${median.toFixed(2)})`);

// No absolute-word shortcut.
const ABS = /\b(always|never|cannot|impossible|guarantee[sd]?|immune|entirely|completely|nothing|none)\b/i;
let absCorrect = 0, absWrong = 0;
for (const q of QUESTIONS) q.options.forEach((o, i) => { if (ABS.test(o)) { if (i === q.answer) absCorrect++; else absWrong++; } });
const rateCorrect = absCorrect / QUESTIONS.length, rateWrong = absWrong / (QUESTIONS.length * 3);
assert.ok(rateWrong - rateCorrect < 0.03, `absolute words mark wrong options: ${(rateWrong * 100).toFixed(1)}% vs ${(rateCorrect * 100).toFixed(1)}%`);
ok(`absolute words appear about as often in correct options (${(rateCorrect * 100).toFixed(1)}%) as in wrong ones (${(rateWrong * 100).toFixed(1)}%)`);

console.log('AI Security exam bank tests passed.');
