/* The Last Sysadmin — Subscription Pricing, Account Billing, Entitlements & Legal UI
 * Shared across all 5 workspaces (Linux, Network, SQL, Automation, AI Security)
 * and exportable under CommonJS for Node.js unit testing. */
(function (global) {
  'use strict';

  const DEFAULT_SUPABASE_URL = 'https://yhzefqoplunmseuwcwku.supabase.co';
  const DEFAULT_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InloemVmcW9wbHVubXNldXdjd2t1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMyNDM0NTQsImV4cCI6MjEwODgxOTQ1NH0.5CWs0AtbFtrAYOYiPjgKfvWivAMPeXGXSzOblZMCS3c';

  const PLANS = [
    {
      id: 'free',
      tier: 'free',
      name: 'Starter',
      tagline: '14-day full-access trial, then core labs free',
      priceMonthly: 0,
      priceAnnual: 0,
      intervalLabel: '14-day trial · Free after',
      aiMonthlyLimit: 10,
      seatLimit: 1,
      badge: '14-day trial',
      features: [
        '14-day full-access trial from first login (everything unlocked, no card required)',
        'Core hands-on labs across all 5 sysadmin workspaces after trial',
        'Local browser save + JSON export/import backup',
        '10 AI assistant requests / month after trial (500 during trial)'
      ]
    },
    {
      id: 'pro_monthly',
      tier: 'pro',
      name: 'Pro Monthly',
      tagline: 'Full exam prep & cross-device sync',
      priceMonthly: 15,
      priceAnnual: 180,
      intervalLabel: '$15 / month',
      aiMonthlyLimit: 300,
      seatLimit: 1,
      features: [
        'Full 1,600+ question exam banks across Linux, Network, SQL, Automation & AI Security',
        'Unlimited timed mock exams & domain mastery reports',
        'Skill Portfolio export & full exam mastery analytics',
        'Classroom scenario & authored-mission creator tools',
        '300 AI assistant requests / month'
      ]
    },
    {
      id: 'pro_annual',
      tier: 'pro',
      name: 'Pro Annual',
      tagline: 'Save 33% on yearly certification prep',
      priceMonthly: 10,
      priceAnnual: 120,
      intervalLabel: '$120 / year ($10/mo)',
      aiMonthlyLimit: 300,
      seatLimit: 1,
      badge: 'Save 33%',
      features: [
        'Everything in Pro Monthly for 12 months',
        'Full 1,600+ question exam banks & timed mocks',
        'Skill Portfolio export & full exam mastery analytics',
        '300 AI assistant requests / month'
      ]
    },
    {
      id: 'team',
      tier: 'team',
      name: 'Team & Classroom',
      tagline: 'Cohorts, bootcamps & IT teams',
      priceMonthly: 49,
      priceAnnual: 588,
      intervalLabel: '$49 / month · 25 seats',
      aiMonthlyLimit: 500,
      seatLimit: 25,
      features: [
        'Everything in Pro for instructors + 25 student/team seats',
        'Custom scenario assignments, reflection & evidence review',
        'Join-code & email roster management',
        '500 AI assistant requests / month per seat'
      ]
    }
  ];

  const ENTITLEMENT_CACHE_KEY = 'lsa-entitlements-v1';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function defaultEntitlements(authenticated) {
    return {
      authenticated: Boolean(authenticated),
      tier: 'free',
      plan_id: 'free',
      status: 'none',
      seat_limit: 1,
      current_period_end: null,
      cancel_at_period_end: false,
      trial_active: false,
      trial_expired: false,
      trial_started_at: null,
      trial_ends_at: null,
      trial_days_remaining: 0,
      ai_used_this_month: 0,
      ai_monthly_limit: 10,
      features: {
        full_exam_banks: false,
        cloud_sync: Boolean(authenticated),
        ai_assist: Boolean(authenticated),
        teacher_authoring: false,
        team_seats: false
      }
    };
  }

  function computeDaysRemaining(isoDate) {
    if (!isoDate) return 0;
    const ms = new Date(isoDate).getTime() - Date.now();
    if (!Number.isFinite(ms) || ms <= 0) return 0;
    return Math.max(1, Math.ceil(ms / 86400000));
  }

  function normalizeEntitlements(raw, authenticatedFallback) {
    const base = defaultEntitlements(Boolean((raw && raw.authenticated) || authenticatedFallback));
    if (!raw || typeof raw !== 'object') return base;
    const tier = raw.tier === 'team' || raw.tier === 'pro' ? raw.tier : 'free';
    const planId = typeof raw.plan_id === 'string' && raw.plan_id ? raw.plan_id : 'free';
    const status = typeof raw.status === 'string' && raw.status ? raw.status : 'none';
    const trialEndsAt = raw.trial_ends_at || null;
    const trialStartedAt = raw.trial_started_at || null;
    const trialActive = Boolean(raw.trial_active) && (!trialEndsAt || new Date(trialEndsAt).getTime() > Date.now());
    const trialExpired = !trialActive && (Boolean(raw.trial_expired) || (Boolean(trialEndsAt) && new Date(trialEndsAt).getTime() <= Date.now() && tier === 'free'));
    const trialDaysRemaining = trialActive
      ? (Number.isFinite(Number(raw.trial_days_remaining)) && Number(raw.trial_days_remaining) > 0
          ? Math.floor(Number(raw.trial_days_remaining))
          : computeDaysRemaining(trialEndsAt))
      : 0;
    const effectiveTier = trialActive ? 'team' : tier;
    const aiLimit = Number.isFinite(Number(raw.ai_monthly_limit))
      ? Math.max(0, Number(raw.ai_monthly_limit))
      : (effectiveTier === 'team' ? 500 : effectiveTier === 'pro' ? 300 : 10);
    const aiUsed = Number.isFinite(Number(raw.ai_used_this_month))
      ? Math.max(0, Number(raw.ai_used_this_month))
      : 0;
    const feats = raw.features && typeof raw.features === 'object' ? raw.features : {};
    return {
      authenticated: Boolean(raw.authenticated || authenticatedFallback),
      userId: typeof raw.userId === 'string' ? raw.userId : null,
      email: typeof raw.email === 'string' ? raw.email : null,
      tier: effectiveTier,
      plan_id: trialActive && planId === 'free' ? 'trial_14d' : planId,
      status: trialActive && status === 'none' ? 'trialing' : status,
      seat_limit: Math.max(1, Number(raw.seat_limit) || (effectiveTier === 'team' ? 25 : 1)),
      current_period_end: raw.current_period_end || (trialActive ? trialEndsAt : null),
      cancel_at_period_end: Boolean(raw.cancel_at_period_end),
      trial_active: trialActive,
      trial_expired: trialExpired,
      trial_started_at: trialStartedAt,
      trial_ends_at: trialEndsAt,
      trial_days_remaining: trialDaysRemaining,
      ai_used_this_month: aiUsed,
      ai_monthly_limit: aiLimit,
      migrationPending: Boolean(raw.migrationPending),
      features: {
        full_exam_banks: trialActive || (typeof feats.full_exam_banks === 'boolean' ? feats.full_exam_banks : effectiveTier !== 'free'),
        cloud_sync: trialActive || (typeof feats.cloud_sync === 'boolean' ? feats.cloud_sync : Boolean(raw.authenticated || authenticatedFallback)),
        ai_assist: trialActive || (typeof feats.ai_assist === 'boolean' ? feats.ai_assist : Boolean(raw.authenticated || authenticatedFallback)),
        teacher_authoring: trialActive || (typeof feats.teacher_authoring === 'boolean' ? feats.teacher_authoring : effectiveTier !== 'free'),
        team_seats: trialActive || (typeof feats.team_seats === 'boolean' ? feats.team_seats : effectiveTier === 'team')
      }
    };
  }

  function hasFeature(entitlements, featureName) {
    const ent = normalizeEntitlements(entitlements, entitlements && entitlements.authenticated);
    return Boolean(ent.features && ent.features[featureName]);
  }

  function formatPlanLabel(entitlements) {
    const ent = normalizeEntitlements(entitlements, entitlements && entitlements.authenticated);
    if (ent.trial_active) return '14-day Trial';
    if (ent.plan_id === 'access_full_app') return 'Full Access Grant';
    if (ent.tier === 'team') return 'Team';
    if (ent.tier === 'pro') return ent.plan_id === 'pro_annual' ? 'Pro Annual' : 'Pro';
    return 'Starter';
  }

  function formatExpiryDate(isoDate) {
    if (!isoDate) return '—';
    const d = new Date(isoDate);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  }

  function formatTrialSummary(entitlements) {
    const ent = normalizeEntitlements(entitlements, entitlements && entitlements.authenticated);
    if (ent.trial_active) {
      const days = ent.trial_days_remaining || 1;
      return `14-day full-access trial · expires ${formatExpiryDate(ent.trial_ends_at)} (${days} day${days === 1 ? '' : 's'} left)`;
    }
    if (ent.plan_id === 'access_full_app' && ent.current_period_end) {
      return `Full Access Grant · expires ${formatExpiryDate(ent.current_period_end)}`;
    }
    if (ent.trial_expired && ent.tier === 'free') {
      return `14-day trial ended ${formatExpiryDate(ent.trial_ends_at)} · Starter (Free) plan`;
    }
    if (ent.tier !== 'free' && ent.current_period_end) {
      return `${formatPlanLabel(ent)} · ${ent.cancel_at_period_end ? 'ends' : 'renews'} ${formatExpiryDate(ent.current_period_end)}`;
    }
    return formatPlanLabel(ent);
  }

  function isTrustedStripeRedirectUrl(rawUrl) {
    try {
      const parsed = new URL(String(rawUrl || ''));
      return parsed.protocol === 'https:' && (/^checkout\.stripe\.com$/i.test(parsed.hostname) || /^billing\.stripe\.com$/i.test(parsed.hostname));
    } catch (_) {
      return false;
    }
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

  let sbLoadPromise = null;
  function loadSupabaseSdk() {
    if (global.supabase && global.supabase.createClient) return Promise.resolve();
    if (sbLoadPromise) return sbLoadPromise;
    if (typeof document === 'undefined') return Promise.resolve();
    sbLoadPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0';
      s.onload = resolve;
      s.onerror = () => { sbLoadPromise = null; reject(new Error('Could not load account client.')); };
      document.head.appendChild(s);
    });
    return sbLoadPromise;
  }

  let sbClient = null;
  let authListenerBound = false;
  async function getSupabaseClient() {
    if (typeof window !== 'undefined' && global.LSAAuthGate && typeof global.LSAAuthGate.getSupabaseClient === 'function') {
      sbClient = await global.LSAAuthGate.getSupabaseClient();
      if (sbClient && !authListenerBound && sbClient.auth && typeof sbClient.auth.onAuthStateChange === 'function') {
        authListenerBound = true;
        sbClient.auth.onAuthStateChange(() => {
          refreshEntitlements();
        });
      }
      return sbClient;
    }
    const cfg = supaConfig();
    if (!cfg || typeof window === 'undefined') return null;
    if (sbClient) return sbClient;
    try { await loadSupabaseSdk(); } catch (_) { return null; }
    if (!(global.supabase && global.supabase.createClient)) return null;
    sbClient = global.supabase.createClient(cfg.url, cfg.key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    if (!authListenerBound && sbClient.auth && typeof sbClient.auth.onAuthStateChange === 'function') {
      authListenerBound = true;
      sbClient.auth.onAuthStateChange(() => {
        refreshEntitlements();
      });
    }
    return sbClient;
  }

  let lastSessionUser = null;
  async function getSessionInfo() {
    const sb = await getSupabaseClient();
    if (!sb) { lastSessionUser = null; return { sb: null, session: null, user: null }; }
    try {
      const { data } = await sb.auth.getSession();
      const session = data && data.session ? data.session : null;
      lastSessionUser = session ? session.user : null;
      return { sb, session, user: lastSessionUser };
    } catch (_) {
      lastSessionUser = null;
      return { sb, session: null, user: null };
    }
  }

  let currentEntitlements = defaultEntitlements(false);
  let serverCatalog = null;
  let lastFocusBeforeModal = null;
  let billingTab = 'plans';
  let billingCycle = 'annual';
  let billingFlash = '';

  function readCachedEntitlements() {
    try {
      const raw = localStorage.getItem(ENTITLEMENT_CACHE_KEY);
      if (!raw) return null;
      return normalizeEntitlements(JSON.parse(raw), false);
    } catch (_) {
      return null;
    }
  }

  function writeCachedEntitlements(ent) {
    try {
      localStorage.setItem(ENTITLEMENT_CACHE_KEY, JSON.stringify(ent));
    } catch (_) {}
  }

  function apiAvailable() {
    if (typeof window === 'undefined' || !window.location) return false;
    return window.location.protocol === 'http:' || window.location.protocol === 'https:';
  }

  // Where the billing API lives. A page served by the Node server on this machine
  // (server.js) has /api/billing; every other http(s) host, such as GitHub Pages, uses
  // the Supabase Edge Function supabase/functions/billing-api.
  function billingApi(route) {
    const host = (typeof window !== 'undefined' && window.location && window.location.hostname) || '';
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(host)) return '/api/billing/' + route;
    const cfg = supaConfig();
    return cfg ? `${cfg.url}/functions/v1/billing-api/${route}` : '';
  }
  function billingHeaders(extra) {
    const cfg = supaConfig();
    return Object.assign({ Accept: 'application/json' }, cfg ? { apikey: cfg.key } : {}, extra || {});
  }

  async function fetchServerCatalog() {
    if (!apiAvailable()) return null;
    try {
      const url = billingApi('plans');
      if (!url) return null;
      const res = await fetch(url, { headers: billingHeaders() });
      if (!res.ok) return null;
      serverCatalog = await res.json();
      return serverCatalog;
    } catch (_) {
      return null;
    }
  }

  function notifyEntitlementsChanged() {
    updateBillingTriggers();
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('lsa:entitlements', { detail: currentEntitlements }));
    }
  }

  async function refreshEntitlements() {
    const { sb, session, user } = await getSessionInfo();
    if (!session || !session.access_token) {
      currentEntitlements = defaultEntitlements(false);
      try { localStorage.removeItem(ENTITLEMENT_CACHE_KEY); } catch (_) {}
      notifyEntitlementsChanged();
      return currentEntitlements;
    }

    if (apiAvailable() && billingApi('entitlements').startsWith('/')) {
      try {
        const res = await fetch('/api/billing/entitlements', {
          headers: { Authorization: `Bearer ${session.access_token}` }
        });
        if (res.ok) {
          const data = await res.json();
          currentEntitlements = normalizeEntitlements({ ...data, email: data.email || (user && user.email) }, true);
          writeCachedEntitlements(currentEntitlements);
          notifyEntitlementsChanged();
          return currentEntitlements;
        }
      } catch (_) {}
    }

    // Static hosting fallback (e.g. GitHub Pages): query Supabase RPC directly with user JWT.
    if (sb) {
      try {
        const { data, error } = await sb.rpc('get_my_entitlements');
        if (!error && data) {
          currentEntitlements = normalizeEntitlements({ ...data, email: user && user.email }, true);
          writeCachedEntitlements(currentEntitlements);
          notifyEntitlementsChanged();
          return currentEntitlements;
        }
      } catch (_) {}
    }

    currentEntitlements = defaultEntitlements(true);
    if (user && user.email) currentEntitlements.email = user.email;
    notifyEntitlementsChanged();
    return currentEntitlements;
  }

  function updateBillingTriggers() {
    if (typeof document === 'undefined') return;
    const label = formatPlanLabel(currentEntitlements);
    const paid = currentEntitlements.tier !== 'free';
    const trialDays = currentEntitlements.trial_days_remaining || 0;
    const tip = currentEntitlements.trial_active
      ? `14-day full-access trial · expires ${formatExpiryDate(currentEntitlements.trial_ends_at)}`
      : (currentEntitlements.trial_expired && currentEntitlements.tier === 'free'
          ? `14-day free trial ended ${formatExpiryDate(currentEntitlements.trial_ends_at)}`
          : 'Subscription plans, billing and legal information');
    document.querySelectorAll('#btnBilling, [data-open-billing]').forEach((el) => {
      if (el.dataset.compactBadge === '1') {
        el.textContent = currentEntitlements.trial_active
          ? `★ Trial (${trialDays}d)`
          : (paid ? `★ ${label}` : '★ Plans');
      } else {
        el.textContent = currentEntitlements.trial_active
          ? `★ Trial: ${trialDays}d left`
          : (paid ? `★ Plan: ${label}` : '★ Plans & upgrade');
      }
      el.title = tip;
      el.classList.toggle('on', paid);
    });
  }

  function injectStyles() {
    if (typeof document === 'undefined' || document.getElementById('lsaBillingStyles')) return;
    const style = document.createElement('style');
    style.id = 'lsaBillingStyles';
    style.textContent = `
#lsaBillingOverlay{position:fixed;inset:0;z-index:2500;background:rgba(6,10,16,.8);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto}
#lsaBillingOverlay[hidden]{display:none}
.lsa-b-modal{position:relative;width:min(860px,100%);max-height:90vh;max-height:90dvh;overflow:auto;background:var(--panel,#151c27);color:var(--ink,#e3e8f0);border:1px solid var(--line,#273244);border-radius:14px;padding:20px 22px;box-shadow:0 24px 70px rgba(0,0,0,.55);font-family:var(--f-body,system-ui,sans-serif)}
.lsa-b-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:14px}
.lsa-b-head h2{margin:0;font-family:var(--f-display,inherit);font-size:22px;line-height:1.2}
.lsa-b-sub{margin:4px 0 0;color:var(--muted,#8e9ab0);font-size:13px}
.lsa-b-x{background:transparent;border:1px solid var(--line,#273244);border-radius:8px;color:var(--muted,#8e9ab0);font-size:20px;line-height:1;padding:4px 10px;cursor:pointer}
.lsa-b-x:hover{color:var(--ink,#e3e8f0);border-color:var(--muted,#8e9ab0)}
.lsa-b-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 16px;padding:4px;background:var(--raise,#1b2432);border:1px solid var(--line,#273244);border-radius:10px}
.lsa-b-tabs button{border:0;border-radius:7px;background:transparent;color:var(--muted,#8e9ab0);padding:7px 12px;font:600 13px var(--f-body,inherit);cursor:pointer}
.lsa-b-tabs button[aria-selected="true"]{background:var(--amber,#f2b04b);color:var(--on-amber,#1d1508)}
.lsa-b-cycle{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:0 0 14px}
.lsa-b-cycle button{border:1px solid var(--line,#273244);border-radius:7px;background:var(--raise,#1b2432);color:var(--ink,#e3e8f0);padding:6px 11px;font:600 12.5px var(--f-body,inherit);cursor:pointer}
.lsa-b-cycle button[aria-pressed="true"]{border-color:var(--amber,#f2b04b);background:color-mix(in srgb,var(--amber,#f2b04b) 18%,var(--raise,#1b2432));color:var(--amber,#f2b04b)}
.lsa-b-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.lsa-b-card{display:flex;flex-direction:column;gap:10px;padding:14px;border:1px solid var(--line,#273244);border-radius:10px;background:var(--raise,#1b2432);min-width:0}
.lsa-b-card.featured{border-color:var(--amber,#f2b04b)}
.lsa-b-card.current{border-color:var(--green,#78d39f)}
.lsa-b-card h3{margin:0;font-family:var(--f-display,inherit);font-size:17px;display:flex;align-items:center;justify-content:space-between;gap:8px}
.lsa-b-badge{font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;padding:2px 7px;border-radius:6px;background:color-mix(in srgb,var(--amber,#f2b04b) 20%,transparent);color:var(--amber,#f2b04b);border:1px solid color-mix(in srgb,var(--amber,#f2b04b) 45%,transparent)}
.lsa-b-card.current .lsa-b-badge{background:color-mix(in srgb,var(--green,#78d39f) 18%,transparent);color:var(--green,#78d39f);border-color:color-mix(in srgb,var(--green,#78d39f) 45%,transparent)}
.lsa-b-price{font-family:var(--f-display,inherit);font-size:26px;font-weight:700;line-height:1.1}
.lsa-b-price small{font-size:12.5px;font-weight:500;color:var(--muted,#8e9ab0)}
.lsa-b-card ul{margin:0;padding-left:18px;display:grid;gap:5px;font-size:12.5px;color:var(--ink,#e3e8f0);flex:1}
.lsa-b-box{padding:14px;border:1px solid var(--line,#273244);border-radius:10px;background:var(--raise,#1b2432);margin-bottom:12px}
.lsa-b-meter{height:8px;border-radius:6px;background:var(--panel,#151c27);border:1px solid var(--line,#273244);overflow:hidden;margin:8px 0}
.lsa-b-meter>span{display:block;height:100%;background:var(--green,#78d39f)}
.lsa-b-flash{padding:10px 12px;border-radius:8px;border:1px solid var(--line,#273244);background:var(--raise,#1b2432);font-size:13px;margin-bottom:12px}
.lsa-b-flash.ok{border-color:var(--green,#78d39f);color:var(--green,#78d39f)}
.lsa-b-flash.warn{border-color:var(--amber,#f2b04b);color:var(--ink,#e3e8f0)}
.lsa-b-flash.err{border-color:var(--red,#ff8471);color:var(--red,#ff8471)}
.lsa-b-authgrid{display:grid;gap:8px;margin:10px 0}
.lsa-b-authgrid input{width:100%;box-sizing:border-box;padding:8px 10px;border:1px solid var(--line,#273244);border-radius:7px;background:var(--panel,#151c27);color:var(--ink,#e3e8f0);font:inherit}
.lsa-b-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.lsa-b-foot{margin-top:14px;padding-top:12px;border-top:1px solid var(--line,#273244);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;font-size:12px;color:var(--muted,#8e9ab0)}
.lsa-b-legal h3{margin:12px 0 6px;font-size:15px;color:var(--amber,#f2b04b)}
.lsa-b-legal p,.lsa-b-legal li{font-size:13px;line-height:1.55;color:var(--ink,#e3e8f0)}
@media(max-width:740px){.lsa-b-grid{grid-template-columns:1fr}.lsa-b-modal{padding:15px}}
`;
    document.head.appendChild(style);
  }

  function modalFocusable(root) {
    return [...root.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]
      .filter((el) => !el.hidden && el.getClientRects().length > 0);
  }

  function ensureOverlay() {
    injectStyles();
    let overlay = document.getElementById('lsaBillingOverlay');
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.id = 'lsaBillingOverlay';
    overlay.hidden = true;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'lsaBillingTitle');
    overlay.innerHTML = '<div class="lsa-b-modal"><div id="lsaBillingBody"></div></div>';
    document.body.appendChild(overlay);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (overlay.hidden) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeModal();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = modalFocusable(overlay);
      if (!items.length) return;
      const idx = items.indexOf(document.activeElement);
      const next = e.shiftKey
        ? (idx <= 0 ? items.length - 1 : idx - 1)
        : (idx < 0 || idx === items.length - 1 ? 0 : idx + 1);
      e.preventDefault();
      items[next].focus();
    }, true);
    return overlay;
  }

  function closeModal() {
    const overlay = document.getElementById('lsaBillingOverlay');
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true;
    if (lastFocusBeforeModal && lastFocusBeforeModal.isConnected) {
      try { lastFocusBeforeModal.focus({ preventScroll: true }); } catch (_) {}
    }
    lastFocusBeforeModal = null;
  }

  async function startCheckout(planId) {
    billingFlash = '';
    const { session } = await getSessionInfo();
    if (!session || !session.access_token) {
      billingTab = 'account';
      billingFlash = JSON.stringify({ kind: 'warn', text: 'Sign in or create a free account first so your subscription links to your profile.' });
      await renderModal();
      return { ok: false, reason: 'auth_required' };
    }
    if (!apiAvailable()) {
      billingFlash = JSON.stringify({ kind: 'warn', text: 'Checkout needs the page to be opened over http(s), not as a local file.' });
      await renderModal();
      return { ok: false, reason: 'offline' };
    }
    try {
      const returnPath = (window.location.pathname || '/') + (window.location.search || '');
      const resp = await fetch(billingApi('checkout'), {
        method: 'POST',
        headers: billingHeaders({
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`
        }),
        body: JSON.stringify({ planId, returnPath })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.url) {
        billingFlash = JSON.stringify({ kind: data.setupRequired ? 'warn' : 'err', text: data.error || 'Could not start Stripe Checkout.' });
        await renderModal();
        return { ok: false, error: data.error };
      }
      if (!isTrustedStripeRedirectUrl(data.url)) {
        billingFlash = JSON.stringify({ kind: 'err', text: 'Blocked untrusted checkout redirect URL.' });
        await renderModal();
        return { ok: false, reason: 'untrusted_url' };
      }
      window.location.assign(data.url);
      return { ok: true, url: data.url };
    } catch (_) {
      billingFlash = JSON.stringify({ kind: 'err', text: 'Unable to reach billing server.' });
      await renderModal();
      return { ok: false };
    }
  }

  async function openPortal() {
    billingFlash = '';
    const { session } = await getSessionInfo();
    if (!session || !session.access_token) {
      billingTab = 'account';
      billingFlash = JSON.stringify({ kind: 'warn', text: 'Sign in first to manage your billing details.' });
      await renderModal();
      return { ok: false };
    }
    if (!apiAvailable()) {
      billingFlash = JSON.stringify({ kind: 'warn', text: 'The billing portal needs the page to be opened over http(s), not as a local file.' });
      await renderModal();
      return { ok: false };
    }
    try {
      const returnPath = (window.location.pathname || '/') + (window.location.search || '');
      const resp = await fetch(billingApi('portal'), {
        method: 'POST',
        headers: billingHeaders({
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`
        }),
        body: JSON.stringify({ returnPath })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.url) {
        billingFlash = JSON.stringify({ kind: 'warn', text: data.error || 'Billing portal unavailable.' });
        await renderModal();
        return { ok: false };
      }
      if (!isTrustedStripeRedirectUrl(data.url)) {
        billingFlash = JSON.stringify({ kind: 'err', text: 'Blocked untrusted portal redirect URL.' });
        await renderModal();
        return { ok: false };
      }
      window.location.assign(data.url);
      return { ok: true };
    } catch (_) {
      billingFlash = JSON.stringify({ kind: 'err', text: 'Unable to reach billing portal.' });
      await renderModal();
      return { ok: false };
    }
  }

  function renderFlashHtml() {
    if (!billingFlash) return '';
    try {
      const f = JSON.parse(billingFlash);
      const cls = f.kind === 'ok' ? 'ok' : f.kind === 'err' ? 'err' : 'warn';
      return `<div class="lsa-b-flash ${cls}" role="status">${esc(f.text)}</div>`;
    } catch (_) {
      return '';
    }
  }

  function renderModal() {
    const overlay = ensureOverlay();
    const container = document.getElementById('lsaBillingBody');
    if (!container) return;

    const activeEl = document.activeElement instanceof HTMLElement && overlay.contains(document.activeElement)
      ? document.activeElement
      : null;
    const focusSelector = activeEl
      ? (activeEl.id ? `#${activeEl.id}`
        : activeEl.dataset && activeEl.dataset.billingTab ? `[data-billing-tab="${activeEl.dataset.billingTab}"]`
        : activeEl.dataset && activeEl.dataset.cycle ? `[data-cycle="${activeEl.dataset.cycle}"]`
        : activeEl.dataset && activeEl.dataset.checkoutPlan ? `[data-checkout-plan="${activeEl.dataset.checkoutPlan}"]`
        : null)
      : null;

    const ent = currentEntitlements;
    const user = lastSessionUser;
    const proPlan = billingCycle === 'annual'
      ? PLANS.find((p) => p.id === 'pro_annual')
      : PLANS.find((p) => p.id === 'pro_monthly');
    const freePlan = PLANS.find((p) => p.id === 'free');
    const teamPlan = PLANS.find((p) => p.id === 'team');
    const cards = [freePlan, proPlan, teamPlan];

    const aiPct = Math.min(100, Math.round((ent.ai_used_this_month / Math.max(1, ent.ai_monthly_limit)) * 100));
    const checkoutNote = serverCatalog && serverCatalog.checkoutReady === false
      ? 'Paid checkout is currently unavailable in this preview environment.'
      : 'Payments are processed securely by Stripe. Cancel anytime in one click.';

    const trialStatusBanner = ent.trial_active
      ? `<div class="lsa-b-flash ok" id="lsaTrialBanner" role="status"><b>14-day full-access trial active:</b> You have full access to everything across all 5 workspaces until <b>${esc(formatExpiryDate(ent.trial_ends_at))}</b> (${ent.trial_days_remaining} day${ent.trial_days_remaining === 1 ? '' : 's'} remaining).</div>`
      : ent.trial_expired && ent.tier === 'free'
        ? `<div class="lsa-b-flash warn" id="lsaTrialBanner" role="status"><b>14-day free trial ended:</b> Your trial expired on <b>${esc(formatExpiryDate(ent.trial_ends_at))}</b>. Upgrade below to unlock full exam banks, classroom authoring, and higher AI quotas.</div>`
        : !user
          ? `<div class="lsa-b-flash warn" id="lsaTrialBanner"><b>14-day free trial from first login:</b> Sign in or create a free account to unlock full access to everything for 14 days (no card required).</div>`
          : '';

    let bodyHtml = '';
    if (billingTab === 'plans') {
      bodyHtml = `
        ${trialStatusBanner}
        <div class="lsa-b-cycle" role="group" aria-label="Billing interval">
          <button type="button" data-cycle="annual" aria-pressed="${billingCycle === 'annual'}">Annual billing (Save 33%)</button>
          <button type="button" data-cycle="monthly" aria-pressed="${billingCycle === 'monthly'}">Monthly billing</button>
          <span class="lsa-b-sub" style="margin:0">Current plan: <b>${esc(formatPlanLabel(ent))}</b></span>
        </div>
        <div class="lsa-b-grid">
          ${cards.map((plan) => {
            const isCurrent = !ent.trial_active && ent.tier === plan.tier && (plan.tier !== 'pro' || ent.plan_id === plan.id);
            const isFeatured = plan.tier === 'pro';
            const badge = isCurrent ? 'Current' : (ent.trial_active && plan.id === 'free' ? 'After trial' : (plan.badge || ''));
            const priceText = plan.priceMonthly === 0 ? '$0' : `$${plan.priceMonthly}`;
            const subPrice = plan.id === 'pro_annual'
              ? '/ mo · billed $120/yr'
              : plan.priceMonthly === 0 ? 'after 14-day trial' : '/ mo';
            const btnLabel = isCurrent
              ? 'Current plan'
              : (plan.id === 'free' ? (ent.trial_active ? 'Included after trial' : 'Included free') : `Upgrade to ${plan.name}`);
            return `
              <section class="lsa-b-card ${isFeatured ? 'featured' : ''} ${isCurrent ? 'current' : ''}">
                <h3><span>${esc(plan.name)}</span>${badge ? `<span class="lsa-b-badge">${esc(badge)}</span>` : ''}</h3>
                <p class="lsa-b-sub" style="margin:0">${esc(plan.tagline)}</p>
                <div class="lsa-b-price">${esc(priceText)} <small>${esc(subPrice)}</small></div>
                <ul>${plan.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
                <button type="button" class="btn ${isFeatured && !isCurrent ? 'primary' : ''}" data-checkout-plan="${esc(plan.id)}" ${isCurrent || plan.id === 'free' ? 'disabled' : ''}>${esc(btnLabel)}</button>
              </section>
            `;
          }).join('')}
        </div>`;
    } else if (billingTab === 'account') {
      const savedEmail = (() => { try { return localStorage.getItem('lsa-auth-email') || ''; } catch (_) { return ''; } })();
      const statusText = ent.trial_active
        ? `14-day Full-Access Trial · ${ent.trial_days_remaining} day${ent.trial_days_remaining === 1 ? '' : 's'} left (all features unlocked)`
        : ent.tier === 'free'
          ? (ent.trial_expired ? 'Starter (Free · trial ended)' : 'Starter (Free)')
          : `${formatPlanLabel(ent)} · ${ent.status}${ent.cancel_at_period_end ? ' (cancels at period end)' : ''}`;
      const periodText = ent.current_period_end
        ? formatExpiryDate(ent.current_period_end)
        : '—';
      const trialHtml = ent.trial_active
        ? `<p style="margin:0 0 6px" id="lsaTrialDates"><b>Trial started:</b> ${esc(formatExpiryDate(ent.trial_started_at))}<br><b>Trial expires:</b> ${esc(formatExpiryDate(ent.trial_ends_at))} (${ent.trial_days_remaining} day${ent.trial_days_remaining === 1 ? '' : 's'} remaining)</p>`
        : ent.trial_expired && ent.trial_ends_at
          ? `<p style="margin:0 0 6px" id="lsaTrialDates"><b>Trial ended:</b> ${esc(formatExpiryDate(ent.trial_ends_at))}</p>`
          : `<p style="margin:0 0 10px"><b>Current period ends:</b> ${esc(periodText)}</p>`;
      bodyHtml = `
        <div class="lsa-b-box">
          <h3 style="margin:0 0 8px">Subscription status</h3>
          <p style="margin:0 0 6px"><b>Account:</b> ${user ? esc(user.email || user.id) : (ent.email ? esc(ent.email) : 'Not signed in (local browser mode)')}</p>
          <p style="margin:0 0 6px"><b>Plan:</b> ${esc(statusText)}${ent.tier === 'team' ? ` · ${ent.seat_limit} seats` : ''}</p>
          ${trialHtml}
          <p style="margin:0 0 4px"><b>AI learning assistant quota:</b> ${ent.ai_used_this_month} / ${ent.ai_monthly_limit} requests this month</p>
          <div class="lsa-b-meter" role="progressbar" aria-label="Monthly AI quota usage" aria-valuemin="0" aria-valuemax="${ent.ai_monthly_limit}" aria-valuenow="${ent.ai_used_this_month}"><span style="width:${aiPct}%"></span></div>
          <div class="lsa-b-row" style="margin-top:10px">
            <button type="button" class="btn primary" id="lsaBillingPortalBtn" ${!user ? 'disabled' : ''}>Manage subscription &amp; invoices</button>
            <button type="button" class="btn" id="lsaBillingRefreshBtn">Refresh status</button>
            ${user ? '<button type="button" class="btn" id="lsaBillingSignOutBtn">Sign out</button>' : ''}
          </div>
        </div>
        ${user ? '' : `
          <div class="lsa-b-box">
            <h3 style="margin:0 0 6px">Sign in or create an account</h3>
            <p class="lsa-b-sub" style="margin:0 0 8px">Start your 14-day full-access trial on first login, sync progress across devices, and manage subscriptions across all 5 workspaces.</p>
            <div class="lsa-b-authgrid">
              <input id="lsaAuthEmail" type="email" placeholder="you@example.com" value="${esc(savedEmail)}" autocomplete="email" aria-label="Email">
              <input id="lsaAuthPass" type="password" placeholder="Password (min 6 characters)" autocomplete="current-password" aria-label="Password">
            </div>
            <div class="lsa-b-row">
              <button type="button" class="btn primary" id="lsaAuthSigninBtn">Sign in</button>
              <button type="button" class="btn" id="lsaAuthSignupBtn">Create account</button>
              <button type="button" class="btn" id="lsaAuthMagicBtn">Email magic link</button>
            </div>
          </div>
        `}`;
    } else {
      bodyHtml = `
        <div class="lsa-b-box lsa-b-legal">
          <h3>Terms of Service &amp; Subscription Billing</h3>
          <p>The Last Sysadmin provides simulated Linux, Network, SQL, Automation, and AI Security training labs. New accounts receive a <b>14-day full-access free trial</b> starting on first sign-in with no payment card required. After 14 days, accounts automatically revert to the Starter (Free) tier unless you choose a paid subscription.</p>
          <p>Paid subscriptions (Pro Monthly, Pro Annual, and Team &amp; Classroom) renew automatically unless canceled before the end of the billing period. You can cancel, switch intervals, or update payment details anytime via <b>Manage subscription &amp; invoices</b>.</p>
          <h3>14-Day Refund Policy</h3>
          <p>If a Pro or Team subscription does not meet your needs within 14 days of your initial purchase, request a full refund through the billing contact or customer portal.</p>
          <h3>Privacy &amp; Data Handling</h3>
          <ul>
            <li><b>Local simulation:</b> Terminal, SQL (PGlite), Python (Pyodide), and network lab commands execute inside your browser and do not modify your computer or real infrastructure.</li>
            <li><b>Account &amp; cloud sync (optional):</b> Signed-in progress, classroom rosters, and reflections are stored in Supabase with strict Row Level Security so only you (and your enrolled instructors where applicable) can access them.</li>
            <li><b>Payments:</b> Card numbers and billing methods are handled directly by Stripe and are never stored by The Last Sysadmin.</li>
            <li><b>AI learning assistant:</b> When you send a message in the AI assistant, your prompt and the active simulated workspace context are sent to the configured AI provider; never enter real passwords or private credentials.</li>
          </ul>
        </div>`;
    }

    container.innerHTML = `
      <div class="lsa-b-head">
        <div>
          <h2 id="lsaBillingTitle">Plans, billing &amp; legal</h2>
          <p class="lsa-b-sub">14-day full-access trial from first login across Linux, Network, SQL, Automation &amp; AI Security.</p>
        </div>
        <button type="button" class="lsa-b-x" id="lsaBillingCloseBtn" aria-label="Close">×</button>
      </div>
      <div class="lsa-b-tabs" role="tablist" aria-label="Billing sections">
        <button type="button" role="tab" data-billing-tab="plans" aria-selected="${billingTab === 'plans'}">Plans &amp; pricing</button>
        <button type="button" role="tab" data-billing-tab="account" aria-selected="${billingTab === 'account'}">Account &amp; usage</button>
        <button type="button" role="tab" data-billing-tab="legal" aria-selected="${billingTab === 'legal'}">Terms, privacy &amp; refunds</button>
      </div>
      ${renderFlashHtml()}
      ${bodyHtml}
      <div class="lsa-b-foot">
        <span>${esc(checkoutNote)}</span>
        <button type="button" class="btn" id="lsaBillingDoneBtn">Done</button>
      </div>
    `;

    container.querySelector('#lsaBillingCloseBtn')?.addEventListener('click', closeModal);
    container.querySelector('#lsaBillingDoneBtn')?.addEventListener('click', closeModal);
    container.querySelectorAll('[data-billing-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        billingTab = btn.dataset.billingTab;
        billingFlash = '';
        renderModal();
      });
    });
    container.querySelectorAll('[data-cycle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        billingCycle = btn.dataset.cycle === 'monthly' ? 'monthly' : 'annual';
        renderModal();
      });
    });
    container.querySelectorAll('[data-checkout-plan]').forEach((btn) => {
      btn.addEventListener('click', () => startCheckout(btn.dataset.checkoutPlan));
    });

    const refreshBtn = container.querySelector('#lsaBillingRefreshBtn');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', async () => {
        await refreshEntitlements();
        billingFlash = JSON.stringify({ kind: 'ok', text: `Plan status refreshed: ${formatPlanLabel(currentEntitlements)}.` });
        await renderModal();
      });
    }

    const portalBtn = container.querySelector('#lsaBillingPortalBtn');
    if (portalBtn) portalBtn.addEventListener('click', openPortal);

    const signOutBtn = container.querySelector('#lsaBillingSignOutBtn');
    if (signOutBtn) {
      signOutBtn.addEventListener('click', async () => {
        if (global.LSAAuthGate && typeof global.LSAAuthGate.signOut === 'function') {
          await global.LSAAuthGate.signOut();
        } else {
          const { sb } = await getSessionInfo();
          if (sb) { try { await sb.auth.signOut(); } catch (_) {} }
        }
        await refreshEntitlements();
        billingFlash = JSON.stringify({ kind: 'ok', text: 'Signed out.' });
        await renderModal();
      });
    }

    const handleEmailAuth = (isSignup) => async () => {
      const email = String(container.querySelector('#lsaAuthEmail')?.value || '').trim();
      const password = String(container.querySelector('#lsaAuthPass')?.value || '');
      if (!email || !email.includes('@')) {
        billingFlash = JSON.stringify({ kind: 'err', text: 'Enter a valid email address.' });
        return renderModal();
      }
      if (password.length < 6) {
        billingFlash = JSON.stringify({ kind: 'err', text: 'Password must be at least 6 characters.' });
        return renderModal();
      }
      try { localStorage.setItem('lsa-auth-email', email); } catch (_) {}
      const sb = await getSupabaseClient();
      if (!sb) {
        billingFlash = JSON.stringify({ kind: 'err', text: 'Account service unavailable.' });
        return renderModal();
      }
      const res = isSignup
        ? await sb.auth.signUp({ email, password, options: { emailRedirectTo: window.location.href.split('#')[0] } })
        : await sb.auth.signInWithPassword({ email, password });
      if (res.error) {
        billingFlash = JSON.stringify({ kind: 'err', text: res.error.message });
        return renderModal();
      }
      const ent = await refreshEntitlements();
      const trialNote = ent && ent.trial_active
        ? ` 14-day full-access trial active until ${formatExpiryDate(ent.trial_ends_at)}.`
        : '';
      billingFlash = JSON.stringify({
        kind: 'ok',
        text: isSignup && !(res.data && res.data.session)
          ? `Account created for ${email}. Check your inbox to confirm your email.`
          : `Signed in as ${email}.${trialNote}`
      });
      return renderModal();
    };

    const siBtn = container.querySelector('#lsaAuthSigninBtn');
    const suBtn = container.querySelector('#lsaAuthSignupBtn');
    const mlBtn = container.querySelector('#lsaAuthMagicBtn');
    if (siBtn) siBtn.addEventListener('click', handleEmailAuth(false));
    if (suBtn) suBtn.addEventListener('click', handleEmailAuth(true));
    if (mlBtn) {
      mlBtn.addEventListener('click', async () => {
        const email = String(container.querySelector('#lsaAuthEmail')?.value || '').trim();
        if (!email || !email.includes('@')) {
          billingFlash = JSON.stringify({ kind: 'err', text: 'Enter a valid email address.' });
          return renderModal();
        }
        try { localStorage.setItem('lsa-auth-email', email); } catch (_) {}
        const sb = await getSupabaseClient();
        if (!sb) {
          billingFlash = JSON.stringify({ kind: 'err', text: 'Account service unavailable.' });
          return renderModal();
        }
        const { error } = await sb.auth.signInWithOtp({ email, options: { emailRedirectTo: window.location.href.split('#')[0] } });
        billingFlash = JSON.stringify(error
          ? { kind: 'err', text: error.message }
          : { kind: 'ok', text: `Sign-in link sent to ${email}.` });
        return renderModal();
      });
    }

    if (focusSelector && !overlay.hidden) {
      const nextFocus = container.querySelector(focusSelector) || container.querySelector('#lsaBillingCloseBtn');
      if (nextFocus) try { nextFocus.focus({ preventScroll: true }); } catch (_) {}
    }
  }

  async function openBillingModal(tab, reason) {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('.top-menu[open]').forEach((m) => m.removeAttribute('open'));
    lastFocusBeforeModal = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    billingTab = tab === 'account' || tab === 'legal' ? tab : 'plans';
    if (reason === 'ai_quota') {
      billingFlash = JSON.stringify({ kind: 'warn', text: 'You reached your monthly AI assistant limit on the Starter plan. Upgrade to Pro or Team for 300–500 monthly requests.' });
    } else if (!billingFlash) {
      billingFlash = '';
    }
    const overlay = ensureOverlay();
    overlay.hidden = false;
    renderModal();
    const first = overlay.querySelector('#lsaBillingCloseBtn');
    if (first) try { first.focus({ preventScroll: true }); } catch (_) {}
    // Refresh in background so modal opens instantaneously without blocking on network/CDN.
    const prevKey = JSON.stringify({
      u: lastSessionUser && lastSessionUser.id,
      t: currentEntitlements.tier,
      a: currentEntitlements.ai_used_this_month,
      c: serverCatalog && serverCatalog.checkoutReady
    });
    Promise.all([fetchServerCatalog(), refreshEntitlements()]).then(() => {
      if (overlay.hidden) return;
      if (document.activeElement && overlay.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
      const nextKey = JSON.stringify({
        u: lastSessionUser && lastSessionUser.id,
        t: currentEntitlements.tier,
        a: currentEntitlements.ai_used_this_month,
        c: serverCatalog && serverCatalog.checkoutReady
      });
      if (nextKey !== prevKey) renderModal();
    });
  }

  function ensureHudButton() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('btnBilling')) {
      updateBillingTriggers();
      return;
    }
    const helpMenuList = document.querySelector('#menuHelp .top-menu-list');
    if (helpMenuList) {
      const btn = document.createElement('button');
      btn.id = 'btnBilling';
      btn.type = 'button';
      btn.className = 'btn';
      btn.title = 'View subscription plans, billing status, and privacy terms';
      btn.textContent = '★ Plans & upgrade';
      const setBtn = helpMenuList.querySelector('#btnSet, #btnSettings');
      if (setBtn) helpMenuList.insertBefore(btn, setBtn.nextSibling);
      else helpMenuList.appendChild(btn);
      updateBillingTriggers();
      return;
    }
    const hud = document.querySelector('#top .hud');
    if (hud) {
      const btn = document.createElement('button');
      btn.id = 'btnBilling';
      btn.type = 'button';
      btn.className = 'btn';
      btn.dataset.compactBadge = '1';
      btn.title = 'Subscription plans, billing and legal information';
      btn.textContent = '★ Plans';
      const helpBtn = document.getElementById('btnHelp');
      if (helpBtn && helpBtn.parentNode === hud) hud.insertBefore(btn, helpBtn);
      else hud.appendChild(btn);
      updateBillingTriggers();
    }
  }

  function mountHudAndBindings() {
    if (typeof document === 'undefined') return;
    // Cached state first for zero-flicker badge label
    const cached = readCachedEntitlements();
    if (cached) currentEntitlements = cached;

    ensureHudButton();
    if (!document.getElementById('btnBilling')) {
      document.addEventListener('DOMContentLoaded', ensureHudButton, { once: true });
      window.addEventListener('load', ensureHudButton, { once: true });
      const appRoot = document.getElementById('app');
      if (appRoot && typeof MutationObserver !== 'undefined') {
        const mo = new MutationObserver(() => {
          ensureHudButton();
          if (document.getElementById('btnBilling')) mo.disconnect();
        });
        mo.observe(appRoot, { childList: true });
      }
    }

    document.addEventListener('click', (ev) => {
      const billingTrigger = ev.target.closest('#btnBilling, [data-open-billing]');
      if (billingTrigger) {
        ev.preventDefault();
        openBillingModal(billingTrigger.getAttribute('data-open-billing') || 'plans');
        return;
      }
      const legalTrigger = ev.target.closest('[data-open-legal]');
      if (legalTrigger) {
        ev.preventDefault();
        openBillingModal('legal');
      }
    });

    updateBillingTriggers();

    // Handle Stripe redirect return parameters (?billing=success | canceled)
    try {
      const params = new URLSearchParams(window.location.search);
      const status = params.get('billing');
      if (status === 'success' || status === 'canceled') {
        params.delete('billing');
        params.delete('session_id');
        const cleanQuery = params.toString();
        const nextUrl = window.location.pathname + (cleanQuery ? '?' + cleanQuery : '') + window.location.hash;
        window.history.replaceState(null, '', nextUrl);
        refreshEntitlements().then(() => {
          billingFlash = status === 'success'
            ? JSON.stringify({ kind: 'ok', text: `Subscription updated! Active plan: ${formatPlanLabel(currentEntitlements)}.` })
            : JSON.stringify({ kind: 'warn', text: 'Checkout canceled. No changes were made to your plan.' });
          openBillingModal(status === 'success' ? 'account' : 'plans');
        });
        return;
      }
    } catch (_) {}

    if (typeof window !== 'undefined') {
      window.addEventListener('lsa:auth-changed', () => {
        if (apiAvailable()) refreshEntitlements();
        else {
          lastSessionUser = global.LSAAuthGate ? global.LSAAuthGate.getUser() : null;
          if (!lastSessionUser) {
            currentEntitlements = defaultEntitlements(false);
            updateBillingTriggers();
          }
        }
      });
    }

    if (apiAvailable()) {
      refreshEntitlements();
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', mountHudAndBindings, { once: true });
    } else {
      mountHudAndBindings();
    }
  }

  const api = {
    PLANS,
    defaultEntitlements,
    normalizeEntitlements,
    hasFeature,
    formatPlanLabel,
    formatExpiryDate,
    formatTrialSummary,
    isTrustedStripeRedirectUrl,
    getEntitlements: () => currentEntitlements,
    async getAccessToken() {
      const info = await getSessionInfo();
      return info.session && typeof info.session.access_token === 'string' ? info.session.access_token : null;
    },
    async accessCodeRequest(payload) {
      const info = await getSessionInfo();
      if (!info.session || typeof info.session.access_token !== 'string') {
        throw new Error('Sign in to your account before using an access code.');
      }
      const cfg = supaConfig();
      if (!cfg) throw new Error('Account services are not configured.');
      const response = await fetch(cfg.url + '/functions/v1/access-codes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: cfg.key,
          Authorization: 'Bearer ' + info.session.access_token
        },
        cache: 'no-store',
        credentials: 'omit',
        body: JSON.stringify(payload || {})
      });
      let data = {};
      try { data = await response.json(); } catch (_) {}
      if (!response.ok) throw new Error(data.error || 'Access-code request failed (' + response.status + ').');
      return data;
    },
    getPrivateQuestionBankEndpoint(bank) {
      const cfg = supaConfig();
      const allowed = new Set(['linux','network','ccna','ccna-security','ccnp-enterprise','ccnp-security','sql','automation','ai-security']);
      if (!cfg || !allowed.has(String(bank || ''))) return null;
      return cfg.url + '/functions/v1/premium-question-banks?bank=' + encodeURIComponent(bank);
    },
    refreshEntitlements,
    openPricingModal: (reason) => openBillingModal('plans', reason),
    openAccountModal: () => openBillingModal('account'),
    openLegalModal: () => openBillingModal('legal'),
    startCheckout,
    openPortal,
    closeModal
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.LSABilling = api;
})(typeof window !== 'undefined' ? window : globalThis);
