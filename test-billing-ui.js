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
    { name: 'Network', file: 'network-trainer/index.html', menu: '#menuHelp summary', trigger: '#btnBilling' },
    { name: 'SQL', file: 'sql-trainer/index.html', menu: '#menuHelp summary', trigger: '#btnBilling' },
    { name: 'Automation', file: 'automation-trainer/index.html', menu: '#menuHelp summary', trigger: '#btnBilling' },
    { name: 'AI Security', file: 'ai-security-trainer/index.html', menu: '#menuHelp summary', trigger: '#btnBilling' }
  ];

  try {
    for (const ws of workspaces) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      // Billing navigation requires the workspace; opt in explicitly rather than relying on webdriver.
      await page.addInitScript(() => localStorage.setItem('lsa-e2e', '1'));
      page.on('pageerror', (e) => errors.push(`${ws.name}: ${e.message}`));
      await page.goto('file://' + path.join(process.cwd(), ws.file), { waitUntil: 'load' });
      await page.waitForTimeout(250);

      if (ws.menu) await page.locator(ws.menu).click();
      await page.locator(ws.trigger).click();

      const modal = page.locator('#lsaBillingOverlay');
      assert.equal(await modal.isVisible(), true, `${ws.name}: billing modal did not open`);
      const bodyText = await modal.innerText();
      assert.match(bodyText, /Starter/, `${ws.name}: Starter plan missing`);
      assert.match(bodyText, /14-day full-access trial/i, `${ws.name}: 14-day trial copy missing`);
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

    // Verify Linux Settings -> Plans & billing, About -> Terms, and active 14-day trial expiry display
    const linuxPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await linuxPage.addInitScript(() => localStorage.setItem('lsa-e2e', '1'));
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
    await linuxPage.keyboard.press('Escape');

    await linuxPage.close();
    ok('Linux Settings and About modal billing/legal entry points verified');

    // Verify signed-in 14-day trial flow via stubbed Supabase client (offline-safe)
    const trialPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    trialPage.on('pageerror', (e) => errors.push(`Linux trial: ${e.message}`));
    // The signed-in trial fixture must also stub the access-code status endpoint.
    // An empty scope list represents an existing account without a scoped grant.
    await trialPage.route('**/functions/v1/access-codes', (route) => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, scopes: [], admin: false })
    }));
    await trialPage.addInitScript(() => {
      const start = new Date('2026-12-16T08:00:00Z').toISOString();
      const end = new Date(Date.now() + 14 * 86400000).toISOString();
      const user = { id: 'u-trial-1', email: 'learner@example.com' };
      const session = { access_token: 'tok-trial', user };
      window.supabase = {
        createClient() {
          return {
            auth: {
              async getSession() { return { data: { session }, error: null }; },
              onAuthStateChange() { return { data: { subscription: { unsubscribe() {} } } }; }
            },
            async rpc(name) {
              if (name === 'get_my_entitlements') {
                return {
                  data: {
                    authenticated: true,
                    tier: 'team',
                    plan_id: 'trial_14d',
                    status: 'trialing',
                    seat_limit: 25,
                    current_period_end: end,
                    trial_active: true,
                    trial_expired: false,
                    trial_started_at: start,
                    trial_ends_at: end,
                    trial_days_remaining: 14,
                    ai_used_this_month: 2,
                    ai_monthly_limit: 500,
                    features: { full_exam_banks: true, cloud_sync: true, ai_assist: true, teacher_authoring: true, team_seats: true }
                  },
                  error: null
                };
              }
              return { data: null, error: null };
            },
            from() {
              const q = { select() { return q; }, eq() { return q; }, maybeSingle() { return Promise.resolve({ data: null, error: null }); } };
              return q;
            }
          };
        }
      };
    });
    await trialPage.goto('file://' + path.join(process.cwd(), 'index.html'), { waitUntil: 'load' });
    await trialPage.waitForTimeout(250);
    await trialPage.evaluate(() => window.LSABilling && window.LSABilling.refreshEntitlements());
    await trialPage.locator('#menuHelp summary').click();
    assert.match(await trialPage.locator('#btnBilling').innerText(), /Trial: 14d left/);
    await trialPage.locator('#btnBilling').click();
    assert.match(await trialPage.locator('#lsaTrialBanner').innerText(), /14-day full-access trial active/i);
    assert.equal(await trialPage.locator('[data-checkout-plan="team"]').isEnabled(), true, 'Team upgrade should remain enabled during 14-day trial');
    await trialPage.locator('[data-billing-tab="account"]').click();
    const acctText = await trialPage.locator('#lsaTrialDates').innerText();
    assert.match(acctText, /Trial started:/);
    assert.match(acctText, /Trial expires:/);
    await trialPage.keyboard.press('Escape');

    // Also verify Linux Settings summary displays expiry info after login
    await trialPage.locator('#menuHelp summary').click();
    await trialPage.locator('#btnSettings').click();
    assert.match(await trialPage.locator('#setPlanSummary').innerText(), /14-day full-access trial · expires/i);
    await trialPage.close();
    ok('Signed-in 14-day trial expiry date UI verified across billing modal and Settings');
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
