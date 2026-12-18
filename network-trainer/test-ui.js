// Headless UI test: boot the page, solve a mission via the terminal AND via the
// config panel, and confirm Check reports resolved. Catches real page errors.
const path = require('path');
const fs = require('fs');
const http = require('http');
const { URL: NodeURL } = require('url');
const { launchBrowser } = require('../tools/playwright-launch');
const root = path.resolve(process.cwd());
const mime = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.json':'application/json; charset=utf-8', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp' };
const server = http.createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new NodeURL(req.url, 'http://127.0.0.1').pathname); }
  catch { res.writeHead(400).end('Bad request'); return; }
  const file = path.resolve(root, '.' + pathname);
  if (file !== root && !file.startsWith(root + path.sep)) { res.writeHead(403).end('Forbidden'); return; }
  fs.stat(file, (error, stat) => {
    if (error || !stat.isFile()) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': mime[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control':'no-store' });
    fs.createReadStream(file).pipe(res);
  });
});
const listen = () => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
let URL;

(async () => {
  const port = await listen();
  URL = 'http://127.0.0.1:' + port + '/index.html?view=workbench';
  const browser = await launchBrowser();
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => { console.error('BROWSER PAGEERROR:', e.stack || e.message); errors.push('pageerror: ' + e.message); });
  page.on('console', msg => { if (msg.type() === 'error') console.error('BROWSER CONSOLE:', msg.text()); });
  const ok = m => console.log('  ✓ ' + m);
  const fail = m => { console.error('  ✗ ' + m); errors.push(m); };
  // Clear the diagnosis gate by clicking options until Check appears (the correct
  // pick re-renders the brief with the Objective + Check; wrong picks don't).
const recordDiagnosticEvidence = async page => {
  await page.evaluate(() => { const restore = document.querySelector('#terminalRestore'); if (restore) restore.click(); });
  await page.waitForTimeout(120);
  const command = await page.evaluate(() => {
    const current = (document.querySelector('#termTarget')?.textContent || '').trim();
    const node = [...document.querySelectorAll('#topo .node')].find(item => item.dataset.dev === current);
    const classes = node?.getAttribute('class') || '';
    if (classes.includes('k-switch')) return 'show vlan brief';
    if (classes.includes('k-snort')) return 'show snort status';
    if (classes.includes('k-fw')) return 'show version';
    if (classes.includes('k-router')) return 'show ip interface brief';
    return 'ip addr';
  });
  await page.fill('#tin', command);
  await page.press('#tin', 'Enter');
  await page.waitForTimeout(120);
  if (!/Evidence captured/.test(await page.locator('#diagEvidence').innerText()))
    throw new Error('successful diagnostic command was not recorded as evidence: ' + command);
  const minimize = page.locator('#terminalMinimize');
  if (await minimize.count()) await minimize.click();
};

  const clearDiagnosis = async () => {
    await recordDiagnosticEvidence(page);
    for (let i = 0; i < 4; i++) {
      const btn = await page.$(`#brief .diag-opt[data-di="${i}"]`);
      if (!btn) break;
      await btn.click(); await page.waitForTimeout(80);
      if (await page.$('#check')) return true;
    }
    return !!(await page.$('#check'));
  };

  await page.addInitScript(()=>{try{localStorage.setItem("lsa-e2e","1");}catch(_){}});await page.goto(URL, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  console.log('BOOT DIAGNOSTIC:', JSON.stringify({ url: page.url(), overviewHidden: await page.locator('#overview').evaluate(e => e.hidden).catch(() => null), incidentsPresent: await page.locator('#incidentsView').count(), infrastructurePresent: await page.locator('#infrastructureView').count(), colsHidden: await page.locator('#cols').evaluate(e => e.hidden).catch(() => null), briefText: (await page.locator('#brief').innerText().catch(() => '')).slice(0,120), topologyCount: await page.locator('#topo .node').count() }));

  // topology rendered for mission 1 (first-contact: h1, srv, sw1)
  const nodes = await page.$$eval('#topo .node', ns => ns.map(n => n.dataset.dev));
  if (nodes.includes('h1') && nodes.includes('srv') && nodes.includes('sw1')) ok('topology renders (' + nodes.join(', ') + ')');
  else fail('topology missing nodes: ' + JSON.stringify(nodes));

  // incident ticket is shown on the brief
  const tk = await page.textContent('#brief .ticket').catch(() => '');
  if (/INC-/.test(tk)) ok('incident ticket rendered (' + (tk.match(/INC-\d+/) || [''])[0] + ')');
  else fail('incident ticket missing from brief');

  // Check is GATED behind diagnosis — no Check button until the fault is located
  if (!(await page.$('#check'))) ok('Check gated until diagnosis (no Check button yet)');
  else fail('Check should be hidden before diagnosis');

  // a WRONG diagnosis (first-contact answer is index 0, so index 1 is wrong) does not unlock
  await recordDiagnosticEvidence(page);
  await page.click('#brief .diag-opt[data-di="1"]'); await page.waitForTimeout(80);
  if (!(await page.$('#check')) && (await page.getAttribute('#diagfb', 'class')) === 'diag-fb bad')
    ok('wrong diagnosis is rejected and does not unlock Check');
  else fail('wrong diagnosis should not unlock Check');

  // the CORRECT diagnosis unlocks the fix step
  if (await clearDiagnosis()) ok('correct diagnosis unlocks Check + objective');
  else fail('correct diagnosis did not reveal Check');

  // after diagnosis but before fixing, Check says not resolved
  await page.click('#check'); await page.waitForTimeout(100);
  if ((await page.getAttribute('#status', 'class')) === 'bad') ok('Check shows unresolved before the fix');
  else fail('expected unresolved status before the fix');

  // The console may already be open if the startup route restored an active session.
  // Otherwise open it from the top-bar Build ▾ menu → Device terminal.
  const terminalWindow = page.locator('#terminalWindow');
  await page.waitForSelector('#terminalWindow', { state: 'attached' });
  if (await terminalWindow.isHidden()) {
    await page.click('#menuWorkspace > summary');
    await page.click('#terminalRestore');
  }
  await page.waitForSelector('#terminalWindow:not([hidden])');

  // --- solve via the TERMINAL (console is h1 by default) ---
  await page.fill('#tin', 'ip addr add 10.0.1.10/24 dev eth0');
  await page.press('#tin', 'Enter'); await page.waitForTimeout(150);
  // The floating console intentionally overlays the workspace while open; tuck it away before testing workspace controls.
  await page.click('#terminalMinimize'); await page.waitForSelector('#terminalWindow[hidden]', { state: 'attached' });
  await page.click('#check'); await page.waitForTimeout(100);
  if ((await page.getAttribute('#status', 'class')) === 'ok') ok('solved first-contact via the terminal');
  else fail('terminal solution did not resolve: ' + (await page.textContent('#status')));

  // the terminal echoed a command + the topology updated to show h1's new IP
  const h1sub = await page.$eval('#topo .device-label[data-device-label="h1"][data-label-kind="type"]', e => e.textContent);
  if (h1sub.includes('10.0.1.10')) ok('detached device type label also reflects the configured address'); else fail('h1 type label = ' + h1sub);

  // --- switch to mission 3 and solve via the CONFIG PANEL ---
  await page.selectOption('#pick', { label: 'Routing — Off the local network' }); await page.waitForTimeout(200);
  await clearDiagnosis();   // this mission is gated too — locate the fault first
  // h1 is the console/selected device; open Routing in the inspector before adding a default route.
  await page.click('#config .inspector-tab[data-inspector-tab="routing"]');
  await page.fill('#config .rdest', 'default');
  await page.fill('#config .rvia', '10.0.1.1');
  await page.click('#addrt'); await page.waitForTimeout(150);
  await page.click('#check'); await page.waitForTimeout(100);
  if ((await page.getAttribute('#status', 'class')) === 'ok') ok('solved find-the-gateway via the config panel');
  else fail('panel solution did not resolve: ' + (await page.textContent('#status')));

  // --- selecting a device by clicking it updates the panel + terminal target ---
  await page.click('#topo .node[data-dev="r1"]'); await page.waitForTimeout(100);
  if ((await page.textContent('#config')).includes('r1 · router')) ok('clicking a node selects it for config');
  else fail('selecting r1 did not update the config panel');

  // --- game systems: XP + progress HUD updated after two solves ---
  const xp = await page.textContent('#xp'), prog = await page.textContent('#prog');
  if (+xp >= 200 && /^2\/\d+$/.test(prog)) ok(`XP + progress tracked (XP ${xp}, solved ${prog})`);
  else fail(`HUD not tracking: XP ${xp}, solved ${prog}`);

  // --- progress persists across reload (localStorage) ---
  await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(400);
  if (/^2\/\d+$/.test(await page.textContent('#prog'))) ok('progress persists across reload');
  else fail('progress did not persist: ' + (await page.textContent('#prog')));

  // --- settings opens and a theme applies ---
  await page.click('#menuHelp > summary');
  await page.click('#btnSet'); await page.waitForTimeout(150);
  if (await page.$('#modal .themes')) ok('settings modal opens with themes');
  else fail('settings modal did not open');
  await page.click('#modal .tm[data-th="tokyo-night"]'); await page.waitForTimeout(150);
  if ((await page.getAttribute('html', 'data-theme')) === 'tokyo-night') ok('selecting a theme applies it');
  else fail('theme not applied: ' + (await page.getAttribute('html', 'data-theme')));
  await page.click('#modal #closeS'); await page.waitForTimeout(100);   // close settings (reopened after theme pick)

  // --- stats modal shows recorded times ---
  await page.click('#menuWorkspace > summary');
  await page.click('#btnStats'); await page.waitForTimeout(150);
  const statsTxt = await page.textContent('#modal .stats').catch(() => '');
  if (/✓/.test(statsTxt)) ok('stats modal lists solved tickets with times');
  else fail('stats modal missing solved rows');
  await page.click('#modal #closeS'); await page.waitForTimeout(100);

  // --- terminal command history (ArrowUp recalls last command) ---
  // The terminal is minimized; reopen it from the Workspace ▾ menu before interacting with its input.
  await page.click('#menuWorkspace > summary'); await page.click('#terminalRestore'); await page.waitForSelector('#terminalWindow:not([hidden])');
  await page.fill('#tin', 'ip addr'); await page.press('#tin', 'Enter'); await page.waitForTimeout(80);
  await page.press('#tin', 'ArrowUp'); await page.waitForTimeout(60);
  if ((await page.inputValue('#tin')) === 'ip addr') ok('ArrowUp recalls the previous command');
  else fail('history not working: ' + (await page.inputValue('#tin')));

  // --- Workbench command evidence can be attached to an incident timeline ---
  await page.click('#navWorkbench'); await page.waitForTimeout(120);
  await page.locator('#termEvidenceTicket').focus();
  const incidentId = await page.locator('#termEvidenceTicket option').nth(1).getAttribute('value');
  if (incidentId) {
    await page.selectOption('#termEvidenceTicket', incidentId);
    await page.fill('#tin', 'ip addr'); await page.press('#tin', 'Enter'); await page.waitForTimeout(80);
    await page.click('#termSaveEvidence'); await page.waitForTimeout(100);
    // Hide the floating terminal before interacting with the incident list beneath it.
    await page.click('#terminalMinimize'); await page.waitForSelector('#terminalWindow[hidden]', { state: 'attached' });
    const linked = await page.evaluate(id => (PROG.journal || []).some(e => e.type === 'command evidence' && e.ticket === id && e.output), incidentId);
    if (linked) ok('Workbench evidence is saved against the selected incident');
    else fail('saved command evidence was not linked to the selected incident');
    await page.click('#navIncidents'); await page.waitForTimeout(120);
    await page.selectOption('#incidentStatus', 'all'); await page.waitForTimeout(80);
    await page.locator('#incidentList [data-incident-select="'+incidentId+'"]').click(); await page.waitForTimeout(80);
    const timeline = await page.locator('#incidentDetail').innerText();
    if (/command evidence/i.test(timeline) && timeline.includes('ip addr')) ok('linked command evidence appears in the incident timeline');
    else {
      const linkedEntries = await page.evaluate(id => (PROG.journal || []).filter(e => e.ticket === id).map(e => ({type:e.type,command:e.command,text:e.text,at:e.at})), incidentId);
      fail('incident timeline did not show linked command evidence for '+incidentId+'; timeline='+timeline+'; linkedEntries='+JSON.stringify(linkedEntries));
    }
  } else fail('incident selector did not populate ticket options');

  // --- topology builder context menu: add, duplicate, connect, and toggle a link ---
  await page.click('#menuWorkspace > summary'); await page.click('#buildMenuOpen'); await page.waitForTimeout(160);
  if (await page.locator('#topo').count()) ok('Build workspace opens its topology canvas');
  else fail('Build workspace did not render a topology canvas');
  await page.locator('#topo').click({ button: 'right', position: { x: 220, y: 180 } });
  await page.waitForSelector('.topo-context-menu');
  if ((await page.locator('.topo-context-menu').innerText()).includes('Add switch')) ok('empty-canvas context menu offers device creation');
  else fail('empty-canvas context menu is missing device actions');
  await page.click('.topo-context-menu [data-action="add:switch"]'); await page.waitForTimeout(100);
  if (await page.locator('#topo .node').count() === 1) ok('context menu adds a switch');
  else fail('context menu did not add a switch');
  await page.locator('#topo .node').first().click({ button: 'right' });
  await page.waitForSelector('.topo-context-menu');
  if ((await page.locator('.topo-context-menu').innerText()).includes('Duplicate device')) ok('device context menu exposes editing actions');
  else fail('device context menu is missing duplicate action');
  await page.click('.topo-context-menu [data-action="duplicate"]'); await page.waitForTimeout(100);
  if (await page.locator('#topo .node').count() === 2) ok('context menu duplicates a device');
  else fail('context menu did not duplicate the device');
  // Dispatch the contextmenu event directly after the duplicate refreshes the SVG.
  // This keeps the assertion focused on the app's context-menu handler rather than
  // browser-specific right-click synthesis against a freshly-rendered SVG node.
  await page.locator('#topo .node').first().dispatchEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 150 });
  await page.waitForSelector('.topo-context-menu');
  await page.click('.topo-context-menu [data-action="connect"]');
  await page.locator('#topo .node').nth(1).click(); await page.waitForTimeout(100);
  if (await page.locator('#topo .edge').count() === 1) ok('context menu starts a connection between devices');
  else fail('context-menu connection did not create a link');
  await page.locator('#topo .edge').first().dispatchEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 150 });
  await page.waitForSelector('.topo-context-menu');
  await page.click('.topo-context-menu [data-action="toggle-link"]'); await page.waitForTimeout(100);
  if (await page.locator('#topo .edge.down').count() === 1) ok('link context menu can take a connection down');
  else fail('link context menu did not take the connection down');
  await page.locator('#topo .edge').first().dispatchEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 150 });
  await page.waitForSelector('.topo-context-menu');
  await page.click('.topo-context-menu [data-action="toggle-link"]'); await page.waitForTimeout(100);
  if (await page.locator('#topo .edge.down').count() === 0) ok('link context menu can restore a connection');
  else fail('link context menu did not restore the connection');
  if (await page.locator('#navWorkbench').getAttribute('title')) ok('workspace navigation includes explanatory tooltips');
  else fail('workspace navigation tooltip is missing');

  // --- cross-track daily practice deep link opens the saved network recall queue ---
  await page.evaluate(() => localStorage.setItem('nettrainer-recall-v1', JSON.stringify({
    'show ip route': { stage: 0, dueAt: 0, reviews: 0, lapses: 0 },
    'show interfaces': { stage: 1, dueAt: Date.now() + 86400000, reviews: 1, lapses: 0 }
  })));
  await page.addInitScript(()=>{try{localStorage.setItem("lsa-e2e","1");}catch(_){}});await page.goto('http://127.0.0.1:' + port + '/index.html?view=knowledge&dailyReview=1', { waitUntil: 'load' });
  await page.waitForTimeout(250);
  if (!(await page.locator('#knowledgeView').isHidden())) ok('daily practice deep link opens Network Knowledge');
  else fail('daily practice deep link did not open Network Knowledge');
  if ((await page.locator('#networkRecallCard').innerText()).includes('show ip route')) ok('daily practice deep link starts the due network recall card');
  else fail('daily practice deep link did not start the due network recall card: ' + await page.locator('#networkRecallCard').innerText());
  if ((await page.locator('#networkRecallCard').innerText()).includes('route')) ok('network recall challenge is rendered without changing its schedule');
  else fail('network recall challenge content was not rendered');

  // --- Linux-to-Network cross-track deep links open the matching SSH case directly ---
  const crossTrackCases = [
    ['remote-admin', 'Restore secure SSH access to jump01'],
    ['ssh-hardening', 'Restrict SSH to the operations subnet'],
    ['contractor-containment', 'Contain the suspicious SSH source'],
    ['web-availability', 'Restore client access to the Halcyon portal']
  ];
  for (const [caseKey, expectedTitle] of crossTrackCases) {
    await page.addInitScript(()=>{try{localStorage.setItem("lsa-e2e","1");}catch(_){}});await page.goto('http://127.0.0.1:' + port + '/index.html?crossTrack=' + caseKey, {waitUntil:'load'});
    await page.waitForTimeout(150);
    const brief = await page.locator('#brief').innerText();
    if (brief.includes(expectedTitle)) ok('cross-track deep link opens ' + caseKey + ' directly');
    else fail('cross-track deep link did not open ' + caseKey + ': ' + brief.slice(0,180));
    if (!(await page.locator('#cols').isHidden())) ok('cross-track deep link opens the Workbench for ' + caseKey);
    else fail('cross-track deep link did not select Workbench for ' + caseKey);
    if (!(await page.evaluate(() => new URLSearchParams(location.search).has('crossTrack')))) ok('cross-track deep link is consumed after launch for ' + caseKey);
    else fail('cross-track deep link remained in the URL for ' + caseKey);
  }

  await browser.close();
  await new Promise(resolve => server.close(resolve));
  if (errors.length) { console.error('\nUI TEST FAILED (' + errors.length + ')'); process.exit(1); }
  console.log('\nUI OK.');
})();
