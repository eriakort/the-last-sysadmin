// Topic guide notes for the SQL Sysadmin workspace (PostgreSQL and SQL Server).
// Format: see topic-guide.js. Every source link was opened and checked when the note was written.
(function (g) {
  'use strict';
  const PG = (page, title) => ({ title: `PostgreSQL docs: ${title}`, url: `https://www.postgresql.org/docs/current/${page}.html` });
  const MS = (path, title) => ({ title: `Microsoft Learn: ${title}`, url: `https://learn.microsoft.com/en-us/sql/${path}` });
  const T = [
  // ---------------- Querying ----------------
  {
    id: 'sql-orientation', group: 'Querying', title: 'Databases, schemas, tables and psql',
    summary: 'How PostgreSQL organises data, and the psql commands to find your way around.',
    keywords: ['database', 'schema', 'table', 'column', 'row', 'psql', '\\l', '\\dn', '\\dt', '\\d', 'public schema', 'data type', 'catalog', 'information_schema'],
    what: [
      'A PostgreSQL **server** holds several **databases**. Each database contains **schemas** (namespaces), and schemas contain **tables**, views, functions and other objects. New objects go into the `public` schema unless you say otherwise.'
    ],
    how: [
      'psql is PostgreSQL\u2019s command-line client. Lines that start with a backslash are psql meta-commands, not SQL:',
      '- `\\l` list databases; `\\c NAME` connect to one;',
      '- `\\dn` list schemas; `\\dt` list tables (`\\dt sales.*` for one schema);',
      '- `\\d TABLE` describe a table: columns, types, NOT NULL, defaults, indexes and constraints;',
      '- `\\du` list roles; `\\dp TABLE` show privileges; `\\?` help for meta-commands; `\\q` quit.',
      'Everything else is SQL and must end with `;`.'
    ],
    steps: [
      '```',
      '\\dt',
      '\\d shipments',
      'SELECT * FROM shipments LIMIT 5;',
      '```'
    ],
    why: [
      'You cannot query what you cannot find. Reading `\\d` before writing a query tells you the real column names, types and keys, and avoids most beginner errors.'
    ],
    pitfalls: [
      'Forgetting the `;` leaves psql waiting for more input (the prompt changes to `-#`).',
      'Unquoted identifiers are folded to lower case; `"Orders"` and `orders` are different tables.',
      '`SELECT *` on a large table without `LIMIT` can print millions of rows.'
    ],
    related: ['sql-select', 'sql-roles'],
    links: ['id:pg-first-look', 'id:pg-inspect-schema'],
    sources: [PG('app-psql', 'psql'), PG('ddl-schemas', 'Schemas')]
  },
  {
    id: 'sql-select', group: 'Querying', title: 'SELECT, WHERE, ORDER BY and LIMIT',
    summary: 'Choose columns, filter rows, sort them and take the first few.',
    keywords: ['select', 'where', 'order by', 'limit', 'filter', 'sort', 'asc', 'desc', 'and', 'or', 'like', 'in', 'between', 'distinct', 'alias', 'query'],
    what: [
      '`SELECT` reads data. It names the columns to return, the table to read, which rows to keep and in what order.'
    ],
    how: [
      'The clauses are written in this order:',
      '```',
      'SELECT name, price          -- columns (or expressions) to return',
      'FROM products               -- the table',
      "WHERE category = 'cables'   -- keep only matching rows",
      '  AND price < 20',
      'ORDER BY price DESC         -- sort (ASC is the default)',
      'LIMIT 10;                   -- first 10 rows only',
      '```',
      '- Text values go in single quotes; double quotes are for identifiers.',
      '- `IN (\u2026)`, `BETWEEN a AND b` and `LIKE \'abc%\'` (`ILIKE` for case-insensitive in PostgreSQL) are common filters.',
      '- `AS` names an output column; `DISTINCT` removes duplicate rows.',
      'Without `ORDER BY`, the database may return rows in any order.'
    ],
    steps: [
      '```',
      "SELECT sku, name, price FROM products WHERE active AND price >= 100 ORDER BY price DESC LIMIT 5;",
      '```'
    ],
    why: [
      'Almost every report, check and investigation starts with a SELECT. Getting filtering and ordering right is the difference between the answer and a plausible wrong one.'
    ],
    pitfalls: [
      '`AND` binds tighter than `OR`; use parentheses: `WHERE a = 1 AND (b = 2 OR c = 3)`.',
      '`LIMIT` without `ORDER BY` returns an arbitrary set.',
      '`= NULL` never matches; see the NULL topic.'
    ],
    related: ['sql-joins', 'sql-aggregates', 'sql-null'],
    links: ['id:pg-filter-sort'],
    sources: [PG('sql-select', 'SELECT')]
  },
  {
    id: 'sql-joins', group: 'Querying', title: 'Joins: INNER, LEFT and self-joins',
    summary: 'Combine rows from two tables on a shared key, and keep rows that have no match.',
    keywords: ['join', 'inner join', 'left join', 'left outer join', 'right join', 'full join', 'self join', 'self-join', 'on', 'foreign key', 'matching rows', 'missing rows', 'never ordered', 'alias'],
    what: [
      'A join combines rows from two tables where a condition matches, usually a foreign key equal to a primary key: each order joined to its customer.'
    ],
    how: [
      '- **INNER JOIN** keeps only pairs that match; rows without a partner disappear.',
      '- **LEFT JOIN** keeps every row of the left table; where there is no match, the right side\u2019s columns are NULL. "Customers who never ordered" is a LEFT JOIN followed by `WHERE o.id IS NULL`.',
      '- A **self-join** joins a table to itself under two aliases, e.g. employees and their managers in one `employees` table.',
      '```',
      'SELECT c.name, o.id',
      'FROM customers c',
      'LEFT JOIN orders o ON o.customer_id = c.id',
      'WHERE o.id IS NULL;      -- customers with no orders',
      '',
      'SELECT e.name AS employee, m.name AS manager',
      'FROM employees e LEFT JOIN employees m ON m.id = e.manager_id;',
      '```'
    ],
    steps: [
      '1. Find the key that links the tables (`\\d` shows foreign keys).',
      '2. Decide whether unmatched rows should stay (LEFT) or go (INNER).',
      '3. Give every table a short alias and prefix every column with it.'
    ],
    why: [
      'Real data is split across tables. Joins put it back together; choosing the wrong join type silently drops or duplicates rows in a report.'
    ],
    pitfalls: [
      'A condition on the right table in `WHERE` (e.g. `o.status = \'paid\'`) turns a LEFT JOIN into an inner one; put it in the `ON` clause if unmatched rows must stay.',
      'Joining to a table with several matches per row multiplies rows (and totals).',
      'A missing `ON` condition produces every combination (a cross join).'
    ],
    related: ['sql-select', 'sql-aggregates', 'sql-foreign-keys'],
    links: ['id:pg-group-totals', 'id:pg-left-join', 'id:pg-self-join'],
    sources: [PG('queries-table-expressions', 'Table expressions (joins)')]
  },
  {
    id: 'sql-aggregates', group: 'Querying', title: 'GROUP BY, HAVING and CASE',
    summary: 'Totals per group, filtering on those totals, and putting rows into tiers.',
    keywords: ['group by', 'having', 'aggregate', 'count', 'sum', 'avg', 'min', 'max', 'case', 'case when', 'total per', 'report', 'tier', 'bucket'],
    what: [
      '**Aggregate** functions (`count`, `sum`, `avg`, `min`, `max`) compute one value from many rows. `GROUP BY` computes them per group; `HAVING` filters the groups; `CASE` chooses a value per row.'
    ],
    how: [
      'Logical order: `FROM`/`JOIN` → `WHERE` (filters rows) → `GROUP BY` → aggregates → `HAVING` (filters groups) → `SELECT` → `ORDER BY`.',
      '```',
      'SELECT c.region, count(*) AS orders, sum(o.total) AS revenue',
      'FROM orders o JOIN customers c ON c.id = o.customer_id',
      "WHERE o.placed_at >= '2026-01-01'",
      'GROUP BY c.region',
      'HAVING sum(o.total) > 10000',
      'ORDER BY revenue DESC;',
      '',
      "SELECT name, CASE WHEN spend >= 5000 THEN 'gold' WHEN spend >= 1000 THEN 'silver' ELSE 'standard' END AS tier",
      'FROM customer_spend;',
      '```',
      'Every selected column must either be in `GROUP BY` or inside an aggregate.'
    ],
    steps: [
      '1. Decide the grain: one output row per what?',
      '2. Put those columns in `GROUP BY`.',
      '3. Filter rows in `WHERE`, groups in `HAVING`.'
    ],
    why: [
      'Management questions ("revenue per region", "customers over 10k") are aggregate questions. Mixing up WHERE and HAVING gives wrong numbers that look right.'
    ],
    pitfalls: [
      '`count(column)` skips NULLs; `count(*)` counts rows.',
      'An aggregate cannot go in `WHERE`; use `HAVING`.',
      '`CASE` stops at the first true branch; order the conditions from most to least specific.'
    ],
    related: ['sql-joins', 'sql-null', 'sql-window'],
    links: ['id:pg-group-totals', 'id:pg-having-case'],
    sources: [PG('tutorial-agg', 'Aggregate functions'), PG('functions-conditional', 'Conditional expressions (CASE, COALESCE)')]
  },
  {
    id: 'sql-null', group: 'Querying', title: 'NULL, COALESCE and the NOT IN trap',
    summary: 'NULL means unknown: comparisons with it are neither true nor false.',
    keywords: ['null', 'is null', 'is not null', 'coalesce', 'nullif', 'unknown', 'three-valued logic', 'not in', 'not exists', 'exists', 'missing value', 'empty'],
    what: [
      'NULL marks a missing or unknown value. It is not zero and not an empty string.'
    ],
    how: [
      '- Any comparison with NULL (`= NULL`, `<> NULL`, `> NULL`) yields NULL ("unknown"), and `WHERE` keeps only rows where the condition is **true**. Use `IS NULL` / `IS NOT NULL`.',
      "- `WHERE region <> 'North'` skips rows whose region is NULL; add `OR region IS NULL` if you want them.",
      "- `COALESCE(a, b, 'none')` returns the first non-NULL argument, handy for display and defaults.",
      '- **The NOT IN trap**: `x NOT IN (SELECT y FROM t)` returns no rows at all if the subquery produces even one NULL, because `x <> NULL` is unknown. `NOT EXISTS (SELECT 1 FROM t WHERE t.y = x)` does not have this problem.',
      '- Aggregates (except `count(*)`) ignore NULLs.'
    ],
    steps: [
      '```',
      "SELECT name, COALESCE(region, 'unassigned') FROM customers;",
      'SELECT c.* FROM customers c',
      'WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id);',
      '```'
    ],
    why: [
      'NULL bugs do not raise errors; they silently drop rows from results. Knowing the rules prevents reports that are wrong without looking wrong.'
    ],
    pitfalls: [
      '`count(col)` and `avg(col)` skip NULLs, which changes the denominator.',
      '`NULL = NULL` is not true; two unknowns are not known to be equal (`IS NOT DISTINCT FROM` compares them as equal).',
      'Prefer `NOT EXISTS` over `NOT IN` with subqueries.'
    ],
    related: ['sql-select', 'sql-subqueries', 'sql-constraints'],
    links: ['id:pg-null-coalesce', 'id:pg-subquery-exists'],
    sources: [PG('functions-comparison', 'Comparison operators and NULL'), PG('functions-subquery', 'Subquery expressions (EXISTS, IN, NOT IN)')]
  },
  {
    id: 'sql-subqueries', group: 'Querying', title: 'Subqueries, EXISTS and set operators',
    summary: 'Queries inside queries, and combining results with UNION, INTERSECT and EXCEPT.',
    keywords: ['subquery', 'exists', 'not exists', 'in', 'union', 'union all', 'intersect', 'except', 'set operation', 'stopped ordering', 'correlated subquery'],
    what: [
      'A **subquery** is a SELECT used inside another statement. **Set operators** combine the results of two SELECTs with the same columns.'
    ],
    how: [
      '- `EXISTS (subquery)` is true if the subquery returns any row; a **correlated** subquery refers to the outer row (`WHERE o.customer_id = c.id`).',
      '- `x IN (subquery)` tests membership.',
      '- `A UNION B` rows in either (duplicates removed; `UNION ALL` keeps them and is faster); `A INTERSECT B` rows in both; `A EXCEPT B` rows in A but not in B.',
      '```',
      '-- customers who ordered in October but not in November',
      "SELECT customer_id FROM orders WHERE placed_at >= '2026-10-01' AND placed_at < '2026-11-01'",
      'EXCEPT',
      "SELECT customer_id FROM orders WHERE placed_at >= '2026-11-01' AND placed_at < '2026-12-01';",
      '```'
    ],
    steps: [
      'Use EXCEPT and INTERSECT when the question is literally "in this list but not that one"; use EXISTS when you need columns from the outer table.'
    ],
    why: [
      'Churn, overlap and "who is missing?" questions map directly onto these operators, and EXISTS is the NULL-safe way to ask "is there a matching row?".'
    ],
    pitfalls: [
      'Both sides of a set operation need the same number of columns with compatible types.',
      '`UNION` removes duplicates, which may hide real repeated rows.',
      'Use half-open date ranges (`>= start AND < next start`) to avoid missing the last day.'
    ],
    related: ['sql-null', 'sql-joins'],
    links: ['id:pg-set-ops', 'id:pg-subquery-exists'],
    sources: [PG('queries-union', 'Combining queries (UNION, INTERSECT, EXCEPT)'), PG('functions-subquery', 'Subquery expressions')]
  },
  {
    id: 'sql-window', group: 'Querying', title: 'Window functions: row_number, rank and running totals',
    summary: 'Rank or number rows within groups without collapsing them, e.g. the latest order per customer.',
    keywords: ['window function', 'over', 'partition by', 'row_number', 'rank', 'dense_rank', 'lag', 'lead', 'running total', 'top n per group', 'latest per', 'dedupe', 'duplicates'],
    what: [
      'A window function computes a value for each row from a set of related rows (its "window"), but, unlike GROUP BY, keeps every row.'
    ],
    how: [
      '`function() OVER (PARTITION BY ... ORDER BY ...)`:',
      '- `PARTITION BY` splits rows into groups (per customer);',
      '- `ORDER BY` orders rows within each group;',
      '- `row_number()` numbers them 1, 2, 3; `rank()` gives ties the same number and leaves gaps; `lag(col)`/`lead(col)` read the previous/next row; `sum(x) OVER (... ORDER BY ...)` gives a running total.',
      'Window functions cannot go in `WHERE`, so wrap them in a subquery or CTE and filter outside:',
      '```',
      'SELECT * FROM (',
      '  SELECT o.*, row_number() OVER (PARTITION BY customer_id ORDER BY total DESC) AS rn',
      '  FROM orders o',
      ') t WHERE rn = 1;          -- the biggest order per customer',
      '```'
    ],
    steps: [
      'Removing duplicates while keeping the oldest row: number rows per duplicate key ordered by creation time, then delete those with `rn > 1`.'
    ],
    why: [
      '"Top N per group", "latest per device" and de-duplication are everyday tasks that are awkward with GROUP BY and natural with window functions.'
    ],
    pitfalls: [
      'Ties: `row_number()` picks one arbitrarily unless the ORDER BY is unique; add a tiebreaker such as the id.',
      'Filtering on the window result needs an outer query.',
      'Check what you will delete with a SELECT first.'
    ],
    related: ['sql-aggregates', 'sql-safe-changes', 'sql-ctes'],
    links: ['id:pg-window-rank', 'id:pg-h-dedupe', 'id:pg-dup-unique'],
    sources: [PG('tutorial-window', 'Window functions'), PG('functions-window', 'Window functions reference')]
  },
  {
    id: 'sql-ctes', group: 'Querying', title: 'CTEs (WITH) and recursive queries',
    summary: 'Name intermediate results, chain data changes, and walk hierarchies such as routes or org charts.',
    keywords: ['cte', 'with', 'common table expression', 'with recursive', 'recursive', 'hierarchy', 'tree', 'graph', 'returning', 'data-modifying cte', 'archive and delete'],
    what: [
      'A **common table expression** (`WITH name AS (SELECT ...)`) names a subquery so the main query can use it like a table. `WITH RECURSIVE` lets the CTE refer to itself to walk trees and graphs.'
    ],
    how: [
      '- Plain CTEs make long queries readable: build the steps one by one.',
      '- **Data-modifying CTEs**: a `DELETE ... RETURNING *` inside `WITH` passes the deleted rows to the next statement, so "archive then purge" happens in one statement:',
      '```',
      'WITH moved AS (',
      "  DELETE FROM tickets WHERE closed_at < now() - interval '2 years' RETURNING *",
      ')',
      'INSERT INTO tickets_archive SELECT * FROM moved;',
      '```',
      '- **Recursive CTEs** have a starting query, `UNION` (or `UNION ALL`), and a recursive part that joins back to the CTE, repeated until no new rows appear:',
      '```',
      'WITH RECURSIVE downstream AS (',
      "  SELECT dest FROM routes WHERE origin = 'MXP'",
      '  UNION',
      '  SELECT r.dest FROM routes r JOIN downstream d ON r.origin = d.dest',
      ')',
      'SELECT * FROM downstream;',
      '```'
    ],
    steps: [
      'Write the starting query alone first, then add the recursive part, and use `UNION` (not `UNION ALL`) when the data can contain cycles, so repeated rows stop the recursion.'
    ],
    why: [
      'CTEs keep complex logic readable and let one statement both move and delete data atomically. Recursion answers "what depends on this?" questions that otherwise need a loop in application code.'
    ],
    pitfalls: [
      'A recursive CTE over cyclic data with `UNION ALL` never finishes; use `UNION`, a depth limit or PostgreSQL\u2019s `CYCLE` clause.',
      'Run the SELECT part of a data-modifying CTE first to see what it will touch.',
      'All parts of a WITH statement see the same snapshot of the data.'
    ],
    related: ['sql-safe-changes', 'sql-window', 'sql-upsert'],
    links: ['id:pg-h-recursive', 'id:pg-bulk-safe-delete', 'id:pg-cte-upsert'],
    sources: [PG('queries-with', 'WITH queries (common table expressions)')]
  },
  // ---------------- Building and changing data ----------------
  {
    id: 'sql-constraints', group: 'Building and changing data', title: 'Keys and constraints: PRIMARY KEY, UNIQUE, NOT NULL, DEFAULT and CHECK',
    summary: 'Rules the database enforces on every row, so bad data cannot get in.',
    keywords: ['constraint', 'primary key', 'unique', 'not null', 'default', 'check', 'check constraint', 'not valid', 'validate constraint', 'alter table', 'duplicate', 'bad data'],
    what: [
      'Constraints are rules declared on a table. The database rejects any INSERT or UPDATE that would break them, whichever application or person runs it.'
    ],
    how: [
      '- `PRIMARY KEY`: unique and not null; identifies each row.',
      '- `UNIQUE`: no two rows share the value (NULLs are allowed and, by default, do not count as duplicates).',
      '- `NOT NULL`: a value is required. `DEFAULT`: the value used when an INSERT omits the column.',
      '- `CHECK (price > 0)`: any row-level condition.',
      'Adding a constraint to a live table checks existing rows first. In PostgreSQL, `ADD CONSTRAINT ... NOT VALID` enforces it for new and changed rows immediately but skips the existing ones; fix those, then run `ALTER TABLE ... VALIDATE CONSTRAINT`.'
    ],
    steps: [
      '```',
      "ALTER TABLE orders ALTER COLUMN status SET DEFAULT 'new';",
      "UPDATE orders SET status = 'new' WHERE status IS NULL;",
      'ALTER TABLE orders ALTER COLUMN status SET NOT NULL;',
      'ALTER TABLE parcels ADD CONSTRAINT weight_positive CHECK (weight_kg > 0) NOT VALID;',
      'ALTER TABLE parcels VALIDATE CONSTRAINT weight_positive;   -- after fixing old rows',
      '```'
    ],
    why: [
      'Checks in application code can be bypassed or forgotten; constraints are enforced for every writer. They turn silent data corruption into a clear error at the moment of the mistake.'
    ],
    pitfalls: [
      'Setting NOT NULL fails while NULLs remain; fill them first.',
      'A DEFAULT only applies to new inserts that omit the column; it does not fix existing NULLs.',
      'Adding a UNIQUE constraint fails if duplicates already exist; remove them first.'
    ],
    related: ['sql-foreign-keys', 'sql-safe-changes', 'sql-window'],
    links: ['id:pg-not-null-default', 'id:pg-check-cascade', 'id:pg-dup-unique', 'id:pg-h-not-valid'],
    sources: [PG('ddl-constraints', 'Constraints'), PG('sql-altertable', 'ALTER TABLE')]
  },
  {
    id: 'sql-foreign-keys', group: 'Building and changing data', title: 'Foreign keys and ON DELETE / ON UPDATE',
    summary: 'Every child row must point at a real parent; decide what happens when the parent changes.',
    keywords: ['foreign key', 'references', 'referential integrity', 'on delete', 'on update', 'cascade', 'restrict', 'no action', 'set null', 'orphan rows', 'blocked delete', 'index on foreign key'],
    what: [
      'A foreign key (`customer_id REFERENCES customers(id)`) guarantees that every value in the child column exists in the parent table\u2019s primary or unique key.'
    ],
    how: [
      'What happens when a referenced parent row is deleted or its key updated (PostgreSQL):',
      '- `NO ACTION` (the default) and `RESTRICT`: the change is refused while children exist;',
      '- `CASCADE`: children are deleted (or their key updated) too;',
      '- `SET NULL` / `SET DEFAULT`: the children\u2019s column is set to NULL or its default.',
      'To change the behaviour, drop and re-create the constraint with the new clause (in one transaction).',
      'The PostgreSQL documentation notes that declaring a foreign key does **not** create an index on the referencing columns. Without one, deleting a parent or joining children to parents can scan the whole child table.'
    ],
    steps: [
      '```',
      'BEGIN;',
      'ALTER TABLE subscriptions DROP CONSTRAINT subscriptions_plan_fkey;',
      'ALTER TABLE subscriptions ADD CONSTRAINT subscriptions_plan_fkey',
      '  FOREIGN KEY (plan_code) REFERENCES plans(code) ON UPDATE CASCADE;',
      'COMMIT;',
      'CREATE INDEX ON orders (customer_id);',
      '```'
    ],
    why: [
      'Without foreign keys, orders for customers that do not exist creep in and reports stop adding up. Choosing the right action decides whether a delete is blocked, cascades or leaves NULLs.'
    ],
    pitfalls: [
      '`ON DELETE CASCADE` can delete far more than expected; use it where children truly belong to the parent.',
      'Adding a foreign key fails if orphan rows exist; find them with a LEFT JOIN first.',
      'Index the referencing column on large tables.'
    ],
    related: ['sql-constraints', 'sql-joins', 'sql-indexes'],
    links: ['id:pg-foreign-key', 'id:pg-check-cascade', 'id:pg-cascade-rename', 'id:pg-h-fk-index'],
    sources: [PG('ddl-constraints', 'Constraints (foreign keys)')]
  },
  {
    id: 'sql-transactions', group: 'Building and changing data', title: 'Transactions: BEGIN, COMMIT, ROLLBACK and SAVEPOINT',
    summary: 'Group changes so they all happen or none do, and undo part of the work if a step fails.',
    keywords: ['transaction', 'begin', 'commit', 'rollback', 'savepoint', 'rollback to savepoint', 'atomic', 'acid', 'uncommitted', 'open transaction', 'idle in transaction', 'lock'],
    what: [
      'A **transaction** groups statements into one unit: after `COMMIT`, all of them take effect; after `ROLLBACK`, none of them do. Until commit, other sessions do not see the changes.'
    ],
    how: [
      '- `BEGIN;` starts a transaction; `COMMIT;` makes it permanent; `ROLLBACK;` discards it.',
      '- Without `BEGIN`, each statement is its own transaction and commits immediately (autocommit, the psql default).',
      '- `SAVEPOINT name;` marks a point inside a transaction; `ROLLBACK TO SAVEPOINT name;` undoes only the work after it.',
      '- In PostgreSQL, after an error inside a transaction, every further statement fails ("current transaction is aborted") until you roll back (to a savepoint, or entirely).',
      '- An open transaction holds row locks on what it changed and prevents cleanup of old row versions, so leaving one open blocks others.'
    ],
    steps: [
      '```',
      'BEGIN;',
      'UPDATE prices SET amount = amount * 1.10 WHERE category = \'cables\';',
      'SELECT count(*) FROM prices WHERE category = \'cables\';   -- check before committing',
      'COMMIT;   -- or ROLLBACK;',
      '```'
    ],
    why: [
      'A change that touches several tables must not stop half-way. Transactions also give you a safety net: check the result, then commit or roll back.'
    ],
    pitfalls: [
      'Forgetting to COMMIT leaves changes invisible to everyone else, and locks held.',
      'DDL is transactional in PostgreSQL (you can roll back an ALTER TABLE) but not in every database.',
      'Long transactions block vacuum and other writers; keep them short.'
    ],
    related: ['sql-safe-changes', 'sql-timeouts', 'sql-vacuum'],
    links: ['id:pg-open-transaction', 'id:pg-savepoint-repair', 'id:pg-h-bad-update'],
    sources: [PG('tutorial-transactions', 'Transactions'), PG('sql-savepoint', 'SAVEPOINT')]
  },
  {
    id: 'sql-safe-changes', group: 'Building and changing data', title: 'Changing data safely: UPDATE, DELETE and repairs',
    summary: 'Preview with SELECT, wrap in a transaction, and repair mistakes with UPDATE ... FROM.',
    keywords: ['update', 'delete', 'insert', 'update from', 'delete using', 'returning', 'where', 'update without where', 'repair', 'restore values', 'bulk delete', 'archive'],
    what: [
      '`INSERT`, `UPDATE` and `DELETE` change data. Their reach is decided entirely by the `WHERE` clause, which is why careful admins preview it first.'
    ],
    how: [
      '- Write the `WHERE` as a `SELECT` first and check the count.',
      '- Wrap the change in `BEGIN` ... `COMMIT` so you can `ROLLBACK` if the numbers are wrong.',
      '- `RETURNING *` shows exactly which rows changed.',
      '- PostgreSQL\u2019s `UPDATE ... FROM other_table` takes new values from a join, e.g. restoring prices from a backup table:',
      '```',
      'UPDATE products p SET price = b.price',
      'FROM products_backup b',
      'WHERE b.id = p.id AND p.price <> b.price;',
      '```',
      '- `DELETE ... USING other_table` deletes rows that match a join.'
    ],
    steps: [
      '```',
      "SELECT count(*) FROM tickets WHERE closed_at < '2024-01-01';",
      'BEGIN;',
      "DELETE FROM tickets WHERE closed_at < '2024-01-01' RETURNING id;",
      'COMMIT;',
      '```'
    ],
    why: [
      'An UPDATE without a WHERE changes every row in one keystroke. Previewing and using transactions makes such mistakes recoverable before anyone notices.'
    ],
    pitfalls: [
      'In `UPDATE ... FROM`, a source with several matches per target row makes the result unpredictable.',
      'Large deletes create many dead rows; the table needs vacuuming afterwards.',
      'Keep a copy (or a backup) before a bulk repair.'
    ],
    related: ['sql-transactions', 'sql-ctes', 'sql-upsert'],
    links: ['id:pg-h-bad-update', 'id:pg-bulk-safe-delete', 'id:pg-dup-unique'],
    sources: [PG('sql-update', 'UPDATE'), PG('sql-delete', 'DELETE')]
  },
  {
    id: 'sql-upsert', group: 'Building and changing data', title: 'Upserts: INSERT ... ON CONFLICT',
    summary: 'Insert a row, or update it if it already exists, in one atomic statement.',
    keywords: ['upsert', 'on conflict', 'do update', 'do nothing', 'excluded', 'merge', 'idempotent import', 'sync', 'insert or update', 'unique violation'],
    what: [
      'An **upsert** inserts new rows and updates existing ones. PostgreSQL does it with `INSERT ... ON CONFLICT`; the documentation guarantees an atomic insert-or-update outcome. (SQL Server and recent PostgreSQL versions also have `MERGE`.)'
    ],
    how: [
      '- `ON CONFLICT (key) DO UPDATE SET col = EXCLUDED.col` updates the existing row; `EXCLUDED` is the row you tried to insert.',
      '- `ON CONFLICT (key) DO NOTHING` skips rows that already exist.',
      '- The conflict target must match a **unique index or constraint**; without one, PostgreSQL raises an error.',
      '```',
      'INSERT INTO supplier_prices (sku, price, updated_at)',
      "VALUES ('CAB-01', 4.20, now())",
      'ON CONFLICT (sku) DO UPDATE',
      '  SET price = EXCLUDED.price, updated_at = EXCLUDED.updated_at',
      '  WHERE supplier_prices.price IS DISTINCT FROM EXCLUDED.price;',
      '```'
    ],
    steps: [
      'Make sure the natural key has a UNIQUE constraint, then run the import as an upsert. Running it twice gives the same result, so failed imports can simply be retried.'
    ],
    why: [
      'Imports and syncs that run repeatedly must not create duplicates or fail on rows that already exist. An upsert makes them idempotent.'
    ],
    pitfalls: [
      'If one statement tries to insert the same key twice, `DO UPDATE` raises an error; de-duplicate the input first.',
      'The extra `WHERE` avoids rewriting unchanged rows.',
      'Triggers for both INSERT and UPDATE may fire.'
    ],
    related: ['sql-constraints', 'sql-ctes', 'sql-safe-changes'],
    links: ['id:pg-cte-upsert', 'id:pg-h-upsert'],
    sources: [PG('sql-insert', 'INSERT (ON CONFLICT)')]
  },
  {
    id: 'sql-types', group: 'Building and changing data', title: 'Choosing data types: numeric money and timestamptz',
    summary: 'Why money should not be a float, and why timestamps need a time zone.',
    keywords: ['data type', 'numeric', 'decimal', 'float', 'double precision', 'money', 'rounding', 'cents', 'timestamp', 'timestamptz', 'time zone', 'utc', 'daylight saving', 'text', 'integer', 'bigint'],
    what: [
      'The column type decides what can be stored and how it behaves in arithmetic and comparisons. Two choices cause most real-world bugs: money and time.'
    ],
    how: [
      '- `double precision`/`real` store binary approximations; decimal amounts such as 0.10 cannot be represented exactly, so sums drift by fractions of a cent. Use `numeric(12,2)` for money.',
      '- `timestamp` (without time zone) is a wall-clock reading with no zone attached. `timestamptz` (with time zone) is an absolute moment: the PostgreSQL documentation says it is stored internally in UTC and converted to the session\u2019s `TimeZone` for display.',
      '- Converting: `ALTER TABLE t ALTER COLUMN amount TYPE numeric(12,2) USING round(amount::numeric, 2);` and `ALTER COLUMN at TYPE timestamptz USING at AT TIME ZONE \'Europe/Rome\'` (state which zone the old values meant).'
    ],
    steps: [
      '```',
      'SELECT 0.1::float8 + 0.2::float8 = 0.3::float8;   -- false',
      'SELECT 0.1::numeric + 0.2 = 0.3;                  -- true',
      "SHOW TimeZone;",
      '```'
    ],
    why: [
      'Invoices that are off by a cent and reports that are an hour wrong twice a year are both type problems. Fixing the type fixes every query at once.'
    ],
    pitfalls: [
      'Changing a column type rewrites the table and can lock it; plan it.',
      '`timestamptz` does not keep the original zone; store it separately if you need it.',
      'Converting `timestamp` to `timestamptz` assumes the session zone unless you say which zone the values were in.'
    ],
    related: ['sql-constraints'],
    links: ['id:pg-h-money', 'id:pg-h-timezone'],
    sources: [PG('datatype-numeric', 'Numeric types'), PG('datatype-datetime', 'Date/time types')]
  },
  {
    id: 'sql-sequences', group: 'Building and changing data', title: 'Sequences and serial / identity columns',
    summary: 'Where automatic ids come from, and why inserts fail with duplicate keys after a data load.',
    keywords: ['sequence', 'serial', 'identity', 'nextval', 'setval', 'currval', 'auto increment', 'duplicate key', 'id', 'generated always as identity'],
    what: [
      'Automatically numbered id columns (`serial`, or `GENERATED ... AS IDENTITY`) take their values from a **sequence**, a database object that hands out increasing numbers with `nextval()`.'
    ],
    how: [
      '- Each INSERT that omits the id calls `nextval()` on the column\u2019s sequence.',
      '- Inserting rows **with explicit ids** (a data load or a restore of part of a table) does not move the sequence forward. Later normal inserts then reuse numbers that already exist and fail with a duplicate-key error.',
      '- Fix it by moving the sequence past the highest id: `SELECT setval(pg_get_serial_sequence(\'shipments\', \'id\'), (SELECT max(id) FROM shipments));`',
      '- Sequences are not transactional: numbers used by a rolled-back insert are not given back, so gaps are normal.'
    ],
    steps: [
      '```',
      "SELECT pg_get_serial_sequence('shipments', 'id');",
      'SELECT max(id) FROM shipments;',
      "SELECT setval(pg_get_serial_sequence('shipments', 'id'), (SELECT max(id) FROM shipments));",
      '```'
    ],
    why: [
      '"New orders fail with duplicate key" right after a migration is almost always a sequence that was not moved forward.'
    ],
    pitfalls: [
      'Gaps in ids are normal; do not try to fill them.',
      'An application role needs USAGE on the sequence to insert into a serial column.',
      'Do not rely on ids for ordering by time when several sessions insert at once.'
    ],
    related: ['sql-constraints', 'sql-privileges'],
    links: ['id:pg-h-sequence', 'id:pg-h-app'],
    sources: [PG('functions-sequence', 'Sequence manipulation functions')]
  },
  {
    id: 'sql-jsonb', group: 'Building and changing data', title: 'JSONB columns and GIN indexes',
    summary: 'Store flexible attributes as JSON, query them with -> and ->>, and index containment with GIN.',
    keywords: ['json', 'jsonb', '->', '->>', '@>', 'containment', 'gin', 'gin index', 'metadata', 'flexible schema', 'jsonb_path_ops'],
    what: [
      '`jsonb` stores JSON documents in a binary form that can be queried and indexed. It suits attributes that vary between rows, such as device metadata or dangerous-goods details.'
    ],
    how: [
      '- `meta -> \'dims\'` returns a JSON value; `meta ->> \'cpu\'` returns text, which you cast: `(meta ->> \'cpu\')::int`.',
      '- `meta @> \'{"hazard": "lithium"}\'` is true if the document contains that key and value (containment).',
      '- A plain B-tree index cannot answer `@>`. A **GIN** index can: `CREATE INDEX ON parcels USING gin (meta);` (the `jsonb_path_ops` operator class makes a smaller index that supports `@>` and the jsonpath operators `@?` and `@@`, but not the key-exists operators such as `?`).',
      '- For one frequently filtered key, an expression index on `(meta ->> \'key\')` also works.'
    ],
    steps: [
      '```',
      "SELECT id FROM parcels WHERE meta @> '{\"hazard\": \"lithium\"}';",
      'CREATE INDEX parcels_meta_gin ON parcels USING gin (meta jsonb_path_ops);',
      "EXPLAIN SELECT id FROM parcels WHERE meta @> '{\"hazard\": \"lithium\"}';",
      '```'
    ],
    why: [
      'JSONB lets the schema absorb new attributes without migrations, while GIN keeps searches over them fast.'
    ],
    pitfalls: [
      '`->>` returns text; comparing it with a number without a cast compares as text.',
      'Keys and values are case-sensitive.',
      'Do not put fields you filter or join on constantly into JSON; real columns are faster and type-checked.'
    ],
    related: ['sql-indexes', 'sql-fulltext'],
    links: ['id:pg-jsonb-query', 'id:pg-h-jsonb'],
    sources: [PG('datatype-json', 'JSON types (jsonb indexing)'), PG('functions-json', 'JSON functions and operators')]
  },
  // ---------------- PostgreSQL access control ----------------
  {
    id: 'sql-roles', group: 'PostgreSQL access control', title: 'PostgreSQL roles: LOGIN, SUPERUSER and membership',
    summary: 'Users and groups are both roles; attributes say what a role can do, membership passes privileges on.',
    keywords: ['role', 'roles', 'user', 'login', 'nologin', 'superuser', 'createrole', 'createdb', 'bypassrls', 'alter role', 'grant role', 'membership', 'inherit', '\\du', 'pg_roles', 'password'],
    what: [
      'In PostgreSQL, users and groups are the same thing: **roles**. A role with the `LOGIN` attribute can connect (a "user"); a role without it is typically used as a group that others are members of.'
    ],
    how: [
      '- Attributes: `LOGIN`, `SUPERUSER` (bypasses every permission check), `CREATEDB`, `CREATEROLE`, `BYPASSRLS`, `PASSWORD`, `VALID UNTIL`.',
      '- `\\du` or `SELECT rolname, rolsuper, rolcanlogin FROM pg_roles;` lists them.',
      '- `ALTER ROLE dana NOLOGIN NOSUPERUSER;` changes attributes in place.',
      '- `GRANT analysts TO priya;` makes priya a member; members inherit the group\u2019s privileges (unless `NOINHERIT`). `REVOKE analysts FROM priya;` removes it.',
      '- To cut access completely, check direct grants **and** group memberships, and end existing sessions (`pg_terminate_backend`).',
      'Applications should connect as an ordinary role that owns or is granted only what they need, never as a superuser.'
    ],
    steps: [
      '```',
      'SELECT rolname, rolsuper, rolcanlogin FROM pg_roles ORDER BY 1;',
      'ALTER ROLE dana NOLOGIN NOSUPERUSER;',
      'REVOKE export_group FROM dana;',
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename = 'dana';",
      '```'
    ],
    why: [
      'A forgotten superuser or a departed admin\u2019s login is full access to every database on the server. Auditing roles is the first step of any database access review.'
    ],
    pitfalls: [
      '`NOLOGIN` stops new connections but not sessions already open.',
      'Superusers ignore privileges and row-level security entirely.',
      'Dropping a role fails while it owns objects; reassign them (`REASSIGN OWNED`) first.'
    ],
    related: ['sql-privileges', 'sql-rls', 'sql-functions-security'],
    links: ['ch:pg-c1'],
    sources: [PG('role-attributes', 'Role attributes'), PG('role-membership', 'Role membership')]
  },
  {
    id: 'sql-privileges', group: 'PostgreSQL access control', title: 'GRANT, REVOKE, schema USAGE and default privileges',
    summary: 'Give exactly the access needed: per table, per column, per schema, and for tables created later.',
    keywords: ['grant', 'revoke', 'privilege', 'privileges', 'select', 'usage', 'schema usage', 'column privilege', 'default privileges', 'alter default privileges', 'read-only', 'readonly', 'least privilege', '\\dp', 'public', 'owner'],
    what: [
      'Privileges say which role may do what with which object: `SELECT`, `INSERT`, `UPDATE`, `DELETE` on tables, `USAGE` and `CREATE` on schemas, `EXECUTE` on functions, and so on. Owners have all privileges on their objects.'
    ],
    how: [
      '- `GRANT SELECT ON orders TO reporting;` / `REVOKE ... FROM ...`.',
      '- Column level: `GRANT SELECT (id, name, dept) ON employees TO intern;` hides the other columns (such as salary).',
      '- Two levels are checked: a role needs `USAGE` on the **schema** and the privilege on the **object**.',
      '- `GRANT SELECT ON ALL TABLES IN SCHEMA sales TO reporting;` covers only tables that exist **now**. `ALTER DEFAULT PRIVILEGES IN SCHEMA sales GRANT SELECT ON TABLES TO reporting;` covers tables created later (by the role that runs it, or the one named with `FOR ROLE`).',
      '- PostgreSQL grants some privileges to `PUBLIC` (every role) by default, such as `EXECUTE` on new functions.',
      '- `\\dp TABLE` shows the access list.'
    ],
    steps: [
      '```',
      'CREATE ROLE reporting NOLOGIN;',
      'GRANT USAGE ON SCHEMA sales TO reporting;',
      'GRANT SELECT ON ALL TABLES IN SCHEMA sales TO reporting;',
      'ALTER DEFAULT PRIVILEGES IN SCHEMA sales GRANT SELECT ON TABLES TO reporting;',
      'GRANT reporting TO alice;',
      '```'
    ],
    why: [
      'Least privilege limits the damage of a leaked password or a buggy report. Default privileges stop "the new table is not readable" tickets every time someone adds a table.'
    ],
    pitfalls: [
      'Without USAGE on the schema, table grants do nothing ("permission denied for schema").',
      'A column grant does not override a table-level grant: revoke the table SELECT first.',
      'Default privileges apply only to objects created by the role they were defined for.'
    ],
    related: ['sql-roles', 'sql-rls', 'sql-views-security', 'sql-functions-security'],
    links: ['id:pg-intern-salaries', 'id:pg-readonly-role', 'id:pg-schema-privilege', 'id:pg-h-hijack-fix'],
    sources: [PG('ddl-priv', 'Privileges'), PG('sql-alterdefaultprivileges', 'ALTER DEFAULT PRIVILEGES')]
  },
  {
    id: 'sql-rls', group: 'PostgreSQL access control', title: 'Row-level security (RLS)',
    summary: 'Policies that filter rows per user, enforced by the database on every query.',
    keywords: ['row level security', 'row-level security', 'rls', 'policy', 'create policy', 'enable row level security', 'force row level security', 'using', 'with check', 'tenant', 'branch sees own rows', 'current_user', 'bypassrls'],
    what: [
      'Row-level security attaches **policies** to a table that decide, per row, whether the current user may see or change it, e.g. "each branch sees only its own sales".'
    ],
    how: [
      '- `ALTER TABLE sales ENABLE ROW LEVEL SECURITY;` turns it on.',
      '- `CREATE POLICY branch_only ON sales USING (branch = current_user);` filters reads (and which rows UPDATE/DELETE can touch); `WITH CHECK (...)` restricts what new or updated rows may contain.',
      '- The PostgreSQL docs say that with RLS enabled and **no policy**, a default-deny policy applies: no rows are visible.',
      '- Superusers and roles with `BYPASSRLS` always bypass it; table owners normally bypass it too, unless you run `ALTER TABLE ... FORCE ROW LEVEL SECURITY`.'
    ],
    steps: [
      '```',
      'ALTER TABLE sales ENABLE ROW LEVEL SECURITY;',
      'CREATE POLICY branch_only ON sales FOR SELECT USING (branch = current_user);',
      'SET ROLE mxp;  SELECT DISTINCT branch FROM sales;  RESET ROLE;',
      '```'
    ],
    why: [
      'Filtering in the application fails the first time someone queries the table directly. RLS enforces the rule for every client.'
    ],
    pitfalls: [
      'Testing as a superuser or the table owner shows every row; test as the real role.',
      'Views run with their owner\u2019s rights by default and can bypass RLS (see the views topic).',
      'Policies are combined with OR (permissive) unless declared `AS RESTRICTIVE`.'
    ],
    related: ['sql-views-security', 'sql-privileges', 'sql-roles'],
    links: ['id:pg-row-level-security', 'id:pg-h-view-invoker'],
    sources: [PG('ddl-rowsecurity', 'Row security policies'), PG('sql-createpolicy', 'CREATE POLICY')]
  },
  {
    id: 'sql-views-security', group: 'PostgreSQL access control', title: 'Views for access control: security_barrier and security_invoker',
    summary: 'Publish a safe subset of a table through a view, and know whose permissions the view uses.',
    keywords: ['view', 'create view', 'security_barrier', 'security_invoker', 'view owner', 'expose subset', 'directory view', 'leaky view', 'materialized'],
    what: [
      'A view is a stored query that behaves like a table. Granting SELECT on a view that shows only some columns or rows is a classic way to share part of a table.'
    ],
    how: [
      '- PostgreSQL documents that, by default, access to the tables underneath a view is checked with the **view owner\u2019s** permissions. So users need SELECT on the view only, not on the base table.',
      '- That also means a view owned by a superuser or the table owner can **bypass row-level security**.',
      '- `WITH (security_invoker = true)` makes the view check the underlying tables (and their RLS policies) with the **caller\u2019s** permissions instead.',
      '- `WITH (security_barrier)` should be used when the view is meant to restrict rows: it stops functions in a user\u2019s query from seeing rows the view\u2019s own WHERE clause would have filtered out.'
    ],
    steps: [
      '```',
      'CREATE VIEW staff_directory WITH (security_barrier) AS',
      '  SELECT name, dept, phone FROM employees WHERE active;',
      'GRANT SELECT ON staff_directory TO everyone;',
      'ALTER VIEW branch_orders SET (security_invoker = true);',
      '```'
    ],
    why: [
      'Views let you share data without exposing whole tables, but the owner-rights default can quietly undo a row-level security design.'
    ],
    pitfalls: [
      'Check who owns a view before relying on RLS behind it.',
      'A view without security_barrier can leak filtered rows through a crafted function in the caller\u2019s WHERE clause.',
      'Changing a view definition with `CREATE OR REPLACE` keeps grants; dropping it does not.'
    ],
    related: ['sql-rls', 'sql-privileges', 'sql-matviews'],
    links: ['id:pg-view-security-barrier', 'id:pg-h-view-invoker'],
    sources: [PG('sql-createview', 'CREATE VIEW'), PG('rules-privileges', 'Rules and privileges (security barrier views)')]
  },
  {
    id: 'sql-functions-security', group: 'PostgreSQL access control', title: 'SECURITY DEFINER functions and search_path hijacking',
    summary: 'Functions that run with their owner\u2019s rights, and how a planted object in the search path can hijack them.',
    keywords: ['security definer', 'security invoker', 'function', 'search_path', 'hijack', 'search path', 'pg_proc', 'pg_namespace', 'execute', 'revoke execute', 'public schema', 'create privilege', 'pg_temp', 'privilege escalation'],
    what: [
      'A function normally runs with the caller\u2019s rights (`SECURITY INVOKER`). A `SECURITY DEFINER` function runs with its **owner\u2019s** rights, which lets you give a narrow action ("reset this customer\u2019s flag") without granting the table itself.'
    ],
    how: [
      'Unqualified names are looked up through `search_path` (by default `"$user", public`). If an untrusted user can create objects in a schema that is searched first, they can plant a function or table with the same name and have it run instead, possibly with elevated rights.',
      'The PostgreSQL documentation\u2019s advice for SECURITY DEFINER functions:',
      '- set a safe `search_path` on the function (trusted schemas, with `pg_temp` last): `SET search_path = admin, pg_temp`;',
      '- revoke the default `EXECUTE` from `PUBLIC` and grant it only to the role that needs it.',
      'The documentation also notes that from PostgreSQL 15 on, new databases no longer let every user create objects in `public`, but databases upgraded from older versions keep that permission until you run `REVOKE CREATE ON SCHEMA public FROM PUBLIC;`.',
      'To investigate: `pg_proc` lists functions and `pg_namespace` their schemas, so you can find two functions with the same name in different schemas.'
    ],
    steps: [
      '```',
      'SELECT n.nspname, p.proname, p.prosecdef FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace',
      "WHERE p.proname = 'normalize_sku';",
      'REVOKE CREATE ON SCHEMA public FROM PUBLIC;',
      'ALTER FUNCTION admin.reset_flag(int) SET search_path = admin, pg_temp;',
      'REVOKE EXECUTE ON FUNCTION admin.reset_flag(int) FROM PUBLIC;',
      'GRANT EXECUTE ON FUNCTION admin.reset_flag(int) TO support;',
      '```'
    ],
    why: [
      'A SECURITY DEFINER function owned by an admin is a door with the admin\u2019s keys. Without a pinned search_path and restricted EXECUTE, anyone can walk through it.'
    ],
    pitfalls: [
      'New functions are executable by PUBLIC unless you revoke it.',
      'Qualifying names inside the function (`admin.table`) helps, but operators and functions can still be resolved through search_path; set it explicitly.',
      'Keep the evidence (the planted object) before removing it during an incident.'
    ],
    related: ['sql-privileges', 'sql-triggers', 'sql-roles'],
    links: ['ch:pg-c4', 'id:pg-h-definer', 'id:pg-h-lockdown-func'],
    sources: [PG('sql-createfunction', 'CREATE FUNCTION (Writing SECURITY DEFINER functions safely)'), PG('ddl-schemas', 'Schemas (search path, public schema)')]
  },
  {
    id: 'sql-triggers', group: 'PostgreSQL access control', title: 'Triggers and audit tables',
    summary: 'Run a function automatically on INSERT, UPDATE or DELETE, for example to record who changed what.',
    keywords: ['trigger', 'create trigger', 'trigger function', 'audit', 'audit log', 'history table', 'old', 'new', 'tg_op', 'after update', 'before insert', 'plpgsql', 'who changed'],
    what: [
      'A trigger calls a function automatically when rows are inserted, updated or deleted. Audit triggers copy the old and new values, the time and the user into an audit table.'
    ],
    how: [
      '- A trigger function (in PL/pgSQL) returns `trigger` and sees the row through `OLD` and `NEW`, the operation in `TG_OP`.',
      '- `CREATE TRIGGER ... AFTER UPDATE ON prices FOR EACH ROW EXECUTE FUNCTION audit_prices();` attaches it.',
      '- To make the audit table tamper-resistant: ordinary roles get no INSERT/UPDATE/DELETE on it, and the trigger function is `SECURITY DEFINER` (owned by a role that may write there), with a pinned `search_path`.',
      '- `current_user` inside a SECURITY DEFINER function is the owner; `session_user` is who logged in, which is usually what an audit wants.'
    ],
    steps: [
      '```',
      'CREATE FUNCTION audit_prices() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = audit, pg_temp AS $$',
      'BEGIN',
      '  INSERT INTO audit.price_changes(sku, old_price, new_price, changed_by, changed_at)',
      '  VALUES (OLD.sku, OLD.price, NEW.price, session_user, now());',
      '  RETURN NEW;',
      'END $$;',
      'CREATE TRIGGER prices_audit AFTER UPDATE OF price ON prices FOR EACH ROW EXECUTE FUNCTION audit_prices();',
      '```'
    ],
    why: [
      '"Who changed the prices?" can only be answered if something recorded it at the time, and an audit trail users can edit is not evidence.'
    ],
    pitfalls: [
      'Triggers add work to every write; keep them small.',
      'A superuser or the table owner can still disable triggers; audit those roles separately.',
      'Revoke EXECUTE on the trigger function from PUBLIC so it cannot be called directly.'
    ],
    related: ['sql-functions-security', 'sql-privileges'],
    links: ['id:pg-h-audit-trigger', 'ch:pg-c7'],
    sources: [PG('plpgsql-trigger', 'PL/pgSQL trigger functions'), PG('sql-createtrigger', 'CREATE TRIGGER')]
  },
  // ---------------- Performance ----------------
  {
    id: 'sql-explain', group: 'Performance', title: 'Reading query plans: EXPLAIN and EXPLAIN ANALYZE',
    summary: 'See how PostgreSQL will run a query: Seq Scan, Index Scan, Sort, estimated and actual rows.',
    keywords: ['explain', 'explain analyze', 'query plan', 'execution plan', 'seq scan', 'index scan', 'index only scan', 'bitmap', 'sort', 'cost', 'rows', 'slow query', 'buffers', 'planner'],
    what: [
      '`EXPLAIN` shows the plan the planner chose for a query; `EXPLAIN ANALYZE` actually runs it and adds real times and row counts.'
    ],
    how: [
      'Read the plan as a tree, innermost lines first:',
      '- **Seq Scan**: reads the whole table (fine for small tables or when most rows match).',
      '- **Index Scan** / **Index Only Scan**: uses an index to find a few rows (index-only means the table itself was not needed).',
      '- **Bitmap Heap Scan**: collects many matches from an index, then reads them in table order.',
      '- **Sort**: the rows had to be sorted; an index in the right order can avoid it.',
      '- `cost=start..total` are planner estimates in arbitrary units; `rows=` is the estimated row count. With ANALYZE, compare `rows=` estimated against `actual ... rows=`: a big mismatch means bad statistics.',
      '- `Filter:` lines show conditions applied after reading rows, and how many were removed.'
    ],
    steps: [
      '```',
      "EXPLAIN SELECT * FROM parcels WHERE tracking_code = 'HF123';",
      "EXPLAIN ANALYZE SELECT * FROM orders WHERE customer_id = 42 ORDER BY placed_at DESC LIMIT 10;",
      '```'
    ],
    why: [
      'You cannot fix a slow query by guessing. The plan shows whether it reads every row, sorts millions or misjudges how many rows match.'
    ],
    pitfalls: [
      '`EXPLAIN ANALYZE` really executes the statement; wrap an UPDATE or DELETE in `BEGIN` ... `ROLLBACK`.',
      'Plans on a tiny test table differ from production; the planner rightly prefers Seq Scan on small tables.',
      'Run it twice: the first run may include reading data from disk into cache.'
    ],
    related: ['sql-indexes', 'sql-statistics'],
    links: ['id:pg-slow-lookup', 'id:pg-h-tracking', 'id:pg-explain-analyze-fix', 'id:pg-composite-index'],
    sources: [PG('using-explain', 'Using EXPLAIN')]
  },
  {
    id: 'sql-indexes', group: 'Performance', title: 'Indexes: B-tree, multicolumn, partial, expression and covering',
    summary: 'Which index serves which query, and why an index can exist and still be ignored.',
    keywords: ['index', 'create index', 'b-tree', 'btree', 'multicolumn index', 'composite index', 'partial index', 'expression index', 'lower(email)', 'covering index', 'include', 'index only scan', 'concurrently', 'column order'],
    what: [
      'An index is a separate sorted structure that lets the database find rows without reading the whole table. The default type, B-tree, serves equality, ranges and ORDER BY.'
    ],
    how: [
      '- **Multicolumn**: `(customer_id, placed_at)` is sorted by the first column, then the second within it. It serves `WHERE customer_id = ? ORDER BY placed_at DESC` well, but not a filter on `placed_at` alone. Put equality columns first, then the range or sort column.',
      '- **Expression**: `WHERE lower(email) = ...` cannot use an index on `email`; it needs `CREATE INDEX ON users (lower(email));`.',
      '- **Partial**: `CREATE INDEX ON parcels (eta) WHERE status = \'in_transit\';` indexes only matching rows; small and fast, but used only when the query has a compatible condition.',
      '- **Covering**: `INCLUDE (col)` adds non-key columns to the index so an **index-only scan** can return them without visiting the table. Included columns cannot be searched on.',
      '- `CREATE INDEX CONCURRENTLY` builds without blocking writes (slower, and cannot run inside a transaction block).'
    ],
    steps: [
      '```',
      'CREATE INDEX CONCURRENTLY orders_cust_placed ON orders (customer_id, placed_at DESC);',
      'CREATE INDEX users_email_lower ON users (lower(email));',
      'EXPLAIN SELECT id FROM users WHERE lower(email) = \'a@b.it\';',
      '```'
    ],
    why: [
      'The right index turns a full scan of millions of rows into a few page reads. The wrong one costs write speed and disk while doing nothing.'
    ],
    pitfalls: [
      'Every index slows INSERT, UPDATE and DELETE; do not index everything.',
      'Functions or type casts on the indexed column in WHERE usually stop a plain index being used.',
      'A failed `CONCURRENTLY` build leaves an INVALID index behind (see index maintenance).'
    ],
    related: ['sql-explain', 'sql-index-health', 'sql-statistics', 'sql-foreign-keys'],
    links: ['id:pg-slow-lookup', 'id:pg-composite-index', 'id:pg-expression-index', 'id:pg-covering-index', 'id:pg-explain-analyze-fix', 'id:pg-h-partial', 'id:pg-h-expr-index', 'id:pg-h-fk-index', 'id:pg-h-tracking'],
    sources: [PG('indexes', 'Indexes'), PG('sql-createindex', 'CREATE INDEX'), PG('indexes-index-only-scans', 'Index-only scans and covering indexes')]
  },
  {
    id: 'sql-index-health', group: 'Performance', title: 'Index maintenance: invalid, unused and duplicate indexes',
    summary: 'Find indexes that cost writes but help no query, and rebuild ones a failed build left invalid.',
    keywords: ['invalid index', 'indisvalid', 'reindex', 'reindex concurrently', 'unused index', 'duplicate index', 'redundant index', 'pg_stat_user_indexes', 'idx_scan', 'index bloat', 'write speed'],
    what: [
      'Indexes need housekeeping: some are never used, some duplicate others, and some are left **invalid** by a failed concurrent build.'
    ],
    how: [
      '- The PostgreSQL docs explain that a failed `CREATE INDEX CONCURRENTLY` leaves an "invalid" index: ignored by queries but still updated on every write. psql\u2019s `\\d` marks it `INVALID`; `pg_index.indisvalid` is false. Fix it with `REINDEX INDEX CONCURRENTLY name` or drop and re-create it.',
      '- `pg_stat_user_indexes.idx_scan` counts how often each index was used since statistics were last reset. Zero over a long period suggests an unused index.',
      '- An index on `(a)` is redundant when one on `(a, b)` exists, because the multicolumn index also serves queries on `a` alone.'
    ],
    steps: [
      '```',
      'SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;',
      'REINDEX INDEX CONCURRENTLY orders_cust_placed;',
      'SELECT indexrelname, idx_scan FROM pg_stat_user_indexes WHERE relname = \'orders\' ORDER BY idx_scan;',
      'DROP INDEX CONCURRENTLY orders_customer_only;',
      '```'
    ],
    why: [
      'Every useless index slows every write and wastes disk and cache. Removing them speeds up imports and busy tables for free.'
    ],
    pitfalls: [
      'Do not drop an index that enforces a primary key or unique constraint.',
      'Usage counters are per server; check replicas too before calling an index unused.',
      'Statistics may have been reset recently; check how long they cover.'
    ],
    related: ['sql-indexes', 'sql-vacuum'],
    links: ['id:pg-h-invalid-index', 'id:pg-h-unused-indexes'],
    sources: [PG('sql-createindex', 'CREATE INDEX (building indexes concurrently)'), PG('sql-reindex', 'REINDEX'), PG('monitoring-stats', 'The cumulative statistics system')]
  },
  {
    id: 'sql-statistics', group: 'Performance', title: 'Planner statistics and ANALYZE',
    summary: 'The planner guesses row counts from statistics; stale statistics mean bad plans.',
    keywords: ['analyze', 'statistics', 'planner statistics', 'pg_stats', 'estimates', 'row estimate', 'autovacuum', 'n_live_tup', 'bad plan', 'planner is guessing', 'vacuum analyze'],
    what: [
      'The planner chooses between scans and join methods by estimating how many rows each step returns. Those estimates come from statistics (row counts, common values, value distributions) that `ANALYZE` collects.'
    ],
    how: [
      '- `ANALYZE table;` samples the table and updates its statistics; `VACUUM (ANALYZE) table;` does both jobs.',
      '- Autovacuum normally runs ANALYZE automatically after enough rows change, but a big load or delete can leave statistics stale until it catches up.',
      '- `pg_stat_user_tables` shows `last_analyze` / `last_autoanalyze`; `pg_stats` shows the collected values.',
      '- In `EXPLAIN ANALYZE`, estimated rows far from actual rows is the tell-tale sign.'
    ],
    steps: [
      '```',
      "SELECT relname, n_live_tup, last_analyze, last_autoanalyze FROM pg_stat_user_tables WHERE relname = 'shipments';",
      'ANALYZE shipments;',
      'EXPLAIN ANALYZE SELECT * FROM shipments WHERE status = \'delayed\';',
      '```'
    ],
    why: [
      'After a bulk import, queries can suddenly become slow simply because the planner still thinks the table is tiny. One ANALYZE fixes it.'
    ],
    pitfalls: [
      'ANALYZE samples; very skewed data may need a higher statistics target for the column.',
      'Temporary tables are not analysed by autovacuum.',
      'ANALYZE does not reclaim space; that is VACUUM\u2019s job.'
    ],
    related: ['sql-explain', 'sql-vacuum'],
    links: ['id:pg-h-stats'],
    sources: [PG('planner-stats', 'Statistics used by the planner'), PG('sql-analyze', 'ANALYZE')]
  },
  {
    id: 'sql-vacuum', group: 'Performance', title: 'VACUUM, dead rows, HOT updates and fillfactor',
    summary: 'Why updates leave old row versions behind, how VACUUM reclaims them, and how fillfactor helps.',
    keywords: ['vacuum', 'autovacuum', 'dead tuples', 'n_dead_tup', 'bloat', 'mvcc', 'hot update', 'heap only tuple', 'fillfactor', 'autovacuum_vacuum_scale_factor', 'vacuum full'],
    what: [
      'PostgreSQL never overwrites a row in place. An UPDATE writes a new version and marks the old one dead; a DELETE marks rows dead. This (MVCC) lets readers keep seeing consistent data. `VACUUM` later makes the space of dead rows reusable.'
    ],
    how: [
      '- **Autovacuum** runs VACUUM and ANALYZE automatically when enough rows have changed (by default a fraction of the table, set by `autovacuum_vacuum_scale_factor`). Busy tables can be given a lower per-table threshold: `ALTER TABLE t SET (autovacuum_vacuum_scale_factor = 0.05);`.',
      '- `pg_stat_user_tables.n_dead_tup` shows dead rows waiting; `last_autovacuum` when it last ran.',
      '- Plain `VACUUM` runs alongside normal reads and writes. `VACUUM FULL` rewrites the table to shrink the file but locks it exclusively.',
      '- **HOT (heap-only tuple) updates**: when an update changes no indexed column and the new version fits on the same page, PostgreSQL skips updating the indexes. Lowering the table\u2019s `fillfactor` (e.g. 80) leaves free space on each page, making HOT updates more likely.'
    ],
    steps: [
      '```',
      "SELECT relname, n_live_tup, n_dead_tup, last_autovacuum FROM pg_stat_user_tables ORDER BY n_dead_tup DESC LIMIT 5;",
      'ALTER TABLE parcels SET (fillfactor = 80, autovacuum_vacuum_scale_factor = 0.05);',
      'VACUUM (ANALYZE) parcels;',
      '```'
    ],
    why: [
      'Tables that are updated constantly grow and slow down if vacuum cannot keep up. Tuning it per table keeps them compact without downtime.'
    ],
    pitfalls: [
      'A long-open transaction stops VACUUM from removing rows that transaction might still see.',
      'A new fillfactor applies to pages written afterwards; existing pages change only when rewritten.',
      'Avoid `VACUUM FULL` on busy tables during working hours.'
    ],
    related: ['sql-statistics', 'sql-transactions', 'sql-index-health'],
    links: ['id:pg-h-fillfactor'],
    sources: [PG('routine-vacuuming', 'Routine vacuuming'), PG('storage-hot', 'Heap-only tuples (HOT)')]
  },
  {
    id: 'sql-timeouts', group: 'Performance', title: 'Timeouts: statement_timeout and idle_in_transaction_session_timeout',
    summary: 'Guardrails that cancel runaway queries and end sessions that sit in an open transaction.',
    keywords: ['timeout', 'statement_timeout', 'idle_in_transaction_session_timeout', 'lock_timeout', 'alter role set', 'runaway query', 'report never ends', 'idle in transaction', 'connection pool', 'pg_stat_activity'],
    what: [
      'PostgreSQL can enforce time limits per session, per role or per database, so one bad query or forgotten transaction cannot hold resources forever.'
    ],
    how: [
      'From the PostgreSQL documentation:',
      '- `statement_timeout` aborts any statement that runs longer than the limit;',
      '- `idle_in_transaction_session_timeout` terminates a session that has been idle inside an open transaction longer than the limit;',
      '- both default to 0 (disabled).',
      'Attach them where they belong: `ALTER ROLE reporting SET statement_timeout = \'5min\';` applies to every **new** session of that role. `lock_timeout` limits how long a statement waits for a lock.',
      '`pg_stat_activity` shows current sessions, their `state` (`active`, `idle in transaction`, …) and how long the query has run.'
    ],
    steps: [
      '```',
      "SELECT pid, usename, state, now() - xact_start AS in_xact, left(query, 60) FROM pg_stat_activity WHERE state <> 'idle';",
      "ALTER ROLE reporting SET statement_timeout = '5min';",
      "ALTER ROLE app SET idle_in_transaction_session_timeout = '60s';",
      '```'
    ],
    why: [
      'A report that runs for hours or an app that leaves transactions open can exhaust connections, block writers and stop vacuum. Timeouts turn those into a clean, visible error.'
    ],
    pitfalls: [
      'Role settings apply to new sessions; existing ones keep the old value.',
      'A server-wide statement_timeout also hits maintenance jobs and migrations; prefer per-role settings.',
      'A cancelled statement rolls back its transaction\u2019s work.'
    ],
    related: ['sql-transactions', 'sql-roles'],
    links: ['id:pg-h-timeouts', 'id:pg-h-role-timeouts'],
    sources: [PG('runtime-config-client', 'Client connection defaults (timeouts)'), PG('monitoring-stats', 'pg_stat_activity and statistics views')]
  },
  {
    id: 'sql-partitioning', group: 'Performance', title: 'Table partitioning',
    summary: 'Split a huge table into child tables by date or key, so retention is a DROP instead of a DELETE.',
    keywords: ['partition', 'partitioning', 'partition by range', 'declarative partitioning', 'retention', 'detach partition', 'drop partition', 'partition pruning', 'time series', 'events table'],
    what: [
      'Declarative partitioning makes one logical table out of several child tables (partitions), each holding a range or list of key values, for example one partition per month.'
    ],
    how: [
      '```',
      'CREATE TABLE events (id bigint, at timestamptz NOT NULL, payload jsonb) PARTITION BY RANGE (at);',
      "CREATE TABLE events_2026_12 PARTITION OF events FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');",
      '```',
      '- Inserts are routed to the right partition automatically.',
      '- Queries that filter on the partition key read only the matching partitions (**partition pruning**).',
      '- Retention becomes `ALTER TABLE events DETACH PARTITION events_2025_11;` then `DROP TABLE events_2025_11;`, which is instant and leaves no dead rows, unlike a huge DELETE.'
    ],
    steps: [
      'Create partitions ahead of time (or a `DEFAULT` partition) so inserts for a new month have somewhere to go.'
    ],
    why: [
      'Deleting a month of rows from a billion-row table is slow and leaves bloat. Dropping a partition takes milliseconds.'
    ],
    pitfalls: [
      'An insert with no matching partition fails unless a DEFAULT partition exists.',
      'Queries that do not filter on the key scan every partition.',
      'Primary keys and unique constraints on a partitioned table must include the partition key.'
    ],
    related: ['sql-vacuum', 'sql-matviews'],
    links: ['id:pg-h-partition'],
    sources: [PG('ddl-partitioning', 'Table partitioning')]
  },
  {
    id: 'sql-matviews', group: 'Performance', title: 'Materialized views',
    summary: 'Store an expensive query\u2019s result as a table, index it, and refresh it on a schedule.',
    keywords: ['materialized view', 'matview', 'refresh materialized view', 'concurrently', 'dashboard', 'precompute', 'cache', 'unique index'],
    what: [
      'A materialized view runs a query once and stores the result like a table. Dashboards read the stored result instantly instead of re-running the heavy query on every page load.'
    ],
    how: [
      '- `CREATE MATERIALIZED VIEW daily_volume AS SELECT ... GROUP BY ...;` stores the result.',
      '- You can index it like a table.',
      '- The data is a snapshot: `REFRESH MATERIALIZED VIEW daily_volume;` recomputes it; the PostgreSQL docs warn that a plain refresh could block other sessions trying to read the view.',
      '- `REFRESH MATERIALIZED VIEW CONCURRENTLY` lets readers keep using the old contents during the refresh, but requires a **unique index** on the view that uses only column names, with no WHERE clause.'
    ],
    steps: [
      '```',
      'CREATE MATERIALIZED VIEW daily_volume AS',
      '  SELECT date_trunc(\'day\', shipped_at) AS day, count(*) FROM shipments GROUP BY 1;',
      'CREATE UNIQUE INDEX ON daily_volume (day);',
      'REFRESH MATERIALIZED VIEW CONCURRENTLY daily_volume;',
      '```'
    ],
    why: [
      'One heavy aggregate refreshed every few minutes is far cheaper than the same aggregate run by every dashboard viewer.'
    ],
    pitfalls: [
      'The data is only as fresh as the last refresh; show the refresh time to users.',
      'Refresh needs scheduling (cron, a job scheduler, or an extension).',
      'CONCURRENTLY is slower than a plain refresh and needs the unique index.'
    ],
    related: ['sql-views-security', 'sql-partitioning'],
    links: ['id:pg-h-matview'],
    sources: [PG('rules-materializedviews', 'Materialized views'), PG('sql-refreshmaterializedview', 'REFRESH MATERIALIZED VIEW')]
  },
  {
    id: 'sql-fulltext', group: 'Performance', title: 'Full-text search with tsvector and GIN',
    summary: 'Search ticket text by words, not by LIKE patterns, and make it fast with a GIN index.',
    keywords: ['full text search', 'full-text', 'tsvector', 'tsquery', 'to_tsvector', 'to_tsquery', 'websearch_to_tsquery', '@@', 'gin', 'lexeme', 'like slow', 'search text'],
    what: [
      'Full-text search turns text into **lexemes** (normalised words, e.g. "printers" → "printer") in a `tsvector`, and matches them against a `tsquery`. It finds words in any order and form, which `LIKE \'%printer%\'` cannot do efficiently.'
    ],
    how: [
      "- `to_tsvector('english', body) @@ websearch_to_tsquery('english', 'printer jam')` is true when the text contains both words.",
      "- A **GIN** index on the same expression makes it fast: `CREATE INDEX ON tickets USING gin (to_tsvector('english', body));`. The query must use the same expression (and the same configuration) to use the index.",
      '- Alternatively store the vector in a generated column and index that.'
    ],
    steps: [
      '```',
      "CREATE INDEX tickets_body_fts ON tickets USING gin (to_tsvector('english', body));",
      "EXPLAIN SELECT id FROM tickets WHERE to_tsvector('english', body) @@ websearch_to_tsquery('english', 'printer jam');",
      '```'
    ],
    why: [
      '`LIKE \'%word%\'` scans every row and misses other word forms. Full-text search with an index answers in milliseconds and matches what people mean.'
    ],
    pitfalls: [
      'Always pass the text search configuration explicitly so the index expression and the query match.',
      'Stop words (such as "the") are dropped and never match.',
      'GIN indexes are slower to update; heavy-write tables may need tuning.'
    ],
    related: ['sql-jsonb', 'sql-indexes'],
    links: ['id:pg-h-fts-gin'],
    sources: [PG('textsearch-tables', 'Full text search: tables and indexes'), PG('textsearch-indexes', 'Preferred index types for text search')]
  },
  // ---------------- SQL Server security ----------------
  {
    id: 'ms-logins-users', group: 'SQL Server security', title: 'SQL Server logins, database users and orphaned users',
    summary: 'Logins authenticate to the server; users grant rights inside one database; SIDs connect them.',
    keywords: ['login', 'logins', 'database user', 'create login', 'create user', 'for login', 'sid', 'orphaned user', 'alter user with login', 'sys.server_principals', 'sys.database_principals', 'sa', 'disable sa', 'default database', 'without login'],
    what: [
      'SQL Server separates two levels: a **login** (server level, stored in `master`) proves who is connecting; a **database user** (inside each database) holds that person\u2019s permissions there. A login has no access to a database until a user is mapped to it.'
    ],
    how: [
      '- `CREATE LOGIN reporting WITH PASSWORD = \'…\', DEFAULT_DATABASE = SalesDB;` then, in the database, `CREATE USER reporting FOR LOGIN reporting;` and add it to a role.',
      '- `sys.server_principals` lists logins; `sys.database_principals` lists the users of the current database.',
      '- Microsoft\u2019s documentation explains that the user stores the **SID** of its login. After a database is restored on another server, a login with the same name but a different SID leaves the user **orphaned**. Repair it with `ALTER USER name WITH LOGIN = login;` (the older `sp_change_users_login` is deprecated).',
      '- Hardening guides disable the built-in `sa` login: `ALTER LOGIN sa DISABLE;`, after confirming named administrator accounts work.'
    ],
    steps: [
      '```sql',
      "CREATE LOGIN reporting WITH PASSWORD = 'Use-a-real-secret-1!', DEFAULT_DATABASE = SalesDB;",
      'USE SalesDB;',
      'CREATE USER reporting FOR LOGIN reporting;',
      'ALTER ROLE db_datareader ADD MEMBER reporting;',
      '-- after a restore: find users whose SID matches no login',
      "SELECT dp.name FROM sys.database_principals dp LEFT JOIN sys.server_principals sp ON dp.sid = sp.sid WHERE dp.type = 'S' AND sp.sid IS NULL AND dp.principal_id > 4;",
      '```'
    ],
    why: [
      '"The app cannot log in after we moved the database" is usually an orphaned user. Understanding login versus user also prevents giving server-wide rights when only one database needs access.'
    ],
    pitfalls: [
      'Dropping and re-creating a login gives it a new SID, which orphans its users again.',
      'Disabling `sa` without a working alternative admin login locks you out.',
      'A login whose default database is missing or inaccessible can fail to connect.'
    ],
    related: ['ms-server-roles', 'ms-db-roles', 'ms-contained'],
    links: ['id:ms-disable-sa', 'id:ms-reporting-login', 'id:ms-orphaned-user', 'id:ms-default-db-orphan'],
    sources: [MS('t-sql/statements/create-login-transact-sql', 'CREATE LOGIN (Transact-SQL)'), MS('sql-server/failover-clusters/troubleshoot-orphaned-users-sql-server', 'Troubleshoot orphaned users')]
  },
  {
    id: 'ms-server-roles', group: 'SQL Server security', title: 'Fixed server roles and sysadmin',
    summary: 'sysadmin can do anything on the instance; narrower roles exist for specific duties.',
    keywords: ['server role', 'sysadmin', 'serveradmin', 'securityadmin', 'dbcreator', 'setupadmin', 'processadmin', 'bulkadmin', 'diskadmin', 'alter server role', 'least privilege', 'application login'],
    what: [
      'Server-level roles group permissions over the whole instance. Members of **sysadmin** can perform any activity on the server and are treated as the owner (`dbo`) in every database.'
    ],
    how: [
      'The fixed server roles in Microsoft\u2019s documentation are sysadmin, serveradmin, securityadmin, processadmin, setupadmin, bulkadmin, diskadmin, dbcreator and public; SQL Server 2022 added more granular `##MS_...##` roles.',
      '- `ALTER SERVER ROLE dbcreator ADD MEMBER deploy_svc;` / `DROP MEMBER`.',
      '- List members: `SELECT r.name, m.name FROM sys.server_role_members rm JOIN sys.server_principals r ON r.principal_id = rm.role_principal_id JOIN sys.server_principals m ON m.principal_id = rm.member_principal_id;`',
      'An application login should have no server roles at all, only a database user with the roles it needs.'
    ],
    steps: [
      '```sql',
      'ALTER SERVER ROLE dbcreator ADD MEMBER deploy_svc;',
      'ALTER SERVER ROLE sysadmin DROP MEMBER deploy_svc;',
      '```',
      'Add the narrow role before removing sysadmin, so the account keeps working.'
    ],
    why: [
      'A web application running as sysadmin turns any SQL injection into full control of the server and every database on it.'
    ],
    pitfalls: [
      'Members of securityadmin can grant themselves more; treat it as nearly as powerful as sysadmin.',
      'Windows groups can be logins; check their members too.',
      'Removing sysadmin from a login that owns jobs or databases may break them; check first.'
    ],
    related: ['ms-logins-users', 'ms-db-roles'],
    links: ['id:ms-server-roles', 'id:ms-h-web-sysadmin', 'id:ms-disable-sa'],
    sources: [MS('relational-databases/security/authentication-access/server-level-roles', 'Server-level roles')]
  },
  {
    id: 'ms-db-roles', group: 'SQL Server security', title: 'Database roles, db_owner and DENY',
    summary: 'db_datareader and db_datawriter for apps, db_owner rarely, and why DENY beats GRANT.',
    keywords: ['database role', 'db_owner', 'db_datareader', 'db_datawriter', 'db_denydatareader', 'db_denydatawriter', 'deny', 'grant', 'revoke', 'sp_helprolemember', 'alter role add member', 'permission denied', 'dbo'],
    what: [
      'Fixed database roles bundle common permissions inside one database: `db_datareader` (read all tables), `db_datawriter` (insert, update, delete), `db_owner` (everything in the database), and the deny roles `db_denydatareader` / `db_denydatawriter`.'
    ],
    how: [
      '- `ALTER ROLE db_datareader ADD MEMBER app;` / `DROP MEMBER`; `EXEC sp_helprolemember;` lists memberships.',
      '- Permissions combine from the user and all its roles. Microsoft\u2019s DENY documentation states that DENY takes precedence over all permissions, except that it does not apply to object owners or sysadmin members.',
      '- So a user in both `db_datareader` and `db_denydatareader` cannot read: remove the deny role, not add more grants.',
      '- When reducing an over-privileged app, add the narrow roles **before** removing `db_owner`, so it never loses access mid-change.'
    ],
    steps: [
      '```sql',
      'USE HRDB;',
      'EXEC sp_helprolemember;',
      'ALTER ROLE db_datareader ADD MEMBER hr_app;',
      'ALTER ROLE db_datawriter ADD MEMBER hr_app;',
      'ALTER ROLE db_owner DROP MEMBER hr_app;',
      'ALTER ROLE db_denydatareader DROP MEMBER report_user;',
      '```'
    ],
    why: [
      'db_owner lets an application drop tables and change permissions. Narrow roles limit the damage of a bug or a breach, and knowing DENY precedence solves "it has db_datareader but still cannot read".'
    ],
    pitfalls: [
      'A table-level DENY does not override a column-level GRANT (an exception noted by Microsoft).',
      'Removing a database user does not remove its server login; clean up both for departed staff.',
      'sysadmin members and object owners are never affected by DENY.'
    ],
    related: ['ms-server-roles', 'ms-logins-users', 'ms-ownership'],
    links: ['id:ms-db-owner-audit', 'id:ms-h-app-roles', 'id:ms-h-deny-precedence'],
    sources: [MS('relational-databases/security/authentication-access/database-level-roles', 'Database-level roles'), MS('t-sql/statements/deny-transact-sql', 'DENY (Transact-SQL)')]
  },
  {
    id: 'ms-contained', group: 'SQL Server security', title: 'Contained database users',
    summary: 'Users that authenticate inside the database itself, so the database moves without orphaned logins.',
    keywords: ['contained database', 'contained user', 'containment', 'partial', 'contained database authentication', 'sp_configure', 'portable database', 'with password'],
    what: [
      'A contained database user authenticates at the database itself, with no login in `master`. Because the user and its password travel with the database, moving the database to another server does not create orphaned users.'
    ],
    how: [
      '1. Enable the instance option: `EXEC sp_configure \'contained database authentication\', 1; RECONFIGURE;`',
      '2. Make the database partially contained: `ALTER DATABASE PartnerPortal SET CONTAINMENT = PARTIAL;`',
      '3. Create the user with its own password: `CREATE USER partner_app WITH PASSWORD = \'…\';` and add its roles.',
      '4. Remove the old login-mapped user and, if nothing else uses it, the server login.',
      'Microsoft notes that the connection string must name the user database, because that is where the user lives.'
    ],
    steps: [
      '```sql',
      "EXEC sp_configure 'contained database authentication', 1; RECONFIGURE;",
      'ALTER DATABASE PartnerPortal SET CONTAINMENT = PARTIAL;',
      'USE PartnerPortal;',
      "CREATE USER partner_app WITH PASSWORD = 'Use-a-real-secret-2!';",
      'ALTER ROLE db_datareader ADD MEMBER partner_app;',
      '```'
    ],
    why: [
      'Databases that move between servers (migrations, DR, test copies) keep working without remapping logins each time.'
    ],
    pitfalls: [
      'The connection must specify the database; connecting to master with that user fails.',
      'Contained users are managed per database; server-wide password policies and audits need extra attention.',
      'Re-apply role memberships after recreating a user.'
    ],
    related: ['ms-logins-users', 'ms-db-roles'],
    links: ['id:ms-contained-user', 'id:ms-h-contained-clean'],
    sources: [MS('relational-databases/security/contained-database-users-making-your-database-portable', 'Contained database users')]
  },
  {
    id: 'ms-ownership', group: 'SQL Server security', title: 'Database ownership and ALTER AUTHORIZATION',
    summary: 'Every database has an owner login; a login that owns a database cannot be dropped.',
    keywords: ['database owner', 'owner_sid', 'dbo', 'alter authorization', 'cannot drop login', 'sa owner', 'ownership', 'departed admin'],
    what: [
      'Each database has an owner, a server login recorded as `owner_sid` in `sys.databases` and mapped to the `dbo` user inside the database. Restoring or creating a database often makes the person who did it the owner.'
    ],
    how: [
      '- Find owners: `SELECT name, SUSER_SNAME(owner_sid) AS owner FROM sys.databases;`',
      '- Change one: `ALTER AUTHORIZATION ON DATABASE::SalesDB TO svc_dbowner;` (the new owner must be a login).',
      '- A login that owns a database cannot be dropped until ownership moves.'
    ],
    steps: [
      '```sql',
      'SELECT name, SUSER_SNAME(owner_sid) AS owner FROM sys.databases;',
      'ALTER AUTHORIZATION ON DATABASE::SalesDB TO svc_dbowner;',
      'DROP LOGIN dana;',
      '```'
    ],
    why: [
      'Offboarding fails, or leaves a departed admin as the all-powerful owner, if database ownership is not checked.'
    ],
    pitfalls: [
      'Owning a database grants full control of it; choose a dedicated, disabled-for-login or tightly controlled account.',
      'Changing the owner can affect cross-database ownership chaining.',
      'Check SQL Agent jobs owned by the login as well.'
    ],
    related: ['ms-logins-users', 'ms-db-roles'],
    links: ['id:ms-h-owner'],
    sources: [MS('t-sql/statements/alter-authorization-transact-sql', 'ALTER AUTHORIZATION (Transact-SQL)')]
  },
  // ---------------- SQL Server backup and recovery ----------------
  {
    id: 'ms-recovery-models', group: 'SQL Server backup and recovery', title: 'Recovery models and the transaction log',
    summary: 'SIMPLE, FULL and BULK_LOGGED decide whether log backups and point-in-time restore are possible.',
    keywords: ['recovery model', 'simple', 'full', 'bulk_logged', 'bulk-logged', 'transaction log', 'log full', 'error 9002', 'log_reuse_wait_desc', 'log backup', 'log chain', 'dbcc sqlperf', 'checkpoint', 'log growth'],
    what: [
      'Every SQL Server database writes changes to its **transaction log**. The **recovery model** decides when log space is reused and which restores are possible.'
    ],
    how: [
      'From Microsoft\u2019s documentation:',
      '- **SIMPLE**: no log backups; log space is reclaimed automatically; you can restore only to the end of a full or differential backup.',
      '- **FULL**: requires log backups; the log keeps growing until a log backup is taken; allows restore to a point in time.',
      '- **BULK_LOGGED**: like FULL, but most bulk operations are minimally logged; the page lists point-in-time recovery as not supported (you can recover to the end of any backup).',
      'Log backups start a **log chain** only after a full backup. Switching to SIMPLE breaks the chain; switching FULL → BULK_LOGGED → FULL keeps it, and you should take a log backup after switching back.',
      'When the log fills (error 9002), `sys.databases.log_reuse_wait_desc` tells you what it is waiting for (often `LOG_BACKUP`).'
    ],
    steps: [
      '```sql',
      'SELECT name, recovery_model_desc, log_reuse_wait_desc FROM sys.databases;',
      'ALTER DATABASE SalesDB SET RECOVERY FULL;',
      "BACKUP DATABASE SalesDB TO DISK = 'D:\\bak\\SalesDB_full.bak' WITH CHECKSUM;   -- starts the chain",
      "BACKUP LOG SalesDB TO DISK = 'D:\\bak\\SalesDB_log1.trn' WITH CHECKSUM;",
      '```'
    ],
    why: [
      'The recovery model is a business decision about acceptable data loss. A FULL database without log backups fills its disk; a SIMPLE one cannot be restored to "just before the mistake".'
    ],
    pitfalls: [
      'FULL recovery without scheduled log backups means the log grows until the disk is full.',
      'Shrinking the log file does not fix the cause; take a log backup.',
      'Test and dev copies often inherit FULL from production without anyone backing up their logs.'
    ],
    related: ['ms-backups', 'ms-restore'],
    links: ['id:ms-log-chain', 'id:ms-bulk-logged-switch', 'id:ms-h-log-full', 'id:ms-h-recovery-drift'],
    sources: [MS('relational-databases/backup-restore/recovery-models-sql-server', 'Recovery models'), MS('relational-databases/logs/troubleshoot-a-full-transaction-log-sql-server-error-9002', 'Troubleshoot a full transaction log (error 9002)')]
  },
  {
    id: 'ms-backups', group: 'SQL Server backup and recovery', title: 'SQL Server backups: full, differential, log, COPY_ONLY and CHECKSUM',
    summary: 'The backup types, how they chain together, and how to make backups you can trust.',
    keywords: ['backup', 'backup database', 'backup log', 'full backup', 'differential', 'differential base', 'log backup', 'copy_only', 'checksum', 'restore verifyonly', 'backup checksum default', 'msdb', 'backupset', 'tail-log'],
    what: [
      'SQL Server has three main backup types: **full** (the whole database), **differential** (changes since the last full backup, its "base") and **log** (log records since the previous log backup).'
    ],
    how: [
      '- A differential restores only on top of the full backup it is based on.',
      '- Microsoft\u2019s documentation says a `COPY_ONLY` full backup cannot serve as a differential base and does not affect the differential base, so an ad-hoc copy for developers does not disturb the regular sequence.',
      '- `WITH CHECKSUM` computes and stores checksums while backing up, and fails if it finds a damaged page. The server option `backup checksum default` (0 by default) turns this on for every backup.',
      '- `RESTORE VERIFYONLY FROM DISK = ...` checks that the backup set is complete and readable, and verifies checksums if present. Microsoft notes it does **not** verify the structure of the data; only a real restore (plus `DBCC CHECKDB`) proves that.',
      '- `msdb.dbo.backupset` records what was backed up and when.'
    ],
    steps: [
      '```sql',
      "BACKUP DATABASE SalesDB TO DISK = 'D:\\bak\\SalesDB_dev_copy.bak' WITH COPY_ONLY, CHECKSUM;",
      "RESTORE VERIFYONLY FROM DISK = 'D:\\bak\\SalesDB_dev_copy.bak' WITH CHECKSUM;",
      "EXEC sp_configure 'backup checksum default', 1; RECONFIGURE;",
      '```'
    ],
    why: [
      'A backup that silently contains a damaged page, or an extra full backup that quietly becomes the differential base, is discovered at the worst moment: during a restore.'
    ],
    pitfalls: [
      'Without CHECKSUM at backup time, VERIFYONLY cannot check the data pages\u2019 checksums.',
      'A non-copy-only full backup taken "just for a copy" resets the differential base.',
      'Backups on the same disk as the database are not disaster recovery.'
    ],
    related: ['ms-recovery-models', 'ms-restore', 'ms-corruption'],
    links: ['id:ms-backup-checksum', 'id:ms-h-copy-only', 'id:ms-log-chain', 'id:ms-h-instance-tuning'],
    sources: [MS('relational-databases/backup-restore/copy-only-backups-sql-server', 'Copy-only backups'), MS('t-sql/statements/restore-statements-verifyonly-transact-sql', 'RESTORE VERIFYONLY'), MS('database-engine/configure-windows/backup-checksum-default', 'Server configuration: backup checksum default')]
  },
  {
    id: 'ms-restore', group: 'SQL Server backup and recovery', title: 'Restoring: sequences, NORECOVERY, tail-log, STOPAT and drills',
    summary: 'Full, then differential, then logs in order, all WITH NORECOVERY except the last.',
    keywords: ['restore', 'restore database', 'restore log', 'norecovery', 'recovery', 'restoring state', 'stuck in restoring', 'tail-log backup', 'stopat', 'point in time', 'with move', 'with replace', 'restore drill', 'disaster recovery'],
    what: [
      'A restore rebuilds a database from a chain of backups. Each step either leaves the database waiting for more (`NORECOVERY`, state RESTORING) or finishes and brings it online (`RECOVERY`).'
    ],
    how: [
      'A typical sequence:',
      '1. **Tail-log backup** (if the database still exists): `BACKUP LOG db TO DISK = ... WITH NORECOVERY;` captures the last changes and, per Microsoft, puts the database into the restoring state so it cannot change afterwards.',
      '2. `RESTORE DATABASE db FROM DISK = full WITH NORECOVERY;` (add `REPLACE` to overwrite an existing database, `MOVE` to put files elsewhere).',
      '3. The latest **differential** based on that full backup, `WITH NORECOVERY` (skipping the logs it covers).',
      '4. Each later **log** backup in order, `WITH NORECOVERY`.',
      '5. Finish with `RECOVERY` on the last one, or separately: `RESTORE DATABASE db WITH RECOVERY;`.',
      '**Point in time**: add `STOPAT = \'2026-12-14T10:13:59\'` to the log restores; Microsoft documents that recovery stops at the latest commit at or before that time.',
      'A database "stuck in RESTORING" was restored WITH NORECOVERY and is waiting: run `RESTORE DATABASE db WITH RECOVERY;` if no more backups are to be applied.',
      'A **restore drill** restores under a new name (`WITH MOVE`, e.g. `HRDB_DR`) and checks the data, without touching production.'
    ],
    steps: [
      '```sql',
      "RESTORE DATABASE SalesDB FROM DISK = 'D:\\bak\\full.bak' WITH NORECOVERY, REPLACE;",
      "RESTORE DATABASE SalesDB FROM DISK = 'D:\\bak\\diff.bak' WITH NORECOVERY;",
      "RESTORE LOG SalesDB FROM DISK = 'D:\\bak\\log3.trn' WITH NORECOVERY, STOPAT = '2026-12-14T10:13:59';",
      "RESTORE DATABASE SalesDB WITH RECOVERY;",
      '```'
    ],
    why: [
      'Restores happen under pressure. Knowing the order and the NORECOVERY rule means you do not accidentally bring a database online half-restored, or lose the last hour by skipping the tail-log backup.'
    ],
    pitfalls: [
      'RECOVERY too early ends the sequence; further logs can no longer be applied.',
      'Logs must be restored in order with no gaps.',
      'Run restores from `master`, not from inside the database being restored.'
    ],
    related: ['ms-backups', 'ms-recovery-models', 'ms-corruption', 'ms-tde'],
    links: ['id:ms-tail-log', 'id:ms-restore-sequence', 'id:ms-h-restoring', 'id:ms-h-pitr', 'id:ms-h-drill-restore'],
    sources: [MS('relational-databases/backup-restore/tail-log-backups-sql-server', 'Tail-log backups'), MS('relational-databases/backup-restore/restore-a-sql-server-database-to-a-point-in-time-full-recovery-model', 'Restore to a point in time')]
  },
  {
    id: 'ms-corruption', group: 'SQL Server backup and recovery', title: 'Corruption, SUSPECT databases and DBCC CHECKDB',
    summary: 'Check integrity, verify backups before using them, and restore rather than repair.',
    keywords: ['corruption', 'suspect', 'suspect database', 'dbcc checkdb', 'repair_allow_data_loss', 'torn page', 'checksum error', 'msg 824', 'integrity', 'with replace', 'damaged media'],
    what: [
      'Storage faults can damage database pages. A database SQL Server cannot recover at startup may be marked **SUSPECT**. `DBCC CHECKDB` checks the logical and physical integrity of every object in a database.'
    ],
    how: [
      '- Run `DBCC CHECKDB (db) WITH NO_INFOMSGS;` regularly, so you find damage while good backups still exist.',
      '- Microsoft recommends restoring from the last known good backup as the primary way to recover from CHECKDB errors; `REPAIR_ALLOW_DATA_LOSS` is a last resort that can delete data.',
      '- Before overwriting a damaged database, verify the backups you plan to use (`RESTORE VERIFYONLY ... WITH CHECKSUM`) and pick the newest good full backup and its complete log chain.',
      '- Overwrite with `RESTORE DATABASE ... WITH REPLACE, NORECOVERY`, roll the logs forward, finish `WITH RECOVERY`, then run CHECKDB again.'
    ],
    steps: [
      '```sql',
      "SELECT name, state_desc FROM sys.databases WHERE state_desc <> 'ONLINE';",
      "RESTORE VERIFYONLY FROM DISK = 'D:\\bak\\Payroll_full.bak' WITH CHECKSUM;",
      "RESTORE DATABASE PayrollDB FROM DISK = 'D:\\bak\\Payroll_full.bak' WITH REPLACE, NORECOVERY;",
      "RESTORE LOG PayrollDB FROM DISK = 'D:\\bak\\Payroll_log1.trn' WITH RECOVERY;",
      'DBCC CHECKDB (PayrollDB) WITH NO_INFOMSGS;',
      '```'
    ],
    why: [
      'Restoring the newest backup without checking it can replace one damaged database with another. Verify first, then restore.'
    ],
    pitfalls: [
      'Repair options can silently discard rows; use them only when no good backup exists.',
      'Fix the underlying storage problem too, or the damage returns.',
      'Keep copies of the damaged files before overwriting, in case you need them.'
    ],
    related: ['ms-backups', 'ms-restore'],
    links: ['id:ms-h-corrupt-suspect'],
    sources: [MS('t-sql/database-console-commands/dbcc-checkdb-transact-sql', 'DBCC CHECKDB'), MS('t-sql/statements/restore-statements-verifyonly-transact-sql', 'RESTORE VERIFYONLY')]
  },
  {
    id: 'ms-tde', group: 'SQL Server backup and recovery', title: 'TDE certificates: the backup you cannot restore without',
    summary: 'Transparent Data Encryption protects files and backups, but only the server certificate can unlock them.',
    keywords: ['tde', 'transparent data encryption', 'certificate', 'backup certificate', 'create certificate from file', 'private key', 'master key', 'msg 33111', 'encrypted backup', 'restore fails'],
    what: [
      '**Transparent Data Encryption (TDE)** encrypts a database\u2019s data and log files, and therefore its backups. The encryption key is protected by a **certificate** stored in the `master` database of the server.'
    ],
    how: [
      '- To restore or attach a TDE database on another server, that server needs the same certificate **with its private key**. Microsoft\u2019s documentation requires keeping copies of both the certificate file and the private key file.',
      '- Back them up when you enable TDE: `BACKUP CERTIFICATE TDECert TO FILE = \'...\' WITH PRIVATE KEY (FILE = \'...\', ENCRYPTION BY PASSWORD = \'...\');`',
      '- On the target: create a database master key if none exists, then `CREATE CERTIFICATE TDECert FROM FILE = \'...\' WITH PRIVATE KEY (FILE = \'...\', DECRYPTION BY PASSWORD = \'...\');`, then restore.'
    ],
    steps: [
      '```sql',
      'USE master;',
      "CREATE MASTER KEY ENCRYPTION BY PASSWORD = 'Use-a-real-secret-3!';",
      "CREATE CERTIFICATE TDECert FROM FILE = 'D:\\keys\\TDECert.cer'",
      "  WITH PRIVATE KEY (FILE = 'D:\\keys\\TDECert.pvk', DECRYPTION BY PASSWORD = '<password used at backup>');",
      "RESTORE DATABASE PayrollDB FROM DISK = 'D:\\bak\\Payroll_full.bak' WITH RECOVERY;",
      '```'
    ],
    why: [
      'Without the certificate backup, encrypted backups are unreadable by design. Losing it with the server means losing the data.'
    ],
    pitfalls: [
      'Store the certificate backup and its password separately from the database backups.',
      'Rotating the certificate means backing up the new one; keep old ones while older backups still depend on them.',
      'The password used to back up the private key is needed to restore it.'
    ],
    related: ['ms-restore', 'ms-backups'],
    links: ['id:ms-h-tde-cert'],
    sources: [MS('relational-databases/security/encryption/move-a-tde-protected-database-to-another-sql-server', 'Move a TDE-protected database'), MS('relational-databases/security/encryption/transparent-data-encryption', 'Transparent Data Encryption')]
  },
  {
    id: 'ms-instance-config', group: 'SQL Server backup and recovery', title: 'Instance settings: max server memory, parallelism and sp_configure',
    summary: 'Server-wide settings that matter after install: memory cap, cost threshold for parallelism, defaults.',
    keywords: ['sp_configure', 'reconfigure', 'max server memory', 'memory', 'cost threshold for parallelism', 'maxdop', 'parallelism', 'configuration drift', 'show advanced options', 'instance tuning'],
    what: [
      '`sp_configure` reads and changes instance-wide settings; `RECONFIGURE` applies them. A few defaults are worth reviewing on every new server.'
    ],
    how: [
      '- **max server memory (MB)**: Microsoft documents the default as 2,147,483,647 MB, effectively unlimited, so SQL Server can take memory the operating system needs. Its guidance for a starting point is about 75 % of the memory not used by other processes.',
      '- **cost threshold for parallelism**: the estimated cost above which a query may use a parallel plan; the default is 5, which Microsoft calls a starting point rather than a recommendation. Many teams raise it so small queries stay single-threaded.',
      '- **backup checksum default**: set to 1 to add checksums to every backup.',
      '- Several options are "advanced": enable `show advanced options` first to see them.'
    ],
    steps: [
      '```sql',
      "EXEC sp_configure 'show advanced options', 1; RECONFIGURE;",
      "EXEC sp_configure 'max server memory (MB)', 24576;",
      "EXEC sp_configure 'cost threshold for parallelism', 50;",
      "EXEC sp_configure 'backup checksum default', 1;",
      'RECONFIGURE;',
      'SELECT name, value, value_in_use FROM sys.configurations WHERE name IN (\'max server memory (MB)\', \'cost threshold for parallelism\');',
      '```'
    ],
    why: [
      'An unlimited memory setting can starve the operating system, and defaults chosen decades ago rarely suit current hardware. Checking them is part of every server build and audit.'
    ],
    pitfalls: [
      'Values set without RECONFIGURE are not in use (`value` vs `value_in_use`).',
      'Choose memory caps from the server\u2019s actual RAM and other workloads; there is no universal number.',
      'Record settings in your build scripts so a rebuilt server does not drift back to defaults.'
    ],
    related: ['ms-backups'],
    links: ['id:ms-h-instance-tuning'],
    sources: [MS('database-engine/configure-windows/server-memory-server-configuration-options', 'Server memory configuration options'), MS('database-engine/configure-windows/configure-the-cost-threshold-for-parallelism-server-configuration-option', 'Cost threshold for parallelism')]
  }
  ];
  if (typeof module !== 'undefined' && module.exports) module.exports = T; else g.TopicGuide.register('sql', T);
})(typeof window !== 'undefined' ? window : globalThis);
