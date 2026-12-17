# Private question-bank export pipeline

This is the first client-data migration slice for M19. It exports the existing Linux and Networking question-bank sources into the JSON contract expected by the private `premium-question-banks` Edge Function.

## Export

```sh
npm run export:private-banks
```

By default, files are written outside the repository to the operating system temporary directory `the-last-sysadmin-private-question-banks`. An explicit output directory can be supplied:

```sh
node tools/export-private-question-banks.js /secure/operator/workspace/private-banks
```

The exporter loads Network Trainer bank modules in the same order as `network-trainer/build-ui.js`, then exports Linux. It validates IDs, stems, options, answer indexes and explanations, and writes versioned JSON payloads for:

- `linux`
- `network`
- `ccna`
- `ccna-security` (source track key `ccna-sec`)
- `ccnp-enterprise` (source track key `ccnp-ent`)
- `ccnp-security` (source track key `ccnp-sec`)

The files are generated artifacts containing proprietary-to-this-product question content. Do not commit them, publish them, attach them to a public release, or place them in GitHub Pages. Upload only through an approved trusted operator workflow to the private Supabase Storage bucket.

## Scope and rollout safety

This PR does not upload content, deploy the Edge Function, apply M17/M18/M19, or remove existing public JavaScript bank payloads. The browser modules still depend on those sources, so deleting or stripping them now would break the quizzes. The next slice must introduce entitlement-aware client loading and a deliberate free sample/fallback, then verify every affected quiz path before removing public payloads.

Automation, SQL and AI Security banks are not included in this first export slice because their question sources are assembled by separate engines and require track-specific adapters; do not infer that the full nine-bank allowlist is populated by this exporter.
