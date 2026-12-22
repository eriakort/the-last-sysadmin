#!/usr/bin/env bash
# Local RLS test runner for M1. Spins up a throwaway database, applies the shim
# + base schema + M1 migration, then runs the adversarial isolation tests.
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

echo "Applying m1-classroom.sql (classroom schema + RLS)..."
run "$REPO/supabase/m1-classroom.sql" >/dev/null

echo "Re-applying m1-classroom.sql (idempotency check)..."
run "$REPO/supabase/m1-classroom.sql" >/dev/null 2>&1

echo "Applying m12-learner-reflections.sql..."
run "$REPO/supabase/m12-learner-reflections.sql" >/dev/null
echo "Re-applying m12-learner-reflections.sql (idempotency check)..."
run "$REPO/supabase/m12-learner-reflections.sql" >/dev/null 2>&1

echo "Applying m13-learning-evidence.sql..."
run "$REPO/supabase/m13-learning-evidence.sql" >/dev/null
echo "Re-applying m13-learning-evidence.sql (idempotency check)..."
run "$REPO/supabase/m13-learning-evidence.sql" >/dev/null 2>&1

echo "Applying m2-enrollment.sql (join-by-code function)..."
run "$REPO/supabase/m2-enrollment.sql" >/dev/null

echo "Re-applying m2-enrollment.sql (idempotency check)..."
run "$REPO/supabase/m2-enrollment.sql" >/dev/null 2>&1

echo "Applying m11-transactional-progress-sync.sql..."
run "$REPO/supabase/m11-transactional-progress-sync.sql" >/dev/null
echo "Re-applying m11-transactional-progress-sync.sql..."
run "$REPO/supabase/m11-transactional-progress-sync.sql" >/dev/null 2>&1

for m in m4-enroll-by-email m6-missions m7-scenarios m10-authored-delivery; do
  echo "Applying $m.sql..."
  run "$REPO/supabase/$m.sql" >/dev/null
  echo "Re-applying $m.sql (idempotency check)..."
  run "$REPO/supabase/$m.sql" >/dev/null 2>&1
done

echo "Applying net-scenarios.sql (Network Trainer classroom delivery)..."
run "$REPO/supabase/net-scenarios.sql" >/dev/null
echo "Re-applying net-scenarios.sql (idempotency check)..."
run "$REPO/supabase/net-scenarios.sql" >/dev/null 2>&1

echo "Applying m16-subscriptions.sql (user_trials needed by later tests)..."
run "$REPO/supabase/m16-subscriptions.sql" >/dev/null
echo "Re-applying m16-subscriptions.sql (idempotency check)..."
run "$REPO/supabase/m16-subscriptions.sql" >/dev/null 2>&1

echo "Running adversarial RLS tests (M1)..."
"${PSQL[@]}" -d "$DB" -f "$HERE/m1-rls-test.sql"

echo "Running learner-reflection RLS tests (M12)..."
"${PSQL[@]}" -d "$DB" -f "$HERE/m12-learner-reflections-test.sql"

echo "Running append-only learning-evidence RLS tests (M13)..."
"${PSQL[@]}" -d "$DB" -f "$HERE/m13-learning-evidence-test.sql"

echo "Running join-by-code tests (M2)..."
"${PSQL[@]}" -d "$DB" -f "$HERE/m2-enroll-test.sql"

echo "Running enroll-by-email + authoring-isolation tests (M4/M6/M7)..."
"${PSQL[@]}" -d "$DB" -f "$HERE/m4-m6-m7-test.sql"

echo "Running authored-mission delivery tests (M10)..."
"${PSQL[@]}" -d "$DB" -f "$HERE/m10-delivery-test.sql"

echo
echo "Running transactional progress-sync tests (M11)..."
"${PSQL[@]}" -d "$DB" -f "$HERE/m11-progress-sync-test.sql"

