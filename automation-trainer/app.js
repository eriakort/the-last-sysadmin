// Automation Sysadmin — the page: mission panel, editor, terminal, checks,
// progress and the exam practice quiz. Python runs in a Web Worker
// (py-worker.js) so an endless loop can be stopped by restarting it.
const { DOMAINS, CHAPTERS, missions, GIT_SETUPS } = window.AUTO_MISSIONS;
const { QUESTIONS } = window.AUTO_QUIZ;
const { GitWorld, snapshot, unifiedHunks } = window.GitSim;
const { LabShell, HELP } = window.AutoShell;
const { diagnoseAutomationError, buildCurlCommand, SANDBOX_PRESETS, AUTOMATION_PATTERNS } = window.AutoCoach;
const { defaultSchedule, syncSolvedToSchedule, recordReview, dueCards, stageIntervalDays, computeReadiness } = window.AutoRecall;

const STORE_KEY = 'lastSysadmin.auto.v1';
const RUN_LIMIT_MS = 20000;
const CHECK_LIMIT_MS = 60000;
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rich = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
const byId = Object.fromEntries(missions.map(m => [m.id, m]));

// ---------- saved state ----------
const state = (() => {
  const empty = () => ({ solved: {}, answers: {}, diagnosed: {}, current: null, timer: false, requireDiagnose: false, times: {}, work: {}, sandbox: { preset: null, work: {} }, quiz: { best: {}, last: null, missed: [], history: [] }, recall: defaultSchedule() });
  try {
    const raw = Object.assign(empty(), JSON.parse(localStorage.getItem(STORE_KEY) || '{}'));
    for (const k of ['solved', 'answers', 'diagnosed', 'times', 'work']) if (!raw[k] || typeof raw[k] !== 'object') raw[k] = {};
    if (!raw.sandbox || typeof raw.sandbox !== 'object') raw.sandbox = { preset: null, work: {} };
    if (!raw.sandbox.work || typeof raw.sandbox.work !== 'object') raw.sandbox.work = {};
    if (!raw.quiz || typeof raw.quiz !== 'object') raw.quiz = { best: {}, last: null, missed: [], history: [] };
    if (!Array.isArray(raw.quiz.missed)) raw.quiz.missed = [];
    if (!Array.isArray(raw.quiz.history)) raw.quiz.history = [];
    raw.requireDiagnose = Boolean(raw.requireDiagnose);
    raw.recall = syncSolvedToSchedule(raw.recall, raw.solved, Date.now());
    return raw;
  } catch (_) { return empty(); }
})();
let saveWarned = false;
let autoSyncClient = null;
function save() {
  state.syncUpdatedAt = new Date().toISOString();
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  catch (_) { if (!saveWarned) { saveWarned = true; print('Your browser would not store more data: recent edits may not survive a reload.', 'err'); } }
  if (autoSyncClient) autoSyncClient.pushSoon();
}

// ---------- Python worker ----------
let worker = null, py = null, seq = 0, pending = new Map(), sink = null;
function setStatus(text, kind) { const s = $('status'); s.textContent = text; s.className = 'status' + (kind ? ' ' + kind : ''); }
function startWorker() {
  py = null;
  setStatus('Starting Python… (the first visit downloads about 13 MB)');
  worker = new Worker(new URL('py-worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ev => {
    const msg = ev.data;
    if (msg.type === 'ready') {
      py = msg;
      setStatus(`Python ${msg.version} ready · ${msg.libraries.find(l => l.startsWith('requests')) || ''}`, 'ready');
      fillEnv();
      $('runBtn').disabled = false;
      return;
    }
    if (msg.type === 'fatal') { setStatus('Python could not start in this browser: ' + msg.message, 'error'); return; }
    if (msg.type === 'output') { if (sink) sink(msg.stream, msg.text); return; }
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    clearTimeout(p.timer);
    if (msg.type === 'result') p.resolve(msg.result); else p.reject(new Error(msg.message));
  };
  worker.onerror = ev => { setStatus('Python worker error: ' + (ev.message || 'unknown'), 'error'); };
}
function restartWorker(reason) {
  if (worker) worker.terminate();
  for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error(reason)); }
  pending.clear();
  startWorker();
}
function call(op, ctx, args, limit) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error('TIMEOUT'));
      restartWorker('stopped');
    }, limit || RUN_LIMIT_MS);
    pending.set(id, { resolve, reject, timer });
    worker.postMessage({ id, op, ctx, args });
  });
}
const whenReady = () => new Promise(res => { const t = () => (py ? res() : setTimeout(t, 100)); t(); });

// ---------- workspace for the current mission or sandbox ----------
let current = null;
let sandboxPreset = null;
let ws = null;            // { files, dirs:Set, cwd, env, history, lastCode }
let git = null;           // GitWorld
let mockState = null;     // JSON of the mock APIs between runs (not saved)
let apiViewOffset = 0;    // count hidden by "Clear" in API inspector
let selectedApiIdx = -1;
let termView = 'console';
let shell = null;
let openFile = null;
let busy = false;
let cmdOutputCapture = null;

function activeTarget() { return sandboxPreset || current; }
function missionEnv(m) { return Object.fromEntries(((m && m.env) || []).map(k => [k, py && py.keys ? py.keys[k] : undefined]).filter(([, v]) => v !== undefined)); }
function fillEnv() { const t = activeTarget(); if (ws && t) for (const [k, v] of Object.entries(missionEnv(t))) if (!(k in ws.env)) ws.env[k] = v; }
function freshWork(m) {
  const files = JSON.parse(JSON.stringify(m.files || {}));
  const g = new GitWorld();
  if (m.git && GIT_SETUPS[m.git]) GIT_SETUPS[m.git](g, files);
  return { files, dirs: [], cwd: '', env: {}, history: [], git: g.toJSON(), open: m.open || null };
}
function loadWork(m, savedMap, workKey) {
  const saved = savedMap[workKey] || freshWork(m);
  ws = { files: saved.files, dirs: new Set(saved.dirs || []), cwd: saved.cwd || '', env: saved.env || {}, history: saved.history || [], lastCode: 0 };
  git = GitWorld.from(saved.git || new GitWorld().toJSON());
  mockState = null;
  apiViewOffset = 0;
  selectedApiIdx = -1;
  fillEnv();
  shell = new LabShell(ws, shellHooks());
  openFile = saved.open && ws.files[saved.open] !== undefined ? saved.open : (m.open && ws.files[m.open] !== undefined ? m.open : Object.keys(ws.files).sort()[0] || null);
  renderApiInspector();
}
function storeWork() {
  const t = activeTarget();
  if (!t || !ws) return;
  const env = {};
  const base = missionEnv(t);
  for (const [k, v] of Object.entries(ws.env)) if (base[k] !== v) env[k] = v; // only what the learner exported
  const snap = { files: ws.files, dirs: [...ws.dirs], cwd: ws.cwd, env, history: ws.history.slice(-50), git: git.toJSON(), open: openFile };
  if (sandboxPreset) state.sandbox.work[sandboxPreset.id] = snap;
  else if (current) state.work[current.id] = snap;
  save();
}
let storeTimer = null;
const storeSoon = () => { clearTimeout(storeTimer); storeTimer = setTimeout(storeWork, 400); };

function runCtx(cwd) { const t = activeTarget(); return { files: ws.files, env: ws.env, scenario: (t && t.scenario) || {}, cwd: cwd || '', state: mockState }; }
function applyFiles(files) {
  for (const k of Object.keys(ws.files)) if (!(k in files)) delete ws.files[k];
  Object.assign(ws.files, files);
}
function shellHooks() {
  return {
    git, unifiedHunks,
    get libraries() { return py ? py.libraries : []; },
    get pythonVersion() { return py ? py.version : '3'; },
    print: (text, cls) => print(text, cls),
    clear: () => { $('out').textContent = ''; },
    python: async spec => {
      if (!py) { print('Python is still starting: try again in a moment.', 'err'); return { code: 1 }; }
      flushEditor();
      const op = spec.module ? 'runModule' : spec.code !== undefined ? 'runCode' : 'runFile';
      let captured = '';
      sink = (stream, text) => {
        if (cmdOutputCapture !== null) cmdOutputCapture += text;
        if (spec.redirected && stream === 'out') captured += text;
        else streamOut(text, stream === 'err' ? 'err' : null);
      };
      $('stopBtn').hidden = false;
      $('termTitle').classList.add('busy');
      try {
        const res = await call(op, runCtx(spec.cwd), { file: spec.file, module: spec.module, code: spec.code, argv: spec.argv }, RUN_LIMIT_MS);
        mockState = res.state;
        renderApiInspector();
        applyFiles(res.files);
        if (spec.redirected && captured) spec.print(captured.replace(/\n$/, ''));
        endStream();
        return { code: res.result };
      } catch (e) {
        endStream();
        if (e.message === 'TIMEOUT') print(`Stopped: the script ran for more than ${RUN_LIMIT_MS / 1000} seconds (an endless loop?). Python restarts; your files are safe, the lab APIs start fresh.`, 'err');
        else if (e.message === 'stopped') print('Stopped. Python restarts; your files are safe, the lab APIs start fresh.', 'err');
        else print('Python error: ' + e.message, 'err');
        mockState = null;
        apiViewOffset = 0;
        renderApiInspector();
        return { code: 1 };
      } finally {
        sink = null;
        $('stopBtn').hidden = true;
        $('termTitle').classList.remove('busy');
      }
    },
    http: async request => {
      if (!py) return { error: 'Python is still starting.' };
      const res = await call('http', runCtx(ws.cwd), { request });
      mockState = res.state;
      renderApiInspector();
      return res.result;
    },
  };
}

// ---------- terminal ----------
const out = $('out');
let streamOpen = false;
function scrollOut() { out.scrollTop = out.scrollHeight; }
function trimOut() { while (out.childNodes.length > 3000) out.removeChild(out.firstChild); }
function print(text, cls) {
  if (streamOpen) endStream();
  if (cmdOutputCapture !== null && cls !== 'cmd') cmdOutputCapture += String(text) + '\n';
  const span = document.createElement('span');
  if (cls) span.className = cls;
  span.textContent = String(text).endsWith('\n') ? text : text + '\n';
  out.appendChild(span);
  trimOut(); scrollOut();
}
function streamOut(text, cls) {
  const span = document.createElement('span');
  if (cls) span.className = cls;
  span.textContent = text;
  out.appendChild(span);
  streamOpen = true;
  trimOut(); scrollOut();
}
function endStream() {
  if (streamOpen && out.textContent && !out.textContent.endsWith('\n')) out.appendChild(document.createTextNode('\n'));
  streamOpen = false;
}
function setPrompt() { $('prompt').textContent = shell ? shell.prompt() : 'netops@automation:~/lab$'; }

