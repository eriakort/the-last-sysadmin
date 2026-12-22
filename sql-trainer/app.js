// SQL Sysadmin workspace (prototype).
// PostgreSQL runs in the browser through PGlite; SQL Server is a simulated
// instance (mssql-sim.js). Missions, checks and the psql meta-command subset
// come from sql-missions.js, sql-checks.js and sql-psql.js.
import { PGliteWorker } from './vendor/pglite/worker/index.js';

const { LEVELS, ENGINES, CHAPTERS, missions } = window.SQL_MISSIONS;
const { runChecks, resetDatabase, runSeed } = window.SQLChecks;
const { translate } = window.SQLPsql;
const { MssqlServer, runMssqlChecks } = window.MssqlSim;
const { diagnoseSqlError, completeSqlInput, summarizePlan, SQL_PATTERNS, SANDBOX_PRESETS } = window.SQLCoach;
const { QUIZ_TOPICS, defaultSchedule, syncSolvedToSchedule, dueCards, recordReview, allCardsForTopic, buildQuizDeck, topicForMission } = window.SQLRecall;

const STORE_KEY = 'lastSysadmin.sql.v1';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Inline `code` in mission text; everything else is escaped.
const rich = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');
const MAX_ROWS = 200;

let db = null;
let ready = false;
let lastResult = null;
const executedStatements = [];
let current = null;
let sandboxPreset = null;
let missionFilter = { query: '', status: 'all' };
let queue = Promise.resolve();
let sim = null; // the simulated SQL Server instance for the current mission
const isMs = () => state.engine === 'mssql';
const history = [];
let histPos = 0;
let schemaCache = { tables: [], columns: [], roles: [] };

const state = (() => {
  try {
    const raw = Object.assign({ engine: 'postgres', solved: {}, diagnosed: {}, requireDiagnose: false, recall: defaultSchedule(), quizHistory: [], current: null, timer: false, times: {} }, JSON.parse(localStorage.getItem(STORE_KEY) || '{}'));
    if (!raw.diagnosed || typeof raw.diagnosed !== 'object') raw.diagnosed = {};
    if (!raw.recall || typeof raw.recall !== 'object' || !raw.recall.cards) raw.recall = defaultSchedule();
    if (!Array.isArray(raw.quizHistory)) raw.quizHistory = [];
    return raw;
  } catch (_) { return { engine: 'postgres', solved: {}, diagnosed: {}, requireDiagnose: false, recall: defaultSchedule(), quizHistory: [], current: null, timer: false, times: {} }; }
})();
let sqlSyncClient = null;
const save = () => {
  state.syncUpdatedAt = new Date().toISOString();
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (_) { /* storage may be unavailable */ }
  if (sqlSyncClient) sqlSyncClient.pushSoon();
};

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
    ? 'Type T-SQL (statements end with ; or a GO line) or HELP — Enter runs, Tab completes'
    : 'Type SQL ending with ; or a meta-command such as \\dt — Enter runs, Tab completes';
}

async function refreshPgSchema() {
  if (!db || !ready) return;
  try {
    const tc = await db.query("SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, ordinal_position");
    const rl = await db.query("SELECT rolname FROM pg_roles WHERE rolname !~ '^pg_' ORDER BY rolname");
    schemaCache = {
      tables: [...new Set(tc.rows.map(r => r.table_name))],
      columns: [...new Set(tc.rows.map(r => r.column_name))],
      roles: rl.rows.map(r => r.rolname)
    };
  } catch (_) { /* keep cached schema if inside an aborted transaction */ }
}
function completionCtx() {
  if (isMs()) {
    return {
      engine: 'mssql',
      dbs: sim ? [...sim.databases.values()].map(d => d.name) : [],
      logins: sim ? [...sim.logins.values()].map(l => l.name) : []
    };
  }
  return { engine: 'postgres', tables: schemaCache.tables, columns: schemaCache.columns, roles: schemaCache.roles };
}

function hideMistakeCoach() {
  const mc = $('mistakeCoach');
  if (!mc) return;
  mc.hidden = true;
  $('mcActions').innerHTML = '';
  $('mcActions').hidden = true;
}
function showMistakeCoach(engine, rawErr) {
  const d = diagnoseSqlError(engine, rawErr);
  $('mcCat').textContent = d.category;
  $('mcTitle').textContent = d.title;
  $('mcReason').textContent = d.reason;
  $('mcNext').textContent = 'Next step: ' + d.next;
  const acts = $('mcActions');
  acts.innerHTML = '';
  if (d.action) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn primary';
    btn.textContent = d.action.label;
    btn.dataset.coachSql = d.action.sql;
    acts.appendChild(btn);
    acts.hidden = false;
  } else {
    acts.hidden = true;
  }
  $('mistakeCoach').hidden = false;
}
$('mcClose').addEventListener('click', hideMistakeCoach);
$('mcActions').addEventListener('click', ev => {
  const btn = ev.target.closest('[data-coach-sql]');
  if (!btn || !engineReady()) return;
  const sql = btn.dataset.coachSql;
  hideMistakeCoach();
  serial(() => execute(sql));
});

