// SQL Sysadmin workspace (prototype).
// PostgreSQL runs in the browser through PGlite; SQL Server is a simulated
// instance (mssql-sim.js). Missions, checks and the psql meta-command subset
// come from sql-missions.js, sql-checks.js and sql-psql.js.
import { PGliteWorker } from './vendor/pglite/worker/index.js';

const { LEVELS, ENGINES, missions } = window.SQL_MISSIONS;
const { runChecks, resetDatabase, runSeed } = window.SQLChecks;
const { translate } = window.SQLPsql;
const { MssqlServer, runMssqlChecks } = window.MssqlSim;

const STORE_KEY = 'lastSysadmin.sql.v1';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Inline `code` in mission text; everything else is escaped.
const rich = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
const MAX_ROWS = 200;

let db = null;
let ready = false;
let lastResult = null;
let current = null;
let queue = Promise.resolve();
let sim = null; // the simulated SQL Server instance for the current mission
const isMs = () => state.engine === 'mssql';
const history = [];
let histPos = 0;

const state = (() => {
  try { return Object.assign({ engine: 'postgres', solved: {}, current: null }, JSON.parse(localStorage.getItem(STORE_KEY) || '{}')); }
  catch (_) { return { engine: 'postgres', solved: {}, current: null }; }
})();
const save = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (_) { /* storage may be unavailable */ } };

// The database has a single connection, so all work is serialised.
const serial = fn => (queue = queue.then(fn, fn));

function setStatus(text, kind) {
  const el = $('status');
  el.textContent = text;
  el.className = 'status' + (kind ? ' ' + kind : '');
}

function setConsoleEnabled(on) {
  $('sql').disabled = !on;
  $('runBtn').disabled = !on;
}

// ---------- output ----------
function print(html) {
  const out = $('out');
  out.insertAdjacentHTML('beforeend', html);
  out.scrollTop = out.scrollHeight;
}
const fmtCell = v => {
  if (v === null || v === undefined) return '<td class="null">NULL</td>';
  if (v instanceof Date) return '<td>' + esc(v.toISOString().slice(0, v.getUTCHours() || v.getUTCMinutes() ? 19 : 10).replace('T', ' ')) + '</td>';
  if (typeof v === 'object') return '<td>' + esc(JSON.stringify(v)) + '</td>';
  return '<td>' + esc(v) + '</td>';
};
function printTable(columns, rows, title) {
  const head = columns.map(c => `<th>${esc(c)}</th>`).join('');
  const body = rows.slice(0, MAX_ROWS).map(r => '<tr>' + r.map(fmtCell).join('') + '</tr>').join('');
  const more = rows.length > MAX_ROWS ? ` — showing the first ${MAX_ROWS}` : '';
  print(`${title ? `<div class="note">${esc(title)}</div>` : ''}<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table><div class="note">(${rows.length} row${rows.length === 1 ? '' : 's'}${isMs() ? ' affected' : ''}${more})</div>`);
}
function printResult(res, title) {
  if (!res.fields || !res.fields.length) {
    const n = typeof res.affectedRows === 'number' && res.affectedRows > 0 ? ` (${res.affectedRows} row${res.affectedRows === 1 ? '' : 's'} affected)` : '';
    print(`<div class="note">OK${n}</div>`);
    return;
  }
  printTable(res.fields.map(f => f.name), (res.rows || []).map(r => res.fields.map(f => r[f.name])), title);
}

// SQL Server simulator output, in a simplified sqlcmd style.
function printMs(items) {
  for (const it of items) {
    if (it.kind === 'table') printTable(it.columns, it.rows);
    else if (it.kind === 'message') print(`<div class="note">${esc(it.text)}</div>`);
    else print(`<div class="err">${it.num ? esc(`Msg ${it.num}, Level ${it.level}, State ${it.state}, Line ${it.line}`) + '\n' : ''}${esc(it.text)}</div>`);
  }
}

