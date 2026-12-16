// SQL Sysadmin — mission, check and psql meta-command tests against real
// PostgreSQL (PGlite). Every mission must: fail on its untouched seed, pass
// after its reference solution, and keep a well-formed ticket/diagnose/hints.
'use strict';
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { runChecks, resetDatabase, runSeed } = require('./sql-checks');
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
  assert.ok(pg.length >= 63, 'at least 63 PostgreSQL missions');
  assert.equal(new Set(pg.map(m => m.id)).size, pg.length, 'mission ids are unique');
  assert.equal(new Set(pg.map(m => m.ticket.id)).size, pg.length, 'ticket ids are unique');

  for (const m of pg) {
    assert.ok(LEVELS.some(l => l.id === m.level), `${m.id}: unknown level ${m.level}`);
    for (const k of ['title', 'story', 'objective', 'debrief']) assert.ok(typeof m[k] === 'string' && m[k].length > 10, `${m.id}: missing ${k}`);
    assert.ok(m.learn && typeof m.learn.concept === 'string' && m.learn.concept.length > 20 && typeof m.learn.example === 'string' && m.learn.example.length > 5, `${m.id}: missing learn block`);
    assert.ok([].concat(m.seed).every(part => typeof part === 'string' && part.length > 10), `${m.id}: missing seed`);
    assert.ok(m.ticket.id && m.ticket.from && m.ticket.priority && m.ticket.symptom, `${m.id}: incomplete ticket`);
    assert.equal(m.hints.length, 3, `${m.id}: needs three hints`);
    assert.ok(m.diagnose.options.length >= 3 && m.diagnose.answer >= 0 && m.diagnose.answer < m.diagnose.options.length, `${m.id}: bad diagnose`);
    assert.equal(new Set(m.diagnose.options).size, m.diagnose.options.length, `${m.id}: duplicate diagnose options`);
    assert.ok(m.success.length >= 1 && m.solution.length >= 1, `${m.id}: needs checks and a solution`);

    await resetDatabase(db);
    await runSeed(db, m.seed);
    const before = await runChecks(db, m.success, { lastResult: null });
    assert.equal(before.ok, false, `${m.id}: the untouched seed must not already pass`);

    let results = [];
    const executedStatements = [];
    for (const stmt of m.solution) {
      results = results.concat(await db.exec(stmt));
      executedStatements.push(stmt);
    }
    const after = await runChecks(db, m.success, { lastResult: lastResultOf(results), executedStatements });
    assert.ok(after.ok, `${m.id}: reference solution fails: ` + JSON.stringify(after.results.filter(r => !r.ok)));
    ok(`${m.id}: seed fails, reference solution passes (${m.success.length} check${m.success.length > 1 ? 's' : ''})`);
  }

  // Outcome-based checking: an equivalent but different query also passes.
  {
    const m = pg.find(x => x.id === 'pg-left-join');
    await resetDatabase(db); await runSeed(db, m.seed);
    const res = await db.exec('SELECT name FROM customers WHERE id NOT IN (SELECT customer_id FROM orders);');
    assert.ok((await runChecks(db, m.success, { lastResult: lastResultOf(res) })).ok, 'NOT IN variant should pass');
    const wrong = await db.exec('SELECT name FROM customers;');
    assert.equal((await runChecks(db, m.success, { lastResult: lastResultOf(wrong) })).ok, false, 'all customers must not pass');
    ok('result checks accept any equivalent query and reject wrong answers');
  }
  {
    const m = pg.find(x => x.id === 'pg-filter-sort');
    await resetDatabase(db); await runSeed(db, m.seed);
    const asc = await db.exec('SELECT name, price FROM products WHERE stock > 0 ORDER BY price ASC LIMIT 5;');
    assert.equal((await runChecks(db, m.success, { lastResult: lastResultOf(asc) })).ok, false, 'wrong order must fail');
    ok('ordered result checks enforce the requested order');
  }
  {
    const m = pg.find(x => x.id === 'pg-intern-salaries');
    await resetDatabase(db); await runSeed(db, m.seed);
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
    await resetDatabase(db); await runSeed(db, m.seed);
    await db.exec('DELETE FROM subscribers a USING subscribers b WHERE a.email = b.email AND a.id < b.id;');
    await db.exec('CREATE UNIQUE INDEX subscribers_email_uq ON subscribers (email);');
    const r = await runChecks(db, m.success, {});
    assert.equal(r.ok, false, 'keeping the newest rows must fail the keep-oldest check');
    assert.ok(r.results[2].ok, 'a unique index is accepted as enforcing uniqueness');
    ok('data-change checks catch deleting the wrong duplicates');
  }
  {
    const m = pg.find(x => x.id === 'pg-group-totals');
    await resetDatabase(db); await runSeed(db, m.seed);
    const north = (await db.query("SELECT sum(o.amount)::text AS t FROM orders o JOIN customers c ON c.id = o.customer_id WHERE c.region = 'North'")).rows[0].t;
    assert.ok(m.debrief.includes(north), `debrief must state the real North total (${north})`);
    ok('mission debrief figures match the seed data');
  }

  // Plausible wrong answers to the newer missions must not pass.
  {
    const attempt = async (id, sqls) => {
      const m = pg.find(x => x.id === id);
      await resetDatabase(db); await runSeed(db, m.seed);
      const executedStatements = [];
      for (const s of sqls) {
        await db.exec(s);
        executedStatements.push(s);
      }
      return runChecks(db, m.success, { lastResult: null, executedStatements });
    };
    let r = await attempt('pg-not-null-default', ["UPDATE orders SET status = 'pending' WHERE status IS NULL;", 'ALTER TABLE orders ALTER COLUMN status SET NOT NULL;']);
    assert.equal(r.ok, false, 'NOT NULL without the DEFAULT must fail');
    r = await attempt('pg-not-null-default', ["UPDATE orders SET status = 'pending';", "ALTER TABLE orders ALTER COLUMN status SET DEFAULT 'pending';", 'ALTER TABLE orders ALTER COLUMN status SET NOT NULL;']);
    assert.equal(r.ok, false, 'overwriting every status must fail');
    await assert.rejects(attempt('pg-not-null-default', ['ALTER TABLE orders ALTER COLUMN status SET NOT NULL;']), /null/i, 'NOT NULL before the backfill is rejected by PostgreSQL');

    await assert.rejects(attempt('pg-foreign-key', ['ALTER TABLE orders ADD FOREIGN KEY (customer_id) REFERENCES customers(id);']), /foreign key/i, 'the FK cannot be added while orphans exist');
    r = await attempt('pg-foreign-key', ['DELETE FROM orders o WHERE NOT EXISTS (SELECT 1 FROM customers c WHERE c.id = o.customer_id);', 'ALTER TABLE orders ADD FOREIGN KEY (customer_id) REFERENCES customers(id);']);
    assert.equal(r.ok, false, 'deleting the orphans without archiving them must fail');

    r = await attempt('pg-open-transaction', ['COMMIT;']);
    assert.equal(r.ok, false, 'committing the zero prices must fail');

    r = await attempt('pg-readonly-role', ["CREATE ROLE reporting LOGIN PASSWORD 'x';", 'GRANT SELECT ON ALL TABLES IN SCHEMA public TO reporting;']);
    assert.equal(r.ok, false, 'a grant on existing tables only must fail the future-tables check');
    r = await attempt('pg-readonly-role', ["CREATE ROLE reporting LOGIN PASSWORD 'x';", 'GRANT ALL ON ALL TABLES IN SCHEMA public TO reporting;', 'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO reporting;']);
    assert.equal(r.ok, false, 'GRANT ALL is not read-only');
    r = await attempt('pg-readonly-role', ['CREATE ROLE reporting;', 'GRANT SELECT ON ALL TABLES IN SCHEMA public TO reporting;', 'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO reporting;']);
    assert.equal(r.ok, false, 'a role without LOGIN must fail');

    r = await attempt('pg-row-level-security', ['ALTER TABLE sales ENABLE ROW LEVEL SECURITY;']);
    assert.equal(r.ok, false, 'RLS without a policy hides every row and must fail');
    r = await attempt('pg-row-level-security', ['ALTER TABLE sales ENABLE ROW LEVEL SECURITY;', 'CREATE POLICY p ON sales USING (true);']);
    assert.equal(r.ok, false, 'a policy that allows every row must fail');
    r = await attempt('pg-row-level-security', ["CREATE POLICY p ON sales USING (branch = current_user);"]);
    assert.equal(r.ok, false, 'a policy is ignored until RLS is enabled on the table');
    assert.equal((await db.query('SELECT current_user AS u')).rows[0].u, 'postgres', 'role checks always reset the role');

    r = await attempt('pg-composite-index', ['CREATE INDEX ON orders (placed_on, customer_id);']);
    assert.equal(r.ok, false, 'the columns in the wrong order must fail');

    r = await attempt('pg-expression-index', ['CREATE INDEX ON customers (upper(email));']);
    assert.equal(r.ok, false, 'an index on a different expression must fail');
    ok('wrong answers to the constraint, transaction, role, RLS and index missions are rejected');
  }

  // Plausible wrong answers to the expanded Level 1–2 PostgreSQL Basics missions.
  {
    const attempt = async (id, sqls) => {
      const m = pg.find(x => x.id === id);
      await resetDatabase(db); await runSeed(db, m.seed);
      let last = null;
      for (const s of sqls) { const res = await db.exec(s); last = lastResultOf(res); }
      return runChecks(db, m.success, { lastResult: last, executedStatements: sqls });
    };
    let r = await attempt('pg-null-coalesce', ["SELECT id, name, coalesce(phone, 'unlisted') AS phone FROM contacts WHERE region <> 'North' ORDER BY id;"]);
    assert.equal(r.ok, false, 'region <> North drops NULL regions');

    r = await attempt('pg-having-case', ["SELECT c.name, sum(o.amount) AS total, CASE WHEN sum(o.amount) >= 250 THEN 'vip' ELSE 'standard' END AS tier FROM customers c JOIN orders o ON o.customer_id = c.id GROUP BY c.id, c.name ORDER BY total DESC;"]);
    assert.equal(r.ok, false, 'missing HAVING clause includes low-spend customers');

    r = await attempt('pg-set-ops', ["SELECT DISTINCT c.name FROM customers c JOIN orders o ON o.customer_id = c.id WHERE o.placed_on >= date '2026-10-01' AND o.placed_on < date '2026-11-01' ORDER BY 1;"]);
    assert.equal(r.ok, false, 'missing EXCEPT fails to exclude November repeat buyers');

    r = await attempt('pg-self-join', ['SELECT e.name, m.name AS manager FROM staff e JOIN staff m ON m.id = e.manager_id ORDER BY e.id;']);
    assert.equal(r.ok, false, 'inner JOIN drops the top-level CTO whose manager_id is NULL');

    await assert.rejects(attempt('pg-check-cascade', ['ALTER TABLE products ADD CONSTRAINT products_price_pos CHECK (price > 0);']), /violated by some row|check constraint/i, 'CHECK fails while negative price remains');
    await assert.rejects(attempt('pg-check-cascade', ['DELETE FROM shipments WHERE id = 11;']), /foreign key/i, 'deleting shipment 11 before ON DELETE CASCADE fails');

    r = await attempt('pg-window-rank', ['WITH ranked AS (SELECT customer_id, id, amount, placed_on, row_number() OVER (PARTITION BY customer_id ORDER BY amount DESC, id DESC) AS rn FROM orders) SELECT customer_id, id, amount, placed_on FROM ranked WHERE rn = 1 ORDER BY customer_id;']);
    assert.equal(r.ok, false, 'wrong tie-breaker (id DESC) picks the wrong tied order');

    r = await attempt('pg-cte-upsert', ['INSERT INTO catalog (sku, name, price) SELECT sku, name, price FROM price_feed ON CONFLICT (sku) DO NOTHING;']);
    assert.equal(r.ok, false, 'DO NOTHING leaves existing SKU price stale');

    r = await attempt('pg-jsonb-query', ['SELECT hostname, (meta->\'cpu\') AS cpu FROM devices WHERE meta->>\'env\' = \'prod\' AND (meta->>\'cpu\')::int >= 8 ORDER BY hostname;']);
    assert.equal(r.ok, false, 'missing postgres tag containment fails');

    r = await attempt('pg-inspect-schema', ["SELECT sku, name, price FROM products WHERE category = 'cables' ORDER BY price DESC;"]);
    assert.equal(r.ok, false, 'wrong order on pg-inspect-schema fails');

    r = await attempt('pg-schema-privilege', ['GRANT SELECT ON analytics.daily_kpis TO bi_reader;']);
    assert.equal(r.ok, false, 'SELECT without USAGE on schema analytics fails');

    r = await attempt('pg-savepoint-repair', ['ROLLBACK;']);
    assert.equal(r.ok, false, 'plain ROLLBACK discards the prod v2 tier update');

    r = await attempt('pg-bulk-safe-delete', ["DELETE FROM support_tickets WHERE status = 'closed' AND closed_on < date '2026-01-01';"]);
    assert.equal(r.ok, false, 'deleting tickets without archiving them fails');

    r = await attempt('pg-covering-index', ['CREATE INDEX ledger_customer_pair_idx ON ledger (customer_id, total_cents);', 'ANALYZE ledger;']);
    assert.equal(r.ok, false, 'composite key index without INCLUDE fails covering index spec');

    r = await attempt('pg-subquery-exists', ['SELECT id, name FROM products WHERE id NOT IN (SELECT product_id FROM order_lines) ORDER BY id;']);
    assert.equal(r.ok, false, 'NOT IN with NULL in subquery returns 0 rows and fails');

    r = await attempt('pg-cascade-rename', ['ALTER TABLE subscriptions DROP CONSTRAINT subscriptions_plan_fk;', 'ALTER TABLE subscriptions ADD CONSTRAINT subscriptions_plan_fk FOREIGN KEY (plan_code) REFERENCES plans(code) ON UPDATE CASCADE ON DELETE CASCADE;', "UPDATE plans SET code = 'enterprise' WHERE code = 'gold';"]);
    assert.equal(r.ok, false, 'adding ON DELETE CASCADE fails safety check');

    r = await attempt('pg-view-security-barrier', ['CREATE VIEW directory_public AS SELECT id, full_name, department, ext, salary FROM staff_directory;', 'GRANT SELECT ON directory_public TO helpdesk;']);
    assert.equal(r.ok, false, 'exposing salary in directory_public fails');

    r = await attempt('pg-explain-analyze-fix', ['CREATE INDEX incidents_sp_idx ON incidents (status, priority);', 'ANALYZE incidents;']);
    assert.equal(r.ok, false, 'index without trailing created_at still needs Sort');
    ok('wrong answers to expanded Level 1–2, Batch 2, and Batch 3 PostgreSQL Basics missions are rejected');
  }

  // The Halcyon Freight campaign: plausible wrong answers fail, and the stories' figures are real.
  {
    const attempt = async (id, sqls) => {
      const m = pg.find(x => x.id === id);
      await resetDatabase(db); await runSeed(db, m.seed);
      let last = null;
      const executedStatements = [];
      for (const q of sqls) {
        const r = await db.exec(q);
        last = lastResultOf(r);
        executedStatements.push(q);
      }
      return runChecks(db, m.success, { lastResult: last, executedStatements });
    };
    let r = await attempt('pg-h-keys', ['SELECT rolname FROM pg_roles WHERE rolsuper;']);
    assert.equal(r.ok, false, 'including postgres (and non-login roles) is not the requested list');
    r = await attempt('pg-h-keys', ["SELECT rolname FROM pg_roles WHERE rolcanlogin AND rolname <> 'postgres';"]);
    assert.equal(r.ok, false, 'listing every login is not the superuser list');

    await assert.rejects(attempt('pg-h-dana', ['DROP ROLE dana;']), /depend/i, 'PostgreSQL refuses to drop a role that owns objects');
    r = await attempt('pg-h-dana', ['ALTER ROLE dana NOLOGIN;']);
    assert.equal(r.ok, false, 'NOLOGIN alone leaves a superuser role behind');

    r = await attempt('pg-h-export', ['ALTER ROLE export_bot NOLOGIN;']);
    assert.equal(r.ok, false, 'jmorrow still inherits export_bot\'s SELECT');
    r = await attempt('pg-h-export', ['REVOKE SELECT ON customers FROM export_bot;', 'REVOKE export_bot FROM jmorrow;', 'ALTER ROLE export_bot NOLOGIN;', 'ALTER ROLE jmorrow NOLOGIN;', "DELETE FROM app_audit WHERE role_name = 'export_bot';"]);
    assert.equal(r.ok, false, 'destroying the audit evidence fails');

    r = await attempt('pg-h-app', ['ALTER ROLE halcyon_app NOSUPERUSER;', 'GRANT SELECT ON customers TO halcyon_app;', 'GRANT SELECT, INSERT, UPDATE ON shipments TO halcyon_app;']);
    assert.equal(r.ok, false, 'without USAGE on the sequence, inserts would fail');
    r = await attempt('pg-h-app', ['ALTER ROLE halcyon_app NOSUPERUSER;', 'GRANT ALL ON ALL TABLES IN SCHEMA public TO halcyon_app;', 'GRANT USAGE ON SEQUENCE shipments_id_seq TO halcyon_app;']);
    assert.equal(r.ok, false, 'GRANT ALL is not least privilege');
    {
      const m = pg.find(x => x.id === 'pg-h-app');
      await resetDatabase(db); await runSeed(db, m.seed); for (const q of m.solution) await db.exec(q);
      await db.exec('SET ROLE halcyon_app');
      const ins = await db.query("INSERT INTO shipments (customer_id, status, created_at) VALUES (1, 'in_transit', now()) RETURNING id");
      await assert.rejects(db.query('DELETE FROM shipments WHERE id = 1'), /permission denied/);
      await db.exec('RESET ROLE');
      assert.ok(ins.rows[0].id > 3000, 'the app can really create a shipment after the fix, and really cannot delete');
    }

    r = await attempt('pg-h-tracking', ['CREATE INDEX ON shipments (tracking_no);']);
    assert.equal(r.ok, false, 'a plain index speeds up the lookup but does not guarantee uniqueness');
    r = await attempt('pg-h-partial', ['CREATE INDEX ON shipments (status, created_at);']);
    assert.equal(r.ok, false, 'a full composite index is not the requested partial index');
    r = await attempt('pg-h-partial', ["CREATE INDEX ON shipments (id) WHERE status = 'in_transit';"]);
    assert.equal(r.ok, false, 'a partial index in the wrong order still needs a Sort');

    r = await attempt('pg-h-bad-update', ['UPDATE shipments s SET status = p.status FROM shipments_snapshot p WHERE p.id = s.id;']);
    assert.equal(r.ok, false, 'restoring the whole snapshot undoes the real deliveries');
    {
      const m = pg.find(x => x.id === 'pg-h-bad-update');
      await resetDatabase(db); await runSeed(db, m.seed);
      const res = await db.query("UPDATE shipments s SET status = p.status FROM shipments_snapshot p WHERE p.id = s.id AND s.updated_by = 'deploy-2291' RETURNING s.status");
      const by = res.rows.reduce((a, x) => (a[x.status] = (a[x.status] || 0) + 1, a), {});
      assert.deepEqual([res.rows.length, by.in_transit, by.exception], [417, 250, 167]);
      assert.ok(/417 rows/.test(m.debrief) && /250 in transit/.test(m.debrief) && /167 exceptions/.test(m.debrief), 'debrief figures match the data');
      assert.equal((await db.query("SELECT count(*)::int AS n FROM shipments WHERE updated_by = 'scanner' AND updated_at = '2026-12-08 09:30+00'")).rows[0].n, 250);
    }

    await assert.rejects(attempt('pg-h-sequence', ["INSERT INTO shipments (tracking_no, status, updated_at, updated_by) VALUES ('HF-9', 'in_transit', now(), 'app');"]), /duplicate key value violates unique constraint "shipments_pkey"/, 'the ticket\'s error is real');
    r = await attempt('pg-h-sequence', ["SELECT setval('shipments_id_seq', 1500);"]);
    assert.equal(r.ok, false, 'a sequence below max(id) still collides');

    {
      const m = pg.find(x => x.id === 'pg-h-money');
      await resetDatabase(db); await runSeed(db, m.seed);
      const before = (await db.query('SELECT sum(amount)::text AS s FROM invoices')).rows[0].s;
      assert.notEqual(before, '8838', 'the float total really is inexact (' + before + ')');
    }
    r = await attempt('pg-h-money', ['ALTER TABLE invoices ALTER COLUMN amount TYPE numeric;']);
    assert.equal(r.ok, false, 'unconstrained numeric is not numeric(12,2)');

    r = await attempt('pg-h-timezone', ['ALTER TABLE scan_events ALTER COLUMN scanned_at TYPE timestamptz;']);
    assert.equal(r.ok, false, 'a plain cast reads the values as UTC (the session time zone)');
    r = await attempt('pg-h-timezone', ["ALTER TABLE scan_events ALTER COLUMN scanned_at TYPE timestamptz USING scanned_at AT TIME ZONE '+01';"]);
    assert.equal(r.ok, false, 'a fixed offset ignores daylight saving');

    r = await attempt('pg-h-hijack-find', ["SELECT proname FROM pg_proc WHERE proname = 'lower';"]);
    assert.equal(r.ok, false, 'listing names only does not identify schema and owner');
    {
      const m = pg.find(x => x.id === 'pg-h-hijack-find');
      await resetDatabase(db); await runSeed(db, m.seed);
      assert.equal((await db.query('SELECT count(*)::int AS n FROM public.harvest')).rows[0].n, 300, 'the planted function captured every email the login query touched');
      await db.exec('SET ROLE halcyon_app');
      const v = (await db.query('SELECT lower(email) AS l FROM customers WHERE id = 3')).rows[0].l;
      await db.exec('RESET ROLE');
      assert.equal(v, 'customer3@example.com', 'the impostor returns the correct answer, so nothing visibly breaks');
    }
    r = await attempt('pg-h-hijack-fix', ['DROP FUNCTION public.lower(varchar);']);
    assert.equal(r.ok, false, 'dropping the function but leaving CREATE on public fails');
    r = await attempt('pg-h-hijack-fix', ['REVOKE CREATE ON SCHEMA public FROM PUBLIC;', 'DROP FUNCTION public.lower(varchar);', 'DROP TABLE public.harvest;', 'ALTER ROLE contractor NOLOGIN;']);
    assert.equal(r.ok, false, 'destroying the evidence fails');
    r = await attempt('pg-h-hijack-fix', ['REVOKE CREATE ON SCHEMA public FROM PUBLIC;', 'DROP FUNCTION public.lower(varchar);', 'REVOKE ALL ON public.harvest FROM PUBLIC;', 'ALTER ROLE contractor NOLOGIN;']);
    assert.equal(r.ok, false, 'contractor still owns (and can read) the evidence');
    ok('Halcyon campaign: wrong fixes are rejected, the ticket errors are real, and the story figures match the data');
  }
  // Advanced chapters (5–7): plausible wrong fixes fail, and behaviour checks never change data.
  {
    const attempt = async (id, sqls) => {
      const m = pg.find(x => x.id === id);
      await resetDatabase(db); await runSeed(db, m.seed);
      let last = null;
      const executedStatements = [];
      for (const q of sqls) {
        const r = await db.exec(q);
        last = lastResultOf(r);
        executedStatements.push(q);
      }
      return runChecks(db, m.success, { lastResult: last, executedStatements });
    };
    const P = id => pg.find(x => x.id === id).solution;
    let r = await attempt('pg-h-partition', P('pg-h-partition').filter(q => !/2027_01/.test(q)));
    assert.equal(r.ok, false, 'no partition for January: new-month inserts would fail');
    r = await attempt('pg-h-partition', P('pg-h-partition').map(q => q.replace(" WHERE scanned_at >= '2026-11-01 00:00+00'", '')).map(q => /2026_11 PARTITION/.test(q) ? q.replace("FROM ('2026-11-01 00:00+00')", "FROM ('2026-10-01 00:00+00')") : q));
    assert.equal(r.ok, false, 'keeping October breaks the retention policy');
    r = await attempt('pg-h-jsonb', ['CREATE INDEX ON parcels (attrs);']);
    assert.equal(r.ok, false, 'a B-tree on the whole document does not serve containment');
    r = await attempt('pg-h-matview', [P('pg-h-matview')[0]]);
    assert.equal(r.ok, false, 'without a unique index the view cannot be refreshed concurrently');
    r = await attempt('pg-h-matview', ['CREATE VIEW hub_daily AS SELECT hub, scanned_at::date AS day, count(*) AS scans FROM scan_events GROUP BY 1, 2;']);
    assert.equal(r.ok, false, 'a plain view recomputes on every dashboard refresh');
    r = await attempt('pg-h-invalid-index', ['CREATE INDEX parcels_tracking_idx2 ON parcels (tracking_no);']);
    assert.equal(r.ok, false, 'a second index leaves the invalid one behind, still costing every write');
    r = await attempt('pg-h-timeouts', ["ALTER ROLE reporting SET statement_timeout = '30s';"]);
    assert.equal(r.ok, false, 'the idle-in-transaction timeout is missing');
    r = await attempt('pg-h-timeouts', [...P('pg-h-timeouts'), "CREATE ROLE etl; ALTER ROLE etl SET statement_timeout = '30s';"]);
    assert.equal(r.ok, false, 'timeouts on other roles are collateral damage');

    r = await attempt('pg-h-not-valid', ['DELETE FROM packages WHERE weight_kg = 0;', 'ALTER TABLE packages ADD CONSTRAINT packages_weight_positive CHECK (weight_kg > 0);']);
    assert.equal(r.ok, false, 'deleting the packages loses data the auditors need corrected');
    r = await attempt('pg-h-not-valid', [P('pg-h-not-valid')[0], P('pg-h-not-valid')[1]]);
    assert.equal(r.ok, false, 'a NOT VALID constraint that is never validated fails');
    await assert.rejects(attempt('pg-h-not-valid', [P('pg-h-not-valid')[0], P('pg-h-not-valid')[2]]), /violated by some row/, 'VALIDATE before the fix is refused by PostgreSQL, as the diagnose question says');

    r = await attempt('pg-h-dedupe', [P('pg-h-dedupe')[0], 'CREATE UNIQUE INDEX ON customer_contacts (customer_id, email);']);
    assert.equal(r.ok, false, 'a case-sensitive unique index lets case-variant duplicates back in');
    r = await attempt('pg-h-dedupe', [P('pg-h-dedupe')[0].replace('created_at DESC', 'created_at ASC'), P('pg-h-dedupe')[1]]);
    assert.equal(r.ok, false, 'keeping the oldest row loses the CRM\'s current details');

    r = await attempt('pg-h-upsert', ['INSERT INTO lane_rates (lane, rate_eur) SELECT lane, rate_eur FROM rates_staging ON CONFLICT (lane) DO NOTHING;']);
    assert.equal(r.ok, false, 'DO NOTHING skips the rate changes');
    await assert.rejects(attempt('pg-h-upsert', ['INSERT INTO lane_rates (lane, rate_eur) SELECT lane, rate_eur FROM rates_staging;']), /duplicate key value violates unique constraint "lane_rates_pkey"/, 'the ticket\'s error is real');

    r = await attempt('pg-h-recursive', ["SELECT to_hub FROM routes WHERE from_hub = 'MIL';"]);
    assert.equal(r.ok, false, 'direct links only miss the hubs further down');

    r = await attempt('pg-h-audit-trigger', [P('pg-h-audit-trigger')[0], P('pg-h-audit-trigger')[1].replace(' SECURITY DEFINER SET search_path = pg_catalog, public', ''), P('pg-h-audit-trigger')[2]]);
    assert.equal(r.ok, false, 'an ordinary trigger running as pricing_team cannot write the audit row');
    r = await attempt('pg-h-audit-trigger', [P('pg-h-audit-trigger')[0], P('pg-h-audit-trigger')[1].replace(' SECURITY DEFINER SET search_path = pg_catalog, public', ''), P('pg-h-audit-trigger')[2], 'GRANT INSERT ON rate_audit TO pricing_team;']);
    assert.equal(r.ok, false, 'granting INSERT on the audit table lets the team forge entries');

    r = await attempt('pg-h-definer', [P('pg-h-definer')[0], P('pg-h-definer')[2]]);
    assert.equal(r.ok, false, 'without REVOKE ... FROM PUBLIC every role can unlock accounts');
    r = await attempt('pg-h-definer', ['GRANT UPDATE ON customers TO support;']);
    assert.equal(r.ok, false, 'table-wide UPDATE is not one narrow ability');

    // Behaviour checks roll back: the data is unchanged after checking a solved mission.
    for (const id of ['pg-h-audit-trigger', 'pg-h-definer', 'pg-h-partition', 'pg-h-dedupe']) {
      const m = pg.find(x => x.id === id);
      await resetDatabase(db); await runSeed(db, m.seed); for (const q of m.solution) await db.exec(q);
      const probe = {
        'pg-h-audit-trigger': "SELECT (SELECT rate_eur FROM lane_rates WHERE lane = 'MIL-FRA')::text || '/' || (SELECT count(*) FROM rate_audit)::text AS v",
        'pg-h-definer': 'SELECT (SELECT locked FROM customers WHERE id = 50)::text AS v',
        'pg-h-partition': 'SELECT count(*)::text AS v FROM scan_events',
        'pg-h-dedupe': 'SELECT count(*)::text AS v FROM customer_contacts'
      }[id];
      const before = (await db.query(probe)).rows[0].v;
      assert.equal((await runChecks(db, m.success, { lastResult: null })).ok, true, id + ' passes');
      assert.equal((await db.query(probe)).rows[0].v, before, id + ': checking must not change data');
      assert.equal((await db.query('SELECT current_user AS u')).rows[0].u, 'postgres', id + ': role is reset after checking');
    }
    ok('advanced chapters: wrong fixes are rejected, quoted errors are real, and behaviour checks leave the data untouched');
  }

  // Batch 4 chapters (8–9): timeouts, fillfactor, index cleanup, expression index, security_invoker, FTS GIN, lockdown function.
  {
    const attempt = async (id, sqls) => {
      const m = pg.find(x => x.id === id);
      await resetDatabase(db); await runSeed(db, m.seed);
      let last = null;
      const executedStatements = [];
      for (const q of sqls) {
        // PGlite runs db.exec inside a transaction, but PostgreSQL forbids
        // VACUUM in a transaction block. Test the history contract without
        // attempting maintenance inside the transactional test database.
        const executableParts = q.split(';').map(part => part.trim()).filter(part => part && !/^VACUUM\\b/i.test(part));
        for (const part of executableParts) {
          const result = await db.exec(part + ';');
          last = lastResultOf(result);
        }
        executedStatements.push(q);
      }
      return runChecks(db, m.success, { lastResult: last, executedStatements });
    };
    let r = await attempt('pg-h-role-timeouts', ["ALTER ROLE bi_worker SET statement_timeout = '5s';"]);
    assert.equal(r.ok, false, 'omitting idle_in_transaction_session_timeout fails');

    r = await attempt('pg-h-fillfactor', ['ALTER TABLE parcel_telemetry SET (fillfactor = 80, autovacuum_vacuum_scale_factor = 0.05);']);
    assert.equal(r.ok, false, 'omitting VACUUM fails');
    r = await attempt('pg-h-fillfactor', ['ALTER TABLE parcel_telemetry SET (fillfactor = 80, autovacuum_vacuum_scale_factor = 0.05);', 'VACUUM (ANALYZE) parcel_telemetry;']);
    assert.equal(r.ok, true, 'running VACUUM (ANALYZE) satisfies the maintenance requirement');
    r = await attempt('pg-h-fillfactor', ['ALTER TABLE parcel_telemetry SET (fillfactor = 80, autovacuum_vacuum_scale_factor = 0.05); VACUUM (ANALYZE) parcel_telemetry;']);
    assert.equal(r.ok, true, 'VACUUM is detected when submitted in a multi-statement batch');

    r = await attempt('pg-h-unused-indexes', ['DROP INDEX idx_ship_dup_status;']);
    assert.equal(r.ok, false, 'leaving idx_ship_dup_cust fails');
    r = await attempt('pg-h-unused-indexes', ['DROP INDEX idx_ship_dup_status;', 'DROP INDEX idx_ship_dup_cust;', 'DROP INDEX idx_ship_customer_created;']);
    assert.equal(r.ok, false, 'dropping required composite index fails');

    r = await attempt('pg-h-expr-index', ['CREATE INDEX idx_portal_users_upper ON portal_users (upper(email));', 'ANALYZE portal_users;']);
    assert.equal(r.ok, false, 'expression index on upper(email) does not accelerate lower(email)');

    r = await attempt('pg-h-view-invoker', ['GRANT SELECT ON v_client_orders TO extern_ro;']);
    assert.equal(r.ok, false, 'view without security_invoker still bypasses RLS');

    r = await attempt('pg-h-fts-gin', ['CREATE INDEX idx_tickets_btree ON support_tickets (body);', 'ANALYZE support_tickets;']);
    assert.equal(r.ok, false, 'btree on body does not accelerate to_tsvector @@ to_tsquery');

    r = await attempt('pg-h-lockdown-func', ['GRANT EXECUTE ON FUNCTION reset_api_quota(text) TO ops_admin;']);
    assert.equal(r.ok, false, 'missing REVOKE FROM PUBLIC and search_path pin fails');
    ok('Batch 4 chapters (8–9): wrong fixes rejected for timeouts, fillfactor, indexes, security_invoker, GIN, and function lockdown');
  }

  {
    // Every campaign mission belongs to a chapter, and chapters are numbered in order.
    const { CHAPTERS } = require('./sql-missions');
    for (const eng of ['postgres', 'mssql']) {
      CHAPTERS[eng].forEach((c, i) => assert.equal(c.n, i + 1, `${eng} chapter order`));
      for (const c of CHAPTERS[eng]) {
        assert.ok(c.intro.length > 40 && c.outro.length > 40, c.id + ' needs an intro and an outro');
        assert.ok(missions[eng].some(m => m.ch === c.id), c.id + ' has missions');
      }
      for (const m of missions[eng]) {
        assert.ok(m.learn && typeof m.learn.concept === 'string' && m.learn.concept.length > 20 && typeof m.learn.example === 'string' && m.learn.example.length > 5, m.id + ': every mission needs a learn block');
        if (m.ch) assert.ok(CHAPTERS[eng].some(c => c.id === m.ch), m.id + ': unknown chapter');
      }
    }
    ok('campaign chapters are ordered, introduced and concluded, and every mission (PG and MSSQL) has a learn block');
  }

  // Reset leaves no tables or extra roles behind.
  await resetDatabase(db);
  const left = (await db.query("SELECT (SELECT count(*) FROM pg_tables WHERE schemaname='public')::int AS t, (SELECT count(*) FROM pg_roles WHERE rolname !~ '^pg_' AND rolname <> current_user)::int AS r")).rows[0];
  assert.deepEqual(left, { t: 0, r: 0 }, 'reset must remove tables and mission roles');
  ok('resetDatabase returns to an empty public schema');

  // Meta-commands translate to SQL that PostgreSQL accepts.
  await runSeed(db, missions.postgres.find(x => x.id === 'pg-intern-salaries').seed);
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
