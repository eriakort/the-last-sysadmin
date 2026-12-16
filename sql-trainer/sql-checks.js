// SQL Sysadmin — declarative mission checks.
// Each check inspects the live database (any object with an async
// `query(sql, params)` returning { rows, fields }) and/or the learner's last
// result set. Checks judge outcomes, not the exact commands typed, so any valid
// solution passes. Shared by the browser workspace and the Node test suite.
(function (global) {
  'use strict';

  const norm = v => {
    if (v === null || v === undefined) return null;
    if (typeof v === 'bigint') return v.toString();
    if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.round(v * 1e6) / 1e6);
    if (v instanceof Date) return v.toISOString();
    if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v)) return norm(Number(v));
    return String(v);
  };
  const rowKey = r => JSON.stringify(r.map(norm));
  const rowsAsArrays = res => (res.rows || []).map(r => Array.isArray(r) ? r : (res.fields || []).map(f => r[f.name]));

  function sameRows(actual, expected, ordered) {
    const a = actual.map(rowKey), e = expected.map(rowKey);
    if (a.length !== e.length) return false;
    if (!ordered) { a.sort(); e.sort(); }
    return a.every((k, i) => k === e[i]);
  }

  // Every planner node of an EXPLAIN (FORMAT JSON) plan.
  function planNodes(plan) {
    const out = [];
    const walk = n => { if (!n) return; out.push(n); (n.Plans || []).forEach(walk); };
    walk(plan && plan.Plan);
    return out;
  }

  const qi = s => '"' + String(s).replace(/"/g, '""') + '"';

  const CHECKS = {
    // The learner's most recent result set must equal the reference query's rows.
    async result_matches(db, c, ctx) {
      const last = ctx && ctx.lastResult;
      if (!last || !last.fields || !last.fields.length) return { ok: false, reason: 'Run a query that returns the answer as a result set.' };
      const ref = await db.query(c.reference);
      const actual = rowsAsArrays(last), expected = rowsAsArrays(ref);
      if (actual.length && expected.length && actual[0].length !== expected[0].length)
        return { ok: false, reason: `Your last result has ${actual[0].length} column(s); the ticket asks for ${expected[0].length}.` };
      if (!sameRows(actual, expected, !!c.ordered))
        return { ok: false, reason: `Your last result (${actual.length} row(s)) does not match what the ticket asks for${c.ordered ? ', in the requested order' : ''}.` };
      return { ok: true };
    },

    async constraint_exists(db, c) {
      const r = await db.query(
        `SELECT con.contype, array_agg(att.attname ORDER BY k.ord) AS cols
           FROM pg_constraint con
           JOIN pg_class rel ON rel.oid = con.conrelid
           JOIN pg_namespace ns ON ns.oid = rel.relnamespace
           CROSS JOIN LATERAL unnest(con.conkey) WITH ORDINALITY AS k(attnum, ord)
           JOIN pg_attribute att ON att.attrelid = rel.oid AND att.attnum = k.attnum
          WHERE ns.nspname = 'public' AND rel.relname = $1
          GROUP BY con.oid, con.contype`, [c.table]);
      const want = c.columns.slice().sort().join(',');
      const kinds = Array.isArray(c.kind) ? c.kind : [c.kind];
      const hit = r.rows.some(row => kinds.includes(row.contype) && [].concat(row.cols).slice().sort().join(',') === want);
      // A unique index also enforces uniqueness, so accept it for 'u'.
      if (!hit && kinds.includes('u')) {
        const idx = await indexColumns(db, c.table, true);
        if (idx.some(cols => cols.slice().sort().join(',') === want)) return { ok: true };
      }
      return hit ? { ok: true } : { ok: false, reason: `No ${label(kinds)} on ${c.table}(${c.columns.join(', ')}) yet.` };
    },

    // Verifies that a required maintenance command was successfully executed in this mission.
    // Some PostgreSQL maintenance commands (notably VACUUM) do not leave a reliable
    // catalog marker in embedded engines, so inspect the successful command history.
    async statement_executed(db, c, ctx) {
      const history = (ctx && ctx.executedStatements) || [];
      const pattern = new RegExp(c.pattern, 'i');
      const hit = history.some(statement => pattern.test(String(statement).replace(/--[^\\n]*|\\/\\*[\\s\\S]*?\\*\\//g, ' ').trim()));
      return hit ? { ok: true } : { ok: false, reason: c.failReason || 'Run the required SQL statement successfully.' };
    },

    async scalar_equals(db, c) {
      let r;
      try { r = await db.query(c.sql); } catch (e) { return { ok: false, reason: c.failReason || e.message }; }
      const row = r.rows[0] || {};
      const v = row[Object.keys(row)[0]];
      return norm(v) === norm(c.equals) ? { ok: true } : { ok: false, reason: c.failReason || `Expected ${c.equals}, found ${norm(v)}.` };
    },

    // Runs a scalar query as another role (SET ROLE), e.g. to prove row-level security.
    async scalar_as_role(db, c) {
      await db.exec('SET ROLE ' + qi(c.role));
      let v;
      try {
        const r = await db.query(c.sql);
        const row = r.rows[0] || {};
        v = row[Object.keys(row)[0]];
      } catch (e) {
        return { ok: false, reason: c.failReason || `As ${c.role}: ${e.message}` };
      } finally {
        await db.exec('RESET ROLE');
      }
      return norm(v) === norm(c.equals) ? { ok: true } : { ok: false, reason: c.failReason || `As ${c.role}, expected ${c.equals} but got ${norm(v)}.` };
    },

    // Proves behaviour without changing data: runs `steps` (optionally as `role`),
    // then a scalar `sql`, and rolls everything back. With `expectError`, a step
    // must fail with a message matching it (for example a permission denial).
    async behaves(db, c) {
      let inTxn = true;
      try { await db.exec('SAVEPOINT sqlsysadmin_check'); } catch (_) { inTxn = false; await db.exec('BEGIN'); }
      try {
        if (c.role) await db.exec('SET ROLE ' + qi(c.role));
        for (const step of c.steps || []) {
          try { await db.exec(step); } catch (e) {
            if (c.expectError && new RegExp(c.expectError, 'i').test(e.message)) return { ok: true };
            return { ok: false, reason: c.failReason || `${c.role ? 'As ' + c.role + ': ' : ''}${e.message}` };
          }
        }
        if (c.expectError) return { ok: false, reason: c.failReason || `${c.role ? c.role + ' was' : 'It was'} allowed to run: ${c.steps.join(' ')}` };
        if (c.role) await db.exec('RESET ROLE');
        const r = await db.query(c.sql);
        const row = r.rows[0] || {};
        const v = row[Object.keys(row)[0]];
        return norm(v) === norm(c.equals) ? { ok: true } : { ok: false, reason: c.failReason || `Expected ${c.equals} but got ${norm(v)}.` };
      } finally {
        if (inTxn) { await db.exec('ROLLBACK TO SAVEPOINT sqlsysadmin_check; RELEASE SAVEPOINT sqlsysadmin_check'); } else await db.exec('ROLLBACK');
        await db.exec('RESET ROLE');
      }
    },

    // The plan for a query must not contain a given node type (for example Sort or Seq Scan).
    async plan_lacks(db, c) {
      const r = await db.query('EXPLAIN (FORMAT JSON) ' + c.query);
      const raw = r.rows[0][Object.keys(r.rows[0])[0]];
      const plan = (typeof raw === 'string' ? JSON.parse(raw) : raw)[0];
      const nodes = planNodes(plan).map(n => n['Node Type']);
      return nodes.includes(c.node)
        ? { ok: false, reason: `The plan still contains ${c.node}: ${nodes.join(' → ')}.` }
        : { ok: true };
    },

    async privilege(db, c) {
      const r = c.column
        ? await db.query('SELECT has_column_privilege($1, $2, $3, $4) AS p', [c.role, c.table, c.column, c.priv])
        : await db.query('SELECT has_table_privilege($1, $2, $3) AS p', [c.role, c.table, c.priv]);
      const has = !!r.rows[0].p;
      if (has === c.expect) return { ok: true };
      const what = c.column ? `${c.table}.${c.column}` : c.table;
      return { ok: false, reason: `${c.role} ${c.expect ? 'still cannot' : 'can still'} ${c.priv} ${what}.` };
    },

    async index_exists(db, c) {
      const idx = await indexColumns(db, c.table, false);
      const hit = idx.some(cols => cols[0] === c.columns[0] && c.columns.every((col, i) => cols[i] === col));
      return hit ? { ok: true } : { ok: false, reason: `No index on ${c.table}(${c.columns.join(', ')}) yet.` };
    },

    async plan_uses_index(db, c) {
      const r = await db.query('EXPLAIN (FORMAT JSON) ' + c.query);
      const raw = r.rows[0][Object.keys(r.rows[0])[0]];
      const plan = (typeof raw === 'string' ? JSON.parse(raw) : raw)[0];
      const nodes = planNodes(plan).map(n => n['Node Type']);
      return nodes.some(t => /Index/.test(t))
        ? { ok: true }
        : { ok: false, reason: `The planner still uses: ${nodes.join(' → ')}.` };
    }
  };

  function label(kinds) {
    const names = { u: 'UNIQUE constraint', p: 'PRIMARY KEY', f: 'FOREIGN KEY', c: 'CHECK constraint' };
    return kinds.map(k => names[k] || k).join(' or ');
  }

  async function indexColumns(db, table, uniqueOnly) {
    const r = await db.query(
      `SELECT ix.indisunique, array_agg(att.attname ORDER BY k.ord) AS cols
         FROM pg_index ix
         JOIN pg_class t ON t.oid = ix.indrelid
         JOIN pg_namespace ns ON ns.oid = t.relnamespace
         CROSS JOIN LATERAL unnest(ix.indkey::int2[]) WITH ORDINALITY AS k(attnum, ord)
         JOIN pg_attribute att ON att.attrelid = t.oid AND att.attnum = k.attnum
        WHERE ns.nspname = 'public' AND t.relname = $1
        GROUP BY ix.indexrelid, ix.indisunique`, [table]);
    return r.rows.filter(row => !uniqueOnly || row.indisunique).map(row => [].concat(row.cols));
  }

  async function runChecks(db, checks, ctx) {
    const out = [];
    for (const c of checks) {
      const fn = CHECKS[c.type];
      if (!fn) { out.push({ ok: false, label: c.label || c.type, reason: 'Unknown check type ' + c.type }); continue; }
      let res;
      try { res = await fn(db, c, ctx || {}); } catch (e) { res = { ok: false, reason: e.message }; }
      out.push({ ok: res.ok, label: c.label || c.type, reason: res.reason || '' });
    }
    return { ok: out.every(r => r.ok), results: out };
  }

  // A seed is a SQL string, or an array of strings run as separate exec calls.
  async function runSeed(db, seed) {
    for (const part of [].concat(seed)) await db.exec(part);
  }

  // Returns the database to an empty public schema with only the bootstrap
  // superuser, so each mission starts from its own seed.
  async function resetDatabase(db) {
    // A mission may leave a transaction open (or aborted) on the single connection.
    await db.exec('ROLLBACK; RESET ROLE;');
    const roles = await db.query("SELECT rolname FROM pg_roles WHERE rolname !~ '^pg_' AND rolname <> current_user AND rolname <> 'postgres'");
    const schemas = await db.query("SELECT nspname FROM pg_namespace WHERE nspname !~ '^pg_' AND nspname NOT IN ('public', 'information_schema')");
    // Recreate public with the PostgreSQL 15+ defaults: owned by pg_database_owner,
    // USAGE for everyone, and no CREATE for PUBLIC.
    await db.exec('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public AUTHORIZATION pg_database_owner; GRANT USAGE ON SCHEMA public TO PUBLIC;');
    for (const s of schemas.rows) await db.exec(`DROP SCHEMA IF EXISTS ${qi(s.nspname)} CASCADE;`);
    for (const r of roles.rows) await db.exec(`DROP OWNED BY ${qi(r.rolname)}; DROP ROLE ${qi(r.rolname)};`);
  }

  const api = { CHECKS, runChecks, resetDatabase, runSeed, sameRows, rowsAsArrays, planNodes };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SQLChecks = api;
})(typeof window !== 'undefined' ? window : globalThis);
