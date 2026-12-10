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
assert.ok(ms.length >= 26, 'at least 26 SQL Server missions');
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

// ---- log sequence numbers, tail-log backups and restore sequences ----
{
  const m = ms.find(x => x.id === 'ms-restore-sequence');
  const P = f => `'D:\\MSSQL\\Backup\\${f}'`;
  let sv = new MssqlServer(); m.setup(sv);
  let out = sv.run(`RESTORE DATABASE SalesDB FROM DISK = ${P('SalesDB_full_0600.bak')} WITH NORECOVERY; RESTORE LOG SalesDB FROM DISK = ${P('SalesDB_log_0900.trn')} WITH NORECOVERY`);
  assert.deepEqual(nums(out), [4305, 3013], 'skipping log backups is error 4305');
  assert.match(errors(out)[0].text, /^The log in this backup set begins at LSN \d+, which is too recent to apply to the database\. An earlier log backup that includes LSN \d+ can be restored\.$/);
  out = sv.run(`RESTORE LOG SalesDB FROM DISK = ${P('SalesDB_log_0700.trn')} WITH NORECOVERY; RESTORE LOG SalesDB FROM DISK = ${P('SalesDB_log_0700.trn')} WITH NORECOVERY`);
  assert.deepEqual(nums(out), [4326, 3013], 'applying the same log twice is error 4326');
  assert.match(errors(out)[0].text, /terminates at LSN \d+, which is too early to apply to the database\. A more recent log backup that includes LSN \d+ can be restored\.$/);
  out = sv.run(`USE SalesDB`);
  assert.deepEqual(nums(out), [927], 'a RESTORING database cannot be opened');
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'a database left RESTORING fails');

  sv = new MssqlServer(); m.setup(sv);
  out = sv.run(`RESTORE DATABASE SalesDB FROM DISK = ${P('SalesDB_full_0600.bak')}; RESTORE LOG SalesDB FROM DISK = ${P('SalesDB_log_0700.trn')}`);
  assert.deepEqual(nums(out), [3117, 3013], 'a full restore WITH RECOVERY (the default) ends the sequence');
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'only the full backup restored: orders are missing');
  sv.run('USE SalesDB');
  assert.deepEqual(sv.run('SELECT COUNT(*) FROM Orders')[0].rows, [[18240]], 'COUNT(*) reads the restored row count');
  assert.equal(nums(sv.run('SELECT COUNT(*) FROM Missing'))[0], 208, 'an unknown table is error 208, as on SQL Server');

  sv = new MssqlServer(); m.setup(sv);
  const sets = sv.run("SELECT media_set_id, type, first_lsn, last_lsn FROM msdb.dbo.backupset WHERE database_name = 'SalesDB' ORDER BY backup_finish_date")[0].rows;
  assert.deepEqual(sets.map(r => r[1]), ['D', 'L', 'L', 'L']);
  for (let i = 2; i < sets.length; i++) assert.equal(sets[i][2], sets[i - 1][3], 'each log backup starts where the previous one ended');
  const files = sv.run('SELECT media_set_id, physical_device_name FROM msdb.dbo.backupmediafamily')[0].rows;
  assert.ok(files.some(f => f[0] === sets[0][0] && /SalesDB_full_0600\.bak$/.test(f[1])), 'backupmediafamily maps media_set_id to the file');
}
{
  const m = ms.find(x => x.id === 'ms-tail-log');
  let sv = new MssqlServer(); m.setup(sv);
  let out = sv.run("USE SalesDB; BACKUP LOG SalesDB TO DISK = 'D:\\MSSQL\\Backup\\SalesDB_tail.trn' WITH NORECOVERY");
  assert.deepEqual(nums(out), [3101, 3013], 'a tail-log backup needs exclusive access');
  assert.equal(errors(out)[0].state, 2);
  sv = new MssqlServer(); m.setup(sv);
  sv.run("BACKUP LOG SalesDB TO DISK = 'D:\\MSSQL\\Backup\\SalesDB_tail.trn'");
  const r = runMssqlChecks(sv, m.success);
  assert.ok(r.results[0].ok && !r.results[1].ok, 'a plain log backup captures the changes but leaves SalesDB writable');
  sv = new MssqlServer(); m.setup(sv);
  sv.run("BACKUP DATABASE SalesDB TO DISK = 'D:\\MSSQL\\Backup\\SalesDB_final.bak'");
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'a full backup is not a tail-log backup');
  assert.equal(nums(sv.run("BACKUP LOG SalesDB TO DISK = 'x.trn' WITH NO_TRUNCATE"))[0], 0, 'NO_TRUNCATE is refused, not silently ignored');
  // The tail-log backup completes the chain: a full restore sequence on top of it works.
  sv = new MssqlServer(); m.setup(sv);
  sv.run("BACKUP LOG SalesDB TO DISK = 'D:\\MSSQL\\Backup\\SalesDB_tail.trn' WITH NORECOVERY");
  out = sv.run("RESTORE DATABASE SalesDB FROM DISK = 'D:\\MSSQL\\Backup\\SalesDB_full.bak' WITH NORECOVERY; RESTORE LOG SalesDB FROM DISK = 'D:\\MSSQL\\Backup\\SalesDB_1900.trn' WITH NORECOVERY; RESTORE LOG SalesDB FROM DISK = 'D:\\MSSQL\\Backup\\SalesDB_tail.trn' WITH RECOVERY; USE SalesDB");
  assert.deepEqual(errors(out), [], formatText(errors(out)));
  assert.deepEqual(sv.run('SELECT COUNT(*) FROM Orders')[0].rows, [[18407]], 'every order survives the move');
}
{
  const m = ms.find(x => x.id === 'ms-contained-user');
  let sv = new MssqlServer(); m.setup(sv);
  assert.deepEqual(nums(sv.run("USE InvoiceDB; CREATE USER invoice_svc WITH PASSWORD = 'Inv0ice!Svc-2026'")), [33233]);
  assert.deepEqual(nums(sv.run('ALTER DATABASE InvoiceDB SET CONTAINMENT = PARTIAL')), [12824], 'containment needs the instance option');
  let out = sv.run("EXEC sp_configure 'contained database authentication', 1");
  assert.equal(out[0].text, "Configuration option 'contained database authentication' changed from 0 to 1. Run the RECONFIGURE statement to install.");
  assert.deepEqual(nums(sv.run('ALTER DATABASE InvoiceDB SET CONTAINMENT = PARTIAL')), [12824], 'not in use until RECONFIGURE');
  assert.deepEqual(sv.run("SELECT value, value_in_use FROM sys.configurations WHERE name = 'contained database authentication'")[0].rows, [[1, 0]]);
  out = sv.run("RECONFIGURE; ALTER DATABASE InvoiceDB SET CONTAINMENT = PARTIAL; USE InvoiceDB; CREATE USER invoice_svc WITH PASSWORD = 'Inv0ice!Svc-2026'; SELECT name, authentication_type_desc FROM sys.database_principals WHERE name = 'invoice_svc'");
  assert.deepEqual(out[out.length - 1].rows, [['invoice_svc', 'DATABASE']]);
  assert.ok(runMssqlChecks(sv, [{ type: 'no_orphans', db: 'InvoiceDB' }]).ok, 'contained users are not orphans');
  assert.deepEqual(sv.run("EXEC sp_change_users_login 'Report'")[0].rows, [], 'nor reported as orphans');
  assert.equal(nums(sv.run("EXEC sp_configure 'xp_cmdshell', 1"))[0], 0, 'unmodelled options are refused clearly');
  // The traditional login-plus-user answer is not what the ticket asked for.
  sv = new MssqlServer(); m.setup(sv);
  sv.run("CREATE LOGIN invoice_svc WITH PASSWORD = 'Inv0ice!Svc-2026'; USE InvoiceDB; CREATE USER invoice_svc FOR LOGIN invoice_svc; ALTER ROLE db_datareader ADD MEMBER invoice_svc; ALTER ROLE db_datawriter ADD MEMBER invoice_svc");
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'a login-mapped user is not a contained user');
}
{
  const m = ms.find(x => x.id === 'ms-db-owner-audit');
  let sv = new MssqlServer(); m.setup(sv);
  sv.run('USE HRDB; ALTER ROLE db_owner DROP MEMBER hr_app; ALTER ROLE db_owner DROP MEMBER [CORP\\j.okafor]; USE master; DROP LOGIN [CORP\\j.okafor]');
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'hr_app lost its data access and the contractor user remains');
  sv = new MssqlServer(); m.setup(sv);
  sv.run('USE HRDB; ALTER ROLE db_datareader ADD MEMBER hr_app; ALTER ROLE db_datawriter ADD MEMBER hr_app; ALTER ROLE db_owner DROP MEMBER hr_app; USE master; DROP LOGIN [CORP\\j.okafor]');
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'dropping only the login leaves an orphaned user in HRDB');
  sv = new MssqlServer(); m.setup(sv);
  sv.run('USE HRDB; ALTER ROLE db_datareader ADD MEMBER hr_app; ALTER ROLE db_datawriter ADD MEMBER hr_app; ALTER ROLE db_owner DROP MEMBER hr_app; DROP USER [CORP\\j.okafor]; DROP USER [CORP\\hr-analysts]; USE master; DROP LOGIN [CORP\\j.okafor]');
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'removing the analysts is collateral damage');
}
ok('restore sequences (4305, 4326, 3117), tail-log backups (3101), contained users (33233, 12824) and wrong fixes to the new missions');