// ---------- API Traffic Inspector & Automation Coach ----------
function parsedRequests() {
  if (!mockState) return [];
  try {
    const raw = JSON.parse(mockState).requests;
    return Array.isArray(raw) ? raw : [];
  } catch (_) { return []; }
}
function visibleRequests() {
  const all = parsedRequests();
  return apiViewOffset >= all.length ? [] : all.slice(apiViewOffset);
}
function formatPayload(text, jsonVal) {
  if (jsonVal !== undefined && jsonVal !== null) {
    try { return JSON.stringify(jsonVal, null, 2); } catch (_) { /* fall back to text */ }
  }
  const s = String(text || '').trim();
  if (!s) return '';
  if ((s.startsWith('{') && s.endsWith('}')) || (s.startsWith('[') && s.endsWith(']'))) {
    try { return JSON.stringify(JSON.parse(s), null, 2); } catch (_) { /* keep raw */ }
  }
  return s;
}
function statusBadge(st) {
  if (st == null) return 'ERR Blocked';
  if (st >= 500) return `✗ ${st}`;
  if (st >= 400) return `⚠ ${st}`;
  return `✓ ${st}`;
}
function showTermView(mode, focus) {
  termView = mode === 'api' ? 'api' : 'console';
  const isApi = termView === 'api';
  $('termTabConsole').setAttribute('aria-selected', String(!isApi));
  $('termTabConsole').tabIndex = isApi ? -1 : 0;
  $('termTabApi').setAttribute('aria-selected', String(isApi));
  $('termTabApi').tabIndex = isApi ? 0 : -1;
  $('out').hidden = isApi;
  $('apiInspector').hidden = !isApi;
  $('clearBtn').hidden = isApi;
  if (focus) $(isApi ? 'termTabApi' : 'termTabConsole').focus();
  if (isApi) renderApiInspector();
}
$('termTabConsole').addEventListener('click', () => showTermView('console'));
$('termTabApi').addEventListener('click', () => showTermView('api'));
document.querySelector('.term-tabs').addEventListener('keydown', ev => {
  if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
  ev.preventDefault();
  showTermView(termView === 'console' ? 'api' : 'console', true);
});
function renderApiInspector() {
  const list = visibleRequests();
  $('termTabApi').textContent = list.length ? `API traffic (${list.length})` : 'API traffic';
  $('apiCountLabel').textContent = `${list.length} request${list.length === 1 ? '' : 's'} captured`;
  const listEl = $('apiList');
  if (!list.length) {
    selectedApiIdx = -1;
    listEl.innerHTML = '';
    $('apiDetailTitle').textContent = 'Select a request';
    $('apiCurlBtn').hidden = true;
    $('apiDetail').innerHTML = '<p class="muted">Run a Python script using <code>requests</code> or a <code>curl</code> command to inspect live HTTP requests and responses here.</p>';
    return;
  }
  if (selectedApiIdx < 0 || selectedApiIdx >= list.length) selectedApiIdx = list.length - 1;
  listEl.innerHTML = list.map((r, i) => {
    const q = r.query ? '?' + Object.entries(r.query).map(([k, v]) => `${k}=${v}`).join('&') : '';
    const pathTxt = (r.host || '') + (r.path || '/') + q;
    return `<button class="api-item" type="button" data-api-idx="${i}" aria-current="${i === selectedApiIdx ? 'true' : 'false'}">
      <span class="api-item-top"><span>${esc(r.method || 'GET')}</span><span>${esc(statusBadge(r.status))}</span></span>
      <span class="api-item-path" title="${esc(r.url || pathTxt)}">${esc(pathTxt)}</span>
    </button>`;
  }).join('');
  const sel = list[selectedApiIdx];
  $('apiDetailTitle').textContent = `${sel.method || 'GET'} ${sel.path || '/'} · ${statusBadge(sel.status)}`;
  $('apiCurlBtn').hidden = !sel.url;
  const reqHdrs = Object.entries(sel.headers || {}).map(([k, v]) => `${k}: ${v}`).join('\n');
  const reqBody = formatPayload(sel.body, sel.json);
  const resHdrs = Object.entries(sel.responseHeaders || {}).map(([k, v]) => `${k}: ${v}`).join('\n');
  const resBody = formatPayload(sel.responseBody);
  $('apiDetail').innerHTML = `
    <span class="label">Request</span>
    <pre class="api-pre">${esc(sel.method || 'GET')} ${esc(sel.url || '')}</pre>
    ${reqHdrs ? `<span class="label">Request headers</span><pre class="api-pre">${esc(reqHdrs)}</pre>` : ''}
    ${reqBody ? `<span class="label">Request body</span><pre class="api-pre">${esc(reqBody)}</pre>` : ''}
    <span class="label">Response (${esc(statusBadge(sel.status))})</span>
    ${resHdrs ? `<pre class="api-pre">${esc(resHdrs)}</pre>` : ''}
    ${resBody ? `<span class="label">Response body</span><pre class="api-pre">${esc(resBody)}</pre>` : '<p class="muted">No response body.</p>'}`;
}
$('apiList').addEventListener('click', ev => {
  const b = ev.target.closest('[data-api-idx]');
  if (!b) return;
  selectedApiIdx = Number(b.dataset.apiIdx);
  renderApiInspector();
});
$('apiClearBtn').addEventListener('click', () => {
  apiViewOffset = parsedRequests().length;
  selectedApiIdx = -1;
  renderApiInspector();
});
$('apiCurlBtn').addEventListener('click', () => {
  const list = visibleRequests();
  const sel = list[selectedApiIdx];
  if (!sel) return;
  $('cmd').value = buildCurlCommand(sel);
  showTermView('console');
  $('cmd').focus();
});

function hideAutoCoach() {
  const box = $('autoCoach');
  if (!box) return;
  box.hidden = true;
  $('acActions').innerHTML = '';
  $('acActions').hidden = true;
}
function showAutoCoach(tip) {
  if (!tip) { hideAutoCoach(); return; }
  $('acCat').textContent = tip.category;
  $('acTitle').textContent = tip.title;
  $('acReason').textContent = tip.reason;
  $('acNext').textContent = 'Next step: ' + tip.next;
  const acts = $('acActions');
  acts.innerHTML = '';
  if (tip.action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn sm primary';
    b.textContent = tip.action.label;
    if (tip.action.tab) b.dataset.coachTab = tip.action.tab;
    if (tip.action.cmd) b.dataset.coachCmd = tip.action.cmd;
    acts.appendChild(b);
    acts.hidden = false;
  } else {
    acts.hidden = true;
  }
  $('autoCoach').hidden = false;
}
$('acClose').addEventListener('click', hideAutoCoach);
$('acActions').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.dataset.coachTab === 'api') { showTermView('api'); return; }
  if (b.dataset.coachCmd) { hideAutoCoach(); runCommand(b.dataset.coachCmd); }
});

const cmdHist = { pos: 0 };
async function runCommand(line, echo = true) {
  if (busy) return;
  flushEditor();
  busy = true;
  hideAutoCoach();
  const reqBefore = parsedRequests().length;
  cmdOutputCapture = '';
  if (echo) print(`${shell.prompt()} ${line}`, 'cmd');
  let exitCode = 0;
  try {
    exitCode = await shell.exec(line);
  } finally {
    const captured = cmdOutputCapture;
    cmdOutputCapture = null;
    busy = false;
    setPrompt();
    refreshFiles();
    storeWork();
    cmdHist.pos = ws.history.length;
    const newReqs = parsedRequests().slice(reqBefore);
    if (exitCode !== 0 || newReqs.some(r => r.status >= 400)) {
      const tip = diagnoseAutomationError(captured, { requests: newReqs, command: line });
      if (tip) showAutoCoach(tip);
    }
  }
}
$('cmdForm').addEventListener('submit', ev => {
  ev.preventDefault();
  const line = $('cmd').value;
  if (!line.trim() || busy) return;
  $('cmd').value = '';
  runCommand(line);
});
$('cmd').addEventListener('keydown', ev => {
  if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
    if (!ws.history.length) return;
    ev.preventDefault();
    cmdHist.pos = Math.max(0, Math.min(ws.history.length, cmdHist.pos + (ev.key === 'ArrowUp' ? -1 : 1)));
    $('cmd').value = ws.history[cmdHist.pos] || '';
  } else if (ev.key === 'Tab') {
    const v = $('cmd').value, start = v.lastIndexOf(' ') + 1, word = v.slice(start);
    const first = start === 0;
    const cmds = ['help', 'python', 'pip', 'curl', 'git', 'ls', 'cd', 'pwd', 'cat', 'head', 'tail', 'wc', 'grep', 'tree', 'echo', 'touch', 'mkdir', 'rm', 'mv', 'cp', 'diff', 'env', 'export', 'unset', 'history', 'clear'];
    const pre = ws.cwd ? ws.cwd + '/' : '';
    const dir = word.includes('/') ? word.slice(0, word.lastIndexOf('/') + 1) : '';
    const names = first ? cmds : [...new Set(Object.keys(ws.files).filter(f => f.startsWith(pre + dir)).map(f => { const rest = f.slice((pre + dir).length); return dir + (rest.includes('/') ? rest.split('/')[0] + '/' : rest); }))];
    const hits = names.filter(n => n.startsWith(word));
    if (!hits.length) return;
    ev.preventDefault();
    let common = hits[0];
    for (const h of hits) while (!h.startsWith(common)) common = common.slice(0, -1);
    $('cmd').value = v.slice(0, start) + (hits.length === 1 ? hits[0] + (hits[0].endsWith('/') ? '' : ' ') : common);
    if (hits.length > 1 && common === word) print(hits.join('  '), 'note');
  }
});
$('clearBtn').addEventListener('click', () => { out.textContent = ''; hideAutoCoach(); $('cmd').focus(); });
$('stopBtn').addEventListener('click', () => restartWorker('stopped'));

