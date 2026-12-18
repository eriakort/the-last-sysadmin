// Network workstation shell regression: persistent navigation, legacy workflow
// entry points, and the narrow-screen navigation layout must remain usable.
const path = require('path');
const { launchBrowser } = require('../tools/playwright-launch');
const URL = 'file://' + path.join(process.cwd(), 'index.html');

(async () => {
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const ok = message => console.log('  ✓ ' + message);
  const fail = message => { console.error('  ✗ ' + message); errors.push(message); };

  await page.addInitScript(()=>{try{localStorage.setItem("lsa-e2e","1");}catch(_){}});await page.goto(URL, { waitUntil: 'load' });
  await page.waitForTimeout(200);

  const rail = page.locator('#navRail');
  if (await rail.isVisible()) ok('persistent workspace navigation renders');
  else fail('workspace navigation is missing');

  const navLabels = await rail.locator('.nav-item').allTextContents();
  for (const label of ['Overview', 'Incidents', 'Workbench', 'Infrastructure', 'Knowledge', 'Journal']) {
    if (navLabels.some(text => text.includes(label))) ok(label + ' destination is represented');
    else fail(label + ' destination is missing');
  }

  if (await page.locator('#navOverview').getAttribute('aria-current') === 'page')
    ok('Overview is identified as the active destination');
  else fail('Overview active state is missing');

  if (await page.locator('#navIncidents').isEnabled() && await page.locator('#navJournal').isEnabled())
    ok('implemented Incidents and Journal destinations are enabled');
  else fail('implemented navigation actions are disabled');

  await page.locator('#navIncidents').click();
  if (await page.locator('#incidentsView').isVisible() && await page.locator('#incidentList .incident-row').count() > 0)
    ok('Incidents navigation opens the dedicated incident workspace');
  else fail('Incidents navigation did not open the incident workspace');
  await page.locator('#navOverview').click();

  await page.locator('#navJournal').click();
  if (await page.locator('#journalView').isVisible() && await page.locator('#journalView .journal-page-list').count() > 0) ok('Journal navigation opens the first-class Engineering Journal workspace');
  else fail('Journal navigation did not open the Engineering Journal workspace');

  await page.locator('#navWorkbench').click();
  if (await page.locator('#cols').isVisible() && await page.locator('#overview').isHidden())
    ok('Workbench navigation opens the operational workspace');
  else fail('Workbench navigation did not switch views');
  await page.locator('#navOverview').click();
  if (await page.locator('#overview').isVisible()) ok('Overview navigation returns to the landing view');
  else fail('Overview navigation did not return to the landing view');

  await page.setViewportSize({ width: 390, height: 844 });
  const appTabs = page.locator('nav.apptabs');
  const environmentTabs = appTabs.locator('a.apptab');
  const environmentLabels = (await environmentTabs.allTextContents()).map(text => text.trim());
  const trackSelect = page.locator('#networkTrackSelect');
  const trackOptions = await trackSelect.locator('option').allTextContents();
  if (await appTabs.isVisible() && await environmentTabs.count() === 5 &&
      await environmentTabs.nth(0).isVisible() && await environmentTabs.nth(1).isVisible() && await environmentTabs.nth(2).isVisible() && await environmentTabs.nth(3).isVisible() && await environmentTabs.nth(4).isVisible() &&
      environmentLabels.some(label => label.includes('AI Security Sysadmin')) &&
      environmentLabels.some(label => label.includes('Automation Sysadmin')) &&
      environmentLabels.some(label => label.includes('Linux Sysadmin')) &&
      environmentLabels.some(label => label.includes('Network Sysadmin')) &&
      environmentLabels.some(label => label.includes('SQL Sysadmin')) &&
      await trackSelect.isVisible() &&
      trackOptions.some(label => label.includes('CCNA 200-301')))
    ok('application switcher and in-workspace learning tracks remain reachable on mobile');
  else fail('application switcher or in-workspace track selector is unavailable on mobile: tabs=' + environmentLabels.join(' | ') + ', tracks=' + trackOptions.join(' | '));
  const railBox = await rail.boundingBox();
  const mainBox = await page.locator('#mainArea').boundingBox();
  if (railBox && mainBox && Math.abs(railBox.width - 390) < 3 && mainBox.width >= 380)
    ok('navigation and workbench reflow for a mobile viewport');
  else fail('mobile shell layout is incorrect: rail=' + JSON.stringify(railBox) + ', main=' + JSON.stringify(mainBox));

  const rootPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await rootPage.addInitScript(()=>{try{localStorage.setItem("lsa-e2e","1");}catch(_){}});await rootPage.goto('file://' + path.join(process.cwd(), '..', 'index.html'), { waitUntil: 'load' });
  const rootTabs = rootPage.locator('nav.apptabs a.apptab');
  const rootLabels = (await rootTabs.allTextContents()).map(text => text.trim());
  if (await rootTabs.count() === 5 &&
      rootLabels.some(label => label.includes('AI Security Sysadmin')) &&
      rootLabels.some(label => label.includes('Automation Sysadmin')) &&
      rootLabels.some(label => label.includes('Linux Sysadmin')) &&
      rootLabels.some(label => label.includes('Network Sysadmin')) &&
      rootLabels.some(label => label.includes('SQL Sysadmin')) &&
      !rootLabels.some(label => label.includes('CCNA')))
    ok('top-level application navigation contains only Linux, Network, SQL, Automation and AI Security Sysadmin');
  else fail('top-level application navigation should contain only Linux, Network, SQL, Automation and AI Security Sysadmin: ' + rootLabels.join(' | '));
  await rootPage.close();

  const ccnaPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  ccnaPage.on('pageerror', e => errors.push('CCNA: ' + e.message));
  await ccnaPage.addInitScript(()=>{try{localStorage.setItem("lsa-e2e","1");}catch(_){}});await ccnaPage.goto(URL + '?track=ccna', { waitUntil: 'load' });
  await ccnaPage.waitForTimeout(200);
  if (await ccnaPage.locator('#overview .ccna-hero').isVisible() &&
      (await ccnaPage.locator('#overview').innerText()).includes('CCNA Learning Centre'))
    ok('CCNA opens its dedicated learning-centre dashboard');
  else fail('CCNA did not render its dedicated learning-centre dashboard');
  if (await ccnaPage.locator('#navCcnaDomains').isVisible() &&
      await ccnaPage.locator('#navCcnaLabs').isVisible() &&
      await ccnaPage.locator('#navIncidents').isHidden())
    ok('CCNA has its own learning navigation instead of the Network Ops incident menu');
  else fail('CCNA-specific navigation is incomplete or generic operations navigation is visible');
  await ccnaPage.locator('#navCcnaDomains').click();
  if (await ccnaPage.locator('#ccnaDomainsView').isVisible() &&
      (await ccnaPage.locator('#ccnaDomainsView').innerText()).includes('Network Fundamentals'))
    ok('CCNA exam-domain view groups the track curriculum');
  else fail('CCNA exam-domain view did not render its curriculum');
  await ccnaPage.locator('#navCcnaLabs').click();
  if (await ccnaPage.locator('#ccnaLabsView').isVisible() &&
      await ccnaPage.locator('#ccnaLabsView [data-ccna-mission]').count() > 0)
    ok('CCNA practice-lab catalogue opens and exposes hands-on exercises');
  else fail('CCNA practice-lab catalogue is empty or unavailable');
  // Regression for viewport clipping: every first-class page must be a scroll
  // container, not rely on the overflow-hidden #mainArea to scroll its content.
  const viewIds = ['overview','incidentsView','infrastructureView','protocolsView','designView','automationView','knowledgeView','journalView','changeView','ccnaDomainsView','ccnaLabsView'];
  const scrollStyles = await ccnaPage.evaluate(ids => ids.map(id => {
    const el = document.getElementById(id);
    const style = el && getComputedStyle(el);
    return { id, exists: !!el, overflowY: style?.overflowY, minHeight: style?.minHeight };
  }), viewIds);
  const missingScroll = scrollStyles.filter(x => !x.exists || !['auto','scroll'].includes(x.overflowY));
  if (missingScroll.length) fail('workspace views must own vertical scrolling: ' + JSON.stringify(missingScroll));
  else ok('all 11 workspace views have their own vertical scroll behavior');

  await ccnaPage.setViewportSize({ width: 1280, height: 700 });
  for (const [viewId, navId] of [['ccnaDomainsView','navCcnaDomains'],['ccnaLabsView','navCcnaLabs']]) {
    await ccnaPage.locator('#' + navId).click();
    await ccnaPage.waitForTimeout(150);
    const scroll = await ccnaPage.locator('#' + viewId).evaluate(el => {
      const before = el.scrollTop;
      const canScroll = el.scrollHeight > el.clientHeight + 2;
      el.scrollTop = el.scrollHeight;
      return { canScroll, moved: el.scrollTop > before, clientHeight: el.clientHeight, scrollHeight: el.scrollHeight };
    });
    if (!scroll.canScroll || !scroll.moved)
      fail(viewId + ' content cannot scroll at 700px viewport height: ' + JSON.stringify(scroll));
    else ok(viewId + ' reaches its bottom content at a short desktop viewport');
  }

  await ccnaPage.close();

  await browser.close();
  if (errors.length) { console.error('\\nWORKSTATION SHELL TEST FAILED (' + errors.length + ')'); process.exit(1); }
  console.log('\\nWORKSTATION SHELL OK.');
})();