echo "Running Network Trainer scenario isolation and delivery tests..."
"${PSQL[@]}" -d "$DB" -f "$HERE/net-scenarios-test.sql"

echo "Applying m14-ai-assist-rate-limits.sql..."
run "$REPO/supabase/m14-ai-assist-rate-limits.sql" >/dev/null
echo "Re-applying m14-ai-assist-rate-limits.sql (idempotency check)..."
run "$REPO/supabase/m14-ai-assist-rate-limits.sql" >/dev/null 2>&1
echo "Running AI assistant rate-limit tests..."
"${PSQL[@]}" -d "$DB" -f "$HERE/m14-ai-assist-rate-limits-test.sql"

echo "Applying m15-multi-track-progress-sync.sql..."
run "$REPO/supabase/m15-multi-track-progress-sync.sql" >/dev/null
echo "Re-applying m15-multi-track-progress-sync.sql (idempotency check)..."
run "$REPO/supabase/m15-multi-track-progress-sync.sql" >/dev/null 2>&1
echo "Running multi-track progress sync tests (M15)..."
"${PSQL[@]}" -d "$DB" -f "$HERE/m15-multi-track-progress-test.sql"

echo "Applying m16-subscriptions.sql..."
run "$REPO/supabase/m16-subscriptions.sql" >/dev/null
echo "Re-applying m16-subscriptions.sql (idempotency check)..."
run "$REPO/supabase/m16-subscriptions.sql" >/dev/null 2>&1
echo "Running subscription & AI quota tests (M16)..."
"${PSQL[@]}" -d "$DB" -f "$HERE/m16-subscriptions-test.sql"

echo "Applying m17-function-execution-grants.sql..."
run "$REPO/supabase/m17-function-execution-grants.sql" >/dev/null
echo "Re-applying m17-function-execution-grants.sql (idempotency check)..."
run "$REPO/supabase/m17-function-execution-grants.sql" >/dev/null 2>&1
echo "Running M17 function execution grant tests..."
"${PSQL[@]}" -d "$DB" -f "$HERE/m17-function-execution-grants-test.sql"

echo "Applying m18-entitlement-enforcement.sql..."
run "$REPO/supabase/m18-entitlement-enforcement.sql" >/dev/null
echo "Re-applying m18-entitlement-enforcement.sql (idempotency check)..."
run "$REPO/supabase/m18-entitlement-enforcement.sql" >/dev/null 2>&1
echo "Running M18 entitlement enforcement tests..."
"${PSQL[@]}" -d "$DB" -f "$HERE/m18-entitlement-enforcement-test.sql"

echo "Applying m20-time-limited-access-codes.sql..."
run "$REPO/supabase/m20-time-limited-access-codes.sql" >/dev/null
echo "Re-applying m20-time-limited-access-codes.sql (idempotency check)..."
run "$REPO/supabase/m20-time-limited-access-codes.sql" >/dev/null 2>&1
echo "Running M20 access-code tests..."
"${PSQL[@]}" -d "$DB" -f "$HERE/m20-access-codes-test.sql"

echo "Applying m17-function-execution-grants.sql..."
run "$REPO/supabase/m17-function-execution-grants.sql" >/dev/null
echo "Re-applying m17-function-execution-grants.sql (idempotency check)..."
run "$REPO/supabase/m17-function-execution-grants.sql" >/dev/null 2>&1
echo "Running M17 function execution grant tests..."
"${PSQL[@]}" -d "$DB" -f "$HERE/m17-function-execution-grants-test.sql"

echo "Applying m21-project-items.sql..."
run "$REPO/supabase/m21-project-items.sql" >/dev/null
echo "Re-applying m21-project-items.sql (idempotency check)..."
run "$REPO/supabase/m21-project-items.sql" >/dev/null 2>&1

echo "Cleaning up..."
"${ADMIN[@]}" -c "drop database if exists $DB with (force);" >/dev/null
echo "Done."
