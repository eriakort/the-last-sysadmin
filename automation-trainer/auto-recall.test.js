// Unit tests for Automation Sysadmin Spaced Recall & Exam Readiness scheduler.
'use strict';
const assert = require('node:assert/strict');
const { DOMAINS, CHAPTERS, missions } = require('./auto-missions.js');
const { QUESTIONS } = require('./auto-quiz.js');
const {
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
} = require('./auto-recall.js');

let n = 0;
const t = (cond, msg) => { assert.ok(cond, msg); n++; };

// 1. Mission cards cover all 50 missions cleanly.
const cards = missionCards(missions, CHAPTERS);
assert.equal(cards.length, missions.length, 'every automation mission generates a recall card'); n++;
t(cards.every(c => c.id.startsWith('m:') && c.domain && c.options.length >= 2 && Number.isInteger(c.answer)), 'every card has domain, options, and answer');

// 2. Sync solved missions into immediate review queue.
const t0 = 1_700_000_000_000;
let sched = defaultSchedule();
sched = syncSolvedToSchedule(sched, { 'au-json': true, 'au-first-get': true }, t0);
const due0 = dueCards(sched, { 'au-json': true, 'au-first-get': true }, missions, CHAPTERS, t0);
assert.equal(due0.length, 2, 'newly solved missions become due immediately'); n++;
assert.equal(due0[0].id, 'm:au-json', 'earliest solved card is first'); n++;

// 3. Correct reviews step up through [1, 3, 7, 14, 30] day intervals.
for (let step = 0; step < STAGES_DAYS.length; step++) {
  const now = t0 + step * 1000;
  sched = recordReview(sched, 'm:au-json', true, now);
  const entry = sched.cards['m:au-json'];
  assert.equal(entry.stage, step + 1, `stage advances to ${step + 1}`); n++;
  assert.equal(entry.dueAt, now + STAGES_DAYS[step] * DAY_MS, `interval is ${STAGES_DAYS[step]} days`); n++;
}
assert.equal(stageIntervalDays(1), 1, 'stage 1 is 1 day'); n++;
assert.equal(stageIntervalDays(5), 30, 'stage 5 is 30 days'); n++;

// Not due before scheduled window, due once time elapses.
const notDueYet = dueCards(sched, { 'au-json': true, 'au-first-get': true }, missions, CHAPTERS, t0 + 1000);
assert.equal(notDueYet.length, 1, 'reviewed card drops out of due queue'); n++;
assert.equal(notDueYet[0].id, 'm:au-first-get', 'unreviewed solved card remains due'); n++;

// 4. Lapsed answer resets stage to 0, increments lapses, reschedules for 1 day.
sched = recordReview(sched, 'm:au-json', false, t0 + 40 * DAY_MS);
assert.equal(sched.cards['m:au-json'].stage, 0, 'wrong answer resets stage to 0'); n++;
assert.equal(sched.cards['m:au-json'].lapses, 1, 'wrong answer increments lapses'); n++;
assert.equal(sched.cards['m:au-json'].streak, 0, 'wrong answer resets streak'); n++;
assert.equal(sched.cards['m:au-json'].dueAt, t0 + 41 * DAY_MS, 'wrong answer schedules retry in 1 day'); n++;

// 5. Domain filter in dueCards works.
const dom2Due = dueCards(sched, { 'au-json': true, 'au-first-get': true }, missions, CHAPTERS, t0, '2.0');
assert.equal(dom2Due.length, 1, 'domain filter narrows due cards'); n++;
assert.equal(dom2Due[0].missionId, 'au-first-get', 'domain 2.0 returns au-first-get'); n++;

// 6. Topic-to-mission lookup and readiness breakdown.
const pagingMissions = missionsForTopic('2.3', missions);
t(pagingMissions.some(m => m.id === 'au-paging'), 'topic 2.3 resolves to au-paging mission');

const missedSample = [QUESTIONS.find(q => q.t === '2.3').id, QUESTIONS.find(q => q.t === '3.6').id];
const readiness = computeReadiness({
  domains: DOMAINS,
  chapters: CHAPTERS,
  missions,
  questions: QUESTIONS,
  state: {
    solved: { 'au-json': true, 'au-first-get': true },
    diagnosed: { 'au-json': 'right' },
    recall: sched,
    quiz: { best: { '1.0': 90 }, missed: missedSample }
  },
  now: t0
});
assert.equal(readiness.solved, 2, 'total solved count'); n++;
assert.equal(readiness.total, missions.length, 'total mission count'); n++;
assert.equal(readiness.diagnosed, 1, 'diagnosed count'); n++;
assert.equal(readiness.missedCount, 2, 'missed question count'); n++;
assert.equal(readiness.domains.length, 6, 'all 6 exam domains summarized'); n++;
t(readiness.missedTopics.length === 2 && readiness.missedTopics.every(mt => mt.missions.length >= 1), 'missed quiz sub-topics map back to hands-on missions');

console.log(`Automation recall tests passed (${n} checks).`);
