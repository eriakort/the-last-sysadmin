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
      if (num === 926) {
        return tip('state', 'Database is marked SUSPECT (Msg 926)',
          'SQL Server detected damage during crash recovery and refuses normal connections or backups against the SUSPECT database.',
          "Inspect backups with RESTORE VERIFYONLY FROM DISK = '...' WITH CHECKSUM, then restore a verified chain with WITH REPLACE, NORECOVERY followed by logs ending WITH RECOVERY.");
      }
      if (num === 927 || num === 3117) {
        return tip('state', 'Database is in RESTORING state (Msg ' + num + ')',
          'A database restored WITH NORECOVERY stays offline waiting for further backups until recovery finishes.',
          'If more diffs/logs remain, apply them in order; otherwise run RESTORE DATABASE <db> WITH RECOVERY; to bring it online.');
      }
      if (num === 3241) {
        return tip('storage', 'Corrupt or incompatible backup media (Msg 3241)',
          'Either the backup file header/pages failed media verification or a full/diff file was passed where RESTORE LOG expects a .trn.',
          'Query msdb.dbo.backupset and restore from an earlier clean base backup verified with RESTORE VERIFYONLY ... WITH CHECKSUM.');
      }
      if (num === 33111) {
        return tip('security', 'Missing TDE server certificate (Msg 33111)',
          'Encrypted backups require the matching TDE server certificate and private key to be loaded into SQL Server before RESTORE can decrypt them.',
          "Run CREATE CERTIFICATE <name> FROM FILE = '...' WITH PRIVATE KEY ( FILE = '...', DECRYPTION BY PASSWORD = '...' ); then retry RESTORE DATABASE.");
      }
      if (num === 15208 || num === 15466 || num === 15232) {
        return tip('security', 'Certificate file or private key error (Msg ' + num + ')',
          num === 15466
            ? 'The decryption password supplied for the certificate private key (.pvk) did not match.'
            : num === 15232
              ? 'A certificate with that name already exists in the current instance.'
              : 'SQL Server could not locate both the certificate (.cer) and private key (.pvk) files at those paths.',
          'Check the exact .cer / .pvk paths and password, and inspect loaded certificates with SELECT * FROM sys.certificates;.');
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
    'ALTER TABLE', 'ALTER COLUMN', 'ADD CONSTRAINT', 'DROP CONSTRAINT', 'ALTER ROLE', 'ALTER VIEW', 'ALTER FUNCTION', 'ALTER DEFAULT PRIVILEGES IN SCHEMA public',
    'GRANT', 'REVOKE', 'DROP TABLE', 'DROP INDEX', 'DROP FUNCTION', 'DROP ROLE',
    'EXPLAIN', 'ANALYZE', 'VACUUM', 'VACUUM (ANALYZE)', 'BEGIN;', 'COMMIT;', 'ROLLBACK;', 'SET ROLE', 'RESET ROLE;',
    'security_invoker = true', 'USING gin', 'to_tsvector', 'to_tsquery', 'pg_stat_user_tables',
    'statement_timeout', 'idle_in_transaction_session_timeout', 'fillfactor', 'autovacuum_vacuum_scale_factor',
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
    'BACKUP CERTIFICATE', 'CREATE CERTIFICATE', 'FROM FILE =', 'TO FILE =', 'WITH PRIVATE KEY', 'ENCRYPTION BY PASSWORD =', 'DECRYPTION BY PASSWORD =',
    'BACKUP DATABASE', 'BACKUP LOG', 'TO DISK =', 'WITH DIFFERENTIAL', 'WITH NORECOVERY', 'WITH RECOVERY', 'WITH CHECKSUM', 'WITH COPY_ONLY, CHECKSUM', 'WITH REPLACE', 'WITH NO_CHECKSUM',
    'RESTORE DATABASE', 'RESTORE LOG', 'RESTORE VERIFYONLY', 'FROM DISK =', 'WITH STOPAT =',
    'DBCC SQLPERF(LOGSPACE)', 'EXEC sp_configure', 'RECONFIGURE', 'EXEC sp_helprolemember', "EXEC sp_change_users_login 'Report'",
    'sys.databases', 'sys.server_principals', 'sys.sql_logins', 'sys.database_principals',
    'sys.database_role_members', 'sys.configurations', 'sys.certificates', 'msdb.dbo.backupset', 'msdb.dbo.backupmediafamily',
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

  const SQL_PATTERNS = [
    { id: 'pg-join-anti', engine: 'postgres', category: 'Querying', title: 'Find missing rows safely (NOT EXISTS)', sql: 'SELECT p.id, p.name FROM products p WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.product_id = p.id);', note: 'Safe even when subquery columns contain NULL (unlike NOT IN).' },
    { id: 'pg-window-top', engine: 'postgres', category: 'Querying', title: 'Top-1 per group with window function', sql: 'WITH ranked AS (SELECT *, row_number() OVER (PARTITION BY customer_id ORDER BY amount DESC, id ASC) AS rn FROM orders) SELECT * FROM ranked WHERE rn = 1;', note: 'Ranks rows within each group cleanly without collapsing row details.' },
    { id: 'pg-cte-archive', engine: 'postgres', category: 'Schema & Integrity', title: 'Atomic archive + delete via writable CTE', sql: "WITH moved AS (DELETE FROM tickets WHERE status = 'closed' RETURNING *) INSERT INTO tickets_archive SELECT * FROM moved;", note: 'Guarantees deleted rows and archived copies match identically.' },
    { id: 'pg-not-valid', engine: 'postgres', category: 'Schema & Integrity', title: 'Validate constraints in two low-lock phases', sql: 'ALTER TABLE orders ADD CONSTRAINT chk_pos CHECK (amount > 0) NOT VALID;\nALTER TABLE orders VALIDATE CONSTRAINT chk_pos;', note: 'Prevents long full-table exclusive locks while catching bad new writes immediately.' },
    { id: 'pg-upsert', engine: 'postgres', category: 'Schema & Integrity', title: 'Idempotent UPSERT import', sql: 'INSERT INTO catalog (sku, price) SELECT sku, price FROM staging ON CONFLICT (sku) DO UPDATE SET price = EXCLUDED.price;', note: 'Inserts new keys or updates conflicting rows atomically.' },
    { id: 'pg-schema-priv', engine: 'postgres', category: 'Security & Roles', title: 'Least-privilege schema + read-only grants', sql: 'GRANT USAGE ON SCHEMA analytics TO bi_reader;\nGRANT SELECT ON ALL TABLES IN SCHEMA analytics TO bi_reader;\nALTER DEFAULT PRIVILEGES IN SCHEMA analytics GRANT SELECT ON TABLES TO bi_reader;', note: 'USAGE opens schema traversal; ALTER DEFAULT PRIVILEGES covers future tables.' },
    { id: 'pg-rls', engine: 'postgres', category: 'Security & Roles', title: 'Row-level security isolation', sql: 'ALTER TABLE sales ENABLE ROW LEVEL SECURITY;\nCREATE POLICY branch_only ON sales USING (branch = current_user);', note: 'Restricts visible and modifiable rows based on the connected role.' },
    { id: 'pg-view-invoker', engine: 'postgres', category: 'Security & Roles', title: 'Make views honor caller RLS', sql: 'ALTER VIEW v_client_orders SET (security_invoker = true);', note: 'Forces PostgreSQL 15+ views to evaluate Row-Level Security using the caller, not view owner.' },
    { id: 'pg-savepoint', engine: 'postgres', category: 'Transactions & Recovery', title: 'Partial rollback with SAVEPOINT', sql: 'SAVEPOINT before_step;\n-- risky statement\nROLLBACK TO SAVEPOINT before_step;\nCOMMIT;', note: 'Undoes a mistaken step inside BEGIN without losing earlier updates.' },
    { id: 'pg-role-timeouts', engine: 'postgres', category: 'Transactions & Recovery', title: 'Protect pools with role timeouts', sql: "ALTER ROLE bi_worker SET statement_timeout = '5s';\nALTER ROLE bi_worker SET idle_in_transaction_session_timeout = '30s';", note: 'Stops runaway queries and abandoned idle transactions per account.' },
    { id: 'pg-partial-cov-idx', engine: 'postgres', category: 'Performance', title: 'Partial & covering INCLUDE index', sql: "CREATE INDEX idx_open_cov ON orders (customer_id) INCLUDE (amount) WHERE status = 'open';\nANALYZE orders;", note: 'Indexes only hot rows and stores payload columns at the leaf for fast scans.' },
    { id: 'pg-fts-gin', engine: 'postgres', category: 'Performance', title: 'Full-text GIN index for document search', sql: "CREATE INDEX idx_tickets_fts ON support_tickets USING gin (to_tsvector('english', body));\nANALYZE support_tickets;", note: 'Eliminates sequential scans for full-text @@ to_tsquery() searches.' },
    { id: 'pg-explain-json', engine: 'postgres', category: 'Performance', title: 'Inspect query execution plan', sql: 'EXPLAIN SELECT id, amount FROM orders WHERE customer_id = 42 ORDER BY placed_on DESC LIMIT 10;', note: 'Shows Seq Scan vs Index Scan and Sort costs without changing data.' },
    { id: 'ms-tail-restore', engine: 'mssql', category: 'SQL Server Admin', title: 'Tail-log backup & NORECOVERY chain', sql: "USE master;\nBACKUP LOG SalesDB TO DISK = 'D:\\MSSQL\\Backup\\SalesDB_tail.trn' WITH NORECOVERY;\nRESTORE DATABASE SalesDB FROM DISK = 'D:\\MSSQL\\Backup\\SalesDB_full.bak' WITH NORECOVERY;\nRESTORE LOG SalesDB FROM DISK = 'D:\\MSSQL\\Backup\\SalesDB_tail.trn' WITH RECOVERY;", note: 'Always leave all intermediate restores WITH NORECOVERY; finish only the last WITH RECOVERY.' },
    { id: 'ms-verify-checksum', engine: 'mssql', category: 'SQL Server Admin', title: 'Checksummed backup + verification', sql: "BACKUP DATABASE AuditDB TO DISK = 'D:\\MSSQL\\Backup\\AuditDB.bak' WITH CHECKSUM;\nRESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\AuditDB.bak' WITH CHECKSUM;", note: 'Writes checksums and validates backup media readability without restoring.' },
    { id: 'ms-tde-cert', engine: 'mssql', category: 'SQL Server Admin', title: 'Load & back up a TDE certificate', sql: "CREATE CERTIFICATE TDE_ArchiveCert FROM FILE = 'D:\\MSSQL\\Certs\\cert.cer' WITH PRIVATE KEY ( FILE = 'D:\\MSSQL\\Certs\\cert.pvk', DECRYPTION BY PASSWORD = 'Str0ng!Password' );\nBACKUP CERTIFICATE TDE_ActiveCert TO FILE = 'D:\\MSSQL\\Certs\\active.cer' WITH PRIVATE KEY ( FILE = 'D:\\MSSQL\\Certs\\active.pvk', ENCRYPTION BY PASSWORD = 'Str0ng!Password' );", note: 'Resolves Msg 33111 during encrypted restores and backs up active encryption keys.' },
    { id: 'ms-contained', engine: 'mssql', category: 'SQL Server Admin', title: 'Contained database user setup', sql: "EXEC sp_configure 'contained database authentication', 1; RECONFIGURE;\nALTER DATABASE PartnerDB SET CONTAINMENT = PARTIAL;\nUSE PartnerDB; CREATE USER svc WITH PASSWORD = 'Str0ng!Pass-2026';", note: 'Eliminates master-login dependency across failovers.' },
    { id: 'ms-owner-drop', engine: 'mssql', category: 'SQL Server Admin', title: 'Reassign DB owner before DROP LOGIN', sql: "SELECT name, SUSER_SNAME(owner_sid) AS owner FROM sys.databases;\nALTER AUTHORIZATION ON DATABASE::ReportingDB TO sa;\nDROP LOGIN [CORP\\dana];", note: 'Resolves Msg 15174 when decommissioning logins that own databases.' }
  ];

  const SANDBOX_PRESETS = {
    postgres: [
      {
        id: 'pg-shop-perf',
        name: 'E-Commerce & Index Benchmarking Lab',
        summary: 'Customers, orders, products, plus a 10,000-row ledger table ready for JOINs, CTEs, window functions, and EXPLAIN plan analysis.',
        starters: [
          { label: 'Inspect schema (\\dt)', sql: '\\dt' },
          { label: 'Top customer spend', sql: 'SELECT c.name, sum(o.amount) AS total FROM customers c LEFT JOIN orders o ON o.customer_id = c.id GROUP BY c.id, c.name ORDER BY total DESC NULLS LAST;' },
          { label: 'Test EXPLAIN on ledger', sql: 'EXPLAIN SELECT id, total_cents FROM ledger WHERE customer_id = 42 ORDER BY posted_on DESC LIMIT 10;' }
        ],
        seed: [
          "CREATE TABLE customers (id integer PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, region text NOT NULL);",
          "INSERT INTO customers VALUES (1,'Ada Lovelace','ada@example.com','North'),(2,'Alan Turing','alan@example.com','South'),(3,'Grace Hopper','grace@example.com','North'),(4,'Barbara Liskov','barbara@example.com','West'),(5,'Ken Thompson','ken@example.com','East');",
          "CREATE TABLE products (id integer PRIMARY KEY, name text NOT NULL, category text NOT NULL, price numeric(10,2) NOT NULL);",
          "INSERT INTO products VALUES (1,'NVMe 2TB','storage',179.00),(2,'10GbE Switch','network',289.00),(3,'Patch Cable 2m','cables',9.50),(4,'UPS 1500VA','power',249.00);",
          "CREATE TABLE orders (id integer PRIMARY KEY, customer_id integer NOT NULL REFERENCES customers(id), product_id integer REFERENCES products(id), amount numeric(10,2) NOT NULL, status text NOT NULL, placed_on date NOT NULL);",
          "INSERT INTO orders VALUES (101,1,1,179.00,'paid','2026-11-02'),(102,1,3,28.50,'paid','2026-11-09'),(103,2,2,289.00,'open','2026-11-12'),(104,3,4,249.00,'paid','2026-11-15'),(105,4,NULL,15.00,'open','2026-11-18');",
          "CREATE TABLE ledger (id integer PRIMARY KEY, customer_id integer NOT NULL, total_cents bigint NOT NULL, status text NOT NULL, posted_on date NOT NULL);",
          "INSERT INTO ledger SELECT g, 1 + (g % 500), (g * 37) % 120000, CASE WHEN g % 10 = 0 THEN 'open' ELSE 'settled' END, date '2026-01-01' + (g % 330) FROM generate_series(1, 10000) AS g;",
          "ANALYZE;"
        ]
      },
      {
        id: 'pg-sec-lab',
        name: 'Multi-Schema Security & RLS Lab',
        summary: 'Multiple schemas (`public`, `analytics`, `hr`) and roles (`app_rw`, `analyst`, `auditor`) ready for testing GRANT, views, RLS, and SET ROLE.',
        starters: [
          { label: 'List schemas & roles', sql: '\\dn' },
          { label: 'Switch to analyst', sql: 'SET ROLE analyst; SELECT current_user; RESET ROLE;' },
          { label: 'Inspect privileges', sql: '\\dp' }
        ],
        seed: [
          "CREATE SCHEMA analytics;",
          "CREATE SCHEMA hr;",
          "CREATE TABLE public.accounts (id integer PRIMARY KEY, owner_role text NOT NULL, region text NOT NULL, balance numeric(12,2) NOT NULL);",
          "INSERT INTO public.accounts VALUES (1,'analyst','North',4200.00),(2,'app_rw','South',9100.00),(3,'analyst','North',1850.00);",
          "CREATE TABLE analytics.kpis (day date PRIMARY KEY, signups integer NOT NULL, revenue numeric(12,2) NOT NULL);",
          "INSERT INTO analytics.kpis VALUES ('2026-12-06',84,12450.00),('2026-12-07',97,15110.00);",
          "CREATE TABLE hr.salaries (emp_id integer PRIMARY KEY, full_name text NOT NULL, salary numeric(10,2) NOT NULL);",
          "INSERT INTO hr.salaries VALUES (1,'Alex Rivera',104000.00),(2,'Priya Nair',118000.00);",
          "CREATE ROLE app_rw NOLOGIN; CREATE ROLE analyst NOLOGIN; CREATE ROLE auditor NOLOGIN;"
        ]
      },
      {
        id: 'pg-blank',
        name: 'Clean Slate PostgreSQL',
        summary: 'Empty PostgreSQL database with only default `public` schema so you can design tables, constraints, triggers, and CTEs from scratch.',
        starters: [
          { label: 'Sample table + insert', sql: 'CREATE TABLE notes (id serial PRIMARY KEY, body text NOT NULL);\nINSERT INTO notes (body) VALUES (\'Hello SQL Sysadmin\') RETURNING *;' },
          { label: 'Check version', sql: '\\conninfo' }
        ],
        seed: 'SELECT 1;'
      }
    ],
    mssql: [
      {
        id: 'ms-dr-lab',
        name: 'Backup, Log Chain & DR Lab',
        summary: '`BillingDB` (FULL + full/diff/log chain on disk), `StagingDB` (SIMPLE), and service logins to experiment freely with BACKUP, RESTORE, STOPAT, and VERIFYONLY.',
        starters: [
          { label: 'Inspect databases', sql: 'SELECT name, state_desc, recovery_model_desc, SUSER_SNAME(owner_sid) AS owner FROM sys.databases;' },
          { label: 'Check backup history', sql: 'SELECT database_name, type, is_copy_only, has_backup_checksums, physical_device_name FROM msdb.dbo.backupmediafamily;' },
          { label: 'Verify checksum backup', sql: "RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_full.bak' WITH CHECKSUM;" }
        ],
        setup(sv) {
          sv.addDatabase('BillingDB', { recovery: 'FULL', rows: { Invoices: 4200, Payments: 9850 } });
          sv.addDatabase('StagingDB', { recovery: 'SIMPLE', rows: { TempLoads: 640 } });
          sv.addLogin('app_svc', { type: 'S', password: '*', defaultDb: 'BillingDB' });
          sv.addLogin('CORP\\auditor', { type: 'U' });
          sv.run("BACKUP DATABASE BillingDB TO DISK = 'D:\\MSSQL\\Backup\\BillingDB_full.bak' WITH CHECKSUM;");
          sv.changeRows('BillingDB', r => { r.Invoices += 45; r.Payments += 110; });
          sv.run("BACKUP LOG BillingDB TO DISK = 'D:\\MSSQL\\Backup\\BillingDB_log1.trn' WITH CHECKSUM;");
          sv.changeRows('BillingDB', r => { r.Invoices += 30; });
          sv.run("BACKUP DATABASE BillingDB TO DISK = 'D:\\MSSQL\\Backup\\BillingDB_diff.bak' WITH DIFFERENTIAL, CHECKSUM;");
        }
      },
      {
        id: 'ms-sec-lab',
        name: 'Security, Logins & Containment Lab',
        summary: '`HRDB` and `PartnerPortal` with sample logins, fixed roles, and an unlinked `WITHOUT LOGIN` user to practice RBAC, ownership transfers, and contained authentication.',
        starters: [
          { label: 'List logins', sql: 'SELECT name, type_desc, is_disabled FROM sys.server_principals;' },
          { label: 'Check HRDB users', sql: 'USE HRDB;\nSELECT name, type_desc, authentication_type_desc FROM sys.database_principals;' },
          { label: 'Check orphans', sql: "USE HRDB;\nEXEC sp_change_users_login 'Report';" }
        ],
        setup(sv) {
          sv.addDatabase('HRDB', { recovery: 'FULL', hasFull: true, logChain: true });
          sv.addDatabase('PartnerPortal', { recovery: 'FULL', hasFull: true, logChain: true });
          sv.addLogin('hr_svc', { type: 'S', password: '*', roles: ['dbcreator'] });
          sv.run('USE HRDB; CREATE USER hr_svc FOR LOGIN hr_svc; ALTER ROLE db_owner ADD MEMBER hr_svc; CREATE USER legacy_report WITHOUT LOGIN; ALTER ROLE db_datareader ADD MEMBER legacy_report; USE master;');
        }
      }
    ]
  };

  const api = { diagnoseSqlError, completeSqlInput, summarizePlan, SQL_PATTERNS, SANDBOX_PRESETS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SQLCoach = api;
})(typeof window !== 'undefined' ? window : globalThis);
