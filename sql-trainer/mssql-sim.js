// SQL Sysadmin — simulated SQL Server instance (prototype).
//
// No SQL Server runs in a browser, so this models the administrative state of
// one instance: databases and recovery models, logins, database users, fixed
// roles, and backup history with log-chain rules. It accepts a documented
// T-SQL subset and refuses everything else clearly, rather than guessing.
// Error numbers and message texts follow SQL Server; State values are shown as
// 1 or 2 as commonly reported, and output is a simplified sqlcmd style.
(function (global) {
  'use strict';

  const SYSTEM_DBS = ['master', 'tempdb', 'model', 'msdb'];
  const SERVER_ROLES = ['sysadmin', 'securityadmin', 'serveradmin', 'setupadmin', 'processadmin', 'diskadmin', 'dbcreator', 'bulkadmin'];
  // Fixed database roles with their principal_id values in sys.database_principals.
  const DB_ROLES = { public: 0, db_owner: 16384, db_accessadmin: 16385, db_securityadmin: 16386, db_ddladmin: 16387, db_backupoperator: 16389, db_datareader: 16390, db_datawriter: 16391, db_denydatareader: 16392, db_denydatawriter: 16393 };
  const RECOVERY = ['FULL', 'SIMPLE', 'BULK_LOGGED'];

  const SUPPORTED_HELP = [
    'Supported T-SQL in this simulator (end statements with ; or a GO line):',
    '  USE <database>',
    '  SELECT ... FROM <catalog view> [WHERE ... AND ...] [ORDER BY ...]   (one view, no joins)',
    '    views: sys.databases, sys.server_principals, sys.sql_logins, sys.database_principals,',
    '           sys.database_role_members, sys.configurations, sys.certificates,',
    '           msdb.dbo.backupset, msdb.dbo.backupmediafamily',
    '  SELECT COUNT(*) FROM <table>            (row count of a user table in the current database)',
    '  SELECT DB_NAME(), SUSER_SNAME(), @@SERVERNAME, @@VERSION, IS_ROLEMEMBER(...), IS_SRVROLEMEMBER(...)',
    '  CREATE LOGIN <name> WITH PASSWORD = \'...\' [, CHECK_POLICY = ON|OFF] [, DEFAULT_DATABASE = <db>]',
    '  ALTER LOGIN <name> ENABLE | DISABLE        DROP LOGIN <name>',
    '  CREATE USER <name> { FOR | FROM } LOGIN <login> | WITHOUT LOGIN | WITH PASSWORD = \'...\' (contained databases)',
    '  ALTER USER <name> WITH LOGIN = <login>      DROP USER <name>',
    '  ALTER ROLE <db role> { ADD | DROP } MEMBER <user>',
    '  ALTER SERVER ROLE <server role> { ADD | DROP } MEMBER <login>',
    '  ALTER DATABASE <db> SET RECOVERY { FULL | SIMPLE | BULK_LOGGED }',
    '  ALTER DATABASE <db> SET CONTAINMENT = { PARTIAL | NONE }',
    '  EXEC sp_configure \'<option>\' [, <value>]      RECONFIGURE [WITH OVERRIDE]',
    '  BACKUP CERTIFICATE <cert> TO FILE = \'path\' WITH PRIVATE KEY ( FILE = \'path\', ENCRYPTION BY PASSWORD = \'...\' )',
    '  CREATE CERTIFICATE <cert> FROM FILE = \'path\' WITH PRIVATE KEY ( FILE = \'path\', DECRYPTION BY PASSWORD = \'...\' )',
    '  BACKUP DATABASE <db> TO DISK = \'path\' [WITH DIFFERENTIAL, INIT, COMPRESSION, ...]',
    '  BACKUP LOG <db> TO DISK = \'path\' [WITH NORECOVERY]   (NORECOVERY: tail-log backup, leaves <db> RESTORING)',
    '  RESTORE DATABASE <db> FROM DISK = \'path\' WITH { RECOVERY | NORECOVERY } [, REPLACE]',
    '  RESTORE LOG <db> FROM DISK = \'path\' WITH { RECOVERY | NORECOVERY }',
    '  RESTORE LOG <db> FROM DISK = \'path\' WITH STOPAT = \'yyyy-mm-dd hh:mm:ss\', { RECOVERY | NORECOVERY }   (point-in-time)',
    '  BACKUP DATABASE <db> ... WITH DIFFERENTIAL | COPY_ONLY | CHECKSUM      RESTORE VERIFYONLY FROM DISK = \'path\' [WITH CHECKSUM]',
    '  ALTER AUTHORIZATION ON DATABASE::<db> TO <login>      SELECT name, SUSER_SNAME(owner_sid) FROM sys.databases',
    '  DBCC SQLPERF(LOGSPACE)                   (transaction log size and percent used per database)',
    '  EXEC sp_helprolemember \'<role>\'          EXEC sp_change_users_login \'Report\'',
    'Type HELP to see this list again.'
  ].join('\n');

  // ---------- small helpers ----------
  const ident = s => {
    s = String(s || '').trim();
    if (/^\[.*\]$/.test(s)) return s.slice(1, -1).replace(/\]\]/g, ']');
    if (/^".*"$/.test(s)) return s.slice(1, -1);
    return s;
  };
  const IDENT = '(\\[[^\\]]+\\]|"[^"]+"|[A-Za-z_#@][\\w@$#\\\\.-]*)';
  const STR = "N?'((?:[^']|'')*)'";
  const unq = s => s.replace(/''/g, "'");
  const lc = s => String(s).toLowerCase();
  const pad2 = n => String(n).padStart(2, '0');

  function hexSid(seed) {
    // Deterministic 16-byte SID for SQL logins, shown as 0x… like SQL Server.
    let h1 = 0x811c9dc5, h2 = 0x01000193, out = '';
    for (const ch of seed) { h1 = Math.imul(h1 ^ ch.charCodeAt(0), 16777619) >>> 0; h2 = Math.imul(h2 + ch.charCodeAt(0), 2246822519) >>> 0; }
    for (let i = 0; i < 4; i++) { h1 = Math.imul(h1 ^ (h2 >>> 7), 2654435761) >>> 0; h2 = Math.imul(h2 ^ (h1 >>> 11), 1597334677) >>> 0; out += h1.toString(16).padStart(8, '0').toUpperCase(); }
    return '0x' + out;
  }

  class SqlError extends Error {
    constructor(num, level, state, text) { super(text); this.num = num; this.level = level; this.state = state; }
  }
  const err = (num, text, state = 1, level = 16) => new SqlError(num, level, state, text);

  // ---------- the instance ----------
  class MssqlServer {
    constructor(opts = {}) {
      this.serverName = opts.serverName || 'SQLPROD01';
      this.currentLogin = opts.currentLogin || 'CORP\\dba';
      this.clock = Date.parse(opts.clock || '2026-12-08T09:00:00Z');
      this.nextServerPrincipal = 256;
      this.databases = new Map();
      this.logins = new Map();
      this.disk = new Map();
      this.backupset = [];
      this.currentDb = 'master';
      this.events = [];
      // Log sequence numbers: one counter for the instance, shown in SQL Server's decimal style.
      this.lsnCounter = 1000;
      this.nextMediaSet = 1;
      // Backup targets that cannot be reached (for example a retired NAS share).
      this.unreachable = [];
      this.verifications = [];
      this.certificates = new Map();
      this.certFiles = new Map();
      this.nextCertId = 256;
      this.config = {
        'contained database authentication': { value: 0, run: 0, min: 0, max: 1 },
        'max server memory (MB)': { value: 2147483647, run: 2147483647, min: 128, max: 2147483647 },
        'cost threshold for parallelism': { value: 5, run: 5, min: 0, max: 32767 },
        'backup checksum default': { value: 0, run: 0, min: 0, max: 1 }
      };
      for (const name of SYSTEM_DBS) this.addDatabase(name, { recovery: name === 'model' ? 'FULL' : 'SIMPLE', system: true });
      this.addLogin('sa', { type: 'S', sid: '0x01', principalId: 1, password: '*', roles: ['sysadmin'] });
      this.addLogin(this.currentLogin, { type: 'U', roles: ['sysadmin'] });
    }

    now() { return new Date(this.clock); }
    nextLsn() { return ++this.lsnCounter; }
    static fmtLsn(n) { return n == null ? null : '41' + String(n).padStart(9, '0') + '00001'; }

    // Mission setup: change data in a database (advances its log). rows maps table name to row count.
    changeRows(dbName, fn) {
      const db = this.requireDb(dbName);
      fn(db.rows);
      db.lsn = this.nextLsn();
      db.history.push({ lsn: db.lsn, time: this.clock, rows: JSON.parse(JSON.stringify(db.rows)) });
      this.tick(5 * 60000);
      return db;
    }
    tick(ms = 60000) { this.clock += ms; }

    addDatabase(name, o = {}) {
      const db = {
        name, id: this.databases.size + 1, recovery: o.recovery || 'FULL', state: o.state || 'ONLINE', system: !!o.system,
        // A log backup needs a full backup taken while in FULL/BULK_LOGGED (the log chain).
        logChain: !!o.logChain, hasFull: !!o.hasFull, containment: o.containment || 'NONE',
        encrypted: !!o.encrypted, encryptCert: o.encryptCert || null,
        lsn: this.nextLsn(), logFrom: null, logFromTime: null,
        // Point-in-time restore needs the timeline of changes inside each log backup.
        history: [], diffBase: null, restoredBase: null, restoredTime: null, stoppedAt: null,
        ownerSid: o.ownerSid || '0x01',
        // Transaction log space (simplified): size, percent used, and why it cannot be reused.
        logSizeMb: o.logSizeMb || 512, logUsedPct: o.logUsedPct != null ? o.logUsedPct : 6.25, logReuseWait: o.logReuseWait || 'NOTHING',
        users: new Map(), roleMembers: new Map(Object.keys(DB_ROLES).map(r => [r, new Set()])), nextUser: 5,
        rows: o.rows || {}
      };
      if (db.logChain) { db.logFrom = db.lsn; db.logFromTime = this.clock; }
      db.users.set('dbo', { name: 'dbo', principalId: 1, sid: '0x01', type: 'S', login: 'sa' });
      this.databases.set(lc(name), db);
      return db;
    }

    addCertificate(name, o = {}) {
      const cert = {
        name,
        certificateId: o.certificateId || this.nextCertId++,
        subject: o.subject || `${name} TDE Certificate`,
        startDate: this.now(),
        pvtKeyEncryption: o.pvtKeyEncryption || 'ENCRYPTED_BY_MASTER_KEY',
        pvtKeyLastBackupDate: o.pvtKeyLastBackupDate || null,
        backupPath: o.backupPath || null,
        privateKeyPath: o.privateKeyPath || null
      };
      this.certificates.set(lc(name), cert);
      return cert;
    }

    addCertFiles(certName, certPath, keyPath, password) {
      this.certFiles.set(lc(certPath), { name: certName, certPath: lc(certPath), keyPath: lc(keyPath), password });
    }

    markBackupCorrupt(path) {
      const entry = this.disk.get(lc(path));
      if (entry) { entry.corrupt = true; entry.has_backup_checksums = 0; }
      return entry;
    }

    addLogin(name, o = {}) {
      const login = {
        name, type: o.type || 'S', sid: o.sid || (o.type === 'U' ? hexSid('win:' + name) : hexSid('sql:' + name)),
        principalId: o.principalId || this.nextServerPrincipal++, disabled: !!o.disabled,
        defaultDb: o.defaultDb || 'master', password: o.password || null, checkPolicy: o.checkPolicy !== false,
        roles: new Set(o.roles || []), created: this.now()
      };
      this.logins.set(lc(name), login);
      return login;
    }

    addUser(dbName, name, o = {}) {
      const db = this.db(dbName);
      const user = { name, principalId: db.nextUser++, sid: o.sid || null, type: o.type || 'S', withoutLogin: !!o.withoutLogin, contained: !!o.contained };
      db.users.set(lc(name), user);
      for (const r of o.roles || []) db.roleMembers.get(r).add(lc(name));
      return user;
    }

    db(name) { return this.databases.get(lc(name)); }
    login(name) { return this.logins.get(lc(name)); }
    loginBySid(sid) { return [...this.logins.values()].find(l => l.sid === sid); }

    // ---------- statement splitting ----------
    static split(text) {
      // Batches are separated by GO lines; statements by ';' or by a new
      // statement keyword at the start of a line (T-SQL does not require ';').
      const START = /^\s*(USE|CREATE|ALTER|DROP|BACKUP|RESTORE|SELECT|EXEC|EXECUTE|GRANT|REVOKE|DENY|INSERT|UPDATE|DELETE|DBCC|TRUNCATE|SHUTDOWN|DECLARE|PRINT|HELP|RECONFIGURE|SP_CONFIGURE)\b/i;
      const CONT = /(\b(WITH|AND|OR|IN|UNION|EXISTS|AS|FROM|WHERE)|[,=(])\s*$/i;
      const src = String(text).replace(/\/\*[\s\S]*?\*\//g, ' ');
      const out = [];
      const batches = [[]];
      for (const l of src.split(/\r?\n/)) {
        if (/^\s*GO\s*(\d+)?\s*$/i.test(l)) batches.push([]);
        else batches[batches.length - 1].push(l);
      }
      for (const lines of batches) {
        let buf = '', inStr = false, startLine = null;
        const flush = () => { if (buf.trim()) out.push({ sql: buf.trim(), line: startLine || 1 }); buf = ''; startLine = null; };
        lines.forEach((raw, idx) => {
          if (!inStr && buf.trim() && START.test(raw) && !CONT.test(buf.trim())) flush();
          for (let i = 0; i < raw.length; i++) {
            const ch = raw[i];
            if (!inStr && ch === '-' && raw[i + 1] === '-') break; // line comment
            if (ch === "'") inStr = !inStr;
            if (ch === ';' && !inStr) { flush(); continue; }
            if (startLine === null && ch.trim()) startLine = idx + 1;
            buf += ch;
          }
          buf += '\n';
        });
        flush();
      }
      return out;
    }

    // Runs a script; returns output items: {kind:'table',columns,rows} | {kind:'message',text} | {kind:'error',num,level,state,line,text}
    run(text) {
      const out = [];
      const trimmed = String(text).trim();
      if (/^(help|\?)$/i.test(trimmed)) return [{ kind: 'message', text: SUPPORTED_HELP }];
      for (const stmt of MssqlServer.split(text)) {
        this.tick(15000);
        try {
          const res = this.exec(stmt.sql);
          for (const r of [].concat(res || [])) out.push(r);
        } catch (e) {
          if (e instanceof SqlError) {
            out.push({ kind: 'error', num: e.num, level: e.level, state: e.state, line: stmt.line, text: e.message });
            if (e.follow) out.push({ kind: 'error', num: e.follow.num, level: 16, state: 1, line: stmt.line, text: e.follow.text });
          } else throw e;
        }
      }
      if (!out.length) out.push({ kind: 'message', text: 'Commands completed successfully.' });
      return out;
    }

    exec(sql) {
      const s = sql.replace(/\s+/g, ' ').trim();
      let m;
      if ((m = s.match(new RegExp('^USE ' + IDENT + '$', 'i')))) return this.use(ident(m[1]));
      if (/^SELECT\b/i.test(s)) return this.select(s);
      if (/^(EXEC|EXECUTE)\b/i.test(s)) return this.execProc(s);
      if (/^sp_configure\b/i.test(s)) return this.execProc('EXEC ' + s);
      if (/^RESTORE VERIFYONLY\b/i.test(s)) return this.verifyOnly(s);
      if ((m = s.match(new RegExp('^ALTER AUTHORIZATION ON DATABASE ?:: ?' + IDENT + ' TO ' + IDENT + '$', 'i')))) return this.alterAuthorization(ident(m[1]), ident(m[2]));
      if (/^DBCC SQLPERF ?\( ?'?LOGSPACE'? ?\)(?: WITH NO_INFOMSGS)?$/i.test(s)) {
        const rows = [...this.databases.values()].filter(d => d.state === 'ONLINE').map(d => [d.name, d.logSizeMb.toFixed(5), d.logUsedPct.toFixed(5), 0]);
        const out = [{ kind: 'table', columns: ['Database Name', 'Log Size (MB)', 'Log Space Used (%)', 'Status'], rows }];
        if (!/NO_INFOMSGS/i.test(s)) out.push({ kind: 'message', text: 'DBCC execution completed. If DBCC printed error messages, contact your system administrator.' });
        return out;
      }
      if (/^DBCC\b/i.test(s)) throw err(0, 'The simulator models DBCC SQLPERF(LOGSPACE) only.', 0, 0);
      if (/^RECONFIGURE(?: WITH OVERRIDE)?$/i.test(s)) { for (const o of Object.values(this.config)) o.run = o.value; return null; }
      if ((m = s.match(new RegExp('^ALTER DATABASE ' + IDENT + ' SET CONTAINMENT ?= ?(\\w+)$', 'i')))) return this.setContainment(ident(m[1]), m[2].toUpperCase());
      if (/^CREATE LOGIN\b/i.test(s)) return this.createLogin(s);
      if ((m = s.match(new RegExp('^ALTER LOGIN ' + IDENT + ' (ENABLE|DISABLE)$', 'i')))) return this.alterLoginState(ident(m[1]), /DISABLE/i.test(m[2]));
      if ((m = s.match(new RegExp('^DROP LOGIN ' + IDENT + '$', 'i')))) return this.dropLogin(ident(m[1]));
      if (/^CREATE USER\b/i.test(s)) return this.createUser(s);
      if ((m = s.match(new RegExp('^ALTER USER ' + IDENT + ' WITH LOGIN ?= ?' + IDENT + '$', 'i')))) return this.alterUserLogin(ident(m[1]), ident(m[2]));
      if ((m = s.match(new RegExp('^DROP USER ' + IDENT + '$', 'i')))) return this.dropUser(ident(m[1]));
      if ((m = s.match(new RegExp('^ALTER SERVER ROLE ' + IDENT + ' (ADD|DROP) MEMBER ' + IDENT + '$', 'i')))) return this.serverRole(ident(m[1]), /ADD/i.test(m[2]), ident(m[3]));
      if ((m = s.match(new RegExp('^ALTER ROLE ' + IDENT + ' (ADD|DROP) MEMBER ' + IDENT + '$', 'i')))) return this.dbRole(ident(m[1]), /ADD/i.test(m[2]), ident(m[3]));
      if ((m = s.match(new RegExp('^ALTER DATABASE ' + IDENT + ' SET RECOVERY (\\w+)$', 'i')))) return this.setRecovery(ident(m[1]), m[2].toUpperCase());
      if (/^BACKUP CERTIFICATE\b/i.test(s)) return this.backupCertificate(s);
      if (/^CREATE CERTIFICATE\b/i.test(s)) return this.createCertificate(s);
      if (/^BACKUP (DATABASE|LOG)\b/i.test(s)) return this.backup(s);
      if (/^RESTORE (DATABASE|LOG)\b/i.test(s)) return this.restore(s);
      const kw = (s.match(/^\w+(?: \w+)?/) || [''])[0].toUpperCase();
      throw err(0, `The SQL Sysadmin simulator does not support this statement (${kw}). It models SQL Server administration with a limited T-SQL subset; type HELP for the list.`, 0, 0);
    }

    requireDb(name) {
      const db = this.db(name);
      if (!db) throw err(911, `Database '${name}' does not exist. Make sure that the name is entered correctly.`);
      return db;
    }

    use(name) {
      const db = this.requireDb(name);
      if (db.state === 'SUSPECT') throw err(926, `Database '${db.name}' cannot be opened. It has been marked SUSPECT by recovery. See the SQL Server errorlog for more information.`);
      if (db.state === 'RESTORING') throw err(927, `Database '${db.name}' cannot be opened. It is in the middle of a restore.`);
      this.currentDb = db.name;
      return { kind: 'message', text: `Changed database context to '${db.name}'.` };
    }

    // ---------- security ----------
    createLogin(s) {
      const m = s.match(new RegExp('^CREATE LOGIN ' + IDENT + ' (WITH (.+)|FROM WINDOWS.*)$', 'i'));
      if (!m) throw err(102, "Incorrect syntax near 'LOGIN'. Expected: CREATE LOGIN name WITH PASSWORD = '...'.", 1, 15);
      const name = ident(m[1]);
      if (this.login(name)) throw err(15025, `The server principal '${name}' already exists.`, 2);
      if (/^FROM WINDOWS/i.test(m[2])) {
        if (!name.includes('\\')) throw err(15407, `'${name}' is not a valid Windows NT name. Give the complete name: <domain\\username>.`);
        this.addLogin(name, { type: 'U' });
        return null;
      }
      const opts = m[3];
      const pw = opts.match(new RegExp('PASSWORD ?= ?' + STR, 'i'));
      if (!pw) throw err(102, "Incorrect syntax near 'WITH'. A SQL Server login needs PASSWORD = '...'.", 1, 15);
      const password = unq(pw[1]);
      const checkPolicy = !/CHECK_POLICY ?= ?OFF/i.test(opts);
      const ddb = opts.match(new RegExp('DEFAULT_DATABASE ?= ?' + IDENT, 'i'));
      if (ddb && !this.db(ident(ddb[1]))) throw err(15010, `The database '${ident(ddb[1])}' does not exist. Supply a valid database name. To see available databases, use sys.databases.`);
      if (checkPolicy && !complexEnough(password, name))
        throw err(15118, 'Password validation failed. The password does not meet the operating system policy requirements because it is not complex enough.');
      this.addLogin(name, { type: 'S', password, checkPolicy, defaultDb: ddb ? this.db(ident(ddb[1])).name : 'master' });
      return null;
    }

    alterLoginState(name, disabled) {
      const l = this.login(name);
      if (!l) throw err(15151, `Cannot alter the login '${name}', because it does not exist or you do not have permission.`);
      l.disabled = disabled;
      return null;
    }

    dropLogin(name) {
      const l = this.login(name);
      if (!l) throw err(15151, `Cannot drop the login '${name}', because it does not exist or you do not have permission.`);
      if (lc(name) === lc(this.currentLogin)) throw err(15434, `Could not drop login '${name}' as the user is currently logged in.`);
      if ([...this.databases.values()].some(d => l.sid && lc(d.ownerSid || '') === lc(l.sid))) throw err(15174, `Login '${l.name}' owns one or more database(s). Change the owner of the database(s) before dropping the login.`);
      this.logins.delete(lc(name));
      return null;
    }

    createUser(s) {
      const db = this.db(this.currentDb);
      let m;
      if ((m = s.match(new RegExp('^CREATE USER ' + IDENT + ' WITH PASSWORD ?= ?' + STR + '(?: ?, ?DEFAULT_SCHEMA ?= ?' + IDENT + ')?$', 'i')))) {
        if (db.containment !== 'PARTIAL') throw err(33233, 'You can only create a user with a password in a contained database.');
        const name = ident(m[1]);
        if (db.users.has(lc(name)) || DB_ROLES[lc(name)] !== undefined) throw err(15023, `User, group, or role '${name}' already exists in the current database.`);
        this.addUser(db.name, name, { sid: hexSid('contained:' + db.name + ':' + name), contained: true });
        return null;
      }
      if ((m = s.match(new RegExp('^CREATE USER ' + IDENT + ' WITHOUT LOGIN$', 'i')))) {
        const name = ident(m[1]);
        if (db.users.has(lc(name)) || DB_ROLES[lc(name)] !== undefined) throw err(15023, `User, group, or role '${name}' already exists in the current database.`);
        this.addUser(db.name, name, { sid: hexSid('nologin:' + db.name + ':' + name), withoutLogin: true });
        return null;
      }
      m = s.match(new RegExp('^CREATE USER ' + IDENT + '(?: (?:FOR|FROM) LOGIN ' + IDENT + ')?(?: WITH DEFAULT_SCHEMA ?= ?' + IDENT + ')?$', 'i'));
      if (!m) throw err(102, "Incorrect syntax near 'USER'. Expected: CREATE USER name FOR LOGIN login.", 1, 15);
      const name = ident(m[1]), loginName = ident(m[2] || m[1]);
      const l = this.login(loginName);
      if (!l) throw err(15007, `'${loginName}' is not a valid login or you do not have permission.`);
      if (db.users.has(lc(name)) || DB_ROLES[lc(name)] !== undefined) throw err(15023, `User, group, or role '${name}' already exists in the current database.`);
      if ([...db.users.values()].some(u => u.sid === l.sid)) throw err(15063, 'The login already has an account under a different user name.');
      this.addUser(db.name, name, { sid: l.sid, type: l.type });
      return null;
    }

    alterUserLogin(userName, loginName) {
      const db = this.db(this.currentDb);
      const u = db.users.get(lc(userName));
      if (!u) throw err(15151, `Cannot alter the user '${userName}', because it does not exist or you do not have permission.`);
      if (u.name === 'dbo') throw err(15150, `Cannot alter the user 'dbo'.`);
      const l = this.login(loginName);
      if (!l) throw err(15007, `'${loginName}' is not a valid login or you do not have permission.`);
      if ([...db.users.values()].some(x => x !== u && x.sid === l.sid)) throw err(15063, 'The login already has an account under a different user name.');
      u.sid = l.sid; u.withoutLogin = false;
      return null;
    }

    dropUser(name) {
      const db = this.db(this.currentDb);
      if (!db.users.has(lc(name)) || lc(name) === 'dbo') throw err(15151, `Cannot drop the user '${name}', because it does not exist or you do not have permission.`);
      db.users.delete(lc(name));
      for (const set of db.roleMembers.values()) set.delete(lc(name));
      return null;
    }

    dbRole(role, add, member) {
      const db = this.db(this.currentDb);
      if (DB_ROLES[lc(role)] === undefined || lc(role) === 'public') throw err(15151, `Cannot alter the role '${role}', because it does not exist or you do not have permission.`);
      if (!db.users.has(lc(member))) throw err(15151, `Cannot ${add ? 'add' : 'drop'} the principal '${member}', because it does not exist or you do not have permission.`);
      db.roleMembers.get(lc(role))[add ? 'add' : 'delete'](lc(member));
      return null;
    }

    serverRole(role, add, member) {
      if (!SERVER_ROLES.includes(lc(role))) throw err(15151, `Cannot alter the server role '${role}', because it does not exist or you do not have permission.`);
      const l = this.login(member);
      if (!l) throw err(15151, `Cannot ${add ? 'add' : 'drop'} the principal '${member}', because it does not exist or you do not have permission.`);
      l.roles[add ? 'add' : 'delete'](lc(role));
      return null;
    }

    setContainment(name, value) {
      const db = this.requireDb(name);
      if (!['PARTIAL', 'NONE'].includes(value)) throw err(102, `Incorrect syntax near '${value}'.`, 1, 15);
      if (db.system) throw err(0, `The simulator does not change containment of the system database '${db.name}'.`, 0, 0);
      if (value === 'PARTIAL' && this.config['contained database authentication'].run !== 1)
        throw err(12824, "The sp_configure value 'contained database authentication' must be set to 1 in order to alter a contained database. You may need to use RECONFIGURE to set the value_in_use.");
      if (value === 'NONE' && [...db.users.values()].some(u => u.contained))
        throw err(0, `The simulator does not model converting '${db.name}' back to CONTAINMENT = NONE while contained users exist. Drop or migrate them first.`, 0, 0);
      db.containment = value;
      return null;
    }

    // ---------- recovery and backups ----------
    setRecovery(name, model) {
      const db = this.requireDb(name);
      if (!RECOVERY.includes(model)) throw err(102, `Incorrect syntax near '${model}'.`, 1, 15);
      if (lc(name) === 'tempdb') throw err(5058, `Option 'RECOVERY' cannot be set in database 'tempdb'.`);
      // Switching to SIMPLE breaks the log chain; a full (or differential) backup is
      // needed after moving back to FULL/BULK_LOGGED before log backups work.
      if (model === 'SIMPLE') { db.logChain = false; db.logFrom = null; db.logReuseWait = 'NOTHING'; db.logUsedPct = Math.min(db.logUsedPct, 4.2); }
      db.recovery = model;
      return null;
    }

    static diskPath(s) {
      const m = s.match(new RegExp('TO DISK ?= ?' + STR, 'i')) || s.match(new RegExp('FROM DISK ?= ?' + STR, 'i'));
      return m ? unq(m[1]) : null;
    }

    backupCertificate(s) {
      const m = s.match(new RegExp('^BACKUP CERTIFICATE ' + IDENT + ' TO FILE ?= ?' + STR + ' WITH PRIVATE KEY ?\\((.+)\\)$', 'i'));
      if (!m) throw err(102, "Incorrect syntax near 'CERTIFICATE'. Expected: BACKUP CERTIFICATE name TO FILE = 'cert_path' WITH PRIVATE KEY ( FILE = 'key_path', ENCRYPTION BY PASSWORD = '...' ).", 1, 15);
      const name = ident(m[1]);
      const cert = this.certificates.get(lc(name));
      if (!cert) throw err(15151, `Cannot find the certificate '${name}', because it does not exist or you do not have permission.`);
      const certPath = unq(m[2]);
      const inner = m[3];
      const kf = inner.match(new RegExp('FILE ?= ?' + STR, 'i'));
      const pw = inner.match(new RegExp('ENCRYPTION BY PASSWORD ?= ?' + STR, 'i'));
      if (!kf || !pw) throw err(102, "Incorrect syntax near 'PRIVATE KEY'. Specify both FILE = '...' and ENCRYPTION BY PASSWORD = '...'.", 1, 15);
      const keyPath = unq(kf[1]);
      const password = unq(pw[1]);
      if (!complexEnough(password, name)) throw err(15118, 'Password validation failed. The certificate private key password is not complex enough.');
      cert.pvtKeyLastBackupDate = this.now();
      cert.backupPath = certPath;
      cert.privateKeyPath = keyPath;
      this.addCertFiles(cert.name, certPath, keyPath, password);
      return { kind: 'message', text: `Backed up certificate '${cert.name}' and its encrypted private key.` };
    }

    createCertificate(s) {
      const m = s.match(new RegExp('^CREATE CERTIFICATE ' + IDENT + ' FROM FILE ?= ?' + STR + ' WITH PRIVATE KEY ?\\((.+)\\)$', 'i'));
      if (!m) throw err(102, "Incorrect syntax near 'CERTIFICATE'. Expected: CREATE CERTIFICATE name FROM FILE = 'cert_path' WITH PRIVATE KEY ( FILE = 'key_path', DECRYPTION BY PASSWORD = '...' ).", 1, 15);
      const name = ident(m[1]);
      if (this.certificates.has(lc(name))) throw err(15232, `A certificate with name '${name}' already exists or conflicts.`);
      const certPath = unq(m[2]);
      const inner = m[3];
      const kf = inner.match(new RegExp('FILE ?= ?' + STR, 'i'));
      const pw = inner.match(new RegExp('DECRYPTION BY PASSWORD ?= ?' + STR, 'i'));
      if (!kf || !pw) throw err(102, "Incorrect syntax near 'PRIVATE KEY'. Specify FILE = '...' and DECRYPTION BY PASSWORD = '...'.", 1, 15);
      const keyPath = unq(kf[1]);
      const password = unq(pw[1]);
      const rec = this.certFiles.get(lc(certPath));
      if (!rec || lc(rec.keyPath) !== lc(keyPath)) throw err(15208, `The certificate or private key file '${certPath}' could not be found.`);
      if (rec.password !== password) throw err(15466, 'An error occurred during decryption. The password for the certificate private key is incorrect.');
      this.addCertificate(name, { subject: `${rec.name} Restored TDE Certificate`, pvtKeyLastBackupDate: this.now(), backupPath: certPath, privateKeyPath: keyPath });
      return { kind: 'message', text: `Loaded certificate '${name}' from '${certPath}'.` };
    }

    backup(s) {
      const m = s.match(new RegExp('^BACKUP (DATABASE|LOG) ' + IDENT + ' TO (DISK|URL|TAPE)', 'i'));
      if (!m) throw err(102, "Incorrect syntax near 'BACKUP'. Expected: BACKUP DATABASE name TO DISK = 'path'.", 1, 15);
      const isLog = /LOG/i.test(m[1]);
      if (!/DISK/i.test(m[3])) throw err(0, 'The SQL Sysadmin simulator only models backups TO DISK.', 0, 0);
      const db = this.requireDb(ident(m[2]));
      let path = MssqlServer.diskPath(s);
      if (!path) throw err(102, "Incorrect syntax near 'DISK'. Expected: TO DISK = 'path'.", 1, 15);
      // A bare file name goes to the instance's default backup folder.
      if (!/^([A-Za-z]:\\|\\\\|\/)/.test(path)) path = 'D:\\MSSQL\\Backup\\' + path;
      const label = isLog ? 'BACKUP LOG' : 'BACKUP DATABASE';
      if (this.unreachable.some(prefix => lc(path).startsWith(lc(prefix)))) { const e = err(3201, `Cannot open backup device '${path}'. Operating system error 53(The network path was not found.).`); e.follow = { num: 3013, text: `${label} is terminating abnormally.` }; throw e; }
      if (lc(db.name) === 'tempdb') { const e = err(3147, 'Backup and restore operations are not allowed on database tempdb.'); e.follow = { num: 3013, text: `${label} is terminating abnormally.` }; throw e; }
      if (db.state === 'SUSPECT') { const e = err(926, `Database '${db.name}' cannot be opened. It has been marked SUSPECT by recovery.`); e.follow = { num: 3013, text: `${label} is terminating abnormally.` }; throw e; }
      if (db.state !== 'ONLINE') { const e = err(927, `Database '${db.name}' cannot be opened. It is in the middle of a restore.`); e.follow = { num: 3013, text: `${label} is terminating abnormally.` }; throw e; }
      if (/\b(NO_TRUNCATE|CONTINUE_AFTER_ERROR)\b/i.test(s)) throw err(0, 'The simulator does not model NO_TRUNCATE or CONTINUE_AFTER_ERROR (tail-log backups of damaged databases).', 0, 0);
      const tail = isLog && /\bWITH\b.*\bNORECOVERY\b/i.test(s);
      if (!isLog && /\bWITH\b.*\bNORECOVERY\b/i.test(s)) throw err(0, 'The simulator models NORECOVERY on BACKUP LOG only (a tail-log backup).', 0, 0);
      if (tail && lc(this.currentDb) === lc(db.name)) { const e = err(3101, 'Exclusive access could not be obtained because the database is in use.', 2); e.follow = { num: 3013, text: 'BACKUP LOG is terminating abnormally.' }; throw e; }
      const diff = !isLog && /\bDIFFERENTIAL\b/i.test(s);
      const copyOnly = /\bCOPY_ONLY\b/i.test(s);
      if (isLog) {
        if (db.recovery === 'SIMPLE') { const e = err(4208, 'The statement BACKUP LOG is not allowed while the recovery model is SIMPLE. Use BACKUP DATABASE or change the recovery model using ALTER DATABASE.'); e.follow = { num: 3013, text: 'BACKUP LOG is terminating abnormally.' }; throw e; }
        if (!db.logChain) { const e = err(4214, 'BACKUP LOG cannot be performed because there is no current database backup.'); e.follow = { num: 3013, text: 'BACKUP LOG is terminating abnormally.' }; throw e; }
      }
      if (diff && !db.hasFull) { const e = err(3035, `Cannot perform a differential backup for database "${db.name}", because a current database backup does not exist. Perform a full database backup by reissuing BACKUP DATABASE, omitting the WITH DIFFERENTIAL option.`); e.follow = { num: 3013, text: 'BACKUP DATABASE is terminating abnormally.' }; throw e; }
      const type = isLog ? 'L' : diff ? 'I' : 'D';
      const start = this.now(); this.tick(30000); const finish = this.now();
      // LSN ranges: a log backup covers everything since the previous log backup (or the
      // start of the chain); a database backup covers the point at which it was taken.
      let firstLsn, lastLsn;
      const startTime = isLog ? (db.logFromTime != null ? db.logFromTime : start.getTime()) : start.getTime();
      if (isLog) { firstLsn = db.logFrom; lastLsn = this.nextLsn(); db.lsn = lastLsn; if (!copyOnly) { db.logFrom = lastLsn; db.logFromTime = finish.getTime(); } }
      else { firstLsn = db.lsn; lastLsn = this.nextLsn(); db.lsn = lastLsn; }
      const checksum = !/\bNO_CHECKSUM\b/i.test(s) && (/\bWITH\b.*\bCHECKSUM\b/i.test(s) || this.config['backup checksum default'].run === 1);
      const entry = { database_name: db.name, type, backup_start_date: start, backup_finish_date: finish, recovery_model: db.recovery, is_copy_only: copyOnly ? 1 : 0, physical_device_name: path, media_set_id: this.nextMediaSet++, first_lsn: firstLsn, last_lsn: lastLsn, rows: JSON.parse(JSON.stringify(db.rows)),
        has_backup_checksums: checksum ? 1 : 0, start_time: startTime, encrypt_cert: db.encrypted ? db.encryptCert : null,
        checkpoint_lsn: type === 'D' ? firstLsn : null, differential_base_lsn: type === 'I' ? db.diffBase : null,
        changes: isLog ? db.history.filter(h => h.lsn > firstLsn && h.lsn <= lastLsn).map(h => ({ time: h.time, rows: h.rows })) : [] };
      this.backupset.push(entry);
      this.disk.set(lc(path), entry);
      const startsChain = !db.logChain;
      if (type === 'D' && !copyOnly) { db.hasFull = true; if (db.recovery !== 'SIMPLE') db.logChain = true; }
      if (type === 'I' && db.recovery !== 'SIMPLE' && db.hasFull) db.logChain = true;
      if (startsChain && db.logChain) { db.logFrom = firstLsn; db.logFromTime = start.getTime(); }
      // A full backup that is not copy-only becomes the base for later differentials.
      if (type === 'D' && !copyOnly) db.diffBase = firstLsn;
      if (tail) db.state = 'RESTORING';
      if (isLog && !copyOnly) { db.logReuseWait = 'NOTHING'; db.logUsedPct = 3.1; }
      const pages = isLog ? 9 : 472;
      return { kind: 'message', text: `Processed ${pages} pages for database '${db.name}' (simulated).\n${label} successfully processed ${pages} pages (simulated timing).${tail ? `\nThe database '${db.name}' is now RESTORING (tail-log backup WITH NORECOVERY).` : ''}` };
    }

    restore(s) {
      const m = s.match(new RegExp('^RESTORE (DATABASE|LOG) ' + IDENT + '(?: FROM DISK ?= ?' + STR + ')?(?: WITH (.+))?$', 'i'));
      if (!m) throw err(102, "Incorrect syntax near 'RESTORE'.", 1, 15);
      const isLog = /LOG/i.test(m[1]);
      const name = ident(m[2]);
      const opts = (m[4] || '').toUpperCase();
      const norecovery = /\bNORECOVERY\b/.test(opts);
      const label = isLog ? 'RESTORE LOG' : 'RESTORE DATABASE';
      const fail = (num, text) => { const e = err(num, text); e.follow = { num: 3013, text: `${label} is terminating abnormally.` }; throw e; };
      const stopRaw = (m[4] || '').match(/\bSTOPAT\s*=\s*'([^']*)'/i);
      let stopAt = null;
      if (stopRaw) {
        stopAt = Date.parse(stopRaw[1].trim().replace(' ', 'T') + 'Z');
        if (isNaN(stopAt)) throw err(241, 'Conversion failed when converting date and/or time from character string.');
      }
      if (!m[3]) {
        // RESTORE DATABASE x WITH RECOVERY — bring a restoring database online.
        const db = this.requireDb(name);
        if (isLog || !/\bRECOVERY\b/.test(opts)) throw err(102, "Incorrect syntax near 'RESTORE'.", 1, 15);
        if (db.state !== 'RESTORING') fail(3117, 'The log or differential backup cannot be restored because no files are ready to rollforward.');
        this.recovered(db);
        return { kind: 'message', text: 'RESTORE DATABASE successfully recovered the database (simulated).' };
      }
      const file = this.disk.get(lc(unq(m[3])));
      if (!file) fail(3201, `Cannot open backup device '${unq(m[3])}'. Operating system error 2(The system cannot find the file specified.).`);
      if (file.corrupt) fail(3241, `The media family on device '${unq(m[3])}' is incorrectly formed (page/header corruption detected). SQL Server cannot process this media family.`);
      if (file.encrypt_cert && !this.certificates.has(lc(file.encrypt_cert))) fail(33111, `Cannot find server certificate '${file.encrypt_cert}'. Load the certificate and private key (CREATE CERTIFICATE ... FROM FILE ... WITH PRIVATE KEY) before restoring this encrypted backup.`);
      let db = this.db(name);
      if (lc(this.currentDb) === lc(name)) fail(3102, `RESTORE cannot process database '${name}' because it is in use by this session. It is recommended that the master database be used when performing this operation.`);
      if (!isLog && file.type === 'I') {
        // Differential: only onto its own base full backup, restored WITH NORECOVERY.
        if (!db || db.state !== 'RESTORING') fail(3117, 'The log or differential backup cannot be restored because no files are ready to rollforward.');
        if (db.stoppedAt != null) throw err(0, `The simulator does not model restoring more backups after a STOPAT was reached. Run RESTORE DATABASE ${db.name} WITH RECOVERY.`, 0, 0);
        if (file.differential_base_lsn !== db.restoredBase) fail(3136, 'This differential backup cannot be restored because the database has not been restored to the correct earlier state.');
        db.rows = JSON.parse(JSON.stringify(file.rows));
        db.lsn = file.last_lsn; db.restoredTime = file.backup_finish_date.getTime();
        if (norecovery) db.state = 'RESTORING'; else this.recovered(db);
        return { kind: 'message', text: `${label} successfully processed (simulated).${norecovery ? ` Database '${name}' is RESTORING.` : ''}` };
      }
      if (!isLog) {
        if (file.type === 'L') fail(3154, `The backup set holds a backup of a database other than the existing '${name}' database.`);
        if (stopAt != null && file.backup_finish_date.getTime() > stopAt)
          throw err(0, `This full backup finished after the STOPAT time, so it cannot be used to reach it. SQL Server raises an error here; the simulator does not reproduce its exact text. Restore an older full backup.`, 0, 0);
        if (db && db.state === 'SUSPECT' && !/\bREPLACE\b/.test(opts))
          fail(3159, `Database '${db.name}' is marked SUSPECT. Specify WITH REPLACE to overwrite the damaged database from a verified backup.`);
        if (db && db.state === 'ONLINE' && !/\bREPLACE\b/.test(opts) && stopAt == null && db.recovery !== 'SIMPLE' && db.logChain)
          fail(3159, `The tail of the log for the database "${db.name}" has not been backed up. Use BACKUP LOG WITH NORECOVERY to backup the log if it contains work you do not want to lose. Use the WITH REPLACE or WITH STOPAT clause of the RESTORE statement to just overwrite the contents of the log.`);
        // A database created by a restore is owned by the login that restored it.
        if (!db) db = this.addDatabase(name, { recovery: file.recovery_model, ownerSid: (this.login(this.currentLogin) || {}).sid });
        db.rows = JSON.parse(JSON.stringify(file.rows));
        db.recovery = file.recovery_model;
        db.hasFull = true; db.logChain = db.recovery !== 'SIMPLE';
        db.history = []; db.stoppedAt = null;
        db.restoredBase = file.first_lsn != null ? file.first_lsn : null;
        db.restoredTime = file.backup_finish_date.getTime();
        if (file.last_lsn != null) { db.lsn = file.last_lsn; db.logFrom = db.logChain ? file.last_lsn : null; }
        if (norecovery) db.state = 'RESTORING'; else this.recovered(db);
      } else {
        if (!db || db.state !== 'RESTORING') fail(3117, 'The log or differential backup cannot be restored because no files are ready to rollforward.');
        if (file.type !== 'L') fail(3241, 'The media family on device is incorrectly formed. SQL Server cannot process this media family.');
        if (db.stoppedAt != null) throw err(0, `The simulator does not model restoring more log backups after a STOPAT was reached. Run RESTORE DATABASE ${db.name} WITH RECOVERY.`, 0, 0);
        const F = MssqlServer.fmtLsn;
        if (file.first_lsn != null && db.lsn != null) {
          if (file.first_lsn > db.lsn) fail(4305, `The log in this backup set begins at LSN ${F(file.first_lsn)}, which is too recent to apply to the database. An earlier log backup that includes LSN ${F(db.lsn)} can be restored.`);
          if (file.last_lsn <= db.lsn) fail(4326, `The log in this backup set terminates at LSN ${F(file.last_lsn)}, which is too early to apply to the database. A more recent log backup that includes LSN ${F(db.lsn)} can be restored.`);
        }
        const end = file.backup_finish_date.getTime();
        if (stopAt != null && db.restoredTime != null && stopAt < db.restoredTime)
          fail(4335, 'The specified STOPAT time is too early. All or part of the database is already rolled forward beyond that point.');
        if (file.first_lsn != null) { db.lsn = file.last_lsn; db.logFrom = file.last_lsn; }
        if (stopAt != null && stopAt < end) {
          // The target time is inside this log backup: roll forward only to it.
          const upto = (file.changes || []).filter(c => c.time <= stopAt);
          if (upto.length) db.rows = JSON.parse(JSON.stringify(upto[upto.length - 1].rows));
          db.restoredTime = stopAt;
          if (norecovery) { db.stoppedAt = stopAt; db.state = 'RESTORING'; }
          else this.recovered(db);
          return { kind: 'message', text: `${label} successfully processed (simulated). Stopped at ${new Date(stopAt).toISOString().slice(0, 19).replace('T', ' ')}.${norecovery ? ` Database '${name}' is RESTORING.` : ''}` };
        }
        db.rows = JSON.parse(JSON.stringify(file.rows));
        db.restoredTime = end;
        if (stopAt != null && !norecovery) {
          // SQL Server: the log does not reach the STOPAT time, so it is applied and the database is left unrecovered.
          db.state = 'RESTORING';
          return { kind: 'message', text: `${label} successfully processed (simulated). This log backup ends before the STOPAT time, so it was applied in full and '${name}' was left RESTORING. Restore the next log backup with the same STOPAT. (SQL Server reports this as a warning; this wording is the simulator's.)` };
        }
        if (norecovery) db.state = 'RESTORING'; else this.recovered(db);
      }
      return { kind: 'message', text: `${label} successfully processed (simulated).${norecovery ? ` Database '${name}' is RESTORING.` : ''}` };
    }

    // Bringing a database online after a restore sequence starts a new log chain point.
    recovered(db) {
      db.state = 'ONLINE'; db.stoppedAt = null; db.history = [];
      if (db.logChain) { db.logFrom = db.lsn = this.nextLsn(); db.logFromTime = this.clock; }
    }

    verifyOnly(s) {
      const m = s.match(new RegExp('^RESTORE VERIFYONLY FROM DISK ?= ?' + STR + '(?: WITH (.+))?$', 'i'));
      if (!m) throw err(102, "Incorrect syntax near 'VERIFYONLY'.", 1, 15);
      const path = unq(m[1]);
      const fail = (num, text) => { const e = err(num, text); e.follow = { num: 3013, text: 'VERIFY DATABASE is terminating abnormally.' }; throw e; };
      const file = this.disk.get(lc(path));
      if (!file) fail(3201, `Cannot open backup device '${path}'. Operating system error 2(The system cannot find the file specified.).`);
      if (file.corrupt) fail(3241, `The media family on device '${path}' is incorrectly formed (page/header corruption detected). SQL Server cannot process this media family.`);
      const checksum = /\bCHECKSUM\b/i.test(m[2] || '') && !/\bNO_CHECKSUM\b/i.test(m[2] || '');
      if (checksum && !file.has_backup_checksums) fail(3187, 'RESTORE WITH CHECKSUM cannot be specified because the backup set does not contain checksum information.');
      this.verifications.push({ path: lc(path), checksum });
      return { kind: 'message', text: 'The backup set on file 1 is valid.' };
    }

    alterAuthorization(dbName, principal) {
      const db = this.db(dbName);
      if (!db) throw err(15151, `Cannot find the database '${dbName}', because it does not exist or you do not have permission.`);
      const l = this.login(principal);
      if (!l) throw err(15151, `Cannot find the principal '${principal}', because it does not exist or you do not have permission.`);
      if ([...db.users.values()].some(u => u.name !== 'dbo' && u.sid && l.sid && lc(u.sid) === lc(l.sid)))
        throw err(15110, 'The proposed new database owner is already a user or aliased in the database.');
      db.ownerSid = l.sid;
      return null;
    }

    // ---------- procedures ----------
    execProc(s) {
      const m = s.match(/^(?:EXEC|EXECUTE) (?:(?:\w+|\[\w+\])\.(?:\w+|\[\w+\])\.)?(\w+)(?: (.*))?$/i);
      const proc = m ? lc(m[1]) : '';
      const args = m && m[2] ? [...m[2].matchAll(new RegExp(STR, 'g'))].map(x => unq(x[1])) : [];
      if (proc === 'sp_helprolemember') {
        const db = this.db(this.currentDb);
        const roles = args.length ? [lc(args[0])] : Object.keys(DB_ROLES).filter(r => r !== 'public');
        if (args.length && DB_ROLES[roles[0]] === undefined) throw err(15409, `'${args[0]}' is not a role.`);
        const rows = [];
        for (const r of roles) for (const mname of db.roleMembers.get(r) || []) { const u = db.users.get(mname); if (u) rows.push([r, u.name, u.sid]); }
        return { kind: 'table', columns: ['DbRole', 'MemberName', 'MemberSID'], rows };
      }
      if (proc === 'sp_configure') {
        const raw = (m[2] || '').trim();
        const a = raw.match(new RegExp('^(?:N?' + STR + ')?(?: ?, ?N?(?:' + STR + '|(-?\\d+)))?$', 'i'));
        if (!a) throw err(102, "Incorrect syntax near 'sp_configure'.", 1, 15);
        const name = a[1] !== undefined ? unq(a[1]) : null;
        const value = a[2] !== undefined ? Number(unq(a[2])) : a[3] !== undefined ? Number(a[3]) : null;
        const known = Object.keys(this.config);
        const row = n => { const o = this.config[n]; return [n, o.min, o.max, o.value, o.run]; };
        const cols = ['name', 'minimum', 'maximum', 'config_value', 'run_value'];
        if (name === null) return [{ kind: 'table', columns: cols, rows: known.map(row) }, { kind: 'message', text: '(The simulator lists only the configuration options it models.)' }];
        const key = known.find(n => lc(n) === lc(name));
        if (!key) throw err(0, `The simulator models configuration options: ${known.map(n => "'" + n + "'").join(', ')}. '${name}' is not modelled.`, 0, 0);
        if (value === null) return { kind: 'table', columns: cols, rows: [row(key)] };
        const o = this.config[key];
        if (!Number.isInteger(value) || value < o.min || value > o.max) throw err(0, `The simulator accepts integer values from ${o.min} to ${o.max} for '${key}'.`, 0, 0);
        const old = o.value; o.value = value;
        return { kind: 'message', text: `Configuration option '${key}' changed from ${old} to ${value}. Run the RECONFIGURE statement to install.` };
      }
      if (proc === 'sp_change_users_login') {
        if (!args.length || lc(args[0]) !== 'report') throw err(0, "The simulator only supports sp_change_users_login 'Report'. To fix an orphaned user, use ALTER USER ... WITH LOGIN = ... (sp_change_users_login is deprecated).", 0, 0);
        const db = this.db(this.currentDb);
        const rows = [...db.users.values()].filter(u => u.name !== 'dbo' && !u.withoutLogin && !u.contained && u.type === 'S' && !this.loginBySid(u.sid)).map(u => [u.name, u.sid]);
        return { kind: 'table', columns: ['UserName', 'UserSID'], rows };
      }
      throw err(0, `The SQL Sysadmin simulator does not model the procedure '${m ? m[1] : s}'. Supported: sp_helprolemember, sp_change_users_login 'Report', sp_configure.`, 0, 0);
    }

    // ---------- catalog views ----------
    view(name) {
      const n = lc(ident(name)).replace(/\[|\]/g, '');
      const parts = n.split('.');
      let dbName = this.currentDb, viewName = n;
      if (parts.length === 3) { dbName = parts[0]; viewName = parts[1] + '.' + parts[2]; }
      if (parts.length === 3 && parts[1] === 'dbo' && (parts[2] === 'backupset' || parts[2] === 'backupmediafamily')) { dbName = parts[0]; viewName = 'dbo.' + parts[2]; }
      const db = this.db(dbName);
      if (!db) throw err(208, `Invalid object name '${name}'.`);
      const fmtDate = d => `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}.000`;
      switch (viewName) {
        case 'sys.databases':
          return { columns: ['name', 'database_id', 'owner_sid', 'state_desc', 'recovery_model_desc', 'user_access_desc', 'containment_desc', 'log_reuse_wait_desc'],
            rows: [...this.databases.values()].map(d => [d.name, d.id, d.ownerSid, d.state, d.recovery, 'MULTI_USER', d.containment, d.logReuseWait]) };
        case 'sys.configurations':
          return { columns: ['name', 'value', 'minimum', 'maximum', 'value_in_use', 'is_advanced'],
            rows: Object.entries(this.config).map(([n, o]) => [n, o.value, o.min, o.max, o.run, 0]) };
        case 'sys.server_principals': {
          const roles = ['public', ...SERVER_ROLES].map((r, i) => [r, i === 0 ? 2 : i + 2, i === 0 ? '0x02' : '0x0' + (i + 2).toString(16).toUpperCase(), 'SERVER_ROLE', 0, null]);
          const logins = [...this.logins.values()].map(l => [l.name, l.principalId, l.sid, l.type === 'U' ? 'WINDOWS_LOGIN' : 'SQL_LOGIN', l.disabled ? 1 : 0, l.defaultDb]);
          return { columns: ['name', 'principal_id', 'sid', 'type_desc', 'is_disabled', 'default_database_name'], rows: [...logins, ...roles] };
        }
        case 'sys.sql_logins':
          return { columns: ['name', 'principal_id', 'sid', 'is_disabled', 'is_policy_checked'],
            rows: [...this.logins.values()].filter(l => l.type === 'S').map(l => [l.name, l.principalId, l.sid, l.disabled ? 1 : 0, l.checkPolicy ? 1 : 0]) };
        case 'sys.database_principals': {
          const users = [...db.users.values()].map(u => [u.name, u.principalId, u.withoutLogin ? 'SQL_USER' : u.type === 'U' ? 'WINDOWS_USER' : 'SQL_USER', u.sid, u.contained ? 'DATABASE' : u.withoutLogin ? 'NONE' : u.type === 'U' ? 'WINDOWS' : 'INSTANCE']);
          // Role SIDs are not modelled by the simulator and are shown as NULL.
          const roles = Object.entries(DB_ROLES).map(([r, id]) => [r, id, 'DATABASE_ROLE', null, 'NONE']);
          return { columns: ['name', 'principal_id', 'type_desc', 'sid', 'authentication_type_desc'], rows: [...users, ...roles] };
        }
        case 'sys.database_role_members': {
          const rows = [];
          for (const [r, set] of db.roleMembers) for (const u of set) { const user = db.users.get(u); if (user) rows.push([DB_ROLES[r], user.principalId]); }
          return { columns: ['role_principal_id', 'member_principal_id'], rows };
        }
        case 'dbo.backupset':
          if (lc(db.name) !== 'msdb') throw err(208, `Invalid object name '${name}'.`);
          return { columns: ['database_name', 'type', 'backup_start_date', 'backup_finish_date', 'recovery_model', 'is_copy_only', 'media_set_id', 'first_lsn', 'last_lsn', 'checkpoint_lsn', 'differential_base_lsn', 'has_backup_checksums'],
            rows: this.backupset.map(b => [b.database_name, b.type, fmtDate(b.backup_start_date), fmtDate(b.backup_finish_date), b.recovery_model, b.is_copy_only, b.media_set_id == null ? null : b.media_set_id, MssqlServer.fmtLsn(b.first_lsn), MssqlServer.fmtLsn(b.last_lsn), MssqlServer.fmtLsn(b.checkpoint_lsn), MssqlServer.fmtLsn(b.differential_base_lsn), b.has_backup_checksums || 0]) };
        case 'dbo.backupmediafamily':
          if (lc(db.name) !== 'msdb') throw err(208, `Invalid object name '${name}'.`);
          return { columns: ['media_set_id', 'family_sequence_number', 'physical_device_name'],
            rows: this.backupset.filter(b => b.media_set_id != null).map(b => [b.media_set_id, 1, b.physical_device_name]) };
        case 'sys.certificates':
          return { columns: ['name', 'certificate_id', 'subject', 'pvt_key_encryption_type_desc', 'pvt_key_last_backup_date'],
            rows: [...this.certificates.values()].map(c => [c.name, c.certificateId, c.subject, c.pvtKeyEncryption, c.pvtKeyLastBackupDate ? fmtDate(c.pvtKeyLastBackupDate) : null]) };
        default:
          throw err(208, `Invalid object name '${name}'.`);
      }
    }

    scalar(expr) {
      const e = expr.trim();
      let m;
      if (/^DB_NAME\(\s*\)$/i.test(e)) return this.currentDb;
      if (/^SUSER_S?NAME\(\s*\)$/i.test(e)) return this.currentLogin;
      if (/^@@SERVERNAME$/i.test(e)) return this.serverName;
      if (/^@@VERSION$/i.test(e)) return 'Microsoft SQL Server — SQL Sysadmin simulator (not a real SQL Server instance)';
      if ((m = e.match(new RegExp('^IS_ROLEMEMBER\\(\\s*' + STR + '\\s*(?:,\\s*' + STR + '\\s*)?\\)$', 'i')))) {
        const db = this.db(this.currentDb), role = lc(unq(m[1]));
        if (DB_ROLES[role] === undefined) return null;
        const who = m[2] !== undefined ? lc(unq(m[2])) : null;
        if (!who) return 1;
        if (!db.users.has(who)) return null;
        return role === 'public' || db.roleMembers.get(role).has(who) ? 1 : 0;
      }
      if ((m = e.match(new RegExp('^IS_SRVROLEMEMBER\\(\\s*' + STR + '\\s*(?:,\\s*' + STR + '\\s*)?\\)$', 'i')))) {
        const role = lc(unq(m[1])); if (!SERVER_ROLES.includes(role) && role !== 'public') return null;
        const l = this.login(m[2] !== undefined ? unq(m[2]) : this.currentLogin);
        if (!l) return null;
        return role === 'public' || l.roles.has(role) ? 1 : 0;
      }
      if ((m = e.match(new RegExp('^' + STR + '$')))) return unq(m[1]);
      if (/^-?\d+$/.test(e)) return Number(e);
      throw err(0, `The simulator cannot evaluate '${e}'. Supported: DB_NAME(), SUSER_SNAME(), @@SERVERNAME, @@VERSION, IS_ROLEMEMBER(), IS_SRVROLEMEMBER(), literals.`, 0, 0);
    }

    select(s) {
      if (/\bJOIN\b|\bUNION\b|\bGROUP BY\b|\(\s*SELECT\b/i.test(s))
        throw err(0, 'The simulator queries one catalog view at a time (no joins, unions, grouping or subqueries). Compare results from two queries instead.', 0, 0);
      const m = s.match(/^SELECT (?:TOP \(?(\d+)\)? )?(.+?)(?: FROM (\S+)(?: (?:AS )?(?!WHERE\b|ORDER\b)(\w+))?)?(?: WHERE (.+?))?(?: ORDER BY (.+?))?$/i);
      if (!m) throw err(102, "Incorrect syntax near 'SELECT'.", 1, 15);
      const [, top, colsRaw, from, alias, where, order] = m;
      if (from && /^COUNT\(\s*\*\s*\)(?:\s+AS\s+(\[[^\]]+\]|\w+))?$/i.test(colsRaw.trim()) && !where) {
        const t = ident(from).replace(/^dbo\./i, '');
        const db = this.db(this.currentDb);
        const key = Object.keys(db.rows).find(k => lc(k) === lc(t));
        if (key !== undefined) { const a = colsRaw.match(/AS\s+(\[[^\]]+\]|\w+)/i); return { kind: 'table', columns: [a ? ident(a[1]) : '(No column name)'], rows: [[db.rows[key]]] }; }
      }
      const colExprs = splitTop(colsRaw);
      if (!from) {
        const cols = colExprs.map(c => { const a = c.match(/^(.+?)\s+AS\s+(\[[^\]]+\]|\w+)$/i); return a ? { expr: a[1], name: ident(a[2]) } : { expr: c, name: '' }; });
        return { kind: 'table', columns: cols.map(c => c.name || '(No column name)'), rows: [cols.map(c => this.scalar(c.expr))] };
      }
      const v = this.view(from);
      const colIndex = name => {
        const dot = name.indexOf('.');
        const bare = lc(ident(alias && dot > 0 && lc(name.slice(0, dot)) === lc(alias) ? name.slice(dot + 1) : name));
        const i = v.columns.indexOf(bare);
        if (i < 0) throw err(207, `Invalid column name '${ident(name)}'.`);
        return i;
      };
      let rows = v.rows.slice();
      if (where) {
        for (const cond of where.split(/\s+AND\s+/i)) {
          let c;
          if ((c = cond.match(/^(\S+)\s+IS\s+(NOT\s+)?NULL$/i))) { const i = colIndex(c[1]); rows = rows.filter(r => (r[i] === null) !== !!c[2]); continue; }
          if ((c = cond.match(new RegExp('^(\\S+)\\s*(=|<>|!=)\\s*(?:' + STR + '|(-?\\d+)|(0x[0-9A-Fa-f]+))$', 'i')))) {
            const i = colIndex(c[1]);
            const val = c[3] !== undefined ? unq(c[3]) : c[4] !== undefined ? Number(c[4]) : c[5].toUpperCase();
            const eq = r => r[i] !== null && lc(String(r[i])) === lc(String(val));
            rows = rows.filter(r => (c[2] === '=' ? eq(r) : !eq(r) && r[i] !== null));
            continue;
          }
          if ((c = cond.match(new RegExp('^(\\S+)\\s+(NOT\\s+)?LIKE\\s+' + STR + '$', 'i')))) {
            const i = colIndex(c[1]);
            const re = new RegExp('^' + unq(c[3]).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$', 'i');
            rows = rows.filter(r => r[i] !== null && re.test(String(r[i])) !== !!c[2]);
            continue;
          }
          throw err(0, `The simulator supports WHERE conditions of the form column = 'value', column <> 'value', column LIKE 'pattern' and column IS [NOT] NULL, joined with AND. Cannot evaluate: ${cond}`, 0, 0);
        }
      }
      if (order) {
        const keys = order.split(',').map(k => { const p = k.trim().split(/\s+/); return { i: colIndex(p[0]), desc: /^DESC$/i.test(p[1] || '') }; });
        rows.sort((a, b) => { for (const k of keys) { const x = a[k.i], y = b[k.i]; if (x === y) continue; const r = x === null ? -1 : y === null ? 1 : (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))); if (r) return k.desc ? -r : r; } return 0; });
      }
      if (top) rows = rows.slice(0, Number(top));
      if (colExprs.length === 1 && colExprs[0] === '*') return { kind: 'table', columns: v.columns.slice(), rows };
      const picks = colExprs.map(c => {
        const a = c.match(/^(.+?)\s+AS\s+(\[[^\]]+\]|\w+)$/i); const expr = a ? a[1] : c;
        // SUSER_SNAME(sid_column): the login name for a SID, NULL when no login has it.
        const fn = expr.match(/^SUSER_SNAME\(\s*([\w.\[\]]+)\s*\)$/i);
        if (fn) { const i = colIndex(fn[1]); return { i, name: a ? ident(a[2]) : '(No column name)', map: sid => { const l = sid == null ? null : this.loginBySid(sid); return l ? l.name : null; } }; }
        return { i: colIndex(expr), name: a ? ident(a[2]) : v.columns[colIndex(expr)] };
      });
      return { kind: 'table', columns: picks.map(p => p.name), rows: rows.map(r => picks.map(p => p.map ? p.map(r[p.i]) : r[p.i])) };
    }

    // ---------- state inspection for mission checks ----------
    isUserMapped(dbName, userName, loginName) {
      const db = this.db(dbName), u = db && db.users.get(lc(userName)), l = this.login(loginName);
      return !!(u && l && u.sid === l.sid);
    }
    isDbRoleMember(dbName, role, userName) {
      const db = this.db(dbName);
      return !!(db && db.roleMembers.get(lc(role)) && db.roleMembers.get(lc(role)).has(lc(userName)));
    }
  }

  // Windows password policy complexity (used when CHECK_POLICY is ON): at least
  // eight characters, three of four character classes, and not containing the login name.
  function complexEnough(pw, name) {
    if (pw.length < 8) return false;
    if (name && name.length > 2 && pw.toLowerCase().includes(name.toLowerCase())) return false;
    const classes = [/[A-Z]/, /[a-z]/, /\d/, /[^A-Za-z0-9]/].filter(r => r.test(pw)).length;
    return classes >= 3;
  }

  // Split a select list on top-level commas.
  function splitTop(s) {
    const out = []; let depth = 0, inStr = false, buf = '';
    for (const ch of s) {
      if (ch === "'") inStr = !inStr;
      if (!inStr && ch === '(') depth++;
      if (!inStr && ch === ')') depth--;
      if (!inStr && depth === 0 && ch === ',') { out.push(buf.trim()); buf = ''; continue; }
      buf += ch;
    }
    if (buf.trim()) out.push(buf.trim());
    return out;
  }

  // sqlcmd-style text rendering of run() output (used by tests and as a fallback).
  function formatText(items) {
    return items.map(it => {
      if (it.kind === 'error') return it.num ? `Msg ${it.num}, Level ${it.level}, State ${it.state}, Line ${it.line}\n${it.text}` : it.text;
      if (it.kind === 'message') return it.text;
      const rows = it.rows.map(r => r.map(v => v === null ? 'NULL' : String(v)));
      return [it.columns.join('  '), ...rows.map(r => r.join('  ')), `\n(${it.rows.length} row${it.rows.length === 1 ? '' : 's'} affected)`].join('\n');
    }).join('\n');
  }

  // ---------- outcome checks for SQL Server missions ----------
  const CHECKS = {
    login_exists(sv, c) {
      const l = sv.login(c.name);
      if (!l) return { ok: false, reason: `No login named ${c.name} exists yet.` };
      if (c.loginType && l.type !== c.loginType) return { ok: false, reason: `${c.name} should be a ${c.loginType === 'S' ? 'SQL Server authentication' : 'Windows'} login.` };
      if (c.policy && !l.checkPolicy) return { ok: false, reason: `${c.name} was created with CHECK_POLICY = OFF; keep the password policy enforced.` };
      if (c.defaultDb && lc(l.defaultDb) !== lc(c.defaultDb)) return { ok: false, reason: `${c.name} has default database '${l.defaultDb}', expected '${c.defaultDb}'.` };
      return { ok: true };
    },
    login_disabled(sv, c) {
      const l = sv.login(c.name);
      if (!l) return { ok: !c.expect, reason: `Login ${c.name} does not exist.` };
      return l.disabled === c.expect ? { ok: true } : { ok: false, reason: `${c.name} is ${l.disabled ? 'disabled' : 'enabled'}.` };
    },
    server_role(sv, c) {
      const l = sv.login(c.login);
      const has = !!(l && l.roles.has(lc(c.role)));
      return has === c.expect ? { ok: true } : { ok: false, reason: `${c.login} ${has ? 'is' : 'is not'} a member of ${c.role}.` };
    },
    user_mapped(sv, c) {
      return sv.isUserMapped(c.db, c.user, c.login) ? { ok: true } : { ok: false, reason: `User ${c.user} in ${c.db} is not mapped to login ${c.login} (their SIDs differ or one is missing).` };
    },
    db_role(sv, c) {
      const has = sv.isDbRoleMember(c.db, c.role, c.user);
      return has === c.expect ? { ok: true } : { ok: false, reason: `${c.user} ${has ? 'is' : 'is not'} a member of ${c.role} in ${c.db}.` };
    },
    no_orphans(sv, c) {
      const db = sv.db(c.db);
      const orphans = [...db.users.values()].filter(u => u.name !== 'dbo' && !u.withoutLogin && !u.contained && !sv.loginBySid(u.sid)).map(u => u.name);
      return orphans.length ? { ok: false, reason: `Orphaned users remain in ${c.db}: ${orphans.join(', ')}.` } : { ok: true };
    },
    db_role_members(sv, c) {
      const db = sv.db(c.db);
      const members = [...(db && db.roleMembers.get(lc(c.role))) || []].map(u => db.users.get(u)).filter(Boolean).map(u => u.name).sort();
      const want = c.equals.slice().sort();
      return JSON.stringify(members.map(lc)) === JSON.stringify(want.map(lc)) ? { ok: true } : { ok: false, reason: `${c.role} in ${c.db} has ${members.length ? members.join(', ') : 'no members'}${want.length ? `; expected ${want.join(', ')}` : '; expected no members'}.` };
    },
    user_absent(sv, c) {
      const db = sv.db(c.db);
      return db && db.users.has(lc(c.user)) ? { ok: false, reason: `User ${c.user} still exists in ${c.db}.` } : { ok: true };
    },
    config_in_use(sv, c) {
      const o = sv.config[c.name];
      return o && o.run === c.equals ? { ok: true } : { ok: false, reason: o && o.value === c.equals ? `'${c.name}' is set to ${c.equals} but not in use yet: run RECONFIGURE.` : `'${c.name}' is ${o ? o.run : 'unknown'} in use.` };
    },
    containment(sv, c) {
      const db = sv.db(c.db);
      return db && db.containment === c.equals ? { ok: true } : { ok: false, reason: `${c.db} containment is ${db ? db.containment : 'unknown'}.` };
    },
    contained_user(sv, c) {
      const db = sv.db(c.db), u = db && db.users.get(lc(c.user));
      if (!u) return { ok: false, reason: `There is no user ${c.user} in ${c.db}.` };
      return u.contained ? { ok: true } : { ok: false, reason: `${c.user} is mapped to a server login; it should authenticate at the database (WITH PASSWORD).` };
    },
    no_login(sv, c) {
      return sv.login(c.name) ? { ok: false, reason: `A server login named ${c.name} exists; a contained user needs no login.` } : { ok: true };
    },
    db_owner(sv, c) {
      const db = sv.db(c.db), l = sv.login(c.login);
      if (!db) return { ok: false, reason: `${c.db} does not exist.` };
      const owner = sv.loginBySid(db.ownerSid);
      return l && lc(db.ownerSid) === lc(l.sid) ? { ok: true } : { ok: false, reason: `${c.db} is owned by ${owner ? owner.name : 'an unknown login (' + db.ownerSid + ')'}.` };
    },
    backup_exists(sv, c) {
      const after = c.after ? Date.parse(c.after) : -Infinity;
      const hit = sv.backupset.some(b => lc(b.database_name) === lc(c.db) && b.type === c.backupType && b.backup_start_date.getTime() >= after &&
        (c.copyOnly == null || !!b.is_copy_only === c.copyOnly) && (!c.checksum || b.has_backup_checksums));
      return hit ? { ok: true } : { ok: false, reason: c.failReason || `No matching ${c.backupType === 'L' ? 'log' : c.backupType === 'I' ? 'differential' : 'full'} backup of ${c.db}${c.copyOnly ? ' (COPY_ONLY)' : ''}${c.checksum ? ' with CHECKSUM' : ''} was taken.` };
    },
    no_backup(sv, c) {
      const after = c.after ? Date.parse(c.after) : -Infinity;
      const hit = sv.backupset.some(b => lc(b.database_name) === lc(c.db) && b.type === c.backupType && b.backup_start_date.getTime() >= after && (c.copyOnly == null || !!b.is_copy_only === c.copyOnly));
      return hit ? { ok: false, reason: c.failReason } : { ok: true };
    },
    verified(sv, c) {
      const hit = sv.verifications.some(v => (!c.pathIncludes || v.path.includes(lc(c.pathIncludes))) && (!c.checksum || v.checksum));
      return hit ? { ok: true } : { ok: false, reason: c.failReason || 'The backup has not been verified with RESTORE VERIFYONLY yet.' };
    },
    log_reuse(sv, c) {
      const db = sv.db(c.db);
      return db && db.logReuseWait === c.equals ? { ok: true } : { ok: false, reason: db ? `${c.db} log_reuse_wait_desc is ${db.logReuseWait}.` : `${c.db} does not exist.` };
    },
    db_state(sv, c) {
      const db = sv.db(c.db);
      return db && db.state === c.equals ? { ok: true } : { ok: false, reason: db ? `${c.db} is ${db.state}.` : `${c.db} does not exist.` };
    },
    tail_log_taken(sv, c) {
      // The newest backup of the database is a log backup that reaches the current end of its log.
      const db = sv.db(c.db);
      const sets = sv.backupset.filter(b => lc(b.database_name) === lc(c.db));
      const last = sets[sets.length - 1];
      if (!db || !last || last.type !== 'L') return { ok: false, reason: `The newest backup of ${c.db} is not a log backup.` };
      if (last.last_lsn !== db.lsn) return { ok: false, reason: `Changes were made to ${c.db} after its newest log backup.` };
      return { ok: true };
    },
    row_count(sv, c) {
      const db = sv.db(c.db);
      const n = db && db.rows[c.table];
      return n === c.equals ? { ok: true } : { ok: false, reason: db ? `${c.table} in ${c.db} has ${n == null ? 'no' : n} rows; the latest backed-up state has ${c.equals}.` : `${c.db} does not exist.` };
    },
    recovery_model(sv, c) {
      const db = sv.db(c.db);
      if (!db) return { ok: false, reason: `${c.db} does not exist.` };
      return db.recovery === c.equals ? { ok: true } : { ok: false, reason: `${c.db} uses the ${db.recovery} recovery model.` };
    },
    log_backup_chain(sv, c) {
      // A successful log backup taken after a full backup that was itself taken in FULL/BULK_LOGGED recovery.
      const sets = sv.backupset.filter(b => lc(b.database_name) === lc(c.db));
      const fullIdx = sets.findIndex(b => b.type === 'D' && !b.is_copy_only && b.recovery_model !== 'SIMPLE');
      if (fullIdx < 0) return { ok: false, reason: `No full backup of ${c.db} has been taken under the FULL recovery model yet.` };
      if (!sets.slice(fullIdx + 1).some(b => b.type === 'L')) return { ok: false, reason: `No transaction log backup of ${c.db} has succeeded after that full backup.` };
      return { ok: true };
    },
    cert_exists(sv, c) {
      const cert = sv.certificates.get(lc(c.name));
      return cert ? { ok: true } : { ok: false, reason: `Certificate ${c.name} has not been loaded into SQL Server yet.` };
    },
    cert_backed_up(sv, c) {
      const cert = sv.certificates.get(lc(c.name));
      if (!cert) return { ok: false, reason: `Certificate ${c.name} does not exist.` };
      return cert.pvtKeyLastBackupDate ? { ok: true } : { ok: false, reason: `Certificate ${c.name} has no private key backup recorded yet.` };
    }
  };

  function runMssqlChecks(server, checks) {
    const results = checks.map(c => {
      const fn = CHECKS[c.type];
      let r;
      try { r = fn ? fn(server, c) : { ok: false, reason: 'Unknown check ' + c.type }; } catch (e) { r = { ok: false, reason: e.message }; }
      return { ok: r.ok, label: c.label || c.type, reason: r.reason || '' };
    });
    return { ok: results.every(r => r.ok), results };
  }

  const api = { MssqlServer, SqlError, complexEnough, formatText, runMssqlChecks, CHECKS, SUPPORTED_HELP, DB_ROLES, SERVER_ROLES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.MssqlSim = api;
})(typeof window !== 'undefined' ? window : globalThis);
