// AI Security Sysadmin: Project Sentinel-AI in the browser.
// The lab (sentinel-lab.js) is generated from the learner's seed; searches run
// in spl-lite.js; Python runs in a worker (aisec-worker.js) on the Pyodide
// runtime that Automation Sysadmin vendors.
const L = window.SentinelLab, S = window.SplLite, M = window.AisecMissions;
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
const empty = () => ({ v: 1, seed: '', seedSetAt: 0, solved: {}, peeked: {}, flags: {}, choices: {}, files: {}, query: '', history: [], current: null, pane: 'search', openFile: null, syncUpdatedAt: null });
let state = (() => {
  try {
    const raw = Object.assign(empty(), JSON.parse(localStorage.getItem(STORE_KEY) || '{}'));
    for (const k of ['solved', 'peeked', 'flags', 'choices', 'files']) if (!raw[k] || typeof raw[k] !== 'object' || Array.isArray(raw[k])) raw[k] = {};
    if (!Array.isArray(raw.history)) raw.history = [];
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
function renderProgress() {
  const n = Object.keys(state.solved).filter(id => byId[id]).length;
  const peeked = Object.keys(state.peeked).filter(id => byId[id] && state.solved[id]).length;
  $('progress').innerHTML = `<div class="big">${n}<small> / ${MISSIONS.length} missions</small></div>
    ${M.SECTIONS.map(s => { const list = MISSIONS.filter(m => m.section === s.id), d = list.filter(m => state.solved[m.id]).length, cp = list.find(m => m.checkpoint); return `<div class="prog-row"><span>Section ${s.id} · ${esc(s.title)}${cp ? (state.solved[cp.id] ? ' · checkpoint ✓' : ' · checkpoint open') : ''}</span><span class="count">${d}/${list.length}</span><div class="bar"><i style="width:${Math.round(d / list.length * 100)}%"></i></div></div>`; }).join('')}
    <div class="box"><span class="label">Your lab</span><p style="margin:0">Lab ID <code>${esc(state.seed)}</code>. Every value you submit is computed from this ID, so another learner's answers do not fit your lab.${peeked ? ` You viewed the worked solution before solving ${peeked} mission${peeked === 1 ? '' : 's'}.` : ''}</p></div>
    <div class="box"><span class="label">What this proves, and what it does not</span><p style="margin:0">Passing a checkpoint shows the values came from this lab. It is a strong sign you did the work, not proof: the lab generator is public, so a determined person could compute answers without the missions. Treat it as self-study evidence, not certification.</p></div>`;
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
  openDialog('Reset progress?', '<p>This erases solved missions, answers, your Python files and search history in this workspace. Your lab ID stays the same. It cannot be undone.</p>',
    '<button class="btn" type="button" data-close>Cancel</button><button class="btn danger" type="button" id="resetOk">Reset</button>');
  $('resetOk').addEventListener('click', () => {
    const seed = state.seed; state = empty(); state.seed = seed; save();
    q.value = ''; out.textContent = ''; renderHistory(); refreshFiles(); updateStats(); closeDialog(); openMission(MISSIONS[0].id);
  });
});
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
openMission(state.current && byId[state.current] ? state.current : MISSIONS[0].id);
if (state.pane && PANES[state.pane] && current && current.kind !== 'code' && current.kind !== 'search') showPane(state.pane);
if (syncClient) syncClient.init();
window.__aisec = {
  get ready() { return pyReady; }, get seed() { return state.seed; }, get world() { return world; },
  open: id => openMission(id), check: () => check(), search: text => { q.value = text; runSearch(); return lastResult; },
};