function hideTabSuggest() {
  const el = $('tabSuggest');
  if (!el) return;
  el.hidden = true;
  el.innerHTML = '';
}
function showTabSuggest(candidates) {
  const el = $('tabSuggest');
  if (!el) return;
  if (!candidates || !candidates.length) return hideTabSuggest();
  el.innerHTML = '<span>Suggestions:</span>' + candidates.map(c => `<button type="button" data-cand="${esc(c)}">${esc(c)}</button>`).join('');
  el.hidden = false;
}
$('tabSuggest').addEventListener('click', ev => {
  const b = ev.target.closest('[data-cand]');
  if (!b) return;
  const ta = $('sql');
  const pos = ta.selectionStart;
  const before = ta.value.slice(0, pos);
  const after = ta.value.slice(pos);
  const m = /([\\A-Za-z_][A-Za-z0-9_.$\\]*)$/.exec(before);
  const start = m ? pos - m[1].length : pos;
  const cand = b.dataset.cand;
  const trail = !/[;(]$/.test(cand) && !/^\s/.test(after) ? ' ' : '';
  ta.value = before.slice(0, start) + cand + trail + after;
  const nextPos = start + cand.length + trail.length;
  ta.setSelectionRange(nextPos, nextPos);
  hideTabSuggest();
  ta.focus();
});

// ---------- console ----------
async function execute(input) {
  const text = input.trim();
  if (!text) return;
  print(`<div class="cmd">${esc($('prompt').textContent)} ${esc(text)}</div>`);
  if (isMs()) {
    const items = sim.run(text);
    printMs(items);
    setPrompt();
    const errs = items.filter(it => it.kind === 'error');
    if (errs.length) showMistakeCoach('mssql', errs.map(it => (it.num ? `Msg ${it.num}: ` : '') + it.text).join('\n'));
    else hideMistakeCoach();
    return;
  }
  if (text.startsWith('\\')) {
    const t = translate(text);
    if (t.error) { print(`<div class="err">${esc(t.error)}</div>`); showMistakeCoach('postgres', t.error); return; }
    if (t.text) { hideMistakeCoach(); return print(`<div class="note">${esc(t.text)}</div>`); }
    try {
      for (const part of (t.multi || [t])) {
        const res = await db.query(part.sql);
        if (!res.rows.length && part.empty) { hideMistakeCoach(); return print(`<div class="note">${esc(part.empty)}</div>`); }
        if (!res.rows.length && part.optional) continue;
        printResult(res, part.title);
      }
      hideMistakeCoach();
    } catch (e) {
      print(`<div class="err">ERROR:  ${esc(e.message || e)}</div>`);
      showMistakeCoach('postgres', e.message || e);
    }
    return;
  }
  try {
    const results = await db.exec(text);
    executedStatements.push(text);
    for (const r of results) printResult(r);
    const withCols = results.filter(r => r.fields && r.fields.length);
    if (withCols.length) lastResult = withCols[withCols.length - 1];
    hideMistakeCoach();
    if (/\b(create|alter|drop|reassign)\b/i.test(text)) await refreshPgSchema();
  } catch (e) {
    print(`<div class="err">ERROR:  ${esc(e.message || e)}</div>`);
    // A failed statement inside an explicit transaction leaves it aborted.
    if (/current transaction is aborted/.test(e.message || '')) print('<div class="note">Hint: run ROLLBACK; to leave the failed transaction.</div>');
    showMistakeCoach('postgres', e.message || e);
  }
}

$('runForm').addEventListener('submit', ev => {
  ev.preventDefault();
  if (!engineReady()) return;
  const text = $('sql').value;
  if (!text.trim()) return;
  hideTabSuggest();
  history.push(text); histPos = history.length;
  $('sql').value = '';
  serial(() => execute(text));
});
$('sql').addEventListener('input', () => { if ($('tabSuggest') && !$('tabSuggest').hidden) hideTabSuggest(); });
$('sql').addEventListener('keydown', ev => {
  if (ev.key === 'Tab' && !ev.shiftKey && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
    ev.preventDefault();
    if (!engineReady()) return;
    const ta = $('sql');
    const res = completeSqlInput(ta.value, ta.selectionStart, completionCtx());
    if (res.changed) {
      ta.value = res.text;
      ta.setSelectionRange(res.cursor, res.cursor);
    }
    showTabSuggest(res.candidates);
  } else if (ev.key === 'Escape' && $('tabSuggest') && !$('tabSuggest').hidden) {
    ev.preventDefault();
    hideTabSuggest();
  } else if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); hideTabSuggest(); $('runForm').requestSubmit(); }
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

function filteredMissionGroups() {
  const q = (missionFilter.query || '').trim().toLowerCase();
  const st = missionFilter.status || 'all';
  return missionGroups().map(g => {
    const ms = g.missions.filter(m => {
      const solved = !!state.solved[m.id];
      if (st === 'solved' && !solved) return false;
      if (st === 'unsolved' && solved) return false;
      if (!q) return true;
      const hay = [m.title, m.ticket.id, m.objective, m.story, g.title, g.hint, m.learn && m.learn.concept]
        .filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
    return { ...g, missions: ms };
  }).filter(g => g.missions.length > 0);
}

function renderMissionList() {
  const list = engineMissions();
  const eng = ENGINES.find(e => e.id === state.engine);
  const done = list.filter(m => state.solved[m.id]).length;
  $('engineNote').textContent = eng ? eng.note : '';
  $('solved').textContent = `${done}/${list.length}`;
  updateStats();
  $('tabMissions').innerHTML = `Missions<span class="count">${done}/${list.length}</span>`;
  renderProgress();
  const q = (missionFilter.query || '').trim();
  const hasFilter = Boolean(q) || missionFilter.status !== 'all';
  if ($('btnClearFilter')) $('btnClearFilter').hidden = !hasFilter;
  if (!list.length) {
    if ($('missionFilterSummary')) $('missionFilterSummary').textContent = '0 missions';
    $('missions').innerHTML = '<p class="engine-note">No missions yet for this engine.</p>';
    return;
  }
  const groups = filteredMissionGroups();
  const matchCount = groups.reduce((n, g) => n + g.missions.length, 0);
  if ($('missionFilterSummary')) {
    $('missionFilterSummary').textContent = hasFilter
      ? `Showing ${matchCount} of ${list.length} missions`
      : `${list.length} missions · ${done} solved`;
  }
  if (!groups.length) {
    $('missions').innerHTML = '<div class="box"><p class="muted" style="margin:0 0 8px">No missions match that search or status filter.</p><button class="btn sm" id="btnEmptyClearFilter" type="button">Reset filters</button></div>';
    if ($('btnEmptyClearFilter')) {
      $('btnEmptyClearFilter').onclick = () => {
        missionFilter = { query: '', status: 'all' };
        if ($('missionSearch')) $('missionSearch').value = '';
        if ($('missionStatusFilter')) $('missionStatusFilter').value = 'all';
        renderMissionList();
      };
    }
    return;
  }
  let part = null;
  $('missions').innerHTML = groups.map(g => {
    const d = g.missions.filter(m => state.solved[m.id]).length;
    const head = g.part !== part ? `<h3 class="part part-${g.part}">${esc(PART_TITLE[(part = g.part)])}</h3>` : '';
    return head + `<div class="lvl" title="${esc(g.hint || '')}"><div class="lvl-head"><span class="eyebrow">${esc(g.title)}</span><span class="count">${d}/${g.missions.length}</span></div>` +
      (g.part === 'campaign' ? `<div class="lvl-topic">${esc(g.hint)}</div>` : '') +
      `<div class="bar" aria-hidden="true"><i style="width:${Math.round(100 * d / g.missions.length)}%"></i></div></div>` +
      g.missions.map(m =>
        `<button class="mission${!sandboxPreset && current && current.id === m.id ? ' on' : ''}${state.solved[m.id] ? ' done' : ''}" data-mission="${esc(m.id)}" ${!sandboxPreset && current && current.id === m.id ? 'aria-current="true"' : ''}>
        <span class="tick" aria-hidden="true">${state.solved[m.id] ? '✓' : '○'}</span><span>${esc(m.title)}<span class="m-id">${esc(m.ticket.id)} · ${esc(m.ticket.priority)}</span><span class="sr-only">${state.solved[m.id] ? ' (solved)' : ''}</span></span></button>`).join('');
  }).join('');
}

if ($('missionSearch')) {
  $('missionSearch').addEventListener('input', () => {
    missionFilter.query = $('missionSearch').value;
    renderMissionList();
  });
}
if ($('missionStatusFilter')) {
  $('missionStatusFilter').addEventListener('change', () => {
    missionFilter.status = $('missionStatusFilter').value;
    renderMissionList();
  });
}
if ($('btnClearFilter')) {
  $('btnClearFilter').addEventListener('click', () => {
    missionFilter = { query: '', status: 'all' };
    $('missionSearch').value = '';
    $('missionStatusFilter').value = 'all';
    renderMissionList();
  });
}

function renderProgress() {
  const row = (label, ms) => {
    const d = ms.filter(m => state.solved[m.id]).length;
    return `<div class="prog-row"><span>${esc(label)}</span><span class="count">${d}/${ms.length}</span><div class="bar" aria-hidden="true"><i style="width:${ms.length ? Math.round(100 * d / ms.length) : 0}%"></i></div></div>`;
  };
  const list = engineMissions();
  const eng = ENGINES.find(e => e.id === state.engine);
  const done = list.filter(m => state.solved[m.id]).length;
  const diagDone = list.filter(m => state.diagnosed[m.id] === 'right').length;
  const dueCount = dueCards(state.recall, state.solved, missions, Date.now(), 'all').length;
  const domainRows = QUIZ_TOPICS.filter(t => t.id !== 'all')
    .map(t => ({ topic: t, ms: list.filter(m => topicForMission(m) === t.id) }))
    .filter(x => x.ms.length > 0);
  const others = ENGINES.filter(e => e.id !== state.engine);
  const syncUser = sqlSyncClient && sqlSyncClient.getUser();
  const syncSummary = syncUser
    ? `Cloud sync active as <b>${esc(syncUser.email || 'signed-in user')}</b> (shared session across all workspaces).`
    : 'Progress is saved in this browser. Export a JSON backup anytime or sign in to sync across devices.';
  $('progress').innerHTML = `
    <span class="eyebrow">${esc(eng ? eng.label : '')}</span>
    <p class="big">${done}<small> / ${list.length} missions solved · ${diagDone}/${list.length} diagnosed</small></p>
    <div class="box">
      <div class="label-row"><span class="label">Spaced recall &amp; Test knowledge</span><span class="count">${dueCount} due</span></div>
      <p class="muted" style="margin:0 0 8px">Solved mission diagnose cards enter spaced review automatically (1d → 3d → 7d → 14d → 30d), or drill ${allCardsForTopic('all', missions, 'all').length} PostgreSQL &amp; SQL Server DBA exam questions.</p>
      <div class="actions">
        <button class="btn primary" id="btnProgressTestKnowledge" type="button">Test knowledge</button>
        <button class="btn" id="btnProgressRecall" type="button">${dueCount ? `Review ${dueCount} due card${dueCount === 1 ? '' : 's'}` : 'Recall &amp; quiz'}</button>
      </div>
    </div>
    ${domainRows.length ? `<div class="box"><span class="label">DBA domain mastery</span>${domainRows.map(x => row(x.topic.name, x.ms)).join('')}</div>` : ''}
    ${['basics', 'campaign'].map(part => { const gs = missionGroups().filter(g => g.part === part); return gs.length ? `<div class="box"><span class="label">${esc(PART_TITLE[part])}</span>${gs.map(g => row(g.title, g.missions)).join('')}</div>` : ''; }).join('')}
    <div class="box"><span class="label">Other engines</span>
      ${others.map(e => row(e.label, missions[e.id] || [])).join('')}</div>
    <div class="box">
      <div class="label-row"><span class="label">Backup &amp; cloud sync</span><span class="count">${syncUser ? 'Cloud active' : 'Local'}</span></div>
      <p class="muted" style="margin:0 0 8px">${syncSummary}</p>
      <button class="btn" type="button" data-open-backup-sync>Open Backup &amp; cloud sync…</button>
    </div>`;
  const tkBtn = $('btnProgressTestKnowledge');
  if (tkBtn) tkBtn.onclick = () => openRecallDialog('quiz', 'practice');
  const prBtn = $('btnProgressRecall');
  if (prBtn) prBtn.onclick = () => openRecallDialog(dueCount ? 'due' : 'quiz');
  const syncBtn = $('progress').querySelector('[data-open-backup-sync]');
  if (syncBtn) syncBtn.onclick = openBackupSyncDialog;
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

function updateDiagBadge(m) {
  const b = $('diagBadge');
  if (!b || !m) return;
  const ok = state.diagnosed[m.id] === 'right';
  b.className = 'diag-badge' + (ok ? ' ok' : state.requireDiagnose ? ' warn' : '');
  b.textContent = ok ? '✓ Concept checked' : state.requireDiagnose ? 'Required in learning mode' : 'Optional check';
}

function renderBrief(m) {
  const level = LEVELS.find(l => l.id === m.level);
  const chapter = chapterOf(m);
  const inChapter = chapter ? engineMissions().filter(x => x.ch === chapter.id) : [];
  const first = chapter && inChapter[0] === m;
  const diagRight = state.diagnosed[m.id] === 'right';
  $('brief').innerHTML = `
    <span class="eyebrow">${chapter ? `Chapter ${chapter.n} · ${esc(chapter.name)}` : `Level ${level.id} · ${esc(level.name)}`}</span>
    ${chapter ? `<span class="chip" title="${esc(level.summary || '')}">Level ${level.id} · ${esc(level.name)}</span><span class="chip">Ticket ${inChapter.indexOf(m) + 1} of ${inChapter.length}</span>` : ''}
    <div class="tk-line"><span>${esc(m.ticket.id)}</span><span class="pri ${PRIORITY(m.ticket.priority)}">${esc(m.ticket.priority)}</span><span>${esc(m.ticket.from)}</span></div>
    <h1>${esc(m.title)}</h1>
    ${first ? `<div class="chapter-intro"><span class="label">Chapter ${chapter.n} · ${esc(chapter.topic)}</span>${rich(chapter.intro)}</div>` : chapter ? `<p class="continues">Continues from the previous ticket: everything fixed earlier in this chapter is already in place.</p>` : ''}
    <p class="story">${rich(m.story)}</p>
    <div class="ticket"><span class="label">The ticket</span><q>${esc(m.ticket.symptom)}</q></div>
    <div class="box objective"><span class="label">Objective</span>${rich(m.objective)}<p style="margin:8px 0 0"><button class="btn" type="button" data-topic-guide-mission="${esc(m.id)}" title="Notes on the subject of this mission: what it does, how it works, how and why to do it">Read about this</button></p></div>
    ${m.learn ? `<details class="box learn"${m.level === 0 ? ' open' : ''}><summary>Learn more · concept and example</summary><p>${rich(m.learn.concept)}</p><pre class="example">${esc(m.learn.example)}</pre></details>` : ''}
    <div class="box" id="diagnose">
      <div class="diag-head"><h2 class="box-title">Diagnose first · prove your understanding</h2><span class="diag-badge" id="diagBadge"></span></div>
      <p>${rich(m.diagnose.q)}</p>
      ${m.diagnose.options.map((o, i) => `<button class="opt${diagRight && i === m.diagnose.answer ? ' right' : ''}" data-opt="${i}">${rich(o)}</button>`).join('')}
      <div class="why" id="diagWhy"${diagRight ? '' : ' hidden'}>${diagRight ? '<b>Correct.</b> ' + rich(m.diagnose.because) : ''}</div></div>
    <div class="box"><div class="label-row"><span class="label">Hints</span><span class="count" id="hintCount">0 of ${m.hints.length} shown</span></div>
      <div id="hints"></div>
      <div class="actions"><button class="btn" id="hintBtn">Show a hint</button></div></div>
    <ul class="checks" id="checks" aria-live="polite"></ul>
    <div id="debrief"></div>`;
  updateDiagBadge(m);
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
    const ok = pick === m.diagnose.answer;
    document.querySelectorAll('#diagnose .opt').forEach((o, i) => {
      o.classList.toggle('right', i === m.diagnose.answer && ok);
      o.classList.toggle('wrong', i === pick && !ok);
    });
    if (ok) {
      state.diagnosed[m.id] = 'right';
      $('diagnose').classList.remove('need-diag');
    } else if (state.diagnosed[m.id] !== 'right') {
      state.diagnosed[m.id] = 'tried';
    }
    save();
    updateDiagBadge(m);
    renderProgress();
    $('diagWhy').hidden = false;
    $('diagWhy').innerHTML = (ok ? '<b>Correct.</b> ' : '<b>Not quite.</b> ') + rich(m.diagnose.because);
  });
  syncActionBar();
  updateNext();
  if (state.solved[m.id]) showDebrief(m);
}

function syncActionBar() {
  const inSandbox = Boolean(sandboxPreset);
  const hasMissions = engineMissions().length > 0;
  $('actionbar').hidden = !inSandbox && !hasMissions;
  $('checkBtn').hidden = inSandbox;
  $('resetBtn').hidden = inSandbox;
  $('sandboxResetBtn').hidden = !inSandbox;
  $('sandboxExitBtn').hidden = !inSandbox;
  if (inSandbox) $('nextBtn').hidden = true;
}

// The action bar lives outside the briefing so it stays pinned while the briefing scrolls.
$('checkBtn').onclick = () => { if (current && !sandboxPreset) serial(() => checkMission(current)); };
$('resetBtn').onclick = () => { if (current && !sandboxPreset) serial(() => seedMission(current, true)); };
$('nextBtn').onclick = () => { const n = nextMission(); if (n) openMission(n.id); };
$('sandboxResetBtn').onclick = () => { if (sandboxPreset) serial(() => seedSandbox(sandboxPreset, true)); };
$('sandboxExitBtn').onclick = () => exitSandbox();
$('btnSandbox').addEventListener('click', () => openSandbox());
if ($('btnMissionsSandbox')) $('btnMissionsSandbox').addEventListener('click', () => openSandbox());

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
  const diagNote = state.diagnosed[m.id] !== 'right' ? ' <span class="muted">Try the Diagnose question above to confirm why this works.</span>' : '';
  $('debrief').innerHTML = `<div class="solved"><b>Mission solved.</b>${timing} ${rich(m.debrief)}${diagNote}</div>` +
    (chapterDone && inChapter[inChapter.length - 1] === m ? `<div class="chapter-outro"><span class="label">Chapter ${chapter.n} complete</span>${rich(chapter.outro)}</div>` : '');
}

async function checkMission(m) {
  if (!engineReady()) return;
  if (state.requireDiagnose && state.diagnosed[m.id] !== 'right') {
    const diag = $('diagnose');
    if (diag) {
      diag.classList.add('need-diag');
      diag.scrollIntoView({ block: 'nearest' });
    }
    $('checks').innerHTML = '<li class="fail">✗ Answer the Diagnose question first<small>Learning mode is on: answer the concept check above before checking your work (or turn it off in Settings).</small></li>';
    showView('mission');
    return;
  }
  $('checkBtn').disabled = true;
  try {
    const res = m.engine === 'mssql' ? runMssqlChecks(sim, m.success) : await runChecks(db, m.success, { lastResult, executedStatements });
    $('checks').innerHTML = res.results.map(r =>
      `<li class="${r.ok ? 'pass' : 'fail'}">${r.ok ? '✓' : '✗'} ${esc(r.label)}${r.ok || !r.reason ? '' : `<small>${esc(r.reason)}</small>`}</li>`).join('');
    showView('mission');
    if (res.ok) {
      const took = stopClock(m);
      state.solved[m.id] = true;
      if (window.LSARecordAttempt) window.LSARecordAttempt.record('sql', m.id, { passed: true, ms: took });
      state.recall = syncSolvedToSchedule(state.recall, state.solved, Date.now());
      save();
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
  hideMistakeCoach();
  hideTabSuggest();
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
  await refreshPgSchema();
  lastResult = null;
  executedStatements.length = 0;
  if ($('checks')) $('checks').innerHTML = '';
  $('out').innerHTML = '';
  print(`<div class="note">${announce ? 'Mission reset. ' : ''}Connected to database "postgres" as user postgres. Type \\? for console help, \\dt to list tables.</div>`);
  setStatus(readyText, 'ready');
}

function engineSandboxPresets() {
  return (SANDBOX_PRESETS && SANDBOX_PRESETS[state.engine]) || [];
}

async function seedSandbox(preset, announce) {
  hideMistakeCoach();
  hideTabSuggest();
  if (state.engine === 'mssql') {
    sim = new MssqlServer();
    preset.setup(sim);
    $('out').innerHTML = '';
    print(`<div class="note">${announce ? 'Sandbox reset. ' : ''}Practice Sandbox · ${esc(preset.name)} (${esc(sim.serverName)}). Mission XP is paused here — experiment freely.</div>`);
    setPrompt();
    setStatus(MS_READY + ' · sandbox', 'ready');
    setConsoleEnabled(true);
    return;
  }
  if (!ready) return;
  setPrompt();
  setStatus('Loading sandbox preset…');
  await resetDatabase(db);
  await runSeed(db, preset.seed);
  await refreshPgSchema();
  lastResult = null;
  $('out').innerHTML = '';
  print(`<div class="note">${announce ? 'Sandbox reset. ' : ''}Practice Sandbox · ${esc(preset.name)}. Mission XP and checks are paused — experiment freely or open Schema &amp; plan.</div>`);
  setStatus(readyText + ' · sandbox', 'ready');
  setConsoleEnabled(true);
}

function openSandbox(presetId) {
  closeMenus();
  const presets = engineSandboxPresets();
  if (!presets.length) return showPlanned();
  const preset = presets.find(p => p.id === presetId) || presets[0];
  clearInterval(clock.timer);
  clock = { id: null, start: 0, timer: null };
  current = null;
  sandboxPreset = preset;
  renderMissionList();
  $('brief').innerHTML = `
    <span class="eyebrow">${isMs() ? 'SQL Server · Practice Sandbox' : 'PostgreSQL · Practice Sandbox'}</span>
    <h1>${esc(preset.name)}</h1>
    <div class="sandbox-banner">
      <span class="label">Free-form lab mode</span>
      <p style="margin:0 0 8px">${rich(preset.summary)}</p>
      <p class="muted" style="margin:0">Nothing here changes your solved missions, spaced recall queue, or XP. Use <b>Reset sandbox</b> anytime or click <b>Back to missions</b> when ready.</p>
    </div>
    <div class="box">
      <span class="label">Sandbox preset</span>
      <div class="sandbox-select-row">
        <select id="sandboxSelect" aria-label="Choose sandbox preset">${presets.map(p => `<option value="${esc(p.id)}"${p.id === preset.id ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
      </div>
      <span class="label">Starter queries · click to stage in console</span>
      <div class="prep-row">${preset.starters.map(s => `<button class="btn sm" type="button" data-prep-sql="${esc(s.sql)}">${esc(s.label)}</button>`).join('')}</div>
    </div>
    <div class="box">
      <span class="label">Helpful tools</span>
      <p class="muted" style="margin:0">Open <b>Schema &amp; plan</b> above the console to browse loaded tables/backups or run the PostgreSQL <b>EXPLAIN</b> plan analyzer, or open <b>Help &amp; settings → Console reference</b> for copy-ready DBA patterns.</p>
    </div>`;
  $('sandboxSelect').onchange = () => openSandbox($('sandboxSelect').value);
  bindPrepButtons($('brief'));
  syncActionBar();
  showView('mission');
  $('viewMission').scrollTop = 0;
  serial(() => seedSandbox(preset, false));
}

function exitSandbox() {
  sandboxPreset = null;
  syncActionBar();
  openStartMission();
}

function openMission(id) {
  const m = engineMissions().find(x => x.id === id);
  if (!m) return;
  sandboxPreset = null;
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
  sandboxPreset = null;
  const eng = ENGINES.find(e => e.id === state.engine);
  $('brief').innerHTML = `<div class="planned"><h1>${esc(eng.label)}</h1><p>${esc(eng.note)}</p><p>No missions are available for this engine yet.</p></div>`;
  $('out').innerHTML = '';
  syncActionBar();
  showView('mission');
  setConsoleEnabled(false);
}

$('engine').addEventListener('change', () => {
  state.engine = $('engine').value; save();
  current = null;
  sandboxPreset = null;
  renderMissionList();
  syncActionBar();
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
function updateRecallBadge() {
  state.recall = syncSolvedToSchedule(state.recall, state.solved, Date.now());
  const due = dueCards(state.recall, state.solved, missions, Date.now(), 'all').length;
  for (const id of ['recallBadge', 'menuDueBadge']) {
    const el = $(id);
    if (!el) continue;
    el.hidden = due === 0;
    el.textContent = String(due);
  }
}
function updateStats() {
  const xp = totalXp();
  $('xp').textContent = xp;
  $('rank').textContent = RANKS.filter(r => xp >= r[0]).pop()[1];
  $('btnTimer').textContent = `Speed tracker: ${state.timer ? 'on' : 'off'}`;
  $('clockStat').hidden = !state.timer;
  updateRecallBadge();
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
$('dlg').addEventListener('close', () => { stopSqlQuizTimer(); if (dialogReturn && dialogReturn.focus) dialogReturn.focus(); });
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
// Each workspace keeps its own theme; the Linux workspace uses 'lsa-theme'.
const THEME_KEY = 'lsa-theme-sql';
const currentTheme = () => { try { return localStorage.getItem(THEME_KEY) || ''; } catch (_) { return ''; } };
function applyTheme(id) {
  if (id) document.documentElement.setAttribute('data-theme', id); else document.documentElement.removeAttribute('data-theme');
  try { localStorage.setItem(THEME_KEY, id); } catch (_) { /* storage may be unavailable */ }
}
function settingsBody() {
  const cur = currentTheme();
  return `<p><b>Theme</b> <span class="muted">· this workspace only</span></p>
    <div class="tm-grid" role="radiogroup" aria-label="Theme">${THEMES.map(t =>
      `<button class="tm-row${t.id === cur ? ' sel' : ''}" type="button" role="radio" aria-checked="${t.id === cur}" data-th="${esc(t.id)}"><span class="tm-sw" style="background:${t.bg}"><i style="background:${t.dot}"></i></span>${esc(t.name)}</button>`).join('')}</div>
    <p><b>Learning mode</b></p>
    <label class="choice"><input type="checkbox" id="setRequireDiagnose" ${state.requireDiagnose ? 'checked' : ''}> Require answering Diagnose first before checking your work</label>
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
  if (ev.target.id === 'setRequireDiagnose') {
    state.requireDiagnose = ev.target.checked; save();
    if (current) updateDiagBadge(current);
    return;
  }
  if (ev.target.id !== 'setTimer') return;
  state.timer = ev.target.checked; save(); updateStats();
  if (current) startClock(current);
});
// Another window of this workspace changed the theme.
window.addEventListener('storage', ev => { if (ev.key === THEME_KEY) applyTheme(ev.newValue || ''); });

// Console reference: searchable SQL & DBA cheatsheet, console help, and keyboard shortcuts.
function renderRefPatterns(query, engineFilter) {
  const q = (query || '').trim().toLowerCase();
  const list = (SQL_PATTERNS || []).filter(p => {
    if (engineFilter !== 'all' && p.engine !== engineFilter) return false;
    if (!q) return true;
    return [p.title, p.category, p.sql, p.note, p.engine].join(' ').toLowerCase().includes(q);
  });
  if (!list.length) return '<p class="muted">No SQL patterns match that filter.</p>';
  return list.map(p => `
    <div class="ref-card">
      <div class="ref-card-head">
        <span><span class="recall-pill">${p.engine === 'mssql' ? 'SQL Server' : 'PostgreSQL'}</span> <span class="recall-pill">${esc(p.category)}</span> <b>${esc(p.title)}</b></span>
        <button class="btn sm" type="button" data-prep-sql="${esc(p.sql)}">Stage in console</button>
      </div>
      <pre class="example">${esc(p.sql)}</pre>
      <p class="ref-card-note">${esc(p.note)}</p>
    </div>`).join('');
}

$('btnConsoleRef').addEventListener('click', () => {
  const pgHelp = translate('\\?').text;
  const msHelp = new MssqlServer().run('HELP')[0].text;
  const first = isMs() ? ['SQL Server (simulated)', msHelp, 'PostgreSQL (psql)', pgHelp] : ['PostgreSQL (psql)', pgHelp, 'SQL Server (simulated)', msHelp];
  const initEngine = 'all';
  openDialog('Console reference & SQL cheatsheet', `
    <p><b>DBA pattern cheatsheet</b> <span class="muted">· filter by keyword or engine, then stage SQL into the console</span></p>
    <div class="ref-filter">
      <input id="refFilterInput" type="search" placeholder="Filter patterns (e.g. NOT EXISTS, SAVEPOINT, BACKUP, CHECKSUM)…" aria-label="Filter SQL patterns">
      <select id="refEngineFilter" aria-label="Filter patterns by engine">
        <option value="all" selected>Both engines</option>
        <option value="postgres">PostgreSQL</option>
        <option value="mssql">SQL Server</option>
      </select>
    </div>
    <div class="ref-cards" id="refPatternsList">${renderRefPatterns('', initEngine)}</div>
    <p><b>Keys</b></p>
    <div class="keys"><kbd>Enter</kbd><span>Run what you typed</span><kbd>Shift</kbd><span>+ <kbd>Enter</kbd> adds a new line</span><kbd>Tab</kbd><span>Complete SQL keywords, meta-commands, tables and columns</span><kbd>↑</kbd> <kbd>↓</kbd><span>Recall earlier commands (on a single-line input)</span><kbd>Ctrl</kbd><span>+ <kbd>L</kbd> clears console output</span></div>
    <p><b>${first[0]}</b> <span class="muted">· the engine selected now</span></p><pre class="ref">${esc(first[1])}</pre>
    <p><b>${first[2]}</b></p><pre class="ref">${esc(first[3])}</pre>`);
  bindPrepButtons($('dlgBody'));
  const refreshRef = () => {
    const box = $('refPatternsList');
    if (!box) return;
    box.innerHTML = renderRefPatterns($('refFilterInput').value, $('refEngineFilter').value);
    bindPrepButtons(box);
  };
  if ($('refFilterInput')) $('refFilterInput').addEventListener('input', refreshRef);
  if ($('refEngineFilter')) $('refEngineFilter').addEventListener('change', refreshRef);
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

// ---------- Recall & Quiz (Practice + Timed Mock) ----------
let recallUi = { mode: 'due', quizStyle: 'practice', topic: 'all', engine: 'all', count: 6, deck: [], idx: 0, score: 0, answered: false, answers: {}, flagged: new Set(), submitted: false, startedAt: 0, remainingSec: 0, elapsedSec: 0, reviewFilter: 'all' };
let sqlQuizTimer = null;
function stopSqlQuizTimer() {
  if (sqlQuizTimer) { clearInterval(sqlQuizTimer); sqlQuizTimer = null; }
}
function fmtSqlClock(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
function startSqlQuizDeck() {
  stopSqlQuizTimer();
  const limit = Number(recallUi.count) || 6;
  recallUi.deck = buildQuizDeck({ topic: recallUi.topic, engine: recallUi.engine, missionsObj: missions, solvedMap: state.solved, schedule: state.recall, limit });
  recallUi.idx = 0;
  recallUi.score = 0;
  recallUi.answered = false;
  recallUi.answers = {};
  recallUi.flagged = new Set();
  recallUi.submitted = false;
  recallUi.startedAt = Date.now();
  recallUi.elapsedSec = 0;
  recallUi.reviewFilter = 'all';
  recallUi.remainingSec = recallUi.quizStyle === 'mock' ? Math.max(180, recallUi.deck.length * 60) : 0;
  if (recallUi.quizStyle === 'mock' && recallUi.deck.length) {
    sqlQuizTimer = setInterval(() => {
      if (recallUi.mode !== 'quiz' || recallUi.quizStyle !== 'mock' || recallUi.submitted) { stopSqlQuizTimer(); return; }
      recallUi.remainingSec = Math.max(0, recallUi.remainingSec - 1);
      const tEl = $('sqlQzTimer');
      if (tEl) {
        tEl.textContent = fmtSqlClock(recallUi.remainingSec);
        tEl.classList.toggle('warn', recallUi.remainingSec <= 60);
      }
      if (recallUi.remainingSec <= 0) submitSqlMock();
    }, 1000);
  }
}
function submitSqlMock() {
  if (recallUi.submitted) return;
  stopSqlQuizTimer();
  recallUi.submitted = true;
  recallUi.elapsedSec = Math.max(1, Math.round((Date.now() - recallUi.startedAt) / 1000));
  let score = 0;
  for (const card of recallUi.deck) {
    const pick = recallUi.answers[card.id];
    const ok = Number.isInteger(pick) && pick === card.answer;
    if (ok) score++;
    if (state.recall && state.recall.cards && state.recall.cards[card.id] && Number.isInteger(pick)) {
      state.recall = recordReview(state.recall, card.id, ok, Date.now());
    }
  }
  recallUi.score = score;
  recallUi.idx = recallUi.deck.length;
  recallUi.reviewFilter = score < recallUi.deck.length ? 'missed' : 'all';
  const pct = recallUi.deck.length ? Math.round((score / recallUi.deck.length) * 100) : 0;
  state.quizHistory = [{ mode: 'mock', topic: recallUi.topic, engine: recallUi.engine, score, total: recallUi.deck.length, pct, elapsedSec: recallUi.elapsedSec, at: Date.now() }, ...(state.quizHistory || [])].slice(0, 15);
  save();
  updateRecallBadge();
  renderRecallDialog();
}

function stageLabel(entry) {
  if (!entry || !entry.stage) return 'New review';
  const days = [1, 3, 7, 14, 30][Math.min(entry.stage - 1, 4)];
  return `Stage ${entry.stage} · ${days}d interval`;
}

function renderRecallDialog() {
  const dueList = dueCards(state.recall, state.solved, missions, Date.now(), 'all');
  const tabsHtml = `
    <div class="dlg-tabs" role="tablist" aria-label="Recall modes">
      <button class="btn sm" id="tabRecallDue" type="button" aria-pressed="${recallUi.mode === 'due'}">Due recall (${dueList.length})</button>
      <button class="btn sm" id="tabRecallQuiz" type="button" aria-pressed="${recallUi.mode === 'quiz' && recallUi.quizStyle !== 'mock'}">Topic quiz</button>
      <button class="btn sm" id="tabRecallMock" type="button" aria-pressed="${recallUi.mode === 'quiz' && recallUi.quizStyle === 'mock'}">Timed mock exam</button>
    </div>`;

  let inner = '';
  if (recallUi.mode === 'due') {
    stopSqlQuizTimer();
    if (!dueList.length) {
      inner = `
        <p>No solved-mission cards are due for spaced review right now.</p>
        <p class="muted">As you solve missions, their concept checks join your review queue on a 1d → 3d → 7d → 14d → 30d schedule. You can also drill anytime in Topic quiz or Timed mock exam.</p>
        <div class="actions"><button class="btn primary" id="switchQuizBtn" type="button">Open Topic quiz</button><button class="btn" id="switchMockBtn" type="button">Start Timed mock exam</button></div>`;
    } else {
      const card = dueList[0];
      const entry = (state.recall && state.recall.cards && state.recall.cards[card.id]) || { stage: 0, lapses: 0 };
      inner = `
        <div class="recall-meta">
          <span><span class="recall-pill">${card.engine === 'mssql' ? 'SQL Server' : 'PostgreSQL'}</span> <span class="recall-pill">${esc(card.ticketId)}</span> <span class="recall-pill">${esc(stageLabel(entry))}</span>${entry.lapses ? ` <span class="recall-pill">Lapses: ${entry.lapses}</span>` : ''}</span>
          <span>${dueList.length} due</span>
        </div>
        <p><b>${esc(card.title)}</b></p>
        <p>${rich(card.q)}</p>
        <div id="recallOpts">${card.options.map((o, i) => `<button class="opt" type="button" data-recall-opt="${i}">${rich(o)}</button>`).join('')}</div>
        <div class="why" id="recallWhy" hidden></div>
        <div class="actions" id="recallNextWrap" hidden><button class="btn primary" id="recallNextBtn" type="button">Next due card →</button></div>`;
    }
  } else {
    if (!recallUi.deck.length && !recallUi.answered && recallUi.idx === 0) startSqlQuizDeck();
    const isMock = recallUi.quizStyle === 'mock';
    const controls = `
      <div class="quiz-bar">
        <select id="quizTopic" aria-label="Quiz topic">${QUIZ_TOPICS.map(t => `<option value="${esc(t.id)}"${t.id === recallUi.topic ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
        <select id="quizEngine" aria-label="Quiz engine">
          <option value="all"${recallUi.engine === 'all' ? ' selected' : ''}>Both engines</option>
          <option value="postgres"${recallUi.engine === 'postgres' ? ' selected' : ''}>PostgreSQL</option>
          <option value="mssql"${recallUi.engine === 'mssql' ? ' selected' : ''}>SQL Server</option>
        </select>
        <select id="quizCount" aria-label="Question count">
          <option value="6"${recallUi.count === 6 ? ' selected' : ''}>6 questions</option>
          <option value="12"${recallUi.count === 12 ? ' selected' : ''}>12 questions</option>
          <option value="20"${recallUi.count === 20 ? ' selected' : ''}>20 questions</option>
          <option value="25"${recallUi.count === 25 ? ' selected' : ''}>25 questions</option>
          <option value="40"${recallUi.count === 40 ? ' selected' : ''}>40 questions</option>
          <option value="60"${recallUi.count === 60 ? ' selected' : ''}>60 questions</option>
        </select>
        <button class="btn" id="quizNewBtn" type="button">${isMock ? 'Restart mock' : 'New deck'}</button>
      </div>`;
    if (!recallUi.deck.length) {
      inner = controls + `<p class="muted">No quiz questions match that filter yet. Pick "Both engines" or "All DBA topics".</p>`;
    } else if (recallUi.idx >= recallUi.deck.length || recallUi.submitted) {
      stopSqlQuizTimer();
      const pct = Math.round((recallUi.score / recallUi.deck.length) * 100);
      let reviewHtml = '';
      if (isMock) {
        const items = recallUi.deck.map((c, idx) => ({ c, idx, pick: recallUi.answers[c.id], ok: Number.isInteger(recallUi.answers[c.id]) && recallUi.answers[c.id] === c.answer }));
        const filtered = items.filter(it => recallUi.reviewFilter === 'missed' ? !it.ok : recallUi.reviewFilter === 'flagged' ? recallUi.flagged.has(it.c.id) : true);
        reviewHtml = `
          <div class="actions" style="margin-top:10px">
            <button class="btn sm${recallUi.reviewFilter === 'all' ? ' primary' : ''}" type="button" data-sql-rev="all">All (${items.length})</button>
            <button class="btn sm${recallUi.reviewFilter === 'missed' ? ' primary' : ''}" type="button" data-sql-rev="missed">Missed (${items.filter(x => !x.ok).length})</button>
            <button class="btn sm${recallUi.reviewFilter === 'flagged' ? ' primary' : ''}" type="button" data-sql-rev="flagged">Flagged (${recallUi.flagged.size})</button>
          </div>
          ${filtered.map(({ c, idx, pick, ok }) => `
            <div class="quiz-rev-card ${ok ? 'is-good' : 'is-bad'}">
              <div class="recall-meta"><span>${ok ? '✓ Correct' : '✗ Incorrect'} · Q${idx + 1} · ${esc(c.title)}</span><span>${c.engine === 'mssql' ? 'SQL Server' : 'PostgreSQL'}</span></div>
              <p><b>${rich(c.q)}</b></p>
              <p class="muted">Your answer: ${rich(Number.isInteger(pick) ? c.options[pick] : 'Unanswered')}</p>
              ${!ok ? `<p class="muted">Correct answer: ${rich(c.options[c.answer])}</p>` : ''}
              <p>${rich(c.because)}</p>
            </div>`).join('')}`;
      }
      inner = controls + `
        <div class="solved"><b>${isMock ? 'Timed mock complete.' : 'Quiz complete.'}</b> You answered <b>${recallUi.score} of ${recallUi.deck.length} (${pct}%)</b> correctly${isMock ? ` in ${fmtSqlClock(recallUi.elapsedSec)}` : ''}.</div>
        <div class="actions"><button class="btn primary" id="quizNewBtnDone" type="button">${isMock ? 'Start new mock exam' : 'Start another deck'}</button><button class="btn" id="quizStudyGuideBtn" type="button">Open SQL Topic guide</button></div>
        ${reviewHtml}`;
    } else if (isMock) {
      const card = recallUi.deck[recallUi.idx];
      const picked = Number.isInteger(recallUi.answers[card.id]) ? recallUi.answers[card.id] : null;
      const isFlagged = recallUi.flagged.has(card.id);
      const answeredCount = Object.keys(recallUi.answers).length;
      const navHtml = recallUi.deck.map((item, idx) => {
        const cls = [
          idx === recallUi.idx ? 'is-current' : '',
          Number.isInteger(recallUi.answers[item.id]) ? 'is-answered' : '',
          recallUi.flagged.has(item.id) ? 'is-flagged' : ''
        ].filter(Boolean).join(' ');
        return `<button type="button" class="${cls}" data-sql-jump="${idx}" aria-label="Question ${idx + 1}">${idx + 1}</button>`;
      }).join('');
      inner = controls + `
        <div class="recall-meta">
          <span><span class="recall-pill">${card.engine === 'mssql' ? 'SQL Server' : 'PostgreSQL'}</span> <span class="recall-pill">${esc(card.title)}</span> (${answeredCount}/${recallUi.deck.length} answered)</span>
          <span class="quiz-timer${recallUi.remainingSec <= 60 ? ' warn' : ''}" id="sqlQzTimer" aria-label="Time remaining">${fmtSqlClock(recallUi.remainingSec)}</span>
        </div>
        <p>${rich(card.q)}</p>
        <div id="quizOpts">${card.options.map((o, i) => `<button class="opt${picked === i ? ' sel' : ''}" type="button" data-quiz-opt="${i}" aria-pressed="${picked === i}">${rich(o)}</button>`).join('')}</div>
        <div class="actions">
          <button class="btn" id="sqlMockPrev" type="button"${recallUi.idx === 0 ? ' disabled' : ''}>← Previous</button>
          <button class="btn" id="sqlMockFlag" type="button">${isFlagged ? '★ Flagged' : '☆ Flag'}</button>
          ${recallUi.idx + 1 < recallUi.deck.length
            ? '<button class="btn primary" id="sqlMockNext" type="button">Next question →</button>'
            : '<button class="btn primary" id="sqlMockSubmit" type="button">Submit mock</button>'}
          <button class="btn" id="sqlMockFinish" type="button">Finish &amp; score</button>
        </div>
        <div class="quiz-nav" aria-label="Question navigator">${navHtml}</div>`;
    } else {
      const card = recallUi.deck[recallUi.idx];
      inner = controls + `
        <div class="recall-meta">
          <span><span class="recall-pill">${card.engine === 'mssql' ? 'SQL Server' : 'PostgreSQL'}</span> <span class="recall-pill">${esc(card.title)}</span></span>
          <span>Card ${recallUi.idx + 1} of ${recallUi.deck.length} · Score ${recallUi.score}</span>
        </div>
        <p>${rich(card.q)}</p>
        <div id="quizOpts">${card.options.map((o, i) => `<button class="opt" type="button" data-quiz-opt="${i}">${rich(o)}</button>`).join('')}</div>
        <div class="why" id="quizWhy" hidden></div>
        <div class="actions" id="quizNextWrap" hidden><button class="btn primary" id="quizNextBtn" type="button">${recallUi.idx + 1 >= recallUi.deck.length ? 'Finish quiz' : 'Next question →'}</button></div>`;
    }
  }

  openDialog('Recall & quiz', tabsHtml + inner);
  $('tabRecallDue').onclick = () => { recallUi.mode = 'due'; renderRecallDialog(); };
  $('tabRecallQuiz').onclick = () => {
    recallUi.mode = 'quiz';
    recallUi.quizStyle = 'practice';
    startSqlQuizDeck();
    renderRecallDialog();
  };
  $('tabRecallMock').onclick = () => {
    recallUi.mode = 'quiz';
    recallUi.quizStyle = 'mock';
    if (recallUi.count < 12) recallUi.count = 12;
    startSqlQuizDeck();
    renderRecallDialog();
  };
  if ($('switchQuizBtn')) $('switchQuizBtn').onclick = () => { $('tabRecallQuiz').click(); };
  if ($('switchMockBtn')) $('switchMockBtn').onclick = () => { $('tabRecallMock').click(); };

  if (recallUi.mode === 'due' && dueList.length) {
    const card = dueList[0];
    let locked = false;
    $('recallOpts').addEventListener('click', ev => {
      const btn = ev.target.closest('[data-recall-opt]');
      if (!btn || locked) return;
      locked = true;
      const pick = Number(btn.dataset.recallOpt);
      const ok = pick === card.answer;
      document.querySelectorAll('#recallOpts .opt').forEach((o, i) => {
        o.classList.toggle('right', i === card.answer);
        o.classList.toggle('wrong', i === pick && !ok);
      });
      state.recall = recordReview(state.recall, card.id, ok, Date.now());
      save();
      updateRecallBadge();
      renderProgress();
      const updated = state.recall.cards[card.id];
      const nextDays = ok ? [1, 3, 7, 14, 30][Math.min(Math.max(0, updated.stage - 1), 4)] : 1;
      $('recallWhy').hidden = false;
      $('recallWhy').innerHTML = `${ok ? '<b>Correct.</b> ' : '<b>Missed — interval reset to 1 day.</b> '}${rich(card.because)} <span class="muted">(Next review in ${nextDays} day${nextDays === 1 ? '' : 's'}.)</span>`;
      $('recallNextWrap').hidden = false;
    });
    $('recallNextBtn').onclick = () => renderRecallDialog();
  } else if (recallUi.mode === 'quiz') {
    const restart = () => {
      recallUi.topic = $('quizTopic') ? $('quizTopic').value : recallUi.topic;
      recallUi.engine = $('quizEngine') ? $('quizEngine').value : recallUi.engine;
      recallUi.count = $('quizCount') ? Number($('quizCount').value) : recallUi.count;
      startSqlQuizDeck();
      renderRecallDialog();
    };
    if ($('quizTopic')) $('quizTopic').onchange = restart;
    if ($('quizEngine')) $('quizEngine').onchange = restart;
    if ($('quizCount')) $('quizCount').onchange = restart;
    if ($('quizNewBtn')) $('quizNewBtn').onclick = restart;
    if ($('quizNewBtnDone')) $('quizNewBtnDone').onclick = restart;
    if ($('quizStudyGuideBtn')) $('quizStudyGuideBtn').onclick = () => {
      closeDialog();
      if (window.TopicGuide && window.TopicGuide.open) window.TopicGuide.open({});
    };
    $('dlgBody').querySelectorAll('[data-sql-rev]').forEach(btn => { btn.onclick = () => { recallUi.reviewFilter = btn.dataset.sqlRev; renderRecallDialog(); }; });
    if (recallUi.deck.length && recallUi.idx < recallUi.deck.length && !recallUi.submitted) {
      const card = recallUi.deck[recallUi.idx];
      if (recallUi.quizStyle === 'mock') {
        $('quizOpts').addEventListener('click', ev => {
          const btn = ev.target.closest('[data-quiz-opt]');
          if (!btn) return;
          recallUi.answers[card.id] = Number(btn.dataset.quizOpt);
          renderRecallDialog();
        });
        if ($('sqlMockPrev')) $('sqlMockPrev').onclick = () => { if (recallUi.idx > 0) { recallUi.idx--; renderRecallDialog(); } };
        if ($('sqlMockFlag')) $('sqlMockFlag').onclick = () => { if (recallUi.flagged.has(card.id)) recallUi.flagged.delete(card.id); else recallUi.flagged.add(card.id); renderRecallDialog(); };
        if ($('sqlMockNext')) $('sqlMockNext').onclick = () => { recallUi.idx++; renderRecallDialog(); };
        if ($('sqlMockSubmit')) $('sqlMockSubmit').onclick = submitSqlMock;
        if ($('sqlMockFinish')) $('sqlMockFinish').onclick = submitSqlMock;
        $('dlgBody').querySelectorAll('[data-sql-jump]').forEach(btn => { btn.onclick = () => { recallUi.idx = Number(btn.dataset.sqlJump); renderRecallDialog(); }; });
      } else {
        let locked = false;
        $('quizOpts').addEventListener('click', ev => {
          const btn = ev.target.closest('[data-quiz-opt]');
          if (!btn || locked) return;
          locked = true;
          recallUi.answered = true;
          const pick = Number(btn.dataset.quizOpt);
          const ok = pick === card.answer;
          if (ok) recallUi.score += 1;
          document.querySelectorAll('#quizOpts .opt').forEach((o, i) => {
            o.classList.toggle('right', i === card.answer);
            o.classList.toggle('wrong', i === pick && !ok);
          });
          if (state.recall && state.recall.cards && state.recall.cards[card.id]) {
            state.recall = recordReview(state.recall, card.id, ok, Date.now());
            save();
            updateRecallBadge();
          }
          $('quizWhy').hidden = false;
          $('quizWhy').innerHTML = (ok ? '<b>Correct.</b> ' : '<b>Not quite.</b> ') + rich(card.because);
          $('quizNextWrap').hidden = false;
        });
        $('quizNextBtn').onclick = () => { recallUi.idx += 1; recallUi.answered = false; renderRecallDialog(); };
      }
    }
  }
}

function openRecallDialog(mode, style) {
  recallUi.mode = mode || 'due';
  if (style) recallUi.quizStyle = style;
  if (recallUi.mode === 'quiz' && !recallUi.deck.length) startSqlQuizDeck();
  renderRecallDialog();
}

if ($('btnTestKnowledge')) $('btnTestKnowledge').addEventListener('click', () => openRecallDialog('quiz', 'practice'));
$('btnRecallReview').addEventListener('click', () => openRecallDialog('due'));

function defaultPlanQuery(tables) {
  const fromHist = [...history].reverse().find(h => /^\s*(?:with\s+[\s\S]+?\bselect\b|select\b)/i.test(String(h || '').trim()));
  if (fromHist) return fromHist.trim();
  if (current && current.success) {
    const p = current.success.find(c => c.query || c.reference);
    if (p) return (p.query || p.reference).trim() + ';';
  }
  return tables && tables.length ? `SELECT * FROM ${tables[0]} LIMIT 20;` : 'SELECT 1;';
}

function sanitizeExplainTarget(raw) {
  let q = String(raw || '').trim();
  q = q.replace(/^\s*explain\s*(?:\([^)]*\))?\s*/i, '').replace(/;\s*$/, '').trim();
  if (!q) return { error: 'Enter a SELECT query to analyze.' };
  if (/;/.test(q)) return { error: 'Analyze one SELECT statement at a time (no multiple semicolons).' };
  if (/^\s*(insert|update|delete|drop|alter|create|truncate|grant|revoke|begin|commit|rollback|vacuum)\b/i.test(q)) {
    return { error: 'EXPLAIN analyzer only inspects read-only SELECT / WITH queries so live tables are not altered.' };
  }
  if (!/^\s*(select|with)\b/i.test(q)) {
    return { error: 'Query must start with SELECT or WITH.' };
  }
  return { sql: q };
}

function renderPlanResultHtml(summary) {
  if (!summary || !summary.nodes.length) return '<p class="muted">No plan nodes returned.</p>';
  const head = `<div class="recall-meta"><span><b>Estimated total cost:</b> ${summary.totalCost != null ? summary.totalCost : 'n/a'}${summary.executionMs != null ? ` · <b>Exec:</b> ${summary.executionMs} ms` : ''}</span><span>${summary.nodes.length} plan step${summary.nodes.length === 1 ? '' : 's'}</span></div>`;
  const nodes = summary.nodes.map(n => {
    const pad = n.depth * 14;
    const cls = ['seq', 'index', 'sort'].includes(n.kind) ? ' ' + n.kind : '';
    const detail = [n.relation ? `on ${n.relation}` : '', n.indexName ? `via ${n.indexName}` : '', n.filter ? `filter ${n.filter}` : ''].filter(Boolean).join(' · ');
    return `<div class="plan-node${cls}" style="margin-left:${pad}px"><span><b>${esc(n.type)}</b>${detail ? ' · ' + esc(detail) : ''}</span><span>${n.planRows != null ? `~${n.planRows} rows` : ''}${n.totalCost != null ? ` · cost ${n.totalCost}` : ''}</span></div>`;
  }).join('');
  const warns = summary.warnings.map(w => `<div class="plan-warn">${esc(w)}</div>`).join('');
  return `<div class="plan-box">${head}${nodes}${warns}</div>`;
}

function bindPrepButtons(container) {
  container.querySelectorAll('[data-prep-sql]').forEach(btn => {
    btn.onclick = () => {
      $('sql').value = btn.dataset.prepSql;
      closeDialog();
      $('sql').focus();
    };
  });
}

async function openSchemaDialog() {
  if (!engineReady()) {
    openDialog('Schema & plan', '<p class="muted">PostgreSQL is still starting up in this browser. Try again once the console shows ready.</p>');
    return;
  }
  if (isMs()) {
    if (!sim) return;
    const dbs = [...sim.databases.values()];
    const logins = [...sim.logins.values()];
    const curDb = sim.db(sim.currentDb);
    const dbHtml = dbs.map(d => {
      const owner = (sim.loginBySid(d.ownerSid) || {}).name || 'sa';
      const rowsDesc = d.rows && Object.keys(d.rows).length ? Object.entries(d.rows).map(([t, n]) => `${t}: ${n} rows`).join(', ') : '';
      return `<div class="schema-card">
        <div class="schema-card-head"><strong>${esc(d.name)}</strong><span class="recall-pill">${esc(d.state)} · ${esc(d.recovery)}${d.containment && d.containment !== 'NONE' ? ' · ' + esc(d.containment) : ''}</span></div>
        <div class="muted">Owner: <code>${esc(owner)}</code> · Log reuse wait: <code>${esc(d.logReuseWait || 'NOTHING')}</code>${rowsDesc ? ` · Tables: ${esc(rowsDesc)}` : ''}</div>
        <div class="prep-row"><button class="btn sm" type="button" data-prep-sql="${esc(`USE ${d.name};`)}">Stage USE ${esc(d.name)}</button></div>
      </div>`;
    }).join('');
    const loginHtml = logins.map(l => {
      const roles = l.roles ? [...l.roles] : [];
      return `<li><span class="col-name">${esc(l.name)} ${l.disabled ? '(DISABLED)' : ''}</span><span>${roles.length ? roles.join(', ') : 'public'}</span></li>`;
    }).join('');
    const usersHtml = curDb ? [...curDb.users.values()].map(u => {
      const uRoles = curDb.roleMembers ? [...curDb.roleMembers.entries()].filter(([, m]) => m.has(u.name.toLowerCase())).map(([r]) => r) : [];
      const auth = u.contained ? 'DATABASE' : u.withoutLogin ? 'NONE' : 'INSTANCE';
      return `<li><span class="col-name">${esc(u.name)} (${esc(auth)})</span><span>${uRoles.length ? uRoles.join(', ') : 'no fixed role'}</span></li>`;
    }).join('') : '';
    const backups = sim.backupset.slice(-8).reverse().map(b =>
      `<li><span class="col-name">${esc(b.database_name)} [${esc(b.type)}]${b.is_copy_only ? ' COPY_ONLY' : ''}${b.has_backup_checksums ? ' CHECKSUM' : ''}</span><span>${esc(b.physical_device_name || '')}</span></li>`
    ).join('');
    const certs = sim.certificates ? [...sim.certificates.values()] : [];
    const certsHtml = certs.map(c =>
      `<li><span class="col-name">${esc(c.name)}</span><span>${c.pvtKeyLastBackupDate ? 'Private key backed up' : 'No private key backup yet'}</span></li>`
    ).join('');
    const cfgHtml = Object.entries(sim.config || {}).map(([name, o]) =>
      `<li><span class="col-name">${esc(name)}</span><span>in_use=${esc(o.run)}${o.value !== o.run ? ` (configured=${esc(o.value)}, pending RECONFIGURE)` : ''}</span></li>`
    ).join('');
    openDialog('SQL Server instance & backup inspector', `
      <p class="muted">Live state of <code>${esc(sim.serverName)}</code> (current database: <code>${esc(sim.currentDb)}</code>). Staging buttons copy T-SQL into the input without running it.</p>
      <div class="box"><span class="label">Databases (${dbs.length})</span><div class="schema-grid">${dbHtml}</div>
        <div class="prep-row"><button class="btn sm" type="button" data-prep-sql="SELECT name, state_desc, recovery_model_desc, log_reuse_wait_desc FROM sys.databases;">Stage sys.databases query</button></div>
      </div>
      <div class="box"><span class="label">Instance logins</span><ul class="schema-cols">${loginHtml}</ul>
        ${usersHtml ? `<span class="label" style="margin-top:10px">Users in ${esc(curDb.name)}</span><ul class="schema-cols">${usersHtml}</ul>` : ''}
      </div>
      <div class="box"><span class="label">Instance configuration (sys.configurations)</span>
        <ul class="schema-cols">${cfgHtml}</ul>
        <div class="prep-row"><button class="btn sm" type="button" data-prep-sql="SELECT name, value, value_in_use FROM sys.configurations;">Stage sys.configurations query</button></div>
      </div>
      <div class="box"><span class="label">TDE certificates (sys.certificates · ${certs.length} loaded)</span>
        ${certsHtml ? `<ul class="schema-cols">${certsHtml}</ul>` : '<p class="muted" style="margin:0">No TDE certificates loaded on this instance.</p>'}
        <div class="prep-row"><button class="btn sm" type="button" data-prep-sql="SELECT * FROM sys.certificates;">Stage sys.certificates query</button></div>
      </div>
      <div class="box"><span class="label">Recent msdb.dbo.backupset entries (${sim.backupset.length} total)</span>
        ${backups ? `<ul class="schema-cols">${backups}</ul>` : '<p class="muted" style="margin:0">No backups recorded yet.</p>'}
        <div class="prep-row"><button class="btn sm" type="button" data-prep-sql="SELECT database_name, type, is_copy_only, has_backup_checksums, backup_finish_date FROM msdb.dbo.backupset ORDER BY backup_finish_date;">Stage backupset query</button></div>
      </div>`);
    bindPrepButtons($('dlgBody'));
    return;
  }

  await serial(async () => {
    let colsRes, idxRes, rolesRes;
    try {
      colsRes = await db.query("SELECT table_schema, table_name, column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema NOT IN ('pg_catalog','information_schema') ORDER BY table_schema, table_name, ordinal_position");
      idxRes = await db.query("SELECT schemaname, tablename, indexname, indexdef FROM pg_indexes WHERE schemaname NOT IN ('pg_catalog','information_schema') ORDER BY schemaname, tablename, indexname");
      rolesRes = await db.query("SELECT rolname, rolsuper, rolcanlogin FROM pg_roles WHERE rolname !~ '^pg_' ORDER BY rolname");
    } catch (e) {
      const aborted = /current transaction is aborted/i.test(String(e.message || e));
      openDialog('PostgreSQL schema & plan inspector', `
        <p class="err">Could not inspect live catalog: ${esc(e.message || e)}</p>
        ${aborted ? '<p>Your current transaction is in aborted state. Run <code>ROLLBACK;</code> in the console first (or stage it below).</p><button class="btn primary" type="button" data-prep-sql="ROLLBACK;">Stage ROLLBACK;</button>' : ''}`);
      bindPrepButtons($('dlgBody'));
      return;
    }

    const byTable = new Map();
    for (const r of colsRes.rows) {
      const fq = r.table_schema === 'public' ? r.table_name : `${r.table_schema}.${r.table_name}`;
      if (!byTable.has(fq)) byTable.set(fq, []);
      byTable.get(fq).push(r);
    }
    const tablesHtml = [...byTable.entries()].map(([fq, cols]) => `
      <div class="schema-card">
        <div class="schema-card-head"><strong>${esc(fq)}</strong>
          <div class="prep-row" style="margin:0">
            <button class="btn sm" type="button" data-prep-sql="${esc(`SELECT * FROM ${fq} LIMIT 10;`)}">SELECT *</button>
            <button class="btn sm" type="button" data-prep-sql="${esc(`\\d ${fq}`)}">\\d</button>
          </div>
        </div>
        <ul class="schema-cols">${cols.map(c => `<li><span class="col-name">${esc(c.column_name)}</span><span>${esc(c.data_type)}${c.is_nullable === 'NO' ? ' · NOT NULL' : ''}</span></li>`).join('')}</ul>
      </div>`).join('') || '<p class="muted">No user tables in this mission yet.</p>';

    const idxHtml = idxRes.rows.map(ix =>
      `<li><span class="col-name">${esc(ix.schemaname === 'public' ? ix.tablename : ix.schemaname + '.' + ix.tablename)}.${esc(ix.indexname)}</span><span>${esc(ix.indexdef)}</span></li>`
    ).join('') || '<li><span class="muted">No indexes found.</span><span></span></li>';

    const rolesHtml = rolesRes.rows.map(rl =>
      `<li><span class="col-name">${esc(rl.rolname)}</span><span>${[rl.rolsuper ? 'SUPERUSER' : 'non-super', rl.rolcanlogin ? 'LOGIN' : 'NOLOGIN'].join(' · ')}</span></li>`
    ).join('') || '<li><span class="muted">Only built-in roles.</span><span></span></li>';

    const sampleSql = defaultPlanQuery([...byTable.keys()]);
    openDialog('Schema & query plan inspector', `
      <div class="dlg-tabs" role="tablist" aria-label="Inspector sections">
        <button class="btn sm" id="tabSchemaCatalog" type="button" aria-pressed="true">Tables &amp; roles (${byTable.size})</button>
        <button class="btn sm" id="tabSchemaExplain" type="button" aria-pressed="false">EXPLAIN plan analyzer</button>
      </div>
      <div id="secSchemaCatalog">
        <div class="schema-grid">${tablesHtml}</div>
        <div class="box"><span class="label">Indexes (${idxRes.rows.length})</span><ul class="schema-cols">${idxHtml}</ul></div>
        <div class="box"><span class="label">Roles (${rolesRes.rows.length})</span><ul class="schema-cols">${rolesHtml}</ul></div>
      </div>
      <div id="secSchemaExplain" hidden>
        <p class="muted" style="margin:0 0 6px">Inspect how PostgreSQL scans, joins, or sorts a read-only <code>SELECT</code> query using <code>EXPLAIN (FORMAT JSON)</code> without modifying data.</p>
        <div class="plan-input-row">
          <textarea id="planSqlInput" spellcheck="false" aria-label="SELECT query to explain">${esc(sampleSql)}</textarea>
          <button class="btn primary" id="runExplainBtn" type="button">Analyze plan</button>
        </div>
        <div id="planResultArea"></div>
      </div>`);
    bindPrepButtons($('dlgBody'));

    $('tabSchemaCatalog').onclick = () => {
      $('tabSchemaCatalog').setAttribute('aria-pressed', 'true');
      $('tabSchemaExplain').setAttribute('aria-pressed', 'false');
      $('secSchemaCatalog').hidden = false;
      $('secSchemaExplain').hidden = true;
    };
    $('tabSchemaExplain').onclick = () => {
      $('tabSchemaCatalog').setAttribute('aria-pressed', 'false');
      $('tabSchemaExplain').setAttribute('aria-pressed', 'true');
      $('secSchemaCatalog').hidden = true;
      $('secSchemaExplain').hidden = false;
    };
    $('runExplainBtn').onclick = () => serial(async () => {
      const check = sanitizeExplainTarget($('planSqlInput').value);
      if (check.error) {
        $('planResultArea').innerHTML = `<div class="err">${esc(check.error)}</div>`;
        return;
      }
      $('runExplainBtn').disabled = true;
      try {
        const res = await db.query(`EXPLAIN (FORMAT JSON) ${check.sql}`);
        const planJson = res.rows && res.rows[0] && res.rows[0]['QUERY PLAN'];
        const summary = summarizePlan(planJson);
        $('planResultArea').innerHTML = renderPlanResultHtml(summary);
      } catch (e) {
        $('planResultArea').innerHTML = `<div class="err">EXPLAIN failed: ${esc(e.message || e)}</div>`;
      } finally {
        $('runExplainBtn').disabled = false;
      }
    });
  });
}

$('btnSchema').addEventListener('click', openSchemaDialog);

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
    for (const id of ids) {
      delete state.solved[id];
      if (state.diagnosed) delete state.diagnosed[id];
      if (state.times) delete state.times[id];
      if (state.recall && state.recall.cards) delete state.recall.cards['m:' + id];
    }
    if (all && state.recall) state.recall = defaultSchedule();
    save(); closeDialog();
    renderMissionList();
    if (current) { renderBrief(current); startClock(current); }
  });
});

function applySqlSyncState(next, meta) {
  if (!next || typeof next !== 'object') return;
  const prevEngine = state.engine;
  Object.assign(state, {
    engine: next.engine === 'mssql' ? 'mssql' : 'postgres',
    solved: next.solved && typeof next.solved === 'object' ? next.solved : {},
    diagnosed: next.diagnosed && typeof next.diagnosed === 'object' ? next.diagnosed : {},
    requireDiagnose: Boolean(next.requireDiagnose),
    recall: next.recall && next.recall.cards ? next.recall : defaultSchedule(),
    quizHistory: Array.isArray(next.quizHistory) ? next.quizHistory : [],
    current: next.current || null,
    timer: Boolean(next.timer),
    times: next.times && typeof next.times === 'object' ? next.times : {},
    syncUpdatedAt: next.syncUpdatedAt || null
  });
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (_) { /* storage may be unavailable */ }
  if (sqlSyncClient && meta && meta.source === 'import') sqlSyncClient.pushSoon();
  renderEngines();
  renderMissionList();
  if (meta && meta.source !== 'cloud-silent') {
    if (state.engine !== prevEngine) {
      current = null;
      sandboxPreset = null;
      syncActionBar();
      setPrompt();
      setConsoleEnabled(engineReady());
      if (ready || isMs()) openStartMission();
    } else if (meta.source === 'import' && meta.mode === 'replace' && state.current && state.current !== (current && current.id) && (ready || isMs())) {
      openMission(state.current);
    } else if (current && !sandboxPreset) {
      renderBrief(current);
    }
  } else if (current && !sandboxPreset) {
    updateDiagBadge(current);
  }
  updateStats();
}

sqlSyncClient = window.TrackSync
  ? window.TrackSync.createClient({
      track: 'sql',
      getState: () => state,
      applyState: applySqlSyncState,
      onAuthChange: () => { renderProgress(); }
    })
  : null;

function openBackupSyncDialog() {
  if (!window.TrackSync) return;
  window.TrackSync.renderBackupSyncModal({
    track: 'sql',
    label: 'SQL Sysadmin',
    getState: () => state,
    applyState: applySqlSyncState,
    client: sqlSyncClient,
    openDialog,
    closeDialog,
    esc
  });
}
if ($('btnBackupSync')) $('btnBackupSync').addEventListener('click', openBackupSyncDialog);

function missionAcrossEngines(id) {
  for (const eng of Object.keys(missions)) {
    const found = (missions[eng] || []).find(m => m.id === id);
    if (found) return { engine: eng, mission: found };
  }
  return null;
}
(async function boot() {
  const linked = new URLSearchParams(window.location.search).get('mission');
  if (linked) {
    const hit = missionAcrossEngines(linked);
    if (hit) { state.engine = hit.engine; state.current = hit.mission.id; save(); }
    const u = new URL(window.location.href); u.searchParams.delete('mission'); history.replaceState({}, '', u);
  }
  if (window.LSAAuthGate) window.LSAAuthGate.updateSignOutButton();
  renderEngines();
  renderMissionList();
  setPrompt();
  if (sqlSyncClient) sqlSyncClient.init();
  if (new URLSearchParams(window.location.search).get('dailyReview') === '1') {
    openRecallDialog('due');
    const u = new URL(window.location.href);
    u.searchParams.delete('dailyReview');
    history.replaceState({}, '', u);
  }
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
    if (sandboxPreset) serial(() => seedSandbox(sandboxPreset, false));
    else if (current && current.engine === 'postgres') serial(() => seedMission(current, false));
    else openStartMission();
  }
})();
