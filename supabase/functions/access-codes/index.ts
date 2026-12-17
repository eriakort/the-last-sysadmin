// Expiring access-code administration and redemption.
// Configure ACCESS_CODE_ADMIN_USER_IDS as a comma-separated list of trusted Auth UUIDs.
// Platform JWT verification remains enabled; every request is independently verified.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const env = (key: string) => Deno.env.get(key) || "";
const allowedOrigins = (env("ACCESS_CODE_ALLOWED_ORIGINS") ||
  "https://eriakort.github.io,http://localhost:3000,http://127.0.0.1:3000")
  .split(",").map((v) => v.trim().replace(/\/+$/, "")).filter(Boolean);
const SCOPES = ["all", "linux_sysadmin", "network_sysadmin", "sql_sysadmin", "automation", "ai_security"];
const cors = (origin: string) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Vary": "Origin", "Content-Type": "application/json", "Cache-Control": "no-store",
});
const json = (body: unknown, status: number, origin: string) =>
  new Response(JSON.stringify(body), { status, headers: cors(origin) });

function randomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]);
  return "LSA-" + [0, 5, 10, 15].map((n) => chars.slice(n, n + 5).join("")).join("-");
}
async function hashCode(code: string) {
  const normalized = code.toUpperCase().replace(/\s+/g, "");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalized));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  const origin = (req.headers.get("Origin") || "").replace(/\/+$/, "");
  if (!origin || !allowedOrigins.includes(origin)) return new Response("origin not allowed", { status: 403 });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "GET" && req.method !== "POST") return json({ error: "method not allowed" }, 405, origin);

  const token = (/^Bearer\s+(\S+)$/i.exec(req.headers.get("Authorization") || "") || [])[1] || "";
  if (!token) return json({ error: "sign in first" }, 401, origin);
  const url = env("SUPABASE_URL"), anonKey = env("SUPABASE_ANON_KEY"), serviceKey = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anonKey || !serviceKey) return json({ error: "access-code service is not configured" }, 503, origin);

  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: authError } = await userClient.auth.getUser(token);
  const user = userData?.user;
  if (authError || !user) return json({ error: "invalid or expired session" }, 401, origin);

  const adminIds = new Set(env("ACCESS_CODE_ADMIN_USER_IDS").split(",").map((v) => v.trim()).filter(Boolean));
  const isAdmin = adminIds.has(user.id);
  const adminClient = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  if (req.method === "GET") {
    if (!isAdmin) return json({ isAdmin: false, codes: [] }, 200, origin);
    const { data, error } = await adminClient.from("access_codes")
      .select("id,label,scopes,allowed_emails,created_at,starts_at,expires_at,max_redemptions,redemption_count,revoked_at")
      .order("created_at", { ascending: false }).limit(100);
    if (error) return json({ error: "could not load access codes" }, 500, origin);
    return json({ isAdmin: true, codes: data || [] }, 200, origin);
  }

  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const action = String(body.action || "");
  if (action === "redeem") {
    const rawCode = String(body.code || "").trim();
    if (rawCode.length < 12 || rawCode.length > 64) return json({ error: "enter a valid access code" }, 400, origin);
    const { data, error } = await userClient.rpc("redeem_access_code", { p_code_hash: await hashCode(rawCode) });
    if (error) return json({ error: error.message || "could not redeem code" }, 400, origin);
    return json({ ok: true, result: data }, 200, origin);
  }

  if (!isAdmin) return json({ error: "administrator access required" }, 403, origin);

  if (action === "create") {
    const label = String(body.label || "").trim();
    const scopes = Array.isArray(body.scopes) ? body.scopes.map(String) : [];
    const expiresAt = new Date(String(body.expiresAt || "")).toISOString();
    const startsAt = body.startsAt ? new Date(String(body.startsAt)).toISOString() : new Date().toISOString();
    const maxRedemptions = Number(body.maxRedemptions || 1);
    const emails = Array.isArray(body.allowedEmails)
      ? body.allowedEmails.map((v) => String(v).trim().toLowerCase()).filter(Boolean) : [];
    if (!label || label.length > 120 || !scopes.length || scopes.some((s) => !SCOPES.includes(s)) ||
        (scopes.includes("all") && scopes.length !== 1) ||
        !Number.isInteger(maxRedemptions) || maxRedemptions < 1 || maxRedemptions > 10000 ||
        !Number.isFinite(Date.parse(expiresAt)) || !Number.isFinite(Date.parse(startsAt)) ||
        Date.parse(expiresAt) <= Date.parse(startsAt) ||
        emails.some((e) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))) {
      return json({ error: "check the label, scopes, dates, redemption limit and recipient emails" }, 400, origin);
    }
    const code = randomCode();
    const { data, error } = await adminClient.from("access_codes").insert({
      code_hash: await hashCode(code), label, scopes, allowed_emails: [...new Set(emails)],
      created_by: user.id, starts_at: startsAt, expires_at: expiresAt, max_redemptions: maxRedemptions,
    }).select("id,label,scopes,allowed_emails,created_at,starts_at,expires_at,max_redemptions,redemption_count,revoked_at").single();
    if (error || !data) return json({ error: "could not create access code" }, 500, origin);
    return json({ code, record: data }, 201, origin);
  }

  if (action === "revoke") {
    const id = String(body.id || "");
    if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ error: "invalid access-code id" }, 400, origin);
    const { data, error } = await adminClient.from("access_codes").update({ revoked_at: new Date().toISOString() })
      .eq("id", id).is("revoked_at", null).select("id").maybeSingle();
    if (error) return json({ error: "could not revoke access code" }, 500, origin);
    if (!data) return json({ error: "code was already revoked or does not exist" }, 404, origin);
    return json({ ok: true }, 200, origin);
  }

  return json({ error: "unknown action" }, 400, origin);
});
