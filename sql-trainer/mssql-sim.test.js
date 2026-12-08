// SQL Sysadmin — SQL Server simulator tests: T-SQL subset behaviour, real
// error numbers for the modelled rules, clear refusals, and every SQL Server
// mission failing on its setup and passing with its reference solution.
'use strict';
const assert = require('node:assert/strict');
const { MssqlServer, runMssqlChecks, complexEnough, formatText } = require('./mssql-sim');
const { missions, LEVELS } = require('./sql-missions');

const ok = m => console.log('  ✓ ' + m);
const errors = out => out.filter(o => o.kind === 'error');
const nums = out => errors(out).map(e => e.num);
const fresh = () => { const s = new MssqlServer(); s.addDatabase('SalesDB', { recovery: 'SIMPLE' }); return s; };

// ---- statement splitting ----
{
  const parts = MssqlServer.split("USE SalesDB\nCREATE USER a FOR LOGIN a -- trailing comment; with semicolon\nGO\nALTER DATABASE SalesDB\n  SET RECOVERY FULL;\nSELECT 'a;b' AS x; /* block; comment */ SELECT 1");
  assert.deepEqual(parts.map(p => p.sql.replace(/\s+/g, ' ')), ['USE SalesDB', 'CREATE USER a FOR LOGIN a', 'ALTER DATABASE SalesDB SET RECOVERY FULL', "SELECT 'a;b' AS x", 'SELECT 1']);
  assert.deepEqual(parts.map(p => p.line), [1, 2, 1, 3, 3]);
  ok('splits on semicolons, GO batches and statement keywords; ignores comments and quoted semicolons');
}

// ---- recovery models and the log chain ----
{
  const s = fresh();
  let out = s.run("BACKUP LOG SalesDB TO DISK = 'D:\\b\\s.trn'");
  assert.deepEqual(nums(out), [4208, 3013], 'log backup in SIMPLE: 4208 then 3013');
  assert.match(errors(out)[0].text, /^The statement BACKUP LOG is not allowed while the recovery model is SIMPLE\./);
  s.run('ALTER DATABASE SalesDB SET RECOVERY FULL');
  out = s.run("BACKUP LOG SalesDB TO DISK = 'D:\\b\\s.trn'");
  assert.deepEqual(nums(out), [4214, 3013], 'log backup before any full backup: 4214 then 3013');
  assert.equal(errors(out)[0].text, 'BACKUP LOG cannot be performed because there is no current database backup.');
  out = s.run("BACKUP DATABASE SalesDB TO DISK = 'D:\\b\\s.bak' WITH DIFFERENTIAL");
  assert.deepEqual(nums(out), [3035, 3013], 'differential before full: 3035');
  assert.deepEqual(nums(s.run("BACKUP DATABASE SalesDB TO DISK = 'D:\\b\\s.bak' WITH INIT, COMPRESSION; BACKUP LOG SalesDB TO DISK = 'D:\\b\\s.trn'")), []);
  s.run('ALTER DATABASE SalesDB SET RECOVERY SIMPLE; ALTER DATABASE SalesDB SET RECOVERY FULL');
  assert.deepEqual(nums(s.run("BACKUP LOG SalesDB TO DISK = 'D:\\b\\s2.trn'")), [4214, 3013], 'switching through SIMPLE breaks the log chain');
  assert.deepEqual(nums(s.run("BACKUP DATABASE SalesDB TO DISK = 'D:\\b\\s.bak' WITH DIFFERENTIAL; BACKUP LOG SalesDB TO DISK = 'D:\\b\\s2.trn'")), [], 'a differential restarts the chain after a SIMPLE round trip');
  assert.deepEqual(nums(s.run("BACKUP DATABASE tempdb TO DISK = 'D:\\b\\t.bak'")), [3147, 3013]);
  const hist = s.run("SELECT database_name, type FROM msdb.dbo.backupset WHERE database_name = 'SalesDB' ORDER BY backup_finish_date");
  assert.deepEqual(hist[0].rows.map(r => r[1]), ['D', 'L', 'I', 'L']);
  ok('recovery models, full/differential/log backups and log-chain rules (4208, 4214, 3035, 3147) behave as on SQL Server');
}

