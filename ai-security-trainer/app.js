// AI Security Sysadmin: Project Sentinel-AI in the browser.
// The lab (sentinel-lab.js) is generated from the learner's seed; searches run
// in spl-lite.js; Python runs in a worker (aisec-worker.js) on the Pyodide
// runtime that Automation Sysadmin vendors.
const L = window.SentinelLab, S = window.SplLite, M = window.AisecMissions;
const QZ = window.AISEC_QUIZ; // exam practice bank: CompTIA SecAI+ and ISACA AAISM
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// `code` and **bold** in mission text; everything else is escaped.
const rich = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');

const STORE_KEY = 'lastSysadmin.aisec.v1';
const RUN_LIMIT_MS = 20000;
const CHECK_LIMIT_MS = 60000;
const MISSIONS = M.MISSIONS, byId = Object.fromEntries(MISSIONS.map(m => [m.id, m]));

// ---------- state ----------
// seedSetAt: when the learner chose this lab (ms); 0 for a lab this browser made by itself,
// so that signing in adopts the account's lab instead of replacing it.
const emptyQuiz = () => ({ best: {}, last: null, missed: [], history: [] });
const empty = () => ({ v: 1, seed: '', seedSetAt: 0, solved: {}, peeked: {}, flags: {}, choices: {}, files: {}, query: '', history: [], current: null, pane: 'search', openFile: null, quiz: emptyQuiz(), syncUpdatedAt: null });
function cleanQuiz(qz) {
  const out = emptyQuiz();
  if (!qz || typeof qz !== 'object') return out;
  if (qz.best && typeof qz.best === 'object' && !Array.isArray(qz.best)) for (const [k, v] of Object.entries(qz.best)) if (Number.isFinite(Number(v))) out.best[k] = Math.max(0, Math.min(100, Math.round(Number(v))));
  if (qz.last && typeof qz.last === 'object') out.last = qz.last;
  if (Array.isArray(qz.missed)) out.missed = qz.missed.filter(x => typeof x === 'string').slice(0, 600);
  if (Array.isArray(qz.history)) out.history = qz.history.filter(h => h && typeof h === 'object').slice(0, 50);
  return out;
}
let state = (() => {
  try {
    const raw = Object.assign(empty(), JSON.parse(localStorage.getItem(STORE_KEY) || '{}'));
    for (const k of ['solved', 'peeked', 'flags', 'choices', 'files']) if (!raw[k] || typeof raw[k] !== 'object' || Array.isArray(raw[k])) raw[k] = {};
    if (!Array.isArray(raw.history)) raw.history = [];
    raw.quiz = cleanQuiz(raw.quiz);
    return raw;
  } catch (_) { return empty(); }
})();
if (!L.validSeed(state.seed)) { state.seed = L.newSeed(); state.seedSetAt = 0; }
let saveWarned = false;
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  catch (_) { if (!saveWarned) { saveWarned = true; setQStatus('Your browser did not let this page save progress (storage full or blocked).', true); } }
  if (syncClient) syncClient.pushSoon();
}
let syncClient = null;
save();

let world = L.generate(state.seed), holdout = null, labFiles = M.labFiles(world);
const getHoldout = () => holdout || (holdout = L.generate(M.holdoutSeed(state.seed)));
const siem = () => M.siemData(world);

// ---------- Python worker ----------
let worker = null, pyReady = false, seq = 0, pending = new Map(), busy = false;
function setStatus(text, kind) { const s = $('status'); s.textContent = text; s.className = 'status' + (kind ? ' ' + kind : ''); }
function startWorker() {
  if (worker) return;
  pyReady = false;
  setStatus('Starting Python… (first time: about 13 MB)');
  worker = new Worker(new URL('aisec-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ev => {
    const msg = ev.data;
    if (msg.type === 'ready') { pyReady = true; setStatus(`Python ${msg.version} ready`, 'ready'); $('runBtn').disabled = false; return; }
    if (msg.type === 'fatal') { setStatus('Python could not start: ' + msg.message, 'error'); return; }
    if (msg.type === 'output') { print(msg.text, msg.stream === 'err' ? 'err' : ''); return; }
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id); clearTimeout(p.timer);
    if (msg.type === 'result') p.resolve(msg.result); else p.reject(new Error(msg.message));
  };
  worker.onerror = e => setStatus('Python worker error: ' + (e.message || 'unknown'), 'error');
}
function restartWorker(reason) {
  if (worker) worker.terminate();
  worker = null;
  for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error(reason)); }
  pending.clear();
  $('runBtn').disabled = true;
  startWorker();
}
function call(msg, limit) {
  startWorker();
  return new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => { restartWorker('stopped'); reject(new Error(`Stopped after ${Math.round(limit / 1000)} seconds. Look for a loop that never ends.`)); }, limit);
    pending.set(id, { resolve, reject, timer });
    worker.postMessage(Object.assign({ id }, msg));
  });
}
const out = $('out');
function print(text, cls) {
  const span = document.createElement('span');
  if (cls) span.className = cls;
  span.textContent = text;
  out.appendChild(span);
  while (out.childNodes.length > 3000) out.removeChild(out.firstChild);
  out.scrollTop = out.scrollHeight;
}

// ---------- learner files ----------
function ensureFile(name, text) { if (state.files[name] == null) { state.files[name] = text; save(); } }
const learnerFiles = () => Object.assign({}, state.files);
const pyFiles = () => Object.assign({}, labFiles, learnerFiles());
const code = $('code');
function refreshFiles() {
  const names = Object.keys(state.files).sort();
  if (!names.length) ensureFile('scratch.py', 'import json\n\nwith open("data/mcp_audit.jsonl") as f:\n    events = [json.loads(line) for line in f]\nprint(len(events), "audit events")\n');
  const list = Object.keys(state.files).sort();
  if (!state.openFile || state.files[state.openFile] == null) state.openFile = list[0];
  $('fileSel').innerHTML = list.map(n => `<option value="${esc(n)}"${n === state.openFile ? ' selected' : ''}>${esc(n)}</option>`).join('');
  code.value = state.files[state.openFile] || '';
  updateGutter();
}
function updateGutter() {
  const n = code.value.split('\n').length;
  let s = ''; for (let i = 1; i <= n; i++) s += i + '\n';
  $('gutter').textContent = s;
  $('gutter').scrollTop = code.scrollTop;
}
let storeTimer = null;
function flushEditor() { if (state.openFile && state.files[state.openFile] !== code.value) { state.files[state.openFile] = code.value; save(); } }
code.addEventListener('input', () => { updateGutter(); clearTimeout(storeTimer); storeTimer = setTimeout(flushEditor, 400); });
code.addEventListener('scroll', () => { $('gutter').scrollTop = code.scrollTop; });
code.addEventListener('keydown', e => {
  if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault();
    const s = code.selectionStart, en = code.selectionEnd;
    code.setRangeText('    ', s, en, 'end'); updateGutter();
  } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); runOpenFile(); }
});
$('fileSel').addEventListener('change', () => { flushEditor(); state.openFile = $('fileSel').value; save(); refreshFiles(); });
$('newFileBtn').addEventListener('click', () => {
  openDialog('New file', `<p><label for="nfName">File name</label></p><p><input id="nfName" class="input-text" style="width:100%;font:inherit;font-family:var(--f-mono);padding:6px 10px;background:var(--raise);color:var(--ink);border:1px solid var(--line);border-radius:7px" value="metrics.py" spellcheck="false"></p><p class="muted">Letters, digits, _ and - only, ending in .py, .txt or .json.</p><p class="err" id="nfErr" role="alert"></p>`,
    `<button class="btn" type="button" data-close>Cancel</button><button class="btn primary" type="button" id="nfOk">Create</button>`);
  const make = () => {
    const n = $('nfName').value.trim();
    if (!/^[A-Za-z0-9_-]{1,40}\.(py|txt|json)$/.test(n)) { $('nfErr').textContent = 'Use a name like metrics.py.'; return; }
    if (state.files[n] != null) { $('nfErr').textContent = 'That file already exists.'; return; }
    flushEditor(); state.files[n] = ''; state.openFile = n; save(); closeDialog(); refreshFiles(); code.focus();
  };
  $('nfOk').addEventListener('click', make);
  $('nfName').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); make(); } });
  $('nfName').focus(); $('nfName').select();
});
$('delFileBtn').addEventListener('click', () => {
  const n = state.openFile; if (!n) return;
  openDialog('Delete file?', `<p>Delete <code>${esc(n)}</code>? This cannot be undone.</p>`, `<button class="btn" type="button" data-close>Cancel</button><button class="btn danger" type="button" id="delOk">Delete</button>`);
  $('delOk').addEventListener('click', () => { delete state.files[n]; state.openFile = null; save(); closeDialog(); refreshFiles(); });
});
async function runOpenFile() {
  if (busy) return;
  flushEditor();
  const f = state.openFile;
  if (!f || !/\.py$/.test(f)) { print('Only .py files can be run.\n', 'err'); return; }
  busy = true; $('runBtn').disabled = true; $('stopBtn').hidden = false; $('termTitle').classList.add('busy');
  print(`$ python ${f}\n`, 'cmd');
  try {
    const r = await call({ op: 'run', files: pyFiles(), file: f, argv: [] }, RUN_LIMIT_MS);
    for (const [name, text] of Object.entries(r.files || {})) if (state.files[name] !== text && /\.(py|txt|json|csv|md)$/.test(name)) state.files[name] = text;
    save(); refreshFiles();
    if (r.code) print(`[exit status ${r.code}]\n`, 'note');
  } catch (e) { print(e.message + '\n', 'err'); }
  finally { busy = false; $('runBtn').disabled = !pyReady; $('stopBtn').hidden = true; $('termTitle').classList.remove('busy'); }
}
$('runBtn').addEventListener('click', runOpenFile);
$('stopBtn').addEventListener('click', () => restartWorker('Stopped.'));
$('clearBtn').addEventListener('click', () => { out.textContent = ''; });

