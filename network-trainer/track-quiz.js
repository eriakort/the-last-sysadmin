(function (global) {
  'use strict';

  const TRACK_META = {
    'network': { id: 'network', label: 'Network Sysadmin', subtitle: 'Tier 1–5 operations, Linux & IOS troubleshooting' },
    'ccna': { id: 'ccna', label: 'CCNA 200-301', subtitle: 'v1.1 (through Feb 2, 2027) and v2.0 (from Feb 3, 2027) blueprints' },
    'ccna-sec': { id: 'ccna-sec', label: 'CCNA Cybersecurity', subtitle: '200-201 CCNACBR v1.2 security operations' },
    'ccnp-ent': { id: 'ccnp-ent', label: 'CCNP Enterprise (R&S)', subtitle: '350-401 ENCOR v1.2 & 300-410 ENARSI v1.1' },
    'ccnp-sec': { id: 'ccnp-sec', label: 'CCNP Security', subtitle: '350-701 SCOR v2.0 & 300-710 SNCF' }
  };

  function allBanks() {
    return (global.TRACK_QUIZ_BANKS && typeof global.TRACK_QUIZ_BANKS === 'object') ? global.TRACK_QUIZ_BANKS : {};
  }

  function getTrackBank(trackId) {
    const banks = allBanks();
    const key = TRACK_META[trackId] ? trackId : 'network';
    const raw = Array.isArray(banks[key]) ? banks[key] : [];
    return raw;
  }


  // CCNA 200-301 is the only track with two blueprints in circulation, so its bank
  // is filtered and grouped by exam version (v1.1 until Feb 2, 2027; v2.0 after).
  const CCNA_TRACK_ID = 'ccna';

  function trackVersions(trackId) {
    if (trackId !== CCNA_TRACK_ID) return null;
    const blueprint = global.CCNA_BLUEPRINT;
    if (!blueprint || !blueprint.CCNA_VERSIONS) return null;
    const ids = ['v1.1', 'v2.0'].filter(v => blueprint.CCNA_VERSIONS[v]);
    if (!ids.length) return null;
    return ids.map(v => ({
      id: v,
      label: blueprint.CCNA_VERSIONS[v].label,
      window: blueprint.CCNA_VERSIONS[v].window || ''
    }));
  }

  function resolveQuizVersion(trackId, requested) {
    const versions = trackVersions(trackId);
    if (!versions) return null;
    return versions.some(v => v.id === requested) ? requested : versions[0].id;
  }

  function versionFromProgress(trackId, PROG) {
    return resolveQuizVersion(trackId, PROG && PROG.ccnaVersion);
  }

  function quizDomainOf(question, trackId, version) {
    if (!question) return null;
    if (trackId === CCNA_TRACK_ID && version === 'v2.0') {
      if (question.v2) return question.v2;
      const blueprint = global.CCNA_BLUEPRINT;
      if (blueprint && typeof blueprint.ccnaV2QuizDomain === 'function') return blueprint.ccnaV2QuizDomain(question);
    }
    return question.domain;
  }

  function isV2OnlyQuestion(question, trackId, version) {
    return trackId === CCNA_TRACK_ID && version === 'v1.1' && !!question.v2Only;
  }

  function isLegacyQuestion(question, trackId, version) {
    return trackId === CCNA_TRACK_ID && version === 'v2.0' && !!question.v2Legacy;
  }

  function blueprintDomainMeta(trackId, version) {
    const blueprint = global.CCNA_BLUEPRINT;
    if (trackId !== CCNA_TRACK_ID || !version || !blueprint || !blueprint.CCNA_VERSIONS[version]) return [];
    return blueprint.CCNA_VERSIONS[version].domains.map(d => ({ id: d.id, weight: d.weight, focus: d.focus }));
  }

  function listDomains(trackId, version) {
    const counts = new Map();
    for (const q of getTrackBank(trackId)) {
      if (isV2OnlyQuestion(q, trackId, version)) continue;
      const domain = version ? quizDomainOf(q, trackId, version) : q.domain;
      const entry = counts.get(domain) || { domain, count: 0, legacy: 0 };
      entry.count++;
      if (isLegacyQuestion(q, trackId, version)) entry.legacy++;
      counts.set(domain, entry);
    }
    const meta = blueprintDomainMeta(trackId, version);
    if (!meta.length) return [...counts.values()];
    const ordered = meta.map(m => {
      const entry = counts.get(m.id) || { domain: m.id, count: 0, legacy: 0 };
      return { ...entry, weight: m.weight, focus: m.focus };
    });
    for (const [domain, entry] of counts) {
      if (!meta.some(m => m.id === domain)) ordered.push(entry);
    }
    return ordered;
  }

  function objectiveCoverageFor(trackId, version) {
    const mod = global.CCNA_OBJECTIVE_COVERAGE;
    if (!mod || typeof mod.coverageByDomain !== 'function') return null;
    if (trackId !== CCNA_TRACK_ID || !version) return null;
    const bank = getTrackBank(trackId);
    if (!bank || !bank.length) return null;
    const report = mod.coverageByDomain(bank, version, {
      skip: q => isV2OnlyQuestion(q, trackId, version)
    });
    if (!report || !report.summary || !report.summary.objectives) return null;
    return report;
  }

  function ensureQuizStore(PROG, trackId) {
    if (!PROG || typeof PROG !== 'object') return { byTrack: {} };
    if (!PROG.quizStats || typeof PROG.quizStats !== 'object') PROG.quizStats = {};
    if (!PROG.quizStats.byTrack || typeof PROG.quizStats.byTrack !== 'object') PROG.quizStats.byTrack = {};
    const key = TRACK_META[trackId] ? trackId : 'network';
    if (!PROG.quizStats.byTrack[key] || typeof PROG.quizStats.byTrack[key] !== 'object') {
      PROG.quizStats.byTrack[key] = { questions: {}, history: [], bestPct: 0, lastPct: null };
    }
    const store = PROG.quizStats.byTrack[key];
    if (!store.questions || typeof store.questions !== 'object') store.questions = {};
    if (!Array.isArray(store.history)) store.history = [];
    return store;
  }

  function summarizeTrackQuizProgress(PROG, trackId, version) {
    const bank = getTrackBank(trackId);
    const store = ensureQuizStore(PROG, trackId);
    let mastered = 0;
    let attempted = 0;
    let missed = 0;
    const domainStats = new Map();

    for (const q of bank) {
      if (isV2OnlyQuestion(q, trackId, version)) continue;
      if (!domainStats.has(quizDomainOf(q, trackId, version))) domainStats.set(quizDomainOf(q, trackId, version), { domain: quizDomainOf(q, trackId, version), total: 0, attempted: 0, correct: 0, missed: 0 });
      const ds = domainStats.get(quizDomainOf(q, trackId, version));
      ds.total++;
      const rec = store.questions[q.id];
      if (rec) {
        attempted++;
        ds.attempted++;
        if (rec.correct) {
          mastered++;
          ds.correct++;
        } else {
          missed++;
          ds.missed++;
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
      trackId,
      version: version || null,
      total: bank.filter(q => !isV2OnlyQuestion(q, trackId, version)).length,
      attempted,
      mastered,
      missed,
      bestPct: store.bestPct || 0,
      lastPct: store.lastPct,
      domains,
      weakestDomain: weakest ? weakest.domain : null,
      missedIds: bank.filter(q => store.questions[q.id] && store.questions[q.id].correct === false).map(q => q.id)
    };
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

  function makeRng(seed) {
    let s = (Number(seed) || 1) >>> 0;
    return () => {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function presentQuestion(q, seed, domainOverride) {
    const opts = Array.isArray(q.options) ? q.options.slice() : [];
    const rng = makeRng(seededHash(q.id + ':' + (seed || 1)));
    const indexed = opts.map((text, origIdx) => ({ text, origIdx }));
    const shuffled = shuffleArray(indexed, rng);
    const answerIndex = shuffled.findIndex(x => x.origIdx === q.answer);
    return {
      ...q,
      ...(domainOverride ? { domain: domainOverride, domainV11: q.domain } : {}),
      displayOptions: shuffled.map(x => x.text),
      displayAnswer: answerIndex >= 0 ? answerIndex : 0
    };
  }

  function filterBankQuestions(trackId, opts = {}, PROG = null) {
    const bank = getTrackBank(trackId);
    const domain = opts.domain || 'all';
    const difficulty = opts.difficulty || 'all';
    const focus = opts.focus || 'all'; // 'all' | 'missed' | 'unseen'
    const store = PROG ? ensureQuizStore(PROG, trackId) : null;

    return bank.filter(q => {
      if (isV2OnlyQuestion(q, trackId, opts.version)) return false;
      if (domain !== 'all' && quizDomainOf(q, trackId, opts.version) !== domain) return false;
      if (difficulty !== 'all' && q.difficulty !== difficulty) return false;
      if (focus === 'missed' && store) {
        const rec = store.questions[q.id];
        if (!rec || rec.correct !== false) return false;
      }
      if (focus === 'unseen' && store) {
        if (store.questions[q.id]) return false;
      }
      return true;
    });
  }

  function buildSessionQuestions(trackId, opts = {}, PROG = null) {
    const pool = filterBankQuestions(trackId, opts, PROG);
    const seed = opts.seed != null ? opts.seed : Date.now();
    const rng = makeRng(seed);
    const ordered = opts.shuffle !== false ? shuffleArray(pool, rng) : pool.slice();
    const limit = opts.count === 'all' ? ordered.length : Math.min(ordered.length, Math.max(1, Number(opts.count) || 10));
    return ordered.slice(0, limit).map(q => presentQuestion(q, seed, opts.version ? quizDomainOf(q, trackId, opts.version) : null));
  }

  function scoreQuizSession(questions, answers) {
    let correct = 0;
    let answered = 0;
    const byDomain = new Map();
    const items = [];

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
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
    const domainBreakdown = [...byDomain.values()].map(d => ({
      ...d,
      pct: d.total ? Math.round((d.correct / d.total) * 100) : 0
    })).sort((a, b) => a.pct - b.pct);

    return { total, answered, correct, missed: total - correct, pct, domainBreakdown, items };
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return String(m).padStart(2, '0') + ':' + String(rem).padStart(2, '0');
  }

  function formatInlineCode(text, esc) {
    const safe = esc(text == null ? '' : String(text));
    return safe.replace(/`([^`]+)`/g, '<code>$1</code>');
  }

  function createTrackQuizController(initialCtx) {
    let ctx = initialCtx;
    const defaultEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const esc = s => (ctx && ctx.esc ? ctx.esc : defaultEsc)(s);
    const state = {
      selectedTrack: TRACK_META[ctx.activeTrackId] ? ctx.activeTrackId : 'network',
      version: versionFromProgress(TRACK_META[ctx.activeTrackId] ? ctx.activeTrackId : 'network', ctx.PROG),
      domain: 'all',
      difficulty: 'all',
      focus: 'all',
      count: 25,
      mode: 'practice', // 'practice' | 'exam'
      screen: 'setup', // 'setup' | 'active' | 'results'
      confirmReset: false,
      session: null,
      reviewFilter: 'all',
      timerHandle: null
    };

    function clearTimer() {
      if (state.timerHandle) {
        clearInterval(state.timerHandle);
        state.timerHandle = null;
      }
    }

    function commitQuestionResult(trackId, q, isCorrect, selectedIdx) {
      const store = ensureQuizStore(ctx.PROG, trackId);
      const prev = store.questions[q.id];
      const firstCorrect = isCorrect && (!prev || !prev.rewarded);
      store.questions[q.id] = {
        correct: !!isCorrect,
        selected: selectedIdx,
        rewarded: Boolean((prev && prev.rewarded) || isCorrect),
        answeredAt: Date.now()
      };
      if (firstCorrect && ctx.PROG && typeof ctx.PROG.xp === 'number') {
        ctx.PROG.xp += 15;
        if (typeof ctx.PROG.streak === 'number') ctx.PROG.streak += 1;
      } else if (!isCorrect && ctx.PROG && typeof ctx.PROG.streak === 'number') {
        ctx.PROG.streak = 0;
      }
      return firstCorrect ? 15 : 0;
    }

    function finishActiveSession() {
      clearTimer();
      const sess = state.session;
      if (!sess) return;
      const store = ensureQuizStore(ctx.PROG, sess.trackId);
      let xpEarned = sess.xpEarned || 0;

      if (sess.mode === 'exam') {
        for (const q of sess.questions) {
          const picked = sess.answers[q.id];
          if (Number.isInteger(picked)) {
            xpEarned += commitQuestionResult(sess.trackId, q, picked === q.displayAnswer, picked);
          }
        }
      }

      const report = scoreQuizSession(sess.questions, sess.answers);
      store.lastPct = report.pct;
      if (report.pct > (store.bestPct || 0)) store.bestPct = report.pct;
      store.history.unshift({
        at: new Date().toISOString(),
        mode: sess.mode,
        domain: sess.domain,
        total: report.total,
        correct: report.correct,
        pct: report.pct
      });
      if (store.history.length > 20) store.history.length = 20;

      sess.xpEarned = xpEarned;
      sess.report = report;
      sess.elapsedSec = Math.max(1, Math.round((Date.now() - sess.startedAt) / 1000));
      state.screen = 'results';
      state.reviewFilter = report.missed > 0 ? 'missed' : 'all';
      if (typeof ctx.saveProg === 'function') ctx.saveProg();
      render();
    }

    function startSession(override = {}) {
      clearTimer();
      const trackId = override.trackId || state.selectedTrack;
      const domain = override.domain != null ? override.domain : state.domain;
      const difficulty = override.difficulty != null ? override.difficulty : state.difficulty;
      const focus = override.focus != null ? override.focus : state.focus;
      const count = override.count != null ? override.count : state.count;
      const mode = override.mode || state.mode;
      const version = override.version != null ? override.version : state.version;

      const questions = buildSessionQuestions(trackId, { version, domain, difficulty, focus, count, seed: Date.now() }, ctx.PROG);
      if (!questions.length) return;

      const timeBudgetSec = mode === 'exam' ? Math.max(300, Math.round(questions.length * 90)) : null;
      state.session = {
        trackId,
        domain,
        difficulty,
        focus,
        mode,
        questions,
        index: 0,
        answers: {},
        flagged: new Set(),
        revealed: {},
        xpEarned: 0,
        startedAt: Date.now(),
        remainingSec: timeBudgetSec,
        report: null,
        elapsedSec: 0
      };
      state.screen = 'active';
      state.confirmReset = false;

      if (mode === 'exam' && typeof setInterval === 'function') {
        state.timerHandle = setInterval(() => {
          if (!state.session || state.screen !== 'active') {
            clearTimer();
            return;
          }
          state.session.remainingSec = Math.max(0, state.session.remainingSec - 1);
          const root = ctx.getRoot();
          const timerEl = root && root.querySelector('#tqTimer');
          if (timerEl) timerEl.textContent = formatDuration(state.session.remainingSec);
          if (state.session.remainingSec <= 0) {
            finishActiveSession();
          }
        }, 1000);
      }

      render();
    }

    function renderSetup(root) {
      const meta = TRACK_META[state.selectedTrack] || TRACK_META.network;
      const summary = summarizeTrackQuizProgress(ctx.PROG, state.selectedTrack, state.version);
      const domains = listDomains(state.selectedTrack, state.version);
      const coverage = objectiveCoverageFor(state.selectedTrack, state.version);
      const versions = trackVersions(state.selectedTrack);
      const activeVersion = versions ? (versions.find(v => v.id === state.version) || versions[0]) : null;
      const versionFieldHtml = versions ? `<div class="tq-field">
              <span class="tq-label">Exam version</span>
              <div class="tq-mode-group" role="radiogroup" aria-label="Exam version">
                ${versions.map(v => `<button type="button" class="tq-mode-btn${state.version === v.id ? ' is-selected' : ''}" data-tq-version="${esc(v.id)}" aria-pressed="${state.version === v.id}"><strong>${esc(v.label)}</strong></button>`).join('')}
              </div>
              <p class="tq-empty">${esc(activeVersion ? activeVersion.window : '')}</p>
            </div>` : '';
      const matchingCount = filterBankQuestions(state.selectedTrack, {
        domain: state.domain,
        difficulty: state.difficulty,
        focus: state.focus,
        version: state.version
      }, ctx.PROG).length;
      const store = ensureQuizStore(ctx.PROG, state.selectedTrack);

      const trackOptions = Object.values(TRACK_META).map(t => {
        const count = getTrackBank(t.id).length;
        return `<option value="${esc(t.id)}"${t.id === state.selectedTrack ? ' selected' : ''}>${esc(t.label)} (${count} questions)</option>`;
      }).join('');

      const domainOptions = `<option value="all"${state.domain === 'all' ? ' selected' : ''}>All blueprint domains (${summary.total})</option>` +
        domains.map(d => `<option value="${esc(d.domain)}"${state.domain === d.domain ? ' selected' : ''}>${esc(d.domain)}${d.weight != null ? ' · ' + d.weight + '% of exam' : ''} (${d.count} Qs)</option>`).join('');

      const focusOptions = [
        ['all', 'All matching questions'],
        ['unseen', 'Unattempted questions only'],
        ['missed', `Missed questions only (${summary.missed})`]
      ].map(([val, lbl]) => `<option value="${val}"${state.focus === val ? ' selected' : ''}>${esc(lbl)}</option>`).join('');

      const domainRows = summary.domains.map(d => {
        const pct = d.total ? Math.round((d.correct / d.total) * 100) : 0;
        const statusText = d.attempted === 0
          ? 'Not tested yet'
          : `${d.correct} / ${d.total} mastered (${d.accuracyPct}% attempted accuracy)`;
        return `<div class="tq-dom-row">
          <div class="tq-dom-head">
            <span class="tq-dom-name">${esc(d.domain)}</span>
            <span class="tq-dom-stat">${esc(statusText)}</span>
          </div>
          <div class="tq-bar"><i style="width:${pct}%"></i></div>
        </div>`;
      }).join('');

      const coverageHtml = coverage ? `<section class="tq-panel" aria-label="Exam objective coverage">
              <div class="tq-panel-head">
                <h2>Objective coverage</h2>
                <span class="tq-obj-summary">${coverage.summary.covered}/${coverage.summary.objectives} objectives</span>
              </div>
              <div class="tq-obj-list">
                ${coverage.domains.map(d => {
                  const tested = d.objectives.length - d.gaps;
                  const pct = d.objectives.length ? Math.round((tested / d.objectives.length) * 100) : 0;
                  const gapText = d.objectives.filter(o => !o.count).map(o => o.id + ' ' + o.label);
                  return `<div class="tq-obj-dom">
                    <div class="tq-obj-dom-head">
                      <span class="tq-obj-dom-name">${esc(d.domain)}</span>
                      <strong class="tq-obj-dom-stat">${tested}/${d.objectives.length}</strong>
                    </div>
                    <div class="tq-bar"><i style="width:${pct}%"></i></div>
                    ${gapText.length ? `<p class="tq-obj-gap">No questions yet: ${esc(gapText.join(' · ').slice(0, 180))}</p>` : ''}
                  </div>`;
                }).join('')}
              </div>
              <p class="tq-empty">${coverage.summary.gaps === 0 ? 'Every objective has practice questions.' : coverage.summary.gaps + ' objective' + (coverage.summary.gaps === 1 ? '' : 's') + ' still have no questions.'}${coverage.unmapped ? ' ' + coverage.unmapped + ' question' + (coverage.unmapped === 1 ? '' : 's') + ' could not be matched to a single objective.' : ''}</p>
            </section>` : '';

      const recentHtml = store.history.length
        ? store.history.slice(0, 4).map(h => `<div class="tq-hist-row">
            <span>${esc(h.mode === 'exam' ? 'Timed exam' : 'Practice')} · ${esc(h.domain === 'all' ? 'All domains' : h.domain)}</span>
            <strong>${h.correct}/${h.total} (${h.pct}%)</strong>
          </div>`).join('')
        : '<p class="tq-empty">No completed sets yet for this track. Start a 10-question warm-up or full 25-question exam drill.</p>';

      root.innerHTML = `<div class="tq-shell">
        <header class="tq-header">
          <div>
            <p class="tq-kicker">Test your knowledge · ${esc(meta.label)}</p>
            <h1 class="tq-title">${esc(meta.label)} Knowledge Assessment</h1>
            <p class="tq-sub">${esc(meta.subtitle)} — realistic CLI syntax, <code>show</code> output interpretation, and troubleshooting scenarios.</p>
          </div>
          <div class="tq-header-actions">
            <button class="btn" id="tqBackOverview" type="button">Back to overview</button>
            <button class="btn" id="tqOpenLabs" type="button">Open practice labs</button>
          </div>
        </header>

        <section class="tq-metrics" aria-label="Knowledge mastery summary">
          <article class="tq-metric-card">
            <span class="tq-metric-label">Question bank</span>
            <strong class="tq-metric-val">${summary.total}</strong>
            <span class="tq-metric-note">${domains.length} exam domains covered</span>
          </article>
          <article class="tq-metric-card">
            <span class="tq-metric-label">Mastered</span>
            <strong class="tq-metric-val">${summary.mastered} / ${summary.total}</strong>
            <span class="tq-metric-note">${summary.attempted} attempted so far</span>
          </article>
          <article class="tq-metric-card">
            <span class="tq-metric-label">Best score</span>
            <strong class="tq-metric-val">${summary.bestPct}%</strong>
            <span class="tq-metric-note">${summary.lastPct == null ? 'No finished sets yet' : 'Latest set: ' + summary.lastPct + '%'}</span>
          </article>
          <article class="tq-metric-card">
            <span class="tq-metric-label">Needs review</span>
            <strong class="tq-metric-val">${summary.missed}</strong>
            <span class="tq-metric-note">${summary.weakestDomain ? 'Weakest: ' + esc(summary.weakestDomain) : 'No missed items queued'}</span>
          </article>
        </section>

        <div class="tq-setup-grid">
          <section class="tq-panel" aria-label="Configure knowledge test">
            <h2>Configure your quiz session</h2>

            <div class="tq-field">
              <label for="tqTrackSelect">Certification / skill track</label>
              <select id="tqTrackSelect">${trackOptions}</select>
            </div>

            ${versionFieldHtml}

            <div class="tq-field-row">
              <div class="tq-field">
                <label for="tqDomainSelect">Domain</label>
                <select id="tqDomainSelect">${domainOptions}</select>
              </div>
              <div class="tq-field">
                <label for="tqDifficultySelect">Difficulty</label>
                <select id="tqDifficultySelect">
                  <option value="all"${state.difficulty === 'all' ? ' selected' : ''}>All levels (Core + Exam)</option>
                  <option value="core"${state.difficulty === 'core' ? ' selected' : ''}>Core concepts &amp; CLI</option>
                  <option value="exam"${state.difficulty === 'exam' ? ' selected' : ''}>Exam scenarios &amp; show outputs</option>
                </select>
              </div>
            </div>

            <div class="tq-field-row">
              <div class="tq-field">
                <label for="tqFocusSelect">Question filter</label>
                <select id="tqFocusSelect">${focusOptions}</select>
              </div>
              <div class="tq-field">
                <label for="tqCountSelect">Set length</label>
                <select id="tqCountSelect">
                  <option value="10"${state.count === 10 ? ' selected' : ''}>10 questions (Quick drill)</option>
                  <option value="25"${state.count === 25 ? ' selected' : ''}>25 questions (Standard set)</option>
                  <option value="40"${state.count === 40 ? ' selected' : ''}>40 questions (Deep review)</option>
                  <option value="all"${state.count === 'all' ? ' selected' : ''}>All matching (${matchingCount})</option>
                </select>
              </div>
            </div>

            <div class="tq-field">
              <span class="tq-label">Session mode</span>
              <div class="tq-mode-group" role="radiogroup" aria-label="Session mode">
                <button type="button" class="tq-mode-btn${state.mode === 'practice' ? ' is-selected' : ''}" data-tq-mode="practice" aria-pressed="${state.mode === 'practice'}">
                  <strong>Practice mode</strong>
                  <span>Instant rationale &amp; explanation after every question</span>
                </button>
                <button type="button" class="tq-mode-btn${state.mode === 'exam' ? ' is-selected' : ''}" data-tq-mode="exam" aria-pressed="${state.mode === 'exam'}">
                  <strong>Timed exam simulation</strong>
                  <span>Countdown timer · score report &amp; review at submission</span>
                </button>
              </div>
            </div>

            <div class="tq-start-bar">
              <span class="tq-match-count">Matching pool: <strong>${matchingCount}</strong> questions</span>
              <div class="tq-start-btns">
                ${summary.missed > 0 ? `<button class="btn" id="tqDrillMissed" type="button">Drill ${summary.missed} missed</button>` : ''}
                <button class="btn primary" id="tqStartBtn" type="button"${matchingCount === 0 ? ' disabled' : ''}>Start knowledge test</button>
              </div>
            </div>
          </section>

          <aside class="tq-side">
            <section class="tq-panel" aria-label="Domain coverage">
              <div class="tq-panel-head">
                <h2>Domain mastery</h2>
                ${summary.attempted > 0 ? (state.confirmReset
                  ? `<div class="tq-reset-confirm"><button class="btn sm bad" id="tqConfirmReset" type="button">Confirm clear</button><button class="btn sm" id="tqCancelReset" type="button">Cancel</button></div>`
                  : `<button class="btn sm" id="tqResetStats" type="button">Reset stats</button>`) : ''}
              </div>
              <div class="tq-dom-list">${domainRows}</div>
            </section>

            ${coverageHtml}
            <section class="tq-panel" aria-label="Recent sessions">
              <h2>Recent results</h2>
              <div class="tq-hist-list">${recentHtml}</div>
            </section>
          </aside>
        </div>
      </div>`;

      root.querySelector('#tqBackOverview')?.addEventListener('click', () => ctx.showWorkspaceView('overview'));
      root.querySelector('#tqOpenLabs')?.addEventListener('click', () => {
        ctx.showWorkspaceView(ctx.isExamTrack ? 'ccna-labs' : 'workbench');
      });
      root.querySelector('#tqTrackSelect')?.addEventListener('change', e => {
        state.selectedTrack = e.target.value;
        state.version = versionFromProgress(e.target.value, ctx.PROG);
        state.domain = 'all';
        state.confirmReset = false;
        render();
      });
      root.querySelectorAll('[data-tq-version]').forEach(btn => {
        btn.addEventListener('click', () => {
          const next = btn.getAttribute('data-tq-version');
          if (!next || next === state.version) return;
          state.version = resolveQuizVersion(state.selectedTrack, next);
          state.domain = 'all';
          if (ctx.PROG) ctx.PROG.ccnaVersion = state.version;
          if (typeof ctx.saveProg === 'function') ctx.saveProg();
          render();
        });
      });
      root.querySelector('#tqDomainSelect')?.addEventListener('change', e => {
        state.domain = e.target.value;
        render();
      });
      root.querySelector('#tqDifficultySelect')?.addEventListener('change', e => {
        state.difficulty = e.target.value;
        render();
      });
      root.querySelector('#tqFocusSelect')?.addEventListener('change', e => {
        state.focus = e.target.value;
        render();
      });
      root.querySelector('#tqCountSelect')?.addEventListener('change', e => {
        state.count = e.target.value === 'all' ? 'all' : Number(e.target.value);
        render();
      });
      root.querySelectorAll('[data-tq-mode]').forEach(btn => {
        btn.addEventListener('click', () => {
          state.mode = btn.dataset.tqMode === 'exam' ? 'exam' : 'practice';
          render();
        });
      });
      root.querySelector('#tqStartBtn')?.addEventListener('click', () => startSession());
      root.querySelector('#tqDrillMissed')?.addEventListener('click', () => {
        startSession({ focus: 'missed', domain: 'all', difficulty: 'all', count: 'all', mode: 'practice' });
      });
      root.querySelector('#tqResetStats')?.addEventListener('click', () => {
        state.confirmReset = true;
        render();
      });
      root.querySelector('#tqCancelReset')?.addEventListener('click', () => {
        state.confirmReset = false;
        render();
      });
      root.querySelector('#tqConfirmReset')?.addEventListener('click', () => {
        const s = ensureQuizStore(ctx.PROG, state.selectedTrack);
        s.questions = {};
        s.history = [];
        s.bestPct = 0;
        s.lastPct = null;
        state.confirmReset = false;
        if (state.focus === 'missed') state.focus = 'all';
        if (typeof ctx.saveProg === 'function') ctx.saveProg();
        render();
      });
    }

    function renderActive(root) {
      const sess = state.session;
      const q = sess.questions[sess.index];
      const total = sess.questions.length;
      const meta = TRACK_META[sess.trackId] || TRACK_META.network;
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
          'tq-nav-num',
          idx === sess.index ? 'is-current' : '',
          hasAns ? 'is-answered' : '',
          ok ? 'is-correct' : '',
          bad ? 'is-wrong' : '',
          sess.flagged.has(item.id) ? 'is-flagged' : ''
        ].filter(Boolean).join(' ');
        return `<button type="button" class="${cls}" data-tq-jump="${idx}" aria-label="Question ${idx + 1}${sess.flagged.has(item.id) ? ' (flagged)' : ''}">${idx + 1}</button>`;
      }).join('');

      const optionsHtml = q.displayOptions.map((optText, idx) => {
        const selected = picked === idx;
        const correctOpt = isRevealed && idx === q.displayAnswer;
        const wrongPicked = isRevealed && selected && idx !== q.displayAnswer;
        const cls = [
          'tq-option',
          selected ? 'is-selected' : '',
          correctOpt ? 'is-correct' : '',
          wrongPicked ? 'is-wrong' : ''
        ].filter(Boolean).join(' ');
        const stateTag = correctOpt ? '✓ Correct' : (wrongPicked ? '✗ Your pick' : (selected ? 'Selected' : ''));
        return `<button type="button" class="${cls}" data-tq-opt="${idx}" aria-pressed="${selected}"${isRevealed ? ' disabled' : ''}>
          <span class="tq-opt-key">${letters[idx]}</span>
          <span class="tq-opt-text">${formatInlineCode(optText, esc)}</span>
          ${stateTag ? `<span class="tq-opt-state">${esc(stateTag)}</span>` : ''}
        </button>`;
      }).join('');

      const feedbackHtml = isRevealed ? `<div class="tq-feedback ${picked === q.displayAnswer ? 'is-good' : 'is-bad'}" role="status">
        <div class="tq-fb-title">${picked === q.displayAnswer
          ? `✓ Correct${q.lastXpAward ? ' (+' + q.lastXpAward + ' XP)' : ''}`
          : `✗ Incorrect · Correct answer is ${letters[q.displayAnswer]}`}</div>
        <p>${formatInlineCode(q.because, esc)}</p>
      </div>` : '';

      root.innerHTML = `<div class="tq-shell tq-active">
        <div class="tq-topbar">
          <div class="tq-topbar-meta">
            <span class="tq-kicker">${esc(meta.label)} · ${sess.mode === 'exam' ? 'Timed Exam Simulation' : 'Practice Mode'}</span>
            <strong>Question ${sess.index + 1} of ${total} (${answeredCount} answered)</strong>
          </div>
          <div class="tq-topbar-right">
            ${sess.mode === 'exam' ? `<span class="tq-timer" id="tqTimer" aria-label="Time remaining">${formatDuration(sess.remainingSec)}</span>` : ''}
            <button type="button" class="btn sm${isFlagged ? ' is-flagged-btn' : ''}" id="tqFlagBtn">${isFlagged ? '★ Flagged' : '☆ Flag'}</button>
            <button type="button" class="btn sm" id="tqEndBtn">Finish &amp; score</button>
            <button type="button" class="btn sm" id="tqQuitBtn">Exit</button>
          </div>
        </div>

        <div class="tq-progress-track" aria-hidden="true"><i style="width:${pctDone}%"></i></div>

        <div class="tq-active-grid">
          <article class="tq-question-card" aria-label="Active question">
            <div class="tq-q-meta">
              <span>${esc(q.domain)}</span>
              <span aria-hidden="true">·</span>
              <span>${esc(q.topic)}</span>
              <span aria-hidden="true">·</span>
              <span>${q.difficulty === 'exam' ? 'Exam level' : 'Core level'}</span>
              <span aria-hidden="true">·</span>
              <code>${esc(q.command)}</code>
            </div>

            <h2 class="tq-q-prompt">${formatInlineCode(q.q, esc)}</h2>

            ${q.code ? `<pre class="tq-code">${esc(q.code)}</pre>` : ''}

            <div class="tq-options" role="group" aria-label="Answer choices">${optionsHtml}</div>

            ${feedbackHtml}

            <div class="tq-q-actions">
              <button type="button" class="btn" id="tqPrevBtn"${sess.index === 0 ? ' disabled' : ''}>← Previous</button>
              ${sess.index < total - 1
                ? `<button type="button" class="btn primary" id="tqNextBtn">Next question →</button>`
                : `<button type="button" class="btn primary" id="tqSubmitBtn">Submit &amp; view score</button>`}
            </div>
          </article>

          <aside class="tq-nav-card" aria-label="Question navigator">
            <h3>Question navigator</h3>
            <p class="tq-nav-hint">Select any item to jump. Flag uncertain questions to review before scoring.</p>
            <div class="tq-nav-grid">${navDots}</div>
          </aside>
        </div>
      </div>`;

      root.querySelectorAll('[data-tq-opt]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (sess.mode === 'practice' && sess.revealed[q.id]) return;
          const idx = Number(btn.dataset.tqOpt);
          sess.answers[q.id] = idx;
          if (sess.mode === 'practice') {
            sess.revealed[q.id] = true;
            const gained = commitQuestionResult(sess.trackId, q, idx === q.displayAnswer, idx);
            q.lastXpAward = gained;
            sess.xpEarned += gained;
            if (typeof ctx.saveProg === 'function') ctx.saveProg();
          }
          render();
        });
      });

      root.querySelectorAll('[data-tq-jump]').forEach(btn => {
        btn.addEventListener('click', () => {
          sess.index = Number(btn.dataset.tqJump);
          render();
        });
      });

      root.querySelector('#tqFlagBtn')?.addEventListener('click', () => {
        if (sess.flagged.has(q.id)) sess.flagged.delete(q.id);
        else sess.flagged.add(q.id);
        render();
      });

      root.querySelector('#tqPrevBtn')?.addEventListener('click', () => {
        if (sess.index > 0) {
          sess.index--;
          render();
        }
      });

      root.querySelector('#tqNextBtn')?.addEventListener('click', () => {
        if (sess.index < total - 1) {
          sess.index++;
          render();
        }
      });

      root.querySelector('#tqSubmitBtn')?.addEventListener('click', finishActiveSession);
      root.querySelector('#tqEndBtn')?.addEventListener('click', finishActiveSession);
      root.querySelector('#tqQuitBtn')?.addEventListener('click', () => {
        clearTimer();
        state.session = null;
        state.screen = 'setup';
        render();
      });
    }

    function renderResults(root) {
      const sess = state.session;
      const report = sess.report;
      const meta = TRACK_META[sess.trackId] || TRACK_META.network;
      const letters = ['A', 'B', 'C', 'D'];
      const passReady = report.pct >= 75;

      const domainRows = report.domainBreakdown.map(d => `<div class="tq-dom-row">
        <div class="tq-dom-head">
          <span class="tq-dom-name">${esc(d.domain)}</span>
          <span class="tq-dom-stat">${d.correct} / ${d.total} (${d.pct}%)</span>
        </div>
        <div class="tq-bar"><i style="width:${d.pct}%"></i></div>
      </div>`).join('');

      const filteredItems = report.items.filter(({ q, isCorrect }) => {
        if (state.reviewFilter === 'missed') return !isCorrect;
        if (state.reviewFilter === 'flagged') return sess.flagged.has(q.id);
        return true;
      });

      const reviewHtml = filteredItems.length ? filteredItems.map(({ q, picked, isAnswered, isCorrect }) => {
        const pickedLabel = isAnswered ? `${letters[picked]}. ${q.displayOptions[picked]}` : 'Unanswered';
        const correctLabel = `${letters[q.displayAnswer]}. ${q.displayOptions[q.displayAnswer]}`;
        return `<article class="tq-rev-card ${isCorrect ? 'is-good' : 'is-bad'}">
          <div class="tq-q-meta">
            <span>${isCorrect ? '✓ Correct' : '✗ Incorrect'}</span>
            <span aria-hidden="true">·</span>
            <span>${esc(q.domain)}</span>
            <span aria-hidden="true">·</span>
            <span>${esc(q.topic)}</span>
            <span aria-hidden="true">·</span>
            <code>${esc(q.command)}</code>
          </div>
          <h4>${formatInlineCode(q.q, esc)}</h4>
          ${q.code ? `<pre class="tq-code">${esc(q.code)}</pre>` : ''}
          <div class="tq-rev-answers">
            <div><strong>Your answer:</strong> ${formatInlineCode(pickedLabel, esc)}</div>
            ${!isCorrect ? `<div><strong>Correct answer:</strong> ${formatInlineCode(correctLabel, esc)}</div>` : ''}
          </div>
          <p class="tq-rev-because">${formatInlineCode(q.because, esc)}</p>
        </article>`;
      }).join('') : '<p class="tq-empty">No questions match this review filter.</p>';

      const missedCount = report.items.filter(x => !x.isCorrect).length;

      root.innerHTML = `<div class="tq-shell">
        <header class="tq-header">
          <div>
            <p class="tq-kicker">${esc(meta.label)} · Assessment Complete</p>
            <h1 class="tq-title">${report.correct} / ${report.total} (${report.pct}%) — ${passReady ? '✓ Exam-ready score' : '✗ Review recommended'}</h1>
            <p class="tq-sub">Completed in ${formatDuration(sess.elapsedSec)}${sess.xpEarned ? ' · Earned +' + sess.xpEarned + ' XP' : ''}</p>
          </div>
          <div class="tq-header-actions">
            ${missedCount > 0 ? `<button class="btn primary" id="tqRetakeMissed" type="button">Retake ${missedCount} missed</button>` : ''}
            ${report.domainBreakdown.length ? `<button class="btn" id="tqStudyGuide" type="button">Study ${esc(report.domainBreakdown[0].domain.replace(/^\d+\.\d+\s*/, ''))} in Topic guide</button>` : ''}
            <button class="btn" id="tqNewSet" type="button">New quiz set</button>
          </div>
        </header>

        <section class="tq-panel" aria-label="Domain accuracy breakdown">
          <h2>Domain breakdown (weakest first)</h2>
          <div class="tq-dom-list">${domainRows}</div>
        </section>

        <section class="tq-review-section" aria-label="Question review">
          <div class="tq-review-bar">
            <h2>Question-by-question review</h2>
            <div class="tq-filter-tabs" role="tablist">
              <button type="button" class="btn sm${state.reviewFilter === 'all' ? ' primary' : ''}" data-tq-rev="all">All (${report.items.length})</button>
              <button type="button" class="btn sm${state.reviewFilter === 'missed' ? ' primary' : ''}" data-tq-rev="missed">Missed (${missedCount})</button>
              <button type="button" class="btn sm${state.reviewFilter === 'flagged' ? ' primary' : ''}" data-tq-rev="flagged">Flagged (${sess.flagged.size})</button>
            </div>
          </div>
          <div class="tq-rev-list">${reviewHtml}</div>
        </section>
      </div>`;

      root.querySelector('#tqNewSet')?.addEventListener('click', () => {
        state.session = null;
        state.screen = 'setup';
        render();
      });

      root.querySelector('#tqStudyGuide')?.addEventListener('click', () => {
        const weakest = report.domainBreakdown[0] ? report.domainBreakdown[0].domain.replace(/^\d+\.\d+\s*/, '') : '';
        if (global.TopicGuide && typeof global.TopicGuide.open === 'function') global.TopicGuide.open({ query: weakest });
      });

      root.querySelector('#tqRetakeMissed')?.addEventListener('click', () => {
        const missedPool = report.items.filter(x => !x.isCorrect).map(x => presentQuestion(x.q, Date.now()));
        if (!missedPool.length) return;
        state.session = {
          trackId: sess.trackId,
          domain: sess.domain,
          difficulty: sess.difficulty,
          focus: 'missed',
          mode: 'practice',
          questions: missedPool,
          index: 0,
          answers: {},
          flagged: new Set(),
          revealed: {},
          xpEarned: 0,
          startedAt: Date.now(),
          remainingSec: null,
          report: null,
          elapsedSec: 0
        };
        state.screen = 'active';
        render();
      });

      root.querySelectorAll('[data-tq-rev]').forEach(btn => {
        btn.addEventListener('click', () => {
          state.reviewFilter = btn.dataset.tqRev;
          render();
        });
      });
    }

    function render() {
      const root = ctx.getRoot();
      if (!root) return;
      if (state.screen === 'active' && state.session) renderActive(root);
      else if (state.screen === 'results' && state.session && state.session.report) renderResults(root);
      else renderSetup(root);
    }

    return {
      render,
      startSession,
      finishActiveSession,
      setContext(nextCtx) { ctx = nextCtx; },
      state
    };
  }

  let activeController = null;
  let activeKey = null;

  global.renderTrackQuiz = function renderTrackQuiz(ctx) {
    const key = ctx.activeTrackId || 'network';
    if (!activeController || activeKey !== key) {
      activeKey = key;
      activeController = createTrackQuizController(ctx);
    } else {
      activeController.setContext(ctx);
    }
    activeController.render();
    return activeController;
  };

  global.TrackQuizEngine = {
    TRACK_META,
    getTrackBank,
    trackVersions,
    resolveQuizVersion,
    versionFromProgress,
    quizDomainOf,
    isLegacyQuestion,
    isV2OnlyQuestion,
    blueprintDomainMeta,
    listDomains,
    ensureQuizStore,
    summarizeTrackQuizProgress,
    filterBankQuestions,
    buildSessionQuestions,
    scoreQuizSession,
    presentQuestion,
    createTrackQuizController
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.TrackQuizEngine;
  }
})(typeof window !== 'undefined' ? window : globalThis);
