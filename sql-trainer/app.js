// SQL Sysadmin workspace (prototype).
// PostgreSQL runs in the browser through PGlite; SQL Server is a simulated
// instance (mssql-sim.js). Missions, checks and the psql meta-command subset
// come from sql-missions.js, sql-checks.js and sql-psql.js.
import { PGliteWorker } from './vendor/pglite/worker/index.js';

const { LEVELS, ENGINES, CHAPTERS, missions } = window.SQL_MISSIONS;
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
  try { return Object.assign({ engine: 'postgres', solved: {}, current: null, timer: false, times: {} }, JSON.parse(localStorage.getItem(STORE_KEY) || '{}')); }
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

// Missions are grouped like the Linux track: the Basics by level, then the
// Halcyon Freight story campaign by chapter.
const chaptersOf = () => (CHAPTERS && CHAPTERS[state.engine]) || [];
const chapterOf = m => m && m.ch ? chaptersOf().find(c => c.id === m.ch) : null;
function missionGroups() {
  const list = engineMissions();
  const groups = LEVELS.filter(l => list.some(m => !m.ch && m.level === l.id))
    .map(l => ({ key: 'level-' + l.id, part: 'basics', title: `Level ${l.id} · ${l.name}`, hint: l.summary, missions: list.filter(m => !m.ch && m.level === l.id) }));
  for (const c of chaptersOf()) {
    const ms = list.filter(m => m.ch === c.id);
    if (ms.length) groups.push({ key: c.id, part: 'campaign', title: `Chapter ${c.n} · ${c.name}`, hint: c.topic, missions: ms });
  }
  return groups;
}
const PART_TITLE = { basics: 'Basics', campaign: 'Halcyon Freight · story campaign' };

function renderMissionList() {
  const list = engineMissions();
  const eng = ENGINES.find(e => e.id === state.engine);
  const done = list.filter(m => state.solved[m.id]).length;
  $('engineNote').textContent = eng ? eng.note : '';
  $('solved').textContent = `${done}/${list.length}`;
  updateStats();
  $('tabMissions').innerHTML = `Missions<span class="count">${done}/${list.length}</span>`;
  renderProgress();
  if (!list.length) { $('missions').innerHTML = '<p class="engine-note">No missions yet for this engine.</p>'; return; }
  let part = null;
  $('missions').innerHTML = missionGroups().map(g => {
    const d = g.missions.filter(m => state.solved[m.id]).length;
    const head = g.part !== part ? `<h3 class="part part-${g.part}">${esc(PART_TITLE[(part = g.part)])}</h3>` : '';
    return head + `<div class="lvl" title="${esc(g.hint || '')}"><div class="lvl-head"><span class="eyebrow">${esc(g.title)}</span><span class="count">${d}/${g.missions.length}</span></div>` +
      (g.part === 'campaign' ? `<div class="lvl-topic">${esc(g.hint)}</div>` : '') +
      `<div class="bar" aria-hidden="true"><i style="width:${Math.round(100 * d / g.missions.length)}%"></i></div></div>` +
      g.missions.map(m =>
        `<button class="mission${current && current.id === m.id ? ' on' : ''}${state.solved[m.id] ? ' done' : ''}" data-mission="${esc(m.id)}" ${current && current.id === m.id ? 'aria-current="true"' : ''}>
        <span class="tick" aria-hidden="true">${state.solved[m.id] ? '✓' : '○'}</span><span>${esc(m.title)}<span class="m-id">${esc(m.ticket.id)} · ${esc(m.ticket.priority)}</span><span class="sr-only">${state.solved[m.id] ? ' (solved)' : ''}</span></span></button>`).join('');
  }).join('');
}

