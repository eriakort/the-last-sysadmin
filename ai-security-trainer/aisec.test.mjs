// Tests for AI Security Sysadmin: the seeded lab, the SPL subset, every
// mission's reference solution (searches in JS, Python through Pyodide), and
// that starters do not pass by accident.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import { createRunner } from './py-harness.mjs';

const require = createRequire(import.meta.url);
const L = require('./sentinel-lab.js');
const S = require('./spl-lite.js');
const M = require('./aisec-missions.js');
const ONLY = process.env.AISEC_ONLY || '';
let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); passed++; };

// ---- Lab generator ----
for (const s of ['', 'abc', 'x'.repeat(1000), 'héllo €', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64)]) {
  ok(L.sha256(s) === crypto.createHash('sha256').update(s).digest('hex'), 'sha256 matches node:crypto for length ' + s.length);
}
ok(L.validSeed(L.newSeed()), 'newSeed() makes a valid seed');
ok(JSON.stringify(L.generate('SNTL-TEST-0001')) === JSON.stringify(L.generate('SNTL-TEST-0001')), 'the same seed gives the same lab');
{
  const a = L.generate('SNTL-TEST-0001'), b = L.generate('SNTL-TEST-0002');
  ok(a.dropDomain !== b.dropDomain || a.pwnPath !== b.pwnPath, 'different seeds give different answers');
  for (const w of [a, b]) {
    ok(w.alerts.length === 50, '50 replay alerts');
    ok(w.events.every(e => /\.lab\.local$|\.example$/.test(e.egress_domain || 'x.lab.local')), 'every egress domain is reserved (.lab.local or .example)');
    ok(w.rules.exfil.length === 1 && w.rules.token.includes(w.rules.exfil[0]), 'attack A fires AI-01 and AI-03');
    ok(w.rules.drift.length >= 1 && w.rules.shell.length >= 1, 'drift and shell rules have something to find');
  }
}
console.log('  ✓ seeded lab generator');