function setPrompt() {
  $('prompt').textContent = isMs() ? `${sim ? sim.serverName : 'SQLPROD01'} (${sim ? sim.currentDb : 'master'})>` : 'postgres=#';
  $('consoleTitle').textContent = isMs() ? 'sqlcmd console · simulated' : 'psql console';
  $('sql').placeholder = isMs()
    ? 'Type T-SQL (statements end with ; or a GO line) or HELP — Enter runs, Shift+Enter adds a line'
    : 'Type SQL ending with ; or a meta-command such as \\dt — Enter runs, Shift+Enter adds a line';
}

// ---------- console ----------
async function execute(input) {
  const text = input.trim();
  if (!text) return;
  print(`<div class="cmd">${esc($('prompt').textContent)} ${esc(text)}</div>`);
  if (isMs()) {
    printMs(sim.run(text));
    setPrompt();
    return;
  }
  if (text.startsWith('\\')) {
    const t = translate(text);
    if (t.error) return print(`<div class="err">${esc(t.error)}</div>`);
    if (t.text) return print(`<div class="note">${esc(t.text)}</div>`);
    for (const part of (t.multi || [t])) {
      const res = await db.query(part.sql);
      if (!res.rows.length && part.empty) return print(`<div class="note">${esc(part.empty)}</div>`);
      if (!res.rows.length && part.optional) continue;
      printResult(res, part.title);
    }
    return;
  }
  try {
    const results = await db.exec(text);
    for (const r of results) printResult(r);
    const withCols = results.filter(r => r.fields && r.fields.length);
    if (withCols.length) lastResult = withCols[withCols.length - 1];
  } catch (e) {
    print(`<div class="err">ERROR:  ${esc(e.message || e)}</div>`);
    // A failed statement inside an explicit transaction leaves it aborted.
    if (/current transaction is aborted/.test(e.message || '')) print('<div class="note">Hint: run ROLLBACK; to leave the failed transaction.</div>');
  }
}

$('runForm').addEventListener('submit', ev => {
  ev.preventDefault();
  if (!engineReady()) return;
  const text = $('sql').value;
  if (!text.trim()) return;
  history.push(text); histPos = history.length;
  $('sql').value = '';
  serial(() => execute(text));
});
$('sql').addEventListener('keydown', ev => {
  if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); $('runForm').requestSubmit(); }
  else if (ev.key === 'ArrowUp' && !$('sql').value.includes('\n') && histPos > 0) { ev.preventDefault(); $('sql').value = history[--histPos]; }
  else if (ev.key === 'ArrowDown' && !$('sql').value.includes('\n') && histPos < history.length) { ev.preventDefault(); histPos++; $('sql').value = history[histPos] || ''; }
  else if (ev.key === 'l' && ev.ctrlKey) { ev.preventDefault(); $('out').innerHTML = ''; }
});

// ---------- missions ----------
const engineMissions = () => missions[state.engine] || [];

function renderEngines() {
  $('engine').innerHTML = ENGINES.map(e => `<option value="${esc(e.id)}"${e.id === state.engine ? ' selected' : ''}>${esc(e.label)}${e.status === 'live' ? '' : ' — planned'}</option>`).join('');
}

function renderMissionList() {
  const list = engineMissions();
  const eng = ENGINES.find(e => e.id === state.engine);
  $('engineNote').textContent = eng ? eng.note : '';
  $('solved').textContent = `${list.filter(m => state.solved[m.id]).length}/${list.length}`;
  if (!list.length) { $('missions').innerHTML = '<p class="engine-note">No missions yet for this engine.</p>'; return; }
  $('missions').innerHTML = LEVELS.filter(l => list.some(m => m.level === l.id)).map(l =>
    `<div class="level" title="${esc(l.summary)}">Level ${l.id} · ${esc(l.name)}</div>` +
    list.filter(m => m.level === l.id).map(m =>
      `<button class="mission${current && current.id === m.id ? ' on' : ''}${state.solved[m.id] ? ' done' : ''}" data-mission="${esc(m.id)}" ${current && current.id === m.id ? 'aria-current="true"' : ''}>
        <span class="tick" aria-hidden="true">${state.solved[m.id] ? '✓' : '○'}</span><span>${esc(m.title)}<span class="sr-only">${state.solved[m.id] ? ' (solved)' : ''}</span></span></button>`).join('')
  ).join('');
}

