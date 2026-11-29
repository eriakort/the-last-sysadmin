// Protocol visual labs use the canonical network model on isolated mission fixtures.
const path = require('path');
const { chromium } = require('playwright');
const URL = 'file://' + path.join(process.cwd(), 'index.html?view=protocols');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(URL, { waitUntil: 'load' });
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
  for (const [lab, expected] of [['ospf','FULL · r2'],['bgp','Established'],['hsrp','r2 Active']]) {
    if (lab === 'hsrp') {
      const locator = page.locator('[data-protocol-lab="hsrp"]');
      const playwrightBox = await locator.boundingBox();
      const geometry = await page.evaluate(() => {
        const target = document.querySelector('[data-protocol-lab="hsrp"]');
        const rail = document.querySelector('#navRail');
        const shell = document.querySelector('#shell');
        const main = document.querySelector('#mainArea');
        const nav = document.querySelector('#navKnowledge');
        const rect = el => { const r = el.getBoundingClientRect(); return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}; };
        const t = rect(target), r = rect(rail), s = rect(shell), m = rect(main), n = rect(nav);
        const cx = t.x + t.width / 2, cy = t.y + t.height / 2;
        const ancestors = [];
        for (let el = target; el; el = el.parentElement) {
          const cs = getComputedStyle(el), b = rect(el);
          ancestors.push({tag:el.tagName,id:el.id,className:typeof el.className === 'string' ? el.className : '',rect:b,transform:cs.transform,position:cs.position,zoom:cs.zoom,pointerEvents:cs.pointerEvents});
        }
        const vv = window.visualViewport;
        return {viewport:{width:innerWidth,height:innerHeight,scrollX,scrollY,devicePixelRatio,visualViewport:vv?{width:vv.width,height:vv.height,offsetLeft:vv.offsetLeft,offsetTop:vv.offsetTop,scale:vv.scale}:null},target:t,targetClientRects:[...target.getClientRects()].map(x=>({x:x.x,y:x.y,width:x.width,height:x.height})),rail:r,shell:s,main:m,navKnowledge:n,hitAtDomCenter:document.elementFromPoint(cx,cy)?.outerHTML?.slice(0,300),hitAtPlaywrightCenter:document.elementFromPoint(playwrightBoxX,playwrightBoxY)?.outerHTML?.slice(0,300),shellDisplay:getComputedStyle(shell).display,columns:getComputedStyle(shell).gridTemplateColumns,ancestors};
      });
      const playwrightBoxX = playwrightBox ? playwrightBox.x + playwrightBox.width / 2 : -1;
      const playwrightBoxY = playwrightBox ? playwrightBox.y + playwrightBox.height / 2 : -1;
      const measured = await page.evaluate(({x,y}) => ({x,y,hit:document.elementFromPoint(x,y)?.outerHTML?.slice(0,300)}), {x:playwrightBoxX,y:playwrightBoxY});
      console.log('HSRP Playwright bounding box:', JSON.stringify(playwrightBox));
      console.log('HSRP DOM geometry:', JSON.stringify(geometry));
      console.log('HSRP Playwright coordinate hit-test:', JSON.stringify(measured));
    }
    await page.locator('[data-protocol-lab="' + lab + '"]').click();
    output = await page.locator('#protocolLabResult').innerText();
    if (!output.includes(expected) || !output.includes('CANONICAL MODEL EVIDENCE')) throw new Error(lab.toUpperCase() + ' lab did not show model-derived protocol evidence');
  }
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mobile.goto(URL, { waitUntil: 'load' });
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
