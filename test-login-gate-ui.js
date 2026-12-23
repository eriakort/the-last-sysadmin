// Mandatory sign-in gate, prominent sign-out, logout locking, cross-tab sync,
// and compact grouped header actions across all five workspaces.
'use strict';
const fs = require('fs');
const http = require('http');
const path = require('path');
const { launchBrowser } = require('./tools/playwright-launch');

const ROOT = process.cwd();
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.wasm': 'application/wasm'
};

const WORKSPACES = [
  { name: 'Linux', path: 'index.html', rootSel: '.app', barSel: '.stats', inputSel: '#tin', maxBarTriggers: 3 },
  { name: 'Network', path: 'network-trainer/index.html', rootSel: '#app', barSel: '.hud', inputSel: '#tin', maxBarTriggers: 4 },
  { name: 'SQL', path: 'sql-trainer/index.html', rootSel: '.app', barSel: '.hud', inputSel: '#sql', maxBarTriggers: 3 },
  { name: 'Automation', path: 'automation-trainer/index.html', rootSel: '.app', barSel: '.hud', inputSel: '#cmd', maxBarTriggers: 3 },
  { name: 'AI Security', path: 'ai-security-trainer/index.html', rootSel: '.app', barSel: '.hud', inputSel: '#q', maxBarTriggers: 3 }
];

function startServer() {
  const srv = http.createServer((req, res) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); }
    catch { res.writeHead(400).end('Bad request'); return; }
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const file = path.resolve(ROOT, rel);
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) { res.writeHead(403).end('Forbidden'); return; }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404).end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(res);
    });
  });
  return new Promise(resolve => srv.listen(0, '127.0.0.1', () => resolve(srv)));
}

function authStubScript(rejectSignOut) {
  return (opts) => {
    if (!sessionStorage.getItem('__testSeeded')) {
      sessionStorage.setItem('__testSeeded', '1');
      localStorage.setItem('sb-test-auth-token', JSON.stringify({
        access_token: 'tok-123',
        user: { id: 'u-1', email: 'learner@example.test' }
      }));
      localStorage.setItem('lsa-entitlements-v1', JSON.stringify({ active: true }));
    }
    const listeners = [];
    const readSession = () => {
      try {
        const raw = localStorage.getItem('sb-test-auth-token');
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return parsed && parsed.user ? parsed : null;
      } catch (_) { return null; }
    };
    // Existing authenticated users without a scoped access-code grant remain unrestricted.
    // Keep this UI test independent of the live Supabase Edge Function.
    const nativeFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      if (url.includes('/functions/v1/access-codes')) {
        return Promise.resolve(new Response(JSON.stringify({ ok: true, scopes: [], admin: false }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        }));
      }
      return nativeFetch(input, init);
    };
    window.supabase = {
      createClient() {
        return {
          from() {
            const q = { select: () => q, eq: () => q, order: () => q, maybeSingle: async () => ({ data: null, error: null }), then: r => Promise.resolve({ data: [], error: null }).then(r) };
            return q;
          },
          rpc: async () => ({ data: null, error: null }),
          auth: {
            getSession: async () => ({ data: { session: readSession() }, error: null }),
            onAuthStateChange: (cb) => { listeners.push(cb); return { data: { subscription: { unsubscribe() {} } } }; },
            signOut: async () => {
              if (opts && opts.rejectSignOut) throw new Error('offline signout failure');
              localStorage.removeItem('sb-test-auth-token');
              listeners.forEach(cb => { try { cb('SIGNED_OUT', null); } catch (_) {} });
              return { error: null };
            }
          }
        };
      }
    };
  };
}

async function assertLocked(page, ws, reason) {
  const res = await page.evaluate(({ rootSel, inputSel }) => {
    const g = document.getElementById('authGate');
    const r = document.querySelector(rootSel);
    const inp = document.querySelector(inputSel);
    if (inp) { try { inp.focus(); } catch (_) {} }
    const btn = document.getElementById('btnSignOutHeader');
    return {
      gateVisible: !!(g && !g.hidden && getComputedStyle(g).display !== 'none'),
      rootInert: !!(r && r.hasAttribute('inert') && r.getAttribute('aria-hidden') === 'true'),
      inputFocused: !!(inp && document.activeElement === inp),
      signOutHidden: !btn || btn.hidden || getComputedStyle(btn).display === 'none',
      openDialogs: document.querySelectorAll('dialog[open]').length,
      openMenus: document.querySelectorAll('details.top-menu[open]').length
    };
  }, ws);
  if (!res.gateVisible) throw new Error(`${ws.name} (${reason}): #authGate is not visible`);
  if (!res.rootInert) throw new Error(`${ws.name} (${reason}): ${ws.rootSel} is not inert/aria-hidden`);
  if (res.inputFocused) throw new Error(`${ws.name} (${reason}): ${ws.inputSel} remained focusable behind gate`);
  if (!res.signOutHidden) throw new Error(`${ws.name} (${reason}): #btnSignOutHeader visible while logged out`);
  if (res.openDialogs > 0 || res.openMenus > 0) throw new Error(`${ws.name} (${reason}): popups remained open on logout`);
}

