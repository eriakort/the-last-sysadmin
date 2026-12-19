// Shared billing logic for The Last Sysadmin, used by the Supabase Edge Functions
// (billing-api, billing-webhook; Deno) and by billing-server.js (Express, for
// self-hosting and tests). Plain JavaScript ES module with no dependencies, so
// both runtimes import the same file.
//
// Stripe facts this relies on (checked against Stripe's documentation):
// - Since API version 2025-03-31.basil, billing periods live on subscription
//   items (items.data[].current_period_end); older versions also had them on
//   the subscription. Both are read here.
// - Webhooks may arrive more than once and out of order; event.created (Unix
//   seconds) is passed on so the database ignores events older than what it has.
// - The Stripe account is shared with other products, so only events for this
//   app's prices (or Checkout sessions it created) are acted on.

export const APP_TAG = 'the-last-sysadmin';
export const PAID_PLAN_IDS = Object.freeze(['pro_monthly', 'pro_annual', 'team']);
export const TEAM_SEATS_PER_UNIT = 25;
const KNOWN_STATUSES = new Set(['trialing', 'active', 'past_due', 'canceled', 'incomplete', 'unpaid']);

export const PLAN_CATALOG = Object.freeze([
  {
    id: 'free', tier: 'free', name: 'Starter', tagline: '14-day full-access trial, then core labs free',
    priceMonthlyUsd: 0, priceAnnualUsd: 0, intervalLabel: '14-day trial · Free after', aiMonthlyLimit: 10, seatLimit: 1,
    features: [
      '14-day full-access trial from first login (everything unlocked, no card required)',
      'Core hands-on labs across all 5 sysadmin workspaces after trial',
      'Local browser progress save + JSON export/import',
      '10 AI learning assistant requests / month after trial (500 during trial)'
    ]
  },
  {
    id: 'pro_monthly', tier: 'pro', name: 'Pro Monthly', tagline: 'Full certification prep & cloud sync',
    priceMonthlyUsd: 15, priceAnnualUsd: 180, intervalLabel: '$15 / month', aiMonthlyLimit: 300, seatLimit: 1,
    features: [
      'Full 1,600+ question exam banks across Linux, Network, SQL, Automation & AI Security',
      'Unlimited timed mock exams & domain score breakdown',
      'Skill Portfolio export & full exam mastery analytics',
      'Classroom scenario & authored-mission creator tools',
      '300 AI learning assistant requests / month'
    ]
  },
  {
    id: 'pro_annual', tier: 'pro', name: 'Pro Annual', tagline: 'Save 33% on yearly certification prep',
    priceMonthlyUsd: 10, priceAnnualUsd: 120, intervalLabel: '$120 / year ($10/mo)', aiMonthlyLimit: 300, seatLimit: 1, badge: 'Best value',
    features: [
      'Everything in Pro Monthly for 12 months',
      'Save $60 / year compared to monthly billing',
      'Priority access to new labs & exam bank updates',
      '300 AI learning assistant requests / month'
    ]
  },
  {
    id: 'team', tier: 'team', name: 'Team & Classroom', tagline: 'Cohorts, bootcamps & IT teams',
    priceMonthlyUsd: 49, priceAnnualUsd: 588, intervalLabel: 'From $49 / month', aiMonthlyLimit: 500, seatLimit: TEAM_SEATS_PER_UNIT,
    features: [
      'Everything in Pro for instructors & up to 25 student/team seats',
      'Custom classroom scenario builder, assignments & reflection review',
      'Roster management via join code or email enrollment',
      '500 AI learning assistant requests / month per seat'
    ]
  }
]);

/** Price IDs from the environment, keyed by plan. Empty strings mean "not configured". */
export function priceIdsFromEnv(get) {
  const v = name => String(get(name) || '').trim();
  return { pro_monthly: v('STRIPE_PRICE_PRO_MONTHLY'), pro_annual: v('STRIPE_PRICE_PRO_ANNUAL'), team: v('STRIPE_PRICE_TEAM_MONTHLY') };
}

export function planIdForPrice(priceId, priceIds) {
  const pid = String(priceId || '').trim();
  if (!pid) return '';
  for (const id of PAID_PLAN_IDS) if (priceIds[id] && priceIds[id] === pid) return id;
  return '';
}

