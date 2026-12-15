// Unit tests for SQL Sysadmin's adaptive spaced recall scheduler & topic quiz builder.
'use strict';
const assert = require('node:assert/strict');
const { missions } = require('./sql-missions');
const {
  DAY_MS,
  STAGES_DAYS,
  QUIZ_TOPICS,
  CONCEPT_BANK,
  missionCards,
  defaultSchedule,
  syncSolvedToSchedule,
  recordReview,
  dueCards,
  allCardsForTopic,
  buildQuizDeck
} = require('./sql-recall');

const ok = m => console.log('  ✓ ' + m);
const T0 = 1765000000000;

// Curated concept bank & mission cards sanity checks
{
  assert.ok(QUIZ_TOPICS.length >= 6);
  assert.ok(CONCEPT_BANK.length >= 120, 'expected >= 120 curated DBA concept questions, got ' + CONCEPT_BANK.length);
  const topicIds = new Set(QUIZ_TOPICS.map(t => t.id));
  const countsByTopic = {};
  for (const c of CONCEPT_BANK) {
    assert.ok(topicIds.has(c.topic), 'valid topic on ' + c.id);
    assert.ok(Array.isArray(c.options) && c.options.length >= 3);
    assert.equal(new Set(c.options).size, c.options.length, 'distinct options on ' + c.id);
    assert.ok(c.answer >= 0 && c.answer < c.options.length);
    assert.ok(typeof c.because === 'string' && c.because.trim().length > 15, 'rationale on ' + c.id);
    countsByTopic[c.topic] = (countsByTopic[c.topic] || 0) + 1;
  }
  for (const t of QUIZ_TOPICS) {
    if (t.id === 'all') continue;
    assert.ok((countsByTopic[t.id] || 0) >= 20, `expected >= 20 curated cards in ${t.id}, got ${countsByTopic[t.id] || 0}`);
  }
  const mCards = missionCards(missions);
  assert.equal(mCards.length, missions.postgres.length + missions.mssql.length, 'every mission contributes a diagnose recall card');
  const allPool = allCardsForTopic('all', missions, 'all');
  assert.ok(allPool.length >= 200, 'expected >= 200 total deduplicated quiz cards, got ' + allPool.length);
  assert.equal(new Set(allPool.map(c => c.id)).size, allPool.length, 'unique IDs across concept + mission cards');
  assert.equal(new Set(allPool.map(c => c.q.trim().toLowerCase())).size, allPool.length, 'unique prompts across concept + mission cards');
  ok(`concept bank (${CONCEPT_BANK.length}) and mission cards (${mCards.length}) yield ${allPool.length} unique questions across both engines`);
}

// Scheduling progression and lapse reset
{
  let sched = defaultSchedule();
  const solved = { 'pg-first-look': true, 'ms-log-chain': true };
  sched = syncSolvedToSchedule(sched, solved, T0);
  assert.equal(sched.cards['m:pg-first-look'].stage, 0);
  assert.equal(sched.cards['m:pg-first-look'].dueAt, T0);

  let due = dueCards(sched, solved, missions, T0);
  assert.equal(due.length, 2, 'newly solved missions enter recall queue immediately');

  // Correct reviews step through [1, 3, 7, 14, 30] days
  let now = T0;
  for (let i = 0; i < STAGES_DAYS.length; i++) {
    sched = recordReview(sched, 'm:pg-first-look', true, now);
    const card = sched.cards['m:pg-first-look'];
    assert.equal(card.stage, i + 1);
    assert.equal(card.streak, i + 1);
    assert.equal(card.dueAt, now + STAGES_DAYS[i] * DAY_MS);
    now = card.dueAt;
  }

  // Not due right after completion
  due = dueCards(sched, solved, missions, T0 + 60000, 'postgres');
  assert.equal(due.length, 0, 'reviewed postgres card is no longer due right away');
  assert.equal(dueCards(sched, solved, missions, T0 + 60000, 'mssql').length, 1, 'unreviewed mssql card remains due');

  // Lapse resets stage/streak, increments lapses, reschedules for +1 day
  sched = recordReview(sched, 'm:pg-first-look', false, now);
  const lapsed = sched.cards['m:pg-first-look'];
  assert.equal(lapsed.stage, 0);
  assert.equal(lapsed.streak, 0);
  assert.equal(lapsed.lapses, 1);
  assert.equal(lapsed.dueAt, now + DAY_MS);

  ok('spaced recall intervals advance cleanly and lapses reset stage and schedule +1d');
}

// Topic filtering, de-duplication, and deterministic quiz deck builder
{
  const secCards = allCardsForTopic('security', missions, 'all');
  assert.ok(secCards.length >= 6);
  assert.ok(secCards.every(c => c.topic === 'security'));
  assert.equal(new Set(secCards.map(c => c.id)).size, secCards.length, 'no duplicate IDs');
  assert.equal(new Set(secCards.map(c => c.q.trim().toLowerCase())).size, secCards.length, 'no duplicate questions');

  const deck1 = buildQuizDeck({ topic: 'recovery', engine: 'mssql', missionsObj: missions, limit: 5, seed: 42, now: T0 });
  const deck2 = buildQuizDeck({ topic: 'recovery', engine: 'mssql', missionsObj: missions, limit: 5, seed: 42, now: T0 });
  assert.equal(deck1.length, 5);
  assert.ok(deck1.every(c => c.topic === 'recovery' && c.engine === 'mssql'));
  assert.deepEqual(deck1.map(c => c.id), deck2.map(c => c.id), 'deterministic quiz deck ordering');

  ok('topic filtering, de-duplication, and quiz deck builder work as specified');
}

console.log('SQL Recall unit tests passed.');
