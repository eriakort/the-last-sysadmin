'use strict';

// Billing: the shared core (plans, Checkout parameters, Stripe event mapping,
// return URLs, signatures), the Express router used for self-hosting, and the
// browser client's helpers. The Edge Functions import the same core.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const express = require('express');

const { loadCore, verifyStripeSignature, resolveReturnOrigin, createBillingRouter } = require('./billing-server');
const LSABilling = require('./billing.js');

const sign = (payloadStr, secret, ts) => `t=${ts},v1=${crypto.createHmac('sha256', secret).update(`${ts}.${payloadStr}`).digest('hex')}`;
const ok = m => console.log('  ✓ ' + m);

function requestJson(port, method, path, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    const req = http.request({
      host: '127.0.0.1', port, method, path,
      headers: { ...(data !== null ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}), ...headers },
    }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (_) { /* not JSON */ }
        resolve({ status: res.statusCode, text, json });
      });
    });
    req.on('error', reject);
    if (data !== null) req.write(data);
    req.end();
  });
}

(async () => {
  const core = await loadCore();
  const priceIds = { pro_monthly: 'price_pro_m', pro_annual: 'price_pro_y', team: 'price_team_m' };

  // 1. Catalog and client helpers.
  assert.equal(core.PLAN_CATALOG.length, 4, 'free, pro_monthly, pro_annual, team');
  assert.equal(LSABilling.hasFeature(LSABilling.defaultEntitlements(false), 'full_exam_banks'), false);
  const proEnt = LSABilling.normalizeEntitlements({ tier: 'pro', plan_id: 'pro_annual', status: 'active', ai_monthly_limit: 300, ai_used_this_month: 12 }, true);
  assert.equal(LSABilling.hasFeature(proEnt, 'full_exam_banks'), true);
  assert.equal(LSABilling.formatPlanLabel(proEnt), 'Pro Annual');

  // 14-day first-login trial unlocks everything and tracks expiry
  const futureEnd = new Date(Date.now() + 14 * 86400000).toISOString();
  const trialEnt = LSABilling.normalizeEntitlements({
    tier: 'team', plan_id: 'trial_14d', status: 'trialing',
    trial_active: true, trial_started_at: new Date().toISOString(), trial_ends_at: futureEnd, trial_days_remaining: 14,
    ai_monthly_limit: 500, ai_used_this_month: 3
  }, true);
  assert.equal(trialEnt.trial_active, true);
  assert.equal(trialEnt.trial_days_remaining, 14);
  assert.equal(LSABilling.formatPlanLabel(trialEnt), '14-day Trial');
  for (const feat of ['full_exam_banks', 'cloud_sync', 'ai_assist', 'teacher_authoring', 'team_seats']) {
    assert.equal(LSABilling.hasFeature(trialEnt, feat), true, 'trial must unlock ' + feat);
  }
  assert.match(LSABilling.formatTrialSummary(trialEnt), /14-day full-access trial · expires .*14 days left/);

  const expiredEnd = new Date(Date.now() - 3600000).toISOString();
  const expiredEnt = LSABilling.normalizeEntitlements({
    tier: 'free', plan_id: 'free', status: 'none',
    trial_active: false, trial_expired: true, trial_ends_at: expiredEnd
  }, true);
  assert.equal(expiredEnt.trial_active, false);
  assert.equal(expiredEnt.trial_expired, true);
  assert.equal(LSABilling.hasFeature(expiredEnt, 'full_exam_banks'), false);
  assert.match(LSABilling.formatTrialSummary(expiredEnt), /14-day trial ended/);

  for (const [u, want] of [['https://checkout.stripe.com/c/pay/cs_test_123', true], ['https://billing.stripe.com/p/session/bps_123', true], ['http://checkout.stripe.com/c/pay/cs_test', false], ['https://evil.example.com/phish', false], ['https://stripe.com.evil.example/x', false]]) {
    assert.equal(LSABilling.isTrustedStripeRedirectUrl(u), want, u);
    assert.equal(core.isStripeHostedUrl(u), want, 'core: ' + u);
  }
  ok('plan catalog, 14-day trial entitlements, and Stripe redirect checks');

  // 2. Return URLs: same-site paths only.
  assert.equal(core.safeReturnPath('/sql-trainer/?mission=1'), '/sql-trainer/?mission=1');
  for (const bad of ['//evil.com/steal', 'https://evil.com', '/\\evil.com', '/x\r\nSet-Cookie: a=b']) assert.equal(core.safeReturnPath(bad), '/', bad);
  const urls = core.returnUrls('https://eriakort.github.io', '/the-last-sysadmin/network-trainer/');
  assert.equal(urls.successUrl, 'https://eriakort.github.io/the-last-sysadmin/network-trainer/?billing=success&session_id={CHECKOUT_SESSION_ID}');
  assert.equal(urls.cancelUrl, 'https://eriakort.github.io/the-last-sysadmin/network-trainer/?billing=canceled');
  assert.equal(resolveReturnOrigin({ headers: { host: 'localhost:3000' } }, { appUrl: 'https://learn.example.com' }), 'https://learn.example.com');
  ok('return URLs stay on this site');

  // 3. Checkout parameters: tagged for this app, one unit, seats never from the browser.
  const form = core.checkoutForm({ user: { id: 'u-1', email: 'a@b.test' }, planId: 'team', priceIds, successUrl: 's', cancelUrl: 'c', customerId: '' });
  assert.equal(form.get('line_items[0][price]'), 'price_team_m');
  assert.equal(form.get('line_items[0][quantity]'), '1');
  assert.equal(form.get('metadata[app]'), 'the-last-sysadmin');
  assert.equal(form.get('subscription_data[metadata][user_id]'), 'u-1');
  assert.equal(form.get('client_reference_id'), 'u-1');
  assert.equal(form.get('customer_email'), 'a@b.test');
  assert.ok(![...form.keys()].some(k => /seat/.test(k)), 'no seat count in Checkout parameters');
  assert.throws(() => core.checkoutForm({ user: { id: 'u' }, planId: 'enterprise', priceIds }), /invalid plan/);
  ok('Checkout parameters are tagged for this app and take no seat count from the browser');

  // 4. Signatures: Node crypto and WebCrypto agree.
  const secret = 'whsec_test_secret_12345';
  const now = 1770000000;
  const body = JSON.stringify({ id: 'evt_1', type: 'ping' });
  const good = sign(body, secret, now);
  assert.equal(verifyStripeSignature(body, good, secret, now + 30).ok, true);
  assert.equal(verifyStripeSignature(body + ' ', good, secret, now + 30).ok, false);
  assert.equal(verifyStripeSignature(body, good, secret, now + 400).ok, false);
  assert.equal(verifyStripeSignature(body, 't=abc,v1=deadbeef', secret, now).ok, false);
  assert.equal((await core.verifySignature(body, good, secret, now + 30)).ok, true);
  assert.equal((await core.verifySignature(body + ' ', good, secret, now + 30)).ok, false);
  assert.equal((await core.verifySignature(body, good, secret, now + 400)).reason, 'timestamp_out_of_range');
  assert.equal((await core.verifySignature(body, good, 'wrong-secret', now)).ok, false);
  ok('Stripe signatures: Node and WebCrypto versions agree, tampering and replay fail');

  // 5. Event mapping.
  const sub = (type, over = {}) => ({
    id: 'evt_' + type, type, created: now,
    data: { object: Object.assign({ id: 'sub_1', customer: 'cus_1', status: 'active', cancel_at_period_end: false, metadata: { app: 'the-last-sysadmin', user_id: 'u-1' },
      items: { data: [{ price: { id: 'price_team_m' }, quantity: 2, current_period_end: now + 2592000 }] } }, over) },
  });
  const m1 = core.mapStripeEvent(sub('customer.subscription.updated'), priceIds);
  assert.equal(m1.p_plan_id, 'team');
  assert.equal(m1.p_seat_limit, 50, 'Team seats come from the paid quantity (25 per unit)');
  assert.equal(m1.p_period_end, new Date((now + 2592000) * 1000).toISOString(), 'period end from the subscription item (API 2025-03-31.basil and later)');
  assert.equal(m1.p_event_created, new Date(now * 1000).toISOString());
  const legacy = core.mapStripeEvent(sub('customer.subscription.updated', { current_period_end: now + 99, items: { data: [{ price: { id: 'price_pro_y' }, quantity: 1 }] } }), priceIds);
  assert.equal(legacy.p_plan_id, 'pro_annual');
  assert.equal(legacy.p_period_end, new Date((now + 99) * 1000).toISOString(), 'older API versions: period end on the subscription');
  assert.equal(core.mapStripeEvent(sub('customer.subscription.deleted'), priceIds).p_status, 'canceled');
  assert.equal(core.mapStripeEvent(sub('customer.subscription.updated', { status: 'incomplete_expired' }), priceIds).p_status, 'canceled');
  assert.equal(core.mapStripeEvent(sub('customer.subscription.updated', { status: 'paused' }), priceIds).p_status, 'unpaid');
  // Another product on the shared Stripe account: ignored, never granted Pro.
  const other = sub('customer.subscription.updated', { metadata: {}, items: { data: [{ price: { id: 'price_market_access' }, quantity: 1 }] } });
  assert.equal(core.mapStripeEvent(other, priceIds).ignore, 'not_this_app');
  assert.equal(core.mapStripeEvent(sub('customer.subscription.updated', { items: { data: [{ price: { id: 'price_unknown' }, quantity: 1 }] } }), priceIds).ignore, 'unknown_price');
  // Invoices are not plan changes.
  assert.equal(core.mapStripeEvent({ id: 'evt_inv', type: 'invoice.paid', data: { object: { customer: 'cus_1' } } }, priceIds).ignore, 'unhandled_type');
  assert.equal(core.mapStripeEvent({ id: 'evt_inv2', type: 'invoice.payment_failed', data: { object: { customer: 'cus_1' } } }, priceIds).ignore, 'unhandled_type');
  // Checkout: only this app's sessions.
  const co = (meta, mode = 'subscription') => ({ id: 'evt_co', type: 'checkout.session.completed', created: now, data: { object: { mode, client_reference_id: 'u-1', customer: 'cus_1', subscription: 'sub_1', metadata: meta } } });
  const c1 = core.mapStripeEvent(co({ app: 'the-last-sysadmin', plan_id: 'pro_annual' }), priceIds);
  assert.equal(c1.p_plan_id, 'pro_annual');
  assert.equal(c1.p_user_id, 'u-1');
  assert.equal(core.mapStripeEvent(co({ plan_id: 'pro_annual' }), priceIds).ignore, 'not_this_app');
  assert.equal(core.mapStripeEvent(co({ app: 'the-last-sysadmin', plan_id: 'pro_annual' }, 'payment'), priceIds).ignore, 'not_this_app');
  assert.equal(core.mapStripeEvent(co({ app: 'the-last-sysadmin', plan_id: 'platinum' }), priceIds).ignore, 'unknown_plan');
  assert.equal(core.webhookStatusFor({ reason: 'user_not_found' }), 409);
  assert.equal(core.webhookStatusFor({ applied: true }), 200);
  ok('event mapping: paid quantity, item-level periods, other products and invoices ignored');

  // 6. Express router with Supabase and Stripe mocked.
  const rpcCalls = [];
  const stripeForms = [];
  let subscribed = false;
  const mockFetch = async (url, init = {}) => {
    if (url.endsWith('/auth/v1/user')) {
      return init.headers.Authorization === 'Bearer valid-jwt'
        ? new Response(JSON.stringify({ id: '11111111-1111-1111-1111-111111111111', email: 'pro@example.com' }), { status: 200 })
        : new Response('{}', { status: 401 });
    }
    if (url.endsWith('/rest/v1/rpc/get_my_entitlements')) {
      return new Response(JSON.stringify({ authenticated: true, tier: 'pro', plan_id: 'pro_monthly', status: 'active', seat_limit: 1, ai_used_this_month: 4, ai_monthly_limit: 300, features: { full_exam_banks: true } }), { status: 200 });
    }
    if (url.includes('/rest/v1/subscriptions')) return new Response(JSON.stringify(subscribed ? [{ status: 'active' }] : []), { status: 200 });
    if (url.includes('/rest/v1/billing_customers')) return new Response('[]', { status: 200 });
    if (url === 'https://api.stripe.com/v1/checkout/sessions') {
      stripeForms.push(new URLSearchParams(init.body));
      return new Response(JSON.stringify({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' }), { status: 200 });
    }
    if (url.endsWith('/rest/v1/rpc/apply_subscription_event')) {
      const args = JSON.parse(init.body);
      rpcCalls.push(args);
      return new Response(JSON.stringify(args.p_user_id ? { applied: true, duplicate: false } : { applied: false, reason: 'user_not_found' }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };
  const serve = async env => {
    const app = express();
    app.use('/api/billing', createBillingRouter({ env, fetch: mockFetch }));
    const srv = http.createServer(app).listen(0, '127.0.0.1');
    await new Promise(r => srv.once('listening', r));
    return srv;
  };

  const srv1 = await serve({ SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_ANON_KEY: 'anon-key' });
  try {
    const p = srv1.address().port;
    assert.equal((await requestJson(p, 'GET', '/api/billing/plans')).json.checkoutReady, false);
    const setup = await requestJson(p, 'POST', '/api/billing/checkout', { planId: 'pro_monthly' }, { Authorization: 'Bearer valid-jwt' });
    assert.equal(setup.status, 503);
    assert.equal(setup.json.setupRequired, true);
  } finally { srv1.close(); }

  const srv2 = await serve({
    APP_URL: 'https://app.example.com', SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_ANON_KEY: 'anon-key', SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
    STRIPE_SECRET_KEY: 'sk_test_123', STRIPE_WEBHOOK_SECRET: secret, STRIPE_PRICE_PRO_MONTHLY: 'price_pro_m', STRIPE_PRICE_PRO_ANNUAL: 'price_pro_y', STRIPE_PRICE_TEAM_MONTHLY: 'price_team_m',
  });
  try {
    const p = srv2.address().port;
    assert.equal((await requestJson(p, 'GET', '/api/billing/entitlements')).json.tier, 'free');
    assert.equal((await requestJson(p, 'GET', '/api/billing/entitlements', undefined, { Authorization: 'Bearer bad-jwt' })).status, 401);
    const ent = await requestJson(p, 'GET', '/api/billing/entitlements', undefined, { Authorization: 'Bearer valid-jwt' });
    assert.equal(ent.json.tier, 'pro');
    assert.equal((await requestJson(p, 'POST', '/api/billing/checkout', { planId: 'enterprise_free_hack' }, { Authorization: 'Bearer valid-jwt' })).status, 400);

    const okCheckout = await requestJson(p, 'POST', '/api/billing/checkout', { planId: 'team', seats: 500, returnPath: '/sql-trainer/' }, { Authorization: 'Bearer valid-jwt' });
    assert.equal(okCheckout.status, 200);
    assert.equal(okCheckout.json.url, 'https://checkout.stripe.com/c/pay/cs_test_1');
    const f = stripeForms.at(-1);
    assert.equal(f.get('line_items[0][quantity]'), '1', 'a requested 500 seats does not change what is bought');
    assert.equal(f.get('success_url'), 'https://app.example.com/sql-trainer/?billing=success&session_id={CHECKOUT_SESSION_ID}');

    subscribed = true;
    const twice = await requestJson(p, 'POST', '/api/billing/checkout', { planId: 'pro_monthly' }, { Authorization: 'Bearer valid-jwt' });
    assert.equal(twice.status, 409, 'a second subscription is refused');
    assert.equal(twice.json.alreadySubscribed, true);

    const event = JSON.stringify({ id: 'evt_co', type: 'checkout.session.completed', created: now, data: { object: { mode: 'subscription', client_reference_id: 'u-1', customer: 'cus_1', subscription: 'sub_1', metadata: { app: 'the-last-sysadmin', plan_id: 'pro_annual' } } } });
    assert.equal((await requestJson(p, 'POST', '/api/billing/webhook', event, { 'Stripe-Signature': 't=123,v1=' + '0'.repeat(64) })).status, 400);
    const ts = Math.floor(Date.now() / 1000);
    const hook = await requestJson(p, 'POST', '/api/billing/webhook', event, { 'Stripe-Signature': sign(event, secret, ts) });
    assert.equal(hook.status, 200);
    assert.equal(hook.json.applied, true);
    assert.equal(rpcCalls.at(-1).p_plan_id, 'pro_annual');

    const otherApp = JSON.stringify({ id: 'evt_other', type: 'customer.subscription.updated', created: now, data: { object: { id: 'sub_9', customer: 'cus_9', status: 'active', metadata: {}, items: { data: [{ price: { id: 'price_market_access' }, quantity: 1 }] } } } });
    const ignored = await requestJson(p, 'POST', '/api/billing/webhook', otherApp, { 'Stripe-Signature': sign(otherApp, secret, ts) });
    assert.equal(ignored.status, 200);
    assert.equal(ignored.json.ignored, 'not_this_app');
    assert.equal(rpcCalls.length, 1, 'ignored events never reach the database');

    const orphan = JSON.stringify({ id: 'evt_orphan', type: 'customer.subscription.updated', created: now, data: { object: { id: 'sub_2', customer: 'cus_2', status: 'active', metadata: { app: 'the-last-sysadmin' }, items: { data: [{ price: { id: 'price_pro_m' }, quantity: 1 }] } } } });
    const retry = await requestJson(p, 'POST', '/api/billing/webhook', orphan, { 'Stripe-Signature': sign(orphan, secret, ts) });
    assert.equal(retry.status, 409, 'an unknown user gets a non-2xx so Stripe retries');
  } finally { srv2.close(); }
  ok('Express router: setup errors, entitlements, Checkout, one subscription per account, webhook outcomes');

  {
    const app = express();
    app.use('/api/billing', createBillingRouter({ env: {}, fetch: mockFetch, rateLimitPerMinute: 3 }));
    const srv3 = http.createServer(app).listen(0, '127.0.0.1');
    await new Promise(r => srv3.once('listening', r));
    try {
      const p = srv3.address().port;
      for (let i = 0; i < 3; i++) assert.equal((await requestJson(p, 'GET', '/api/billing/plans')).status, 200);
      const limited = await requestJson(p, 'GET', '/api/billing/plans');
      assert.equal(limited.status, 429);
      assert.match(limited.json.error, /Too many billing requests/);
    } finally { srv3.close(); }
  }
  ok('Express router: per-IP rate limit returns 429 after the limit');

  console.log('Billing tests passed.');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