$('missions').addEventListener('click', ev => {
  const btn = ev.target.closest('[data-mission]');
  if (btn) openMission(btn.dataset.mission);
});

function renderBrief(m) {
  const level = LEVELS.find(l => l.id === m.level);
  $('brief').innerHTML = `
    <div class="ticket"><div class="meta"><b>${esc(m.ticket.id)}</b><span>${esc(m.ticket.priority)}</span><span>${esc(m.ticket.from)}</span></div><q>${esc(m.ticket.symptom)}</q></div>
    <div class="sub">Level ${level.id} · ${esc(level.name)}</div>
    <h1>${esc(m.title)}</h1>
    <p>${rich(m.story)}</p>
    <div class="objective"><b>Objective.</b> ${rich(m.objective)}</div>
    <div class="card" id="diagnose"><h2>Diagnose first</h2><p>${rich(m.diagnose.q)}</p>
      ${m.diagnose.options.map((o, i) => `<button class="opt" data-opt="${i}">${rich(o)}</button>`).join('')}
      <div class="why" id="diagWhy" hidden></div></div>
    <div class="card"><h2>Hints</h2><div id="hints"></div>
      <div class="actions"><button class="btn" id="hintBtn">Show a hint (0/${m.hints.length})</button></div></div>
    <div class="actions">
      <button class="btn primary" id="checkBtn">Check my work</button>
      <button class="btn" id="resetBtn" title="Reload this mission's starting data">Reset mission</button>
    </div>
    <ul class="checks" id="checks" aria-live="polite"></ul>
    <div id="debrief"></div>`;
  let shown = 0;
  $('hintBtn').onclick = () => {
    if (shown >= m.hints.length) return;
    $('hints').insertAdjacentHTML('beforeend', `<div class="hint">${rich(m.hints[shown++])}</div>`);
    $('hintBtn').textContent = shown >= m.hints.length ? 'All hints shown' : `Show a hint (${shown}/${m.hints.length})`;
    $('hintBtn').disabled = shown >= m.hints.length;
  };
  $('diagnose').addEventListener('click', ev => {
    const b = ev.target.closest('[data-opt]');
    if (!b) return;
    const pick = Number(b.dataset.opt);
    document.querySelectorAll('#diagnose .opt').forEach((o, i) => {
      o.classList.toggle('right', i === m.diagnose.answer && pick === i);
      o.classList.toggle('wrong', i === pick && pick !== m.diagnose.answer);
    });
    $('diagWhy').hidden = false;
    $('diagWhy').innerHTML = (pick === m.diagnose.answer ? '<b>Correct.</b> ' : '<b>Not quite.</b> ') + rich(m.diagnose.because);
  });
  $('checkBtn').onclick = () => serial(() => checkMission(m));
  $('resetBtn').onclick = () => serial(() => seedMission(m, true));
  if (state.solved[m.id]) showDebrief(m);
}

function showDebrief(m) {
  $('debrief').innerHTML = `<div class="solved"><b>Mission solved.</b> ${rich(m.debrief)}</div>`;
}

async function checkMission(m) {
  if (!engineReady()) return;
  $('checkBtn').disabled = true;
  try {
    const res = m.engine === 'mssql' ? runMssqlChecks(sim, m.success) : await runChecks(db, m.success, { lastResult });
    $('checks').innerHTML = res.results.map(r =>
      `<li class="${r.ok ? 'pass' : 'fail'}">${r.ok ? '✓' : '✗'} ${esc(r.label)}${r.ok || !r.reason ? '' : `<small>${esc(r.reason)}</small>`}</li>`).join('');
    if (res.ok) {
      state.solved[m.id] = true; save();
      showDebrief(m);
      renderMissionList();
    }
  } finally {
    $('checkBtn').disabled = false;
  }
}