// ---------- workspace panes ----------
const PANES = { search: ['wtSearch', 'paneSearch'], python: ['wtPython', 'panePython'], files: ['wtFiles', 'paneFiles'] };
function showPane(name, focus) {
  state.pane = name; save();
  for (const [k, [tab, pane]] of Object.entries(PANES)) {
    const on = k === name;
    $(tab).setAttribute('aria-selected', String(on)); $(tab).tabIndex = on ? 0 : -1;
    $(pane).hidden = !on;
  }
  if (name === 'python') { startWorker(); refreshFiles(); }
  if (name === 'files') renderFileList();
  if (focus) $(PANES[name][0]).focus();
}
for (const [k, [tab]] of Object.entries(PANES)) {
  $(tab).addEventListener('click', () => showPane(k));
  $(tab).addEventListener('keydown', e => {
    const keys = Object.keys(PANES), i = keys.indexOf(k);
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); showPane(keys[(i + (e.key === 'ArrowRight' ? 1 : keys.length - 1)) % keys.length], true); }
  });
}

// ---------- SIEM search ----------
const q = $('q');
function setQStatus(text, err) { const s = $('qStatus'); s.textContent = text; s.className = 'q-status' + (err ? ' error' : ''); }
let lastResult = null;
function fmtTime(t) { return new Date(t * 1000).toISOString().replace('T', ' ').replace('.000Z', ''); }
function cell(v) { if (v == null) return ''; if (Array.isArray(v)) return v.join('\n'); if (typeof v === 'number' && !Number.isInteger(v)) return String(Math.round(v * 1000) / 1000); return String(v); }
function runSearch() {
  const text = q.value.trim();
  state.query = q.value;
  if (text && state.history[0] !== text) { state.history = [text].concat(state.history.filter(h => h !== text)).slice(0, 20); renderHistory(); }
  save();
  const t0 = performance.now();
  const res = S.safeRun(text, siem());
  lastResult = { query: text, res };
  const ms = Math.round(performance.now() - t0);
  const box = $('results');
  if (!res.ok) { setQStatus('Search error', true); box.innerHTML = `<p class="err">${esc(res.error)}</p>`; return; }
  const notes = (res.notes || []).map(n => `<p class="note">${esc(n)}</p>`).join('');
  if (res.events) {
    const shown = res.rows.slice(0, 200);
    setQStatus(`${res.rows.length} event${res.rows.length === 1 ? '' : 's'} · ${ms} ms${res.rows.length > 200 ? ' · showing the newest 200 as listed' : ''}`);
    box.innerHTML = notes + shown.map(e => {
      const fields = Object.entries(e).filter(([k]) => k !== '_raw').map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(cell(v))}</td></tr>`).join('');
      return `<details class="ev"><summary><span class="t">${esc(e._time != null ? fmtTime(e._time) : '')}</span><span class="raw">${esc(e._raw || JSON.stringify(e))}</span></summary><table class="rtable fields">${fields}</table></details>`;
    }).join('');
  } else {
    const cols = res.columns || [];
    const shown = res.rows.slice(0, 500);
    setQStatus(`${res.rows.length} result${res.rows.length === 1 ? '' : 's'} · ${ms} ms${res.rows.length > 500 ? ' · showing 500' : ''}`);
    box.innerHTML = notes + (cols.length ? `<table class="rtable"><thead><tr>${cols.map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${shown.map(r => `<tr>${cols.map(c => `<td>${esc(cell(c === '_time' && typeof r[c] === 'number' ? fmtTime(r[c]) : r[c]))}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '<p class="muted">No results.</p>');
  }
}
function renderHistory() { $('qHistory').innerHTML = '<option value="">Recent searches…</option>' + state.history.map((h, i) => `<option value="${i}">${esc(h.replace(/\s+/g, ' ').slice(0, 90))}</option>`).join(''); }
$('qHistory').addEventListener('change', () => { const i = $('qHistory').value; if (i !== '') { q.value = state.history[Number(i)]; q.focus(); } $('qHistory').value = ''; });
$('runSearch').addEventListener('click', runSearch);
q.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); runSearch(); } });
q.addEventListener('input', () => { state.query = q.value; clearTimeout(q._t); q._t = setTimeout(save, 400); });

// ---------- lab files ----------
let viewing = null;
function renderFileList() {
  const lab = Object.keys(labFiles).sort(), mine = Object.keys(state.files).sort();
  if (!viewing || (labFiles[viewing] == null && state.files[viewing] == null)) viewing = lab[0];
  $('fileList').innerHTML = `<div class="grp">Lab data (read-only)</div>` + lab.map(n => `<button type="button" data-file="${esc(n)}" aria-current="${n === viewing}">${esc(n)}</button>`).join('') +
    `<div class="grp">Your files</div>` + mine.map(n => `<button type="button" data-file="${esc(n)}" aria-current="${n === viewing}">${esc(n)}</button>`).join('');
  $('fileList').querySelectorAll('[data-file]').forEach(b => b.addEventListener('click', () => { viewing = b.dataset.file; renderFileList(); }));
  const text = labFiles[viewing] != null ? labFiles[viewing] : (state.files[viewing] || '');
  const lines = text.split('\n');
  $('fileView').textContent = lines.length > 400 ? lines.slice(0, 400).join('\n') + `\n… ${lines.length - 400} more lines. Read the whole file from Python, or search it in the SIEM.` : text;
}

// ---------- missions ----------
let current = null;
const VIEWS = ['mission', 'missions', 'progress'];
function showView(name, focus) {
  for (const v of VIEWS) {
    const tab = $('tab' + v[0].toUpperCase() + v.slice(1)), view = $('view' + v[0].toUpperCase() + v.slice(1));
    const on = v === name;
    tab.setAttribute('aria-selected', String(on)); tab.tabIndex = on ? 0 : -1; view.hidden = !on;
  }
  $('actionbar').hidden = name !== 'mission';
  if (name === 'missions') renderMissionList();
  if (name === 'progress') renderProgress();
  if (focus) $('tab' + name[0].toUpperCase() + name.slice(1)).focus();
}
for (const v of VIEWS) {
  const tab = $('tab' + v[0].toUpperCase() + v.slice(1));
  tab.addEventListener('click', () => showView(v));
  tab.addEventListener('keydown', e => { const i = VIEWS.indexOf(v); if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); showView(VIEWS[(i + (e.key === 'ArrowRight' ? 1 : 2)) % 3], true); } });
}
const KIND = { choice: 'Read and answer', search: 'SIEM search', code: 'Python', flag: 'Find the values' };
const vars = m => Object.assign({}, m.vars ? m.vars(world) : {});
const sec = m => M.SECTIONS.find(s => s.id === m.section);