// ---- restore sequence ----
{
  const s = fresh();
  s.run("ALTER DATABASE SalesDB SET RECOVERY FULL; BACKUP DATABASE SalesDB TO DISK = 'D:\\b\\f.bak'; BACKUP LOG SalesDB TO DISK = 'D:\\b\\l1.trn'");
  assert.deepEqual(nums(s.run("RESTORE DATABASE SalesDB FROM DISK = 'D:\\b\\f.bak' WITH NORECOVERY")), [3159, 3013], 'tail-log protection without REPLACE');
  assert.deepEqual(nums(s.run("RESTORE DATABASE SalesDB FROM DISK = 'D:\\b\\f.bak' WITH NORECOVERY, REPLACE")), []);
  assert.equal(s.db('SalesDB').state, 'RESTORING');
  assert.deepEqual(nums(s.run('USE SalesDB')), [927]);
  assert.deepEqual(nums(s.run("RESTORE LOG SalesDB FROM DISK = 'D:\\b\\l1.trn' WITH RECOVERY")), []);
  assert.equal(s.db('SalesDB').state, 'ONLINE');
  assert.deepEqual(nums(s.run("RESTORE DATABASE SalesDB FROM DISK = 'D:\\b\\missing.bak'")), [3201, 3013]);
  ok('restore with NORECOVERY/RECOVERY, REPLACE, tail-log protection (3159) and missing files (3201)');
}

// ---- security ----
{
  const s = fresh();
  assert.deepEqual(nums(s.run("CREATE LOGIN bob WITH PASSWORD = 'short'")), [15118]);
  assert.deepEqual(nums(s.run("CREATE LOGIN bob WITH PASSWORD = 'bobbob-Bob1'")), [15118], 'password containing the login name fails policy');
  assert.deepEqual(nums(s.run("CREATE LOGIN bob WITH PASSWORD = 'short', CHECK_POLICY = OFF")), []);
  assert.deepEqual(nums(s.run("CREATE LOGIN bob WITH PASSWORD = 'An0ther!pass'")), [15025]);
  assert.deepEqual(nums(s.run('USE SalesDB; CREATE USER ghost FOR LOGIN ghost')), [15007]);
  assert.deepEqual(nums(s.run('CREATE USER bob FOR LOGIN bob; CREATE USER bob FOR LOGIN bob')), [15023]);
  assert.deepEqual(nums(s.run('CREATE USER bob2 FOR LOGIN bob')), [15063]);
  assert.deepEqual(nums(s.run('ALTER ROLE db_datareader ADD MEMBER nobody')), [15151]);
  assert.deepEqual(nums(s.run('ALTER ROLE db_magic ADD MEMBER bob')), [15151]);
  assert.deepEqual(nums(s.run('ALTER ROLE db_datareader ADD MEMBER bob')), []);
  assert.equal(s.run("SELECT IS_ROLEMEMBER('db_datareader', 'bob')")[0].rows[0][0], 1);
  assert.equal(s.run("SELECT IS_ROLEMEMBER('db_owner', 'bob')")[0].rows[0][0], 0);
  assert.deepEqual(nums(s.run('USE NoSuchDb')), [911]);
  assert.deepEqual(nums(s.run('DROP LOGIN [CORP\\dba]')), [15434], 'cannot drop the login you are using');
  assert.ok(complexEnough('R3port!ng-2026', 'reporting_svc') && !complexEnough('password', 'x'));
  ok('logins, users, roles and password policy return the documented errors (15118, 15025, 15007, 15023, 15063, 15151, 911)');
}

// ---- catalog queries and refusals ----
{
  const s = fresh();
  const dbs = s.run("SELECT name, recovery_model_desc FROM sys.databases WHERE name LIKE 'Sales%'");
  assert.deepEqual(dbs[0].rows, [['SalesDB', 'SIMPLE']]);
  assert.deepEqual(nums(s.run('SELECT nope FROM sys.databases')), [207]);
  assert.deepEqual(nums(s.run('SELECT * FROM sys.tables_of_doom')), [208]);
  assert.equal(s.run("SELECT d.name FROM sys.databases AS d WHERE d.name = 'master'")[0].rows[0][0], 'master');
  const sa = s.run("SELECT name, principal_id, sid FROM sys.server_principals WHERE name = 'sa'")[0].rows[0];
  assert.deepEqual(sa, ['sa', 1, '0x01']);
  for (const q of ['DELETE FROM Orders', 'SELECT a.name FROM sys.databases a JOIN sys.server_principals b ON a.owner_sid = b.sid', 'DBCC CHECKDB', 'EXEC xp_cmdshell \'dir\'']) {
    const out = s.run(q);
    assert.equal(out.length, 1, q);
    assert.ok(out[0].kind === 'error' && out[0].num === 0 && /simulator/i.test(out[0].text), 'refused clearly: ' + q);
  }
  assert.match(s.run('HELP')[0].text, /Supported T-SQL/);
  assert.match(formatText(s.run("BACKUP LOG SalesDB TO DISK = 'x.trn'")), /^Msg 4208, Level 16, State 1, Line 1\n/);
  ok('catalog views answer simple queries with 207/208 errors; unmodelled statements are refused clearly');
}