async function seedMission(m, announce) {
  if (m.engine === 'mssql') {
    sim = new MssqlServer();
    m.setup(sim);
    if ($('checks')) $('checks').innerHTML = '';
    $('out').innerHTML = '';
    print(`<div class="note">${announce ? 'Mission reset. ' : ''}Connected to ${esc(sim.serverName)} (simulated SQL Server) as ${esc(sim.currentLogin)}. Type HELP for the supported T-SQL.</div>`);
    setPrompt();
    setStatus(MS_READY, 'ready');
    setConsoleEnabled(true);
    return;
  }
  if (!ready) return;
  setPrompt();
  setStatus('Loading mission data…');
  await resetDatabase(db);
  await runSeed(db, m.seed);
  lastResult = null;
  if ($('checks')) $('checks').innerHTML = '';
  $('out').innerHTML = '';
  print(`<div class="note">${announce ? 'Mission reset. ' : ''}Connected to database "postgres" as user postgres. Type \\? for console help, \\dt to list tables.</div>`);
  setStatus(readyText, 'ready');
}

function openMission(id) {
  const m = engineMissions().find(x => x.id === id);
  if (!m) return;
  current = m;
  state.current = id; save();
  renderMissionList();
  renderBrief(m);
  serial(() => seedMission(m, false));
}

function showPlanned() {
  current = null;
  const eng = ENGINES.find(e => e.id === state.engine);
  $('brief').innerHTML = `<div class="planned"><h1>${esc(eng.label)}</h1><p>${esc(eng.note)}</p><p>No missions are available for this engine yet.</p></div>`;
  $('out').innerHTML = '';
  setConsoleEnabled(false);
}

$('engine').addEventListener('change', () => {
  state.engine = $('engine').value; save();
  current = null;
  renderMissionList();
  setPrompt();
  if (!engineMissions().length) return showPlanned();
  setConsoleEnabled(engineReady());
  if (!engineReady()) setStatus('Starting PostgreSQL… the first visit downloads about 5 MB.');
  openMission(engineMissions()[0].id);
});

// ---------- boot ----------
let readyText = 'PostgreSQL ready';
const MS_READY = 'SQL Server simulator ready · SQLPROD01 (not a real SQL Server)';
const engineReady = () => isMs() ? true : ready;

async function startDatabase() {
  setStatus('Starting PostgreSQL… the first visit downloads about 5 MB.');
  try {
    db = await PGliteWorker.create(new Worker(new URL('./pg-worker.js', import.meta.url), { type: 'module' }));
  } catch (e) {
    // Fall back to running in the page if module workers are unavailable.
    const { PGlite } = await import('./vendor/pglite/index.js');
    db = await PGlite.create();
  }
  const v = (await db.query("SELECT current_setting('server_version') AS v")).rows[0].v;
  readyText = `PostgreSQL ${v} ready · in-browser, single connection`;
  ready = true;
  if (!isMs()) setStatus(readyText, 'ready');
}

function openStartMission() {
  if (!engineMissions().length) return showPlanned();
  setConsoleEnabled(engineReady());
  const start = engineMissions().find(m => m.id === state.current) || engineMissions().find(m => !state.solved[m.id]) || engineMissions()[0];
  openMission(start.id);
}

(async function boot() {
  renderEngines();
  renderMissionList();
  setPrompt();
  // The SQL Server simulator needs no download, so it can start immediately.
  if (isMs()) openStartMission();
  try {
    await startDatabase();
  } catch (e) {
    if (!isMs()) setStatus('PostgreSQL could not start in this browser: ' + (e.message || e), 'error');
    return;
  }
  window.__sqlSysadmin = { db, get lastResult() { return lastResult; }, get sim() { return sim; } };
  if (!isMs()) {
    if (current && current.engine === 'postgres') serial(() => seedMission(current, false));
    else openStartMission();
  }
})();