// ---------- editor ----------
const code = $('code');
function relName(p) { return p; }
function refreshFiles() {
  const sel = $('fileSel');
  const tabs = $('fileTabs');
  const files = Object.keys(ws.files).sort((a, b) => a.localeCompare(b));
  if (openFile && !(openFile in ws.files)) openFile = files[0] || null;
  if (!openFile && files.length) openFile = files[0];
  sel.innerHTML = files.length ? files.map(f => `<option value="${esc(f)}"${f === openFile ? ' selected' : ''}>${esc(relName(f))}</option>`).join('') : '<option value="">(no files)</option>';
  tabs.innerHTML = files.length
    ? files.map(f => `<button class="file-tab" type="button" role="tab" data-file="${esc(f)}" aria-selected="${f === openFile ? 'true' : 'false'}" tabindex="${f === openFile ? '0' : '-1'}">${esc(relName(f))}</button>`).join('')
    : '<span class="muted" style="font-size:12px;padding:3px 4px">(no files)</span>';
  const text = openFile ? ws.files[openFile] : '';
  if (code.value !== text && document.activeElement !== code) code.value = text;
  else if (code.value !== text) code.value = text;
  code.disabled = !openFile;
  $('delFileBtn').disabled = !openFile;
  $('runBtn').disabled = !py || !openFile || !openFile.endsWith('.py');
  updateGutter();
}
$('fileTabs').addEventListener('click', ev => {
  const b = ev.target.closest('[data-file]');
  if (!b) return;
  flushEditor();
  openFile = b.dataset.file;
  code.value = ws.files[openFile] || '';
  refreshFiles();
  storeWork();
});
$('fileTabs').addEventListener('keydown', ev => {
  if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
  const tabs = [...$('fileTabs').querySelectorAll('[data-file]')];
  if (tabs.length < 2) return;
  const idx = tabs.findIndex(t => t.dataset.file === openFile);
  if (idx < 0) return;
  ev.preventDefault();
  const next = tabs[(idx + (ev.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
  next.click();
  const active = $('fileTabs').querySelector(`[data-file="${CSS.escape(next.dataset.file)}"]`);
  if (active) active.focus();
});
function flushEditor() { if (openFile && ws && ws.files[openFile] !== code.value) { ws.files[openFile] = code.value; storeSoon(); } }
function updateGutter() {
  const n = Math.max(1, code.value.split('\n').length);
  let s = '';
  for (let i = 1; i <= n; i++) s += i + '\n';
  $('gutter').textContent = s;
  $('gutter').scrollTop = code.scrollTop;
}
code.addEventListener('input', () => { if (openFile) { ws.files[openFile] = code.value; storeSoon(); } updateGutter(); });
code.addEventListener('scroll', () => { $('gutter').scrollTop = code.scrollTop; });
code.addEventListener('keydown', ev => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') { ev.preventDefault(); runOpenFile(); return; }
  if (ev.key === 'Escape') { code.blur(); return; }
  const v = code.value, s = code.selectionStart, e = code.selectionEnd;
  const lineStart = v.lastIndexOf('\n', s - 1) + 1;
  if (ev.key === 'Tab') {
    ev.preventDefault();
    if (s === e && !ev.shiftKey) { code.setRangeText('    ', s, e, 'end'); }
    else {
      const blockEnd = v.indexOf('\n', e - (e > s && v[e - 1] === '\n' ? 1 : 0));
      const end = blockEnd < 0 ? v.length : blockEnd;
      const block = v.slice(lineStart, end);
      const changed = ev.shiftKey ? block.replace(/^ {1,4}/gm, '') : block.replace(/^/gm, '    ');
      code.setRangeText(changed, lineStart, end, 'select');
    }
    code.dispatchEvent(new Event('input'));
  } else if (ev.key === 'Enter' && !ev.shiftKey) {
    const line = v.slice(lineStart, s);
    const indent = (line.match(/^\s*/) || [''])[0] + (/:\s*$/.test(line) ? '    ' : '');
    if (indent) { ev.preventDefault(); code.setRangeText('\n' + indent, s, e, 'end'); code.dispatchEvent(new Event('input')); }
  }
});
$('fileSel').addEventListener('change', () => { flushEditor(); openFile = $('fileSel').value || null; code.value = openFile ? ws.files[openFile] : ''; refreshFiles(); storeWork(); });
function runOpenFile() {
  if (!openFile || !openFile.endsWith('.py') || busy) return;
  flushEditor();
  const cwd = ws.cwd;
  let rel = openFile;
  if (cwd && openFile.startsWith(cwd + '/')) rel = openFile.slice(cwd.length + 1);
  else if (cwd) { ws.cwd = ''; setPrompt(); }
  runCommand(`python ${rel}`);
}
$('runBtn').addEventListener('click', runOpenFile);
$('newFileBtn').addEventListener('click', () => {
  openDialog('New file', `<p>File name, relative to <code>~/lab${ws.cwd ? '/' + esc(ws.cwd) : ''}</code>:</p><input id="newName" class="btn" style="width:100%;font-family:var(--f-mono);text-align:left;cursor:text" placeholder="for example netutils.py or .gitignore" autocomplete="off">
    <p class="muted" id="newErr"></p>`, '<button class="btn" type="button" data-close>Cancel</button><button class="btn primary" type="button" id="newOk">Create</button>');
  const go = () => {
    const name = $('newName').value.trim();
    const path = window.AutoShell.normPath(ws.cwd, name);
    if (!name || path === null || path === '' || name.endsWith('/')) { $('newErr').textContent = 'Enter a file name inside ~/lab.'; return; }
    if (path in ws.files) { $('newErr').textContent = 'That file already exists.'; return; }
    ws.files[path] = ''; openFile = path; closeDialog(); refreshFiles(); storeWork(); code.focus();
  };
  $('newOk').addEventListener('click', go);
  $('newName').addEventListener('keydown', ev => { if (ev.key === 'Enter') go(); });
  $('newName').focus();
});
$('delFileBtn').addEventListener('click', () => {
  if (!openFile) return;
  const f = openFile;
  openDialog('Delete file', `<p>Delete <code>${esc(f)}</code>? This cannot be undone (Reset mission restores the starting files).</p>`, '<button class="btn" type="button" data-close>Cancel</button><button class="btn danger" type="button" id="delOk">Delete</button>');
  $('delOk').addEventListener('click', () => { delete ws.files[f]; openFile = null; closeDialog(); refreshFiles(); storeWork(); });
});

// ---------- shuffled options (stable per question) ----------
function seeded(str) { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; }; }
function order(key, n) { const r = seeded(key), idx = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; } return idx; }

// ---------- views ----------
const VIEWS = ['mission', 'missions', 'progress'];
function showView(name, focus) {
  for (const v of VIEWS) {
    const cap = v[0].toUpperCase() + v.slice(1);
    const on = v === name;
    $('tab' + cap).setAttribute('aria-selected', String(on));
    $('tab' + cap).tabIndex = on ? 0 : -1;
    $('view' + cap).hidden = !on;
    if (on && focus) $('tab' + cap).focus();
  }
  if (name === 'missions') renderMissionList();
  if (name === 'progress') renderProgress();
}
document.querySelector('.seg').addEventListener('click', ev => { const b = ev.target.closest('[data-view]'); if (b) showView(b.dataset.view); });
document.querySelector('.seg').addEventListener('keydown', ev => {
  if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
  const cur = VIEWS.findIndex(v => $('tab' + v[0].toUpperCase() + v.slice(1)).getAttribute('aria-selected') === 'true');
  ev.preventDefault();
  showView(VIEWS[(cur + (ev.key === 'ArrowRight' ? 1 : VIEWS.length - 1)) % VIEWS.length], true);
});

const chapterOf = m => CHAPTERS.find(c => c.id === m.ch);
const PRIORITY = p => /^P[1-4]$/.test(p) ? p.toLowerCase() : '';
const KIND = { code: 'Python', git: 'Git', interpret: 'Read and answer' };

function optionButtons(key, q, rightNow) {
  return order(key, q.options.length).map(i => `<button class="opt${rightNow && i === q.answer ? ' right' : ''}" type="button" data-opt="${i}">${rich(q.options[i])}</button>`).join('');
}
function renderBrief(m) {
  const ch = chapterOf(m);
  const inCh = missions.filter(x => x.ch === m.ch);
  const first = inCh[0] === m;
  const diagRight = state.diagnosed[m.id] === 'right';
  const answers = state.answers[m.id] || {};
  const envNames = m.env || [];
  $('brief').innerHTML = `
    <span class="eyebrow">Chapter ${ch.n} · ${esc(ch.name)}</span>
    <span class="chip" title="${esc(DOMAINS.find(d => d.id === ch.domain).name)}">Domain ${esc(ch.domain)}</span><span class="chip">Topics ${m.topics.map(esc).join(', ')}</span><span class="chip">${KIND[m.kind]}</span><span class="chip">Ticket ${inCh.indexOf(m) + 1} of ${inCh.length}</span>
    <div class="tk-line"><span>${esc(m.ticket.id)}</span><span class="pri ${PRIORITY(m.ticket.priority)}">${esc(m.ticket.priority)}</span><span>${esc(m.ticket.from)}</span></div>
    <h1>${esc(m.title)}</h1>
    ${first ? `<div class="chapter-intro"><span class="label">Chapter ${ch.n} · ${esc(ch.topic)}</span>${rich(ch.intro)}</div>` : ''}
    <p class="story">${rich(m.story)}</p>
    <div class="ticket"><span class="label">The ticket</span><q>${esc(m.ticket.symptom)}</q></div>
    <div class="box"><span class="label">Objective</span>${rich(m.objective)}
      <p style="margin:8px 0 0"><button class="btn" type="button" data-topic-guide-mission="${esc(m.id)}" title="Notes on the subject of this mission: what it does, how it works, how and why to do it">Read about this</button></p>
      ${envNames.length ? `<p class="muted" style="margin:8px 0 0">Environment variables for this mission (type <code>env</code> in the terminal):</p><div class="envlist">${envNames.map(k => `<code>${esc(k)}</code>`).join('')}</div>` : ''}</div>
    <details class="box learn"${current && !state.solved[m.id] && inCh.indexOf(m) === 0 && ch.n === 1 ? ' open' : ''}><summary>Learn more · concept and example</summary><p>${rich(m.learn.concept)}</p><pre class="example">${esc(m.learn.example)}</pre></details>
    ${m.questions ? `<div class="box" id="questions"><div class="diag-head"><h2 class="box-title">Questions</h2><span class="diag-badge" id="qBadge"></span></div>
      ${m.questions.map((q, i) => `<div class="qblock" data-q="${i}"><span class="qnum">Question ${i + 1} of ${m.questions.length}</span><p>${rich(q.q)}</p>${optionButtons(m.id + ':q' + i, q, answers[i] === 'right')}<div class="why"${answers[i] === 'right' ? '' : ' hidden'}>${answers[i] === 'right' ? '<b>Correct.</b> ' + rich(q.because) : ''}</div></div>`).join('')}</div>` : ''}
    <div class="box" id="diagnose">
      <div class="diag-head"><h2 class="box-title">Concept check</h2><span class="diag-badge${diagRight ? ' ok' : state.requireDiagnose ? ' warn' : ''}" id="diagBadge">${diagRight ? '✓ Checked' : state.requireDiagnose ? 'Required in learning mode' : 'Optional'}</span></div>
      <p>${rich(m.diagnose.q)}</p>
      ${optionButtons(m.id + ':diag', m.diagnose, diagRight)}
      <div class="why" id="diagWhy"${diagRight ? '' : ' hidden'}>${diagRight ? '<b>Correct.</b> ' + rich(m.diagnose.because) : ''}</div></div>
    <div class="box"><div class="label-row"><span class="label">Hints</span><span class="count" id="hintCount">0 of ${m.hints.length} shown</span></div>
      <div id="hints"></div><div class="actions"><button class="btn" id="hintBtn" type="button">Show a hint</button></div></div>
    <ul class="checks" id="checks" aria-live="polite"></ul>
    <div id="debrief"></div>`;
  updateDiagBadge(m);
  updateQBadge(m);
  let shown = 0;
  $('hintBtn').onclick = () => {
    if (shown >= m.hints.length) return;
    $('hints').insertAdjacentHTML('beforeend', `<div class="hint">${rich(m.hints[shown++])}</div>`);
    $('hintCount').textContent = `${shown} of ${m.hints.length} shown`;
    $('hintBtn').textContent = shown >= m.hints.length ? 'All hints shown' : 'Show the next hint';
    $('hintBtn').disabled = shown >= m.hints.length;
  };
  const answer = (box, q, pick, onRight) => {
    const ok = pick === q.answer;
    box.querySelectorAll('.opt').forEach(o => { const i = Number(o.dataset.opt); o.classList.toggle('right', ok && i === q.answer); o.classList.toggle('wrong', i === pick && !ok); });
    const why = box.querySelector('.why');
    why.hidden = false;
    why.innerHTML = (ok ? '<b>Correct.</b> ' : '<b>Not quite.</b> ') + rich(q.because);
    onRight(ok);
  };
  $('diagnose').addEventListener('click', ev => {
    const b = ev.target.closest('[data-opt]'); if (!b) return;
    answer($('diagnose'), m.diagnose, Number(b.dataset.opt), ok => {
      if (ok) {
        state.diagnosed[m.id] = 'right';
        $('diagnose').classList.remove('need-diag');
      } else if (state.diagnosed[m.id] !== 'right') {
        state.diagnosed[m.id] = 'tried';
      }
      updateDiagBadge(m);
      save();
    });
  });
  if (m.questions) $('questions').addEventListener('click', ev => {
    const b = ev.target.closest('[data-opt]'); if (!b) return;
    const block = b.closest('[data-q]'); const i = Number(block.dataset.q);
    answer(block, m.questions[i], Number(b.dataset.opt), ok => {
      const a = state.answers[m.id] || (state.answers[m.id] = {});
      if (ok) a[i] = 'right'; else if (a[i] !== 'right') a[i] = 'tried';
      save(); updateQBadge(m);
    });
  });
  updateNext();
  if (state.solved[m.id]) showDebrief(m);
}
function updateDiagBadge(m) {
  const b = $('diagBadge');
  if (!b || !m) return;
  const ok = state.diagnosed[m.id] === 'right';
  b.className = 'diag-badge' + (ok ? ' ok' : state.requireDiagnose ? ' warn' : '');
  b.textContent = ok ? '✓ Checked' : state.requireDiagnose ? 'Required in learning mode' : 'Optional';
}
function updateQBadge(m) {
  if (!m.questions || !$('qBadge')) return;
  const a = state.answers[m.id] || {};
  const n = m.questions.filter((_, i) => a[i] === 'right').length;
  $('qBadge').textContent = `${n} of ${m.questions.length} correct`;
  $('qBadge').className = 'diag-badge' + (n === m.questions.length ? ' ok' : '');
}
function showDebrief(m, took) {
  const ch = chapterOf(m);
  const inCh = missions.filter(x => x.ch === m.ch);
  const done = inCh.every(x => state.solved[x.id]);
  const best = state.times[m.id];
  const fmt = ms => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const timing = took != null ? ` <span class="muted">Solved in ${fmt(took)}${best != null && best < took ? ` · your best ${fmt(best)}` : ''}.</span>` : '';
  $('debrief').innerHTML = `<div class="solved"><b>Mission solved.</b>${timing} ${rich(m.debrief)}</div>` +
    (done && inCh[inCh.length - 1] === m ? `<div class="chapter-outro"><span class="label">Chapter ${ch.n} complete</span>${rich(ch.outro)}</div>` : '');
}
function nextMission() {
  const at = missions.findIndex(m => current && m.id === current.id);
  return missions.slice(at + 1).find(m => !state.solved[m.id]) || missions.find(m => !state.solved[m.id] && (!current || m.id !== current.id)) || null;
}
function updateNext() { const n = !sandboxPreset && current && state.solved[current.id] ? nextMission() : null; $('nextBtn').hidden = !n; if (n) $('nextBtn').title = 'Next: ' + n.title; }
function syncActionBar() {
  const isSb = Boolean(sandboxPreset);
  $('checkBtn').hidden = isSb;
  $('exitSandboxBtn').hidden = !isSb;
  $('resetBtn').textContent = isSb ? 'Reset sandbox' : 'Reset mission';
  $('resetBtn').title = isSb ? 'Restore this sandbox preset files, Git repo, and mock APIs' : "Restore this mission's starting files, repositories and APIs";
  updateNext();
}