function renderBrief(m) {
  const s = sec(m), inSec = MISSIONS.filter(x => x.section === m.section), idx = inSec.indexOf(m);
  const v = vars(m), f = t => rich(M.fill(t, v));
  const solved = state.solved[m.id];
  let work = '';
  if (m.kind === 'choice') {
    const saved = state.choices[m.id] || [];
    work = m.questions.map((qq, i) => `<div class="qblock" role="group" aria-labelledby="q${i}"><span class="qnum">Question ${i + 1} of ${m.questions.length}</span><p id="q${i}">${f(qq.q)}</p>
      ${qq.options.map((o, j) => `<button class="opt${saved[i] === j ? (j === qq.answer ? ' right' : ' wrong') : ''}" type="button" data-q="${i}" data-o="${j}" aria-pressed="${saved[i] === j}">${f(o)}</button>`).join('')}
      ${saved[i] != null ? `<p class="why">${saved[i] === qq.answer ? '✓ ' : '✗ '}${f(qq.why)}</p>` : ''}</div>`).join('');
  } else if (m.kind === 'flag') {
    const saved = state.flags[m.id] || [];
    work = m.flags.map((fl, i) => `<div class="flag-row"><label for="flag${i}">${f(fl.label)}</label><div class="in"><input id="flag${i}" data-flag="${i}" autocomplete="off" spellcheck="false" value="${esc(saved[i] || '')}"${fl.type === 'number' ? ' inputmode="decimal"' : ''}><span class="mark" id="mark${i}" aria-hidden="true"></span></div></div>`).join('') +
      `<p class="kind-note">Answers come from <b>your</b> lab (${esc(state.seed)}); someone else's values will not fit.</p>`;
  } else if (m.kind === 'search') {
    work = `<p class="kind-note">Write it in <b>SIEM search</b>. <b>Check my work</b> runs the search that is in the search box${m.id.startsWith('det-') ? ', on your lab and on an unseen lab' : ''}.</p><div class="actions"><button class="btn" type="button" id="goSearch">Open SIEM search</button></div>`;
  } else if (m.kind === 'code') {
    work = `<p class="kind-note">Edit <code>${esc(m.file)}</code> in the <b>Python</b> tab. <b>Check my work</b> runs hidden tests against this lab${m.payload.length > 1 ? ' and an unseen one' : ''}.</p><div class="actions"><button class="btn" type="button" id="goCode">Open ${esc(m.file)}</button></div>`;
  }
  $('brief').innerHTML = `
    ${idx === 0 ? `<div class="chapter-intro"><span class="label">Section ${s.id} · ${esc(s.topic)}</span><p style="margin:0">${rich(s.intro)}</p></div>` : ''}
    <div class="eyebrow">Section ${s.id} · ${esc(s.title)}</div>
    <div class="tk-line"><span class="pri ${m.ticket.priority.toLowerCase()}">${esc(m.ticket.priority)}</span><span>${esc(m.ticket.from)}</span><span>· ${esc(KIND[m.kind])}${m.checkpoint ? ' · Checkpoint' : ''}</span><span>· ${idx + 1} of ${inSec.length}</span></div>
    <h1>${esc(m.title)}</h1>
    <p class="story">${f(m.story)}</p>
    <div class="ticket"><span class="label">Ticket</span><q>${f(m.ticket.text)}</q></div>
    <details class="learn box" open><summary>What you need to know</summary>${m.learn.map(l => `<p><b>${esc(l.h)}.</b> ${f(l.p)}</p>`).join('')}
      <p style="margin:8px 0 0"><button class="btn sm" type="button" data-topic-guide-mission="${esc(m.id)}" title="Notes on the subject of this mission">Read about this</button></p></details>
    <div class="box"><div class="box-title">Your task</div><p style="margin:0 0 6px">${f(m.task)}</p>${work}</div>
    <div id="checkOut" aria-live="polite"></div>
    ${solved ? `<div class="solved"><b>✓ Solved</b>${state.peeked[m.id] ? ' <span class="muted">(after viewing the solution)</span>' : ''}. ${nextMission() ? 'Use <b>Next mission</b> to continue.' : 'That was the last mission.'}</div>` : ''}`;
  $('brief').querySelectorAll('.opt').forEach(b => b.addEventListener('click', () => {
    const i = Number(b.dataset.q), j = Number(b.dataset.o);
    const arr = state.choices[m.id] || []; arr[i] = j; state.choices[m.id] = arr; save();
    renderBrief(m);
    const again = $('brief').querySelector(`.opt[data-q="${i}"][data-o="${j}"]`); if (again) again.focus();
  }));
  $('brief').querySelectorAll('[data-flag]').forEach(inp => inp.addEventListener('input', () => {
    const arr = state.flags[m.id] || []; arr[Number(inp.dataset.flag)] = inp.value; state.flags[m.id] = arr; save();
  }));
  $('brief').querySelectorAll('[data-flag]').forEach(inp => inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); check(); } }));
  if ($('goSearch')) $('goSearch').addEventListener('click', () => { showPane('search'); q.focus(); });
  if ($('goCode')) $('goCode').addEventListener('click', () => { openCode(m); code.focus(); });
  $('brief').querySelectorAll('[data-topic-guide-mission]').forEach(b => { b.dataset.topicGuideTrack = 'aisec'; });
  updateNext();
}
function openCode(m) {
  ensureFile(m.file, m.starter);
  flushEditor();
  state.openFile = m.file; save();
  showPane('python');
}
function openMission(id) {
  const m = byId[id] || MISSIONS[0];
  current = m; state.current = m.id; save();
  // Missions that build on an earlier file get that file's starter if it is missing.
  for (const f of m.requires || []) { const src = MISSIONS.find(x => x.file === f); if (src) ensureFile(f, src.starter); }
  renderBrief(m);
  if (m.kind === 'code') openCode(m);
  else if (m.kind === 'search') showPane('search');
  else if (m.kind === 'flag') showPane(m.section === 4 ? 'python' : 'search'); // the tool the values are found with
  showView('mission');
}
function nextMission() { const i = MISSIONS.indexOf(current); return MISSIONS.slice(i + 1).find(m => !state.solved[m.id]) || null; }
function updateNext() { const n = current && state.solved[current.id] ? nextMission() : null; $('nextBtn').hidden = !n; if (n) $('nextBtn').title = 'Next: ' + n.title; }
$('nextBtn').addEventListener('click', () => { const n = nextMission(); if (n) openMission(n.id); $('brief').focus(); });

