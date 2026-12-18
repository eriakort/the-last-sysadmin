// Browser coverage for AI Security Sysadmin cloud sync, with Supabase stubbed in the
// page (no network): a signed-in browser adopts the account's lab, local progress is
// uploaded through merge_track_progress, "New lab" replaces the account's lab, and the
// Backup & cloud sync dialog shows the session. The stub's merge follows the database
// rule (on a lab tie the stored lab wins); the SQL itself is tested in
// supabase/test/m15-multi-track-progress-test.sql.
'use strict';
const http = require('http');
const { launchBrowser } = require('./tools/playwright-launch');
const app = require('./server');

(async () => {
  const srv = http.createServer(app).listen(0, '127.0.0.1');
  await new Promise(r => srv.once('listening', r));
  const BASE = `http://127.0.0.1:${srv.address().port}/ai-security-trainer/`;
  const browser = await launchBrowser();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 960 } })).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/net::ERR|fonts\.g/.test(m.text())) errors.push('console: ' + m.text()); });
  page.on('response', response => {
    if (response.status() === 401) errors.push(`HTTP 401: ${response.request().method()} ${response.url()}`);
  });
  // This is a fully offline Supabase fixture. Stub every request to the project,
  // not just access-codes: billing/auth helpers can otherwise leak real requests
  // and return 401s even though the learning and sync flows are mocked below.
  // The app's local billing API is separate from Supabase. This sync test uses
  // a stubbed browser session, not the server's cookie/JWT auth middleware, so
  // return the neutral free entitlement instead of exercising the real API guard.
  await page.route('**/api/billing/entitlements', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({ authenticated: true, tier: 'free', plan_id: 'free', status: 'none', ai_monthly_limit: 10 })
  }));
  await page.route('https://yhzefqoplunmseuwcwku.supabase.co/**', route => {
    const url = new URL(route.request().url());
    const body = url.pathname.endsWith('/functions/v1/access-codes')
      ? { ok: true, scopes: [], admin: false }
      : {};
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  const ok = m => console.log('  ✓ ' + m);
  const fail = m => errors.push(m);

  await page.addInitScript(() => {
    const cloud = window.__cloud = {
      row: { seed: 'SNTL-ACCT-0001', seedSetAt: 0, solved: { 'tel-schema': true }, files: { 'notes.txt': 'from the cloud' }, syncUpdatedAt: '2026-12-16T08:00:00.000Z' },
      calls: 0,
    };
    const user = { id: 'u-1', email: 'learner@test.invalid' };
    window.supabase = {
      createClient() {
        return {
          auth: {
            getSession: async () => ({ data: { session: { access_token: 'tok-aisec-sync', user } }, error: null }),
            onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
            signOut: async () => ({}),
          },
          from() {
            const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: cloud.row ? { data: cloud.row, updated_at: cloud.row.syncUpdatedAt } : null, error: null }) };
            return q;
          },
          rpc: async (name, args) => {
            if (name !== 'merge_track_progress' || args.p_track !== 'aisec') return { data: null, error: { message: 'unexpected rpc' } };
            cloud.calls++;
            // Stored row as the incoming side: on a tie it keeps its lab, like the SQL function.
            cloud.row = window.TrackSync.mergeTrackStates('aisec', args.p_data, cloud.row || {}, 'merge');
            return { data: cloud.row, error: null };
          },
        };
      },
    };
  });

  try {
    await page.goto(BASE, { waitUntil: 'load' });
    await page.waitForFunction(() => window.__aisec && window.__aisec.seed === 'SNTL-ACCT-0001', null, { timeout: 15000 });
    ok('a signed-in browser switches to the account\'s lab');
    if ((await page.textContent('#solved')).startsWith('1/') && (await page.textContent('#seedLabel')).includes('SNTL-ACCT-0001')) ok('the account\'s solved missions and lab ID show'); else fail('after pull: ' + await page.textContent('#solved'));
    const notes = await page.evaluate(() => JSON.parse(localStorage.getItem('lastSysadmin.aisec.v1')).files['notes.txt']);
    if (notes === 'from the cloud') ok('the account\'s Python files arrive'); else fail('files after pull');

    // Solve a mission locally; the change is uploaded.
    await page.evaluate(() => window.__aisec.open('tel-trace'));
    const trace = await page.evaluate(() => window.__aisec.world.benign[3]);
    await page.fill('#q', `index=ai_security trace_id=${trace} | sort _time`);
    await page.click('#checkBtn');
    await page.waitForSelector('#brief .solved');
    await page.waitForFunction(() => window.__cloud.row.solved['tel-trace'] === true, null, { timeout: 15000 });
    const row = await page.evaluate(() => window.__cloud.row);
    if (row.seed === 'SNTL-ACCT-0001' && row.solved['tel-schema'] && row.solved['tel-trace']) ok('a mission solved here is uploaded, and the account keeps its lab'); else fail('row after push: ' + JSON.stringify(row).slice(0, 200));

    // New lab: a deliberate choice replaces the account's lab.
    await page.click('#menuProgress summary');
    await page.click('#btnLab');
    await page.click('#newLab');
    const newSeed = await page.evaluate(() => window.__aisec.seed);
    await page.waitForFunction(s => window.__cloud.row.seed === s, newSeed, { timeout: 15000 });
    if (newSeed !== 'SNTL-ACCT-0001' && (await page.evaluate(() => window.__cloud.row.seedSetAt)) > 0) ok('"New lab" becomes the account\'s lab: ' + newSeed); else fail('new lab not uploaded');

    // The shared dialog shows the session and this workspace's summary.
    await page.click('#menuProgress summary');
    await page.click('#btnBackup');
    await page.waitForSelector('#cloudSyncNowBtn');
    const dlg = await page.textContent('#dlgBody');
    if (/learner@test\.invalid/.test(dlg) && /AI Security/.test(dlg) && new RegExp('lab ' + newSeed).test(dlg)) ok('Backup & cloud sync shows the session and this lab'); else fail('dialog: ' + dlg.slice(0, 300));
    await page.click('#cloudSyncNowBtn');
    await page.waitForFunction(() => /Synced with cloud/.test(document.getElementById('dlgBody').textContent), null, { timeout: 15000 });
    ok('Sync now completes');
  } catch (e) {
    errors.push('exception: ' + (e && e.stack || e));
  }
  await browser.close();
  srv.close();
  if (errors.length) { console.error('AI Security sync UI test failed:\n  ' + errors.join('\n  ')); process.exit(1); }
  console.log('AI Security sync UI test passed.');
})();
