// SQL Sysadmin — mission, check and psql meta-command tests against real
// PostgreSQL (PGlite). Every mission must: fail on its untouched seed, pass
// after its reference solution, and keep a well-formed ticket/diagnose/hints.
'use strict';
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { runChecks, resetDatabase } = require('./sql-checks');
const { translate, SUPPORTED } = require('./sql-psql');
const { missions, LEVELS, ENGINES } = require('./sql-missions');

const ok = m => console.log('  ✓ ' + m);

// The browser console records the last statement that returned columns.
function lastResultOf(results) {
  const withCols = results.filter(r => r.fields && r.fields.length);
  return withCols.length ? withCols[withCols.length - 1] : null;
}

(async () => {
  const db = await PGlite.create();
  const version = (await db.query("SELECT current_setting('server_version') AS v")).rows[0].v;
  ok('PGlite started PostgreSQL ' + version);

  assert.deepEqual(ENGINES.map(e => e.id), ['postgres', 'mssql']);
  assert.equal(ENGINES.find(e => e.id === 'postgres').status, 'live');
  const pg = missions.postgres;
  assert.ok(pg.length >= 7, 'prototype ships at least seven PostgreSQL missions');
  assert.equal(new Set(pg.map(m => m.id)).size, pg.length, 'mission ids are unique');
  assert.equal(new Set(pg.map(m => m.ticket.id)).size, pg.length, 'ticket ids are unique');

  for (const m of pg) {
    assert.ok(LEVELS.some(l => l.id === m.level), `${m.id}: unknown level ${m.level}`);
    for (const k of ['title', 'story', 'objective', 'seed', 'debrief']) assert.ok(typeof m[k] === 'string' && m[k].length > 10, `${m.id}: missing ${k}`);
    assert.ok(m.ticket.id && m.ticket.from && m.ticket.priority && m.ticket.symptom, `${m.id}: incomplete ticket`);
    assert.equal(m.hints.length, 3, `${m.id}: needs three hints`);
    assert.ok(m.diagnose.options.length >= 3 && m.diagnose.answer >= 0 && m.diagnose.answer < m.diagnose.options.length, `${m.id}: bad diagnose`);
    assert.equal(new Set(m.diagnose.options).size, m.diagnose.options.length, `${m.id}: duplicate diagnose options`);
    assert.ok(m.success.length >= 1 && m.solution.length >= 1, `${m.id}: needs checks and a solution`);

    await resetDatabase(db);
    await db.exec(m.seed);
    const before = await runChecks(db, m.success, { lastResult: null });
    assert.equal(before.ok, false, `${m.id}: the untouched seed must not already pass`);

    let results = [];
    for (const stmt of m.solution) results = results.concat(await db.exec(stmt));
    const after = await runChecks(db, m.success, { lastResult: lastResultOf(results) });
    assert.ok(after.ok, `${m.id}: reference solution fails: ` + JSON.stringify(after.results.filter(r => !r.ok)));
    ok(`${m.id}: seed fails, reference solution passes (${m.success.length} check${m.success.length > 1 ? 's' : ''})`);
  }

  // Outcome-based checking: an equivalent but different query also passes.
  {
    const m = pg.find(x => x.id === 'pg-left-join');
    await resetDatabase(db); await db.exec(m.seed);
    const res = await db.exec('SELECT name FROM customers WHERE id NOT IN (SELECT customer_id FROM orders);');
    assert.ok((await runChecks(db, m.success, { lastResult: lastResultOf(res) })).ok, 'NOT IN variant should pass');
    const wrong = await db.exec('SELECT name FROM customers;');
    assert.equal((await runChecks(db, m.success, { lastResult: lastResultOf(wrong) })).ok, false, 'all customers must not pass');
    ok('result checks accept any equivalent query and reject wrong answers');
  }
  {
    const m = pg.find(x => x.id === 'pg-filter-sort');
    await resetDatabase(db); await db.exec(m.seed);
    const asc = await db.exec('SELECT name, price FROM products WHERE stock > 0 ORDER BY price ASC LIMIT 5;');
    assert.equal((await runChecks(db, m.success, { lastResult: lastResultOf(asc) })).ok, false, 'wrong order must fail');
    ok('ordered result checks enforce the requested order');
  }
  {
    const m = pg.find(x => x.id === 'pg-intern-salaries');
    await resetDatabase(db); await db.exec(m.seed);
    await db.exec('REVOKE SELECT ON employees FROM intern;');
    const r = await runChecks(db, m.success, {});
    assert.equal(r.ok, false, 'revoking everything must not pass: intern still needs names');
    assert.ok(r.results[0].ok && !r.results[1].ok, 'salary hidden but name also hidden');
    await db.exec('SET ROLE intern;');
    await assert.rejects(db.query('SELECT salary FROM employees'), /permission denied/);
    await db.exec('RESET ROLE;');
    ok('privilege checks require least privilege, not just a revoke');
  }
  {
    const m = pg.find(x => x.id === 'pg-dup-unique');
    await resetDatabase(db); await db.exec(m.seed);
    await db.exec('DELETE FROM subscribers a USING subscribers b WHERE a.email = b.email AND a.id < b.id;');
    await db.exec('CREATE UNIQUE INDEX subscribers_email_uq ON subscribers (email);');
    const r = await runChecks(db, m.success, {});
    assert.equal(r.ok, false, 'keeping the newest rows must fail the keep-oldest check');
    assert.ok(r.results[2].ok, 'a unique index is accepted as enforcing uniqueness');
    ok('data-change checks catch deleting the wrong duplicates');
  }
  {
    const m = pg.find(x => x.id === 'pg-group-totals');
    await resetDatabase(db); await db.exec(m.seed);
    const north = (await db.query("SELECT sum(o.amount)::text AS t FROM orders o JOIN customers c ON c.id = o.customer_id WHERE c.region = 'North'")).rows[0].t;
    assert.ok(m.debrief.includes(north), `debrief must state the real North total (${north})`);
    ok('mission debrief figures match the seed data');
  }

  // Reset leaves no tables or extra roles behind.
  await resetDatabase(db);
  const left = (await db.query("SELECT (SELECT count(*) FROM pg_tables WHERE schemaname='public')::int AS t, (SELECT count(*) FROM pg_roles WHERE rolname !~ '^pg_' AND rolname <> current_user)::int AS r")).rows[0];
  assert.deepEqual(left, { t: 0, r: 0 }, 'reset must remove tables and mission roles');
  ok('resetDatabase returns to an empty public schema');

  // Meta-commands translate to SQL that PostgreSQL accepts.
  await db.exec(missions.postgres.find(x => x.id === 'pg-intern-salaries').seed);
  for (const cmd of ['\\dt', '\\d employees', '\\di', '\\dn', '\\du', '\\dp', '\\dp employees', '\\l', '\\conninfo']) {
    const t = translate(cmd);
    const parts = t.multi || [t];
    for (const p of parts) await db.query(p.sql);
  }
  const dp = await db.query(translate('\\dp employees').sql);
  assert.match(dp.rows[0]['Access privileges'], /intern=r\/postgres/, '\\dp shows the intern grant as in the diagnose question');
  assert.ok(translate('\\?').text.includes('\\dt'));
  assert.match(translate('\\copy x to y').error, /not available/);
  assert.match(translate('\\x').error, /not available/);
  assert.ok(SUPPORTED.includes('\\dp'));
  ok('supported psql meta-commands run; unsupported ones are refused clearly');

  await db.close();
  console.log('SQL Sysadmin mission tests passed.');
})().catch(e => { console.error(e); process.exit(1); });
