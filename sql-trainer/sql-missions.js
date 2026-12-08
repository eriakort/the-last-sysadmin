// SQL Sysadmin — mission data (prototype).
// Missions follow the same shape as the Linux and Network missions: a ticket,
// a story, a diagnose question, three hints, a starting state (`seed`),
// declarative `success` checks and a reference `solution`. The solution is
// never shown in the game; the test suite runs it to prove every mission is
// solvable and that the seed alone does not already pass.
(function (global) {
  'use strict';

  const LEVELS = [
    { id: 0, name: 'Orientation', summary: 'What a database is, the psql console, and finding your way around.' },
    { id: 1, name: 'Querying', summary: 'SELECT, filtering, sorting, NULLs, joins and aggregates.' },
    { id: 2, name: 'Building', summary: 'Data types, keys and constraints, and safe data changes.' },
    { id: 3, name: 'Admin basics', summary: 'Logins, users, roles, privileges and least privilege.' },
    { id: 4, name: 'Backup and recovery', summary: 'Recovery models, backup types and the log chain.' },
    { id: 5, name: 'Performance', summary: 'Query plans, indexes and statistics.' }
  ];

  const SHOP_SEED = `
CREATE TABLE customers (
  id      integer PRIMARY KEY,
  name    text NOT NULL,
  email   text NOT NULL,
  region  text NOT NULL
);
INSERT INTO customers VALUES
  (1,'Ada Lovelace','ada@example.com','North'),
  (2,'Alan Turing','alan@example.com','South'),
  (3,'Grace Hopper','grace@example.com','North'),
  (4,'Edsger Dijkstra','edsger@example.com','East'),
  (5,'Barbara Liskov','barbara@example.com','West'),
  (6,'Ken Thompson','ken@example.com','East'),
  (7,'Margaret Hamilton','margaret@example.com','South');
CREATE TABLE orders (
  id          integer PRIMARY KEY,
  customer_id integer NOT NULL REFERENCES customers(id),
  amount      numeric(10,2) NOT NULL,
  placed_on   date NOT NULL
);
INSERT INTO orders VALUES
  (101,1,120.00,'2026-11-02'),(102,1,80.50,'2026-11-09'),(103,2,42.00,'2026-11-03'),
  (104,3,310.25,'2026-11-11'),(105,4,15.00,'2026-11-12'),(106,4,64.75,'2026-11-20'),
  (107,6,220.00,'2026-11-21'),(108,3,18.40,'2026-11-28');
CREATE TABLE products (
  id     integer PRIMARY KEY,
  name   text NOT NULL,
  price  numeric(10,2) NOT NULL,
  stock  integer NOT NULL
);
INSERT INTO products VALUES
  (1,'USB-C dock',189.00,4),(2,'27" monitor',329.00,0),(3,'Mechanical keyboard',119.00,12),
  (4,'Noise-cancelling headset',249.00,3),(5,'Webcam',79.00,0),(6,'Laptop stand',45.00,20),
  (7,'Thunderbolt cable',39.00,30),(8,'Ergonomic mouse',99.00,7),(9,'UPS 1500VA',289.00,2),
  (10,'Rack shelf',59.00,5);
`;

  const postgres = [
    {
      id: 'pg-first-look', engine: 'postgres', level: 0,
      title: 'Where is the data?',
      story: 'You have just been given access to the shop database. A colleague needs a quick fact from it before a meeting, and you have never looked inside it before.',
      objective: 'Find out how many customers are stored in the database. Return the answer as a single number from a query.',
      ticket: { id: 'DBA-1001', from: 'Noor · Sales operations', priority: 'P4', symptom: 'Quick one: how many customers do we actually have on file? I need the number for the 10:00 meeting.' },
      diagnose: {
        q: 'You are connected with psql. Which console command lists the tables in the current database?',
        options: ['\\dt', 'SHOW TABLES;', 'ls'],
        answer: 0,
        because: 'psql meta-commands start with a backslash; \\dt lists tables. SHOW TABLES is MySQL syntax, and ls is a shell command, not SQL.'
      },
      hints: [
        'Start with `\\dt` to see which tables exist, then `\\d customers` to see its columns.',
        'An aggregate function counts rows for you.',
        'Run `SELECT count(*) FROM customers;`'
      ],
      seed: SHOP_SEED,
      success: [{ type: 'result_matches', label: 'Your last query returns the customer count', reference: 'SELECT count(*) FROM customers' }],
      solution: ['SELECT count(*) FROM customers;'],
      debrief: 'count(*) counts rows. Meta-commands such as \\dt and \\d are features of the psql client, not of SQL itself, which is why other tools use different commands.'
    },
    {
      id: 'pg-filter-sort', engine: 'postgres', level: 1,
      title: 'The price list',
      story: 'The purchasing team wants a short list of the most expensive products that can actually be shipped today.',
      objective: 'Return the name and price of the five most expensive products that are in stock (stock above zero), most expensive first.',
      ticket: { id: 'DBA-1014', from: 'Ilse · Purchasing', priority: 'P3', symptom: 'Can you pull the top 5 priciest items we actually have on the shelf? Name and price is enough, highest first please.' },
      diagnose: {
        q: 'Which clause keeps only the rows where stock is above zero?',
        options: ['WHERE stock > 0', 'HAVING stock > 0', 'ORDER BY stock > 0'],
        answer: 0,
        because: 'WHERE filters individual rows before any grouping. HAVING filters groups after aggregation, and ORDER BY only sorts.'
      },
      hints: [
        'You need three things: a filter, a sort order and a row limit.',
        'Sort with `ORDER BY price DESC` and keep five rows with `LIMIT 5`.',
        'Run `SELECT name, price FROM products WHERE stock > 0 ORDER BY price DESC LIMIT 5;`'
      ],
      seed: SHOP_SEED,
      success: [{ type: 'result_matches', ordered: true, label: 'Top five in-stock products, highest price first', reference: 'SELECT name, price FROM products WHERE stock > 0 ORDER BY price DESC LIMIT 5' }],
      solution: ['SELECT name, price FROM products WHERE stock > 0 ORDER BY price DESC LIMIT 5;'],
      debrief: 'Without ORDER BY, SQL guarantees no row order at all, so LIMIT on its own returns an arbitrary five rows.'
    },
    {
      id: 'pg-group-totals', engine: 'postgres', level: 1,
      title: 'The regional report',
      story: 'Finance built the monthly regional report by hand and the totals do not add up. They want the numbers straight from the database.',
      objective: 'Return each region and the total order amount for customers in that region (two columns: region, total). Regions with no orders may be left out.',
      ticket: { id: 'DBA-1022', from: 'Tomás · Finance', priority: 'P2', symptom: 'Our spreadsheet says North did 600 in November but I do not trust it. Can you give me the real order total per region?' },
      diagnose: {
        q: 'Order amounts are in `orders`, but the region is in `customers`. What do you need before you can total by region?',
        options: ['A join from orders to customers on the customer id', 'A second database', 'A UNION of the two tables'],
        answer: 0,
        because: 'A join combines related rows from both tables using the key they share (orders.customer_id = customers.id). UNION stacks rows of the same shape instead.'
      },
      hints: [
        'Join `orders` to `customers` so each order row knows its region.',
        'Then use `GROUP BY region` with `sum(amount)`.',
        'Run `SELECT c.region, sum(o.amount) AS total FROM orders o JOIN customers c ON c.id = o.customer_id GROUP BY c.region;`'
      ],
      seed: SHOP_SEED,
      success: [{ type: 'result_matches', label: 'One row per region with its order total', reference: 'SELECT c.region, sum(o.amount) FROM orders o JOIN customers c ON c.id = o.customer_id GROUP BY c.region' }],
      solution: ['SELECT c.region, sum(o.amount) AS total FROM orders o JOIN customers c ON c.id = o.customer_id GROUP BY c.region;'],
      debrief: 'Every column in the SELECT list must either be grouped or aggregated. The real North total is 529.15, not the 600 in the spreadsheet.'
    },
    {
      id: 'pg-left-join', engine: 'postgres', level: 1,
      title: 'Customers who never ordered',
      story: 'Marketing wants to send a welcome-back voucher to customers who registered but have never placed an order.',
      objective: 'Return the names of customers who have no orders at all.',
      ticket: { id: 'DBA-1031', from: 'Leila · Marketing', priority: 'P3', symptom: 'Who signed up but never bought anything? Just the names, please.' },
      diagnose: {
        q: 'An inner JOIN between customers and orders drops some customers entirely. Which ones?',
        options: ['Customers with no matching order', 'Customers with more than one order', 'Customers whose region is NULL'],
        answer: 0,
        because: 'An inner join keeps only rows that match on both sides. A LEFT JOIN keeps every customer and fills the order columns with NULL when nothing matches.'
      },
      hints: [
        'Keep every customer with a LEFT JOIN to orders.',
        'Customers without orders have NULL in the order columns after the join.',
        'Run `SELECT c.name FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE o.id IS NULL;`'
      ],
      seed: SHOP_SEED,
      success: [{ type: 'result_matches', label: 'Exactly the customers with no orders', reference: 'SELECT c.name FROM customers c WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id)' }],
      solution: ['SELECT c.name FROM customers c LEFT JOIN orders o ON o.customer_id = c.id WHERE o.id IS NULL;'],
      debrief: 'Test for missing matches with IS NULL, never with = NULL: comparing anything to NULL yields NULL, which is not true. NOT EXISTS is an equally valid answer.'
    },
    {
      id: 'pg-dup-unique', engine: 'postgres', level: 2,
      title: 'The duplicate newsletter',
      story: 'Some subscribers receive every newsletter twice. The signup form never checked whether an email address was already registered.',
      objective: 'Remove the duplicate subscribers, keeping the oldest row (lowest id) for each email, then make the database reject duplicate emails in future.',
      ticket: { id: 'DBA-1046', from: 'Support queue', priority: 'P2', symptom: 'Three complaints today from people getting two copies of the newsletter. Please make it stop for good.' },
      diagnose: {
        q: 'Deleting the duplicates fixes today’s data. What stops the problem coming back?',
        options: ['A UNIQUE constraint on email', 'A nightly script that deletes duplicates', 'An index on id'],
        answer: 0,
        because: 'A UNIQUE constraint makes the database itself refuse a second row with the same email. A cleanup script leaves a window for duplicates, and id is already unique.'
      },
      hints: [
        'Find the duplicates first: `SELECT email, count(*) FROM subscribers GROUP BY email HAVING count(*) > 1;`',
        'Delete rows that have an older row with the same email (a self-join or `USING` clause), then add the constraint.',
        'Run `DELETE FROM subscribers a USING subscribers b WHERE a.email = b.email AND a.id > b.id;` then `ALTER TABLE subscribers ADD CONSTRAINT subscribers_email_key UNIQUE (email);`'
      ],
      seed: `
CREATE TABLE subscribers (id integer PRIMARY KEY, email text NOT NULL, joined date NOT NULL);
INSERT INTO subscribers VALUES
  (1,'ada@example.com','2026-01-04'),(2,'alan@example.com','2026-02-11'),(3,'ada@example.com','2026-03-02'),
  (4,'grace@example.com','2026-03-15'),(5,'ken@example.com','2026-04-01'),(6,'grace@example.com','2026-05-20'),
  (7,'grace@example.com','2026-06-08'),(8,'barbara@example.com','2026-07-19');
`,
      success: [
        { type: 'scalar_equals', label: 'Each email appears exactly once', sql: 'SELECT count(*) - count(DISTINCT email) FROM subscribers', equals: 0, failReason: 'Some emails still appear more than once.' },
        { type: 'scalar_equals', label: 'The oldest row of every subscriber is kept', sql: "SELECT count(*) FROM subscribers WHERE id IN (1,2,4,5,8)", equals: 5, failReason: 'An original (lowest id) subscriber row was deleted.' },
        { type: 'constraint_exists', label: 'The database rejects duplicate emails', table: 'subscribers', kind: 'u', columns: ['email'] }
      ],
      solution: [
        'DELETE FROM subscribers a USING subscribers b WHERE a.email = b.email AND a.id > b.id;',
        'ALTER TABLE subscribers ADD CONSTRAINT subscribers_email_key UNIQUE (email);'
      ],
      debrief: 'Adding a UNIQUE constraint fails while duplicates exist, which is why the cleanup comes first. Constraints keep data correct no matter which application writes to the table.'
    },
    {
      id: 'pg-intern-salaries', engine: 'postgres', level: 3,
      title: 'The intern can see salaries',
      story: 'A reporting role was created for the summer intern with a broad grant on the employees table. HR has noticed that it exposes salaries.',
      objective: 'Make sure the role `intern` can no longer read the salary column, while it can still read id, name and department.',
      ticket: { id: 'DBA-1058', from: 'Hannah · HR', priority: 'P1', symptom: 'The intern just mentioned a colleague’s salary in passing. That must not be visible to them. They still need names and departments for the org chart.' },
      diagnose: {
        q: '`\\dp employees` shows `intern=r/postgres`. What does that mean?',
        options: ['intern has SELECT (read) on every column of the table', 'intern can only read rows it inserted', 'intern is the owner of the table'],
        answer: 0,
        because: 'In access privileges, r means SELECT, granted here by postgres on the whole table. A table-level grant covers every column, including salary.'
      },
      hints: [
        'A table-level grant covers every column. Remove it first with REVOKE.',
        'PostgreSQL can grant SELECT on specific columns: `GRANT SELECT (col1, col2) ON table TO role;`',
        'Run `REVOKE SELECT ON employees FROM intern;` then `GRANT SELECT (id, name, department) ON employees TO intern;`'
      ],
      seed: `
CREATE TABLE employees (id integer PRIMARY KEY, name text NOT NULL, department text NOT NULL, salary numeric(10,2) NOT NULL);
INSERT INTO employees VALUES (1,'Ada Lovelace','Engineering',98000),(2,'Alan Turing','Research',104000),(3,'Grace Hopper','Platform',112000),(4,'Ken Thompson','Platform',99000);
CREATE ROLE intern NOLOGIN;
GRANT SELECT ON employees TO intern;
`,
      success: [
        { type: 'privilege', label: 'intern cannot read salary', role: 'intern', table: 'employees', column: 'salary', priv: 'SELECT', expect: false },
        { type: 'privilege', label: 'intern can read name', role: 'intern', table: 'employees', column: 'name', priv: 'SELECT', expect: true },
        { type: 'privilege', label: 'intern can read department', role: 'intern', table: 'employees', column: 'department', priv: 'SELECT', expect: true },
        { type: 'privilege', label: 'intern can read id', role: 'intern', table: 'employees', column: 'id', priv: 'SELECT', expect: true }
      ],
      solution: ['REVOKE SELECT ON employees FROM intern;', 'GRANT SELECT (id, name, department) ON employees TO intern;'],
      debrief: 'Least privilege means granting only what a role needs. You can test it yourself with `SET ROLE intern;` then a query, and `RESET ROLE;` afterwards. For row-level rules, PostgreSQL also offers row-level security policies.'
    },
    {
      id: 'pg-slow-lookup', engine: 'postgres', level: 5,
      title: 'Checkout is slow',
      story: 'The order history page looks up all orders for one customer. Since the orders table grew, the page takes seconds to load.',
      objective: 'Make the query `SELECT * FROM orders WHERE customer_id = 42` use an index instead of scanning the whole table.',
      ticket: { id: 'DBA-1067', from: 'Web team on-call', priority: 'P2', symptom: '"My orders" takes 4–5 s for every customer since Monday. Nothing changed on our side except more orders.' },
      diagnose: {
        q: '`EXPLAIN SELECT * FROM orders WHERE customer_id = 42;` shows `Seq Scan on orders`. What does that tell you?',
        options: ['PostgreSQL reads every row of the table to find the matches', 'The query uses the primary key index', 'The table is locked'],
        answer: 0,
        because: 'A sequential scan reads the whole table. With no index on customer_id, the planner has no faster way to find one customer’s rows.'
      },
      hints: [
        'Use `EXPLAIN` on the query to see the plan before and after your change.',
        'Create an index on the column used in the WHERE clause.',
        'Run `CREATE INDEX orders_customer_id_idx ON orders (customer_id);` then `ANALYZE orders;` and check the plan again.'
      ],
      seed: `
CREATE TABLE orders (id integer PRIMARY KEY, customer_id integer NOT NULL, amount numeric(10,2) NOT NULL, placed_on date NOT NULL);
INSERT INTO orders SELECT g, 1 + (g % 5000), round((random() * 500)::numeric, 2), date '2026-01-01' + (g % 330) FROM generate_series(1, 40000) AS g;
ANALYZE orders;
`,
      success: [
        { type: 'index_exists', label: 'An index starts with customer_id', table: 'orders', columns: ['customer_id'] },
        { type: 'plan_uses_index', label: 'The lookup query now uses an index', query: 'SELECT * FROM orders WHERE customer_id = 42' }
      ],
      solution: ['CREATE INDEX orders_customer_id_idx ON orders (customer_id);', 'ANALYZE orders;'],
      debrief: 'Indexes speed up reads on selective columns but cost space and slow down writes, so add them for real query patterns. `EXPLAIN ANALYZE` also runs the query and shows actual timings.'
    },
    {
      id: 'pg-not-null-default', engine: 'postgres', level: 2,
      title: 'Orders without a status',
      story: 'The new fulfilment app crashes whenever it meets an order with no status. Older imports left the status empty on some orders, and nothing stops it happening again.',
      objective: 'Set every missing order status to pending, make pending the default for new orders, and make the database reject orders without a status. Do not change orders that already have a status.',
      ticket: { id: 'DBA-1083', from: 'Fulfilment team', priority: 'P2', symptom: 'The picker app throws "status is null" on about a dozen old orders. Can the database guarantee a status from now on?' },
      diagnose: {
        q: 'You run `ALTER TABLE orders ALTER COLUMN status SET NOT NULL;` first. What happens?',
        options: ['It fails, because existing rows still contain NULL in status', 'It succeeds and deletes the rows with NULL', 'It succeeds and fills NULLs with an empty string'],
        answer: 0,
        because: 'Adding NOT NULL checks every existing row and fails if any row violates it. Fix the data first, then add the constraint. A DEFAULT only applies to future inserts.'
      },
      hints: [
        'Count the problem rows: `SELECT count(*) FROM orders WHERE status IS NULL;`',
        'Three steps: UPDATE the NULL rows, then ALTER COLUMN ... SET DEFAULT, then ALTER COLUMN ... SET NOT NULL.',
        "Run `UPDATE orders SET status = 'pending' WHERE status IS NULL;` then `ALTER TABLE orders ALTER COLUMN status SET DEFAULT 'pending';` and `ALTER TABLE orders ALTER COLUMN status SET NOT NULL;`"
      ],
      seed: `
CREATE TABLE orders (id integer PRIMARY KEY, customer text NOT NULL, status text, placed_on date NOT NULL);
INSERT INTO orders SELECT g, 'customer ' || g, CASE WHEN g % 7 = 0 THEN NULL WHEN g % 3 = 0 THEN 'shipped' ELSE 'packed' END, date '2026-11-01' + (g % 30) FROM generate_series(1, 90) AS g;
`,
      success: [
        { type: 'scalar_equals', label: 'No order is missing a status', sql: 'SELECT count(*) FROM orders WHERE status IS NULL', equals: 0, failReason: 'Some orders still have no status.' },
        { type: 'scalar_equals', label: 'The old orders now say pending', sql: "SELECT count(*) FROM orders WHERE status = 'pending'", equals: 12, failReason: 'The 12 orders that had no status should now be pending, and no others.' },
        { type: 'scalar_equals', label: 'Existing statuses are unchanged', sql: "SELECT count(*) FROM orders WHERE status IN ('shipped','packed')", equals: 78, failReason: 'Orders that already had a status were changed.' },
        { type: 'scalar_equals', label: 'New orders default to pending', sql: "SELECT column_default LIKE '''pending''%' FROM information_schema.columns WHERE table_name = 'orders' AND column_name = 'status'", equals: 'true', failReason: "status has no DEFAULT 'pending' yet." },
        { type: 'scalar_equals', label: 'The database rejects a missing status', sql: "SELECT is_nullable FROM information_schema.columns WHERE table_name = 'orders' AND column_name = 'status'", equals: 'NO', failReason: 'status still accepts NULL.' }
      ],
      solution: ["UPDATE orders SET status = 'pending' WHERE status IS NULL;", "ALTER TABLE orders ALTER COLUMN status SET DEFAULT 'pending';", 'ALTER TABLE orders ALTER COLUMN status SET NOT NULL;'],
      debrief: 'A DEFAULT fills in values the application leaves out, and NOT NULL rejects explicit NULLs. Together they guarantee the column, whichever application writes the row. On big tables, adding NOT NULL scans the whole table, so plan it for a quiet period.'
    },
    {
      id: 'pg-foreign-key', engine: 'postgres', level: 2,
      title: 'Orders for customers who do not exist',
      story: 'The monthly invoice run fails on orders whose customer no longer exists. Finance confirmed they belong to accounts closed last year and may be archived.',
      objective: 'Move the orders that point to missing customers into orders_archive, then make the database refuse orders for customers that do not exist.',
      ticket: { id: 'DBA-1091', from: 'Finance systems', priority: 'P2', symptom: 'Invoice run aborted: "customer not found" for several orders. Please archive them and stop this from coming back.' },
      diagnose: {
        q: 'Why does `ALTER TABLE orders ADD FOREIGN KEY (customer_id) REFERENCES customers(id);` fail right now?',
        options: ['Existing orders reference customer ids that are not in customers', 'Foreign keys can only point to text columns', 'customers.id is not indexed'],
        answer: 0,
        because: 'Adding a foreign key validates every existing row. Orphaned rows must be fixed or removed first. The referenced column must be a primary key or unique, which customers.id is.'
      },
      hints: [
        'Find the orphans: `SELECT * FROM orders o WHERE NOT EXISTS (SELECT 1 FROM customers c WHERE c.id = o.customer_id);`',
        'Copy them with INSERT INTO orders_archive SELECT ..., delete them from orders, then add the constraint.',
        'Run `INSERT INTO orders_archive SELECT * FROM orders o WHERE NOT EXISTS (SELECT 1 FROM customers c WHERE c.id = o.customer_id);`, the matching `DELETE FROM orders o WHERE NOT EXISTS (...);`, then `ALTER TABLE orders ADD CONSTRAINT orders_customer_fk FOREIGN KEY (customer_id) REFERENCES customers(id);`'
      ],
      seed: `
CREATE TABLE customers (id integer PRIMARY KEY, name text NOT NULL);
INSERT INTO customers VALUES (1,'Ada'),(2,'Alan'),(3,'Grace'),(4,'Edsger'),(5,'Barbara');
CREATE TABLE orders (id integer PRIMARY KEY, customer_id integer NOT NULL, amount numeric(10,2) NOT NULL);
INSERT INTO orders VALUES (1,1,10),(2,2,20),(3,9,30),(4,3,40),(5,12,50),(6,4,60),(7,9,70),(8,5,80),(9,1,90);
CREATE TABLE orders_archive (LIKE orders);
`,
      success: [
        { type: 'scalar_equals', label: 'No order points to a missing customer', sql: 'SELECT count(*) FROM orders o WHERE NOT EXISTS (SELECT 1 FROM customers c WHERE c.id = o.customer_id)', equals: 0, failReason: 'Orphaned orders remain in orders.' },
        { type: 'scalar_equals', label: 'The three orphaned orders are in the archive', sql: 'SELECT count(*) FROM orders_archive WHERE id IN (3,5,7)', equals: 3, failReason: 'Orders 3, 5 and 7 should be in orders_archive.' },
        { type: 'scalar_equals', label: 'Valid orders were kept', sql: 'SELECT count(*) FROM orders', equals: 6, failReason: 'Orders for existing customers were removed.' },
        { type: 'constraint_exists', label: 'A foreign key protects orders.customer_id', table: 'orders', kind: 'f', columns: ['customer_id'] }
      ],
      solution: [
        'INSERT INTO orders_archive SELECT * FROM orders o WHERE NOT EXISTS (SELECT 1 FROM customers c WHERE c.id = o.customer_id);',
        'DELETE FROM orders o WHERE NOT EXISTS (SELECT 1 FROM customers c WHERE c.id = o.customer_id);',
        'ALTER TABLE orders ADD CONSTRAINT orders_customer_fk FOREIGN KEY (customer_id) REFERENCES customers(id);'
      ],
      debrief: 'Foreign keys enforce referential integrity: the database refuses an order for an unknown customer, and by default refuses to delete a customer who still has orders. Wrap the archive and delete in a transaction (BEGIN … COMMIT) on a busy system so both happen or neither does.'
    },
    {
      id: 'pg-open-transaction', engine: 'postgres', level: 2,
      title: 'The uncommitted price change',
      story: 'A colleague was testing a discount on the shared admin session, ran an UPDATE that set every product price to zero, and went to lunch. The transaction has not been committed yet.',
      objective: 'Undo the price change without making it permanent, and leave no transaction open on the session.',
      ticket: { id: 'DBA-1098', from: 'Team lead', priority: 'P1', symptom: 'Mo says he left something running on the admin session before lunch: an UPDATE on products in a transaction. Nobody commit anything! Please clean it up.' },
      diagnose: {
        q: 'In this session `SELECT price FROM products;` shows zeros. What do other sessions see right now?',
        options: ['The old prices, because uncommitted changes are visible only inside the transaction that made them', 'Zeros, because the UPDATE already ran', 'An error until the transaction ends'],
        answer: 0,
        because: 'PostgreSQL never shows other sessions uncommitted data (there is no dirty read). The change becomes visible to everyone only after COMMIT, and ROLLBACK discards it.'
      },
      hints: [
        'Prices look wrong in this session because you are inside the open transaction.',
        'COMMIT would make the change permanent. The opposite command discards it.',
        'Run `ROLLBACK;` and then check `SELECT name, price FROM products;`'
      ],
      // Two separate exec calls: in one multi-statement string, PostgreSQL would fold the
      // CREATE TABLE into the explicit transaction and ROLLBACK would drop the table too.
      seed: [
        `CREATE TABLE products (id integer PRIMARY KEY, name text NOT NULL, price numeric(10,2) NOT NULL);
INSERT INTO products VALUES (1,'USB-C dock',189.00),(2,'Mechanical keyboard',119.00),(3,'Webcam',79.00),(4,'Laptop stand',45.00);`,
        'BEGIN; UPDATE products SET price = 0;'
      ],
      success: [
        { type: 'scalar_equals', label: 'The original prices are back', sql: 'SELECT sum(price) FROM products', equals: 432, failReason: 'Prices are not back to their original values.' },
        { type: 'scalar_equals', label: 'No transaction is left open', sql: 'SELECT pg_current_xact_id_if_assigned() IS NULL', equals: 'true', failReason: 'A transaction holding changes is still open on this session.' }
      ],
      solution: ['ROLLBACK;'],
      debrief: 'Transactions make changes all-or-nothing: until COMMIT, ROLLBACK undoes everything. Long-open transactions are dangerous on real servers because they hold locks and stop VACUUM from cleaning up old row versions. If this had been committed, recovery would need a backup.'
    },
    {
      id: 'pg-readonly-role', engine: 'postgres', level: 3,
      title: 'Read-only for today and tomorrow',
      story: 'The analytics team needs a login that can read every table in the shop schema, including tables the developers will add next month, but must never change data.',
      objective: 'Create a login role named reporting that can read all existing tables in public, will automatically be able to read tables created later (by postgres), and cannot insert, update or delete.',
      ticket: { id: 'DBA-1104', from: 'Analytics', priority: 'P3', symptom: 'Last time you gave us access we lost it every time a new table appeared. Can we get a read-only login that keeps working?' },
      diagnose: {
        q: '`GRANT SELECT ON ALL TABLES IN SCHEMA public TO reporting;` runs today. Next month postgres creates a table `refunds`. Can reporting read it?',
        options: ['No, the grant covers only tables that existed when it ran', 'Yes, ALL TABLES includes future tables', 'Yes, but only after a server restart'],
        answer: 0,
        because: 'GRANT ... ON ALL TABLES is a one-time grant on existing tables. ALTER DEFAULT PRIVILEGES sets the privileges for tables created later by that role.'
      },
      hints: [
        'Create the role with LOGIN and a password, then grant SELECT on existing tables.',
        'For future tables, use ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO ...',
        "Run `CREATE ROLE reporting LOGIN PASSWORD 'An4lytics!2026';`, `GRANT SELECT ON ALL TABLES IN SCHEMA public TO reporting;` and `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO reporting;`"
      ],
      seed: SHOP_SEED,
      success: [
        { type: 'scalar_equals', label: 'reporting exists and can log in', sql: "SELECT coalesce((SELECT rolcanlogin FROM pg_roles WHERE rolname = 'reporting'), false)", equals: 'true', failReason: 'There is no role named reporting with LOGIN.' },
        { type: 'privilege', label: 'reporting can read customers', role: 'reporting', table: 'customers', priv: 'SELECT', expect: true },
        { type: 'privilege', label: 'reporting can read orders', role: 'reporting', table: 'orders', priv: 'SELECT', expect: true },
        { type: 'privilege', label: 'reporting can read products', role: 'reporting', table: 'products', priv: 'SELECT', expect: true },
        { type: 'privilege', label: 'reporting cannot insert into orders', role: 'reporting', table: 'orders', priv: 'INSERT', expect: false },
        { type: 'privilege', label: 'reporting cannot delete from customers', role: 'reporting', table: 'customers', priv: 'DELETE', expect: false },
        { type: 'scalar_equals', label: 'Tables created later will be readable too', sql: "SELECT count(*) FROM pg_default_acl d JOIN pg_namespace n ON n.oid = d.defaclnamespace WHERE n.nspname = 'public' AND d.defaclobjtype = 'r' AND d.defaclacl::text LIKE '%reporting=r/%'", equals: 1, failReason: 'No default privilege gives reporting SELECT on future tables in public.' }
      ],
      solution: ["CREATE ROLE reporting LOGIN PASSWORD 'An4lytics!2026';", 'GRANT SELECT ON ALL TABLES IN SCHEMA public TO reporting;', 'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO reporting;'],
      debrief: 'Default privileges apply to objects created later by the role that set them (here postgres); add FOR ROLE if another role creates the tables. PostgreSQL 14 and later also ship a predefined role, pg_read_all_data, which reads every table in every schema; it is broader than this ticket needs.'
    },
    {
      id: 'pg-row-level-security', engine: 'postgres', level: 3,
      title: 'Each branch sees only its own sales',
      story: 'Branch managers log in with roles named after their branch (north and south) and can currently read every branch’s sales figures. The rule must hold whatever query or tool they use.',
      objective: 'Make the database itself return only rows where sales.branch matches the role reading them: north sees north, south sees south. postgres, the owner, must still see everything.',
      ticket: { id: 'DBA-1112', from: 'Regional director', priority: 'P2', symptom: 'The north manager quoted south’s numbers in a meeting. Branch data must be private to each branch, in every report.' },
      diagnose: {
        q: 'You enable row-level security on sales but create no policy yet. What do north and south see?',
        options: ['No rows at all, because RLS without a policy denies everything to non-owners', 'Every row, until a policy exists', 'Only rows they inserted themselves'],
        answer: 0,
        because: 'Once row-level security is enabled, rows are visible to ordinary roles only if a policy allows them (default deny). Superusers and roles with BYPASSRLS always bypass it; the table owner does too unless FORCE ROW LEVEL SECURITY is set.'
      },
      hints: [
        'Two steps: enable row-level security on the table, then create a policy.',
        'A policy USING clause is a condition each row must meet; current_user is the role running the query.',
        'Run `ALTER TABLE sales ENABLE ROW LEVEL SECURITY;` then `CREATE POLICY branch_isolation ON sales USING (branch = current_user);` and test with `SET ROLE north; SELECT * FROM sales; RESET ROLE;`'
      ],
      seed: `
CREATE TABLE sales (id integer PRIMARY KEY, branch text NOT NULL, month date NOT NULL, amount numeric(10,2) NOT NULL);
INSERT INTO sales VALUES (1,'north','2026-10-01',12500),(2,'south','2026-10-01',9800),(3,'north','2026-11-01',13100),(4,'south','2026-11-01',10400),(5,'south','2026-12-01',4100),(6,'east','2026-11-01',7700);
CREATE ROLE north NOLOGIN;
CREATE ROLE south NOLOGIN;
GRANT SELECT ON sales TO north, south;
`,
      success: [
        { type: 'scalar_equals', label: 'Row-level security is enabled on sales', sql: "SELECT relrowsecurity FROM pg_class WHERE relname = 'sales' AND relnamespace = 'public'::regnamespace", equals: 'true', failReason: 'Row-level security is not enabled on sales.' },
        { type: 'scalar_as_role', label: 'north sees only its 2 rows', role: 'north', sql: 'SELECT count(*) FROM sales', equals: 2 },
        { type: 'scalar_as_role', label: 'north never sees another branch', role: 'north', sql: "SELECT count(*) FROM sales WHERE branch <> 'north'", equals: 0 },
        { type: 'scalar_as_role', label: 'south sees only its 3 rows', role: 'south', sql: 'SELECT count(*) FROM sales', equals: 3 },
        { type: 'scalar_equals', label: 'postgres still sees all 6 rows', sql: 'SELECT count(*) FROM sales', equals: 6, failReason: 'The owner should still see every row.' }
      ],
      solution: ['ALTER TABLE sales ENABLE ROW LEVEL SECURITY;', 'CREATE POLICY branch_isolation ON sales USING (branch = current_user);'],
      debrief: 'Row-level security filters rows inside the database, so every client and report obeys it. Policies can differ per command (FOR SELECT, INSERT, UPDATE, DELETE) and use WITH CHECK to control which rows may be written. Mapping roles to branches through a lookup table scales better than naming roles after data values.'
    },
    {
      id: 'pg-composite-index', engine: 'postgres', level: 5,
      title: 'Latest orders, still slow',
      story: 'The account page shows each customer’s ten most recent orders. There is already an index on customer_id, yet the query still sorts every matching row before taking ten.',
      objective: 'Make `SELECT * FROM orders WHERE customer_id = 42 ORDER BY placed_on DESC LIMIT 10` find the rows and their order from an index, with no separate Sort step.',
      ticket: { id: 'DBA-1121', from: 'Web team on-call', priority: 'P3', symptom: '"Recent orders" got slower as big customers grew. EXPLAIN shows an index scan but also a Sort. Can that Sort go away?' },
      diagnose: {
        q: 'The plan shows a Bitmap Index Scan on orders_customer_id_idx followed by Sort on placed_on. Why is the Sort there?',
        options: ['The index finds the customer’s rows but stores them in customer_id order only, not by date', 'The index is corrupt', 'LIMIT always forces a sort'],
        answer: 0,
        because: 'A single-column index on customer_id finds the matching rows, but they still have to be sorted by placed_on. An index on (customer_id, placed_on) keeps each customer’s rows in date order, so PostgreSQL reads them backwards and stops after ten.'
      },
      hints: [
        'Run `EXPLAIN` on the query and look for the Sort node.',
        'Column order matters in a multicolumn index: the equality column first, then the sort column.',
        'Run `CREATE INDEX orders_customer_placed_idx ON orders (customer_id, placed_on);` and EXPLAIN again.'
      ],
      seed: `
CREATE TABLE orders (id integer PRIMARY KEY, customer_id integer NOT NULL, amount numeric(10,2) NOT NULL, placed_on date NOT NULL);
INSERT INTO orders SELECT g, 1 + (g % 4000), round((random() * 500)::numeric, 2), date '2024-01-01' + (g % 900) FROM generate_series(1, 60000) AS g;
CREATE INDEX orders_customer_id_idx ON orders (customer_id);
ANALYZE orders;
`,
      success: [
        { type: 'index_exists', label: 'An index on (customer_id, placed_on) exists', table: 'orders', columns: ['customer_id', 'placed_on'] },
        { type: 'plan_lacks', label: 'The query no longer needs a Sort step', node: 'Sort', query: 'SELECT * FROM orders WHERE customer_id = 42 ORDER BY placed_on DESC LIMIT 10' },
        { type: 'plan_uses_index', label: 'The query reads from an index', query: 'SELECT * FROM orders WHERE customer_id = 42 ORDER BY placed_on DESC LIMIT 10' }
      ],
      solution: ['CREATE INDEX orders_customer_placed_idx ON orders (customer_id, placed_on);'],
      debrief: 'B-tree indexes can be scanned in either direction, so (customer_id, placed_on) also serves DESC. The new index makes the old one on customer_id alone redundant: dropping it saves space and speeds up writes.'
    },
    {
      id: 'pg-expression-index', engine: 'postgres', level: 5,
      title: 'Case-insensitive login lookups',
      story: 'Users sign in with their email in any capitalisation, so the login query compares lower(email). There is an index on email, but logins got slow as the user base grew.',
      objective: "Make `SELECT id FROM customers WHERE lower(email) = 'user41@example.com'` use an index instead of a sequential scan.",
      ticket: { id: 'DBA-1127', from: 'Identity team', priority: 'P2', symptom: 'Login takes 600 ms at peak. The DBA from the old company said there is an index on email already?' },
      diagnose: {
        q: 'Why does the existing index on email not help `WHERE lower(email) = ...`?',
        options: ['The index stores email values, but the query searches on lower(email), a different value', 'Indexes do not work on text columns', 'The index only works with LIKE'],
        answer: 0,
        because: 'An index helps only when the query condition matches what was indexed. Applying a function to the column produces new values the plain index does not contain, so PostgreSQL scans the table.'
      },
      hints: [
        'EXPLAIN the query: it shows a Seq Scan with a Filter on lower(email).',
        'PostgreSQL can index the result of an expression, not just a column.',
        'Run `CREATE INDEX customers_email_lower_idx ON customers (lower(email));` and EXPLAIN again.'
      ],
      seed: `
CREATE TABLE customers (id integer PRIMARY KEY, email text NOT NULL);
INSERT INTO customers SELECT g, (CASE WHEN g % 2 = 0 THEN 'User' ELSE 'user' END) || g || '@Example.com' FROM generate_series(1, 30000) AS g;
CREATE INDEX customers_email_idx ON customers (email);
ANALYZE customers;
`,
      success: [
        { type: 'scalar_equals', label: 'An index on lower(email) exists', sql: "SELECT count(*) > 0 FROM pg_indexes WHERE tablename = 'customers' AND indexdef ILIKE '%lower(email)%'", equals: 'true', failReason: 'No expression index on lower(email) yet.' },
        { type: 'plan_uses_index', label: 'The login query uses an index', query: "SELECT id FROM customers WHERE lower(email) = 'user41@example.com'" }
      ],
      solution: ['CREATE INDEX customers_email_lower_idx ON customers (lower(email));'],
      debrief: 'Expression indexes must match the query’s expression exactly. An alternative is the citext extension, a case-insensitive text type; a UNIQUE index on lower(email) also stops duplicate accounts that differ only in case.'
    }
  ];


  // SQL Server missions run against the simulated instance in mssql-sim.js.
  // `setup(server)` builds the starting state; `solution` is a T-SQL script.
  const mssql = [
    {
      id: 'ms-disable-sa', engine: 'mssql', level: 3,
      title: 'The audit finding',
      story: 'An external audit of SQLPROD01 flagged that the built-in sa login is enabled. Every administrator already signs in with their own Windows login.',
      objective: 'Disable the sa login without locking yourself out: your own login (CORP\\dba) must stay enabled and in sysadmin.',
      ticket: { id: 'MSQ-2001', from: 'Internal audit', priority: 'P2', symptom: 'Finding SQL-04: the sa account on SQLPROD01 is enabled. Please remediate and confirm.' },
      diagnose: {
        q: 'Why do hardening guides recommend disabling sa even when it has a strong password?',
        options: ['Its name is known to every attacker, so it is the first target for password guessing', 'sa cannot be audited at all', 'sa slows down backups'],
        answer: 0,
        because: 'Attackers only need to guess the password for a login whose name they already know. Disabling it (or renaming it) removes that easy target; named logins also make actions traceable to a person.'
      },
      hints: [
        'Check the current state: `SELECT name, is_disabled FROM sys.server_principals WHERE name = \'sa\';`',
        'Logins are enabled and disabled with ALTER LOGIN.',
        'Run `ALTER LOGIN sa DISABLE;` and check that `SELECT IS_SRVROLEMEMBER(\'sysadmin\');` still returns 1 for you.'
      ],
      setup(sv) { sv.addDatabase('SalesDB', { recovery: 'FULL', hasFull: true, logChain: true }); },
      success: [
        { type: 'login_disabled', label: 'sa is disabled', name: 'sa', expect: true },
        { type: 'login_disabled', label: 'Your login CORP\\dba is still enabled', name: 'CORP\\dba', expect: false },
        { type: 'server_role', label: 'CORP\\dba is still a sysadmin', role: 'sysadmin', login: 'CORP\\dba', expect: true }
      ],
      solution: 'ALTER LOGIN sa DISABLE;',
      debrief: 'Disabling sa removes a well-known target while keeping it available for emergencies (an administrator can re-enable it). Where SQL Server authentication is not needed at all, Windows authentication mode removes SQL logins as an attack surface entirely.'
    },
    {
      id: 'ms-reporting-login', engine: 'mssql', level: 3,
      title: 'Read-only access for reporting',
      story: 'The new reporting service needs to read sales data from SalesDB. It runs outside the domain, so it needs a SQL Server authentication login.',
      objective: 'Create a SQL login named reporting_svc (with the password policy enforced), give it a user in SalesDB, and let it read data only: no write access, no db_owner and no server roles.',
      ticket: { id: 'MSQ-2007', from: 'BI team', priority: 'P3', symptom: 'Please create the reporting_svc account for the dashboard server. It only needs to read SalesDB.' },
      diagnose: {
        q: 'A login exists but has no user in SalesDB. What happens when it tries to read SalesDB?',
        options: ['It cannot open the database, because server logins need a mapped database user', 'It can read every table by default', 'It becomes db_owner automatically'],
        answer: 0,
        because: 'A login authenticates to the instance; access inside a database comes from a database user mapped to that login (unless the guest user is enabled, which it is not by default).'
      },
      hints: [
        'Three steps: a server login, a database user mapped to it, and a role membership.',
        'Create the login in master with a strong password, then `USE SalesDB;` and `CREATE USER ... FOR LOGIN ...;`',
        'Run `CREATE LOGIN reporting_svc WITH PASSWORD = \'R3port!ng-2026\';` then `USE SalesDB; CREATE USER reporting_svc FOR LOGIN reporting_svc; ALTER ROLE db_datareader ADD MEMBER reporting_svc;`'
      ],
      setup(sv) {
        sv.addDatabase('SalesDB', { recovery: 'FULL', hasFull: true, logChain: true });
        sv.addLogin('app_user', { type: 'S', password: '*' });
        sv.addUser('SalesDB', 'app_user', { sid: sv.login('app_user').sid, roles: ['db_datareader', 'db_datawriter'] });
      },
      success: [
        { type: 'login_exists', label: 'SQL login reporting_svc exists with the password policy on', name: 'reporting_svc', loginType: 'S', policy: true },
        { type: 'user_mapped', label: 'A SalesDB user is mapped to reporting_svc', db: 'SalesDB', user: 'reporting_svc', login: 'reporting_svc' },
        { type: 'db_role', label: 'It can read data (db_datareader)', db: 'SalesDB', role: 'db_datareader', user: 'reporting_svc', expect: true },
        { type: 'db_role', label: 'It cannot write data (not db_datawriter)', db: 'SalesDB', role: 'db_datawriter', user: 'reporting_svc', expect: false },
        { type: 'db_role', label: 'It is not db_owner', db: 'SalesDB', role: 'db_owner', user: 'reporting_svc', expect: false },
        { type: 'server_role', label: 'It holds no sysadmin rights', role: 'sysadmin', login: 'reporting_svc', expect: false }
      ],
      solution: "CREATE LOGIN reporting_svc WITH PASSWORD = 'R3port!ng-2026';\nUSE SalesDB;\nCREATE USER reporting_svc FOR LOGIN reporting_svc;\nALTER ROLE db_datareader ADD MEMBER reporting_svc;",
      debrief: 'SQL Server security has two layers: logins at the instance and users inside each database. Fixed roles such as db_datareader are convenient; for finer control you can GRANT SELECT on specific schemas or objects instead.'
    },
    {
      id: 'ms-orphaned-user', engine: 'mssql', level: 3,
      title: 'Restored, but the app cannot log in',
      story: 'SalesDB was restored on SQLPROD01 from a backup taken on the old server. The application login app_user exists here too, but the application now fails to open the database.',
      objective: 'Find out why app_user cannot use SalesDB and fix it without losing the user’s existing role memberships.',
      ticket: { id: 'MSQ-2012', from: 'Application support', priority: 'P1', symptom: 'Since the migration the order app shows: Cannot open database "SalesDB" requested by the login. The login failed. Login app_user.' },
      diagnose: {
        q: 'The login app_user exists on the server and a user app_user exists in SalesDB. Why can the login still not use the database?',
        options: ['The user’s SID came from the old server and does not match the new login’s SID', 'The user name is case-sensitive', 'Logins can only use the master database'],
        answer: 0,
        because: 'Database users are linked to logins by SID, not by name. A login re-created on a new server gets a new SID, so the restored user is orphaned.'
      },
      hints: [
        'Compare `SELECT name, sid FROM sys.server_principals WHERE name = \'app_user\';` with the same query on sys.database_principals in SalesDB.',
        'You can remap an existing user to a login without dropping it, which keeps its role memberships.',
        'Run `USE SalesDB; ALTER USER app_user WITH LOGIN = app_user;`'
      ],
      setup(sv) {
        sv.addDatabase('SalesDB', { recovery: 'FULL', hasFull: true, logChain: true });
        sv.addLogin('app_user', { type: 'S', password: '*' });
        // The user carries the SID of the login on the old server.
        sv.addUser('SalesDB', 'app_user', { sid: '0x6A1F3C9E2B7D40A58C1E9F02D4B67A31', roles: ['db_datareader', 'db_datawriter'] });
      },
      success: [
        { type: 'user_mapped', label: 'app_user in SalesDB is mapped to the app_user login', db: 'SalesDB', user: 'app_user', login: 'app_user' },
        { type: 'db_role', label: 'app_user can still read (db_datareader)', db: 'SalesDB', role: 'db_datareader', user: 'app_user', expect: true },
        { type: 'db_role', label: 'app_user can still write (db_datawriter)', db: 'SalesDB', role: 'db_datawriter', user: 'app_user', expect: true },
        { type: 'no_orphans', label: 'No orphaned users remain in SalesDB', db: 'SalesDB' }
      ],
      solution: 'USE SalesDB;\nALTER USER app_user WITH LOGIN = app_user;',
      debrief: 'ALTER USER ... WITH LOGIN remaps the user to the login’s SID and keeps its permissions. sp_change_users_login does the same job but is deprecated. Creating the login with the original SID (CREATE LOGIN ... WITH SID = ...) prevents the problem when moving databases between servers.'
    },
    {
      id: 'ms-log-chain', engine: 'mssql', level: 4,
      title: 'The log backup job keeps failing',
      story: 'The nightly maintenance plan takes transaction log backups of SalesDB every 15 minutes, but every run fails. The business expects to lose at most 15 minutes of orders in a disaster.',
      objective: 'Make log backups of SalesDB work: put the database in the right recovery model, start a log chain, and take a successful log backup.',
      ticket: { id: 'MSQ-2019', from: 'SQL Agent alert', priority: 'P2', symptom: 'Job "SalesDB - Log backup" failed: The statement BACKUP LOG is not allowed while the recovery model is SIMPLE. (Error 4208)' },
      diagnose: {
        q: 'The database is switched from SIMPLE to FULL and BACKUP LOG is run straight away. What happens?',
        options: ['It fails with error 4214: a full backup is needed first to start the log chain', 'It succeeds immediately', 'SQL Server switches the database back to SIMPLE'],
        answer: 0,
        because: 'Under SIMPLE the log is truncated automatically, so there is no chain of log records to back up. After switching to FULL, a full (or differential) backup must be taken before log backups can start.'
      },
      hints: [
        'Check the recovery model with `SELECT name, recovery_model_desc FROM sys.databases;`',
        'Change it with ALTER DATABASE ... SET RECOVERY FULL, then take a full backup before any log backup.',
        "Run `ALTER DATABASE SalesDB SET RECOVERY FULL;` then `BACKUP DATABASE SalesDB TO DISK = 'D:\\MSSQL\\Backup\\SalesDB_full.bak';` then `BACKUP LOG SalesDB TO DISK = 'D:\\MSSQL\\Backup\\SalesDB_log.trn';`"
      ],
      setup(sv) {
        sv.addDatabase('SalesDB', { recovery: 'SIMPLE', hasFull: true, logChain: false });
        sv.backupset.push({ database_name: 'SalesDB', type: 'D', backup_start_date: new Date('2026-12-07T23:00:00Z'), backup_finish_date: new Date('2026-12-07T23:04:12Z'), recovery_model: 'SIMPLE', is_copy_only: 0, physical_device_name: 'D:\\MSSQL\\Backup\\SalesDB_nightly.bak', rows: {} });
      },
      success: [
        { type: 'recovery_model', label: 'SalesDB uses the FULL recovery model', db: 'SalesDB', equals: 'FULL' },
        { type: 'log_backup_chain', label: 'A log backup succeeded after a full backup taken in FULL recovery', db: 'SalesDB' }
      ],
      solution: "ALTER DATABASE SalesDB SET RECOVERY FULL;\nBACKUP DATABASE SalesDB TO DISK = 'D:\\MSSQL\\Backup\\SalesDB_full.bak';\nBACKUP LOG SalesDB TO DISK = 'D:\\MSSQL\\Backup\\SalesDB_log.trn';",
      debrief: 'Recovery model, backup type and restore options go together: SIMPLE allows full and differential backups only; FULL needs regular log backups both for point-in-time restore and to stop the log from growing. The full backup taken last night under SIMPLE could not start the chain.'
    },
    {
      id: 'ms-db-owner-audit', engine: 'mssql', level: 3,
      title: 'Too many owners',
      story: 'An access review of HRDB found two accounts in db_owner: the HR application’s service login and a contractor whose contract ended on 30 November. Only the DBA team, through sysadmin, should have owner rights.',
      objective: 'Leave db_owner in HRDB with no members. hr_app must keep reading and writing data (and nothing more). Remove the contractor CORP\\j.okafor from HRDB and from the instance. Do not change the access of CORP\\hr-analysts.',
      ticket: { id: 'MSQ-2024', from: 'Access review', priority: 'P2', symptom: 'Finding AR-17: HRDB db_owner contains hr_app and CORP\\j.okafor. Least privilege required; the contractor has left.' },
      diagnose: {
        q: 'Why is db_owner far too much for an application that only reads and writes rows?',
        options: ['db_owner can change the schema, manage permissions and drop the database, not just read and write data', 'db_owner makes queries slower', 'db_owner only matters for backups'],
        answer: 0,
        because: 'Members of db_owner can perform all configuration and maintenance activities in the database, including granting access to others and dropping it. A compromised application account would hand all of that to an attacker; db_datareader and db_datawriter cover row access.'
      },
      hints: [
        'List the owners with `USE HRDB; EXEC sp_helprolemember \'db_owner\';`',
        'Add the narrow roles before removing the broad one, so the application never loses access. Windows names need brackets: [CORP\\j.okafor].',
        'Run `ALTER ROLE db_datareader ADD MEMBER hr_app; ALTER ROLE db_datawriter ADD MEMBER hr_app; ALTER ROLE db_owner DROP MEMBER hr_app; DROP USER [CORP\\j.okafor];` then `USE master; DROP LOGIN [CORP\\j.okafor];`'
      ],
      setup(sv) {
        sv.addDatabase('HRDB', { recovery: 'FULL', hasFull: true, logChain: true });
        sv.addLogin('hr_app', { type: 'S', password: '*' });
        sv.addLogin('CORP\\j.okafor', { type: 'U' });
        sv.addLogin('CORP\\hr-analysts', { type: 'U' });
        sv.addUser('HRDB', 'hr_app', { sid: sv.login('hr_app').sid, roles: ['db_owner'] });
        sv.addUser('HRDB', 'CORP\\j.okafor', { sid: sv.login('CORP\\j.okafor').sid, type: 'U', roles: ['db_owner', 'db_datareader'] });
        sv.addUser('HRDB', 'CORP\\hr-analysts', { sid: sv.login('CORP\\hr-analysts').sid, type: 'U', roles: ['db_datareader'] });
      },
      success: [
        { type: 'db_role_members', label: 'db_owner in HRDB has no members', db: 'HRDB', role: 'db_owner', equals: [] },
        { type: 'db_role', label: 'hr_app can read (db_datareader)', db: 'HRDB', role: 'db_datareader', user: 'hr_app', expect: true },
        { type: 'db_role', label: 'hr_app can write (db_datawriter)', db: 'HRDB', role: 'db_datawriter', user: 'hr_app', expect: true },
        { type: 'user_absent', label: 'The contractor has no user in HRDB', db: 'HRDB', user: 'CORP\\j.okafor' },
        { type: 'no_login', label: 'The contractor has no login on the instance', name: 'CORP\\j.okafor' },
        { type: 'db_role_members', label: 'CORP\\hr-analysts still reads, as before', db: 'HRDB', role: 'db_datareader', equals: ['CORP\\hr-analysts', 'hr_app'] }
      ],
      solution: "USE HRDB;\nALTER ROLE db_datareader ADD MEMBER hr_app;\nALTER ROLE db_datawriter ADD MEMBER hr_app;\nALTER ROLE db_owner DROP MEMBER hr_app;\nDROP USER [CORP\\j.okafor];\nUSE master;\nDROP LOGIN [CORP\\j.okafor];",
      debrief: 'Dropping only the login would have left an orphaned user in HRDB that a later login with the same SID (for a Windows account, the same domain account) could use again, so remove both. sysadmin members still have full control of HRDB, so the DBA team needs no db_owner membership. Repeat the review regularly; role membership drifts.'
    },
    {
      id: 'ms-contained-user', engine: 'mssql', level: 3,
      title: 'A database that brings its own users',
      story: 'The vendor of the invoicing system moves InvoiceDB between servers several times a year, and every move leaves the application user orphaned. They ask for a database user that authenticates at the database itself.',
      objective: 'Allow contained databases on the instance, make InvoiceDB partially contained, and create a contained user invoice_svc (a user with a password, no server login) that can read and write data.',
      ticket: { id: 'MSQ-2031', from: 'Invoicing vendor', priority: 'P3', symptom: 'After each move we get "Login failed for user invoice_svc". Can the account live inside InvoiceDB so it moves with the database?' },
      diagnose: {
        q: 'You run `USE InvoiceDB; CREATE USER invoice_svc WITH PASSWORD = \'...\';` straight away. What happens?',
        options: ['It fails with error 33233: users with passwords can only be created in a contained database', 'It creates a server login and a user', 'It succeeds, and the user is mapped to sa'],
        answer: 0,
        because: 'A user WITH PASSWORD is a contained database user, so the database must be contained (CONTAINMENT = PARTIAL), and that in turn requires the instance option contained database authentication to be 1 and in use.'
      },
      hints: [
        'Three layers: the instance option, the database’s containment, then the user. Check them with `SELECT name, value_in_use FROM sys.configurations;` and `SELECT name, containment_desc FROM sys.databases;`',
        'sp_configure sets the option, RECONFIGURE puts it in use, and ALTER DATABASE ... SET CONTAINMENT = PARTIAL changes the database.',
        "Run `EXEC sp_configure 'contained database authentication', 1; RECONFIGURE;` then `ALTER DATABASE InvoiceDB SET CONTAINMENT = PARTIAL; USE InvoiceDB; CREATE USER invoice_svc WITH PASSWORD = 'Inv0ice!Svc-2026';` and add it to db_datareader and db_datawriter."
      ],
      setup(sv) { sv.addDatabase('InvoiceDB', { recovery: 'FULL', hasFull: true, logChain: true }); },
      success: [
        { type: 'config_in_use', label: 'contained database authentication is 1 and in use', name: 'contained database authentication', equals: 1 },
        { type: 'containment', label: 'InvoiceDB is partially contained', db: 'InvoiceDB', equals: 'PARTIAL' },
        { type: 'contained_user', label: 'invoice_svc is a contained user (authenticates at the database)', db: 'InvoiceDB', user: 'invoice_svc' },
        { type: 'no_login', label: 'No server login was created for invoice_svc', name: 'invoice_svc' },
        { type: 'db_role', label: 'invoice_svc can read (db_datareader)', db: 'InvoiceDB', role: 'db_datareader', user: 'invoice_svc', expect: true },
        { type: 'db_role', label: 'invoice_svc can write (db_datawriter)', db: 'InvoiceDB', role: 'db_datawriter', user: 'invoice_svc', expect: true },
        { type: 'db_role', label: 'invoice_svc is not db_owner', db: 'InvoiceDB', role: 'db_owner', user: 'invoice_svc', expect: false }
      ],
      solution: "EXEC sp_configure 'contained database authentication', 1;\nRECONFIGURE;\nALTER DATABASE InvoiceDB SET CONTAINMENT = PARTIAL;\nUSE InvoiceDB;\nCREATE USER invoice_svc WITH PASSWORD = 'Inv0ice!Svc-2026';\nALTER ROLE db_datareader ADD MEMBER invoice_svc;\nALTER ROLE db_datawriter ADD MEMBER invoice_svc;",
      debrief: 'A contained user connects with InvoiceDB as its initial database and travels with the database, so moves no longer orphan it. The trade-off is security: anyone with ALTER ANY USER in a contained database can create users who can connect to the instance, so hardening guides often recommend leaving contained database authentication off unless a database needs it, and auditing contained users regularly.'
    },
    {
      id: 'ms-tail-log', engine: 'mssql', level: 4,
      title: 'The last backup before the move',
      story: 'Tonight SalesDB moves to the new server SQLPROD02. The application has been stopped, but orders were written after the last scheduled log backup. Those orders must arrive on the new server, and nobody may change SalesDB on the old one afterwards.',
      objective: "Take a final log backup of SalesDB to 'D:\\MSSQL\\Backup\\SalesDB_tail.trn' that captures every change, and leave SalesDB in a state where it accepts no further changes.",
      ticket: { id: 'MSQ-2038', from: 'Migration lead', priority: 'P1', symptom: 'Cutover window is open. Please take the final backup of SalesDB on SQLPROD01 and freeze it so no late writes land on the old server.' },
      diagnose: {
        q: 'Why is the last log backup taken WITH NORECOVERY?',
        options: ['It leaves the database RESTORING, so nothing can change after the backup', 'It makes the backup file smaller', 'It skips the log records that are already in earlier backups'],
        answer: 0,
        because: 'BACKUP LOG ... WITH NORECOVERY backs up the tail of the log and takes the database into the restoring state. No transaction can land after the backup, so the log chain on the new server is complete.'
      },
      hints: [
        'The newest scheduled backup is older than the latest changes: compare `SELECT type, backup_finish_date FROM msdb.dbo.backupset WHERE database_name = \'SalesDB\';` with the ticket.',
        'A tail-log backup is a BACKUP LOG with one extra option. Run it from master: it needs exclusive access to SalesDB.',
        "Run `USE master; BACKUP LOG SalesDB TO DISK = 'D:\\MSSQL\\Backup\\SalesDB_tail.trn' WITH NORECOVERY;` and check `SELECT name, state_desc FROM sys.databases;`"
      ],
      setup(sv) {
        sv.clock = Date.parse('2026-12-08T18:00:00Z');
        sv.addDatabase('SalesDB', { recovery: 'FULL', rows: { Orders: 18240 } });
        sv.run("BACKUP DATABASE SalesDB TO DISK = 'D:\\MSSQL\\Backup\\SalesDB_full.bak';");
        sv.changeRows('SalesDB', r => { r.Orders += 130; });
        sv.clock = Date.parse('2026-12-08T19:00:00Z');
        sv.run("BACKUP LOG SalesDB TO DISK = 'D:\\MSSQL\\Backup\\SalesDB_1900.trn';");
        sv.changeRows('SalesDB', r => { r.Orders += 37; });
        sv.clock = Date.parse('2026-12-08T19:20:00Z');
      },
      success: [
        { type: 'tail_log_taken', label: 'The newest SalesDB backup is a log backup that includes every change', db: 'SalesDB' },
        { type: 'db_state', label: 'SalesDB is RESTORING and accepts no more changes', db: 'SalesDB', equals: 'RESTORING' }
      ],
      solution: "USE master;\nBACKUP LOG SalesDB TO DISK = 'D:\\MSSQL\\Backup\\SalesDB_tail.trn' WITH NORECOVERY;",
      debrief: 'On SQLPROD02 the restore is: the full backup WITH NORECOVERY, each log backup in order WITH NORECOVERY, and finally the tail-log backup WITH RECOVERY. If you had to bring the old server back instead, RESTORE DATABASE SalesDB WITH RECOVERY would make it usable again.'
    },
    {
      id: 'ms-restore-sequence', engine: 'mssql', level: 4,
      title: 'Bring SalesDB back',
      story: 'At 09:20 a deployment script ran DROP DATABASE SalesDB on SQLPROD01. The backup files are still in D:\\MSSQL\\Backup and the backup history in msdb is intact. The business accepts losing the orders after the 09:00 log backup.',
      objective: 'Restore SalesDB to the state of the 09:00 log backup (the newest backup) and bring it online.',
      ticket: { id: 'MSQ-2041', from: 'Service desk', priority: 'P1', symptom: 'Order entry is down: Cannot open database "SalesDB" requested by the login. Change CHG-5521 dropped the database by mistake.' },
      diagnose: {
        q: 'You restore the full backup and then try the 09:00 log backup straight away. What does SQL Server do?',
        options: ['It fails with error 4305: the log begins too recently, and an earlier log backup must be restored first', 'It applies the 09:00 log and skips the missing ones', 'It restores the 07:00 and 08:00 logs automatically'],
        answer: 0,
        because: 'Log backups form a chain of LSN ranges. Each must start where the database currently is, so they are restored one by one, oldest first, every one WITH NORECOVERY except the last.'
      },
      hints: [
        'Find the backups: `SELECT media_set_id, type, backup_finish_date, first_lsn, last_lsn FROM msdb.dbo.backupset WHERE database_name = \'SalesDB\' ORDER BY backup_finish_date;` then match media_set_id in msdb.dbo.backupmediafamily for the file names.',
        'Restore the newest full backup WITH NORECOVERY, then each log backup after it in order. Only the last one uses WITH RECOVERY.',
        "Run `RESTORE DATABASE SalesDB FROM DISK = 'D:\\MSSQL\\Backup\\SalesDB_full_0600.bak' WITH NORECOVERY;` then RESTORE LOG for SalesDB_log_0700.trn and SalesDB_log_0800.trn WITH NORECOVERY, and SalesDB_log_0900.trn WITH RECOVERY."
      ],
      setup(sv) {
        sv.clock = Date.parse('2026-12-08T06:00:00Z');
        sv.addDatabase('SalesDB', { recovery: 'FULL', rows: { Orders: 18240 } });
        sv.run("BACKUP DATABASE SalesDB TO DISK = 'D:\\MSSQL\\Backup\\SalesDB_full_0600.bak';");
        sv.changeRows('SalesDB', r => { r.Orders += 130; });
        sv.clock = Date.parse('2026-12-08T07:00:00Z');
        sv.run("BACKUP LOG SalesDB TO DISK = 'D:\\MSSQL\\Backup\\SalesDB_log_0700.trn';");
        sv.changeRows('SalesDB', r => { r.Orders += 95; });
        sv.clock = Date.parse('2026-12-08T08:00:00Z');
        sv.run("BACKUP LOG SalesDB TO DISK = 'D:\\MSSQL\\Backup\\SalesDB_log_0800.trn';");
        sv.changeRows('SalesDB', r => { r.Orders += 110; });
        sv.clock = Date.parse('2026-12-08T09:00:00Z');
        sv.run("BACKUP LOG SalesDB TO DISK = 'D:\\MSSQL\\Backup\\SalesDB_log_0900.trn';");
        sv.changeRows('SalesDB', r => { r.Orders += 40; });
        // 09:20: the deployment script drops the database.
        sv.databases.delete('salesdb');
        sv.clock = Date.parse('2026-12-08T09:35:00Z');
      },
      success: [
        { type: 'db_state', label: 'SalesDB exists and is ONLINE', db: 'SalesDB', equals: 'ONLINE' },
        { type: 'row_count', label: 'SalesDB has every order up to the 09:00 log backup', db: 'SalesDB', table: 'Orders', equals: 18575 },
        { type: 'recovery_model', label: 'SalesDB is still in the FULL recovery model', db: 'SalesDB', equals: 'FULL' }
      ],
      solution: "RESTORE DATABASE SalesDB FROM DISK = 'D:\\MSSQL\\Backup\\SalesDB_full_0600.bak' WITH NORECOVERY;\nRESTORE LOG SalesDB FROM DISK = 'D:\\MSSQL\\Backup\\SalesDB_log_0700.trn' WITH NORECOVERY;\nRESTORE LOG SalesDB FROM DISK = 'D:\\MSSQL\\Backup\\SalesDB_log_0800.trn' WITH NORECOVERY;\nRESTORE LOG SalesDB FROM DISK = 'D:\\MSSQL\\Backup\\SalesDB_log_0900.trn' WITH RECOVERY;",
      debrief: 'The 40 orders written between 09:00 and 09:20 are gone: with the database dropped there was no log left for a tail-log backup, so the log backup interval set the data loss. Check the result with `USE SalesDB; SELECT COUNT(*) FROM Orders;`. On a real server, also check the application logins still map to their users after a restore.'
    }
  ];

  const ENGINES = [
    { id: 'postgres', label: 'PostgreSQL', status: 'live', note: 'Real PostgreSQL running in your browser (PGlite).' },
    { id: 'mssql', label: 'SQL Server (simulated)', status: 'live', note: 'A simulated SQL Server instance (SQLPROD01): logins, users, roles, recovery models and backups, with a limited T-SQL subset. Not a real SQL Server.' }
  ];

  const api = { LEVELS, ENGINES, missions: { postgres, mssql } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SQL_MISSIONS = api;
})(typeof window !== 'undefined' ? window : globalThis);
