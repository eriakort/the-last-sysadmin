'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const read = (p) => fs.readFileSync(p, 'utf8');

const ui = read('access-codes.js');
const billing = read('billing.js');
const migration = read('supabase/m20-time-limited-access-codes.sql');
const edge = read('supabase/functions/access-codes/index.ts');
const bank = read('supabase/functions/premium-question-banks/index.ts');
const main = read('src/game.html');
const networkBuilder = read('network-trainer/build-ui.js');
const publicFiles = read('public-files.js');

for (const scope of ['full_app','linux_sysadmin','network_sysadmin','sql_sysadmin','automation','ai_security']) {
  assert.ok(ui.includes(scope), 'UI exposes scope ' + scope);
  assert.ok(migration.includes("'" + scope + "'"), 'database allowlists scope ' + scope);
}
assert.match(ui, /Access codes/);
assert.match(ui, /Redeem an access code/);
assert.match(ui, /Generate an access code/);
assert.match(ui, /Access ends \(required\)/);
assert.match(ui, /Maximum redemptions/);
assert.match(ui, /Revoke code and its grants/);
assert.match(ui, /allowed_emails/);
assert.match(billing, /async accessCodeRequest\(payload\)/);
assert.match(billing, /Authorization: 'Bearer ' \+ info\.session\.access_token/);
assert.match(billing, /cache: 'no-store'/);
assert.match(edge, /auth\.getUser/);
assert.match(edge, /ACCESS_CODE_ADMIN_USER_IDS/);
assert.match(edge, /crypto\.subtle\.digest\("SHA-256"/);
assert.match(edge, /redeem_access_code/);
assert.match(edge, /max_redemptions/);
assert.match(migration, /alter table public\.access_codes enable row level security/i);
assert.match(migration, /alter table public\.user_access_grants enable row level security/i);
assert.match(migration, /for update/);
assert.match(migration, /expires_at > now\(\)/);
assert.match(migration, /revoked_at is null/);
assert.match(migration, /full_app/);
assert.match(bank, /access_linux_sysadmin/);
assert.match(bank, /access_network_sysadmin/);
assert.match(bank, /access_sql_sysadmin/);
assert.match(bank, /access_automation/);
assert.match(bank, /access_ai_security/);
assert.match(main, /access-codes\.js/);
assert.match(networkBuilder, /access-codes\.js/);
assert.match(publicFiles, /'access-codes\.js'/);
console.log('Access-code UI, admin boundary, expiry, scope and private-bank contract tests passed.');
