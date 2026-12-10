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
