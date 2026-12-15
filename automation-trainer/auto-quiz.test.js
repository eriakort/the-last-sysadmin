// The exam practice bank is well formed and covers every domain, and the
// Python files the worker loads are exactly the ones the server publishes.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { QUESTIONS } = require('./auto-quiz.js');
const { DOMAINS } = require('./auto-missions.js');
const labFiles = require('./lab-files.js');

const ids = new Set();
const prompts = new Set();
for (const q of QUESTIONS) {
  assert.ok(!ids.has(q.id), `duplicate id ${q.id}`); ids.add(q.id);
  const norm = q.q.trim().toLowerCase().replace(/\s+/g, ' ');
  assert.ok(!prompts.has(norm), `duplicate prompt on ${q.id}`); prompts.add(norm);
  assert.ok(DOMAINS.some(d => d.id === q.d), `${q.id}: domain ${q.d}`);
  assert.ok(q.t.split('.')[0] === q.d.split('.')[0] && /^\d\.\d+$/.test(q.t), `${q.id}: topic ${q.t} is not in domain ${q.d}`);
  assert.ok(q.q.length > 10 && q.because.length > 15, `${q.id}: text`);
  assert.ok(Array.isArray(q.options) && q.options.length === 4, `${q.id}: four options`);
  assert.equal(new Set(q.options).size, 4, `${q.id}: duplicate options`);
  assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < 4, `${q.id}: answer index`);
}
assert.ok(QUESTIONS.length >= 250, `expected at least 250 questions, got ${QUESTIONS.length}`);
for (const d of DOMAINS) {
  const n = QUESTIONS.filter(q => q.d === d.id).length;
  assert.ok(n >= 40, `domain ${d.id} has only ${n} questions`);
}
console.log(`  ✓ ${QUESTIONS.length} exam practice questions, at least 40 per domain, well formed`);

// lab-core.mjs (browser and Node) and lab-files.js (server) list the same files.
const core = fs.readFileSync(path.join(__dirname, 'lab-core.mjs'), 'utf8');
const pylib = [...core.matchAll(/file: '([^']+)'/g)].map(m => m[1]);
const pkg = JSON.parse(core.match(/LAB_PACKAGE = (\[[^\]]+\])/)[1].replace(/'/g, '"'));
assert.deepEqual(pylib, labFiles.PYLIB, 'lab-core.mjs PYLIB differs from lab-files.js');
assert.deepEqual(pkg, labFiles.LAB_PACKAGE, 'lab-core.mjs LAB_PACKAGE differs from lab-files.js');
for (const f of labFiles.PUBLIC) assert.ok(fs.existsSync(path.join(__dirname, '..', f)), `${f} is missing`);
const onDisk = fs.readdirSync(path.join(__dirname, 'py', 'halcyon_lab')).filter(f => f.endsWith('.py')).sort();
assert.deepEqual(onDisk, [...labFiles.LAB_PACKAGE].sort(), 'every halcyon_lab module is loaded by the worker');
console.log('  ✓ the worker loads exactly the Python files the server publishes');
console.log('Automation quiz and file list tests passed.');
