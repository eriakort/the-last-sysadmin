'use strict';

// Express billing routes for self-hosting The Last Sysadmin with Node (server.js).
// The live site runs on GitHub Pages and uses the Supabase Edge Functions
// supabase/functions/billing-api and billing-webhook instead. Both share
// supabase/functions/_shared/billing-core.mjs: plans, Checkout parameters, event
// mapping and return-URL rules live there, once.

const crypto = require('crypto');
const path = require('path');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { pathToFileURL } = require('url');

// Public Supabase project reference used by client workspaces (never contains secrets).
const DEFAULT_SUPABASE_URL = 'https://yhzefqoplunmseuwcwku.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InloemVmcW9wbHVubXNldXdjd2t1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTMyNDM0NTQsImV4cCI6MjEwODgxOTQ1NH0.5CWs0AtbFtrAYOYiPjgKfvWivAMPeXGXSzOblZMCS3c';

let corePromise = null;
/** The shared billing core (an ES module), loaded once. */
function loadCore() {
  if (!corePromise) corePromise = import(pathToFileURL(path.join(__dirname, 'supabase', 'functions', '_shared', 'billing-core.mjs')).href);
  return corePromise;
}

function getBillingEnv(env = process.env) {
  const get = k => String(env[k] || '').trim();
  return {
    appUrl: get('APP_URL').replace(/\/+$/, ''),
    supabaseUrl: (get('SUPABASE_URL') || DEFAULT_SUPABASE_URL).replace(/\/+$/, ''),
    supabaseAnonKey: get('SUPABASE_ANON_KEY') || DEFAULT_SUPABASE_ANON_KEY,
    supabaseServiceRoleKey: get('SUPABASE_SERVICE_ROLE_KEY'),
    stripeSecretKey: get('STRIPE_SECRET_KEY'),
    stripeWebhookSecret: get('STRIPE_WEBHOOK_SECRET'),
    get: k => get(k),
  };
}

function defaultEntitlements(authenticated = false, extra = {}) {
  return {
    authenticated: Boolean(authenticated), tier: 'free', plan_id: 'free', status: 'none', seat_limit: 1,
    current_period_end: null, cancel_at_period_end: false,
    trial_active: false, trial_expired: false, trial_started_at: null, trial_ends_at: null, trial_days_remaining: 0,
    ai_used_this_month: 0, ai_monthly_limit: 10,
    features: { full_exam_banks: false, cloud_sync: Boolean(authenticated), ai_assist: Boolean(authenticated), teacher_authoring: false, team_seats: false },
    ...extra,
  };
}

function extractBearerToken(headerValue) {
  const match = /^Bearer\s+([^\s]+)$/i.exec(String(headerValue || '').trim());
  return match ? match[1] : '';
}

/** Origin for Stripe return URLs: APP_URL when set, otherwise the request's own host. */
function resolveReturnOrigin(req, envConfig) {
  if (envConfig.appUrl) {
    try {
      const parsed = new URL(envConfig.appUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.origin;
    } catch (_) { /* fall through */ }
  }
  const host = String((req.headers && req.headers.host) || '').trim();
  if (/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) return `http://${host}`;
  if (/^[a-z0-9.-]+(:\d+)?$/i.test(host)) {
    const proto = String((req.headers && req.headers['x-forwarded-proto']) || 'https').split(',')[0].trim();
    if (proto === 'https' || proto === 'http') return `${proto}://${host}`;
  }
  return 'http://localhost:3000';
}

/** Node crypto version of the Stripe-Signature check (the core has the WebCrypto one for Deno). */
function verifyStripeSignature(rawBody, signatureHeader, secret, nowSec = Math.floor(Date.now() / 1000), toleranceSec = 300) {
  if (!secret || typeof secret !== 'string') return { ok: false, reason: 'missing_secret' };
  let timestamp = null;
  const v1 = [];
  for (const part of String(signatureHeader || '').split(',')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim(), v = part.slice(eq + 1).trim();
    if (k === 't' && /^\d+$/.test(v)) timestamp = Number(v);
    else if (k === 'v1' && /^[0-9a-f]{64}$/i.test(v)) v1.push(v.toLowerCase());
  }
  if (!timestamp || !v1.length) return { ok: false, reason: 'invalid_header' };
  if (Math.abs(nowSec - timestamp) > toleranceSec) return { ok: false, reason: 'timestamp_out_of_range' };
  const payload = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || ''), 'utf8');
  const expected = crypto.createHmac('sha256', secret).update(Buffer.concat([Buffer.from(`${timestamp}.`, 'utf8'), payload])).digest();
  for (const hex of v1) {
    const cand = Buffer.from(hex, 'hex');
    if (cand.length === expected.length && crypto.timingSafeEqual(cand, expected)) return { ok: true, timestamp };
  }
  return { ok: false, reason: 'signature_mismatch' };
}