// ---- Halcyon billing server chapter ----
{
  const m = ms.find(x => x.id === 'ms-h-log-full');
  let sv = new MssqlServer(); m.setup(sv);
  let out = sv.run("SELECT name, log_reuse_wait_desc FROM sys.databases WHERE name = 'BillingDB'");
  assert.deepEqual(out[0].rows, [['BillingDB', 'LOG_BACKUP']]);
  out = sv.run('DBCC SQLPERF(LOGSPACE)');
  assert.deepEqual(out[0].columns, ['Database Name', 'Log Size (MB)', 'Log Space Used (%)', 'Status']);
  assert.ok(out[0].rows.some(r => r[0] === 'BillingDB' && Number(r[2]) > 99), 'the billing log shows as full');
  assert.ok(!out[0].rows.some(r => r[0] === 'ReportingDB'), 'a RESTORING database is not listed');
  out = sv.run("BACKUP LOG BillingDB TO DISK = '\\\\nas01\\sql\\BillingDB_log.trn'");
  assert.deepEqual(nums(out), [3201, 3013], 'the retired NAS cannot be reached');
  assert.match(errors(out)[0].text, /Operating system error 53\(The network path was not found\.\)\.$/);
  assert.equal(nums(sv.run('DBCC CHECKDB'))[0], 0, 'other DBCC commands are refused clearly');
  sv = new MssqlServer(); m.setup(sv);
  sv.run('ALTER DATABASE BillingDB SET RECOVERY SIMPLE');
  const r = runMssqlChecks(sv, m.success);
  assert.ok(r.results[0].ok && !r.ok, 'switching to SIMPLE frees the log but breaks the chain, so the mission fails');
}
{
  const m = ms.find(x => x.id === 'ms-h-restoring');
  const sv = new MssqlServer(); m.setup(sv);
  assert.deepEqual(nums(sv.run('USE ReportingDB')), [927], 'the ticket error is the real one');
  assert.equal(sv.db('BillingDB').logReuseWait, 'NOTHING', 'the chapter continues: the log was backed up in the previous ticket');
}
{
  const m = ms.find(x => x.id === 'ms-h-web-sysadmin');
  let sv = new MssqlServer(); m.setup(sv);
  sv.run('ALTER SERVER ROLE sysadmin DROP MEMBER halcyon_web');
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'removing sysadmin alone leaves the portal without database access');
  sv = new MssqlServer(); m.setup(sv);
  sv.run('USE BillingDB; CREATE USER halcyon_web FOR LOGIN halcyon_web; ALTER ROLE db_owner ADD MEMBER halcyon_web; ALTER SERVER ROLE sysadmin DROP MEMBER halcyon_web');
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'db_owner is still far more than the portal needs');
}
ok('billing server chapter: 9002 diagnosis (log_reuse_wait_desc, DBCC SQLPERF), unreachable share (3201, OS error 53), RESTORING recovery and sysadmin clean-up');

