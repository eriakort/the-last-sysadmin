// Supabase Edge Function: billing API for The Last Sysadmin on static hosting (GitHub Pages).
//   GET  /billing-api/plans     plan catalog and which plans can be bought
//   POST /billing-api/checkout  { planId, returnPath } -> { url } (Stripe Checkout)
//   POST /billing-api/portal    { returnPath } -> { url } (Stripe customer portal)
// Entitlements are read directly with the get_my_entitlements() RPC.
//
// Secrets: STRIPE_SECRET_KEY, STRIPE_PRICE_PRO_MONTHLY, STRIPE_PRICE_PRO_ANNUAL, STRIPE_PRICE_TEAM_MONTHLY.
// Optional: BILLING_ALLOWED_ORIGINS (comma-separated; defaults to the GitHub Pages site and localhost).
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
// Without the Stripe secrets every purchase route answers 503 { setupRequired: true }.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import {
  PLAN_CATALOG, PAID_PLAN_IDS, checkoutForm, isStripeHostedUrl, priceIdsFromEnv, returnUrls,
} from "../_shared/billing-core.mjs";

const env = (k: string) => Deno.env.get(k) || "";
const allowedOrigins = (env("BILLING_ALLOWED_ORIGINS") ||
  "https://eriakort.github.io,http://localhost:3000,http://127.0.0.1:3000")
  .split(",").map((v) => v.trim().replace(/\/+$/, "")).filter(Boolean);

function cors(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  };
}
const json = (obj: unknown, status: number, origin: string) =>
  new Response(JSON.stringify(obj), { status, headers: cors(origin) });

async function stripePost(path: string, form: URLSearchParams) {
  const resp = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env("STRIPE_SECRET_KEY")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });
  const data = await resp.json().catch(() => ({}));
  return { ok: resp.ok, data: data as Record<string, any> };
}

Deno.serve(async (req) => {
  const origin = (req.headers.get("Origin") || "").replace(/\/+$/, "");
  if (!origin || !allowedOrigins.includes(origin)) {
    return new Response("origin not allowed", { status: 403, headers: { "Vary": "Origin" } });
  }
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });

  const route = new URL(req.url).pathname.split("/").filter(Boolean).pop() || "";
  const priceIds = priceIdsFromEnv(env);
  const stripeReady = Boolean(env("STRIPE_SECRET_KEY"));

  if (route === "plans" && req.method === "GET") {
    const configuredPlans: Record<string, boolean> = {};
    for (const id of PAID_PLAN_IDS) configuredPlans[id] = stripeReady && Boolean((priceIds as any)[id]);
    return json({
      plans: PLAN_CATALOG,
      checkoutReady: Object.values(configuredPlans).some(Boolean),
      portalReady: stripeReady,
      configuredPlans,
    }, 200, origin);
  }
  if (req.method !== "POST" || (route !== "checkout" && route !== "portal")) {
    return json({ error: "not found" }, 404, origin);
  }

  // Signed-in user from the access token.
  const token = (/^Bearer\s+(\S+)$/i.exec(req.headers.get("Authorization") || "") || [])[1] || "";
  const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  const user = userData && userData.user;
  if (!user) return json({ error: "Sign in first." }, 401, origin);

  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const urls = returnUrls(origin, body.returnPath);
  const { data: cust } = await admin.from("billing_customers").select("customer_id").eq("user_id", user.id).maybeSingle();
  const customerId = cust && typeof cust.customer_id === "string" ? cust.customer_id : "";

  if (route === "checkout") {
    const planId = String(body.planId || "");
    if (!PAID_PLAN_IDS.includes(planId)) return json({ error: "Select a valid paid plan." }, 400, origin);
    if (!stripeReady || !(priceIds as any)[planId]) {
      return json({ error: "Checkout is not configured yet.", setupRequired: true }, 503, origin);
    }
    // One subscription per account: change plans in the customer portal instead of buying twice.
    const { data: sub } = await admin.from("subscriptions").select("status").eq("user_id", user.id).maybeSingle();
    if (sub && ["trialing", "active", "past_due"].includes(sub.status)) {
      return json({ error: "You already have a subscription. Use Manage billing to change plans.", alreadySubscribed: true }, 409, origin);
    }
    const form = checkoutForm({ user, planId, priceIds, successUrl: urls.successUrl, cancelUrl: urls.cancelUrl, customerId });
    const { ok, data } = await stripePost("checkout/sessions", form);
    if (!ok || !isStripeHostedUrl(data.url)) {
      console.error("checkout session failed", data && data.error && data.error.type);
      return json({ error: "Could not start Stripe Checkout." }, 502, origin);
    }
    return json({ url: data.url }, 200, origin);
  }

  // portal
  if (!stripeReady) return json({ error: "Billing portal is not configured yet.", setupRequired: true }, 503, origin);
  if (!customerId) return json({ error: "No billing profile exists for this account yet." }, 404, origin);
  const form = new URLSearchParams({ customer: customerId, return_url: urls.portalReturnUrl });
  const { ok, data } = await stripePost("billing_portal/sessions", form);
  if (!ok || !isStripeHostedUrl(data.url)) {
    console.error("portal session failed", data && data.error && data.error.type);
    return json({ error: "Could not open the billing portal." }, 502, origin);
  }
  return json({ url: data.url }, 200, origin);
});