function renderProgress() {
  const row = (label, ms) => {
    const d = ms.filter(m => state.solved[m.id]).length;
    return `<div class="prog-row"><span>${esc(label)}</span><span class="count">${d}/${ms.length}</span><div class="bar" aria-hidden="true"><i style="width:${ms.length ? Math.round(100 * d / ms.length) : 0}%"></i></div></div>`;
  };
  const list = engineMissions();
  const eng = ENGINES.find(e => e.id === state.engine);
  const done = list.filter(m => state.solved[m.id]).length;
  const others = ENGINES.filter(e => e.id !== state.engine);
  $('progress').innerHTML = `
    <span class="eyebrow">${esc(eng ? eng.label : '')}</span>
    <p class="big">${done}<small> / ${list.length} missions solved</small></p>
    ${['basics', 'campaign'].map(part => { const gs = missionGroups().filter(g => g.part === part); return gs.length ? `<div class="box"><span class="label">${esc(PART_TITLE[part])}</span>${gs.map(g => row(g.title, g.missions)).join('')}</div>` : ''; }).join('')}
    <div class="box"><span class="label">Other engines</span>
      ${others.map(e => row(e.label, missions[e.id] || [])).join('')}</div>
    <p class="muted">Progress is saved in this browser only. Clearing site data resets it.</p>`;
}

$('missions').addEventListener('click', ev => {
  const btn = ev.target.closest('[data-mission]');
  if (btn) openMission(btn.dataset.mission);
});

// Segmented views (Mission / Missions / Progress), as in the Linux workspace.
const VIEWS = ['mission', 'missions', 'progress'];
function showView(name, focus) {
  for (const v of VIEWS) {
    const tab = $('tab' + v[0].toUpperCase() + v.slice(1));
    const panel = $('view' + v[0].toUpperCase() + v.slice(1));
    const on = v === name;
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    panel.hidden = !on;
    if (on && focus) tab.focus();
  }
}
document.querySelector('.seg').addEventListener('click', ev => {
  const b = ev.target.closest('[data-view]');
  if (b) showView(b.dataset.view);
});
document.querySelector('.seg').addEventListener('keydown', ev => {
  if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
  const cur = VIEWS.findIndex(v => $('tab' + v[0].toUpperCase() + v.slice(1)).getAttribute('aria-selected') === 'true');
  const next = VIEWS[(cur + (ev.key === 'ArrowRight' ? 1 : VIEWS.length - 1)) % VIEWS.length];
  ev.preventDefault(); showView(next, true);
});

const PRIORITY = p => /^P[1-4]$/.test(p) ? p.toLowerCase() : '';

