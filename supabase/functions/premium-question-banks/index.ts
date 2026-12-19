// Premium question-bank delivery for The Last Sysadmin.
// GET /premium-question-banks?bank=<allowlisted-id>
// Requires a valid Supabase user JWT and the full_exam_banks entitlement.
// Objects are private in Storage and are read only with the server-side service key.
// Upload JSON objects to premium-question-banks/<bank-id>.json before enabling clients.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const BUCKET = "premium-question-banks";
const BANKS = new Set([
  "linux",
  "network",
  "ccna",
  "ccna-security",
  "ccnp-enterprise",
  "ccnp-security",
  "sql",
  "automation",
  "ai-security",
]);

const allowedOrigins = (Deno.env.get("QUESTION_BANK_ALLOWED_ORIGINS") ||
  "https://eriakort.github.io,http://localhost:3000,http://127.0.0.1:3000")
  .split(",").map((value) => value.trim().replace(/\/+$/, "")).filter(Boolean);

function headers(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json",
    "Cache-Control": "private, no-store, max-age=0",
    "Pragma": "no-cache",
    "X-Content-Type-Options": "nosniff",
  };
}

function json(data: unknown, status: number, origin: string) {
  return new Response(JSON.stringify(data), { status, headers: headers(origin) });
}

Deno.serve(async (req: Request) => {
  const origin = (req.headers.get("Origin") || "").replace(/\/+$/, "");
  if (!origin || !allowedOrigins.includes(origin)) {
    return new Response("origin not allowed", { status: 403, headers: { "Vary": "Origin" } });
  }
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: headers(origin) });
  if (req.method !== "GET") return json({ error: "method_not_allowed" }, 405, origin);

  const bank = new URL(req.url).searchParams.get("bank") || "";
  if (!BANKS.has(bank)) return json({ error: "unknown_bank" }, 404, origin);

  const authorization = req.headers.get("Authorization") || "";
  const tokenMatch = /^Bearer\s+(\S+)$/i.exec(authorization);
  if (!tokenMatch) return json({ error: "unauthorized" }, 401, origin);

  const url = Deno.env.get("SUPABASE_URL") || "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !anonKey || !serviceKey) return json({ error: "service_unavailable" }, 503, origin);

  // Validate the token with Auth; authorization is based on the verified user session.
  const userClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${tokenMatch[1]}` } },
  });
  const { data: { user }, error: authError } = await userClient.auth.getUser(tokenMatch[1]);
  if (authError || !user) return json({ error: "unauthorized" }, 401, origin);

  // M18 plan entitlements and M20 temporary access-code scopes are both
  // checked server-side. Bank IDs are grouped into their owning app tracks.
  const bankScope: Record<string, string> = {
    linux: "access_linux_sysadmin",
    network: "access_network_sysadmin",
    ccna: "access_network_sysadmin",
    "ccna-security": "access_network_sysadmin",
    "ccnp-enterprise": "access_network_sysadmin",
    "ccnp-security": "access_network_sysadmin",
    sql: "access_sql_sysadmin",
    automation: "access_automation",
    "ai-security": "access_ai_security",
  };
  const { data: planEntitled, error: planError } = await userClient.rpc("has_feature", {
    p_feature: "full_exam_banks",
  });
  if (planError) return json({ error: "entitlement_check_failed" }, 503, origin);
  let scopedEntitled = false;
  if (planEntitled !== true) {
    const { data, error } = await userClient.rpc("has_feature", {
      p_feature: bankScope[bank],
    });
    if (error) return json({ error: "entitlement_check_failed" }, 503, origin);
    scopedEntitled = data === true;
  }
  if (planEntitled !== true && !scopedEntitled) {
    return json({ error: "premium_entitlement_required" }, 403, origin);
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: file, error: storageError } = await admin.storage
    .from(BUCKET)
    .download(`${bank}.json`);
  if (storageError || !file) return json({ error: "bank_not_published" }, 503, origin);

  const text = await file.text();
  if (text.length > 20 * 1024 * 1024) return json({ error: "bank_too_large" }, 413, origin);
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    return json({ error: "bank_payload_invalid" }, 500, origin);
  }
  // Exporter artifacts use a versioned envelope. Validate and unwrap it so
  // clients receive a stable { bank, version, questions: Question[] } contract.
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return json({ error: "bank_payload_invalid" }, 500, origin);
  }
  const envelope = payload as { schemaVersion?: unknown; bank?: unknown; version?: unknown; questions?: unknown };
  if (envelope.schemaVersion !== 1 || envelope.bank !== bank ||
      !Number.isInteger(envelope.version) || !Array.isArray(envelope.questions) ||
      envelope.questions.length === 0) {
    return json({ error: "bank_payload_invalid" }, 500, origin);
  }
  return json({ bank, version: envelope.version, questions: envelope.questions }, 200, origin);
});
