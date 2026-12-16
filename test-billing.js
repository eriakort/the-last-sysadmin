'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const express = require('express');

const {
  PLAN_CATALOG,
  safeReturnPath,
  buildCheckoutReturnUrls,
  verifyStripeSignature,
  mapStripeEventToSubscription,
  createBillingRouter
} = require('./billing-server');

const LSABilling = require('./billing.js');

function signStripePayload(payloadStr, secret, ts) {
  const sig = crypto.createHmac('sha256', secret).update(`${ts}.${payloadStr}`).digest('hex');
  return `t=${ts},v1=${sig}`;
}

function requestJson(port, method, path, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    const req = http.request({
      host: '127.0.0.1',
      port,
      method,
      path,
      headers: {
        ...(data !== null ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
        ...headers
      }
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch (_) {}
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    if (data !== null) req.write(data);
    req.end();
  });
}

(async () => {
  // 1. Plan catalog & client entitlement normalization checks
  assert.equal(PLAN_CATALOG.length, 4, 'expected 4 catalog plans (free, pro_monthly, pro_annual, team)');
  assert.equal(LSABilling.hasFeature(LSABilling.defaultEntitlements(false), 'full_exam_banks'), false);
  const proEnt = LSABilling.normalizeEntitlements({ tier: 'pro', plan_id: 'pro_annual', status: 'active', ai_monthly_limit: 300, ai_used_this_month: 12 }, true);
  assert.equal(LSABilling.hasFeature(proEnt, 'full_exam_banks'), true);
  assert.equal(LSABilling.formatPlanLabel(proEnt), 'Pro Annual');
  assert.equal(LSABilling.isTrustedStripeRedirectUrl('https://checkout.stripe.com/c/pay/cs_test_123'), true);
  assert.equal(LSABilling.isTrustedStripeRedirectUrl('https://billing.stripe.com/p/session/bps_123'), true);
  assert.equal(LSABilling.isTrustedStripeRedirectUrl('http://checkout.stripe.com/c/pay/cs_test'), false);
  assert.equal(LSABilling.isTrustedStripeRedirectUrl('https://evil.example.com/phish'), false);

  // 2. Open-redirect sanitization checks
  assert.equal(safeReturnPath('/sql-trainer/?mission=1'), '/sql-trainer/?mission=1');
  assert.equal(safeReturnPath('//evil.com/steal'), '/');
  assert.equal(safeReturnPath('https://evil.com'), '/');
  assert.equal(safeReturnPath('/\\evil.com'), '/');
  const urls = buildCheckoutReturnUrls({ headers: { host: 'localhost:3000' } }, '/network-trainer/', { appUrl: 'https://learn.example.com' });
  assert.equal(urls.successUrl, 'https://learn.example.com/network-trainer/?billing=success&session_id={CHECKOUT_SESSION_ID}');
  assert.equal(urls.cancelUrl, 'https://learn.example.com/network-trainer/?billing=canceled');

  // 3. Stripe webhook HMAC verification checks
  const secret = 'whsec_test_secret_12345';
  const now = 1770000000;
  const payload = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed', data: { object: { client_reference_id: 'user-1', customer: 'cus_1', subscription: 'sub_1', metadata: { plan_id: 'pro_annual' } } } });
  const validSig = signStripePayload(payload, secret, now);
  assert.equal(verifyStripeSignature(payload, validSig, secret, now + 30).ok, true, 'valid Stripe signature must pass');
  assert.equal(verifyStripeSignature(payload + ' ', validSig, secret, now + 30).ok, false, 'tampered payload must fail');
  assert.equal(verifyStripeSignature(payload, validSig, secret, now + 400).ok, false, 'expired timestamp must fail');
  assert.equal(verifyStripeSignature(payload, 't=abc,v1=deadbeef', secret, now).ok, false, 'malformed signature must fail');

  const mapped = mapStripeEventToSubscription(JSON.parse(payload), { priceIds: { pro_annual: 'price_a' } });
  assert.equal(mapped.planId, 'pro_annual');
  assert.equal(mapped.userId, 'user-1');
  assert.equal(mapped.status, 'active');

  // 4. HTTP router tests with mocked Supabase & Stripe fetch calls
  const rpcCalls = [];
  const mockFetch = async (url, init = {}) => {
    if (url.endsWith('/auth/v1/user')) {
      if (init.headers.Authorization === 'Bearer valid-jwt') {
        return new Response(JSON.stringify({ id: '11111111-1111-1111-1111-111111111111', email: 'pro@example.com' }), { status: 200 });
      }
      return new Response(JSON.stringify({ error: 'invalid' }), { status: 401 });
    }
    if (url.endsWith('/rest/v1/rpc/get_my_entitlements')) {
      return new Response(JSON.stringify({
        authenticated: true,
        tier: 'pro',
        plan_id: 'pro_monthly',
        status: 'active',
        seat_limit: 1,
        ai_used_this_month: 4,
        ai_monthly_limit: 300,
        features: { full_exam_banks: true, cloud_sync: true, ai_assist: true, teacher_authoring: true, team_seats: false }
      }), { status: 200 });
    }
    if (url.includes('/rest/v1/billing_customers')) {
      return new Response(JSON.stringify([]), { status: 200 });
    }
    if (url === 'https://api.stripe.com/v1/checkout/sessions') {
      return new Response(JSON.stringify({ id: 'cs_test_1', url: 'https://checkout.stripe.com/c/pay/cs_test_1' }), { status: 200 });
    }
    if (url.endsWith('/rest/v1/rpc/apply_subscription_event')) {
      rpcCalls.push(JSON.parse(init.body));
      return new Response(JSON.stringify({ applied: true, duplicate: false }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  // Unconfigured Stripe mode first
  const unconfiguredApp = express();
  unconfiguredApp.use('/api/billing', createBillingRouter({
    env: { SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_ANON_KEY: 'anon-key' },
    fetch: mockFetch
  }));
  const srv1 = http.createServer(unconfiguredApp).listen(0, '127.0.0.1');
  await new Promise((r) => srv1.once('listening', r));
  const p1 = srv1.address().port;
  try {
    const plansRes = await requestJson(p1, 'GET', '/api/billing/plans');
    assert.equal(plansRes.status, 200);
    assert.equal(plansRes.json.checkoutReady, false);

    const setupRes = await requestJson(p1, 'POST', '/api/billing/checkout', { planId: 'pro_monthly' }, { Authorization: 'Bearer valid-jwt' });
    assert.equal(setupRes.status, 503);
    assert.equal(setupRes.json.setupRequired, true);
  } finally {
    srv1.close();
  }

  // Configured Stripe + Supabase mode
  const configuredApp = express();
  configuredApp.use('/api/billing', createBillingRouter({
    env: {
      APP_URL: 'https://app.example.com',
      SUPABASE_URL: 'https://proj.supabase.co',
      SUPABASE_ANON_KEY: 'anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
      STRIPE_SECRET_KEY: 'sk_test_123',
      STRIPE_WEBHOOK_SECRET: secret,
      STRIPE_PRICE_PRO_MONTHLY: 'price_pro_m',
      STRIPE_PRICE_PRO_ANNUAL: 'price_pro_y',
      STRIPE_PRICE_TEAM_MONTHLY: 'price_team_m'
    },
    fetch: mockFetch
  }));

  const srv2 = http.createServer(configuredApp).listen(0, '127.0.0.1');
  await new Promise((r) => srv2.once('listening', r));
  const p2 = srv2.address().port;
  try {
    const anonEnt = await requestJson(p2, 'GET', '/api/billing/entitlements');
    assert.equal(anonEnt.status, 200);
    assert.equal(anonEnt.json.tier, 'free');

    const badJwtEnt = await requestJson(p2, 'GET', '/api/billing/entitlements', undefined, { Authorization: 'Bearer bad-jwt' });
    assert.equal(badJwtEnt.status, 401);

    const proEntRes = await requestJson(p2, 'GET', '/api/billing/entitlements', undefined, { Authorization: 'Bearer valid-jwt' });
    assert.equal(proEntRes.status, 200);
    assert.equal(proEntRes.json.tier, 'pro');
    assert.equal(proEntRes.json.ai_monthly_limit, 300);

    const badPlan = await requestJson(p2, 'POST', '/api/billing/checkout', { planId: 'enterprise_free_hack' }, { Authorization: 'Bearer valid-jwt' });
    assert.equal(badPlan.status, 400);

    const okCheckout = await requestJson(p2, 'POST', '/api/billing/checkout', { planId: 'pro_annual', returnPath: '/sql-trainer/' }, { Authorization: 'Bearer valid-jwt' });
    assert.equal(okCheckout.status, 200);
    assert.equal(okCheckout.json.url, 'https://checkout.stripe.com/c/pay/cs_test_1');

    const badHook = await requestJson(p2, 'POST', '/api/billing/webhook', payload, { 'Stripe-Signature': 't=123,v1=' + '0'.repeat(64) });
    assert.equal(badHook.status, 400);

    const liveTs = Math.floor(Date.now() / 1000);
    const liveSig = signStripePayload(payload, secret, liveTs);
    const okHook = await requestJson(p2, 'POST', '/api/billing/webhook', payload, { 'Stripe-Signature': liveSig });
    assert.equal(okHook.status, 200);
    assert.equal(okHook.json.applied, true);
    assert.equal(rpcCalls.length, 1);
    assert.equal(rpcCalls[0].p_plan_id, 'pro_annual');
  } finally {
    srv2.close();
  }

  console.log('Billing server, webhook HMAC, open-redirect, and entitlement tests passed.');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
