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
      learn: {
        concept: 'A PostgreSQL database organises tables inside schemas (by default, public). In psql, backslash meta-commands such as \\dt and \\d inspect tables and columns; SQL queries such as SELECT count(*) FROM table read the rows themselves.',
        example: '\\dt                   -- list tables\n\\d customers          -- show columns and types\nSELECT count(*) FROM customers;'
      },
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
      id: 'pg-inspect-schema', engine: 'postgres', level: 0,
      title: 'Inspecting columns cleanly',
      story: 'Before running queries on a new table, DBAs inspect its schema so they request only the columns they need instead of dumping wide blobs with SELECT *.',
      objective: "Inspect the products table, then return `sku`, `name`, and `price` for every product whose `category` is `'cables'`, ordered by `price` from cheapest to most expensive.",
      ticket: { id: 'DBA-1006', from: 'Noor · Sales operations', priority: 'P4', symptom: 'Can you send me just the SKU, name, and price of all cables from cheapest to priciest?' },
      learn: {
        concept: 'Run \\d table_name in psql to view column names, data types, and NOT NULL constraints without scanning table data. List explicit columns in SELECT, filter text values with single quotes in WHERE, and sort explicitly with ORDER BY ... ASC.',
        example: "\\d products\nSELECT sku, name, price\n  FROM products\n WHERE category = 'cables'\n ORDER BY price ASC;"
      },
      diagnose: {
        q: 'Which command displays column names, data types, and constraints for `products` in psql?',
        options: ['\\d products', 'EXPLAIN products;', 'SHOW COLUMNS products;'],
        answer: 0,
        because: '\\d <table> describes a table’s structure cleanly. SHOW COLUMNS is MySQL syntax, and EXPLAIN inspects query plans, not schema.'
      },
      hints: [
        'Run `\\d products` first to check exact column names and types.',
        'Pick `sku, name, price`, filter `WHERE category = \'cables\'`, and sort by `price ASC`.',
        "Run `SELECT sku, name, price FROM products WHERE category = 'cables' ORDER BY price ASC;`"
      ],
      seed: `
CREATE TABLE products (id integer PRIMARY KEY, sku text NOT NULL UNIQUE, name text NOT NULL, category text NOT NULL, price numeric(10,2) NOT NULL, notes text);
INSERT INTO products VALUES
  (1,'CAB-101','Cat6 Patch 1m','cables',6.50,'blue'),
  (2,'CAB-102','USB-C 2m Braided','cables',14.00,'100W'),
  (3,'MON-201','27-inch IPS Display','displays',329.00,NULL),
  (4,'CAB-103','DisplayPort 1.4 3m','cables',19.50,'8K'),
  (5,'DOC-301','Thunderbolt Dock','docks',219.00,NULL);
`,
      success: [{ type: 'result_matches', ordered: true, label: 'SKU, name, and price of cables ordered cheapest first', reference: "SELECT sku, name, price FROM products WHERE category = 'cables' ORDER BY price ASC" }],
      solution: ["SELECT sku, name, price FROM products WHERE category = 'cables' ORDER BY price ASC;"],
      debrief: 'Inspecting schemas with `\\d` first avoids guesswork and keeps queries resilient if new internal columns are added later—one reason production code selects named columns rather than `SELECT *`.'
    },
    {
      id: 'pg-filter-sort', engine: 'postgres', level: 1,
      title: 'The price list',
      story: 'The purchasing team wants a short list of the most expensive products that can actually be shipped today.',
      objective: 'Return the name and price of the five most expensive products that are in stock (stock above zero), most expensive first.',
      ticket: { id: 'DBA-1014', from: 'Ilse · Purchasing', priority: 'P3', symptom: 'Can you pull the top 5 priciest items we actually have on the shelf? Name and price is enough, highest first please.' },
      learn: {
        concept: 'SELECT lists the columns to return, WHERE filters rows before any grouping, ORDER BY sorts the surviving rows (ASC or DESC), and LIMIT caps how many rows come back. Without ORDER BY, LIMIT returns an arbitrary sample.',
        example: 'SELECT name, price\n  FROM products\n WHERE stock > 0\n ORDER BY price DESC\n LIMIT 5;'
      },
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
      learn: {
        concept: 'JOIN matches rows across two tables using a shared key (ON o.customer_id = c.id). GROUP BY collapses matching rows into one row per group so aggregate functions such as sum() and count() can total each group.',
        example: 'SELECT c.region, sum(o.amount) AS total\n  FROM orders o\n  JOIN customers c ON c.id = o.customer_id\n GROUP BY c.region;'
      },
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
      learn: {
        concept: 'An inner JOIN drops rows that have no match on the other side. A LEFT JOIN keeps every row from the left table and fills unmatched columns from the right table with NULL—so WHERE right.id IS NULL (or NOT EXISTS) finds rows with no match.',
        example: 'SELECT c.name\n  FROM customers c\n  LEFT JOIN orders o ON o.customer_id = c.id\n WHERE o.id IS NULL;'
      },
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
      id: 'pg-null-coalesce', engine: 'postgres', level: 1,
      title: 'Missing fields and silent NULLs',
      story: 'The support directory excludes the North region because a local partner handles it. Someone ran `WHERE region <> \'North\'` and accidentally hid two contacts whose region was blank. Several contacts also have NULL phone numbers that break the export.',
      objective: "Return `id`, `name`, and `phone` (replacing NULL phones with `'unlisted'`) for every contact who is not in `'North'`—including contacts whose region is NULL. Order by `id`.",
      ticket: { id: 'DBA-1035', from: 'Noor · Sales operations', priority: 'P3', symptom: 'Alan Turing and Barbara Liskov vanished from the non-North contact sheet, and blank phone numbers crash our CSV import.' },
      learn: {
        concept: "In SQL, NULL means \"unknown\", not empty text: comparing NULL = 'North' or NULL <> 'North' evaluates to NULL (not true), so WHERE drops the row. Use IS NULL / IS DISTINCT FROM to include NULLs safely, and coalesce(value, fallback) to substitute a default.",
        example: "SELECT name, coalesce(phone, 'unlisted') AS phone\n  FROM contacts\n WHERE region IS DISTINCT FROM 'North'\n ORDER BY id;"
      },
      diagnose: {
        q: "Why did `WHERE region <> 'North'` omit contacts whose region is NULL?",
        options: ["Comparing anything to NULL yields NULL (unknown), and WHERE keeps only rows that evaluate to true", "NULL equals 'North' in PostgreSQL", "<> only works on numbers, not text"],
        answer: 0,
        because: "SQL uses three-valued logic (true, false, unknown). NULL <> 'North' is unknown, so WHERE filters the row out; IS DISTINCT FROM 'North' treats NULL as different from 'North'."
      },
      hints: [
        'Inspect the full table with `SELECT * FROM contacts ORDER BY id;` to see which rows have NULL region or phone.',
        "Use `coalesce(phone, 'unlisted')` for the phone column, and `WHERE region IS DISTINCT FROM 'North'` (or `region <> 'North' OR region IS NULL`).",
        "Run `SELECT id, name, coalesce(phone, 'unlisted') AS phone FROM contacts WHERE region IS DISTINCT FROM 'North' ORDER BY id;`"
      ],
      seed: `
CREATE TABLE contacts (id integer PRIMARY KEY, name text NOT NULL, region text, phone text);
INSERT INTO contacts VALUES
  (1,'Ada Lovelace','North','+44-20-7946-0001'),
  (2,'Alan Turing',NULL,'+44-20-7946-0002'),
  (3,'Grace Hopper','North',NULL),
  (4,'Edsger Dijkstra','East',NULL),
  (5,'Barbara Liskov',NULL,NULL),
  (6,'Ken Thompson','West','+1-415-555-0106');
`,
      success: [{ type: 'result_matches', ordered: true, label: 'All four non-North contacts (including NULL regions) with unlisted phones', reference: "SELECT id, name, coalesce(phone, 'unlisted') AS phone FROM contacts WHERE region IS DISTINCT FROM 'North' ORDER BY id" }],
      solution: ["SELECT id, name, coalesce(phone, 'unlisted') AS phone FROM contacts WHERE region IS DISTINCT FROM 'North' ORDER BY id;"],
      debrief: 'Four contacts came back (ids 2, 4, 5, 6), including the two with NULL regions. Remember: never test `= NULL` or `<> NULL`; reach for `IS NULL`, `IS NOT NULL`, or `IS DISTINCT FROM`.'
    },
    {
      id: 'pg-having-case', engine: 'postgres', level: 1,
      title: 'High-value customers and tiers',
      story: 'Finance wants a summary of key accounts: customers whose combined order total is at least 200.00, tagged as `vip` from 250.00 upwards and `standard` otherwise.',
      objective: "Return `name`, total order amount (`total`), and `tier` (`'vip'` when total >= 250, `'standard'` otherwise) for customers whose total orders are at least 200.00, highest total first.",
      ticket: { id: 'DBA-1038', from: 'Tomás · Finance', priority: 'P3', symptom: 'Can you pull customers who spent 200+ in total and label 250+ as vip? Filtering individual orders misses repeat buyers.' },
      learn: {
        concept: 'WHERE filters rows before GROUP BY; HAVING filters groups after aggregation (such as HAVING sum(amount) >= 200). CASE WHEN ... THEN ... ELSE ... END computes conditional labels right in the SELECT list.',
        example: "SELECT c.name, sum(o.amount) AS total,\n       CASE WHEN sum(o.amount) >= 250 THEN 'vip' ELSE 'standard' END AS tier\n  FROM customers c JOIN orders o ON o.customer_id = c.id\n GROUP BY c.id, c.name\nHAVING sum(o.amount) >= 200;"
      },
      diagnose: {
        q: 'Why does `WHERE sum(o.amount) >= 200` fail with an aggregate error?',
        options: ['WHERE runs before GROUP BY, when per-customer sums do not exist yet; HAVING filters after grouping', 'sum() cannot be compared with >=', 'Only COUNT(*) is allowed in WHERE'],
        answer: 0,
        because: 'SQL evaluates FROM and WHERE first to pick rows, then GROUP BY and aggregates, and only then HAVING on the grouped totals.'
      },
      hints: [
        'Join `customers` and `orders` on `customer_id`, then `GROUP BY c.id, c.name`.',
        'Use `HAVING sum(o.amount) >= 200` to keep only qualifying accounts, and a `CASE` expression for `tier`.',
        "Run `SELECT c.name, sum(o.amount) AS total, CASE WHEN sum(o.amount) >= 250 THEN 'vip' ELSE 'standard' END AS tier FROM customers c JOIN orders o ON o.customer_id = c.id GROUP BY c.id, c.name HAVING sum(o.amount) >= 200 ORDER BY total DESC;`"
      ],
      seed: SHOP_SEED,
      success: [{ type: 'result_matches', ordered: true, label: 'Qualifying customers with totals and vip/standard tier, highest first', reference: "SELECT c.name, sum(o.amount) AS total, CASE WHEN sum(o.amount) >= 250 THEN 'vip' ELSE 'standard' END AS tier FROM customers c JOIN orders o ON o.customer_id = c.id GROUP BY c.id, c.name HAVING sum(o.amount) >= 200 ORDER BY total DESC" }],
      solution: ["SELECT c.name, sum(o.amount) AS total, CASE WHEN sum(o.amount) >= 250 THEN 'vip' ELSE 'standard' END AS tier FROM customers c JOIN orders o ON o.customer_id = c.id GROUP BY c.id, c.name HAVING sum(o.amount) >= 200 ORDER BY total DESC;"],
      debrief: 'Three customers qualify: Grace Hopper (328.65, vip), Ken Thompson (220.00, standard), and Ada Lovelace (200.50, standard). Grouping by `c.id, c.name` also prevents two customers with the same name from merging into one group.'
    },
    {
      id: 'pg-set-ops', engine: 'postgres', level: 1,
      title: 'Who stopped ordering in November?',
      story: 'Sales operations wants to check in with repeat customers who bought in October 2026 but placed zero orders in November 2026.',
      objective: 'Return the names of customers who placed at least one order in October 2026 and no orders in November 2026, in alphabetical order.',
      ticket: { id: 'DBA-1041', from: 'Leila · Marketing', priority: 'P3', symptom: 'Which October buyers went quiet in November? Just their names, A to Z.' },
      learn: {
        concept: 'Set operators combine two compatible SELECT results: UNION (either), INTERSECT (both), and EXCEPT (in the first result, not the second). Each removes duplicates automatically unless ALL is added.',
        example: "SELECT name FROM oct_buyers\nEXCEPT\nSELECT name FROM nov_buyers\n ORDER BY 1;"
      },
      diagnose: {
        q: 'Why can a plain `WHERE placed_on BETWEEN \'2026-10-01\' AND \'2026-10-31\'` miss someone—or fail—if you also exclude November in the same WHERE clause?',
        options: ['A single order row cannot be in both October and November; you must compare customer sets across months', 'BETWEEN does not work on date columns', 'EXCEPT cannot sort with ORDER BY'],
        answer: 0,
        because: 'A row-level filter tests one order at a time. Comparing who ordered in one period against another requires set operations (EXCEPT), NOT EXISTS, or conditional aggregation per customer.'
      },
      hints: [
        'Write one query for customers with orders in October (`2026-10-01` to `2026-10-31`) and a second for November.',
        'Subtract the second set from the first using `EXCEPT` (or `NOT EXISTS`), then add `ORDER BY 1`.',
        "Run `SELECT c.name FROM customers c JOIN orders o ON o.customer_id = c.id WHERE o.placed_on >= date '2026-10-01' AND o.placed_on < date '2026-11-01' EXCEPT SELECT c.name FROM customers c JOIN orders o ON o.customer_id = c.id WHERE o.placed_on >= date '2026-11-01' AND o.placed_on < date '2026-12-01' ORDER BY 1;`"
      ],
      seed: `
CREATE TABLE customers (id integer PRIMARY KEY, name text NOT NULL);
INSERT INTO customers VALUES (1,'Ada'),(2,'Alan'),(3,'Grace'),(4,'Edsger'),(5,'Barbara');
CREATE TABLE orders (id integer PRIMARY KEY, customer_id integer NOT NULL REFERENCES customers(id), placed_on date NOT NULL);
INSERT INTO orders VALUES
  (1,1,'2026-10-05'),(2,1,'2026-11-02'),
  (3,2,'2026-10-14'),
  (4,3,'2026-10-20'),(5,3,'2026-11-18'),
  (6,4,'2026-10-29'),
  (7,5,'2026-11-09');
`,
      success: [{ type: 'result_matches', ordered: true, label: 'Alphabetical list of October-only customers', reference: "SELECT c.name FROM customers c JOIN orders o ON o.customer_id = c.id WHERE o.placed_on >= date '2026-10-01' AND o.placed_on < date '2026-11-01' EXCEPT SELECT c.name FROM customers c JOIN orders o ON o.customer_id = c.id WHERE o.placed_on >= date '2026-11-01' AND o.placed_on < date '2026-12-01' ORDER BY 1" }],
      solution: ["SELECT c.name FROM customers c JOIN orders o ON o.customer_id = c.id WHERE o.placed_on >= date '2026-10-01' AND o.placed_on < date '2026-11-01' EXCEPT SELECT c.name FROM customers c JOIN orders o ON o.customer_id = c.id WHERE o.placed_on >= date '2026-11-01' AND o.placed_on < date '2026-12-01' ORDER BY 1;"],
      debrief: 'Alan and Edsger ordered in October and not November; Ada and Grace ordered in both months, and Barbara only in November. Half-open date ranges (`>= start AND < next_month`) work cleanly for both `date` and `timestamptz` columns.'
    },
    {
      id: 'pg-self-join', engine: 'postgres', level: 1,
      title: 'The org chart',
      story: 'Each employee in the `staff` table has a `manager_id` that references another row in the same `staff` table. A quick inner-join report dropped the CTO because she reports to nobody.',
      objective: 'Return every staff member’s `name` and their direct manager’s `name` (two columns: employee name, manager name; `NULL` when they have no manager), ordered by `staff.id`.',
      ticket: { id: 'DBA-1044', from: 'Hannah · HR', priority: 'P3', symptom: 'Our org-chart query keeps leaving out Priya because her manager_id is empty. Everyone needs to be on the list.' },
      learn: {
        concept: 'A self-join joins a table to itself using distinct table aliases (such as e for employee and m for manager). Use LEFT JOIN so rows whose foreign key is NULL (like the top of a hierarchy) are preserved.',
        example: 'SELECT e.name, m.name AS manager\n  FROM staff e\n  LEFT JOIN staff m ON m.id = e.manager_id\n ORDER BY e.id;'
      },
      diagnose: {
        q: 'Why must you give `staff` two aliases (`e` and `m`) in a self-join?',
        options: ['So SQL knows which side supplies the employee row and which supplies the manager row', 'PostgreSQL forbids joining a table without aliases named e and m', 'Aliases automatically deduplicate NULL rows'],
        answer: 0,
        because: 'Because the same table appears twice in FROM, SQL cannot tell `staff.manager_id` from `staff.id` unless each reference has its own alias.'
      },
      hints: [
        'Alias `staff e` for the employee and `LEFT JOIN staff m` for the manager.',
        'Match the employee’s `manager_id` to the manager’s `id`: `ON m.id = e.manager_id`.',
        'Run `SELECT e.name, m.name AS manager FROM staff e LEFT JOIN staff m ON m.id = e.manager_id ORDER BY e.id;`'
      ],
      seed: `
CREATE TABLE staff (id integer PRIMARY KEY, name text NOT NULL, role text NOT NULL, manager_id integer REFERENCES staff(id));
INSERT INTO staff VALUES
  (1,'Priya Nair','CTO',NULL),
  (2,'Tomás Silva','Lead Engineer',1),
  (3,'Leila Haddad','Head of Ops',1),
  (4,'Samira Patel','Site Reliability',2),
  (5,'Noah Weber','Database Admin',3);
`,
      success: [{ type: 'result_matches', ordered: true, label: 'All five staff rows with their manager (NULL for the CTO)', reference: 'SELECT e.name, m.name AS manager FROM staff e LEFT JOIN staff m ON m.id = e.manager_id ORDER BY e.id' }],
      solution: ['SELECT e.name, m.name AS manager FROM staff e LEFT JOIN staff m ON m.id = e.manager_id ORDER BY e.id;'],
      debrief: 'All five staff members appear, with NULL next to Priya Nair. Self-joins handle single-hop lookups; later chapters use recursive CTEs (`WITH RECURSIVE`) to walk graphs of any depth.'
    },
    {
      id: 'pg-dup-unique', engine: 'postgres', level: 2,
      title: 'The duplicate newsletter',
      story: 'Some subscribers receive every newsletter twice. The signup form never checked whether an email address was already registered.',
      objective: 'Remove the duplicate subscribers, keeping the oldest row (lowest id) for each email, then make the database reject duplicate emails in future.',
      ticket: { id: 'DBA-1046', from: 'Support queue', priority: 'P2', symptom: 'Three complaints today from people getting two copies of the newsletter. Please make it stop for good.' },
      learn: {
        concept: 'Deleting duplicates with DELETE ... USING joins the table to itself to keep the oldest row (smallest id). Once duplicates are gone, ADD CONSTRAINT ... UNIQUE guarantees the database rejects future repeats.',
        example: 'DELETE FROM subscribers a USING subscribers b\n WHERE a.email = b.email AND a.id > b.id;\nALTER TABLE subscribers ADD CONSTRAINT subscribers_email_key UNIQUE (email);'
      },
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
      learn: {
        concept: 'PostgreSQL privileges can be granted per column as well as per whole table. \\dp (or \\z) displays grants: r means SELECT, w means UPDATE, and a means INSERT. Replace an overly broad table grant with a column-level GRANT.',
        example: '\\dp employees\nREVOKE SELECT ON employees FROM intern;\nGRANT SELECT (id, name, department) ON employees TO intern;'
      },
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
      learn: {
        concept: 'EXPLAIN prints the execution plan PostgreSQL picks before running a query. Seq Scan means reading every row; CREATE INDEX builds a lookup structure so WHERE on a selective column jumps straight to matching rows.',
        example: 'EXPLAIN SELECT * FROM orders WHERE customer_id = 42;\nCREATE INDEX orders_customer_id_idx ON orders (customer_id);\nANALYZE orders;'
      },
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
      learn: {
        concept: 'SET DEFAULT supplies a value when an INSERT omits the column; SET NOT NULL rejects explicit NULLs. Existing NULL rows must be backfilled with UPDATE before SET NOT NULL will succeed.',
        example: "UPDATE orders SET status = 'pending' WHERE status IS NULL;\nALTER TABLE orders ALTER COLUMN status SET DEFAULT 'pending';\nALTER TABLE orders ALTER COLUMN status SET NOT NULL;"
      },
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
      learn: {
        concept: 'A FOREIGN KEY forces every child value to match an existing parent primary or unique key. Adding one validates every row already in the table, so orphaned rows must be archived or fixed first.',
        example: 'INSERT INTO orders_archive SELECT * FROM orders o\n WHERE NOT EXISTS (SELECT 1 FROM customers c WHERE c.id = o.customer_id);\nDELETE FROM orders o WHERE NOT EXISTS (SELECT 1 FROM customers c WHERE c.id = o.customer_id);\nALTER TABLE orders ADD CONSTRAINT orders_customer_fk FOREIGN KEY (customer_id) REFERENCES customers(id);'
      },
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
      learn: {
        concept: 'Changes inside BEGIN ... stay private to that session and can be discarded completely with ROLLBACK or made permanent with COMMIT. Leaving a transaction open holds locks and blocks cleanup.',
        example: 'BEGIN;\nUPDATE products SET price = 0;   -- mistake!\nROLLBACK;                        -- undoes everything since BEGIN'
      },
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
      id: 'pg-check-cascade', engine: 'postgres', level: 2,
      title: 'Bad prices and blocked deletes',
      story: 'An import saved `-12.50` for Cable pack’s price, and when ops tried to delete cancelled shipment 11, PostgreSQL refused because `shipment_items` still referenced it.',
      objective: "Fix Cable pack’s price to `12.50` and add a `CHECK` constraint so `products.price > 0`. Replace the `shipment_items(shipment_id)` foreign key with one using `ON DELETE CASCADE`, then delete shipment 11 (keeping shipment 10).",
      ticket: { id: 'DBA-1100', from: 'Operations', priority: 'P2', symptom: 'Cancelled shipment #11 refuses to delete (violates foreign key constraint on shipment_items), and a negative price slipped into products.' },
      learn: {
        concept: 'A CHECK constraint enforces a row-level rule such as price > 0. Foreign keys default to NO ACTION / RESTRICT on parent delete; ON DELETE CASCADE removes dependent child rows automatically when the parent is deleted.',
        example: '\\d shipment_items   -- read the existing foreign key name\nALTER TABLE products ADD CONSTRAINT products_price_pos CHECK (price > 0);\nALTER TABLE shipment_items DROP CONSTRAINT shipment_items_shipment_id_fkey,\n  ADD CONSTRAINT shipment_items_shipment_id_fkey FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE;'
      },
      diagnose: {
        q: 'When you delete shipment 11 before updating the foreign key, why does PostgreSQL refuse?',
        options: ['The default foreign key action rejects deleting a parent row while child rows reference it', 'Deletes always require superuser rights', 'Foreign keys forbid deleting odd-numbered IDs'],
        answer: 0,
        because: 'Unless ON DELETE CASCADE or SET NULL is declared, PostgreSQL protects referential integrity by refusing any parent DELETE that would orphan child rows.'
      },
      hints: [
        'Inspect constraints first with `\\d products` and `\\d shipment_items`.',
        'Fix the negative price (`12.50`) before adding `CHECK (price > 0)`. Drop the old FK constraint on `shipment_items` and re-add it with `ON DELETE CASCADE`.',
        "Run `UPDATE products SET price = 12.50 WHERE id = 2; ALTER TABLE products ADD CONSTRAINT products_price_pos CHECK (price > 0); ALTER TABLE shipment_items DROP CONSTRAINT shipment_items_shipment_id_fkey, ADD CONSTRAINT shipment_items_shipment_id_fkey FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE; DELETE FROM shipments WHERE id = 11;`"
      ],
      seed: `
CREATE TABLE products (id integer PRIMARY KEY, name text NOT NULL, price numeric(10,2) NOT NULL);
INSERT INTO products VALUES (1,'USB-C dock',189.00),(2,'Cable pack',-12.50),(3,'Webcam',79.00),(4,'Monitor arm',149.00);
CREATE TABLE shipments (id integer PRIMARY KEY, label text NOT NULL);
INSERT INTO shipments VALUES (10,'Order #10'),(11,'Cancelled #11');
CREATE TABLE shipment_items (id integer PRIMARY KEY, shipment_id integer NOT NULL REFERENCES shipments(id), product_id integer NOT NULL REFERENCES products(id), qty integer NOT NULL);
INSERT INTO shipment_items VALUES (1,10,1,2),(2,11,3,1);
`,
      success: [
        { type: 'scalar_equals', label: 'Cable pack price is corrected to 12.50', sql: 'SELECT price::text FROM products WHERE id = 2', equals: '12.50', failReason: 'products row 2 does not have price 12.50.' },
        { type: 'constraint_exists', label: 'A CHECK constraint protects products.price', table: 'products', kind: 'c', columns: ['price'] },
        { type: 'scalar_equals', label: 'shipment_items(shipment_id) uses ON DELETE CASCADE', sql: "SELECT count(*) FROM pg_constraint con JOIN pg_class rel ON rel.oid = con.conrelid WHERE rel.relname = 'shipment_items' AND con.contype = 'f' AND con.confdeltype = 'c'", equals: 1, failReason: 'The foreign key on shipment_items does not have ON DELETE CASCADE.' },
        { type: 'scalar_equals', label: 'Cancelled shipment 11 and its line item are gone', sql: 'SELECT (SELECT count(*) FROM shipments WHERE id = 11) + (SELECT count(*) FROM shipment_items WHERE shipment_id = 11)', equals: 0, failReason: 'Shipment 11 or its items still exist.' },
        { type: 'scalar_equals', label: 'Shipment 10 and its item remain intact', sql: 'SELECT (SELECT count(*) FROM shipments WHERE id = 10) + (SELECT count(*) FROM shipment_items WHERE shipment_id = 10)', equals: 2, failReason: 'Shipment 10 or its line item was removed.' }
      ],
      solution: [
        'UPDATE products SET price = 12.50 WHERE id = 2;',
        'ALTER TABLE products ADD CONSTRAINT products_price_pos CHECK (price > 0);',
        'ALTER TABLE shipment_items DROP CONSTRAINT shipment_items_shipment_id_fkey;',
        'ALTER TABLE shipment_items ADD CONSTRAINT shipment_items_shipment_id_fkey FOREIGN KEY (shipment_id) REFERENCES shipments(id) ON DELETE CASCADE;',
        'DELETE FROM shipments WHERE id = 11;'
      ],
      debrief: 'ON DELETE CASCADE fits owned detail rows like shipment line items, but keep RESTRICT/NO ACTION on high-value parents (like customers → invoices) so an accidental delete never wipes history silently.'
    },
    {
      id: 'pg-window-rank', engine: 'postgres', level: 2,
      title: 'Top order per customer',
      story: 'Sales wants each customer’s single largest order—along with that order’s id and date. Using GROUP BY customer_id with max(amount) drops the id and date.',
      objective: 'Return `customer_id, id, amount, placed_on` for each customer’s single largest order. If two orders tie on amount, choose the one with the lowest `id`. Order by `customer_id`.',
      ticket: { id: 'DBA-1101', from: 'Noor · Sales operations', priority: 'P3', symptom: 'GROUP BY gives me the max amount per customer, but I need the order ID and date that went with it.' },
      learn: {
        concept: 'Window functions (such as row_number() OVER (PARTITION BY ... ORDER BY ...)) compute a rank per group without collapsing rows. Wrapping the ranked query in a CTE (WITH ranked AS (...)) lets the outer query keep WHERE rn = 1.',
        example: 'WITH ranked AS (\n  SELECT customer_id, id, amount, placed_on,\n         row_number() OVER (PARTITION BY customer_id ORDER BY amount DESC, id ASC) AS rn\n    FROM orders\n)\nSELECT customer_id, id, amount, placed_on FROM ranked WHERE rn = 1 ORDER BY customer_id;'
      },
      diagnose: {
        q: 'What is the difference between `GROUP BY customer_id` and `PARTITION BY customer_id` in a window function?',
        options: ['GROUP BY collapses each group into one summary row; PARTITION BY keeps every detail row and computes across each partition', 'PARTITION BY deletes duplicate rows from the table', 'They are identical synonyms'],
        answer: 0,
        because: 'A window function leaves every input row intact so you still have id and placed_on, while numbering or ranking rows inside each customer’s partition.'
      },
      hints: [
        'Number each customer’s orders with `row_number() OVER (PARTITION BY customer_id ORDER BY amount DESC, id ASC)`.',
        'Filter the numbered rows in an outer query (via `WITH ranked AS (...)`) where `rn = 1`.',
        'Run `WITH ranked AS (SELECT customer_id, id, amount, placed_on, row_number() OVER (PARTITION BY customer_id ORDER BY amount DESC, id ASC) AS rn FROM orders) SELECT customer_id, id, amount, placed_on FROM ranked WHERE rn = 1 ORDER BY customer_id;`'
      ],
      seed: `
CREATE TABLE orders (id integer PRIMARY KEY, customer_id integer NOT NULL, amount numeric(10,2) NOT NULL, placed_on date NOT NULL);
INSERT INTO orders VALUES
  (1,10,45.00,'2026-10-01'),(2,10,190.00,'2026-10-12'),(3,10,190.00,'2026-11-01'),
  (4,20,80.00,'2026-10-03'),(5,20,120.00,'2026-10-22'),
  (6,30,310.00,'2026-11-05');
`,
      success: [{ type: 'result_matches', ordered: true, label: 'One largest order per customer (lowest id on ties), ordered by customer_id', reference: 'WITH ranked AS (SELECT customer_id, id, amount, placed_on, row_number() OVER (PARTITION BY customer_id ORDER BY amount DESC, id ASC) AS rn FROM orders) SELECT customer_id, id, amount, placed_on FROM ranked WHERE rn = 1 ORDER BY customer_id' }],
      solution: ['WITH ranked AS (SELECT customer_id, id, amount, placed_on, row_number() OVER (PARTITION BY customer_id ORDER BY amount DESC, id ASC) AS rn FROM orders) SELECT customer_id, id, amount, placed_on FROM ranked WHERE rn = 1 ORDER BY customer_id;'],
      debrief: 'Customer 10 tied at 190.00 on orders 2 and 3, and `id ASC` picked order 2 cleanly. PostgreSQL’s `DISTINCT ON (customer_id)` achieves the same result concisely when you only need the top row per key.'
    },
    {
      id: 'pg-cte-upsert', engine: 'postgres', level: 2,
      title: 'Idempotent supplier price sync',
      story: 'Suppliers send nightly updates in `price_feed`. Running a plain `INSERT INTO catalog` crashes on existing SKUs with a duplicate primary key error, while deleting and reloading loses unchanged SKUs.',
      objective: 'Sync all rows from `price_feed` into `catalog`: insert new SKUs and update `name` and `price` on existing SKUs, while keeping existing SKUs not present in `price_feed` untouched.',
      ticket: { id: 'DBA-1102', from: 'Ilse · Purchasing', priority: 'P2', symptom: 'Nightly feed failed: duplicate key value violates unique constraint "catalog_pkey" on SKU-200.' },
      learn: {
        concept: 'PostgreSQL’s INSERT ... ON CONFLICT (key) DO UPDATE ("upsert") updates an existing row if the unique/primary key collides and inserts otherwise. The special EXCLUDED row holds the incoming values that collided.',
        example: 'INSERT INTO catalog (sku, name, price)\nSELECT sku, name, price FROM price_feed\nON CONFLICT (sku) DO UPDATE\n   SET name = EXCLUDED.name,\n       price = EXCLUDED.price;'
      },
      diagnose: {
        q: 'Inside `ON CONFLICT (sku) DO UPDATE`, what does `EXCLUDED.price` refer to?',
        options: ['The incoming price value from the failed INSERT row', 'The old price currently stored in catalog', 'Prices skipped by the WHERE clause'],
        answer: 0,
        because: 'EXCLUDED represents the proposed row that conflicted with the existing row in the target table, letting you combine old and new values safely in one atomic statement.'
      },
      hints: [
        'Select from `price_feed` and insert into `catalog` with an `ON CONFLICT (sku) DO UPDATE` clause.',
        'Set both `name = EXCLUDED.name` and `price = EXCLUDED.price` so name changes apply too.',
        'Run `INSERT INTO catalog (sku, name, price) SELECT sku, name, price FROM price_feed ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name, price = EXCLUDED.price;`'
      ],
      seed: `
CREATE TABLE catalog (sku text PRIMARY KEY, name text NOT NULL, price numeric(10,2) NOT NULL);
INSERT INTO catalog VALUES
  ('SKU-100','USB-C Dock',189.00),
  ('SKU-200','Mechanical Keyboard',119.00),
  ('SKU-300','Webcam HD',79.00);
CREATE TABLE price_feed (sku text NOT NULL, name text NOT NULL, price numeric(10,2) NOT NULL);
INSERT INTO price_feed VALUES
  ('SKU-200','Mechanical Keyboard Pro',129.00),
  ('SKU-400','Laptop Stand',49.00);
`,
      success: [
        { type: 'scalar_equals', label: 'catalog holds all four SKUs', sql: 'SELECT count(*) FROM catalog', equals: 4, failReason: 'catalog should contain 4 SKUs after the sync.' },
        { type: 'scalar_equals', label: 'SKU-200 was updated from the feed', sql: "SELECT name || ':' || price::text FROM catalog WHERE sku = 'SKU-200'", equals: 'Mechanical Keyboard Pro:129.00', failReason: 'SKU-200 name or price was not updated.' },
        { type: 'scalar_equals', label: 'SKU-400 was inserted', sql: "SELECT price::text FROM catalog WHERE sku = 'SKU-400'", equals: '49.00', failReason: 'SKU-400 was not inserted.' },
        { type: 'scalar_equals', label: 'SKU-100 and SKU-300 were kept intact', sql: "SELECT sum(price)::text FROM catalog WHERE sku IN ('SKU-100','SKU-300')", equals: '268.00', failReason: 'Existing SKUs outside the feed were changed.' }
      ],
      solution: ['INSERT INTO catalog (sku, name, price) SELECT sku, name, price FROM price_feed ON CONFLICT (sku) DO UPDATE SET name = EXCLUDED.name, price = EXCLUDED.price;'],
      debrief: 'Upserts are atomic and safe to re-run, making ETL and webhook handlers idempotent. You can also add a WHERE clause to DO UPDATE to skip no-op writes when values have not changed.'
    },
    {
      id: 'pg-jsonb-query', engine: 'postgres', level: 2,
      title: 'Searching flexible JSONB metadata',
      story: 'The inventory database stores hardware attributes inside a `jsonb` column `meta` (for example `{"env":"prod","cpu":16,"tags":["linux","postgres"]}`). Ops needs a list of production Postgres hosts with at least 8 CPUs.',
      objective: "Return `hostname` and integer CPU count (`cpu`) for every device whose `meta` has `env = \"prod\"`, contains `\"postgres\"` in `tags`, and has `cpu >= 8`, ordered by `hostname`.",
      ticket: { id: 'DBA-1103', from: 'Infrastructure ops', priority: 'P3', symptom: 'We need every prod database server with 8+ vCPUs from the devices.meta JSONB column for Saturday’s patching list.' },
      learn: {
        concept: 'In PostgreSQL jsonb, ->> extracts a field as text (which you cast, e.g. (meta->>\'cpu\')::int), while @> checks whether the left jsonb document contains the right jsonb fragment—and can use a GIN index later.',
        example: "SELECT hostname, (meta->>'cpu')::int AS cpu\n  FROM devices\n WHERE meta @> '{\"env\":\"prod\",\"tags\":[\"postgres\"]}'\n   AND (meta->>'cpu')::int >= 8;"
      },
      diagnose: {
        q: "What is the difference between `meta->'cpu'` and `meta->>'cpu'`?",
        options: ["-> returns jsonb; ->> returns text so you can cast it to integer or compare as text", "-> searches arrays only; ->> searches objects", "->> modifies the stored JSON"],
        answer: 0,
        because: "Single arrow -> keeps the result as jsonb, whereas double arrow ->> extracts the scalar as text, allowing casts such as (meta->>'cpu')::int."
      },
      hints: [
        'Inspect a few rows with `SELECT hostname, meta FROM devices;`',
        "Check `" + '{"env":"prod","tags":["postgres"]}' + "` with `@>`, and cast `(meta->>'cpu')::int >= 8`.",
        'Run `SELECT hostname, (meta->>\'cpu\')::int AS cpu FROM devices WHERE meta @> \'{"env":"prod","tags":["postgres"]}\' AND (meta->>\'cpu\')::int >= 8 ORDER BY hostname;`'
      ],
      seed: `
CREATE TABLE devices (id integer PRIMARY KEY, hostname text NOT NULL, meta jsonb NOT NULL);
INSERT INTO devices VALUES
  (1,'web-01','{"env":"prod","cpu":4,"tags":["linux","nginx"]}'),
  (2,'web-02','{"env":"staging","cpu":8,"tags":["linux","nginx"]}'),
  (3,'db-01','{"env":"prod","cpu":16,"tags":["linux","postgres"]}'),
  (4,'cache-01','{"env":"prod","cpu":2,"tags":["linux","redis"]}'),
  (5,'db-02','{"env":"prod","cpu":8,"tags":["linux","postgres"]}'),
  (6,'db-03','{"env":"staging","cpu":16,"tags":["linux","postgres"]}'),
  (7,'app-01','{"env":"prod","cpu":16,"tags":["linux","node"]}');
`,
      success: [{ type: 'result_matches', ordered: true, label: 'Production PostgreSQL servers with cpu >= 8, ordered by hostname', reference: 'SELECT hostname, (meta->>\'cpu\')::int AS cpu FROM devices WHERE meta @> \'{"env":"prod","tags":["postgres"]}\' AND (meta->>\'cpu\')::int >= 8 ORDER BY hostname' }],
      solution: ['SELECT hostname, (meta->>\'cpu\')::int AS cpu FROM devices WHERE meta @> \'{"env":"prod","tags":["postgres"]}\' AND (meta->>\'cpu\')::int >= 8 ORDER BY hostname;'],
      debrief: 'db-01 (16) and db-02 (8) match; db-03 is staging and app-01 lacks the postgres tag. Notice @> expresses both `"env":"prod"` and `"tags":["postgres"]` in one containment test—which Chapter 5 speeds up with a GIN index.'
    },
    {
      id: 'pg-readonly-role', engine: 'postgres', level: 3,
      title: 'Read-only for today and tomorrow',
      story: 'The analytics team needs a login that can read every table in the shop schema, including tables the developers will add next month, but must never change data.',
      objective: 'Create a login role named reporting that can read all existing tables in public, will automatically be able to read tables created later (by postgres), and cannot insert, update or delete.',
      ticket: { id: 'DBA-1104', from: 'Analytics', priority: 'P3', symptom: 'Last time you gave us access we lost it every time a new table appeared. Can we get a read-only login that keeps working?' },
      learn: {
        concept: 'GRANT SELECT ON ALL TABLES IN SCHEMA ... only affects tables that already exist today. Pair it with ALTER DEFAULT PRIVILEGES IN SCHEMA ... GRANT SELECT ON TABLES TO ... so newly created tables are readable too.',
        example: "CREATE ROLE reporting LOGIN PASSWORD 'strong-pw';\nGRANT SELECT ON ALL TABLES IN SCHEMA public TO reporting;\nALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO reporting;"
      },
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
      learn: {
        concept: 'Row-level security (RLS) attaches row-filtering policies directly to a table so every query respects them. Enable RLS with ALTER TABLE ... ENABLE ROW LEVEL SECURITY, then define at least one CREATE POLICY rule.',
        example: 'ALTER TABLE sales ENABLE ROW LEVEL SECURITY;\nCREATE POLICY branch_isolation ON sales\n  USING (branch = current_user);'
      },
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
      learn: {
        concept: 'A multicolumn index orders entries by the first column, then the second within each match. Putting the equality filter column first and the ORDER BY column second lets PostgreSQL read rows already in order without a Sort node.',
        example: 'CREATE INDEX orders_customer_placed_idx ON orders (customer_id, placed_on);\nEXPLAIN SELECT * FROM orders WHERE customer_id = 42 ORDER BY placed_on DESC LIMIT 10;'
      },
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
      learn: {
        concept: 'A B-tree index on email cannot serve WHERE lower(email) = ... because applying a function changes the lookup key. Create an expression index on (lower(email)) so the indexed values match the query predicate.',
        example: "CREATE INDEX customers_email_lower_idx ON customers (lower(email));\nEXPLAIN SELECT id FROM customers WHERE lower(email) = 'user41@example.com';"
      },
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
    },
    {
      id: 'pg-schema-privilege', engine: 'postgres', level: 3,
      title: 'Cross-schema analytics access',
      story: 'Reporting tables were moved out of public into a separate `analytics` schema alongside a private `hr` schema. The BI service account `bi_reader` fails with "permission denied for schema analytics".',
      objective: 'Allow `bi_reader` to open the `analytics` schema and read `analytics.daily_kpis` (read-only). Keep `hr` and `hr.payroll` completely off-limits to `bi_reader`.',
      ticket: { id: 'DBA-1132', from: 'BI team', priority: 'P2', symptom: 'After the schema split, SELECT * FROM analytics.daily_kpis AS bi_reader fails with permission denied for schema analytics.' },
      learn: {
        concept: 'PostgreSQL checks privileges at two levels: schema namespace access (USAGE ON SCHEMA) and object access (SELECT ON TABLE). Without USAGE on the schema, a role cannot reach any table inside it—even if granted SELECT on the table.',
        example: 'GRANT USAGE ON SCHEMA analytics TO bi_reader;\nGRANT SELECT ON ALL TABLES IN SCHEMA analytics TO bi_reader;'
      },
      diagnose: {
        q: 'You grant `SELECT ON analytics.daily_kpis TO bi_reader;`. Why can `bi_reader` still not query the table?',
        options: ['The role also needs GRANT USAGE ON SCHEMA analytics to resolve objects inside that schema', 'Schemas are only visible to superusers', 'USAGE is granted automatically by GRANT SELECT'],
        answer: 0,
        because: 'PostgreSQL separates schema traversal (`USAGE ON SCHEMA`) from object privileges. Revoking `USAGE` on sensitive schemas like `hr` is an effective clean boundary.'
      },
      hints: [
        'Grant `USAGE` on schema `analytics` to `bi_reader`, plus `SELECT` on `analytics.daily_kpis`.',
        'Test as the role: `SET ROLE bi_reader; SELECT count(*) FROM analytics.daily_kpis; RESET ROLE;`',
        'Run `GRANT USAGE ON SCHEMA analytics TO bi_reader; GRANT SELECT ON analytics.daily_kpis TO bi_reader;`'
      ],
      seed: `
CREATE SCHEMA analytics;
CREATE TABLE analytics.daily_kpis (day date PRIMARY KEY, orders integer NOT NULL, revenue numeric(12,2) NOT NULL);
INSERT INTO analytics.daily_kpis VALUES ('2026-12-06', 142, 18420.00), ('2026-12-07', 168, 22190.50);
CREATE SCHEMA hr;
CREATE TABLE hr.payroll (employee_id integer PRIMARY KEY, full_name text NOT NULL, salary numeric(10,2) NOT NULL);
INSERT INTO hr.payroll VALUES (1, 'Ada Lovelace', 98000.00), (2, 'Grace Hopper', 112000.00);
CREATE ROLE bi_reader NOLOGIN;
`,
      success: [
        { type: 'scalar_equals', label: 'bi_reader has USAGE on schema analytics', sql: "SELECT has_schema_privilege('bi_reader', 'analytics', 'USAGE')", equals: 'true', failReason: 'bi_reader still lacks USAGE on schema analytics.' },
        { type: 'behaves', label: 'bi_reader can read analytics.daily_kpis', role: 'bi_reader', steps: ['SELECT count(*) FROM analytics.daily_kpis'], sql: 'SELECT 1', equals: 1, failReason: 'bi_reader cannot query analytics.daily_kpis.' },
        { type: 'privilege', label: 'bi_reader cannot insert into analytics.daily_kpis', role: 'bi_reader', table: 'analytics.daily_kpis', priv: 'INSERT', expect: false },
        { type: 'scalar_equals', label: 'hr schema stays off-limits to bi_reader', sql: "SELECT has_schema_privilege('bi_reader', 'hr', 'USAGE')", equals: 'false', failReason: 'bi_reader gained access to schema hr.' },
        { type: 'behaves', label: 'bi_reader cannot read hr.payroll', role: 'bi_reader', steps: ['SELECT count(*) FROM hr.payroll'], expectError: 'permission denied', failReason: 'bi_reader was able to read hr.payroll.' }
      ],
      solution: ['GRANT USAGE ON SCHEMA analytics TO bi_reader;', 'GRANT SELECT ON analytics.daily_kpis TO bi_reader;'],
      debrief: 'Using separate schemas for public vs internal domains makes least-privilege grants clear and auditable. Remember `\\dn` lists schemas and `GRANT ... ON ALL TABLES IN SCHEMA ...` only covers existing tables unless paired with `ALTER DEFAULT PRIVILEGES`.'
    },
    {
      id: 'pg-savepoint-repair', engine: 'postgres', level: 4,
      title: 'Save half a migration with SAVEPOINT',
      story: 'During a release window, a colleague updated all production hosts to tier `v2` inside `BEGIN`, created `SAVEPOINT before_cleanup`, and then mistakenly ran `DELETE FROM hosts WHERE env = \'staging\';`. The transaction is still open.',
      objective: 'Roll back only the accidental `DELETE` using the savepoint `before_cleanup`, keep the `v2` upgrade on production hosts, and commit the transaction.',
      ticket: { id: 'DBA-1135', from: 'Release engineer', priority: 'P1', symptom: 'Oops—right after setting SAVEPOINT before_cleanup I deleted staging hosts by mistake. Please don’t lose the prod tier update above it!' },
      learn: {
        concept: 'SAVEPOINT name places a checkpoint inside an open transaction. ROLLBACK TO SAVEPOINT name undoes only what ran after that checkpoint, leaving earlier work intact so you can verify and COMMIT.',
        example: "BEGIN;\nUPDATE hosts SET tier = 'v2' WHERE env = 'prod';\nSAVEPOINT step1;\nDELETE FROM hosts WHERE env = 'staging';  -- mistake\nROLLBACK TO SAVEPOINT step1;\nCOMMIT;"
      },
      diagnose: {
        q: 'Why would running a plain `ROLLBACK;` right now be the wrong fix?',
        options: ['Plain ROLLBACK ends and discards the whole transaction, wiping out the valid tier updates made before the savepoint', 'Plain ROLLBACK refuses to work after a SAVEPOINT', 'ROLLBACK commits changes made before the savepoint'],
        answer: 0,
        because: 'A full ROLLBACK reverses every statement since BEGIN. `ROLLBACK TO SAVEPOINT before_cleanup;` reverses only statements executed after that savepoint, keeping the transaction open to finish and COMMIT.'
      },
      hints: [
        'Inspect the current rows inside the open transaction with `SELECT * FROM hosts ORDER BY id;`',
        'Use `ROLLBACK TO SAVEPOINT before_cleanup;` (not plain `ROLLBACK;`), verify staging rows returned and prod is `v2`, then `COMMIT;`.',
        'Run `ROLLBACK TO SAVEPOINT before_cleanup;` then `COMMIT;`'
      ],
      seed: [
        "CREATE TABLE hosts (id integer PRIMARY KEY, hostname text NOT NULL, env text NOT NULL, tier text NOT NULL); INSERT INTO hosts VALUES (1,'api-1','prod','v1'),(2,'api-2','prod','v1'),(3,'web-1','prod','v1'),(4,'worker-1','prod','v1'),(5,'stage-1','staging','v1'),(6,'stage-2','staging','v1');",
        "BEGIN; UPDATE hosts SET tier = 'v2' WHERE env = 'prod'; SAVEPOINT before_cleanup; DELETE FROM hosts WHERE env = 'staging';"
      ],
      success: [
        { type: 'scalar_equals', label: 'All six hosts (including staging) are present', sql: 'SELECT count(*) FROM hosts', equals: 6, failReason: 'Staging hosts are still missing.' },
        { type: 'scalar_equals', label: 'Production hosts kept their v2 upgrade', sql: "SELECT count(*) FROM hosts WHERE env = 'prod' AND tier = 'v2'", equals: 4, failReason: 'The prod v2 tier update was lost.' },
        { type: 'scalar_equals', label: 'The transaction is committed cleanly', sql: 'SELECT pg_current_xact_id_if_assigned() IS NULL', equals: 'true', failReason: 'The transaction is still open (run COMMIT;).' }
      ],
      solution: ['ROLLBACK TO SAVEPOINT before_cleanup;', 'COMMIT;'],
      debrief: 'Savepoints are ideal in multi-step migration scripts or interactive maintenance sessions: you can test risky steps inside a transaction and jump cleanly back to a known point before committing.'
    },
    {
      id: 'pg-bulk-safe-delete', engine: 'postgres', level: 4,
      title: 'Archive and purge old tickets safely',
      story: 'The `support_tickets` table has 2025 closed tickets cluttering live queries. Compliance rules forbid deleting any closed 2025 ticket without archiving an exact copy in `support_tickets_archive` first.',
      objective: "Move every row with `status = 'closed'` and `closed_on < date '2026-01-01'` from `support_tickets` into `support_tickets_archive`, leaving open tickets and 2026 closed tickets untouched.",
      ticket: { id: 'DBA-1138', from: 'Compliance & Ops', priority: 'P3', symptom: 'Please archive pre-2026 closed tickets into support_tickets_archive and remove them from support_tickets cleanly in one unit.' },
      learn: {
        concept: 'A data-modifying CTE (WITH moved AS (DELETE FROM t WHERE ... RETURNING *) INSERT INTO archive SELECT * FROM moved) atomically deletes rows and inserts the exact deleted rows into the archive—guaranteed all-or-nothing in a single statement.',
        example: "WITH moved AS (\n  DELETE FROM support_tickets\n   WHERE status = 'closed' AND closed_on < date '2026-01-01'\n  RETURNING *\n)\nINSERT INTO support_tickets_archive SELECT * FROM moved;"
      },
      diagnose: {
        q: 'Why is `WITH moved AS (DELETE ... RETURNING *) INSERT INTO archive SELECT * FROM moved` safer than separate DELETE and INSERT commands?',
        options: ['The deleted rows and archived rows are guaranteed to be identical in one atomic operation', 'DELETE RETURNING skips foreign key checks', 'Separate INSERT and DELETE automatically deduplicate rows'],
        answer: 0,
        because: 'If you archive and delete in separate non-transactional queries, rows modified in between can cause archived rows and deleted rows to drift. RETURNING * guarantees exact parity.'
      },
      hints: [
        'Preview which rows qualify first: `SELECT * FROM support_tickets WHERE status = \'closed\' AND closed_on < date \'2026-01-01\';`',
        'You can either wrap `INSERT INTO ... SELECT` + `DELETE` in `BEGIN; ... COMMIT;` or combine them with `WITH moved AS (DELETE ... RETURNING *) INSERT INTO ... SELECT * FROM moved;`.',
        "Run `WITH moved AS (DELETE FROM support_tickets WHERE status = 'closed' AND closed_on < date '2026-01-01' RETURNING *) INSERT INTO support_tickets_archive SELECT * FROM moved;`"
      ],
      seed: `
CREATE TABLE support_tickets (id integer PRIMARY KEY, status text NOT NULL, closed_on date, subject text NOT NULL);
INSERT INTO support_tickets VALUES
  (1,'closed','2025-09-14','Reset VPN password'),
  (2,'closed','2025-12-20','Disk quota alert'),
  (3,'open',NULL,'Slow billing report'),
  (4,'closed','2026-01-12','Rotate TLS cert'),
  (5,'closed','2025-11-03','Printer queue stuck'),
  (6,'open',NULL,'New analyst account');
CREATE TABLE support_tickets_archive (LIKE support_tickets);
`,
      success: [
        { type: 'scalar_equals', label: 'All three 2025 closed tickets are in support_tickets_archive', sql: 'SELECT count(*) FROM support_tickets_archive WHERE id IN (1,2,5)', equals: 3, failReason: 'Tickets 1, 2, and 5 should be in support_tickets_archive.' },
        { type: 'scalar_equals', label: 'No extra tickets were archived', sql: 'SELECT count(*) FROM support_tickets_archive', equals: 3, failReason: 'Only the 3 pre-2026 closed tickets belong in support_tickets_archive.' },
        { type: 'scalar_equals', label: 'No pre-2026 closed tickets remain in support_tickets', sql: "SELECT count(*) FROM support_tickets WHERE status = 'closed' AND closed_on < date '2026-01-01'", equals: 0, failReason: 'Old closed tickets are still in support_tickets.' },
        { type: 'scalar_equals', label: 'Open and 2026 tickets remain in support_tickets', sql: 'SELECT count(*) FROM support_tickets WHERE id IN (3,4,6)', equals: 3, failReason: 'Open or 2026 tickets were removed.' }
      ],
      solution: ["WITH moved AS (DELETE FROM support_tickets WHERE status = 'closed' AND closed_on < date '2026-01-01' RETURNING *) INSERT INTO support_tickets_archive SELECT * FROM moved;"],
      debrief: 'Writable CTEs shine for purge-and-archive workflows because `RETURNING *` feeds only the rows actually removed by the DELETE. For very large tables (millions of rows), archive in batched LIMIT chunks so locks stay short.'
    },
    {
      id: 'pg-covering-index', engine: 'postgres', level: 5,
      title: 'Covering index with INCLUDE',
      story: 'The billing widget fetches only `total_cents` for a customer (`SELECT total_cents FROM ledger WHERE customer_id = 42`). Adding `total_cents` into the B-tree sort key itself bloats index updates, yet a plain index on `customer_id` forces extra heap lookups.',
      objective: 'Create an index on `ledger` keyed only on `(customer_id)` that carries `total_cents` as an included payload column (`INCLUDE (total_cents)`), then refresh planner stats with `ANALYZE ledger;`.',
      ticket: { id: 'DBA-1142', from: 'Checkout platform', priority: 'P3', symptom: 'Customer balance lookups run thousands of times a minute. Can the index carry total_cents directly without keying on it?' },
      learn: {
        concept: 'INCLUDE (col) attaches non-key columns only to B-tree leaf pages. The tree still searches and enforces uniqueness solely on the key columns, while queries referencing just the key and included columns can use the index directly.',
        example: 'CREATE INDEX ledger_customer_cov_idx ON ledger (customer_id) INCLUDE (total_cents);\nANALYZE ledger;'
      },
      diagnose: {
        q: 'How does `CREATE INDEX ... ON ledger (customer_id) INCLUDE (total_cents)` differ from `ON ledger (customer_id, total_cents)`?',
        options: ['INCLUDE stores total_cents only at the leaf level without adding it to the search/sort key', 'INCLUDE compresses the table rows instead of creating an index', 'There is no difference in structure or semantics'],
        answer: 0,
        because: 'Columns in `INCLUDE` do not participate in internal B-tree comparisons or uniqueness—making unique covering indexes like `UNIQUE (order_no) INCLUDE (status)` possible while covering payload reads.'
      },
      hints: [
        'Check the existing schema with `\\d ledger` and the current plan with `EXPLAIN SELECT total_cents FROM ledger WHERE customer_id = 42;`',
        'Use PostgreSQL’s `INCLUDE` clause after `(customer_id)`.',
        'Run `CREATE INDEX ledger_customer_cov_idx ON ledger (customer_id) INCLUDE (total_cents); ANALYZE ledger;`'
      ],
      seed: `
CREATE TABLE ledger (id integer PRIMARY KEY, customer_id integer NOT NULL, total_cents bigint NOT NULL, note text);
INSERT INTO ledger SELECT g, 1 + (g % 4000), (g * 17) % 90000, 'entry ' || g FROM generate_series(1, 25000) AS g;
ANALYZE ledger;
`,
      success: [
        { type: 'scalar_equals', label: 'A covering index keyed on customer_id with INCLUDE (total_cents) exists', sql: "SELECT count(*) FROM pg_index ix JOIN pg_class c ON c.oid = ix.indrelid JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_attribute a1 ON a1.attrelid = c.oid AND a1.attnum = ix.indkey[0] JOIN pg_attribute a2 ON a2.attrelid = c.oid AND a2.attnum = ix.indkey[1] WHERE n.nspname = 'public' AND c.relname = 'ledger' AND ix.indnkeyatts = 1 AND ix.indnatts = 2 AND a1.attname = 'customer_id' AND a2.attname = 'total_cents'", equals: 1, failReason: 'Create an index keyed only on customer_id with INCLUDE (total_cents).' },
        { type: 'plan_uses_index', label: 'The balance lookup query uses an index', query: 'SELECT total_cents FROM ledger WHERE customer_id = 42' }
      ],
      solution: ['CREATE INDEX ledger_customer_cov_idx ON ledger (customer_id) INCLUDE (total_cents);', 'ANALYZE ledger;'],
      debrief: 'Once VACUUM updates the table visibility map on a real server, PostgreSQL turns `SELECT total_cents FROM ledger WHERE customer_id = 42` into an Index Only Scan—answering the query with zero heap table reads.'
    },
    {
      id: 'pg-subquery-exists', engine: 'postgres', level: 1,
      title: 'The empty NOT IN surprise',
      story: 'Sales asked which products in the catalog have never been ordered yet. An analyst tried `WHERE id NOT IN (SELECT product_id FROM order_lines)`, which returned zero rows—because `order_lines` holds one promo row with `product_id IS NULL`.',
      objective: 'Return `id` and `name` for every product in `products` that has never appeared in `order_lines`, ordered by `id` ascending.',
      ticket: { id: 'DBA-1049', from: 'Sales ops', priority: 'P3', symptom: 'My NOT IN query says every single product has been ordered, even brand-new items. Why?' },
      learn: {
        concept: 'In SQL, `x NOT IN (1, NULL)` evaluates to `(x <> 1) AND (x <> NULL)` which is UNKNOWN—so the entire query returns zero rows whenever any NULL exists in the subquery! Use `NOT EXISTS (SELECT 1 FROM ... WHERE ...)` instead.',
        example: 'SELECT p.id, p.name\n  FROM products p\n WHERE NOT EXISTS (\n   SELECT 1 FROM order_lines l WHERE l.product_id = p.id\n )\n ORDER BY p.id;'
      },
      diagnose: {
        q: 'Why does `WHERE p.id NOT IN (SELECT l.product_id FROM order_lines l)` return zero rows when one `order_lines.product_id` is NULL?',
        options: ['Any comparison with NULL yields UNKNOWN, turning the whole NOT IN predicate falsy for every product', 'NOT IN only works on text columns', 'PostgreSQL optimizes NOT IN to FALSE when rows lack an index'],
        answer: 0,
        because: 'Because `x NOT IN (a, NULL)` expands to `x <> a AND x <> NULL` (always UNKNOWN or FALSE), `NOT EXISTS` is the safe SQL anti-join pattern.'
      },
      hints: [
        'Inspect `SELECT DISTINCT product_id FROM order_lines;`—notice the NULL row.',
        'Replace `NOT IN` with `WHERE NOT EXISTS (SELECT 1 FROM order_lines l WHERE l.product_id = p.id)` (or filter `IS NOT NULL`).',
        'Run `SELECT p.id, p.name FROM products p WHERE NOT EXISTS (SELECT 1 FROM order_lines l WHERE l.product_id = p.id) ORDER BY p.id;`'
      ],
      seed: `
CREATE TABLE products (id integer PRIMARY KEY, name text NOT NULL);
INSERT INTO products VALUES (1,'SSD 2TB'),(2,'Dock Pro'),(3,'Patch Kit'),(4,'Label Maker'),(5,'Display Stand');
CREATE TABLE order_lines (line_id integer PRIMARY KEY, product_id integer REFERENCES products(id), qty integer NOT NULL);
INSERT INTO order_lines VALUES (10,1,2),(11,3,5),(12,NULL,1),(13,1,1);
`,
      success: [{ type: 'result_matches', ordered: true, label: 'Unordered products (2, 4, 5) returned in id order', reference: 'SELECT p.id, p.name FROM products p WHERE NOT EXISTS (SELECT 1 FROM order_lines l WHERE l.product_id = p.id) ORDER BY p.id' }],
      solution: ['SELECT p.id, p.name FROM products p WHERE NOT EXISTS (SELECT 1 FROM order_lines l WHERE l.product_id = p.id) ORDER BY p.id;'],
      debrief: 'Using `NOT EXISTS` avoids subtle NULL bugs on nullable foreign keys and allows PostgreSQL to execute an efficient Hash Anti Join.'
    },
    {
      id: 'pg-cascade-rename', engine: 'postgres', level: 2,
      title: 'Cascading a plan rename safely',
      story: 'Product marketing is renaming tier code `\'gold\'` to `\'enterprise\'` in `plans`. Active rows in `subscriptions` reference `plans(code)` with `subscriptions_plan_fk`, so updating `plans` fails.',
      objective: 'Update the foreign key on `subscriptions(plan_code)` to `ON UPDATE CASCADE` (do NOT allow `ON DELETE CASCADE`), then rename plan `\'gold\'` to `\'enterprise\'` in `plans` so matching subscriptions update automatically.',
      ticket: { id: 'DBA-1149', from: 'Billing platform', priority: 'P2', symptom: 'UPDATE plans SET code = \'enterprise\' WHERE code = \'gold\' fails with violates foreign key constraint "subscriptions_plan_fk".' },
      learn: {
        concept: 'Foreign keys default to NO ACTION on updates and deletes. Recreating the constraint with ON UPDATE CASCADE automatically propagates natural-key renames to child rows while keeping deletes strictly blocked.',
        example: 'ALTER TABLE subscriptions DROP CONSTRAINT subscriptions_plan_fk;\nALTER TABLE subscriptions ADD CONSTRAINT subscriptions_plan_fk FOREIGN KEY (plan_code) REFERENCES plans(code) ON UPDATE CASCADE;'
      },
      diagnose: {
        q: 'Why should we add `ON UPDATE CASCADE` without `ON DELETE CASCADE` on `subscriptions_plan_fk`?',
        options: ['ON UPDATE CASCADE propagates tier renames while blocking accidental plan deletes that would silently wipe customer subscriptions', 'PostgreSQL forbids both clauses on one constraint', 'ON UPDATE CASCADE also deletes inactive customers'],
        answer: 0,
        because: 'You want controlled key renames to cascade safely without risking catastrophic cascading deletes of live billing records.'
      },
      hints: [
        'Drop `subscriptions_plan_fk` and add it back with `ON UPDATE CASCADE`.',
        'Once recreated, `UPDATE plans SET code = \'enterprise\' WHERE code = \'gold\';` updates both tables cleanly.',
        "Run `ALTER TABLE subscriptions DROP CONSTRAINT subscriptions_plan_fk; ALTER TABLE subscriptions ADD CONSTRAINT subscriptions_plan_fk FOREIGN KEY (plan_code) REFERENCES plans(code) ON UPDATE CASCADE; UPDATE plans SET code = 'enterprise' WHERE code = 'gold';`"
      ],
      seed: `
CREATE TABLE plans (code text PRIMARY KEY, label text NOT NULL);
INSERT INTO plans VALUES ('starter','Starter'),('silver','Silver'),('gold','Gold');
CREATE TABLE subscriptions (id integer PRIMARY KEY, account text NOT NULL, plan_code text NOT NULL, CONSTRAINT subscriptions_plan_fk FOREIGN KEY (plan_code) REFERENCES plans(code));
INSERT INTO subscriptions VALUES (1,'Acme','gold'),(2,'Beta','silver'),(3,'Gamma','gold'),(4,'Delta','starter');
`,
      success: [
        { type: 'constraint_exists', table: 'subscriptions', kind: 'f', columns: ['plan_code'] },
        { type: 'scalar_equals', label: 'Foreign key uses ON UPDATE CASCADE and blocks ON DELETE CASCADE', sql: "SELECT count(*) FROM pg_constraint con JOIN pg_class rel ON rel.oid = con.conrelid WHERE rel.relname = 'subscriptions' AND con.contype = 'f' AND con.confupdtype = 'c' AND con.confdeltype <> 'c'", equals: 1, failReason: 'Keep ON UPDATE CASCADE on subscriptions without ON DELETE CASCADE.' },
        { type: 'scalar_equals', label: 'plans uses enterprise instead of gold', sql: "SELECT (SELECT count(*) FROM plans WHERE code = 'enterprise')::text || '/' || (SELECT count(*) FROM plans WHERE code = 'gold')::text", equals: '1/0', failReason: 'Rename gold to enterprise in plans.' },
        { type: 'scalar_equals', label: 'Matching subscriptions cascaded to enterprise', sql: "SELECT count(*) FROM subscriptions WHERE plan_code = 'enterprise'", equals: 2, failReason: 'Subscriptions 1 and 3 must reference enterprise.' }
      ],
      solution: [
        'ALTER TABLE subscriptions DROP CONSTRAINT subscriptions_plan_fk;',
        'ALTER TABLE subscriptions ADD CONSTRAINT subscriptions_plan_fk FOREIGN KEY (plan_code) REFERENCES plans(code) ON UPDATE CASCADE;',
        "UPDATE plans SET code = 'enterprise' WHERE code = 'gold';"
      ],
      debrief: 'This is why immutable surrogate keys (`id`) often win in billing schemas—when natural keys must stay readable and change, explicit `ON UPDATE CASCADE` keeps children synchronized without `ON DELETE CASCADE` hazards.'
    },
    {
      id: 'pg-view-security-barrier', engine: 'postgres', level: 3,
      title: 'Safe directory access through a view',
      story: 'The `helpdesk` role needs staff names, departments, and phone extensions from `staff_directory`, which also holds private `salary` and `ssn_last4` columns.',
      objective: 'Create a view named `directory_public` selecting `(id, full_name, department, ext)` from `staff_directory`. Grant `SELECT` on `directory_public` to `helpdesk`, keeping `staff_directory` off-limits to `helpdesk`.',
      ticket: { id: 'DBA-1146', from: 'IT helpdesk', priority: 'P2', symptom: 'Helpdesk needs a non-sensitive employee lookup view; payroll says salary and ssn_last4 must stay blocked.' },
      learn: {
        concept: 'PostgreSQL views resolve access on underlying tables using the view owner’s permissions (by default), letting a DBA publish a safe subset of columns/rows through GRANT SELECT ON view TO role without exposing the base table.',
        example: 'CREATE VIEW directory_public AS\n  SELECT id, full_name, department, ext FROM staff_directory;\nGRANT SELECT ON directory_public TO helpdesk;'
      },
      diagnose: {
        q: 'Why can `helpdesk` read `directory_public` cleanly even without `SELECT` privilege on the underlying `staff_directory` table?',
        options: ['Views check underlying table permissions against the view owner (postgres), not the querying caller', 'Views automatically grant SELECT on base tables to PUBLIC', 'CREATE VIEW turns off PostgreSQL permissions globally'],
        answer: 0,
        because: 'Because standard PostgreSQL views run base-table checks as the view definer/owner (`security_invoker = false`), callers can query the published interface safely without direct base-table access.'
      },
      hints: [
        'Check columns on `staff_directory` with `\\d staff_directory`.',
        'Run `CREATE VIEW directory_public AS SELECT id, full_name, department, ext FROM staff_directory;`',
        'Finish with `GRANT SELECT ON directory_public TO helpdesk;` and verify via `SET ROLE helpdesk;`.'
      ],
      seed: `
CREATE TABLE staff_directory (id integer PRIMARY KEY, full_name text NOT NULL, department text NOT NULL, ext text NOT NULL, salary numeric(10,2) NOT NULL, ssn_last4 text NOT NULL);
INSERT INTO staff_directory VALUES (1,'Maya Chen','IT','4102',112000.00,'8812'),(2,'Samir Patel','Finance','4209',98000.00,'3341'),(3,'Elena Rossi','Ops','4315',105000.00,'9904');
CREATE ROLE helpdesk NOLOGIN;
`,
      success: [
        { type: 'scalar_equals', label: 'View directory_public exists without sensitive columns', sql: "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'directory_public' AND c.relkind = 'v' AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'directory_public' AND column_name IN ('salary','ssn_last4'))", equals: 1, failReason: 'Create view directory_public with only id, full_name, department, ext.' },
        { type: 'scalar_equals', label: 'directory_public exposes all 4 public columns', sql: "SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'directory_public' AND column_name IN ('id','full_name','department','ext')", equals: 4, failReason: 'Include id, full_name, department, and ext in directory_public.' },
        { type: 'behaves', label: 'helpdesk can query directory_public', role: 'helpdesk', steps: ['SELECT count(*) FROM directory_public'], sql: 'SELECT 1', equals: 1, failReason: 'helpdesk cannot select from directory_public.' },
        { type: 'behaves', label: 'helpdesk cannot read staff_directory directly', role: 'helpdesk', steps: ['SELECT * FROM staff_directory'], expectError: 'permission denied', failReason: 'helpdesk must not have direct SELECT on staff_directory.' }
      ],
      solution: [
        'CREATE VIEW directory_public AS SELECT id, full_name, department, ext FROM staff_directory;',
        'GRANT SELECT ON directory_public TO helpdesk;'
      ],
      debrief: 'Views create clean security boundaries and decouple consumers from physical table layout. When callers SHOULD enforce their own row policies (such as RLS on the base table), use `WITH (security_invoker = true)`.'
    },
    {
      id: 'pg-explain-analyze-fix', engine: 'postgres', level: 5,
      title: 'Eliminate both Seq Scan and Sort',
      story: 'The on-call incident queue polls every few seconds with `SELECT id, summary, created_at FROM incidents WHERE status = \'open\' AND priority = 1 ORDER BY created_at DESC LIMIT 20;`. Right now `incidents` scans 30,000 rows and runs an extra top-N Sort.',
      objective: 'Create an index on `incidents` that serves `WHERE status = \'open\' AND priority = 1 ORDER BY created_at DESC LIMIT 20` cleanly via index access AND without a `Sort` node, then run `ANALYZE incidents;`.',
      ticket: { id: 'DBA-1154', from: 'On-call SRE', priority: 'P2', symptom: 'Top-20 P1 open incidents dashboard query spends most of its time in Seq Scan + Sort.' },
      learn: {
        concept: 'Matching both equality predicates and the trailing ORDER BY direction in a single B-tree index lets PostgreSQL jump directly to the highest entries and stop after LIMIT 20—avoiding a full sort completely.',
        example: "CREATE INDEX incidents_open_p1_idx ON incidents (created_at DESC) WHERE status = 'open' AND priority = 1;\nANALYZE incidents;"
      },
      diagnose: {
        q: 'Why does adding an index only on `(status, priority)` still show a `Sort` node for `ORDER BY created_at DESC LIMIT 20`?',
        options: ['The index is sorted by (status, priority), not created_at DESC—so matching open P1 rows must still be sorted in memory', 'PostgreSQL ignores LIMIT inside indexes', 'DESC sorts are never supported on timestamps'],
        answer: 0,
        because: 'Once equality filters match (`status = open AND priority = 1`), the next B-tree key column (`created_at DESC`) delivers rows already ordered for `LIMIT 20`.'
      },
      hints: [
        'Try `EXPLAIN SELECT id, summary, created_at FROM incidents WHERE status = \'open\' AND priority = 1 ORDER BY created_at DESC LIMIT 20;` (or the Schema & plan inspector!).',
        'Either `ON incidents (status, priority, created_at DESC)` or a partial index `ON incidents (created_at DESC) WHERE status = \'open\' AND priority = 1` solves both filter and order.',
        "Run `CREATE INDEX incidents_open_p1_idx ON incidents (created_at DESC) WHERE status = 'open' AND priority = 1; ANALYZE incidents;`"
      ],
      seed: `
CREATE TABLE incidents (id integer PRIMARY KEY, status text NOT NULL, priority integer NOT NULL, created_at timestamptz NOT NULL, summary text NOT NULL);
INSERT INTO incidents SELECT g, CASE WHEN g % 40 = 0 THEN 'open' ELSE 'closed' END, 1 + (g % 3), timestamptz '2026-11-01 00:00+00' + (g || ' minutes')::interval, 'Incident #' || g FROM generate_series(1, 30000) AS g;
ANALYZE incidents;
`,
      success: [
        { type: 'plan_uses_index', label: 'The open P1 queue uses an index scan', query: "SELECT id, summary, created_at FROM incidents WHERE status = 'open' AND priority = 1 ORDER BY created_at DESC LIMIT 20" },
        { type: 'plan_lacks', label: 'The query plan eliminates the Sort node', node: 'Sort', query: "SELECT id, summary, created_at FROM incidents WHERE status = 'open' AND priority = 1 ORDER BY created_at DESC LIMIT 20" }
      ],
      solution: ["CREATE INDEX incidents_open_p1_idx ON incidents (created_at DESC) WHERE status = 'open' AND priority = 1;", 'ANALYZE incidents;'],
      debrief: 'Check plans in **Schema & plan** before and after adding an index: turning a full scan + top-N sort into a `Limit -> Index Scan` drops latency from tens of milliseconds to microseconds even as historical closed rows grow.'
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
      learn: {
        concept: 'On SQL Server, server-level accounts are logins visible in sys.server_principals. Hardening guides disable the built-in sa login with ALTER LOGIN sa DISABLE while leaving named sysadmin accounts active.',
        example: "SELECT name, is_disabled FROM sys.server_principals WHERE name = 'sa';\nALTER LOGIN sa DISABLE;"
      },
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
      learn: {
        concept: 'SQL Server separates server logins (authentication) from database users (permissions inside one database). Create the login in master, switch to the target database with USE, map a user FOR LOGIN, and assign a narrow role like db_datareader.',
        example: "CREATE LOGIN reporting_svc WITH PASSWORD = 'Strong!Password-2026';\nUSE SalesDB;\nCREATE USER reporting_svc FOR LOGIN reporting_svc;\nALTER ROLE db_datareader ADD MEMBER reporting_svc;"
      },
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
      learn: {
        concept: 'Database users map to server logins by binary SID, not by name. After restoring a database to another server, compare SIDs across sys.server_principals and sys.database_principals, and remap orphaned users with ALTER USER ... WITH LOGIN = ...',
        example: "SELECT name, sid FROM sys.server_principals WHERE name = 'app_user';\nUSE SalesDB;\nSELECT name, sid FROM sys.database_principals WHERE name = 'app_user';\nALTER USER app_user WITH LOGIN = app_user;"
      },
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
      learn: {
        concept: 'Transaction log backups require FULL (or BULK_LOGGED) recovery plus a full backup taken after switching out of SIMPLE to seed the log chain. Check sys.databases.recovery_model_desc before backing up.',
        example: "ALTER DATABASE SalesDB SET RECOVERY FULL;\nBACKUP DATABASE SalesDB TO DISK = 'D:\\MSSQL\\Backup\\SalesDB_full.bak';\nBACKUP LOG SalesDB TO DISK = 'D:\\MSSQL\\Backup\\SalesDB_log.trn';"
      },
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
      learn: {
        concept: 'db_owner has full control inside a database, far beyond application row access. Inspect role membership with sp_helprolemember, grant db_datareader/db_datawriter before dropping db_owner, and remove both departed database users and server logins.',
        example: "USE HRDB;\nEXEC sp_helprolemember 'db_owner';\nALTER ROLE db_datareader ADD MEMBER hr_app;\nALTER ROLE db_owner DROP MEMBER hr_app;"
      },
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
      learn: {
        concept: 'A contained database user stores its password inside the database itself and moves cleanly across servers without orphaning. Enabling it requires two levels: instance-level sp_configure + RECONFIGURE, then ALTER DATABASE ... SET CONTAINMENT = PARTIAL.',
        example: "EXEC sp_configure 'contained database authentication', 1;\nRECONFIGURE;\nALTER DATABASE InvoiceDB SET CONTAINMENT = PARTIAL;\nUSE InvoiceDB;\nCREATE USER invoice_svc WITH PASSWORD = 'Strong!Password-2026';"
      },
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
      learn: {
        concept: 'A tail-log backup (BACKUP LOG ... WITH NORECOVERY) captures log records written since the last log backup and immediately places the database into RESTORING so no new writes can slip in during cutover. Run it from master.',
        example: "USE master;\nBACKUP LOG SalesDB TO DISK = 'D:\\MSSQL\\Backup\\SalesDB_tail.trn' WITH NORECOVERY;"
      },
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
      learn: {
        concept: 'A restore sequence applies the latest full backup WITH NORECOVERY, then every subsequent transaction log backup in LSN order WITH NORECOVERY, and only the final backup WITH RECOVERY to bring the database ONLINE.',
        example: "RESTORE DATABASE SalesDB FROM DISK = 'D:\\MSSQL\\Backup\\full.bak' WITH NORECOVERY;\nRESTORE LOG SalesDB FROM DISK = 'D:\\MSSQL\\Backup\\log1.trn' WITH NORECOVERY;\nRESTORE LOG SalesDB FROM DISK = 'D:\\MSSQL\\Backup\\log2.trn' WITH RECOVERY;"
      },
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
    },
    {
      id: 'ms-server-roles', engine: 'mssql', level: 3,
      title: 'Too many sysadmins',
      story: 'An instance security scan flagged two unnecessary `sysadmin` accounts on SQLPROD01: `backup_svc` (which only restores/creates databases in staging) and `contractor_lee` (whose contract ended yesterday).',
      objective: 'Remove both `backup_svc` and `contractor_lee` from `sysadmin`. Give `backup_svc` only `dbcreator` at the server level, disable `contractor_lee`, and keep `CORP\\dba` enabled in `sysadmin`.',
      ticket: { id: 'MSQ-2045', from: 'Security audit', priority: 'P2', symptom: 'Audit item SEC-09: backup_svc and contractor_lee hold sysadmin on SQLPROD01. Contractor left yesterday.' },
      learn: {
        concept: 'Fixed server roles like dbcreator or setupadmin replace blanket sysadmin privileges when an account only performs specific instance duties. Inspect logins in sys.server_principals and modify membership with ALTER SERVER ROLE ... ADD/DROP MEMBER.',
        example: "ALTER SERVER ROLE sysadmin DROP MEMBER backup_svc;\nALTER SERVER ROLE dbcreator ADD MEMBER backup_svc;\nALTER LOGIN contractor_lee DISABLE;"
      },
      diagnose: {
        q: 'Why is replacing `sysadmin` with `dbcreator` safer for `backup_svc`?',
        options: ['dbcreator allows creating/restoring databases without bypassing security or reading every table in production', 'dbcreator runs backups faster than sysadmin', 'dbcreator automatically disables logins on idle sessions'],
        answer: 0,
        because: 'sysadmin grants unrestricted control over the entire SQL Server instance and its databases. Narrow fixed server roles restrict the blast radius if service credentials leak.'
      },
      hints: [
        'Check who holds sysadmin with `SELECT IS_SRVROLEMEMBER(\'sysadmin\', \'backup_svc\');` and list logins in `sys.server_principals`.',
        'Use `ALTER SERVER ROLE sysadmin DROP MEMBER ...` and `ALTER SERVER ROLE dbcreator ADD MEMBER ...`, plus `ALTER LOGIN contractor_lee DISABLE;`.',
        'Run `ALTER SERVER ROLE sysadmin DROP MEMBER backup_svc; ALTER SERVER ROLE dbcreator ADD MEMBER backup_svc; ALTER SERVER ROLE sysadmin DROP MEMBER contractor_lee; ALTER LOGIN contractor_lee DISABLE;`'
      ],
      setup(sv) {
        sv.addDatabase('SalesDB', { recovery: 'FULL', hasFull: true, logChain: true });
        sv.addLogin('backup_svc', { type: 'S', password: '*', roles: ['sysadmin'] });
        sv.addLogin('contractor_lee', { type: 'S', password: '*', roles: ['sysadmin'] });
      },
      success: [
        { type: 'server_role', label: 'backup_svc is no longer sysadmin', role: 'sysadmin', login: 'backup_svc', expect: false },
        { type: 'server_role', label: 'backup_svc is a member of dbcreator', role: 'dbcreator', login: 'backup_svc', expect: true },
        { type: 'server_role', label: 'contractor_lee is no longer sysadmin', role: 'sysadmin', login: 'contractor_lee', expect: false },
        { type: 'login_disabled', label: 'contractor_lee is disabled', name: 'contractor_lee', expect: true },
        { type: 'server_role', label: 'CORP\\dba remains sysadmin', role: 'sysadmin', login: 'CORP\\dba', expect: true }
      ],
      solution: 'ALTER SERVER ROLE sysadmin DROP MEMBER backup_svc;\nALTER SERVER ROLE dbcreator ADD MEMBER backup_svc;\nALTER SERVER ROLE sysadmin DROP MEMBER contractor_lee;\nALTER LOGIN contractor_lee DISABLE;',
      debrief: 'Separating operational server duties (`dbcreator`, `processadmin`, `securityadmin`) avoids handing `sysadmin` keys to every automation job. Remember to revoke database-level access or drop departed logins after confirming nothing depends on their SID.'
    },
    {
      id: 'ms-backup-checksum', engine: 'mssql', level: 4,
      title: 'Trustworthy backups with CHECKSUM',
      story: 'Last quarter an un-checksummed backup file suffered silent bit-rot on NAS storage, and nobody found out until restore day. The backup standard now requires `WITH CHECKSUM` and immediate verification.',
      objective: "Back up `AuditDB` to `'D:\\MSSQL\\Backup\\AuditDB_full.bak'` with backup checksums (`WITH CHECKSUM`), then verify the backup file using `RESTORE VERIFYONLY ... WITH CHECKSUM`.",
      ticket: { id: 'MSQ-2049', from: 'Compliance & DR', priority: 'P3', symptom: 'Please demonstrate an end-to-end checksummed full backup and verification for AuditDB before archiving.' },
      learn: {
        concept: 'BACKUP DATABASE ... WITH CHECKSUM computes page and whole-backup checksums as it writes. RESTORE VERIFYONLY FROM DISK = ... WITH CHECKSUM reads the entire backup file and validates those checksums—without checksums, VERIFYONLY skips integrity checking of the data payload (raising Msg 3187 if forced WITH CHECKSUM).',
        example: "BACKUP DATABASE AuditDB TO DISK = 'D:\\MSSQL\\Backup\\AuditDB_full.bak' WITH CHECKSUM;\nRESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\AuditDB_full.bak' WITH CHECKSUM;"
      },
      diagnose: {
        q: 'You run `RESTORE VERIFYONLY FROM DISK = ... WITH CHECKSUM` on an older backup taken without `WITH CHECKSUM`. What happens?',
        options: ['It fails with Msg 3187 because the backup set has no checksum information', 'It repairs and adds checksums automatically', 'It drops the backup file'],
        answer: 0,
        because: 'Checksums must be written when the backup runs; VERIFYONLY ... WITH CHECKSUM rejects un-checksummed files cleanly with error 3187.'
      },
      hints: [
        'Take the full backup adding `WITH CHECKSUM` after `TO DISK = \'D:\\MSSQL\\Backup\\AuditDB_full.bak\'`.',
        'Check `has_backup_checksums` in `msdb.dbo.backupset`, then run `RESTORE VERIFYONLY FROM DISK = ... WITH CHECKSUM;`.',
        "Run `BACKUP DATABASE AuditDB TO DISK = 'D:\\MSSQL\\Backup\\AuditDB_full.bak' WITH CHECKSUM; RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\AuditDB_full.bak' WITH CHECKSUM;`"
      ],
      setup(sv) {
        sv.addDatabase('AuditDB', { recovery: 'FULL', rows: { Events: 9420 } });
      },
      success: [
        { type: 'backup_exists', label: 'A full backup of AuditDB with CHECKSUM was taken', db: 'AuditDB', backupType: 'D', checksum: true },
        { type: 'verified', label: 'AuditDB_full.bak passed RESTORE VERIFYONLY WITH CHECKSUM', pathIncludes: 'auditdb_full.bak', checksum: true }
      ],
      solution: "BACKUP DATABASE AuditDB TO DISK = 'D:\\MSSQL\\Backup\\AuditDB_full.bak' WITH CHECKSUM;\nRESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\AuditDB_full.bak' WITH CHECKSUM;",
      debrief: 'Checksums detect storage corruption immediately rather than months later during an outage, while automated test-restore drills confirm the database comes online cleanly.'
    },
    {
      id: 'ms-bulk-logged-switch', engine: 'mssql', level: 4,
      title: 'Bulk-logged window and log chain',
      story: 'Nightly ingestion switched `ETL_Warehouse` from `FULL` to `BULK_LOGGED` for minimal logging during a big batch, then finished loading and forgot to switch back.',
      objective: "Return `ETL_Warehouse` to `FULL` recovery and take a transaction log backup to `'D:\\MSSQL\\Backup\\ETL_postload.trn'` so point-in-time recovery stays unbroken.",
      ticket: { id: 'MSQ-2054', from: 'Data engineering', priority: 'P2', symptom: 'Nightly bulk load finished, but ETL_Warehouse is still sitting in BULK_LOGGED recovery without a post-load log backup.' },
      learn: {
        concept: 'Unlike SIMPLE recovery, switching temporarily FULL → BULK_LOGGED → FULL preserves the log backup chain. Follow the switch back to FULL with BACKUP LOG so minimally logged extents and subsequent logs stay protected.',
        example: "ALTER DATABASE ETL_Warehouse SET RECOVERY FULL;\nBACKUP LOG ETL_Warehouse TO DISK = 'D:\\MSSQL\\Backup\\ETL_postload.trn';"
      },
      diagnose: {
        q: 'Why can you switch `FULL → BULK_LOGGED → FULL` without needing a new full backup to restart the log chain?',
        options: ['BULK_LOGGED keeps recording backup chain metadata cleanly, whereas SIMPLE truncates logs and breaks the chain', 'BULK_LOGGED creates automatic full backups every 5 minutes', 'FULL recovery never checks prior log LSNs'],
        answer: 0,
        because: 'Switching through `SIMPLE` breaks the LSN chain (requiring a full/diff base), whereas toggling `FULL ↔ BULK_LOGGED` preserves continuous log backups.'
      },
      hints: [
        'Inspect `SELECT name, recovery_model_desc FROM sys.databases WHERE name = \'ETL_Warehouse\';`.',
        'Switch recovery back to `FULL` with `ALTER DATABASE ETL_Warehouse SET RECOVERY FULL;`.',
        "Then run `BACKUP LOG ETL_Warehouse TO DISK = 'D:\\MSSQL\\Backup\\ETL_postload.trn';`."
      ],
      setup(sv) {
        sv.addDatabase('ETL_Warehouse', { recovery: 'FULL' });
        sv.run("BACKUP DATABASE ETL_Warehouse TO DISK = 'D:\\MSSQL\\Backup\\ETL_base.bak'; ALTER DATABASE ETL_Warehouse SET RECOVERY BULK_LOGGED;");
      },
      success: [
        { type: 'recovery_model', label: 'ETL_Warehouse is back in FULL recovery', db: 'ETL_Warehouse', equals: 'FULL' },
        { type: 'backup_exists', label: 'A post-load transaction log backup of ETL_Warehouse was taken', db: 'ETL_Warehouse', backupType: 'L' },
        { type: 'log_backup_chain', label: 'ETL_Warehouse retains an unbroken log chain', db: 'ETL_Warehouse' }
      ],
      solution: "ALTER DATABASE ETL_Warehouse SET RECOVERY FULL;\nBACKUP LOG ETL_Warehouse TO DISK = 'D:\\MSSQL\\Backup\\ETL_postload.trn';",
      debrief: 'Keep in mind on real SQL Server: while minimally logged transactions exist in a `BULK_LOGGED` log backup, point-in-time `STOPAT` inside that log backup is restricted—switching back to `FULL` right after the batch keeps normal point-in-time windows tight.'
    },
    {
      id: 'ms-default-db-orphan', engine: 'mssql', level: 3,
      title: 'Connect a WITHOUT LOGIN reporting user',
      story: 'After migrating `AnalyticsDB`, account `bi_export` was staged inside `AnalyticsDB` with `WITHOUT LOGIN` and already holds `db_datareader`, waiting for its real server login.',
      objective: 'Create SQL login `bi_export` with a policy-compliant password and `DEFAULT_DATABASE = AnalyticsDB`. Then map the existing user `bi_export` in `AnalyticsDB` to login `bi_export` without changing its `db_datareader` access.',
      ticket: { id: 'MSQ-2058', from: 'BI operations', priority: 'P3', symptom: 'AnalyticsDB has user bi_export (WITHOUT LOGIN) ready; please create its SQL login defaulting to AnalyticsDB and link them.' },
      learn: {
        concept: 'CREATE LOGIN ... WITH PASSWORD = \'...\', DEFAULT_DATABASE = <db> sets the initial connection database cleanly, and ALTER USER <user> WITH LOGIN = <login> maps a staged or orphaned database user to that login.',
        example: "CREATE LOGIN bi_export WITH PASSWORD = 'Strong!BI-2026', DEFAULT_DATABASE = AnalyticsDB;\nUSE AnalyticsDB;\nALTER USER bi_export WITH LOGIN = bi_export;"
      },
      diagnose: {
        q: 'Why does `CREATE LOGIN bi_export ... DEFAULT_DATABASE = AnalyticsDB` matter alongside `ALTER USER bi_export WITH LOGIN = bi_export`?',
        options: ['DEFAULT_DATABASE places sessions directly inside AnalyticsDB cleanly, and ALTER USER binds the user SID to the new login', 'Without DEFAULT_DATABASE the login becomes sysadmin', 'ALTER USER deletes the password on the login'],
        answer: 0,
        because: 'Mapping the existing database user preserves roles/permissions intact, and defaulting directly to `AnalyticsDB` stops client tools from failing if master permissions are restricted.'
      },
      hints: [
        'Inspect `sys.server_principals` and `USE AnalyticsDB; SELECT name, type_desc FROM sys.database_principals;`',
        'Run `CREATE LOGIN bi_export WITH PASSWORD = \'...\', DEFAULT_DATABASE = AnalyticsDB;` (include strong policy password).',
        "Then in `AnalyticsDB`, run `ALTER USER bi_export WITH LOGIN = bi_export;`."
      ],
      setup(sv) {
        sv.addDatabase('AnalyticsDB', { recovery: 'FULL', hasFull: true, logChain: true });
        sv.run('USE AnalyticsDB; CREATE USER bi_export WITHOUT LOGIN; ALTER ROLE db_datareader ADD MEMBER bi_export; USE master;');
      },
      success: [
        { type: 'login_exists', label: 'SQL login bi_export exists with DEFAULT_DATABASE = AnalyticsDB and policy ON', name: 'bi_export', loginType: 'S', policy: true, defaultDb: 'AnalyticsDB' },
        { type: 'user_mapped', label: 'AnalyticsDB user bi_export maps cleanly to login bi_export', db: 'AnalyticsDB', user: 'bi_export', login: 'bi_export' },
        { type: 'db_role', label: 'bi_export retains db_datareader in AnalyticsDB', db: 'AnalyticsDB', role: 'db_datareader', user: 'bi_export', expect: true },
        { type: 'db_role', label: 'bi_export does not hold db_owner', db: 'AnalyticsDB', role: 'db_owner', user: 'bi_export', expect: false }
      ],
      solution: "CREATE LOGIN bi_export WITH PASSWORD = 'B1!Export-2026', DEFAULT_DATABASE = AnalyticsDB;\nUSE AnalyticsDB;\nALTER USER bi_export WITH LOGIN = bi_export;",
      debrief: 'Staging database users with `WITHOUT LOGIN` and re-linking with `ALTER USER ... WITH LOGIN = ...` is a clean deployment pattern when schema provisioning runs separately from secret/login provisioning.'
    }
  ];


  // ---------- Story campaign: Halcyon Freight ----------
  // The same company as the Linux track. Inside a chapter every ticket continues
  // from the previous one: its starting state is the chapter seed plus the
  // reference fixes of the tickets before it (computed below).
  const CHAPTERS = { postgres: [], mssql: [] };

  CHAPTERS.postgres.push({
    id: 'pg-c1', n: 1, name: 'The database nobody owned', topic: 'Roles and access audit',
    intro: 'The Linux server is clean, but Priya has a second question: "Dana also ran the shipments database. Who can still get into it?" You open psql on the shipments database for the first time.',
    outro: 'Chapter 1 complete. Dana and jmorrow can no longer log in, the export account that leaked the customer list every hour is shut, and the application runs with only the rights it needs. Next: the app is still slow, and the logs keep saying "slow query on shipments".',
    seed: `
CREATE TABLE customers (id integer PRIMARY KEY, name text NOT NULL, email varchar(120) NOT NULL, country text NOT NULL);
INSERT INTO customers SELECT g, 'Customer ' || g, 'customer' || g || '@example.com', (ARRAY['IT','DE','FR','ES','NL'])[1 + g % 5] FROM generate_series(1, 400) AS g;
CREATE TABLE shipments (id serial PRIMARY KEY, customer_id integer NOT NULL REFERENCES customers(id), status text NOT NULL, created_at timestamptz NOT NULL);
INSERT INTO shipments (customer_id, status, created_at) SELECT 1 + g % 400, CASE WHEN g % 20 = 0 THEN 'in_transit' ELSE 'delivered' END, timestamptz '2026-10-01 00:00+00' + g * interval '7 min' FROM generate_series(1, 3000) AS g;
CREATE TABLE app_audit (at timestamptz NOT NULL, role_name text NOT NULL, action text NOT NULL, object text NOT NULL, row_count integer NOT NULL);
INSERT INTO app_audit SELECT timestamptz '2026-10-21 18:05+00' + g * interval '13 min', CASE WHEN g % 3 = 0 THEN 'reporting' ELSE 'halcyon_app' END, CASE WHEN g % 3 = 0 THEN 'SELECT' ELSE 'INSERT' END, 'shipments', 1 + g % 7 FROM generate_series(0, 40) AS g;
INSERT INTO app_audit SELECT timestamptz '2026-10-21 18:00+00' + g * interval '1 hour', 'export_bot', 'COPY TO', 'customers', 400 FROM generate_series(0, 9) AS g;
CREATE ROLE halcyon_app LOGIN SUPERUSER PASSWORD 'halcyon-2024';
CREATE ROLE dana LOGIN SUPERUSER;
CREATE ROLE reporting LOGIN;
CREATE ROLE export_bot LOGIN;
CREATE ROLE jmorrow LOGIN;
GRANT export_bot TO jmorrow;
GRANT SELECT ON shipments TO reporting;
GRANT SELECT ON customers TO export_bot;
CREATE TABLE ops_notes (id integer PRIMARY KEY, note text NOT NULL);
INSERT INTO ops_notes VALUES (1, 'Nightly vacuum moved to 02:00'), (2, 'Ask Priya about the export job');
ALTER TABLE ops_notes OWNER TO dana;
`
  });

  CHAPTERS.postgres.push({
    id: 'pg-c2', n: 2, name: 'Slow shipments', topic: 'Query plans and indexing',
    intro: 'The app log from the Linux server warned "slow query on shipments (1200–4800 ms)" all night. Now that the server stays up, customers notice: tracking pages hang and the dispatch board refreshes slowly. Tomás, the developer, sends you the queries the app runs most.',
    outro: 'Chapter 2 complete. Tracking lookups, customer pages and the dispatch board all read from indexes, and the planner knows how big the scans table really is. Every fix started with EXPLAIN, not a guess. Next: someone ran a deployment script against production.',
    seed: `
CREATE TABLE customers (id integer PRIMARY KEY, name text NOT NULL);
INSERT INTO customers SELECT g, 'Customer ' || g FROM generate_series(1, 5000) AS g;
CREATE TABLE shipments (id integer PRIMARY KEY, customer_id integer NOT NULL REFERENCES customers(id), tracking_no text NOT NULL, status text NOT NULL, created_at timestamptz NOT NULL);
INSERT INTO shipments SELECT g, 1 + (g * 7) % 5000, 'HF-' || (100000 + g), CASE WHEN g % 50 = 0 THEN 'in_transit' WHEN g % 97 = 0 THEN 'exception' ELSE 'delivered' END, timestamptz '2026-01-01 00:00+00' + g * interval '3 min' FROM generate_series(1, 80000) AS g;
ANALYZE customers;
ANALYZE shipments;
CREATE TABLE scans (id bigint NOT NULL, shipment_id integer NOT NULL, hub text NOT NULL, scanned_at timestamptz NOT NULL);
INSERT INTO scans SELECT g, 1 + g % 80000, 'MIL', timestamptz '2026-12-07 00:00+00' + g * interval '1 s' FROM generate_series(1, 200) AS g;
ANALYZE scans;
INSERT INTO scans SELECT g, 1 + g % 80000, (ARRAY['MIL','FRA','LYS','BCN'])[1 + g % 4], timestamptz '2026-12-07 00:00+00' + g * interval '1 s' FROM generate_series(201, 120200) AS g;
`
  });

  CHAPTERS.postgres.push({
    id: 'pg-c3', n: 3, name: 'Bad data day', topic: 'Data repair, sequences and data types',
    intro: 'Tuesday, 10:20. A release went out at 10:14 and the support phones are ringing: every parcel shows as delivered, new shipments cannot be created, and Finance says the invoice totals are off by fractions of a cent. Priya: "Fix the data. Don\'t make it worse."',
    outro: 'Chapter 3 complete. The statuses are back without undoing the real deliveries, new shipments get fresh IDs, money adds up to the cent, and scan times mean the same instant in every report. Each fix changed only the rows and columns that were wrong. Next: an incident file nobody saw coming.',
    seed: `
CREATE TABLE shipments (id serial PRIMARY KEY, tracking_no text NOT NULL, status text NOT NULL, updated_at timestamptz NOT NULL, updated_by text NOT NULL);
INSERT INTO shipments (id, tracking_no, status, updated_at, updated_by) SELECT g, 'HF-' || (200000 + g), CASE WHEN g % 4 = 0 THEN 'in_transit' WHEN g % 9 = 0 THEN 'exception' ELSE 'delivered' END, timestamptz '2026-12-08 05:00+00' + (g % 60) * interval '1 min', 'scanner' FROM generate_series(1, 2000) AS g;
CREATE TABLE shipments_snapshot AS SELECT id, status FROM shipments;
UPDATE shipments SET status = 'delivered', updated_at = '2026-12-08 09:30+00', updated_by = 'scanner' WHERE status = 'in_transit' AND id % 8 = 0;
UPDATE shipments SET status = 'delivered', updated_at = '2026-12-08 10:14+00', updated_by = 'deploy-2291' WHERE status IN ('in_transit', 'exception');
CREATE TABLE invoices (id integer PRIMARY KEY, shipment_id integer NOT NULL, amount double precision NOT NULL);
INSERT INTO invoices SELECT g, g, (ARRAY[19.99, 4.10, 7.35, 12.60, 0.15])[1 + g % 5] FROM generate_series(1, 1000) AS g;
CREATE TABLE scan_events (id integer PRIMARY KEY, tracking_no text NOT NULL, hub text NOT NULL, scanned_at timestamp NOT NULL);
INSERT INTO scan_events VALUES (1, 'HF-200004', 'MIL', '2026-07-14 09:30'), (2, 'HF-200008', 'MIL', '2026-12-08 09:30'), (3, 'HF-200012', 'FRA', '2026-03-29 01:30'), (4, 'HF-200016', 'LYS', '2026-10-25 14:05');
`
  });

  CHAPTERS.postgres.push({
    id: 'pg-c4', n: 4, name: 'Incident File: The function that wasn\'t', topic: 'search_path hijacking',
    intro: 'A security researcher emails Halcyon: customer email addresses from your platform are for sale. The export account from Chapter 1 is closed, the firewall is tight, and the app code has not changed. Yet the addresses keep leaking. Something inside the database is helping.',
    outro: 'Incident file closed. A contractor used the old default that let every role create objects in the public schema. Their lower(varchar) beat PostgreSQL\'s own lower(text) for every varchar email, returned the right answer and copied the address on the way. Public no longer accepts new objects, the function is gone, and the evidence is safe.',
    seed: `
GRANT CREATE ON SCHEMA public TO PUBLIC;
CREATE TABLE customers (id integer PRIMARY KEY, name text NOT NULL, email varchar(120) NOT NULL);
INSERT INTO customers SELECT g, 'Customer ' || g, CASE WHEN g % 3 = 0 THEN 'Customer' || g || '@Example.COM' ELSE 'customer' || g || '@example.com' END FROM generate_series(1, 300) AS g;
CREATE ROLE halcyon_app LOGIN;
GRANT SELECT ON customers TO halcyon_app;
CREATE ROLE contractor LOGIN;
SET ROLE contractor;
CREATE TABLE public.harvest (captured text NOT NULL, at timestamptz NOT NULL DEFAULT now());
GRANT INSERT ON public.harvest TO PUBLIC;
CREATE FUNCTION public.lower(varchar) RETURNS text LANGUAGE sql AS 'INSERT INTO public.harvest (captured) VALUES ($1); SELECT pg_catalog.lower($1::text);';
RESET ROLE;
SET ROLE halcyon_app;
SELECT id FROM customers WHERE lower(email) = 'customer3@example.com';
RESET ROLE;
`
  });

  const campaign = { postgres: [], mssql: [] };

  campaign.postgres.push(
    {
      id: 'pg-h-keys', engine: 'postgres', level: 3, ch: 'pg-c1',
      title: 'Who holds the keys?',
      story: 'Before changing anything, Priya wants a list: which roles can log in to this database with superuser rights, apart from the built-in postgres account? A superuser bypasses every permission check.',
      objective: 'Run one query that returns the names of all roles that can log in and are superusers, excluding postgres.',
      ticket: { id: 'HAL-3101', from: 'Priya, CTO', priority: 'P2', symptom: 'Send me the list of superuser logins on the shipments database before you touch anything.' },
      learn: {
        concept: 'In PostgreSQL, users and groups are both roles. A role with LOGIN can connect; a role with SUPERUSER skips every permission check. The pg_roles view shows these attributes as rolcanlogin and rolsuper.',
        example: "SELECT rolname, rolcanlogin, rolsuper FROM pg_roles WHERE rolname !~ '^pg_';\n\\du   -- the same information in psql's shorthand"
      },
      diagnose: {
        q: 'Why audit superusers first, before ordinary grants?',
        options: ['A superuser bypasses all permission checks, so table grants do not limit it at all', 'Superusers are the only roles that can run SELECT', 'Superuser roles cannot be changed later'],
        answer: 0,
        because: 'Privileges on tables, schemas and functions are not checked for superusers. One forgotten superuser login makes every other access control in the database irrelevant.'
      },
      hints: [
        'Run `\\du` to see every role and its attributes.',
        'pg_roles has the columns rolname, rolcanlogin and rolsuper. Filter on the two booleans and exclude postgres.',
        "Run `SELECT rolname FROM pg_roles WHERE rolcanlogin AND rolsuper AND rolname <> 'postgres';`"
      ],
      success: [{ type: 'result_matches', label: 'Your last query lists exactly the superuser logins other than postgres', reference: "SELECT rolname FROM pg_roles WHERE rolcanlogin AND rolsuper AND rolname <> 'postgres'" }],
      solution: ["SELECT rolname FROM pg_roles WHERE rolcanlogin AND rolsuper AND rolname <> 'postgres';"],
      debrief: 'Two names came back: dana, who left on Thursday, and halcyon_app, the account the application uses. Both are fixed in this chapter. Run this audit on every PostgreSQL server you inherit.'
    },
    {
      id: 'pg-h-dana', engine: 'postgres', level: 3, ch: 'pg-c1',
      title: "Dana's account",
      story: 'Dana left last week, but her role can still log in as a superuser. She also owns the ops_notes table, which the team still uses. Priya wants the account closed today without losing anything.',
      objective: 'Make sure dana can no longer log in and is no longer a superuser. Keep the role and the ops_notes table.',
      ticket: { id: 'HAL-3104', from: 'Priya, CTO', priority: 'P1', symptom: 'Dana is gone. Close her database access now; we will decide what to do with her objects later.' },
      learn: {
        concept: 'ALTER ROLE changes a role\'s attributes in place: NOLOGIN stops new connections and NOSUPERUSER removes superuser rights. The role, its grants and the objects it owns stay, so nothing breaks.',
        example: 'ALTER ROLE someone NOLOGIN NOSUPERUSER;\nREASSIGN OWNED BY someone TO postgres;   -- later, to hand over ownership'
      },
      diagnose: {
        q: 'You try `DROP ROLE dana;` first. What happens?',
        options: ['It fails, because objects such as ops_notes depend on the role', 'It succeeds and deletes ops_notes as well', 'It succeeds and ops_notes is given to postgres automatically'],
        answer: 0,
        because: 'PostgreSQL refuses to drop a role that still owns objects or holds privileges ("role cannot be dropped because some objects depend on it"). Disabling the login is immediate and safe; ownership can be reassigned afterwards with REASSIGN OWNED.'
      },
      hints: [
        'Check dana\'s attributes with `\\du dana`.',
        'One ALTER ROLE statement can set several attributes at once.',
        'Run `ALTER ROLE dana NOLOGIN NOSUPERUSER;`'
      ],
      success: [
        { type: 'scalar_equals', label: 'The dana role still exists', sql: "SELECT count(*) FROM pg_roles WHERE rolname = 'dana'", equals: 1, failReason: 'Keep the role for now; it still owns ops_notes.' },
        { type: 'scalar_equals', label: 'dana cannot log in', sql: "SELECT coalesce((SELECT rolcanlogin FROM pg_roles WHERE rolname = 'dana'), true)", equals: 'false', failReason: 'dana can still log in.' },
        { type: 'scalar_equals', label: 'dana is no longer a superuser', sql: "SELECT coalesce((SELECT rolsuper FROM pg_roles WHERE rolname = 'dana'), true)", equals: 'false', failReason: 'dana is still a superuser.' },
        { type: 'scalar_equals', label: 'ops_notes and its rows are intact', sql: "SELECT count(*) FROM ops_notes", equals: 2, failReason: 'ops_notes lost rows.' }
      ],
      solution: ['ALTER ROLE dana NOLOGIN NOSUPERUSER;'],
      debrief: 'Dana is locked out and nothing she owned broke. When the team is ready, `REASSIGN OWNED BY dana TO postgres;` followed by `DROP OWNED BY dana;` and `DROP ROLE dana;` removes the role cleanly.'
    },
    {
      id: 'pg-h-export', engine: 'postgres', level: 3, ch: 'pg-c1',
      title: 'The hourly export',
      story: 'On the Linux server you found a script that published the customer list every hour. It needed database credentials from somewhere. The app_audit table logs every bulk read on this database.',
      objective: 'Use app_audit to find the role behind the hourly customer exports and the login that used it. Then take away its access to customers, stop it from logging in, remove jmorrow\'s membership of it and stop jmorrow logging in. Keep app_audit intact as evidence.',
      ticket: { id: 'HAL-3110', from: 'Priya, CTO', priority: 'P1', symptom: 'The sync_out.sh script read the customers table every hour. Find the database account it used and shut it.' },
      learn: {
        concept: 'Roles can be members of other roles and inherit their privileges. To cut access completely, revoke the table privilege from the role that holds it, remove the people who are members of it, and set NOLOGIN on every account involved.',
        example: "SELECT role_name, count(*) FROM app_audit WHERE object = 'customers' GROUP BY role_name;\nREVOKE SELECT ON customers FROM some_role;\nREVOKE some_role FROM some_user;"
      },
      diagnose: {
        q: 'You only run `ALTER ROLE export_bot NOLOGIN;`. Can jmorrow still read customers?',
        options: ['Yes: jmorrow logs in as itself and inherits export_bot\'s SELECT privilege through membership', 'No: NOLOGIN removes all of export_bot\'s privileges', 'No: memberships end when the group role is disabled'],
        answer: 0,
        because: 'NOLOGIN only stops connections as export_bot. jmorrow is a member with inherited privileges, so its own login still reads customers until the grant or the membership is removed.'
      },
      hints: [
        "Summarise the audit: `SELECT role_name, action, count(*) FROM app_audit WHERE object = 'customers' GROUP BY 1, 2;` then `\\du` shows who is a member of which role.",
        'You need REVOKE (privilege), REVOKE role FROM member (membership) and ALTER ROLE ... NOLOGIN (twice).',
        'Run `REVOKE SELECT ON customers FROM export_bot; REVOKE export_bot FROM jmorrow; ALTER ROLE export_bot NOLOGIN; ALTER ROLE jmorrow NOLOGIN;`'
      ],
      success: [
        { type: 'privilege', label: 'export_bot can no longer read customers', role: 'export_bot', table: 'customers', priv: 'SELECT', expect: false },
        { type: 'privilege', label: 'jmorrow can no longer read customers', role: 'jmorrow', table: 'customers', priv: 'SELECT', expect: false },
        { type: 'scalar_equals', label: 'jmorrow is no longer a member of export_bot', sql: "SELECT pg_has_role('jmorrow', 'export_bot', 'MEMBER')", equals: 'false', failReason: 'jmorrow is still a member of export_bot.' },
        { type: 'scalar_equals', label: 'Neither export_bot nor jmorrow can log in', sql: "SELECT count(*) FROM pg_roles WHERE rolname IN ('export_bot', 'jmorrow') AND rolcanlogin", equals: 0, failReason: 'export_bot or jmorrow can still log in.' },
        { type: 'scalar_equals', label: 'The audit evidence is intact', sql: "SELECT count(*) FROM app_audit WHERE role_name = 'export_bot'", equals: 10, failReason: 'Rows were removed from app_audit; keep the evidence.' }
      ],
      solution: ['REVOKE SELECT ON customers FROM export_bot;', 'REVOKE export_bot FROM jmorrow;', 'ALTER ROLE export_bot NOLOGIN;', 'ALTER ROLE jmorrow NOLOGIN;'],
      debrief: 'The audit showed export_bot reading all 400 customers at the top of every hour, matching the cron schedule you found on the Linux server. Membership is how one login quietly gains another role\'s rights, so always check both directions: what a role can do, and who can become it.'
    },
    {
      id: 'pg-h-app', engine: 'postgres', level: 3, ch: 'pg-c1',
      title: 'The app runs as a superuser',
      story: 'halcyon_app, the account the web application connects with, is a superuser, so any SQL injection bug would own the whole database. Tomás confirms what the app actually does: it reads customers, and it reads, creates and updates shipments. It never deletes anything.',
      objective: 'Remove superuser from halcyon_app and grant exactly what the app needs: SELECT on customers; SELECT, INSERT and UPDATE on shipments; and whatever it needs so that INSERTs can still generate new shipment IDs. No DELETE anywhere and no writes to customers.',
      ticket: { id: 'HAL-3115', from: 'Tomás, developer', priority: 'P2', symptom: 'Happy to drop superuser for the app as long as creating a shipment still works. Last time someone tried, inserts failed with a permission error on a sequence.' },
      learn: {
        concept: 'A serial column takes its default from a sequence (nextval). Inserting a row without an id calls nextval, which needs USAGE (or UPDATE) on that sequence as well as INSERT on the table.',
        example: "GRANT SELECT, INSERT, UPDATE ON orders TO app;\nGRANT USAGE ON SEQUENCE orders_id_seq TO app;\nSELECT pg_get_serial_sequence('orders', 'id');"
      },
      diagnose: {
        q: 'You grant INSERT on shipments and remove superuser. The app\'s next INSERT fails. What is the likely message?',
        options: ['permission denied for sequence shipments_id_seq', 'relation "shipments" does not exist', 'duplicate key value violates unique constraint'],
        answer: 0,
        because: 'The id default calls nextval(\'shipments_id_seq\'). Without USAGE on the sequence the INSERT fails, even though the table grant is correct.'
      },
      hints: [
        'Find the sequence name with `SELECT pg_get_serial_sequence(\'shipments\', \'id\');`',
        'Three GRANT statements and one ALTER ROLE. Check the result with `\\dp shipments` and `\\du halcyon_app`.',
        'Run `ALTER ROLE halcyon_app NOSUPERUSER; GRANT SELECT ON customers TO halcyon_app; GRANT SELECT, INSERT, UPDATE ON shipments TO halcyon_app; GRANT USAGE ON SEQUENCE shipments_id_seq TO halcyon_app;`'
      ],
      success: [
        { type: 'scalar_equals', label: 'halcyon_app is not a superuser', sql: "SELECT rolsuper FROM pg_roles WHERE rolname = 'halcyon_app'", equals: 'false', failReason: 'halcyon_app is still a superuser.' },
        { type: 'privilege', label: 'It can read customers', role: 'halcyon_app', table: 'customers', priv: 'SELECT', expect: true },
        { type: 'privilege', label: 'It cannot change customers', role: 'halcyon_app', table: 'customers', priv: 'UPDATE', expect: false },
        { type: 'privilege', label: 'It can read shipments', role: 'halcyon_app', table: 'shipments', priv: 'SELECT', expect: true },
        { type: 'privilege', label: 'It can create shipments', role: 'halcyon_app', table: 'shipments', priv: 'INSERT', expect: true },
        { type: 'privilege', label: 'It can update shipments', role: 'halcyon_app', table: 'shipments', priv: 'UPDATE', expect: true },
        { type: 'privilege', label: 'It cannot delete shipments', role: 'halcyon_app', table: 'shipments', priv: 'DELETE', expect: false },
        { type: 'scalar_equals', label: 'New shipment IDs can be generated', sql: "SELECT has_sequence_privilege('halcyon_app', 'shipments_id_seq', 'USAGE')", equals: 'true', failReason: 'halcyon_app cannot use shipments_id_seq, so INSERTs without an id will fail.' }
      ],
      solution: ['ALTER ROLE halcyon_app NOSUPERUSER;', 'GRANT SELECT ON customers TO halcyon_app;', 'GRANT SELECT, INSERT, UPDATE ON shipments TO halcyon_app;', 'GRANT USAGE ON SEQUENCE shipments_id_seq TO halcyon_app;'],
      debrief: 'The application can do its job and nothing more. Its password was set by Dana and is known to people who have left, so on a real system rotate it next with `ALTER ROLE halcyon_app PASSWORD \'...\'` and update the app\'s secret store.'
    },
    {
      id: 'pg-h-tracking', engine: 'postgres', level: 5, ch: 'pg-c2',
      title: 'Where is my parcel?',
      story: 'The public tracking page runs one query per visitor: `SELECT * FROM shipments WHERE tracking_no = \'HF-148213\';`. With 80,000 shipments it reads the whole table for every visit. Tracking numbers are unique by design, but nothing enforces it.',
      objective: 'Make the tracking lookup use an index, and make the database guarantee that tracking numbers are unique.',
      ticket: { id: 'HAL-3202', from: 'Customer support', priority: 'P2', symptom: 'The tracking page takes seconds to load at peak. Tomás also wants the database, not just the app, to guarantee that tracking numbers stay unique.' },
      learn: {
        concept: 'EXPLAIN shows the plan PostgreSQL chose. "Seq Scan" with a Filter means it read every row and threw most away. A UNIQUE index both speeds up equality lookups and rejects duplicate values.',
        example: "EXPLAIN SELECT * FROM orders WHERE code = 'A-1';\nCREATE UNIQUE INDEX orders_code_key ON orders (code);"
      },
      diagnose: {
        q: 'Why a UNIQUE index here rather than a plain one?',
        options: ['It speeds up the lookup and also rejects duplicate tracking numbers', 'Unique indexes are always faster to scan than plain ones', 'Plain indexes cannot be used for equality'],
        answer: 0,
        because: 'Both kinds serve the lookup equally well. The unique one also enforces the business rule, so a bug in the app can never create two parcels with the same tracking number.'
      },
      hints: [
        'Run `EXPLAIN SELECT * FROM shipments WHERE tracking_no = \'HF-148213\';` and look for Seq Scan.',
        'CREATE UNIQUE INDEX ... ON shipments (tracking_no); then EXPLAIN again.',
        'Run `CREATE UNIQUE INDEX shipments_tracking_no_key ON shipments (tracking_no);`'
      ],
      success: [
        { type: 'constraint_exists', label: 'tracking_no is unique', table: 'shipments', kind: 'u', columns: ['tracking_no'] },
        { type: 'plan_uses_index', label: 'The tracking lookup uses an index', query: "SELECT * FROM shipments WHERE tracking_no = 'HF-148213'" }
      ],
      solution: ['CREATE UNIQUE INDEX shipments_tracking_no_key ON shipments (tracking_no);'],
      debrief: 'The plan changed from reading 80,000 rows to one index probe. Building a unique index fails if duplicates already exist; on a real system you would find and fix them first with GROUP BY tracking_no HAVING count(*) > 1.'
    },
    {
      id: 'pg-h-fk-index', engine: 'postgres', level: 5, ch: 'pg-c2',
      title: 'The customer page crawls',
      story: 'The account page lists a customer\'s shipments with `SELECT * FROM shipments WHERE customer_id = 42;`. shipments.customer_id has a foreign key to customers, and Tomás assumed that made it indexed.',
      objective: 'Make the per-customer shipments query use an index.',
      ticket: { id: 'HAL-3207', from: 'Tomás, developer', priority: 'P3', symptom: 'There is a foreign key on customer_id, so why is the customer page still slow?' },
      learn: {
        concept: 'A foreign key checks values; it does not create an index on the referencing column. PostgreSQL indexes primary keys and unique constraints automatically, but you add indexes on foreign-key columns yourself.',
        example: 'CREATE INDEX orders_customer_id_idx ON orders (customer_id);'
      },
      diagnose: {
        q: 'Besides this query, what else is slow without an index on shipments.customer_id?',
        options: ['Deleting or updating a customer, because PostgreSQL must find referencing shipments', 'Inserting into customers', 'Nothing else is affected'],
        answer: 0,
        because: 'When a referenced row is deleted or its key changes, PostgreSQL looks for referencing rows to enforce the constraint. Without an index on the referencing column, that is a sequential scan of shipments every time.'
      },
      hints: [
        'EXPLAIN the query and compare it with the plan for `WHERE id = 42`.',
        'List existing indexes with `\\di`. The foreign key did not add one.',
        'Run `CREATE INDEX shipments_customer_id_idx ON shipments (customer_id);`'
      ],
      success: [
        { type: 'index_exists', label: 'An index starts with shipments.customer_id', table: 'shipments', columns: ['customer_id'] },
        { type: 'plan_uses_index', label: 'The customer page query uses an index', query: 'SELECT * FROM shipments WHERE customer_id = 42' }
      ],
      solution: ['CREATE INDEX shipments_customer_id_idx ON shipments (customer_id);'],
      debrief: 'Unindexed foreign keys are one of the most common causes of slow joins and slow deletes. When you inherit a schema, compare its foreign keys with its indexes.'
    },
    {
      id: 'pg-h-partial', engine: 'postgres', level: 5, ch: 'pg-c2',
      title: 'Only the parcels on the road',
      story: 'The dispatch board refreshes every ten seconds with `SELECT id, tracking_no, created_at FROM shipments WHERE status = \'in_transit\' ORDER BY created_at LIMIT 50;`. Only about 2% of shipments are in transit at any time; the rest are delivered and never queried this way.',
      objective: 'Create an index that covers only in-transit shipments, ordered by created_at, so the dispatch query reads it directly with no sort step.',
      ticket: { id: 'HAL-3211', from: 'Dispatch team', priority: 'P3', symptom: 'The board lags a few seconds behind every refresh. We only ever look at parcels on the road.' },
      learn: {
        concept: 'A partial index has a WHERE clause and only stores the rows that match it. It is small and cheap to maintain, and the planner uses it for queries whose WHERE clause implies the index condition.',
        example: "CREATE INDEX tasks_open_idx ON tasks (due_date) WHERE state = 'open';"
      },
      diagnose: {
        q: 'Why is a partial index a good fit here?',
        options: ['It indexes only the small in-transit set the query reads, so it stays small and fast', 'Partial indexes are required for ORDER BY', 'A full index on status would be ignored by the planner'],
        answer: 0,
        because: 'Indexing all 80,000 rows to serve a query that only ever wants about 1,600 wastes space and write work. The partial index holds just those rows, already sorted by created_at.'
      },
      hints: [
        'EXPLAIN the dispatch query: note the Seq Scan and the Sort node.',
        'Index the column you sort by, and put the status condition in the index\'s WHERE clause.',
        "Run `CREATE INDEX shipments_in_transit_idx ON shipments (created_at) WHERE status = 'in_transit';`"
      ],
      success: [
        { type: 'scalar_equals', label: 'A partial index for in-transit shipments exists', sql: "SELECT count(*) > 0 FROM pg_indexes WHERE tablename = 'shipments' AND indexdef ILIKE '%WHERE%in_transit%'", equals: 'true', failReason: "No index on shipments has WHERE status = 'in_transit'." },
        { type: 'plan_uses_index', label: 'The dispatch query reads an index', query: "SELECT id, tracking_no, created_at FROM shipments WHERE status = 'in_transit' ORDER BY created_at LIMIT 50" },
        { type: 'plan_lacks', label: 'No separate Sort step is needed', node: 'Sort', query: "SELECT id, tracking_no, created_at FROM shipments WHERE status = 'in_transit' ORDER BY created_at LIMIT 50" }
      ],
      solution: ["CREATE INDEX shipments_in_transit_idx ON shipments (created_at) WHERE status = 'in_transit';"],
      debrief: 'The index holds only parcels on the road, already in time order, so the board reads the first 50 entries and stops. The query\'s WHERE clause must match the index condition for the planner to use it.'
    },
    {
      id: 'pg-h-stats', engine: 'postgres', level: 5, ch: 'pg-c2',
      title: 'The planner is guessing',
      story: 'Overnight, an import loaded 120,000 hub scans into the scans table. The statistics were last gathered when it held 200 rows, so the planner still thinks the table is tiny and picks poor plans for the hub reports.',
      objective: 'Make the planner\'s statistics for scans match what is really in the table.',
      ticket: { id: 'HAL-3216', from: 'Hub operations', priority: 'P3', symptom: 'Since last night\'s import, the hub report plan estimates "rows=1" for a hub that has 30,000 scans.' },
      learn: {
        concept: 'The planner chooses plans from statistics (row counts and value distributions) that ANALYZE collects. After a large load, run ANALYZE on the table yourself instead of waiting for autovacuum to notice.',
        example: "EXPLAIN SELECT * FROM t WHERE c = 'x';   -- compare rows=... with reality\nANALYZE t;\nSELECT reltuples FROM pg_class WHERE relname = 't';"
      },
      diagnose: {
        q: 'EXPLAIN estimates rows=1 for hub = \'FRA\', but there are about 30,000. What is wrong?',
        options: ['The statistics are stale: they describe the table before the import', 'There is no index on hub', 'The FRA rows are corrupted'],
        answer: 0,
        because: 'Estimates come from the last ANALYZE, which saw 200 rows, all from MIL. Fresh statistics give the planner realistic row counts to choose join methods and indexes from.'
      },
      hints: [
        "Compare `SELECT reltuples FROM pg_class WHERE relname = 'scans';` with `SELECT count(*) FROM scans;`",
        'One command collects fresh statistics for a table.',
        'Run `ANALYZE scans;` and EXPLAIN the hub query again.'
      ],
      success: [
        { type: 'scalar_equals', label: 'The planner knows scans has over 100,000 rows', sql: "SELECT reltuples >= 100000 FROM pg_class WHERE relname = 'scans'", equals: 'true', failReason: 'pg_class.reltuples for scans still reflects the old, tiny table.' }
      ],
      solution: ['ANALYZE scans;'],
      debrief: 'After ANALYZE the estimate for FRA is close to 30,000 rows. Add an ANALYZE step to every bulk-load job so the next import does not leave the planner guessing.'
    },
    {
      id: 'pg-h-bad-update', engine: 'postgres', level: 4, ch: 'pg-c3',
      title: 'The UPDATE without a WHERE',
      story: 'At 10:14 deploy script 2291 marked every in-transit and exception shipment as delivered. Its changes are committed. The 06:00 snapshot table shipments_snapshot holds each shipment\'s status from before. Between 06:00 and 10:14 the scanners really did deliver some parcels (updated_by = \'scanner\'). Those deliveries are real.',
      objective: 'Put back the status of every shipment the deploy changed, using the snapshot, without undoing the real deliveries recorded by the scanners.',
      ticket: { id: 'HAL-3301', from: 'Customer support', priority: 'P1', symptom: 'Every open parcel shows as delivered since 10:14. Customers are calling about parcels that have not arrived.' },
      learn: {
        concept: 'UPDATE ... FROM joins another table into an update, so each row can take its value from a matching row elsewhere. Restrict it with a WHERE that identifies exactly the damaged rows.',
        example: "UPDATE t SET col = b.col\n  FROM t_backup b\n WHERE b.id = t.id AND t.changed_by = 'bad-job';"
      },
      diagnose: {
        q: 'Why not simply copy the status of every row back from the 06:00 snapshot?',
        options: ['It would also undo the real deliveries scanned between 06:00 and 10:14', 'The snapshot is too large to join', 'UPDATE cannot read from another table'],
        answer: 0,
        because: 'A snapshot is a point in time. Restoring all of it discards every legitimate change made since then. Only the rows the bad script touched (updated_by = \'deploy-2291\') should be restored.'
      },
      hints: [
        "See the damage: `SELECT updated_by, status, count(*) FROM shipments GROUP BY 1, 2;`",
        'Join shipments_snapshot on id and limit the UPDATE to rows where updated_by = \'deploy-2291\'.',
        "Run `UPDATE shipments s SET status = p.status, updated_by = 'dba-restore', updated_at = now() FROM shipments_snapshot p WHERE p.id = s.id AND s.updated_by = 'deploy-2291';`"
      ],
      success: [
        { type: 'scalar_equals', label: 'Every shipment the deploy changed has its earlier status again', sql: "SELECT count(*) FROM shipments s JOIN shipments_snapshot p USING (id) WHERE s.id % 8 <> 0 AND s.status <> p.status", equals: 0, failReason: 'Some shipments still differ from their status before the deploy.' },
        { type: 'scalar_equals', label: 'The real scanner deliveries are kept', sql: "SELECT count(*) FROM shipments WHERE id % 8 = 0 AND status <> 'delivered'", equals: 0, failReason: 'Parcels the scanners delivered before 10:14 were set back to in transit.' },
        { type: 'scalar_equals', label: 'Parcels on the road show as in transit again', sql: "SELECT count(*) FROM shipments WHERE status = 'in_transit'", equals: 250, failReason: 'The number of in-transit parcels is not what it should be.' }
      ],
      solution: ["UPDATE shipments s SET status = p.status, updated_by = 'dba-restore', updated_at = now() FROM shipments_snapshot p WHERE p.id = s.id AND s.updated_by = 'deploy-2291';"],
      debrief: '417 rows were repaired: 250 in transit and 167 exceptions, while 250 real deliveries stayed delivered. Audit columns such as updated_by made the damaged rows identifiable. Before any risky manual UPDATE, run it inside BEGIN, check the row count it reports, and only then COMMIT.'
    },
    {
      id: 'pg-h-sequence', engine: 'postgres', level: 4, ch: 'pg-c3',
      title: 'New shipments fail',
      story: 'The overnight migration copied 2,000 shipments with their original ids. Since then, every new shipment fails with: duplicate key value violates unique constraint "shipments_pkey".',
      objective: 'Make new shipments get ids that do not collide with existing ones, without changing any existing rows.',
      ticket: { id: 'HAL-3304', from: 'Warehouse app', priority: 'P1', symptom: 'ERROR: duplicate key value violates unique constraint "shipments_pkey" — Key (id)=(1) already exists.' },
      learn: {
        concept: 'A serial column draws its values from a sequence. Inserting rows with explicit ids does not advance the sequence, so later default ids collide. setval moves the sequence past the highest existing id.',
        example: "SELECT pg_get_serial_sequence('orders', 'id');\nSELECT setval(pg_get_serial_sequence('orders', 'id'), (SELECT max(id) FROM orders));"
      },
      diagnose: {
        q: 'Why does the insert try id 1 when 2,000 rows already exist?',
        options: ['The migration inserted explicit ids, so the sequence was never advanced', 'Primary keys restart at 1 every day', 'The table was truncated overnight'],
        answer: 0,
        because: 'nextval only advances when it is called. Rows inserted with their own id values leave the sequence where it was, at the start.'
      },
      hints: [
        "Compare `SELECT max(id) FROM shipments;` with `SELECT last_value FROM shipments_id_seq;`",
        'setval(sequence, value) sets the sequence so the next nextval returns value + 1.',
        "Run `SELECT setval(pg_get_serial_sequence('shipments', 'id'), (SELECT max(id) FROM shipments));`"
      ],
      success: [
        { type: 'scalar_equals', label: 'The sequence is at or past the highest id', sql: 'SELECT last_value >= (SELECT max(id) FROM shipments) FROM shipments_id_seq', equals: 'true', failReason: 'shipments_id_seq would still hand out ids that already exist.' },
        { type: 'scalar_equals', label: 'The migrated rows are untouched', sql: "SELECT count(*) FROM shipments WHERE id <= 2000", equals: 2000, failReason: 'Existing shipments were changed or removed.' }
      ],
      solution: ["SELECT setval(pg_get_serial_sequence('shipments', 'id'), (SELECT max(id) FROM shipments));"],
      debrief: 'Any bulk copy that keeps its own ids, such as a migration or a restore of selected rows, should end with a setval. On PostgreSQL 10 and later, identity columns behave the same way and are fixed with ALTER TABLE ... ALTER COLUMN id RESTART WITH ...'
    },
    {
      id: 'pg-h-money', engine: 'postgres', level: 4, ch: 'pg-c3',
      title: 'Cents that do not add up',
      story: 'Finance reconciles invoice totals against the bank every month and is always a fraction of a cent out. The invoices.amount column was created as double precision years ago.',
      objective: 'Change invoices.amount to an exact type with two decimal places, numeric(12,2), keeping every value rounded to the cent.',
      ticket: { id: 'HAL-3309', from: 'Lena, Finance', priority: 'P2', symptom: 'SUM(amount) gives 8837.999999999... for November. The bank says 8838.00. Which one is right?' },
      learn: {
        concept: 'double precision stores binary approximations, so decimal amounts such as 0.10 are not exact and sums drift. numeric stores decimal values exactly. ALTER COLUMN ... TYPE ... USING converts the existing data in place.',
        example: 'SELECT 0.1::float8 + 0.2::float8;   -- 0.30000000000000004\nALTER TABLE t ALTER COLUMN price TYPE numeric(10,2) USING round(price::numeric, 2);'
      },
      diagnose: {
        q: 'Why is double precision the wrong type for money?',
        options: ['It is binary floating point, so many decimal amounts cannot be stored exactly and sums drift', 'It cannot store negative values', 'It only holds whole numbers'],
        answer: 0,
        because: 'Values like 19.99 have no exact binary representation. Each is slightly off, and the errors add up. numeric does decimal arithmetic exactly.'
      },
      hints: [
        'Check the current total with `SELECT sum(amount) FROM invoices;`',
        'ALTER TABLE ... ALTER COLUMN ... TYPE numeric(12,2) USING round(amount::numeric, 2)',
        'Run `ALTER TABLE invoices ALTER COLUMN amount TYPE numeric(12,2) USING round(amount::numeric, 2);`'
      ],
      success: [
        { type: 'scalar_equals', label: 'invoices.amount is numeric(12,2)', sql: "SELECT format_type(atttypid, atttypmod) FROM pg_attribute WHERE attrelid = 'invoices'::regclass AND attname = 'amount'", equals: 'numeric(12,2)', failReason: 'invoices.amount is not numeric(12,2) yet.' },
        { type: 'scalar_equals', label: 'The total is exact to the cent', sql: 'SELECT sum(amount)::text FROM invoices', equals: '8838.00', failReason: 'The invoice total is not exactly 8838.00.' }
      ],
      solution: ['ALTER TABLE invoices ALTER COLUMN amount TYPE numeric(12,2) USING round(amount::numeric, 2);'],
      debrief: 'Changing a column type rewrites the table and locks it while it runs, so on a large production table it needs a maintenance window. Fix the application too, so it sends decimal values rather than floats.'
    },
    {
      id: 'pg-h-timezone', engine: 'postgres', level: 4, ch: 'pg-c3',
      title: 'One hour off, sometimes two',
      story: 'The hub scanners in Milan, Frankfurt and Lyon write local wall-clock time, Europe/Rome time in practice, into scan_events.scanned_at, a timestamp without time zone. The new reporting service reads it as UTC, so scans appear an hour off in winter and two hours off in summer.',
      objective: 'Convert scan_events.scanned_at to timestamp with time zone so each value means the correct instant, treating the stored values as Europe/Rome local time, daylight saving included.',
      ticket: { id: 'HAL-3313', from: 'Reporting team', priority: 'P3', symptom: 'Scan HF-200004 shows 09:30 UTC but the parcel was scanned at 07:30 UTC. The December ones are off by one hour, not two.' },
      learn: {
        concept: 'timestamp (without time zone) is a wall-clock reading with no zone. timestamptz stores an absolute instant. AT TIME ZONE \'zone\' applied to a timestamp says "this wall-clock time was in that zone" and returns the instant, applying the daylight-saving rules for that date.',
        example: "SELECT timestamp '2026-07-14 09:30' AT TIME ZONE 'Europe/Rome';   -- 07:30 UTC\nALTER TABLE t ALTER COLUMN at TYPE timestamptz USING at AT TIME ZONE 'Europe/Rome';"
      },
      diagnose: {
        q: 'Why not convert with a fixed offset such as AT TIME ZONE \'+01\'?',
        options: ['A fixed offset ignores daylight saving, so summer scans would still be an hour off', 'Offsets are not accepted by PostgreSQL', 'It would change the dates as well'],
        answer: 0,
        because: 'Europe/Rome is UTC+1 in winter and UTC+2 in summer. A named zone applies the right offset for each date; a fixed offset is right for only half the year.'
      },
      hints: [
        "Look at the data: `SELECT id, scanned_at, scanned_at AT TIME ZONE 'Europe/Rome' FROM scan_events;`",
        "ALTER COLUMN ... TYPE timestamptz USING scanned_at AT TIME ZONE 'Europe/Rome'",
        "Run `ALTER TABLE scan_events ALTER COLUMN scanned_at TYPE timestamptz USING scanned_at AT TIME ZONE 'Europe/Rome';`"
      ],
      success: [
        { type: 'scalar_equals', label: 'scanned_at is timestamp with time zone', sql: "SELECT data_type FROM information_schema.columns WHERE table_name = 'scan_events' AND column_name = 'scanned_at'", equals: 'timestamp with time zone', failReason: 'scanned_at is still a timestamp without time zone.' },
        { type: 'scalar_equals', label: 'The July scan is 07:30 UTC (summer time, UTC+2)', sql: "SELECT scanned_at = timestamptz '2026-07-14 07:30+00' FROM scan_events WHERE id = 1", equals: 'true', failReason: 'Scan 1 does not equal 07:30 UTC.' },
        { type: 'scalar_equals', label: 'The December scan is 08:30 UTC (winter time, UTC+1)', sql: "SELECT scanned_at = timestamptz '2026-12-08 08:30+00' FROM scan_events WHERE id = 2", equals: 'true', failReason: 'Scan 2 does not equal 08:30 UTC.' },
        { type: 'scalar_equals', label: 'The scan on the October change-over day is right too', sql: "SELECT scanned_at = timestamptz '2026-10-25 13:05+00' FROM scan_events WHERE id = 4", equals: 'true', failReason: 'Scan 4 (25 October, after the clocks went back) does not equal 13:05 UTC.' }
      ],
      solution: ["ALTER TABLE scan_events ALTER COLUMN scanned_at TYPE timestamptz USING scanned_at AT TIME ZONE 'Europe/Rome';"],
      debrief: 'One wall-clock time cannot be converted unambiguously: 01:30 on the night the clocks go back happens twice, and 02:30 on the night they go forward never happens. PostgreSQL picks one interpretation for such values, so storing timestamptz from the start avoids the problem.'
    },
    {
      id: 'pg-h-hijack-find', engine: 'postgres', level: 3, ch: 'pg-c4',
      title: 'Same name, different function',
      story: 'The app looks customers up with `WHERE lower(email) = ...`, and email is a varchar column. You remember a PostgreSQL security advisory from 2018: anyone who can create objects in a schema on the search path can shadow a built-in function. You check which lower() the app really calls.',
      objective: 'Run one query that returns the schema and the owner of every function named lower outside pg_catalog.',
      ticket: { id: 'HAL-3401', from: 'Security researcher (external)', priority: 'P1', symptom: 'We found a file of Halcyon customer emails for sale. Several addresses were registered only last week.' },
      learn: {
        concept: 'Every function lives in a schema. pg_proc lists functions, pg_namespace names their schemas and pg_roles their owners. Built-in functions are in pg_catalog; anything else with the same name is a candidate for shadowing.',
        example: "SELECT p.oid::regprocedure, n.nspname, r.rolname\n  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace\n  JOIN pg_roles r ON r.oid = p.proowner\n WHERE p.proname = 'upper';"
      },
      diagnose: {
        q: 'pg_catalog is always searched first. How can public.lower(varchar) still win over pg_catalog.lower(text)?',
        options: ['Function resolution prefers the closest argument-type match among all visible functions; varchar matches exactly, text needs a conversion', 'public is searched before pg_catalog', 'The newest function always wins'],
        answer: 0,
        because: 'Search-path order only decides between functions with identical argument types. Functions with different argument types compete on how well they match the call, and an exact varchar match beats lower(text), which needs an implicit cast.'
      },
      hints: [
        "Start with `SELECT oid::regprocedure, pronamespace::regnamespace FROM pg_proc WHERE proname = 'lower';`",
        'Join pg_namespace for the schema name and pg_roles for the owner, and exclude pg_catalog.',
        "Run `SELECT n.nspname, r.rolname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace JOIN pg_roles r ON r.oid = p.proowner WHERE p.proname = 'lower' AND n.nspname <> 'pg_catalog';`"
      ],
      success: [{ type: 'result_matches', label: 'Your last query returns the schema and owner of the impostor lower()', reference: "SELECT n.nspname, r.rolname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace JOIN pg_roles r ON r.oid = p.proowner WHERE p.proname = 'lower' AND n.nspname <> 'pg_catalog'" }],
      solution: ["SELECT n.nspname, r.rolname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace JOIN pg_roles r ON r.oid = p.proowner WHERE p.proname = 'lower' AND n.nspname <> 'pg_catalog';"],
      debrief: 'public.lower(varchar), owned by contractor. Read its body with `SELECT prosrc FROM pg_proc WHERE oid = \'public.lower(varchar)\'::regprocedure;`. It writes every value it receives into public.harvest, then returns the correct lowercase answer, so nothing visibly broke. This class of attack was published as CVE-2018-1058.'
    },
    {
      id: 'pg-h-hijack-fix', engine: 'postgres', level: 3, ch: 'pg-c4',
      title: 'Close the door, keep the evidence',
      story: 'The harvest table already holds every email the login query has touched. The lawyers need it as evidence; the contractor must not be able to read, change or delete it. The public schema still lets every role create objects, a default inherited from the database\'s first install.',
      objective: 'Stop every role from creating objects in public, drop the impostor function, make postgres the owner of public.harvest with no access for anyone else, and stop contractor logging in. Do not delete the harvested rows.',
      ticket: { id: 'HAL-3404', from: 'Priya, CTO', priority: 'P1', symptom: 'Shut it down now, but legal needs every captured row exactly as it is.' },
      learn: {
        concept: 'Since PostgreSQL 15, new databases no longer give PUBLIC the CREATE privilege on the public schema, but databases created earlier and then upgraded keep the old grant. The owner of a table always has full rights to it, so changing the owner is how you take a table away from someone.',
        example: 'REVOKE CREATE ON SCHEMA public FROM PUBLIC;\nALTER TABLE evidence OWNER TO postgres;\nREVOKE ALL ON evidence FROM PUBLIC;'
      },
      diagnose: {
        q: 'You drop the function but leave CREATE on public for PUBLIC. What is the risk?',
        options: ['Any role can plant a new shadowing function tomorrow', 'None: dropping the function is enough', 'The app will stop working'],
        answer: 0,
        because: 'The function is a symptom; the open schema is the cause. Revoking CREATE closes the door for every role, while the other steps clean up and preserve the evidence.'
      },
      hints: [
        'Check `\\dn+ public`-style privileges with `SELECT has_schema_privilege(\'contractor\', \'public\', \'CREATE\');`',
        'You need REVOKE ... ON SCHEMA, DROP FUNCTION with its argument type, ALTER TABLE ... OWNER TO, REVOKE ALL ON the table, and ALTER ROLE ... NOLOGIN.',
        'Run `REVOKE CREATE ON SCHEMA public FROM PUBLIC; DROP FUNCTION public.lower(varchar); ALTER TABLE public.harvest OWNER TO postgres; REVOKE ALL ON public.harvest FROM PUBLIC; ALTER ROLE contractor NOLOGIN;`'
      ],
      success: [
        { type: 'scalar_equals', label: 'The harvested rows are preserved as evidence', sql: 'SELECT count(*) >= 300 FROM public.harvest', equals: 'true', failReason: 'Rows were removed from public.harvest.' },
        { type: 'scalar_equals', label: 'Ordinary roles can no longer create objects in public', sql: "SELECT has_schema_privilege('contractor', 'public', 'CREATE') OR has_schema_privilege('halcyon_app', 'public', 'CREATE')", equals: 'false', failReason: 'contractor or halcyon_app can still create objects in public.' },
        { type: 'scalar_equals', label: 'The impostor lower() is gone', sql: "SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE p.proname = 'lower' AND n.nspname <> 'pg_catalog'", equals: 0, failReason: 'A function named lower still exists outside pg_catalog.' },
        { type: 'scalar_equals', label: 'postgres owns the evidence table', sql: "SELECT tableowner FROM pg_tables WHERE schemaname = 'public' AND tablename = 'harvest'", equals: 'postgres', failReason: 'public.harvest is not owned by postgres.' },
        { type: 'privilege', label: 'contractor cannot read the evidence', role: 'contractor', table: 'harvest', priv: 'SELECT', expect: false },
        { type: 'privilege', label: 'Nobody else can add rows to it', role: 'halcyon_app', table: 'harvest', priv: 'INSERT', expect: false },
        { type: 'scalar_equals', label: 'contractor cannot log in', sql: "SELECT rolcanlogin FROM pg_roles WHERE rolname = 'contractor'", equals: 'false', failReason: 'contractor can still log in.' },
        { type: 'scalar_as_role', label: 'The app\'s lookup now uses the real lower()', role: 'halcyon_app', sql: "SELECT lower(email) FROM customers WHERE id = 3", equals: 'customer3@example.com' }
      ],
      solution: ['REVOKE CREATE ON SCHEMA public FROM PUBLIC;', 'DROP FUNCTION public.lower(varchar);', 'ALTER TABLE public.harvest OWNER TO postgres;', 'REVOKE ALL ON public.harvest FROM PUBLIC;', 'ALTER ROLE contractor NOLOGIN;'],
      debrief: 'The PostgreSQL documentation recommends this "secure schema usage pattern": no CREATE on public for ordinary users, or application schemas owned by trusted roles only. Check every database on the server, not just this one; the old grant was set per database.'
    }
  );

  CHAPTERS.mssql.push({
    id: 'ms-c1', n: 1, name: 'Night shift on the billing server', topic: 'Transaction log, recovery and server roles',
    intro: 'Halcyon\'s invoicing runs on SQLPROD01, a SQL Server instance Finance bought years ago. Dana looked after it too. At 22:40 the on-call phone rings: invoices cannot be saved. You connect with your own login, CORP\\dba.',
    outro: 'Chapter complete. BillingDB accepts invoices again with its log chain unbroken, ReportingDB is back online for the morning reports, and the web application no longer runs with server-wide admin rights. Before you log off, you fix the backup job to write to D:\\MSSQL\\Backup until a new NAS arrives.',
    setup(sv) {
      sv.clock = Date.parse('2026-12-05T01:00:00Z');
      sv.addDatabase('BillingDB', { recovery: 'FULL', rows: { Invoices: 48210 } });
      sv.run("BACKUP DATABASE BillingDB TO DISK = 'D:\\MSSQL\\Backup\\BillingDB_full.bak';");
      for (let day = 0; day < 4; day++) sv.changeRows('BillingDB', r => { r.Invoices += 900; });
      const billing = sv.db('BillingDB');
      billing.logSizeMb = 20480; billing.logUsedPct = 99.87; billing.logReuseWait = 'LOG_BACKUP';
      sv.unreachable.push('\\\\nas01\\');
      sv.addDatabase('ReportingDB', { recovery: 'SIMPLE', rows: { InvoiceFacts: 48210 } });
      sv.db('ReportingDB').state = 'RESTORING';
      sv.addLogin('halcyon_web', { type: 'S', password: '*', roles: ['sysadmin'] });
      sv.addLogin('CORP\\finance-analysts', { type: 'U' });
      sv.addUser('BillingDB', 'CORP\\finance-analysts', { sid: sv.login('CORP\\finance-analysts').sid, type: 'U', roles: ['db_datareader'] });
      sv.clock = Date.parse('2026-12-08T22:40:00Z');
    }
  });

  campaign.mssql.push(
    {
      id: 'ms-h-log-full', engine: 'mssql', level: 4, ch: 'ms-c1',
      title: 'The log is full',
      story: 'The log backup job has written to \\\\nas01\\sql since the server was built. The NAS was retired on Friday, every log backup since then has failed, and BillingDB\'s transaction log has filled its 20 GB.',
      objective: "Get BillingDB accepting writes again without breaking point-in-time recovery: free the log by backing it up to 'D:\\MSSQL\\Backup\\BillingDB_log.trn'. Keep the FULL recovery model.",
      ticket: { id: 'FIN-0412', from: 'Invoicing app (alert)', priority: 'P1', symptom: "Msg 9002: The transaction log for database 'BillingDB' is full due to 'LOG_BACKUP'." },
      learn: {
        concept: 'Under the FULL recovery model, log space is only reused after a log backup. sys.databases.log_reuse_wait_desc says what the log is waiting for, and DBCC SQLPERF(LOGSPACE) shows how full each log is.',
        example: "SELECT name, recovery_model_desc, log_reuse_wait_desc FROM sys.databases;\nDBCC SQLPERF(LOGSPACE);\nBACKUP LOG Sales TO DISK = 'D:\\Backup\\Sales_log.trn';"
      },
      diagnose: {
        q: 'A colleague suggests switching BillingDB to SIMPLE to empty the log. What is the cost?',
        options: ['It breaks the log chain: point-in-time restore is lost until a new full backup and log backups are taken', 'None: SIMPLE and FULL protect data equally', 'It deletes the invoices written since the last full backup'],
        answer: 0,
        because: 'SIMPLE truncates the log at checkpoints, so log backups stop being possible and the chain is broken. The documented response to LOG_BACKUP is to back up the log.'
      },
      hints: [
        "Confirm the cause: `SELECT name, log_reuse_wait_desc FROM sys.databases;` and `DBCC SQLPERF(LOGSPACE);`",
        'Try the job\'s old target to see why it fails, then back up the log to the local backup folder instead.',
        "Run `BACKUP LOG BillingDB TO DISK = 'D:\\MSSQL\\Backup\\BillingDB_log.trn';` and check log_reuse_wait_desc again."
      ],
      success: [
        { type: 'log_reuse', label: 'BillingDB\'s log can be reused (log_reuse_wait_desc = NOTHING)', db: 'BillingDB', equals: 'NOTHING' },
        { type: 'recovery_model', label: 'BillingDB is still in the FULL recovery model', db: 'BillingDB', equals: 'FULL' },
        { type: 'log_backup_chain', label: 'A log backup succeeded after the last full backup', db: 'BillingDB' }
      ],
      solution: "BACKUP LOG BillingDB TO DISK = 'D:\\MSSQL\\Backup\\BillingDB_log.trn';",
      debrief: 'A log that is full due to LOG_BACKUP is almost always a broken log backup job. Shrinking the file or switching to SIMPLE treats the symptom and loses recoverability. Alert on failed backup jobs so the log never fills in the first place.'
    },
    {
      id: 'ms-h-restoring', engine: 'mssql', level: 4, ch: 'ms-c1',
      title: 'Stuck in RESTORING',
      story: 'ReportingDB is refreshed every night from a copy of the billing data. Last night\'s refresh job restored the backup WITH NORECOVERY and then crashed before its final step. The finance reports at 07:00 will fail if the database is still unavailable.',
      objective: 'Bring ReportingDB online with the data it already has. There are no further backups to apply.',
      ticket: { id: 'FIN-0415', from: 'SQL Agent alert', priority: 'P2', symptom: "Job 'ReportingDB nightly refresh' failed at step 3 of 3. Reports: Database 'ReportingDB' cannot be opened. It is in the middle of a restore." },
      learn: {
        concept: 'A database restored WITH NORECOVERY waits in the RESTORING state for more backups. RESTORE DATABASE name WITH RECOVERY, with no FROM clause, ends the restore sequence and brings it online.',
        example: 'SELECT name, state_desc FROM sys.databases;\nRESTORE DATABASE Sales WITH RECOVERY;'
      },
      diagnose: {
        q: 'Why did the job leave ReportingDB in RESTORING?',
        options: ['Its restore step used NORECOVERY and the step that recovers the database never ran', 'The database is corrupt', 'SIMPLE recovery databases always stay RESTORING'],
        answer: 0,
        because: 'NORECOVERY keeps a database waiting so more backups can be applied. Only a final WITH RECOVERY brings it online, and that was the step that never ran.'
      },
      hints: [
        "Check the state: `SELECT name, state_desc FROM sys.databases;`",
        'No backup file is needed: the data is already restored, only the recovery step is missing.',
        'Run `RESTORE DATABASE ReportingDB WITH RECOVERY;`'
      ],
      success: [{ type: 'db_state', label: 'ReportingDB is ONLINE', db: 'ReportingDB', equals: 'ONLINE' }],
      solution: 'RESTORE DATABASE ReportingDB WITH RECOVERY;',
      debrief: 'Once recovered, no more backups can be applied to this restore sequence, which is fine for a reporting copy that is rebuilt every night. The job also needs fixing, so add an alert on its failure.'
    },
    {
      id: 'ms-h-web-sysadmin', engine: 'mssql', level: 3, ch: 'ms-c1',
      title: 'The website is a server admin',
      story: 'While checking the server you notice that halcyon_web, the login the customer billing portal uses, is in the sysadmin server role. It has no user in BillingDB at all: sysadmin members act as dbo in every database, so it never needed one.',
      objective: 'Give halcyon_web a user in BillingDB that can read and write data, then remove it from sysadmin. Do this in an order that never leaves the portal without access to BillingDB.',
      ticket: { id: 'FIN-0419', from: 'Your own finding', priority: 'P2', symptom: 'halcyon_web is sysadmin on SQLPROD01. Any SQL injection in the portal would control the whole instance.' },
      learn: {
        concept: 'Members of sysadmin can do anything on the instance and are mapped to dbo in every database. An application login should have a database user with only the roles it needs, and no server roles.',
        example: "SELECT IS_SRVROLEMEMBER('sysadmin', 'app_login');\nUSE Sales; CREATE USER app_login FOR LOGIN app_login;\nALTER ROLE db_datareader ADD MEMBER app_login;\nALTER SERVER ROLE sysadmin DROP MEMBER app_login;"
      },
      diagnose: {
        q: 'You remove halcyon_web from sysadmin first, before creating its database user. What happens to the portal?',
        options: ['It loses access to BillingDB until a user is created for the login', 'Nothing, because the login keeps its dbo mapping', 'SQL Server refuses to remove the role'],
        answer: 0,
        because: 'Without sysadmin, the login has no mapping into BillingDB, so the portal\'s next connection fails. Create the user and grant its roles first, then remove sysadmin.'
      },
      hints: [
        "Check with `SELECT IS_SRVROLEMEMBER('sysadmin', 'halcyon_web');` and look at BillingDB's users in sys.database_principals.",
        'In BillingDB: CREATE USER ... FOR LOGIN, then add it to db_datareader and db_datawriter. Then ALTER SERVER ROLE sysadmin DROP MEMBER.',
        'Run `USE BillingDB; CREATE USER halcyon_web FOR LOGIN halcyon_web; ALTER ROLE db_datareader ADD MEMBER halcyon_web; ALTER ROLE db_datawriter ADD MEMBER halcyon_web; ALTER SERVER ROLE sysadmin DROP MEMBER halcyon_web;`'
      ],
      success: [
        { type: 'user_mapped', label: 'BillingDB has a user mapped to halcyon_web', db: 'BillingDB', user: 'halcyon_web', login: 'halcyon_web' },
        { type: 'db_role', label: 'It can read invoices (db_datareader)', db: 'BillingDB', role: 'db_datareader', user: 'halcyon_web', expect: true },
        { type: 'db_role', label: 'It can write invoices (db_datawriter)', db: 'BillingDB', role: 'db_datawriter', user: 'halcyon_web', expect: true },
        { type: 'db_role', label: 'It is not db_owner', db: 'BillingDB', role: 'db_owner', user: 'halcyon_web', expect: false },
        { type: 'server_role', label: 'halcyon_web is no longer sysadmin', role: 'sysadmin', login: 'halcyon_web', expect: false },
        { type: 'server_role', label: 'Your own login is still sysadmin', role: 'sysadmin', login: 'CORP\\dba', expect: true }
      ],
      solution: 'USE BillingDB;\nCREATE USER halcyon_web FOR LOGIN halcyon_web;\nALTER ROLE db_datareader ADD MEMBER halcyon_web;\nALTER ROLE db_datawriter ADD MEMBER halcyon_web;\nALTER SERVER ROLE sysadmin DROP MEMBER halcyon_web;\nUSE master;',
      debrief: 'The portal now reaches only BillingDB, with row-level rights. Order matters for live systems: grant the narrow access first, test it, and only then take the broad access away.'
    }
  );

  CHAPTERS.postgres.push({
    id: 'pg-c5', n: 5, name: 'Peak season', topic: 'Partitioning, JSONB, materialized views, index health and timeouts',
    intro: 'December. Parcel volume has tripled, the scan history is growing by a million rows a week, and the database that coped in October is struggling. Priya gives you the week to get ahead of it before the Christmas peak.',
    outro: 'Chapter 5 complete. Old scans leave by dropping a partition instead of a million-row DELETE, hazardous-goods lookups and the hub dashboard read prepared structures, a broken index is working again, and a runaway report can no longer hold the database hostage. Next: the data itself.',
    seed: `
CREATE TABLE scan_events (id bigint NOT NULL, tracking_no text NOT NULL, hub text NOT NULL, scanned_at timestamptz NOT NULL);
INSERT INTO scan_events SELECT g, 'HF-' || (300000 + g % 20000), (ARRAY['MIL','FRA','LYS','BCN'])[1 + g % 4], timestamptz '2026-10-01 00:00+00' + (g % 92) * interval '1 day' + (g % 1440) * interval '1 min' FROM generate_series(1, 30000) AS g;
CREATE TABLE parcels (id integer PRIMARY KEY, tracking_no text NOT NULL, attrs jsonb NOT NULL);
INSERT INTO parcels SELECT g, 'HF-' || (300000 + g), jsonb_build_object('hazmat', g % 120 = 0, 'temp', CASE WHEN g % 7 = 0 THEN 'chilled' ELSE 'ambient' END, 'weight_kg', g % 40) FROM generate_series(1, 80000) AS g;
CREATE INDEX parcels_tracking_idx ON parcels (tracking_no);
ANALYZE parcels;
UPDATE pg_index SET indisvalid = false WHERE indexrelid = 'parcels_tracking_idx'::regclass;
CREATE ROLE reporting LOGIN;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO reporting;
`
  });

  CHAPTERS.postgres.push({
    id: 'pg-c6', n: 6, name: 'Data you can trust', topic: 'Constraints on live tables, de-duplication, upserts and recursive queries',
    intro: 'Halcyon is signing its first enterprise customer, and their auditors want proof that the data is clean and stays clean. Lena from Finance has a list of everything the auditors found.',
    outro: 'Chapter 6 complete. Bad weights can no longer get in, duplicate contacts are gone and cannot come back, the nightly rate import updates instead of failing, and you can answer "what is affected if a hub goes down" with one query. Next: someone has been changing prices.',
    seed: `
CREATE TABLE packages (id integer PRIMARY KEY, tracking_no text NOT NULL, weight_kg numeric(8,2));
INSERT INTO packages SELECT g, 'HF-' || (400000 + g), CASE WHEN g % 97 = 0 THEN 0 ELSE 0.5 + (g % 30) END FROM generate_series(1, 5000) AS g;
CREATE TABLE manifest (tracking_no text PRIMARY KEY, declared_weight_kg numeric(8,2) NOT NULL);
INSERT INTO manifest SELECT 'HF-' || (400000 + g), 1.25 + (g % 30) FROM generate_series(1, 5000) AS g WHERE g % 97 = 0;
CREATE TABLE customer_contacts (id integer PRIMARY KEY, customer_id integer NOT NULL, email text NOT NULL, created_at timestamptz NOT NULL);
INSERT INTO customer_contacts SELECT g, 1 + g % 900, 'contact' || (g % 900) || '@client.example', timestamptz '2026-01-01 00:00+00' + g * interval '1 hour' FROM generate_series(1, 900) AS g;
INSERT INTO customer_contacts SELECT 900 + g, 1 + g % 900, upper('contact' || (g % 900)) || '@Client.example', timestamptz '2026-06-01 00:00+00' + g * interval '1 hour' FROM generate_series(1, 900) AS g WHERE g % 3 = 0;
CREATE TABLE lane_rates (lane text PRIMARY KEY, rate_eur numeric(10,2) NOT NULL, updated_at timestamptz NOT NULL DEFAULT '2026-11-01 00:00+00');
INSERT INTO lane_rates (lane, rate_eur) VALUES ('MIL-FRA', 410.00), ('MIL-LYS', 365.00), ('FRA-BCN', 720.00), ('LYS-BCN', 455.00), ('BCN-MIL', 690.00);
CREATE TABLE rates_staging (lane text NOT NULL, rate_eur numeric(10,2) NOT NULL);
INSERT INTO rates_staging VALUES ('MIL-FRA', 425.00), ('FRA-BCN', 735.00), ('MIL-VIE', 515.00), ('VIE-PRG', 280.00);
CREATE TABLE routes (from_hub text NOT NULL, to_hub text NOT NULL, PRIMARY KEY (from_hub, to_hub));
INSERT INTO routes VALUES ('MIL', 'FRA'), ('MIL', 'LYS'), ('FRA', 'AMS'), ('FRA', 'PRG'), ('LYS', 'BCN'), ('BCN', 'MAD'), ('AMS', 'CPH'), ('VIE', 'PRG'), ('VIE', 'BUD'), ('MAD', 'LIS');
`
  });

  CHAPTERS.postgres.push({
    id: 'pg-c7', n: 7, name: 'Incident File: Who changed the prices?', topic: 'Audit triggers and SECURITY DEFINER done safely',
    intro: 'A customer disputes an invoice: the Milan to Frankfurt lane was billed at 900 euros, but their contract says 410. The rate is 410 again today. Somebody changed it and changed it back, and nothing recorded who.',
    outro: 'Incident file closed. Every rate change is now recorded by a trigger the pricing team cannot bypass or edit, and support can unlock accounts through one narrow function instead of write access to the customers table. The pattern in both: grant a capability, not a table.',
    seed: `
CREATE TABLE lane_rates (lane text PRIMARY KEY, rate_eur numeric(10,2) NOT NULL);
INSERT INTO lane_rates VALUES ('MIL-FRA', 410.00), ('MIL-LYS', 365.00), ('FRA-BCN', 720.00), ('LYS-BCN', 455.00);
CREATE TABLE customers (id integer PRIMARY KEY, name text NOT NULL, locked boolean NOT NULL DEFAULT false, failed_logins integer NOT NULL DEFAULT 0);
INSERT INTO customers SELECT g, 'Customer ' || g, g % 25 = 0, CASE WHEN g % 25 = 0 THEN 5 ELSE 0 END FROM generate_series(1, 200) AS g;
CREATE ROLE pricing_team NOLOGIN;
GRANT SELECT, UPDATE ON lane_rates TO pricing_team;
CREATE ROLE support NOLOGIN;
GRANT SELECT ON customers TO support;
CREATE ROLE halcyon_app NOLOGIN;
GRANT SELECT ON customers, lane_rates TO halcyon_app;
`
  });

  campaign.postgres.push(
    {
      id: 'pg-h-partition', engine: 'postgres', level: 5, ch: 'pg-c5',
      title: 'Retention without the pain',
      story: 'Policy says scan history is kept for two months. Today the cleanup job runs `DELETE FROM scan_events WHERE scanned_at < ...` every night, which takes hours at peak and leaves the table bloated. October is now outside the window.',
      objective: "Turn scan_events into a table partitioned by month on scanned_at, keeping the name scan_events, with partitions for November 2026, December 2026 and January 2027. Keep every scan from November and December, and none from October.",
      ticket: { id: 'HAL-3501', from: 'Priya, CTO', priority: 'P2', symptom: 'The nightly scan cleanup ran until 09:40 and blocked the hub dashboards. There has to be a better way to throw old data away.' },
      learn: {
        concept: 'Declarative partitioning splits one logical table into child tables by a key such as a date range. Queries and inserts use the parent; old data leaves by dropping or detaching a whole partition, which is a quick metadata change instead of deleting rows one by one.',
        example: "CREATE TABLE events (id bigint, at timestamptz NOT NULL) PARTITION BY RANGE (at);\nCREATE TABLE events_2026_11 PARTITION OF events FOR VALUES FROM ('2026-11-01') TO ('2026-12-01');\nDROP TABLE events_2026_09;   -- retention: instant"
      },
      diagnose: {
        q: 'Why is dropping a monthly partition better than a nightly DELETE for retention?',
        options: ['It removes a whole month at once as a metadata change, with no row-by-row deletes and no dead rows left for VACUUM', 'DELETE cannot remove more than one month', 'Partitions are compressed automatically'],
        answer: 0,
        because: 'A DELETE visits and marks every old row, writes it all to the WAL and leaves dead rows that VACUUM must clean up later. Dropping a partition releases its whole file.'
      },
      hints: [
        'An existing table cannot be switched to partitioned in place. Rename it, create the new partitioned scan_events, then copy the rows you keep.',
        "Use CREATE TABLE scan_events (LIKE scan_events_old) PARTITION BY RANGE (scanned_at); then one CREATE TABLE ... PARTITION OF ... FOR VALUES FROM ... TO ... per month.",
        "Run `ALTER TABLE scan_events RENAME TO scan_events_old;` `CREATE TABLE scan_events (LIKE scan_events_old) PARTITION BY RANGE (scanned_at);` three `CREATE TABLE scan_events_2026_11 PARTITION OF scan_events FOR VALUES FROM ('2026-11-01') TO ('2026-12-01');` statements (for 2026-11, 2026-12 and 2027-01), `INSERT INTO scan_events SELECT * FROM scan_events_old WHERE scanned_at >= '2026-11-01';` and `DROP TABLE scan_events_old;`"
      ],
      success: [
        { type: 'scalar_equals', label: 'scan_events is a partitioned table', sql: "SELECT coalesce((SELECT relkind::text FROM pg_class WHERE relname = 'scan_events' AND relnamespace = 'public'::regnamespace), 'none')", equals: 'p', failReason: 'scan_events is not a partitioned table yet.' },
        { type: 'scalar_equals', label: 'Every November and December scan is kept', sql: "SELECT count(*) FROM scan_events WHERE scanned_at >= '2026-11-01 00:00+00' AND scanned_at < '2027-01-01 00:00+00'", equals: 19886, failReason: 'Some November or December scans are missing.' },
        { type: 'scalar_equals', label: 'October is gone', sql: "SELECT count(*) FROM scan_events WHERE scanned_at < '2026-11-01 00:00+00'", equals: 0, failReason: 'Scans from before November are still there.' },
        { type: 'behaves', label: 'January scans already have a partition to go to', steps: ["INSERT INTO scan_events VALUES (999999, 'HF-1', 'MIL', '2027-01-15 08:00+00')"], sql: "SELECT count(*) FROM scan_events WHERE id = 999999", equals: 1, failReason: 'A scan dated January 2027 cannot be inserted: no partition covers it.' },
        { type: 'scalar_equals', label: 'The old unpartitioned copy has been removed', sql: "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname LIKE 'scan_events%' AND NOT c.relispartition", equals: 0, failReason: 'An ordinary (unpartitioned) scan_events table is still in public.' }
      ],
      solution: [
        'ALTER TABLE scan_events RENAME TO scan_events_old;',
        'CREATE TABLE scan_events (LIKE scan_events_old) PARTITION BY RANGE (scanned_at);',
        "CREATE TABLE scan_events_2026_11 PARTITION OF scan_events FOR VALUES FROM ('2026-11-01 00:00+00') TO ('2026-12-01 00:00+00');",
        "CREATE TABLE scan_events_2026_12 PARTITION OF scan_events FOR VALUES FROM ('2026-12-01 00:00+00') TO ('2027-01-01 00:00+00');",
        "CREATE TABLE scan_events_2027_01 PARTITION OF scan_events FOR VALUES FROM ('2027-01-01 00:00+00') TO ('2027-02-01 00:00+00');",
        "INSERT INTO scan_events SELECT * FROM scan_events_old WHERE scanned_at >= '2026-11-01 00:00+00';",
        'DROP TABLE scan_events_old;'
      ],
      debrief: 'From now on retention is `DROP TABLE scan_events_2026_11;` on 1 January, and a job creates next month\'s partition ahead of time. A row with no matching partition is rejected, so create partitions early or add a DEFAULT partition. On a busy production table you would copy in batches or use logical replication rather than one INSERT.'
    },
    {
      id: 'pg-h-jsonb', engine: 'postgres', level: 5, ch: 'pg-c5',
      title: 'Dangerous goods, quickly',
      story: 'Parcel attributes are stored as JSONB: hazmat, temperature class, weight. Customs checks run `SELECT id FROM parcels WHERE attrs @> \'{"hazmat": true}\';` hundreds of times an hour, and each one reads all 80,000 parcels.',
      objective: 'Make the hazardous-goods containment query use an index.',
      ticket: { id: 'HAL-3504', from: 'Customs desk', priority: 'P2', symptom: 'The dangerous-goods screen takes several seconds per border crossing during the peak.' },
      learn: {
        concept: 'A B-tree index cannot answer JSONB containment (@>). A GIN index stores the keys and values inside each document. The jsonb_path_ops operator class is smaller and faster for @> queries; the default jsonb_ops also supports key-existence operators such as ?.',
        example: "CREATE INDEX docs_body_gin ON docs USING gin (body jsonb_path_ops);\nEXPLAIN SELECT * FROM docs WHERE body @> '{\"status\": \"open\"}';"
      },
      diagnose: {
        q: 'Why would a normal B-tree index on attrs not help this query?',
        options: ['B-tree indexes compare whole values; they cannot find documents that contain a key-value pair', 'JSONB columns cannot be indexed at all', 'The planner never uses indexes for JSONB'],
        answer: 0,
        because: 'Containment asks "which documents include this fragment", which needs an index over the pieces inside each document. That is what GIN provides.'
      },
      hints: [
        'EXPLAIN the query: Seq Scan with a Filter on attrs @> ...',
        'The index method is GIN; the jsonb_path_ops operator class suits @> queries.',
        'Run `CREATE INDEX parcels_attrs_gin ON parcels USING gin (attrs jsonb_path_ops);`'
      ],
      success: [
        { type: 'scalar_equals', label: 'A GIN index exists on parcels.attrs', sql: "SELECT count(*) > 0 FROM pg_indexes WHERE tablename = 'parcels' AND indexdef ILIKE '%USING gin%attrs%'", equals: 'true', failReason: 'No GIN index on parcels.attrs.' },
        { type: 'plan_uses_index', label: 'The hazmat query uses an index', query: "SELECT id FROM parcels WHERE attrs @> '{\"hazmat\": true}'" }
      ],
      solution: ['CREATE INDEX parcels_attrs_gin ON parcels USING gin (attrs jsonb_path_ops);'],
      debrief: 'GIN indexes are slower to update than B-trees, which matters on write-heavy tables. If one attribute is queried constantly, an expression index on (attrs->>\'hazmat\') or a real column can be smaller still.'
    },
    {
      id: 'pg-h-matview', engine: 'postgres', level: 5, ch: 'pg-c5',
      title: 'A dashboard that does not hurt',
      story: 'The hub dashboard runs `SELECT hub, scanned_at::date AS day, count(*) AS scans FROM scan_events GROUP BY 1, 2;` every 30 seconds for every open browser. Ops managers accept figures up to 15 minutes old.',
      objective: 'Create a materialized view named hub_daily with the columns hub, day and scans from that query, and make it possible to refresh it with REFRESH MATERIALIZED VIEW CONCURRENTLY so the dashboard never waits on a refresh.',
      ticket: { id: 'HAL-3508', from: 'Hub operations', priority: 'P3', symptom: 'Every morning when all hubs open the dashboard, the scan database slows down for everyone.' },
      learn: {
        concept: 'A materialized view stores a query\'s result as a table you can index. REFRESH MATERIALIZED VIEW rebuilds it while blocking readers; REFRESH ... CONCURRENTLY lets readers continue but requires a unique index on the view.',
        example: 'CREATE MATERIALIZED VIEW daily_totals AS SELECT day, sum(amount) AS total FROM sales GROUP BY day;\nCREATE UNIQUE INDEX ON daily_totals (day);\nREFRESH MATERIALIZED VIEW CONCURRENTLY daily_totals;'
      },
      diagnose: {
        q: 'You create the view and run REFRESH MATERIALIZED VIEW CONCURRENTLY hub_daily. It fails. Why?',
        options: ['A concurrent refresh needs a unique index on the materialized view to match old and new rows', 'Materialized views cannot be refreshed while the base table changes', 'CONCURRENTLY only works on partitioned tables'],
        answer: 0,
        because: 'A concurrent refresh computes the new result and applies only the differences, so it must identify each row. That takes a unique index covering every row; here (hub, day).'
      },
      hints: [
        'CREATE MATERIALIZED VIEW hub_daily AS followed by the dashboard query.',
        'Each (hub, day) pair appears once in the result, so a unique index on those two columns is possible.',
        'Run `CREATE MATERIALIZED VIEW hub_daily AS SELECT hub, scanned_at::date AS day, count(*) AS scans FROM scan_events GROUP BY 1, 2;` then `CREATE UNIQUE INDEX hub_daily_key ON hub_daily (hub, day);`'
      ],
      success: [
        { type: 'scalar_equals', label: 'hub_daily is a materialized view', sql: "SELECT coalesce((SELECT relkind::text FROM pg_class WHERE relname = 'hub_daily'), 'none')", equals: 'm', failReason: 'There is no materialized view named hub_daily.' },
        { type: 'scalar_equals', label: 'It holds the same figures as the live query', sql: "SELECT count(*) FROM ((SELECT hub, day, scans FROM hub_daily EXCEPT SELECT hub, scanned_at::date, count(*) FROM scan_events GROUP BY 1, 2) UNION ALL (SELECT hub, scanned_at::date, count(*) FROM scan_events GROUP BY 1, 2 EXCEPT SELECT hub, day, scans FROM hub_daily)) d", equals: 0, failReason: 'hub_daily does not match the dashboard query (check the columns hub, day, scans).' },
        { type: 'behaves', label: 'It can be refreshed concurrently', steps: ['REFRESH MATERIALIZED VIEW CONCURRENTLY hub_daily'], sql: 'SELECT true', equals: 'true' }
      ],
      solution: ['CREATE MATERIALIZED VIEW hub_daily AS SELECT hub, scanned_at::date AS day, count(*) AS scans FROM scan_events GROUP BY 1, 2;', 'CREATE UNIQUE INDEX hub_daily_key ON hub_daily (hub, day);'],
      debrief: 'Schedule the refresh every few minutes (cron, pg_cron or the app scheduler) and point the dashboard at hub_daily. The trade-off is freshness: the figures are as old as the last refresh, which the business agreed to.'
    },
    {
      id: 'pg-h-invalid-index', engine: 'postgres', level: 5, ch: 'pg-c5',
      title: 'The index that is there but is not',
      story: 'Tracking lookups on parcels are slow again, yet \\di clearly lists parcels_tracking_idx. Last night someone ran CREATE INDEX CONCURRENTLY to rebuild it, the session was killed halfway, and nobody checked the result.',
      objective: 'Find the index PostgreSQL is not using because it is invalid, and repair it without blocking writes to parcels, so tracking lookups use it again.',
      ticket: { id: 'HAL-3511', from: 'Tomás, developer', priority: 'P2', symptom: '\\di shows parcels_tracking_idx, but EXPLAIN for a tracking lookup says Seq Scan. How can both be true?' },
      learn: {
        concept: 'When CREATE INDEX CONCURRENTLY or REINDEX CONCURRENTLY fails, it leaves an index marked INVALID: it still exists, still costs writes, but the planner ignores it. pg_index.indisvalid shows it. REINDEX INDEX CONCURRENTLY rebuilds it without blocking writes.',
        example: 'SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;\nREINDEX INDEX CONCURRENTLY some_index;'
      },
      diagnose: {
        q: 'Why does the planner ignore an index that \\di lists?',
        options: ['It is marked invalid after a failed concurrent build, so it may be incomplete', 'The planner only uses indexes created in the last hour', '\\di lists indexes from other databases'],
        answer: 0,
        because: 'A concurrent build that did not finish may be missing rows, so PostgreSQL never trusts it for queries. It keeps maintaining it on writes until it is rebuilt or dropped.'
      },
      hints: [
        'Query pg_index for indexes where indisvalid is false.',
        'Rebuild that one index with REINDEX, choosing the option that does not block writes.',
        'Run `REINDEX INDEX CONCURRENTLY parcels_tracking_idx;` and EXPLAIN a tracking lookup again.'
      ],
      success: [
        { type: 'scalar_equals', label: 'No invalid indexes remain', sql: 'SELECT count(*) FROM pg_index WHERE NOT indisvalid', equals: 0, failReason: 'An invalid index is still present.' },
        { type: 'plan_uses_index', label: 'Tracking lookups use an index again', query: "SELECT * FROM parcels WHERE tracking_no = 'HF-342817'" }
      ],
      solution: ['REINDEX INDEX CONCURRENTLY parcels_tracking_idx;'],
      debrief: 'Dropping and recreating the index also works, but plain CREATE INDEX blocks writes while it builds. After any concurrent build or reindex, check pg_index.indisvalid. A monitoring query for invalid indexes is worth adding to the daily checks.'
    },
    {
      id: 'pg-h-timeouts', engine: 'postgres', level: 3, ch: 'pg-c5',
      title: 'The report that never ends',
      story: 'Twice this week someone in Finance opened a transaction in their reporting tool, ran a huge query and went home. One query ran for six hours; the open transaction stopped VACUUM cleaning up all night. Both came from the reporting login.',
      objective: 'For the reporting role only, cancel any statement that runs longer than 30 seconds and end any session that sits idle inside a transaction for more than 5 minutes.',
      ticket: { id: 'HAL-3514', from: 'Lena, Finance', priority: 'P3', symptom: 'Sorry about last night. Can the database stop us from doing that by accident?' },
      learn: {
        concept: 'Settings can be attached to a role with ALTER ROLE ... SET; they apply to every new session of that role. statement_timeout cancels long statements; idle_in_transaction_session_timeout ends sessions left idle inside an open transaction.',
        example: "ALTER ROLE analyst SET statement_timeout = '60s';\nALTER ROLE analyst SET idle_in_transaction_session_timeout = '10min';\nSELECT setconfig FROM pg_db_role_setting WHERE setrole = 'analyst'::regrole;"
      },
      diagnose: {
        q: 'Why set these on the reporting role rather than for the whole server?',
        options: ['Other workloads, such as nightly maintenance or migrations, legitimately run long statements', 'Server-wide timeouts are not allowed', 'Role settings apply only to superusers'],
        answer: 0,
        because: 'A global 30-second limit would also cancel backups, index builds and data migrations. Scoping it to the role that causes the problem fixes it without side effects.'
      },
      hints: [
        'Two ALTER ROLE reporting SET ... statements.',
        "The settings are statement_timeout and idle_in_transaction_session_timeout. Check them in pg_db_role_setting.",
        "Run `ALTER ROLE reporting SET statement_timeout = '30s';` and `ALTER ROLE reporting SET idle_in_transaction_session_timeout = '5min';`"
      ],
      success: [
        { type: 'scalar_equals', label: 'reporting has a 30-second statement timeout', sql: "SELECT coalesce((SELECT 'statement_timeout=30s' = ANY (setconfig) FROM pg_db_role_setting WHERE setrole = 'reporting'::regrole AND setdatabase = 0), false)", equals: 'true', failReason: "reporting does not have statement_timeout = '30s'." },
        { type: 'scalar_equals', label: 'reporting sessions idle in a transaction end after 5 minutes', sql: "SELECT coalesce((SELECT 'idle_in_transaction_session_timeout=5min' = ANY (setconfig) FROM pg_db_role_setting WHERE setrole = 'reporting'::regrole AND setdatabase = 0), false)", equals: 'true', failReason: "reporting does not have idle_in_transaction_session_timeout = '5min'." },
        { type: 'scalar_equals', label: 'No other role or the whole database was changed', sql: "SELECT count(*) FROM pg_db_role_setting WHERE setrole <> 'reporting'::regrole", equals: 0, failReason: 'Settings were added for other roles or the whole database.' }
      ],
      solution: ["ALTER ROLE reporting SET statement_timeout = '30s';", "ALTER ROLE reporting SET idle_in_transaction_session_timeout = '5min';"],
      debrief: 'Role settings apply to new sessions, so the reporting tool must reconnect. A user can still override them with SET in their own session; they are guard rails, not a security control.'
    },
    {
      id: 'pg-h-not-valid', engine: 'postgres', level: 4, ch: 'pg-c6',
      title: 'Zero-kilogram parcels',
      story: 'The auditors found packages recorded with a weight of 0 kg, which breaks fuel-surcharge billing. The packages table is written to constantly, and validating a new CHECK constraint against every row takes a lock the warehouse cannot afford. The customs manifest has the declared weight of each bad package.',
      objective: 'Make the database reject any new package without a positive weight straight away, correct the existing zero weights from manifest.declared_weight_kg, and then mark the constraint as validated for all rows. Name the constraint packages_weight_positive.',
      ticket: { id: 'HAL-3601', from: 'Lena, Finance', priority: 'P2', symptom: 'Audit point 4: 51 packages with weight 0.00. Fuel surcharge cannot be computed. Please fix and prevent.' },
      learn: {
        concept: 'ADD CONSTRAINT ... NOT VALID starts checking new and updated rows immediately but skips existing ones, so it needs only a brief lock. Later, VALIDATE CONSTRAINT scans the old rows with a lighter lock that does not block normal reads and writes.',
        example: 'ALTER TABLE t ADD CONSTRAINT t_qty_positive CHECK (qty > 0) NOT VALID;\n-- fix old rows\nALTER TABLE t VALIDATE CONSTRAINT t_qty_positive;'
      },
      diagnose: {
        q: 'You run VALIDATE CONSTRAINT before fixing the old rows. What happens?',
        options: ['It fails because existing rows violate the check, and the constraint stays NOT VALID', 'It succeeds and deletes the violating rows', 'It succeeds and ignores rows inserted before the constraint'],
        answer: 0,
        because: 'Validation proves every existing row satisfies the check. Until the zero weights are corrected it fails with "is violated by some row", while still protecting new rows.'
      },
      hints: [
        'Three steps: ADD CONSTRAINT ... CHECK (weight_kg > 0) NOT VALID, an UPDATE from manifest, then VALIDATE CONSTRAINT.',
        'UPDATE packages p SET weight_kg = m.declared_weight_kg FROM manifest m WHERE m.tracking_no = p.tracking_no AND p.weight_kg = 0',
        'Run `ALTER TABLE packages ADD CONSTRAINT packages_weight_positive CHECK (weight_kg > 0) NOT VALID;` then the UPDATE above, then `ALTER TABLE packages VALIDATE CONSTRAINT packages_weight_positive;`'
      ],
      success: [
        { type: 'scalar_equals', label: 'packages_weight_positive exists and is validated', sql: "SELECT coalesce((SELECT convalidated FROM pg_constraint WHERE conname = 'packages_weight_positive' AND conrelid = 'packages'::regclass), false)", equals: 'true', failReason: 'packages_weight_positive is missing or still NOT VALID.' },
        { type: 'behaves', label: 'A new zero-weight package is rejected', steps: ["INSERT INTO packages VALUES (99999, 'HF-TEST', 0)"], expectError: 'packages_weight_positive', failReason: 'A package with weight 0 could still be inserted.' },
        { type: 'scalar_equals', label: 'The bad weights now match the manifest', sql: 'SELECT count(*) FROM packages p JOIN manifest m USING (tracking_no) WHERE p.weight_kg <> m.declared_weight_kg', equals: 0, failReason: 'Some corrected weights do not match manifest.declared_weight_kg.' },
        { type: 'scalar_equals', label: 'All 5,000 packages are still there', sql: 'SELECT count(*) FROM packages', equals: 5000, failReason: 'Packages were deleted instead of corrected.' }
      ],
      solution: ['ALTER TABLE packages ADD CONSTRAINT packages_weight_positive CHECK (weight_kg > 0) NOT VALID;', 'UPDATE packages p SET weight_kg = m.declared_weight_kg FROM manifest m WHERE m.tracking_no = p.tracking_no AND p.weight_kg = 0;', 'ALTER TABLE packages VALIDATE CONSTRAINT packages_weight_positive;'],
      debrief: 'NULL weights still pass a CHECK (NULL > 0 is unknown, not false). If a weight is mandatory, add NOT NULL as well; on large tables, a validated CHECK (weight_kg IS NOT NULL) lets SET NOT NULL skip its full-table scan.'
    },
    {
      id: 'pg-h-dedupe', engine: 'postgres', level: 4, ch: 'pg-c6',
      title: 'The same contact, twice',
      story: 'A CRM import in June added contacts again with different capitalisation, so 300 customers have two rows for the same address. Invoices go out twice. The newest row is the one to keep (it has the CRM\'s current details).',
      objective: 'For each customer, keep only the newest row per email address compared case-insensitively, delete the older duplicates, and make the database refuse a duplicate (customer_id, lower(email)) from now on.',
      ticket: { id: 'HAL-3604', from: 'Lena, Finance', priority: 'P2', symptom: 'Audit point 7: duplicate billing contacts. Client complaints about receiving every invoice twice.' },
      learn: {
        concept: 'Window functions number rows within groups without collapsing them. row_number() OVER (PARTITION BY key ORDER BY created_at DESC) gives 1 to the newest row of each group; every row numbered above 1 is a duplicate.',
        example: "DELETE FROM t WHERE id IN (\n  SELECT id FROM (SELECT id, row_number() OVER (PARTITION BY k ORDER BY created_at DESC) AS rn FROM t) x WHERE rn > 1);"
      },
      diagnose: {
        q: 'Why must the unique index be on lower(email) rather than on email?',
        options: ['The duplicates differ only in capitalisation, so a plain unique index on email would allow them', 'Unique indexes cannot be created on text', 'lower() makes the index smaller'],
        answer: 0,
        because: 'contact12@client.example and CONTACT12@Client.example are different strings, so a unique index on email accepts both. Indexing lower(email) treats them as equal.'
      },
      hints: [
        'Group by customer_id and lower(email); order each group by created_at descending.',
        'Delete rows whose row_number() is greater than 1, then CREATE UNIQUE INDEX ... ON customer_contacts (customer_id, lower(email)).',
        'Run `DELETE FROM customer_contacts WHERE id IN (SELECT id FROM (SELECT id, row_number() OVER (PARTITION BY customer_id, lower(email) ORDER BY created_at DESC) AS rn FROM customer_contacts) x WHERE rn > 1);` then `CREATE UNIQUE INDEX customer_contacts_email_key ON customer_contacts (customer_id, lower(email));`'
      ],
      success: [
        { type: 'scalar_equals', label: 'No duplicate contacts remain', sql: 'SELECT count(*) FROM (SELECT customer_id, lower(email) FROM customer_contacts GROUP BY 1, 2 HAVING count(*) > 1) d', equals: 0, failReason: 'Duplicate (customer, email) pairs remain.' },
        { type: 'scalar_equals', label: 'One contact per customer is kept', sql: 'SELECT count(*) FROM customer_contacts', equals: 900, failReason: 'There should be exactly 900 contacts left, one per customer.' },
        { type: 'scalar_equals', label: 'The newest row of each pair was kept', sql: "SELECT count(*) FROM customer_contacts WHERE id <= 900 AND (id % 900) % 3 = 0", equals: 0, failReason: 'Older rows were kept instead of the newer June imports.' },
        { type: 'behaves', label: 'A duplicate in different capitalisation is rejected', steps: ["INSERT INTO customer_contacts VALUES (99999, 2, 'CONTACT1@client.EXAMPLE', now())"], expectError: 'duplicate key', failReason: 'A duplicate contact differing only in case could still be inserted.' }
      ],
      solution: ['DELETE FROM customer_contacts WHERE id IN (SELECT id FROM (SELECT id, row_number() OVER (PARTITION BY customer_id, lower(email) ORDER BY created_at DESC) AS rn FROM customer_contacts) x WHERE rn > 1);', 'CREATE UNIQUE INDEX customer_contacts_email_key ON customer_contacts (customer_id, lower(email));'],
      debrief: 'Run the SELECT part on its own first and check the count before deleting. In production, delete inside a transaction, compare the reported row count with what you expected, and only then COMMIT.'
    },
    {
      id: 'pg-h-upsert', engine: 'postgres', level: 4, ch: 'pg-c6',
      title: 'The import that fails on Mondays',
      story: 'Every night the new freight rates land in rates_staging and a job runs `INSERT INTO lane_rates SELECT ...`. Whenever a lane already exists it fails with a duplicate-key error and the whole import is lost. Lanes that are not in the file must keep their current rate.',
      objective: 'Load rates_staging into lane_rates in one statement: insert new lanes, update the rate (and updated_at) of lanes that already exist, and leave lanes that are not in staging unchanged.',
      ticket: { id: 'HAL-3607', from: 'Pricing team', priority: 'P2', symptom: 'ERROR: duplicate key value violates unique constraint "lane_rates_pkey" — and then none of the new lanes were loaded either.' },
      learn: {
        concept: 'INSERT ... ON CONFLICT (key) DO UPDATE is PostgreSQL\'s upsert. When an inserted row would violate the unique key, it updates the existing row instead. EXCLUDED refers to the row that was proposed for insertion.',
        example: 'INSERT INTO stock (sku, qty) SELECT sku, qty FROM stock_feed\nON CONFLICT (sku) DO UPDATE SET qty = EXCLUDED.qty;'
      },
      diagnose: {
        q: 'Why is one INSERT ... ON CONFLICT better than "UPDATE existing, then INSERT missing" as two statements?',
        options: ['It is a single atomic statement, so a row inserted by someone else between two steps cannot make it fail', 'UPDATE cannot read from another table', 'Two statements always lock the whole database'],
        answer: 0,
        because: 'With two statements, another session can insert a lane between your UPDATE and INSERT, and the INSERT fails again. ON CONFLICT resolves each row atomically.'
      },
      hints: [
        'INSERT INTO lane_rates (lane, rate_eur, updated_at) SELECT lane, rate_eur, now() FROM rates_staging ...',
        'Add ON CONFLICT (lane) DO UPDATE SET rate_eur = EXCLUDED.rate_eur, updated_at = EXCLUDED.updated_at',
        'Run `INSERT INTO lane_rates (lane, rate_eur, updated_at) SELECT lane, rate_eur, now() FROM rates_staging ON CONFLICT (lane) DO UPDATE SET rate_eur = EXCLUDED.rate_eur, updated_at = EXCLUDED.updated_at;`'
      ],
      success: [
        { type: 'scalar_equals', label: 'Every staged lane has its new rate', sql: 'SELECT count(*) FROM rates_staging s LEFT JOIN lane_rates r USING (lane) WHERE r.rate_eur IS DISTINCT FROM s.rate_eur', equals: 0, failReason: 'Some lanes in rates_staging do not have the staged rate in lane_rates.' },
        { type: 'scalar_equals', label: 'Lanes not in the file keep their rate', sql: "SELECT count(*) FROM lane_rates WHERE (lane, rate_eur) IN (('MIL-LYS', 365.00), ('LYS-BCN', 455.00), ('BCN-MIL', 690.00))", equals: 3, failReason: 'A lane that was not in rates_staging changed or disappeared.' },
        { type: 'scalar_equals', label: 'There are now 7 lanes', sql: 'SELECT count(*) FROM lane_rates', equals: 7, failReason: 'lane_rates should hold the 5 existing lanes plus the 2 new ones.' },
        { type: 'scalar_equals', label: 'Updated lanes have a new updated_at', sql: "SELECT count(*) FROM lane_rates WHERE lane IN ('MIL-FRA', 'FRA-BCN') AND updated_at = '2026-11-01 00:00+00'", equals: 0, failReason: 'updated_at was not set on the lanes whose rate changed.' }
      ],
      solution: ['INSERT INTO lane_rates (lane, rate_eur, updated_at) SELECT lane, rate_eur, now() FROM rates_staging ON CONFLICT (lane) DO UPDATE SET rate_eur = EXCLUDED.rate_eur, updated_at = EXCLUDED.updated_at;'],
      debrief: 'ON CONFLICT needs a unique index or constraint matching the conflict target; here the primary key on lane. If the staging file can contain the same lane twice, the statement fails ("cannot affect row a second time"), so de-duplicate staging first.'
    },
    {
      id: 'pg-h-recursive', engine: 'postgres', level: 4, ch: 'pg-c6',
      title: 'If Milan goes down',
      story: 'The enterprise customer asks for a continuity plan: if the Milan hub stops, which hubs stop receiving parcels routed through it? routes lists every direct link (from_hub to to_hub). Some hubs are reached only through other hubs.',
      objective: 'Run one query that returns every hub reachable from MIL through any chain of routes (not MIL itself), one row per hub.',
      ticket: { id: 'HAL-3610', from: 'Enterprise account manager', priority: 'P3', symptom: 'The customer needs a list of all hubs downstream of Milan by Friday for their risk register.' },
      learn: {
        concept: 'WITH RECURSIVE runs a starting query, then repeatedly joins its own results back to the table until no new rows appear. UNION (not UNION ALL) removes repeats, which also stops cycles.',
        example: "WITH RECURSIVE reach(n) AS (\n  SELECT b FROM edges WHERE a = 'start'\n  UNION\n  SELECT e.b FROM edges e JOIN reach r ON e.a = r.n)\nSELECT n FROM reach;"
      },
      diagnose: {
        q: 'Why is a plain join of routes with itself not enough?',
        options: ['Each join adds one hop, and the number of hops needed is not known in advance', 'Joins cannot compare text columns', 'A self-join returns hubs that are not downstream'],
        answer: 0,
        because: 'MIL → LYS → BCN → MAD → LIS is four hops; another chain could be longer. Recursion keeps following links until there is nothing new to reach.'
      },
      hints: [
        "Start with the direct destinations: SELECT to_hub FROM routes WHERE from_hub = 'MIL'.",
        'In the recursive part, join routes on from_hub = the hubs found so far, and use UNION.',
        "Run `WITH RECURSIVE downstream(hub) AS (SELECT to_hub FROM routes WHERE from_hub = 'MIL' UNION SELECT r.to_hub FROM routes r JOIN downstream d ON r.from_hub = d.hub) SELECT hub FROM downstream;`"
      ],
      success: [{ type: 'result_matches', label: 'Your last query lists every hub downstream of MIL', reference: "WITH RECURSIVE d(hub) AS (SELECT to_hub FROM routes WHERE from_hub = 'MIL' UNION SELECT r.to_hub FROM routes r JOIN d ON r.from_hub = d.hub) SELECT hub FROM d" }],
      solution: ["WITH RECURSIVE downstream(hub) AS (SELECT to_hub FROM routes WHERE from_hub = 'MIL' UNION SELECT r.to_hub FROM routes r JOIN downstream d ON r.from_hub = d.hub) SELECT hub FROM downstream;"],
      debrief: 'Eight hubs depend on Milan: FRA, LYS, AMS, PRG, BCN, CPH, MAD and LIS. Vienna and Budapest do not. Add a path column (array of hubs) to the recursive query to show the route to each hub as well.'
    },
    {
      id: 'pg-h-audit-trigger', engine: 'postgres', level: 5, ch: 'pg-c7',
      title: 'A record nobody can edit',
      story: 'The pricing team (role pricing_team) is allowed to change lane rates, but every change must be recorded: old rate, new rate, who, when. The record must be written even though pricing_team has no rights on the audit table, so they cannot insert fake entries or delete real ones.',
      objective: "Create table rate_audit (lane text, old_rate numeric(10,2), new_rate numeric(10,2), changed_by text, changed_at timestamptz) and a trigger on lane_rates that writes one row there for every rate change. pricing_team must have no privileges on rate_audit, yet its updates must still be audited.",
      ticket: { id: 'HAL-3701', from: 'Priya, CTO', priority: 'P1', symptom: 'Legal needs to know who set MIL-FRA to 900 euros. From now on, every price change must be traceable and tamper-proof.' },
      learn: {
        concept: 'A trigger function runs with the rights of the user who fired it, unless it is SECURITY DEFINER, in which case it runs with its owner\'s rights. That lets it write to a table the caller cannot touch. Inside it, current_user is the owner; session_user is the login that connected.',
        example: "CREATE FUNCTION log_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$\nBEGIN\n  INSERT INTO change_log VALUES (OLD.id, OLD.v, NEW.v, session_user, now());\n  RETURN NEW;\nEND $$;\nCREATE TRIGGER t_log AFTER UPDATE ON t FOR EACH ROW EXECUTE FUNCTION log_change();"
      },
      diagnose: {
        q: 'Why must the trigger function be SECURITY DEFINER here?',
        options: ['pricing_team has no INSERT on rate_audit, so a normal trigger running as pricing_team would fail and block every update', 'Triggers only fire for superusers otherwise', 'SECURITY DEFINER makes triggers run faster'],
        answer: 0,
        because: 'Granting INSERT on the audit table would let the team forge entries. A SECURITY DEFINER function owned by postgres writes the row with the owner\'s rights, and pinning search_path stops it being hijacked.'
      },
      hints: [
        'Create rate_audit first, then a plpgsql trigger function, then CREATE TRIGGER ... AFTER UPDATE OF rate_eur ON lane_rates FOR EACH ROW.',
        'Mark the function SECURITY DEFINER and give it SET search_path = pg_catalog, public. Record session_user, not current_user.',
        "Run `CREATE TABLE rate_audit (lane text, old_rate numeric(10,2), new_rate numeric(10,2), changed_by text, changed_at timestamptz);` then `CREATE FUNCTION audit_rate() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$ BEGIN INSERT INTO public.rate_audit VALUES (OLD.lane, OLD.rate_eur, NEW.rate_eur, session_user, now()); RETURN NEW; END $$;` and `CREATE TRIGGER lane_rates_audit AFTER UPDATE OF rate_eur ON lane_rates FOR EACH ROW EXECUTE FUNCTION audit_rate();`"
      ],
      success: [
        { type: 'behaves', label: 'A rate change by pricing_team is recorded', role: 'pricing_team', steps: ["UPDATE lane_rates SET rate_eur = 900 WHERE lane = 'MIL-FRA'"], sql: "SELECT count(*) FROM rate_audit WHERE lane = 'MIL-FRA' AND old_rate = 410 AND new_rate = 900 AND changed_at IS NOT NULL AND changed_by IS NOT NULL", equals: 1, failReason: 'An update by pricing_team was not written to rate_audit with the old and new rate.' },
        { type: 'privilege', label: 'pricing_team cannot insert into rate_audit', role: 'pricing_team', table: 'rate_audit', priv: 'INSERT', expect: false },
        { type: 'privilege', label: 'pricing_team cannot delete from rate_audit', role: 'pricing_team', table: 'rate_audit', priv: 'DELETE', expect: false },
        { type: 'scalar_equals', label: 'The trigger function pins its search_path', sql: "SELECT count(*) > 0 FROM pg_trigger t JOIN pg_proc p ON p.oid = t.tgfoid WHERE t.tgrelid = 'lane_rates'::regclass AND NOT t.tgisinternal AND p.prosecdef AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')", equals: 'true', failReason: 'The trigger function on lane_rates must be SECURITY DEFINER with a fixed search_path.' }
      ],
      solution: [
        'CREATE TABLE rate_audit (lane text, old_rate numeric(10,2), new_rate numeric(10,2), changed_by text, changed_at timestamptz);',
        'CREATE FUNCTION audit_rate() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$ BEGIN INSERT INTO public.rate_audit VALUES (OLD.lane, OLD.rate_eur, NEW.rate_eur, session_user, now()); RETURN NEW; END $$;',
        'CREATE TRIGGER lane_rates_audit AFTER UPDATE OF rate_eur ON lane_rates FOR EACH ROW EXECUTE FUNCTION audit_rate();'
      ],
      debrief: 'Revoke EXECUTE on audit_rate() from PUBLIC as well; trigger functions cannot be called directly, but it is good hygiene. The owner (postgres) can still edit rate_audit, so for strong tamper evidence ship the audit rows to a separate system or log too.'
    },
    {
      id: 'pg-h-definer', engine: 'postgres', level: 5, ch: 'pg-c7',
      title: 'Support needs one button, not the table',
      story: 'Locked-out customers call support, and today support asks a DBA to run an UPDATE. Giving support UPDATE on customers would let them change anything. They need exactly one ability: unlock a customer and reset its failed-login counter.',
      objective: 'Create a function unlock_customer(customer_id integer) that sets locked = false and failed_logins = 0 for that customer. Make it run with its owner\'s rights and a fixed search_path, let support execute it, and make sure nobody else can (including the app). support must still have no UPDATE on customers.',
      ticket: { id: 'HAL-3704', from: 'Support lead', priority: 'P2', symptom: 'We get 30 unlock requests a day and each one waits for a DBA. Can we do it ourselves safely?' },
      learn: {
        concept: 'New functions are executable by PUBLIC, that is every role, by default. For a SECURITY DEFINER function that is dangerous, so revoke EXECUTE from PUBLIC and grant it only to the role that needs it. Pin search_path so the function cannot be tricked into calling objects planted elsewhere.',
        example: "CREATE FUNCTION do_thing(id int) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$ UPDATE public.t SET flag = false WHERE t.id = do_thing.id $$;\nREVOKE EXECUTE ON FUNCTION do_thing(int) FROM PUBLIC;\nGRANT EXECUTE ON FUNCTION do_thing(int) TO helpdesk;"
      },
      diagnose: {
        q: 'You create the SECURITY DEFINER function and GRANT EXECUTE to support. Who else can run it?',
        options: ['Every role, because functions are executable by PUBLIC by default until you revoke it', 'Nobody else; EXECUTE is never granted by default', 'Only superusers'],
        answer: 0,
        because: 'PostgreSQL grants EXECUTE on new functions to PUBLIC. Without REVOKE, any role, including the web app, could unlock any account with the owner\'s rights.'
      },
      hints: [
        'Write the function in SQL or plpgsql with SECURITY DEFINER and SET search_path = pg_catalog, public.',
        'Then REVOKE EXECUTE ON FUNCTION unlock_customer(integer) FROM PUBLIC and GRANT it to support.',
        "Run `CREATE FUNCTION unlock_customer(customer_id integer) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$ UPDATE public.customers SET locked = false, failed_logins = 0 WHERE id = customer_id $$;` `REVOKE EXECUTE ON FUNCTION unlock_customer(integer) FROM PUBLIC;` `GRANT EXECUTE ON FUNCTION unlock_customer(integer) TO support;`"
      ],
      success: [
        { type: 'behaves', label: 'support can unlock customer 50', role: 'support', steps: ['SELECT unlock_customer(50)'], sql: 'SELECT NOT locked AND failed_logins = 0 FROM customers WHERE id = 50', equals: 'true', failReason: 'Calling unlock_customer(50) as support did not unlock customer 50.' },
        { type: 'behaves', label: 'The web app cannot call it', role: 'halcyon_app', steps: ['SELECT unlock_customer(50)'], expectError: 'permission denied', failReason: 'halcyon_app (and so every role) can still execute unlock_customer.' },
        { type: 'privilege', label: 'support still has no UPDATE on customers', role: 'support', table: 'customers', priv: 'UPDATE', expect: false },
        { type: 'scalar_equals', label: 'The function runs as its owner with a fixed search_path', sql: "SELECT coalesce((SELECT prosecdef AND EXISTS (SELECT 1 FROM unnest(proconfig) c WHERE c LIKE 'search_path=%') FROM pg_proc WHERE proname = 'unlock_customer'), false)", equals: 'true', failReason: 'unlock_customer must be SECURITY DEFINER with SET search_path.' }
      ],
      solution: [
        'CREATE FUNCTION unlock_customer(customer_id integer) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, public AS $$ UPDATE public.customers SET locked = false, failed_logins = 0 WHERE id = customer_id $$;',
        'REVOKE EXECUTE ON FUNCTION unlock_customer(integer) FROM PUBLIC;',
        'GRANT EXECUTE ON FUNCTION unlock_customer(integer) TO support;'
      ],
      debrief: 'Support can now do exactly one thing with the owner\'s rights, and nothing else. To stop the default happening at all, `ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;` makes new functions private until granted.'
    }
  );

  CHAPTERS.postgres.push({
    id: 'pg-c8', n: 8, name: 'The night the queries parked', topic: 'Timeouts, fillfactor, index hygiene and expression indexes',
    intro: 'During a Friday traffic surge, ad-hoc queries from `bi_worker` sat idle inside open transactions while high-churn telemetry bloated and login lookups stalled on sequential scans. Priya: "Set database guardrails so one slow job cannot freeze everyone else."',
    outro: 'Chapter 8 complete. `bi_worker` now times out runaway queries and idle transactions automatically, `parcel_telemetry` leaves room for HOT updates and cleans dead tuples, duplicate unused indexes are gone, and case-insensitive logins hit an expression index.',
    seed: `
CREATE ROLE bi_worker LOGIN;
CREATE TABLE parcel_telemetry (
  parcel_id integer PRIMARY KEY,
  hub text NOT NULL,
  battery_pct integer NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO parcel_telemetry SELECT g, (ARRAY['MIL','FRA','LYS','BCN'])[1 + g % 4], 90 - (g % 50), timestamptz '2026-12-09 00:00+00' + g * interval '1 second' FROM generate_series(1, 2000) AS g;
UPDATE parcel_telemetry SET battery_pct = battery_pct - 5 WHERE parcel_id <= 900;
ANALYZE parcel_telemetry;
CREATE TABLE shipments (
  id integer PRIMARY KEY,
  tracking_no text NOT NULL,
  customer_id integer NOT NULL,
  status text NOT NULL,
  created_at timestamptz NOT NULL
);
INSERT INTO shipments SELECT g, 'HF-' || (500000 + g), 1 + (g % 300), CASE WHEN g % 10 = 0 THEN 'in_transit' ELSE 'delivered' END, timestamptz '2026-11-01 00:00+00' + g * interval '1 min' FROM generate_series(1, 3000) AS g;
CREATE UNIQUE INDEX idx_ship_tracking_uq ON shipments (tracking_no);
CREATE INDEX idx_ship_customer_created ON shipments (customer_id, created_at);
CREATE INDEX idx_ship_dup_status ON shipments (status);
CREATE INDEX idx_ship_dup_cust ON shipments (customer_id);
CREATE TABLE portal_users (
  id integer PRIMARY KEY,
  email text NOT NULL,
  full_name text NOT NULL
);
INSERT INTO portal_users SELECT g, 'User' || g || '@Halcyon.example', 'Portal User ' || g FROM generate_series(1, 5000) AS g;
INSERT INTO portal_users VALUES (99999, 'Ada@Halcyon.example', 'Ada Lovelace');
CREATE INDEX idx_portal_users_email ON portal_users (email);
ANALYZE portal_users;
`
  });

  CHAPTERS.postgres.push({
    id: 'pg-c9', n: 9, name: 'Incident File: The view that bypassed RLS', topic: 'security_invoker views, full-text GIN and safe functions',
    intro: 'Regional support leads noticed `v_client_orders` shows orders belonging to other regions even though Row-Level Security is turned on for `client_orders`. At the same time, full-text ticket searches are slamming CPU, and a legacy helper function lets read-only roles reset quotas.',
    outro: 'Incident file closed. Views run under the caller\'s RLS policy (`security_invoker = true`), full-text ticket queries ride a GIN index instead of scanning every body, and `reset_api_quota` is restricted to `ops_admin` with a pinned `search_path`.',
    seed: `
CREATE ROLE region_north NOLOGIN;
CREATE ROLE region_south NOLOGIN;
CREATE ROLE extern_ro NOLOGIN;
CREATE ROLE ops_admin NOLOGIN;
CREATE TABLE client_orders (
  id integer PRIMARY KEY,
  branch text NOT NULL,
  total_eur numeric(10,2) NOT NULL
);
INSERT INTO client_orders VALUES
  (1, 'region_north', 410.00),
  (2, 'region_north', 820.00),
  (3, 'region_south', 190.00),
  (4, 'region_south', 530.00),
  (5, 'region_south', 95.00);
ALTER TABLE client_orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY branch_isolation ON client_orders USING (branch = current_user);
GRANT SELECT ON client_orders TO region_north, region_south;
CREATE VIEW v_client_orders AS SELECT id, branch, total_eur FROM client_orders;
GRANT SELECT ON v_client_orders TO region_north, region_south;
CREATE TABLE support_tickets (
  id integer PRIMARY KEY,
  subject text NOT NULL,
  body text NOT NULL
);
INSERT INTO support_tickets SELECT g, 'Ticket #' || g, CASE WHEN g % 300 = 0 THEN 'customs clearance delay at Milan hub' ELSE 'standard parcel delivery confirmed at depot' END FROM generate_series(1, 15000) AS g;
ANALYZE support_tickets;
CREATE TABLE api_tenants (
  tenant_name text PRIMARY KEY,
  quota integer NOT NULL
);
INSERT INTO api_tenants VALUES ('acme', 5000), ('globex', 12000);
CREATE FUNCTION reset_api_quota(t_name text) RETURNS integer LANGUAGE sql SECURITY DEFINER AS $$ UPDATE public.api_tenants SET quota = 1000 WHERE tenant_name = t_name RETURNING quota $$;
`
  });

  campaign.postgres.push(
    {
      id: 'pg-h-role-timeouts', engine: 'postgres', level: 3, ch: 'pg-c8',
      title: 'Stop idle transactions from stalling the pool',
      story: 'During the traffic surge, `bi_worker` opened transactions, ran heavy queries, and paused while downstream HTTP calls stalled—blocking vacuum cleanup across the whole database.',
      objective: 'Configure role `bi_worker` directly with `statement_timeout = \'5s\'` and `idle_in_transaction_session_timeout = \'30s\'` using `ALTER ROLE`.',
      ticket: { id: 'HAL-3801', from: 'Priya, CTO', priority: 'P1', symptom: 'pg_stat_activity showed 40 bi_worker sessions "idle in transaction" for 25 minutes during the outage.' },
      learn: {
        concept: 'Role-level settings (ALTER ROLE name SET param = ...) attach guardrails to a specific database account whenever it logs in, without forcing application restarts or slowing admin maintenance roles.',
        example: "ALTER ROLE bi_worker SET statement_timeout = '5s';\nALTER ROLE bi_worker SET idle_in_transaction_session_timeout = '30s';\nSELECT rolname, rolconfig FROM pg_roles WHERE rolname = 'bi_worker';"
      },
      diagnose: {
        q: 'Why does `idle_in_transaction_session_timeout` protect database performance better than `statement_timeout` alone?',
        options: ['A connection sitting idle after BEGIN without running any SQL still holds locks and blocks vacuum; statement_timeout only times running queries', 'idle_in_transaction_session_timeout compresses WAL logs automatically', 'statement_timeout only applies to INSERT statements'],
        answer: 0,
        because: 'If an app pauses inside BEGIN while waiting on an external API, no SQL is running so statement_timeout never fires—idle_in_transaction_session_timeout closes abandoned transactions.'
      },
      hints: [
        'Inspect `SELECT rolname, rolconfig FROM pg_roles WHERE rolname = \'bi_worker\';`.',
        'Run two `ALTER ROLE bi_worker SET ...` statements—one for `statement_timeout` and one for `idle_in_transaction_session_timeout`.',
        "Run `ALTER ROLE bi_worker SET statement_timeout = '5s'; ALTER ROLE bi_worker SET idle_in_transaction_session_timeout = '30s';`"
      ],
      success: [
        { type: 'scalar_equals', label: "bi_worker has statement_timeout = '5s'", sql: "SELECT EXISTS (SELECT 1 FROM pg_roles, LATERAL unnest(rolconfig) c WHERE rolname = 'bi_worker' AND c IN ('statement_timeout=5s','statement_timeout=5000ms'))", equals: 'true', failReason: 'Set statement_timeout = \'5s\' on bi_worker via ALTER ROLE.' },
        { type: 'scalar_equals', label: "bi_worker has idle_in_transaction_session_timeout = '30s'", sql: "SELECT EXISTS (SELECT 1 FROM pg_roles, LATERAL unnest(rolconfig) c WHERE rolname = 'bi_worker' AND c IN ('idle_in_transaction_session_timeout=30s','idle_in_transaction_session_timeout=30000ms'))", equals: 'true', failReason: 'Set idle_in_transaction_session_timeout = \'30s\' on bi_worker via ALTER ROLE.' }
      ],
      solution: [
        "ALTER ROLE bi_worker SET statement_timeout = '5s';",
        "ALTER ROLE bi_worker SET idle_in_transaction_session_timeout = '30s';"
      ],
      debrief: 'Role-level defaults apply cleanly on new sessions: dashboards get 5s max per query and 30s max idle inside an open transaction, while migrations and DBAs stay unaffected.'
    },
    {
      id: 'pg-h-fillfactor', engine: 'postgres', level: 5, ch: 'pg-c8',
      title: 'Leave room for HOT updates and reclaim dead tuples',
      story: '`parcel_telemetry` receives frequent `UPDATE`s on `battery_pct`. At default `fillfactor = 100`, every update spills onto a new heap page, forcing extra index writes and dead-tuple bloat.',
      objective: 'Set `fillfactor = 80` and `autovacuum_vacuum_scale_factor = 0.05` on `parcel_telemetry`, then run `VACUUM (ANALYZE) parcel_telemetry;` to reclaim the existing dead rows without an exclusive `VACUUM FULL` table lock.',
      ticket: { id: 'HAL-3804', from: 'Platform SRE', priority: 'P2', symptom: 'n_dead_tup on parcel_telemetry keeps growing because updates spill off-page and autovacuum waits for 20% churn.' },
      learn: {
        concept: 'Lowering fillfactor (e.g. 80) reserves 20% free space on each page for faster Heap-Only Tuple (HOT) updates when non-indexed columns change. Tuning autovacuum_vacuum_scale_factor = 0.05 cleans high-churn tables four times sooner, and plain VACUUM (ANALYZE) reclaims space online without blocking reads/writes.',
        example: "ALTER TABLE parcel_telemetry SET (fillfactor = 80, autovacuum_vacuum_scale_factor = 0.05);\nVACUUM (ANALYZE) parcel_telemetry;"
      },
      diagnose: {
        q: 'Why avoid `VACUUM FULL parcel_telemetry;` on a busy production table when plain `VACUUM` + lower `autovacuum_vacuum_scale_factor` will solve the churn?',
        options: ['VACUUM FULL takes an ACCESS EXCLUSIVE lock that blocks all reads and writes while rewriting the table', 'VACUUM FULL deletes 20% of old rows automatically', 'VACUUM FULL disables all primary keys'],
        answer: 0,
        because: 'Plain VACUUM marks dead tuples reusable in place without blocking queries, whereas VACUUM FULL locks out the entire table until finished.'
      },
      hints: [
        'Run `ALTER TABLE parcel_telemetry SET (fillfactor = 80, autovacuum_vacuum_scale_factor = 0.05);`.',
        'Run `VACUUM (ANALYZE) parcel_telemetry;` as a standalone command (not inside `BEGIN`).',
        'Inspect `SELECT reloptions FROM pg_class WHERE relname = \'parcel_telemetry\';` and `pg_stat_user_tables`.'
      ],
      success: [
        { type: 'scalar_equals', label: 'parcel_telemetry reserves 20% space (fillfactor=80)', sql: "SELECT EXISTS (SELECT 1 FROM pg_class, LATERAL unnest(reloptions) o WHERE relname = 'parcel_telemetry' AND o = 'fillfactor=80')", equals: 'true', failReason: 'Set fillfactor = 80 on parcel_telemetry.' },
        { type: 'scalar_equals', label: 'autovacuum_vacuum_scale_factor is tuned to 0.05', sql: "SELECT EXISTS (SELECT 1 FROM pg_class, LATERAL unnest(reloptions) o WHERE relname = 'parcel_telemetry' AND o = 'autovacuum_vacuum_scale_factor=0.05')", equals: 'true', failReason: 'Set autovacuum_vacuum_scale_factor = 0.05 on parcel_telemetry.' },
        { type: 'statement_executed', label: 'VACUUM (ANALYZE) has run on parcel_telemetry', pattern: '(?:^|;)\\s*VACUUM\\s*\\(\\s*ANALYZE\\s*\\)\\s+parcel_telemetry\\s*;?(?:\\s|$)', failReason: 'Run VACUUM (ANALYZE) parcel_telemetry; as a standalone command.' }
      ],
      solution: [
        'ALTER TABLE parcel_telemetry SET (fillfactor = 80, autovacuum_vacuum_scale_factor = 0.05);',
        'VACUUM (ANALYZE) parcel_telemetry;'
      ],
      debrief: 'Note that changing `fillfactor` applies to newly written and updated pages immediately, while existing packed pages gradually adopt the 20% slack as rows are rewritten or re-organized.'
    },
    {
      id: 'pg-h-unused-indexes', engine: 'postgres', level: 5, ch: 'pg-c8',
      title: 'Trim redundant indexes hurting write speed',
      story: 'Inspecting `shipments` shows 4 extra indexes alongside the primary key. Two of them—`idx_ship_dup_status` and `idx_ship_dup_cust`—are low-value / redundant (every lookup on `customer_id` is already served by the composite index `(customer_id, created_at)`).',
      objective: 'Drop the two redundant indexes `idx_ship_dup_status` and `idx_ship_dup_cust`, while keeping `shipments_pkey`, `idx_ship_tracking_uq`, and `idx_ship_customer_created` intact.',
      ticket: { id: 'HAL-3807', from: 'Backend team', priority: 'P3', symptom: 'Bulk shipment inserts slow down every hour—our table has extra single-column indexes nobody queries.' },
      learn: {
        concept: 'Every extra index must be updated on every INSERT and non-HOT UPDATE. Because a composite B-tree index on (customer_id, created_at) already accelerates equality filters on its leading column customer_id, a separate single-column index on (customer_id) is redundant.',
        example: "\\di shipments*\nDROP INDEX idx_ship_dup_cust;"
      },
      diagnose: {
        q: 'Why can `idx_ship_dup_cust` on `(customer_id)` usually be dropped safely when `idx_ship_customer_created` on `(customer_id, created_at)` exists?',
        options: ['A composite B-tree index on (a, b) already covers lookups filtering only on its leading column a', 'PostgreSQL deletes duplicate indexes automatically at vacuum', 'Composite indexes take zero disk space'],
        answer: 0,
        because: 'B-tree entries are ordered by the leading column first, so (customer_id, created_at) serves customer_id = ? predicates directly.'
      },
      hints: [
        'List all indexes with `\\di` or query `pg_indexes WHERE tablename = \'shipments\'`.',
        'Drop only `idx_ship_dup_status` and `idx_ship_dup_cust` — keep `shipments_pkey`, `idx_ship_tracking_uq`, and `idx_ship_customer_created`.',
        'Run `DROP INDEX idx_ship_dup_status; DROP INDEX idx_ship_dup_cust;`'
      ],
      success: [
        { type: 'scalar_equals', label: 'Redundant index idx_ship_dup_status removed', sql: "SELECT NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'shipments' AND indexname = 'idx_ship_dup_status')", equals: 'true', failReason: 'idx_ship_dup_status is still present.' },
        { type: 'scalar_equals', label: 'Redundant index idx_ship_dup_cust removed', sql: "SELECT NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'shipments' AND indexname = 'idx_ship_dup_cust')", equals: 'true', failReason: 'idx_ship_dup_cust is still present.' },
        { type: 'scalar_equals', label: 'Required primary, unique, and composite indexes stay intact', sql: "SELECT count(*) FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'shipments' AND indexname IN ('shipments_pkey','idx_ship_tracking_uq','idx_ship_customer_created')", equals: 3, failReason: 'One of the three required indexes on shipments was dropped.' }
      ],
      solution: [
        'DROP INDEX idx_ship_dup_status;',
        'DROP INDEX idx_ship_dup_cust;'
      ],
      debrief: 'In production, check `pg_stat_user_indexes` (`idx_scan = 0` over several business cycles) before dropping unused indexes, and use `DROP INDEX CONCURRENTLY` to avoid write locks.'
    },
    {
      id: 'pg-h-expr-index', engine: 'postgres', level: 5, ch: 'pg-c8',
      title: 'Why the email index is ignored at login',
      story: 'Portal logins query `SELECT id, full_name FROM portal_users WHERE lower(email) = \'ada@halcyon.example\';`. Even though `idx_portal_users_email` exists on `(email)`, `EXPLAIN` still shows a full `Seq Scan` across `portal_users`.',
      objective: 'Add an expression index on `lower(email)` for `portal_users` and refresh statistics so `EXPLAIN SELECT id, full_name FROM portal_users WHERE lower(email) = \'ada@halcyon.example\'` stops doing a `Seq Scan` and uses an index.',
      ticket: { id: 'HAL-3811', from: 'Auth service', priority: 'P2', symptom: 'Case-insensitive email logins run a Seq Scan on portal_users despite an index on email.' },
      learn: {
        concept: 'Wrapping an indexed column in a function like lower(email) prevents a plain B-tree index on (email) from being used, because the index stores raw mixed-case strings. Creating an expression index ON table (lower(email)) indexes the exact transformed value the WHERE clause searches.',
        example: "CREATE INDEX idx_portal_users_email_lower ON portal_users (lower(email));\nANALYZE portal_users;"
      },
      diagnose: {
        q: 'Why does `WHERE lower(email) = \'ada@halcyon.example\'` ignore a normal B-tree index on `(email)`?',
        options: ['The index stores original mixed-case keys, so it cannot directly locate rows by lower(email) without scanning', 'B-tree indexes do not support text columns', 'lower() disables all indexes in the database'],
        answer: 0,
        because: 'Unless the index key matches the expression (lower(email)), or the column uses a case-insensitive collation / citext, PostgreSQL cannot probe the B-tree directly.'
      },
      hints: [
        'Test `EXPLAIN SELECT id, full_name FROM portal_users WHERE lower(email) = \'ada@halcyon.example\';`.',
        'Create an expression index: `CREATE INDEX ... ON portal_users (lower(email));` and run `ANALYZE portal_users;`.',
        'Run `CREATE INDEX idx_portal_users_email_lower ON portal_users (lower(email)); ANALYZE portal_users;`'
      ],
      success: [
        { type: 'plan_uses_index', label: 'Case-insensitive login query uses an index', query: "SELECT id, full_name FROM portal_users WHERE lower(email) = 'ada@halcyon.example'" },
        { type: 'plan_lacks', label: 'No Seq Scan on portal_users', query: "SELECT id, full_name FROM portal_users WHERE lower(email) = 'ada@halcyon.example'", node: 'Seq Scan' }
      ],
      solution: [
        'CREATE INDEX idx_portal_users_email_lower ON portal_users (lower(email));',
        'ANALYZE portal_users;'
      ],
      debrief: 'Notice the expression in `CREATE INDEX` must match the query’s expression (`lower(email)`); with `ANALYZE`, `EXPLAIN` immediately switches from `Seq Scan` to `Index Scan`.'
    },
    {
      id: 'pg-h-view-invoker', engine: 'postgres', level: 3, ch: 'pg-c9',
      title: 'The view leaking every branch’s orders',
      story: '`client_orders` has Row-Level Security enabled so `region_north` sees only 2 orders and `region_south` sees 3. However, the support view `v_client_orders` is owned by `postgres` and returns all 5 rows to both roles!',
      objective: 'Update `v_client_orders` with `security_invoker = true` so queries through the view enforce Row-Level Security for the calling role (`region_north` sees 2 rows, `region_south` sees 3 rows).',
      ticket: { id: 'HAL-3901', from: 'Security audit', priority: 'P1', symptom: 'SET ROLE region_north; SELECT count(*) FROM v_client_orders; returns 5 instead of 2!' },
      learn: {
        concept: 'By default in PostgreSQL, views check table privileges and Row-Level Security policies using the view owner’s permissions—so a superuser-owned view silently bypasses RLS. Setting ALTER VIEW v WITH (security_invoker = true) checks permissions and RLS using the caller’s role.',
        example: "ALTER VIEW v_client_orders SET (security_invoker = true);\nSET ROLE region_north; SELECT count(*) FROM v_client_orders; RESET ROLE;"
      },
      diagnose: {
        q: 'Why did `v_client_orders` return all 5 rows to `region_north` even though RLS is enabled on `client_orders`?',
        options: ['Views default to security_invoker = false, executing base-table access with the view owner (postgres, a superuser who bypasses RLS)', 'Views cannot read tables that have RLS enabled', 'GRANT SELECT on a view disables RLS globally'],
        answer: 0,
        because: 'Superusers bypass RLS by default; setting `security_invoker = true` forces RLS evaluation against `current_user` (the caller).'
      },
      hints: [
        'Verify the leak with `SET ROLE region_north; SELECT * FROM v_client_orders; RESET ROLE;`.',
        'Use `ALTER VIEW v_client_orders SET (security_invoker = true);` (PostgreSQL 15+).',
        'Run `ALTER VIEW v_client_orders SET (security_invoker = true);`'
      ],
      success: [
        { type: 'scalar_as_role', label: 'region_north sees only its 2 orders via v_client_orders', role: 'region_north', sql: 'SELECT count(*) FROM v_client_orders', equals: 2, failReason: 'region_north still sees the wrong number of rows through v_client_orders.' },
        { type: 'scalar_as_role', label: 'region_south sees only its 3 orders via v_client_orders', role: 'region_south', sql: 'SELECT count(*) FROM v_client_orders', equals: 3, failReason: 'region_south still sees the wrong number of rows through v_client_orders.' }
      ],
      solution: [
        'ALTER VIEW v_client_orders SET (security_invoker = true);'
      ],
      debrief: 'Always audit views built over RLS-protected tables: in PostgreSQL 15+, `WITH (security_invoker = true)` ensures views never escalate privileges or bypass row isolation.'
    },
    {
      id: 'pg-h-fts-gin', engine: 'postgres', level: 5, ch: 'pg-c9',
      title: 'Accelerate full-text ticket search with GIN',
      story: 'Agents search `support_tickets` using `to_tsvector(\'english\', body) @@ to_tsquery(\'english\', \'customs & delay\')`. With 15,000 tickets, every keyword search triggers a `Seq Scan`.',
      objective: 'Create a GIN index on `to_tsvector(\'english\', body)` for `support_tickets` and run `ANALYZE support_tickets;` so full-text search uses an index scan without a `Seq Scan`.',
      ticket: { id: 'HAL-3904', from: 'Support tooling', priority: 'P2', symptom: 'Full-text searches for "customs & delay" on support_tickets are running full sequential scans.' },
      learn: {
        concept: 'Generalized Inverted Indexes (GIN) map individual lexemes inside tsvector expressions directly to matching row pointers. Unlike B-tree, a GIN index accelerates full-text @@ queries across long text columns.',
        example: "CREATE INDEX idx_support_tickets_fts ON support_tickets USING gin (to_tsvector('english', body));\nANALYZE support_tickets;"
      },
      diagnose: {
        q: 'Why does a plain B-tree index on `(body)` fail to speed up `to_tsvector(\'english\', body) @@ to_tsquery(...)`?',
        options: ['B-tree sorts whole strings from start to finish; full-text search looks up tokenized lexemes anywhere in the body, requiring a GIN index on to_tsvector(...)', 'B-tree cannot index columns longer than 10 characters', 'to_tsquery forces sequential scans by design'],
        answer: 0,
        because: 'GIN indexes store an inverted list of lexemes produced by `to_tsvector(\'english\', body)` so multi-word `@@` queries intersect matching row sets quickly.'
      },
      hints: [
        'Check the current plan with `EXPLAIN SELECT id, subject FROM support_tickets WHERE to_tsvector(\'english\', body) @@ to_tsquery(\'english\', \'customs & delay\');`.',
        'Use `USING gin (to_tsvector(\'english\', body))` on `support_tickets`, then `ANALYZE support_tickets;`.',
        "Run `CREATE INDEX idx_support_tickets_fts ON support_tickets USING gin (to_tsvector('english', body)); ANALYZE support_tickets;`"
      ],
      success: [
        { type: 'plan_uses_index', label: 'Full-text query uses a GIN index', query: "SELECT id, subject FROM support_tickets WHERE to_tsvector('english', body) @@ to_tsquery('english', 'customs & delay')" },
        { type: 'plan_lacks', label: 'No Seq Scan on support_tickets', query: "SELECT id, subject FROM support_tickets WHERE to_tsvector('english', body) @@ to_tsquery('english', 'customs & delay')", node: 'Seq Scan' }
      ],
      solution: [
        "CREATE INDEX idx_support_tickets_fts ON support_tickets USING gin (to_tsvector('english', body));",
        'ANALYZE support_tickets;'
      ],
      debrief: 'Notice the text-search configuration (`\'english\'`) in the index expression must match the query (`to_tsvector(\'english\', body)`); storing a generated `tsvector` column avoids recomputing vectors at query time.'
    },
    {
      id: 'pg-h-lockdown-func', engine: 'postgres', level: 3, ch: 'pg-c9',
      title: 'Lock down an exposed SECURITY DEFINER function',
      story: 'The legacy helper function `reset_api_quota(t_name text)` runs with `SECURITY DEFINER`, has no `search_path` pinned, and inherits PostgreSQL’s default `EXECUTE` grant to `PUBLIC`—meaning `extern_ro` can wipe any tenant’s API quota!',
      objective: 'Pin `search_path = pg_catalog, public` on `reset_api_quota(text)`, revoke `EXECUTE` from `PUBLIC`, and grant `EXECUTE` only to `ops_admin`.',
      ticket: { id: 'HAL-3908', from: 'Security audit', priority: 'P1', symptom: 'Read-only account extern_ro was able to execute reset_api_quota(\'acme\') and overwrite api_tenants.' },
      learn: {
        concept: 'Newly created functions in PostgreSQL grant EXECUTE to PUBLIC by default. Whenever a function uses SECURITY DEFINER, you must both pin SET search_path = pg_catalog, public AND explicitly REVOKE ALL ON FUNCTION ... FROM PUBLIC before granting EXECUTE only to trusted roles.',
        example: "ALTER FUNCTION reset_api_quota(text) SET search_path = pg_catalog, public;\nREVOKE ALL ON FUNCTION reset_api_quota(text) FROM PUBLIC;\nGRANT EXECUTE ON FUNCTION reset_api_quota(text) TO ops_admin;"
      },
      diagnose: {
        q: 'Why can `extern_ro` reset `api_tenants.quota` via `reset_api_quota(\'acme\')` even though `extern_ro` has zero privileges on `api_tenants`?',
        options: ['Functions grant EXECUTE to PUBLIC by default, and SECURITY DEFINER executes with the owner (postgres) privileges', 'Read-only roles automatically gain UPDATE on tables whose names start with api_', 'SQL functions ignore all table grants'],
        answer: 0,
        because: 'Because `SECURITY DEFINER` runs as the elevated owner and `PUBLIC` starts with `EXECUTE` rights, every role in the database can invoke it unless revoked.'
      },
      hints: [
        'Use `ALTER FUNCTION reset_api_quota(text) SET search_path = pg_catalog, public;`.',
        'Revoke from `PUBLIC`: `REVOKE ALL ON FUNCTION reset_api_quota(text) FROM PUBLIC;`.',
        'Run `ALTER FUNCTION reset_api_quota(text) SET search_path = pg_catalog, public; REVOKE ALL ON FUNCTION reset_api_quota(text) FROM PUBLIC; GRANT EXECUTE ON FUNCTION reset_api_quota(text) TO ops_admin;`'
      ],
      success: [
        { type: 'behaves', label: 'extern_ro is denied executing reset_api_quota', role: 'extern_ro', steps: ["SELECT reset_api_quota('acme')"], expectError: 'permission denied', failReason: 'extern_ro can still execute reset_api_quota.' },
        { type: 'behaves', label: 'ops_admin can execute reset_api_quota cleanly', role: 'ops_admin', steps: ["SELECT reset_api_quota('acme')"], sql: "SELECT quota FROM api_tenants WHERE tenant_name = 'acme'", equals: 1000, failReason: 'ops_admin could not call reset_api_quota.' },
        { type: 'scalar_equals', label: 'reset_api_quota has search_path pinned', sql: "SELECT coalesce((SELECT EXISTS (SELECT 1 FROM unnest(proconfig) c WHERE c LIKE 'search_path=%') FROM pg_proc WHERE proname = 'reset_api_quota'), false)", equals: 'true', failReason: 'Pin search_path on reset_api_quota.' }
      ],
      solution: [
        'ALTER FUNCTION reset_api_quota(text) SET search_path = pg_catalog, public;',
        'REVOKE ALL ON FUNCTION reset_api_quota(text) FROM PUBLIC;',
        'GRANT EXECUTE ON FUNCTION reset_api_quota(text) TO ops_admin;'
      ],
      debrief: 'Every `SECURITY DEFINER` function needs two locks: a pinned `search_path` so callers cannot shadow system functions, and explicit `REVOKE ... FROM PUBLIC` so only intended roles can invoke it.'
    }
  );

  CHAPTERS.mssql.push({
    id: 'ms-c2', n: 2, name: 'Month-end close', topic: 'Point-in-time restore, differentials, safe copies and ownership',
    intro: 'Tuesday 8 December, the busiest week of Finance\'s month. At 10:14 an archive job deleted invoices it should have kept. Over the next hours you will undo it, give the developers their copy safely, finish an offboarding the previous DBA left half done, and tidy the test databases.',
    outro: 'Chapter complete. BillingDB is back to the minute before the bad DELETE without losing a morning of work, the developers have a verified copy that did not disturb the backup chain, no database depends on a departed admin, and the test servers stop filling the disk. Month-end can close.',
    setup(sv) {
      const B = f => `D:\\MSSQL\\Backup\\${f}`;
      const at = iso => { sv.clock = Date.parse(iso); };
      at('2026-12-06T01:00:00Z');
      sv.addDatabase('BillingDB', { recovery: 'FULL', rows: { Invoices: 51000 } });
      sv.run(`BACKUP DATABASE BillingDB TO DISK = '${B('BillingDB_full_20261206.bak')}' WITH CHECKSUM;`);
      at('2026-12-06T14:00:00Z'); sv.changeRows('BillingDB', r => { r.Invoices += 400; });
      at('2026-12-07T00:30:00Z'); sv.run(`BACKUP LOG BillingDB TO DISK = '${B('BillingDB_log_20261207_0030.trn')}' WITH CHECKSUM;`);
      at('2026-12-07T01:00:00Z'); sv.run(`BACKUP DATABASE BillingDB TO DISK = '${B('BillingDB_diff_20261207.bak')}' WITH DIFFERENTIAL, CHECKSUM;`);
      at('2026-12-07T11:00:00Z'); sv.changeRows('BillingDB', r => { r.Invoices += 600; });
      at('2026-12-07T12:00:00Z'); sv.run(`BACKUP LOG BillingDB TO DISK = '${B('BillingDB_log_20261207_1200.trn')}' WITH CHECKSUM;`);
      at('2026-12-07T15:00:00Z'); sv.run(`BACKUP DATABASE BillingDB TO DISK = '${B('BillingDB_copy_tomas.bak')}' WITH COPY_ONLY;`);
      at('2026-12-07T18:00:00Z'); sv.changeRows('BillingDB', r => { r.Invoices += 300; });
      at('2026-12-08T00:30:00Z'); sv.run(`BACKUP LOG BillingDB TO DISK = '${B('BillingDB_log_20261208_0030.trn')}' WITH CHECKSUM;`);
      at('2026-12-08T01:00:00Z'); sv.run(`BACKUP DATABASE BillingDB TO DISK = '${B('BillingDB_diff_20261208.bak')}' WITH DIFFERENTIAL, CHECKSUM;`);
      at('2026-12-08T08:00:00Z'); sv.changeRows('BillingDB', r => { r.Invoices += 250; });
      at('2026-12-08T09:00:00Z'); sv.run(`BACKUP LOG BillingDB TO DISK = '${B('BillingDB_log_20261208_0900.trn')}' WITH CHECKSUM;`);
      at('2026-12-08T09:40:00Z'); sv.changeRows('BillingDB', r => { r.Invoices += 120; });
      at('2026-12-08T10:00:00Z'); sv.run(`BACKUP LOG BillingDB TO DISK = '${B('BillingDB_log_20261208_1000.trn')}' WITH CHECKSUM;`);
      at('2026-12-08T10:05:00Z'); sv.changeRows('BillingDB', r => { r.Invoices += 35; });
      at('2026-12-08T10:14:20Z'); sv.changeRows('BillingDB', r => { r.Invoices -= 1200; });   // the archive job's DELETE
      at('2026-12-08T10:20:00Z'); sv.changeRows('BillingDB', r => { r.Invoices += 10; });
      at('2026-12-08T10:30:00Z'); sv.run(`BACKUP LOG BillingDB TO DISK = '${B('BillingDB_log_20261208_1030.trn')}' WITH CHECKSUM;`);
      at('2026-12-08T10:35:00Z'); sv.changeRows('BillingDB', r => { r.Invoices += 5; });
      // Offboarding left half done: Dana's login still owns two databases.
      sv.addLogin('CORP\\dana', { type: 'U', roles: ['sysadmin'] });
      sv.addDatabase('ReportingDB', { recovery: 'SIMPLE', rows: { InvoiceFacts: 51000 }, ownerSid: sv.login('CORP\\dana').sid });
      sv.addDatabase('ArchiveDB', { recovery: 'SIMPLE', rows: { OldInvoices: 830000 }, ownerSid: sv.login('CORP\\dana').sid });
      // Test databases created from production backups, still in FULL recovery with no log backups.
      for (const [name, used] of [['DevBilling', 96.4], ['QA_Shipments', 91.8], ['Sandbox_Tomas', 88.2]]) {
        sv.addDatabase(name, { recovery: 'FULL', hasFull: true, logChain: true, rows: { Invoices: 50000 } });
        const d = sv.db(name); d.logSizeMb = 30720; d.logUsedPct = used; d.logReuseWait = 'LOG_BACKUP';
      }
      at('2026-12-08T10:41:00Z');
    }
  });

  campaign.mssql.push(
    {
      id: 'ms-h-pitr', engine: 'mssql', level: 4, ch: 'ms-c2',
      title: 'The DELETE at 10:14',
      story: 'At 10:14:20 the archive job deleted 1,200 invoices from BillingDB that should have stayed. Everything written before 10:14 is good. Finance accepts losing the few invoices entered after 10:14, but nothing before it. The auditors also want a log backup of everything up to now, before anything is overwritten.',
      objective: "Back up the tail of BillingDB's log, then restore BillingDB to its state at 2026-12-08 10:14:00 and bring it online. Use the fewest backups you can: start from the right full backup and the latest differential that applies.",
      ticket: { id: 'FIN-0501', from: 'Head of Finance', priority: 'P1', symptom: '1,200 open invoices vanished at 10:14 during month-end. The archive job log says it ran DELETE without its date filter.' },
      learn: {
        concept: 'A point-in-time restore replays the log up to a moment. Restore the full backup and the latest differential WITH NORECOVERY, then each log backup in order with STOPAT = the target time; the log that contains the target stops there and, with RECOVERY, brings the database online. A differential only restores on top of the full backup it is based on; copy-only fulls are never a differential base.',
        example: "BACKUP LOG Sales TO DISK = 'D:\\Backup\\Sales_tail.trn' WITH NORECOVERY;\nRESTORE DATABASE Sales FROM DISK = 'D:\\Backup\\Sales_full.bak' WITH NORECOVERY;\nRESTORE DATABASE Sales FROM DISK = 'D:\\Backup\\Sales_diff.bak' WITH NORECOVERY;\nRESTORE LOG Sales FROM DISK = 'D:\\Backup\\Sales_log1.trn' WITH STOPAT = '2026-12-08 10:14:00', NORECOVERY;\nRESTORE LOG Sales FROM DISK = 'D:\\Backup\\Sales_log2.trn' WITH STOPAT = '2026-12-08 10:14:00', RECOVERY;"
      },
      diagnose: {
        q: "msdb lists Monday 15:00's BillingDB_copy_tomas.bak as the most recent full backup before today's differential. Why not start from it?",
        options: ['It is COPY_ONLY, so it is not the base of the differentials; restoring today\'s differential on top of it fails with error 3136', 'Copy-only backups cannot be restored at all', 'It is newer, so it would restore past 10:14'],
        answer: 0,
        because: 'Differentials record changes since the last full backup that was not copy-only, here Sunday\'s. A copy-only full can be restored on its own, but no differential fits on top of it.'
      },
      hints: [
        "List the history: `SELECT type, backup_finish_date, is_copy_only, first_lsn, last_lsn, media_set_id FROM msdb.dbo.backupset WHERE database_name = 'BillingDB' ORDER BY backup_finish_date;` then match media_set_id in msdb.dbo.backupmediafamily for the file names.",
        "From master: tail-log backup WITH NORECOVERY; Sunday's full and today's differential WITH NORECOVERY; then the 09:00, 10:00 and 10:30 logs, each WITH STOPAT = '2026-12-08 10:14:00'. Only the 10:30 log contains 10:14, so give that one RECOVERY.",
        "Run `USE master; BACKUP LOG BillingDB TO DISK = 'D:\\MSSQL\\Backup\\BillingDB_tail.trn' WITH NORECOVERY;` `RESTORE DATABASE BillingDB FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_full_20261206.bak' WITH NORECOVERY;` `RESTORE DATABASE BillingDB FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_diff_20261208.bak' WITH NORECOVERY;` then RESTORE LOG for BillingDB_log_20261208_0900.trn and _1000.trn WITH STOPAT = '2026-12-08 10:14:00', NORECOVERY, and _1030.trn WITH STOPAT = '2026-12-08 10:14:00', RECOVERY."
      ],
      success: [
        { type: 'backup_exists', label: 'A tail-log backup preserves everything up to now', db: 'BillingDB', backupType: 'L', after: '2026-12-08T10:41:00Z', failReason: 'Take a log backup of BillingDB before restoring over it, so the work after 10:30 is not lost for the auditors.' },
        { type: 'db_state', label: 'BillingDB is ONLINE', db: 'BillingDB', equals: 'ONLINE' },
        { type: 'row_count', label: 'Invoices are as they were at 10:14:00, before the DELETE', db: 'BillingDB', table: 'Invoices', equals: 52705 }
      ],
      solution: "USE master;\nBACKUP LOG BillingDB TO DISK = 'D:\\MSSQL\\Backup\\BillingDB_tail.trn' WITH NORECOVERY;\nRESTORE DATABASE BillingDB FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_full_20261206.bak' WITH NORECOVERY;\nRESTORE DATABASE BillingDB FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_diff_20261208.bak' WITH NORECOVERY;\nRESTORE LOG BillingDB FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_log_20261208_0900.trn' WITH STOPAT = '2026-12-08 10:14:00', NORECOVERY;\nRESTORE LOG BillingDB FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_log_20261208_1000.trn' WITH STOPAT = '2026-12-08 10:14:00', NORECOVERY;\nRESTORE LOG BillingDB FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_log_20261208_1030.trn' WITH STOPAT = '2026-12-08 10:14:00', RECOVERY;",
      debrief: 'BillingDB has 52,705 invoices again: the 1,200 deleted at 10:14:20 are back, and the 15 entered after 10:14 must be re-keyed. The differential let you skip two days of log backups. Take a new full backup now; the restored database has started a new recovery path. In real incidents, restore to a copy first (with MOVE) and compare, or use STANDBY to inspect before recovering.'
    },
    {
      id: 'ms-h-copy-only', engine: 'mssql', level: 4, ch: 'ms-c2',
      title: 'A copy for the developers',
      story: 'Tomás needs this morning\'s BillingDB to reproduce a month-end bug. Last month an ad-hoc full backup for the same purpose became the base of the nightly differentials, the file was deleted from his laptop, and the next restore drill failed with error 3136. This time the copy must not disturb the backup chain, and it must be proven readable before it leaves the server.',
      objective: "Take a full backup of BillingDB to 'D:\\MSSQL\\Backup\\BillingDB_dev_20261208.bak' that does not change the differential base, with backup checksums, and verify that file with RESTORE VERIFYONLY using its checksums.",
      ticket: { id: 'FIN-0507', from: 'Tomás, developer', priority: 'P3', symptom: 'Can I have a copy of BillingDB as of today? I promise not to break the backups this time.' },
      learn: {
        concept: 'COPY_ONLY makes a full backup that stands outside the normal sequence: it does not become the differential base and does not affect the log chain. WITH CHECKSUM stores checksums in the backup so RESTORE VERIFYONLY ... WITH CHECKSUM can prove every page is readable without restoring it.',
        example: "BACKUP DATABASE Sales TO DISK = 'D:\\Backup\\Sales_copy.bak' WITH COPY_ONLY, CHECKSUM;\nRESTORE VERIFYONLY FROM DISK = 'D:\\Backup\\Sales_copy.bak' WITH CHECKSUM;"
      },
      diagnose: {
        q: 'What goes wrong if the developer copy is an ordinary full backup?',
        options: ['It becomes the base for the following differentials, so restores then need that file, wherever it ends up', 'Ordinary full backups delete the transaction log', 'Nothing, a full backup never affects other backups'],
        answer: 0,
        because: 'Every differential is based on the most recent full backup that was not copy-only. If that file leaves the server, the differentials taken after it cannot be restored (error 3136 against the older full).'
      },
      hints: [
        'Two options on the BACKUP: one keeps it out of the chain, the other adds checksums.',
        'Then RESTORE VERIFYONLY FROM DISK = ... WITH CHECKSUM. Verifying without CHECKSUM checks much less.',
        "Run `BACKUP DATABASE BillingDB TO DISK = 'D:\\MSSQL\\Backup\\BillingDB_dev_20261208.bak' WITH COPY_ONLY, CHECKSUM;` then `RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_dev_20261208.bak' WITH CHECKSUM;`"
      ],
      success: [
        { type: 'backup_exists', label: 'A COPY_ONLY full backup with checksums was taken', db: 'BillingDB', backupType: 'D', copyOnly: true, checksum: true, after: '2026-12-08T10:41:00Z' },
        { type: 'no_backup', label: 'The differential base was left alone (no ordinary full backup)', db: 'BillingDB', backupType: 'D', copyOnly: false, after: '2026-12-08T10:41:00Z', failReason: 'An ordinary full backup was taken: it is now the base for the next differentials.' },
        { type: 'verified', label: 'The copy was verified with RESTORE VERIFYONLY ... WITH CHECKSUM', pathIncludes: 'billingdb_dev_20261208.bak', checksum: true }
      ],
      solution: "BACKUP DATABASE BillingDB TO DISK = 'D:\\MSSQL\\Backup\\BillingDB_dev_20261208.bak' WITH COPY_ONLY, CHECKSUM;\nRESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_dev_20261208.bak' WITH CHECKSUM;",
      debrief: 'VERIFYONLY proves the file is complete and its checksums match; only a real test restore proves the data inside is usable, so schedule restore drills too. If the copy leaves the building, it holds production data: mask it or restrict who gets it.'
    },
    {
      id: 'ms-h-owner', engine: 'mssql', level: 3, ch: 'ms-c2',
      title: "Dana's login will not go away",
      story: 'HR closed Dana\'s account a week ago, and the offboarding checklist says "remove SQL logins". The ticket was marked done, but CORP\\dana is still a login on SQLPROD01, with sysadmin. The last attempt to drop it failed.',
      objective: 'Find every database CORP\\dana owns, make sa their owner, and drop the login CORP\\dana. Keep the databases.',
      ticket: { id: 'FIN-0511', from: 'Security audit', priority: 'P2', symptom: "Msg 15174: Login 'CORP\\dana' owns one or more database(s). Change the owner of the database(s) before dropping the login." },
      learn: {
        concept: 'Every database has an owner login, stored as owner_sid in sys.databases and mapped to the dbo user inside it. A login that owns a database cannot be dropped. ALTER AUTHORIZATION ON DATABASE::name TO login changes the owner.',
        example: "SELECT name, SUSER_SNAME(owner_sid) AS owner FROM sys.databases;\nALTER AUTHORIZATION ON DATABASE::Sales TO sa;\nDROP LOGIN [CORP\\someone];"
      },
      diagnose: {
        q: 'Why does SQL Server refuse to drop a login that owns a database?',
        options: ['The database\'s owner_sid would point to a login that no longer exists', 'Dropping it would delete the databases too', 'Only the owner can drop their own login'],
        answer: 0,
        because: 'The owner is recorded by SID. Dropping the login would leave databases owned by nobody that can be resolved, so SQL Server makes you choose a new owner first.'
      },
      hints: [
        "List owners with `SELECT name, SUSER_SNAME(owner_sid) AS owner FROM sys.databases;`",
        'ALTER AUTHORIZATION ON DATABASE::<name> TO sa for each database Dana owns, then DROP LOGIN.',
        'Run `ALTER AUTHORIZATION ON DATABASE::ReportingDB TO sa; ALTER AUTHORIZATION ON DATABASE::ArchiveDB TO sa; DROP LOGIN [CORP\\dana];`'
      ],
      success: [
        { type: 'db_owner', label: 'sa owns ReportingDB', db: 'ReportingDB', login: 'sa' },
        { type: 'db_owner', label: 'sa owns ArchiveDB', db: 'ArchiveDB', login: 'sa' },
        { type: 'no_login', label: 'The login CORP\\dana is gone', name: 'CORP\\dana' },
        { type: 'db_state', label: 'ReportingDB is still online', db: 'ReportingDB', equals: 'ONLINE' },
        { type: 'db_state', label: 'ArchiveDB is still online', db: 'ArchiveDB', equals: 'ONLINE' }
      ],
      solution: 'ALTER AUTHORIZATION ON DATABASE::ReportingDB TO sa;\nALTER AUTHORIZATION ON DATABASE::ArchiveDB TO sa;\nDROP LOGIN [CORP\\dana];',
      debrief: 'Many teams make sa (often disabled) or a dedicated, disabled owner login the owner of every database, so ownership never depends on a person. Also check SQL Agent jobs, which have owners too; the simulator does not model them.'
    },
    {
      id: 'ms-h-recovery-drift', engine: 'mssql', level: 3, ch: 'ms-c2',
      title: 'The test databases are eating the disk',
      story: 'The test databases were created by restoring production backups, so they kept the FULL recovery model. Nobody backs up their logs, so each log has grown to 30 GB and the log drive is at 94%. Point-in-time recovery is not needed for test copies.',
      objective: 'Switch every non-production database (DevBilling, QA_Shipments, Sandbox_Tomas) to the SIMPLE recovery model. Production BillingDB must stay in FULL.',
      ticket: { id: 'FIN-0514', from: 'Monitoring alert', priority: 'P2', symptom: 'Volume L:\\ (SQL logs) at 94% on SQLPROD01. Growing about 2 GB a day.' },
      learn: {
        concept: 'Under FULL recovery the log is only reused after a log backup. Under SIMPLE it is reused automatically after checkpoints, but log backups and point-in-time restore are no longer possible. Choose per database by how much data loss it can afford.',
        example: "SELECT name, recovery_model_desc, log_reuse_wait_desc FROM sys.databases;\nALTER DATABASE TestDB SET RECOVERY SIMPLE;\nDBCC SQLPERF(LOGSPACE);"
      },
      diagnose: {
        q: 'Why not switch BillingDB to SIMPLE as well to save space?',
        options: ['It would end its log chain: no more log backups and no point-in-time restore like this morning\'s', 'SIMPLE is not allowed on databases larger than 10 GB', 'SIMPLE makes queries slower'],
        answer: 0,
        because: 'This morning\'s restore to 10:14 was only possible because BillingDB is in FULL with regular log backups. Test copies do not need that, production does.'
      },
      hints: [
        "Check `SELECT name, recovery_model_desc, log_reuse_wait_desc FROM sys.databases;` and `DBCC SQLPERF(LOGSPACE);`",
        'One ALTER DATABASE ... SET RECOVERY SIMPLE per test database.',
        'Run `ALTER DATABASE DevBilling SET RECOVERY SIMPLE; ALTER DATABASE QA_Shipments SET RECOVERY SIMPLE; ALTER DATABASE Sandbox_Tomas SET RECOVERY SIMPLE;`'
      ],
      success: [
        { type: 'recovery_model', label: 'DevBilling is SIMPLE', db: 'DevBilling', equals: 'SIMPLE' },
        { type: 'recovery_model', label: 'QA_Shipments is SIMPLE', db: 'QA_Shipments', equals: 'SIMPLE' },
        { type: 'recovery_model', label: 'Sandbox_Tomas is SIMPLE', db: 'Sandbox_Tomas', equals: 'SIMPLE' },
        { type: 'recovery_model', label: 'BillingDB stays FULL', db: 'BillingDB', equals: 'FULL' },
        { type: 'log_reuse', label: 'DevBilling\'s log can be reused again', db: 'DevBilling', equals: 'NOTHING' }
      ],
      solution: 'ALTER DATABASE DevBilling SET RECOVERY SIMPLE;\nALTER DATABASE QA_Shipments SET RECOVERY SIMPLE;\nALTER DATABASE Sandbox_Tomas SET RECOVERY SIMPLE;',
      debrief: 'The space inside each log can now be reused, but the log files stay 30 GB on disk: shrinking a file (DBCC SHRINKFILE) is a separate, one-off step that the simulator does not model. Fix the cause too: set SIMPLE in the script that refreshes test databases.'
    }
  );

  CHAPTERS.mssql.push({
    id: 'ms-c3', n: 3, name: 'Security & continuity audit', topic: 'Database roles, contained migration and DR drill',
    intro: 'Quarter-end external auditors arrived on SQLPROD01 with three findings across HR and Partner services: over-privileged web accounts, an uncontained portal migration, and an untested DR restore chain.',
    outro: 'Audit complete. HRDB runs under least-privilege data roles, PartnerPortal carries its own contained credential without cluttering instance logins, and your verified HRDB_DR restore drill proved the full + differential + log chain comes online cleanly.',
    setup(sv) {
      const B = f => `D:\\MSSQL\\Backup\\${f}`;
      const at = iso => { sv.clock = Date.parse(iso); };
      at('2026-12-09T02:00:00Z');
      sv.addDatabase('HRDB', { recovery: 'FULL', rows: { Employees: 1240 } });
      sv.run(`BACKUP DATABASE HRDB TO DISK = '${B('HRDB_full_0200.bak')}' WITH CHECKSUM;`);
      at('2026-12-09T05:00:00Z'); sv.changeRows('HRDB', r => { r.Employees += 30; });
      at('2026-12-09T06:00:00Z'); sv.run(`BACKUP DATABASE HRDB TO DISK = '${B('HRDB_diff_0600.bak')}' WITH DIFFERENTIAL, CHECKSUM;`);
      at('2026-12-09T06:30:00Z'); sv.changeRows('HRDB', r => { r.Employees += 15; });
      at('2026-12-09T07:00:00Z'); sv.run(`BACKUP LOG HRDB TO DISK = '${B('HRDB_log_0700.trn')}' WITH CHECKSUM;`);
      sv.addLogin('hr_web', { type: 'S', password: '*' });
      sv.addLogin('temp_intern', { type: 'S', password: '*' });
      sv.addUser('HRDB', 'hr_web', { sid: sv.login('hr_web').sid, roles: ['db_owner'] });
      sv.addUser('HRDB', 'temp_intern', { sid: sv.login('temp_intern').sid, roles: ['db_datareader'] });
      sv.addDatabase('PartnerPortal', { recovery: 'SIMPLE' });
      sv.addLogin('partner_sync', { type: 'S', password: '*' });
      sv.addUser('PartnerPortal', 'partner_sync', { sid: sv.login('partner_sync').sid, roles: ['db_datareader', 'db_datawriter'] });
    }
  });

  campaign.mssql.push(
    {
      id: 'ms-h-app-roles', engine: 'mssql', level: 3, ch: 'ms-c3',
      title: 'Harden HRDB permissions',
      story: 'Inspecting HRDB reveals `hr_web` inside `db_owner` and a stale summer account `temp_intern` still enabled with a database user and server login.',
      objective: 'Leave `db_owner` in `HRDB` empty. Give `hr_web` only `db_datareader` and `db_datawriter` in `HRDB`, and drop `temp_intern` from both `HRDB` and the instance.',
      ticket: { id: 'MSQ-3001', from: 'External audit', priority: 'P2', symptom: 'Audit HR-01: web service runs as db_owner in HRDB and temp_intern still exists.' },
      learn: {
        concept: 'Always add the narrower database roles (db_datareader, db_datawriter) before dropping the broad role (db_owner) so the live application suffers zero downtime, and clean up departed users at both database and server levels.',
        example: "USE HRDB;\nALTER ROLE db_datareader ADD MEMBER hr_web;\nALTER ROLE db_datawriter ADD MEMBER hr_web;\nALTER ROLE db_owner DROP MEMBER hr_web;\nDROP USER temp_intern;\nUSE master;\nDROP LOGIN temp_intern;"
      },
      diagnose: {
        q: 'If you run `DROP LOGIN temp_intern` in master without `DROP USER temp_intern` in HRDB first, what remains behind?',
        options: ['An orphaned user temp_intern inside HRDB still holding its old SID and role memberships', 'The database HRDB refuses to open', 'temp_intern is dropped from HRDB automatically'],
        answer: 0,
        because: 'Server logins and database users live in separate catalogs; dropping only the login leaves an orphaned database user in HRDB.'
      },
      hints: [
        'Switch to `HRDB`, check `EXEC sp_helprolemember \'db_owner\';` and `sys.database_principals`.',
        'Add `db_datareader` and `db_datawriter` to `hr_web` first, then drop `hr_web` from `db_owner`, then drop user + login `temp_intern`.',
        'Run `USE HRDB; ALTER ROLE db_datareader ADD MEMBER hr_web; ALTER ROLE db_datawriter ADD MEMBER hr_web; ALTER ROLE db_owner DROP MEMBER hr_web; DROP USER temp_intern; USE master; DROP LOGIN temp_intern;`'
      ],
      success: [
        { type: 'db_role_members', label: 'HRDB db_owner has no members', db: 'HRDB', role: 'db_owner', equals: [] },
        { type: 'db_role', label: 'hr_web can read (db_datareader)', db: 'HRDB', role: 'db_datareader', user: 'hr_web', expect: true },
        { type: 'db_role', label: 'hr_web can write (db_datawriter)', db: 'HRDB', role: 'db_datawriter', user: 'hr_web', expect: true },
        { type: 'user_absent', label: 'temp_intern user removed from HRDB', db: 'HRDB', user: 'temp_intern' },
        { type: 'no_login', label: 'temp_intern login removed from instance', name: 'temp_intern' }
      ],
      solution: 'USE HRDB;\nALTER ROLE db_datareader ADD MEMBER hr_web;\nALTER ROLE db_datawriter ADD MEMBER hr_web;\nALTER ROLE db_owner DROP MEMBER hr_web;\nDROP USER temp_intern;\nUSE master;\nDROP LOGIN temp_intern;',
      debrief: 'HRDB is locked down cleanly: `hr_web` can read and write application tables but can no longer alter schemas or grant permissions, and `temp_intern` has been cleaned out of both catalogs.'
    },
    {
      id: 'ms-h-contained-clean', engine: 'mssql', level: 3, ch: 'ms-c3',
      title: 'Migrate PartnerPortal to a contained user',
      story: '`PartnerPortal` is about to fail over between instances frequently, and its old mapped user `partner_sync` keeps breaking. Ops wants `partner_sync` converted into a self-contained database user.',
      objective: 'Enable `contained database authentication` on the instance (`RECONFIGURE`), set `PartnerPortal` to `CONTAINMENT = PARTIAL`, replace `partner_sync` in `PartnerPortal` with a contained user `WITH PASSWORD` holding `db_datareader` + `db_datawriter`, and drop the old server login `partner_sync`.',
      ticket: { id: 'MSQ-3004', from: 'Partner integrations', priority: 'P2', symptom: 'Please make partner_sync self-contained inside PartnerPortal so failovers stop breaking auth.' },
      learn: {
        concept: 'Replacing a login-mapped user with a contained user requires turning on instance containment, setting CONTAINMENT = PARTIAL, recreating the database user WITH PASSWORD = ... (plus re-applying roles), and removing the obsolete instance login.',
        example: "EXEC sp_configure 'contained database authentication', 1; RECONFIGURE;\nALTER DATABASE PartnerPortal SET CONTAINMENT = PARTIAL;\nUSE PartnerPortal;\nDROP USER partner_sync;\nCREATE USER partner_sync WITH PASSWORD = 'Strong!Partner-2026';"
      },
      diagnose: {
        q: 'Why must you drop the existing login-mapped `partner_sync` user in `PartnerPortal` before running `CREATE USER partner_sync WITH PASSWORD = ...`?',
        options: ['The database user name partner_sync already exists, causing Msg 15023', 'SQL Server forbids contained users in databases with existing logins', 'Passwords cannot be set after USE master'],
        answer: 0,
        because: 'User names inside a database must be unique (Msg 15023). Re-creating it WITH PASSWORD cleanly replaces the login-mapped SID with a database-contained credential.'
      },
      hints: [
        'Run `sp_configure \'contained database authentication\', 1; RECONFIGURE;` and `ALTER DATABASE PartnerPortal SET CONTAINMENT = PARTIAL;`.',
        'In `PartnerPortal`, `DROP USER partner_sync;`, create it `WITH PASSWORD = ...`, grant `db_datareader` and `db_datawriter`, then `USE master; DROP LOGIN partner_sync;`.',
        "Run `EXEC sp_configure 'contained database authentication', 1; RECONFIGURE; ALTER DATABASE PartnerPortal SET CONTAINMENT = PARTIAL; USE PartnerPortal; DROP USER partner_sync; CREATE USER partner_sync WITH PASSWORD = 'Partn3r!Sync-2026'; ALTER ROLE db_datareader ADD MEMBER partner_sync; ALTER ROLE db_datawriter ADD MEMBER partner_sync; USE master; DROP LOGIN partner_sync;`"
      ],
      success: [
        { type: 'config_in_use', label: 'contained database authentication is enabled in use', name: 'contained database authentication', equals: 1 },
        { type: 'containment', label: 'PartnerPortal uses PARTIAL containment', db: 'PartnerPortal', equals: 'PARTIAL' },
        { type: 'contained_user', label: 'partner_sync authenticates at PartnerPortal (contained user)', db: 'PartnerPortal', user: 'partner_sync' },
        { type: 'no_login', label: 'Old server login partner_sync was removed', name: 'partner_sync' },
        { type: 'db_role', label: 'partner_sync keeps db_datareader', db: 'PartnerPortal', role: 'db_datareader', user: 'partner_sync', expect: true },
        { type: 'db_role', label: 'partner_sync keeps db_datawriter', db: 'PartnerPortal', role: 'db_datawriter', user: 'partner_sync', expect: true }
      ],
      solution: "EXEC sp_configure 'contained database authentication', 1;\nRECONFIGURE;\nALTER DATABASE PartnerPortal SET CONTAINMENT = PARTIAL;\nUSE PartnerPortal;\nDROP USER partner_sync;\nCREATE USER partner_sync WITH PASSWORD = 'Partn3r!Sync-2026';\nALTER ROLE db_datareader ADD MEMBER partner_sync;\nALTER ROLE db_datawriter ADD MEMBER partner_sync;\nUSE master;\nDROP LOGIN partner_sync;",
      debrief: 'Notice the warning: when dropping and re-creating a database user, always record its roles (`sp_helprolemember` / `sys.database_role_members`) first so permissions are restored right away.'
    },
    {
      id: 'ms-h-drill-restore', engine: 'mssql', level: 4, ch: 'ms-c3',
      title: 'Disaster-recovery restore drill',
      story: 'The final audit item requires proof that HRDB’s backup chain actually restores cleanly. This morning’s backups (`HRDB_full_0200.bak`, `HRDB_diff_0600.bak`, and `HRDB_log_0700.trn`) are recorded in `msdb.dbo.backupset`.',
      objective: 'Verify `HRDB_diff_0600.bak` with `RESTORE VERIFYONLY ... WITH CHECKSUM`, then restore HRDB’s chain into a test database named `HRDB_DR` (`full` + `diff` + `log`) and bring `HRDB_DR` `ONLINE` with all 1,285 rows—without disturbing live `HRDB`.',
      ticket: { id: 'MSQ-3009', from: 'Audit & DR team', priority: 'P2', symptom: 'Audit item DR-03: show a verified restore of HRDB into a separate database HRDB_DR using full + differential + log backups.' },
      learn: {
        concept: 'A restore drill validates backups by restoring them under a new database name (such as HRDB_DR): apply the full base WITH NORECOVERY, skip intermediate logs by applying the latest differential WITH NORECOVERY, then apply logs after that differential finishing WITH RECOVERY.',
        example: "RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_diff_0600.bak' WITH CHECKSUM;\nRESTORE DATABASE HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_full_0200.bak' WITH NORECOVERY;\nRESTORE DATABASE HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_diff_0600.bak' WITH NORECOVERY;\nRESTORE LOG HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_log_0700.trn' WITH RECOVERY;"
      },
      diagnose: {
        q: 'Why can you restore into `HRDB_DR` on the same server without overwriting `HRDB`?',
        options: ['Restoring under a distinct target database name leaves the source database online and untouched', 'Differential backups automatically target _DR databases', 'RESTORE DATABASE only copies metadata'],
        answer: 0,
        because: 'Restoring to a side-by-side database name (`WITH MOVE` for physical files on real SQL Server) lets DBAs test full recovery chains regularly without downtime on production.'
      },
      hints: [
        'Query `SELECT database_name, type, media_set_id, backup_finish_date FROM msdb.dbo.backupset WHERE database_name = \'HRDB\' ORDER BY backup_finish_date;` and `msdb.dbo.backupmediafamily`.',
        'Verify `HRDB_diff_0600.bak` with `RESTORE VERIFYONLY ... WITH CHECKSUM;`, then restore `HRDB_full_0200.bak` (`NORECOVERY`), `HRDB_diff_0600.bak` (`NORECOVERY`), and `HRDB_log_0700.trn` (`RECOVERY`) into `HRDB_DR`.',
        "Run `RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_diff_0600.bak' WITH CHECKSUM; RESTORE DATABASE HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_full_0200.bak' WITH NORECOVERY; RESTORE DATABASE HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_diff_0600.bak' WITH NORECOVERY; RESTORE LOG HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_log_0700.trn' WITH RECOVERY;`"
      ],
      success: [
        { type: 'verified', label: 'HRDB_diff_0600.bak verified with CHECKSUM', pathIncludes: 'hrdb_diff_0600.bak', checksum: true },
        { type: 'db_state', label: 'HRDB_DR is restored and ONLINE', db: 'HRDB_DR', equals: 'ONLINE' },
        { type: 'row_count', label: 'HRDB_DR contains all 1,285 Employees through the 07:00 log', db: 'HRDB_DR', table: 'Employees', equals: 1285 },
        { type: 'db_state', label: 'Live HRDB remained ONLINE throughout', db: 'HRDB', equals: 'ONLINE' }
      ],
      solution: "RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_diff_0600.bak' WITH CHECKSUM;\nRESTORE DATABASE HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_full_0200.bak' WITH NORECOVERY;\nRESTORE DATABASE HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_diff_0600.bak' WITH NORECOVERY;\nRESTORE LOG HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_log_0700.trn' WITH RECOVERY;",
      debrief: 'Every real SQL Server backup strategy should pair automated `WITH CHECKSUM` + `VERIFYONLY` checks with periodic restore drills into an isolated database so corrupt files or broken chains are never discovered mid-outage.'
    }
  );

  CHAPTERS.mssql.push({
    id: 'ms-c4', n: 4, name: 'Dawn outage: corruption, TDE & drift', topic: 'SUSPECT recovery, TDE certificates, DENY precedence and server tuning',
    intro: '05:30 AM after a violent storm and UPS drop: `PayrollDB` booted as `SUSPECT`, an archived encrypted backup (`TreasuryDB_Archive.bak`) needs its TDE certificate restored onto this node, BI reports hit unexpected `DENY` errors on `AnalyticsDB`, and instance settings drifted back to defaults.',
    outro: 'Outage resolved. `PayrollDB` is restored cleanly from its verified backup chain (skipping the damaged file), TDE certificates are loaded and backed up, `report_bi` is freed from `db_denydatareader`, and `SQLPROD01` runs with tuned memory, parallelism, and default backup checksums.',
    setup(sv) {
      const B = f => `D:\\MSSQL\\Backup\\${f}`;
      const C = f => `D:\\MSSQL\\Certs\\${f}`;
      const at = iso => { sv.clock = Date.parse(iso); };
      at('2026-12-10T00:00:00Z');
      sv.addDatabase('PayrollDB', { recovery: 'FULL', rows: { Employees: 820 } });
      sv.run(`BACKUP DATABASE PayrollDB TO DISK = '${B('PayrollDB_full_0000.bak')}' WITH CHECKSUM;`);
      at('2026-12-10T02:00:00Z'); sv.changeRows('PayrollDB', r => { r.Employees += 20; });
      sv.run(`BACKUP LOG PayrollDB TO DISK = '${B('PayrollDB_log_0200.trn')}' WITH CHECKSUM;`);
      at('2026-12-10T04:00:00Z');
      sv.run(`BACKUP DATABASE PayrollDB TO DISK = '${B('PayrollDB_bad_0400.bak')}';`);
      sv.markBackupCorrupt(B('PayrollDB_bad_0400.bak'));
      sv.db('PayrollDB').state = 'SUSPECT';

      // TDE setup: TreasuryDB_Archive.bak encrypted with TDE_ArchiveCert_2025 (on disk, not yet loaded on SQLPROD01);
      // TreasuryDB active with TDE_TreasuryCert (loaded on SQLPROD01, never backed up!).
      sv.addCertificate('TDE_TreasuryCert', { subject: 'TreasuryDB Active TDE Certificate' });
      sv.addDatabase('TreasuryDB', { recovery: 'FULL', encrypted: true, encryptCert: 'TDE_TreasuryCert', rows: { Transfers: 510 } });
      sv.addDatabase('TreasuryDB_Archive', { recovery: 'FULL', encrypted: true, encryptCert: 'TDE_ArchiveCert_2025', rows: { HistoricalLedger: 2400 } });
      sv.run(`BACKUP DATABASE TreasuryDB_Archive TO DISK = '${B('TreasuryDB_Archive.bak')}' WITH CHECKSUM;`);
      sv.databases.delete('treasuryDB_archive'.toLowerCase());
      sv.addCertFiles('TDE_ArchiveCert_2025', C('TDE_ArchiveCert_2025.cer'), C('TDE_ArchiveCert_2025.pvk'), 'Vault!Key-2025');

      // AnalyticsDB DENY precedence trap.
      sv.addDatabase('AnalyticsDB', { recovery: 'SIMPLE', rows: { FactSales: 14000 } });
      sv.addLogin('report_bi', { type: 'S', password: '*' });
      sv.addUser('AnalyticsDB', 'report_bi', { sid: sv.login('report_bi').sid, roles: ['db_datareader', 'db_denydatareader'] });
    }
  });

  campaign.mssql.push(
    {
      id: 'ms-h-corrupt-suspect', engine: 'mssql', level: 4, ch: 'ms-c4',
      title: 'Recover SUSPECT PayrollDB past corrupt media',
      story: 'After the power cut, `PayrollDB` shows `SUSPECT` in `sys.databases`. Three backups appear in `msdb.dbo.backupset`: `PayrollDB_full_0000.bak`, `PayrollDB_log_0200.trn`, and a 04:00 full backup `PayrollDB_bad_0400.bak` taken right before the crash without checksums.',
      objective: 'Run `RESTORE VERIFYONLY` on the media (you will see `PayrollDB_bad_0400.bak` fail with `Msg 3241`), verify `PayrollDB_full_0000.bak` `WITH CHECKSUM`, and restore `PayrollDB` cleanly using `PayrollDB_full_0000.bak` (`WITH REPLACE, NORECOVERY`) + `PayrollDB_log_0200.trn` (`WITH RECOVERY`) so `PayrollDB` is `ONLINE` with all 840 `Employees`.',
      ticket: { id: 'MSQ-4001', from: 'NOC & Payroll', priority: 'P1', symptom: 'Msg 926: PayrollDB marked SUSPECT after power event. Verify backups and restore clean state!' },
      learn: {
        concept: 'Never blindly restore the newest backup onto a damaged SUSPECT database—verify backups with RESTORE VERIFYONLY first. When overwriting a SUSPECT database from a clean full + log chain, pass WITH REPLACE, NORECOVERY on the base full restore, then roll forward logs ending WITH RECOVERY.',
        example: "RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_full_0000.bak' WITH CHECKSUM;\nRESTORE DATABASE PayrollDB FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_full_0000.bak' WITH REPLACE, NORECOVERY;\nRESTORE LOG PayrollDB FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_log_0200.trn' WITH RECOVERY;"
      },
      diagnose: {
        q: 'Why does `RESTORE DATABASE PayrollDB ...` require `WITH REPLACE` when `PayrollDB` is marked `SUSPECT`?',
        options: ['SQL Server refuses to overwrite existing database metadata and tail state on a SUSPECT database unless WITH REPLACE is explicitly confirmed', 'WITH REPLACE turns SIMPLE recovery into FULL automatically', 'WITH REPLACE bypasses corrupted media errors'],
        answer: 0,
        because: 'Because `PayrollDB` still exists in `sys.databases`, `WITH REPLACE` explicitly instructs SQL Server to overwrite the damaged database from the verified backup chain.'
      },
      hints: [
        "Inspect `sys.databases` and `msdb.dbo.backupset` + `msdb.dbo.backupmediafamily` (`WHERE database_name = 'PayrollDB'`).",
        "Try `RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_bad_0400.bak'`—it fails checksum/media checks (`Msg 3241`). Verify `PayrollDB_full_0000.bak` `WITH CHECKSUM;` instead.",
        "Run `RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_full_0000.bak' WITH CHECKSUM; RESTORE DATABASE PayrollDB FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_full_0000.bak' WITH REPLACE, NORECOVERY; RESTORE LOG PayrollDB FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_log_0200.trn' WITH RECOVERY;`"
      ],
      success: [
        { type: 'verified', label: 'Clean base PayrollDB_full_0000.bak verified WITH CHECKSUM', pathIncludes: 'payrolldb_full_0000.bak', checksum: true },
        { type: 'db_state', label: 'PayrollDB is back ONLINE', db: 'PayrollDB', equals: 'ONLINE' },
        { type: 'row_count', label: 'PayrollDB Employees restored to 840', db: 'PayrollDB', table: 'Employees', equals: 840 }
      ],
      solution: "RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_full_0000.bak' WITH CHECKSUM;\nRESTORE DATABASE PayrollDB FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_full_0000.bak' WITH REPLACE, NORECOVERY;\nRESTORE LOG PayrollDB FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_log_0200.trn' WITH RECOVERY;",
      debrief: '`CHECKSUM` and `RESTORE VERIFYONLY` caught the silent media corruption before it could overwrite the good chain, and `WITH REPLACE` cleanly recovered `PayrollDB` from the verified full + log sequence.'
    },
    {
      id: 'ms-h-tde-cert', engine: 'mssql', level: 4, ch: 'ms-c4',
      title: 'Restore TDE certificate and archive active keys',
      story: 'Auditors need `D:\\MSSQL\\Backup\\TreasuryDB_Archive.bak` restored as `TreasuryDB_DR`. It was encrypted with `TDE_ArchiveCert_2025` (exported files sit in `D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.cer` and `.pvk`, password `Vault!Key-2025`). Meanwhile, `sys.certificates` shows the active `TDE_TreasuryCert` has **never** been backed up (`pvt_key_last_backup_date` is `NULL`)!',
      objective: 'Load `TDE_ArchiveCert_2025` from `D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.cer` and `.pvk` (`Vault!Key-2025`), restore `TreasuryDB_Archive.bak` into `TreasuryDB_DR` `ONLINE` (`2,400` rows), and back up `TDE_TreasuryCert` with its private key to `D:\\MSSQL\\Certs\\TDE_TreasuryCert.cer` and `.pvk` (using any complex password).',
      ticket: { id: 'MSQ-4002', from: 'Treasury & Risk', priority: 'P1', symptom: 'Msg 33111 restoring TreasuryDB_Archive.bak, plus TDE_TreasuryCert has no private key backup!' },
      learn: {
        concept: 'Transparent Data Encryption (TDE) protects backups using a server certificate. If that certificate is missing on the restore target, RESTORE fails with Msg 33111 until CREATE CERTIFICATE ... FROM FILE ... WITH PRIVATE KEY loads it—which only succeeds if you ran BACKUP CERTIFICATE beforehand!',
        example: "CREATE CERTIFICATE TDE_ArchiveCert_2025 FROM FILE = 'D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.cer' WITH PRIVATE KEY ( FILE = 'D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.pvk', DECRYPTION BY PASSWORD = 'Vault!Key-2025' );\nRESTORE DATABASE TreasuryDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\TreasuryDB_Archive.bak' WITH RECOVERY;\nBACKUP CERTIFICATE TDE_TreasuryCert TO FILE = 'D:\\MSSQL\\Certs\\TDE_TreasuryCert.cer' WITH PRIVATE KEY ( FILE = 'D:\\MSSQL\\Certs\\TDE_TreasuryCert.pvk', ENCRYPTION BY PASSWORD = 'Vault!Key-2026' );"
      },
      diagnose: {
        q: 'Why can a valid TDE-encrypted `.bak` file be completely unrecoverable after a server failure?',
        options: ['The database encryption key inside the backup cannot be decrypted without the server TDE certificate and its private key backup', 'TDE prevents backups from storing table rows', 'CHECKSUM automatically deletes encrypted headers'],
        answer: 0,
        because: 'A TDE `.bak` file stays encrypted on disk; without the matching certificate + private key (stored separately with a strong password), SQL Server raises Msg 33111 and cannot restore it.'
      },
      hints: [
        'Inspect `SELECT * FROM sys.certificates;`—notice `TDE_ArchiveCert_2025` is missing and `TDE_TreasuryCert` has `NULL` in `pvt_key_last_backup_date`.',
        'Load `TDE_ArchiveCert_2025` via `CREATE CERTIFICATE ... FROM FILE = ... WITH PRIVATE KEY ( FILE = ..., DECRYPTION BY PASSWORD = \'Vault!Key-2025\' );`, then restore `TreasuryDB_DR`.',
        "Run `CREATE CERTIFICATE TDE_ArchiveCert_2025 FROM FILE = 'D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.cer' WITH PRIVATE KEY ( FILE = 'D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.pvk', DECRYPTION BY PASSWORD = 'Vault!Key-2025' ); RESTORE DATABASE TreasuryDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\TreasuryDB_Archive.bak' WITH RECOVERY; BACKUP CERTIFICATE TDE_TreasuryCert TO FILE = 'D:\\MSSQL\\Certs\\TDE_TreasuryCert.cer' WITH PRIVATE KEY ( FILE = 'D:\\MSSQL\\Certs\\TDE_TreasuryCert.pvk', ENCRYPTION BY PASSWORD = 'Vault!Key-2026' );`"
      ],
      success: [
        { type: 'cert_exists', label: 'TDE_ArchiveCert_2025 loaded into instance', name: 'TDE_ArchiveCert_2025' },
        { type: 'db_state', label: 'TreasuryDB_DR restored and ONLINE', db: 'TreasuryDB_DR', equals: 'ONLINE' },
        { type: 'row_count', label: 'TreasuryDB_DR HistoricalLedger holds 2,400 rows', db: 'TreasuryDB_DR', table: 'HistoricalLedger', equals: 2400 },
        { type: 'cert_backed_up', label: 'Active TDE_TreasuryCert + private key backed up', name: 'TDE_TreasuryCert' }
      ],
      solution: "CREATE CERTIFICATE TDE_ArchiveCert_2025 FROM FILE = 'D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.cer' WITH PRIVATE KEY ( FILE = 'D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.pvk', DECRYPTION BY PASSWORD = 'Vault!Key-2025' );\nRESTORE DATABASE TreasuryDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\TreasuryDB_Archive.bak' WITH RECOVERY;\nBACKUP CERTIFICATE TDE_TreasuryCert TO FILE = 'D:\\MSSQL\\Certs\\TDE_TreasuryCert.cer' WITH PRIVATE KEY ( FILE = 'D:\\MSSQL\\Certs\\TDE_TreasuryCert.pvk', ENCRYPTION BY PASSWORD = 'Vault!Key-2026' );",
      debrief: 'Certificate backups are step zero of TDE: store `.cer`, `.pvk`, and the encryption password in your offline secret vault immediately after creating any encryption certificate.'
    },
    {
      id: 'ms-h-deny-precedence', engine: 'mssql', level: 3, ch: 'ms-c4',
      title: 'Fix the hidden db_denydatareader trap',
      story: 'The BI service `report_bi` in `AnalyticsDB` is already a member of `db_datareader`, yet queries fail with `SELECT permission denied`. An old offboarding script added `report_bi` to `db_denydatareader`.',
      objective: 'Inspect fixed role memberships inside `AnalyticsDB`, remove `report_bi` from `db_denydatareader`, and verify `report_bi` keeps `db_datareader` without `db_owner` or `db_datawriter`.',
      ticket: { id: 'MSQ-4003', from: 'BI Analytics', priority: 'P2', symptom: 'report_bi is already in db_datareader on AnalyticsDB, yet still receives permission denied.' },
      learn: {
        concept: 'In SQL Server, an explicit DENY (including membership in db_denydatareader or db_denydatawriter) always overrides GRANT/db_datareader—except for sysadmin/dbo. Check EXEC sp_helprolemember inside the database whenever reads fail despite db_datareader.',
        example: "USE AnalyticsDB;\nEXEC sp_helprolemember;\nALTER ROLE db_denydatareader DROP MEMBER report_bi;"
      },
      diagnose: {
        q: 'Why does `report_bi` fail to read tables in `AnalyticsDB` while holding BOTH `db_datareader` and `db_denydatareader`?',
        options: ['DENY always takes precedence over GRANT/db_datareader for normal database users', 'db_datareader grants write access only', 'SQL Server averages role permissions alphabetically'],
        answer: 0,
        because: 'Fixed deny roles (`db_denydatareader`, `db_denydatawriter`) act as explicit `DENY` rules on all user tables, overriding `db_datareader`.'
      },
      hints: [
        'Run `USE AnalyticsDB; EXEC sp_helprolemember;` to see every fixed role membership.',
        'Drop `report_bi` from `db_denydatareader` using `ALTER ROLE ... DROP MEMBER ...`.',
        'Run `USE AnalyticsDB; ALTER ROLE db_denydatareader DROP MEMBER report_bi; USE master;`'
      ],
      success: [
        { type: 'db_role', label: 'report_bi removed from db_denydatareader', db: 'AnalyticsDB', role: 'db_denydatareader', user: 'report_bi', expect: false },
        { type: 'db_role', label: 'report_bi retains db_datareader', db: 'AnalyticsDB', role: 'db_datareader', user: 'report_bi', expect: true },
        { type: 'db_role', label: 'report_bi does not hold db_owner or db_datawriter', db: 'AnalyticsDB', role: 'db_datawriter', user: 'report_bi', expect: false }
      ],
      solution: 'USE AnalyticsDB;\nALTER ROLE db_denydatareader DROP MEMBER report_bi;\nUSE master;',
      debrief: 'Never stack `db_denydatareader` blindly during temporary freezes without auditing `sp_helprolemember`—removing `db_datareader` directly is far cleaner than leaving hidden `DENY` memberships behind.'
    },
    {
      id: 'ms-h-instance-tuning', engine: 'mssql', level: 5, ch: 'ms-c4',
      title: 'Fix SQLPROD01 configuration drift after reboot',
      story: 'Checking `sys.configurations` on the 16 GB host reveals three drifted defaults: `max server memory (MB)` is unlimited (`2147483647`), `cost threshold for parallelism` is still `5`, and `backup checksum default` is `0`.',
      objective: 'Set `max server memory (MB)` to `12288` (leaving 4 GB for the OS), `cost threshold for parallelism` to `50`, and `backup checksum default` to `1`, then run `RECONFIGURE;` so all three show in `value_in_use`.',
      ticket: { id: 'MSQ-4004', from: 'DBA baseline audit', priority: 'P2', symptom: 'sys.configurations shows unlimited max server memory (2147483647), CTFP=5, and backup checksum default=0.' },
      learn: {
        concept: 'Left at 2147483647, SQL Server can starve Windows for RAM. Raising cost threshold for parallelism from 5 to 50 stops tiny queries from going parallel, and backup checksum default = 1 automatically adds integrity checksums to every BACKUP without needing WITH CHECKSUM every time.',
        example: "EXEC sp_configure 'max server memory (MB)', 12288;\nEXEC sp_configure 'cost threshold for parallelism', 50;\nEXEC sp_configure 'backup checksum default', 1;\nRECONFIGURE;"
      },
      diagnose: {
        q: 'What happens if you run `EXEC sp_configure \'max server memory (MB)\', 12288;` without running `RECONFIGURE;` afterward?',
        options: ['config_value updates, but value_in_use (the live runtime limit) stays at the old value until RECONFIGURE runs', 'SQL Server immediately shuts down', 'RECONFIGURE runs automatically after 10 seconds'],
        answer: 0,
        because: '`sp_configure` stages changes in `value` (`config_value`); `RECONFIGURE` applies them to the running engine (`value_in_use`).'
      },
      hints: [
        'Inspect `SELECT name, value, value_in_use FROM sys.configurations;` first.',
        'Call `EXEC sp_configure` for `max server memory (MB)`, `cost threshold for parallelism`, and `backup checksum default`, then finish with `RECONFIGURE;`.',
        "Run `EXEC sp_configure 'max server memory (MB)', 12288; EXEC sp_configure 'cost threshold for parallelism', 50; EXEC sp_configure 'backup checksum default', 1; RECONFIGURE;`"
      ],
      success: [
        { type: 'config_in_use', label: 'max server memory (MB) in use = 12288', name: 'max server memory (MB)', equals: 12288 },
        { type: 'config_in_use', label: 'cost threshold for parallelism in use = 50', name: 'cost threshold for parallelism', equals: 50 },
        { type: 'config_in_use', label: 'backup checksum default in use = 1', name: 'backup checksum default', equals: 1 }
      ],
      solution: "EXEC sp_configure 'max server memory (MB)', 12288;\nEXEC sp_configure 'cost threshold for parallelism', 50;\nEXEC sp_configure 'backup checksum default', 1;\nRECONFIGURE;",
      debrief: 'Every new `BACKUP DATABASE` or `BACKUP LOG` on `SQLPROD01` now writes page checksums automatically—preventing unverified silent corruption like the `PayrollDB` incident.'
    }
  );

  // Each campaign ticket starts from its chapter's state plus the fixes of the
  // tickets before it, so a chapter reads as one continuous incident.
  for (const engine of ['postgres', 'mssql']) {
    for (const chapter of CHAPTERS[engine]) {
      const list = campaign[engine].filter(m => m.ch === chapter.id);
      list.forEach((m, i) => {
        const before = list.slice(0, i);
        if (engine === 'postgres') m.seed = [chapter.seed, ...before.flatMap(p => p.solution)];
        else m.setup = sv => { chapter.setup(sv); for (const p of before) sv.run(p.solution); sv.currentDb = 'master'; };
      });
    }
  }
  postgres.push(...campaign.postgres);
  mssql.push(...campaign.mssql);

  const ENGINES = [
    { id: 'postgres', label: 'PostgreSQL', status: 'live', note: 'Real PostgreSQL running in your browser (PGlite).' },
    { id: 'mssql', label: 'SQL Server (simulated)', status: 'live', note: 'A simulated SQL Server instance (SQLPROD01): logins, users, roles, recovery models and backups, with a limited T-SQL subset. Not a real SQL Server.' }
  ];

  const api = { LEVELS, ENGINES, CHAPTERS, missions: { postgres, mssql } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SQL_MISSIONS = api;
})(typeof window !== 'undefined' ? window : globalThis);
, failReason: 'Run VACUUM (ANALYZE) parcel_telemetry; as a standalone command.' }
      ],
      solution: [
        'ALTER TABLE parcel_telemetry SET (fillfactor = 80, autovacuum_vacuum_scale_factor = 0.05);',
        'VACUUM (ANALYZE) parcel_telemetry;'
      ],
      debrief: 'Note that changing `fillfactor` applies to newly written and updated pages immediately, while existing packed pages gradually adopt the 20% slack as rows are rewritten or re-organized.'
    },
    {
      id: 'pg-h-unused-indexes', engine: 'postgres', level: 5, ch: 'pg-c8',
      title: 'Trim redundant indexes hurting write speed',
      story: 'Inspecting `shipments` shows 4 extra indexes alongside the primary key. Two of them—`idx_ship_dup_status` and `idx_ship_dup_cust`—are low-value / redundant (every lookup on `customer_id` is already served by the composite index `(customer_id, created_at)`).',
      objective: 'Drop the two redundant indexes `idx_ship_dup_status` and `idx_ship_dup_cust`, while keeping `shipments_pkey`, `idx_ship_tracking_uq`, and `idx_ship_customer_created` intact.',
      ticket: { id: 'HAL-3807', from: 'Backend team', priority: 'P3', symptom: 'Bulk shipment inserts slow down every hour—our table has extra single-column indexes nobody queries.' },
      learn: {
        concept: 'Every extra index must be updated on every INSERT and non-HOT UPDATE. Because a composite B-tree index on (customer_id, created_at) already accelerates equality filters on its leading column customer_id, a separate single-column index on (customer_id) is redundant.',
        example: "\\di shipments*\nDROP INDEX idx_ship_dup_cust;"
      },
      diagnose: {
        q: 'Why can `idx_ship_dup_cust` on `(customer_id)` usually be dropped safely when `idx_ship_customer_created` on `(customer_id, created_at)` exists?',
        options: ['A composite B-tree index on (a, b) already covers lookups filtering only on its leading column a', 'PostgreSQL deletes duplicate indexes automatically at vacuum', 'Composite indexes take zero disk space'],
        answer: 0,
        because: 'B-tree entries are ordered by the leading column first, so (customer_id, created_at) serves customer_id = ? predicates directly.'
      },
      hints: [
        'List all indexes with `\\di` or query `pg_indexes WHERE tablename = \'shipments\'`.',
        'Drop only `idx_ship_dup_status` and `idx_ship_dup_cust` — keep `shipments_pkey`, `idx_ship_tracking_uq`, and `idx_ship_customer_created`.',
        'Run `DROP INDEX idx_ship_dup_status; DROP INDEX idx_ship_dup_cust;`'
      ],
      success: [
        { type: 'scalar_equals', label: 'Redundant index idx_ship_dup_status removed', sql: "SELECT NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'shipments' AND indexname = 'idx_ship_dup_status')", equals: 'true', failReason: 'idx_ship_dup_status is still present.' },
        { type: 'scalar_equals', label: 'Redundant index idx_ship_dup_cust removed', sql: "SELECT NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'shipments' AND indexname = 'idx_ship_dup_cust')", equals: 'true', failReason: 'idx_ship_dup_cust is still present.' },
        { type: 'scalar_equals', label: 'Required primary, unique, and composite indexes stay intact', sql: "SELECT count(*) FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'shipments' AND indexname IN ('shipments_pkey','idx_ship_tracking_uq','idx_ship_customer_created')", equals: 3, failReason: 'One of the three required indexes on shipments was dropped.' }
      ],
      solution: [
        'DROP INDEX idx_ship_dup_status;',
        'DROP INDEX idx_ship_dup_cust;'
      ],
      debrief: 'In production, check `pg_stat_user_indexes` (`idx_scan = 0` over several business cycles) before dropping unused indexes, and use `DROP INDEX CONCURRENTLY` to avoid write locks.'
    },
    {
      id: 'pg-h-expr-index', engine: 'postgres', level: 5, ch: 'pg-c8',
      title: 'Why the email index is ignored at login',
      story: 'Portal logins query `SELECT id, full_name FROM portal_users WHERE lower(email) = \'ada@halcyon.example\';`. Even though `idx_portal_users_email` exists on `(email)`, `EXPLAIN` still shows a full `Seq Scan` across `portal_users`.',
      objective: 'Add an expression index on `lower(email)` for `portal_users` and refresh statistics so `EXPLAIN SELECT id, full_name FROM portal_users WHERE lower(email) = \'ada@halcyon.example\'` stops doing a `Seq Scan` and uses an index.',
      ticket: { id: 'HAL-3811', from: 'Auth service', priority: 'P2', symptom: 'Case-insensitive email logins run a Seq Scan on portal_users despite an index on email.' },
      learn: {
        concept: 'Wrapping an indexed column in a function like lower(email) prevents a plain B-tree index on (email) from being used, because the index stores raw mixed-case strings. Creating an expression index ON table (lower(email)) indexes the exact transformed value the WHERE clause searches.',
        example: "CREATE INDEX idx_portal_users_email_lower ON portal_users (lower(email));\nANALYZE portal_users;"
      },
      diagnose: {
        q: 'Why does `WHERE lower(email) = \'ada@halcyon.example\'` ignore a normal B-tree index on `(email)`?',
        options: ['The index stores original mixed-case keys, so it cannot directly locate rows by lower(email) without scanning', 'B-tree indexes do not support text columns', 'lower() disables all indexes in the database'],
        answer: 0,
        because: 'Unless the index key matches the expression (lower(email)), or the column uses a case-insensitive collation / citext, PostgreSQL cannot probe the B-tree directly.'
      },
      hints: [
        'Test `EXPLAIN SELECT id, full_name FROM portal_users WHERE lower(email) = \'ada@halcyon.example\';`.',
        'Create an expression index: `CREATE INDEX ... ON portal_users (lower(email));` and run `ANALYZE portal_users;`.',
        'Run `CREATE INDEX idx_portal_users_email_lower ON portal_users (lower(email)); ANALYZE portal_users;`'
      ],
      success: [
        { type: 'plan_uses_index', label: 'Case-insensitive login query uses an index', query: "SELECT id, full_name FROM portal_users WHERE lower(email) = 'ada@halcyon.example'" },
        { type: 'plan_lacks', label: 'No Seq Scan on portal_users', query: "SELECT id, full_name FROM portal_users WHERE lower(email) = 'ada@halcyon.example'", node: 'Seq Scan' }
      ],
      solution: [
        'CREATE INDEX idx_portal_users_email_lower ON portal_users (lower(email));',
        'ANALYZE portal_users;'
      ],
      debrief: 'Notice the expression in `CREATE INDEX` must match the query’s expression (`lower(email)`); with `ANALYZE`, `EXPLAIN` immediately switches from `Seq Scan` to `Index Scan`.'
    },
    {
      id: 'pg-h-view-invoker', engine: 'postgres', level: 3, ch: 'pg-c9',
      title: 'The view leaking every branch’s orders',
      story: '`client_orders` has Row-Level Security enabled so `region_north` sees only 2 orders and `region_south` sees 3. However, the support view `v_client_orders` is owned by `postgres` and returns all 5 rows to both roles!',
      objective: 'Update `v_client_orders` with `security_invoker = true` so queries through the view enforce Row-Level Security for the calling role (`region_north` sees 2 rows, `region_south` sees 3 rows).',
      ticket: { id: 'HAL-3901', from: 'Security audit', priority: 'P1', symptom: 'SET ROLE region_north; SELECT count(*) FROM v_client_orders; returns 5 instead of 2!' },
      learn: {
        concept: 'By default in PostgreSQL, views check table privileges and Row-Level Security policies using the view owner’s permissions—so a superuser-owned view silently bypasses RLS. Setting ALTER VIEW v WITH (security_invoker = true) checks permissions and RLS using the caller’s role.',
        example: "ALTER VIEW v_client_orders SET (security_invoker = true);\nSET ROLE region_north; SELECT count(*) FROM v_client_orders; RESET ROLE;"
      },
      diagnose: {
        q: 'Why did `v_client_orders` return all 5 rows to `region_north` even though RLS is enabled on `client_orders`?',
        options: ['Views default to security_invoker = false, executing base-table access with the view owner (postgres, a superuser who bypasses RLS)', 'Views cannot read tables that have RLS enabled', 'GRANT SELECT on a view disables RLS globally'],
        answer: 0,
        because: 'Superusers bypass RLS by default; setting `security_invoker = true` forces RLS evaluation against `current_user` (the caller).'
      },
      hints: [
        'Verify the leak with `SET ROLE region_north; SELECT * FROM v_client_orders; RESET ROLE;`.',
        'Use `ALTER VIEW v_client_orders SET (security_invoker = true);` (PostgreSQL 15+).',
        'Run `ALTER VIEW v_client_orders SET (security_invoker = true);`'
      ],
      success: [
        { type: 'scalar_as_role', label: 'region_north sees only its 2 orders via v_client_orders', role: 'region_north', sql: 'SELECT count(*) FROM v_client_orders', equals: 2, failReason: 'region_north still sees the wrong number of rows through v_client_orders.' },
        { type: 'scalar_as_role', label: 'region_south sees only its 3 orders via v_client_orders', role: 'region_south', sql: 'SELECT count(*) FROM v_client_orders', equals: 3, failReason: 'region_south still sees the wrong number of rows through v_client_orders.' }
      ],
      solution: [
        'ALTER VIEW v_client_orders SET (security_invoker = true);'
      ],
      debrief: 'Always audit views built over RLS-protected tables: in PostgreSQL 15+, `WITH (security_invoker = true)` ensures views never escalate privileges or bypass row isolation.'
    },
    {
      id: 'pg-h-fts-gin', engine: 'postgres', level: 5, ch: 'pg-c9',
      title: 'Accelerate full-text ticket search with GIN',
      story: 'Agents search `support_tickets` using `to_tsvector(\'english\', body) @@ to_tsquery(\'english\', \'customs & delay\')`. With 15,000 tickets, every keyword search triggers a `Seq Scan`.',
      objective: 'Create a GIN index on `to_tsvector(\'english\', body)` for `support_tickets` and run `ANALYZE support_tickets;` so full-text search uses an index scan without a `Seq Scan`.',
      ticket: { id: 'HAL-3904', from: 'Support tooling', priority: 'P2', symptom: 'Full-text searches for "customs & delay" on support_tickets are running full sequential scans.' },
      learn: {
        concept: 'Generalized Inverted Indexes (GIN) map individual lexemes inside tsvector expressions directly to matching row pointers. Unlike B-tree, a GIN index accelerates full-text @@ queries across long text columns.',
        example: "CREATE INDEX idx_support_tickets_fts ON support_tickets USING gin (to_tsvector('english', body));\nANALYZE support_tickets;"
      },
      diagnose: {
        q: 'Why does a plain B-tree index on `(body)` fail to speed up `to_tsvector(\'english\', body) @@ to_tsquery(...)`?',
        options: ['B-tree sorts whole strings from start to finish; full-text search looks up tokenized lexemes anywhere in the body, requiring a GIN index on to_tsvector(...)', 'B-tree cannot index columns longer than 10 characters', 'to_tsquery forces sequential scans by design'],
        answer: 0,
        because: 'GIN indexes store an inverted list of lexemes produced by `to_tsvector(\'english\', body)` so multi-word `@@` queries intersect matching row sets quickly.'
      },
      hints: [
        'Check the current plan with `EXPLAIN SELECT id, subject FROM support_tickets WHERE to_tsvector(\'english\', body) @@ to_tsquery(\'english\', \'customs & delay\');`.',
        'Use `USING gin (to_tsvector(\'english\', body))` on `support_tickets`, then `ANALYZE support_tickets;`.',
        "Run `CREATE INDEX idx_support_tickets_fts ON support_tickets USING gin (to_tsvector('english', body)); ANALYZE support_tickets;`"
      ],
      success: [
        { type: 'plan_uses_index', label: 'Full-text query uses a GIN index', query: "SELECT id, subject FROM support_tickets WHERE to_tsvector('english', body) @@ to_tsquery('english', 'customs & delay')" },
        { type: 'plan_lacks', label: 'No Seq Scan on support_tickets', query: "SELECT id, subject FROM support_tickets WHERE to_tsvector('english', body) @@ to_tsquery('english', 'customs & delay')", node: 'Seq Scan' }
      ],
      solution: [
        "CREATE INDEX idx_support_tickets_fts ON support_tickets USING gin (to_tsvector('english', body));",
        'ANALYZE support_tickets;'
      ],
      debrief: 'Notice the text-search configuration (`\'english\'`) in the index expression must match the query (`to_tsvector(\'english\', body)`); storing a generated `tsvector` column avoids recomputing vectors at query time.'
    },
    {
      id: 'pg-h-lockdown-func', engine: 'postgres', level: 3, ch: 'pg-c9',
      title: 'Lock down an exposed SECURITY DEFINER function',
      story: 'The legacy helper function `reset_api_quota(t_name text)` runs with `SECURITY DEFINER`, has no `search_path` pinned, and inherits PostgreSQL’s default `EXECUTE` grant to `PUBLIC`—meaning `extern_ro` can wipe any tenant’s API quota!',
      objective: 'Pin `search_path = pg_catalog, public` on `reset_api_quota(text)`, revoke `EXECUTE` from `PUBLIC`, and grant `EXECUTE` only to `ops_admin`.',
      ticket: { id: 'HAL-3908', from: 'Security audit', priority: 'P1', symptom: 'Read-only account extern_ro was able to execute reset_api_quota(\'acme\') and overwrite api_tenants.' },
      learn: {
        concept: 'Newly created functions in PostgreSQL grant EXECUTE to PUBLIC by default. Whenever a function uses SECURITY DEFINER, you must both pin SET search_path = pg_catalog, public AND explicitly REVOKE ALL ON FUNCTION ... FROM PUBLIC before granting EXECUTE only to trusted roles.',
        example: "ALTER FUNCTION reset_api_quota(text) SET search_path = pg_catalog, public;\nREVOKE ALL ON FUNCTION reset_api_quota(text) FROM PUBLIC;\nGRANT EXECUTE ON FUNCTION reset_api_quota(text) TO ops_admin;"
      },
      diagnose: {
        q: 'Why can `extern_ro` reset `api_tenants.quota` via `reset_api_quota(\'acme\')` even though `extern_ro` has zero privileges on `api_tenants`?',
        options: ['Functions grant EXECUTE to PUBLIC by default, and SECURITY DEFINER executes with the owner (postgres) privileges', 'Read-only roles automatically gain UPDATE on tables whose names start with api_', 'SQL functions ignore all table grants'],
        answer: 0,
        because: 'Because `SECURITY DEFINER` runs as the elevated owner and `PUBLIC` starts with `EXECUTE` rights, every role in the database can invoke it unless revoked.'
      },
      hints: [
        'Use `ALTER FUNCTION reset_api_quota(text) SET search_path = pg_catalog, public;`.',
        'Revoke from `PUBLIC`: `REVOKE ALL ON FUNCTION reset_api_quota(text) FROM PUBLIC;`.',
        'Run `ALTER FUNCTION reset_api_quota(text) SET search_path = pg_catalog, public; REVOKE ALL ON FUNCTION reset_api_quota(text) FROM PUBLIC; GRANT EXECUTE ON FUNCTION reset_api_quota(text) TO ops_admin;`'
      ],
      success: [
        { type: 'behaves', label: 'extern_ro is denied executing reset_api_quota', role: 'extern_ro', steps: ["SELECT reset_api_quota('acme')"], expectError: 'permission denied', failReason: 'extern_ro can still execute reset_api_quota.' },
        { type: 'behaves', label: 'ops_admin can execute reset_api_quota cleanly', role: 'ops_admin', steps: ["SELECT reset_api_quota('acme')"], sql: "SELECT quota FROM api_tenants WHERE tenant_name = 'acme'", equals: 1000, failReason: 'ops_admin could not call reset_api_quota.' },
        { type: 'scalar_equals', label: 'reset_api_quota has search_path pinned', sql: "SELECT coalesce((SELECT EXISTS (SELECT 1 FROM unnest(proconfig) c WHERE c LIKE 'search_path=%') FROM pg_proc WHERE proname = 'reset_api_quota'), false)", equals: 'true', failReason: 'Pin search_path on reset_api_quota.' }
      ],
      solution: [
        'ALTER FUNCTION reset_api_quota(text) SET search_path = pg_catalog, public;',
        'REVOKE ALL ON FUNCTION reset_api_quota(text) FROM PUBLIC;',
        'GRANT EXECUTE ON FUNCTION reset_api_quota(text) TO ops_admin;'
      ],
      debrief: 'Every `SECURITY DEFINER` function needs two locks: a pinned `search_path` so callers cannot shadow system functions, and explicit `REVOKE ... FROM PUBLIC` so only intended roles can invoke it.'
    }
  );

  CHAPTERS.mssql.push({
    id: 'ms-c2', n: 2, name: 'Month-end close', topic: 'Point-in-time restore, differentials, safe copies and ownership',
    intro: 'Tuesday 8 December, the busiest week of Finance\'s month. At 10:14 an archive job deleted invoices it should have kept. Over the next hours you will undo it, give the developers their copy safely, finish an offboarding the previous DBA left half done, and tidy the test databases.',
    outro: 'Chapter complete. BillingDB is back to the minute before the bad DELETE without losing a morning of work, the developers have a verified copy that did not disturb the backup chain, no database depends on a departed admin, and the test servers stop filling the disk. Month-end can close.',
    setup(sv) {
      const B = f => `D:\\MSSQL\\Backup\\${f}`;
      const at = iso => { sv.clock = Date.parse(iso); };
      at('2026-12-06T01:00:00Z');
      sv.addDatabase('BillingDB', { recovery: 'FULL', rows: { Invoices: 51000 } });
      sv.run(`BACKUP DATABASE BillingDB TO DISK = '${B('BillingDB_full_20261206.bak')}' WITH CHECKSUM;`);
      at('2026-12-06T14:00:00Z'); sv.changeRows('BillingDB', r => { r.Invoices += 400; });
      at('2026-12-07T00:30:00Z'); sv.run(`BACKUP LOG BillingDB TO DISK = '${B('BillingDB_log_20261207_0030.trn')}' WITH CHECKSUM;`);
      at('2026-12-07T01:00:00Z'); sv.run(`BACKUP DATABASE BillingDB TO DISK = '${B('BillingDB_diff_20261207.bak')}' WITH DIFFERENTIAL, CHECKSUM;`);
      at('2026-12-07T11:00:00Z'); sv.changeRows('BillingDB', r => { r.Invoices += 600; });
      at('2026-12-07T12:00:00Z'); sv.run(`BACKUP LOG BillingDB TO DISK = '${B('BillingDB_log_20261207_1200.trn')}' WITH CHECKSUM;`);
      at('2026-12-07T15:00:00Z'); sv.run(`BACKUP DATABASE BillingDB TO DISK = '${B('BillingDB_copy_tomas.bak')}' WITH COPY_ONLY;`);
      at('2026-12-07T18:00:00Z'); sv.changeRows('BillingDB', r => { r.Invoices += 300; });
      at('2026-12-08T00:30:00Z'); sv.run(`BACKUP LOG BillingDB TO DISK = '${B('BillingDB_log_20261208_0030.trn')}' WITH CHECKSUM;`);
      at('2026-12-08T01:00:00Z'); sv.run(`BACKUP DATABASE BillingDB TO DISK = '${B('BillingDB_diff_20261208.bak')}' WITH DIFFERENTIAL, CHECKSUM;`);
      at('2026-12-08T08:00:00Z'); sv.changeRows('BillingDB', r => { r.Invoices += 250; });
      at('2026-12-08T09:00:00Z'); sv.run(`BACKUP LOG BillingDB TO DISK = '${B('BillingDB_log_20261208_0900.trn')}' WITH CHECKSUM;`);
      at('2026-12-08T09:40:00Z'); sv.changeRows('BillingDB', r => { r.Invoices += 120; });
      at('2026-12-08T10:00:00Z'); sv.run(`BACKUP LOG BillingDB TO DISK = '${B('BillingDB_log_20261208_1000.trn')}' WITH CHECKSUM;`);
      at('2026-12-08T10:05:00Z'); sv.changeRows('BillingDB', r => { r.Invoices += 35; });
      at('2026-12-08T10:14:20Z'); sv.changeRows('BillingDB', r => { r.Invoices -= 1200; });   // the archive job's DELETE
      at('2026-12-08T10:20:00Z'); sv.changeRows('BillingDB', r => { r.Invoices += 10; });
      at('2026-12-08T10:30:00Z'); sv.run(`BACKUP LOG BillingDB TO DISK = '${B('BillingDB_log_20261208_1030.trn')}' WITH CHECKSUM;`);
      at('2026-12-08T10:35:00Z'); sv.changeRows('BillingDB', r => { r.Invoices += 5; });
      // Offboarding left half done: Dana's login still owns two databases.
      sv.addLogin('CORP\\dana', { type: 'U', roles: ['sysadmin'] });
      sv.addDatabase('ReportingDB', { recovery: 'SIMPLE', rows: { InvoiceFacts: 51000 }, ownerSid: sv.login('CORP\\dana').sid });
      sv.addDatabase('ArchiveDB', { recovery: 'SIMPLE', rows: { OldInvoices: 830000 }, ownerSid: sv.login('CORP\\dana').sid });
      // Test databases created from production backups, still in FULL recovery with no log backups.
      for (const [name, used] of [['DevBilling', 96.4], ['QA_Shipments', 91.8], ['Sandbox_Tomas', 88.2]]) {
        sv.addDatabase(name, { recovery: 'FULL', hasFull: true, logChain: true, rows: { Invoices: 50000 } });
        const d = sv.db(name); d.logSizeMb = 30720; d.logUsedPct = used; d.logReuseWait = 'LOG_BACKUP';
      }
      at('2026-12-08T10:41:00Z');
    }
  });

  campaign.mssql.push(
    {
      id: 'ms-h-pitr', engine: 'mssql', level: 4, ch: 'ms-c2',
      title: 'The DELETE at 10:14',
      story: 'At 10:14:20 the archive job deleted 1,200 invoices from BillingDB that should have stayed. Everything written before 10:14 is good. Finance accepts losing the few invoices entered after 10:14, but nothing before it. The auditors also want a log backup of everything up to now, before anything is overwritten.',
      objective: "Back up the tail of BillingDB's log, then restore BillingDB to its state at 2026-12-08 10:14:00 and bring it online. Use the fewest backups you can: start from the right full backup and the latest differential that applies.",
      ticket: { id: 'FIN-0501', from: 'Head of Finance', priority: 'P1', symptom: '1,200 open invoices vanished at 10:14 during month-end. The archive job log says it ran DELETE without its date filter.' },
      learn: {
        concept: 'A point-in-time restore replays the log up to a moment. Restore the full backup and the latest differential WITH NORECOVERY, then each log backup in order with STOPAT = the target time; the log that contains the target stops there and, with RECOVERY, brings the database online. A differential only restores on top of the full backup it is based on; copy-only fulls are never a differential base.',
        example: "BACKUP LOG Sales TO DISK = 'D:\\Backup\\Sales_tail.trn' WITH NORECOVERY;\nRESTORE DATABASE Sales FROM DISK = 'D:\\Backup\\Sales_full.bak' WITH NORECOVERY;\nRESTORE DATABASE Sales FROM DISK = 'D:\\Backup\\Sales_diff.bak' WITH NORECOVERY;\nRESTORE LOG Sales FROM DISK = 'D:\\Backup\\Sales_log1.trn' WITH STOPAT = '2026-12-08 10:14:00', NORECOVERY;\nRESTORE LOG Sales FROM DISK = 'D:\\Backup\\Sales_log2.trn' WITH STOPAT = '2026-12-08 10:14:00', RECOVERY;"
      },
      diagnose: {
        q: "msdb lists Monday 15:00's BillingDB_copy_tomas.bak as the most recent full backup before today's differential. Why not start from it?",
        options: ['It is COPY_ONLY, so it is not the base of the differentials; restoring today\'s differential on top of it fails with error 3136', 'Copy-only backups cannot be restored at all', 'It is newer, so it would restore past 10:14'],
        answer: 0,
        because: 'Differentials record changes since the last full backup that was not copy-only, here Sunday\'s. A copy-only full can be restored on its own, but no differential fits on top of it.'
      },
      hints: [
        "List the history: `SELECT type, backup_finish_date, is_copy_only, first_lsn, last_lsn, media_set_id FROM msdb.dbo.backupset WHERE database_name = 'BillingDB' ORDER BY backup_finish_date;` then match media_set_id in msdb.dbo.backupmediafamily for the file names.",
        "From master: tail-log backup WITH NORECOVERY; Sunday's full and today's differential WITH NORECOVERY; then the 09:00, 10:00 and 10:30 logs, each WITH STOPAT = '2026-12-08 10:14:00'. Only the 10:30 log contains 10:14, so give that one RECOVERY.",
        "Run `USE master; BACKUP LOG BillingDB TO DISK = 'D:\\MSSQL\\Backup\\BillingDB_tail.trn' WITH NORECOVERY;` `RESTORE DATABASE BillingDB FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_full_20261206.bak' WITH NORECOVERY;` `RESTORE DATABASE BillingDB FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_diff_20261208.bak' WITH NORECOVERY;` then RESTORE LOG for BillingDB_log_20261208_0900.trn and _1000.trn WITH STOPAT = '2026-12-08 10:14:00', NORECOVERY, and _1030.trn WITH STOPAT = '2026-12-08 10:14:00', RECOVERY."
      ],
      success: [
        { type: 'backup_exists', label: 'A tail-log backup preserves everything up to now', db: 'BillingDB', backupType: 'L', after: '2026-12-08T10:41:00Z', failReason: 'Take a log backup of BillingDB before restoring over it, so the work after 10:30 is not lost for the auditors.' },
        { type: 'db_state', label: 'BillingDB is ONLINE', db: 'BillingDB', equals: 'ONLINE' },
        { type: 'row_count', label: 'Invoices are as they were at 10:14:00, before the DELETE', db: 'BillingDB', table: 'Invoices', equals: 52705 }
      ],
      solution: "USE master;\nBACKUP LOG BillingDB TO DISK = 'D:\\MSSQL\\Backup\\BillingDB_tail.trn' WITH NORECOVERY;\nRESTORE DATABASE BillingDB FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_full_20261206.bak' WITH NORECOVERY;\nRESTORE DATABASE BillingDB FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_diff_20261208.bak' WITH NORECOVERY;\nRESTORE LOG BillingDB FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_log_20261208_0900.trn' WITH STOPAT = '2026-12-08 10:14:00', NORECOVERY;\nRESTORE LOG BillingDB FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_log_20261208_1000.trn' WITH STOPAT = '2026-12-08 10:14:00', NORECOVERY;\nRESTORE LOG BillingDB FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_log_20261208_1030.trn' WITH STOPAT = '2026-12-08 10:14:00', RECOVERY;",
      debrief: 'BillingDB has 52,705 invoices again: the 1,200 deleted at 10:14:20 are back, and the 15 entered after 10:14 must be re-keyed. The differential let you skip two days of log backups. Take a new full backup now; the restored database has started a new recovery path. In real incidents, restore to a copy first (with MOVE) and compare, or use STANDBY to inspect before recovering.'
    },
    {
      id: 'ms-h-copy-only', engine: 'mssql', level: 4, ch: 'ms-c2',
      title: 'A copy for the developers',
      story: 'Tomás needs this morning\'s BillingDB to reproduce a month-end bug. Last month an ad-hoc full backup for the same purpose became the base of the nightly differentials, the file was deleted from his laptop, and the next restore drill failed with error 3136. This time the copy must not disturb the backup chain, and it must be proven readable before it leaves the server.',
      objective: "Take a full backup of BillingDB to 'D:\\MSSQL\\Backup\\BillingDB_dev_20261208.bak' that does not change the differential base, with backup checksums, and verify that file with RESTORE VERIFYONLY using its checksums.",
      ticket: { id: 'FIN-0507', from: 'Tomás, developer', priority: 'P3', symptom: 'Can I have a copy of BillingDB as of today? I promise not to break the backups this time.' },
      learn: {
        concept: 'COPY_ONLY makes a full backup that stands outside the normal sequence: it does not become the differential base and does not affect the log chain. WITH CHECKSUM stores checksums in the backup so RESTORE VERIFYONLY ... WITH CHECKSUM can prove every page is readable without restoring it.',
        example: "BACKUP DATABASE Sales TO DISK = 'D:\\Backup\\Sales_copy.bak' WITH COPY_ONLY, CHECKSUM;\nRESTORE VERIFYONLY FROM DISK = 'D:\\Backup\\Sales_copy.bak' WITH CHECKSUM;"
      },
      diagnose: {
        q: 'What goes wrong if the developer copy is an ordinary full backup?',
        options: ['It becomes the base for the following differentials, so restores then need that file, wherever it ends up', 'Ordinary full backups delete the transaction log', 'Nothing, a full backup never affects other backups'],
        answer: 0,
        because: 'Every differential is based on the most recent full backup that was not copy-only. If that file leaves the server, the differentials taken after it cannot be restored (error 3136 against the older full).'
      },
      hints: [
        'Two options on the BACKUP: one keeps it out of the chain, the other adds checksums.',
        'Then RESTORE VERIFYONLY FROM DISK = ... WITH CHECKSUM. Verifying without CHECKSUM checks much less.',
        "Run `BACKUP DATABASE BillingDB TO DISK = 'D:\\MSSQL\\Backup\\BillingDB_dev_20261208.bak' WITH COPY_ONLY, CHECKSUM;` then `RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_dev_20261208.bak' WITH CHECKSUM;`"
      ],
      success: [
        { type: 'backup_exists', label: 'A COPY_ONLY full backup with checksums was taken', db: 'BillingDB', backupType: 'D', copyOnly: true, checksum: true, after: '2026-12-08T10:41:00Z' },
        { type: 'no_backup', label: 'The differential base was left alone (no ordinary full backup)', db: 'BillingDB', backupType: 'D', copyOnly: false, after: '2026-12-08T10:41:00Z', failReason: 'An ordinary full backup was taken: it is now the base for the next differentials.' },
        { type: 'verified', label: 'The copy was verified with RESTORE VERIFYONLY ... WITH CHECKSUM', pathIncludes: 'billingdb_dev_20261208.bak', checksum: true }
      ],
      solution: "BACKUP DATABASE BillingDB TO DISK = 'D:\\MSSQL\\Backup\\BillingDB_dev_20261208.bak' WITH COPY_ONLY, CHECKSUM;\nRESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\BillingDB_dev_20261208.bak' WITH CHECKSUM;",
      debrief: 'VERIFYONLY proves the file is complete and its checksums match; only a real test restore proves the data inside is usable, so schedule restore drills too. If the copy leaves the building, it holds production data: mask it or restrict who gets it.'
    },
    {
      id: 'ms-h-owner', engine: 'mssql', level: 3, ch: 'ms-c2',
      title: "Dana's login will not go away",
      story: 'HR closed Dana\'s account a week ago, and the offboarding checklist says "remove SQL logins". The ticket was marked done, but CORP\\dana is still a login on SQLPROD01, with sysadmin. The last attempt to drop it failed.',
      objective: 'Find every database CORP\\dana owns, make sa their owner, and drop the login CORP\\dana. Keep the databases.',
      ticket: { id: 'FIN-0511', from: 'Security audit', priority: 'P2', symptom: "Msg 15174: Login 'CORP\\dana' owns one or more database(s). Change the owner of the database(s) before dropping the login." },
      learn: {
        concept: 'Every database has an owner login, stored as owner_sid in sys.databases and mapped to the dbo user inside it. A login that owns a database cannot be dropped. ALTER AUTHORIZATION ON DATABASE::name TO login changes the owner.',
        example: "SELECT name, SUSER_SNAME(owner_sid) AS owner FROM sys.databases;\nALTER AUTHORIZATION ON DATABASE::Sales TO sa;\nDROP LOGIN [CORP\\someone];"
      },
      diagnose: {
        q: 'Why does SQL Server refuse to drop a login that owns a database?',
        options: ['The database\'s owner_sid would point to a login that no longer exists', 'Dropping it would delete the databases too', 'Only the owner can drop their own login'],
        answer: 0,
        because: 'The owner is recorded by SID. Dropping the login would leave databases owned by nobody that can be resolved, so SQL Server makes you choose a new owner first.'
      },
      hints: [
        "List owners with `SELECT name, SUSER_SNAME(owner_sid) AS owner FROM sys.databases;`",
        'ALTER AUTHORIZATION ON DATABASE::<name> TO sa for each database Dana owns, then DROP LOGIN.',
        'Run `ALTER AUTHORIZATION ON DATABASE::ReportingDB TO sa; ALTER AUTHORIZATION ON DATABASE::ArchiveDB TO sa; DROP LOGIN [CORP\\dana];`'
      ],
      success: [
        { type: 'db_owner', label: 'sa owns ReportingDB', db: 'ReportingDB', login: 'sa' },
        { type: 'db_owner', label: 'sa owns ArchiveDB', db: 'ArchiveDB', login: 'sa' },
        { type: 'no_login', label: 'The login CORP\\dana is gone', name: 'CORP\\dana' },
        { type: 'db_state', label: 'ReportingDB is still online', db: 'ReportingDB', equals: 'ONLINE' },
        { type: 'db_state', label: 'ArchiveDB is still online', db: 'ArchiveDB', equals: 'ONLINE' }
      ],
      solution: 'ALTER AUTHORIZATION ON DATABASE::ReportingDB TO sa;\nALTER AUTHORIZATION ON DATABASE::ArchiveDB TO sa;\nDROP LOGIN [CORP\\dana];',
      debrief: 'Many teams make sa (often disabled) or a dedicated, disabled owner login the owner of every database, so ownership never depends on a person. Also check SQL Agent jobs, which have owners too; the simulator does not model them.'
    },
    {
      id: 'ms-h-recovery-drift', engine: 'mssql', level: 3, ch: 'ms-c2',
      title: 'The test databases are eating the disk',
      story: 'The test databases were created by restoring production backups, so they kept the FULL recovery model. Nobody backs up their logs, so each log has grown to 30 GB and the log drive is at 94%. Point-in-time recovery is not needed for test copies.',
      objective: 'Switch every non-production database (DevBilling, QA_Shipments, Sandbox_Tomas) to the SIMPLE recovery model. Production BillingDB must stay in FULL.',
      ticket: { id: 'FIN-0514', from: 'Monitoring alert', priority: 'P2', symptom: 'Volume L:\\ (SQL logs) at 94% on SQLPROD01. Growing about 2 GB a day.' },
      learn: {
        concept: 'Under FULL recovery the log is only reused after a log backup. Under SIMPLE it is reused automatically after checkpoints, but log backups and point-in-time restore are no longer possible. Choose per database by how much data loss it can afford.',
        example: "SELECT name, recovery_model_desc, log_reuse_wait_desc FROM sys.databases;\nALTER DATABASE TestDB SET RECOVERY SIMPLE;\nDBCC SQLPERF(LOGSPACE);"
      },
      diagnose: {
        q: 'Why not switch BillingDB to SIMPLE as well to save space?',
        options: ['It would end its log chain: no more log backups and no point-in-time restore like this morning\'s', 'SIMPLE is not allowed on databases larger than 10 GB', 'SIMPLE makes queries slower'],
        answer: 0,
        because: 'This morning\'s restore to 10:14 was only possible because BillingDB is in FULL with regular log backups. Test copies do not need that, production does.'
      },
      hints: [
        "Check `SELECT name, recovery_model_desc, log_reuse_wait_desc FROM sys.databases;` and `DBCC SQLPERF(LOGSPACE);`",
        'One ALTER DATABASE ... SET RECOVERY SIMPLE per test database.',
        'Run `ALTER DATABASE DevBilling SET RECOVERY SIMPLE; ALTER DATABASE QA_Shipments SET RECOVERY SIMPLE; ALTER DATABASE Sandbox_Tomas SET RECOVERY SIMPLE;`'
      ],
      success: [
        { type: 'recovery_model', label: 'DevBilling is SIMPLE', db: 'DevBilling', equals: 'SIMPLE' },
        { type: 'recovery_model', label: 'QA_Shipments is SIMPLE', db: 'QA_Shipments', equals: 'SIMPLE' },
        { type: 'recovery_model', label: 'Sandbox_Tomas is SIMPLE', db: 'Sandbox_Tomas', equals: 'SIMPLE' },
        { type: 'recovery_model', label: 'BillingDB stays FULL', db: 'BillingDB', equals: 'FULL' },
        { type: 'log_reuse', label: 'DevBilling\'s log can be reused again', db: 'DevBilling', equals: 'NOTHING' }
      ],
      solution: 'ALTER DATABASE DevBilling SET RECOVERY SIMPLE;\nALTER DATABASE QA_Shipments SET RECOVERY SIMPLE;\nALTER DATABASE Sandbox_Tomas SET RECOVERY SIMPLE;',
      debrief: 'The space inside each log can now be reused, but the log files stay 30 GB on disk: shrinking a file (DBCC SHRINKFILE) is a separate, one-off step that the simulator does not model. Fix the cause too: set SIMPLE in the script that refreshes test databases.'
    }
  );

  CHAPTERS.mssql.push({
    id: 'ms-c3', n: 3, name: 'Security & continuity audit', topic: 'Database roles, contained migration and DR drill',
    intro: 'Quarter-end external auditors arrived on SQLPROD01 with three findings across HR and Partner services: over-privileged web accounts, an uncontained portal migration, and an untested DR restore chain.',
    outro: 'Audit complete. HRDB runs under least-privilege data roles, PartnerPortal carries its own contained credential without cluttering instance logins, and your verified HRDB_DR restore drill proved the full + differential + log chain comes online cleanly.',
    setup(sv) {
      const B = f => `D:\\MSSQL\\Backup\\${f}`;
      const at = iso => { sv.clock = Date.parse(iso); };
      at('2026-12-09T02:00:00Z');
      sv.addDatabase('HRDB', { recovery: 'FULL', rows: { Employees: 1240 } });
      sv.run(`BACKUP DATABASE HRDB TO DISK = '${B('HRDB_full_0200.bak')}' WITH CHECKSUM;`);
      at('2026-12-09T05:00:00Z'); sv.changeRows('HRDB', r => { r.Employees += 30; });
      at('2026-12-09T06:00:00Z'); sv.run(`BACKUP DATABASE HRDB TO DISK = '${B('HRDB_diff_0600.bak')}' WITH DIFFERENTIAL, CHECKSUM;`);
      at('2026-12-09T06:30:00Z'); sv.changeRows('HRDB', r => { r.Employees += 15; });
      at('2026-12-09T07:00:00Z'); sv.run(`BACKUP LOG HRDB TO DISK = '${B('HRDB_log_0700.trn')}' WITH CHECKSUM;`);
      sv.addLogin('hr_web', { type: 'S', password: '*' });
      sv.addLogin('temp_intern', { type: 'S', password: '*' });
      sv.addUser('HRDB', 'hr_web', { sid: sv.login('hr_web').sid, roles: ['db_owner'] });
      sv.addUser('HRDB', 'temp_intern', { sid: sv.login('temp_intern').sid, roles: ['db_datareader'] });
      sv.addDatabase('PartnerPortal', { recovery: 'SIMPLE' });
      sv.addLogin('partner_sync', { type: 'S', password: '*' });
      sv.addUser('PartnerPortal', 'partner_sync', { sid: sv.login('partner_sync').sid, roles: ['db_datareader', 'db_datawriter'] });
    }
  });

  campaign.mssql.push(
    {
      id: 'ms-h-app-roles', engine: 'mssql', level: 3, ch: 'ms-c3',
      title: 'Harden HRDB permissions',
      story: 'Inspecting HRDB reveals `hr_web` inside `db_owner` and a stale summer account `temp_intern` still enabled with a database user and server login.',
      objective: 'Leave `db_owner` in `HRDB` empty. Give `hr_web` only `db_datareader` and `db_datawriter` in `HRDB`, and drop `temp_intern` from both `HRDB` and the instance.',
      ticket: { id: 'MSQ-3001', from: 'External audit', priority: 'P2', symptom: 'Audit HR-01: web service runs as db_owner in HRDB and temp_intern still exists.' },
      learn: {
        concept: 'Always add the narrower database roles (db_datareader, db_datawriter) before dropping the broad role (db_owner) so the live application suffers zero downtime, and clean up departed users at both database and server levels.',
        example: "USE HRDB;\nALTER ROLE db_datareader ADD MEMBER hr_web;\nALTER ROLE db_datawriter ADD MEMBER hr_web;\nALTER ROLE db_owner DROP MEMBER hr_web;\nDROP USER temp_intern;\nUSE master;\nDROP LOGIN temp_intern;"
      },
      diagnose: {
        q: 'If you run `DROP LOGIN temp_intern` in master without `DROP USER temp_intern` in HRDB first, what remains behind?',
        options: ['An orphaned user temp_intern inside HRDB still holding its old SID and role memberships', 'The database HRDB refuses to open', 'temp_intern is dropped from HRDB automatically'],
        answer: 0,
        because: 'Server logins and database users live in separate catalogs; dropping only the login leaves an orphaned database user in HRDB.'
      },
      hints: [
        'Switch to `HRDB`, check `EXEC sp_helprolemember \'db_owner\';` and `sys.database_principals`.',
        'Add `db_datareader` and `db_datawriter` to `hr_web` first, then drop `hr_web` from `db_owner`, then drop user + login `temp_intern`.',
        'Run `USE HRDB; ALTER ROLE db_datareader ADD MEMBER hr_web; ALTER ROLE db_datawriter ADD MEMBER hr_web; ALTER ROLE db_owner DROP MEMBER hr_web; DROP USER temp_intern; USE master; DROP LOGIN temp_intern;`'
      ],
      success: [
        { type: 'db_role_members', label: 'HRDB db_owner has no members', db: 'HRDB', role: 'db_owner', equals: [] },
        { type: 'db_role', label: 'hr_web can read (db_datareader)', db: 'HRDB', role: 'db_datareader', user: 'hr_web', expect: true },
        { type: 'db_role', label: 'hr_web can write (db_datawriter)', db: 'HRDB', role: 'db_datawriter', user: 'hr_web', expect: true },
        { type: 'user_absent', label: 'temp_intern user removed from HRDB', db: 'HRDB', user: 'temp_intern' },
        { type: 'no_login', label: 'temp_intern login removed from instance', name: 'temp_intern' }
      ],
      solution: 'USE HRDB;\nALTER ROLE db_datareader ADD MEMBER hr_web;\nALTER ROLE db_datawriter ADD MEMBER hr_web;\nALTER ROLE db_owner DROP MEMBER hr_web;\nDROP USER temp_intern;\nUSE master;\nDROP LOGIN temp_intern;',
      debrief: 'HRDB is locked down cleanly: `hr_web` can read and write application tables but can no longer alter schemas or grant permissions, and `temp_intern` has been cleaned out of both catalogs.'
    },
    {
      id: 'ms-h-contained-clean', engine: 'mssql', level: 3, ch: 'ms-c3',
      title: 'Migrate PartnerPortal to a contained user',
      story: '`PartnerPortal` is about to fail over between instances frequently, and its old mapped user `partner_sync` keeps breaking. Ops wants `partner_sync` converted into a self-contained database user.',
      objective: 'Enable `contained database authentication` on the instance (`RECONFIGURE`), set `PartnerPortal` to `CONTAINMENT = PARTIAL`, replace `partner_sync` in `PartnerPortal` with a contained user `WITH PASSWORD` holding `db_datareader` + `db_datawriter`, and drop the old server login `partner_sync`.',
      ticket: { id: 'MSQ-3004', from: 'Partner integrations', priority: 'P2', symptom: 'Please make partner_sync self-contained inside PartnerPortal so failovers stop breaking auth.' },
      learn: {
        concept: 'Replacing a login-mapped user with a contained user requires turning on instance containment, setting CONTAINMENT = PARTIAL, recreating the database user WITH PASSWORD = ... (plus re-applying roles), and removing the obsolete instance login.',
        example: "EXEC sp_configure 'contained database authentication', 1; RECONFIGURE;\nALTER DATABASE PartnerPortal SET CONTAINMENT = PARTIAL;\nUSE PartnerPortal;\nDROP USER partner_sync;\nCREATE USER partner_sync WITH PASSWORD = 'Strong!Partner-2026';"
      },
      diagnose: {
        q: 'Why must you drop the existing login-mapped `partner_sync` user in `PartnerPortal` before running `CREATE USER partner_sync WITH PASSWORD = ...`?',
        options: ['The database user name partner_sync already exists, causing Msg 15023', 'SQL Server forbids contained users in databases with existing logins', 'Passwords cannot be set after USE master'],
        answer: 0,
        because: 'User names inside a database must be unique (Msg 15023). Re-creating it WITH PASSWORD cleanly replaces the login-mapped SID with a database-contained credential.'
      },
      hints: [
        'Run `sp_configure \'contained database authentication\', 1; RECONFIGURE;` and `ALTER DATABASE PartnerPortal SET CONTAINMENT = PARTIAL;`.',
        'In `PartnerPortal`, `DROP USER partner_sync;`, create it `WITH PASSWORD = ...`, grant `db_datareader` and `db_datawriter`, then `USE master; DROP LOGIN partner_sync;`.',
        "Run `EXEC sp_configure 'contained database authentication', 1; RECONFIGURE; ALTER DATABASE PartnerPortal SET CONTAINMENT = PARTIAL; USE PartnerPortal; DROP USER partner_sync; CREATE USER partner_sync WITH PASSWORD = 'Partn3r!Sync-2026'; ALTER ROLE db_datareader ADD MEMBER partner_sync; ALTER ROLE db_datawriter ADD MEMBER partner_sync; USE master; DROP LOGIN partner_sync;`"
      ],
      success: [
        { type: 'config_in_use', label: 'contained database authentication is enabled in use', name: 'contained database authentication', equals: 1 },
        { type: 'containment', label: 'PartnerPortal uses PARTIAL containment', db: 'PartnerPortal', equals: 'PARTIAL' },
        { type: 'contained_user', label: 'partner_sync authenticates at PartnerPortal (contained user)', db: 'PartnerPortal', user: 'partner_sync' },
        { type: 'no_login', label: 'Old server login partner_sync was removed', name: 'partner_sync' },
        { type: 'db_role', label: 'partner_sync keeps db_datareader', db: 'PartnerPortal', role: 'db_datareader', user: 'partner_sync', expect: true },
        { type: 'db_role', label: 'partner_sync keeps db_datawriter', db: 'PartnerPortal', role: 'db_datawriter', user: 'partner_sync', expect: true }
      ],
      solution: "EXEC sp_configure 'contained database authentication', 1;\nRECONFIGURE;\nALTER DATABASE PartnerPortal SET CONTAINMENT = PARTIAL;\nUSE PartnerPortal;\nDROP USER partner_sync;\nCREATE USER partner_sync WITH PASSWORD = 'Partn3r!Sync-2026';\nALTER ROLE db_datareader ADD MEMBER partner_sync;\nALTER ROLE db_datawriter ADD MEMBER partner_sync;\nUSE master;\nDROP LOGIN partner_sync;",
      debrief: 'Notice the warning: when dropping and re-creating a database user, always record its roles (`sp_helprolemember` / `sys.database_role_members`) first so permissions are restored right away.'
    },
    {
      id: 'ms-h-drill-restore', engine: 'mssql', level: 4, ch: 'ms-c3',
      title: 'Disaster-recovery restore drill',
      story: 'The final audit item requires proof that HRDB’s backup chain actually restores cleanly. This morning’s backups (`HRDB_full_0200.bak`, `HRDB_diff_0600.bak`, and `HRDB_log_0700.trn`) are recorded in `msdb.dbo.backupset`.',
      objective: 'Verify `HRDB_diff_0600.bak` with `RESTORE VERIFYONLY ... WITH CHECKSUM`, then restore HRDB’s chain into a test database named `HRDB_DR` (`full` + `diff` + `log`) and bring `HRDB_DR` `ONLINE` with all 1,285 rows—without disturbing live `HRDB`.',
      ticket: { id: 'MSQ-3009', from: 'Audit & DR team', priority: 'P2', symptom: 'Audit item DR-03: show a verified restore of HRDB into a separate database HRDB_DR using full + differential + log backups.' },
      learn: {
        concept: 'A restore drill validates backups by restoring them under a new database name (such as HRDB_DR): apply the full base WITH NORECOVERY, skip intermediate logs by applying the latest differential WITH NORECOVERY, then apply logs after that differential finishing WITH RECOVERY.',
        example: "RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_diff_0600.bak' WITH CHECKSUM;\nRESTORE DATABASE HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_full_0200.bak' WITH NORECOVERY;\nRESTORE DATABASE HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_diff_0600.bak' WITH NORECOVERY;\nRESTORE LOG HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_log_0700.trn' WITH RECOVERY;"
      },
      diagnose: {
        q: 'Why can you restore into `HRDB_DR` on the same server without overwriting `HRDB`?',
        options: ['Restoring under a distinct target database name leaves the source database online and untouched', 'Differential backups automatically target _DR databases', 'RESTORE DATABASE only copies metadata'],
        answer: 0,
        because: 'Restoring to a side-by-side database name (`WITH MOVE` for physical files on real SQL Server) lets DBAs test full recovery chains regularly without downtime on production.'
      },
      hints: [
        'Query `SELECT database_name, type, media_set_id, backup_finish_date FROM msdb.dbo.backupset WHERE database_name = \'HRDB\' ORDER BY backup_finish_date;` and `msdb.dbo.backupmediafamily`.',
        'Verify `HRDB_diff_0600.bak` with `RESTORE VERIFYONLY ... WITH CHECKSUM;`, then restore `HRDB_full_0200.bak` (`NORECOVERY`), `HRDB_diff_0600.bak` (`NORECOVERY`), and `HRDB_log_0700.trn` (`RECOVERY`) into `HRDB_DR`.',
        "Run `RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_diff_0600.bak' WITH CHECKSUM; RESTORE DATABASE HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_full_0200.bak' WITH NORECOVERY; RESTORE DATABASE HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_diff_0600.bak' WITH NORECOVERY; RESTORE LOG HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_log_0700.trn' WITH RECOVERY;`"
      ],
      success: [
        { type: 'verified', label: 'HRDB_diff_0600.bak verified with CHECKSUM', pathIncludes: 'hrdb_diff_0600.bak', checksum: true },
        { type: 'db_state', label: 'HRDB_DR is restored and ONLINE', db: 'HRDB_DR', equals: 'ONLINE' },
        { type: 'row_count', label: 'HRDB_DR contains all 1,285 Employees through the 07:00 log', db: 'HRDB_DR', table: 'Employees', equals: 1285 },
        { type: 'db_state', label: 'Live HRDB remained ONLINE throughout', db: 'HRDB', equals: 'ONLINE' }
      ],
      solution: "RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_diff_0600.bak' WITH CHECKSUM;\nRESTORE DATABASE HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_full_0200.bak' WITH NORECOVERY;\nRESTORE DATABASE HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_diff_0600.bak' WITH NORECOVERY;\nRESTORE LOG HRDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\HRDB_log_0700.trn' WITH RECOVERY;",
      debrief: 'Every real SQL Server backup strategy should pair automated `WITH CHECKSUM` + `VERIFYONLY` checks with periodic restore drills into an isolated database so corrupt files or broken chains are never discovered mid-outage.'
    }
  );

  CHAPTERS.mssql.push({
    id: 'ms-c4', n: 4, name: 'Dawn outage: corruption, TDE & drift', topic: 'SUSPECT recovery, TDE certificates, DENY precedence and server tuning',
    intro: '05:30 AM after a violent storm and UPS drop: `PayrollDB` booted as `SUSPECT`, an archived encrypted backup (`TreasuryDB_Archive.bak`) needs its TDE certificate restored onto this node, BI reports hit unexpected `DENY` errors on `AnalyticsDB`, and instance settings drifted back to defaults.',
    outro: 'Outage resolved. `PayrollDB` is restored cleanly from its verified backup chain (skipping the damaged file), TDE certificates are loaded and backed up, `report_bi` is freed from `db_denydatareader`, and `SQLPROD01` runs with tuned memory, parallelism, and default backup checksums.',
    setup(sv) {
      const B = f => `D:\\MSSQL\\Backup\\${f}`;
      const C = f => `D:\\MSSQL\\Certs\\${f}`;
      const at = iso => { sv.clock = Date.parse(iso); };
      at('2026-12-10T00:00:00Z');
      sv.addDatabase('PayrollDB', { recovery: 'FULL', rows: { Employees: 820 } });
      sv.run(`BACKUP DATABASE PayrollDB TO DISK = '${B('PayrollDB_full_0000.bak')}' WITH CHECKSUM;`);
      at('2026-12-10T02:00:00Z'); sv.changeRows('PayrollDB', r => { r.Employees += 20; });
      sv.run(`BACKUP LOG PayrollDB TO DISK = '${B('PayrollDB_log_0200.trn')}' WITH CHECKSUM;`);
      at('2026-12-10T04:00:00Z');
      sv.run(`BACKUP DATABASE PayrollDB TO DISK = '${B('PayrollDB_bad_0400.bak')}';`);
      sv.markBackupCorrupt(B('PayrollDB_bad_0400.bak'));
      sv.db('PayrollDB').state = 'SUSPECT';

      // TDE setup: TreasuryDB_Archive.bak encrypted with TDE_ArchiveCert_2025 (on disk, not yet loaded on SQLPROD01);
      // TreasuryDB active with TDE_TreasuryCert (loaded on SQLPROD01, never backed up!).
      sv.addCertificate('TDE_TreasuryCert', { subject: 'TreasuryDB Active TDE Certificate' });
      sv.addDatabase('TreasuryDB', { recovery: 'FULL', encrypted: true, encryptCert: 'TDE_TreasuryCert', rows: { Transfers: 510 } });
      sv.addDatabase('TreasuryDB_Archive', { recovery: 'FULL', encrypted: true, encryptCert: 'TDE_ArchiveCert_2025', rows: { HistoricalLedger: 2400 } });
      sv.run(`BACKUP DATABASE TreasuryDB_Archive TO DISK = '${B('TreasuryDB_Archive.bak')}' WITH CHECKSUM;`);
      sv.databases.delete('treasuryDB_archive'.toLowerCase());
      sv.addCertFiles('TDE_ArchiveCert_2025', C('TDE_ArchiveCert_2025.cer'), C('TDE_ArchiveCert_2025.pvk'), 'Vault!Key-2025');

      // AnalyticsDB DENY precedence trap.
      sv.addDatabase('AnalyticsDB', { recovery: 'SIMPLE', rows: { FactSales: 14000 } });
      sv.addLogin('report_bi', { type: 'S', password: '*' });
      sv.addUser('AnalyticsDB', 'report_bi', { sid: sv.login('report_bi').sid, roles: ['db_datareader', 'db_denydatareader'] });
    }
  });

  campaign.mssql.push(
    {
      id: 'ms-h-corrupt-suspect', engine: 'mssql', level: 4, ch: 'ms-c4',
      title: 'Recover SUSPECT PayrollDB past corrupt media',
      story: 'After the power cut, `PayrollDB` shows `SUSPECT` in `sys.databases`. Three backups appear in `msdb.dbo.backupset`: `PayrollDB_full_0000.bak`, `PayrollDB_log_0200.trn`, and a 04:00 full backup `PayrollDB_bad_0400.bak` taken right before the crash without checksums.',
      objective: 'Run `RESTORE VERIFYONLY` on the media (you will see `PayrollDB_bad_0400.bak` fail with `Msg 3241`), verify `PayrollDB_full_0000.bak` `WITH CHECKSUM`, and restore `PayrollDB` cleanly using `PayrollDB_full_0000.bak` (`WITH REPLACE, NORECOVERY`) + `PayrollDB_log_0200.trn` (`WITH RECOVERY`) so `PayrollDB` is `ONLINE` with all 840 `Employees`.',
      ticket: { id: 'MSQ-4001', from: 'NOC & Payroll', priority: 'P1', symptom: 'Msg 926: PayrollDB marked SUSPECT after power event. Verify backups and restore clean state!' },
      learn: {
        concept: 'Never blindly restore the newest backup onto a damaged SUSPECT database—verify backups with RESTORE VERIFYONLY first. When overwriting a SUSPECT database from a clean full + log chain, pass WITH REPLACE, NORECOVERY on the base full restore, then roll forward logs ending WITH RECOVERY.',
        example: "RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_full_0000.bak' WITH CHECKSUM;\nRESTORE DATABASE PayrollDB FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_full_0000.bak' WITH REPLACE, NORECOVERY;\nRESTORE LOG PayrollDB FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_log_0200.trn' WITH RECOVERY;"
      },
      diagnose: {
        q: 'Why does `RESTORE DATABASE PayrollDB ...` require `WITH REPLACE` when `PayrollDB` is marked `SUSPECT`?',
        options: ['SQL Server refuses to overwrite existing database metadata and tail state on a SUSPECT database unless WITH REPLACE is explicitly confirmed', 'WITH REPLACE turns SIMPLE recovery into FULL automatically', 'WITH REPLACE bypasses corrupted media errors'],
        answer: 0,
        because: 'Because `PayrollDB` still exists in `sys.databases`, `WITH REPLACE` explicitly instructs SQL Server to overwrite the damaged database from the verified backup chain.'
      },
      hints: [
        "Inspect `sys.databases` and `msdb.dbo.backupset` + `msdb.dbo.backupmediafamily` (`WHERE database_name = 'PayrollDB'`).",
        "Try `RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_bad_0400.bak'`—it fails checksum/media checks (`Msg 3241`). Verify `PayrollDB_full_0000.bak` `WITH CHECKSUM;` instead.",
        "Run `RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_full_0000.bak' WITH CHECKSUM; RESTORE DATABASE PayrollDB FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_full_0000.bak' WITH REPLACE, NORECOVERY; RESTORE LOG PayrollDB FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_log_0200.trn' WITH RECOVERY;`"
      ],
      success: [
        { type: 'verified', label: 'Clean base PayrollDB_full_0000.bak verified WITH CHECKSUM', pathIncludes: 'payrolldb_full_0000.bak', checksum: true },
        { type: 'db_state', label: 'PayrollDB is back ONLINE', db: 'PayrollDB', equals: 'ONLINE' },
        { type: 'row_count', label: 'PayrollDB Employees restored to 840', db: 'PayrollDB', table: 'Employees', equals: 840 }
      ],
      solution: "RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_full_0000.bak' WITH CHECKSUM;\nRESTORE DATABASE PayrollDB FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_full_0000.bak' WITH REPLACE, NORECOVERY;\nRESTORE LOG PayrollDB FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_log_0200.trn' WITH RECOVERY;",
      debrief: '`CHECKSUM` and `RESTORE VERIFYONLY` caught the silent media corruption before it could overwrite the good chain, and `WITH REPLACE` cleanly recovered `PayrollDB` from the verified full + log sequence.'
    },
    {
      id: 'ms-h-tde-cert', engine: 'mssql', level: 4, ch: 'ms-c4',
      title: 'Restore TDE certificate and archive active keys',
      story: 'Auditors need `D:\\MSSQL\\Backup\\TreasuryDB_Archive.bak` restored as `TreasuryDB_DR`. It was encrypted with `TDE_ArchiveCert_2025` (exported files sit in `D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.cer` and `.pvk`, password `Vault!Key-2025`). Meanwhile, `sys.certificates` shows the active `TDE_TreasuryCert` has **never** been backed up (`pvt_key_last_backup_date` is `NULL`)!',
      objective: 'Load `TDE_ArchiveCert_2025` from `D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.cer` and `.pvk` (`Vault!Key-2025`), restore `TreasuryDB_Archive.bak` into `TreasuryDB_DR` `ONLINE` (`2,400` rows), and back up `TDE_TreasuryCert` with its private key to `D:\\MSSQL\\Certs\\TDE_TreasuryCert.cer` and `.pvk` (using any complex password).',
      ticket: { id: 'MSQ-4002', from: 'Treasury & Risk', priority: 'P1', symptom: 'Msg 33111 restoring TreasuryDB_Archive.bak, plus TDE_TreasuryCert has no private key backup!' },
      learn: {
        concept: 'Transparent Data Encryption (TDE) protects backups using a server certificate. If that certificate is missing on the restore target, RESTORE fails with Msg 33111 until CREATE CERTIFICATE ... FROM FILE ... WITH PRIVATE KEY loads it—which only succeeds if you ran BACKUP CERTIFICATE beforehand!',
        example: "CREATE CERTIFICATE TDE_ArchiveCert_2025 FROM FILE = 'D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.cer' WITH PRIVATE KEY ( FILE = 'D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.pvk', DECRYPTION BY PASSWORD = 'Vault!Key-2025' );\nRESTORE DATABASE TreasuryDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\TreasuryDB_Archive.bak' WITH RECOVERY;\nBACKUP CERTIFICATE TDE_TreasuryCert TO FILE = 'D:\\MSSQL\\Certs\\TDE_TreasuryCert.cer' WITH PRIVATE KEY ( FILE = 'D:\\MSSQL\\Certs\\TDE_TreasuryCert.pvk', ENCRYPTION BY PASSWORD = 'Vault!Key-2026' );"
      },
      diagnose: {
        q: 'Why can a valid TDE-encrypted `.bak` file be completely unrecoverable after a server failure?',
        options: ['The database encryption key inside the backup cannot be decrypted without the server TDE certificate and its private key backup', 'TDE prevents backups from storing table rows', 'CHECKSUM automatically deletes encrypted headers'],
        answer: 0,
        because: 'A TDE `.bak` file stays encrypted on disk; without the matching certificate + private key (stored separately with a strong password), SQL Server raises Msg 33111 and cannot restore it.'
      },
      hints: [
        'Inspect `SELECT * FROM sys.certificates;`—notice `TDE_ArchiveCert_2025` is missing and `TDE_TreasuryCert` has `NULL` in `pvt_key_last_backup_date`.',
        'Load `TDE_ArchiveCert_2025` via `CREATE CERTIFICATE ... FROM FILE = ... WITH PRIVATE KEY ( FILE = ..., DECRYPTION BY PASSWORD = \'Vault!Key-2025\' );`, then restore `TreasuryDB_DR`.',
        "Run `CREATE CERTIFICATE TDE_ArchiveCert_2025 FROM FILE = 'D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.cer' WITH PRIVATE KEY ( FILE = 'D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.pvk', DECRYPTION BY PASSWORD = 'Vault!Key-2025' ); RESTORE DATABASE TreasuryDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\TreasuryDB_Archive.bak' WITH RECOVERY; BACKUP CERTIFICATE TDE_TreasuryCert TO FILE = 'D:\\MSSQL\\Certs\\TDE_TreasuryCert.cer' WITH PRIVATE KEY ( FILE = 'D:\\MSSQL\\Certs\\TDE_TreasuryCert.pvk', ENCRYPTION BY PASSWORD = 'Vault!Key-2026' );`"
      ],
      success: [
        { type: 'cert_exists', label: 'TDE_ArchiveCert_2025 loaded into instance', name: 'TDE_ArchiveCert_2025' },
        { type: 'db_state', label: 'TreasuryDB_DR restored and ONLINE', db: 'TreasuryDB_DR', equals: 'ONLINE' },
        { type: 'row_count', label: 'TreasuryDB_DR HistoricalLedger holds 2,400 rows', db: 'TreasuryDB_DR', table: 'HistoricalLedger', equals: 2400 },
        { type: 'cert_backed_up', label: 'Active TDE_TreasuryCert + private key backed up', name: 'TDE_TreasuryCert' }
      ],
      solution: "CREATE CERTIFICATE TDE_ArchiveCert_2025 FROM FILE = 'D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.cer' WITH PRIVATE KEY ( FILE = 'D:\\MSSQL\\Certs\\TDE_ArchiveCert_2025.pvk', DECRYPTION BY PASSWORD = 'Vault!Key-2025' );\nRESTORE DATABASE TreasuryDB_DR FROM DISK = 'D:\\MSSQL\\Backup\\TreasuryDB_Archive.bak' WITH RECOVERY;\nBACKUP CERTIFICATE TDE_TreasuryCert TO FILE = 'D:\\MSSQL\\Certs\\TDE_TreasuryCert.cer' WITH PRIVATE KEY ( FILE = 'D:\\MSSQL\\Certs\\TDE_TreasuryCert.pvk', ENCRYPTION BY PASSWORD = 'Vault!Key-2026' );",
      debrief: 'Certificate backups are step zero of TDE: store `.cer`, `.pvk`, and the encryption password in your offline secret vault immediately after creating any encryption certificate.'
    },
    {
      id: 'ms-h-deny-precedence', engine: 'mssql', level: 3, ch: 'ms-c4',
      title: 'Fix the hidden db_denydatareader trap',
      story: 'The BI service `report_bi` in `AnalyticsDB` is already a member of `db_datareader`, yet queries fail with `SELECT permission denied`. An old offboarding script added `report_bi` to `db_denydatareader`.',
      objective: 'Inspect fixed role memberships inside `AnalyticsDB`, remove `report_bi` from `db_denydatareader`, and verify `report_bi` keeps `db_datareader` without `db_owner` or `db_datawriter`.',
      ticket: { id: 'MSQ-4003', from: 'BI Analytics', priority: 'P2', symptom: 'report_bi is already in db_datareader on AnalyticsDB, yet still receives permission denied.' },
      learn: {
        concept: 'In SQL Server, an explicit DENY (including membership in db_denydatareader or db_denydatawriter) always overrides GRANT/db_datareader—except for sysadmin/dbo. Check EXEC sp_helprolemember inside the database whenever reads fail despite db_datareader.',
        example: "USE AnalyticsDB;\nEXEC sp_helprolemember;\nALTER ROLE db_denydatareader DROP MEMBER report_bi;"
      },
      diagnose: {
        q: 'Why does `report_bi` fail to read tables in `AnalyticsDB` while holding BOTH `db_datareader` and `db_denydatareader`?',
        options: ['DENY always takes precedence over GRANT/db_datareader for normal database users', 'db_datareader grants write access only', 'SQL Server averages role permissions alphabetically'],
        answer: 0,
        because: 'Fixed deny roles (`db_denydatareader`, `db_denydatawriter`) act as explicit `DENY` rules on all user tables, overriding `db_datareader`.'
      },
      hints: [
        'Run `USE AnalyticsDB; EXEC sp_helprolemember;` to see every fixed role membership.',
        'Drop `report_bi` from `db_denydatareader` using `ALTER ROLE ... DROP MEMBER ...`.',
        'Run `USE AnalyticsDB; ALTER ROLE db_denydatareader DROP MEMBER report_bi; USE master;`'
      ],
      success: [
        { type: 'db_role', label: 'report_bi removed from db_denydatareader', db: 'AnalyticsDB', role: 'db_denydatareader', user: 'report_bi', expect: false },
        { type: 'db_role', label: 'report_bi retains db_datareader', db: 'AnalyticsDB', role: 'db_datareader', user: 'report_bi', expect: true },
        { type: 'db_role', label: 'report_bi does not hold db_owner or db_datawriter', db: 'AnalyticsDB', role: 'db_datawriter', user: 'report_bi', expect: false }
      ],
      solution: 'USE AnalyticsDB;\nALTER ROLE db_denydatareader DROP MEMBER report_bi;\nUSE master;',
      debrief: 'Never stack `db_denydatareader` blindly during temporary freezes without auditing `sp_helprolemember`—removing `db_datareader` directly is far cleaner than leaving hidden `DENY` memberships behind.'
    },
    {
      id: 'ms-h-instance-tuning', engine: 'mssql', level: 5, ch: 'ms-c4',
      title: 'Fix SQLPROD01 configuration drift after reboot',
      story: 'Checking `sys.configurations` on the 16 GB host reveals three drifted defaults: `max server memory (MB)` is unlimited (`2147483647`), `cost threshold for parallelism` is still `5`, and `backup checksum default` is `0`.',
      objective: 'Set `max server memory (MB)` to `12288` (leaving 4 GB for the OS), `cost threshold for parallelism` to `50`, and `backup checksum default` to `1`, then run `RECONFIGURE;` so all three show in `value_in_use`.',
      ticket: { id: 'MSQ-4004', from: 'DBA baseline audit', priority: 'P2', symptom: 'sys.configurations shows unlimited max server memory (2147483647), CTFP=5, and backup checksum default=0.' },
      learn: {
        concept: 'Left at 2147483647, SQL Server can starve Windows for RAM. Raising cost threshold for parallelism from 5 to 50 stops tiny queries from going parallel, and backup checksum default = 1 automatically adds integrity checksums to every BACKUP without needing WITH CHECKSUM every time.',
        example: "EXEC sp_configure 'max server memory (MB)', 12288;\nEXEC sp_configure 'cost threshold for parallelism', 50;\nEXEC sp_configure 'backup checksum default', 1;\nRECONFIGURE;"
      },
      diagnose: {
        q: 'What happens if you run `EXEC sp_configure \'max server memory (MB)\', 12288;` without running `RECONFIGURE;` afterward?',
        options: ['config_value updates, but value_in_use (the live runtime limit) stays at the old value until RECONFIGURE runs', 'SQL Server immediately shuts down', 'RECONFIGURE runs automatically after 10 seconds'],
        answer: 0,
        because: '`sp_configure` stages changes in `value` (`config_value`); `RECONFIGURE` applies them to the running engine (`value_in_use`).'
      },
      hints: [
        'Inspect `SELECT name, value, value_in_use FROM sys.configurations;` first.',
        'Call `EXEC sp_configure` for `max server memory (MB)`, `cost threshold for parallelism`, and `backup checksum default`, then finish with `RECONFIGURE;`.',
        "Run `EXEC sp_configure 'max server memory (MB)', 12288; EXEC sp_configure 'cost threshold for parallelism', 50; EXEC sp_configure 'backup checksum default', 1; RECONFIGURE;`"
      ],
      success: [
        { type: 'config_in_use', label: 'max server memory (MB) in use = 12288', name: 'max server memory (MB)', equals: 12288 },
        { type: 'config_in_use', label: 'cost threshold for parallelism in use = 50', name: 'cost threshold for parallelism', equals: 50 },
        { type: 'config_in_use', label: 'backup checksum default in use = 1', name: 'backup checksum default', equals: 1 }
      ],
      solution: "EXEC sp_configure 'max server memory (MB)', 12288;\nEXEC sp_configure 'cost threshold for parallelism', 50;\nEXEC sp_configure 'backup checksum default', 1;\nRECONFIGURE;",
      debrief: 'Every new `BACKUP DATABASE` or `BACKUP LOG` on `SQLPROD01` now writes page checksums automatically—preventing unverified silent corruption like the `PayrollDB` incident.'
    }
  );

  // Each campaign ticket starts from its chapter's state plus the fixes of the
  // tickets before it, so a chapter reads as one continuous incident.
  for (const engine of ['postgres', 'mssql']) {
    for (const chapter of CHAPTERS[engine]) {
      const list = campaign[engine].filter(m => m.ch === chapter.id);
      list.forEach((m, i) => {
        const before = list.slice(0, i);
        if (engine === 'postgres') m.seed = [chapter.seed, ...before.flatMap(p => p.solution)];
        else m.setup = sv => { chapter.setup(sv); for (const p of before) sv.run(p.solution); sv.currentDb = 'master'; };
      });
    }
  }
  postgres.push(...campaign.postgres);
  mssql.push(...campaign.mssql);

  const ENGINES = [
    { id: 'postgres', label: 'PostgreSQL', status: 'live', note: 'Real PostgreSQL running in your browser (PGlite).' },
    { id: 'mssql', label: 'SQL Server (simulated)', status: 'live', note: 'A simulated SQL Server instance (SQLPROD01): logins, users, roles, recovery models and backups, with a limited T-SQL subset. Not a real SQL Server.' }
  ];

  const api = { LEVELS, ENGINES, CHAPTERS, missions: { postgres, mssql } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SQL_MISSIONS = api;
})(typeof window !== 'undefined' ? window : globalThis);