let filterText = '';
function renderMissionList() {
  const q = filterText.toLowerCase();
  const match = m => !q || [m.title, m.id, m.ticket.id, m.ticket.symptom, m.topics.join(' '), KIND[m.kind]].join(' ').toLowerCase().includes(q);
  $('missions').innerHTML = CHAPTERS.map(ch => {
    const list = missions.filter(m => m.ch === ch.id);
    const shown = list.filter(match);
    if (!shown.length) return '';
    const done = list.filter(m => state.solved[m.id]).length;
    const dom = DOMAINS.find(d => d.id === ch.domain);
    return `<div class="lvl"><div class="lvl-head"><span class="eyebrow">Chapter ${ch.n} · ${esc(ch.name)}</span><span class="count">${done}/${list.length}</span></div>
      <div class="lvl-topic">Domain ${esc(dom.id)} ${esc(dom.name)} · ${dom.weight}% of the exam</div><div class="bar"><i style="width:${Math.round(done / list.length * 100)}%"></i></div>
      ${shown.map(m => `<button class="mission${state.solved[m.id] ? ' done' : ''}${!sandboxPreset && current && current.id === m.id ? ' on' : ''}" type="button" data-id="${esc(m.id)}"><span class="tick">${state.solved[m.id] ? '✓' : '○'}</span><span><span class="m-id">${esc(m.ticket.id)} · ${esc(KIND[m.kind])} · ${m.topics.map(esc).join(', ')}</span>${esc(m.title)}</span></button>`).join('')}</div>`;
  }).join('') || '<p class="muted">No mission matches that search.</p>';
}
$('missions').addEventListener('click', ev => { const b = ev.target.closest('[data-id]'); if (b) { openMission(b.dataset.id); showView('mission', false); } });
$('missionSearch').addEventListener('input', ev => { filterText = ev.target.value; renderMissionList(); });

const RANKS = [[0, 'Intern'], [600, 'Script Writer'], [1500, 'Automation Engineer'], [2600, 'NetDevOps Engineer'], [3800, 'Platform Lead'], [5000, 'Automation Architect']];
const totalXp = () => Object.keys(state.solved).filter(id => byId[id]).length * 100;
function updateStats() {
  const n = missions.filter(m => state.solved[m.id]).length;
  $('solved').textContent = `${n}/${missions.length}`;
  const xp = totalXp();
  $('xp').textContent = xp;
  $('rank').textContent = RANKS.filter(r => xp >= r[0]).pop()[1];
  $('btnTimer').textContent = 'Speed tracker: ' + (state.timer ? 'on' : 'off');
  $('clockStat').hidden = !state.timer;
  state.recall = syncSolvedToSchedule(state.recall, state.solved, Date.now());
  const due = dueCards(state.recall, state.solved, missions, CHAPTERS, Date.now(), 'all').length;
  if ($('btnRecall')) $('btnRecall').textContent = due ? `Spaced recall (${due} due)` : 'Spaced recall';
}
function renderProgress() {
  const r = computeReadiness({ domains: DOMAINS, chapters: CHAPTERS, missions, questions: QUESTIONS, state, now: Date.now() });
  const rows = r.domains.map(d => {
    const parts = [`${d.solved}/${d.total} missions`];
    if (d.quizBest != null) parts.push(`quiz best ${d.quizBest}%`);
    if (d.dueCount) parts.push(`${d.dueCount} recall due`);
    return `<div class="dom-row"><span><b>${esc(d.id)} ${esc(d.name)}</b> <span class="muted">· ${d.weight}% of the exam</span></span><span class="muted">${esc(parts.join(' · '))}</span><div class="bar"><i style="width:${d.total ? Math.round(d.solved / d.total * 100) : 0}%"></i></div></div>`;
  }).join('');
  const weakHtml = r.missedTopics.length
    ? `<div class="box"><div class="label-row"><span class="label">Weak exam sub-topics</span><span class="count">${r.missedCount} missed</span></div>
        <p class="muted" style="margin:0 0 8px">Open the Topic guide for the theory or jump straight to a mission practising that sub-topic:</p>
        ${r.missedTopics.slice(0, 5).map(mt => `<div class="weak-item"><div><b>Sub-topic ${esc(mt.topic)}</b> <span class="muted">· ${mt.count} missed question${mt.count === 1 ? '' : 's'}</span></div>
          <div class="weak-actions"><button class="btn sm" type="button" data-study-topic="${esc(mt.topic)}">Study in Topic guide</button>${mt.missions.slice(0, 2).map(ms => `<button class="btn sm" type="button" data-open-mission="${esc(ms.id)}" title="${esc(ms.title)}">${esc(ms.ticketId)}: ${esc(ms.title)}</button>`).join('')}</div></div>`).join('')}
        <div class="actions"><button class="btn sm primary" type="button" id="progMissedQuiz">Review ${r.missedCount} missed question${r.missedCount === 1 ? '' : 's'}</button></div></div>`
    : '';
  const syncUser = autoSyncClient && autoSyncClient.getUser();
  const syncSummary = syncUser
    ? `Cloud sync active as <b>${esc(syncUser.email || 'signed-in user')}</b> (shared session across all workspaces).`
    : 'Progress, answers and files are saved in this browser. Export a JSON backup anytime or sign in to sync across devices.';
  $('progress').innerHTML = `<div class="big">${r.solved}<small> / ${r.total} missions</small></div>
    <p class="muted">${totalXp()} XP · rank ${esc($('rank').textContent)} · ${r.diagnosed}/${r.total} concept checks verified.</p>
    <div class="box">
      <div class="label-row"><span class="label">Spaced recall</span><span class="count">${r.dueCount} due</span></div>
      <p class="muted" style="margin:0 0 8px">Solved mission concept checks rotate on a 1d → 3d → 7d → 14d → 30d review schedule.</p>
      <button class="btn sm" type="button" id="progRecall">${r.dueCount ? `Review ${r.dueCount} due card${r.dueCount === 1 ? '' : 's'}` : 'Open spaced recall'}</button>
    </div>
    ${weakHtml}
    <span class="label">By exam domain (200-901 CCNAAUTO v1.1)</span>${rows}
    <div class="box" style="margin-top:12px">
      <div class="label-row"><span class="label">Backup &amp; cloud sync</span><span class="count">${syncUser ? 'Cloud active' : 'Local'}</span></div>
      <p class="muted" style="margin:0 0 8px">${syncSummary}</p>
      <button class="btn sm" type="button" data-open-backup-sync>Open Backup &amp; cloud sync…</button>
    </div>
    <div class="actions"><button class="btn primary" type="button" id="progQuiz">Test knowledge</button><button class="btn" type="button" id="progSandbox">Practice sandbox</button></div>`;
  $('progQuiz').addEventListener('click', () => openQuiz());
  $('progRecall').addEventListener('click', () => openRecall());
  $('progSandbox').addEventListener('click', () => openSandbox());
  const syncBtn = $('progress').querySelector('[data-open-backup-sync]');
  if (syncBtn) syncBtn.addEventListener('click', openBackupSyncDialog);
  if ($('progMissedQuiz')) $('progMissedQuiz').addEventListener('click', () => openQuiz('missed'));
  $('progress').querySelectorAll('[data-open-mission]').forEach(b => b.addEventListener('click', () => { openMission(b.dataset.openMission); showView('mission', false); }));
  $('progress').querySelectorAll('[data-study-topic]').forEach(b => b.addEventListener('click', () => {
    if (window.TopicGuide && window.TopicGuide.open) window.TopicGuide.open({ query: b.dataset.studyTopic });
  }));
}