async function verifySupabaseJwt(token, env, fetchImpl) {
  if (!token) return null;
  const resp = await fetchImpl(`${env.supabaseUrl}/auth/v1/user`, { headers: { apikey: env.supabaseAnonKey, Authorization: `Bearer ${token}` } });
  if (!resp.ok) return null;
  const user = await resp.json().catch(() => null);
  return user && typeof user.id === 'string' ? user : null;
}

async function serviceSelect(env, fetchImpl, table, query) {
  if (!env.supabaseServiceRoleKey) return [];
  const resp = await fetchImpl(`${env.supabaseUrl}/rest/v1/${table}?${query}`, {
    headers: { apikey: env.supabaseServiceRoleKey, Authorization: `Bearer ${env.supabaseServiceRoleKey}` },
  });
  if (!resp.ok) return [];
  const rows = await resp.json().catch(() => []);
  return Array.isArray(rows) ? rows : [];
}

function createBillingRouter(opts = {}) {
  const router = express.Router();
  const fetchImpl = opts.fetch || globalThis.fetch;
  const getEnv = () => getBillingEnv(opts.env || process.env);
  const noStore = (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); };
  router.use(noStore);
  // Per-IP limit for the local billing API (checkout, portal and webhook calls Stripe and Supabase).
  router.use(rateLimit({
    windowMs: 60 * 1000,
    limit: opts.rateLimitPerMinute || 60,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many billing requests. Wait a minute and try again.' },
  }));

  router.get('/plans', async (req, res) => {
    const core = await loadCore();
    const env = getEnv();
    const priceIds = core.priceIdsFromEnv(env.get);
    const configuredPlans = {};
    for (const id of core.PAID_PLAN_IDS) configuredPlans[id] = Boolean(env.stripeSecretKey && priceIds[id]);
    res.json({ plans: core.PLAN_CATALOG, checkoutReady: Object.values(configuredPlans).some(Boolean), portalReady: Boolean(env.stripeSecretKey && env.supabaseServiceRoleKey), configuredPlans });
  });

  router.get('/entitlements', async (req, res) => {
    const env = getEnv();
    const token = extractBearerToken(req.headers.authorization);
    if (!token) return res.json(defaultEntitlements(false));
    try {
      const user = await verifySupabaseJwt(token, env, fetchImpl);
      if (!user) return res.status(401).json({ error: 'Invalid or expired session token.' });
      const rpc = await fetchImpl(`${env.supabaseUrl}/rest/v1/rpc/get_my_entitlements`, {
        method: 'POST', headers: { apikey: env.supabaseAnonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}',
      });
      const data = rpc.ok ? await rpc.json().catch(() => null) : null;
      if (!data || typeof data !== 'object') return res.json(defaultEntitlements(true, { userId: user.id, email: user.email || null, migrationPending: !rpc.ok }));
      return res.json({ ...data, userId: user.id, email: user.email || null });
    } catch (_) {
      return res.status(503).json({ error: 'Unable to verify billing entitlements right now.' });
    }
  });

  router.post('/checkout', express.json({ limit: '16kb' }), async (req, res) => {
    const core = await loadCore();
    const env = getEnv();
    const priceIds = core.priceIdsFromEnv(env.get);
    const token = extractBearerToken(req.headers.authorization);
    if (!token) return res.status(401).json({ error: 'Sign in first to start a subscription.' });
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const planId = String(body.planId || '').trim();
    if (!core.PAID_PLAN_IDS.includes(planId)) return res.status(400).json({ error: 'Select a valid paid plan (pro_monthly, pro_annual, or team).' });
    if (!env.stripeSecretKey || !priceIds[planId]) {
      return res.status(503).json({ error: 'Checkout is not configured on this server yet. Add STRIPE_SECRET_KEY and the STRIPE_PRICE_* values.', setupRequired: true });
    }
    try {
      const user = await verifySupabaseJwt(token, env, fetchImpl);
      if (!user) return res.status(401).json({ error: 'Session expired. Please sign in again.' });
      const uid = encodeURIComponent(user.id);
      const subs = await serviceSelect(env, fetchImpl, 'subscriptions', `select=status&user_id=eq.${uid}&limit=1`);
      if (subs[0] && ['trialing', 'active', 'past_due'].includes(subs[0].status)) {
        return res.status(409).json({ error: 'You already have a subscription. Use Manage billing to change plans.', alreadySubscribed: true });
      }
      const cust = await serviceSelect(env, fetchImpl, 'billing_customers', `select=customer_id&user_id=eq.${uid}&limit=1`);
      const urls = core.returnUrls(resolveReturnOrigin(req, env), body.returnPath);
      const form = core.checkoutForm({ user, planId, priceIds, successUrl: urls.successUrl, cancelUrl: urls.cancelUrl, customerId: cust[0] && cust[0].customer_id });
      const stripeResp = await fetchImpl('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST', headers: { Authorization: `Bearer ${env.stripeSecretKey}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: form.toString(),
      });
      const data = await stripeResp.json().catch(() => ({}));
      if (!stripeResp.ok || !core.isStripeHostedUrl(data.url)) return res.status(502).json({ error: 'Could not start Stripe Checkout.' });
      return res.json({ url: data.url });
    } catch (_) {
      return res.status(502).json({ error: 'Billing checkout service is temporarily unavailable.' });
    }
  });

  router.post('/portal', express.json({ limit: '8kb' }), async (req, res) => {
    const core = await loadCore();
    const env = getEnv();
    const token = extractBearerToken(req.headers.authorization);
    if (!token) return res.status(401).json({ error: 'Sign in first to manage your billing details.' });
    if (!env.stripeSecretKey || !env.supabaseServiceRoleKey) {
      return res.status(503).json({ error: 'The billing portal needs STRIPE_SECRET_KEY and SUPABASE_SERVICE_ROLE_KEY on the server.', setupRequired: true });
    }
    try {
      const user = await verifySupabaseJwt(token, env, fetchImpl);
      if (!user) return res.status(401).json({ error: 'Session expired. Please sign in again.' });
      const cust = await serviceSelect(env, fetchImpl, 'billing_customers', `select=customer_id&user_id=eq.${encodeURIComponent(user.id)}&limit=1`);
      if (!cust[0] || !cust[0].customer_id) return res.status(404).json({ error: 'No billing profile exists for this account yet.' });
      const urls = core.returnUrls(resolveReturnOrigin(req, env), (req.body || {}).returnPath);
      const portalResp = await fetchImpl('https://api.stripe.com/v1/billing_portal/sessions', {
        method: 'POST', headers: { Authorization: `Bearer ${env.stripeSecretKey}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ customer: cust[0].customer_id, return_url: urls.portalReturnUrl }).toString(),
      });
      const data = await portalResp.json().catch(() => ({}));
      if (!portalResp.ok || !core.isStripeHostedUrl(data.url)) return res.status(502).json({ error: 'Could not open the billing portal.' });
      return res.json({ url: data.url });
    } catch (_) {
      return res.status(502).json({ error: 'Billing portal is temporarily unavailable.' });
    }
  });

  router.post('/webhook', express.raw({ type: 'application/json', limit: '512kb' }), async (req, res) => {
    const core = await loadCore();
    const env = getEnv();
    if (!env.stripeWebhookSecret || !env.supabaseServiceRoleKey) {
      return res.status(503).json({ error: 'Webhook secret or Supabase service role key is not configured.' });
    }
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    const sig = verifyStripeSignature(rawBody, req.headers['stripe-signature'], env.stripeWebhookSecret);
    if (!sig.ok) return res.status(400).json({ error: 'Invalid Stripe webhook signature.', reason: sig.reason });
    let event;
    try { event = JSON.parse(rawBody.toString('utf8')); } catch (_) { return res.status(400).json({ error: 'Malformed webhook JSON payload.' }); }
    const mapped = core.mapStripeEvent(event, core.priceIdsFromEnv(env.get));
    if (mapped.ignore) return res.json({ received: true, ignored: mapped.ignore });
    try {
      const rpc = await fetchImpl(`${env.supabaseUrl}/rest/v1/rpc/apply_subscription_event`, {
        method: 'POST',
        headers: { apikey: env.supabaseServiceRoleKey, Authorization: `Bearer ${env.supabaseServiceRoleKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(mapped),
      });
      if (!rpc.ok) return res.status(500).json({ error: 'Failed to persist subscription webhook event.' });
      const result = await rpc.json().catch(() => ({}));
      return res.status(core.webhookStatusFor(result)).json({ received: true, ...result });
    } catch (_) {
      return res.status(500).json({ error: 'Webhook persistence error.' });
    }
  });

  return router;
}

module.exports = { loadCore, getBillingEnv, defaultEntitlements, extractBearerToken, resolveReturnOrigin, verifyStripeSignature, createBillingRouter };
