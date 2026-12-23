// Time-limited access-code management and redemption.
// All actions require a verified Supabase user JWT. Admin actions additionally
// require the caller's Auth user ID in ACCESS_CODE_ADMIN_USER_IDS.
// Set that secret to a comma-separated list of trusted admin UUIDs.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const SCOPES = new Set([
  "full_app", "linux_sysadmin", "network_sysadmin",
  "sql_sysadmin", "automation", "ai_security",
]);
const ORIGINS = (Deno.env.get("QUESTION_BANK_ALLOWED_ORIGINS") ||
  "https://eriakort.github.io,http://localhost:3000,http://127.0.0.1:3000")
  .split(",").map((v) => v.trim().replace(/\/+$/, "")).filter(Boolean);
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function cors(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json",
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
  };
}
function reply(data: unknown, status: number, origin: string) {
  return new Response(JSON.stringify(data), { status, headers: cors(origin) });
}
function isAdmin(userId: string) {
  const ids = (Deno.env.get("ACCESS_CODE_ADMIN_USER_IDS") || "")
    .split(",").map((v) => v.trim()).filter(Boolean);
  return ids.includes(userId);
}
// An operator issues codes for other people. A code must never take a workspace
// away from the account that created one, or from an id in the admin secret.
async function isOperator(admin: any, userId: string) {
  if (isAdmin(userId)) return true;
  const { count, error } = await admin.from("access_codes")
    .select("id", { count: "exact", head: true }).eq("created_by", userId);
  return !error && (count || 0) > 0;
}
function makeCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const chars = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]);
  return "LSA-" + chars.slice(0, 4).join("") + "-" +
    chars.slice(4, 8).join("") + "-" + chars.slice(8, 12).join("");
}
async function sha256(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}
function normalizeCode(value: unknown) {
  return String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}
function cleanEmails(value: unknown) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((v) => String(v).trim().toLowerCase()).filter((v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)))];
}