// ---------- sandbox & missions ----------
function openSandbox(presetId, extraFile) {
  closeMenus();
  if (activeTarget()) { flushEditor(); storeWork(); }
  const preset = SANDBOX_PRESETS.find(p => p.id === (presetId || state.sandbox.preset)) || SANDBOX_PRESETS[0];
  sandboxPreset = preset;
  state.sandbox.preset = preset.id;
  save();
  clearInterval(clock.timer);
  clock = { id: null, start: 0, timer: null };
  if ($('clockStat')) $('clock').textContent = '0:00';
  loadWork(preset, state.sandbox.work, preset.id);
  if (extraFile && extraFile.name) {
    ws.files[extraFile.name] = extraFile.content;
    openFile = extraFile.name;
    storeWork();
  }
  hideAutoCoach();
  showTermView('console');
  $('brief').innerHTML = `
    <span class="eyebrow">Free-Play Sandbox · Python, curl &amp; Git</span>
    <h1>${esc(preset.name)}</h1>
    <div class="sandbox-banner">
      <span class="label">Open lab environment</span>
      <p style="margin:0 0 8px">${rich(preset.summary)}</p>
      <p class="muted" style="margin:0">Experiment freely with <code>requests</code>, <code>curl</code>, pipes/<code>grep</code>, PyYAML, unittest, and Git. Nothing here changes mission XP or checks.</p>
    </div>
    <div class="box">
      <span class="label">Sandbox preset</span>
      <select id="sbPresetSel" aria-label="Choose sandbox preset" style="width:100%;margin-bottom:10px">${SANDBOX_PRESETS.map(p => `<option value="${esc(p.id)}"${p.id === preset.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
      <span class="label">Quick actions · run in terminal</span>
      <div class="prep-row">${preset.starters.map(s => `<button class="btn sm" type="button" data-sb-cmd="${esc(s.cmd)}">${esc(s.label)}</button>`).join('')}</div>
      ${preset.env && preset.env.length ? `<p class="muted" style="margin:10px 0 4px">Exported lab credentials (<code>env</code>):</p><div class="envlist">${preset.env.map(k => `<code>${esc(k)}</code>`).join('')}</div>` : ''}
    </div>
    <div class="box">
      <span class="label">Live API Inspector</span>
      <p class="muted" style="margin:0">Switch the terminal header tab to <b>API traffic</b> anytime to inspect every HTTP request header, URL, status code, and JSON response returned by the mock Cisco APIs.</p>
    </div>`;
  $('sbPresetSel').addEventListener('change', () => openSandbox($('sbPresetSel').value));
  syncActionBar();
  showView('mission', false);
  refreshFiles();
  setPrompt();
  out.textContent = '';
  print(`Sandbox · ${preset.name}`, 'cmd');
  print(`Files in ~/lab: ${Object.keys(ws.files).length}. Click a quick action or type help / curl / python commands below.`, 'note');
  updateStats();
  $('brief').scrollTop = 0;
  $('viewMission').scrollTop = 0;
}
$('brief').addEventListener('click', ev => {
  const b = ev.target.closest('[data-sb-cmd]');
  if (!b || !sandboxPreset) return;
  runCommand(b.dataset.sbCmd);
});
function exitSandbox() {
  if (sandboxPreset) { flushEditor(); storeWork(); }
  sandboxPreset = null;
  openMission(state.current && byId[state.current] ? state.current : missions[0].id);
}
$('btnSandbox').addEventListener('click', () => openSandbox());
$('exitSandboxBtn').addEventListener('click', exitSandbox);

function openMission(id) {
  const m = byId[id] || missions[0];
  if (activeTarget()) { flushEditor(); storeWork(); }
  sandboxPreset = null;
  current = m;
  state.current = m.id; save();
  loadWork(m, state.work, m.id);
  hideAutoCoach();
  renderBrief(m);
  syncActionBar();
  refreshFiles();
  setPrompt();
  out.textContent = '';
  print(`${m.ticket.id} · ${m.title}`, 'cmd');
  const repo = m.git && m.git !== 'empty' ? Object.keys(git.repos).filter(Boolean) : [];
  print(`Files in ~/lab: ${Object.keys(ws.files).length}${repo.length ? ` (Git repositories: ${repo.join(', ')})` : ''}. Type help for the commands this terminal supports.`, 'note');
  if (m.kind === 'interpret') print('This mission is about reading: open the files in the editor and answer the questions in the mission panel.', 'note');
  updateStats();
  startClock(m);
  $('brief').scrollTop = 0;
  $('viewMission').scrollTop = 0;
}
async function checkMission(m) {
  if (busy) return;
  if (state.requireDiagnose && state.diagnosed[m.id] !== 'right') {
    const diag = $('diagnose');
    if (diag) {
      diag.classList.add('need-diag');
      diag.scrollIntoView({ block: 'nearest' });
    }
    $('checks').innerHTML = '<li class="fail">✗ Answer the Concept check first<small>Learning mode is on: answer the concept check above before checking your work (or turn it off in Settings).</small></li>';
    showView('mission', false);
    return;
  }
  flushEditor();
  storeWork();
  const list = $('checks');
  list.innerHTML = '<li class="muted">Checking…</li>';
  const results = [];
  if (m.questions) {
    const a = state.answers[m.id] || {};
    const right = m.questions.filter((_, i) => a[i] === 'right').length;
    results.push({ ok: right === m.questions.length, label: 'Every question answered correctly', detail: `${right} of ${m.questions.length} correct so far` });
  }
  if (m.check) {
    if (!py) { setStatus('Waiting for Python to start…'); await whenReady(); }
    busy = true;
    $('checkBtn').disabled = true;
    try {
      const res = await call('check', { files: ws.files, env: ws.env, scenario: m.scenario || {}, git: snapshot(git), cwd: '' }, { checkId: m.check }, CHECK_LIMIT_MS);
      results.push(...res.checks);
    } catch (e) {
      results.push({ ok: false, label: 'The check could not finish', detail: e.message === 'TIMEOUT' ? 'Your script ran for too long while being checked (an endless loop or a retry without a limit?).' : e.message });
    } finally { busy = false; $('checkBtn').disabled = false; }
  }
  list.innerHTML = results.map(r => `<li class="${r.ok ? 'pass' : 'fail'}">${r.ok ? '✓' : '✗'} ${esc(r.label)}${!r.ok && r.detail ? `<small>${esc(r.detail)}</small>` : ''}</li>`).join('');
  if (results.length && results.every(r => r.ok)) {
    const first = !state.solved[m.id];
    state.solved[m.id] = true;
    state.recall = syncSolvedToSchedule(state.recall, state.solved, Date.now());
    const took = stopClock(m);
    if (window.LSARecordAttempt) window.LSARecordAttempt.record('automation', m.id, { passed: true, ms: took });
    save(); updateStats();
    showDebrief(m, took);
    updateNext();
    if (first) print(`Mission solved: ${m.title} (+100 XP)`, 'cmd');
    $('debrief').scrollIntoView({ block: 'nearest' });
  } else {
    const failText = results.filter(r => !r.ok).map(r => `${r.label} ${r.detail || ''}`).join('\n');
    const tip = diagnoseAutomationError(failText, { requests: parsedRequests() });
    if (tip) showAutoCoach(tip);
    list.scrollIntoView({ block: 'nearest' });
  }
}
$('checkBtn').addEventListener('click', () => { if (!sandboxPreset && current) checkMission(current); });
$('nextBtn').addEventListener('click', () => { const n = nextMission(); if (n) openMission(n.id); });
$('resetBtn').addEventListener('click', () => {
  if (sandboxPreset) {
    openDialog('Reset sandbox', `<p>Restore the starter files and mock APIs for <b>${esc(sandboxPreset.name)}</b>?</p>`,
      '<button class="btn" type="button" data-close>Cancel</button><button class="btn danger" type="button" id="resetOk">Reset sandbox</button>');
    $('resetOk').addEventListener('click', () => { delete state.sandbox.work[sandboxPreset.id]; save(); closeDialog(); openSandbox(sandboxPreset.id); });
    return;
  }
  if (!current) return;
  openDialog('Reset mission', `<p>Restore the starting files${current.git ? ', Git repositories' : ''} and lab APIs for <b>${esc(current.title)}</b>? Your edits to this mission\'s files will be lost. Solved status and answers stay.</p>`,
    '<button class="btn" type="button" data-close>Cancel</button><button class="btn danger" type="button" id="resetOk">Reset mission</button>');
  $('resetOk').addEventListener('click', () => { delete state.work[current.id]; save(); closeDialog(); openMission(current.id); });
});

