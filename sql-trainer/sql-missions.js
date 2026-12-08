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
