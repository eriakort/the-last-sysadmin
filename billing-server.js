'use strict';

const crypto = require('crypto');
const express = require('express');

// Public Supabase project reference used by client workspaces (never contains secrets).
const DEFAULT_SUPABASE_URL = 'https://yhzefqoplunmseuwcwku.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InloemVmcW9wbHVubXNldXdjd2t1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMyNDM0NTQsImV4cCI6MjEwODgxOTQ1NH0.5CWs0AtbFtrAYOYiPjgKfvWivAMPeXGXSzOblZMCS3c';

const PLAN_CATALOG = Object.freeze([
  {
    id: 'free',
    tier: 'free',
    name: 'Starter',
    tagline: 'Core missions and local labs',
    priceMonthlyUsd: 0,
    priceAnnualUsd: 0,
    intervalLabel: 'Free forever',
    aiMonthlyLimit: 10,
    seatLimit: 1,
    features: [
      'Core hands-on labs across all 5 sysadmin workspaces',
      'Local browser progress save + JSON export/import',
      'Starter practice quizzes (up to 15 questions per session)',
      'Up to 10 AI learning assistant requests / month (when signed in)'
    ]
  },
  {
    id: 'pro_monthly',
    tier: 'pro',
    name: 'Pro Monthly',
    tagline: 'Full certification prep & cloud sync',
    priceMonthlyUsd: 15,
    priceAnnualUsd: 180,
    intervalLabel: '$15 / month',
    aiMonthlyLimit: 300,
    seatLimit: 1,
    features: [
      'Full 800+ question exam banks across Linux, Network, SQL & Automation',
      'Unlimited timed mock exams & domain score breakdown',
      'Cross-device cloud progress sync & Evidence Portfolio PDF export',
      'Classroom scenario & authored-mission creator tools',
      '300 AI learning assistant requests / month'
    ]
  },
  {
    id: 'pro_annual',
    tier: 'pro',
    name: 'Pro Annual',
    tagline: 'Save 33% on yearly certification prep',
    priceMonthlyUsd: 10,
    priceAnnualUsd: 120,
    intervalLabel: '$120 / year ($10/mo)',
    aiMonthlyLimit: 300,
    seatLimit: 1,
    badge: 'Best value',
    features: [
      'Everything in Pro Monthly for 12 months',
      'Save $60 / year compared to monthly billing',
      'Priority access to new labs & exam bank updates',
      '300 AI learning assistant requests / month'
    ]
  },
  {
    id: 'team',
    tier: 'team',
    name: 'Team & Classroom',
    tagline: 'Cohorts, bootcamps & IT teams',
    priceMonthlyUsd: 49,
    priceAnnualUsd: 588,
    intervalLabel: 'From $49 / month',
    aiMonthlyLimit: 500,
    seatLimit: 25,
    features: [
      'Everything in Pro for instructors & up to 25 student/team seats',
      'Custom classroom scenario builder, assignments & reflection review',
      'Roster management via join code or email enrollment',
      '500 AI learning assistant requests / month per seat'
    ]
  }
]);

const PLAN_BY_ID = new Map(PLAN_CATALOG.map(p => [p.id, p]));
const CHECKOUT_PLAN_IDS = new Set(['pro_monthly', 'pro_annual', 'team']);
const VALID_SUB_STATUSES = new Set(['trialing', 'active', 'past_due', 'canceled', 'incomplete', 'unpaid']);

