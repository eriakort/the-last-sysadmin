// Static security-contract tests for private premium question-bank delivery.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(new URL("../m19-private-question-bank-storage.sql", import.meta.url), "utf8");
const handler = readFileSync(new URL("../functions/premium-question-banks/index.ts", import.meta.url), "utf8");

assert.match(migration, /id, name, public[\s\S]*'premium-question-banks'[\s\S]*false/i);
assert.match(migration, /application\/json/);
assert.doesNotMatch(migration, /create\s+policy[\s\S]*premium-question-banks/i);

assert.match(handler, /auth\.getUser\(tokenMatch\[1\]\)/);
assert.match(handler, /rpc\("has_feature"/);
assert.match(handler, /p_feature:\s*"full_exam_banks"/);
// Both the paid full-bank entitlement and the M20 scoped access-code grant
// must be accepted. A failed entitlement RPC must fail closed, and neither
// entitlement alone may bypass the other check's error state.
assert.match(handler, /p_feature:\s*"full_exam_banks"/);
assert.match(handler, /p_feature:\s*bankScope\[bank\]/);
assert.match(handler, /if\s*\(planEntitled\s*!==\s*true\)/);
assert.match(handler, /if\s*\(planEntitled\s*!==\s*true\s*&&\s*!scopedEntitled\)/);
assert.match(handler, /if\s*\(planError\)\s*return\s*json\(\{\s*error:\s*"entitlement_check_failed"\s*\},\s*503/);
assert.match(handler, /if\s*\(error\)\s*return\s*json\(\{\s*error:\s*"entitlement_check_failed"\s*\},\s*503/);
assert.match(handler, /premium_entitlement_required/);
assert.match(handler, /access_linux_sysadmin/);
assert.match(handler, /access_network_sysadmin/);
assert.match(handler, /access_sql_sysadmin/);
assert.match(handler, /access_automation/);
assert.match(handler, /access_ai_security/);
assert.match(handler, /admin\.storage[\s\S]*\.from\(BUCKET\)[\s\S]*\.download/);
assert.match(handler, /const BANKS = new Set/);
assert.match(handler, /private, no-store/);
assert.match(handler, /SUPABASE_SERVICE_ROLE_KEY/);
assert.doesNotMatch(handler, /user_metadata|raw_user_meta_data/);
console.log("Premium question-bank delivery security contract passed.");

assert.match(handler, /envelope\.schemaVersion !== 1/);
assert.match(handler, /envelope\.bank !== bank/);
assert.match(handler, /questions: envelope\.questions/);
assert.doesNotMatch(handler, /new Response\((?!null\b)[^,]+,\s*\{[^}]*status:\s*204/);