// ---------- speed tracker ----------
let clock = { id: null, start: 0, timer: null };
function startClock(m) {
  clearInterval(clock.timer);
  clock = { id: m.id, start: Date.now(), timer: null };
  if (!state.timer) return;
  const tick = () => { const s = Math.round((Date.now() - clock.start) / 1000); $('clock').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  tick(); clock.timer = setInterval(tick, 1000);
}
function stopClock(m) {
  if (!state.timer || clock.id !== m.id) return null;
  clearInterval(clock.timer);
  const took = Date.now() - clock.start;
  const best = state.times[m.id];
  state.times[m.id] = best == null ? took : Math.min(best, took);
  return took;
}
$('btnTimer').addEventListener('click', () => { state.timer = !state.timer; save(); updateStats(); if (current) startClock(current); closeMenus(); });
$('btnShowProgress').addEventListener('click', () => { closeMenus(); showView('progress', true); });

// ---------- menus and dialog ----------
const closeMenus = () => document.querySelectorAll('details.top-menu[open]').forEach(d => { d.open = false; });
document.addEventListener('click', ev => { document.querySelectorAll('details.top-menu[open]').forEach(d => { if (!d.contains(ev.target)) d.open = false; }); });
document.addEventListener('keydown', ev => { if (ev.key !== 'Escape') return; const open = document.querySelector('details.top-menu[open]'); if (open) { open.open = false; open.querySelector('summary').focus(); } });
document.querySelectorAll('details.top-menu').forEach(d => d.addEventListener('toggle', () => { if (d.open) document.querySelectorAll('details.top-menu[open]').forEach(o => { if (o !== d) o.open = false; }); }));
let dialogReturn = null;
function openDialog(title, body, foot) {
  const active = document.activeElement;
  const menu = active && active.closest && active.closest('details.top-menu');
  dialogReturn = menu ? (menu.querySelector('summary') || active) : active;
  closeMenus();
  $('dlgTitle').textContent = title;
  $('dlgBody').innerHTML = body;
  $('dlgFoot').innerHTML = foot || '<button class="btn primary" type="button" data-close>Done</button>';
  if (!$('dlg').open) $('dlg').showModal();
}
function closeDialog() { if ($('dlg').open) $('dlg').close(); }
$('dlg').addEventListener('close', () => { stopQuizTimer(); if (dialogReturn && dialogReturn.focus) dialogReturn.focus(); });
$('dlg').addEventListener('click', ev => { if (ev.target === $('dlg') || ev.target.closest('[data-close]')) closeDialog(); });
$('dlgClose').addEventListener('click', closeDialog);

// Themes: the same list and saved choice as the other workspaces.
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
// Each workspace keeps its own theme; the Linux workspace uses 'lsa-theme'.
const THEME_KEY = 'lsa-theme-automation';
const currentTheme = () => { try { return localStorage.getItem(THEME_KEY) || ''; } catch (_) { return ''; } };
function applyTheme(id) {
  if (id) document.documentElement.setAttribute('data-theme', id); else document.documentElement.removeAttribute('data-theme');
  try { localStorage.setItem(THEME_KEY, id); } catch (_) { /* storage may be unavailable */ }
}
$('btnSettings').addEventListener('click', () => {
  const cur = currentTheme();
  openDialog('Settings', `<p><b>Theme</b> <span class="muted">· this workspace only</span></p>
    <div class="tm-grid" role="radiogroup" aria-label="Theme">${THEMES.map(t => `<button class="tm-row${t.id === cur ? ' sel' : ''}" type="button" role="radio" aria-checked="${t.id === cur}" data-th="${esc(t.id)}"><span class="tm-sw" style="background:${t.bg}"><i style="background:${t.dot}"></i></span>${esc(t.name)}</button>`).join('')}</div>
    <p><b>Learning mode</b></p><label class="choice"><input type="checkbox" id="setRequireDiagnose" ${state.requireDiagnose ? 'checked' : ''}> Require answering Concept check first before checking your work</label>
    <p><b>Speed tracker</b></p><label class="choice"><input type="checkbox" id="setTimer" ${state.timer ? 'checked' : ''}> Time each mission and keep my best solve times</label>
    <p class="muted">Settings, progress and your files are saved in this browser only.</p>`);
});
$('dlgBody').addEventListener('click', ev => {
  const row = ev.target.closest('[data-th]'); if (!row) return;
  applyTheme(row.dataset.th);
  document.querySelectorAll('#dlgBody .tm-row').forEach(r => { const on = r === row; r.classList.toggle('sel', on); r.setAttribute('aria-checked', String(on)); });
});
$('dlgBody').addEventListener('change', ev => {
  if (ev.target.id === 'setRequireDiagnose') {
    state.requireDiagnose = ev.target.checked;
    save();
    if (current) updateDiagBadge(current);
    return;
  }
  if (ev.target.id === 'setTimer') { state.timer = ev.target.checked; save(); updateStats(); if (current) startClock(current); }
});
window.addEventListener('storage', ev => { if (ev.key === THEME_KEY) applyTheme(ev.newValue || ''); });

function renderRefPatterns(query, catFilter) {
  const q = (query || '').trim().toLowerCase();
  const list = (AUTOMATION_PATTERNS || []).filter(p => {
    if (catFilter && catFilter !== 'all' && p.category !== catFilter) return false;
    if (!q) return true;
    return [p.title, p.category, p.kind, p.code, p.note].join(' ').toLowerCase().includes(q);
  });
  if (!list.length) return '<p class="muted">No automation patterns match that filter.</p>';
  return list.map(p => `<div class="ref-card">
    <div class="ref-card-head">
      <span><span class="ref-card-meta">${esc(p.category)} · ${esc(p.kind)}</span><br><b>${esc(p.title)}</b></span>
      ${p.kind === 'python'
        ? `<button class="btn sm" type="button" data-try-pattern="${esc(p.id)}">Try in sandbox</button>`
        : `<button class="btn sm" type="button" data-stage-cmd="${esc(p.code)}">Stage in terminal</button>`}
    </div>
    <pre class="example">${esc(p.code)}</pre>
    <p class="ref-card-note">${esc(p.note)}</p>
  </div>`).join('');
}

$('btnConsoleRef').addEventListener('click', () => {
  const cats = [...new Set((AUTOMATION_PATTERNS || []).map(p => p.category))];
  openDialog('Lab reference', `
  <p><b>Automation pattern cheatsheet</b> <span class="muted">· filter and test in sandbox or terminal</span></p>
  <div class="ref-filter">
    <input id="refFilterInput" type="search" placeholder="Filter patterns (e.g. Link, 429, RESTCONF, HMAC)…" aria-label="Filter automation patterns">
    <select id="refCatFilter" aria-label="Filter patterns by category">
      <option value="all" selected>All categories</option>
      ${cats.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}
    </select>
  </div>
  <div class="ref-cards" id="refPatternsList">${renderRefPatterns('', 'all')}</div>
  <p><b>Terminal</b></p><pre class="ref">${esc(HELP)}</pre>
  <p><b>Python</b> · ${esc(py ? `Python ${py.version} (Pyodide) with ${py.libraries.join(', ')}` : 'Python (Pyodide) with requests, urllib3 and PyYAML')} and the standard library (json, xml.etree, ipaddress, csv, hmac, unittest, …). <code>time.sleep()</code> advances the lab clock instantly; <code>input()</code> is not available.</p>
  <p><b>Lab APIs</b> (answered inside your browser)</p>
  <ul>
    <li><code>https://api.meraki.com/api/v1</code> · Meraki Dashboard: organizations, networks, devices, device statuses, clients, appliance VLANs, device updates. Bearer key.</li>
    <li><code>https://catalyst.halcyon-freight.example</code> · Catalyst Center: <code>/dna/system/api/v1/auth/token</code> (Basic), <code>/dna/intent/api/v1/network-device</code>, <code>/network-device/sync</code> and <code>/task/{id}</code> (X-Auth-Token).</li>
    <li><code>https://edge-rtr1.halcyon-freight.example/restconf/data</code> · IOS XE RESTCONF: <code>ietf-interfaces:interfaces</code> and <code>Cisco-IOS-XE-native:native/hostname</code>. Basic auth.</li>
    <li><code>https://webexapis.com/v1</code> · Webex: rooms, messages, memberships, people/me, webhooks. Bearer token.</li>
    <li><code>https://api.halcyon-freight.example/api/v2</code> · Halcyon inventory: sites, exports, jobs, graphql, rpc (X-API-Key), oauth/token &amp; oauth/deployments (OAuth 2.0 client credentials).</li>
  </ul>
  <p><b>Git</b> · a simulator with the messages of Git 2.43 and real object ids; this lab is configured with <code>init.defaultBranch=main</code> and <code>pull.rebase=false</code>. Newer Git releases word a few hints differently.</p>
  <p><b>Keyboard</b></p>
  <div class="keys"><kbd>Ctrl/⌘ + Enter</kbd><span>Run the file in the editor</span><kbd>Tab</kbd> <span>Indent in the editor (Shift+Tab to outdent). Press Esc, then Tab, to leave the editor.</span><kbd>↑ ↓</kbd><span>Command history in the terminal</span><kbd>Tab</kbd><span>Complete commands and file names in the terminal</span></div>`);

  const bindRefActions = root => {
    root.querySelectorAll('[data-stage-cmd]').forEach(btn => {
      btn.addEventListener('click', () => {
        $('cmd').value = btn.dataset.stageCmd;
        closeDialog();
        showTermView('console');
        $('cmd').focus();
      });
    });
    root.querySelectorAll('[data-try-pattern]').forEach(btn => {
      btn.addEventListener('click', () => {
        const pat = AUTOMATION_PATTERNS.find(x => x.id === btn.dataset.tryPattern);
        if (!pat) return;
        const needImports = !/^(?:import|from) /m.test(pat.code) ? 'import os\nimport time\nimport requests\n\n' : '';
        closeDialog();
        openSandbox('blank-lab', { name: `pattern_${pat.id.replace(/[^a-z0-9_-]/gi, '_')}.py`, content: `# Pattern: ${pat.title}\n${needImports}${pat.code}\n` });
        code.focus();
      });
    });
  };
  bindRefActions($('dlgBody'));
  const refreshRef = () => {
    const box = $('refPatternsList');
    if (!box) return;
    box.innerHTML = renderRefPatterns($('refFilterInput').value, $('refCatFilter').value);
    bindRefActions(box);
  };
  if ($('refFilterInput')) $('refFilterInput').addEventListener('input', refreshRef);
  if ($('refCatFilter')) $('refCatFilter').addEventListener('change', refreshRef);
});

$('btnAbout').addEventListener('click', () => openDialog('About Automation Sysadmin', `
  <p>Practice for the <b>CCNA Automation (200-901 CCNAAUTO v1.1)</b> exam, formerly Cisco DevNet Associate: ${missions.length} missions across the six exam domains, plus spaced recall and an exam practice quiz. It is an independent trainer, not affiliated with Cisco.</p>
  <p><b>What runs for real:</b> Python ${esc(py ? py.version : '3.14')} compiled to WebAssembly (Pyodide), with the unmodified <code>requests</code>, <code>urllib3</code>, <code>PyYAML</code> and <code>Jinja2</code> libraries and the standard library. Your code, its tests and its errors are real Python.</p>
  <p><b>What is simulated:</b> the APIs. Requests to the lab hostnames are answered by mock servers inside this page, following each platform's public documentation for URLs, authentication, status codes, headers, paging and JSON shapes; the wording of error messages is the trainer's own. Git is a simulator that prints Git 2.43's messages. Nothing is sent to Cisco or anywhere else.</p>
  <p><b>What a browser cannot do:</b> open SSH or raw sockets (so no NETCONF sessions, Netmiko or pyATS against devices), run Ansible, Terraform or Docker, or call real Cisco APIs directly (browsers block most cross-site API calls). Those topics are taught by reading and predicting real files, which is also how the exam tests them.</p>
  <p><b>Practise on real gear next:</b></p>
  <ul>
    <li><a href="https://developer.cisco.com/site/sandbox/" target="_blank" rel="noopener">Cisco DevNet Sandbox</a>: free always-on and reservable labs (Catalyst Center, Meraki, IOS XE and more). Cisco has been rebuilding the service in 2026, so check the catalogue for what is available.</li>
    <li><a href="https://developer.cisco.com/docs/modeling-labs/cml-free/" target="_blank" rel="noopener">Cisco Modeling Labs Free</a>: run IOS XE and other images on your own computer, with real NETCONF and RESTCONF.</li>
    <li>API documentation: <a href="https://developer.cisco.com/meraki/api-v1/" target="_blank" rel="noopener">Meraki Dashboard API</a>, <a href="https://developer.cisco.com/docs/catalyst-center/" target="_blank" rel="noopener">Catalyst Center</a>, <a href="https://developer.webex.com/docs/api/getting-started" target="_blank" rel="noopener">Webex</a>, <a href="https://www.rfc-editor.org/rfc/rfc8040" target="_blank" rel="noopener">RFC 8040 RESTCONF</a>.</li>
    <li><a href="https://learningcontent.cisco.com/documents/marketing/exam-topics/200-901-CCNAAUTO_v.1.1.pdf" target="_blank" rel="noopener">The official 200-901 exam topics (PDF)</a>.</li>
  </ul>
  <p class="muted">Pyodide is licensed under MPL-2.0; requests (Apache-2.0), urllib3, PyYAML and charset-normalizer (MIT), idna, Jinja2 and MarkupSafe (BSD-3-Clause), and certifi (MPL-2.0) are used unmodified.</p>`));

$('btnResetProgress').addEventListener('click', () => {
  openDialog('Reset progress', '<p>This erases solved missions, answers, best times, quiz scores and your saved files for every mission. It cannot be undone.</p>',
    '<button class="btn" type="button" data-close>Cancel</button><button class="btn danger" type="button" id="resetAllOk">Reset progress</button>');
  $('resetAllOk').addEventListener('click', () => {
    Object.assign(state, { solved: {}, answers: {}, diagnosed: {}, times: {}, work: {}, sandbox: { preset: null, work: {} }, quiz: { best: {}, last: null, missed: [], history: [] }, recall: defaultSchedule() });
    save(); closeDialog(); sandboxPreset = null; openMission(missions[0].id); renderMissionList();
  });
});

// ---------- spaced recall ----------
function openRecall(domainFilter = 'all') {
  closeMenus();
  const list = dueCards(state.recall, state.solved, missions, CHAPTERS, Date.now(), domainFilter);
  if (!list.length) {
    openDialog('Spaced recall', `
      <p>No solved-mission concept checks are due for spaced review right now.</p>
      <p class="muted">As you solve missions, their Concept check cards enter a 1d → 3d → 7d → 14d → 30d review queue automatically.</p>
      <div class="actions"><button class="btn primary" type="button" id="rcOpenQuiz">Open Exam practice quiz</button></div>`);
    if ($('rcOpenQuiz')) $('rcOpenQuiz').addEventListener('click', () => openQuiz());
    return;
  }
  const card = list[0];
  const entry = (state.recall && state.recall.cards && state.recall.cards[card.id]) || { stage: 0, lapses: 0 };
  const stageText = entry.stage ? `Stage ${entry.stage} · ${stageIntervalDays(entry.stage)}d interval` : 'New review';
  const dom = DOMAINS.find(d => d.id === card.domain);
  openDialog('Spaced recall', `
    <div class="recall-meta">
      <span>${esc(card.ticketId)} · Domain ${esc(card.domain)}${dom ? ` ${esc(dom.name)}` : ''} · ${esc(stageText)}${entry.lapses ? ` · Lapses: ${entry.lapses}` : ''}</span>
      <span>${list.length} due</span>
    </div>
    <p><b>${esc(card.title)}</b></p>
    <p>${rich(card.q)}</p>
    <div id="recallOpts">${order(card.id + ':' + (entry.lastReviewedAt || 0), card.options.length).map(i => `<button class="opt" type="button" data-recall-opt="${i}">${rich(card.options[i])}</button>`).join('')}</div>
    <div class="why" id="recallWhy" hidden></div>
    <div class="actions" id="recallNextWrap" hidden>
      <button class="btn primary" type="button" id="recallNextBtn">Next due card →</button>
      <button class="btn" type="button" id="recallOpenMission">Open mission</button>
    </div>`);
  let locked = false;
  $('recallOpts').addEventListener('click', ev => {
    const b = ev.target.closest('[data-recall-opt]');
    if (!b || locked) return;
    locked = true;
    const pick = Number(b.dataset.recallOpt);
    const ok = pick === card.answer;
    $('recallOpts').querySelectorAll('.opt').forEach(o => {
      const i = Number(o.dataset.recallOpt);
      o.classList.toggle('right', i === card.answer);
      o.classList.toggle('wrong', i === pick && !ok);
      o.disabled = true;
    });
    state.recall = recordReview(state.recall, card.id, ok, Date.now());
    save();
    updateStats();
    const updated = state.recall.cards[card.id];
    const nextDays = ok ? stageIntervalDays(updated.stage) : 1;
    $('recallWhy').hidden = false;
    $('recallWhy').innerHTML = `${ok ? '<b>Correct.</b> ' : '<b>Missed — interval reset to 1 day.</b> '}${rich(card.because)} <span class="muted">(Next review in ${nextDays} day${nextDays === 1 ? '' : 's'}.)</span>`;
    $('recallNextWrap').hidden = false;
    $('recallNextBtn').focus();
  });
  $('recallNextBtn').addEventListener('click', () => openRecall(domainFilter));
  $('recallOpenMission').addEventListener('click', () => { closeDialog(); openMission(card.missionId); showView('mission', false); });
}
if ($('btnRecall')) $('btnRecall').addEventListener('click', () => openRecall('all'));

// ---------- exam practice & timed mock exam ----------
let quiz = null;
let quizTimer = null;
function stopQuizTimer() {
  if (quizTimer) { clearInterval(quizTimer); quizTimer = null; }
}
function fmtExamDur(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60), r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function buildDeck(domain, n) {
  if (domain === 'missed') {
    const missedSet = new Set(state.quiz.missed || []);
    const missedQs = QUESTIONS.filter(q => missedSet.has(q.id));
    return shuffle(missedQs).slice(0, n);
  }
  if (domain !== 'all') return shuffle(QUESTIONS.filter(q => q.d === domain)).slice(0, n);
  // Weighted by the blueprint: largest remainders of weight × n.
  const raw = DOMAINS.map(d => ({ d: d.id, x: d.weight / 100 * n }));
  raw.forEach(r => { r.k = Math.floor(r.x); });
  let left = n - raw.reduce((s, r) => s + r.k, 0);
  for (const r of [...raw].sort((a, b) => (b.x - b.k) - (a.x - a.k) || Math.random() - 0.5)) { if (left-- > 0) r.k++; }
  return shuffle(raw.flatMap(r => shuffle(QUESTIONS.filter(q => q.d === r.d)).slice(0, r.k)));
}
function startQuizSession(domain, count, mode) {
  stopQuizTimer();
  const deck = buildDeck(domain, count);
  if (!deck.length) return;
  const remainingSec = mode === 'exam' ? Math.min(7200, Math.max(300, deck.length * 80)) : null;
  quiz = {
    mode: mode === 'exam' ? 'exam' : 'practice',
    domain,
    deck,
    i: 0,
    score: 0,
    answered: false,
    answers: {},
    flagged: new Set(),
    perDomain: {},
    missedHere: [],
    startedAt: Date.now(),
    remainingSec,
    elapsedSec: 0,
    submitted: false,
    reviewFilter: 'all'
  };
  if (quiz.mode === 'exam') {
    quizTimer = setInterval(() => {
      if (!quiz || quiz.mode !== 'exam' || quiz.submitted) { stopQuizTimer(); return; }
      quiz.remainingSec = Math.max(0, quiz.remainingSec - 1);
      const tEl = $('qzTimer');
      if (tEl) {
        tEl.textContent = fmtExamDur(quiz.remainingSec);
        tEl.classList.toggle('warn', quiz.remainingSec <= 120);
      }
      if (quiz.remainingSec <= 0) submitExam();
    }, 1000);
  }
  renderQuiz();
}
function submitExam() {
  if (!quiz || quiz.submitted) return;
  stopQuizTimer();
  quiz.submitted = true;
  quiz.elapsedSec = Math.max(1, Math.round((Date.now() - quiz.startedAt) / 1000));
  quiz.score = 0;
  quiz.perDomain = {};
  quiz.missedHere = [];
  const missedSet = new Set(state.quiz.missed || []);
  for (const q of quiz.deck) {
    const pick = quiz.answers[q.id];
    const isAnswered = Number.isInteger(pick);
    const ok = isAnswered && pick === q.answer;
    const r = quiz.perDomain[q.d] || (quiz.perDomain[q.d] = { right: 0, total: 0 });
    r.total++;
    if (ok) {
      r.right++;
      quiz.score++;
      missedSet.delete(q.id);
    } else {
      missedSet.add(q.id);
      quiz.missedHere.push(q);
    }
  }
  state.quiz.missed = [...missedSet];
  quiz.reviewFilter = quiz.missedHere.length ? 'missed' : 'all';
  quiz.i = quiz.deck.length;
  renderQuiz();
}
function openQuiz(presetDomain, presetMode) {
  closeMenus();
  stopQuizTimer();
  const counts = Object.fromEntries(DOMAINS.map(d => [d.id, QUESTIONS.filter(q => q.d === d.id).length]));
  const missedList = state.quiz.missed || [];
  const initDom = presetDomain === 'missed' && missedList.length ? 'missed' : (presetDomain || 'all');
  let selectedMode = presetMode === 'exam' ? 'exam' : 'practice';
  const hist = Array.isArray(state.quiz.history) ? state.quiz.history : [];
  openDialog('Test knowledge · Automation Sysadmin (200-901)', `
    <p>Exam-style questions on all six 200-901 domains (${QUESTIONS.length} in the bank). Practise with instant explanations or run a timed mock exam.</p>
    <div class="quiz-mode-row" role="radiogroup" aria-label="Quiz session mode">
      <button type="button" class="quiz-mode-btn" id="qzModePractice" data-qz-mode="practice" aria-pressed="${selectedMode === 'practice'}">
        <strong>Practice mode</strong>
        <span>Instant explanation after every question</span>
      </button>
      <button type="button" class="quiz-mode-btn" id="qzModeExam" data-qz-mode="exam" aria-pressed="${selectedMode === 'exam'}">
        <strong>Timed mock exam</strong>
        <span>Countdown timer, flag-for-review, report on submit</span>
      </button>
    </div>
    <div class="quiz-bar">
      <label for="qzDomain" class="sr-only">Domain</label>
      <select id="qzDomain"><option value="all"${initDom === 'all' ? ' selected' : ''}>All domains, weighted like the exam</option>${missedList.length ? `<option value="missed"${initDom === 'missed' ? ' selected' : ''}>Missed questions review (${missedList.length})</option>` : ''}${DOMAINS.map(d => `<option value="${d.id}"${initDom === d.id ? ' selected' : ''}>${d.id} ${esc(d.name)} (${counts[d.id]})</option>`).join('')}</select>
      <label for="qzCount" class="sr-only">Number of questions</label>
      <select id="qzCount"><option value="10">10 questions</option><option value="20">20 questions</option><option value="40">40 questions</option><option value="60">60 questions (80m mock)</option><option value="90">90 questions (120m mock)</option></select>
      <button class="btn primary" type="button" id="qzStart">Start</button>
    </div>
    <div id="qzArea">${Object.keys(state.quiz.best).length ? `<p class="muted">Best scores: ${DOMAINS.filter(d => state.quiz.best[d.id] != null).map(d => `${d.id} ${state.quiz.best[d.id]}%`).join(' · ')}</p>` : ''}${hist.length ? `<p class="muted">Recent sessions: ${hist.slice(0, 3).map(h => `${h.mode === 'exam' ? 'Mock' : 'Practice'} ${h.pct}% (${h.score}/${h.total})`).join(' · ')}</p>` : ''}</div>`);
  $('dlgBody').querySelectorAll('[data-qz-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      selectedMode = btn.dataset.qzMode === 'exam' ? 'exam' : 'practice';
      $('dlgBody').querySelectorAll('[data-qz-mode]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      if (selectedMode === 'exam' && Number($('qzCount').value) < 40 && $('qzDomain').value === 'all') $('qzCount').value = '40';
    });
  });
  $('qzStart').addEventListener('click', () => {
    startQuizSession($('qzDomain').value, Number($('qzCount').value), selectedMode);
  });
}
function renderQuiz() {
  const area = $('qzArea');
  if (!quiz || !area) return;
  if (quiz.i >= quiz.deck.length || quiz.submitted) {
    stopQuizTimer();
    const pct = Math.round(quiz.score / quiz.deck.length * 100);
    if (quiz.domain !== 'missed') {
      const doms = quiz.domain === 'all' ? Object.keys(quiz.perDomain) : [quiz.domain];
      for (const d of doms) {
        const r = quiz.domain === 'all' ? quiz.perDomain[d] : { right: quiz.score, total: quiz.deck.length };
        const p = Math.round(r.right / r.total * 100);
        if (quiz.domain !== 'all' || r.total >= 2) state.quiz.best[d] = Math.max(state.quiz.best[d] ?? 0, p);
      }
      state.quiz.last = { domain: quiz.domain, pct, mode: quiz.mode, at: Date.now() };
      if (!quiz._savedResult) {
        quiz._savedResult = true;
        state.quiz.history = [{ mode: quiz.mode, domain: quiz.domain, score: quiz.score, total: quiz.deck.length, pct, elapsedSec: quiz.elapsedSec || Math.max(1, Math.round((Date.now() - quiz.startedAt) / 1000)), at: Date.now() }, ...(state.quiz.history || [])].slice(0, 15);
      }
      save();
    }
    const stillMissed = (state.quiz.missed || []).length;
    const missedTopics = [...new Set(quiz.missedHere.map(q => q.t))].sort();
    const domRows = Object.entries(quiz.perDomain).sort().map(([d, r]) => {
      const dom = DOMAINS.find(x => x.id === d);
      const dpct = r.total ? Math.round(r.right / r.total * 100) : 0;
      return `<div class="dom-row"><span><b>${esc(d)} ${esc(dom ? dom.name : '')}</b></span><span class="muted">${r.right}/${r.total} (${dpct}%)</span><div class="bar"><i style="width:${dpct}%"></i></div></div>`;
    }).join('');
    const elapsed = quiz.elapsedSec || Math.max(1, Math.round((Date.now() - quiz.startedAt) / 1000));
    let reviewHtml = '';
    if (quiz.mode === 'exam') {
      const items = quiz.deck.map((q, idx) => ({ q, idx, pick: quiz.answers[q.id], ok: Number.isInteger(quiz.answers[q.id]) && quiz.answers[q.id] === q.answer }));
      const filtered = items.filter(it => quiz.reviewFilter === 'missed' ? !it.ok : quiz.reviewFilter === 'flagged' ? quiz.flagged.has(it.q.id) : true);
      reviewHtml = `
        <div class="actions" style="margin-top:12px">
          <button class="btn sm${quiz.reviewFilter === 'all' ? ' primary' : ''}" type="button" data-qz-rev="all">All (${items.length})</button>
          <button class="btn sm${quiz.reviewFilter === 'missed' ? ' primary' : ''}" type="button" data-qz-rev="missed">Missed (${items.filter(x => !x.ok).length})</button>
          <button class="btn sm${quiz.reviewFilter === 'flagged' ? ' primary' : ''}" type="button" data-qz-rev="flagged">Flagged (${quiz.flagged.size})</button>
        </div>
        <div id="qzReviewList">${filtered.length ? filtered.map(({ q, idx, pick, ok }) => {
          const pickedText = Number.isInteger(pick) ? q.options[pick] : 'Unanswered';
          return `<div class="quiz-rev-card ${ok ? 'is-good' : 'is-bad'}">
            <div class="quiz-meta"><span>${ok ? '✓ Correct' : '✗ Incorrect'} · Q${idx + 1} · Topic ${esc(q.t)}</span>${quiz.flagged.has(q.id) ? '<span>★ Flagged</span>' : ''}</div>
            <p><b>${rich(q.q)}</b></p>
            <p class="muted">Your answer: ${rich(pickedText)}</p>
            ${!ok ? `<p class="muted">Correct answer: ${rich(q.options[q.answer])}</p>` : ''}
            <p>${rich(q.because)}</p>
          </div>`;
        }).join('') : '<p class="muted">No questions match this filter.</p>'}</div>`;
    }
    area.innerHTML = `<div class="big">${pct}%<small> · ${quiz.score} of ${quiz.deck.length}${quiz.mode === 'exam' ? ` · ${fmtExamDur(elapsed)}` : ''}</small></div>
      ${domRows ? `<div style="margin:0 0 10px">${domRows}</div>` : ''}
      ${missedTopics.length ? `<div class="box"><span class="label">Weak topics from this round</span><div class="weak-actions">${missedTopics.slice(0, 5).map(t => `<button class="btn sm" type="button" data-qz-guide="${esc(t)}">Study ${esc(t)} in Topic guide</button>`).join('')}</div></div>` : ''}
      <p class="muted">${quiz.mode === 'exam' ? (pct >= 75 ? '✓ Strong mock exam score (75%+ target). ' : '✗ Review missed topics below, then re-test. ') : ''}Cisco does not publish a fixed pass mark; aim for consistently high scores across every domain, and use the missions for the hands-on topics.</p>
      <div class="actions"><button class="btn primary" type="button" id="qzAgain">${quiz.mode === 'exam' ? 'Another mock exam' : 'Another round'}</button>${stillMissed ? `<button class="btn" type="button" id="qzReviewMissed">Review missed (${stillMissed})</button>` : ''}</div>
      ${reviewHtml}`;
    $('qzAgain').addEventListener('click', () => startQuizSession(quiz.domain, quiz.deck.length, quiz.mode));
    if ($('qzReviewMissed')) {
      $('qzReviewMissed').addEventListener('click', () => startQuizSession('missed', Math.min(20, (state.quiz.missed || []).length || 20), 'practice'));
    }
    area.querySelectorAll('[data-qz-rev]').forEach(btn => btn.addEventListener('click', () => { quiz.reviewFilter = btn.dataset.qzRev; renderQuiz(); }));
    area.querySelectorAll('[data-qz-guide]').forEach(btn => btn.addEventListener('click', () => {
      closeDialog();
      if (window.TopicGuide && window.TopicGuide.open) window.TopicGuide.open({ query: btn.dataset.qzGuide });
    }));
    renderProgress();
    return;
  }

  const q = quiz.deck[quiz.i];
  const dom = DOMAINS.find(d => d.id === q.d);
  if (quiz.mode === 'exam') {
    const picked = Number.isInteger(quiz.answers[q.id]) ? quiz.answers[q.id] : null;
    const isFlagged = quiz.flagged.has(q.id);
    const answeredCount = Object.keys(quiz.answers).length;
    const navHtml = quiz.deck.map((item, idx) => {
      const cls = [
        idx === quiz.i ? 'is-current' : '',
        Number.isInteger(quiz.answers[item.id]) ? 'is-answered' : '',
        quiz.flagged.has(item.id) ? 'is-flagged' : ''
      ].filter(Boolean).join(' ');
      return `<button type="button" class="${cls}" data-qz-jump="${idx}" aria-label="Question ${idx + 1}${quiz.flagged.has(item.id) ? ' (flagged)' : ''}">${idx + 1}</button>`;
    }).join('');
    area.innerHTML = `<div class="quiz-meta">
        <span>Mock Exam · Question ${quiz.i + 1} of ${quiz.deck.length} (${answeredCount} answered)</span>
        <span>${esc(q.t)} · ${esc(dom.name)}</span>
        <span class="quiz-timer${quiz.remainingSec <= 120 ? ' warn' : ''}" id="qzTimer" aria-label="Time remaining">${fmtExamDur(quiz.remainingSec)}</span>
      </div>
      <p>${rich(q.q)}</p>
      <div id="qzOpts">${order(q.id + ':' + quiz.i + ':' + quiz.deck.length, q.options.length).map(i => `<button class="opt${picked === i ? ' sel' : ''}" type="button" data-opt="${i}" aria-pressed="${picked === i}">${rich(q.options[i])}</button>`).join('')}</div>
      <div class="actions">
        <button class="btn" type="button" id="qzPrev"${quiz.i === 0 ? ' disabled' : ''}>← Previous</button>
        <button class="btn" type="button" id="qzFlag">${isFlagged ? '★ Flagged' : '☆ Flag'}</button>
        ${quiz.i + 1 < quiz.deck.length
          ? '<button class="btn primary" type="button" id="qzNext">Next question →</button>'
          : '<button class="btn primary" type="button" id="qzSubmit">Submit exam</button>'}
        <button class="btn" type="button" id="qzSubmitTop">Finish &amp; score</button>
      </div>
      <div class="quiz-nav" id="qzNav" aria-label="Question navigator">${navHtml}</div>`;
    $('qzOpts').addEventListener('click', ev => {
      const b = ev.target.closest('[data-opt]');
      if (!b) return;
      quiz.answers[q.id] = Number(b.dataset.opt);
      renderQuiz();
    });
    $('qzPrev').addEventListener('click', () => { if (quiz.i > 0) { quiz.i--; renderQuiz(); } });
    $('qzFlag').addEventListener('click', () => { if (quiz.flagged.has(q.id)) quiz.flagged.delete(q.id); else quiz.flagged.add(q.id); renderQuiz(); });
    if ($('qzNext')) $('qzNext').addEventListener('click', () => { quiz.i++; renderQuiz(); });
    if ($('qzSubmit')) $('qzSubmit').addEventListener('click', submitExam);
    $('qzSubmitTop').addEventListener('click', submitExam);
    area.querySelectorAll('[data-qz-jump]').forEach(btn => btn.addEventListener('click', () => { quiz.i = Number(btn.dataset.qzJump); renderQuiz(); }));
    return;
  }

  quiz.answered = false;
  area.innerHTML = `<div class="quiz-meta"><span>Question ${quiz.i + 1} of ${quiz.deck.length}</span><span>${esc(q.t)} · ${esc(dom.name)}</span><span>Score ${quiz.score}</span></div>
    <p>${rich(q.q)}</p>
    <div id="qzOpts">${order(q.id + ':' + quiz.i + ':' + quiz.deck.length, q.options.length).map(i => `<button class="opt" type="button" data-opt="${i}">${rich(q.options[i])}</button>`).join('')}</div>
    <div class="why" id="qzWhy" hidden></div>
    <div class="actions"><button class="btn primary" type="button" id="qzNext" hidden>${quiz.i + 1 < quiz.deck.length ? 'Next question' : 'See my score'}</button></div>`;
  $('qzOpts').addEventListener('click', ev => {
    const b = ev.target.closest('[data-opt]');
    if (!b || quiz.answered) return;
    quiz.answered = true;
    const pick = Number(b.dataset.opt), ok = pick === q.answer;
    const r = quiz.perDomain[q.d] || (quiz.perDomain[q.d] = { right: 0, total: 0 });
    r.total++;
    const missedSet = new Set(state.quiz.missed || []);
    if (ok) {
      r.right++; quiz.score++;
      missedSet.delete(q.id);
    } else {
      missedSet.add(q.id);
      quiz.missedHere.push(q);
    }
    state.quiz.missed = [...missedSet];
    save();
    $('qzOpts').querySelectorAll('.opt').forEach(o => { const i = Number(o.dataset.opt); o.classList.toggle('right', i === q.answer); o.classList.toggle('wrong', i === pick && !ok); o.disabled = true; });
    $('qzWhy').hidden = false;
    $('qzWhy').innerHTML = (ok ? '<b>Correct.</b> ' : '<b>Not quite.</b> ') + rich(q.because);
    $('qzNext').hidden = false;
    $('qzNext').focus();
  });
  $('qzNext').addEventListener('click', () => { quiz.i++; renderQuiz(); });
}
$('btnQuiz').addEventListener('click', () => openQuiz());