function getBillingEnv(env = process.env) {
  return {
    appUrl: String(env.APP_URL || '').trim().replace(/\/+$/, ''),
    supabaseUrl: String(env.SUPABASE_URL || DEFAULT_SUPABASE_URL).trim().replace(/\/+$/, ''),
    supabaseAnonKey: String(env.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY).trim(),
    supabaseServiceRoleKey: String(env.SUPABASE_SERVICE_ROLE_KEY || '').trim(),
    stripeSecretKey: String(env.STRIPE_SECRET_KEY || '').trim(),
    stripeWebhookSecret: String(env.STRIPE_WEBHOOK_SECRET || '').trim(),
    priceIds: {
      pro_monthly: String(env.STRIPE_PRICE_PRO_MONTHLY || '').trim(),
      pro_annual: String(env.STRIPE_PRICE_PRO_ANNUAL || '').trim(),
      team: String(env.STRIPE_PRICE_TEAM_MONTHLY || '').trim()
    }
  };
}

function defaultEntitlements(authenticated = false, extra = {}) {
  return {
    authenticated: Boolean(authenticated),
    tier: 'free',
    plan_id: 'free',
    status: 'none',
    seat_limit: 1,
    current_period_end: null,
    cancel_at_period_end: false,
    ai_used_this_month: 0,
    ai_monthly_limit: 10,
    features: {
      full_exam_banks: false,
      cloud_sync: Boolean(authenticated),
      ai_assist: Boolean(authenticated),
      teacher_authoring: false,
      team_seats: false
    },
    ...extra
  };
}

function extractBearerToken(headerValue) {
  const raw = String(headerValue || '').trim();
  const match = /^Bearer\s+([^\s]+)$/i.exec(raw);
  return match ? match[1] : '';
}

function safeReturnPath(rawPath) {
  const s = String(rawPath || '/').trim();
  if (!s.startsWith('/') || s.startsWith('//') || s.includes('\\') || /[\r\n\0]/.test(s)) return '/';
  try {
    const parsed = new URL(s, 'http://localhost');
    if (parsed.origin !== 'http://localhost') return '/';
    return parsed.pathname + parsed.search;
  } catch (_) {
    return '/';
  }
}

function resolveReturnOrigin(req, envConfig) {
  if (envConfig.appUrl) {
    try {
      const parsed = new URL(envConfig.appUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.origin;
    } catch (_) {}
  }
  const host = String((req.headers && req.headers.host) || '').trim();
  if (/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) return `http://${host}`;
  if (/^[a-z0-9.-]+(:\d+)?$/i.test(host)) {
    const proto = String((req.headers && req.headers['x-forwarded-proto']) || 'https').split(',')[0].trim();
    if (proto === 'https' || proto === 'http') return `${proto}://${host}`;
  }
  return 'http://localhost:3000';
}

function buildCheckoutReturnUrls(req, returnPath, envConfig) {
  const origin = resolveReturnOrigin(req, envConfig);
  const cleanPath = safeReturnPath(returnPath);
  const sep = cleanPath.includes('?') ? '&' : '?';
  return {
    successUrl: `${origin}${cleanPath}${sep}billing=success&session_id={CHECKOUT_SESSION_ID}`,
    cancelUrl: `${origin}${cleanPath}${sep}billing=canceled`
  };
}

function parseStripeSignatureHeader(headerValue) {
  const raw = String(headerValue || '').trim();
  if (!raw) return null;
  let timestamp = null;
  const v1 = [];
  for (const part of raw.split(',')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k === 't' && /^\d+$/.test(v)) timestamp = Number(v);
    else if (k === 'v1' && /^[0-9a-f]{64}$/i.test(v)) v1.push(v.toLowerCase());
  }
  if (!Number.isFinite(timestamp) || v1.length === 0) return null;
  return { timestamp, v1 };
}

