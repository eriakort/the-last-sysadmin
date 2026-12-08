// Browser coverage for the SQL Sysadmin workspace: real PostgreSQL (PGlite)
// starts in a worker, missions load and are checked by outcome, unsupported
// meta-commands are refused, the planned SQL Server engine is signposted, and
// the layout fits a phone. Served through server.js because module workers and
// WebAssembly need http(s).
'use strict';
const http = require('http');
const { launchBrowser } = require('./tools/playwright-launch');
const app = require('./server');

(async () => {
  const srv = http.createServer(app).listen(0, '127.0.0.1');
  await new Promise(r => srv.once('listening', r));
  const BASE = `http://127.0.0.1:${srv.address().port}/sql-trainer/`;
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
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
    if (tabs.length === 3 && tabs[2].includes('SQL Sysadmin') && await page.locator('nav.apptabs a.apptab.on').textContent().then(t => t.includes('SQL')))
      ok('three application tabs with SQL Sysadmin active');
    else fail('application tabs: ' + tabs.join(' | '));

    // Mission 1: answer by result.
    await page.waitForSelector('#brief h1');
    await run('\\dt');
    if ((await page.textContent('#out')).includes('customers')) ok('\\dt lists the mission tables');
    else fail('\\dt output missing customers');
    await run('\\copy customers to x.csv');
    if ((await page.textContent('#out')).includes('not available in the SQL Sysadmin simulator')) ok('unsupported meta-commands are refused clearly');
    else fail('unsupported meta-command was not refused');
    await page.click('#checkBtn'); await page.waitForTimeout(300);
    if (await page.locator('#checks .fail').count() === 1) ok('checking before answering fails with a reason');
    else fail('premature check did not fail');
    await run('SELECT count(*) FROM customers;');
    await page.click('#checkBtn'); await page.waitForSelector('#debrief .solved');
    if ((await page.textContent('#solved')).startsWith('1/')) ok('a correct result solves the mission and updates progress');
    else fail('progress not updated: ' + await page.textContent('#solved'));

    // Diagnose question and hints.
    await page.locator('#diagnose .opt').nth(1).click();
    if ((await page.textContent('#diagWhy')).startsWith('Not quite.')) ok('diagnose question explains a wrong choice');
    else fail('diagnose feedback missing');
    await page.click('#hintBtn'); await page.click('#hintBtn');
    if (await page.locator('#hints .hint').count() === 2) ok('hints are revealed one at a time');
    else fail('hint reveal failed');

    // Mission with real roles and privileges, solved through the console.
    await page.click('[data-mission="pg-intern-salaries"]');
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

    // Planned SQL Server engine.
    await page.selectOption('#engine', 'mssql');
    if ((await page.textContent('#brief')).includes('SQL Server') && await page.locator('#sql').isDisabled())
      ok('SQL Server is signposted as planned and the console is disabled');
    else fail('SQL Server planned state incorrect');
    await page.selectOption('#engine', 'postgres');
    await page.waitForFunction(() => !document.getElementById('sql').disabled);
    ok('switching back to PostgreSQL re-enables the console');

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
