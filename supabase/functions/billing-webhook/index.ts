// Supabase Edge Function: Stripe webhook for The Last Sysadmin.
// Verifies the Stripe-Signature header (HMAC-SHA256, 5-minute tolerance), maps the event
// with the shared billing core (which ignores other products on a shared Stripe account),
// and applies it with apply_subscription_event(), which is idempotent and ignores events
// older than the stored state.
//
// Secrets: STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_PRO_MONTHLY, STRIPE_PRICE_PRO_ANNUAL,
// STRIPE_PRICE_TEAM_MONTHLY. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
// Deploy with JWT verification off (Stripe does not send a Supabase JWT); the signature is the check.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { mapStripeEvent, priceIdsFromEnv, verifySignature, webhookStatusFor } from "../_shared/billing-core.mjs";

const env = (k: string) => Deno.env.get(k) || "";
const reply = (obj: unknown, status: number) =>
  new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return reply({ error: "method not allowed" }, 405);
  const secret = env("STRIPE_WEBHOOK_SECRET");
  if (!secret || !env("SUPABASE_URL") || !env("SUPABASE_SERVICE_ROLE_KEY")) {
    return reply({ error: "webhook is not configured" }, 503);
  }

  const rawBody = await req.text();
  if (rawBody.length > 512 * 1024) return reply({ error: "payload too large" }, 413);
  const check = await verifySignature(rawBody, req.headers.get("Stripe-Signature") || "", secret);
  if (!check.ok) return reply({ error: "invalid signature" }, 400);

  let event: unknown;
  try { event = JSON.parse(rawBody); } catch { return reply({ error: "invalid json" }, 400); }

  const mapped = mapStripeEvent(event, priceIdsFromEnv(env)) as Record<string, unknown>;
  if (mapped.ignore) {
    if (mapped.ignore === "unknown_price") console.warn("subscription event with an unconfigured price; check STRIPE_PRICE_* secrets");
    return reply({ received: true, ignored: mapped.ignore }, 200);
  }

  const admin = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.rpc("apply_subscription_event", mapped);
  if (error) {
    console.error("apply_subscription_event failed", error.code);
    return reply({ error: "failed to apply subscription event" }, 500);
  }
  return reply({ received: true, ...(data as Record<string, unknown>) }, webhookStatusFor(data));
});
