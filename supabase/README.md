# Supabase schema & migrations

SQL for the accounts/classroom backend. Apply in your Supabase project via
**SQL Editor → New query → paste → Run**. All scripts are safe to re-run.

## Apply order

Run these **in order**. All are safe to re-run.

1. **`../supabase-setup.sql`** — base: `profiles`, `progress`, `race_results` (accounts, progress sync, race leaderboard).
2. **`m1-classroom.sql`** — M1: `classes`, `enrollments`, `assignments`, `attempts`, `feedback`, the `profiles.is_teacher` flag, the RLS helper functions, and every Row Level Security policy.
3. **`m12-learner-reflections.sql`** — M12: private learner-authored reflections with optional assignment/mission context; staff reads are limited to currently enrolled learners.
4. **`m13-learning-evidence.sql`** — M13: append-only hint-request and mission-completion evidence, with learner and currently enrolled class-staff RLS.
5. **`m2-enrollment.sql`** — M2: `enroll_by_code()` so a student can join a class with a code.
6. **`m4-enroll-by-email.sql`** — M4: `enroll_by_email()` so class staff can add a student by email.
7. **`m6-missions.sql`** — M6: `authored_missions` (the no-code mission editor's storage).
8. **`m7-scenarios.sql`** — M7: `scenarios` (groups of authored missions).
9. **`m10-authored-delivery.sql`** — delivery: `get_class_missions()` so students can read (and play) the authored missions assigned to their class.
10. **`net-scenarios.sql`** — Network Trainer classroom scenario storage and class-member-only delivery. Run after M10; it reuses the shared classroom assignments table.
11. **`m11-transactional-progress-sync.sql`** — atomic `merge_progress()` RPC, recursive filesystem merge, deletion tombstones, and RPC-only progress writes.
12. **`m14-ai-assist-rate-limits.sql`** — per-user, per-minute limit for the AI assistant Edge Function (`consume_ai_assist_rate_limit()`). M16 builds its monthly quota on it.
13. **`m15-multi-track-progress-sync.sql`** — `track_progress` table and atomic `merge_track_progress()` RPC for SQL, Automation and AI Security Sysadmin progress sync. **Already applied it before AI Security existed? Run it again:** it widens the track check to include `aisec` and replaces the function. Until then, AI Security sync reports an error and keeps progress in the browser.
14. **`m16-subscriptions.sql`** — `billing_customers`, `subscriptions`, `billing_webhook_events`, `ai_assist_monthly_usage`, and `user_trials` tables plus `get_my_entitlements()`, `consume_ai_assist_quota()`, and `apply_subscription_event()` RPCs for 14-day first-login full-access trials, subscription billing, and tiered AI quotas. Re-running it is safe and idempotent.

15. **`m21-project-items.sql`** — cross-track project items on `assignments` (`items jsonb`, `opens_at`). A project can mix Linux, Network, SQL, Automation and AI Security work. `mission_ids` stays as the attempt keys.

Skipping any of 3–15 leaves the matching feature unavailable (reflections, learning evidence, join-by-code, add-by-email, the mission editor, the scenario builder, playing custom missions, Network Trainer classroom delivery, SQL/Automation/AI Security cloud sync, subscription entitlements/quotas, or cross-track project items), since the function or table it needs won't exist. M3 (assignments) and M5 (feedback) need no new SQL — their tables ship in `m1-classroom.sql`. M12 and M13 are additive and do not change existing progress or attempt records.

Apart from the Edge Functions below, there is no server code: the game talks to
Supabase directly with the anon key, and RLS is what keeps tenants apart.

## Edge Functions

| Function | JWT verification | Purpose |
| --- | --- | --- |
| `ai-assist` | on | AI learning assistant (`AI_API_KEY`; per-minute limit and monthly quota from M14/M16). |
| `billing-api` | **off** (it checks the user's token itself; `plans` is public) | `GET plans`, `POST checkout`, `POST portal`. Allowed browser origins: `BILLING_ALLOWED_ORIGINS` (default: the GitHub Pages site and localhost:3000). |
| `billing-webhook` | **off** (Stripe signs requests instead) | Stripe webhook: verifies `Stripe-Signature`, ignores other products on the Stripe account, applies events with `apply_subscription_event()`. |

Both billing functions import `functions/_shared/billing-core.mjs`, which `billing-server.js`
(Express, for self-hosting) uses too. Deploy with the Supabase CLI:

```bash
supabase functions deploy billing-api --no-verify-jwt
supabase functions deploy billing-webhook --no-verify-jwt
```

## Billing setup (Stripe)

Do this in a **Stripe sandbox** first; repeat it in live mode only when the sandbox flow works.

1. **Products and prices** (Product catalog): create recurring USD prices for
   Pro Monthly ($15 / month), Pro Annual ($120 / year) and Team & Classroom ($49 / month, quantity 1 = 25 seats).
   Copy each price ID (`price_…`).
2. **Customer portal** (Settings → Billing → Customer portal): save a configuration. Stripe keeps a separate portal
   configuration per sandbox and for live mode, and portal sessions fail until one is saved. Allow cancellation and,
   if you want, switching between the three prices.
3. **Webhook** (Developers → Webhooks → Add destination): endpoint
   `https://<project-ref>.supabase.co/functions/v1/billing-webhook`, events
   `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`. Copy its signing secret (`whsec_…`).
4. **Secrets** (Supabase Dashboard → Edge Functions → Secrets, or `supabase secrets set`):
   `STRIPE_SECRET_KEY` (the sandbox's `sk_test_…`), `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PRO_MONTHLY`,
   `STRIPE_PRICE_PRO_ANNUAL`, `STRIPE_PRICE_TEAM_MONTHLY`. Until they are set, checkout and the portal answer
   "not configured yet" and the webhook answers 503.
5. **Test:** sign in on the site, open Plans, buy Pro Monthly with a Stripe test card, and check that
   `public.subscriptions` gets a row and the Account tab shows Pro. Open Manage billing, cancel, and check the plan
   drops back when Stripe ends the subscription.

How events are handled: the webhook acts only on Checkout sessions this app created (tagged
`metadata.app = the-last-sysadmin`) and on subscriptions whose price is one of the three configured
prices, so other products on the same Stripe account are ignored. Team seats come from the paid
quantity (25 per unit), never from the browser. The plan's renewal date is read from the subscription
item (`items.data[].current_period_end`, where Stripe API versions from 2025-03-31 put it).
Duplicate events are ignored, events older than the stored state are ignored, and an event for a
user the database cannot find yet is answered with 409 so Stripe retries it.

> **OAuth sign-in** (Google / Microsoft / GitHub) is configured in the Supabase
> dashboard (**Authentication → Providers**), not in SQL. Email + magic-link work
> with no extra setup.

> **Authoring and delivery:** Teachers can create and group authored missions in
> `authored_missions` and `scenarios`. M10 adds `get_class_missions()` so enrolled
> students can retrieve authored missions assigned directly or through a scenario.
> Built-in missions remain assignable as well.

## Progress sync hardening (M11)

After applying M11, the browser reads its own progress row but can no longer write it directly. It sends progress through the authenticated `merge_progress(jsonb)` RPC. The function derives the user ID from `auth.uid()`, locks the user progress row, merges against the latest committed state, and writes the result in one transaction. Filesystem deletions are carried as path tombstones so stale copies do not reappear. A file or directory recreated with a newer modification time wins over an older tombstone.

M11 is a required deployment migration. Until it is applied to the connected Supabase project, cloud writes are unavailable; the browser keeps its local save and retries on a later save or sign-in. Coordinate the migration with the matching frontend deployment: older frontend builds still use direct table upserts and will no longer be able to write after M11 revokes those privileges. Local browser saves are retained during the transition. Run `supabase/test/run.sh` before deploying.

## What M1 guarantees

- **Open professor sign-up:** any signed-in user can set their *own* `is_teacher` and start creating classes. No one can set it on anyone else.
- **Tenant isolation:** a teacher sees only their own classes and the students in them. No teacher, TA, or student can read or write another tenant's rosters, attempts, grades, or feedback.
- **Privacy split:** a profile is a public handle (display name + avatar — the race leaderboard already shows it). The sensitive data (enrollments, attempts, feedback, learner reflections and task evidence) is private to the student and their current class staff. Removing a learner revokes staff access to their class-linked reflections and learning evidence. Email stays in `auth.users` and is never exposed through these tables.
- **Formative grading:** auto-grades are practice/participation only, so the anon-key + RLS stack is sufficient. Tamper-resistant grading (Edge Functions) is deliberately deferred.

## Testing the policies

`test/` contains an **adversarial RLS test suite** that stands up teachers,
students, and a TA, then asserts that each role can read and write exactly what
it should and nothing it shouldn't. It covers:

- **M1** — tenant isolation across classes, enrollments, assignments, attempts, and feedback; TAs may add students but cannot grant TA privileges.
- **M2** — join-by-code (valid / invalid / duplicate, roster visibility).
- **M4 / M6 / M7** — enroll-by-email (staff only, student role forced), and author-isolation of authored missions and scenarios.
- **M10** — authored-mission delivery: a class member gets exactly the authored missions assigned to their class (directly or via a scenario); outsiders get none.
- **M11** — transactional progress sync: authenticated RPC writes, row locking, recursive merge behavior and deletion-tombstone handling.
- **M12** — learner reflections: own-row access, class-owner/TA reads only for currently enrolled learners, cross-class denial, assignment/mission consistency, and staff-access revocation after learner removal.
- **M13** — learning evidence: own-history access, class-owner/TA reads for currently enrolled learners, cross-class denial, append-only enforcement, and staff-access revocation after learner removal.
- **Network Trainer** — author-only scenario CRUD, mixed-assignment filtering, class-member delivery, outsider denial, and anonymous execution denial.

It runs against a **local Postgres** (not your Supabase project): `test/shim.sql`
recreates just enough of Supabase (the `auth` schema, `auth.uid()`, the
`anon`/`authenticated` roles) to exercise the *real* policies.

```bash
# needs a local Postgres you can create databases on (psql on PATH)
export PGHOST=/your/socket/or/host PGPORT=5432 PGUSER=postgres
supabase/test/run.sh
# ends with: ALL RLS TESTS PASSED
```

If you change a policy in any migration, re-run this before deploying.