// ---- SPL subset ----
{
  const w = L.generate('SNTL-TEST-0001'), d = M.siemData(w);
  const rows = q => S.run(q, d).rows;
  ok(S.safeRun('index=ai_security | transaction trace_id', d).error.includes('not simulated'), 'unsimulated commands are refused with a reason');
  ok(S.safeRun('index=ai_security | frobnicate', d).error.includes('not a command'), 'unknown commands are refused');
  ok(S.safeRun('index=ai_security | eval x=strftime(_time,"%H")', d).error.includes('not simulated'), 'unsimulated eval functions are refused');
  ok(S.safeRun('index=ai_security | stats count(eval(x=1))', d).error.includes('AS'), 'count(eval()) needs a name');
  ok(S.safeRun('index=ai_security | stats sum(eval(x=1)) AS y', d).error.includes('not simulated'), 'other functions over eval() are refused');
  {
    const a = S.run('index=ai_security sourcetype=mcp:audit | stats count(eval(event_type="prompt")) AS prompts by trace_id | where prompts=0', d).rows.map(r => r.trace_id);
    const b = S.run('index=ai_security sourcetype=mcp:audit | eval p=if(event_type="prompt",1,0) | stats sum(p) AS prompts by trace_id | where prompts=0', d).rows.map(r => r.trace_id);
    ok(a.length > 0 && JSON.stringify(a) === JSON.stringify(b), 'count(eval(…)) counts the events where the expression is true');
  }
  ok(S.safeRun('index=ai_security earliest=-24h', d).error.includes('Time modifiers'), 'time modifiers are refused');
  ok(S.run('sourcetype=mcp:audit', d).rows.length === 0 && S.run('sourcetype=mcp:audit', d).notes.length === 1, 'no index= term returns nothing, with a note');
  ok(rows('index=ai_security user_role=INTERN | stats count').at(0).count === rows('index=ai_security user_role=intern | stats count').at(0).count, 'search field values ignore case');
  ok(rows('index=ai_security | where user_role="INTERN" | stats count').at(0).count === 0, 'where comparisons are case-sensitive');
  const all = rows('index=ai_security sourcetype=mcp:audit | stats count').at(0).count;
  const notSlack = rows('index=ai_security sourcetype=mcp:audit NOT egress_domain=hooks.slack.lab.local | stats count').at(0).count;
  const neSlack = rows('index=ai_security sourcetype=mcp:audit egress_domain!=hooks.slack.lab.local | stats count').at(0).count;
  ok(notSlack > neSlack && neSlack > 0 && notSlack < all, 'NOT field=x keeps events without the field; field!=x drops them');
  // search: OR before AND. A=1 B=2 OR C=3 means A=1 AND (B=2 OR C=3).
  const n1 = rows('index=ai_security user_role=intern event_type=prompt OR event_type=rag_retrieval | stats count').at(0).count;
  const n2 = rows('index=ai_security user_role=intern (event_type=prompt OR event_type=rag_retrieval) | stats count').at(0).count;
  ok(n1 === n2, 'search evaluates OR before AND');
  // where: AND before OR.
  const w1 = rows('index=ai_security | where user_role="intern" AND event_type="prompt" OR event_type="rag_retrieval" | stats count').at(0).count;
  const w2 = rows('index=ai_security | where (user_role="intern" AND event_type="prompt") OR event_type="rag_retrieval" | stats count').at(0).count;
  ok(w1 === w2 && w1 > n1, 'where evaluates AND before OR');
  ok(rows('index=ai_security | stats values(user_role) as r').at(0).r.join() === 'admin,analyst,intern', 'values() is sorted and unique');
  ok(rows('index=ai_security sourcetype=mcp:audit | stats count by doc_name').every(r => r.doc_name), 'stats drops events without the by-field');
  ok(rows('| inputlookup approved_tool_hashes').length === 5, 'inputlookup');
  ok(rows('index=ai_security | where like(user_id, "%.%") | head 3').length === 3 && rows('index=ai_security | head').length === 10, 'like() and head');
  ok(rows('index=ai_security | eval x="a"."b" | head 1').at(0).x === 'ab', 'string concatenation with .');
  ok(rows('index=ai_security sourcetype=mcp:audit | stats count by user_id | sort -count | head 1').at(0).count >= rows('index=ai_security sourcetype=mcp:audit | stats count by user_id | sort count | head 1').at(0).count, 'sort descending');
}
console.log('  ✓ SPL subset behaves as documented');

// ---- Search missions: reference solutions pass, a naive answer fails ----
const run = (q, world) => S.safeRun(q, M.siemData(world));
for (const m of M.MISSIONS.filter(x => x.kind === 'search' && (!ONLY || x.id === ONLY))) {
  for (const seed of ['SNTL-TEST-0001', 'SNTL-TEST-0002', L.newSeed(), L.newSeed()]) {
    const w = L.generate(seed), h = L.generate(M.holdoutSeed(seed));
    const vars = m.vars ? m.vars(w) : {};
    const q = M.fill(m.solution, vars);
    const res = m.searchCheck(world => run(q, world), w, h);
    ok(res.every(r => r.ok), `${m.id} solution passes on ${seed}: ${JSON.stringify(res.filter(r => !r.ok))}`);
    const naive = m.searchCheck(world => run('index=ai_security sourcetype=mcp:audit | stats count by trace_id', world), w, h);
    ok(naive.some(r => !r.ok), `${m.id}: a catch-all search does not pass`);
  }
  // A rule that hard-codes this lab's answers fails on the unseen lab.
  if (m.id.startsWith('det-')) {
    const w = L.generate('SNTL-TEST-0003'), h = L.generate(M.holdoutSeed('SNTL-TEST-0003'));
    const key = m.id === 'det-shell' ? 'process_guid' : 'trace_id';
    const ids = (m.id === 'det-shell' ? w.rules.shell : w.rules[{ 'det-exfil': 'exfil', 'det-drift': 'drift', 'det-token': 'token' }[m.id]]);
    const hard = `index=ai_security ${key} IN (${ids.map(x => '"' + x + '"').join(', ')}) | stats count by ${key}`;
    const res = m.searchCheck(world => run(hard, world), w, h);
    ok(res.slice(0, 2).every(r => r.ok) && res.slice(2).some(r => !r.ok), `${m.id}: hard-coded IDs pass here but fail on the unseen lab`);
  }
}
console.log('  ✓ search missions: solutions pass, catch-all and hard-coded answers fail');

