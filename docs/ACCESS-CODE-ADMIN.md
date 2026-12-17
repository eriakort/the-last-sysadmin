# Time-limited special access codes

The access-code feature supports individual grants and cohort/group codes.

## Available scopes

- `full_app`: grants all features checked through `public.has_feature`, including all private question banks.
- `linux_sysadmin`: Linux Sysadmin content and private Linux question bank.
- `network_sysadmin`: Network Sysadmin, CCNA and CCNP question banks.
- `sql_sysadmin`: SQL Sysadmin content and private SQL question bank.
- `automation`: Automation Sysadmin content and private Automation question bank.
- `ai_security`: AI Security content and private AI Security question bank.

A track grant does not imply a subscription to unrelated tracks. Existing free/core content remains available under the app's normal free-tier rules; this grant unlocks the premium entitlements for the selected area.

## Issuing codes

The Access codes control is available from the app HUD after sign-in.

1. Enter a person or cohort label.
2. Select one or more scopes. Leave `full_app` unselected when issuing a track-specific grant.
3. Set the maximum number of redemptions: use `1` for one person, or the cohort size for a group.
4. Set the access end date/time. Expiration is enforced by PostgreSQL on every entitlement check.
5. Optionally restrict redemption to one or more email addresses. If omitted, anyone with the code may redeem it until its redemption limit is reached.
6. Generate and copy the code. The plaintext is shown only once; the database stores only its SHA-256 hash.

A user must sign in with a non-anonymous account before redeeming. The grant is attached to that Supabase user ID, not to the browser or device. A user can redeem the same code only once. Administrators can revoke a code, which also revokes every active grant issued by it.

## Admin setup required before rollout

The Edge Function deliberately has no hard-coded administrator identity. Configure the Supabase Edge Function secret:

- `ACCESS_CODE_ADMIN_USER_IDS`: comma-separated Supabase Auth user UUIDs allowed to create, list and revoke codes.
- `QUESTION_BANK_ALLOWED_ORIGINS`: the same exact origin allowlist used by the private question-bank function; include the production app origin and any approved staging origin.

Find an administrator's Auth UUID in Supabase Authentication > Users. Do not use an email address or GitHub username in the allowlist. Keep the service-role key server-side; it is never exposed to the browser.

## Deployment sequence

This PR adds code and tests only. It does not change the live Supabase project.

1. Review and apply `supabase/m20-time-limited-access-codes.sql` after M17, M18 and M19 have been applied.
2. Deploy `supabase/functions/access-codes` with JWT verification enabled.
3. Set the secrets above and verify the configured origin.
4. Confirm the authenticated admin can create, list and revoke codes.
5. Test a single-use code, a group code, an email-restricted code, an expired code, a revoked code and each scope before enabling broad issuance.

Do not upload codes to source control, analytics, support tickets or public documentation. Treat the plaintext as a bearer credential. A code is not an entitlement until it has been redeemed by an authenticated user.