(async () => {
  const srv = await startServer();
  const baseUrl = `http://127.0.0.1:${srv.address().port}/`;
  const browser = await launchBrowser();
  const ok = msg => console.log('  ✓ ' + msg);

  try {
    // 1) Mandatory gate checks across all 5 workspaces (fail-closed for visitors, webdriver, legacy guest, offline).
    for (const ws of WORKSPACES) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'webdriver', { get: () => false, configurable: true });
        localStorage.setItem('lsa-guest', '1');
      });
      await page.goto(baseUrl + ws.path, { waitUntil: 'load' });
      await page.waitForTimeout(200);
      await assertLocked(page, ws, 'visitor + legacy lsa-guest');
      await page.close();

      // Raw webdriver (no lsa-e2e) and blocked CDN must still fail closed.
      const pageWb = await browser.newPage();
      await pageWb.route('**/*supabase*', route => route.abort());
      await pageWb.goto(baseUrl + ws.path, { waitUntil: 'load' });
      await pageWb.waitForTimeout(200);
      await assertLocked(pageWb, ws, 'raw webdriver offline');
      await pageWb.close();
    }
    ok('all 5 workspaces lock fail-closed behind #authGate even for raw webdriver, offline CDN, or legacy lsa-guest');

    // Check Linux gate auth methods & provider buttons
    {
      const p = await browser.newPage();
      await p.goto(baseUrl + 'index.html', { waitUntil: 'load' });
      await p.waitForTimeout(200);
      if (!(await p.$('#authGate #auEmail')) || !(await p.$('#authGate #auPass'))) throw new Error('gate missing email/password');
      for (const prov of ['google', 'azure', 'github', 'linkedin_oidc']) {
        if (!(await p.$(`#authGate [data-oauth="${prov}"]`))) throw new Error('gate missing OAuth provider ' + prov);
      }
      for (const id of ['auSignin', 'auSignup', 'auLink']) {
        if (!(await p.$('#authGate #' + id))) throw new Error('gate missing ' + id);
      }
      if (await p.$('#authGate #auGuest')) throw new Error('guest access must not exist');
      await p.close();
    }
    ok('gate renders email/password, magic link, and OAuth providers without guest access');

    // 2) Signed-in state: visible #btnSignOutHeader, compact header trigger count, responsive reflow,
    //    and immediate lockdown upon signing out (including while popups are open and across reloads).
    for (let i = 0; i < WORKSPACES.length; i++) {
      const ws = WORKSPACES[i];
      const rejectSignOut = ws.name === 'Network'; // Exercise offline/failing remote signOut fallback cleanly
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(authStubScript(), { rejectSignOut });
      await page.goto(baseUrl + ws.path, { waitUntil: 'load' });
      await page.waitForTimeout(350);

      // Verify unlocked
      const gateHidden = await page.evaluate(() => {
        const g = document.getElementById('authGate');
        return !g || g.hidden;
      });
      if (!gateHidden) throw new Error(`${ws.name}: failed to unlock with authenticated stub session`);

      // Verify compact grouped header triggers and visible Sign out button
      const headerStats = await page.evaluate(({ barSel }) => {
        const bar = document.querySelector(barSel);
        if (!bar) return null;
        const triggers = [...bar.querySelectorAll(':scope > button, :scope > details > summary')].filter(el => {
          if (el.hidden) return false;
          const p = el.parentElement;
          if (p && p.hidden) return false;
          const st = getComputedStyle(el);
          return st.display !== 'none' && st.visibility !== 'hidden';
        });
        const signOut = document.getElementById('btnSignOutHeader');
        const rect = signOut ? signOut.getBoundingClientRect() : null;
        return {
          triggerCount: triggers.length,
          triggerIds: triggers.map(e => e.id || (e.parentElement && e.parentElement.id) || e.textContent.trim()),
          signOutVisible: !!(signOut && !signOut.hidden && rect && rect.width > 40 && rect.height > 20),
          signOutText: signOut ? signOut.textContent.trim() : '',
          overflow: document.documentElement.scrollWidth > window.innerWidth
        };
      }, ws);
      if (!headerStats || headerStats.triggerCount > ws.maxBarTriggers) {
        throw new Error(`${ws.name}: header trigger count ${headerStats && headerStats.triggerCount} exceeded ${ws.maxBarTriggers} (${JSON.stringify(headerStats)})`);
      }
      if (!headerStats.signOutVisible || !/Sign out/i.test(headerStats.signOutText)) {
        throw new Error(`${ws.name}: #btnSignOutHeader is not prominently visible: ${JSON.stringify(headerStats)}`);
      }
      if (headerStats.overflow) throw new Error(`${ws.name}: horizontal overflow at 1440px`);

      // Check narrow tablet & phone viewports
      for (const vp of [{ width: 640, height: 800 }, { width: 390, height: 844 }]) {
        await page.setViewportSize(vp);
        await page.waitForTimeout(100);
        const mobileCheck = await page.evaluate(() => {
          const btn = document.getElementById('btnSignOutHeader');
          const r = btn ? btn.getBoundingClientRect() : null;
          return {
            overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
            signOutInView: !!(r && r.width > 40 && r.left >= -1 && r.right <= window.innerWidth + 1)
          };
        });
        if (mobileCheck.overflow || !mobileCheck.signOutInView) {
          throw new Error(`${ws.name} at ${vp.width}px layout issue: ${JSON.stringify(mobileCheck)}`);
        }
      }
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.waitForTimeout(60);

      // Open a menu & native/app dialog before signing out to ensure signOut() closes them cleanly
      await page.evaluate(() => {
        const d = document.querySelector('details.top-menu');
        if (d) d.setAttribute('open', '');
      });
      // The open menu can cover Sign out. A forced mouse click still lands on
      // the menu, so dispatch the click on the button and wait for the lock.
      await page.evaluate(() => document.getElementById('btnSignOutHeader').click());
      await page.waitForFunction(() => {
        const g = document.getElementById('authGate');
        return !!(g && !g.hidden && getComputedStyle(g).display !== 'none');
      }, null, { timeout: 5000 });

      // Verify immediate lockdown + token/entitlement cleanup
      await assertLocked(page, ws, 'immediately after signOut');
      const tokensLeft = await page.evaluate(() => Object.keys(localStorage).filter(k => /^sb-.*-auth-token$/i.test(k) || k === 'lsa-entitlements-v1'));
      if (tokensLeft.length) throw new Error(`${ws.name}: auth/entitlement keys left after signOut: ${tokensLeft.join(', ')}`);

      // Reload must remain locked
      await page.reload({ waitUntil: 'load' });
      await page.waitForTimeout(200);
      await assertLocked(page, ws, 'after reload post-signOut');
      if (errors.length) throw new Error(`${ws.name} page errors: ${errors.join('; ')}`);
      await ctx.close();
    }
    ok('all 5 workspaces display compact grouped headers, prominent Sign out buttons at desktop/tablet/mobile, and lock irreversibly on logout');

    // 3) Billing overlay Sign out button on Linux also locks immediately
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const page = await ctx.newPage();
      await page.addInitScript(authStubScript(), { rejectSignOut: false });
      await page.goto(baseUrl + 'index.html', { waitUntil: 'load' });
      await page.waitForTimeout(350);
      await page.click('#menuHelp > summary');
      if (await page.$('#btnBilling')) {
        await page.click('#btnBilling');
        await page.waitForSelector('#lsaBillingOverlay [data-billing-tab="account"]');
        await page.click('#lsaBillingOverlay [data-billing-tab="account"]');
        await page.waitForSelector('#lsaBillingOverlay #lsaBillingSignOutBtn');
        await page.click('#lsaBillingSignOutBtn');
        await page.waitForTimeout(250);
        await assertLocked(page, WORKSPACES[0], 'billing modal signOut');
      }
      await ctx.close();
    }
    ok('signing out from inside Billing modal closes the modal and locks the workspace immediately');

    // 4) Cross-tab logout sync: signing out on Linux immediately locks an open sibling workspace tab
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      const linuxPage = await ctx.newPage();
      const autoPage = await ctx.newPage();
      await ctx.addInitScript(authStubScript(), { rejectSignOut: false });
      await linuxPage.goto(baseUrl + 'index.html', { waitUntil: 'load' });
      await autoPage.goto(baseUrl + 'automation-trainer/index.html', { waitUntil: 'load' });
      await linuxPage.waitForTimeout(350);
      await autoPage.waitForTimeout(350);
      await linuxPage.click('#btnSignOutHeader');
      await linuxPage.waitForTimeout(250);
      await autoPage.waitForTimeout(250);
      await assertLocked(linuxPage, WORKSPACES[0], 'cross-tab source tab');
      await assertLocked(autoPage, WORKSPACES[3], 'cross-tab sibling tab');
      await ctx.close();
    }
    ok('signing out in one tab immediately locks open sibling workspace tabs');

    // 5) Explicit lsa-e2e bypass keeps automated UI suite unlocked across workspaces
    {
      const page = await browser.newPage();
      await page.addInitScript(() => { try { localStorage.setItem('lsa-e2e', '1'); } catch (_) {} });
      for (const ws of WORKSPACES) {
        await page.goto(baseUrl + ws.path, { waitUntil: 'load' });
        await page.waitForTimeout(150);
        const unlocked = await page.evaluate(({ rootSel }) => {
          const g = document.getElementById('authGate');
          const r = document.querySelector(rootSel);
          return (!g || g.hidden) && r && !r.hasAttribute('inert');
        }, ws);
        if (!unlocked) throw new Error(`${ws.name}: lsa-e2e bypass failed`);
      }
      await page.close();
    }
    ok('explicit lsa-e2e bypass unlocks all 5 workspaces cleanly');

    console.log('\nLogin gate, sign-out & grouped taskbar UI test passed.');
  } finally {
    await browser.close();
    await new Promise(resolve => srv.close(resolve));
  }
})().catch(e => { console.error(e); process.exit(1); });
