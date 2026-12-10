// SQL Sysadmin — contextual Mistake Coach and Tab completion helpers.
// Shared by the browser workspace and Node unit tests.
(function (global) {
  'use strict';

  const tip = (category, title, reason, next, action) =>
    action ? { category, title, reason, next, action } : { category, title, reason, next };

  function diagnoseSqlError(engine, rawOutput) {
    const msg = String(rawOutput || '').trim();
    const low = msg.toLowerCase();

    if (engine === 'mssql') {
      const m = /\bmsg\s+(\d+)\b/i.exec(msg);
      const num = m ? Number(m[1]) : null;
      if (num === 9002 || /log_backup/.test(low)) {
        return tip('capacity', 'Transaction log full (Msg 9002)',
          'Under FULL recovery, SQL Server cannot truncate inactive log space until a log backup runs—often because the backup job failed or its target became unreachable.',
          "Inspect sys.databases (log_reuse_wait_desc) and DBCC SQLPERF(LOGSPACE), then run BACKUP LOG <db> TO DISK = '...' to a reachable folder.");
      }
      if (num === 4208) {
        return tip('recovery', 'BACKUP LOG blocked in SIMPLE recovery (Msg 4208)',
          'SIMPLE recovery truncates the transaction log automatically at checkpoints, so there is no log chain to back up.',
          "Switch with ALTER DATABASE <db> SET RECOVERY FULL, take a full backup first to start the log chain, then run BACKUP LOG.");
      }
      if (num === 4214) {
        return tip('recovery', 'No base backup for log chain (Msg 4214)',
          'Switching to FULL does not start a log chain by itself; SQL Server needs a full backup taken in FULL recovery first.',
          "Run BACKUP DATABASE <db> TO DISK = '...' first, then re-run BACKUP LOG.");
      }
      if (num === 4305 || num === 4326) {
        return tip('recovery', 'Log backup out of LSN sequence (Msg ' + num + ')',
          num === 4305
            ? 'This log backup begins at a newer LSN than the database currently has—an earlier log backup has not been restored yet.'
            : 'This log backup ends too early and is already included in what has been restored.',
          'Query msdb.dbo.backupset ORDER BY backup_finish_date (and first_lsn/last_lsn), then restore each log in order WITH NORECOVERY, and only the last WITH RECOVERY.');
      }
      if (num === 4335) {
        return tip('recovery', 'Point-in-time target beyond log end (Msg 4335)',
          'The requested STOPAT time falls after the log records in this backup, or a subsequent log backup is needed.',
          'Check backup_finish_date in msdb.dbo.backupset or apply the next log backup WITH STOPAT.');
      }
      if (num === 3159) {
        return tip('recovery', 'Unbacked-up tail of log (Msg 3159)',
          'SQL Server stopped RESTORE DATABASE to protect committed transactions written since the last log backup.',
          'Switch to master and back up the tail with BACKUP LOG <db> TO DISK = ... WITH NORECOVERY (or use WITH REPLACE only if overwriting intentionally).');
      }
      if (num === 3136) {
        return tip('recovery', 'Differential base mismatch (Msg 3136)',
          'A differential backup applies only to the exact most recent non-COPY_ONLY full backup it was taken against.',
          'Check msdb.dbo.backupset for the matching full backup (is_copy_only = 0), restore it WITH NORECOVERY, then apply this differential.');
      }
      if (num === 3101 || num === 3102) {
        return tip('context', 'Database in use by this session (Msg ' + num + ')',
          'SQL Server cannot restore or take an exclusive tail-log backup while your current session context is inside that database.',
          'Run USE master; first, then repeat your BACKUP LOG ... WITH NORECOVERY or RESTORE statement.');
      }
      if (num === 927 || num === 3117) {
        return tip('state', 'Database is in RESTORING state (Msg ' + num + ')',
          'A database restored WITH NORECOVERY stays offline waiting for further backups until recovery finishes.',
          'If more diffs/logs remain, apply them in order; otherwise run RESTORE DATABASE <db> WITH RECOVERY; to bring it online.');
      }
      if (num === 33233 || num === 12824) {
        return tip('config', 'Containment prerequisite missing (Msg ' + num + ')',
          'Contained users WITH PASSWORD require both instance-level authentication enabled (with RECONFIGURE) and CONTAINMENT = PARTIAL on the database.',
          "Run EXEC sp_configure 'contained database authentication', 1; RECONFIGURE; then ALTER DATABASE <db> SET CONTAINMENT = PARTIAL.");
      }
      if (num === 15118) {
        return tip('security', 'Password complexity failed (Msg 15118)',
          'Windows password policy requires at least 8 characters, three character classes (upper, lower, digit, symbol), and must not include the login name.',
          'Choose a stronger password meeting all three requirements and retry CREATE LOGIN.');
      }
      if (num === 15174 || num === 15110) {
        return tip('security', 'Principal owns databases or objects (Msg ' + num + ')',
          'SQL Server blocks dropping a login or user while it still owns one or more databases (tracked via owner_sid in sys.databases).',
          'Find owned databases in sys.databases (WHERE owner_sid = ...) and run ALTER AUTHORIZATION ON DATABASE::<name> TO sa; before dropping the login.');
      }
      if (num === 15151 || num === 15007 || num === 15023 || num === 15063) {
        return tip('security', 'Principal lookup or SID conflict (Msg ' + num + ')',
          'Either the login/user name does not exist in the current context, or the login is already mapped under another user name (or bracketed domain name is needed).',
          'Check USE <db>;, query sys.server_principals and sys.database_principals, and wrap Windows accounts like [CORP\\name] in brackets.');
      }
      if (num === 3201) {
        return tip('storage', 'Backup file or path unreachable (Msg 3201)',
          'SQL Server could not open the target disk or network share (for example a retired NAS or missing local path).',
          "Check backupmediafamily in msdb for existing paths and write to an accessible local path such as 'D:\\MSSQL\\Backup\\...'.");
      }
      if (num === 207 || num === 208) {
        return tip('syntax', 'Unknown view or column (Msg ' + num + ')',
          'The catalog view or column name is misspelled, missing its schema (such as sys.databases or msdb.dbo.backupset), or queried from the wrong database.',
          'Type HELP to view the exact catalog view names supported, or run SELECT * FROM <view> first to inspect column names.');
      }
      if (num === 102) {
        return tip('syntax', 'T-SQL syntax error (Msg 102)',
          'The parser rejected a keyword, quote, or clause near the reported token.',
          'Type HELP to compare with supported T-SQL forms and ensure identifiers like [CORP\\user] and paths use matching quotes.');
      }
      if (/does not support this statement/.test(low)) {
        return tip('scope', 'Outside simulated T-SQL subset',
          'SQLPROD01 models administrative state (logins, users, roles, containment, recovery models, backups, restores, and catalog views) rather than full user-table DML or joins.',
          'Type HELP to see supported statements and run separate single-view queries instead of JOINs or subqueries.');
      }
      return tip('unknown', 'T-SQL command failed',
        'SQL Server rejected the statement. Read the Msg number and text carefully before changing state.',
        'Check USE <database>, query sys.databases / sys.server_principals to inspect current state, or type HELP.');
    }

    // PostgreSQL & psql errors
    if (/current transaction is aborted/.test(low)) {
      return tip('transaction', 'Transaction is in aborted state',
        'An earlier error inside an open BEGIN block put this session’s transaction into an aborted state; PostgreSQL ignores every subsequent statement until the transaction ends.',
        'Run ROLLBACK; to exit the aborted transaction cleanly, then retry your corrected query.',
        { label: 'Run ROLLBACK;', sql: 'ROLLBACK;' });
    }
    if (/meta-command is not available/.test(low)) {
      return tip('scope', 'Unsupported psql meta-command',
        'This simulator translates a focused subset of psql backslash commands into catalog queries and refuses unmodelled client commands.',
        'Type \\? to list supported meta-commands (such as \\dt, \\d <table>, \\di, \\du, \\dp) or query pg_catalog directly.');
    }
    if (/must appear in the group by clause|used in an aggregate function/.test(low)) {
      return tip('query', 'Column missing from GROUP BY',
        'Every expression in SELECT (and HAVING/ORDER BY) must either be wrapped in an aggregate function (like sum(), count(), max()) or listed in GROUP BY.',
        'Add the non-aggregated column to GROUP BY (for example GROUP BY c.id, c.name) or aggregate it.');
    }
    if (/aggregate functions are not allowed in where/.test(low)) {
      return tip('query', 'Aggregate inside WHERE clause',
        'WHERE filters individual rows before GROUP BY runs, so aggregate functions like sum() or count() cannot appear in WHERE.',
        'Move row filters into WHERE and grouped total conditions (like HAVING sum(amount) >= 200) into HAVING after GROUP BY.');
    }
    if (/permission denied for sequence/.test(low)) {
      return tip('security', 'Missing USAGE privilege on sequence',
        'Table INSERT privileges alone do not let nextval() draw new IDs for a serial or identity column.',
        "Find the sequence with SELECT pg_get_serial_sequence('<table>', 'id'); then run GRANT USAGE ON SEQUENCE <seq> TO <role>;.");
    }
    if (/permission denied/.test(low)) {
      return tip('security', 'Permission denied',
        'The current role (for example after SET ROLE) lacks the required privilege on this table, schema, function, or row.',
        'Inspect grants with \\dp or check current_user, and run RESET ROLE; when you are ready to administer as postgres again.');
    }
    if (/violates foreign key constraint/.test(low)) {
      return tip('integrity', 'Foreign key constraint violation',
        'Either a child row points to a parent ID that does not exist, or a parent DELETE was blocked because child rows still reference it.',
        'Inspect missing parents with NOT EXISTS or check child constraints with \\d <table> (and consider ON DELETE CASCADE where intended).');
    }
    if (/violates unique constraint|duplicate key value/.test(low)) {
      return tip('integrity', 'Duplicate key / uniqueness violation',
        'The table already holds that primary/unique key—either due to duplicate rows or a serial sequence lagging behind max(id).',
        'Check existing duplicates with GROUP BY ... HAVING count(*) > 1, compare max(id) with the sequence, or use ON CONFLICT DO UPDATE for upserts.');
    }
    if (/violates not-null constraint|contains null values/.test(low)) {
      return tip('integrity', 'NULL values block NOT NULL constraint',
        'Adding SET NOT NULL validates existing rows and rejects the change if any row still contains NULL.',
        'Find affected rows with WHERE col IS NULL, backfill them with UPDATE first, then add SET DEFAULT and SET NOT NULL.');
    }
    if (/violates check constraint|check constraint.*violated by some row/.test(low)) {
      return tip('integrity', 'Row violates CHECK constraint',
        'One or more rows already in the table (or being inserted) fail the CHECK condition.',
        'Query the table to find non-conforming rows first, repair them (or use NOT VALID before fixing and VALIDATE CONSTRAINT after).');
    }
    if (/cannot be dropped because some objects depend on it|cannot drop role/.test(low)) {
      return tip('security', 'Role owns objects or holds privileges',
        'PostgreSQL refuses to drop a role that still owns tables, functions, or schema grants.',
        'Disable login immediately with ALTER ROLE <name> NOLOGIN NOSUPERUSER;, then REASSIGN OWNED / DROP OWNED if decommissioning completely.');
    }
    if (/relation "([^"]+)" does not exist/.test(low)) {
      return tip('target', 'Table or relation not found',
        'No table, view, or sequence with that name exists in the current search_path (usually public).',
        'Run \\dt to list tables (and \\dn for schemas), and check spelling.');
    }
    if (/column "([^"]+)" does not exist/.test(low)) {
      return tip('target', 'Column not found (or wrong quotes)',
        'That column does not exist on the referenced table—or double quotes were used around a string literal instead of single quotes.',
        "Run \\d <table> to inspect column names, and wrap text strings in 'single quotes', not \"double quotes\".");
    }
    if (/role "([^"]+)" does not exist/.test(low)) {
      return tip('target', 'Role does not exist',
        'PostgreSQL could not find that role name.',
        'Run \\du to inspect existing roles and exact spelling.');
    }
    if (/operator does not exist|cannot cast type|invalid input syntax/.test(low)) {
      return tip('types', 'Type mismatch or invalid cast',
        'PostgreSQL does not implicitly compare or convert those column/literal types.',
        'Inspect column types with \\d <table> and add an explicit cast such as ::int, ::numeric, or USING ... AT TIME ZONE ...');
    }
    if (/syntax error at or near/.test(low)) {
      return tip('syntax', 'SQL syntax error',
        'PostgreSQL could not parse the statement at the reported keyword or symbol.',
        'Check clause order (SELECT → FROM → JOIN → WHERE → GROUP BY → HAVING → ORDER BY → LIMIT), unmatched quotes, and trailing semicolons.');
    }

    return tip('unknown', 'SQL statement failed',
      'PostgreSQL rejected the statement. Read the exact error line and inspect the schema before retrying.',
      'Use \\dt, \\d <table>, \\dp, or \\du to inspect the current database state.');
  }

  const PG_KEYWORDS = [
    'SELECT', 'FROM', 'WHERE', 'ORDER BY', 'GROUP BY', 'HAVING', 'LIMIT', 'OFFSET',
    'JOIN', 'LEFT JOIN', 'INNER JOIN', 'ON', 'USING', 'AS', 'DISTINCT', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END',
    'INSERT INTO', 'VALUES', 'ON CONFLICT', 'DO UPDATE SET', 'DO NOTHING', 'EXCLUDED',
    'UPDATE', 'SET', 'DELETE FROM', 'RETURNING',
    'CREATE TABLE', 'CREATE INDEX', 'CREATE UNIQUE INDEX', 'CREATE ROLE', 'CREATE POLICY', 'CREATE FUNCTION',
    'CREATE MATERIALIZED VIEW', 'REFRESH MATERIALIZED VIEW CONCURRENTLY',
    'ALTER TABLE', 'ALTER COLUMN', 'ADD CONSTRAINT', 'DROP CONSTRAINT', 'ALTER ROLE', 'ALTER DEFAULT PRIVILEGES IN SCHEMA public',
    'GRANT', 'REVOKE', 'DROP TABLE', 'DROP INDEX', 'DROP FUNCTION', 'DROP ROLE',
    'EXPLAIN', 'ANALYZE', 'BEGIN;', 'COMMIT;', 'ROLLBACK;', 'SET ROLE', 'RESET ROLE;',
    'IS NULL', 'IS NOT NULL', 'IS DISTINCT FROM', 'COALESCE', 'NULLIF', 'EXISTS', 'NOT EXISTS',
    'UNION', 'INTERSECT', 'EXCEPT', 'WITH', 'WITH RECURSIVE', 'OVER', 'PARTITION BY', 'ROW_NUMBER()'
  ];

  const MS_KEYWORDS = [
    'USE', 'SELECT', 'FROM', 'WHERE', 'ORDER BY', 'TOP', 'COUNT(*)', 'AS', 'IS NULL', 'IS NOT NULL', 'LIKE',
    'CREATE LOGIN', 'ALTER LOGIN', 'DROP LOGIN', 'ENABLE', 'DISABLE', 'WITH PASSWORD =', 'CHECK_POLICY = ON',
    'CREATE USER', 'FOR LOGIN', 'WITHOUT LOGIN', 'ALTER USER', 'WITH LOGIN =', 'DROP USER',
    'ALTER ROLE', 'ALTER SERVER ROLE', 'ADD MEMBER', 'DROP MEMBER',
    'ALTER DATABASE', 'SET RECOVERY', 'FULL', 'SIMPLE', 'BULK_LOGGED', 'SET CONTAINMENT = PARTIAL',
    'ALTER AUTHORIZATION ON DATABASE::',
    'BACKUP DATABASE', 'BACKUP LOG', 'TO DISK =', 'WITH DIFFERENTIAL', 'WITH NORECOVERY', 'WITH RECOVERY', 'WITH COPY_ONLY, CHECKSUM',
    'RESTORE DATABASE', 'RESTORE LOG', 'RESTORE VERIFYONLY', 'FROM DISK =', 'WITH STOPAT =', 'WITH REPLACE',
    'DBCC SQLPERF(LOGSPACE)', 'EXEC sp_configure', 'RECONFIGURE', 'EXEC sp_helprolemember', "EXEC sp_change_users_login 'Report'",
    'sys.databases', 'sys.server_principals', 'sys.sql_logins', 'sys.database_principals',
    'sys.database_role_members', 'sys.configurations', 'msdb.dbo.backupset', 'msdb.dbo.backupmediafamily',
    'DB_NAME()', 'SUSER_SNAME()', 'IS_ROLEMEMBER', 'IS_SRVROLEMEMBER', 'HELP'
  ];

  function completeSqlInput(text, cursor, ctx = {}) {
    const src = String(text || '');
    const pos = Math.max(0, Math.min(src.length, Number.isFinite(cursor) ? cursor : src.length));
    const before = src.slice(0, pos);
    const after = src.slice(pos);
    const m = /([\\A-Za-z_][A-Za-z0-9_.$\\]*)$/.exec(before);
    if (!m) return { changed: false, text: src, cursor: pos, candidates: [] };

    const token = m[1];
    const start = pos - token.length;
    const isMs = ctx.engine === 'mssql';
    const pool = [];
    const seen = new Set();
    const add = list => {
      for (const item of list || []) {
        const key = String(item).toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        pool.push(String(item));
      }
    };

    if (!isMs && token.startsWith('\\')) {
      add(['\\dt', '\\d', '\\di', '\\dn', '\\du', '\\dp', '\\l', '\\conninfo', '\\?']);
    } else {
      const prefixBefore = before.slice(0, start);
      const wantsTable = /\b(?:from|join|into|update|table|truncate)\s+$/i.test(prefixBefore);
      if (wantsTable) {
        add(ctx.tables);
        add(isMs ? MS_KEYWORDS : PG_KEYWORDS);
      } else {
        add(ctx.tables);
        add(ctx.columns);
        add(ctx.roles);
        add(ctx.dbs);
        add(ctx.logins);
        add(isMs ? MS_KEYWORDS : PG_KEYWORDS);
      }
    }

    const tLow = token.toLowerCase();
    const matches = pool.filter(c => c.toLowerCase().startsWith(tLow) && c.toLowerCase() !== tLow);
    if (!matches.length) return { changed: false, text: src, cursor: pos, candidates: [] };

    let replacement = token;
    if (matches.length === 1) {
      const only = matches[0];
      const needsSpace = !/[;(]$/.test(only) && !/^\s/.test(after);
      replacement = only + (needsSpace ? ' ' : '');
    } else {
      // Longest common prefix among matches (preserving casing from first match)
      let lcp = matches[0];
      for (let i = 1; i < matches.length; i++) {
        let k = 0;
        while (k < lcp.length && k < matches[i].length && lcp[k].toLowerCase() === matches[i][k].toLowerCase()) k++;
        lcp = lcp.slice(0, k);
      }
      if (lcp.length > token.length) replacement = lcp;
    }

    if (replacement === token) {
      return { changed: false, text: src, cursor: pos, candidates: matches.slice(0, 10) };
    }
    const nextText = before.slice(0, start) + replacement + after;
    const nextCursor = start + replacement.length;
    return { changed: true, text: nextText, cursor: nextCursor, candidates: matches.length > 1 ? matches.slice(0, 10) : [] };
  }

  function summarizePlan(rawPlan) {
    let root = rawPlan;
    if (typeof root === 'string') {
      try { root = JSON.parse(root); } catch (_) { return null; }
    }
    if (Array.isArray(root)) root = root[0];
    if (!root || typeof root !== 'object') return null;
    const topPlan = root.Plan || (root['Node Type'] ? root : null);
    if (!topPlan) return null;

    const nodes = [];
    const warnings = [];
    const walk = (node, depth) => {
      if (!node || typeof node !== 'object') return;
      const type = String(node['Node Type'] || 'Step');
      const rel = node['Relation Name'] || node['Alias'] || '';
      const idx = node['Index Name'] || '';
      const filter = node['Filter'] || node['Index Cond'] || node['Recheck Cond'] || node['Hash Cond'] || node['Join Filter'] || '';
      const startupCost = Number(node['Startup Cost']);
      const totalCost = Number(node['Total Cost']);
      const planRows = Number(node['Plan Rows']);
      const kind = /seq scan/i.test(type) ? 'seq'
        : /index only scan|index scan|bitmap index scan|bitmap heap scan/i.test(type) ? 'index'
        : /sort/i.test(type) ? 'sort'
        : /join|nested loop|hash|merge/i.test(type) ? 'join'
        : 'other';

      nodes.push({
        depth,
        type,
        kind,
        relation: rel,
        indexName: idx,
        filter,
        startupCost: Number.isFinite(startupCost) ? startupCost : null,
        totalCost: Number.isFinite(totalCost) ? totalCost : null,
        planRows: Number.isFinite(planRows) ? planRows : null
      });

      if (kind === 'seq' && node['Filter']) {
        warnings.push(`Sequential scan on ${rel || 'table'} filters rows in place (${node['Filter']}) — check if a selective index would avoid reading the whole table.`);
      } else if (kind === 'sort' && Array.isArray(node['Sort Key']) && node['Sort Key'].length) {
        warnings.push(`Explicit Sort on (${node['Sort Key'].join(', ')}) — a matching index column order can eliminate extra sorting.`);
      }

      if (Array.isArray(node.Plans)) {
        for (const child of node.Plans) walk(child, depth + 1);
      }
    };

    walk(topPlan, 0);
    const totalCost = Number(topPlan['Total Cost']);
    const execMs = Number(root['Execution Time']);
    return {
      nodes,
      warnings: [...new Set(warnings)],
      totalCost: Number.isFinite(totalCost) ? totalCost : null,
      executionMs: Number.isFinite(execMs) ? execMs : null
    };
  }

  const api = { diagnoseSqlError, completeSqlInput, summarizePlan };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SQLCoach = api;
})(typeof window !== 'undefined' ? window : globalThis);
