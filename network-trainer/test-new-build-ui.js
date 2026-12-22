// Headless UI test for starting a fresh build: the New build button in the
// authoring panel and in the top-bar Build menu, its confirmation dialog
// (cancel, start, export first), and that the cleared draft survives a reload.
const { testPageUrl } = require('../tools/test-static-server');
const path = require('path');
const { launchBrowser } = require('../tools/playwright-launch');
const URL = testPageUrl('index.html?view=workbench');

(async () => {
  const browser = await launchBrowser();
  const page = await browser.newPage({ acceptDownloads: true });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  const ok = m => console.log('  ✓ ' + m);
  const fail = m => { console.error('  ✗ ' + m); errors.push(m); };
  const nodes = () => page.locator('#topo .node').count();
  const addDev = async kind => { await page.click(`#config .pal[data-add="${kind}"]`); await page.waitForTimeout(70); };

  await page.addInitScript(()=>{try{localStorage.setItem("lsa-e2e","1");}catch(_){}});await page.goto(await URL, { waitUntil: 'load' });
  await page.waitForTimeout(300);
  await page.click('#menuWorkspace > summary'); await page.click('#buildMenuOpen'); await page.waitForSelector('#aTitle');

  // An empty workspace starts over without asking.
  await page.click('#newBuild'); await page.waitForTimeout(80);
  if (!(await page.locator('#modal').count()) && await page.locator('#status').innerText() === 'Started a new build.') ok('an empty workspace starts a new build without a confirmation');
  else fail('empty workspace should not ask before starting a new build');

  // Something to lose.
  await addDev('host'); await addDev('host');
  await page.fill('#aTitle', 'Branch office lab');
  await page.fill('#aObj', 'Connect the branch.');
  if (await nodes() === 2) ok('two devices placed'); else fail('expected two devices, got ' + await nodes());

  // Cancel keeps everything.
  await page.click('#newBuild');
  await page.waitForSelector('#modal .sheet');
  const text = await page.locator('#modal .sheet').innerText();
  if (text.includes('Start a new build?') && text.includes('2 devices') && text.includes('export')) ok('the dialog says what will be cleared and suggests exporting');
  else fail('dialog text: ' + text);
  if (await page.locator('#modal .sheet[role="dialog"][aria-modal="true"]').count() === 1) ok('the dialog is an accessible modal');
  else fail('dialog is missing role="dialog" / aria-modal');
  if (await page.evaluate(() => document.activeElement && document.activeElement.id) === 'newBuildCancel') ok('focus starts on Cancel');
  else fail('focus did not start on Cancel');
  await page.click('#newBuildCancel');
  if (!(await page.locator('#modal').count()) && await nodes() === 2 && await page.inputValue('#aTitle') === 'Branch office lab') ok('Cancel keeps the design');
  else fail('Cancel changed the design');

  // Escape also cancels.
  await page.click('#newBuild'); await page.waitForSelector('#modal .sheet');
  await page.keyboard.press('Escape'); await page.waitForTimeout(60);
  if (!(await page.locator('#modal').count()) && await nodes() === 2) ok('Escape closes the dialog without clearing');
  else fail('Escape did not cancel');

  // Export first: an incomplete design cannot be exported, and nothing is cleared.
  await page.click('#newBuild'); await page.waitForSelector('#modal .sheet');
  await page.click('#newBuildExport'); await page.waitForTimeout(80);
  const st = await page.locator('#newBuildStatus').innerText();
  if (st.includes('cannot be exported yet') && await nodes() === 2) ok('Export first reports why an incomplete design cannot be exported, and keeps it');
  else fail('export-first on an incomplete design: ' + st);

  // Start new build clears the canvas and the brief.
  await page.click('#newBuildGo'); await page.waitForTimeout(120);
  if (await nodes() === 0 && await page.locator('.canvas-empty').count() === 1) ok('Start new build empties the canvas');
  else fail('canvas not cleared: ' + await nodes() + ' devices');
  if (await page.inputValue('#aTitle') === 'My scenario' && await page.inputValue('#aObj') === '') ok('the title and brief are reset');
  else fail('title or brief not reset');
  if (await page.locator('#topoUndo').isDisabled()) ok('undo history starts fresh, so the old design cannot be undone back in by accident');
  else fail('undo still enabled after a new build');

  // The cleared draft is what comes back after a reload.
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('#aTitle');
  if (await nodes() === 0 && await page.inputValue('#aTitle') === 'My scenario') ok('a reload restores the new, empty build (the old draft was replaced)');
  else fail('reload brought back the old design');

  // New build from the top-bar Build menu, starting from another workspace.
  await addDev('router');
  await page.click('#navOverview'); await page.waitForTimeout(80);
  await page.click('#menuWorkspace > summary');
  await page.waitForSelector('#menuWorkspace[open] .top-menu-list');
  if (await page.locator('#buildMenuNew').isVisible()) ok('the Workspace menu offers New build');
  else fail('New build missing from the Workspace menu');
  await page.click('#buildMenuNew');
  await page.waitForSelector('#modal .sheet');
  if (await page.locator('#cols').isVisible() && (await page.locator('#modal .sheet').innerText()).includes('1 device')) ok('the menu opens the build workspace and asks before clearing');
  else fail('menu New build did not open the workspace with the confirmation');
  await page.click('#newBuildGo'); await page.waitForTimeout(100);
  if (await nodes() === 0) ok('and starts a new build'); else fail('menu New build did not clear the canvas');

  // Export, then start new: a complete design downloads first, then the canvas clears.
  await addDev('host'); await addDev('host');
  await page.selectOption('#chkType', 'reachable'); await page.waitForTimeout(60);
  await page.fill('#chkArgs .chkarg[data-arg="a"]', 'h1');
  await page.fill('#chkArgs .chkarg[data-arg="b"]', 'h2');
  await page.click('#addChk'); await page.waitForTimeout(80);
  await page.fill('#aTitle', 'Keep me');
  await page.click('#newBuild'); await page.waitForSelector('#modal .sheet');
  if ((await page.locator('#modal .sheet').innerText()).includes('1 objective')) ok('the dialog counts the objectives too'); else fail('objective count missing from the dialog');
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 3000 }).catch(() => null), page.click('#newBuildExport')]);
  await page.waitForTimeout(120);
  if (download && download.suggestedFilename() === 'authored-keep-me.json') ok('Export, then start new downloads the design (' + download.suggestedFilename() + ')');
  else fail('no export download: ' + (download && download.suggestedFilename()));
  if (await nodes() === 0 && await page.inputValue('#aTitle') === 'My scenario') ok('and then starts the new build');
  else fail('export-first did not clear the canvas afterwards');

  await browser.close();
  if (errors.length) { console.error('\n' + errors.length + ' problem(s)'); process.exit(1); }
  console.log('\nNew build UI test passed.');
})().catch(e => { console.error(e); process.exit(1); });
