# Premium question-bank private delivery

The premium bank delivery boundary is being introduced in M19.

## Storage contract

- Bucket: `premium-question-banks` (private; JSON only; 20 MiB object limit).
- Object names are fixed by the Edge Function allowlist: `<bank-id>.json`.
- Supported IDs: `linux`, `network`, `ccna`, `ccna-security`, `ccnp-enterprise`, `ccnp-security`, `sql`, `automation`, `ai-security`.
- Objects must be uploaded by an operator using the Supabase Dashboard or a trusted server-side process. Never put a service-role key in the browser or repository.
- Do not create `anon` or `authenticated` SELECT policies for this bucket. The Edge Function reads with the service key only after validating the user JWT and calling `has_feature('full_exam_banks')`.

## Edge Function

Deploy `supabase/functions/premium-question-banks/index.ts` as `premium-question-banks` with JWT verification enabled. Configure `QUESTION_BANK_ALLOWED_ORIGINS` if the app origin changes. It returns one JSON payload with `bank`, `version`, and `questions`; responses are explicitly non-cacheable.

## Important rollout sequence

1. Apply M17 and M18 to the live Supabase project, in order, after reviewing the migrations.
2. Apply M19 to create the private bucket.
3. Export each premium bank into the documented JSON object format and upload it to the private bucket.
4. Deploy the Edge Function and verify Free/expired-trial users receive 403 while active Pro/Team/trial users receive the correct bank.
5. Update each quiz module to request its bank from the function, preserving an intentional free sample if desired.
6. Only after all clients use the private endpoint, remove the premium question payloads from publicly served JavaScript files and verify they are no longer downloadable from GitHub Pages.

**M19 is only the secure storage and delivery foundation.** Until steps 1–6 are complete, the existing static JavaScript banks remain publicly accessible and must not be represented as protected or commercially secure.
