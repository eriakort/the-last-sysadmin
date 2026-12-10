// Unit tests for SQL Sysadmin's Mistake Coach and Tab completion helpers.
'use strict';
const assert = require('node:assert/strict');
const { diagnoseSqlError, completeSqlInput, summarizePlan, SQL_PATTERNS, SANDBOX_PRESETS } = require('./sql-coach');
const { MssqlServer } = require('./mssql-sim');

const ok = m => console.log('  ✓ ' + m);

// PostgreSQL Mistake Coach diagnostics
{
  const abort = diagnoseSqlError('postgres', 'current transaction is aborted, commands ignored until end of transaction block');
  assert.equal(abort.category, 'transaction');
  assert.deepEqual(abort.action, { label: 'Run ROLLBACK;', sql: 'ROLLBACK;' });

  assert.equal(diagnoseSqlError('postgres', 'column "o.amount" must appear in the GROUP BY clause or be used in an aggregate function').category, 'query');
  assert.match(diagnoseSqlError('postgres', 'aggregate functions are not allowed in WHERE').next, /HAVING/);
  assert.match(diagnoseSqlError('postgres', 'permission denied for sequence shipments_id_seq').next, /USAGE ON SEQUENCE/);
  assert.equal(diagnoseSqlError('postgres', 'permission denied for table employees').category, 'security');
  assert.equal(diagnoseSqlError('postgres', 'insert or update on table "orders" violates foreign key constraint').category, 'integrity');
  assert.equal(diagnoseSqlError('postgres', 'duplicate key value violates unique constraint "subscribers_pkey"').category, 'integrity');
  assert.equal(diagnoseSqlError('postgres', 'column "status" of relation "orders" contains null values').category, 'integrity');
  assert.equal(diagnoseSqlError('postgres', 'check constraint "products_price_pos" is violated by some row').category, 'integrity');
  assert.equal(diagnoseSqlError('postgres', 'role "dana" cannot be dropped because some objects depend on it').category, 'security');
  assert.equal(diagnoseSqlError('postgres', 'relation "orderss" does not exist').category, 'target');
  assert.equal(diagnoseSqlError('postgres', 'column "foo" does not exist').category, 'target');
  assert.equal(diagnoseSqlError('postgres', 'syntax error at or near "FROMM"').category, 'syntax');
  assert.equal(diagnoseSqlError('postgres', 'That meta-command is not available in the SQL Sysadmin simulator.').category, 'scope');
  ok('PostgreSQL error diagnostics match expected categories and next steps');
}

// SQL Server Mistake Coach diagnostics
{
  assert.equal(diagnoseSqlError('mssql', 'Msg 9002: The transaction log for database SalesDB is full due to LOG_BACKUP.').category, 'capacity');
  assert.equal(diagnoseSqlError('mssql', 'Msg 4214: BACKUP LOG cannot be performed because there is no current database backup.').category, 'recovery');
  assert.equal(diagnoseSqlError('mssql', 'Msg 4305: The log in this backup set begins at LSN 500, which is too recent.').category, 'recovery');
  assert.equal(diagnoseSqlError('mssql', 'Msg 3159: The tail of the log for the database has not been backed up.').category, 'recovery');
  assert.equal(diagnoseSqlError('mssql', 'Msg 3101: Exclusive access could not be obtained because the database is in use.').category, 'context');
  assert.equal(diagnoseSqlError('mssql', 'Msg 15174: Login owns one or more databases.').category, 'security');
  assert.equal(diagnoseSqlError('mssql', "Msg 926: Database 'PayrollDB' cannot be opened. It has been marked SUSPECT.").category, 'state');
  assert.equal(diagnoseSqlError('mssql', 'Msg 3241: The media family on device is incorrectly formed.').category, 'storage');
  assert.equal(diagnoseSqlError('mssql', "Msg 33111: Cannot find server certificate 'TDE_ArchiveCert_2025'.").category, 'security');
  assert.equal(diagnoseSqlError('mssql', 'Msg 15466: An error occurred during decryption.').category, 'security');
  assert.equal(diagnoseSqlError('mssql', 'This simulated instance does not support this statement.').category, 'scope');
  ok('SQL Server error diagnostics handle simulated Msg codes and scope refusals');
}