function verifyStripeSignature(rawBody, signatureHeader, secret, nowSec = Math.floor(Date.now() / 1000), toleranceSec = 300) {
  if (!secret || typeof secret !== 'string') return { ok: false, reason: 'missing_secret' };
  const parsed = parseStripeSignatureHeader(signatureHeader);
  if (!parsed) return { ok: false, reason: 'invalid_header' };
  if (Math.abs(nowSec - parsed.timestamp) > toleranceSec) return { ok: false, reason: 'timestamp_out_of_range' };

  const payload = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || ''), 'utf8');
  const signedPayload = Buffer.concat([
    Buffer.from(`${parsed.timestamp}.`, 'utf8'),
    payload
  ]);
  const expectedBuf = crypto.createHmac('sha256', secret).update(signedPayload).digest();

  for (const candidateHex of parsed.v1) {
    const candidateBuf = Buffer.from(candidateHex, 'hex');
    if (candidateBuf.length === expectedBuf.length && crypto.timingSafeEqual(candidateBuf, expectedBuf)) {
      return { ok: true, timestamp: parsed.timestamp };
    }
  }
  return { ok: false, reason: 'signature_mismatch' };
}

function planIdFromStripePrice(priceId, envConfig) {
  const pid = String(priceId || '').trim();
  if (!pid) return '';
  for (const [planId, configuredPrice] of Object.entries(envConfig.priceIds)) {
    if (configuredPrice && configuredPrice === pid) return planId;
  }
  return '';
}

function mapStripeEventToSubscription(event, envConfig) {
  if (!event || typeof event !== 'object') return null;
  const type = String(event.type || '');
  const obj = event.data && event.data.object;
  if (!obj || typeof obj !== 'object') return null;

  if (type === 'checkout.session.completed') {
    const meta = obj.metadata || {};
    const userId = String(obj.client_reference_id || meta.user_id || '').trim() || null;
    const planId = CHECKOUT_PLAN_IDS.has(meta.plan_id) ? meta.plan_id : 'pro_monthly';
    const seatLimit = planId === 'team' ? Math.max(5, Number(meta.seat_limit) || 25) : 1;
    const customerId = typeof obj.customer === 'string' ? obj.customer : '';
    const subId = typeof obj.subscription === 'string' ? obj.subscription : '';
    if (!userId && !customerId) return null;
    return {
      eventId: String(event.id || ''),
      eventType: type,
      userId,
      customerId,
      subscriptionId: subId,
      planId,
      status: 'active',
      seatLimit,
      periodEnd: null,
      cancelAtPeriodEnd: false,
      priceId: envConfig.priceIds[planId] || null
    };
  }

  if (type === 'customer.subscription.created' || type === 'customer.subscription.updated' || type === 'customer.subscription.deleted') {
    const meta = obj.metadata || {};
    const item = obj.items && Array.isArray(obj.items.data) ? obj.items.data[0] : null;
    const priceId = item && item.price && typeof item.price.id === 'string' ? item.price.id : '';
    const mappedPlan = planIdFromStripePrice(priceId, envConfig);
    const metaPlan = CHECKOUT_PLAN_IDS.has(meta.plan_id) ? meta.plan_id : '';
    const planId = mappedPlan || metaPlan || 'pro_monthly';
    const rawStatus = type === 'customer.subscription.deleted' ? 'canceled' : String(obj.status || 'active');
    const status = VALID_SUB_STATUSES.has(rawStatus) ? rawStatus : 'active';
    const qty = item && Number.isFinite(Number(item.quantity)) ? Number(item.quantity) : 1;
    const seatLimit = planId === 'team' ? Math.max(5, Number(meta.seat_limit) || (qty > 1 ? qty : 25)) : 1;
    const periodEndSec = Number(obj.current_period_end);
    const periodEnd = Number.isFinite(periodEndSec) && periodEndSec > 0 ? new Date(periodEndSec * 1000).toISOString() : null;
    return {
      eventId: String(event.id || ''),
      eventType: type,
      userId: String(meta.user_id || '').trim() || null,
      customerId: typeof obj.customer === 'string' ? obj.customer : '',
      subscriptionId: String(obj.id || ''),
      planId: status === 'canceled' ? 'free' : planId,
      status,
      seatLimit,
      periodEnd,
      cancelAtPeriodEnd: Boolean(obj.cancel_at_period_end),
      priceId: priceId || null
    };
  }

  if (type === 'invoice.payment_failed' || type === 'invoice.paid') {
    const customerId = typeof obj.customer === 'string' ? obj.customer : '';
    const subId = typeof obj.subscription === 'string' ? obj.subscription : '';
    if (!customerId) return null;
    const status = type === 'invoice.payment_failed' ? 'past_due' : 'active';
    return {
      eventId: String(event.id || ''),
      eventType: type,
      userId: null,
      customerId,
      subscriptionId: subId,
      planId: 'pro_monthly',
      status,
      seatLimit: 1,
      periodEnd: null,
      cancelAtPeriodEnd: false,
      priceId: null
    };
  }

  return null;
}