function snapshotAutoState() {
  if (activeTarget() && ws) {
    flushEditor();
    const t = activeTarget();
    const env = {};
    const base = missionEnv(t);
    for (const [k, v] of Object.entries(ws.env)) if (base[k] !== v) env[k] = v;
    const snap = { files: ws.files, dirs: [...ws.dirs], cwd: ws.cwd, env, history: ws.history.slice(-50), git: git.toJSON(), open: openFile };
    if (sandboxPreset) state.sandbox.work[sandboxPreset.id] = snap;
    else if (current) state.work[current.id] = snap;
  }
  return state;
}

function applyAutoSyncState(next, meta) {
  if (!next || typeof next !== 'object') return;
  Object.assign(state, {
    solved: next.solved && typeof next.solved === 'object' ? next.solved : {},
    answers: next.answers && typeof next.answers === 'object' ? next.answers : {},
    diagnosed: next.diagnosed && typeof next.diagnosed === 'object' ? next.diagnosed : {},
    current: next.current || null,
    timer: Boolean(next.timer),
    requireDiagnose: Boolean(next.requireDiagnose),
    times: next.times && typeof next.times === 'object' ? next.times : {},
    work: next.work && typeof next.work === 'object' ? next.work : {},
    sandbox: next.sandbox && typeof next.sandbox === 'object'
      ? { preset: next.sandbox.preset || null, work: next.sandbox.work || {} }
      : { preset: null, work: {} },
    quiz: next.quiz && typeof next.quiz === 'object'
      ? {
          best: next.quiz.best || {},
          last: next.quiz.last || null,
          missed: Array.isArray(next.quiz.missed) ? next.quiz.missed : [],
          history: Array.isArray(next.quiz.history) ? next.quiz.history : []
        }
      : { best: {}, last: null, missed: [], history: [] },
    recall: next.recall && next.recall.cards ? next.recall : defaultSchedule(),
    syncUpdatedAt: next.syncUpdatedAt || null
  });
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (_) { /* ignore */ }
  if (autoSyncClient && meta && meta.source === 'import') autoSyncClient.pushSoon();
  updateStats();
  renderMissionList();
  renderProgress();
  if (!busy && meta && meta.source !== 'cloud-silent') {
    if (!sandboxPreset && current) {
      const targetId = (meta.source === 'import' && meta.mode === 'replace' && state.current && byId[state.current])
        ? state.current
        : current.id;
      current = null;
      openMission(targetId);
    } else if (sandboxPreset) {
      loadWork(sandboxPreset, state.sandbox.work, sandboxPreset.id);
      refreshFiles();
    }
  } else if (current && !sandboxPreset) {
    updateDiagBadge(current);
    updateQBadge(current);
  }
}

