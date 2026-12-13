'use strict';

const assert = require('node:assert/strict');
const TrackSync = require('./track-sync.js');

const ok = (m) => console.log('  ✓ ' + m);

// 1. Export payload scrubs mock Cisco credential keys and normalizes state.
{
  const payload = TrackSync.buildBackupPayload('automation', {
    solved: { 'au-json': true, bad: 'yes' },
    diagnosed: { 'au-json': 'right', 'au-yaml': 'tried' },
    answers: { 'au-status': { 0: 'right' } },
    work: {
      'au-first-get': {
        files: { 'orgs.py': 'print(1)\n' },
        env: {
          MERAKI_DASHBOARD_API_KEY: 'super-secret-mock',
          WEBEX_TOKEN: 'secret-token',
          CUSTOM_FLAG: 'keep-me'
        }
      }
    },
    quiz: { best: { '1.0': 92 }, missed: ['q1'], history: [{ at: '2026-12-01', score: 9, total: 10 }] }
  });
  assert.equal(payload.app, 'the-last-sysadmin');
  assert.equal(payload.schemaVersion, 1);
  assert.equal(payload.track, 'automation');
  assert.equal(payload.data.solved.bad, undefined);
  assert.equal(payload.data.diagnosed['au-yaml'], 'tried');
  assert.equal(payload.data.work['au-first-get'].env.MERAKI_DASHBOARD_API_KEY, undefined);
  assert.equal(payload.data.work['au-first-get'].env.WEBEX_TOKEN, undefined);
  assert.equal(payload.data.work['au-first-get'].env.CUSTOM_FLAG, 'keep-me');
  ok('buildBackupPayload normalizes Automation state and scrubs lab secrets');
}

// 2. parseBackupJson validation & prototype-pollution stripping.
{
  assert.equal(TrackSync.parseBackupJson('', 'sql').ok, false);
  assert.equal(TrackSync.parseBackupJson('{bad json', 'sql').ok, false);
  assert.equal(TrackSync.parseBackupJson('{"app":"other","track":"sql","data":{}}', 'sql').ok, false);

  const cross = TrackSync.parseBackupJson(JSON.stringify({
    app: 'the-last-sysadmin',
    track: 'automation',
    data: { solved: { 'au-json': true } }
  }), 'sql');
  assert.equal(cross.ok, false);
  assert.match(cross.error, /Automation Sysadmin, not SQL Sysadmin/);

  const rawWithProto = '{"app":"the-last-sysadmin","track":"sql","data":{"engine":"mssql","solved":{"pg-join":true,"__proto__":true},"__proto__":{"polluted":1},"constructor":{"x":1}}}';
  const parsed = TrackSync.parseBackupJson(rawWithProto, 'sql');
  assert.equal(parsed.ok, true);
  assert.equal(parsed.data.engine, 'mssql');
  assert.equal(parsed.data.solved['pg-join'], true);
  assert.equal(Object.prototype.hasOwnProperty.call(parsed.data, '__proto__'), false);
  assert.equal(({}).polluted, undefined);
  ok('parseBackupJson rejects bad/cross-track JSON and strips prototype-pollution keys');
}

// 3. Merge semantics for SQL (union solved, 'right' wins diagnosed, fastest time, recall progress, quizHistory dedup).
{
  const local = {
    engine: 'postgres',
    solved: { 'pg-select': true },
    diagnosed: { 'pg-select': 'wrong', 'pg-join': 'right' },
    requireDiagnose: true,
    times: { 'pg-select': 45000, 'pg-join': 20000 },
    recall: {
      cards: {
        'm:pg-select': { stage: 3, dueAt: 3000, lastReviewedAt: 200, lapses: 1, streak: 3 }
      }
    },
    quizHistory: [{ at: '2026-12-01T10:00:00Z', mode: 'mock', score: 15, total: 20 }],
    syncUpdatedAt: '2026-12-02T10:00:00.000Z'
  };
  const incoming = {
    engine: 'mssql',
    solved: { 'ms-log-chain': true },
    diagnosed: { 'pg-select': 'right' },
    requireDiagnose: false,
    times: { 'pg-select': 30000, 'ms-log-chain': 50000 },
    recall: {
      cards: {
        'm:pg-select': { stage: 2, dueAt: 5000, lastReviewedAt: 500, lapses: 2, streak: 2 },
        'm:ms-log-chain': { stage: 1, dueAt: 6000, lastReviewedAt: 400, lapses: 0, streak: 1 }
      }
    },
    quizHistory: [
      { at: '2026-12-01T10:00:00Z', mode: 'mock', score: 15, total: 20 },
      { at: '2026-12-03T10:00:00Z', mode: 'mock', score: 18, total: 20 }
    ],
    syncUpdatedAt: '2026-12-03T10:00:00.000Z'
  };
  const merged = TrackSync.mergeTrackStates('sql', local, incoming, 'merge');
  assert.deepEqual(Object.keys(merged.solved).sort(), ['ms-log-chain', 'pg-select']);
  assert.equal(merged.diagnosed['pg-select'], 'right');
  assert.equal(merged.diagnosed['pg-join'], 'right');
  assert.equal(merged.times['pg-select'], 30000);
  assert.equal(merged.recall.cards['m:pg-select'].stage, 3);
  assert.equal(merged.recall.cards['m:pg-select'].lapses, 2);
  assert.equal(merged.recall.cards['m:ms-log-chain'].stage, 1);
  assert.equal(merged.quizHistory.length, 2);
  assert.equal(merged.engine, 'mssql');
  assert.equal(merged.requireDiagnose, true, 'local preference stays intact on merge');
  ok('mergeTrackStates merges SQL progress monotonically and preserves local flags');
}

// 4. Merge & replace semantics for Automation (best domain scores max, files merged, replace overwrites).
{
  const local = {
    solved: { 'au-json': true },
    work: { 'au-json': { files: { 'a.py': 'v1' } } },
    quiz: { best: { '1.0': 80, '2.0': 70 }, missed: ['q1'], history: [{ at: 't1', score: 8, total: 10 }] },
    syncUpdatedAt: '2026-12-01T00:00:00.000Z'
  };
  const incoming = {
    solved: { 'au-yaml': true },
    work: { 'au-yaml': { files: { 'b.py': 'v2' } } },
    quiz: { best: { '1.0': 60, '3.0': 95 }, missed: ['q2'], history: [{ at: 't2', score: 9, total: 10 }] },
    syncUpdatedAt: '2026-12-02T00:00:00.000Z'
  };
  const merged = TrackSync.mergeTrackStates('automation', local, incoming, 'merge');
  assert.deepEqual(Object.keys(merged.solved).sort(), ['au-json', 'au-yaml']);
  assert.equal(merged.quiz.best['1.0'], 80);
  assert.equal(merged.quiz.best['3.0'], 95);
  assert.equal(merged.work['au-json'].files['a.py'], 'v1');
  assert.equal(merged.work['au-yaml'].files['b.py'], 'v2');

  const replaced = TrackSync.mergeTrackStates('automation', local, incoming, 'replace');
  assert.deepEqual(Object.keys(replaced.solved), ['au-yaml']);
  assert.equal(replaced.work['au-json'], undefined);
  ok('mergeTrackStates handles Automation merge & replace cleanly');
}

console.log('Track sync tests passed.');
