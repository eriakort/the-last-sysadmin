#!/usr/bin/env node
// Runs the Supabase migration, idempotency, and adversarial RLS test suite
// against @electric-sql/pglite (WebAssembly PostgreSQL) when a standalone
// PostgreSQL service/psql binary is not available locally.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');

const migrations = [
  'supabase/test/shim.sql',
  'supabase-setup.sql',
  'supabase/m1-classroom.sql',
  'supabase/m12-learner-reflections.sql',
  'supabase/m13-learning-evidence.sql',
  'supabase/m2-enrollment.sql',
  'supabase/m11-transactional-progress-sync.sql',
  'supabase/m4-enroll-by-email.sql',
  'supabase/m6-missions.sql',
  'supabase/m7-scenarios.sql',
  'supabase/m10-authored-delivery.sql',
  'supabase/net-scenarios.sql',
  'supabase/m14-ai-assist-rate-limits.sql',
  'supabase/m15-multi-track-progress-sync.sql',
  'supabase/m16-subscriptions.sql',
  'supabase/m17-function-execution-grants.sql',
  'supabase/m18-entitlement-enforcement.sql',
  'supabase/m20-time-limited-access-codes.sql',
  'supabase/m21-project-items.sql',
];

const testFiles = [
  'supabase/test/m1-rls-test.sql',
  'supabase/test/m12-learner-reflections-test.sql',
  'supabase/test/m13-learning-evidence-test.sql',
  'supabase/test/m2-enroll-test.sql',
  'supabase/test/m4-m6-m7-test.sql',
  'supabase/test/m10-delivery-test.sql',
  'supabase/test/m11-progress-sync-test.sql',
  'supabase/test/net-scenarios-test.sql',
  'supabase/test/m14-ai-assist-rate-limits-test.sql',
  'supabase/test/m15-multi-track-progress-test.sql',
  'supabase/test/m16-subscriptions-test.sql',
  'supabase/test/m17-function-execution-grants-test.sql',
  'supabase/test/m18-entitlement-enforcement-test.sql',
  'supabase/test/m20-access-codes-test.sql',
];

function preprocessPsql(sql, vars) {
  const out = [];
  for (const line of sql.split(/\r?\n/)) {
    const mSet = line.match(/^\\set\s+(\w+)\s+'([^']*)'\s*$/);
    if (mSet) {
      vars[mSet[1]] = mSet[2];
      continue;
    }
    if (/^\\set\s+ON_ERROR_STOP\b/.test(line)) continue;
    const mEcho = line.match(/^\\echo\s*(.*)$/);
    if (mEcho) {
      const msg = mEcho[1].replace(/^'(.*)'$/, '$1');
      if (msg) console.log('  ' + msg);
      continue;
    }
    out.push(line.replace(/:'(\w+)'/g, (_, k) => {
      if (!(k in vars)) throw new Error('Undefined psql variable: ' + k);
      return "'" + String(vars[k]).replace(/'/g, "''") + "'";
    }));
  }
  return out.join('\n');
}

async function main() {
  const db = new PGlite();
  try {
    console.log('Applying Supabase shim, base schema, and migrations (with idempotency checks)...');
    for (const rel of migrations) {
      const sql = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
      await db.exec(sql);
      if (rel.startsWith('supabase/m') || rel === 'supabase/net-scenarios.sql') {
        await db.exec(sql);
      }
      console.log('  ✓ ' + rel);
    }

    const vars = {};
    for (const rel of testFiles) {
      console.log('Running ' + rel + '...');
      const raw = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
      const sql = preprocessPsql(raw, vars);
      await db.exec(sql);
      console.log('  ✓ ' + rel + ' passed');
    }
    console.log('\nAll Supabase schema, idempotency, and RLS tests passed (PGlite).');
  } finally {
    await db.close();
  }
}

main().catch(err => {
  console.error('\n✗ Supabase PGlite test failed:', err && err.message || err);
  process.exit(1);
});
