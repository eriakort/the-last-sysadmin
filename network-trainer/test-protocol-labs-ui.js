// Protocol visual labs use the canonical network model on isolated mission fixtures.
const path = require('path');
const { launchBrowser } = require('../tools/playwright-launch');
const URL = 'file://' + path.join(process.cwd(), 'index.html?view=protocols');

(async () => {
  const browser = await launchBrowser();
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(()=>{try{localStorage.setItem("lsa-e2e","1");}catch(_){}});await page.goto(URL, { waitUntil: 'load' });
  await page.waitForTimeout(250);

  if (!(await page.locator('#protocolsView').isVisible())) throw new Error('Protocol labs workspace did not open from its URL');
  if ((await page.locator('#navProtocols').getAttribute('aria-current')) !== 'page') throw new Error('Protocol labs navigation is not marked active');
  if (!(await page.locator('#protocolLabResult').innerText()).includes('10.0.2.10')) throw new Error('DNS lab did not resolve the authored A record');
  if (!(await page.locator('#protocolLabResult').innerText()).includes('UDP/53')) throw new Error('DNS lab did not show the observed UDP/53 path');
  console.log('✓ DNS lab resolves the record and displays packet-path evidence');

  await page.locator('[data-protocol-lab="dhcp"]').click();
  let output = await page.locator('#protocolLabResult').innerText();
  if (!output.includes('10.0.1.100/24') || !output.includes('10.0.1.1')) throw new Error('DHCP lab did not show the allocated lease and gateway');
  if (!output.includes('Discover') || !output.includes('Acknowledge')) throw new Error('DHCP DORA learning sequence is incomplete');
  console.log('✓ DHCP lab applies a lease and explains the DORA sequence');

  await page.locator('[data-protocol-lab="http"]').click();
  output = await page.locator('#protocolLabResult').innerText();
  if (!output.includes('TCP / destination port 80') || !output.includes('Request path')) throw new Error('TCP lab did not show HTTP service path evidence');
  await page.locator('[data-protocol-lab="journey"]').click();
  output = await page.locator('#protocolLabResult').innerText();
  if (!output.includes('Follow a packet, hop by hop') || !output.includes('Forward path')) throw new Error('Packet journey explorer did not render the engine trace');
  if (!(await page.locator('[data-journey-next]').isEnabled())) throw new Error('Packet journey did not expose a next-hop control');
  await page.locator('[data-journey-next]').click();
  if (!(await page.locator('#protocolLabResult').innerText()).includes('HOP 2 OF')) throw new Error('Packet journey did not advance to the next hop');
  await page.locator('[data-journey-direction="reply"]').click();
  if (!(await page.locator('#protocolLabResult').innerText()).includes('Return path')) throw new Error('Packet journey did not switch to the observed reply path');
  await page.locator('[data-journey-scenario="http"]').click();
  if (!(await page.locator('#protocolLabResult').innerText()).includes('TCP / 80')) throw new Error('HTTP packet journey scenario did not load');
  await page.locator('[data-journey-scenario="no-route"]').click();
  output = await page.locator('#protocolLabResult').innerText();
  if (!output.includes('Path stopped') || !output.includes('no route to 10.0.2.53')) throw new Error('No-route lesson did not show the real forwarding failure');
  if (!output.includes('stopped')) throw new Error('No-route lesson did not identify the forwarding hop where the request stopped');
  await page.locator('[data-journey-direction="reply"]').click();
  output = await page.locator('#protocolLabResult').innerText();
  if (!output.includes('Return path') || !output.includes('Not attempted')) throw new Error('Failed request must not fabricate a reply path');
  await page.locator('[data-journey-scenario="dns"]').click();
  output = await page.locator('#protocolLabResult').innerText();
  if (!output.includes('Delivered')) throw new Error('Switching back to the successful DNS scenario did not restore the working path');

  for (const [lab, expected] of [['ospf','FULL · r2'],['bgp','Established'],['hsrp','r2 Active']]) {
    await page.locator('[data-protocol-lab="' + lab + '"]').click();
    output = await page.locator('#protocolLabResult').innerText();
    if (!output.includes(expected) || !output.includes('CANONICAL MODEL EVIDENCE')) throw new Error(lab.toUpperCase() + ' lab did not show model-derived protocol evidence');
  }
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mobile.addInitScript(()=>{try{localStorage.setItem("lsa-e2e","1");}catch(_){}});await mobile.goto(URL, { waitUntil: 'load' });
  const mobileView = await mobile.locator('#protocolsView').evaluate(el => ({ height: el.getBoundingClientRect().height, main: document.getElementById('mainArea').getBoundingClientRect().height }));
  if (mobileView.height < 200 || mobileView.main < 200) throw new Error('Protocol labs collapse on a narrow viewport: ' + JSON.stringify(mobileView));
  await mobile.locator('[data-protocol-lab="hsrp"]').click();
  if (!(await mobile.locator('#protocolLabResult').isVisible())) throw new Error('Advanced protocol labs are not visible on a narrow viewport');
  await mobile.close();
  for (const [lab, expected] of [['arp','Resolved MAC'],['vlan','802.1Q tag'],['stp','sw3 · priority 4096']]) {
    await page.locator('[data-protocol-lab="' + lab + '"]').click();
    output = await page.locator('#protocolLabResult').innerText();
    const visibleText = output.toLocaleUpperCase();
    if (!visibleText.includes(expected.toLocaleUpperCase()) || !visibleText.includes('CANONICAL LAYER 2 MODEL EVIDENCE')) throw new Error(lab.toUpperCase() + ' lab did not show Layer 2 model evidence: ' + output);
  }
  if (errors.length) throw new Error('Browser errors: ' + errors.join(' | '));
  console.log('✓ TCP/HTTP lab shows the engine-observed request and reply path');
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