// ---- Month-end close chapter: point-in-time restore, differentials, copies, ownership, recovery drift ----
{
  const m = ms.find(x => x.id === 'ms-h-pitr');
  const P = f => `'D:\\MSSQL\\Backup\\${f}'`;
  const TAIL = `USE master; BACKUP LOG BillingDB TO DISK = ${P('BillingDB_tail.trn')} WITH NORECOVERY;`;
  const STOP = "STOPAT = '2026-12-08 10:14:00'";
  let sv = new MssqlServer(); m.setup(sv);
  // The history the learner sees.
  const hist = sv.run("SELECT type, is_copy_only, has_backup_checksums, differential_base_lsn, checkpoint_lsn FROM msdb.dbo.backupset WHERE database_name = 'BillingDB' ORDER BY backup_finish_date")[0].rows;
  assert.deepEqual(hist.map(r => r[0] + (r[1] ? 'c' : '')), ['D', 'L', 'I', 'L', 'Dc', 'L', 'I', 'L', 'L', 'L']);
  assert.equal(hist[2][3], hist[0][4], 'differentials point at Sunday\'s full backup, not the copy-only one');
  assert.equal(hist[6][3], hist[0][4]);
  assert.equal(nums(sv.run(`USE master; RESTORE DATABASE BillingDB FROM DISK = ${P('BillingDB_full_20261206.bak')} WITH NORECOVERY`))[0], 3159, 'restoring over BillingDB without a tail-log backup is refused');
  // The copy-only trap: error 3136.
  sv = new MssqlServer(); m.setup(sv);
  let out = sv.run(`${TAIL} RESTORE DATABASE BillingDB FROM DISK = ${P('BillingDB_copy_tomas.bak')} WITH NORECOVERY; RESTORE DATABASE BillingDB FROM DISK = ${P('BillingDB_diff_20261208.bak')} WITH NORECOVERY;`);
  assert.deepEqual(nums(out), [3136, 3013], 'a differential cannot go on top of a copy-only full');
  assert.equal(errors(out)[0].text, 'This differential backup cannot be restored because the database has not been restored to the correct earlier state.');
  // A STOPAT before the restored state: error 4335.
  sv = new MssqlServer(); m.setup(sv);
  out = sv.run(`${TAIL} RESTORE DATABASE BillingDB FROM DISK = ${P('BillingDB_full_20261206.bak')} WITH NORECOVERY; RESTORE DATABASE BillingDB FROM DISK = ${P('BillingDB_diff_20261208.bak')} WITH NORECOVERY; RESTORE LOG BillingDB FROM DISK = ${P('BillingDB_log_20261208_0900.trn')} WITH STOPAT = '2026-12-07 12:00:00', RECOVERY;`);
  assert.deepEqual(nums(out), [4335, 3013]);
  assert.equal(errors(out)[0].text, 'The specified STOPAT time is too early. All or part of the database is already rolled forward beyond that point.');
  // RECOVERY on a log that ends before the STOPAT time leaves the database restoring.
  sv = new MssqlServer(); m.setup(sv);
  out = sv.run(`${TAIL} RESTORE DATABASE BillingDB FROM DISK = ${P('BillingDB_full_20261206.bak')} WITH NORECOVERY; RESTORE DATABASE BillingDB FROM DISK = ${P('BillingDB_diff_20261208.bak')} WITH NORECOVERY; RESTORE LOG BillingDB FROM DISK = ${P('BillingDB_log_20261208_0900.trn')} WITH ${STOP}, RECOVERY;`);
  assert.deepEqual(errors(out), []);
  assert.equal(sv.db('BillingDB').state, 'RESTORING', 'the target time is not reached yet, so the database stays unrecovered');
  out = sv.run(`RESTORE LOG BillingDB FROM DISK = ${P('BillingDB_log_20261208_1000.trn')} WITH ${STOP}, NORECOVERY; RESTORE LOG BillingDB FROM DISK = ${P('BillingDB_log_20261208_1030.trn')} WITH ${STOP}, RECOVERY;`);
  assert.deepEqual(errors(out), []);
  assert.ok(runMssqlChecks(sv, m.success).ok, 'continuing the sequence after that still reaches 10:14');
  // Without STOPAT the DELETE comes back with the logs.
  sv = new MssqlServer(); m.setup(sv);
  sv.run(`${TAIL} RESTORE DATABASE BillingDB FROM DISK = ${P('BillingDB_full_20261206.bak')} WITH NORECOVERY; RESTORE DATABASE BillingDB FROM DISK = ${P('BillingDB_diff_20261208.bak')} WITH NORECOVERY; RESTORE LOG BillingDB FROM DISK = ${P('BillingDB_log_20261208_0900.trn')} WITH NORECOVERY; RESTORE LOG BillingDB FROM DISK = ${P('BillingDB_log_20261208_1000.trn')} WITH NORECOVERY; RESTORE LOG BillingDB FROM DISK = ${P('BillingDB_log_20261208_1030.trn')} WITH RECOVERY;`);
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'restoring to the end of the logs replays the DELETE');
  assert.equal(sv.db('BillingDB').rows.Invoices, 51515);
  // Skipping the tail-log backup with STOPAT on RESTORE DATABASE works technically but loses the auditors' copy.
  sv = new MssqlServer(); m.setup(sv);
  out = sv.run(`USE master; RESTORE DATABASE BillingDB FROM DISK = ${P('BillingDB_full_20261206.bak')} WITH ${STOP}, NORECOVERY; RESTORE DATABASE BillingDB FROM DISK = ${P('BillingDB_diff_20261208.bak')} WITH NORECOVERY; RESTORE LOG BillingDB FROM DISK = ${P('BillingDB_log_20261208_0900.trn')} WITH ${STOP}, NORECOVERY; RESTORE LOG BillingDB FROM DISK = ${P('BillingDB_log_20261208_1000.trn')} WITH ${STOP}, NORECOVERY; RESTORE LOG BillingDB FROM DISK = ${P('BillingDB_log_20261208_1030.trn')} WITH ${STOP}, RECOVERY;`);
  assert.deepEqual(errors(out), [], 'STOPAT on RESTORE DATABASE skips the 3159 tail-log check, as the 3159 message says');
  const r = runMssqlChecks(sv, m.success);
  assert.ok(!r.results[0].ok && r.results[2].ok, 'data restored, but no tail-log backup was kept');
  // The longer but valid path: full backup and every log backup, no differential.
  sv = new MssqlServer(); m.setup(sv);
  out = sv.run(`${TAIL} RESTORE DATABASE BillingDB FROM DISK = ${P('BillingDB_full_20261206.bak')} WITH NORECOVERY;` + ['20261207_0030', '20261207_1200', '20261208_0030', '20261208_0900', '20261208_1000'].map(f => ` RESTORE LOG BillingDB FROM DISK = ${P('BillingDB_log_' + f + '.trn')} WITH ${STOP}, NORECOVERY;`).join('') + ` RESTORE LOG BillingDB FROM DISK = ${P('BillingDB_log_20261208_1030.trn')} WITH ${STOP}, RECOVERY;`);
  assert.deepEqual(errors(out), []);
  assert.ok(runMssqlChecks(sv, m.success).ok, 'full backup plus all log backups is a valid (slower) answer');
  assert.equal(nums(sv.run(`RESTORE LOG BillingDB FROM DISK = ${P('BillingDB_log_20261208_1030.trn')} WITH STOPAT = 'yesterday'`))[0], 241, 'an unreadable STOPAT is a conversion error');
}
{
  const m = ms.find(x => x.id === 'ms-h-copy-only');
  let sv = new MssqlServer(); m.setup(sv);
  let out = sv.run("RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_copy_tomas.bak' WITH CHECKSUM");
  assert.deepEqual(nums(out), [3187, 3013], 'Monday\'s copy has no checksums to verify');
  assert.equal(errors(out)[1].text, 'VERIFY DATABASE is terminating abnormally.');
  assert.equal(sv.run("RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_copy_tomas.bak'")[0].text, 'The backup set on file 1 is valid.');
  sv.run("BACKUP DATABASE BillingDB TO DISK = 'D:\\MSSQL\\Backup\\BillingDB_dev_20261208.bak' WITH CHECKSUM; RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_dev_20261208.bak' WITH CHECKSUM");
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'an ordinary full backup moves the differential base');
  sv = new MssqlServer(); m.setup(sv);
  sv.run("BACKUP DATABASE BillingDB TO DISK = 'D:\\MSSQL\\Backup\\BillingDB_dev_20261208.bak' WITH COPY_ONLY, CHECKSUM; RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_dev_20261208.bak'");
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'verifying without CHECKSUM checks much less');
  assert.deepEqual(nums(sv.run("RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\nope.bak'")), [3201, 3013]);
}
{
  const m = ms.find(x => x.id === 'ms-h-owner');
  let sv = new MssqlServer(); m.setup(sv);
  const owners = sv.run("SELECT name, SUSER_SNAME(owner_sid) AS owner FROM sys.databases WHERE name LIKE '%DB'")[0].rows;
  assert.deepEqual(owners.filter(r => r[1] === 'CORP\\dana').map(r => r[0]).sort(), ['ArchiveDB', 'ReportingDB'], 'SUSER_SNAME(owner_sid) shows who owns each database');
  let out = sv.run('DROP LOGIN [CORP\\dana]');
  assert.deepEqual(nums(out), [15174]);
  assert.equal(errors(out)[0].text, "Login 'CORP\\dana' owns one or more database(s). Change the owner of the database(s) before dropping the login.");
  sv.run('ALTER AUTHORIZATION ON DATABASE::ReportingDB TO sa; DROP LOGIN [CORP\\dana]');
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'ArchiveDB still blocks the drop');
  assert.deepEqual(nums(sv.run('ALTER AUTHORIZATION ON DATABASE::ArchiveDB TO nobody')), [15151]);
  sv.run('USE ArchiveDB; CREATE USER [CORP\\dba] FOR LOGIN [CORP\\dba]; USE master');
  assert.deepEqual(nums(sv.run('ALTER AUTHORIZATION ON DATABASE::ArchiveDB TO [CORP\\dba]')), [15110], 'a login that is already a user in the database cannot become its owner');
}
{
  const m = ms.find(x => x.id === 'ms-h-recovery-drift');
  const sv = new MssqlServer(); m.setup(sv);
  sv.run('ALTER DATABASE DevBilling SET RECOVERY SIMPLE; ALTER DATABASE QA_Shipments SET RECOVERY SIMPLE; ALTER DATABASE Sandbox_Tomas SET RECOVERY SIMPLE; ALTER DATABASE BillingDB SET RECOVERY SIMPLE');
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'switching production to SIMPLE ends its log chain');
}
ok('month-end chapter: point-in-time restore (STOPAT, 4335, unrecovered warning), differential bases (3136), copy-only and VERIFYONLY (3187), ownership (15174, 15110, 15151) and recovery drift');

