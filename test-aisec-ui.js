// Browser coverage for the AI Security Sysadmin workspace: the page loads with
// five workspace tabs, the SIEM search runs and refuses unsimulated commands,
// missions of every kind (read and answer, search, flag, Python) are checked
// by outcome, a detection rule that hard-codes IDs fails on the unseen lab,
// Python runs in a worker and an endless loop can be stopped, the topic guide
// opens, progress survives a reload, the theme is this workspace's own, and
// the layout fits a phone. Served through server.js because module workers
// need http(s).
'use strict';
const http = require('http');
const { launchBrowser } = require('./tools/playwright-launch');
const app = require('./server');
const M = require('./ai-security-trainer/aisec-missions.js');

(async () => {
  const srv = http.createServer(app).listen(0, '127.0.0.1');
  await new Promise(r => srv.once('listening', r));
  const BASE = `http://127.0.0.1:${srv.address().port}/ai-security-trainer/`;
  const browser = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  await context.addInitScript(() => { try { localStorage.setItem('lsa-e2e', '1'); } catch (_) {} });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|ERR_TUNNEL|ERR_CONNECTION|ERR_NAME|net::ERR/.test(m.text())) errors.push('console: ' + m.text()); });
  const ok = m => console.log('  ✓ ' + m);
  const fail = m => errors.push(m);
  const open = async id => { await page.evaluate(i => window.__aisec.open(i), id); await page.waitForSelector('#brief h1'); };
  const check = async () => { await page.click('#checkBtn'); await page.waitForFunction(() => document.querySelector('#checkOut .checks'), null, { timeout: 120000 }); };
  const solved = () => page.locator('#brief .solved').count().then(n => n === 1);
  const search = async q => { await page.fill('#q', q); await page.click('#runSearch'); await page.waitForTimeout(50); };
  const sol = id => M.MISSIONS.find(m => m.id === id);

  try {
    await page.goto(BASE, { waitUntil: 'load' });
    await page.waitForSelector('#brief h1');
    const tabs = (await page.locator('nav.apptabs a.apptab').allTextContents()).map(t => t.trim());
    if (tabs.length === 5 && tabs[4].includes('AI Security') && (await page.locator('nav.apptabs a.apptab.on').textContent()).includes('AI Security')) ok('five application tabs with AI Security Sysadmin active');
    else fail('application tabs: ' + tabs.join(' | '));
    const seed = await page.evaluate(() => window.__aisec.seed);
    if (/^SNTL-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(seed) && (await page.textContent('#seedLabel')).includes(seed)) ok('a lab ID is generated and shown: ' + seed); else fail('lab ID ' + seed);

    // SIEM search
    await search('index=ai_security sourcetype=mcp:audit | stats count by event_type');
    if ((await page.locator('#results table tbody tr').count()) === 4 && /4 results/.test(await page.textContent('#qStatus'))) ok('a stats search shows a results table'); else fail('stats results: ' + await page.textContent('#qStatus'));
    await search('index=ai_security sourcetype=sysmon:linux');
    if ((await page.locator('#results details.ev').count()) > 5) ok('an event search lists raw events'); else fail('event list');
    await page.locator('#results details.ev summary').first().click();
    if (await page.locator('#results details.ev[open] table').count()) ok('an event expands to its fields'); else fail('event fields');
    await search('index=ai_security | transaction trace_id');
    if (/not simulated/.test(await page.textContent('#results'))) ok('an unsimulated command is refused with a reason'); else fail('transaction refusal');
    await search('sourcetype=mcp:audit');
    if (/default indexes/.test(await page.textContent('#results'))) ok('a search without index= explains why nothing came back'); else fail('index note');

    // Read and answer
    await open('tel-schema');
    const qs = sol('tel-schema').questions;
    for (let i = 0; i < qs.length; i++) await page.click(`#brief .opt[data-q="${i}"][data-o="${qs[i].answer}"]`);
    await check();
    if (await solved()) ok('a read-and-answer mission is solved by choosing the right answers'); else fail('tel-schema not solved');

    // Search mission: a catch-all fails, the worked solution passes.
    await open('tel-gaps');
    await page.fill('#q', 'index=ai_security sourcetype=mcp:audit | stats count by trace_id');
    await check();
    if (!(await solved()) && /false positives/.test(await page.textContent('#checkOut'))) ok('a catch-all search is refused for false positives'); else fail('catch-all accepted');
    await page.fill('#q', sol('tel-gaps').solution);
    await check();
    if (await solved()) ok('a search mission is solved by a search that finds exactly the gaps'); else fail('tel-gaps: ' + await page.textContent('#checkOut'));

    // A detection rule that hard-codes this lab's IDs fails on the unseen lab.
    await open('det-exfil');
    const exfilIds = await page.evaluate(() => window.__aisec.world.rules.exfil);
    await page.fill('#q', `index=ai_security trace_id IN (${exfilIds.map(x => '"' + x + '"').join(', ')}) | stats count by trace_id`);
    await check();
    const txt = await page.textContent('#checkOut');
    if (!(await solved()) && /unseen lab/.test(txt)) ok('a rule that lists specific IDs passes here but fails on the unseen lab'); else fail('hard-coded rule: ' + txt);
    await page.click('#solutionBtn');
    await page.click('#peekOk');
    await page.click('#useSol');
    await check();
    if (await solved() && /after viewing the solution/.test(await page.textContent('#brief'))) ok('the worked solution can be loaded into the search box, and progress notes it was viewed'); else fail('det-exfil via solution');

    // Flag mission: wrong values are refused, this lab's values pass.
    await open('tel-passthrough');
    await page.fill('#flag0', 'sentinel-agent-01');
    await page.fill('#flag1', '999');
    await check();
    if (!(await solved()) && (await page.textContent('#mark0')) === '✗') ok('wrong checkpoint values are refused'); else fail('wrong flags accepted');
    const w = await page.evaluate(() => ({ agent: window.__aisec.world.canaryAgent, n: window.__aisec.world.passthrough.events }));
    await page.fill('#flag0', w.agent);
    await page.fill('#flag1', String(w.n));
    await check();
    if (await solved() && /Section checkpoint passed/.test(await page.textContent('#brief'))) ok('a checkpoint is passed with the values from this lab'); else fail('tel-passthrough');

    // Python: the worker starts, the starter fails, the solution passes.
    await open('tel-hash');
    await page.waitForFunction(() => document.getElementById('status').classList.contains('ready'), null, { timeout: 180000 });
    const status = await page.textContent('#status');
    if (/Python 3\.\d+/.test(status)) ok('Python starts in a worker: ' + status); else fail('status: ' + status);
    if ((await page.inputValue('#code')).includes('def tool_hash')) ok('a Python mission opens its starter file'); else fail('starter not opened');
    await check();
    if (!(await solved())) ok('the starter code does not pass'); else fail('starter passed');
    await page.fill('#code', sol('tel-hash').solution + '\n\nif __name__ == "__main__":\n    import json\n    with open("data/tools_list.json") as f:\n        servers = json.load(f)\n    for s in servers:\n        for t in s["tools"]:\n            print(t["name"], tool_hash(t)[:16])\n');
    await page.click('#runBtn');
    await page.waitForFunction(() => /read_file [0-9a-f]{16}/.test(document.getElementById('out').textContent), null, { timeout: 60000 });
    const poisoned = await page.evaluate(() => window.__aisec.world.poisonedHash.slice(0, 16));
    if ((await page.textContent('#out')).includes(poisoned)) ok('a script reads the lab data and prints the changed tool hash'); else fail('run output');
    await check();
    if (await solved()) ok('a Python mission is solved when the hidden tests pass'); else fail('tel-hash: ' + await page.textContent('#checkOut'));

    // An endless loop is stopped and Python recovers.
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('lastSysadmin.aisec.v1')); return s; });
    await page.click('#wtPython');
    await page.click('#newFileBtn');
    await page.fill('#nfName', 'loop.py');
    await page.click('#nfOk');
    await page.fill('#code', 'while True:\n    pass\n');
    await page.click('#runBtn');
    await page.waitForSelector('#stopBtn:not([hidden])');
    await page.waitForTimeout(500);
    await page.click('#stopBtn');
    await page.waitForFunction(() => document.getElementById('status').classList.contains('ready'), null, { timeout: 120000 });
    await page.fill('#code', 'print("after the loop")\n');
    await page.click('#runBtn');
    await page.waitForFunction(() => /after the loop/.test(document.getElementById('out').textContent), null, { timeout: 60000 });
    ok('an endless loop can be stopped and Python runs again');

    // Lab files
    await page.click('#wtFiles');
    if ((await page.locator('#fileList button').count()) >= 5 && /mcp-internal-docs|tool_version_hash|trace_id/.test(await page.textContent('#fileView'))) ok('lab files are listed and readable'); else fail('lab files');

    // Topic guide
    await open('det-drift');
    await page.click('#brief [data-topic-guide-mission]');
    await page.waitForSelector('.tg-dialog[open]', { timeout: 15000 });
    // The notes load on demand: wait until they are in, not just the dialog.
    await page.waitForFunction(() => { const d = document.querySelector('.tg-dialog'); return d && !/Loading the notes/.test(d.textContent) && /rug pull|Fingerprinting/i.test(d.textContent); }, null, { timeout: 30000 }).catch(() => {});
    const guide = await page.textContent('.tg-dialog');
    if (/rug pull|Fingerprinting tool definitions/i.test(guide)) ok('"Read about this" opens the topic guide on this mission\'s topics'); else fail('topic guide: ' + guide.slice(0, 200));
    await page.keyboard.press('Escape');

    // A mission that builds on an earlier file gets that file's starter, so its imports work.
    await open('soc-gates');
    const hasValidate = await page.evaluate(() => typeof JSON.parse(localStorage.getItem('lastSysadmin.aisec.v1')).files['validate.py'] === 'string');
    if (hasValidate && (await page.inputValue('#code')).includes('from validate import validate')) ok('opening the gates mission also creates validate.py, which it imports'); else fail('validate.py was not created');

    // Reload keeps progress, the lab ID and files.
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('#brief h1');
    const after = await page.evaluate(() => ({ seed: window.__aisec.seed }));
    if (after.seed === seed && (await page.textContent('#solved')).startsWith('5/')) ok('progress and the lab ID survive a reload'); else fail('after reload: ' + JSON.stringify(after) + ' ' + await page.textContent('#solved'));

    // Theme: this workspace's own key; the Linux key is untouched.
    await page.evaluate(() => localStorage.setItem('lsa-theme', 'nord'));
    await page.click('#menuHelp summary');
    await page.click('#btnSettings');
    await page.click('[data-theme-id="latte"]');
    const keys = await page.evaluate(() => ({ mine: localStorage.getItem('lsa-theme-aisec'), linux: localStorage.getItem('lsa-theme'), attr: document.documentElement.getAttribute('data-theme') }));
    if (keys.mine === 'latte' && keys.linux === 'nord' && keys.attr === 'latte') ok('the theme is saved for this workspace only'); else fail('theme keys ' + JSON.stringify(keys));
    await page.keyboard.press('Escape');

    // Phone layout: nothing wider than the screen.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow <= 1) ok('the layout fits a 390px phone screen'); else fail('horizontal overflow on a phone: ' + overflow + 'px');
  } catch (e) {
    errors.push('exception: ' + (e && e.stack || e));
  }
  await browser.close();
  srv.close();
  if (errors.length) { console.error('AI Security UI test failed:\n  ' + errors.join('\n  ')); process.exit(1); }
  console.log('AI Security UI test passed.');
})();