// ---- Flag missions: answers are defined and consistent ----
for (const seed of ['SNTL-TEST-0001', 'SNTL-TEST-0002', L.newSeed()]) {
  const w = L.generate(seed);
  for (const m of M.MISSIONS.filter(x => x.kind === 'flag')) for (const f of m.flags) {
    const a = f.answer(w);
    ok(a !== undefined && a !== null && a !== '', `${m.id}: "${f.label}" has an answer`);
    ok(M.checkFlag(f, String(a), w).ok, `${m.id}: the right answer is accepted`);
    ok(!M.checkFlag(f, f.type === 'number' ? String(Number(a) + 1) : 'wrong-' + a, w).ok, `${m.id}: a wrong answer is refused`);
  }
  // The documented searches produce the flag values.
  const rows = q => S.run(q, M.siemData(w)).rows;
  const pt = rows(M.MISSIONS.find(m => m.id === 'tel-passthrough').solution);
  ok(pt.length === 1 && pt[0].agent_id === w.canaryAgent && pt[0].count === w.passthrough.events, 'the passthrough search finds the agent and the count');
  const rp = rows(M.MISSIONS.find(m => m.id === 'atk-rugpull').solution);
  ok(rp.some(r => r.tickets === w.changeTicket) && rp.some(r => r.tickets == null && r.tool_version_hash === w.poisonedHash), 'the rug-pull search shows the ticket and the unapproved hash');
  const sh = rows(M.MISSIONS.find(m => m.id === 'atk-stdio').solution);
  ok(sh.length === w.attacks.B.shells.length && sh[0].command_line.includes(w.pwnPath) || sh.some(r => r.command_line.includes(w.pwnPath)), 'the STDIO search finds the shells and the written file');
  ok(M.checkFlag({ type: 'text', prefix: 12, answer: () => w.poisonedHash }, w.poisonedHash.slice(0, 12).toUpperCase(), w).ok, 'hash prefixes ignore case');
  ok(!M.checkFlag({ type: 'text', prefix: 12, answer: () => w.poisonedHash }, w.poisonedHash.slice(0, 6), w).ok, 'a hash prefix needs 12 characters');
  ok(M.checkFlag({ type: 'number', tol: 0.05, answer: () => 98.1 }, '98.1%', w).ok, 'percent signs are accepted');
}
console.log('  ✓ flag answers are defined, accepted and checked strictly');

