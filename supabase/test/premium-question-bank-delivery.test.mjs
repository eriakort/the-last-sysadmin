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
assert.match(handler, /if\s*\(entitled\s*!==\s*true\)/);
assert.match(handler, /admin\.storage[\s\S]*\.from\(BUCKET\)[\s\S]*\.download/);
assert.match(handler, /const BANKS = new Set/);
assert.match(handler, /private, no-store/);
assert.match(handler, /SUPABASE_SERVICE_ROLE_KEY/);
assert.doesNotMatch(handler, /user_metadata|raw_user_meta_data/);
console.log("Premium question-bank delivery security contract passed.");

assert.match(handler, /envelope\.schemaVersion !== 1/);
assert.match(handler, /envelope\.bank !== bank/);
assert.match(handler, /questions: envelope\.questions/);
