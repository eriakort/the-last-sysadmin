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


// 5. AI Security: one lab per account, unions, files, history, safe normalization, old exports.
{
  const device = {
    seed: 'SNTL-AAAA-1111', seedSetAt: 0,
    solved: { 'tel-schema': true }, peeked: { 'tel-gaps': true },
    flags: { 'atk-rag': ['mine.example', '12'] }, choices: { 'tel-schema': [1, 1, 2] },
    files: { 'tool_hash.py': 'print(1)', '../evil.py': 'x', 'bad name.py': 'x' },
    history: ['index=ai_security | head 1'], query: 'index=ai_security', pane: 'python', openFile: 'tool_hash.py',
    syncUpdatedAt: '2026-12-16T10:00:00.000Z'
  };
  const account = {
    seed: 'SNTL-BBBB-2222', seedSetAt: 0,
    solved: { 'tel-trace': true }, peeked: { 'det-exfil': true },
    flags: { 'atk-rag': ['account.example', '7'] },
    files: { 'gates.py': 'print(2)' },
    history: ['index=ai_security | stats count', 'index=ai_security | head 1'],
    syncUpdatedAt: '2026-12-16T09:00:00.000Z'
  };
  const n = TrackSync.normalizeTrackState('aisec', device);
  assert.deepEqual(Object.keys(n.files), ['tool_hash.py'], 'unsafe file names are dropped');
  assert.equal(TrackSync.normalizeTrackState('aisec', { seed: '<x>' }).seed, null, 'a malformed lab ID is dropped');
  assert.equal(TrackSync.normalizeTrackState('aisec', { solved: { a: 1700000000000 } }).solved.a, undefined, 'solved must be true, as the page sends it');

  // Signing in on a device that made its own lab: the account's lab wins (tie at seedSetAt 0 → incoming/server).
  const m = TrackSync.mergeTrackStates('aisec', device, account, 'merge');
  assert.equal(m.seed, 'SNTL-BBBB-2222');
  assert.deepEqual(m.flags['atk-rag'], ['account.example', '7'], 'typed answers come from the winning lab only');
  assert.deepEqual(Object.keys(m.solved).sort(), ['tel-schema', 'tel-trace']);
  assert.deepEqual(Object.keys(m.peeked).sort(), ['det-exfil', 'tel-gaps']);
  assert.deepEqual(Object.keys(m.files).sort(), ['gates.py', 'tool_hash.py']);
  assert.deepEqual(m.history, ['index=ai_security | head 1', 'index=ai_security | stats count'], 'newer side first, no repeats');
  assert.deepEqual(m.choices['tel-schema'], [1, 1, 2]);

  // A deliberate new lab on the device (seedSetAt > 0) wins over the account's self-made lab.
  const chosen = TrackSync.mergeTrackStates('aisec', Object.assign({}, device, { seedSetAt: Date.now() }), account, 'merge');
  assert.equal(chosen.seed, 'SNTL-AAAA-1111');
  assert.deepEqual(chosen.flags['atk-rag'], ['mine.example', '12']);

  // Same lab on both sides: answers merge per mission, newer wins.
  const same = TrackSync.mergeTrackStates('aisec', device, Object.assign({}, account, { seed: device.seed, flags: { 'atk-deputy': ['x.y', 'svc'] } }), 'merge');
  assert.ok(same.flags['atk-rag'] && same.flags['atk-deputy'], 'answers from both devices survive on the same lab');

  // Backups: the new payload round-trips; the first AI Security export format still imports.
  const payload = TrackSync.buildBackupPayload('aisec', device);
  const back = TrackSync.parseBackupJson(JSON.stringify(payload), 'aisec');
  assert.ok(back.ok && back.data.seed === 'SNTL-AAAA-1111' && back.data.files['tool_hash.py'] === 'print(1)');
  const old = TrackSync.parseBackupJson(JSON.stringify({ app: 'the-last-sysadmin', track: 'aisec', exported: '2026-12-16T09:00:00Z', state: { seed: 'SNTL-CCCC-3333', solved: { 'tel-schema': 1765900000000 }, files: { 'a.py': 'x' } } }), 'aisec');
  assert.ok(old.ok && old.data.seed === 'SNTL-CCCC-3333' && old.data.solved['tel-schema'] === true, 'the earlier export format imports');
  assert.ok(!TrackSync.parseBackupJson(JSON.stringify(TrackSync.buildBackupPayload('sql', {})), 'aisec').ok, 'another workspace\'s backup is refused');
  assert.equal(TrackSync.summarizeTrack('aisec', device).workFiles, 1);
  ok('AI Security: one lab per account, answers kept with their lab, files, history and backups');
}

// 6. AI Security exam practice results (SecAI+ and AAISM) survive normalization, merge and backups.
{
  const laptop = {
    seed: 'SNTL-AAAA-BBBB', syncUpdatedAt: '2026-12-01T10:00:00.000Z',
    quiz: { best: { S2: 70, A1: 90, bogus: 'x' }, last: { domain: 'all', exam: 'secai', pct: 70 }, missed: ['s2.6-01', 'a1.1-03'], history: [{ at: 1, exam: 'secai', mode: 'exam', score: 42, total: 60 }] }
  };
  const phone = {
    seed: 'SNTL-AAAA-BBBB', syncUpdatedAt: '2026-12-02T10:00:00.000Z',
    quiz: { best: { S2: 85, A3: 60 }, last: { domain: 'A3', exam: 'aaism', pct: 60 }, missed: ['a3.2-01'], history: [{ at: 2, exam: 'aaism', mode: 'practice', score: 6, total: 10 }] }
  };
  const n = TrackSync.normalizeTrackState('aisec', laptop);
  assert.deepEqual(Object.keys(n.quiz.best).sort(), ['A1', 'S2'], 'non-numeric best scores are dropped');
  const m = TrackSync.mergeTrackStates('aisec', laptop, phone, 'merge');
  assert.equal(m.quiz.best.S2, 85, 'the best score per domain is kept from either device');
  assert.equal(m.quiz.best.A1, 90);
  assert.equal(m.quiz.best.A3, 60);
  assert.deepEqual(m.quiz.missed, ['a3.2-01'], 'the newer device decides what is still missed');
  assert.equal(m.quiz.history.length, 2, 'sessions from both devices are kept');
  assert.equal(m.quiz.last.exam, 'aaism', 'the newer device\'s last session wins');
  const parsed = TrackSync.parseBackupJson(JSON.stringify(TrackSync.buildBackupPayload('aisec', m)), 'aisec');
  assert.ok(parsed.ok);
  assert.equal(parsed.data.quiz.best.S2, 85, 'quiz results round-trip through a backup file');
  assert.equal(TrackSync.summarizeTrack('aisec', m).mockExams, 2);
  ok('AI Security: exam practice results merge per domain and round-trip through backups');
}

console.log('Track sync tests passed.');