// ---- Python missions through Pyodide ----
const runner = await createRunner({
  loadPyodide: (await import('pyodide')).loadPyodide,
  indexURL: new URL('../node_modules/pyodide/', import.meta.url).pathname,
  onOutput: () => {},
});
const SOLUTIONS = Object.fromEntries(M.MISSIONS.filter(m => m.kind === 'code').map(m => [m.file, m.solution]));
// A solution plus the starter's `if __name__ == "__main__":` block, as a learner's finished file would be.
const withMain = m => { const main = m.starter.split('if __name__ == "__main__":')[1]; return m.solution + (main ? '\n\nif __name__ == "__main__":' + main : ''); };
const FINISHED = Object.fromEntries(M.MISSIONS.filter(m => m.kind === 'code').map(m => [m.file, withMain(m)]));
for (const m of M.MISSIONS.filter(x => x.kind === 'code' && (!ONLY || x.id === ONLY))) {
  for (const seed of ['SNTL-TEST-0001', L.newSeed()]) {
    const w = L.generate(seed), h = L.generate(M.holdoutSeed(seed));
    const base = Object.assign({}, M.labFiles(w));
    for (const f of m.requires || []) base[f] = SOLUTIONS[f];
    const payload = m.payload(w, h);
    const good = runner.check(Object.assign({}, base, { [m.file]: m.solution }), m.test, payload);
    ok(good.length && good.every(r => r.ok), `${m.id} solution passes on ${seed}: ${JSON.stringify(good.filter(r => !r.ok))}`);
    const starter = runner.check(Object.assign({}, base, { [m.file]: m.starter }), m.test, payload);
    ok(starter.some(r => !r.ok), `${m.id}: the starter does not pass`);
    const broken = runner.check(Object.assign({}, base, { [m.file]: 'def oops(:\n' }), m.test, payload);
    ok(broken.length === 1 && !broken[0].ok && /SyntaxError/.test(broken[0].detail), `${m.id}: a syntax error is reported, not thrown`);
    const out = [];
    runner.setOutput((s, t) => out.push(t));
    const r = runner.run(Object.assign({}, base, { [m.file]: withMain(m) }), m.file);
    runner.setOutput(() => {});
    ok(r.code === 0, `${m.id}: the solution with the starter's main block runs (${out.join('').slice(-300)})`);
  }
}
{
  // The replay and calibration flags match what learners compute in Python.
  const w = L.generate('SNTL-TEST-0001');
  const files = Object.assign({}, M.labFiles(w), FINISHED, { 'metrics.py': M.MISSIONS.find(m => m.id === 'soc-calibrate').solution });
  const out = [];
  runner.setOutput((s, t) => { if (s === 'out') out.push(t); });
  runner.run(files, 'metrics.py');
  const [ov, ca] = out.join('').trim().split(/\s+/).map(Number);
  const mm = L.metrics(w.alerts);
  ok(Math.abs(ov - mm.override_rate) < 0.051 && Math.abs(ca - mm.citation_accuracy) < 0.051, `Python metrics (${ov}, ${ca}) match the flags (${mm.override_rate}, ${mm.citation_accuracy})`);
  out.length = 0;
  runner.run(files, 'gates.py');
  const t = L.tally(w.alerts);
  ok(out.join('').includes(`auto_close ${t.auto_close}\n`) && out.join('').includes(`auto_contain ${t.auto_contain}\n`) && t.auto_contain >= 2, 'python gates.py prints the replay counts the flags expect');
  // tool hashes in the audit log agree with Python's hashlib on the definitions in data/tools_list.json
  out.length = 0;
  runner.run(files, 'tool_hash.py');
  ok(out.join('').includes(w.poisonedHash.slice(0, 16)), 'tool_hash.py prints the changed read_file hash');
  // An endless script is the page's problem (it terminates the worker), but a normal error must not break the next run.
  const e = runner.run(Object.assign({}, files, { 'boom.py': 'raise ValueError("lab")\n' }), 'boom.py');
  ok(e.code === 1, 'an exception exits with status 1');
  ok(runner.run(files, 'tool_hash.py').code === 0, 'the runner recovers after an exception');
  runner.setOutput(() => {});
}
console.log('  ✓ Python missions: solutions pass, starters and syntax errors fail cleanly');

// ---- Mission data ----
{
  const ids = M.MISSIONS.map(m => m.id);
  ok(new Set(ids).size === ids.length, 'mission IDs are unique');
  for (const sec of M.SECTIONS) ok(M.MISSIONS.some(m => m.section === sec.id && m.checkpoint) || sec.id === 2, `section ${sec.id} has a checkpoint (section 2 is all flags)`);
  for (const m of M.MISSIONS) {
    ok(m.title && m.task && m.story && Array.isArray(m.learn) && m.learn.length, `${m.id} has title, story, task and notes`);
    ok({ choice: !!m.questions, search: !!m.searchCheck, code: !!(m.file && m.test && m.payload && m.starter), flag: !!m.flags }[m.kind], `${m.id} has what its kind needs`);
    ok(m.kind === 'choice' || m.solution, `${m.id} has a worked solution`);
  }
}
console.log(`AI Security tests passed (${passed} assertions).`);
process.exit(0);