// ---- Batch 2 SQL Server Basics & Chapter 3 negative checks ----
{
  const m = ms.find(x => x.id === 'ms-server-roles');
  const sv = new MssqlServer(); m.setup(sv);
  sv.run('ALTER SERVER ROLE sysadmin DROP MEMBER backup_svc; ALTER LOGIN contractor_lee DISABLE;');
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'missing dbcreator grant and contractor_lee sysadmin drop fails');
}
{
  const m = ms.find(x => x.id === 'ms-backup-checksum');
  const sv = new MssqlServer(); m.setup(sv);
  sv.run("BACKUP DATABASE AuditDB TO DISK = 'D:\\MSSQL\\Backup\\AuditDB_full.bak';");
  assert.deepEqual(nums(sv.run("RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\AuditDB_full.bak' WITH CHECKSUM")), [3187, 3013], 'VERIFYONLY WITH CHECKSUM rejects un-checksummed backup with Msg 3187');
  assert.equal(runMssqlChecks(sv, m.success).ok, false);
}
{
  const m = ms.find(x => x.id === 'ms-h-app-roles');
  const sv = new MssqlServer(); m.setup(sv);
  sv.run('USE HRDB; ALTER ROLE db_datareader ADD MEMBER hr_web; ALTER ROLE db_datawriter ADD MEMBER hr_web; ALTER ROLE db_owner DROP MEMBER hr_web; USE master; DROP LOGIN temp_intern');
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'dropping temp_intern login without dropping HRDB user leaves an orphan');
}
{
  const m = ms.find(x => x.id === 'ms-h-contained-clean');
  const sv = new MssqlServer(); m.setup(sv);
  sv.run("EXEC sp_configure 'contained database authentication', 1; RECONFIGURE; ALTER DATABASE PartnerPortal SET CONTAINMENT = PARTIAL;");
  assert.deepEqual(nums(sv.run("USE PartnerPortal; CREATE USER partner_sync WITH PASSWORD = 'Partn3r!Sync-2026'")), [15023], 'creating contained user without dropping mapped user first fails with 15023');
}
{
  const m = ms.find(x => x.id === 'ms-h-drill-restore');
  let sv = new MssqlServer(); m.setup(sv);
  sv.run("RESTORE DATABASE HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_full_0200.bak' WITH NORECOVERY; RESTORE DATABASE HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_diff_0600.bak' WITH NORECOVERY; RESTORE LOG HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_log_0700.trn' WITH RECOVERY;");
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'skipping RESTORE VERIFYONLY WITH CHECKSUM fails drill requirements');
  sv = new MssqlServer(); m.setup(sv);
  sv.run("RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_diff_0600.bak' WITH CHECKSUM; RESTORE DATABASE HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_full_0200.bak' WITH NORECOVERY; RESTORE DATABASE HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_diff_0600.bak' WITH RECOVERY;");
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'stopping before 07:00 log leaves HRDB_DR short of 1285 rows');
}
{
  const m = ms.find(x => x.id === 'ms-bulk-logged-switch');
  const sv = new MssqlServer(); m.setup(sv);
  sv.run('ALTER DATABASE ETL_Warehouse SET RECOVERY SIMPLE;');
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'switching ETL_Warehouse to SIMPLE breaks chain and fails');
}
{
  const m = ms.find(x => x.id === 'ms-default-db-orphan');
  let sv = new MssqlServer(); m.setup(sv);
  sv.run("CREATE LOGIN bi_export WITH PASSWORD = 'B1!Export-2026'; USE AnalyticsDB; ALTER USER bi_export WITH LOGIN = bi_export;");
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'omitting DEFAULT_DATABASE = AnalyticsDB fails');
  sv = new MssqlServer(); m.setup(sv);
  sv.run("CREATE LOGIN bi_export WITH PASSWORD = 'B1!Export-2026', DEFAULT_DATABASE = AnalyticsDB;");
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'skipping ALTER USER WITH LOGIN leaves bi_export unmapped');
}
ok('Batch 2 and Batch 3 MSSQL Basics and Chapter 3 negative checks pass');