/** Only a same-site path survives: no scheme, no host, no protocol-relative or backslash tricks. */
export function safeReturnPath(rawPath) {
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

export function returnUrls(origin, returnPath) {
  const clean = safeReturnPath(returnPath);
  const sep = clean.includes('?') ? '&' : '?';
  return {
    successUrl: `${origin}${clean}${sep}billing=success&session_id={CHECKOUT_SESSION_ID}`,
    cancelUrl: `${origin}${clean}${sep}billing=canceled`,
    portalReturnUrl: `${origin}${clean}`,
  };
}

/** Form fields for POST /v1/checkout/sessions. The seat count is never taken from the browser. */
export function checkoutForm({ user, planId, priceIds, successUrl, cancelUrl, customerId }) {
  if (!PAID_PLAN_IDS.includes(planId)) throw new Error('invalid plan');
  if (!priceIds[planId]) throw new Error('plan not configured');
  const f = new URLSearchParams();
  f.set('mode', 'subscription');
  f.set('line_items[0][price]', priceIds[planId]);
  f.set('line_items[0][quantity]', '1');
  f.set('success_url', successUrl);
  f.set('cancel_url', cancelUrl);
  f.set('client_reference_id', user.id);
  f.set('allow_promotion_codes', 'true');
  for (const prefix of ['metadata', 'subscription_data[metadata]']) {
    f.set(`${prefix}[app]`, APP_TAG);
    f.set(`${prefix}[user_id]`, user.id);
    f.set(`${prefix}[plan_id]`, planId);
  }
  if (customerId) f.set('customer', customerId);
  else if (user.email) f.set('customer_email', user.email);
  return f;
}

export function isStripeHostedUrl(raw) {
  try {
    const u = new URL(String(raw || ''));
    return u.protocol === 'https:' && /(^|\.)stripe\.com$/i.test(u.hostname);
  } catch (_) {
    return false;
  }
}

// ---- Webhook signatures (Stripe-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "t.body">) ----
export function parseSignatureHeader(header) {
  let timestamp = null;
  const v1 = [];
  for (const part of String(header || '').split(',')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim(), v = part.slice(eq + 1).trim();
    if (k === 't' && /^\d+$/.test(v)) timestamp = Number(v);
    else if (k === 'v1' && /^[0-9a-f]{64}$/i.test(v)) v1.push(v.toLowerCase());
  }
  return timestamp && v1.length ? { timestamp, v1 } : null;
}

/** WebCrypto version (Deno, browsers, Node 20+). rawBody is the exact request text. */
export async function verifySignature(rawBody, header, secret, nowSec = Math.floor(Date.now() / 1000), toleranceSec = 300) {
  if (!secret) return { ok: false, reason: 'missing_secret' };
  const parsed = parseSignatureHeader(header);
  if (!parsed) return { ok: false, reason: 'invalid_header' };
  if (Math.abs(nowSec - parsed.timestamp) > toleranceSec) return { ok: false, reason: 'timestamp_out_of_range' };
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${parsed.timestamp}.${rawBody}`)));
  const hex = Array.from(mac, b => b.toString(16).padStart(2, '0')).join('');
  for (const cand of parsed.v1) {
    let diff = cand.length ^ hex.length;
    for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ (cand.charCodeAt(i) || 0);
    if (diff === 0) return { ok: true, timestamp: parsed.timestamp };
  }
  return { ok: false, reason: 'signature_mismatch' };
}

function mapStatus(raw) {
  const s = String(raw || '');
  if (KNOWN_STATUSES.has(s)) return s;
  if (s === 'incomplete_expired') return 'canceled';
  return 'unpaid'; // e.g. "paused": no access until Stripe says otherwise
}
const iso = sec => (Number.isFinite(Number(sec)) && Number(sec) > 0 ? new Date(Number(sec) * 1000).toISOString() : null);

/**
 * Turns a verified Stripe event into arguments for apply_subscription_event(),
 * or { ignore: '<reason>' } when the event is not this app's business.
 */
export function mapStripeEvent(event, priceIds) {
  if (!event || typeof event !== 'object') return { ignore: 'not_an_event' };
  const type = String(event.type || '');
  const obj = event.data && event.data.object;
  if (!obj || typeof obj !== 'object') return { ignore: 'no_object' };
  const meta = obj.metadata && typeof obj.metadata === 'object' ? obj.metadata : {};
  const base = { p_event_id: String(event.id || ''), p_event_type: type, p_event_created: iso(event.created) };
  if (!base.p_event_id) return { ignore: 'no_event_id' };

  if (type === 'checkout.session.completed') {
    // Only Checkout sessions this app created (tagged server-side) are acted on.
    if (meta.app !== APP_TAG || obj.mode !== 'subscription') return { ignore: 'not_this_app' };
    const planId = PAID_PLAN_IDS.includes(meta.plan_id) ? meta.plan_id : '';
    if (!planId) return { ignore: 'unknown_plan' };
    return Object.assign(base, {
      p_user_id: String(obj.client_reference_id || meta.user_id || '').trim() || null,
      p_customer_id: typeof obj.customer === 'string' ? obj.customer : null,
      p_subscription_id: typeof obj.subscription === 'string' ? obj.subscription : null,
      p_plan_id: planId,
      p_status: 'active',
      p_seat_limit: planId === 'team' ? TEAM_SEATS_PER_UNIT : 1,
      p_period_end: null,
      p_cancel_at_period_end: false,
      p_price_id: priceIds[planId] || null,
    });
  }

  if (type === 'customer.subscription.created' || type === 'customer.subscription.updated' || type === 'customer.subscription.deleted') {
    const items = obj.items && Array.isArray(obj.items.data) ? obj.items.data : [];
    const item = items.find(it => planIdForPrice(it && it.price && it.price.id, priceIds)) || null;
    const planId = item ? planIdForPrice(item.price.id, priceIds) : '';
    // A price this app doesn't know: another product on the shared account, or a misconfiguration.
    if (!planId) return { ignore: meta.app === APP_TAG ? 'unknown_price' : 'not_this_app' };
    const status = type === 'customer.subscription.deleted' ? 'canceled' : mapStatus(obj.status);
    const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
    return Object.assign(base, {
      p_user_id: String(meta.user_id || '').trim() || null,
      p_customer_id: typeof obj.customer === 'string' ? obj.customer : null,
      p_subscription_id: String(obj.id || '') || null,
      p_plan_id: planId,
      p_status: status,
      p_seat_limit: planId === 'team' ? Math.min(5000, TEAM_SEATS_PER_UNIT * qty) : 1,
      p_period_end: iso(item.current_period_end != null ? item.current_period_end : obj.current_period_end),
      p_cancel_at_period_end: Boolean(obj.cancel_at_period_end),
      p_price_id: item.price.id,
    });
  }

  // Invoice events are not plan changes: Stripe also sends customer.subscription.updated
  // when an invoice outcome changes the subscription's status.
  return { ignore: 'unhandled_type' };
}

/** HTTP status for a webhook result: Stripe retries anything that is not 2xx. */
export function webhookStatusFor(result) {
  if (result && result.reason === 'user_not_found') return 409; // retry: the customer may not be linked yet
  return 200;
}
