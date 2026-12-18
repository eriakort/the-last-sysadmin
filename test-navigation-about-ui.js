// Browser regression coverage for compact Linux navigation, tooltips and About.
const path = require('path');
const fs = require('fs');
const { launchBrowser } = require('./tools/playwright-launch');
const URL = 'file://' + path.join(process.cwd(), 'index.html');
const VERSION = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8')).version;
const BUILD = fs.readFileSync(path.join(process.cwd(), 'src/version.txt'), 'utf8').trim();

(async () => {
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  // Navigation coverage needs the app workspace; opt in through the explicit test flag.
  await page.addInitScript(() => localStorage.setItem('lsa-e2e', '1'));
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const ok = message => console.log('  ✓ ' + message);
  const fail = message => errors.push(message);

  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForTimeout(350);

  for (const id of ['menuProgress', 'menuHelp']) {
    if (await page.locator('#' + id).count() === 1) ok(id + ' groups its related toolbar actions');
    else fail(id + ' dropdown is missing');
  }
  if (await page.locator('.stats > .top-menu').count() === 2 && await page.locator('#btnSignOutHeader').count() === 1)
    ok('Linux taskbar is consolidated into 2 dropdown menus plus Sign out');
  else fail('Linux taskbar top-level controls were not grouped as expected');
  await page.locator('#menuProgress summary').click();
  if (await page.locator('#btnBashWorkshop').isVisible() && await page.locator('#btnOpsRecoveryLab').isVisible() && await page.locator('#btnNew').isVisible())
    ok('Practice & tools dropdown exposes practical labs and New game');
  else fail('Practice & tools dropdown did not expose its actions');

  await page.locator('#menuHelp summary').click();
  await page.locator('#btnAbout').click();
  const about = await page.locator('body').innerText();
  if (/About The Last Sysadmin/.test(about) && about.includes('Version ' + VERSION + ' · build ' + BUILD))
    ok('About displays the application purpose and the generated current version');
  else fail('About purpose or version is missing: ' + about.slice(-1200));
  if (/browser-based learning platform/.test(about) && /isolated browser simulation/.test(about))
    ok('About explains the learning purpose and simulation safety boundary');
  else fail('About does not clearly explain the app purpose and simulation boundary');
  await page.locator('#aboutDone').click();

  const primaryTabs = page.locator('nav.apptabs a[title]');
  const primaryLabels = (await primaryTabs.allTextContents()).map(text => text.trim());
  if (await primaryTabs.count() === 5 &&
      primaryLabels.some(label => label.includes('Automation Sysadmin')) &&
      primaryLabels.some(label => label.includes('Linux Sysadmin')) &&
      primaryLabels.some(label => label.includes('Network Sysadmin')) &&
      primaryLabels.some(label => label.includes('SQL Sysadmin')) &&
      primaryLabels.some(label => label.includes('AI Security Sysadmin')) &&
      await page.locator('#btnNew').getAttribute('title'))
    ok('five primary application tabs and destructive action provide tooltips');
  else fail('primary navigation should expose only Linux, Network, SQL, Automation and AI Security Sysadmin with tooltips');

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(100);
  const layout = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    header: document.querySelector('.top')?.getBoundingClientRect().width,
    stats: document.querySelector('.stats')?.getBoundingClientRect().width,
    offenders: [...document.querySelectorAll('body *')].map(el => {
      const r = el.getBoundingClientRect();
      return {tag:el.tagName,id:el.id,cls:typeof el.className==='string'?el.className:'',left:Math.round(r.left*10)/10,right:Math.round(r.right*10)/10,width:Math.round(r.width*10)/10,scrollWidth:el.scrollWidth};
    }).filter(x => x.right > window.innerWidth + 1 || x.left < -1 || x.scrollWidth > x.width + 1).sort((a,b)=>b.right-a.right).slice(0,20)
  }));
  if (layout.document <= layout.viewport && layout.header <= layout.viewport && layout.stats <= layout.viewport)
    ok('compact toolbar fits a 390px viewport without horizontal overflow');
  else fail('mobile toolbar overflows: ' + JSON.stringify(layout));

  await page.locator('#menuProgress summary').click();
  const menuBox = await page.locator('#menuProgress .top-menu-list').boundingBox();
  if (menuBox && menuBox.x >= 0 && menuBox.x + menuBox.width <= 390)
    ok('dropdown menu remains inside the mobile viewport');
  else fail('mobile dropdown is clipped or outside the viewport: ' + JSON.stringify(menuBox));

  await browser.close();
  if (errors.length) {
    console.error('\nNAVIGATION / ABOUT UI TEST FAILED (' + errors.length + ')');
    errors.forEach(error => console.error('  ✗ ' + error));
    process.exit(1);
  }
  console.log('\nNAVIGATION / ABOUT UI OK.');
})().catch(error => { console.error(error); process.exit(1); });