function renderBrief(m) {
  const level = LEVELS.find(l => l.id === m.level);
  const chapter = chapterOf(m);
  const inChapter = chapter ? engineMissions().filter(x => x.ch === chapter.id) : [];
  const first = chapter && inChapter[0] === m;
  $('brief').innerHTML = `
    <span class="eyebrow">${chapter ? `Chapter ${chapter.n} · ${esc(chapter.name)}` : `Level ${level.id} · ${esc(level.name)}`}</span>
    ${chapter ? `<span class="chip" title="${esc(level.summary || '')}">Level ${level.id} · ${esc(level.name)}</span><span class="chip">Ticket ${inChapter.indexOf(m) + 1} of ${inChapter.length}</span>` : ''}
    <div class="tk-line"><span>${esc(m.ticket.id)}</span><span class="pri ${PRIORITY(m.ticket.priority)}">${esc(m.ticket.priority)}</span><span>${esc(m.ticket.from)}</span></div>
    <h1>${esc(m.title)}</h1>
    ${first ? `<div class="chapter-intro"><span class="label">Chapter ${chapter.n} · ${esc(chapter.topic)}</span>${rich(chapter.intro)}</div>` : chapter ? `<p class="continues">Continues from the previous ticket: everything fixed earlier in this chapter is already in place.</p>` : ''}
    <p class="story">${rich(m.story)}</p>
    <div class="ticket"><span class="label">The ticket</span><q>${esc(m.ticket.symptom)}</q></div>
    <div class="box objective"><span class="label">Objective</span>${rich(m.objective)}</div>
    ${m.learn ? `<details class="box learn"><summary>Learn more · concept and example</summary><p>${rich(m.learn.concept)}</p><pre class="example">${esc(m.learn.example)}</pre></details>` : ''}
    <div class="box" id="diagnose"><h2 class="box-title">Diagnose first · prove your understanding</h2><p>${rich(m.diagnose.q)}</p>
      ${m.diagnose.options.map((o, i) => `<button class="opt" data-opt="${i}">${rich(o)}</button>`).join('')}
      <div class="why" id="diagWhy" hidden></div></div>
    <div class="box"><div class="label-row"><span class="label">Hints</span><span class="count" id="hintCount">0 of ${m.hints.length} shown</span></div>
      <div id="hints"></div>
      <div class="actions"><button class="btn" id="hintBtn">Show a hint</button></div></div>
    <ul class="checks" id="checks" aria-live="polite"></ul>
    <div id="debrief"></div>`;
  let shown = 0;
  $('hintBtn').onclick = () => {
    if (shown >= m.hints.length) return;
    $('hints').insertAdjacentHTML('beforeend', `<div class="hint">${rich(m.hints[shown++])}</div>`);
    $('hintCount').textContent = `${shown} of ${m.hints.length} shown`;
    $('hintBtn').textContent = shown >= m.hints.length ? 'All hints shown' : 'Show the next hint';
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
  $('actionbar').hidden = false;
  updateNext();
  if (state.solved[m.id]) showDebrief(m);
}

// The action bar lives outside the briefing so it stays pinned while the briefing scrolls.
$('checkBtn').onclick = () => { if (current) serial(() => checkMission(current)); };
$('resetBtn').onclick = () => { if (current) serial(() => seedMission(current, true)); };
$('nextBtn').onclick = () => { const n = nextMission(); if (n) openMission(n.id); };

function nextMission() {
  const list = engineMissions();
  const at = list.findIndex(m => current && m.id === current.id);
  return list.slice(at + 1).find(m => !state.solved[m.id]) || list.find(m => !state.solved[m.id] && (!current || m.id !== current.id)) || null;
}
function updateNext() {
  const n = current && state.solved[current.id] ? nextMission() : null;
  $('nextBtn').hidden = !n;
  if (n) $('nextBtn').title = 'Next: ' + n.title;
}

function showDebrief(m, took) {
  const chapter = chapterOf(m);
  const inChapter = chapter ? engineMissions().filter(x => x.ch === chapter.id) : [];
  const chapterDone = chapter && inChapter.every(x => state.solved[x.id]);
  const best = state.times && state.times[m.id];
  const timing = took != null ? ` <span class="muted">Solved in ${fmtTime(took)}${best != null && best < took ? ` · your best ${fmtTime(best)}` : best === took ? ' · a new best' : ''}.</span>` : '';
  $('debrief').innerHTML = `<div class="solved"><b>Mission solved.</b>${timing} ${rich(m.debrief)}</div>` +
    (chapterDone && inChapter[inChapter.length - 1] === m ? `<div class="chapter-outro"><span class="label">Chapter ${chapter.n} complete</span>${rich(chapter.outro)}</div>` : '');
}

async function checkMission(m) {
  if (!engineReady()) return;
  $('checkBtn').disabled = true;
  try {
    const res = m.engine === 'mssql' ? runMssqlChecks(sim, m.success) : await runChecks(db, m.success, { lastResult });
    $('checks').innerHTML = res.results.map(r =>
      `<li class="${r.ok ? 'pass' : 'fail'}">${r.ok ? '✓' : '✗'} ${esc(r.label)}${r.ok || !r.reason ? '' : `<small>${esc(r.reason)}</small>`}</li>`).join('');
    showView('mission');
    if (res.ok) {
      const took = stopClock(m);
      state.solved[m.id] = true; save();
      showDebrief(m, took);
      renderMissionList();
      updateNext();
    }
    $('checks').scrollIntoView({ block: 'nearest' });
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
  showView('mission');
  $('viewMission').scrollTop = 0;
  startClock(m);
  serial(() => seedMission(m, false));
}

function showPlanned() {
  current = null;
  const eng = ENGINES.find(e => e.id === state.engine);
  $('brief').innerHTML = `<div class="planned"><h1>${esc(eng.label)}</h1><p>${esc(eng.note)}</p><p>No missions are available for this engine yet.</p></div>`;
  $('out').innerHTML = '';
  $('actionbar').hidden = true;
  showView('mission');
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

// ---------- Header controls, as in the Linux workspace ----------
// XP and rank across both engines.
const RANKS = [[0, 'Intern'], [300, 'Junior DBA'], [800, 'DBA'], [1500, 'Senior DBA'], [2500, 'Principal DBA'], [3800, 'Data Architect']];
const XP_PER_MISSION = 100;
function totalXp() {
  const ids = new Set(Object.values(missions).flat().map(m => m.id));
  return Object.keys(state.solved).filter(id => state.solved[id] && ids.has(id)).length * XP_PER_MISSION;
}
function updateStats() {
  const xp = totalXp();
  $('xp').textContent = xp;
  $('rank').textContent = RANKS.filter(r => xp >= r[0]).pop()[1];
  $('btnTimer').textContent = `Speed tracker: ${state.timer ? 'on' : 'off'}`;
  $('clockStat').hidden = !state.timer;
}

// Speed tracker: times each mission from opening to solving and keeps the best.
const fmtTime = ms => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
let clock = { id: null, start: 0, timer: null };
function startClock(m) {
  clearInterval(clock.timer);
  clock = { id: m.id, start: Date.now(), timer: null };
  const tick = () => { $('clock').textContent = fmtTime(Date.now() - clock.start); };
  tick();
  if (state.timer && !state.solved[m.id]) clock.timer = setInterval(tick, 1000);
}
function stopClock(m) {
  clearInterval(clock.timer); clock.timer = null;
  if (!state.timer || clock.id !== m.id || state.solved[m.id]) return null;
  const took = Date.now() - clock.start;
  state.times = state.times || {};
  if (state.times[m.id] == null || took < state.times[m.id]) state.times[m.id] = took;
  return took;
}
$('btnTimer').addEventListener('click', () => {
  state.timer = !state.timer; save(); updateStats();
  if (current) startClock(current);
  closeMenus();
});
$('btnShowProgress').addEventListener('click', () => { closeMenus(); showView('progress', true); });

// Header dropdowns close on outside click, Escape, or after choosing an item.
const closeMenus = () => document.querySelectorAll('details.top-menu[open]').forEach(d => { d.open = false; });
document.addEventListener('click', ev => { document.querySelectorAll('details.top-menu[open]').forEach(d => { if (!d.contains(ev.target)) d.open = false; }); });
document.addEventListener('keydown', ev => {
  if (ev.key !== 'Escape') return;
  const open = document.querySelector('details.top-menu[open]');
  if (open) { open.open = false; open.querySelector('summary').focus(); }
});
document.querySelectorAll('details.top-menu').forEach(d => d.addEventListener('toggle', () => {
  if (d.open) document.querySelectorAll('details.top-menu[open]').forEach(o => { if (o !== d) o.open = false; });
}));

// One dialog for Settings, Console reference, About and Reset.
let dialogReturn = null;
function openDialog(title, body, foot) {
  closeMenus();
  dialogReturn = document.activeElement;
  $('dlgTitle').textContent = title;
  $('dlgBody').innerHTML = body;
  $('dlgFoot').innerHTML = foot || '<button class="btn primary" type="button" data-close>Done</button>';
  if (!$('dlg').open) $('dlg').showModal();
}
function closeDialog() { if ($('dlg').open) $('dlg').close(); }
$('dlg').addEventListener('close', () => { if (dialogReturn && dialogReturn.focus) dialogReturn.focus(); });
$('dlg').addEventListener('click', ev => { if (ev.target === $('dlg') || ev.target.closest('[data-close]')) closeDialog(); });
$('dlgClose').addEventListener('click', closeDialog);

// Themes: the same list and the same saved choice as the Linux workspace.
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
const THEME_KEY = 'lsa-theme';
const currentTheme = () => { try { return localStorage.getItem(THEME_KEY) || ''; } catch (_) { return ''; } };
function applyTheme(id) {
  if (id) document.documentElement.setAttribute('data-theme', id); else document.documentElement.removeAttribute('data-theme');
  try { localStorage.setItem(THEME_KEY, id); } catch (_) { /* storage may be unavailable */ }
}
function settingsBody() {
  const cur = currentTheme();
  return `<p><b>Theme</b> <span class="muted">· shared with the Linux workspace</span></p>
    <div class="tm-grid" role="radiogroup" aria-label="Theme">${THEMES.map(t =>
      `<button class="tm-row${t.id === cur ? ' sel' : ''}" type="button" role="radio" aria-checked="${t.id === cur}" data-th="${esc(t.id)}"><span class="tm-sw" style="background:${t.bg}"><i style="background:${t.dot}"></i></span>${esc(t.name)}</button>`).join('')}</div>
    <p><b>Speed tracker</b></p>
    <label class="choice"><input type="checkbox" id="setTimer" ${state.timer ? 'checked' : ''}> Time each mission and keep my best solve times</label>
    <p class="muted">Settings and progress are saved in this browser only.</p>`;
}
$('btnSettings').addEventListener('click', () => openDialog('Settings', settingsBody()));
$('dlgBody').addEventListener('click', ev => {
  const row = ev.target.closest('[data-th]');
  if (!row) return;
  applyTheme(row.dataset.th);
  document.querySelectorAll('#dlgBody .tm-row').forEach(r => { const on = r === row; r.classList.toggle('sel', on); r.setAttribute('aria-checked', String(on)); });
});
$('dlgBody').addEventListener('change', ev => {
  if (ev.target.id !== 'setTimer') return;
  state.timer = ev.target.checked; save(); updateStats();
  if (current) startClock(current);
});
// Another tab (for example the Linux workspace) changed the theme.
window.addEventListener('storage', ev => { if (ev.key === THEME_KEY) applyTheme(ev.newValue || ''); });

// Console reference: the help each engine's console prints, plus the keys.
$('btnConsoleRef').addEventListener('click', () => {
  const pgHelp = translate('\\?').text;
  const msHelp = new MssqlServer().run('HELP')[0].text;
  const first = isMs() ? ['SQL Server (simulated)', msHelp, 'PostgreSQL (psql)', pgHelp] : ['PostgreSQL (psql)', pgHelp, 'SQL Server (simulated)', msHelp];
  openDialog('Console reference', `
    <p><b>Keys</b></p>
    <div class="keys"><kbd>Enter</kbd><span>Run what you typed</span><kbd>Shift</kbd><span>+ <kbd>Enter</kbd> adds a new line</span><kbd>↑</kbd> <kbd>↓</kbd><span>Recall earlier commands (on a single-line input)</span></div>
    <p><b>${first[0]}</b> <span class="muted">· the engine selected now</span></p><pre class="ref">${esc(first[1])}</pre>
    <p><b>${first[2]}</b></p><pre class="ref">${esc(first[3])}</pre>`);
});

// About this workspace.
$('btnAbout').addEventListener('click', async () => {
  let version = '';
  try { if (db && ready) version = (await db.query('SHOW server_version')).rows[0].server_version; } catch (_) { /* engine not ready */ }
  openDialog('About SQL Sysadmin', `
    <p>SQL Sysadmin is the database administration workspace of The Last Sysadmin. You learn by working tickets: Basics missions by level, then the Halcyon Freight story campaign, where each ticket continues from the one before.</p>
    <p><b>PostgreSQL</b> is a real PostgreSQL engine${version ? ` (version ${esc(version)})` : ''} running inside your browser through PGlite (Apache-2.0). It is a single, in-memory connection, so server-level tools, replication and multi-session locking are not available.</p>
    <p><b>SQL Server</b> is a simulation. It models databases, recovery models, backups and restores, logins, users and roles, and returns SQL Server's error numbers and messages for the situations it models. Anything it does not model is refused with a clear message instead of being guessed.</p>
    <p>Nothing you type leaves your browser. Progress, solve times and settings are stored locally in this browser.</p>`);
});

// Reset progress, with confirmation.
$('btnResetProgress').addEventListener('click', () => {
  const eng = ENGINES.find(e => e.id === state.engine);
  openDialog('Reset progress', `
    <p>This erases solved missions and best times. It cannot be undone.</p>
    <label class="choice"><input type="radio" name="resetScope" value="engine" checked> Only ${esc(eng ? eng.label : state.engine)}</label>
    <label class="choice"><input type="radio" name="resetScope" value="all"> Both engines</label>`,
    '<button class="btn" type="button" data-close>Cancel</button><button class="btn danger" type="button" id="resetConfirm">Reset progress</button>');
  $('resetConfirm').addEventListener('click', () => {
    const all = document.querySelector('input[name="resetScope"]:checked').value === 'all';
    const ids = (all ? Object.values(missions).flat() : engineMissions()).map(m => m.id);
    for (const id of ids) { delete state.solved[id]; if (state.times) delete state.times[id]; }
    save(); closeDialog();
    renderMissionList();
    if (current) { renderBrief(current); startClock(current); }
  });
});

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
