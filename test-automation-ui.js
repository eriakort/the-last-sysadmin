// Browser coverage for the Automation Sysadmin workspace: Python (Pyodide)
// starts in a worker, scripts run against the lab APIs, missions of each kind
// (Python, Git, read-and-answer) are checked by outcome, an endless loop can
// be stopped, work survives a reload, the exam quiz works, and the layout fits
// a phone. Served through server.js because module workers need http(s).
'use strict';
const fs = require('fs');
const http = require('http');
const { launchBrowser } = require('./tools/playwright-launch');
const app = require('./server');
const { missions } = require('./automation-trainer/auto-missions.js');

const plain = s => s.replace(/`/g, '');

(async () => {
  const srv = http.createServer(app).listen(0, '127.0.0.1');
  await new Promise(r => srv.once('listening', r));
  const BASE = `http://127.0.0.1:${srv.address().port}/automation-trainer/`;
  const browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  await context.addInitScript(() => { try { localStorage.setItem('lsa-e2e', '1'); } catch (_) {} });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const ok = m => console.log('  ✓ ' + m);
  const fail = m => errors.push(m);
  const idle = () => page.waitForFunction(() => window.__autoSysadmin && !window.__autoSysadmin.busy, null, { timeout: 60000 });
  const term = async line => { await page.fill('#cmd', line); await page.press('#cmd', 'Enter'); await page.waitForTimeout(50); await idle(); };
  const outText = () => page.textContent('#out');
  const openMission = async id => { await page.evaluate(i => window.__autoSysadmin.open(i), id); await page.waitForSelector('#brief h1'); };
  const check = async () => { await page.click('#checkBtn'); await page.waitForFunction(() => { const c = document.getElementById('checks'); return c && c.textContent && !/Checking/.test(c.textContent); }, null, { timeout: 90000 }); };
  const solved = () => page.locator('#debrief .solved').count().then(n => n === 1);

  try {
    await page.goto(BASE, { waitUntil: 'load' });
    await page.waitForFunction(() => document.getElementById('status').classList.contains('ready'), null, { timeout: 120000 });
    const status = await page.textContent('#status');
    if (/Python 3\.\d+/.test(status)) ok('Python starts in the browser: ' + status); else fail('unexpected status: ' + status);

    const tabs = (await page.locator('nav.apptabs a.apptab').allTextContents()).map(t => t.trim());
    if (tabs.length === 5 && tabs[3].includes('Automation') && tabs[4].includes('AI Security') && (await page.locator('nav.apptabs a.apptab.on').textContent()).includes('Automation'))
      ok('five application tabs with Automation Sysadmin active');
    else fail('application tabs: ' + tabs.join(' | '));

    // Terminal basics, pipes/grep, and clear refusals.
    await term('help');
    if ((await outText()).includes('git <command>')) ok('help lists the simulated commands'); else fail('help output');
    await term('printf "alpha\\nbeta\\ngamma\\n" > sample.txt && cat sample.txt | grep beta');
    if ((await outText()).includes('beta')) ok('pipes and grep filter output in the terminal'); else fail('pipe/grep output');
    await term('ansible-playbook site.yml');
    await term('pip install meraki');
    const t1 = await outText();
    if (/cannot run in a browser/.test(t1) && /pip install is not available/.test(t1)) ok('tools a browser cannot run are refused with a reason');
    else fail('refusals missing');

    // Clickable file tabs switch files cleanly.
    const tabCount = await page.locator('#fileTabs .file-tab').count();
    const pyTab = page.locator('#fileTabs .file-tab[data-file$=".py"]').first();
    const otherTab = page.locator('#fileTabs .file-tab:not([data-file$=".py"])').first();
    if (tabCount >= 2 && await otherTab.count() && await pyTab.count()) {
      await otherTab.click();
      const disOnNonPy = await page.isDisabled('#runBtn');
      await pyTab.click();
      const enOnPy = !(await page.isDisabled('#runBtn'));
      if (disOnNonPy && enOnPy) ok('clickable editor file tabs switch files and toggle Run ▶ state');
      else fail('file tab Run ▶ toggle failed');
    } else fail('file tabs missing');

    // Mission 1 (Python): edit, run, check.
    await openMission('au-json');
    await page.fill('#code', 'import json\nwith open("inventory.json") as f:\n    devices = json.load(f)\nfor n in sorted(d["hostname"] for d in devices if d["role"] == "scanner" and d["site"] == "MXP"):\n    print(n)\n');
    await page.click('#runBtn');
    await idle();
    if ((await outText()).includes('mxp-hh-027')) ok('Run executes the edited script with real Python'); else fail('script output missing');
    await check();
    if (await solved()) ok('a Python mission is checked by outcome and solved'); else fail('au-json not solved: ' + await page.textContent('#checks'));

    // An API mission: requests against the mock Meraki API, curl 401 -> Automation Coach + API Traffic Inspector.
    await openMission('au-first-get');
    await page.fill('#code', 'import os\nimport requests\nr = requests.get("https://api.meraki.com/api/v1/organizations", headers={"Authorization": "Bearer " + os.environ["MERAKI_DASHBOARD_API_KEY"]})\nr.raise_for_status()\nfor o in r.json():\n    print(o["id"], o["name"])\n');
    await page.keyboard.press('Control+Enter');
    await page.waitForTimeout(100);
    await idle();
    await term('curl -s -i https://api.meraki.com/api/v1/organizations');
    const t2 = await outText();
    if (t2.includes('804137 Halcyon Freight') && t2.includes('HTTP/1.1 401 Unauthorized')) ok('requests reaches the mock Meraki API; curl without a key gets 401');
    else fail('API run or curl output wrong');
    if (await page.isVisible('#autoCoach') && (await page.textContent('#acTitle')).includes('401')) ok('Automation Coach diagnoses HTTP 401 mistakes');
    else fail('Automation Coach did not appear on 401');
    await page.click('#termTabApi');
    if (await page.isVisible('#apiInspector') && (await page.textContent('#apiCountLabel')).includes('2 requests') && (await page.textContent('#apiDetail')).includes('Response body')) {
      ok('API Traffic Inspector displays captured HTTP requests and response bodies');
    } else fail('API Traffic Inspector failed: ' + await page.textContent('#apiCountLabel'));
    await page.click('#apiCurlBtn');
    if ((await page.inputValue('#cmd')).startsWith('curl -i') && await page.isVisible('#out')) ok('Stage curl populates the terminal and switches back');
    else fail('Stage curl failed');
    await page.fill('#cmd', '');
    await page.click('#acClose');
    await check();
    if (await solved()) ok('an API mission is solved'); else fail('au-first-get not solved: ' + await page.textContent('#checks'));

    // A read-and-answer mission: options are shuffled, so click by text.
    const status2 = missions.find(m => m.id === 'au-status');
    await openMission('au-status');
    // The stored data lists each correct answer first; on screen its position must vary.
    const positions = await page.evaluate(qs => qs.map((q, i) => [...document.querySelectorAll(`[data-q="${i}"] .opt`)].findIndex(o => Number(o.dataset.opt) === q.answer)), status2.questions.map(q => ({ answer: q.answer })));
    for (let i = 0; i < status2.questions.length; i++) {
      const want = plain(status2.questions[i].options[status2.questions[i].answer]);
      await page.locator(`[data-q="${i}"] .opt`).filter({ hasText: want.slice(0, 40) }).first().click();
    }
    await check();
    if (await solved()) ok('a read-and-answer mission is solved by answering every question');
    else fail('au-status not solved: ' + await page.textContent('#checks'));
    if (positions.every(p => p >= 0) && new Set(positions).size > 1) ok(`answer options are shuffled (correct answers shown at positions ${positions.map(p => p + 1).join(', ')})`);
    else fail('answer options are not shuffled: correct answers at ' + positions.join(','));

    // A Git mission through the terminal.
    await openMission('au-git-first');
    for (const line of ['git init', 'printf "secrets.env\\n__pycache__/\\n" > .gitignore', 'git add .gitignore README.md backup_configs.py', 'git commit -m "Add the backup script"', 'git status'])
      await term(line);
    const t3 = await outText();
    if (/\[main \(root-commit\) [0-9a-f]{7}\] Add the backup script/.test(t3) && t3.includes('nothing to commit, working tree clean')) ok('the Git simulator commits and reports a clean tree');
    else fail('git output wrong');
    await check();
    if (await solved()) ok('a Git mission is solved'); else fail('au-git-first not solved: ' + await page.textContent('#checks'));

    // An endless loop is stopped and Python recovers.
    await openMission('au-yaml');
    await term('echo "while True: pass" > spin.py');
    await page.fill('#cmd', 'python spin.py');
    await page.press('#cmd', 'Enter');
    await page.waitForSelector('#stopBtn:not([hidden])', { timeout: 10000 });
    await page.waitForTimeout(800);
    await page.click('#stopBtn');
    await idle();
    await page.waitForFunction(() => document.getElementById('status').classList.contains('ready'), null, { timeout: 120000 });
    await term('python -c "print(6*7)"');
    if ((await outText()).includes('Stopped.') && (await outText()).includes('42')) ok('Stop ends an endless loop and Python restarts');
    else fail('stop/restart failed');

    // Practice sandbox mode opens presets and exits cleanly back to the mission.
    await page.click('#menuProgress > summary');
    await page.click('#btnSandbox');
    if (await page.isVisible('#sbPresetSel') && await page.isVisible('#exitSandboxBtn')) ok('Practice sandbox opens with preset selector');
    else fail('Practice sandbox failed to open');
    await page.click('#exitSandboxBtn');
    await page.waitForSelector('#checkBtn:not([hidden])');

    // Work and progress survive a reload.
    await page.fill('#code', '# my edit\n');
    await page.waitForTimeout(600);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('#brief h1');
    const solvedText = await page.textContent('#solved');
    if ((await page.inputValue('#code')).startsWith('# my edit') && solvedText.startsWith('4/')) ok('edits, solved missions and the current mission survive a reload');
    else fail('persistence: solved=' + solvedText + ' code=' + (await page.inputValue('#code')).slice(0, 20));

    // Spaced recall review for solved missions + Progress overview readiness.
    await page.click('#tabProgress');
    if ((await page.textContent('#progress')).includes('Spaced recall') && (await page.textContent('#progRecall')).includes('Review')) {
      ok('Progress view shows spaced recall due count');
    } else fail('Progress spaced recall section missing: ' + (await page.textContent('#progress')).slice(0, 200));
    await page.click('#progRecall');
    await page.waitForSelector('#dlg[open] #recallOpts .opt');
    await page.locator('#recallOpts .opt').first().click();
    if (/Next review in \d+ day/.test(await page.textContent('#recallWhy'))) ok('Spaced recall grades and schedules next interval');
    else fail('Spaced recall grading feedback missing');
    await page.click('#dlgClose');

    // Learning mode (requireDiagnose) in Settings + Concept check gate.
    await page.click('#tabMission');
    await openMission('au-restconf-get');
    await page.click('#menuHelp > summary'); await page.click('#btnSettings');
    await page.waitForSelector('#dlg[open] #setRequireDiagnose');
    await page.check('#setRequireDiagnose');
    await page.click('#dlgClose');
    if ((await page.textContent('#diagBadge')).includes('Required in learning mode')) {
      await page.click('#checkBtn');
      if ((await page.textContent('#checks')).includes('Answer the Concept check first')) ok('Learning mode blocks Check my work until Concept check passes');
      else fail('Learning mode gate failed');
    } else fail('Learning mode badge did not update');
    await page.click('#menuHelp > summary'); await page.click('#btnSettings');
    await page.uncheck('#setRequireDiagnose');
    await page.click('#dlgClose');

    // Searchable Lab reference cheatsheet launches Python pattern cleanly in Sandbox.
    await page.click('#menuHelp > summary'); await page.click('#btnConsoleRef');
    await page.waitForSelector('#dlg[open] #refFilterInput');
    await page.fill('#refFilterInput', '429');
    if ((await page.locator('#refPatternsList .ref-card').count()) === 1) {
      await page.click('#refPatternsList [data-try-pattern]');
      await page.waitForSelector('#exitSandboxBtn:not([hidden])');
      if ((await page.inputValue('#code')).includes('Retry-After')) ok('Lab reference filters patterns and launches Python snippet in Sandbox');
      else fail('Pattern did not load into Sandbox editor');
      await page.click('#exitSandboxBtn');
      await page.waitForSelector('#checkBtn:not([hidden])');
    } else fail('Lab reference pattern filter failed');

    // Exam practice quiz + Timed mock exam mode.
    await page.click('#menuProgress > summary');
    await page.click('#btnQuiz');
    await page.click('#qzStart');
    await page.locator('#qzOpts .opt').first().click();
    if (await page.isVisible('#qzWhy') && /Correct|Not quite/.test(await page.textContent('#qzWhy'))) ok('the exam practice quiz explains each answer');
    else fail('quiz feedback missing');
    await page.click('#dlgClose');

    await page.click('#menuProgress > summary');
    await page.click('#btnQuiz');
    await page.click('[data-qz-mode="exam"]');
    await page.selectOption('#qzCount', '10');
    await page.click('#qzStart');
    await page.waitForSelector('#qzTimer');
    const timerTxt = (await page.textContent('#qzTimer')).trim();
    if (/^\d+:\d\d$/.test(timerTxt)) ok('Automation timed mock exam starts with countdown timer: ' + timerTxt);
    else fail('Automation timed mock exam timer missing: ' + timerTxt);
    await page.locator('#qzOpts .opt').first().click();
    if ((await page.locator('#qzWhy').count()) === 0) ok('Automation timed mock exam delays grading until submit');
    else fail('Automation timed mock exam revealed answer before submit');
    await page.click('#qzFlag');
    if ((await page.textContent('#qzFlag')).includes('Flagged')) ok('Automation timed mock exam flags questions for review');
    else fail('Automation mock exam flag button did not update');
    await page.click('#qzSubmitTop');
    await page.waitForSelector('#dlg .dom-row');
    if (await page.locator('#dlg [data-qz-rev="flagged"]').count() === 1 && await page.locator('#dlg [data-qz-guide]').count() >= 1) {
      ok('Automation timed mock exam scores by domain with Flagged review filter and Topic guide link');
    } else fail('Automation timed mock exam results missing review filter or Topic guide link');
    await page.click('#dlgClose');

    // Unified Daily Practice & Skill Portfolio from Automation workspace.
    await page.click('#menuProgress > summary');
    await page.click('#btnDailyPractice');
    await page.waitForSelector('#dailyPracticeDialog [role="dialog"]');
    if ((await page.textContent('#dailyPracticeDialog')).includes('Network automation')) ok('Daily practice opens from Automation workspace');
    else fail('Daily practice dialog missing Network automation node');
    await page.click('[data-dp-portfolio]');
    await page.waitForSelector('#portfolioDialog [role="dialog"]');
    if ((await page.textContent('#portfolioDialog')).includes('CCNA 200-901')) ok('Skill portfolio opens from Daily practice inside Automation workspace');
    else fail('Skill portfolio missing CCNA 200-901 section');
    await page.click('[data-portfolio-close]');

    // Progress Backup (Export/Import) & Cloud Sync inside Automation workspace.
    const autoSolvedBefore = Number((await page.textContent('#solved')).split('/')[0]);
    await page.click('#menuProgress > summary');
    await page.click('#btnBackupSync');
    await page.waitForSelector('#dlg[open] #syncExportBtn');
    const [autoDl] = await Promise.all([page.waitForEvent('download'), page.click('#syncExportBtn')]);
    const autoDlPath = await autoDl.path();
    const autoBackupObj = JSON.parse(fs.readFileSync(autoDlPath, 'utf8'));
    const hasSecret = Object.values(autoBackupObj.data.work || {}).some(w => w && w.env && w.env.MERAKI_DASHBOARD_API_KEY);
    if (autoDl.suggestedFilename() === 'the-last-sysadmin-automation-backup.json' && autoBackupObj.track === 'automation' && !hasSecret) {
      ok('Automation Backup downloads valid JSON and scrubs mock API keys');
    } else fail('Automation Backup download invalid or leaked env keys');
    await page.setInputFiles('#syncImportFile', {
      name: 'wrong-track.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ app: 'the-last-sysadmin', schemaVersion: 1, track: 'sql', data: { solved: { 'pg-join': true } } }))
    });
    await page.waitForFunction(() => (document.getElementById('syncImportMsg').textContent || '').includes('SQL Sysadmin'));
    ok('Automation Backup import rejects backups from other tracks');
    await page.setInputFiles('#syncImportFile', {
      name: 'auto-merge.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({
        app: 'the-last-sysadmin',
        schemaVersion: 1,
        track: 'automation',
        data: { solved: { 'au-restconf-patch': true }, diagnosed: { 'au-restconf-patch': 'right' } }
      }))
    });
    await page.waitForFunction(() => (document.getElementById('syncImportMsg').textContent || '').includes('Merged backup'));
    await page.click('#dlgClose');
    const autoSolvedAfter = Number((await page.textContent('#solved')).split('/')[0]);
    if (autoSolvedAfter === autoSolvedBefore + 1) ok('Automation Backup merge import updates solved mission count (' + autoSolvedBefore + ' -> ' + autoSolvedAfter + ')');
    else fail('Automation Backup merge import count mismatch: ' + autoSolvedBefore + ' -> ' + autoSolvedAfter);
    await page.click('#tabProgress');
    await page.click('#progress [data-open-backup-sync]');
    await page.waitForSelector('#dlg[open] #cloudSigninBtn');
    await page.click('#dlgClose');
    ok('Automation Progress overview opens Backup & cloud sync dialog cleanly');

    // Phone layout: nothing wider than the screen, editor and terminal usable.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    const widths = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    if (widths[0] <= widths[1]) ok('the layout fits a 390px phone without horizontal scrolling'); else fail('horizontal overflow on a phone: ' + widths.join(' > '));
    await page.locator('#cmd').scrollIntoViewIfNeeded();
    if (await page.isVisible('#cmd') && await page.isVisible('#code')) ok('editor and terminal stay usable on a phone'); else fail('editor or terminal hidden on a phone');
  } catch (e) {
    fail('exception: ' + (e && e.stack || e));
  } finally {
    await browser.close();
    srv.close();
  }
  if (errors.length) { console.error('\n✗ ' + errors.join('\n✗ ')); process.exit(1); }
  console.log('\nAutomation Sysadmin UI tests passed.');
})();
