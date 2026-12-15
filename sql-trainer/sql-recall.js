// SQL Sysadmin — Knowledge Quiz & Adaptive Spaced Recall scheduler.
// Tracks solved mission diagnose cards on a [1, 3, 7, 14, 30]-day schedule
// and supplies curated topic quiz decks for on-demand study.
(function (global) {
  'use strict';

  const DAY_MS = 86400000;
  const STAGES_DAYS = [1, 3, 7, 14, 30];

  const QUIZ_TOPICS = [
    { id: 'all', name: 'All DBA topics', summary: 'Mixed review across querying, integrity, security, backup, and performance.' },
    { id: 'orientation', name: 'Orientation & Querying', summary: 'psql inspection, SELECT/WHERE ordering, NULL semantics, joins, and aggregates.' },
    { id: 'schema', name: 'Schema & Integrity', summary: 'Data types, constraints, foreign keys, sequences, and transactions.' },
    { id: 'security', name: 'Security & Privileges', summary: 'Roles, schemas, RLS, SECURITY DEFINER, logins, and contained users.' },
    { id: 'recovery', name: 'Backup & Recovery', summary: 'Savepoints, atomic purges, recovery models, log chains, LSNs, and STOPAT.' },
    { id: 'performance', name: 'Performance & Plans', summary: 'EXPLAIN scans, composite/partial/covering indexes, JSONB GIN, and stats.' }
  ];

  const CONCEPT_BANK = [
    {
      id: 'c:null-compare',
      topic: 'orientation',
      engine: 'postgres',
      title: 'Three-valued NULL logic',
      q: "Why does `WHERE region <> 'North'` omit rows where `region IS NULL`?",
      options: [
        'Comparing NULL with <> evaluates to UNKNOWN (falsy in WHERE), not TRUE',
        'PostgreSQL automatically filters NULL strings out of text columns',
        '<> only checks integer columns cleanly'
      ],
      answer: 0,
      because: 'In SQL three-valued logic, NULL compared with = or <> yields UNKNOWN. Use `IS DISTINCT FROM` or explicit `OR region IS NULL`.'
    },
    {
      id: 'c:where-vs-having',
      topic: 'orientation',
      engine: 'postgres',
      title: 'WHERE vs HAVING execution order',
      q: 'Why can you filter `sum(amount) > 500` in HAVING but not in WHERE?',
      options: [
        'WHERE filters individual rows before GROUP BY runs; HAVING filters grouped rows afterward',
        'HAVING automatically sorts the output as well',
        'WHERE only accepts equality operators'
      ],
      answer: 0,
      because: 'SQL evaluates FROM/JOIN → WHERE → GROUP BY → aggregates → HAVING → SELECT → ORDER BY → LIMIT.'
    },
    {
      id: 'c:not-null-lock',
      topic: 'schema',
      engine: 'postgres',
      title: 'Safe NOT NULL constraint checks',
      q: 'What happens if you run `ALTER TABLE orders ALTER COLUMN status SET NOT NULL;` while rows still contain NULL?',
      options: [
        'PostgreSQL aborts the command with a null-value error; you must backfill NULLs first',
        'PostgreSQL sets NULL rows to empty strings automatically',
        'Existing NULLs stay and only future INSERTs are checked'
      ],
      answer: 0,
      because: 'SET NOT NULL immediately validates every row in the table and fails if any row is NULL.'
    },
    {
      id: 'c:fk-cascade-delete',
      topic: 'schema',
      engine: 'postgres',
      title: 'Foreign keys without cascading',
      q: 'By default (`NO ACTION`), what happens when deleting a parent row that is still referenced by child rows?',
      options: [
        'PostgreSQL rejects the DELETE with a foreign key violation error',
        'Child rows are silently deleted automatically',
        'Child foreign keys are set to NULL automatically'
      ],
      answer: 0,
      because: 'Unless `ON DELETE CASCADE` or `ON DELETE SET NULL` is declared, PostgreSQL protects referential integrity by blocking orphan creation.'
    },
    {
      id: 'c:sequence-priv',
      topic: 'security',
      engine: 'postgres',
      title: 'INSERT with SERIAL / IDENTITY columns',
      q: 'A role has `INSERT` on `orders`, yet inserts fail with `permission denied for sequence orders_id_seq`. Why?',
      options: [
        'Drawing the next auto-generated ID calls nextval() on the backing sequence, which requires USAGE privilege',
        'Sequences can only be called by superusers',
        'The role also needs TRUNCATE on the table'
      ],
      answer: 0,
      because: 'Sequences are separate database objects in PostgreSQL; grant `USAGE` on the sequence alongside `INSERT`.'
    },
    {
      id: 'c:schema-usage',
      topic: 'security',
      engine: 'postgres',
      title: 'Schema traversal vs object privilege',
      q: 'Which statement allows a role `bi_reader` to open the `analytics` schema without giving write access?',
      options: [
        'GRANT USAGE ON SCHEMA analytics TO bi_reader;',
        'GRANT CREATE ON SCHEMA analytics TO bi_reader;',
        'GRANT ALL ON SCHEMA analytics TO PUBLIC;'
      ],
      answer: 0,
      because: '`USAGE` lets a role resolve object names inside a schema; `CREATE` allows creating new objects (and should stay restricted).'
    },
    {
      id: 'c:public-search-path',
      topic: 'security',
      engine: 'postgres',
      title: 'SECURITY DEFINER search_path hardening',
      q: 'Why should every `SECURITY DEFINER` function explicitly set `SET search_path = pg_catalog, public` (or a safe schema list)?',
      options: [
        'Without a pinned search_path, a caller could spoof an object earlier in search_path and hijack execution',
        'It speeds up query parsing by skipping the planner',
        'It automatically commits transactions inside functions'
      ],
      answer: 0,
      because: 'Elevated functions run with the owner’s permissions; pinning `search_path` prevents search-path resolution hijacking.'
    },
    {
      id: 'c:savepoint-scope',
      topic: 'recovery',
      engine: 'postgres',
      title: 'Partial rollback inside BEGIN',
      q: 'What is the difference between `ROLLBACK;` and `ROLLBACK TO SAVEPOINT cp;`?',
      options: [
        'ROLLBACK discards the entire open transaction; ROLLBACK TO SAVEPOINT undoes only work after cp and keeps the transaction open',
        'ROLLBACK TO SAVEPOINT automatically commits earlier work',
        'Both discard the entire transaction identically'
      ],
      answer: 0,
      because: 'Savepoints mark intermediate checkpoints inside a single transaction so mistakes can be undone cleanly before COMMIT.'
    },
    {
      id: 'c:ms-simple-vs-full',
      topic: 'recovery',
      engine: 'mssql',
      title: 'SQL Server recovery models and log backups',
      q: 'Why does `BACKUP LOG SalesDB` raise Msg 4208 when `SalesDB` is in `SIMPLE` recovery?',
      options: [
        'SIMPLE recovery truncates the transaction log at checkpoints, so no log chain exists to back up',
        'SIMPLE recovery prohibits full backups too',
        'Log backups require changing ownership to sa first'
      ],
      answer: 0,
      because: 'Point-in-time recovery and log backups require `FULL` (or `BULK_LOGGED`) recovery plus an initial full backup.'
    },
    {
      id: 'c:ms-copy-only-diff',
      topic: 'recovery',
      engine: 'mssql',
      title: 'COPY_ONLY vs standard differential bases',
      q: 'Why should an ad-hoc pre-deployment backup use `WITH COPY_ONLY` in SQL Server?',
      options: [
        'It avoids resetting the differential base LSN that scheduled differential backups depend on',
        'It compresses backups twice as tightly as normal FULL backups',
        'It skips verifying database pages'
      ],
      answer: 0,
      because: 'A normal full backup shifts `differential_base_lsn`; subsequent differentials become tied to that ad-hoc file instead of the nightly chain.'
    },
    {
      id: 'c:ms-checksum-verify',
      topic: 'recovery',
      engine: 'mssql',
      title: 'Validating backups before an emergency',
      q: 'What does `RESTORE VERIFYONLY ... WITH CHECKSUM` check that plain `VERIFYONLY` skips?',
      options: [
        'It validates every page/backup checksum stored in the media against corruption (failing with Msg 3187 if none exist)',
        'It brings a copy of the database online automatically',
        'It converts SIMPLE recovery databases to FULL'
      ],
      answer: 0,
      because: 'Combining `BACKUP ... WITH CHECKSUM` with `RESTORE VERIFYONLY ... WITH CHECKSUM` catches silent storage corruption early.'
    },
    {
      id: 'c:covering-include',
      topic: 'performance',
      engine: 'postgres',
      title: 'Covering indexes with INCLUDE',
      q: 'Why place frequently read payload columns in `INCLUDE (...)` instead of the B-tree key list?',
      options: [
        'Included columns sit only in leaf pages for Index Only Scans without sorting internal tree nodes or affecting uniqueness',
        'INCLUDE columns are stored outside PostgreSQL',
        'INCLUDE indexes never update on INSERT'
      ],
      answer: 0,
      because: 'Keeping search keys narrow trims tree depth and keeps `UNIQUE (key) INCLUDE (payload)` semantics exact.'
    },
    {
      id: 'c:partial-index',
      topic: 'performance',
      engine: 'postgres',
      title: 'Selective partial indexes',
      q: 'When 98% of rows are `delivered` and alerts query only `WHERE status = \'in_transit\'`, why choose `CREATE INDEX ... WHERE status = \'in_transit\'`?',
      options: [
        'The partial index stays tiny, avoids indexing cold rows, and minimizes write amplification on updates',
        'Partial indexes force PostgreSQL to drop historical rows',
        'Full indexes cannot be queried with WHERE'
      ],
      answer: 0,
      because: 'Partial indexes cache well in memory and only pay maintenance cost when rows enter or leave the hot predicate.'
    },
    {
      id: 'c:analyze-stats',
      topic: 'performance',
      engine: 'postgres',
      title: 'Fresh planner statistics with ANALYZE',
      q: 'After loading 50,000 skewed rows into a table, PostgreSQL still picks a slow Seq Scan despite an index. What lightweight command updates row estimates?',
      options: [
        'ANALYZE table_name;',
        'REINDEX DATABASE;',
        'CHECKPOINT;'
      ],
      answer: 0,
      because: 'ANALYZE samples column value distributions and populates pg_statistic so the planner accurately judges selectivity.'
    },
    {
      id: 'c:security-invoker',
      topic: 'security',
      engine: 'postgres',
      title: 'Views & Row-Level Security (security_invoker)',
      q: 'When a view owned by a superuser queries an RLS-enabled table, how do you ensure the caller’s RLS policy applies instead of the view owner’s privileges?',
      options: [
        'Set security_invoker = true on the view (ALTER VIEW ... SET (security_invoker = true))',
        'Grant SELECT ON the base table directly to PUBLIC',
        'Convert the view to a temporary table'
      ],
      answer: 0,
      because: 'PostgreSQL 15+ views with `security_invoker = true` check permissions and Row-Level Security using the querying user rather than the view owner.'
    },
    {
      id: 'c:fts-gin-index',
      topic: 'performance',
      engine: 'postgres',
      title: 'GIN indexes for full-text search',
      q: 'Which index strategy accelerates PostgreSQL full-text `to_tsvector(\'english\', body) @@ to_tsquery(...)` searches across thousands of tickets?',
      options: [
        'A GIN index on the exact to_tsvector(\'english\', body) expression',
        'A standard B-tree index on (body)',
        'A hash index on (id)'
      ],
      answer: 0,
      because: 'GIN indexes store an inverted list of lexemes extracted by `to_tsvector(...)`, avoiding full-table scans on `@@` queries.'
    },
    {
      id: 'c:fillfactor-hot',
      topic: 'performance',
      engine: 'postgres',
      title: 'HOT updates via fillfactor & online VACUUM',
      q: 'How does setting `fillfactor = 80` and running plain `VACUUM (ANALYZE)` help a high-UPDATE telemetry table compared to `VACUUM FULL`?',
      options: [
        'fillfactor reserves 20% page space for in-page HOT updates while plain VACUUM reclaims dead space without an exclusive lock',
        'fillfactor compresses column text automatically while VACUUM rewrites indexes offline',
        'VACUUM FULL only runs on read-only tables'
      ],
      answer: 0,
      because: 'Heap-Only Tuple (HOT) updates stay on the same heap page when non-indexed columns change, and plain `VACUUM` avoids `VACUUM FULL`’s `ACCESS EXCLUSIVE` outage.'
    },
    {
      id: 'c:role-timeouts',
      topic: 'recovery',
      engine: 'postgres',
      title: 'Protecting pools with role timeouts',
      q: 'Which pair of per-role PostgreSQL settings stops both slow queries and connections left idle inside an open transaction?',
      options: [
        'statement_timeout and idle_in_transaction_session_timeout via ALTER ROLE ... SET',
        'lock_timeout and max_connections via CREATE DATABASE',
        'autovacuum_naptime and work_mem via SET TRANSACTION'
      ],
      answer: 0,
      because: '`statement_timeout` aborts long-running statements, while `idle_in_transaction_session_timeout` closes abandoned `BEGIN` sessions that would otherwise hold locks and block vacuum.'
    },
    {
      id: 'c:ms-tde-cert',
      topic: 'recovery',
      engine: 'mssql',
      title: 'TDE certificates & encrypted restores (Msg 33111)',
      q: 'A restore of a TDE-encrypted `.bak` fails on a new SQL Server instance with Msg 33111. What must be loaded onto the instance first?',
      options: [
        'The matching TDE server certificate and its private key backup (.cer + .pvk + decryption password)',
        'A fresh COPY_ONLY full backup from master',
        'A database user created WITH PASSWORD'
      ],
      answer: 0,
      because: 'Without restoring the certificate and encrypted private key (`CREATE CERTIFICATE ... FROM FILE ... WITH PRIVATE KEY`), SQL Server cannot unwrap the database encryption key.'
    },
    {
      id: 'c:ms-deny-role',
      topic: 'security',
      engine: 'mssql',
      title: 'DENY precedence & db_denydatareader',
      q: 'A SQL Server user belongs to both `db_datareader` and `db_denydatareader` in `AnalyticsDB`. What happens when the user runs `SELECT`?',
      options: [
        'Access is denied because explicit DENY (db_denydatareader) overrides GRANT (db_datareader)',
        'Reads succeed because db_datareader comes before db_denydatareader',
        'SQL Server returns only NULL values'
      ],
      answer: 0,
      because: 'Except for `sysadmin`/`dbo`, SQL Server permission evaluation always resolves explicit `DENY` over `GRANT`; drop the user from `db_denydatareader` to restore reads.'
    },
    // --- Orientation & Querying (+20) ---
    {
      id: 'c:ori-01',
      topic: 'orientation',
      engine: 'postgres',
      title: 'COUNT(*) vs COUNT(column)',
      q: 'What is the difference between `SELECT COUNT(*)` and `SELECT COUNT(shipped_at)` on a table with 1,000 rows where 150 rows have `shipped_at IS NULL`?',
      options: [
        'COUNT(*) returns 1,000, whereas COUNT(shipped_at) counts non-null values and returns 850',
        'COUNT(shipped_at) returns 1,000, whereas COUNT(*) skips rows containing any NULL column',
        'Both always return 850 unless COUNT(DISTINCT *) is specified',
        'COUNT(shipped_at) raises an error when NULLs exist in the column'
      ],
      answer: 0,
      because: '`COUNT(*)` counts all rows matching the `WHERE` clause regardless of NULLs; `COUNT(expr)` increments only when `expr` evaluates to a non-NULL value.'
    },
    {
      id: 'c:ori-02',
      topic: 'orientation',
      engine: 'postgres',
      title: 'LEFT JOIN filter placement (ON vs WHERE)',
      q: 'You run `SELECT c.id, o.id FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE o.status = \'open\'`. Why do customers with zero orders disappear?',
      options: [
        'LEFT JOIN cannot return unmatched rows when an index exists on customer_id',
        'The WHERE clause runs after the join and rejects rows where o.status is NULL, turning the LEFT JOIN into an inner join',
        'PostgreSQL optimizes LEFT JOIN to INNER JOIN whenever text literals appear',
        'o.customer_id = c.id must be placed in HAVING instead of ON'
      ],
      answer: 1,
      because: 'Unmatched left-table rows receive NULLs for right-table columns; filtering `o.status = \'open\'` in `WHERE` discards those NULL rows. Put right-table predicates in the `ON` clause to preserve unmatched customers.'
    },
    {
      id: 'c:ori-03',
      topic: 'orientation',
      engine: 'postgres',
      title: 'UNION vs UNION ALL behavior',
      q: 'When combining two already-disjoint monthly archive tables in PostgreSQL, why should you prefer `UNION ALL` over `UNION`?',
      options: [
        'UNION automatically drops NULL rows while UNION ALL keeps them',
        'UNION ALL preserves row order without needing an ORDER BY',
        'UNION performs a sort or hash pass to deduplicate rows, adding CPU/memory overhead that UNION ALL avoids',
        'UNION only combines up to 10,000 rows per query'
      ],
      answer: 2,
      because: '`UNION` implies `DISTINCT` across the combined result set, forcing a Sort/Unique or HashAggregate step; `UNION ALL` streams rows directly.'
    },
    {
      id: 'c:ori-04',
      topic: 'orientation',
      engine: 'postgres',
      title: 'Window functions vs GROUP BY collapsing',
      q: 'How does `SUM(amount) OVER (PARTITION BY dept_id)` differ from `SELECT dept_id, SUM(amount) ... GROUP BY dept_id`?',
      options: [
        'Window functions can only run inside materialized views',
        'GROUP BY cannot sum numeric columns containing decimals',
        'SUM() OVER () returns one summary row per department and hides individual detail rows',
        'The window function computes the department total while keeping every original detail row in the output'
      ],
      answer: 3,
      because: 'Window functions evaluate across a frame of rows (`PARTITION BY`) without collapsing detail rows into a single group row.'
    },
    {
      id: 'c:ori-05',
      topic: 'orientation',
      engine: 'postgres',
      title: 'NULL-safe equality with IS DISTINCT FROM',
      q: 'Which predicate evaluates to `TRUE` when comparing `a = NULL` and `b = \'active\'`, and `FALSE` when both `a` and `b` are `NULL`?',
      options: [
        'a IS DISTINCT FROM b',
        'a <> b',
        'NOT (a = b)',
        'COALESCE(a = b, TRUE)'
      ],
      answer: 0,
      because: '`IS DISTINCT FROM` treats NULL as a comparable state rather than UNKNOWN, returning `TRUE` when exactly one operand is NULL and `FALSE` when both are NULL.'
    },
    {
      id: 'c:ori-06',
      topic: 'orientation',
      engine: 'postgres',
      title: 'NOT IN pitfall with NULLs',
      q: 'Why does `SELECT id FROM users WHERE id NOT IN (SELECT manager_id FROM teams)` return zero rows if even one `manager_id` is `NULL`?',
      options: [
        'Subqueries inside NOT IN are limited to non-nullable primary keys',
        'x NOT IN (1, NULL) expands to x <> 1 AND x <> NULL, which yields UNKNOWN and fails the WHERE filter for every row',
        'PostgreSQL converts NOT IN to EXCEPT automatically',
        'NULL sorts before integers and short-circuits the scan'
      ],
      answer: 1,
      because: 'Any single `NULL` in a `NOT IN` list makes the negated comparison evaluate to `UNKNOWN` for non-matching values. Use `NOT EXISTS` or filter `WHERE manager_id IS NOT NULL`.'
    },
    {
      id: 'c:ori-07',
      topic: 'orientation',
      engine: 'postgres',
      title: 'psql meta-command for table layout',
      q: 'Inside `psql`, which meta-command displays columns, data types, indexes, check constraints, and foreign keys referencing a table `invoices`?',
      options: [
        '\\l invoices',
        '\\dn+ invoices',
        '\\d+ invoices',
        '\\du invoices'
      ],
      answer: 2,
      because: '`\\d invoices` or `\\d+ invoices` describes the relation structure, indexes, and constraints; `\\l` lists databases, `\\dn` lists schemas, and `\\du` lists roles.'
    },
    {
      id: 'c:ori-08',
      topic: 'orientation',
      engine: 'postgres',
      title: 'COALESCE vs NULLIF expressions',
      q: 'How can you safely compute `revenue / sessions` in SQL without hitting division-by-zero errors when `sessions` is `0`?',
      options: [
        'revenue / COALESCE(sessions, 0)',
        'NULLIF(revenue, 0) / sessions',
        'COALESCE(revenue / sessions, 0)',
        'revenue / NULLIF(sessions, 0)'
      ],
      answer: 3,
      because: '`NULLIF(sessions, 0)` returns `NULL` when `sessions = 0`, and dividing by `NULL` cleanly evaluates to `NULL` instead of throwing a divide-by-zero exception.'
    },
    {
      id: 'c:ori-09',
      topic: 'orientation',
      engine: 'postgres',
      title: 'CASE expression short-circuiting and ELSE',
      q: 'In PostgreSQL, what does a `CASE WHEN ... THEN ... END` expression return if none of the `WHEN` conditions match and no `ELSE` branch is written?',
      options: [
        'NULL',
        'An empty string or 0 depending on column type',
        'A runtime exception (case_not_found)',
        'The value of the last WHEN branch'
      ],
      answer: 0,
      because: 'A SQL `CASE` expression defaults to `ELSE NULL` when no condition matches (unlike PL/pgSQL procedural `CASE` statements, which raise `CASE_NOT_FOUND`).'
    },
    {
      id: 'c:ori-10',
      topic: 'orientation',
      engine: 'postgres',
      title: 'Non-deterministic OFFSET/LIMIT pagination',
      q: 'Why does `SELECT * FROM events ORDER BY created_at DESC LIMIT 50 OFFSET 100` sometimes duplicate or skip rows when `created_at` has ties?',
      options: [
        'OFFSET starts counting from 1 instead of 0 in PostgreSQL',
        'Without a unique tie-breaker column in ORDER BY, tied timestamps have an arbitrary order across scans',
        'LIMIT cannot be combined with DESC ordering',
        'PostgreSQL discards duplicate timestamps when OFFSET is non-zero'
      ],
      answer: 1,
      because: 'Always add a unique column tie-breaker such as `ORDER BY created_at DESC, id DESC` (or use keyset pagination) so page boundaries are deterministic.'
    },
    {
      id: 'c:ori-11',
      topic: 'orientation',
      engine: 'postgres',
      title: 'EXISTS vs IN for semi-joins',
      q: 'Why is `WHERE EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id)` often safer than joining `orders` to `payments` when listing qualifying orders?',
      options: [
        'EXISTS automatically locks rows for update',
        'JOIN rejects orders with multiple payments',
        'EXISTS stops at the first matching payment and never duplicates order rows when an order has multiple payments',
        'EXISTS bypasses foreign key validation'
      ],
      answer: 2,
      because: 'An inner `JOIN` multiplies `orders` rows by the number of matching `payments`; `EXISTS` acts as a semi-join that returns each order at most once.'
    },
    {
      id: 'c:ori-12',
      topic: 'orientation',
      engine: 'postgres',
      title: 'Quoted vs unquoted identifiers in PostgreSQL',
      q: 'You create a column with `CREATE TABLE t ("UserName" text);`, then query `SELECT UserName FROM t;`. What happens?',
      options: [
        'It returns the UserName column normally',
        'PostgreSQL folds unquoted UserName to uppercase USERNAME',
        'PostgreSQL casts the column name to lowercase automatically',
        'PostgreSQL folds unquoted UserName to lowercase username and raises column "username" does not exist'
      ],
      answer: 3,
      because: 'PostgreSQL folds unquoted identifiers to lowercase, whereas double-quoted identifiers preserve exact mixed case (`"UserName"`).'
    },
    {
      id: 'c:ori-13',
      topic: 'orientation',
      engine: 'mssql',
      title: 'TOP vs OFFSET-FETCH in T-SQL',
      q: 'In SQL Server T-SQL, which clause is mandatory in the same `SELECT` query in order to use `OFFSET 20 ROWS FETCH NEXT 10 ROWS ONLY`?',
      options: [
        'An ORDER BY clause',
        'A GROUP BY clause',
        'A DISTINCT keyword',
        'OPTION (RECOMPILE)'
      ],
      answer: 0,
      because: 'SQL Server requires an explicit `ORDER BY` clause before `OFFSET ... FETCH NEXT ...` is syntactically valid.'
    },
    {
      id: 'c:ori-14',
      topic: 'orientation',
      engine: 'mssql',
      title: 'TOP (N) WITH TIES behavior',
      q: 'What does `SELECT TOP (5) WITH TIES score, player FROM leaderboard ORDER BY score DESC` return if players #5, #6, and #7 all share the same score?',
      options: [
        'Exactly 5 rows, picking #5 alphabetically',
        'All 7 rows, including every row that ties with the 5th row’s ORDER BY value',
        '4 rows, excluding the tied rank',
        'A syntax error because WITH TIES cannot use DESC'
      ],
      answer: 1,
      because: '`WITH TIES` extends the `TOP (N)` output to include any additional rows whose `ORDER BY` expression matches the last row in the top N.'
    },
    {
      id: 'c:ori-15',
      topic: 'orientation',
      engine: 'mssql',
      title: 'Inspecting tables via sys.tables vs sp_help',
      q: 'In SQL Server, which built-in stored procedure prints a table’s columns, identity properties, indexes, and referencing foreign keys in one call?',
      options: [
        'sp_who2 \'dbo.Orders\'',
        'DBCC CHECKIDENT(\'dbo.Orders\')',
        'EXEC sp_help \'dbo.Orders\';',
        'SELECT * FROM sys.databases'
      ],
      answer: 2,
      because: '`sp_help` reports object metadata, column definitions, identity columns, constraints, and indexes for a specified table.'
    },
    {
      id: 'c:ori-16',
      topic: 'orientation',
      engine: 'mssql',
      title: 'T-SQL string concatenation with NULL',
      q: 'With default `CONCAT_NULL_YIELDS_NULL ON`, how do `\'Ada \' + NULL` and `CONCAT(\'Ada \', NULL)` evaluate in SQL Server?',
      options: [
        'Both evaluate to \'Ada \'',
        'Both evaluate to NULL',
        '\'Ada \' + NULL returns \'Ada \', while CONCAT returns NULL',
        '\'Ada \' + NULL returns NULL, whereas CONCAT(\'Ada \', NULL) treats NULL as empty string and returns \'Ada \''
      ],
      answer: 3,
      because: 'The `+` operator propagates `NULL`, whereas the `CONCAT()` function implicitly converts `NULL` arguments to empty strings.'
    },
    {
      id: 'c:ori-17',
      topic: 'orientation',
      engine: 'mssql',
      title: 'ROW_NUMBER vs RANK vs DENSE_RANK',
      q: 'Given descending scores `100, 100, 90`, what values does `DENSE_RANK() OVER (ORDER BY score DESC)` assign?',
      options: [
        '1, 1, 2',
        '1, 1, 3',
        '1, 2, 3',
        '1, 2, 2'
      ],
      answer: 0,
      because: '`ROW_NUMBER` produces `1, 2, 3`; `RANK` leaves gaps (`1, 1, 3`); `DENSE_RANK` assigns tied rows the same rank with no numeric gap (`1, 1, 2`).'
    },
    {
      id: 'c:ori-18',
      topic: 'orientation',
      engine: 'mssql',
      title: 'Filtering window function output',
      q: 'Why does `SELECT *, ROW_NUMBER() OVER (ORDER BY id) AS rn FROM orders WHERE rn = 1` fail in SQL Server?',
      options: [
        'ROW_NUMBER() can only be used inside DELETE statements',
        'WHERE evaluates before window functions and SELECT aliases; wrap the query in a CTE or subquery first',
        'SQL Server requires rn == 1 instead of rn = 1',
        'Window functions cannot be aliased with AS'
      ],
      answer: 1,
      because: 'Logical query processing evaluates `WHERE` before `SELECT` window expressions; compute `ROW_NUMBER()` inside a CTE/subquery and filter `rn = 1` in the outer query.'
    },
    {
      id: 'c:ori-19',
      topic: 'orientation',
      engine: 'mssql',
      title: 'ISNULL vs COALESCE data-type resolution',
      q: 'What key difference exists between `ISNULL(a, b)` and `COALESCE(a, b)` in SQL Server?',
      options: [
        'ISNULL accepts unlimited arguments whereas COALESCE accepts only two',
        'COALESCE only works on numeric columns',
        'COALESCE follows standard SQL type precedence across all expressions, while ISNULL uses the first argument’s data type (which can truncate longer replacements)',
        'ISNULL runs in TempDB while COALESCE runs in memory'
      ],
      answer: 2,
      because: '`ISNULL(col, \'longer_fallback\')` adopts the type/length of `col` (potentially truncating strings), while `COALESCE` selects the highest-precedence type among all arguments and supports more than two arguments.'
    },
    {
      id: 'c:ori-20',
      topic: 'orientation',
      engine: 'mssql',
      title: 'CROSS APPLY vs INNER JOIN with table-valued functions',
      q: 'When joining `dbo.Customers` to a correlated table-valued function or top-N subquery per customer in SQL Server, why use `CROSS APPLY`?',
      options: [
        'INNER JOIN runs single-threaded while APPLY forces parallelism',
        'CROSS APPLY automatically creates a foreign key between tables',
        'INNER JOIN cannot filter on integer IDs',
        'CROSS APPLY allows the right-hand expression to reference columns from each outer row of Customers (like LATERAL in PostgreSQL)'
      ],
      answer: 3,
      because: '`CROSS APPLY` (and `OUTER APPLY` for left-outer semantics) invokes a correlated subquery or TVF per outer row, equivalent to PostgreSQL `JOIN LATERAL`.'
    },

    // --- Schema & Integrity (+20) ---
    {
      id: 'c:sch-01',
      topic: 'schema',
      engine: 'postgres',
      title: 'Generated identity columns vs SERIAL',
      q: 'Why is `id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY` preferred over `bigserial` for modern PostgreSQL schemas?',
      options: [
        'It conforms to the SQL standard and blocks accidental manual ID inserts unless OVERRIDING SYSTEM VALUE is stated',
        'SERIAL columns cannot have primary keys',
        'IDENTITY columns automatically replicate across databases without configuration',
        'SERIAL stores numbers as variable-length text'
      ],
      answer: 0,
      because: '`GENERATED ALWAYS AS IDENTITY` follows SQL standard DDL, prevents accidental hardcoded ID collisions during inserts, and binds sequence ownership cleanly.'
    },
    {
      id: 'c:sch-02',
      topic: 'schema',
      engine: 'postgres',
      title: 'NUMERIC vs DOUBLE PRECISION for money',
      q: 'Why should monetary amounts like ledger balances use `NUMERIC(12, 2)` instead of `DOUBLE PRECISION` (`float8`)?',
      options: [
        'DOUBLE PRECISION cannot store negative numbers',
        'Floating-point binary representation introduces base-2 rounding inaccuracies (e.g., 0.1 + 0.2 != 0.3), whereas NUMERIC is exact decimal',
        'NUMERIC takes 4 bytes less storage than smallint',
        'DOUBLE PRECISION cannot be indexed'
      ],
      answer: 1,
      because: 'IEEE-754 floating point cannot represent many base-10 fractions exactly; `NUMERIC(p, s)` stores exact decimal digits for financial accuracy.'
    },
    {
      id: 'c:sch-03',
      topic: 'schema',
      engine: 'postgres',
      title: 'TIMESTAMPTZ vs TIMESTAMP WITHOUT TIME ZONE',
      q: 'Why is `timestamptz` (`timestamp with time zone`) best practice for storing UTC event timestamps in multi-region apps?',
      options: [
        'timestamptz stores the client’s timezone name string inside every row',
        'timestamp without time zone rejects ISO-8601 inputs',
        'timestamptz normalizes all inputs to UTC internally and translates cleanly on output to each session’s TimeZone setting',
        'timestamptz automatically skips leap years'
      ],
      answer: 2,
      because: 'PostgreSQL stores `timestamptz` as UTC microseconds since epoch and converts offsets on input/output, preventing timezone drift across servers.'
    },
    {
      id: 'c:sch-04',
      topic: 'schema',
      engine: 'postgres',
      title: 'NOT VALID constraints on busy production tables',
      q: 'How do you add a `CHECK` or `FOREIGN KEY` constraint on a large live PostgreSQL table without holding an `ACCESS EXCLUSIVE` lock during the full table scan?',
      options: [
        'Create the constraint inside a READ ONLY transaction',
        'Disable autovacuum and run ALTER TABLE ... ADD CONSTRAINT directly',
        'Drop all indexes first, then run ADD CONSTRAINT',
        'Add the constraint WITH NOT VALID (fast metadata lock), then run ALTER TABLE ... VALIDATE CONSTRAINT in a second step'
      ],
      answer: 3,
      because: '`ADD CONSTRAINT ... NOT VALID` takes only a brief metadata lock and enforces the rule for new writes; `VALIDATE CONSTRAINT` then scans existing rows under `SHARE UPDATE EXCLUSIVE` without blocking reads or writes.'
    },
    {
      id: 'c:sch-05',
      topic: 'schema',
      engine: 'postgres',
      title: 'UNIQUE constraints and NULL values',
      q: 'By default in PostgreSQL, what happens if a column has a `UNIQUE` constraint and you insert two rows where that column is `NULL`?',
      options: [
        'Both rows succeed because NULLs are treated as distinct unless NULLS NOT DISTINCT is specified (PG 15+)',
        'The second INSERT fails with duplicate key value violates unique constraint',
        'PostgreSQL replaces the second NULL with an empty string',
        'UNIQUE constraints automatically imply NOT NULL'
      ],
      answer: 0,
      because: 'Per the SQL standard, `NULL` is not equal to `NULL`, so standard `UNIQUE` allows multiple `NULL`s unless declared `UNIQUE NULLS NOT DISTINCT`.'
    },
    {
      id: 'c:sch-06',
      topic: 'schema',
      engine: 'postgres',
      title: 'Foreign key indexing in PostgreSQL',
      q: 'Does declaring `FOREIGN KEY (customer_id) REFERENCES customers(id)` automatically create an index on the child column `customer_id` in PostgreSQL?',
      options: [
        'Yes, PostgreSQL always creates a B-tree index on every foreign key column',
        'No — PostgreSQL requires an index on the referenced parent column, not the referencing child column; missing child indexes slow parent DELETEs and joins',
        'Only if ON DELETE CASCADE is specified',
        'Only when the child table exceeds 10,000 rows'
      ],
      answer: 1,
      because: 'Unlike primary/unique keys on the parent, PostgreSQL does NOT auto-index child foreign key columns; add an index on child FKs to speed joins and parent `DELETE`/`UPDATE` checks.'
    },
    {
      id: 'c:sch-07',
      topic: 'schema',
      engine: 'postgres',
      title: 'Atomic UPSERT with ON CONFLICT',
      q: 'Which PostgreSQL syntax inserts a row or updates `qty` atomically on primary key collision without race conditions?',
      options: [
        'INSERT OR REPLACE INTO inventory ...',
        'UPDATE inventory ... ELSE INSERT ...',
        'INSERT INTO inventory (sku, qty) VALUES ($1, $2) ON CONFLICT (sku) DO UPDATE SET qty = inventory.qty + EXCLUDED.qty',
        'MERGE ONLY ON CONFLICT (sku) ...'
      ],
      answer: 2,
      because: '`INSERT ... ON CONFLICT (target) DO UPDATE` executes atomically at the storage/index level and exposes the proposed input row via `EXCLUDED`.'
    },
    {
      id: 'c:sch-08',
      topic: 'schema',
      engine: 'postgres',
      title: 'Serializing updates with SELECT ... FOR UPDATE',
      q: 'Inside a `BEGIN ... COMMIT` transaction reading an account balance before deducting funds, what does `SELECT balance FROM accounts WHERE id = $1 FOR UPDATE` guarantee?',
      options: [
        'It locks the entire database against all SELECT queries',
        'It commits the transaction immediately after the SELECT',
        'It bypasses WAL logging for faster writes',
        'It acquires a row-level exclusive lock on that row until COMMIT/ROLLBACK, blocking concurrent transactions from modifying it mid-read'
      ],
      answer: 3,
      because: '`FOR UPDATE` prevents lost updates in `READ COMMITTED` transactions by serializing concurrent writers targeting the same row.'
    },
    {
      id: 'c:sch-09',
      topic: 'schema',
      engine: 'postgres',
      title: 'Sequences and rolled-back transactions',
      q: 'An `INSERT` draws sequence ID `42`, then the transaction issues `ROLLBACK;`. What value does the next successful `INSERT` receive?',
      options: [
        '43, because sequence increments are non-transactional for concurrency',
        '42, because ROLLBACK resets the sequence counter',
        '0, until setval() repairs the sequence',
        '41, if no other session ran'
      ],
      answer: 0,
      because: 'PostgreSQL sequences never roll back (`nextval` persists across aborts) so concurrent inserts do not serialize on a single counter lock.'
    },
    {
      id: 'c:sch-10',
      topic: 'schema',
      engine: 'postgres',
      title: 'MVCC transaction visibility (READ COMMITTED)',
      q: 'Session A runs `BEGIN; UPDATE items SET price = 50 WHERE id = 1;` without committing yet. Under default `READ COMMITTED`, what does Session B see when running `SELECT price FROM items WHERE id = 1;`?',
      options: [
        'Session B blocks until Session A commits',
        'Session B reads the previous committed price immediately without being blocked by the writer',
        'Session B reads the uncommitted price of 50 (dirty read)',
        'Session B raises a serialization failure'
      ],
      answer: 1,
      because: 'PostgreSQL MVCC keeps old row versions so readers never block writers and writers never block readers; dirty reads are impossible in PostgreSQL.'
    },
    {
      id: 'c:sch-11',
      topic: 'schema',
      engine: 'postgres',
      title: 'Exclusion constraints for overlapping ranges',
      q: 'Which PostgreSQL constraint prevents two bookings for the same `room_id` from having overlapping `daterange` intervals?',
      options: [
        'PRIMARY KEY (room_id, stay_range)',
        'CHECK (room_id <> stay_range)',
        'EXCLUDE USING gist (room_id WITH =, stay_range WITH &&)',
        'FOREIGN KEY (room_id) REFERENCES stay_range'
      ],
      answer: 2,
      because: 'GiST exclusion constraints (`EXCLUDE USING gist`) enforce non-overlapping range invariants directly in the database engine.'
    },
    {
      id: 'c:sch-12',
      topic: 'schema',
      engine: 'postgres',
      title: 'JSONB vs JSON column storage',
      q: 'When storing semi-structured payloads that will be queried and indexed in PostgreSQL, why choose `jsonb` over `json`?',
      options: [
        'jsonb preserves exact original whitespace and duplicate keys',
        'json columns cannot exceed 255 characters',
        'jsonb automatically encrypts sensitive keys at rest',
        'jsonb stores parsed binary data that supports GIN indexing and fast key/containment operators without reparsing text on every query'
      ],
      answer: 3,
      because: '`json` keeps raw input text (requiring re-parsing per access), whereas `jsonb` stores decomposed binary data and supports `@>` containment and GIN indexes.'
    },
    {
      id: 'c:sch-13',
      topic: 'schema',
      engine: 'mssql',
      title: 'IDENTITY vs SEQUENCE in SQL Server',
      q: 'When do you choose a standalone `CREATE SEQUENCE` object over an `IDENTITY(1,1)` column in SQL Server?',
      options: [
        'When an application needs the ID value before inserting, or needs one sequence shared across multiple tables',
        'When the column must forbid NULL values',
        'When creating a clustered primary key',
        'IDENTITY cannot increment by 1'
      ],
      answer: 0,
      because: '`NEXT VALUE FOR dbo.SeqName` lets applications fetch keys ahead of insertion and share a single monotonic counter across multiple tables.'
    },
    {
      id: 'c:sch-14',
      topic: 'schema',
      engine: 'mssql',
      title: 'CLUSTERED vs NONCLUSTERED primary keys',
      q: 'How many `CLUSTERED` indexes can a single SQL Server table have, and what happens to table storage when one exists?',
      options: [
        'Up to 999 clustered indexes per table',
        'At most one clustered index, because its B-tree leaf pages physically store and order the table’s data rows',
        'Zero clustered indexes if any foreign key exists',
        'One clustered index per column in the table'
      ],
      answer: 1,
      because: 'In SQL Server, a clustered index defines the physical sort order and leaf-level storage of the table itself (without one, the table is a heap), so only one can exist per table.'
    },
    {
      id: 'c:sch-15',
      topic: 'schema',
      engine: 'mssql',
      title: 'NVARCHAR vs VARCHAR and UTF-8 / Unicode',
      q: 'Why does inserting Japanese or emoji characters into a SQL Server `VARCHAR(50)` column with a legacy Latin1 collation turn them into `???`?',
      options: [
        'SQL Server requires MAX length for non-ASCII text',
        'The table must be in FULL recovery model for Unicode',
        'Legacy single-byte VARCHAR collations cannot map characters outside their code page; use NVARCHAR (or a _UTF8 collation) and N\'...\' string literals',
        'VARCHAR columns only accept digits and hyphens'
      ],
      answer: 2,
      because: 'Without Unicode (`NVARCHAR` or SQL Server 2019+ `_UTF8` collations) and the `N\'...\'` national string prefix, T-SQL converts characters using the database code page, replacing unmappable glyphs with `?`.'
    },
    {
      id: 'c:sch-16',
      topic: 'schema',
      engine: 'mssql',
      title: 'XACT_ABORT ON for multi-statement transactions',
      q: 'Why do production SQL Server stored procedures commonly set `SET XACT_ABORT ON;` at the top of an explicit transaction?',
      options: [
        'It commits every statement automatically regardless of BEGIN TRAN',
        'It disables locking during INSERT statements',
        'It prevents deadlock victim selection',
        'With XACT_ABORT OFF, many runtime errors only abort the single failing statement and leave the transaction open; XACT_ABORT ON guarantees the entire batch rolls back cleanly'
      ],
      answer: 3,
      because: 'By default (`XACT_ABORT OFF`), certain T-SQL errors leave `@@TRANCOUNT > 0` with partial work uncommitted; `SET XACT_ABORT ON` automatically dooms/rolls back the whole transaction on error.'
    },
    {
      id: 'c:sch-17',
      topic: 'schema',
      engine: 'mssql',
      title: 'Filtered unique indexes for nullable columns',
      q: 'In SQL Server, a standard `UNIQUE` constraint rejects a second row with `NULL` in `external_id`. How do you allow multiple `NULL`s while enforcing uniqueness on non-NULL values?',
      options: [
        'CREATE UNIQUE NONCLUSTERED INDEX IX_ExternalId ON dbo.Users(external_id) WHERE external_id IS NOT NULL;',
        'ALTER TABLE dbo.Users ADD UNIQUE NULLS DISTINCT (external_id);',
        'Use a CHECK constraint instead of an index',
        'Change the column type to VARCHAR(MAX)'
      ],
      answer: 0,
      because: 'Unlike PostgreSQL, SQL Server treats two `NULL`s as equal in a standard `UNIQUE` constraint; a filtered unique index `WHERE col IS NOT NULL` enforces uniqueness only on populated rows.'
    },
    {
      id: 'c:sch-18',
      topic: 'schema',
      engine: 'mssql',
      title: 'DATETIME2 vs DATETIME precision and range',
      q: 'Why does Microsoft recommend `DATETIME2` over legacy `DATETIME` for new SQL Server schemas?',
      options: [
        'DATETIME cannot store hours or minutes',
        'DATETIME2 supports 100-nanosecond accuracy, full 0001–9999 year range, uses less storage at lower precision, and avoids DATETIME’s 3.33 ms rounding quirk',
        'DATETIME2 automatically converts local time to UTC',
        'DATETIME is restricted to temp tables'
      ],
      answer: 1,
      because: 'Legacy `DATETIME` rounds fractional seconds to `.000`, `.003`, or `.007` increments and starts at 1753; `DATETIME2` is ANSI-compliant, accurate, and compact.'
    },
    {
      id: 'c:sch-19',
      topic: 'schema',
      engine: 'mssql',
      title: 'TRUNCATE TABLE vs DELETE logging and IDENTITY',
      q: 'How does `TRUNCATE TABLE dbo.StagingLogs` differ from `DELETE FROM dbo.StagingLogs` in SQL Server?',
      options: [
        'TRUNCATE fires AFTER DELETE triggers for every row',
        'DELETE resets the IDENTITY seed back to its initial value automatically',
        'TRUNCATE deallocates entire data pages with minimal logging, resets the IDENTITY counter, cannot target FK-referenced tables, and does not fire row DELETE triggers',
        'TRUNCATE cannot be rolled back even inside BEGIN TRAN'
      ],
      answer: 2,
      because: '`TRUNCATE TABLE` is a minimally logged page-deallocation operation (still transactional in SQL Server if wrapped in `BEGIN TRAN`), resets identity, and requires no referencing foreign keys.'
    },
    {
      id: 'c:sch-20',
      topic: 'schema',
      engine: 'mssql',
      title: 'Resolving orphaned SQL Server users after restore',
      q: 'After restoring a database onto a different SQL Server instance, a login exists on the server, yet queries fail because the database user’s SID no longer matches. Which T-SQL fixes it?',
      options: [
        'GRANT CONNECT TO PUBLIC;',
        'RESTORE LOGIN WITH REPLACE;',
        'EXEC sp_changedbowner;',
        'ALTER USER AppUser WITH LOGIN = AppLogin;'
      ],
      answer: 3,
      because: '`ALTER USER <db_user> WITH LOGIN = <server_login>` re-links the database user’s SID to the destination server login (replacing deprecated `sp_change_users_login`).'
    },

    // --- Security & Privileges (+20) ---
    {
      id: 'c:sec-01',
      topic: 'security',
      engine: 'postgres',
      title: 'CREATE ROLE vs CREATE USER default login attribute',
      q: 'In PostgreSQL, what is the exact difference between `CREATE ROLE app_svc;` and `CREATE USER app_svc;`?',
      options: [
        'CREATE USER grants LOGIN by default, whereas CREATE ROLE creates a NOLOGIN role unless LOGIN is specified',
        'CREATE USER automatically grants SUPERUSER',
        'CREATE ROLE can own tables while CREATE USER cannot',
        'CREATE USER is database-scoped and CREATE ROLE is cluster-wide'
      ],
      answer: 0,
      because: '`CREATE USER` is an alias for `CREATE ROLE ... WITH LOGIN`; using `NOLOGIN` group roles for privilege bundles and `LOGIN` roles for principals keeps RBAC tidy.'
    },
    {
      id: 'c:sec-02',
      topic: 'security',
      engine: 'postgres',
      title: 'Revoking default PUBLIC CREATE in PostgreSQL < 15 vs 15+',
      q: 'On older PostgreSQL clusters before v15, why was `REVOKE CREATE ON SCHEMA public FROM PUBLIC;` a critical hardening step?',
      options: [
        'PUBLIC defaulted to SUPERUSER on tables',
        'Any authenticated role could create objects inside public and potentially shadow functions via search_path',
        'PUBLIC allowed unauthenticated network connections without passwords',
        'It blocked pg_dump from reading system catalogs'
      ],
      answer: 1,
      because: 'PostgreSQL 15 changed the default so only the database owner holds `CREATE` on `public`; on earlier versions or migrated databases, explicitly revoke `CREATE` from `PUBLIC`.'
    },
    {
      id: 'c:sec-03',
      topic: 'security',
      engine: 'postgres',
      title: 'ALTER DEFAULT PRIVILEGES scope',
      q: 'An admin runs `ALTER DEFAULT PRIVILEGES IN SCHEMA app GRANT SELECT ON TABLES TO ro_role;`, yet new tables created later by `deploy_bot` are still unreadable by `ro_role`. Why?',
      options: [
        'ALTER DEFAULT PRIVILEGES only affects views, not tables',
        'ro_role needs CREATE ON SCHEMA app as well',
        'Default privileges apply only to objects created by the role executing ALTER DEFAULT PRIVILEGES unless FOR ROLE deploy_bot is specified',
        'Default privileges expire after 24 hours'
      ],
      answer: 2,
      because: '`ALTER DEFAULT PRIVILEGES FOR ROLE <creator_role> IN SCHEMA ...` must name the role that actually runs `CREATE TABLE` (such as a migration/deployment role).'
    },
    {
      id: 'c:sec-04',
      topic: 'security',
      engine: 'postgres',
      title: 'Column-level SELECT privileges',
      q: 'How can a PostgreSQL DBA let `support_team` query `id`, `name`, and `plan` from `customers` while hiding `ssn_hash` without creating a separate view?',
      options: [
        'REVOKE SELECT ON customers.ssn_hash FROM support_team;',
        'ALTER TABLE customers HIDE COLUMN ssn_hash;',
        'GRANT MASKED SELECT ON customers TO support_team;',
        'REVOKE ALL ON customers FROM support_team; then GRANT SELECT (id, name, plan) ON customers TO support_team;'
      ],
      answer: 3,
      because: 'PostgreSQL supports column-level `GRANT SELECT (col1, col2, ...) ON table TO role`, provided table-wide `SELECT` is not also granted to that role or `PUBLIC`.'
    },
    {
      id: 'c:sec-05',
      topic: 'security',
      engine: 'postgres',
      title: 'pg_hba.conf trust vs scram-sha-256',
      q: 'Why must production `pg_hba.conf` entries replace `trust` and legacy `md5` with `scram-sha-256`?',
      options: [
        'trust skips password checks entirely, while scram-sha-256 uses salted challenge-response hashing resistant to replay and rainbow tables',
        'scram-sha-256 compresses network packets automatically',
        'md5 disables TLS certificates on port 5432',
        'trust only permits SSL connections'
      ],
      answer: 0,
      because: '`trust` lets anyone claiming a role connect with zero authentication; `scram-sha-256` provides strong per-user salted challenge-response authentication.'
    },
    {
      id: 'c:sec-06',
      topic: 'security',
      engine: 'postgres',
      title: 'Enforcing Row-Level Security for table owners',
      q: 'You enable RLS on `tenant_docs` and test queries while connected as the table’s owner role, and all tenants’ rows still appear. Why?',
      options: [
        'RLS only blocks INSERT and DELETE, not SELECT',
        'Table owners (and superusers/BYPASSRLS roles) bypass RLS by default unless ALTER TABLE ... FORCE ROW LEVEL SECURITY is applied',
        'RLS requires restarting PostgreSQL to take effect',
        'Policies only apply inside stored procedures'
      ],
      answer: 1,
      because: 'Use non-owner application roles in production and add `FORCE ROW LEVEL SECURITY` if the table owner must also obey policies (note superusers and `BYPASSRLS` always bypass RLS).'
    },
    {
      id: 'c:sec-07',
      topic: 'security',
      engine: 'postgres',
      title: 'Built-in monitoring roles (pg_read_all_stats)',
      q: 'What is the least-privilege way to let an observability agent inspect `pg_stat_activity` query text and `pg_stat_statements` without granting `SUPERUSER`?',
      options: [
        'GRANT ALL ON ALL TABLES IN SCHEMA pg_catalog TO monitor;',
        'ALTER ROLE monitor WITH CREATEDB CREATEROLE;',
        'GRANT pg_read_all_stats TO monitor; (or pg_monitor)',
        'Set track_activities = off in postgresql.conf'
      ],
      answer: 2,
      because: 'Predefined roles like `pg_monitor` and `pg_read_all_stats` expose cluster telemetry without granting superuser file/OS control.'
    },
    {
      id: 'c:sec-08',
      topic: 'security',
      engine: 'postgres',
      title: 'Non-superuser copy with pg_read_server_files vs \\copy',
      q: 'A non-superuser developer tries `COPY sales FROM \'/tmp/sales.csv\'` and gets `permission denied`. What client-side alternative streams from their workstation securely without server filesystem privileges?',
      options: [
        'SET ROLE pg_execute_server_program;',
        'TRUNCATE pg_hba_file_rules;',
        'VACUUM FULL sales;',
        'psql’s \\copy meta-command, which reads the local client file over the SQL connection'
      ],
      answer: 3,
      because: 'Server-side `COPY` reads files on the DB host (restricted to superusers or `pg_read_server_files`), while `psql` `\\copy` streams data from the client machine under ordinary `INSERT` permissions.'
    },
    {
      id: 'c:sec-09',
      topic: 'security',
      engine: 'postgres',
      title: 'TLS sslmode=verify-full protection',
      q: 'In PostgreSQL libpq connection strings, what does `sslmode=verify-full` protect against that `sslmode=require` does not?',
      options: [
        'Man-in-the-middle attacks using rogue or mismatched server certificates, because verify-full validates both CA trust and server hostname',
        'Weak user passwords in pg_shadow',
        'SQL injection in dynamic queries',
        'Unindexed sequential scans'
      ],
      answer: 0,
      because: '`sslmode=require` encrypts traffic without verifying certificate authenticity or hostname; `verify-full` validates both the trusted CA chain and the certificate’s SAN/CN.'
    },
    {
      id: 'c:sec-10',
      topic: 'security',
      engine: 'postgres',
      title: 'pg_audit vs log_statement',
      q: 'Why does `log_statement = \'all\'` sometimes fall short for compliance compared to `pgaudit`?',
      options: [
        'log_statement cannot log CREATE TABLE commands',
        'log_statement records raw statement text without breaking down the exact internal objects/privileges touched (like views or functions); pgaudit logs structured object-level audit trails',
        'log_statement deletes older logs after 1 hour',
        'pgaudit encrypts every table row'
      ],
      answer: 1,
      because: '`pgaudit` integrates with the executor to emit structured audit entries showing the exact tables, roles, and statement classes accessed.'
    },
    {
      id: 'c:sec-11',
      topic: 'security',
      engine: 'postgres',
      title: 'Role membership INHERIT vs NOINHERIT',
      q: 'If `CREATE ROLE alice LOGIN NOINHERIT;` is granted membership in `db_admin`, how does Alice exercise `db_admin` privileges?',
      options: [
        'Alice receives db_admin privileges immediately upon login',
        'Alice can never use db_admin privileges',
        'Alice runs as low-privilege by default and must explicitly execute `SET ROLE db_admin;` when elevation is needed',
        'Alice must reconnect on port 5433'
      ],
      answer: 2,
      because: '`NOINHERIT` keeps day-to-day queries running at minimal privilege until the session explicitly elevates via `SET ROLE` (sudo-like guardrails).'
    },
    {
      id: 'c:sec-12',
      topic: 'security',
      engine: 'postgres',
      title: 'Connection caps and expiry per role',
      q: 'How can a DBA prevent a contractor login role `temp_analyst` from exhausting all server connections and ensure access automatically stops on a set date?',
      options: [
        'Set max_connections = 5 globally in postgresql.conf',
        'Add a BEFORE INSERT trigger on pg_stat_activity',
        'Set statement_timeout = \'1s\'',
        'ALTER ROLE temp_analyst CONNECTION LIMIT 5 VALID UNTIL \'2026-12-31\';'
      ],
      answer: 3,
      because: 'PostgreSQL roles support per-role `CONNECTION LIMIT` and `VALID UNTIL` timestamps directly in catalog metadata.'
    },
    {
      id: 'c:sec-13',
      topic: 'security',
      engine: 'mssql',
      title: 'Server logins vs database users',
      q: 'In SQL Server security architecture, what is the distinction between a Server Login and a Database User?',
      options: [
        'A Login authenticates access to the SQL Server instance (authentication), while a Database User maps that principal inside a specific database for object permissions (authorization)',
        'A Database User grants access to all databases automatically, while a Login only sees master',
        'Logins are only for Windows AD accounts and Database Users are only for SQL passwords',
        'There is no distinction; both names are synonyms'
      ],
      answer: 0,
      because: 'Logins live in `master` for instance authentication, while database users live inside each user database and hold schema/table roles and permissions.'
    },
    {
      id: 'c:sec-14',
      topic: 'security',
      engine: 'mssql',
      title: 'Contained database users for AG/DR portability',
      q: 'Why do DBAs configure `CREATE USER AppUser WITH PASSWORD = \'...\'` inside a partially contained SQL Server database?',
      options: [
        'It gives the user sysadmin rights across all nodes',
        'Authentication credentials travel inside the user database itself rather than master, simplifying failover and migrations across instances',
        'It disables password complexity rules',
        'It bypasses TLS encryption requirements'
      ],
      answer: 1,
      because: 'Contained database users authenticate directly against the user database without needing matching logins in `master` on every Availability Group replica.'
    },
    {
      id: 'c:sec-15',
      topic: 'security',
      engine: 'mssql',
      title: 'Schema-level vs database-wide GRANT',
      q: 'To let a reporting user read and execute objects only inside the `reporting` schema (not `hr` or `finance`) in SQL Server, what is best practice?',
      options: [
        'Add the user to db_datareader',
        'Add the user to db_owner',
        'GRANT SELECT, EXECUTE ON SCHEMA::reporting TO ReportingRole;',
        'Set TRUSTWORTHY ON on the database'
      ],
      answer: 2,
      because: 'Fixed role `db_datareader` exposes every table in every schema of the database; schema-scoped grants restrict reads/executes strictly to `reporting`.'
    },
    {
      id: 'c:sec-16',
      topic: 'security',
      engine: 'mssql',
      title: 'Avoiding TRUSTWORTHY ON risks',
      q: 'Why is setting `ALTER DATABASE AppDB SET TRUSTWORTHY ON` discouraged as a fix for cross-database or CLR permission needs?',
      options: [
        'It prevents differential backups from running',
        'It turns off Row-Level Security globally',
        'It forces the database into SINGLE_USER mode',
        'A database’s db_owner could escalate privileges to server sysadmin via dbo-owned EXECUTE AS OWNER modules; signing modules with a certificate is much safer'
      ],
      answer: 3,
      because: '`TRUSTWORTHY ON` expands a database owner’s module execution trust boundary to the entire SQL Server instance; certificate-based module signing grants narrow permissions instead.'
    },
    {
      id: 'c:sec-17',
      topic: 'security',
      engine: 'mssql',
      title: 'Dynamic Data Masking (DDM) limitations',
      q: 'A user has `SELECT` on `Customers` (with an email mask on `Email`) and is allowed to run ad-hoc `WHERE` queries. Why shouldn’t Dynamic Data Masking replace real access control or encryption?',
      options: [
        'DDM only masks displayed output; users with arbitrary SELECT/WHERE access can infer values via predicates or brute-force filters unless UNMASK is properly restricted',
        'DDM blocks all ORDER BY clauses on masked columns',
        'DDM permanently overwrites the underlying disk pages',
        'DDM only applies to sysadmin accounts'
      ],
      answer: 0,
      because: 'Dynamic Data Masking is a presentation-layer obfuscation tool, not cryptographic protection; users who can submit arbitrary `WHERE` clauses can probe values via inference.'
    },
    {
      id: 'c:sec-18',
      topic: 'security',
      engine: 'mssql',
      title: 'Always Encrypted client-side protection',
      q: 'What threat does SQL Server `Always Encrypted` mitigate that Transparent Data Encryption (TDE) alone does not?',
      options: [
        'Lost backup tapes being restored by someone without the backup certificate',
        'High-privileged DBAs or sysadmins viewing plaintext sensitive columns in memory or via SELECT, because column encryption keys stay with the client driver',
        'Missing foreign keys on customer tables',
        'SQL syntax errors in stored procedures'
      ],
      answer: 1,
      because: 'TDE encrypts data at rest on disk/backups, whereas DBAs still see plaintext inside SQL Server; `Always Encrypted` keeps keys on the trusted client so the database engine never holds plaintext.'
    },
    {
      id: 'c:sec-19',
      topic: 'security',
      engine: 'mssql',
      title: 'EXECUTE AS vs Ownership Chaining',
      q: 'Why does calling a stored procedure in `dbo` that reads a `dbo` table succeed for a user who only has `EXECUTE` on the procedure and no direct `SELECT` on the table?',
      options: [
        'EXECUTE implies db_datareader across the database',
        'Stored procedures always run under sysadmin credentials',
        'Ownership chaining: when both the procedure and referenced table share the same owner, SQL Server skips permission checks on the underlying table',
        'SQL Server disables permission checking for views and procedures'
      ],
      answer: 2,
      because: 'Ownership chaining enables safe encapsulation: users can execute vetted stored procedures without receiving direct table `SELECT`/`INSERT`/`DELETE` rights.'
    },
    {
      id: 'c:sec-20',
      topic: 'security',
      engine: 'mssql',
      title: 'Checking effective permissions cleanly',
      q: 'Which T-SQL system function shows the exact effective permissions a principal has on a securable like `OBJECT::dbo.Invoices`?',
      options: [
        'SELECT * FROM sys.triggers;',
        'DBCC USEROPTIONS;',
        'SELECT SUSER_SNAME();',
        'SELECT * FROM fn_my_permissions(\'dbo.Invoices\', \'OBJECT\');'
      ],
      answer: 3,
      because: '`fn_my_permissions` (optionally combined with `EXECUTE AS USER = \'...\'`) returns the resolved net permissions after combining role grants and explicit denials.'
    },

    // --- Backup & Recovery (+20) ---
    {
      id: 'c:rec-01',
      topic: 'recovery',
      engine: 'postgres',
      title: 'pg_dump vs physical base backups',
      q: 'When recovering a single accidentally dropped table cleanly into a test database or across major PostgreSQL versions, which tool is ideal?',
      options: [
        'pg_dump / pg_restore (logical dump), especially in custom (-Fc) or directory (-Fd) format',
        'Copying raw PGDATA files with cp while Postgres is running',
        'pg_basebackup without WAL archiving',
        'TRUNCATE followed by CHECKPOINT'
      ],
      answer: 0,
      because: '`pg_dump -Fc` produces a portable, transactional logical snapshot that supports selective table restoration (`pg_restore -t ...`) and major-version upgrades.'
    },
    {
      id: 'c:rec-02',
      topic: 'recovery',
      engine: 'postgres',
      title: 'Custom format (-Fc) selective restore',
      q: 'Why is `pg_dump -Fc mydb -f mydb.dump` preferred over plain SQL dumps for production logical backups?',
      options: [
        'Plain SQL dumps cannot back up indexes',
        'Custom format is compressed, supports parallel pg_restore (-j), and allows restoring single tables or schemas without editing huge SQL files',
        'Custom format enables continuous Point-in-Time Recovery without WAL',
        'Custom format locks every table for 10 minutes after completion'
      ],
      answer: 1,
      because: 'The custom archive format works with `pg_restore` flags like `-j`, `-t`, `-n`, and `--list`, making targeted restores fast and safe.'
    },
    {
      id: 'c:rec-03',
      topic: 'recovery',
      engine: 'postgres',
      title: 'Consistent snapshots during pg_dump',
      q: 'Does a running `pg_dump` read inconsistent half-written data if applications keep inserting/updating during the backup?',
      options: [
        'Yes, unless you stop PostgreSQL first',
        'Yes, unless you pass --lock-all-tables',
        'No — pg_dump opens a REPEATABLE READ transaction snapshot so the entire dump reflects one consistent point in time while normal writes continue',
        'Only foreign keys are excluded from the snapshot'
      ],
      answer: 2,
      because: 'PostgreSQL MVCC lets `pg_dump` capture a single transactional snapshot without blocking normal reads/writes (except brief metadata locks at start).'
    },
    {
      id: 'c:rec-04',
      topic: 'recovery',
      engine: 'postgres',
      title: 'pg_dumpall for cluster-wide globals',
      q: 'After restoring a single database with `pg_restore`, the restore prints errors about missing roles. Which command backs up cluster-wide roles and tablespaces?',
      options: [
        'pg_dump --with-users',
        'psql -c "\\du > roles.sql"',
        'pg_rewind --globals',
        'pg_dumpall --globals-only'
      ],
      answer: 3,
      because: 'Roles and tablespaces are cluster-global objects outside individual databases; `pg_dumpall --globals-only` exports them separately.'
    },
    {
      id: 'c:rec-05',
      topic: 'recovery',
      engine: 'postgres',
      title: 'Point-in-Time Recovery (PITR) prerequisites',
      q: 'What two components are required to restore a PostgreSQL cluster to an arbitrary timestamp like `14:22:00 UTC` (just before an accidental `DROP TABLE`)?',
      options: [
        'A physical base backup (e.g., pg_basebackup) plus a continuous archive of WAL segments covering from the backup start up to the target time',
        'A plain SQL pg_dump file and autovacuum logs',
        'Only pg_stat_statements history',
        'Running VACUUM FULL right before the restore'
      ],
      answer: 0,
      because: 'Physical PITR replays archived WAL records atop a base backup (`pg_basebackup` / pgBackRest) until `recovery_target_time` (or LSN/xid) is reached.'
    },
    {
      id: 'c:rec-06',
      topic: 'recovery',
      engine: 'postgres',
      title: 'WAL retention and replication slot disk exhaustion',
      q: 'A standby replica disconnects for 3 days, and the primary PostgreSQL server’s `pg_wal` directory fills the disk and crashes. What caused WAL segments not to recycle?',
      options: [
        'autovacuum_max_workers was set too high',
        'An inactive physical replication slot (without max_slot_wal_keep_size) held back WAL recycling while waiting for the missing standby',
        'shared_buffers overflowed onto pg_wal',
        'Checkpoints were running too frequently'
      ],
      answer: 1,
      because: 'PostgreSQL retains all WAL required by active or inactive replication slots; monitor inactive slots and configure `max_slot_wal_keep_size` to cap disk exposure.'
    },
    {
      id: 'c:rec-07',
      topic: 'recovery',
      engine: 'postgres',
      title: 'pg_rewind after split-brain failover',
      q: 'After promoting a standby to primary, you want to rejoin the old primary as a standby without re-copying a 2 TB base backup. When can `pg_rewind` synchronize it?',
      options: [
        'Whenever pg_dump was taken recently',
        'Only if both nodes run in memory-only mode',
        'When wal_log_hints = on (or data checksums are enabled) and the required WAL since divergence is still available',
        'Only when tables have zero foreign keys'
      ],
      answer: 2,
      because: '`pg_rewind` rolls back only changed blocks on the old primary after timeline divergence, requiring either data checksums or `wal_log_hints = on` plus retained WAL.'
    },
    {
      id: 'c:rec-08',
      topic: 'recovery',
      engine: 'postgres',
      title: 'Transaction ID (XID) wraparound emergency',
      q: 'PostgreSQL logs warnings that a database is approaching `autovacuum_freeze_max_age` and could refuse writes to prevent XID wraparound. What operation fixes this?',
      options: [
        'Restarting PostgreSQL with fsync = off',
        'Running CHECKPOINT manually',
        'Dropping and recreating pg_wal',
        'Running VACUUM (or VACUUM FREEZE) on the tables with oldest relfrozenxid so old tuple XIDs are frozen'
      ],
      answer: 3,
      because: 'PostgreSQL uses 32-bit modulo transaction IDs; vacuum freezing marks older committed tuples as permanently visible (`FrozenXID`), advancing `datfrozenxid` safely.'
    },
    {
      id: 'c:rec-09',
      topic: 'recovery',
      engine: 'postgres',
      title: 'Never delete files inside pg_wal manually',
      q: 'Disk space is 99% full on `/var/lib/postgresql/data/pg_wal`. Why should an administrator NEVER run `rm` on old files inside `pg_wal`?',
      options: [
        'Deleting active or uncheckpointed WAL breaks crash recovery and can corrupt the entire cluster on restart; instead clear failed archive_command/stale slots or free space elsewhere',
        'Deleting pg_wal only erases table statistics',
        'PostgreSQL regenerates missing WAL segments automatically from indexes',
        'pg_wal only stores temporary sort files'
      ],
      answer: 0,
      because: 'Manually removing files from `pg_wal` destroys durability guarantees; fix blocked `archive_command` or orphaned replication slots (or use `pg_archivecleanup` only on archive destinations, never live `pg_wal`).'
    },
    {
      id: 'c:rec-10',
      topic: 'recovery',
      engine: 'postgres',
      title: 'Data checksums vs silent storage bit-rot',
      q: 'Why do production DBAs enable data checksums (`initdb --data-checksums` or `pg_checksums --enable`) on PostgreSQL clusters?',
      options: [
        'They compress heap pages by 50%',
        'They detect silent disk or storage corruption when pages are read back, before corrupted data propagates into backups',
        'They replace the need for WAL archiving',
        'They speed up sequential scans on SSDs'
      ],
      answer: 1,
      because: 'Data checksums verify every 8 KB page on read against its stored checksum, surfacing failing disks immediately.'
    },
    {
      id: 'c:rec-11',
      topic: 'recovery',
      engine: 'postgres',
      title: 'PostgreSQL 12+ recovery.signal vs standby.signal',
      q: 'In PostgreSQL 12 and later, how do you distinguish an instance booting for Point-in-Time Recovery (which should promote to read-write when done) from a continuous streaming standby?',
      options: [
        'Both use recovery.conf in PGDATA',
        'Both use standby.conf in /etc',
        'Create recovery.signal for PITR (removed automatically upon promotion), vs standby.signal for a continuous replica',
        'Set recovery_mode = standby in pg_hba.conf'
      ],
      answer: 2,
      because: 'PG 12+ moved recovery parameters into `postgresql.conf` and uses zero-byte trigger files `recovery.signal` (PITR) and `standby.signal` (continuous replication).'
    },
    {
      id: 'c:rec-12',
      topic: 'recovery',
      engine: 'postgres',
      title: 'Synchronous vs asynchronous replication RPO',
      q: 'Which replication setting guarantees zero committed data loss (RPO = 0) on a clean failover, at the cost of waiting for network acknowledgment per commit?',
      options: [
        'synchronous_commit = off',
        'archive_mode = off',
        'hot_standby = off',
        'synchronous_standby_names configured with synchronous_commit = on (or remote_apply)'
      ],
      answer: 3,
      because: 'With `synchronous_standby_names` set and `synchronous_commit >= on`, the primary waits until at least one listed standby flushes the commit WAL record before acknowledging the client.'
    },
    {
      id: 'c:rec-13',
      topic: 'recovery',
      engine: 'mssql',
      title: 'SQL Server NORECOVERY vs RECOVERY during multi-file restore',
      q: 'You need to restore a Full backup, the latest Differential backup, and 3 Log backups in sequence. Which option MUST be used on the Full, Differential, and first 2 Log backups?',
      options: [
        'WITH NORECOVERY (leaving the database restoring so subsequent backups can apply), then WITH RECOVERY on the final log backup',
        'WITH RECOVERY on every step',
        'WITH COPY_ONLY on the log backups',
        'WITH STANDBY only on the Full backup'
      ],
      answer: 0,
      because: '`WITH RECOVERY` runs crash recovery and opens the database, breaking the restore chain for any later backups; keep `WITH NORECOVERY` until the final restore step.'
    },
    {
      id: 'c:rec-14',
      topic: 'recovery',
      engine: 'mssql',
      title: 'Tail-log backup before restoring a damaged DB',
      q: 'A user accidentally drops rows in `SalesDB` at 10:15 AM. You have a 2:00 AM Full backup and hourly Log backups up to 10:00 AM. What must you take FIRST before running `RESTORE DATABASE`?',
      options: [
        'Shrink the transaction log with DBCC SHRINKFILE',
        'Take a tail-log backup (`BACKUP LOG SalesDB TO ... WITH NO_TRUNCATE` or `WITH NORECOVERY`) to capture commits between 10:00 and 10:15',
        'Switch the database to SIMPLE recovery',
        'Run DBCC CHECKDB WITH REPAIR_ALLOW_DATA_LOSS'
      ],
      answer: 1,
      because: 'Without a tail-log backup first, overwriting the database loses every committed transaction since the last scheduled log backup (`10:00–10:15`).'
    },
    {
      id: 'c:rec-15',
      topic: 'recovery',
      engine: 'mssql',
      title: 'Differential backup LSN reset vs incremental log',
      q: 'How do SQL Server differential backups differ from transaction log backups?',
      options: [
        'Differentials only capture changes since the previous differential backup',
        'Log backups require SIMPLE recovery while differentials require FULL recovery',
        'Each differential backup is cumulative since the last non-COPY_ONLY Full backup (so you only restore the latest differential), whereas log backups are incremental and every log in the chain is needed',
        'Differentials truncate the active transaction log'
      ],
      answer: 2,
      because: 'You only need the base Full backup + the single latest Differential + subsequent Log backups since that Differential.'
    },
    {
      id: 'c:rec-16',
      topic: 'recovery',
      engine: 'mssql',
      title: 'Point-in-time STOPAT syntax in RESTORE LOG',
      q: 'When restoring a sequence of SQL Server log backups up to `2026-06-15T10:14:55`, which clause stops replay right before an accidental `DELETE` at 10:15:00?',
      options: [
        'WITH UNTIL_TIME = \'2026-06-15T10:14:55\'',
        'WITH RECOVERY_TARGET = \'10:14:55\'',
        'WITH STOP_BEFORE_MARK = \'DELETE\'',
        'WITH NORECOVERY, STOPAT = \'2026-06-15T10:14:55\' (and RECOVERY on the file containing the target time)'
      ],
      answer: 3,
      because: '`STOPAT` instructs SQL Server to stop replaying log records at the exact timestamp; pass `STOPAT` consistently across the log chain and end with `RECOVERY`.'
    },
    {
      id: 'c:rec-17',
      topic: 'recovery',
      engine: 'mssql',
      title: 'Restoring to a different server path with MOVE',
      q: 'Restoring a backup onto a dev server fails because the `.mdf`/`.ldf` drive letters (`E:\\Data\\...`) do not exist on dev. How do you relocate them during restore?',
      options: [
        'Inspect logical names with RESTORE FILELISTONLY, then use WITH MOVE \'LogicalName\' TO \'NewPhysicalPath\' for each file',
        'Rename the .bak file extension to .mdf',
        'Edit the binary header of the .bak file',
        'Pass WITH REPLACE ONLY'
      ],
      answer: 0,
      because: '`RESTORE FILELISTONLY` lists each logical file name inside the backup so `RESTORE DATABASE ... WITH MOVE` can map them to valid paths on the destination host.'
    },
    {
      id: 'c:rec-18',
      topic: 'recovery',
      engine: 'mssql',
      title: 'Full recovery log growth without log backups',
      q: 'A database in `FULL` recovery model fills its disk with a 200 GB `.ldf` transaction log even though nightly `FULL` backups run reliably. Why?',
      options: [
        'FULL backups automatically shrink the .ldf file',
        'In FULL recovery, neither checkpoints nor FULL backups truncate the transaction log; only BACKUP LOG frees reusable log VLFs',
        'SIMPLE recovery grows the log faster than FULL recovery',
        'The database needs DBCC CHECKDB to clear log entries'
      ],
      answer: 1,
      because: 'In `FULL` (and `BULK_LOGGED`) recovery, inactive log space cannot be reused until `BACKUP LOG` archives it—never break the chain by shrinking or switching to `SIMPLE` prematurely without understanding RPO.'
    },
    {
      id: 'c:rec-19',
      topic: 'recovery',
      engine: 'mssql',
      title: 'DBCC CHECKDB and corruption handling',
      q: 'What is the safest immediate response when `DBCC CHECKDB` reports page corruption (`Msg 824` or consistency errors) in a user table?',
      options: [
        'Immediately run DBCC CHECKDB WITH REPAIR_ALLOW_DATA_LOSS without checking backups',
        'Delete the .ldf file and restart SQL Server',
        'Check error details/backups first and restore clean backups (or single-page restore in Enterprise) before ever considering data-loss repair',
        'Rebuild the database in SIMPLE recovery'
      ],
      answer: 2,
      because: '`REPAIR_ALLOW_DATA_LOSS` literally deletes corrupted pages/rows to restore structural consistency; clean backup restore (or page-level restore) is always the primary recovery path.'
    },
    {
      id: 'c:rec-20',
      topic: 'recovery',
      engine: 'mssql',
      title: 'System databases: msdb vs master vs model',
      q: 'Which SQL Server system database stores SQL Agent jobs, backup/restore history, and Database Mail profiles (making its regular backup vital for DR)?',
      options: [
        'tempdb',
        'model',
        'ResourceDB',
        'msdb'
      ],
      answer: 3,
      because: '`master` holds instance logins/config/databases, `model` is the template for new databases, `tempdb` is recreated at startup, and `msdb` holds Agent jobs and backup history.'
    },

    // --- Performance & Plans (+20) ---
    {
      id: 'c:prf-01',
      topic: 'performance',
      engine: 'postgres',
      title: 'EXPLAIN vs EXPLAIN (ANALYZE, BUFFERS)',
      q: 'Why does `EXPLAIN (ANALYZE, BUFFERS)` provide far better diagnostic evidence than plain `EXPLAIN`?',
      options: [
        'EXPLAIN only shows estimated planner costs, whereas EXPLAIN (ANALYZE, BUFFERS) actually executes the query, exposes estimation errors (est vs actual rows), and shows shared buffer hits vs disk reads',
        'Plain EXPLAIN executes the query without returning results',
        'BUFFERS automatically creates missing indexes',
        'ANALYZE rewrites slow subqueries into CTEs'
      ],
      answer: 0,
      because: 'Comparing estimated vs actual rows catches stale statistics, and `BUFFERS` reveals real I/O (`shared hit` vs `read` vs `temp read/written`). Wrap DML in `BEGIN; EXPLAIN ANALYZE ...; ROLLBACK;` when testing writes.'
    },
    {
      id: 'c:prf-02',
      topic: 'performance',
      engine: 'postgres',
      title: 'Composite B-tree index column order',
      q: 'Queries filter `WHERE tenant_id = $1 AND created_at >= $2`. Why is `(tenant_id, created_at)` usually much faster than `(created_at, tenant_id)`?',
      options: [
        'B-tree indexes cannot include timestamp columns first',
        'Equality predicates should lead range predicates so the engine seeks directly into one tenant’s contiguous range of created_at values',
        'PostgreSQL hashes the first index column automatically',
        'Range columns first require twice as much RAM'
      ],
      answer: 1,
      because: 'Place equality predicates (`=`) ahead of range predicates (`>=`, `<`, `BETWEEN`) in composite B-tree keys so the index narrows cleanly on both columns.'
    },
    {
      id: 'c:prf-03',
      topic: 'performance',
      engine: 'postgres',
      title: 'Non-sargable predicates on indexed columns',
      q: 'Table `orders` has a B-tree index on `created_at`, yet `WHERE date_trunc(\'day\', created_at) = \'2026-06-01\'` performs a full `Seq Scan`. Why?',
      options: [
        'B-tree indexes ignore date equality queries',
        'date_trunc forces parallel workers off',
        'Wrapping an indexed column in a function prevents standard B-tree index seeks; rewrite as a half-open range (`created_at >= \'2026-06-01\' AND created_at < \'2026-06-02\'`)',
        'Seq Scan is always faster than Index Scan for dates'
      ],
      answer: 2,
      because: 'Non-sargable expressions (`EXTRACT`, `LOWER(col)`, `col + 1`) hide raw column values from a plain B-tree index unless an expression index matches or the predicate is rewritten as a sargable range.'
    },
    {
      id: 'c:prf-04',
      topic: 'performance',
      engine: 'postgres',
      title: 'Leading wildcards vs trigram (pg_trgm) indexes',
      q: 'Why can’t a standard B-tree index accelerate `WHERE email LIKE \'%@example.com\'`, and what PostgreSQL index type solves arbitrary substring matching?',
      options: [
        'B-tree only indexes integers; use a HASH index',
        'LIKE disables all indexes; use LIMIT 10',
        'B-tree only indexes the last 8 characters of text',
        'B-tree sorts from left to right (only `prefix%` can use a B-tree with text_pattern_ops); a GIN/GiST index using pg_trgm (`gin_trgm_ops`) indexes trigrams for `%substring%` queries'
      ],
      answer: 3,
      because: 'A B-tree requires a known left prefix; `pg_trgm` breaks strings into 3-character trigrams so GIN/GiST accelerates leading-wildcard `LIKE` and `ILIKE` queries.'
    },
    {
      id: 'c:prf-05',
      topic: 'performance',
      engine: 'postgres',
      title: 'Index Only Scan and Heap Fetches via Visibility Map',
      q: 'An `EXPLAIN (ANALYZE)` plan shows `Index Only Scan`, yet `Heap Fetches: 450000` appears. What causes high heap fetches and how do you reduce them?',
      options: [
        'The table’s visibility map has many pages not marked all-visible; running VACUUM updates the visibility map so PostgreSQL skips heap lookups',
        'The index is corrupted and needs DROP TABLE',
        'work_mem is too large',
        'shared_buffers is larger than RAM'
      ],
      answer: 0,
      because: 'An Index Only Scan still checks the heap unless the visibility map confirms every tuple on that page is visible to all transactions—regular `VACUUM` keeps the visibility map current.'
    },
    {
      id: 'c:prf-06',
      topic: 'performance',
      engine: 'postgres',
      title: 'Concurrent index builds (CREATE INDEX CONCURRENTLY)',
      q: 'Why should you add indexes on busy live PostgreSQL tables with `CREATE INDEX CONCURRENTLY` rather than plain `CREATE INDEX`?',
      options: [
        'CONCURRENTLY builds the index in half the CPU time',
        'Plain CREATE INDEX acquires a SHARE lock blocking all INSERT/UPDATE/DELETE until finished; CONCURRENTLY builds in two passes without blocking concurrent writes',
        'CONCURRENTLY ignores duplicate values in UNIQUE indexes',
        'CONCURRENTLY runs automatically inside BEGIN ... COMMIT blocks'
      ],
      answer: 1,
      because: '`CREATE INDEX CONCURRENTLY` avoids write outages on large production tables (note it cannot run inside an explicit transaction block and leaves an `INVALID` index to drop/rebuild if it fails).'
    },
    {
      id: 'c:prf-07',
      topic: 'performance',
      engine: 'postgres',
      title: 'work_mem and external disk sorts/hash spills',
      q: '`EXPLAIN (ANALYZE, BUFFERS)` displays `Sort Method: external merge Disk: 84200kB`. Which PostgreSQL parameter governs per-operation sort/hash memory before spilling to temp disk?',
      options: [
        'maintenance_work_mem',
        'max_wal_size',
        'work_mem (allocated per sort/hash node per query, so tune carefully against max concurrent queries)',
        'effective_io_concurrency'
      ],
      answer: 2,
      because: 'Increasing `work_mem` allows sorts and hash joins to complete in RAM (`quicksort` / in-memory hash), remembering a single query with multiple sorts/workers can allocate `work_mem` multiple times.'
    },
    {
      id: 'c:prf-08',
      topic: 'performance',
      engine: 'postgres',
      title: 'JSONB containment (@>) with GIN indexes',
      q: 'Which index and operator pair lets PostgreSQL efficiently find documents containing `{"env": "prod", "tier": "db"}` inside a `jsonb` column `meta`?',
      options: [
        'B-tree index on (meta) with meta LIKE \'%prod%\'',
        'HASH index on (meta) with meta = \'{"env":"prod"}\'',
        'BRIN index on (meta) with meta::text ~ \'prod\'',
        'GIN index on (meta) (optionally jsonb_path_ops) queried with `meta @> \'{"env": "prod", "tier": "db"}\'`'
      ],
      answer: 3,
      because: 'GIN indexes on `jsonb` natively accelerate `@>` containment, `?` key-exists, and `?|` / `?&` operators (`jsonb_path_ops` makes smaller/faster GIN indexes specifically for `@>`).'
    },
    {
      id: 'c:prf-09',
      topic: 'performance',
      engine: 'postgres',
      title: 'BRIN indexes for huge append-only time-series tables',
      q: 'On a 500-million-row append-only sensor table ordered naturally by `recorded_at`, why might a `BRIN` index beat a `B-tree` index?',
      options: [
        'BRIN stores min/max summaries per block range, taking orders of magnitude less disk/RAM and minimal write overhead while skipping irrelevant blocks on time-range scans',
        'BRIN enforces primary key uniqueness faster than B-tree',
        'BRIN speeds up random point updates across UUID keys',
        'BRIN compresses JSON columns automatically'
      ],
      answer: 0,
      because: 'Block Range Indexes (`BRIN`) excel when column values correlate strongly with physical heap order (like append-only timestamps), keeping the index tiny (KB instead of tens of GB).'
    },
    {
      id: 'c:prf-10',
      topic: 'performance',
      engine: 'postgres',
      title: 'Correlated columns and CREATE STATISTICS',
      q: 'A table has `country = \'DE\'` and `city = \'Berlin\'`. Single-column histograms predict `0.05 * 0.01` rows instead of actual `0.01`, causing bad join plans. How do you fix planner correlation estimates?',
      options: [
        'Run REINDEX TABLE',
        'Create extended multivariate statistics with `CREATE STATISTICS ... (dependencies, ndistinct, mcv) ON country, city FROM addresses;` followed by `ANALYZE`',
        'Disable sequential scans with enable_seqscan = off globally',
        'Set random_page_cost = 100'
      ],
      answer: 1,
      because: 'By default PostgreSQL assumes column independence; extended statistics capture multi-column correlations (`dependencies`, `ndistinct`, `mcv`) so join cardinality estimates stay accurate.'
    },
    {
      id: 'c:prf-11',
      topic: 'performance',
      engine: 'postgres',
      title: 'Autovacuum bloat and dead tuple blocking',
      q: 'Autovacuum runs repeatedly on a busy table, yet dead tuples and table bloat keep climbing. What frequently blocks `VACUUM` from reclaiming dead row versions?',
      options: [
        'Too many B-tree indexes on integer columns',
        'Large shared_buffers cache',
        'Long-running transactions, idle-in-transaction sessions, or old prepared transactions/hot_standby_feedback holding back the global xmin horizon',
        'Using BIGINT primary keys'
      ],
      answer: 2,
      because: 'Vacuum cannot remove dead tuples still potentially visible to any open snapshot (`xmin` horizon); inspect `pg_stat_activity` (`backend_xmin`) and `pg_replication_slots` (`xmin`/`catalog_xmin`).'
    },
    {
      id: 'c:prf-12',
      topic: 'performance',
      engine: 'postgres',
      title: 'Connection pooling with PgBouncer vs max_connections',
      q: 'Why does raising PostgreSQL `max_connections` from 200 to 5,000 for microservices usually degrade throughput compared to placing PgBouncer in front of ~100–200 backend connections?',
      options: [
        'PostgreSQL crashes whenever max_connections exceeds 256',
        'PgBouncer bypasses SQL parsing completely',
        'PostgreSQL locks all tables whenever over 300 clients connect',
        'Each PostgreSQL backend is an OS process with memory overhead and snapshot/lock contention; transaction pooling keeps active CPU-bound backends bounded near core/IOPS capacity'
      ],
      answer: 3,
      because: 'Transaction-mode connection pooling (`PgBouncer`) multiplexes thousands of mostly-idle app sockets onto a compact pool of active Postgres backends.'
    },
    {
      id: 'c:prf-13',
      topic: 'performance',
      engine: 'mssql',
      title: 'Index Seek vs Index Scan vs Key Lookup',
      q: 'In a SQL Server execution plan, a fast `Nonclustered Index Seek` is paired with a `Key Lookup (Clustered)` running 200,000 times. What eliminates those expensive lookups?',
      options: [
        'Adding the selected non-key columns into the index’s `INCLUDE (...)` list to make it a covering index',
        'Converting the nonclustered index to a heap',
        'Running DBCC FREEPROCCACHE before every query',
        'Adding NOLOCK to every join'
      ],
      answer: 0,
      because: 'A `Key Lookup` jumps back to the clustered index (or `RID Lookup` to a heap) per row to fetch unindexed columns; `INCLUDE (...)` turns the index into a covering index.'
    },
    {
      id: 'c:prf-14',
      topic: 'performance',
      engine: 'mssql',
      title: 'Parameter sniffing symptoms and mitigations',
      q: 'A SQL Server stored procedure runs in 5 ms most of the day, then suddenly stalls for 45 seconds after a plan cache eviction when the first call passes a rare bulk tenant ID. What phenomenon is this?',
      options: [
        'Transaction log wraparound',
        'Parameter sniffing: the cached plan compiled for an atypical parameter value (high cardinality) is reused for small tenants, or vice versa',
        'Deadlock victim priority inversion',
        'TempDB autogrowth corruption'
      ],
      answer: 1,
      because: 'Mitigate skewed parameter sniffing via `OPTION (RECOMPILE)` (for low-frequency/complex reporting), `OPTIMIZE FOR UNKNOWN`, Query Store plan forcing, or separate procedures per code path.'
    },
    {
      id: 'c:prf-15',
      topic: 'performance',
      engine: 'mssql',
      title: 'Dangers of WITH (NOLOCK) in production reports',
      q: 'Why is sprinkling `WITH (NOLOCK)` (`READ UNCOMMITTED`) over financial or operational SQL Server queries hazardous?',
      options: [
        'NOLOCK acquires an exclusive table lock first',
        'NOLOCK doubles transaction log volume',
        'NOLOCK permits dirty reads of uncommitted/rolled-back data, phantom/missed rows during page splits, and transient Msg 601 scan errors; READ_COMMITTED_SNAPSHOT (RCSI) removes reader-writer blocking safely',
        'NOLOCK disables all nonclustered indexes'
      ],
      answer: 2,
      because: 'Enabling `READ_COMMITTED_SNAPSHOT` (RCSI) provides row-versioned snapshot consistency under `READ COMMITTED` without `NOLOCK`’s data corruption anomalies.'
    },
    {
      id: 'c:prf-16',
      topic: 'performance',
      engine: 'mssql',
      title: 'Query Store for regression detection',
      q: 'How does enabling SQL Server `Query Store` (`SET QUERY_STORE = ON`) help during performance incidents after a deployment or compatibility upgrade?',
      options: [
        'It caches full result sets in memory like Redis',
        'It automatically adds clustered indexes to heaps',
        'It strips WHERE clauses from slow queries',
        'It persists historical runtime stats and execution plans inside the user database across restarts, letting DBAs spot plan regressions and force a known-good plan'
      ],
      answer: 3,
      because: 'Unlike DMVs (`sys.dm_exec_query_stats`) which clear on restart/memory pressure, Query Store retains query plans and regression telemetry per database.'
    },
    {
      id: 'c:prf-17',
      topic: 'performance',
      engine: 'mssql',
      title: 'Updating statistics vs rebuilding all indexes',
      q: 'After a bulk import changes 30% of a table’s rows, query plans degrade due to stale row-count estimates. What targeted maintenance fixes cardinality without unnecessary index rebuild I/O?',
      options: [
        'UPDATE STATISTICS dbo.TableName (optionally WITH FULLSCAN or specific stat names)',
        'DBCC DROPCLEANBUFFERS',
        'ALTER DATABASE ... SET RECOVERY SIMPLE',
        'TRUNCATE TABLE dbo.TableName'
      ],
      answer: 0,
      because: 'Rebuilding indexes indiscriminately generates heavy log/I/O traffic (and isn’t needed purely for moderate fragmentation on SSDs); updating stale statistics directly restores accurate planner estimates.'
    },
    {
      id: 'c:prf-18',
      topic: 'performance',
      engine: 'mssql',
      title: 'Wait stats diagnosis (PAGEIOLATCH vs CXPACKET vs LCK_M)',
      q: 'In `sys.dm_os_wait_stats`, top waits are overwhelmingly `LCK_M_X` and `LCK_M_S`. What bottleneck is SQL Server experiencing?',
      options: [
        'Slow network card throughput to clients',
        'Blocking and lock contention between concurrent transactions (readers/writers waiting on locks)',
        'Missing CPU cores for query compilation',
        'Corrupted backup checksums'
      ],
      answer: 1,
      because: '`LCK_M_*` waits indicate lock blocking (investigate long open transactions, missing indexes on update predicates, or RCSI); `PAGEIOLATCH_*` signals storage/memory pressure, and `WRITELOG` points to log-flush latency.'
    },
    {
      id: 'c:prf-19',
      topic: 'performance',
      engine: 'mssql',
      title: 'TempDB spill and multiple data files',
      q: 'Why does a SQL Server execution plan show a yellow warning triangle on a Sort or Hash Match operator reading `Spilled to TempDB`, and what usually causes it?',
      options: [
        'The table has too many foreign keys',
        'Query Store is enabled',
        'The optimizer underestimated row counts and granted too little query workspace memory, forcing intermediate sort/hash buffers onto TempDB disk',
        'The database is in FULL recovery model'
      ],
      answer: 2,
      because: 'Memory grant spills stem from inaccurate cardinality estimates (stale stats, non-sargable predicates, multi-statement TVFs, or parameter sniffing).'
    },
    {
      id: 'c:prf-20',
      topic: 'performance',
      engine: 'mssql',
      title: 'Deadlock graph interpretation and reduction',
      q: 'Two concurrent transactions deadlock in SQL Server: Session 1 holds an X-lock on `Orders` and wants `OrderItems`, while Session 2 holds `OrderItems` and wants `Orders`. Which two steps reduce these deadlocks?',
      options: [
        'Increase lock_timeout to 0 and disable indexes',
        'Set MAXDOP = 1 globally and switch to SIMPLE recovery',
        'Wrap every SELECT in BEGIN TRAN ... WAITFOR DELAY',
        'Access tables in a consistent order across transactions, keep transactions short, and ensure foreign keys/join predicates are indexed so locks touch minimal rows'
      ],
      answer: 3,
      because: 'Consistent lock acquisition order prevents circular wait cycles, while proper indexes and brief transactions minimize the locked footprint.'
    }
  ];

  function topicForMission(m) {
    if (!m) return 'orientation';
    if (m.level <= 1) return 'orientation';
    if (m.level === 2) return 'schema';
    if (m.level === 3) return 'security';
    if (m.level === 4) return 'recovery';
    return 'performance';
  }

  function missionCards(missionsObj) {
    const all = [].concat((missionsObj && missionsObj.postgres) || [], (missionsObj && missionsObj.mssql) || []);
    return all
      .filter(m => m && m.diagnose && Array.isArray(m.diagnose.options) && m.diagnose.options.length >= 2)
      .map(m => ({
        id: 'm:' + m.id,
        missionId: m.id,
        engine: m.engine || 'postgres',
        level: m.level,
        topic: topicForMission(m),
        title: m.title,
        ticketId: m.ticket && m.ticket.id ? m.ticket.id : m.id,
        q: m.diagnose.q,
        options: m.diagnose.options.slice(),
        answer: m.diagnose.answer,
        because: m.diagnose.because || ''
      }));
  }

  function defaultSchedule() {
    return { cards: {} };
  }

  function cloneSchedule(schedule) {
    const out = { cards: {} };
    const src = schedule && schedule.cards && typeof schedule.cards === 'object' ? schedule.cards : {};
    for (const k of Object.keys(src)) {
      const e = src[k];
      if (e && typeof e === 'object') {
        out.cards[k] = {
          stage: Number.isFinite(e.stage) ? Math.max(0, Math.floor(e.stage)) : 0,
          dueAt: Number.isFinite(e.dueAt) ? e.dueAt : 0,
          lastReviewedAt: Number.isFinite(e.lastReviewedAt) ? e.lastReviewedAt : 0,
          lapses: Number.isFinite(e.lapses) ? Math.max(0, Math.floor(e.lapses)) : 0,
          streak: Number.isFinite(e.streak) ? Math.max(0, Math.floor(e.streak)) : 0
        };
      }
    }
    return out;
  }

  function syncSolvedToSchedule(schedule, solvedMap, now = Date.now()) {
    const next = cloneSchedule(schedule);
    const solved = solvedMap && typeof solvedMap === 'object' ? solvedMap : {};
    for (const id of Object.keys(solved)) {
      if (!solved[id]) continue;
      const cardId = id.startsWith('m:') ? id : 'm:' + id;
      if (!next.cards[cardId]) {
        next.cards[cardId] = {
          stage: 0,
          dueAt: now,
          lastReviewedAt: 0,
          lapses: 0,
          streak: 0
        };
      }
    }
    return next;
  }

  function recordReview(schedule, cardId, correct, now = Date.now()) {
    const next = cloneSchedule(schedule);
    const prev = next.cards[cardId] || { stage: 0, dueAt: now, lastReviewedAt: 0, lapses: 0, streak: 0 };
    if (correct) {
      const idx = Math.min(prev.stage, STAGES_DAYS.length - 1);
      const days = STAGES_DAYS[idx];
      next.cards[cardId] = {
        stage: Math.min(STAGES_DAYS.length, prev.stage + 1),
        dueAt: now + days * DAY_MS,
        lastReviewedAt: now,
        lapses: prev.lapses,
        streak: prev.streak + 1
      };
    } else {
      next.cards[cardId] = {
        stage: 0,
        dueAt: now + DAY_MS,
        lastReviewedAt: now,
        lapses: prev.lapses + 1,
        streak: 0
      };
    }
    return next;
  }

  function dueCards(schedule, solvedMap, missionsObj, now = Date.now(), engineFilter = 'all') {
    const solved = solvedMap && typeof solvedMap === 'object' ? solvedMap : {};
    const sched = syncSolvedToSchedule(schedule, solved, now);
    const cards = missionCards(missionsObj).filter(c => {
      if (!solved[c.missionId]) return false;
      if (engineFilter && engineFilter !== 'all' && c.engine !== engineFilter) return false;
      const entry = sched.cards[c.id];
      return !entry || entry.dueAt <= now;
    });
    cards.sort((a, b) => {
      const ea = sched.cards[a.id];
      const eb = sched.cards[b.id];
      const da = ea ? ea.dueAt : 0;
      const db = eb ? eb.dueAt : 0;
      if (da !== db) return da - db;
      return (eb ? eb.lapses : 0) - (ea ? ea.lapses : 0);
    });
    return cards.map(c => Object.assign({}, c, { entry: sched.cards[c.id] }));
  }

  function allCardsForTopic(topicId, missionsObj, engineFilter = 'all') {
    const t = topicId || 'all';
    const wantEngine = engineFilter && engineFilter !== 'all' ? engineFilter : null;
    const pool = [...CONCEPT_BANK, ...missionCards(missionsObj)];
    const seenIds = new Set();
    const seenQs = new Set();
    const out = [];
    for (const c of pool) {
      if (t !== 'all' && c.topic !== t) continue;
      if (wantEngine && c.engine !== wantEngine) continue;
      const qKey = String(c.q || '').trim().toLowerCase();
      if (seenIds.has(c.id) || !qKey || seenQs.has(qKey)) continue;
      seenIds.add(c.id);
      seenQs.add(qKey);
      out.push(c);
    }
    return out;
  }

  function deterministicOrder(list, seed) {
    const arr = list.slice();
    let s = (Number(seed) || 1) >>> 0;
    for (let i = arr.length - 1; i > 0; i--) {
      s = (1664525 * s + 1013904223) >>> 0;
      const j = s % (i + 1);
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function buildQuizDeck(opts = {}) {
    const topic = opts.topic || 'all';
    const engine = opts.engine || 'all';
    const missionsObj = opts.missionsObj || { postgres: [], mssql: [] };
    const solvedMap = opts.solvedMap || {};
    const schedule = opts.schedule || defaultSchedule();
    const limit = Number.isFinite(opts.limit) && opts.limit > 0 ? Math.floor(opts.limit) : 8;
    const now = Number.isFinite(opts.now) ? opts.now : Date.now();

    const pool = allCardsForTopic(topic, missionsObj, engine);
    const cardsMap = schedule && schedule.cards ? schedule.cards : {};

    // Prioritize curated concept cards + lapsed/due solved cards, then other mission cards
    const scored = pool.map((c, idx) => {
      const entry = cardsMap[c.id];
      let priority = 2;
      if (entry && entry.lapses > 0 && entry.dueAt <= now) priority = 0;
      else if (c.id.startsWith('c:') || (c.missionId && solvedMap[c.missionId] && (!entry || entry.dueAt <= now))) priority = 1;
      else if (c.missionId && !solvedMap[c.missionId]) priority = 3;
      return { card: c, priority, idx };
    });

    const ordered = opts.seed != null
      ? deterministicOrder(scored, opts.seed).sort((a, b) => a.priority - b.priority)
      : scored.sort((a, b) => (a.priority - b.priority) || (Math.random() - 0.5));

    return ordered.slice(0, limit).map(x => x.card);
  }

  const api = {
    DAY_MS,
    STAGES_DAYS,
    QUIZ_TOPICS,
    CONCEPT_BANK,
    topicForMission,
    missionCards,
    defaultSchedule,
    syncSolvedToSchedule,
    recordReview,
    dueCards,
    allCardsForTopic,
    buildQuizDeck
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SQLRecall = api;
})(typeof window !== 'undefined' ? window : globalThis);
