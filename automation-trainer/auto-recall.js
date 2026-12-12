// Automation Sysadmin — Spaced Recall & Exam Readiness scheduler.
// Shared by the browser workspace and Node unit tests.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AutoRecall = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DAY_MS = 86400000;
  const STAGES_DAYS = [1, 3, 7, 14, 30];

  function stageIntervalDays(stage) {
    const s = Number.isFinite(stage) ? Math.max(0, Math.floor(stage)) : 0;
    if (s <= 0) return STAGES_DAYS[0];
    return STAGES_DAYS[Math.min(s - 1, STAGES_DAYS.length - 1)];
  }

  function defaultSchedule() {
    return { cards: {} };
  }

  function cloneSchedule(schedule) {
    const out = { cards: {} };
    const src = schedule && schedule.cards && typeof schedule.cards === 'object' ? schedule.cards : {};
    for (const k of Object.keys(src)) {
      const e = src[k];
      if (e && typeof e === 'object') {
        out.cards[k] = {
          stage: Number.isFinite(e.stage) ? Math.max(0, Math.floor(e.stage)) : 0,
          dueAt: Number.isFinite(e.dueAt) ? e.dueAt : 0,
          lastReviewedAt: Number.isFinite(e.lastReviewedAt) ? e.lastReviewedAt : 0,
          lapses: Number.isFinite(e.lapses) ? Math.max(0, Math.floor(e.lapses)) : 0,
          streak: Number.isFinite(e.streak) ? Math.max(0, Math.floor(e.streak)) : 0
        };
      }
    }
    return out;
  }

  function syncSolvedToSchedule(schedule, solvedMap, now = Date.now()) {
    const next = cloneSchedule(schedule);
    const solved = solvedMap && typeof solvedMap === 'object' ? solvedMap : {};
    for (const id of Object.keys(solved)) {
      if (!solved[id]) continue;
      const cardId = id.startsWith('m:') ? id : 'm:' + id;
      if (!next.cards[cardId]) {
        next.cards[cardId] = {
          stage: 0,
          dueAt: now,
          lastReviewedAt: 0,
          lapses: 0,
          streak: 0
        };
      }
    }
    return next;
  }

  function recordReview(schedule, cardId, correct, now = Date.now()) {
    const next = cloneSchedule(schedule);
    const prev = next.cards[cardId] || { stage: 0, dueAt: now, lastReviewedAt: 0, lapses: 0, streak: 0 };
    if (correct) {
      const idx = Math.min(prev.stage, STAGES_DAYS.length - 1);
      const days = STAGES_DAYS[idx];
      next.cards[cardId] = {
        stage: Math.min(STAGES_DAYS.length, prev.stage + 1),
        dueAt: now + days * DAY_MS,
        lastReviewedAt: now,
        lapses: prev.lapses,
        streak: prev.streak + 1
      };
    } else {
      next.cards[cardId] = {
        stage: 0,
        dueAt: now + DAY_MS,
        lastReviewedAt: now,
        lapses: prev.lapses + 1,
        streak: 0
      };
    }
    return next;
  }

  function missionCards(missions, chapters) {
    const chMap = new Map((Array.isArray(chapters) ? chapters : []).map(c => [c.id, c]));
    return (Array.isArray(missions) ? missions : [])
      .filter(m => m && m.diagnose && Array.isArray(m.diagnose.options) && m.diagnose.options.length >= 2)
      .map(m => {
        const ch = chMap.get(m.ch);
        return {
          id: 'm:' + m.id,
          missionId: m.id,
          domain: ch ? ch.domain : '',
          ch: m.ch,
          chapterN: ch ? ch.n : 0,
          title: m.title,
          ticketId: m.ticket && m.ticket.id ? m.ticket.id : m.id,
          topics: Array.isArray(m.topics) ? m.topics.slice() : [],
          q: m.diagnose.q,
          options: m.diagnose.options.slice(),
          answer: m.diagnose.answer,
          because: m.diagnose.because || ''
        };
      });
  }

  function dueCards(schedule, solvedMap, missions, chapters, now = Date.now(), domainFilter = 'all') {
    const solved = solvedMap && typeof solvedMap === 'object' ? solvedMap : {};
    const sched = syncSolvedToSchedule(schedule, solved, now);
    const cards = missionCards(missions, chapters).filter(c => {
      if (!solved[c.missionId]) return false;
      if (domainFilter && domainFilter !== 'all' && c.domain !== domainFilter) return false;
      const entry = sched.cards[c.id];
      return !entry || entry.dueAt <= now;
    });
    cards.sort((a, b) => {
      const ea = sched.cards[a.id];
      const eb = sched.cards[b.id];
      const da = ea ? ea.dueAt : 0;
      const db = eb ? eb.dueAt : 0;
      if (da !== db) return da - db;
      return (eb ? eb.lapses : 0) - (ea ? ea.lapses : 0);
    });
    return cards.map(c => Object.assign({}, c, { entry: sched.cards[c.id] }));
  }

  function missionsForTopic(topicCode, missions) {
    const code = String(topicCode || '').trim();
    if (!code) return [];
    return (Array.isArray(missions) ? missions : [])
      .filter(m => Array.isArray(m.topics) && m.topics.includes(code))
      .map(m => ({ id: m.id, title: m.title, ticketId: m.ticket && m.ticket.id ? m.ticket.id : m.id }));
  }

  function computeReadiness(opts = {}) {
    const domains = Array.isArray(opts.domains) ? opts.domains : [];
    const chapters = Array.isArray(opts.chapters) ? opts.chapters : [];
    const missions = Array.isArray(opts.missions) ? opts.missions : [];
    const questions = Array.isArray(opts.questions) ? opts.questions : [];
    const state = opts.state || {};
    const now = Number.isFinite(opts.now) ? opts.now : Date.now();

    const chDomain = new Map(chapters.map(c => [c.id, c.domain]));
    const solvedMap = state.solved || {};
    const diagMap = state.diagnosed || {};
    const quizBest = (state.quiz && state.quiz.best) || {};
    const missedIds = Array.isArray(state.quiz && state.quiz.missed) ? state.quiz.missed : [];
    const missedSet = new Set(missedIds);

    const dueList = dueCards(state.recall, solvedMap, missions, chapters, now, 'all');
    const dueByDomain = new Map();
    for (const c of dueList) dueByDomain.set(c.domain, (dueByDomain.get(c.domain) || 0) + 1);

    const missedTopicCounts = new Map();
    const missedDomainCounts = new Map();
    for (const q of questions) {
      if (!missedSet.has(q.id)) continue;
      missedDomainCounts.set(q.d, (missedDomainCounts.get(q.d) || 0) + 1);
      missedTopicCounts.set(q.t, (missedTopicCounts.get(q.t) || 0) + 1);
    }

    const domainRows = domains.map(d => {
      const ms = missions.filter(m => chDomain.get(m.ch) === d.id);
      const solved = ms.filter(m => solvedMap[m.id]).length;
      const diagnosed = ms.filter(m => diagMap[m.id] === 'right').length;
      const best = quizBest[d.id] != null ? quizBest[d.id] : null;
      const due = dueByDomain.get(d.id) || 0;
      const missed = missedDomainCounts.get(d.id) || 0;
      const nextUnsolved = ms.find(m => !solvedMap[m.id]) || null;
      return {
        id: d.id,
        name: d.name,
        weight: d.weight,
        solved,
        total: ms.length,
        diagnosed,
        quizBest: best,
        dueCount: due,
        missedCount: missed,
        nextUnsolvedId: nextUnsolved ? nextUnsolved.id : null,
        nextUnsolvedTitle: nextUnsolved ? nextUnsolved.title : null
      };
    });

    const missedTopics = [...missedTopicCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([topic, count]) => ({
        topic,
        count,
        missions: missionsForTopic(topic, missions)
      }));

    return {
      solved: missions.filter(m => solvedMap[m.id]).length,
      total: missions.length,
      diagnosed: missions.filter(m => diagMap[m.id] === 'right').length,
      dueCount: dueList.length,
      missedCount: missedSet.size,
      domains: domainRows,
      missedTopics
    };
  }

  const api = {
    DAY_MS,
    STAGES_DAYS,
    stageIntervalDays,
    defaultSchedule,
    syncSolvedToSchedule,
    recordReview,
    missionCards,
    dueCards,
    missionsForTopic,
    computeReadiness
  };

  return api;
});