async function verifySupabaseJwt(token, envConfig, fetchImpl = fetch) {
  if (!token || !envConfig.supabaseUrl || !envConfig.supabaseAnonKey) return null;
  const resp = await fetchImpl(`${envConfig.supabaseUrl}/auth/v1/user`, {
    method: 'GET',
    headers: {
      apikey: envConfig.supabaseAnonKey,
      Authorization: `Bearer ${token}`
    }
  });
  if (!resp.ok) return null;
  const user = await resp.json().catch(() => null);
  if (!user || typeof user.id !== 'string') return null;
  return user;
}

function createBillingRouter(opts = {}) {
  const router = express.Router();
  const fetchImpl = opts.fetch || globalThis.fetch;
  const getEnv = () => getBillingEnv(opts.env || process.env);

  router.get('/plans', (req, res) => {
    const env = getEnv();
    const configuredPlans = {};
    for (const id of CHECKOUT_PLAN_IDS) configuredPlans[id] = Boolean(env.stripeSecretKey && env.priceIds[id]);
    const checkoutReady = Object.values(configuredPlans).some(Boolean);
    res.set('Cache-Control', 'no-store');
    res.json({
      plans: PLAN_CATALOG,
      checkoutReady,
      portalReady: Boolean(env.stripeSecretKey && env.supabaseServiceRoleKey),
      configuredPlans
    });
  });

  router.get('/entitlements', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const env = getEnv();
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      return res.status(200).json(defaultEntitlements(false));
    }

    try {
      const user = await verifySupabaseJwt(token, env, fetchImpl);
      if (!user) return res.status(401).json({ error: 'Invalid or expired session token.' });

      const rpcResp = await fetchImpl(`${env.supabaseUrl}/rest/v1/rpc/get_my_entitlements`, {
        method: 'POST',
        headers: {
          apikey: env.supabaseAnonKey,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: '{}'
      });

      if (!rpcResp.ok) {
        return res.status(200).json(defaultEntitlements(true, {
          userId: user.id,
          email: user.email || null,
          migrationPending: true
        }));
      }

      const data = await rpcResp.json().catch(() => null);
      if (!data || typeof data !== 'object') {
        return res.status(200).json(defaultEntitlements(true, { userId: user.id, email: user.email || null }));
      }
      return res.status(200).json({ ...data, userId: user.id, email: user.email || null });
    } catch (_) {
      return res.status(503).json({ error: 'Unable to verify billing entitlements right now.' });
    }
  });

  router.post('/checkout', express.json({ limit: '16kb' }), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const env = getEnv();
    const token = extractBearerToken(req.headers.authorization);
    if (!token) return res.status(401).json({ error: 'Sign in first to start a subscription.' });

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const planId = String(body.planId || '').trim();
    if (!CHECKOUT_PLAN_IDS.has(planId)) {
      return res.status(400).json({ error: 'Select a valid paid plan (pro_monthly, pro_annual, or team).' });
    }
    const seats = planId === 'team' ? Math.min(500, Math.max(5, Math.floor(Number(body.seats) || 25))) : 1;

    if (!env.stripeSecretKey || !env.priceIds[planId]) {
      return res.status(503).json({
        error: 'Live Stripe checkout is not configured on this server yet. Add STRIPE_SECRET_KEY and STRIPE_PRICE_* keys in the server environment.',
        setupRequired: true
      });
    }

    try {
      const user = await verifySupabaseJwt(token, env, fetchImpl);
      if (!user) return res.status(401).json({ error: 'Session expired. Please sign in again.' });

      let existingCustomerId = '';
      if (env.supabaseServiceRoleKey) {
        const custResp = await fetchImpl(
          `${env.supabaseUrl}/rest/v1/billing_customers?select=customer_id&user_id=eq.${encodeURIComponent(user.id)}&limit=1`,
          {
            headers: {
              apikey: env.supabaseServiceRoleKey,
              Authorization: `Bearer ${env.supabaseServiceRoleKey}`
            }
          }
        );
        if (custResp.ok) {
          const rows = await custResp.json().catch(() => []);
          if (Array.isArray(rows) && rows[0] && typeof rows[0].customer_id === 'string') {
            existingCustomerId = rows[0].customer_id;
          }
        }
      }

      const { successUrl, cancelUrl } = buildCheckoutReturnUrls(req, body.returnPath, env);
      const form = new URLSearchParams();
      form.set('mode', 'subscription');
      form.set('line_items[0][price]', env.priceIds[planId]);
      form.set('line_items[0][quantity]', planId === 'team' ? '1' : '1');
      form.set('success_url', successUrl);
      form.set('cancel_url', cancelUrl);
      form.set('client_reference_id', user.id);
      form.set('allow_promotion_codes', 'true');
      form.set('metadata[user_id]', user.id);
      form.set('metadata[plan_id]', planId);
      form.set('metadata[seat_limit]', String(seats));
      form.set('subscription_data[metadata][user_id]', user.id);
      form.set('subscription_data[metadata][plan_id]', planId);
      form.set('subscription_data[metadata][seat_limit]', String(seats));
      if (existingCustomerId) form.set('customer', existingCustomerId);
      else if (user.email) form.set('customer_email', user.email);

      const stripeResp = await fetchImpl('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.stripeSecretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: form.toString()
      });

      const stripeData = await stripeResp.json().catch(() => ({}));
      if (!stripeResp.ok || !stripeData.url) {
        return res.status(502).json({ error: (stripeData.error && stripeData.error.message) || 'Could not start Stripe Checkout.' });
      }
      const checkoutUrl = new URL(stripeData.url);
      if (checkoutUrl.protocol !== 'https:' || !/\.stripe\.com$/i.test(checkoutUrl.hostname)) {
        return res.status(502).json({ error: 'Unexpected checkout provider URL.' });
      }
      return res.json({ url: checkoutUrl.toString() });
    } catch (_) {
      return res.status(502).json({ error: 'Billing checkout service is temporarily unavailable.' });
    }
  });

  router.post('/portal', express.json({ limit: '8kb' }), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const env = getEnv();
    const token = extractBearerToken(req.headers.authorization);
    if (!token) return res.status(401).json({ error: 'Sign in first to manage your billing details.' });

    if (!env.stripeSecretKey || !env.supabaseServiceRoleKey) {
      return res.status(503).json({
        error: 'Billing portal requires STRIPE_SECRET_KEY and SUPABASE_SERVICE_ROLE_KEY on the server.',
        setupRequired: true
      });
    }

    try {
      const user = await verifySupabaseJwt(token, env, fetchImpl);
      if (!user) return res.status(401).json({ error: 'Session expired. Please sign in again.' });

      const custResp = await fetchImpl(
        `${env.supabaseUrl}/rest/v1/billing_customers?select=customer_id&user_id=eq.${encodeURIComponent(user.id)}&limit=1`,
        {
          headers: {
            apikey: env.supabaseServiceRoleKey,
            Authorization: `Bearer ${env.supabaseServiceRoleKey}`
          }
        }
      );
      if (!custResp.ok) return res.status(503).json({ error: 'Unable to look up billing customer.' });
      const rows = await custResp.json().catch(() => []);
      const customerId = Array.isArray(rows) && rows[0] ? rows[0].customer_id : '';
      if (!customerId) {
        return res.status(404).json({ error: 'No active Stripe billing profile exists for this account yet.' });
      }

      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const origin = resolveReturnOrigin(req, env);
      const returnUrl = `${origin}${safeReturnPath(body.returnPath)}`;
      const form = new URLSearchParams();
      form.set('customer', customerId);
      form.set('return_url', returnUrl);

      const portalResp = await fetchImpl('https://api.stripe.com/v1/billing_portal/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.stripeSecretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: form.toString()
      });
      const portalData = await portalResp.json().catch(() => ({}));
      if (!portalResp.ok || !portalData.url) {
        return res.status(502).json({ error: (portalData.error && portalData.error.message) || 'Could not open billing portal.' });
      }
      const portalUrl = new URL(portalData.url);
      if (portalUrl.protocol !== 'https:' || !/\.stripe\.com$/i.test(portalUrl.hostname)) {
        return res.status(502).json({ error: 'Unexpected billing portal URL.' });
      }
      return res.json({ url: portalUrl.toString() });
    } catch (_) {
      return res.status(502).json({ error: 'Billing portal is temporarily unavailable.' });
    }
  });

  router.post('/webhook', express.raw({ type: 'application/json', limit: '256kb' }), async (req, res) => {
    const env = getEnv();
    if (!env.stripeWebhookSecret || !env.supabaseServiceRoleKey) {
      return res.status(503).json({ error: 'Webhook secret or Supabase service role key is not configured.' });
    }
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}), 'utf8');
    const sigCheck = verifyStripeSignature(rawBody, req.headers['stripe-signature'], env.stripeWebhookSecret);
    if (!sigCheck.ok) {
      return res.status(400).json({ error: 'Invalid Stripe webhook signature.', reason: sigCheck.reason });
    }

    let event;
    try {
      event = JSON.parse(rawBody.toString('utf8'));
    } catch (_) {
      return res.status(400).json({ error: 'Malformed webhook JSON payload.' });
    }

    const mapped = mapStripeEventToSubscription(event, env);
    if (!mapped) {
      return res.status(200).json({ received: true, ignored: true });
    }

    try {
      const rpcResp = await fetchImpl(`${env.supabaseUrl}/rest/v1/rpc/apply_subscription_event`, {
        method: 'POST',
        headers: {
          apikey: env.supabaseServiceRoleKey,
          Authorization: `Bearer ${env.supabaseServiceRoleKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          p_event_id: mapped.eventId,
          p_event_type: mapped.eventType,
          p_user_id: mapped.userId,
          p_customer_id: mapped.customerId,
          p_subscription_id: mapped.subscriptionId,
          p_plan_id: mapped.planId,
          p_status: mapped.status,
          p_seat_limit: mapped.seatLimit,
          p_period_end: mapped.periodEnd,
          p_cancel_at_period_end: mapped.cancelAtPeriodEnd,
          p_price_id: mapped.priceId
        })
      });
      if (!rpcResp.ok) {
        return res.status(502).json({ error: 'Failed to persist subscription webhook event.' });
      }
      const result = await rpcResp.json().catch(() => ({}));
      return res.status(200).json({ received: true, ...result });
    } catch (_) {
      return res.status(502).json({ error: 'Webhook persistence error.' });
    }
  });

  return router;
}

module.exports = {
  PLAN_CATALOG,
  PLAN_BY_ID,
  CHECKOUT_PLAN_IDS,
  getBillingEnv,
  defaultEntitlements,
  extractBearerToken,
  safeReturnPath,
  resolveReturnOrigin,
  buildCheckoutReturnUrls,
  parseStripeSignatureHeader,
  verifyStripeSignature,
  mapStripeEventToSubscription,
  createBillingRouter
};
