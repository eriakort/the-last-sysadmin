// Linux Sysadmin — Test Your Knowledge quiz engine & modal UI.
(function (global) {
  'use strict';

  const STORAGE_KEY = 'lsa-linux-quiz-v1';

  function getBank() {
    if (global.LINUX_QUIZ_BANK && Array.isArray(global.LINUX_QUIZ_BANK.QUESTIONS)) {
      return global.LINUX_QUIZ_BANK;
    }
    if (typeof require === 'function' && typeof module !== 'undefined') {
      try {
        return require('./linux-quiz-bank.js');
      } catch (_) {}
    }
    return { DOMAINS: [], QUESTIONS: [] };
  }

  function defaultStore() {
    return { questions: {}, history: [], bestPct: 0, lastPct: null };
  }

  function readStore() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return defaultStore();
      return {
        questions: raw.questions && typeof raw.questions === 'object' ? raw.questions : {},
        history: Array.isArray(raw.history) ? raw.history : [],
        bestPct: Number(raw.bestPct) || 0,
        lastPct: raw.lastPct == null ? null : Number(raw.lastPct)
      };
    } catch (_) {
      return defaultStore();
    }
  }

  function writeStore(store) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch (_) {}
  }

  function seededHash(str) {
    let h = 2166136261 >>> 0;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function makeRng(seed) {
    let s = (Number(seed) || 1) >>> 0;
    return () => {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function shuffleArray(arr, rng) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function presentQuestion(q, seed) {
    const opts = Array.isArray(q.options) ? q.options.slice() : [];
    const rng = makeRng(seededHash(q.id + ':' + (seed || 1)));
    const indexed = opts.map((text, origIdx) => ({ text, origIdx }));
    const shuffled = shuffleArray(indexed, rng);
    const answerIndex = shuffled.findIndex(x => x.origIdx === q.answer);
    return {
      ...q,
      displayOptions: shuffled.map(x => x.text),
      displayAnswer: answerIndex >= 0 ? answerIndex : 0
    };
  }

  function listDomains() {
    const bank = getBank();
    const counts = new Map();
    for (const d of bank.DOMAINS || []) {
      counts.set(d.id, { domain: d.id, focus: d.focus || '', count: 0 });
    }
    for (const q of bank.QUESTIONS || []) {
      if (!counts.has(q.domain)) counts.set(q.domain, { domain: q.domain, focus: '', count: 0 });
      counts.get(q.domain).count++;
    }
    return [...counts.values()];
  }

  function summarizeProgress(store) {
    const bank = getBank();
    const questions = bank.QUESTIONS || [];
    const st = store || defaultStore();
    const qMap = st.questions || {};
    const domainStats = new Map();
    for (const d of listDomains()) {
      domainStats.set(d.domain, { domain: d.domain, total: 0, attempted: 0, correct: 0, missed: 0 });
    }
    let attempted = 0;
    let mastered = 0;
    let missed = 0;
    const missedIds = [];
    for (const q of questions) {
      if (!domainStats.has(q.domain)) {
        domainStats.set(q.domain, { domain: q.domain, total: 0, attempted: 0, correct: 0, missed: 0 });
      }
      const ds = domainStats.get(q.domain);
      ds.total++;
      const rec = qMap[q.id];
      if (rec) {
        attempted++;
        ds.attempted++;
        if (rec.correct) {
          mastered++;
          ds.correct++;
        } else {
          missed++;
          ds.missed++;
          missedIds.push(q.id);
        }
      }
    }
    const domains = [...domainStats.values()].map(d => ({
      ...d,
      accuracyPct: d.attempted ? Math.round((d.correct / d.attempted) * 100) : null
    }));
    const weakest = domains
      .filter(d => d.attempted > 0 && d.correct < d.attempted)
      .sort((a, b) => (a.accuracyPct - b.accuracyPct) || (b.missed - a.missed))[0] || null;

    return {
      total: questions.length,
      attempted,
      mastered,
      missed,
      bestPct: st.bestPct || 0,
      lastPct: st.lastPct == null ? null : st.lastPct,
      domains,
      weakestDomain: weakest ? weakest.domain : null,
      missedIds
    };
  }

  function filterQuestions(opts = {}, store = null) {
    const questions = getBank().QUESTIONS || [];
    const domain = opts.domain || 'all';
    const difficulty = opts.difficulty || 'all';
    const focus = opts.focus || 'all';
    const qMap = (store && store.questions) || {};
    return questions.filter(q => {
      if (domain !== 'all' && q.domain !== domain) return false;
      if (difficulty !== 'all' && q.difficulty !== difficulty) return false;
      if (focus === 'missed') {
        const rec = qMap[q.id];
        if (!rec || rec.correct !== false) return false;
      }
      if (focus === 'unseen' && qMap[q.id]) return false;
      return true;
    });
  }

  function buildSessionQuestions(opts = {}, store = null) {
    const pool = filterQuestions(opts, store);
    const seed = opts.seed != null ? opts.seed : Date.now();
    const rng = makeRng(seed);
    const ordered = opts.shuffle !== false ? shuffleArray(pool, rng) : pool.slice();
    const limit = opts.count === 'all' ? ordered.length : Math.min(ordered.length, Math.max(1, Number(opts.count) || 10));
    return ordered.slice(0, limit).map(q => presentQuestion(q, seed));
  }

  function scoreSession(questions, answers) {
    let correct = 0;
    let answered = 0;
    const byDomain = new Map();
    const items = [];
    for (const q of questions) {
      const picked = answers && Object.prototype.hasOwnProperty.call(answers, q.id) ? answers[q.id] : null;
      const isAnswered = Number.isInteger(picked);
      const isCorrect = isAnswered && picked === q.displayAnswer;
      if (isAnswered) answered++;
      if (isCorrect) correct++;
      if (!byDomain.has(q.domain)) byDomain.set(q.domain, { domain: q.domain, total: 0, correct: 0 });
      const d = byDomain.get(q.domain);
      d.total++;
      if (isCorrect) d.correct++;
      items.push({ q, picked, isAnswered, isCorrect });
    }
    const total = questions.length;
    const pct = total ? Math.round((correct / total) * 100) : 0;
    const domainBreakdown = [...byDomain.values()]
      .map(d => ({ ...d, pct: d.total ? Math.round((d.correct / d.total) * 100) : 0 }))
      .sort((a, b) => a.pct - b.pct);
    return { total, answered, correct, missed: total - correct, pct, domainBreakdown, items };
  }

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  function formatInlineCode(s) {
    return escHtml(s).replace(/`([^`]+)`/g, '<code>$1</code>');
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }

  function ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById('linuxQuizStyles')) return;
    const style = document.createElement('style');
    style.id = 'linuxQuizStyles';
    style.textContent = `
.lnx-quiz-dialog{width:min(960px,100%);display:flex;flex-direction:column;gap:14px}
.lnx-quiz-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.lnx-metric-card{background:var(--raise);border:1px solid var(--line);border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:4px;min-width:0}
.lnx-metric-label{font-size:10px;text-transform:uppercase;letter-spacing:.1em;color:var(--muted)}
.lnx-metric-val{font:700 22px var(--f-display);color:var(--ink);line-height:1.15}
.lnx-metric-note{font-size:11px;color:var(--muted)}
.lnx-quiz-grid{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,.95fr);gap:14px;align-items:start}
.lnx-panel{background:var(--raise);border:1px solid var(--line);border-radius:10px;padding:14px;display:flex;flex-direction:column;gap:12px;min-width:0}
.lnx-panel h3{margin:0;font:600 15px var(--f-display);color:var(--amber)}
.lnx-panel-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.lnx-field{display:flex;flex-direction:column;gap:5px;min-width:0}
.lnx-field label,.lnx-field-label{font-size:11px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)}
.lnx-field select{width:100%;min-width:0;box-sizing:border-box;background:var(--panel);color:var(--ink);border:1px solid var(--line);border-radius:7px;padding:8px 10px;font:inherit;font-size:13px}
.lnx-field-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.lnx-mode-group{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.lnx-mode-btn{text-align:left;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--ink);cursor:pointer;display:flex;flex-direction:column;gap:3px}
.lnx-mode-btn strong{font-size:13px;color:var(--ink)}
.lnx-mode-btn span{font-size:11.5px;color:var(--muted)}
.lnx-mode-btn.is-selected{border-color:var(--amber);background:color-mix(in srgb,var(--amber) 12%,var(--panel))}
.lnx-start-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding-top:4px;border-top:1px solid var(--line)}
.lnx-start-btns{display:flex;gap:8px;flex-wrap:wrap}
.lnx-dom-list{display:flex;flex-direction:column;gap:9px}
.lnx-dom-head{display:flex;justify-content:space-between;gap:8px;font-size:12px;margin-bottom:4px;flex-wrap:wrap}
.lnx-dom-name{font-weight:600;color:var(--ink)}
.lnx-dom-stat{font-size:11px;color:var(--muted)}
.lnx-bar{height:6px;border-radius:4px;background:var(--led-off);overflow:hidden}
.lnx-bar i{display:block;height:100%;background:var(--green)}
.lnx-hist-row{display:flex;justify-content:space-between;gap:10px;font-size:12px;padding:6px 0;border-bottom:1px solid var(--line)}
.lnx-hist-row:last-child{border-bottom:0}
.lnx-empty{margin:0;font-size:12px;color:var(--muted)}
.lnx-active-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.lnx-active-right{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.lnx-timer{font:700 13px var(--f-mono);padding:4px 9px;border-radius:6px;border:1px solid var(--amber);color:var(--amber);background:var(--raise)}
.lnx-timer.warn{border-color:var(--red);color:var(--red)}
.lnx-active-grid{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(210px,.75fr);gap:14px;align-items:start}
.lnx-q-meta{display:flex;gap:6px;flex-wrap:wrap;align-items:center;font-size:11px;color:var(--muted)}
.lnx-q-meta code{background:var(--panel);padding:2px 6px;border-radius:4px;border:1px solid var(--line);color:var(--amber)}
.lnx-q-prompt{margin:2px 0;font-size:16px;line-height:1.45;color:var(--ink)}
.lnx-options{display:flex;flex-direction:column;gap:8px}
.lnx-option{display:flex;align-items:flex-start;gap:10px;width:100%;text-align:left;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--panel);color:var(--ink);cursor:pointer;font:inherit;font-size:13px;line-height:1.45}
.lnx-option:hover:not(:disabled){border-color:var(--blue)}
.lnx-option.is-selected{border-color:var(--amber);background:color-mix(in srgb,var(--amber) 12%,var(--panel))}
.lnx-option.is-correct{border-color:var(--green);background:color-mix(in srgb,var(--green) 14%,var(--panel))}
.lnx-option.is-wrong{border-color:var(--red);background:color-mix(in srgb,var(--red) 14%,var(--panel))}
.lnx-option:disabled{cursor:default}
.lnx-opt-key{flex:none;width:24px;height:24px;display:grid;place-items:center;border-radius:5px;background:var(--raise);border:1px solid var(--line);font:700 11px var(--f-mono);color:var(--ink)}
.lnx-opt-text{flex:1;min-width:0;overflow-wrap:anywhere}
.lnx-opt-state{flex:none;font-size:11px;font-weight:700;white-space:nowrap}
.lnx-feedback{padding:11px 13px;border-radius:8px;border:1px solid var(--line);background:var(--panel);font-size:13px;line-height:1.5}
.lnx-feedback.is-good{border-color:var(--green)}
.lnx-feedback.is-bad{border-color:var(--red)}
.lnx-feedback p{margin:5px 0 0}
.lnx-q-actions{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}
.lnx-nav-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(32px,1fr));gap:6px}
.lnx-nav-num{padding:6px 0;border:1px solid var(--line);border-radius:6px;background:var(--panel);color:var(--ink);font:600 11px var(--f-mono);cursor:pointer}
.lnx-nav-num.is-current{outline:2px solid var(--amber);outline-offset:1px}
.lnx-nav-num.is-answered{border-color:var(--blue);background:color-mix(in srgb,var(--blue) 14%,var(--panel))}
.lnx-nav-num.is-correct{border-color:var(--green);background:color-mix(in srgb,var(--green) 16%,var(--panel))}
.lnx-nav-num.is-wrong{border-color:var(--red);background:color-mix(in srgb,var(--red) 16%,var(--panel))}
.lnx-nav-num.is-flagged{box-shadow:inset 0 -3px 0 var(--amber)}
.lnx-rev-list{display:flex;flex-direction:column;gap:10px}
.lnx-rev-card{border:1px solid var(--line);border-radius:9px;padding:12px;background:var(--raise);display:flex;flex-direction:column;gap:6px}
.lnx-rev-card.is-good{border-color:color-mix(in srgb,var(--green) 60%,var(--line))}
.lnx-rev-card.is-bad{border-color:color-mix(in srgb,var(--red) 60%,var(--line))}
.lnx-rev-card h4{margin:2px 0;font-size:14px;color:var(--ink)}
.lnx-rev-because{margin:2px 0 0;font-size:12.5px;color:var(--muted);line-height:1.45}
@media(max-width:760px){
  .lnx-quiz-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}
  .lnx-quiz-grid,.lnx-active-grid,.lnx-field-row,.lnx-mode-group{grid-template-columns:1fr}
}
`;
    document.head.appendChild(style);
  }

  let modalRoot = null;
  let returnFocus = null;
  let onOpenGuide = null;
  let timerHandle = null;

  const ui = {
    domain: 'all',
    difficulty: 'all',
    focus: 'all',
    count: 25,
    mode: 'practice',
    screen: 'setup',
    confirmReset: false,
    reviewFilter: 'all',
    session: null
  };

  function clearTimer() {
    if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
  }

  function close() {
    clearTimer();
    if (modalRoot) {
      modalRoot.remove();
      modalRoot = null;
    }
    if (returnFocus && returnFocus.isConnected) {
      returnFocus.focus({ preventScroll: true });
    }
    returnFocus = null;
  }

  function commitResult(q, isCorrect, selectedIdx) {
    const st = readStore();
    st.questions[q.id] = {
      correct: !!isCorrect,
      selected: selectedIdx,
      answeredAt: Date.now()
    };
    writeStore(st);
  }

  function finishSession() {
    clearTimer();
    const sess = ui.session;
    if (!sess) return;
    const st = readStore();
    if (sess.mode === 'exam') {
      for (const q of sess.questions) {
        const picked = sess.answers[q.id];
        if (Number.isInteger(picked)) {
          st.questions[q.id] = {
            correct: picked === q.displayAnswer,
            selected: picked,
            answeredAt: Date.now()
          };
        }
      }
    }
    const report = scoreSession(sess.questions, sess.answers);
    st.lastPct = report.pct;
    if (report.pct > (st.bestPct || 0)) st.bestPct = report.pct;
    st.history.unshift({
      at: new Date().toISOString(),
      mode: sess.mode,
      domain: sess.domain,
      total: report.total,
      correct: report.correct,
      pct: report.pct
    });
    if (st.history.length > 20) st.history.length = 20;
    writeStore(st);
    sess.report = report;
    sess.elapsedSec = Math.max(1, Math.round((Date.now() - sess.startedAt) / 1000));
    ui.screen = 'results';
    ui.reviewFilter = report.missed > 0 ? 'missed' : 'all';
    render();
  }

  function startSession(override = {}) {
    clearTimer();
    const st = readStore();
    const domain = override.domain != null ? override.domain : ui.domain;
    const difficulty = override.difficulty != null ? override.difficulty : ui.difficulty;
    const focus = override.focus != null ? override.focus : ui.focus;
    const count = override.count != null ? override.count : ui.count;
    const mode = override.mode || ui.mode;
    const questions = buildSessionQuestions({ domain, difficulty, focus, count, seed: Date.now() }, st);
    if (!questions.length) return;
    const timeBudgetSec = mode === 'exam' ? Math.max(300, Math.round(questions.length * 75)) : null;
    ui.session = {
      domain,
      difficulty,
      focus,
      mode,
      questions,
      index: 0,
      answers: {},
      flagged: new Set(),
      revealed: {},
      startedAt: Date.now(),
      remainingSec: timeBudgetSec,
      report: null,
      elapsedSec: 0
    };
    ui.screen = 'active';
    ui.confirmReset = false;
    if (mode === 'exam') {
      timerHandle = setInterval(() => {
        if (!ui.session || ui.screen !== 'active') {
          clearTimer();
          return;
        }
        ui.session.remainingSec = Math.max(0, ui.session.remainingSec - 1);
        const timerEl = modalRoot && modalRoot.querySelector('#lnxQuizTimer');
        if (timerEl) {
          timerEl.textContent = formatDuration(ui.session.remainingSec);
          if (ui.session.remainingSec <= 60) timerEl.classList.add('warn');
        }
        if (ui.session.remainingSec <= 0) finishSession();
      }, 1000);
    }
    render();
  }

  function renderSetup(dialog) {
    const st = readStore();
    const summary = summarizeProgress(st);
    const domains = listDomains();
    const matchingCount = filterQuestions({
      domain: ui.domain,
      difficulty: ui.difficulty,
      focus: ui.focus
    }, st).length;

    const domainOptions = `<option value="all"${ui.domain === 'all' ? ' selected' : ''}>All Linux domains (${summary.total})</option>` +
      domains.map(d => `<option value="${escHtml(d.domain)}"${ui.domain === d.domain ? ' selected' : ''}>${escHtml(d.domain)} (${d.count} Qs)</option>`).join('');

    const focusOptions = [
      ['all', 'All matching questions'],
      ['unseen', 'Unattempted questions only'],
      ['missed', `Missed questions only (${summary.missed})`]
    ].map(([val, lbl]) => `<option value="${val}"${ui.focus === val ? ' selected' : ''}>${escHtml(lbl)}</option>`).join('');

    const domainRows = summary.domains.map(d => {
      const pct = d.total ? Math.round((d.correct / d.total) * 100) : 0;
      const stat = d.attempted === 0 ? 'Not tested yet' : `${d.correct} / ${d.total} mastered (${d.accuracyPct}%)`;
      return `<div>
        <div class="lnx-dom-head"><span class="lnx-dom-name">${escHtml(d.domain)}</span><span class="lnx-dom-stat">${escHtml(stat)}</span></div>
        <div class="lnx-bar"><i style="width:${pct}%"></i></div>
      </div>`;
    }).join('');

    const recentHtml = st.history.length
      ? st.history.slice(0, 4).map(h => `<div class="lnx-hist-row"><span>${escHtml(h.mode === 'exam' ? 'Timed exam' : 'Practice')} · ${escHtml(h.domain === 'all' ? 'All domains' : h.domain)}</span><strong>${h.correct}/${h.total} (${h.pct}%)</strong></div>`).join('')
      : '<p class="lnx-empty">No completed sets yet. Try a 10-question warm-up or a 25-question exam drill.</p>';

    dialog.innerHTML = `
      <div class="bash-workshop-head">
        <div>
          <div class="eyebrow">Linux Sysadmin · Assessment &amp; Exam Prep</div>
          <h2 id="lnxQuizTitle">Test your Linux knowledge</h2>
        </div>
        <button class="btn" type="button" data-lnx-close aria-label="Close test knowledge">Close</button>
      </div>
      <p class="bash-workshop-intro" style="margin:0">Exam-worthy scenario questions covering filesystems, systemd, LVM &amp; storage, processes, Linux networking, shell scripting, and hardening (${summary.total} questions in bank).</p>
      <section class="lnx-quiz-metrics" aria-label="Linux knowledge summary">
        <article class="lnx-metric-card"><span class="lnx-metric-label">Question bank</span><strong class="lnx-metric-val">${summary.total}</strong><span class="lnx-metric-note">${domains.length} sysadmin domains</span></article>
        <article class="lnx-metric-card"><span class="lnx-metric-label">Mastered</span><strong class="lnx-metric-val">${summary.mastered} / ${summary.total}</strong><span class="lnx-metric-note">${summary.attempted} attempted</span></article>
        <article class="lnx-metric-card"><span class="lnx-metric-label">Best score</span><strong class="lnx-metric-val">${summary.bestPct}%</strong><span class="lnx-metric-note">${summary.lastPct == null ? 'No sets yet' : 'Latest: ' + summary.lastPct + '%'}</span></article>
        <article class="lnx-metric-card"><span class="lnx-metric-label">Needs review</span><strong class="lnx-metric-val">${summary.missed}</strong><span class="lnx-metric-note">${summary.weakestDomain ? 'Weakest: ' + escHtml(summary.weakestDomain) : 'No missed items'}</span></article>
      </section>
      <div class="lnx-quiz-grid">
        <section class="lnx-panel" aria-label="Configure quiz">
          <h3>Configure your session</h3>
          <div class="lnx-field-row">
            <div class="lnx-field"><label for="lnxDomainSelect">Domain</label><select id="lnxDomainSelect">${domainOptions}</select></div>
            <div class="lnx-field"><label for="lnxDiffSelect">Difficulty</label>
              <select id="lnxDiffSelect">
                <option value="all"${ui.difficulty === 'all' ? ' selected' : ''}>All levels (Core + Exam)</option>
                <option value="core"${ui.difficulty === 'core' ? ' selected' : ''}>Core CLI &amp; concepts</option>
                <option value="exam"${ui.difficulty === 'exam' ? ' selected' : ''}>Exam scenarios &amp; diagnostics</option>
              </select>
            </div>
          </div>
          <div class="lnx-field-row">
            <div class="lnx-field"><label for="lnxFocusSelect">Question filter</label><select id="lnxFocusSelect">${focusOptions}</select></div>
            <div class="lnx-field"><label for="lnxCountSelect">Set length</label>
              <select id="lnxCountSelect">
                <option value="10"${ui.count === 10 ? ' selected' : ''}>10 questions (Quick drill)</option>
                <option value="25"${ui.count === 25 ? ' selected' : ''}>25 questions (Standard set)</option>
                <option value="40"${ui.count === 40 ? ' selected' : ''}>40 questions (Deep review)</option>
                <option value="all"${ui.count === 'all' ? ' selected' : ''}>All matching (${matchingCount})</option>
              </select>
            </div>
          </div>
          <div class="lnx-field">
            <span class="lnx-field-label">Session mode</span>
            <div class="lnx-mode-group" role="radiogroup" aria-label="Session mode">
              <button type="button" class="lnx-mode-btn${ui.mode === 'practice' ? ' is-selected' : ''}" data-lnx-mode="practice" aria-pressed="${ui.mode === 'practice'}">
                <strong>Practice mode</strong>
                <span>Instant explanation after every question</span>
              </button>
              <button type="button" class="lnx-mode-btn${ui.mode === 'exam' ? ' is-selected' : ''}" data-lnx-mode="exam" aria-pressed="${ui.mode === 'exam'}">
                <strong>Timed exam</strong>
                <span>Countdown timer · score report at submission</span>
              </button>
            </div>
          </div>
          <div class="lnx-start-bar">
            <span class="lnx-dom-stat">Matching pool: <strong>${matchingCount}</strong> questions</span>
            <div class="lnx-start-btns">
              ${summary.missed > 0 ? `<button class="btn" id="lnxDrillMissed" type="button">Drill ${summary.missed} missed</button>` : ''}
              <button class="btn primary" id="lnxStartBtn" type="button"${matchingCount === 0 ? ' disabled' : ''}>Start knowledge test</button>
            </div>
          </div>
        </section>
        <div style="display:flex;flex-direction:column;gap:12px;min-width:0">
          <section class="lnx-panel" aria-label="Domain mastery">
            <div class="lnx-panel-head">
              <h3>Domain mastery</h3>
              ${summary.attempted > 0 ? (ui.confirmReset
                ? '<div class="lnx-start-btns"><button class="btn" id="lnxConfirmReset" type="button">Confirm clear</button><button class="btn" id="lnxCancelReset" type="button">Cancel</button></div>'
                : '<button class="btn" id="lnxResetStats" type="button">Reset stats</button>') : ''}
            </div>
            <div class="lnx-dom-list">${domainRows}</div>
          </section>
          <section class="lnx-panel" aria-label="Recent results">
            <h3>Recent results</h3>
            <div>${recentHtml}</div>
          </section>
        </div>
      </div>`;

    dialog.querySelector('#lnxDomainSelect')?.addEventListener('change', e => { ui.domain = e.target.value; render(); });
    dialog.querySelector('#lnxDiffSelect')?.addEventListener('change', e => { ui.difficulty = e.target.value; render(); });
    dialog.querySelector('#lnxFocusSelect')?.addEventListener('change', e => { ui.focus = e.target.value; render(); });
    dialog.querySelector('#lnxCountSelect')?.addEventListener('change', e => { ui.count = e.target.value === 'all' ? 'all' : Number(e.target.value); render(); });
    dialog.querySelectorAll('[data-lnx-mode]').forEach(b => b.addEventListener('click', () => {
      ui.mode = b.dataset.lnxMode === 'exam' ? 'exam' : 'practice';
      render();
    }));
    dialog.querySelector('#lnxStartBtn')?.addEventListener('click', () => startSession());
    dialog.querySelector('#lnxDrillMissed')?.addEventListener('click', () => startSession({ focus: 'missed', domain: 'all', difficulty: 'all', count: 'all', mode: 'practice' }));
    dialog.querySelector('#lnxResetStats')?.addEventListener('click', () => { ui.confirmReset = true; render(); });
    dialog.querySelector('#lnxCancelReset')?.addEventListener('click', () => { ui.confirmReset = false; render(); });
    dialog.querySelector('#lnxConfirmReset')?.addEventListener('click', () => {
      writeStore(defaultStore());
      ui.confirmReset = false;
      if (ui.focus === 'missed') ui.focus = 'all';
      render();
    });
  }

  function renderActive(dialog) {
    const sess = ui.session;
    const q = sess.questions[sess.index];
    const total = sess.questions.length;
    const picked = Object.prototype.hasOwnProperty.call(sess.answers, q.id) ? sess.answers[q.id] : null;
    const isRevealed = sess.mode === 'practice' && !!sess.revealed[q.id];
    const isFlagged = sess.flagged.has(q.id);
    const answeredCount = Object.keys(sess.answers).length;
    const pctDone = Math.round(((sess.index + 1) / total) * 100);
    const letters = ['A', 'B', 'C', 'D'];

    const navDots = sess.questions.map((item, idx) => {
      const hasAns = Object.prototype.hasOwnProperty.call(sess.answers, item.id);
      const rev = sess.mode === 'practice' && sess.revealed[item.id];
      const ok = rev && sess.answers[item.id] === item.displayAnswer;
      const bad = rev && sess.answers[item.id] !== item.displayAnswer;
      const cls = [
        'lnx-nav-num',
        idx === sess.index ? 'is-current' : '',
        hasAns ? 'is-answered' : '',
        ok ? 'is-correct' : '',
        bad ? 'is-wrong' : '',
        sess.flagged.has(item.id) ? 'is-flagged' : ''
      ].filter(Boolean).join(' ');
      return `<button type="button" class="${cls}" data-lnx-jump="${idx}" aria-label="Question ${idx + 1}${sess.flagged.has(item.id) ? ' (flagged)' : ''}">${idx + 1}</button>`;
    }).join('');

    const optionsHtml = q.displayOptions.map((optText, idx) => {
      const selected = picked === idx;
      const correctOpt = isRevealed && idx === q.displayAnswer;
      const wrongPicked = isRevealed && selected && idx !== q.displayAnswer;
      const cls = [
        'lnx-option',
        selected ? 'is-selected' : '',
        correctOpt ? 'is-correct' : '',
        wrongPicked ? 'is-wrong' : ''
      ].filter(Boolean).join(' ');
      const stateTag = correctOpt ? '✓ Correct' : (wrongPicked ? '✗ Your pick' : (selected ? 'Selected' : ''));
      return `<button type="button" class="${cls}" data-lnx-opt="${idx}" aria-pressed="${selected}"${isRevealed ? ' disabled' : ''}>
        <span class="lnx-opt-key">${letters[idx]}</span>
        <span class="lnx-opt-text">${formatInlineCode(optText)}</span>
        ${stateTag ? `<span class="lnx-opt-state">${escHtml(stateTag)}</span>` : ''}
      </button>`;
    }).join('');

    const feedbackHtml = isRevealed ? `<div class="lnx-feedback ${picked === q.displayAnswer ? 'is-good' : 'is-bad'}" role="status">
      <strong>${picked === q.displayAnswer ? '✓ Correct' : `✗ Incorrect · Correct answer is ${letters[q.displayAnswer]}`}</strong>
      <p>${formatInlineCode(q.because)}</p>
    </div>` : '';

    dialog.innerHTML = `
      <div class="lnx-active-bar">
        <div>
          <div class="eyebrow">Linux Sysadmin · ${sess.mode === 'exam' ? 'Timed Exam' : 'Practice Mode'}</div>
          <h2 id="lnxQuizTitle" style="margin:2px 0 0;font-family:var(--f-display);font-size:19px">Question ${sess.index + 1} of ${total} (${answeredCount} answered)</h2>
        </div>
        <div class="lnx-active-right">
          ${sess.mode === 'exam' ? `<span class="lnx-timer${sess.remainingSec <= 60 ? ' warn' : ''}" id="lnxQuizTimer" aria-label="Time remaining">${formatDuration(sess.remainingSec)}</span>` : ''}
          <button type="button" class="btn" id="lnxFlagBtn">${isFlagged ? '★ Flagged' : '☆ Flag'}</button>
          <button type="button" class="btn" id="lnxEndBtn">Finish &amp; score</button>
          <button type="button" class="btn" id="lnxQuitBtn">Back</button>
          <button type="button" class="btn" data-lnx-close aria-label="Close test knowledge">Close</button>
        </div>
      </div>
      <div class="lnx-bar" aria-hidden="true"><i style="width:${pctDone}%"></i></div>
      <div class="lnx-active-grid">
        <article class="lnx-panel" aria-label="Active question">
          <div class="lnx-q-meta">
            <span>${escHtml(q.domain)}</span>
            <span aria-hidden="true">·</span>
            <span>${escHtml(q.topic)}</span>
            <span aria-hidden="true">·</span>
            <span>${q.difficulty === 'exam' ? 'Exam level' : 'Core level'}</span>
            <span aria-hidden="true">·</span>
            <code>${escHtml(q.command)}</code>
          </div>
          <h3 class="lnx-q-prompt">${formatInlineCode(q.q)}</h3>
          <div class="lnx-options" role="group" aria-label="Answer choices">${optionsHtml}</div>
          ${feedbackHtml}
          <div class="lnx-q-actions">
            <button type="button" class="btn" id="lnxPrevBtn"${sess.index === 0 ? ' disabled' : ''}>← Previous</button>
            ${sess.index < total - 1
              ? '<button type="button" class="btn primary" id="lnxNextBtn">Next question →</button>'
              : '<button type="button" class="btn primary" id="lnxSubmitBtn">Submit &amp; view score</button>'}
          </div>
        </article>
        <aside class="lnx-panel" aria-label="Question navigator">
          <h3>Navigator</h3>
          <p class="lnx-empty">Jump to any question or flag uncertain items for review.</p>
          <div class="lnx-nav-grid">${navDots}</div>
        </aside>
      </div>`;

    dialog.querySelectorAll('[data-lnx-opt]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (sess.mode === 'practice' && sess.revealed[q.id]) return;
        const idx = Number(btn.dataset.lnxOpt);
        sess.answers[q.id] = idx;
        if (sess.mode === 'practice') {
          sess.revealed[q.id] = true;
          commitResult(q, idx === q.displayAnswer, idx);
        }
        render();
      });
    });
    dialog.querySelectorAll('[data-lnx-jump]').forEach(btn => {
      btn.addEventListener('click', () => { sess.index = Number(btn.dataset.lnxJump); render(); });
    });
    dialog.querySelector('#lnxFlagBtn')?.addEventListener('click', () => {
      if (sess.flagged.has(q.id)) sess.flagged.delete(q.id);
      else sess.flagged.add(q.id);
      render();
    });
    dialog.querySelector('#lnxPrevBtn')?.addEventListener('click', () => { if (sess.index > 0) { sess.index--; render(); } });
    dialog.querySelector('#lnxNextBtn')?.addEventListener('click', () => { if (sess.index < total - 1) { sess.index++; render(); } });
    dialog.querySelector('#lnxSubmitBtn')?.addEventListener('click', finishSession);
    dialog.querySelector('#lnxEndBtn')?.addEventListener('click', finishSession);
    dialog.querySelector('#lnxQuitBtn')?.addEventListener('click', () => {
      clearTimer();
      ui.session = null;
      ui.screen = 'setup';
      render();
    });
  }

  function renderResults(dialog) {
    const sess = ui.session;
    const report = sess.report;
    const letters = ['A', 'B', 'C', 'D'];
    const passReady = report.pct >= 75;
    const missedCount = report.items.filter(x => !x.isCorrect).length;

    const domainRows = report.domainBreakdown.map(d => `<div>
      <div class="lnx-dom-head"><span class="lnx-dom-name">${escHtml(d.domain)}</span><span class="lnx-dom-stat">${d.correct} / ${d.total} (${d.pct}%)</span></div>
      <div class="lnx-bar"><i style="width:${d.pct}%"></i></div>
    </div>`).join('');

    const filtered = report.items.filter(({ q, isCorrect }) => {
      if (ui.reviewFilter === 'missed') return !isCorrect;
      if (ui.reviewFilter === 'flagged') return sess.flagged.has(q.id);
      return true;
    });

    const reviewHtml = filtered.length ? filtered.map(({ q, picked, isAnswered, isCorrect }) => {
      const pickedLabel = isAnswered ? `${letters[picked]}. ${q.displayOptions[picked]}` : 'Unanswered';
      const correctLabel = `${letters[q.displayAnswer]}. ${q.displayOptions[q.displayAnswer]}`;
      return `<article class="lnx-rev-card ${isCorrect ? 'is-good' : 'is-bad'}">
        <div class="lnx-q-meta">
          <span>${isCorrect ? '✓ Correct' : '✗ Incorrect'}</span>
          <span aria-hidden="true">·</span>
          <span>${escHtml(q.domain)}</span>
          <span aria-hidden="true">·</span>
          <code>${escHtml(q.command)}</code>
        </div>
        <h4>${formatInlineCode(q.q)}</h4>
        <div style="font-size:12.5px"><strong>Your answer:</strong> ${formatInlineCode(pickedLabel)}</div>
        ${!isCorrect ? `<div style="font-size:12.5px"><strong>Correct answer:</strong> ${formatInlineCode(correctLabel)}</div>` : ''}
        <p class="lnx-rev-because">${formatInlineCode(q.because)}</p>
      </article>`;
    }).join('') : '<p class="lnx-empty">No questions match this review filter.</p>';

    dialog.innerHTML = `
      <div class="bash-workshop-head">
        <div>
          <div class="eyebrow">Linux Sysadmin · Assessment Complete</div>
          <h2 id="lnxQuizTitle">${report.correct} / ${report.total} (${report.pct}%) — ${passReady ? '✓ Strong score' : 'Review recommended'}</h2>
          <p class="lnx-empty" style="margin-top:4px">Completed in ${formatDuration(sess.elapsedSec)}</p>
        </div>
        <button class="btn" type="button" data-lnx-close aria-label="Close test knowledge">Close</button>
      </div>
      <div class="lnx-start-btns">
        ${missedCount > 0 ? `<button class="btn primary" id="lnxRetakeMissed" type="button">Retake ${missedCount} missed</button>` : ''}
        ${report.domainBreakdown.length ? `<button class="btn" id="lnxStudyGuide" type="button">Study ${escHtml(report.domainBreakdown[0].domain.replace(/^\d+\.\d+\s*/, ''))} in Topic guide</button>` : ''}
        <button class="btn" id="lnxNewSet" type="button">New quiz set</button>
      </div>
      <section class="lnx-panel" aria-label="Domain breakdown">
        <h3>Domain breakdown (weakest first)</h3>
        <div class="lnx-dom-list">${domainRows}</div>
      </section>
      <section style="display:flex;flex-direction:column;gap:10px" aria-label="Question review">
        <div class="lnx-panel-head">
          <h3 style="margin:0;font:600 15px var(--f-display)">Question review</h3>
          <div class="lnx-start-btns" role="tablist">
            <button type="button" class="btn${ui.reviewFilter === 'all' ? ' primary' : ''}" data-lnx-rev="all">All (${report.items.length})</button>
            <button type="button" class="btn${ui.reviewFilter === 'missed' ? ' primary' : ''}" data-lnx-rev="missed">Missed (${missedCount})</button>
            <button type="button" class="btn${ui.reviewFilter === 'flagged' ? ' primary' : ''}" data-lnx-rev="flagged">Flagged (${sess.flagged.size})</button>
          </div>
        </div>
        <div class="lnx-rev-list">${reviewHtml}</div>
      </section>`;

    dialog.querySelector('#lnxNewSet')?.addEventListener('click', () => {
      ui.session = null;
      ui.screen = 'setup';
      render();
    });
    dialog.querySelector('#lnxStudyGuide')?.addEventListener('click', () => {
      const q = report.domainBreakdown[0] ? report.domainBreakdown[0].domain.replace(/^\d+\.\d+\s*/, '') : '';
      close();
      if (typeof onOpenGuide === 'function') onOpenGuide(q);
      else if (global.TopicGuide && typeof global.TopicGuide.open === 'function') global.TopicGuide.open({ query: q });
    });
    dialog.querySelector('#lnxRetakeMissed')?.addEventListener('click', () => {
      const missedPool = report.items.filter(x => !x.isCorrect).map(x => presentQuestion(x.q, Date.now()));
      if (!missedPool.length) return;
      ui.session = {
        domain: sess.domain,
        difficulty: sess.difficulty,
        focus: 'missed',
        mode: 'practice',
        questions: missedPool,
        index: 0,
        answers: {},
        flagged: new Set(),
        revealed: {},
        startedAt: Date.now(),
        remainingSec: null,
        report: null,
        elapsedSec: 0
      };
      ui.screen = 'active';
      render();
    });
    dialog.querySelectorAll('[data-lnx-rev]').forEach(btn => {
      btn.addEventListener('click', () => { ui.reviewFilter = btn.dataset.lnxRev; render(); });
    });
  }

  function render() {
    if (!modalRoot) return;
    const dialog = modalRoot.querySelector('.lnx-quiz-dialog');
    if (!dialog) return;
    if (ui.screen === 'active' && ui.session) renderActive(dialog);
    else if (ui.screen === 'results' && ui.session && ui.session.report) renderResults(dialog);
    else renderSetup(dialog);
  }

  function open(opts = {}) {
    if (typeof document === 'undefined') return;
    close();
    ensureStyles();
    onOpenGuide = typeof opts.onOpenGuide === 'function' ? opts.onOpenGuide : null;
    returnFocus = document.activeElement;
    ui.screen = 'setup';
    ui.session = null;
    ui.confirmReset = false;

    const root = document.createElement('div');
    root.id = 'linuxQuizDialog';
    root.className = 'bash-workshop-backdrop';
    root.innerHTML = '<section class="bash-workshop-dialog lnx-quiz-dialog" role="dialog" aria-modal="true" aria-labelledby="lnxQuizTitle"></section>';
    root.addEventListener('click', ev => {
      if (ev.target === root || ev.target.closest('[data-lnx-close]')) close();
    });
    root.addEventListener('keydown', ev => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        close();
      }
    });
    document.body.appendChild(root);
    modalRoot = root;
    render();
    root.querySelector('[data-lnx-close]')?.focus();
  }

  const api = {
    STORAGE_KEY,
    listDomains,
    filterQuestions,
    buildSessionQuestions,
    presentQuestion,
    scoreSession,
    summarizeProgress,
    open,
    close
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.LinuxTestQuiz = api;
})(typeof window !== 'undefined' ? window : globalThis);
