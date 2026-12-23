/* The Last Sysadmin — Mandatory Authentication Gate & Global Sign-Out Coordinator
 * Sign-in is required. Logout, expiry, and a cross-tab sign-out lock every
 * workspace immediately. Only localStorage['lsa-e2e'] === '1' bypasses that.
 *
 * Access codes are optional and limit the account that redeems one. No active
 * grant means the full app. An operator (admin secret, or anyone who has
 * issued a code) is never limited. A failed access check does not lock anyone
 * out. A signed-in user can release their own grants and return to full access. */
(function (global) {
  'use strict';

  const DEFAULT_SUPABASE_URL = 'https://yhzefqoplunmseuwcwku.supabase.co';
  const DEFAULT_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InloemVmcW9wbHVubXNldXdjd2t1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMyNDM0NTQsImV4cCI6MjEwODgxOTQ1NH0.5CWs0AtbFtrAYOYiPjgKfvWivAMPeXGXSzOblZMCS3c';

  const OAUTH_PROVIDERS = [
    { id: 'google', label: 'Continue with Google' },
    { id: 'azure', label: 'Continue with Microsoft / Outlook' },
    { id: 'github', label: 'Continue with GitHub' },
    { id: 'linkedin_oidc', label: 'Continue with LinkedIn' }
  ];

  const LOGOUT_PING_KEY = 'lsa-auth-logged-out';
  const ENTITLEMENTS_CACHE_KEY = 'lsa-entitlements-v1';

  let sbClient = null;
  let sbLoadPromise = null;
  let authListenerBound = false;
  let currentUser = null;
  let locked = false;
  let initPromise = null;
  let signOutPromise = null;
  let suppressStorageLock = false;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function supaConfig() {
    let url = DEFAULT_SUPABASE_URL;
    let key = DEFAULT_SUPABASE_ANON_KEY;
    try {
      const cu = localStorage.getItem('lsa-sb-url');
      const ck = localStorage.getItem('lsa-sb-key');
      if (cu && ck) {
        url = cu;
        key = ck;
      }
    } catch (_) {}
    url = String(url || '').trim().replace(/\/+$/, '');
    key = String(key || '').trim();
    return url && key ? { url, key } : null;
  }

  function isBypassed() {
    // Only the explicit E2E test harness flag may bypass the client-side gate.
    // Never trust navigator.webdriver or legacy lsa-guest flags.
    try {
      return localStorage.getItem('lsa-e2e') === '1';
    } catch (_) {
      return false;
    }
  }

  function hasStoredSessionToken() {
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !/^sb-.*-auth-token/i.test(k)) continue;
        const raw = localStorage.getItem(k);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        const token = parsed && (parsed.access_token || (parsed.currentSession && parsed.currentSession.access_token));
        if (typeof token === 'string' && token.length > 0) return true;
      }
    } catch (_) {}
    return false;
  }

  function clearLocalAuthState() {
    suppressStorageLock = true;
    try {
      for (const store of [localStorage, sessionStorage]) {
        if (!store) continue;
        const toRemove = [];
        for (let i = 0; i < store.length; i++) {
          const k = store.key(i);
          if (k && (/^sb-.*-auth-token/i.test(k) || /^supabase\.auth\./i.test(k))) {
            toRemove.push(k);
          }
        }
        toRemove.forEach((k) => { try { store.removeItem(k); } catch (_) {} });
      }
      try { localStorage.removeItem('lsa-guest'); } catch (_) {}
      try { localStorage.removeItem(ENTITLEMENTS_CACHE_KEY); } catch (_) {}
      try { localStorage.setItem(LOGOUT_PING_KEY, String(Date.now())); } catch (_) {}
    } catch (_) {
    } finally {
      setTimeout(() => { suppressStorageLock = false; }, 50);
    }
  }

  function loadSupabaseSdk() {
    if (global.supabase && typeof global.supabase.createClient === 'function') return Promise.resolve();
    if (sbLoadPromise) return sbLoadPromise;
    if (typeof document === 'undefined') return Promise.resolve();
    sbLoadPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0';
      s.onload = resolve;
      s.onerror = () => {
        sbLoadPromise = null;
        reject(new Error('Authentication service could not be loaded. Check your connection and reload.'));
      };
      document.head.appendChild(s);
    });
    return sbLoadPromise;
  }

  async function getSupabaseClient() {
    const cfg = supaConfig();
    if (!cfg || typeof window === 'undefined') return null;
    if (sbClient) return sbClient;
    try {
      await loadSupabaseSdk();
    } catch (_) {
      return null;
    }
    if (!(global.supabase && typeof global.supabase.createClient === 'function')) return null;
    sbClient = global.supabase.createClient(cfg.url, cfg.key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      realtime: { params: { eventsPerSecond: 20 } }
    });
    if (!authListenerBound && sbClient && sbClient.auth && typeof sbClient.auth.onAuthStateChange === 'function') {
      authListenerBound = true;
      try {
        sbClient.auth.onAuthStateChange((event, session) => {
          const nextUser = session && session.user ? session.user : null;
          handleUserState(nextUser, event === 'SIGNED_OUT' ? 'signout' : 'auth-state');
        });
      } catch (_) {}
    }
    return sbClient;
  }

  function getAppRoots() {
    if (typeof document === 'undefined') return [];
    const seen = new Set();
    const out = [];
    for (const el of [document.querySelector('.app'), document.getElementById('app')]) {
      if (el && !seen.has(el)) {
        seen.add(el);
        out.push(el);
      }
    }
    return out;
  }

  function closeAllAppPopups() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('dialog[open]').forEach((dlg) => {
      try { dlg.close(); } catch (_) {}
    });
    document.querySelectorAll('details.top-menu[open]').forEach((menu) => {
      menu.open = false;
      menu.removeAttribute('open');
    });
    const buildMenu = document.getElementById('buildMenu');
    if (buildMenu) buildMenu.hidden = true;
    const btnBuild = document.getElementById('btnBuild');
    if (btnBuild) btnBuild.setAttribute('aria-expanded', 'false');

    const raceOverlay = document.getElementById('raceOverlay');
    if (raceOverlay && !raceOverlay.hidden) raceOverlay.hidden = true;
    if (global.LSABilling && typeof global.LSABilling.closeModal === 'function') {
      try { global.LSABilling.closeModal(); } catch (_) {}
    } else {
      const billing = document.getElementById('lsaBillingOverlay');
      if (billing) billing.hidden = true;
    }
    document.querySelectorAll('.bash-workshop-backdrop, .nano-overlay, #modal, #workstationPalette, .topo-context-menu').forEach((el) => {
      if (el && el.parentNode) el.parentNode.removeChild(el);
    });
  }

  function ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById('lsaAuthGateStyle')) return;
    const style = document.createElement('style');
    style.id = 'lsaAuthGateStyle';
    style.textContent = `
      #authGate{position:fixed;inset:0;z-index:2500;background:var(--bg,#0f141c);color:var(--ink,#e3e8f0);display:flex;align-items:center;justify-content:center;padding:max(16px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));overflow:auto;font-family:var(--f-body,system-ui,-apple-system,Segoe UI,Roboto,sans-serif)}
      #authGate[hidden]{display:none!important}
      #authGate .auth-gate-card{width:min(440px,100%);max-height:92vh;max-height:92svh;overflow:auto;background:var(--panel,#151c27);border:1px solid var(--line,#273244);border-radius:14px;padding:22px;box-shadow:0 24px 70px rgba(0,0,0,.55)}
      #authGate .auth-gate-brand{display:flex;align-items:center;gap:10px;margin:0 0 14px}
      #authGate .auth-gate-brand .mark{width:30px;height:30px;flex:0 0 auto;border:0;border-radius:0;display:block}
      #authGate .auth-gate-brand .mark::after{display:none}
      #authGate .auth-gate-brand .mark svg{display:block;width:100%;height:100%}
      #authGate .auth-gate-brand b{font-family:var(--f-display,inherit);letter-spacing:.05em;font-size:15px;text-transform:uppercase;color:var(--ink,#e3e8f0)}
      #authGate h2{font-family:var(--f-display,inherit);font-weight:700;font-size:22px;margin:0 0 6px;color:var(--ink,#e3e8f0)}
      #authGate .rlead{color:var(--muted,#8e9ab0);font-size:13.5px;margin:0 0 14px;line-height:1.45}
      #authGate .rlabel{font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;color:var(--muted,#8e9ab0);font-weight:600;margin:12px 0 6px}
      #authGate input[type="text"],#authGate input[type="password"]{width:100%;box-sizing:border-box;background:var(--term,#0a0e14);border:1px solid var(--line,#273244);border-radius:7px;color:var(--term-ink,var(--ink,#e3e8f0));font:inherit;padding:9px 11px;outline:0}
      #authGate input[type="text"]:focus,#authGate input[type="password"]:focus{border-color:var(--accent,var(--amber,#f2b04b));outline:2px solid var(--accent,var(--amber,#f2b04b));outline-offset:1px}
      #authGate .race-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
      #authGate .btn{font:inherit;font-size:13.5px;font-weight:600;padding:8px 13px;border-radius:7px;border:1px solid var(--line,#273244);background:var(--raise,#1b2432);color:var(--ink,#e3e8f0);cursor:pointer;white-space:nowrap}
      #authGate .btn:hover{border-color:var(--muted,#8e9ab0)}
      #authGate .btn.primary{background:var(--accent,var(--amber,#f2b04b));color:var(--on-accent,var(--on-amber,#0b1018));border-color:var(--accent,var(--amber,#f2b04b))}
      #authGate .btn:disabled{opacity:.55;cursor:not-allowed}
      #authGate .race-err{color:var(--red,#ff8471);font-size:13px;margin-top:10px}
      #authGate .auth-gate-ok{color:var(--green,#78d39f);font-size:13px;margin-top:10px}
      #authGate .auth-gate-sep{display:flex;align-items:center;gap:10px;color:var(--muted,#8e9ab0);font-size:10.5px;letter-spacing:.14em;text-transform:uppercase;font-weight:600;margin:16px 0 10px}
      #authGate .auth-gate-sep::before,#authGate .auth-gate-sep::after{content:'';flex:1;height:1px;background:var(--line,#273244)}
      #authGate .auth-gate-oauth{display:flex;flex-direction:column;gap:7px}
      #authGate .auth-gate-oauth .btn{width:100%;justify-content:center;text-align:center}
      .btn.btn-signout{display:inline-flex;align-items:center;justify-content:center;gap:6px;white-space:nowrap;font-weight:600;background:var(--raise,#1b2432);color:var(--ink,#e3e8f0);border:1px solid color-mix(in srgb,var(--red,var(--bad,#ff8471)) 48%,var(--line,#273244))}
      .btn.btn-signout[hidden]{display:none!important}
      .btn.btn-signout:hover{border-color:var(--red,var(--bad,#ff8471));background:color-mix(in srgb,var(--red,var(--bad,#ff8471)) 14%,var(--raise,#1b2432))}
      .btn.btn-signout svg{width:14px;height:14px;flex:none}
      .top-menu-sep{height:1px;background:var(--line,#273244);margin:3px 2px}
      .top-menu-label{font-size:10px;letter-spacing:.11em;text-transform:uppercase;color:var(--muted,#8e9ab0);font-weight:700;padding:4px 6px 1px}
    `;
    document.head.appendChild(style);
  }

  function ensureGateElement() {
    if (typeof document === 'undefined') return null;
    ensureStyles();
    let gate = document.getElementById('authGate');
    if (!gate) {
      gate = document.createElement('div');
      gate.id = 'authGate';
      gate.hidden = true;
      gate.setAttribute('role', 'dialog');
      gate.setAttribute('aria-modal', 'true');
      gate.setAttribute('aria-labelledby', 'authGateTitle');
      gate.innerHTML = '<div class="race-modal auth-gate-card"><div id="authGateBody"></div></div>';
      document.body.insertBefore(gate, document.body.firstChild);
    }
    return gate;
  }

  function brandSvg() {
    return '<svg viewBox="74 88 364 364" aria-hidden="true"><g fill="#f2b04b"><rect x="112" y="104" width="288" height="96" rx="24"/><rect x="112" y="212" width="288" height="96" rx="24"/></g><g fill="#0f141c"><circle cx="160" cy="152" r="15"/><circle cx="160" cy="260" r="15"/><rect x="320" y="142" width="44" height="11" rx="5.5"/><rect x="320" y="160" width="44" height="11" rx="5.5"/><rect x="320" y="250" width="44" height="11" rx="5.5"/><rect x="320" y="268" width="44" height="11" rx="5.5"/></g><path d="M150 336 L214 378 L150 420" fill="none" stroke="#f2b04b" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"/><rect x="250" y="361" width="112" height="34" rx="17" fill="#f2b04b"/></svg>';
  }

  function setGateError(msg) {
    const errEl = document.getElementById('auErr');
    const okEl = document.getElementById('auOk');
    if (okEl) okEl.hidden = true;
    if (!errEl) return;
    errEl.textContent = msg || '';
    errEl.hidden = !msg;
  }

  function setGateMessage(msg) {
    const errEl = document.getElementById('auErr');
    const okEl = document.getElementById('auOk');
    if (errEl) errEl.hidden = true;
    if (!okEl) return;
    okEl.textContent = msg || '';
    okEl.hidden = !msg;
  }

  // Keep OAuth and email callbacks on the current HTTP(S) origin so custom domains,
  // staging previews, and local dev servers all receive their own redirects.
  function authRedirectUrl() {
    try {
      const proto = String(location.protocol || '').toLowerCase();
      if (proto === 'https:' || proto === 'http:') {
        return location.origin + location.pathname;
      }
    } catch (_) {}
    return 'https://eriakort.github.io/the-last-sysadmin/';
  }

  async function doPasswordAuth(isSignup) {
    const emailEl = document.getElementById('auEmail');
    const passEl = document.getElementById('auPass');
    const email = (emailEl ? emailEl.value : '').trim();
    const pass = passEl ? passEl.value : '';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setGateError('Enter a valid email address.');
      return;
    }
    if (pass.length < 6) {
      setGateError('Password must be at least 6 characters.');
      return;
    }
    try { localStorage.setItem('lsa-auth-email', email); } catch (_) {}
    setGateError('');
    const sb = await getSupabaseClient();
    if (!sb) {
      setGateError('Authentication service is unavailable right now. Please check your connection and try again.');
      return;
    }
    const btns = [...document.querySelectorAll('#authGate button')];
    btns.forEach((b) => { b.disabled = true; });
    try {
      const res = isSignup
        ? await sb.auth.signUp({ email, password: pass, options: { emailRedirectTo: authRedirectUrl() } })
        : await sb.auth.signInWithPassword({ email, password: pass });
      if (res && res.error) {
        setGateError(res.error.message || 'Sign in failed.');
        return;
      }
      const user = res && res.data && (res.data.user || (res.data.session && res.data.session.user));
      if (user && (res.data.session || !isSignup)) {
        handleUserState(user, 'signin');
      } else if (isSignup) {
        setGateMessage('Account created. If email confirmation is required, check ' + email + ' for a verification link.');
      }
    } catch (e) {
      setGateError((e && e.message) || 'Sign in failed.');
    } finally {
      btns.forEach((b) => { b.disabled = false; });
    }
  }

  async function doMagicLink() {
    const emailEl = document.getElementById('auEmail');
    const email = (emailEl ? emailEl.value : '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setGateError('Enter a valid email address.');
      return;
    }
    try { localStorage.setItem('lsa-auth-email', email); } catch (_) {}
    setGateError('');
    const sb = await getSupabaseClient();
    if (!sb) {
      setGateError('Authentication service is unavailable right now. Please check your connection and try again.');
      return;
    }
    const btn = document.getElementById('auLink');
    if (btn) btn.disabled = true;
    try {
      const res = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: authRedirectUrl() } });
      if (res && res.error) {
        setGateError(res.error.message || 'Could not send sign-in link.');
      } else {
        setGateMessage('Sign-in link sent to ' + email + '. Check your inbox and open it on this device.');
      }
    } catch (e) {
      setGateError((e && e.message) || 'Could not send sign-in link.');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function doPasswordReset() {
    const emailEl = document.getElementById('auEmail');
    const email = (emailEl ? emailEl.value : '').trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setGateError('Enter your email address first to reset your password.');
      return;
    }
    try { localStorage.setItem('lsa-auth-email', email); } catch (_) {}
    setGateError('');
    const sb = await getSupabaseClient();
    if (!sb || !sb.auth || typeof sb.auth.resetPasswordForEmail !== 'function') {
      setGateError('Password reset is unavailable right now. Please try again later.');
      return;
    }
    const btn = document.getElementById('auReset');
    if (btn) btn.disabled = true;
    try {
      const res = await sb.auth.resetPasswordForEmail(email, { redirectTo: authRedirectUrl() });
      if (res && res.error) {
        setGateError(res.error.message || 'Could not send password reset email.');
      } else {
        setGateMessage('If an account exists for ' + email + ', a password reset link has been sent.');
      }
    } catch (e) {
      setGateError((e && e.message) || 'Could not send password reset email.');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function doOAuth(provider) {
    setGateError('');
    const sb = await getSupabaseClient();
    if (!sb) {
      setGateError('Authentication service is unavailable right now. Please check your connection and try again.');
      return;
    }
    try {
      await sb.auth.signInWithOAuth({ provider, options: { redirectTo: authRedirectUrl() } });
    } catch (e) {
      setGateError((e && e.message) || 'Provider sign-in failed.');
    }
  }

  function renderGate(opts) {
    const gate = ensureGateElement();
    if (!gate) return null;
    const body = document.getElementById('authGateBody');
    if (!body) return gate;
    if (body.querySelector('#auEmail') && !(opts && opts.forceRender)) return gate;

    let saved = '';
    try { saved = localStorage.getItem('lsa-auth-email') || ''; } catch (_) {}
    const oauthBtns = OAUTH_PROVIDERS.map((p) => `<button class="btn" data-oauth="${p.id}" type="button">${esc(p.label)}</button>`).join('');
    body.innerHTML = `<div class="auth-gate-brand"><span class="mark">${brandSvg()}</span><b>The Last Sysadmin</b></div>
      <h2 id="authGateTitle">Sign in to continue</h2>
      <p class="rlead">Sign in to access all hands-on workspaces and sync your progress across devices.</p>
      <div class="rlabel">Email</div>
      <input id="auEmail" type="text" inputmode="email" placeholder="you@example.com" value="${esc(saved)}" autocomplete="email" aria-label="Email">
      <div class="rlabel" style="margin-top:8px">Password</div>
      <input id="auPass" type="password" placeholder="••••••••" autocomplete="current-password" aria-label="Password">
      <div class="race-err" id="auErr" hidden></div>
      <div class="auth-gate-ok" id="auOk" hidden></div>
      <div class="race-row" style="margin-top:12px">
        <button class="btn primary" id="auSignin" type="button">Sign in</button>
        <button class="btn" id="auSignup" type="button">Create account</button>
        <button class="btn" id="auLink" type="button">Email me a link</button>
        <button class="btn" id="auReset" type="button">Forgot password?</button>
      </div>
      <div class="auth-gate-sep">or continue with</div>
      <div class="auth-gate-oauth">${oauthBtns}</div>`;

    body.querySelectorAll('[data-oauth]').forEach((btn) => {
      btn.addEventListener('click', () => doOAuth(btn.dataset.oauth));
    });
    const si = document.getElementById('auSignin');
    const su = document.getElementById('auSignup');
    const lk = document.getElementById('auLink');
    const rs = document.getElementById('auReset');
    const em = document.getElementById('auEmail');
    const pw = document.getElementById('auPass');
    if (si) si.addEventListener('click', () => doPasswordAuth(false));
    if (su) su.addEventListener('click', () => doPasswordAuth(true));
    if (lk) lk.addEventListener('click', doMagicLink);
    if (rs) rs.addEventListener('click', doPasswordReset);
    [em, pw].forEach((input) => {
      if (input) {
        input.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            doPasswordAuth(false);
          }
        });
      }
    });
    return gate;
  }

  function lock(opts) {
    if (typeof document === 'undefined') return;
    if (isBypassed()) {
      unlock(currentUser);
      return;
    }
    locked = true;
    closeAllAppPopups();
    const gate = renderGate(opts);
    if (gate) gate.hidden = false;
    getAppRoots().forEach((el) => {
      el.setAttribute('inert', '');
      el.setAttribute('aria-hidden', 'true');
    });
    updateSignOutButton();
    const email = document.getElementById('auEmail');
    if (email && gate && !gate.contains(document.activeElement)) {
      try { email.focus({ preventScroll: true }); } catch (_) {}
    }
  }

  function unlock(user) {
    if (typeof document === 'undefined') return;
    locked = false;
    const gate = document.getElementById('authGate');
    if (gate && !gate.hidden) gate.hidden = true;
    getAppRoots().forEach((el) => {
      el.removeAttribute('inert');
      el.removeAttribute('aria-hidden');
    });
    if (user) {
      try { localStorage.removeItem('lsa-guest'); } catch (_) {}
    }
    updateSignOutButton();
  }

  function signOutIconSvg() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>';
  }

  function updateSignOutButton() {
    if (typeof document === 'undefined') return;
    const btn = document.getElementById('btnSignOutHeader');
    if (!btn) return;
    if (!btn.dataset.lsaStyled) {
      btn.classList.add('btn', 'btn-signout');
      btn.innerHTML = signOutIconSvg() + '<span>Sign out</span>';
      btn.dataset.lsaStyled = '1';
    }
    if (!btn.dataset.lsaBound) {
      btn.dataset.lsaBound = '1';
      btn.addEventListener('click', (ev) => {
        ev.preventDefault();
        signOut();
      });
    }
    btn.hidden = !currentUser;
    if (currentUser) {
      const label = currentUser.email || (currentUser.user_metadata && currentUser.user_metadata.name) || 'your account';
      btn.title = 'Sign out of ' + label;
    } else {
      btn.title = 'Sign out of your account';
    }
  }

  function dispatchAuthChanged(user, source) {
    if (typeof window === 'undefined') return;
    try {
      window.dispatchEvent(new CustomEvent('lsa:auth-changed', {
        detail: { user: user || null, source: source || 'sync' }
      }));
    } catch (_) {}
  }

  const WORKSPACE_SCOPE = { linux: 'linux_sysadmin', network: 'network_sysadmin', sql: 'sql_sysadmin', automation: 'automation', aisec: 'ai_security' };
  let workspaceAccessRequest = 0;

  function applyWorkspaceNavigation(scopes, admin, denyAll) {
    if (typeof document === 'undefined') return;
    const nav = document.querySelector('.apptabs');
    if (!nav) return;
    if (admin || scopes.includes('full_app') || (!scopes.length && !denyAll)) {
      nav.querySelectorAll('.apptab[data-track]').forEach((link) => { link.hidden = false; });
      const notice = document.getElementById('lsaWorkspaceDenied');
      if (notice) notice.remove();
      getAppRoots().forEach((root) => { root.removeAttribute('inert'); root.removeAttribute('aria-hidden'); });
      return;
    }
    const allowed = new Set((scopes || []).map((scope) => Object.keys(WORKSPACE_SCOPE).find((track) => WORKSPACE_SCOPE[track] === scope)).filter(Boolean));
    nav.querySelectorAll('.apptab[data-track]').forEach((link) => { link.hidden = !allowed.has(String(link.dataset.track || '')); });
    const active = nav.querySelector('.apptab.on[data-track]');
    const activeTrack = active && active.dataset.track;
    if (denyAll || (activeTrack && !allowed.has(activeTrack))) {
      const firstAllowed = nav.querySelector('.apptab[data-track]:not([hidden])');
      // Stay on the page. A silent redirect back to the first allowed tab felt
      // like the app was unstable, and it hid the reason Linux would not open.
      getAppRoots().forEach((root) => { root.setAttribute('inert', ''); root.setAttribute('aria-hidden', 'true'); });
      let notice = document.getElementById('lsaWorkspaceDenied');
      if (!notice) {
        notice = document.createElement('div');
        notice.id = 'lsaWorkspaceDenied';
        notice.setAttribute('role', 'alert');
        notice.style.cssText = 'position:fixed;inset:0;z-index:2400;display:grid;place-items:center;padding:24px;background:#0f141c;color:#e3e8f0;text-align:center';
        const names = [...nav.querySelectorAll('.apptab[data-track]:not([hidden])')].map((link) => link.getAttribute('aria-label') || link.dataset.track);
        const allowedLine = names.length ? '<p>This code allows: ' + names.map((n) => '<b>' + esc(n) + '</b>').join(', ') + '.</p>' : '';
        const classroom = activeTrack === 'linux' ? '<p>Classroom is part of Linux Sysadmin. A code with <b>Linux Sysadmin</b> or <b>Full app</b> opens it.</p>' : '';
        const go = firstAllowed ? '<p><a class="btn" href="' + esc(firstAllowed.getAttribute('href') || '') + '">Open ' + esc(firstAllowed.getAttribute('aria-label') || 'an allowed workspace') + '</a></p>' : '';
        notice.innerHTML = '<div><h2>Workspace access not granted</h2><p>Your access code does not include this workspace.</p>' + allowedLine + classroom + go
          + '<p><button type="button" class="btn" id="lsaReleaseGrants">Remove my access codes</button></p>'
          + '<p id="lsaReleaseMsg" hidden></p></div>';
        const release = notice.querySelector('#lsaReleaseGrants');
        if (release) release.addEventListener('click', () => releaseMyGrants(release));
        document.body.appendChild(notice);
      }
    }
  }

  async function releaseMyGrants(button) {
    const msg = document.getElementById('lsaReleaseMsg');
    if (button) button.disabled = true;
    if (msg) { msg.hidden = false; msg.textContent = 'Removing access codes…'; }
    try {
      const cfg = supaConfig();
      const sb = await getSupabaseClient();
      const sessionResult = sb && sb.auth ? await sb.auth.getSession() : null;
      const token = sessionResult && sessionResult.data && sessionResult.data.session && sessionResult.data.session.access_token;
      if (!cfg || !token) throw new Error('Sign in again, then retry.');
      const response = await fetch(cfg.url + '/functions/v1/access-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: cfg.key, Authorization: 'Bearer ' + token },
        cache: 'no-store', credentials: 'omit', body: JSON.stringify({ action: 'release' })
      });
      if (!response.ok) throw new Error('Could not remove the access codes.');
      global.location.reload();
    } catch (e) {
      if (button) button.disabled = false;
      if (msg) msg.textContent = (e && e.message) || 'Could not remove the access codes.';
    }
  }

  async function refreshWorkspaceAccess(user) {
    const requestId = ++workspaceAccessRequest;
    // An unauthenticated session must never clear the lock applied by handleUserState/lock().
    // Only the explicit E2E bypass may receive unrestricted workspace navigation.
    if (isBypassed()) { applyWorkspaceNavigation([], true); return; }
    if (!user) return;
    const cfg = supaConfig();
    const sb = await getSupabaseClient();
    if (requestId !== workspaceAccessRequest) return;
    if (!cfg || !sb) { applyWorkspaceNavigation([], false, false); return; }
    try {
      const sessionResult = await sb.auth.getSession();
      const token = sessionResult && sessionResult.data && sessionResult.data.session && sessionResult.data.session.access_token;
      if (!token || (sessionResult && sessionResult.error)) { applyWorkspaceNavigation([], false, false); return; }
      const response = await fetch(cfg.url + '/functions/v1/access-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: cfg.key, Authorization: 'Bearer ' + token },
        cache: 'no-store', credentials: 'omit', body: JSON.stringify({ action: 'status' })
      });
      // A missing or failing access-codes check must not lock the owner out.
      // An empty scope list means full access; only a real returned grant restricts.
      if (response.status === 404 || response.status === 501 || !response.ok) {
        applyWorkspaceNavigation([], false, false);
        return;
      }
      const result = await response.json();
      if (requestId !== workspaceAccessRequest) return;
      if (!result || result.ok !== true || !Array.isArray(result.scopes)) {
        applyWorkspaceNavigation([], false, false);
        return;
      }
      const scopes = result.scopes.filter((v) => Object.values(WORKSPACE_SCOPE).includes(v) || v === 'full_app');
      applyWorkspaceNavigation(scopes, result.admin === true);
    } catch (_) {
      if (requestId === workspaceAccessRequest) applyWorkspaceNavigation([], false, false);
    }
  }

  function handleUserState(user, source) {
    const prevId = currentUser && currentUser.id ? currentUser.id : null;
    const nextId = user && user.id ? user.id : null;
    currentUser = user || null;

    if (currentUser) {
      unlock(currentUser);
    } else if (!isBypassed()) {
      lock({ forceRender: source === 'signout' });
    } else {
      updateSignOutButton();
    }

    if (prevId !== nextId || source === 'signout' || source === 'init') {
      dispatchAuthChanged(currentUser, source);
    }
    refreshWorkspaceAccess(currentUser);
  }
  async function refreshSession(source) {
    if (isBypassed()) {
      unlock(currentUser);
    }
    const sb = await getSupabaseClient();
    if (!sb || !sb.auth || typeof sb.auth.getSession !== 'function') {
      handleUserState(null, source || 'unavailable');
      return null;
    }
    try {
      const res = await sb.auth.getSession();
      const user = res && res.data && res.data.session && res.data.session.user ? res.data.session.user : null;
      handleUserState(user, source || 'session');
      return user;
    } catch (_) {
      handleUserState(null, source || 'error');
      return null;
    }
  }

  async function signOut() {
    if (signOutPromise) return signOutPromise;
    signOutPromise = (async () => {
      try {
        const sb = await getSupabaseClient();
        if (sb && sb.auth && typeof sb.auth.signOut === 'function') {
          await sb.auth.signOut();
        }
      } catch (_) {
        // Always proceed to clear local tokens and lock UI even when offline or CDN fails.
      } finally {
        clearLocalAuthState();
        currentUser = null;
        if (isBypassed()) {
          updateSignOutButton();
        } else {
          lock({ forceRender: true });
        }
        dispatchAuthChanged(null, 'signout');
        if (global.LSABilling && typeof global.LSABilling.refreshEntitlements === 'function') {
          try { global.LSABilling.refreshEntitlements(); } catch (_) {}
        }
        signOutPromise = null;
      }
    })();
    return signOutPromise;
  }

  function bindGlobalGuards() {
    if (typeof window === 'undefined' || bindGlobalGuards.bound) return;
    bindGlobalGuards.bound = true;

    // Keep focus trapped inside the auth gate whenever locked (belt-and-suspenders alongside inert).
    document.addEventListener('focusin', (ev) => {
      if (!locked || isBypassed()) return;
      const gate = document.getElementById('authGate');
      if (!gate || gate.hidden) return;
      if (gate.contains(ev.target)) return;
      ev.stopImmediatePropagation();
      const focusable = gate.querySelector('input, button:not([disabled]), a[href]');
      if (focusable) {
        try { focusable.focus({ preventScroll: true }); } catch (_) {}
      }
    }, true);

    document.addEventListener('keydown', (ev) => {
      if (!locked || isBypassed() || ev.key !== 'Tab') return;
      const gate = document.getElementById('authGate');
      if (!gate || gate.hidden) return;
      const focusables = [...gate.querySelectorAll('input:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')]
        .filter((el) => !el.hidden && el.getClientRects().length > 0);
      if (!focusables.length) return;
      const idx = focusables.indexOf(document.activeElement);
      const next = ev.shiftKey
        ? (idx <= 0 ? focusables.length - 1 : idx - 1)
        : (idx < 0 || idx >= focusables.length - 1 ? 0 : idx + 1);
      ev.preventDefault();
      focusables[next].focus();
    }, true);

    // Cross-tab logout/login sync + bfcache restore protection.
    window.addEventListener('storage', (ev) => {
      if (!ev || suppressStorageLock) return;
      const k = ev.key || '';
      if (k === 'lsa-e2e') {
        if (isBypassed()) unlock(currentUser);
        else refreshSession('e2e-off');
        return;
      }
      if (k === LOGOUT_PING_KEY || (/^sb-.*-auth-token/i.test(k) && !ev.newValue)) {
        currentUser = null;
        if (global.LSABilling && typeof global.LSABilling.refreshEntitlements === 'function') {
          try { global.LSABilling.refreshEntitlements(); } catch (_) {}
        }
        handleUserState(null, 'signout');
        return;
      }
      if (/^sb-.*-auth-token/i.test(k) && ev.newValue) {
        refreshSession('storage-login');
      }
    });

    window.addEventListener('pageshow', () => {
      if (!isBypassed() && !hasStoredSessionToken() && !currentUser) {
        lock();
      } else {
        refreshSession('pageshow');
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (!isBypassed() && !hasStoredSessionToken() && !(global.supabase && currentUser)) {
        handleUserState(null, 'signout');
      }
    });
  }

  function init() {
    if (typeof document === 'undefined') return Promise.resolve(null);
    bindGlobalGuards();
    ensureGateElement();
    updateSignOutButton();

    if (!isBypassed()) {
      // Lock immediately on boot unless a valid local session token already exists
      // (getSession() still validates asynchronously right after).
      if (!hasStoredSessionToken()) {
        lock();
      }
    }

    if (initPromise) return initPromise;
    initPromise = refreshSession('init');
    return initPromise;
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => init(), { once: true });
    } else {
      init();
    }
  }

  const api = {
    DEFAULT_SUPABASE_URL,
    DEFAULT_SUPABASE_ANON_KEY,
    OAUTH_PROVIDERS,
    supaConfig,
    isBypassed,
    isLocked: () => locked && !isBypassed(),
    getUser: () => currentUser,
    getSupabaseClient,
    clearLocalAuthState,
    closeAllAppPopups,
    renderGate,
    lock,
    unlock,
    updateSignOutButton,
    refreshSession,
    signOut,
    init
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.LSAAuthGate = api;
})(typeof window !== 'undefined' ? window : globalThis);
