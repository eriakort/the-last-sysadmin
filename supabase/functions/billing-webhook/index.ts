// Supabase Edge Function: Stripe webhook handler for static/Edge deployments.
// Verifies Stripe-Signature HMAC-SHA256 with timestamp replay protection,
// then applies subscription changes idempotently via apply_subscription_event().
//
// Required secrets: STRIPE_WEBHOOK_SECRET, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
// Optional secrets: STRIPE_PRICE_PRO_MONTHLY, STRIPE_PRICE_PRO_ANNUAL, STRIPE_PRICE_TEAM_MONTHLY.

import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

async function verifyStripeSig(rawBody: string, header: string, secret: string): Promise<boolean> {
  if (!header || !secret) return false;
  let timestamp: number | null = null;
  const sigs: string[] = [];
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k === "t" && /^\d+$/.test(v)) timestamp = Number(v);
    else if (k === "v1" && /^[0-9a-f]{64}$/i.test(v)) sigs.push(v.toLowerCase());
  }
  if (!timestamp || !sigs.length) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - timestamp) > 300) return false;

  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${timestamp}.${rawBody}`)));
  return sigs.some((hex) => timingSafeEqualBytes(mac, hexToBytes(hex)));
}

serve(async (req) => {
  if (req.method !== "POST") return new Response("Method Not Allowed", { status: 405 });
  const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET") || "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!secret || !supabaseUrl || !serviceKey) {
    return new Response(JSON.stringify({ error: "webhook is not configured" }), { status: 503 });
  }

  const rawBody = await req.text();
  const sig = req.headers.get("Stripe-Signature") || "";
  if (!(await verifyStripeSig(rawBody, sig, secret))) {
    return new Response(JSON.stringify({ error: "invalid signature" }), { status: 400 });
  }

  let event: Record<string, unknown>;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return new Response(JSON.stringify({ error: "invalid json" }), { status: 400 });
  }

  const type = String(event.type || "");
  const obj = ((event.data as Record<string, unknown>)?.object || {}) as Record<string, unknown>;
  const meta = (obj.metadata || {}) as Record<string, unknown>;
  const paidPlans = new Set(["pro_monthly", "pro_annual", "team"]);
  const priceMap: Record<string, string> = {
    [Deno.env.get("STRIPE_PRICE_PRO_MONTHLY") || ""]: "pro_monthly",
    [Deno.env.get("STRIPE_PRICE_PRO_ANNUAL") || ""]: "pro_annual",
    [Deno.env.get("STRIPE_PRICE_TEAM_MONTHLY") || ""]: "team",
  };

  let payload: Record<string, unknown> | null = null;
  if (type === "checkout.session.completed") {
    const planId = paidPlans.has(String(meta.plan_id || "")) ? String(meta.plan_id) : "pro_monthly";
    payload = {
      p_event_id: String(event.id || ""),
      p_event_type: type,
      p_user_id: String(obj.client_reference_id || meta.user_id || "") || null,
      p_customer_id: typeof obj.customer === "string" ? obj.customer : "",
      p_subscription_id: typeof obj.subscription === "string" ? obj.subscription : "",
      p_plan_id: planId,
      p_status: "active",
      p_seat_limit: planId === "team" ? Math.max(5, Number(meta.seat_limit) || 25) : 1,
      p_period_end: null,
      p_cancel_at_period_end: false,
      p_price_id: null,
    };
  } else if (type.startsWith("customer.subscription.")) {
    const items = ((obj.items as Record<string, unknown>)?.data as Array<Record<string, unknown>>) || [];
    const priceId = String((items[0]?.price as Record<string, unknown>)?.id || "");
    const status = type === "customer.subscription.deleted" ? "canceled" : String(obj.status || "active");
    const planId = status === "canceled"
      ? "free"
      : (priceMap[priceId] || (paidPlans.has(String(meta.plan_id || "")) ? String(meta.plan_id) : "pro_monthly"));
    const periodSec = Number(obj.current_period_end);
    payload = {
      p_event_id: String(event.id || ""),
      p_event_type: type,
      p_user_id: String(meta.user_id || "") || null,
      p_customer_id: typeof obj.customer === "string" ? obj.customer : "",
      p_subscription_id: String(obj.id || ""),
      p_plan_id: planId,
      p_status: status,
      p_seat_limit: planId === "team" ? Math.max(5, Number(meta.seat_limit) || 25) : 1,
      p_period_end: Number.isFinite(periodSec) && periodSec > 0 ? new Date(periodSec * 1000).toISOString() : null,
      p_cancel_at_period_end: Boolean(obj.cancel_at_period_end),
      p_price_id: priceId || null,
    };
  }

  if (!payload) {
    return new Response(JSON.stringify({ received: true, ignored: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.rpc("apply_subscription_event", payload);
  if (error) {
    return new Response(JSON.stringify({ error: "failed to apply subscription event" }), {
      status: 502,
      headers: { "Content-Type": "application/json" },
    });
  }
  return new Response(JSON.stringify({ received: true, ...(data as Record<string, unknown>) }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
});