function showChecks(list, solvedNow) {
  $('checkOut').innerHTML = `<div class="box"><span class="label">Checks</span><ul class="checks">${list.map(c => `<li class="${c.ok ? 'pass' : 'fail'}">${c.ok ? '✓' : '✗'} ${esc(c.label)}${c.detail ? `<small>${esc(c.detail)}</small>` : ''}</li>`).join('')}</ul>${solvedNow ? '' : '<p class="muted" style="margin:0">Fix the ✗ items and check again.</p>'}</div>`;
}
function markSolved(m) {
  const first = !state.solved[m.id];
  state.solved[m.id] = Date.now(); save();
  if (window.LSARecordAttempt) window.LSARecordAttempt.record('aisec', m.id, { passed: true });
  updateStats();
  renderBrief(m);
  return first;
}
async function check() {
  const m = current; if (!m) return;
  let list = [];
  if (m.kind === 'choice') {
    const saved = state.choices[m.id] || [];
    list = m.questions.map((qq, i) => ({ ok: saved[i] === qq.answer, label: `Question ${i + 1}`, detail: saved[i] == null ? 'Not answered yet.' : '' }));
  } else if (m.kind === 'flag') {
    const saved = state.flags[m.id] || [];
    list = m.flags.map((fl, i) => { const r = M.checkFlag(fl, saved[i], world); return { ok: r.ok, label: M.fill(fl.label, vars(m)), detail: r.ok ? '' : (r.detail || 'Not this value. Check it in your lab.') }; });
    m.flags.forEach((_, i) => { const mk = $('mark' + i); if (mk) { mk.textContent = list[i].ok ? '✓' : '✗'; mk.className = 'mark ' + (list[i].ok ? 'ok' : 'no'); } });
  } else if (m.kind === 'search') {
    const text = q.value.trim();
    if (!text) list = [{ ok: false, label: 'There is a search in the SIEM search box', detail: 'Write your search there first.' }];
    else list = m.searchCheck(w => S.safeRun(text, M.siemData(w)), world, getHoldout());
  } else if (m.kind === 'code') {
    flushEditor();
    $('checkBtn').disabled = true;
    $('checkOut').innerHTML = `<p class="muted">${pyReady ? 'Running the tests…' : 'Starting Python, then running the tests…'}</p>`;
    try {
      const r = await call({ op: 'check', files: pyFiles(), test: m.test, payload: m.payload(world, getHoldout()) }, CHECK_LIMIT_MS);
      list = r.checks;
    } catch (e) { list = [{ ok: false, label: 'The tests ran', detail: e.message }]; }
    finally { $('checkBtn').disabled = false; }
  }
  const ok = list.length > 0 && list.every(c => c.ok);
  const first = ok ? markSolved(m) : false;
  showChecks(list, ok);
  if (first) $('checkOut').insertAdjacentHTML('beforeend', `<p class="muted">+100 XP${m.checkpoint ? ' · Section checkpoint passed' : ''}</p>`);
}
$('checkBtn').addEventListener('click', check);
$('solutionBtn').addEventListener('click', () => {
  const m = current; if (!m) return;
  if (m.kind === 'choice') { openDialog('Show solution', '<p>Each answer shows its explanation as soon as you pick it, so there is nothing more to reveal here.</p>', '<button class="btn" type="button" data-close>Close</button>'); return; }
  const sol = M.fill(m.solution, vars(m));
  const reveal = () => {
    state.peeked[m.id] = true; save();
    const canUse = m.kind === 'search' || m.kind === 'code';
    openDialog('Worked solution', `<p>${m.kind === 'flag' ? 'This shows how to find the values; you still run it in your own lab.' : 'One correct way to do it; others pass too.'}</p><pre class="ref">${esc(sol)}</pre>`,
      `<button class="btn" type="button" data-close>Close</button>${canUse ? `<button class="btn primary" type="button" id="useSol">${m.kind === 'search' ? 'Put it in the search box' : 'Replace ' + esc(m.file) + ' with it'}</button>` : ''}`);
    if ($('useSol')) $('useSol').addEventListener('click', () => {
      if (m.kind === 'search') { q.value = sol; state.query = sol; save(); showPane('search'); }
      else { state.files[m.file] = sol + (m.starter.includes('if __name__ == "__main__":') ? '\n\nif __name__ == "__main__":' + m.starter.split('if __name__ == "__main__":')[1] : ''); state.openFile = m.file; save(); showPane('python'); refreshFiles(); }
      closeDialog();
    });
  };
  if (state.peeked[m.id] || state.solved[m.id]) return reveal();
  openDialog('Show the solution?', '<p>You learn most by getting stuck and working it out; the notes under <b>What you need to know</b> and the <b>Topic guide</b> have everything you need. The mission still counts if you solve it after looking, and your progress notes that you looked.</p>',
    '<button class="btn" type="button" data-close>Keep trying</button><button class="btn primary" type="button" id="peekOk">Show it</button>');
  $('peekOk').addEventListener('click', reveal);
});

// ---------- lists and progress ----------
let filterText = '';
$('missionSearch').addEventListener('input', () => { filterText = $('missionSearch').value.trim().toLowerCase(); renderMissionList(); });
function renderMissionList() {
  const match = m => !filterText || [m.title, m.id, KIND[m.kind], sec(m).title, sec(m).topic, (m.topics || []).join(' ')].join(' ').toLowerCase().includes(filterText);
  $('missions').innerHTML = M.SECTIONS.map(s => {
    const list = MISSIONS.filter(m => m.section === s.id), shown = list.filter(match);
    if (!shown.length) return '';
    const done = list.filter(m => state.solved[m.id]).length;
    return `<div class="lvl"><div class="lvl-head"><span class="eyebrow">Section ${s.id} · ${esc(s.title)}</span><span class="count">${done}/${list.length}</span></div>
      <div class="lvl-topic">${esc(s.topic)}</div><div class="bar"><i style="width:${Math.round(done / list.length * 100)}%"></i></div>
      ${shown.map(m => `<button class="mission${state.solved[m.id] ? ' done' : ''}${current && current.id === m.id ? ' on' : ''}" type="button" data-id="${esc(m.id)}"><span class="tick">${state.solved[m.id] ? '✓' : '○'}</span><span><span class="m-id">${esc(KIND[m.kind])}${m.checkpoint ? ' · Checkpoint' : ''}</span>${esc(m.title)}</span></button>`).join('')}</div>`;
  }).join('') || '<p class="muted">No mission matches.</p>';
  $('missions').querySelectorAll('.mission').forEach(b => b.addEventListener('click', () => { openMission(b.dataset.id); $('brief').focus(); }));
}
const RANKS = [[0, 'Trainee'], [300, 'SOC Analyst'], [700, 'Detection Engineer'], [1200, 'AI Security Engineer'], [1700, 'Senior SIEM Engineer']];
function updateStats() {
  const n = Object.keys(state.solved).filter(id => byId[id]).length;
  $('solved').textContent = `${n}/${MISSIONS.length}`;
  $('xp').textContent = String(n * 100);
  $('rank').textContent = RANKS.filter(r => n * 100 >= r[0]).pop()[1];
  $('seedLabel').textContent = 'Lab ' + state.seed;
}
function quizSummary() {
  const rows = QZ.EXAMS.map(e => {
    const doms = QZ.DOMAINS.filter(d => d.exam === e.id && state.quiz.best[d.id] != null);
    const n = state.quiz.history.filter(h => h.exam === e.id).length;
    return doms.length || n ? `<p style="margin:2px 0"><b>${esc(e.name)}</b>: ${doms.length ? doms.map(d => `${esc(d.exam === 'secai' ? d.n : 'D' + d.n)} ${state.quiz.best[d.id]}%`).join(' · ') : 'no domain scores yet'}${n ? ` · ${n} session${n === 1 ? '' : 's'}` : ''}</p>` : '';
  }).join('');
  return `<div class="box"><span class="label">Exam practice</span>${rows || '<p style="margin:0">Practise for CompTIA SecAI+ and ISACA AAISM with exam-style questions.</p>'}<div class="actions"><button class="btn sm primary" type="button" data-open-quiz>Test knowledge</button></div></div>`;
}
function renderProgress() {
  const n = Object.keys(state.solved).filter(id => byId[id]).length;
  const peeked = Object.keys(state.peeked).filter(id => byId[id] && state.solved[id]).length;
  $('progress').innerHTML = `<div class="big">${n}<small> / ${MISSIONS.length} missions</small></div>
    ${M.SECTIONS.map(s => { const list = MISSIONS.filter(m => m.section === s.id), d = list.filter(m => state.solved[m.id]).length, cp = list.find(m => m.checkpoint); return `<div class="prog-row"><span>Section ${s.id} · ${esc(s.title)}${cp ? (state.solved[cp.id] ? ' · checkpoint ✓' : ' · checkpoint open') : ''}</span><span class="count">${d}/${list.length}</span><div class="bar"><i style="width:${Math.round(d / list.length * 100)}%"></i></div></div>`; }).join('')}
    <div class="box"><span class="label">Your lab</span><p style="margin:0">Lab ID <code>${esc(state.seed)}</code>. Every value you submit is computed from this ID, so another learner's answers do not fit your lab.${peeked ? ` You viewed the worked solution before solving ${peeked} mission${peeked === 1 ? '' : 's'}.` : ''}</p></div>
    ${quizSummary()}
    <div class="box"><span class="label">What this proves, and what it does not</span><p style="margin:0">Passing a checkpoint shows the values came from this lab. It is a strong sign you did the work, not proof: the lab generator is public, so a determined person could compute answers without the missions. Treat it as self-study evidence, not certification.</p></div>`;
  $('progress').querySelector('[data-open-quiz]').addEventListener('click', () => openQuiz());
}