autoSyncClient = window.TrackSync
  ? window.TrackSync.createClient({
      track: 'automation',
      getState: snapshotAutoState,
      applyState: applyAutoSyncState,
      onAuthChange: () => { renderProgress(); }
    })
  : null;

function openBackupSyncDialog() {
  if (!window.TrackSync) return;
  window.TrackSync.renderBackupSyncModal({
    track: 'automation',
    label: 'Automation Sysadmin',
    getState: snapshotAutoState,
    applyState: applyAutoSyncState,
    client: autoSyncClient,
    openDialog,
    closeDialog,
    esc
  });
}
if ($('btnBackupSync')) $('btnBackupSync').addEventListener('click', openBackupSyncDialog);

// ---------- boot ----------
window.addEventListener('beforeunload', () => { flushEditor(); storeWork(); });
updateStats();
startWorker();
{
  const linked = new URLSearchParams(window.location.search).get('mission');
  const startId = linked && byId[linked] ? linked : (state.current && byId[state.current] ? state.current : missions[0].id);
  if (linked) { const u = new URL(window.location.href); u.searchParams.delete('mission'); history.replaceState({}, '', u); }
  openMission(startId);
}
if (window.LSAAuthGate) window.LSAAuthGate.updateSignOutButton();
if (autoSyncClient) autoSyncClient.init();
if (new URLSearchParams(window.location.search).get('dailyReview') === '1') {
  openRecall('all');
  const u = new URL(window.location.href);
  u.searchParams.delete('dailyReview');
  history.replaceState({}, '', u);
}
window.__autoSysadmin = {
  get ready() { return Boolean(py); }, get ws() { return ws; }, get git() { return git; },
  run: line => runCommand(line), check: () => checkMission(current), open: id => openMission(id), openSandbox: id => openSandbox(id), get busy() { return busy; },
};
