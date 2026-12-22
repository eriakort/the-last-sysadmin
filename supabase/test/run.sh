#!/usr/bin/env bash
# Supabase test runner on real PostgreSQL (CI). Spins up a throwaway database, applies the
# shim, the base schema and every migration, then runs the schema, RLS and RPC tests.
#
#   supabase/test/run.sh            # uses $PGHOST/$PGPORT or a local socket
#
# Requires a reachable Postgres you can create databases on (psql on PATH).
# This never touches your Supabase project.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"

PSQL=(psql -v ON_ERROR_STOP=1 -X -q)
ADMIN=("${PSQL[@]}" -d "${PGADMINDB:-postgres}")
DB="${M1_TEST_DB:-m1_rls_test}"

echo "Dropping/creating test database '$DB'..."
"${ADMIN[@]}" -c "drop database if exists $DB with (force);" >/dev/null
"${ADMIN[@]}" -c "create database $DB;" >/dev/null

run() { "${PSQL[@]}" -d "$DB" -f "$1"; }

echo "Applying shim (local Supabase stand-ins)..."
run "$HERE/shim.sql" >/dev/null

echo "Applying supabase-setup.sql (base schema)..."
run "$REPO/supabase-setup.sql" >/dev/null 2>&1

# Same order as run-pglite.mjs: every migration first (each applied twice to check that
# re-running is safe), then every test. Tests may rely on later migrations: since M18,
# classroom tests start 14-day trials (M16) so teachers are entitled to create classes.
MIGRATIONS=(
  m1-classroom
  m12-learner-reflections
  m13-learning-evidence
  m2-enrollment
  m11-transactional-progress-sync
  m4-enroll-by-email
  m6-missions
  m7-scenarios
  m10-authored-delivery
  net-scenarios
  m14-ai-assist-rate-limits
  m15-multi-track-progress-sync
  m16-subscriptions
  m17-function-execution-grants
  m18-entitlement-enforcement
  m20-time-limited-access-codes
  m21-project-items
  m17-function-execution-grants
)
for m in "${MIGRATIONS[@]}"; do
  echo "Applying $m.sql..."
  run "$REPO/supabase/$m.sql" >/dev/null
  echo "Re-applying $m.sql (idempotency check)..."
  run "$REPO/supabase/$m.sql" >/dev/null 2>&1
done

TESTS=(
  m1-rls-test
  m12-learner-reflections-test
  m13-learning-evidence-test
  m2-enroll-test
  m4-m6-m7-test
  m10-delivery-test
  m11-progress-sync-test
  net-scenarios-test
  m14-ai-assist-rate-limits-test
  m15-multi-track-progress-test
  m16-subscriptions-test
  m17-function-execution-grants-test
  m18-entitlement-enforcement-test
  m20-access-codes-test
)
for t in "${TESTS[@]}"; do
  echo "Running $t.sql..."
  "${PSQL[@]}" -d "$DB" -f "$HERE/$t.sql"
done

echo "Cleaning up..."
"${ADMIN[@]}" -c "drop database if exists $DB with (force);" >/dev/null
echo "Done."
