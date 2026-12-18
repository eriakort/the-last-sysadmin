// Browser coverage for the SQL Sysadmin workspace: real PostgreSQL (PGlite)
// starts in a worker, missions load and are checked by outcome, unsupported
// meta-commands are refused, the simulated SQL Server engine works, and
// the layout fits a phone. Served through server.js because module workers and
// WebAssembly need http(s).
'use strict';
const fs = require('fs');
const http = require('http');
const { launchBrowser } = require('./tools/playwright-launch');
const app = require('./server');

(async () => {
  const srv = http.createServer(app).listen(0, '127.0.0.1');
  await new Promise(r => srv.once('listening', r));
  const BASE = `http://127.0.0.1:${srv.address().port}/sql-trainer/`;
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  await page.addInitScript(() => { try { localStorage.setItem('lsa-e2e', '1'); } catch (_) {} });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // PGlite's worker also logs the learner's own SQL errors (e.g. permission denied) to the console; those are expected.
  // Firefox reports those as a bare "Error", so also match on the message's source location.
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const where = (m.location() && m.location().url) || '';
    if (/vendor\/pglite|pg-worker\.js/.test(m.text() + ' ' + where)) return;
    errors.push('console: ' + m.text() + (where ? ' @ ' + where : ''));
  });
  const ok = m => console.log('  ✓ ' + m);
  const fail = m => errors.push(m);
  const run = async sql => { await page.fill('#sql', sql); await page.keyboard.press('Enter'); await page.waitForTimeout(250); };

  try {
    await page.goto(BASE, { waitUntil: 'load' });
    await page.waitForFunction(() => document.getElementById('status').classList.contains('ready'), null, { timeout: 90000 });
    const status = await page.textContent('#status');
    if (/PostgreSQL \d+/.test(status)) ok('PostgreSQL starts in the browser: ' + status);
    else fail('unexpected status: ' + status);

    const tabs = (await page.locator('nav.apptabs a.apptab').allTextContents()).map(t => t.trim());
    if (tabs.length === 5 && tabs[2].includes('SQL Sysadmin') && tabs[3].includes('Automation') && tabs[4].includes('AI Security') && await page.locator('nav.apptabs a.apptab.on').textContent().then(t => t.includes('SQL')))
      ok('five application tabs with SQL Sysadmin active');
    else fail('application tabs: ' + tabs.join(' | '));

    // Mission 1: answer by result, plus Level 0 Learn block, Mistake Coach and Tab completion.
    await page.waitForSelector('#brief h1');
    if (await page.locator('#brief details.learn[open]').count() === 1) ok('Level 0 Basics mission shows its Learn more block open by default');
    else fail('Level 0 Learn more block missing or not open');
    await page.fill('#sql', '\\d');
    await page.keyboard.press('Tab');
    if (await page.isVisible('#tabSuggest') && (await page.locator('#tabSuggest button').count()) >= 3) {
      await page.locator('#tabSuggest button', { hasText: /^\\dt$/ }).click();
      await page.keyboard.press('Enter');
      await page.waitForTimeout(250);
    } else fail('Tab suggestion chips did not appear for \\d');
    if ((await page.textContent('#out')).includes('customers')) ok('Tab completion chips complete \\dt and list the mission tables');
    else fail('\\dt output missing customers');
    await run('\\copy customers to x.csv');
    if ((await page.textContent('#out')).includes('not available in the SQL Sysadmin simulator') && await page.isVisible('#mistakeCoach'))
      ok('unsupported meta-commands are refused clearly and Mistake Coach opens');
    else fail('unsupported meta-command or Mistake Coach failed');
    await page.click('#mcClose');
    if (!(await page.isVisible('#mistakeCoach'))) ok('Mistake Coach can be dismissed');
    else fail('Mistake Coach did not close');
    // Aborted transaction error triggers one-click ROLLBACK; coach action.
    await run('BEGIN; SELECT * FROM no_such_table;');
    await run('SELECT 1;');
    if (await page.isVisible('#mistakeCoach') && await page.locator('#mcActions button[data-coach-sql="ROLLBACK;"]').count() === 1) {
      await page.click('#mcActions button[data-coach-sql="ROLLBACK;"]');
      await page.waitForTimeout(250);
      if (!(await page.isVisible('#mistakeCoach'))) ok('aborted transaction Mistake Coach offers and runs ROLLBACK;');
      else fail('ROLLBACK action did not clear Mistake Coach');
    } else fail('aborted transaction Mistake Coach action missing');
    await page.click('#checkBtn'); await page.waitForTimeout(300);
    if (await page.locator('#checks .fail').count() === 1) ok('checking before answering fails with a reason');
    else fail('premature check did not fail');
    await page.fill('#sql', 'SELECT count(*) FROM cust');
    await page.keyboard.press('Tab');
    if ((await page.inputValue('#sql')) === 'SELECT count(*) FROM customers ') ok('Tab completes table names right after FROM');
    else fail('Tab table completion gave: ' + JSON.stringify(await page.inputValue('#sql')));
    await page.keyboard.press('Enter'); await page.waitForTimeout(250);
    await page.click('#checkBtn'); await page.waitForSelector('#debrief .solved');
    if ((await page.textContent('#solved')).startsWith('1/')) ok('a correct result solves the mission and updates progress');
    else fail('progress not updated: ' + await page.textContent('#solved'));

    // Mission panel views, as in the Linux workspace.
    if (await page.isVisible('#nextBtn') && (await page.getAttribute('#nextBtn', 'title')).startsWith('Next: ')) ok('a solved mission offers the next unsolved mission');
    else fail('Next mission button missing after solving');
    await page.click('#tabProgress');
    if (await page.isVisible('#viewProgress') && !(await page.isVisible('#brief')) && (await page.textContent('#progress')).includes('1 / '))
      ok('the Progress view replaces the briefing and counts solved missions');
    else fail('Progress view did not show');
    await page.click('#tabMissions');
    if ((await page.textContent('#tabMissions')).includes('1/') && await page.locator('#missions .mission.done').count() === 1) ok('the Missions view lists missions with solved state and a count');
    else fail('Missions view state wrong');
    await page.focus('#tabMissions'); await page.keyboard.press('ArrowLeft');
    if (await page.getAttribute('#tabMission', 'aria-selected') === 'true' && await page.isVisible('#brief')) ok('arrow keys move between the panel views');
    else fail('arrow keys did not switch views');
    if (await page.isVisible('#checkBtn')) ok('the action bar stays visible beside every view');
    else fail('action bar hidden');

    // Diagnose question, mastery badge, and hints.
    await page.locator('#diagnose .opt').nth(1).click();
    if ((await page.textContent('#diagWhy')).startsWith('Not quite.')) ok('diagnose question explains a wrong choice');
    else fail('diagnose feedback missing');
    await page.locator('#diagnose .opt').nth(0).click();
    if ((await page.textContent('#diagWhy')).startsWith('Correct.') && (await page.textContent('#diagBadge')).includes('Concept checked'))
      ok('answering Diagnose marks concept checked');
    else fail('diagnose badge missing');
    await page.click('#hintBtn'); await page.click('#hintBtn');
    if (await page.locator('#hints .hint').count() === 2) ok('hints are revealed one at a time');
    else fail('hint reveal failed');

    // Mission with real roles and privileges, solved through the console.
    await page.click('#tabMissions'); await page.click('[data-mission="pg-intern-salaries"]');
    await page.waitForFunction(() => document.querySelector('#out').textContent.includes('Connected to database'));
    await run('\\dp employees');
    if ((await page.textContent('#out')).includes('intern=r/postgres')) ok('\\dp shows the broad grant from the diagnose question');
    else fail('\\dp did not show intern=r/postgres');
    await run('REVOKE SELECT ON employees FROM intern;');
    await page.click('#checkBtn'); await page.waitForTimeout(400);
    if (await page.locator('#checks .fail').count() >= 1 && !(await page.locator('#debrief .solved').count())) ok('a revoke-only fix is rejected: least privilege still requires name access');
    else fail('revoke-only fix should not pass');
    await run('GRANT SELECT (id, name, department) ON employees TO intern;');
    await run('SET ROLE intern; SELECT salary FROM employees;');
    if ((await page.textContent('#out')).includes('permission denied')) ok('real PostgreSQL enforces the new column privilege');
    else fail('permission denied not shown');
    await run('RESET ROLE;');
    await page.click('#checkBtn'); await page.waitForSelector('#debrief .solved');
    ok('privilege mission passes once least privilege is in place');

    // Reset restores the seed.
    await page.click('#resetBtn'); await page.waitForTimeout(600);
    await run('\\dp employees');
    if ((await page.textContent('#out')).includes('intern=r/postgres')) ok('Reset mission restores the starting data and roles');
    else fail('reset did not restore the seed');

    // Progress persists across reloads.
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => document.getElementById('status').classList.contains('ready'), null, { timeout: 90000 });
    if ((await page.textContent('#solved')).startsWith('2/')) ok('solved missions persist across reloads');
    else fail('progress lost on reload: ' + await page.textContent('#solved'));

    // A mission whose seed leaves a transaction open, and row-level security through SET ROLE.
    await page.click('#tabMissions'); await page.click('[data-mission="pg-open-transaction"]');
    await page.waitForFunction(() => document.querySelector('#out').textContent.includes('Connected to database'));
    await run('SELECT sum(price) AS total FROM products;');
    if (/total\s*0\.00\s*\(1 row\)/.test(await page.textContent('#out'))) ok('the open-transaction seed shows the uncommitted zero prices');
    else fail("seed did not leave the UPDATE in an open transaction: " + (await page.textContent("#out")).slice(-300));
    await run('ROLLBACK;');
    await page.click('#checkBtn'); await page.waitForSelector('#debrief .solved');
    ok('ROLLBACK in the console solves the open-transaction mission');
    // Learning mode gate + expanded Level 1–2 PostgreSQL Basics mission (window function).
    await page.click('#menuHelp > summary'); await page.click('#btnSettings');
    await page.waitForSelector('#dlg[open] #setRequireDiagnose');
    await page.check('#setRequireDiagnose');
    await page.click('#dlg [data-close]');
    await page.click('#tabMissions'); await page.click('[data-mission="pg-window-rank"]');
    await page.waitForFunction(() => document.querySelector('#out').textContent.includes('Connected to database'));
    await run('WITH ranked AS (SELECT customer_id, id, amount, placed_on, row_number() OVER (PARTITION BY customer_id ORDER BY amount DESC, id ASC) AS rn FROM orders) SELECT customer_id, id, amount, placed_on FROM ranked WHERE rn = 1 ORDER BY customer_id;');
    await page.click('#checkBtn'); await page.waitForTimeout(200);
    if ((await page.textContent('#checks')).includes('Answer the Diagnose question first') && await page.locator('#diagnose.need-diag').count() === 1)
      ok('Learning mode requires answering Diagnose before Check my work');
    else fail('Learning mode gate did not block premature check');
    await page.locator('#diagnose .opt').nth(0).click();
    await page.click('#checkBtn'); await page.waitForSelector('#debrief .solved');
    ok('answering Diagnose unlocks Check my work in Learning mode and solves pg-window-rank');
    await page.click('#menuHelp > summary'); await page.click('#btnSettings');
    await page.uncheck('#setRequireDiagnose');
    await page.click('#dlg [data-close]');

    await page.click('#tabMissions'); await page.click('[data-mission="pg-row-level-security"]');
    await page.waitForFunction(() => document.querySelector('#out').textContent.includes('Connected to database'));
    await run('ALTER TABLE sales ENABLE ROW LEVEL SECURITY;\nCREATE POLICY branch_isolation ON sales USING (branch = current_user);');
    await run("SET ROLE north;\nSELECT count(*) AS visible FROM sales;\nRESET ROLE;");
    await page.click('#checkBtn'); await page.waitForSelector('#debrief .solved');
    ok('row-level security mission solved through the console');

    // Story campaign: a chapter opens with its intro, tickets continue from each other, the last one closes it.
    await page.click('#tabMissions');
    if ((await page.textContent('#missions')).includes('Halcyon Freight · story campaign') && (await page.textContent('#missions')).includes('Chapter 4 · Incident File'))
      ok('the Missions view lists the Basics and the Halcyon Freight campaign by chapter');
    else fail('campaign chapters missing from the Missions view');
    await page.click('[data-mission="pg-h-hijack-find"]');
    await page.waitForFunction(() => document.querySelector('#brief .chapter-intro') && document.querySelector('#out').textContent.includes('Connected to database'));
    if ((await page.textContent('#brief .eyebrow')).startsWith('Chapter 4') && await page.locator('#brief details.learn').count() === 1)
      ok('the first ticket of a chapter shows the chapter intro and a Learn more block');
    else fail('chapter intro or learn block missing');
    await run("SELECT n.nspname, r.rolname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace JOIN pg_roles r ON r.oid = p.proowner WHERE p.proname = 'lower' AND n.nspname <> 'pg_catalog';");
    if ((await page.textContent('#out')).includes('contractor')) ok('the planted function is found in the real database');
    else fail('impostor function not found');
    await page.click('#checkBtn'); await page.waitForSelector('#debrief .solved');
    await page.click('#nextBtn');
    await page.waitForFunction(() => document.querySelector('#brief h1').textContent.includes('Close the door') && document.querySelector('#out').textContent.includes('Connected to database'));
    if (await page.locator('#brief .continues').count() === 1) ok('Next mission continues the chapter from the previous ticket');
    else fail('continuation note missing');
    await run('REVOKE CREATE ON SCHEMA public FROM PUBLIC;\nDROP FUNCTION public.lower(varchar);\nALTER TABLE public.harvest OWNER TO postgres;\nREVOKE ALL ON public.harvest FROM PUBLIC;\nALTER ROLE contractor NOLOGIN;');
    await page.click('#checkBtn'); await page.waitForSelector('#debrief .chapter-outro');
    ok('closing the last ticket of a chapter shows the chapter outro');

    // Advanced PostgreSQL: the audit trigger mission, verified by a rolled-back behaviour check.
    await page.click('#tabMissions'); await page.click('[data-mission="pg-h-audit-trigger"]');
    await page.waitForFunction(() => document.querySelector('#brief h1').textContent.includes('A record nobody can edit') && document.querySelector('#out').textContent.includes('Connected to database'));
    await run('CREATE TABLE rate_audit (lane text, old_rate numeric(10,2), new_rate numeric(10,2), changed_by text, changed_at timestamptz);\nCREATE FUNCTION audit_rate() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$ BEGIN INSERT INTO public.rate_audit VALUES (OLD.lane, OLD.rate_eur, NEW.rate_eur, session_user, now()); RETURN NEW; END $$;\nCREATE TRIGGER lane_rates_audit AFTER UPDATE OF rate_eur ON lane_rates FOR EACH ROW EXECUTE FUNCTION audit_rate();');
    await page.click('#checkBtn'); await page.waitForSelector('#debrief .solved');
    await run("SELECT count(*) AS audit_rows, (SELECT rate_eur FROM lane_rates WHERE lane = 'MIL-FRA') AS mil_fra FROM rate_audit;");
    if (/audit_rows\s*mil_fra\s*0\s*410\.00/.test(await page.textContent('#out'))) ok('the audit-trigger mission is solved, and checking it left no audit rows or rate changes behind');
    else fail('behaviour check changed data: ' + (await page.textContent('#out')).slice(-200));

    // Header controls, as in the Linux workspace: XP and rank, speed tracker, dialogs, themes, reset.
    {
      const xp0 = Number(await page.textContent('#xp'));
      if (xp0 > 0 && xp0 % 100 === 0 && (await page.textContent('#rank')).trim().length) ok('XP (100 per solved mission) and rank are shown in the header');
      else fail('XP/rank wrong: ' + xp0);
      await page.click('#menuHelp > summary'); await page.click('#btnSettings');
      await page.waitForSelector('#dlg[open] .tm-row');
      if (await page.locator('#dlg .tm-row').count() === 12) ok('Settings offers the same 12 themes as the Linux workspace');
      else fail('theme list size wrong');
      await page.click('#dlg .tm-row[data-th="latte"]');
      const stored = await page.evaluate(() => [document.documentElement.getAttribute('data-theme'), localStorage.getItem('lsa-theme-sql'), localStorage.getItem('lsa-theme')]);
      if (stored[0] === 'latte' && stored[1] === 'latte' && stored[2] !== 'latte') ok('choosing a theme applies it and saves it for this workspace only');
      else fail('theme not applied/saved separately: ' + stored);
      await page.click('#dlg [data-close]');
      // Another workspace's theme (Linux: lsa-theme) must not change this one.
      await page.evaluate(() => localStorage.setItem('lsa-theme', 'dracula'));
      await page.goto(BASE, { waitUntil: 'load' });
      if (await page.evaluate(() => document.documentElement.getAttribute('data-theme')) === 'latte') ok('a theme chosen in the Linux workspace does not change SQL Sysadmin');
      else fail('SQL page followed the Linux theme');
      // First visit after the change: the old shared choice is copied once, before first paint.
      await page.evaluate(() => localStorage.removeItem('lsa-theme-sql'));
      await page.goto(BASE, { waitUntil: 'load' });
      const seeded = await page.evaluate(() => [document.documentElement.getAttribute('data-theme'), localStorage.getItem('lsa-theme-sql')]);
      if (seeded[0] === 'dracula' && seeded[1] === 'dracula') ok('on first visit SQL Sysadmin starts from the previously shared theme, then keeps its own');
      else fail('first-visit seeding wrong: ' + seeded);
      await page.evaluate(() => { localStorage.removeItem('lsa-theme'); localStorage.removeItem('lsa-theme-sql'); });
      await page.waitForFunction(() => document.getElementById('status').classList.contains('ready'), null, { timeout: 90000 });

      await page.click('#menuHelp > summary'); await page.click('#btnConsoleRef');
      await page.waitForSelector('#dlg[open]');
      const ref = await page.textContent('#dlgBody');
      if (ref.includes('\\dt') && ref.includes('BACKUP') && ref.includes('Shift')) ok('Console reference lists psql meta-commands, the simulated T-SQL and the keys');
      else fail('console reference incomplete');
      await page.keyboard.press('Escape');
      await page.click('#menuHelp > summary'); await page.click('#btnAbout');
      await page.waitForFunction(() => document.getElementById('dlgBody').textContent.includes('PGlite'));
      if (/version \d+/.test(await page.textContent('#dlgBody'))) ok('About explains both engines and shows the running PostgreSQL version');
      else fail('About lacks the PostgreSQL version');
      await page.keyboard.press('Escape');
      if (!(await page.isVisible('#dlg'))) ok('Escape closes the dialog');
      else fail('dialog did not close');

      await page.click('#menuProgress > summary'); await page.click('#btnTimer');
      if (await page.isVisible('#clockStat') && (await page.textContent('#btnTimer')).includes('on')) ok('the speed tracker shows a Task time clock');
      else fail('speed tracker did not start');
      await page.click('#tabMissions'); await page.click('[data-mission="pg-filter-sort"]');
      await page.waitForFunction(() => document.querySelector('#out').textContent.includes('Connected to database'));
      await run('SELECT name, price FROM products WHERE stock > 0 ORDER BY price DESC LIMIT 5;');
      await page.click('#checkBtn'); await page.waitForSelector('#debrief .solved');
      if (/Solved in \d+:\d\d/.test(await page.textContent('#debrief'))) ok('a timed mission reports its solve time');
      else fail('solve time missing: ' + await page.textContent('#debrief'));
      const xp1 = Number(await page.textContent('#xp'));
      await page.click('#menuProgress > summary'); await page.click('#btnResetProgress');
      await page.waitForSelector('#dlg[open] #resetConfirm');
      await page.click('#dlg [data-close]');
      if (Number(await page.textContent('#xp')) === xp1) ok('Reset progress asks first, and Cancel keeps everything');
      else fail('cancel changed progress');
      await page.click('#menuProgress > summary'); await page.click('#btnResetProgress');
      await page.click('input[name="resetScope"][value="all"]'); await page.click('#resetConfirm');
      if (Number(await page.textContent('#xp')) === 0 && (await page.textContent('#rank')).trim() === 'Intern') ok('confirming the reset clears progress on both engines');
      else fail('reset did not clear progress');
      await page.click('#menuProgress > summary'); await page.click('#btnTimer');
    }

    // Simulated SQL Server engine.
    await page.selectOption('#engine', 'mssql');
    await page.waitForFunction(() => document.getElementById('prompt').textContent.includes('SQLPROD01'));
    const msList = await page.locator('[data-mission^="ms-"]').count();
    if (msList >= 8 && !(await page.locator('#sql').isDisabled()) && (await page.textContent('#consoleTitle')).includes('simulated'))
      ok('SQL Server engine lists its missions and opens a simulated sqlcmd console');
    else fail('SQL Server engine did not load: missions=' + msList);
    await page.click('#tabMissions'); await page.click('[data-mission="ms-log-chain"]');
    await page.waitForFunction(() => document.querySelector('#brief h1') && document.querySelector('#brief h1').textContent.includes('log backup'));
    await run("SELECT name, recovery_model_desc FROM sys.databases WHERE name = 'SalesDB'");
    if ((await page.textContent('#out')).includes('SIMPLE')) ok('catalog views answer in the simulator');
    else fail('sys.databases query did not show SIMPLE');
    await run('ALTER DATABASE SalesDB SET RECOVERY FULL;\nBACKUP LOG SalesDB TO DISK = \'D:\\MSSQL\\Backup\\s.trn\';');
    if ((await page.textContent('#out')).includes('Msg 4214, Level 16, State 1') && await page.isVisible('#mistakeCoach')) ok('a log backup before a full backup fails with Msg 4214 and triggers Mistake Coach');
    else fail('Msg 4214 or Mistake Coach not shown');
    await run('DELETE FROM Orders;');
    if ((await page.textContent('#out')).includes('does not support this statement')) ok('unmodelled T-SQL is refused clearly');
    else fail('DELETE was not refused');
    await run("BACKUP DATABASE SalesDB TO DISK = 'D:\\MSSQL\\Backup\\s.bak';\nBACKUP LOG SalesDB TO DISK = 'D:\\MSSQL\\Backup\\s.trn';");
    if (!(await page.isVisible('#mistakeCoach'))) ok('succeeding in sqlcmd clears Mistake Coach');
    else fail('Mistake Coach remained open after valid MSSQL command');
    await page.click('#checkBtn'); await page.waitForSelector('#debrief .solved');
    ok('the log-chain mission is solved through the simulated console');
    await run('USE SalesDB');
    if ((await page.textContent('#prompt')).includes('(SalesDB)')) ok('the prompt follows the current database');
    else fail('prompt did not change database');
    // A restore sequence through the simulated console, including an out-of-order log.
    await page.click('#tabMissions'); await page.click('[data-mission="ms-restore-sequence"]');
    await page.waitForFunction(() => document.querySelector('#brief h1') && document.querySelector('#brief h1').textContent.includes('Bring SalesDB back'));
    await run("RESTORE DATABASE SalesDB FROM DISK = 'D:\\MSSQL\\Backup\\SalesDB_full_0600.bak' WITH NORECOVERY;\nRESTORE LOG SalesDB FROM DISK = 'D:\\MSSQL\\Backup\\SalesDB_log_0900.trn' WITH NORECOVERY;");
    if ((await page.textContent('#out')).includes('Msg 4305, Level 16')) ok('restoring a log out of order shows Msg 4305');
    else fail('Msg 4305 not shown');
    await run("RESTORE LOG SalesDB FROM DISK = 'D:\\MSSQL\\Backup\\SalesDB_log_0700.trn' WITH NORECOVERY;\nRESTORE LOG SalesDB FROM DISK = 'D:\\MSSQL\\Backup\\SalesDB_log_0800.trn' WITH NORECOVERY;\nRESTORE LOG SalesDB FROM DISK = 'D:\\MSSQL\\Backup\\SalesDB_log_0900.trn' WITH RECOVERY;");
    await page.click('#checkBtn'); await page.waitForSelector('#debrief .solved');
    ok('the restore-sequence mission is solved through the simulated console');
    await run('USE master');
    // Month-end chapter: Dana's login cannot be dropped until her databases change owner.
    await page.click('#tabMissions'); await page.click('[data-mission="ms-h-owner"]');
    await page.waitForFunction(() => document.querySelector('#brief h1') && document.querySelector('#brief h1').textContent.includes("Dana's login"));
    await run('DROP LOGIN [CORP\\dana];');
    if ((await page.textContent('#out')).includes('Msg 15174, Level 16')) ok('dropping a login that owns databases shows Msg 15174');
    else fail('Msg 15174 not shown');
    await run("SELECT name, SUSER_SNAME(owner_sid) AS owner FROM sys.databases;");
    if ((await page.textContent('#out')).includes('CORP\\dana')) ok('SUSER_SNAME(owner_sid) reveals the database owners');
    else fail('owners not shown');
    await run('ALTER AUTHORIZATION ON DATABASE::ReportingDB TO sa;\nALTER AUTHORIZATION ON DATABASE::ArchiveDB TO sa;\nDROP LOGIN [CORP\\dana];');
    await page.click('#checkBtn'); await page.waitForSelector('#debrief .solved');
    ok('the ownership mission is solved through the simulated console');
    await page.selectOption('#engine', 'postgres');
    await page.waitForFunction(() => !document.getElementById('sql').disabled && document.getElementById('prompt').textContent === 'postgres=#');
    ok('switching back to PostgreSQL restores the psql console');

    // Batch 2 mission (savepoint), Schema & plan inspector (PG + MSSQL), and Recall & quiz flow.
    await page.click('#tabMissions'); await page.click('[data-mission="pg-savepoint-repair"]');
    await page.waitForFunction(() => document.querySelector('#out').textContent.includes('Connected to database'));
    await run('ROLLBACK TO SAVEPOINT before_cleanup; COMMIT;');
    await page.click('#checkBtn'); await page.waitForSelector('#debrief .solved');
    ok('Batch 2 savepoint recovery mission solved through the console');

    await page.click('#btnSchema');
    await page.waitForSelector('#dlg[open] #secSchemaCatalog');
    if ((await page.textContent('#secSchemaCatalog')).includes('hosts')) ok('PG Schema inspector displays live mission tables and columns');
    else fail('PG Schema inspector missing hosts table');
    await page.click('#secSchemaCatalog button[data-prep-sql^="SELECT * FROM hosts"]');
    if (!(await page.isVisible('#dlg')) && (await page.inputValue('#sql')).startsWith('SELECT * FROM hosts'))
      ok('Staging button in Schema inspector populates SQL input without executing');
    else fail('Schema staging button failed: ' + (await page.inputValue('#sql')));
    await page.fill('#sql', '');
    await page.click('#btnSchema');
    await page.waitForSelector('#dlg[open] #tabSchemaExplain');
    await page.click('#tabSchemaExplain');
    await page.fill('#planSqlInput', "SELECT * FROM hosts WHERE env = 'prod';");
    await page.click('#runExplainBtn');
    await page.waitForSelector('#planResultArea .plan-box .plan-node');
    if ((await page.textContent('#planResultArea')).includes('Seq Scan')) ok('EXPLAIN plan analyzer renders structured PostgreSQL plan nodes and warnings');
    else fail('EXPLAIN plan analyzer output missing Seq Scan: ' + (await page.textContent('#planResultArea')));
    await page.keyboard.press('Escape');

    // Recall & quiz modal: check badge -> wrong answer (lapse) -> topic quiz -> ensure XP stays 100 * solved.
    const xpBeforeRecall = Number(await page.textContent('#xp'));
    const dueText = (await page.textContent('#menuDueBadge')).trim();
    if (Number(dueText) >= 1) ok('Solved mission appears in Recall due badge (' + dueText + ' due)');
    else fail('Expected >= 1 due recall card after solving pg-savepoint-repair, got: ' + dueText);
    await page.click('#menuProgress > summary'); await page.click('#btnRecallReview');
    await page.waitForSelector('#dlg[open] #recallOpts .opt');
    // Pick the wrong answer first (index 1 on pg-savepoint-repair diagnose)
    await page.locator('#recallOpts .opt').nth(1).click();
    if ((await page.textContent('#recallWhy')).includes('interval reset to 1 day')) ok('Recall lapse explains answer and resets interval to 1 day');
    else fail('Recall lapse feedback missing: ' + (await page.textContent('#recallWhy')));
    await page.click('#tabRecallQuiz');
    await page.waitForSelector('#quizOpts .opt');
    await page.selectOption('#quizTopic', 'recovery');
    await page.locator('#quizOpts .opt').nth(0).click();
    if ((await page.textContent('#quizWhy')).length > 10 && Number(await page.textContent('#xp')) === xpBeforeRecall)
      ok('Topic quiz grades immediately and leaves mission XP invariant');
    else fail('Topic quiz feedback missing or altered XP');
    await page.click('#tabRecallMock');
    await page.waitForSelector('#sqlQzTimer');
    const sqlTimer = (await page.textContent('#sqlQzTimer')).trim();
    if (/^\d+:\d\d$/.test(sqlTimer)) ok('SQL timed mock exam starts countdown timer: ' + sqlTimer);
    else fail('SQL timed mock exam timer missing: ' + sqlTimer);
    await page.locator('#quizOpts .opt').first().click();
    if ((await page.locator('#quizWhy').count()) === 0) ok('SQL timed mock exam delays grading until submit');
    else fail('SQL timed mock exam graded early');
    await page.click('#sqlMockFlag');
    await page.click('#sqlMockFinish');
    await page.waitForSelector('[data-sql-rev="flagged"]');
    if (await page.locator('#quizStudyGuideBtn').isVisible() && Number(await page.textContent('#xp')) === xpBeforeRecall)
      ok('SQL timed mock exam scores summary, supports review filters + Topic guide, and preserves mission XP');
    else fail('SQL timed mock exam summary missing Study Guide button or altered XP');
    await page.keyboard.press('Escape');

    // Unified Daily practice + Skill portfolio inside SQL Sysadmin workspace.
    await page.click('#menuProgress > summary'); await page.click('#btnDailyPractice');
    await page.waitForSelector('#dailyPracticeDialog [role="dialog"]');
    if ((await page.textContent('#dailyPracticeDialog')).includes('SQL administration')) ok('Daily practice opens cleanly from SQL Sysadmin');
    else fail('Daily practice missing SQL administration card');
    await page.click('[data-dp-portfolio]');
    await page.waitForSelector('#portfolioDialog [role="dialog"]');
    if ((await page.textContent('#portfolioDialog')).includes('SQL database administration')) ok('Skill portfolio opens cleanly from SQL Sysadmin');
    else fail('Skill portfolio missing SQL section');
    await page.click('[data-portfolio-close]');

    // Progress Backup (Export/Import) & Cloud Sync dialog inside SQL Sysadmin.
    const solvedBeforeSync = Number((await page.textContent('#solved')).split('/')[0]);
    await page.click('#menuProgress > summary'); await page.click('#btnBackupSync');
    await page.waitForSelector('#dlg[open] #syncExportBtn');
    const [sqlDl] = await Promise.all([page.waitForEvent('download'), page.click('#syncExportBtn')]);
    const sqlDlPath = await sqlDl.path();
    const sqlBackupObj = JSON.parse(fs.readFileSync(sqlDlPath, 'utf8'));
    if (sqlDl.suggestedFilename() === 'the-last-sysadmin-sql-backup.json' && sqlBackupObj.track === 'sql' && sqlBackupObj.data.solved['pg-savepoint-repair']) {
      ok('SQL Backup downloads valid track-specific JSON progress');
    } else fail('SQL Backup download malformed: ' + sqlDl.suggestedFilename());
    await page.setInputFiles('#syncImportFile', {
      name: 'wrong-track.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ app: 'the-last-sysadmin', schemaVersion: 1, track: 'automation', data: { solved: { 'au-json': true } } }))
    });
    await page.waitForFunction(() => (document.getElementById('syncImportMsg').textContent || '').includes('Automation Sysadmin'));
    ok('SQL Backup import rejects backups from other tracks');
    await page.setInputFiles('#syncImportFile', {
      name: 'sql-merge.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({
        app: 'the-last-sysadmin',
        schemaVersion: 1,
        track: 'sql',
        data: { solved: { 'pg-left-join': true }, diagnosed: { 'pg-left-join': 'right' }, recall: { cards: {} }, quizHistory: [] }
      }))
    });
    await page.waitForFunction(() => (document.getElementById('syncImportMsg').textContent || '').includes('Merged backup'));
    await page.click('#dlgClose');
    const solvedAfterSync = Number((await page.textContent('#solved')).split('/')[0]);
    if (solvedAfterSync === solvedBeforeSync + 1) ok('SQL Backup merge import updates solved mission count (' + solvedBeforeSync + ' -> ' + solvedAfterSync + ')');
    else fail('SQL Backup merge import count mismatch: before=' + solvedBeforeSync + ' after=' + solvedAfterSync);
    await page.click('#tabProgress');
    await page.click('#progress [data-open-backup-sync]');
    await page.waitForSelector('#dlg[open] #cloudSigninBtn');
    await page.click('#dlgClose');
    ok('Progress overview launches Backup & cloud sync dialog cleanly');

    // MSSQL Schema & backup inspector check.
    await page.selectOption('#engine', 'mssql');
    await page.waitForFunction(() => document.getElementById('prompt').textContent.includes('SQLPROD01'));
    await page.click('#tabMissions'); await page.click('[data-mission="ms-h-drill-restore"]');
    await page.click('#btnSchema');
    await page.waitForSelector('#dlg[open]');
    const msSchemaTxt = await page.textContent('#dlgBody');
    if (msSchemaTxt.includes('HRDB') && msSchemaTxt.includes('backupset') && msSchemaTxt.includes('sys.configurations') && msSchemaTxt.includes('sys.certificates'))
      ok('MSSQL Schema inspector shows live databases, configurations, certificates, and backupset history');
    else fail('MSSQL Schema inspector missing expected sections: ' + msSchemaTxt.slice(0, 300));
    await page.click('#dlgBody button[data-prep-sql^="SELECT database_name"]');
    if ((await page.inputValue('#sql')).includes('msdb.dbo.backupset')) ok('MSSQL staging button fills SQL input without executing');
    else fail('MSSQL staging button failed');
    await page.fill('#sql', '');
    await page.selectOption('#engine', 'postgres');
    await page.waitForFunction(() => !document.getElementById('sql').disabled && document.getElementById('prompt').textContent === 'postgres=#');

    // Batch 3: DBA domain mastery card, mission search/filter, interactive cheatsheet, and Practice Sandbox (PG + MSSQL).
    await page.click('#tabProgress');
    if ((await page.textContent('#progress')).includes('DBA domain mastery')) ok('Progress view includes DBA domain mastery breakdown');
    else fail('Progress view missing DBA domain mastery');

    await page.click('#tabMissions');
    const totalPgMissions = await page.locator('#missions .mission').count();
    await page.fill('#missionSearch', 'SAVEPOINT');
    const filteredPgCount = await page.locator('#missions .mission').count();
    if (totalPgMissions >= 63 && filteredPgCount >= 1 && filteredPgCount < totalPgMissions && (await page.isVisible('#btnClearFilter')))
      ok('Mission search narrows list cleanly across ' + totalPgMissions + ' PG missions (found ' + filteredPgCount + ')');
    else fail('Mission search failed: total=' + totalPgMissions + ' filtered=' + filteredPgCount);
    await page.click('#btnClearFilter');
    if ((await page.locator('#missions .mission').count()) === totalPgMissions) ok('Clear filter restores full mission list');
    else fail('Clear filter did not restore mission list');

    // Batch 4 PG mission: Chapter 9 security_invoker view fix in browser.
    await page.click('[data-mission="pg-h-view-invoker"]');
    await page.waitForFunction(() => document.querySelector('#out').textContent.includes('Connected to database'));
    await run('ALTER VIEW v_client_orders SET (security_invoker = true);');
    await page.click('#checkBtn'); await page.waitForSelector('#debrief .solved');
    ok('Batch 4 Chapter 9 PG mission (security_invoker) solves cleanly in browser');

    // Batch 4 MSSQL mission: Chapter 4 SUSPECT + corrupt backup (Msg 3241 + Mistake Coach + clean restore).
    await page.selectOption('#engine', 'mssql');
    await page.waitForFunction(() => document.getElementById('prompt').textContent.includes('SQLPROD01'));
    await page.click('#tabMissions'); await page.click('[data-mission="ms-h-corrupt-suspect"]');
    await page.waitForFunction(() => document.querySelector('#brief h1') && document.querySelector('#brief h1').textContent.includes('PayrollDB'));
    await run("RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_bad_0400.bak';");
    if ((await page.textContent('#out')).includes('Msg 3241') && await page.isVisible('#mistakeCoach'))
      ok('Batch 4 MSSQL corrupt backup triggers Msg 3241 and Mistake Coach');
    else fail('Msg 3241 or Mistake Coach not shown on corrupt backup');
    await run("RESTORE VERIFYONLY FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_full_0000.bak' WITH CHECKSUM;\nRESTORE DATABASE PayrollDB FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_full_0000.bak' WITH REPLACE, NORECOVERY;\nRESTORE LOG PayrollDB FROM DISK = 'D:\\MSSQL\\Backup\\PayrollDB_log_0200.trn' WITH RECOVERY;");
    await page.click('#checkBtn'); await page.waitForSelector('#debrief .solved');
    ok('Batch 4 Chapter 4 MSSQL mission (SUSPECT recovery) solves in browser');
    await page.selectOption('#engine', 'postgres');
    await page.waitForFunction(() => !document.getElementById('sql').disabled && document.getElementById('prompt').textContent === 'postgres=#');

    // Interactive searchable SQL cheatsheet inside Console reference.
    await page.click('#menuHelp > summary'); await page.click('#btnConsoleRef');
    await page.waitForSelector('#dlg[open] #refFilterInput');
    const allPatternCards = await page.locator('#refPatternsList .ref-card').count();
    await page.fill('#refFilterInput', 'NOT EXISTS');
    const filteredPatterns = await page.locator('#refPatternsList .ref-card').count();
    if (allPatternCards >= 10 && filteredPatterns === 1) ok('Console reference pattern filter narrows cheatsheet cards cleanly');
    else fail('Console reference filter mismatch: all=' + allPatternCards + ' filtered=' + filteredPatterns);
    await page.click('#refPatternsList .ref-card button[data-prep-sql]');
    if (!(await page.isVisible('#dlg')) && (await page.inputValue('#sql')).includes('NOT EXISTS'))
      ok('Cheatsheet Stage button fills SQL input without executing');
    else fail('Cheatsheet Stage button failed: ' + (await page.inputValue('#sql')));
    await page.fill('#sql', '');

    // Practice Sandbox: PostgreSQL preset switch, starter query staging, and invariant XP.
    const xpBeforeSandbox = Number(await page.textContent('#xp'));
    await page.click('#menuProgress > summary'); await page.click('#btnSandbox');
    await page.waitForSelector('#brief .sandbox-banner');
    await page.waitForFunction(() => document.querySelector('#out').textContent.includes('Practice Sandbox'));
    if (!(await page.isVisible('#checkBtn')) && await page.isVisible('#sandboxResetBtn') && await page.isVisible('#sandboxExitBtn'))
      ok('PostgreSQL Practice Sandbox activates and swaps actionbar cleanly');
    else fail('Practice Sandbox actionbar state wrong');
    await run('SELECT count(*) AS n FROM ledger;');
    if ((await page.textContent('#out')).includes('10000')) ok('PostgreSQL sandbox seeds 10,000-row ledger table');
    else fail('PostgreSQL sandbox ledger query unexpected: ' + (await page.textContent('#out')).slice(-200));
    await page.selectOption('#sandboxSelect', 'pg-sec-lab');
    await page.waitForFunction(() => document.querySelector('#out').textContent.includes('Multi-Schema Security'));
    await run('SELECT count(*) AS kpis FROM analytics.kpis;');
    if ((await page.textContent('#out')).includes('2')) ok('Switching sandbox presets seeds the Multi-Schema Security lab');
    else fail('Multi-Schema sandbox preset failed');
    await page.click('#brief button[data-prep-sql]');
    if ((await page.inputValue('#sql')).length > 0) ok('Sandbox starter button stages SQL into the console');
    else fail('Sandbox starter button did not stage SQL');
    await page.fill('#sql', '');
    await page.click('#sandboxExitBtn');
    await page.waitForSelector('#brief .ticket');
    if (await page.isVisible('#checkBtn') && Number(await page.textContent('#xp')) === xpBeforeSandbox)
      ok('Exiting PostgreSQL sandbox restores mission view without changing XP');
    else fail('Exiting PostgreSQL sandbox failed or altered XP');

    // Practice Sandbox: SQL Server preset.
    await page.selectOption('#engine', 'mssql');
    await page.waitForFunction(() => document.getElementById('prompt').textContent.includes('SQLPROD01'));
    await page.click('#tabMissions'); await page.click('#btnMissionsSandbox');
    await page.waitForSelector('#brief .sandbox-banner');
    await run("SELECT name, recovery_model_desc FROM sys.databases WHERE name = 'BillingDB';");
    if ((await page.textContent('#out')).includes('FULL')) ok('SQL Server Practice Sandbox seeds BillingDB and backup chain');
    else fail('SQL Server sandbox BillingDB check failed');
    await page.click('#sandboxExitBtn');
    await page.waitForSelector('#brief .ticket');
    await page.selectOption('#engine', 'postgres');
    await page.waitForFunction(() => !document.getElementById('sql').disabled && document.getElementById('prompt').textContent === 'postgres=#');

    // The console input stays visible however much output there is (like the Linux terminal).
    const inView = async () => page.evaluate(() => {
      const r = document.getElementById('sql').getBoundingClientRect();
      return r.top >= 0 && r.bottom <= window.innerHeight + 1;
    });
    await page.setViewportSize({ width: 1440, height: 760 });
    for (let i = 0; i < 6; i++) await run('SELECT g AS n FROM generate_series(1, 60) AS g;');
    const out = await page.evaluate(() => { const o = document.getElementById('out'); return { scroll: o.scrollHeight, client: o.clientHeight, top: o.scrollTop, page: document.documentElement.scrollHeight - window.innerHeight }; });
    if (await inView() && out.scroll > out.client && out.top + out.client >= out.scroll - 2 && out.page <= 1)
      ok('long output scrolls inside the console; the input row stays pinned and visible');
    else fail('console input pushed out of view or page grew: ' + JSON.stringify(out));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#sql').scrollIntoViewIfNeeded();
    for (let i = 0; i < 3; i++) await run('SELECT g AS n FROM generate_series(1, 60) AS g;');
    const consoleBox = await page.locator('.console').boundingBox();
    const inputBox = await page.locator('#sql').boundingBox();
    if (consoleBox && inputBox && inputBox.y + inputBox.height <= consoleBox.y + consoleBox.height + 1 && consoleBox.height <= 844)
      ok('on a phone the console has a fixed height with its input inside it');
    else fail('mobile console grew past the screen: ' + JSON.stringify({ consoleBox, inputBox }));

    // Mobile layout.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow <= 1) ok('no horizontal overflow at 390 px');
    else fail('horizontal overflow at 390 px: ' + overflow);
  } catch (e) {
    fail(e.stack || e.message);
  }

  await browser.close();
  srv.close();
  if (errors.length) { console.error('  ✗ ' + errors.join('\n  ✗ ')); process.exit(1); }
  console.log('SQL Sysadmin UI tests passed.');
})();