// ---- Batch 4: SUSPECT / corrupt media, TDE certificates, DENY precedence, and tuning ----
{
  // SUSPECT DB + corrupt backup
  const m = ms.find(x => x.id === 'ms-h-corrupt-suspect');
  let sv = new MssqlServer(); m.setup(sv);
  assert.deepEqual(nums(sv.run('USE PayrollDB')), [926], 'SUSPECT database refuses USE with Msg 926');
  assert.deepEqual(nums(sv.run("BACKUP DATABASE PayrollDB TO DISK = 'D:\\MSSQL\\Backup\\p.bak'")), [926, 3013], 'SUSPECT database refuses BACKUP with Msg 926');
  assert.deepEqual(nums(sv.run("RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_bad_0400.bak'")), [3241, 3013], 'corrupt backup raises Msg 3241');
  assert.deepEqual(nums(sv.run("RESTORE DATABASE PayrollDB FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_bad_0400.bak' WITH REPLACE")), [3241, 3013], 'corrupt backup cannot be restored');
  assert.deepEqual(nums(sv.run("RESTORE DATABASE PayrollDB FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_full_0000.bak' WITH NORECOVERY")), [3159, 3013], 'overwriting SUSPECT DB requires WITH REPLACE');
  sv.run("RESTORE DATABASE PayrollDB FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_full_0000.bak' WITH REPLACE, RECOVERY;");
  assert.equal(runMssqlChecks(sv, m.success).ok, false, 'skipping VERIFYONLY and 02:00 log fails');

  // TDE certificate errors and validation
  const m2 = ms.find(x => x.id === 'ms-h-tde-cert');
  sv = new MssqlServer(); m2.setup(sv);
  assert.deepEqual(nums(sv.run("RESTORE DATABASE TreasuryDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\TreasuryDB_Archive.bak' WITH RECOVERY")), [33111, 3013], 'missing TDE cert triggers Msg 33111');
  assert.deepEqual(nums(sv.run("CREATE CERTIFICATE TDE_ArchiveCert_2025 FROM FILE = 'D:\\MSSQL\\Certs\\missing.cer' WITH PRIVATE KEY ( FILE = 'D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.pvk', DECRYPTION BY PASSWORD = 'Vault!Key-2025' )")), [15208], 'missing cert file triggers Msg 15208');
  assert.deepEqual(nums(sv.run("CREATE CERTIFICATE TDE_ArchiveCert_2025 FROM FILE = 'D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.cer' WITH PRIVATE KEY ( FILE = 'D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.pvk', DECRYPTION BY PASSWORD = 'WrongPassword1!' )")), [15466], 'wrong pvk password triggers Msg 15466');
  assert.deepEqual(nums(sv.run("CREATE CERTIFICATE TDE_TreasuryCert FROM FILE = 'D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.cer' WITH PRIVATE KEY ( FILE = 'D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.pvk', DECRYPTION BY PASSWORD = 'Vault!Key-2025' )")), [15232], 'duplicate cert name triggers Msg 15232');
  sv.run("CREATE CERTIFICATE TDE_ArchiveCert_2025 FROM FILE = 'D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.cer' WITH PRIVATE KEY ( FILE = 'D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.pvk', DECRYPTION BY PASSWORD = 'Vault!Key-2025' ); RESTORE DATABASE TreasuryDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\TreasuryDB_Archive.bak' WITH RECOVERY;");
  assert.equal(runMssqlChecks(sv, m2.success).ok, false, 'omitting BACKUP CERTIFICATE for TDE_TreasuryCert fails');

  // DENY role precedence
  const m3 = ms.find(x => x.id === 'ms-h-deny-precedence');
  sv = new MssqlServer(); m3.setup(sv);
  sv.run('USE AnalyticsDB; ALTER ROLE db_denydatareader DROP MEMBER report_bi; ALTER ROLE db_datawriter ADD MEMBER report_bi;');
  assert.equal(runMssqlChecks(sv, m3.success).ok, false, 'adding db_datawriter violates least privilege');

  // Instance tuning + backup checksum default behavior
  const m4 = ms.find(x => x.id === 'ms-h-instance-tuning');
  sv = new MssqlServer(); m4.setup(sv);
  sv.run("EXEC sp_configure 'max server memory (MB)', 12288; EXEC sp_configure 'cost threshold for parallelism', 50; EXEC sp_configure 'backup checksum default', 1;");
  assert.equal(runMssqlChecks(sv, m4.success).ok, false, 'sp_configure without RECONFIGURE must not pass value_in_use');
  sv.run('RECONFIGURE;');
  assert.ok(runMssqlChecks(sv, m4.success).ok);
  sv.run("BACKUP DATABASE AnalyticsDB TO DISK = 'D:\\MSSQL\\Backup\\Analytics_auto.bak';");
  assert.equal(sv.backupset[sv.backupset.length - 1].has_backup_checksums, 1, 'backup checksum default = 1 automatically writes checksums');
  sv.run("BACKUP DATABASE AnalyticsDB TO DISK = 'D:\\MSSQL\\Backup\\Analytics_nocheck.bak' WITH NO_CHECKSUM;");
  assert.equal(sv.backupset[sv.backupset.length - 1].has_backup_checksums, 0, 'WITH NO_CHECKSUM overrides backup checksum default');
}
ok('Batch 4 MSSQL simulator features and Chapter 4 negative checks pass');

console.log('SQL Server simulator tests passed.');