// ---- missions ----
const ms = missions.mssql;
assert.ok(ms.length >= 4, 'at least four SQL Server missions');
assert.equal(new Set(ms.map(m => m.id)).size, ms.length);
for (const m of ms) {
  assert.ok(LEVELS.some(l => l.id === m.level), `${m.id}: unknown level`);
  for (const k of ['title', 'story', 'objective', 'debrief', 'solution']) assert.ok(typeof m[k] === 'string' && m[k].length > 10, `${m.id}: missing ${k}`);
  assert.equal(m.hints.length, 3);
  assert.ok(m.diagnose.answer < m.diagnose.options.length);
  assert.equal(typeof m.setup, 'function');

  const sv = new MssqlServer();
  m.setup(sv);
  assert.equal(runMssqlChecks(sv, m.success).ok, false, `${m.id}: setup must not already pass`);
  const out = sv.run(m.solution);
  assert.deepEqual(errors(out), [], `${m.id}: reference solution raised errors: ` + formatText(errors(out)));
  const res = runMssqlChecks(sv, m.success);
  assert.ok(res.ok, `${m.id}: reference solution fails ` + JSON.stringify(res.results.filter(r => !r.ok)));
  ok(`${m.id}: setup fails, reference solution passes (${m.success.length} checks)`);
}

// Wrong or partial fixes fail.
{
  const m = ms.find(x => x.id === 'ms-reporting-login');
  const sv = new MssqlServer(); m.setup(sv);
  sv.run("CREATE LOGIN reporting_svc WITH PASSWORD = 'R3port!ng-2026'; USE SalesDB; CREATE USER reporting_svc FOR LOGIN reporting_svc; ALTER ROLE db_owner ADD MEMBER reporting_svc");
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'db_owner is not least privilege');
  const sv2 = new MssqlServer(); m.setup(sv2);
  sv2.run("CREATE LOGIN reporting_svc WITH PASSWORD = 'x', CHECK_POLICY = OFF; USE SalesDB; CREATE USER reporting_svc FOR LOGIN reporting_svc; ALTER ROLE db_datareader ADD MEMBER reporting_svc");
  assert.equal(runMssqlChecks(sv2, m.success).ok, false, 'turning the password policy off must fail');
}
{
  const m = ms.find(x => x.id === 'ms-orphaned-user');
  const sv = new MssqlServer(); m.setup(sv);
  sv.run('USE SalesDB; DROP USER app_user; CREATE USER app_user FOR LOGIN app_user');
  const r = runMssqlChecks(sv, m.success);
  assert.equal(r.ok, false, 'drop and re-create loses the role memberships');
  sv.run('ALTER ROLE db_datareader ADD MEMBER app_user; ALTER ROLE db_datawriter ADD MEMBER app_user');
  assert.ok(runMssqlChecks(sv, m.success).ok, 're-creating and restoring the roles is also a valid outcome');
  const sv2 = new MssqlServer(); m.setup(sv2);
  const report = sv2.run("USE SalesDB; EXEC sp_change_users_login 'Report'");
  assert.deepEqual(report[1].rows.map(r => r[0]), ['app_user'], 'sp_change_users_login Report finds the orphan');
}
{
  const m = ms.find(x => x.id === 'ms-log-chain');
  const sv = new MssqlServer(); m.setup(sv);
  const out = sv.run("ALTER DATABASE SalesDB SET RECOVERY FULL; BACKUP LOG SalesDB TO DISK = 'x.trn'");
  assert.deepEqual(nums(out), [4214, 3013], 'the night-before SIMPLE full backup does not start the chain');
  assert.equal(runMssqlChecks(sv, m.success).ok, false);
}
{
  const m = ms.find(x => x.id === 'ms-disable-sa');
  const sv = new MssqlServer(); m.setup(sv);
  sv.run('ALTER LOGIN sa DISABLE; ALTER LOGIN [CORP\\dba] DISABLE');
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'locking yourself out fails');
}
ok('partial or unsafe fixes are rejected; equivalent valid fixes pass');

console.log('SQL Server simulator tests passed.');