// Tab completion
{
  const pgCtx = { engine: 'postgres', tables: ['customers', 'orders', 'shipment_items'], columns: ['customer_id', 'placed_on'], roles: ['halcyon_app'] };

  // Unique table completion adds trailing space
  const t1 = completeSqlInput('SELECT * FROM cust', 18, pgCtx);
  assert.equal(t1.changed, true);
  assert.equal(t1.text, 'SELECT * FROM customers ');
  assert.equal(t1.candidates.length, 0);

  // Mid-cursor completion preserves suffix
  const t2 = completeSqlInput('SELECT * FROM cust WHERE id = 1;', 18, pgCtx);
  assert.equal(t2.changed, true);
  assert.equal(t2.text, 'SELECT * FROM customers WHERE id = 1;');

  // Ambiguous prefix expands longest common prefix and lists candidates
  const a1 = completeSqlInput('SELECT * FROM orders WHERE cust', 31, pgCtx);
  assert.equal(a1.changed, true);
  assert.equal(a1.text, 'SELECT * FROM orders WHERE customer');
  assert.ok(a1.candidates.includes('customers') && a1.candidates.includes('customer_id'));

  const m1 = completeSqlInput('\\d', 2, pgCtx);
  assert.equal(m1.changed, false);
  assert.ok(m1.candidates.includes('\\dt') && m1.candidates.includes('\\du'));

  // Unique keyword
  const k1 = completeSqlInput('ROLLB', 5, pgCtx);
  assert.equal(k1.changed, true);
  assert.equal(k1.text, 'ROLLBACK;');

  // MSSQL catalog view + DB completion
  const msCtx = { engine: 'mssql', dbs: ['master', 'SalesDB'], logins: ['sa', 'CORP\\dana'] };
  const ms1 = completeSqlInput('SELECT * FROM sys.server_p', 26, msCtx);
  assert.equal(ms1.changed, true);
  assert.equal(ms1.text, 'SELECT * FROM sys.server_principals ');

  const ms2 = completeSqlInput('USE Sal', 7, msCtx);
  assert.equal(ms2.changed, true);
  assert.equal(ms2.text, 'USE SalesDB ');

  const msCert = completeSqlInput('SELECT * FROM sys.cert', 22, msCtx);
  assert.equal(msCert.changed, true);
  assert.equal(msCert.text, 'SELECT * FROM sys.certificates ');

  const pgView = completeSqlInput('ALTER VIEW v SET (security_inv', 30, pgCtx);
  assert.equal(pgView.changed, true);
  assert.equal(pgView.text, 'ALTER VIEW v SET (security_invoker = true ');

  ok('Tab completion resolves unique identifiers, mid-cursor edits, meta-commands and MSSQL context');
}

// EXPLAIN (FORMAT JSON) plan summarizer
{
  const seqSummary = summarizePlan([{
    Plan: {
      'Node Type': 'Sort',
      'Sort Key': ['placed_on'],
      'Startup Cost': 420.5,
      'Total Cost': 445.0,
      'Plan Rows': 120,
      Plans: [{
        'Node Type': 'Seq Scan',
        'Relation Name': 'orders',
        'Filter': '(customer_id = 42)',
        'Startup Cost': 0,
        'Total Cost': 410.0,
        'Plan Rows': 120
      }]
    },
    'Execution Time': 2.34
  }]);
  assert.equal(seqSummary.nodes.length, 2);
  assert.equal(seqSummary.nodes[0].kind, 'sort');
  assert.equal(seqSummary.nodes[1].kind, 'seq');
  assert.equal(seqSummary.nodes[1].relation, 'orders');
  assert.equal(seqSummary.warnings.length, 2);
  assert.equal(seqSummary.totalCost, 445.0);
  assert.equal(seqSummary.executionMs, 2.34);

  const idxSummary = summarizePlan({
    Plan: {
      'Node Type': 'Index Only Scan',
      'Relation Name': 'ledger',
      'Index Name': 'ledger_customer_cov_idx',
      'Index Cond': '(customer_id = 42)',
      'Startup Cost': 0.29,
      'Total Cost': 4.31,
      'Plan Rows': 6
    }
  });
  assert.equal(idxSummary.nodes[0].kind, 'index');
  assert.equal(idxSummary.nodes[0].indexName, 'ledger_customer_cov_idx');
  assert.deepEqual(idxSummary.warnings, []);
  assert.equal(summarizePlan('not-json'), null);
  ok('EXPLAIN JSON plan summarizer detects scan/sort nodes and generates warnings');
}

// SQL_PATTERNS & SANDBOX_PRESETS validation
{
  assert.ok(Array.isArray(SQL_PATTERNS) && SQL_PATTERNS.length >= 16);
  for (const p of SQL_PATTERNS) {
    assert.ok(p.id && p.engine && p.category && p.title && p.sql && p.note, 'complete pattern: ' + p.id);
  }
  assert.ok(SANDBOX_PRESETS.postgres.length >= 3 && SANDBOX_PRESETS.mssql.length >= 2);
  for (const p of SANDBOX_PRESETS.mssql) {
    const sv = new MssqlServer();
    p.setup(sv);
    assert.ok(sv.databases.size >= 5, 'sandbox mssql databases seeded for ' + p.id);
  }
  ok('SQL patterns catalog and sandbox presets validate cleanly');
}

console.log('SQL Coach unit tests passed.');
