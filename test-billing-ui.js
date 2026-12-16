// Browser Playwright verification for Plans, Billing & Legal modal across all 5 workspaces.
const path = require('path');
const assert = require('node:assert/strict');
const { launchBrowser } = require('./tools/playwright-launch');

(async () => {
  const browser = await launchBrowser();
  const errors = [];
  const ok = (m) => console.log('  ✓ ' + m);

  const workspaces = [
    { name: 'Linux', file: 'index.html', menu: '#menuHelp summary', trigger: '#btnBilling' },
    { name: 'Network', file: 'network-trainer/index.html', menu: null, trigger: '#btnBilling' },
    { name: 'SQL', file: 'sql-trainer/index.html', menu: '#menuHelp summary', trigger: '#btnBilling' },
    { name: 'Automation', file: 'automation-trainer/index.html', menu: '#menuHelp summary', trigger: '#btnBilling' },
    { name: 'AI Security', file: 'ai-security-trainer/index.html', menu: '#menuHelp summary', trigger: '#btnBilling' }
  ];

  try {
    for (const ws of workspaces) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      page.on('pageerror', (e) => errors.push(`${ws.name}: ${e.message}`));
      await page.goto('file://' + path.join(process.cwd(), ws.file), { waitUntil: 'load' });
      await page.waitForTimeout(250);

      if (ws.menu) await page.locator(ws.menu).click();
      await page.locator(ws.trigger).click();

      const modal = page.locator('#lsaBillingOverlay');
      assert.equal(await modal.isVisible(), true, `${ws.name}: billing modal did not open`);
      const bodyText = await modal.innerText();
      assert.match(bodyText, /Starter/, `${ws.name}: Starter plan missing`);
      assert.match(bodyText, /Pro Annual/, `${ws.name}: Pro Annual plan missing`);
      assert.match(bodyText, /Team & Classroom/, `${ws.name}: Team plan missing`);

      await page.locator('[data-cycle="monthly"]').click();
      assert.match(await modal.innerText(), /Pro Monthly/, `${ws.name}: Monthly toggle failed`);

      await page.locator('[data-billing-tab="account"]').click();
      assert.match(await modal.innerText(), /AI learning assistant quota/i, `${ws.name}: Account usage missing`);

      await page.locator('[data-billing-tab="legal"]').click();
      assert.match(await modal.innerText(), /14-Day Refund Policy/, `${ws.name}: Legal policy missing`);

      // Mobile layout overflow check
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(100);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      assert.equal(overflow, false, `${ws.name}: horizontal overflow at 390x844 while billing modal open`);

      // Escape closes modal cleanly
      await page.keyboard.press('Escape');
      assert.equal(await modal.isHidden(), true, `${ws.name}: Escape did not close billing modal`);

      await page.close();
      ok(`${ws.name}: Plans, Billing, Legal, mobile layout, and Escape close verified`);
    }

    // Verify Linux Settings -> Plans & billing and About -> Terms, privacy & refunds links
    const linuxPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    linuxPage.on('pageerror', (e) => errors.push(`Linux links: ${e.message}`));
    await linuxPage.goto('file://' + path.join(process.cwd(), 'index.html'), { waitUntil: 'load' });
    await linuxPage.waitForTimeout(250);
    await linuxPage.locator('#menuHelp summary').click();
    await linuxPage.locator('#btnSettings').click();
    await linuxPage.locator('#setBilling').click();
    assert.equal(await linuxPage.locator('#lsaBillingOverlay').isVisible(), true, 'Settings -> Plans & billing failed');
    await linuxPage.keyboard.press('Escape');
    await linuxPage.locator('#menuHelp summary').click();
    await linuxPage.locator('#btnAbout').click();
    await linuxPage.locator('#aboutLegal').click();
    assert.equal(await linuxPage.locator('#lsaBillingOverlay').isVisible(), true, 'About -> Terms & privacy failed');
    assert.match(await linuxPage.locator('#lsaBillingOverlay').innerText(), /14-Day Refund Policy/);
    await linuxPage.close();
    ok('Linux Settings and About modal billing/legal entry points verified');
  } finally {
    await browser.close();
  }

  if (errors.length) {
    console.error('\nBILLING UI TEST FAILED:', errors);
    process.exit(1);
  }
  console.log('\nBILLING UI TEST PASSED.');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