// ---------- dialogs ----------
let dialogReturn = null;
function openDialog(title, body, foot) {
  dialogReturn = document.activeElement;
  $('dlgTitle').textContent = title; $('dlgBody').innerHTML = body; $('dlgFoot').innerHTML = foot || '<button class="btn" type="button" data-close>Close</button>';
  $('dlgFoot').querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeDialog));
  if (!$('dlg').open) $('dlg').showModal();
}
function closeDialog() { if ($('dlg').open) $('dlg').close(); }
$('dlgClose').addEventListener('click', closeDialog);
$('dlg').addEventListener('close', () => { if (dialogReturn && dialogReturn.focus) dialogReturn.focus(); dialogReturn = null; });
document.querySelectorAll('.top-menu-list .btn').forEach(b => b.addEventListener('click', () => { const d = b.closest('details'); if (d) d.open = false; }));

$('btnShowProgress').addEventListener('click', () => showView('progress', true));
$('btnLab').addEventListener('click', () => {
  openDialog('Your lab', `<p>Your lab ID is <code>${esc(state.seed)}</code>. The users, trace IDs, domains, hashes and counts in your lab all come from it, and every checkpoint answer is checked against it.</p>
    <p><b>New lab:</b> generates a fresh lab. Missions you solved stay solved, but answers you typed for unsolved flag missions are cleared, because the values change.</p>
    <p class="muted">If you sign in under <b>Backup &amp; cloud sync</b>, your account keeps one lab ID: other devices switch to it when they sync, and a new lab you choose here becomes the lab on all of them.</p>`,
    `<button class="btn" type="button" data-close>Close</button><button class="btn danger" type="button" id="newLab">New lab</button>`);
  $('newLab').addEventListener('click', () => {
    state.seed = L.newSeed();
    state.seedSetAt = Date.now(); // a deliberate choice: it becomes the account's lab on every device
    for (const id of Object.keys(state.flags)) if (!state.solved[id]) delete state.flags[id];
    save(); world = L.generate(state.seed); holdout = null; labFiles = M.labFiles(world);
    updateStats(); if (current) renderBrief(current); closeDialog();
    if (!$('paneFiles').hidden) renderFileList();
    setQStatus('New lab ' + state.seed + ' generated. Run your search again.');
  });
});
$('btnResetProgress').addEventListener('click', () => {
  openDialog('Reset progress?', '<p>This erases solved missions, answers, your Python files, search history and exam practice scores in this workspace. Your lab ID stays the same. It cannot be undone.</p>',
    '<button class="btn" type="button" data-close>Cancel</button><button class="btn danger" type="button" id="resetOk">Reset</button>');
  $('resetOk').addEventListener('click', () => {
    const seed = state.seed; state = empty(); state.seed = seed; save();
    q.value = ''; out.textContent = ''; renderHistory(); refreshFiles(); updateStats(); closeDialog(); openMission(MISSIONS[0].id);
  });
});
// ---------- Test knowledge: exam practice for CompTIA SecAI+ and ISACA AAISM ----------
const QEXAMS = QZ.EXAMS, QDOMAINS = QZ.DOMAINS, QBANK = QZ.QUESTIONS, QOBJ = QZ.OBJECTIVES;
const qExam = id => QEXAMS.find(e => e.id === id) || QEXAMS[0];
const qDomain = id => QDOMAINS.find(d => d.id === id);
const qDomainLabel = d => `${qExam(d.exam).name} ${d.exam === 'secai' ? d.n : 'Domain ' + d.n} · ${d.title}`;
const qObjLabel = t => `${t.startsWith('A') ? 'AAISM ' + t.slice(1) : 'SecAI+ ' + t} ${QOBJ[t] || ''}`.trim();
let quiz = null, quizTimer = null;
function stopQuizTimer() { if (quizTimer) { clearInterval(quizTimer); quizTimer = null; } }
function fmtDur(sec) { const s = Math.max(0, Math.floor(sec || 0)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
function shuffleArr(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
// A stable option order per question and session, so re-rendering never reshuffles what is on screen.
function optOrder(key, n) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  const idx = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) { h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0; const j = h % (i + 1); [idx[i], idx[j]] = [idx[j], idx[i]]; }
  return idx;
}
function quizDeck(exam, domain, n) {
  const pool = QBANK.filter(q => q.exam === exam);
  if (domain === 'missed') { const miss = new Set(state.quiz.missed); return shuffleArr(pool.filter(q => miss.has(q.id))).slice(0, n); }
  if (domain !== 'all') return shuffleArr(pool.filter(q => q.d === domain)).slice(0, n);
  // Weighted like the exam outline: largest remainders of weight x n, in whole numbers so
  // that equal remainders tie exactly; a tie goes to the heavier domain.
  const doms = QDOMAINS.filter(d => d.exam === exam).map(d => ({ d: d.id, w: d.weight, k: Math.floor(d.weight * n / 100), rem: (d.weight * n) % 100 }));
  let left = n - doms.reduce((sum, r) => sum + r.k, 0);
  for (const r of [...doms].sort((a, b) => b.rem - a.rem || b.w - a.w)) if (left-- > 0) r.k++;
  return shuffleArr(doms.flatMap(r => shuffleArr(pool.filter(q => q.d === r.d)).slice(0, r.k)));
}
function startQuiz(exam, domain, count, mode) {
  stopQuizTimer();
  const deck = quizDeck(exam, domain, count);
  if (!deck.length) return;
  const e = qExam(exam);
  quiz = { exam, domain, mode: mode === 'exam' ? 'exam' : 'practice', deck, i: 0, score: 0, answered: false, answers: {}, flagged: new Set(), perDomain: {}, missedHere: [], startedAt: Date.now(), submitted: false, saved: false, reviewFilter: 'all',
    // The real exam's pace: SecAI+ 60 questions in 60 minutes, AAISM 90 in 150.
    remainingSec: mode === 'exam' ? Math.round(deck.length * e.minutes * 60 / e.questions) : null };
  if (quiz.mode === 'exam') {
    quizTimer = setInterval(() => {
      if (!quiz || quiz.mode !== 'exam' || quiz.submitted) { stopQuizTimer(); return; }
      quiz.remainingSec = Math.max(0, quiz.remainingSec - 1);
      const t = $('qzTimer');
      if (t) { t.textContent = fmtDur(quiz.remainingSec); t.classList.toggle('warn', quiz.remainingSec <= 120); }
      if (quiz.remainingSec <= 0) submitQuiz();
    }, 1000);
  }
  renderQuiz();
}
function recordAnswer(q, pick) {
  const ok = pick === q.answer;
  const r = quiz.perDomain[q.d] || (quiz.perDomain[q.d] = { right: 0, total: 0 });
  r.total++;
  const miss = new Set(state.quiz.missed);
  if (ok) { r.right++; quiz.score++; miss.delete(q.id); } else { miss.add(q.id); quiz.missedHere.push(q); }
  state.quiz.missed = [...miss];
  return ok;
}
function submitQuiz() {
  if (!quiz || quiz.submitted) return;
  stopQuizTimer();
  quiz.submitted = true;
  quiz.elapsedSec = Math.max(1, Math.round((Date.now() - quiz.startedAt) / 1000));
  quiz.score = 0; quiz.perDomain = {}; quiz.missedHere = [];
  for (const q of quiz.deck) recordAnswer(q, Number.isInteger(quiz.answers[q.id]) ? quiz.answers[q.id] : -1);
  quiz.reviewFilter = quiz.missedHere.length ? 'missed' : 'all';
  quiz.i = quiz.deck.length;
  renderQuiz();
}
function openQuiz(preset) {
  stopQuizTimer();
  quiz = null;
  let exam = (preset && preset.exam) || (state.quiz.last && state.quiz.last.exam) || 'secai';
  let mode = (preset && preset.mode) === 'exam' ? 'exam' : 'practice';
  const secai = QBANK.filter(q => q.exam === 'secai').length, aaism = QBANK.filter(q => q.exam === 'aaism').length;
  openDialog('Test knowledge · AI Security Sysadmin', `
    <p>Exam-style practice for <b>CompTIA SecAI+</b> (CY0-001, ${secai} questions) and <b>ISACA AAISM</b> (${aaism} questions), tagged by each exam's domains and objectives. Practise with an explanation after every answer, or run a timed mock exam.</p>
    <div class="quiz-mode-row" role="radiogroup" aria-label="Exam">
      ${QEXAMS.map(e => `<button type="button" class="quiz-mode-btn" data-qz-exam="${e.id}" aria-pressed="${exam === e.id}"><strong>${esc(e.name)}</strong><span>${e.id === 'secai' ? 'Securing AI systems, AI-assisted security, governance' : 'AI governance, risk management, technologies and controls'}</span></button>`).join('')}
    </div>
    <div class="quiz-mode-row" role="radiogroup" aria-label="Session mode">
      <button type="button" class="quiz-mode-btn" data-qz-mode="practice" aria-pressed="${mode === 'practice'}"><strong>Practice</strong><span>Explanation after every question</span></button>
      <button type="button" class="quiz-mode-btn" data-qz-mode="exam" aria-pressed="${mode === 'exam'}"><strong>Timed mock exam</strong><span>Exam pace, flag for review, report at the end</span></button>
    </div>
    <div class="quiz-bar">
      <label for="qzDomain" class="sr-only">Domain</label><select id="qzDomain"></select>
      <label for="qzCount" class="sr-only">Number of questions</label><select id="qzCount"></select>
      <button class="btn primary" type="button" id="qzStart">Start</button>
    </div>
    <div id="qzArea"></div>`);
  const fill = () => {
    const e = qExam(exam);
    const pool = QBANK.filter(q => q.exam === exam);
    const missed = pool.filter(q => state.quiz.missed.includes(q.id)).length;
    const keep = $('qzDomain').value;
    $('qzDomain').innerHTML = `<option value="all">All domains, weighted like the exam</option>${missed ? `<option value="missed">Missed questions (${missed})</option>` : ''}${QDOMAINS.filter(d => d.exam === exam).map(d => `<option value="${d.id}">${esc((d.exam === 'secai' ? d.n : 'Domain ' + d.n) + ' ' + d.title)} (${pool.filter(q => q.d === d.id).length})</option>`).join('')}`;
    if ([...$('qzDomain').options].some(o => o.value === keep)) $('qzDomain').value = keep;
    const full = `${e.questions} questions (full mock, ${e.minutes} min)`;
    $('qzCount').innerHTML = [10, 20, 40].map(n => `<option value="${n}">${n} questions</option>`).join('') + `<option value="${e.questions}">${full}</option>`;
    if (mode === 'exam' && $('qzDomain').value === 'all') $('qzCount').value = String(e.questions);
    const best = QDOMAINS.filter(d => d.exam === exam && state.quiz.best[d.id] != null).map(d => `${esc(d.exam === 'secai' ? d.n : 'D' + d.n)} ${state.quiz.best[d.id]}%`);
    const hist = state.quiz.history.filter(h => h.exam === exam).slice(0, 3).map(h => `${h.mode === 'exam' ? 'Mock' : 'Practice'} ${h.pct}% (${h.score}/${h.total})`);
    $('qzArea').innerHTML = `${best.length ? `<p class="muted">Best by domain: ${best.join(' · ')}</p>` : ''}${hist.length ? `<p class="muted">Recent ${esc(e.name)} sessions: ${hist.join(' · ')}</p>` : ''}`;
  };
  const press = (attr, val) => $('dlgBody').querySelectorAll(`[${attr}]`).forEach(b => b.setAttribute('aria-pressed', String(b.getAttribute(attr) === val)));
  $('dlgBody').querySelectorAll('[data-qz-exam]').forEach(b => b.addEventListener('click', () => { if (quiz && !quiz.submitted) return; exam = b.dataset.qzExam; press('data-qz-exam', exam); fill(); }));
  $('dlgBody').querySelectorAll('[data-qz-mode]').forEach(b => b.addEventListener('click', () => { if (quiz && !quiz.submitted) return; mode = b.dataset.qzMode; press('data-qz-mode', mode); if (mode === 'exam' && $('qzDomain').value === 'all') $('qzCount').value = String(qExam(exam).questions); }));
  $('qzStart').addEventListener('click', () => startQuiz(exam, $('qzDomain').value, Number($('qzCount').value), mode));
  fill();
  if (preset && preset.domain && [...$('qzDomain').options].some(o => o.value === preset.domain)) $('qzDomain').value = preset.domain;
}
function quizResults(area) {
  stopQuizTimer();
  const pct = Math.round(quiz.score / quiz.deck.length * 100);
  const elapsed = quiz.elapsedSec || Math.max(1, Math.round((Date.now() - quiz.startedAt) / 1000));
  if (!quiz.saved) {
    quiz.saved = true;
    if (quiz.domain !== 'missed') {
      for (const [d, r] of Object.entries(quiz.perDomain)) {
        // A domain's best score counts only from rounds with at least 2 of its questions.
        if (quiz.domain === d || r.total >= 2) state.quiz.best[d] = Math.max(state.quiz.best[d] ?? 0, Math.round(r.right / r.total * 100));
      }
    }
    state.quiz.last = { exam: quiz.exam, domain: quiz.domain, mode: quiz.mode, pct, at: Date.now() };
    state.quiz.history = [{ exam: quiz.exam, mode: quiz.mode, domain: quiz.domain, score: quiz.score, total: quiz.deck.length, pct, elapsedSec: elapsed, at: Date.now() }, ...state.quiz.history].slice(0, 30);
    save();
  }
  const rows = Object.entries(quiz.perDomain).sort().map(([d, r]) => {
    const p = Math.round(r.right / r.total * 100);
    return `<div class="dom-row"><span><b>${esc(qDomainLabel(qDomain(d)))}</b></span><span class="muted">${r.right}/${r.total} (${p}%)</span><div class="bar"><i style="width:${p}%"></i></div></div>`;
  }).join('');
  const weak = [...new Set(quiz.missedHere.map(q => q.t))].sort();
  const stillMissed = QBANK.filter(q => q.exam === quiz.exam && state.quiz.missed.includes(q.id)).length;
  let review = '';
  if (quiz.mode === 'exam') {
    const items = quiz.deck.map((q, idx) => ({ q, idx, pick: quiz.answers[q.id], ok: quiz.answers[q.id] === q.answer }));
    const shown = items.filter(it => quiz.reviewFilter === 'missed' ? !it.ok : quiz.reviewFilter === 'flagged' ? quiz.flagged.has(it.q.id) : true);
    review = `<div class="actions" style="margin-top:12px">
        <button class="btn sm${quiz.reviewFilter === 'all' ? ' primary' : ''}" type="button" data-qz-rev="all">All (${items.length})</button>
        <button class="btn sm${quiz.reviewFilter === 'missed' ? ' primary' : ''}" type="button" data-qz-rev="missed">Missed (${items.filter(x => !x.ok).length})</button>
        <button class="btn sm${quiz.reviewFilter === 'flagged' ? ' primary' : ''}" type="button" data-qz-rev="flagged">Flagged (${quiz.flagged.size})</button>
      </div>
      <div id="qzReview">${shown.length ? shown.map(({ q, idx, pick, ok }) => `<div class="quiz-rev-card ${ok ? 'is-good' : 'is-bad'}">
          <div class="quiz-meta"><span>${ok ? '✓ Correct' : '✗ Incorrect'} · Q${idx + 1} · ${esc(qObjLabel(q.t))}</span>${quiz.flagged.has(q.id) ? '<span>★ Flagged</span>' : ''}</div>
          <p><b>${rich(q.q)}</b></p>
          <p class="muted">Your answer: ${Number.isInteger(pick) ? rich(q.options[pick]) : 'Unanswered'}</p>
          ${ok ? '' : `<p class="muted">Correct answer: ${rich(q.options[q.answer])}</p>`}
          <p>${rich(q.because)}</p></div>`).join('') : '<p class="muted">No questions match this filter.</p>'}</div>`;
  }
  area.innerHTML = `<div class="big">${pct}%<small> · ${quiz.score} of ${quiz.deck.length}${quiz.mode === 'exam' ? ' · ' + fmtDur(elapsed) : ''}</small></div>
    ${rows ? `<div style="margin:0 0 10px">${rows}</div>` : ''}
    ${weak.length ? `<div class="box"><span class="label">Objectives to review</span>${weak.slice(0, 8).map(t => `<p style="margin:2px 0">${esc(qObjLabel(t))}</p>`).join('')}</div>` : ''}
    <p class="muted">Both exams report a scaled score, which does not convert to a percentage here. Aim for consistently high results (for example 80% or more) in every domain. These are original practice questions, not questions from either exam.</p>
    <div class="actions"><button class="btn primary" type="button" id="qzAgain">${quiz.mode === 'exam' ? 'Another mock exam' : 'Another round'}</button>${stillMissed ? `<button class="btn" type="button" id="qzMissed">Practise missed (${stillMissed})</button>` : ''}<button class="btn" type="button" id="qzSetup">Change exam or domain</button></div>
    ${review}`;
  $('qzAgain').addEventListener('click', () => startQuiz(quiz.exam, quiz.domain, quiz.deck.length, quiz.mode));
  if ($('qzMissed')) $('qzMissed').addEventListener('click', () => startQuiz(quiz.exam, 'missed', Math.min(20, stillMissed), 'practice'));
  $('qzSetup').addEventListener('click', () => openQuiz({ exam: quiz.exam, mode: quiz.mode, domain: quiz.domain }));
  area.querySelectorAll('[data-qz-rev]').forEach(b => b.addEventListener('click', () => { quiz.reviewFilter = b.dataset.qzRev; renderQuiz(); }));
  if (!$('viewProgress').hidden) renderProgress();
}
function renderQuiz() {
  const area = $('qzArea');
  if (!quiz || !area) return;
  if (quiz.submitted || quiz.i >= quiz.deck.length) { quizResults(area); return; }
  const q = quiz.deck[quiz.i];
  const where = `${esc(qObjLabel(q.t))}`;
  const opts = optOrder(q.id + ':' + quiz.startedAt, q.options.length);
  if (quiz.mode === 'exam') {
    const picked = Number.isInteger(quiz.answers[q.id]) ? quiz.answers[q.id] : null;
    const answered = Object.keys(quiz.answers).length;
    area.innerHTML = `<div class="quiz-meta"><span>Mock exam · Question ${quiz.i + 1} of ${quiz.deck.length} (${answered} answered)</span><span class="quiz-timer${quiz.remainingSec <= 120 ? ' warn' : ''}" id="qzTimer" aria-label="Time remaining">${fmtDur(quiz.remainingSec)}</span></div>
      <p class="muted" style="margin:0 0 6px">${where}</p>
      <p>${rich(q.q)}</p>
      <div id="qzOpts">${opts.map(i => `<button class="opt${picked === i ? ' sel' : ''}" type="button" data-opt="${i}" aria-pressed="${picked === i}">${rich(q.options[i])}</button>`).join('')}</div>
      <div class="actions">
        <button class="btn" type="button" id="qzPrev"${quiz.i === 0 ? ' disabled' : ''}>← Previous</button>
        <button class="btn" type="button" id="qzFlag">${quiz.flagged.has(q.id) ? '★ Flagged' : '☆ Flag'}</button>
        ${quiz.i + 1 < quiz.deck.length ? '<button class="btn primary" type="button" id="qzNext">Next question →</button>' : '<button class="btn primary" type="button" id="qzSubmit">Submit exam</button>'}
        <button class="btn" type="button" id="qzFinish">Finish &amp; score</button>
      </div>
      <div class="quiz-nav" aria-label="Question navigator">${quiz.deck.map((it, idx) => `<button type="button" class="${[idx === quiz.i ? 'is-current' : '', Number.isInteger(quiz.answers[it.id]) ? 'is-answered' : '', quiz.flagged.has(it.id) ? 'is-flagged' : ''].filter(Boolean).join(' ')}" data-qz-jump="${idx}" aria-label="Question ${idx + 1}${quiz.flagged.has(it.id) ? ' (flagged)' : ''}">${idx + 1}</button>`).join('')}</div>`;
    $('qzOpts').addEventListener('click', ev => { const b = ev.target.closest('[data-opt]'); if (!b) return; quiz.answers[q.id] = Number(b.dataset.opt); renderQuiz(); });
    $('qzPrev').addEventListener('click', () => { if (quiz.i > 0) { quiz.i--; renderQuiz(); } });
    $('qzFlag').addEventListener('click', () => { if (quiz.flagged.has(q.id)) quiz.flagged.delete(q.id); else quiz.flagged.add(q.id); renderQuiz(); });
    if ($('qzNext')) $('qzNext').addEventListener('click', () => { quiz.i++; renderQuiz(); });
    if ($('qzSubmit')) $('qzSubmit').addEventListener('click', submitQuiz);
    $('qzFinish').addEventListener('click', submitQuiz);
    area.querySelectorAll('[data-qz-jump]').forEach(b => b.addEventListener('click', () => { quiz.i = Number(b.dataset.qzJump); renderQuiz(); }));
    return;
  }
  quiz.answered = false;
  area.innerHTML = `<div class="quiz-meta"><span>Question ${quiz.i + 1} of ${quiz.deck.length}</span><span>Score ${quiz.score}</span></div>
    <p class="muted" style="margin:0 0 6px">${where}</p>
    <p>${rich(q.q)}</p>
    <div id="qzOpts">${opts.map(i => `<button class="opt" type="button" data-opt="${i}">${rich(q.options[i])}</button>`).join('')}</div>
    <div class="why" id="qzWhy" hidden></div>
    <div class="actions"><button class="btn primary" type="button" id="qzNext" hidden>${quiz.i + 1 < quiz.deck.length ? 'Next question' : 'See my score'}</button></div>`;
  $('qzOpts').addEventListener('click', ev => {
    const b = ev.target.closest('[data-opt]');
    if (!b || quiz.answered) return;
    quiz.answered = true;
    const pick = Number(b.dataset.opt), ok = recordAnswer(q, pick);
    save();
    $('qzOpts').querySelectorAll('.opt').forEach(o => { const i = Number(o.dataset.opt); o.classList.toggle('right', i === q.answer); o.classList.toggle('wrong', i === pick && !ok); o.disabled = true; });
    $('qzWhy').hidden = false;
    $('qzWhy').innerHTML = (ok ? '<b>Correct.</b> ' : `<b>Not quite.</b> The answer is: ${rich(q.options[q.answer])}. `) + rich(q.because);
    $('qzNext').hidden = false;
    $('qzNext').focus();
  });
  $('qzNext').addEventListener('click', () => { quiz.i++; renderQuiz(); });
}
$('btnQuiz').addEventListener('click', () => openQuiz());
$('dlg').addEventListener('close', () => { stopQuizTimer(); quiz = null; });

// ---------- backup & cloud sync (shared with SQL and Automation: track-sync.js) ----------
function snapshotSyncState() {
  flushEditor();
  const solved = {};
  for (const id of Object.keys(state.solved)) if (state.solved[id]) solved[id] = true;
  return Object.assign({}, state, { solved });
}
function applySyncState(next, meta) {
  if (!next || typeof next !== 'object') return;
  const silent = meta && meta.source === 'cloud-silent';
  const seedChanged = L.validSeed(next.seed) && next.seed !== state.seed;
  const solved = {};
  for (const id of Object.keys(next.solved || {})) solved[id] = state.solved[id] || Date.now();
  Object.assign(state, {
    seed: L.validSeed(next.seed) ? next.seed : state.seed,
    seedSetAt: Number(next.seedSetAt) || 0,
    solved,
    peeked: next.peeked || {},
    flags: next.flags || {},
    choices: next.choices || {},
    files: next.files || {},
    history: Array.isArray(next.history) ? next.history : [],
    quiz: cleanQuiz(next.quiz),
    syncUpdatedAt: next.syncUpdatedAt || null,
  });
  if (!silent) Object.assign(state, { query: next.query || '', current: next.current || state.current, openFile: next.openFile || state.openFile });
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (_) { /* storage may be unavailable */ }
  if (syncClient && meta && meta.source === 'import') syncClient.pushSoon();
  if (seedChanged) {
    world = L.generate(state.seed); holdout = null; labFiles = M.labFiles(world);
    setQStatus(`Now on your account's lab ${state.seed}. Run your search again.`);
  }
  updateStats();
  renderHistory();
  if (!$('viewMissions').hidden) renderMissionList();
  if (!$('viewProgress').hidden) renderProgress();
  if (!$('paneFiles').hidden) renderFileList();
  // A background sync must not replace what is being typed; a sign-in, sync or import refreshes everything.
  if (!silent) {
    q.value = state.query || '';
    if (!busy) refreshFiles();
    openMission(state.current && byId[state.current] ? state.current : (current ? current.id : MISSIONS[0].id));
  } else if (seedChanged && current) renderBrief(current);
}
syncClient = window.TrackSync
  ? window.TrackSync.createClient({ track: 'aisec', getState: snapshotSyncState, applyState: applySyncState, onAuthChange: () => { if (!$('viewProgress').hidden) renderProgress(); } })
  : null;
$('btnBackup').addEventListener('click', () => {
  if (!window.TrackSync) return;
  window.TrackSync.renderBackupSyncModal({ track: 'aisec', label: 'AI Security Sysadmin', getState: snapshotSyncState, applyState: applySyncState, client: syncClient, openDialog, closeDialog, esc });
});

$('btnRef').addEventListener('click', () => {
  openDialog('Lab reference', `
    <p><b>Where the data is.</b> Every event is in <code>index=ai_security</code>: <code>sourcetype=mcp:audit</code> (the MCP gateway's audit log) and <code>sourcetype=sysmon:linux</code> (process creation on the MCP hosts). The lookup <code>approved_tool_hashes</code> lists approved tool definitions. Searches cover the whole lab: there is no time picker.</p>
    <p><b>SPL commands simulated here:</b> ${S.SUPPORTED.map(c => `<code>${c}</code>`).join(' ')}. Anything else is refused with a message rather than guessed at.</p>
    <p><b>stats functions:</b> count, dc, values, list, min, max, sum, avg, earliest, latest, first, last. <b>eval and where functions:</b> ${S.FUNCS.filter(x => !['null', 'true', 'false'].includes(x)).map(x => x + '()').join(', ')}, null().</p>
    <div class="ref">search   values ignore case · * is a wildcard · OR is evaluated before AND
         NOT field=x keeps events without the field · field!=x drops them
where    comparisons are case-sensitive · AND before OR · use like() with % and _
         "double quotes" = text · 'single quotes' or bare words = field names
eval     "a"."b" joins text · if(cond, then, else) · case(c1, v1, c2, v2)
stats    drops events that lack a by-field · values() is sorted and unique</div>
    <p><b>How this differs from real Splunk:</b> a bare word matches anywhere in the raw event (Splunk matches whole indexed terms), <code>like()</code> is treated as case-sensitive as <code>where</code> comparisons are, and comparing a multivalue field directly is refused here; use <code>mvfind()</code>, <code>mvcount()</code> or <code>mvjoin()</code>. Check your Splunk version's documentation for the full behaviour.</p>
    <p><b>Python.</b> Python runs in your browser (Pyodide) with the standard library only. Scripts run in a folder that also holds the lab's <code>data/</code> files. <code>input()</code> is not available, and scripts stop after ${RUN_LIMIT_MS / 1000} seconds.</p>
    <div class="keys"><kbd>Ctrl</kbd><span>+ <kbd>Enter</kbd> runs the search, or the open Python file</span></div>`);
});
$('btnAbout').addEventListener('click', () => {
  openDialog('About AI Security Sysadmin', `
    <p>This workspace follows the <b>Project Sentinel-AI</b> capstone: instrument an AI agent and its MCP servers, investigate three attacks, write detection rules, and build a SOC triage worker whose actions are decided by code rather than by the model.</p>
    <p><b>Real here:</b> Python (Pyodide, in your browser), SHA-256 hashing, and every check, which runs your search or code against data.</p>
    <p><b>Simulated:</b> the SIEM (a documented subset of Splunk's SPL), the agent, the MCP servers, the attacks (they are records in a generated log; nothing is attacked), and the triage model (its verdicts are pre-written so the gates can be tested reliably, including deliberate prompt-injection successes).</p>
    <p><b>Not possible in a browser:</b> Docker, Ollama, ChromaDB, a log router, Splunk or Wazuh. Build those on your own machine to go further; the capstone document describes the four containers.</p>
    <p><b>Before you build the real lab:</b> Splunk's free licence does not include alerting and has a single administrator role, so scheduled correlation alerts need the Enterprise trial, or Wazuh or Elastic instead. The MCP specification also changes often: check the current version before you rely on any detail.</p>
    <p><b>Test knowledge</b> (Progress &amp; tools) is exam practice for CompTIA SecAI+ and ISACA AAISM. The questions are original practice items written for this workspace, tagged by each exam's published domains and objectives; they are not questions from either exam, and this workspace is not affiliated with CompTIA or ISACA.</p>
    <p><b>Checkpoints.</b> Your lab is generated from your lab ID, so the values you submit are yours. That makes copying answers useless, but it is not proof of work: see Progress for what it does and does not show.</p>`);
});

// ---------- themes (each workspace keeps its own) ----------
const THEMES = [
  { id: '', name: 'Halcyon Dark', bg: '#0f141c', dot: '#f2b04b' },
  { id: 'amber', name: 'Amber CRT', bg: '#120d02', dot: '#ffb224' },
  { id: 'green', name: 'Green Phosphor', bg: '#02100a', dot: '#7dff9e' },
  { id: 'nord', name: 'Nord Night', bg: '#2e3440', dot: '#88c0d0' },
  { id: 'tokyo-night', name: 'Tokyo Night', bg: '#1a1b26', dot: '#7aa2f7' },
  { id: 'dracula', name: 'Dracula', bg: '#282a36', dot: '#bd93f9' },
  { id: 'catppuccin', name: 'Catppuccin Mocha', bg: '#181825', dot: '#cba6f7' },
  { id: 'gruvbox', name: 'Gruvbox', bg: '#282828', dot: '#fabd2f' },
  { id: 'solarized', name: 'Solarized Dark', bg: '#002b36', dot: '#b58900' },
  { id: 'rose-pine', name: 'Rosé Pine', bg: '#191724', dot: '#ebbcba' },
  { id: 'latte', name: 'Catppuccin Latte', bg: '#eff1f5', dot: '#8839ef' },
  { id: 'solarized-light', name: 'Solarized Light', bg: '#fdf6e3', dot: '#b58900' }
];
const THEME_KEY = 'lsa-theme-aisec';
const currentTheme = () => { try { return localStorage.getItem(THEME_KEY) || ''; } catch (_) { return ''; } };
function applyTheme(id) {
  if (id) document.documentElement.setAttribute('data-theme', id); else document.documentElement.removeAttribute('data-theme');
  try { localStorage.setItem(THEME_KEY, id); } catch (_) { /* storage may be unavailable */ }
}
$('btnSettings').addEventListener('click', () => {
  const cur = currentTheme();
  openDialog('Settings', `<p class="label">Theme · this workspace only</p><div class="tm-grid" role="radiogroup" aria-label="Theme">${THEMES.map(t => `<button class="tm-row${t.id === cur ? ' sel' : ''}" type="button" role="radio" aria-checked="${t.id === cur}" data-theme-id="${t.id}"><span class="tm-sw" style="background:${t.bg}"><i style="background:${t.dot}"></i></span>${esc(t.name)}</button>`).join('')}</div>`);
  $('dlgBody').querySelectorAll('[data-theme-id]').forEach(b => b.addEventListener('click', () => {
    applyTheme(b.dataset.themeId);
    $('dlgBody').querySelectorAll('[data-theme-id]').forEach(x => { const on = x === b; x.classList.toggle('sel', on); x.setAttribute('aria-checked', String(on)); });
  }));
});
window.addEventListener('storage', ev => { if (ev.key === THEME_KEY) applyTheme(ev.newValue || ''); });

// ---------- boot ----------
window.addEventListener('beforeunload', flushEditor);
q.value = state.query || '';
renderHistory();
updateStats();
{
  const linked = new URLSearchParams(window.location.search).get('mission');
  const startId = linked && byId[linked] ? linked : (state.current && byId[state.current] ? state.current : MISSIONS[0].id);
  if (linked) { const u = new URL(window.location.href); u.searchParams.delete('mission'); history.replaceState({}, '', u); }
  openMission(startId);
}
if (state.pane && PANES[state.pane] && current && current.kind !== 'code' && current.kind !== 'search') showPane(state.pane);
if (window.LSAAuthGate) window.LSAAuthGate.updateSignOutButton();
if (syncClient) syncClient.init();
window.__aisec = {
  get ready() { return pyReady; }, get seed() { return state.seed; }, get world() { return world; },
  open: id => openMission(id), check: () => check(), search: text => { q.value = text; runSearch(); return lastResult; },
  get quiz() { return quiz ? { exam: quiz.exam, mode: quiz.mode, domain: quiz.domain, ids: quiz.deck.map(x => x.id), i: quiz.i, remainingSec: quiz.remainingSec } : null; },
};
