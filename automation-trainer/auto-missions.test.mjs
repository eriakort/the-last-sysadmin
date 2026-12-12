// Every Automation Sysadmin mission must be well formed, must fail its checks
// as delivered, and must pass them after its reference solution is run
// through the real lab shell, Git simulator and Python (Pyodide).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { loadPyodide } from 'pyodide';
import { createLab } from './lab-core.mjs';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const { DOMAINS, CHAPTERS, missions, GIT_SETUPS } = require('./auto-missions.js');
const SOLUTIONS = require('./auto-solutions.js');
const { GitWorld, snapshot, unifiedHunks } = require('./git-sim.js');
const { LabShell } = require('./auto-shell.js');

const only = process.argv[2];
let out = '';
const lab = await createLab({
  loadPyodide,
  indexURL: path.dirname(require.resolve('pyodide/package.json')) + '/',
  readBytes: async p => new Uint8Array(fs.readFileSync(path.join(here, p))),
  readText: async p => fs.readFileSync(path.join(here, p), 'utf8'),
  onOutput: (s, t) => { out += t; },
});

// ---- shape ----
const ids = new Set();
for (const m of missions) {
  const where = `mission ${m.id}`;
  assert.ok(!ids.has(m.id), `${where}: duplicate id`); ids.add(m.id);
  assert.ok(CHAPTERS.some(c => c.id === m.ch), `${where}: unknown chapter ${m.ch}`);
  for (const k of ['title', 'story', 'objective', 'debrief']) assert.ok(typeof m[k] === 'string' && m[k].length > (k === 'title' ? 5 : 20), `${where}: ${k}`);
  assert.ok(m.ticket && m.ticket.id && m.ticket.from && /^P[1-4]$/.test(m.ticket.priority) && m.ticket.symptom, `${where}: ticket`);
  assert.ok(m.learn && m.learn.concept && m.learn.example, `${where}: learn`);
  assert.equal(m.hints.length, 3, `${where}: three hints`);
  for (const q of [m.diagnose, ...(m.questions || [])]) {
    assert.ok(q.q && Array.isArray(q.options) && q.options.length >= 3 && q.because, `${where}: question shape`);
    assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length, `${where}: answer index`);
    assert.equal(new Set(q.options).size, q.options.length, `${where}: duplicate options`);
  }
  for (const t of m.topics) assert.ok(DOMAINS.some(d => d.id.split('.')[0] === t.split('.')[0]) && /^\d\.\d+$/.test(t), `${where}: topic ${t}`);
  assert.ok(m.check === null ? (m.questions || []).length > 0 : lab.checkIds.includes(m.check), `${where}: check ${m.check} is not registered`);
  if (m.git) assert.ok(GIT_SETUPS[m.git], `${where}: git set-up ${m.git}`);
  for (const k of m.env || []) assert.ok(lab.keys[k], `${where}: unknown environment key ${k}`);
  if (m.open) assert.ok(m.files[m.open] !== undefined, `${where}: open file ${m.open}`);
  assert.ok(SOLUTIONS[m.id], `${where}: no reference solution`);
}
console.log(`  ✓ ${missions.length} missions are well formed (${CHAPTERS.length} chapters)`);

// ---- behaviour ----
function workspace(m) {
  const files = JSON.parse(JSON.stringify(m.files || {}));
  const git = new GitWorld();
  if (m.git) GIT_SETUPS[m.git](git, files);
  const env = Object.fromEntries((m.env || []).map(k => [k, lab.keys[k]]));
  return { ws: { files, env, cwd: '' }, git, state: null };
}
function runChecks(m, w) {
  return lab.check({ files: w.ws.files, env: w.ws.env, scenario: m.scenario || {}, git: snapshot(w.git) }, m.check);
}
let failures = 0;
for (const m of missions) {
  if (only && m.id !== only) continue;
  const w = workspace(m);
  // As delivered, the mission must not already be solved.
  if (m.check) {
    const before = runChecks(m, w);
    assert.ok(before.length > 0, `${m.id}: no checks`);
    if (before.every(c => c.ok)) { console.error(`  ✗ ${m.id}: the starting state already passes every check`); failures++; continue; }
  }
  // Run the reference solution through the real shell.
  const printed = [];
  const shell = new LabShell(w.ws, {
    git: w.git, unifiedHunks, libraries: lab.libraries, pythonVersion: lab.version,
    print: (t, cls) => printed.push((cls === 'err' ? '! ' : '') + t),
    python: async spec => {
      const ctx = { files: w.ws.files, env: w.ws.env, scenario: m.scenario || {}, cwd: spec.cwd, state: w.state };
      out = '';
      const res = spec.module ? lab.runModule(ctx, spec.module, spec.argv) : spec.code !== undefined ? lab.runCode(ctx, spec.code, spec.argv) : lab.runFile(ctx, spec.file, spec.argv);
      w.state = res.state;
      for (const k of Object.keys(w.ws.files)) if (!(k in res.files)) delete w.ws.files[k];
      Object.assign(w.ws.files, res.files);
      printed.push(out);
      return { code: res.result };
    },
    http: async req => lab.http({ files: w.ws.files, env: w.ws.env, scenario: m.scenario || {}, state: w.state }, req).result,
  });
  let answers = null;
  for (const step of SOLUTIONS[m.id]) {
    if (step.write) Object.assign(w.ws.files, step.write);
    if (step.answers) answers = step.answers;
    if (step.sh) {
      const code = await shell.exec(step.sh);
      assert.equal(code, step.expectCode ?? 0, `${m.id}: "${step.sh}" exited ${code}\n${printed.slice(-3).join('\n')}`);
    }
  }
  if (m.questions) {
    assert.deepEqual(answers, m.questions.map(q => q.answer), `${m.id}: the solution's answers`);
  }
  if (m.check) {
    const after = runChecks(m, w);
    const bad = after.filter(c => !c.ok);
    if (bad.length) { console.error(`  ✗ ${m.id}: ${bad.map(c => `${c.label} — ${c.detail}`).join('\n      ')}`); failures++; continue; }
  }
  console.log(`  ✓ ${m.id}`);
}
assert.equal(failures, 0, `${failures} mission(s) failed`);
console.log('Automation mission tests passed.');