Deno.serve(async (req: Request) => {
  const origin = (req.headers.get("Origin") || "").replace(/\/+$/, "");
  if (!origin || !ORIGINS.includes(origin)) {
    return new Response("origin not allowed", { status: 403, headers: { "Vary": "Origin" } });
  }
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405, origin);

  const match = /^Bearer\s+(\S+)$/i.exec(req.headers.get("Authorization") || "");
  if (!match) return reply({ error: "unauthorized" }, 401, origin);

  const url = Deno.env.get("SUPABASE_URL") || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !anonKey || !serviceKey) return reply({ error: "service_unavailable" }, 503, origin);

  const authClient = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${match[1]}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await authClient.auth.getUser(match[1]);
  if (authError || !authData.user || authData.user.is_anonymous) {
    return reply({ error: "authenticated_account_required" }, 401, origin);
  }
  const user = authData.user;
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply({ error: "invalid_json" }, 400, origin); }
  const action = String(body.action || "");

  try {
    if (action === "status") {
      // Query only this verified user's grants with service_role and apply
      // the active-window filters server-side.
      const { data: grants, error: grantError } = await admin
        .from("user_access_grants").select("scopes,starts_at,expires_at,revoked_at")
        .eq("user_id", user.id).is("revoked_at", null).lte("starts_at", new Date().toISOString())
        .gt("expires_at", new Date().toISOString());
      if (grantError) throw grantError;
      const scopes = [...new Set((grants || []).flatMap((g: any) => g.scopes || []))];
      const operator = await isOperator(admin, user.id);
      // Operators keep every workspace. Returning no scopes makes that true
      // even for a client that only treats an empty list as full access.
      return reply({ ok: true, scopes: operator ? [] : scopes, admin: operator }, 200, origin);
    }

    if (action === "release") {
      // A signed-in user may drop their own grants. No grant means full access.
      const { data, error } = await admin.from("user_access_grants")
        .update({ revoked_at: new Date().toISOString() }).eq("user_id", user.id)
        .is("revoked_at", null).select("id");
      if (error) throw error;
      return reply({ ok: true, released: (data || []).length }, 200, origin);
    }

    if (action === "redeem") {
      const normalized = normalizeCode(body.code);
      if (normalized.length !== 15 || !normalized.startsWith("LSA")) {
        return reply({ error: "Enter a valid access code." }, 400, origin);
      }
      const codeHash = await sha256(normalized);
      const { data, error } = await admin.rpc("redeem_access_code", {
        p_code_hash: codeHash,
        p_user_id: user.id,
        p_email: String(user.email || "").toLowerCase(),
      });
      if (error) return reply({ error: error.message || "This access code could not be redeemed." }, 400, origin);
      return reply({ ok: true, grant: data }, 200, origin);
    }

    if (!isAdmin(user.id)) return reply({ error: "admin_access_required" }, 403, origin);

    if (action === "list") {
      const { data, error } = await admin.from("access_codes")
        .select("id,code_prefix,label,scopes,allowed_emails,max_redemptions,redemption_count,starts_at,expires_at,revoked_at,created_at")
        .order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return reply({ ok: true, admin: true, codes: data || [] }, 200, origin);
    }

    if (action === "create") {
      const rawScopes = Array.isArray(body.scopes) ? body.scopes.map(String) : [];
      const scopes = [...new Set(rawScopes.filter((v) => SCOPES.has(v)))];
      if (!scopes.length || scopes.length !== rawScopes.length) {
        return reply({ error: "Choose at least one valid access area." }, 400, origin);
      }
      const label = String(body.label || "").trim().slice(0, 100);
      if (!label) return reply({ error: "Add a person or group label." }, 400, origin);
      const max = Number(body.max_redemptions);
      if (!Number.isInteger(max) || max < 1 || max > 10000) {
        return reply({ error: "Maximum uses must be between 1 and 10,000." }, 400, origin);
      }
      const startsAt = body.starts_at ? new Date(String(body.starts_at)) : new Date();
      const expiresAt = new Date(String(body.expires_at || ""));
      if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(expiresAt.getTime()) ||
          expiresAt.getTime() <= startsAt.getTime() || expiresAt.getTime() <= Date.now()) {
        return reply({ error: "Set a future expiry date after the start date." }, 400, origin);
      }
      const allowedEmails = cleanEmails(body.allowed_emails);
      if (Array.isArray(body.allowed_emails) && allowedEmails.length !== body.allowed_emails.length) {
        return reply({ error: "One or more restricted email addresses are invalid." }, 400, origin);
      }

      // Retry on the astronomically unlikely unique-hash collision.
      for (let attempt = 0; attempt < 3; attempt++) {
        const code = makeCode();
        const normalized = normalizeCode(code);
        const { error } = await admin.from("access_codes").insert({
          code_hash: await sha256(normalized),
          code_prefix: code.slice(0, 8) + "…",
          label, scopes, allowed_emails: allowedEmails,
          created_by: user.id, max_redemptions: max,
          starts_at: startsAt.toISOString(), expires_at: expiresAt.toISOString(),
        });
        if (!error) return reply({ ok: true, code, label, scopes, max_redemptions: max, starts_at: startsAt.toISOString(), expires_at: expiresAt.toISOString() }, 201, origin);
        if (error.code !== "23505") throw error;
      }
      throw new Error("Could not generate a unique access code. Please try again.");
    }

    if (action === "revoke") {
      const id = String(body.id || "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) return reply({ error: "Invalid access-code ID." }, 400, origin);
      const { error } = await admin.from("access_codes")
        .update({ revoked_at: new Date().toISOString() }).eq("id", id).is("revoked_at", null);
      if (error) throw error;
      const { error: grantError } = await admin.from("user_access_grants")
        .update({ revoked_at: new Date().toISOString() }).eq("access_code_id", id).is("revoked_at", null);
      if (grantError) throw grantError;
      return reply({ ok: true }, 200, origin);
    }

    return reply({ error: "unknown_action" }, 400, origin);
  } catch (error) {
    console.error("access-codes action failed", error);
    return reply({ error: "access_code_service_error" }, 500, origin);
  }
});
