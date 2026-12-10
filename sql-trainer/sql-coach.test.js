// Unit tests for SQL Sysadmin's Mistake Coach and Tab completion helpers.
'use strict';
const assert = require('node:assert/strict');
const { diagnoseSqlError, completeSqlInput } = require('./sql-coach');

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

  ok('Tab completion resolves unique identifiers, mid-cursor edits, meta-commands and MSSQL context');
}

console.log('SQL Coach unit tests passed.');
