# Private question-bank export pipeline

The exporter produces the JSON envelope consumed by the private `premium-question-banks` Edge Function. It now covers all nine bank IDs in the server allowlist.

## Export

```sh
npm run export:private-banks
```

By default, files are written outside the repository to the operating system temporary directory `the-last-sysadmin-private-question-banks`. An explicit output directory can be supplied:

```sh
node tools/export-private-question-banks.js /secure/operator/workspace/private-banks
```

## Source adapters

| Private bank ID | Source |
|---|---|
| `linux` | `linux-quiz-bank.js` |
| `network` | Network Trainer bank modules |
| `ccna` | Network Trainer CCNA bank |
| `ccna-security` | Network Trainer `ccna-sec` bank |
| `ccnp-enterprise` | Network Trainer `ccnp-ent` bank |
| `ccnp-security` | Network Trainer `ccnp-sec` bank |
| `sql` | SQL Recall concept cards and mission diagnosis cards |
| `automation` | `automation-trainer/auto-quiz.js` |
| `ai-security` | `ai-security-trainer/aisec-quiz.js` |

The Network Trainer modules are loaded in the same order as `network-trainer/build-ui.js`. SQL questions are assembled through the same SQL Recall adapter used by the app; their topic and engine are retained as domain/objective metadata. Automation and AI Security source tags are normalized into domain/objective metadata without changing their question text, options, answers or explanations.

Every bank is checked for non-empty content, unique stable IDs, usable stems, at least three non-empty options, valid answer indexes, explanations and domain mappings. The test also asserts all nine allowlisted IDs are exported and applies minimum-size regression floors to the SQL, Automation and AI Security banks. Files are written with owner-only permissions (0600).

## Security and rollout boundary

The JSON files contain the full question content. They are generated into a local temporary/operator directory and must never be committed, published, attached to a public release, or placed in GitHub Pages. Upload only through an approved trusted operator workflow to the private Supabase Storage bucket.

This exporter does not upload content, deploy the Edge Function, apply M17/M18/M19, alter production configuration, or remove public JavaScript bank payloads. The browser quiz engines still need their separate authenticated runtime cutover and a deliberate free-sample experience before public payloads can be removed. Until that work is complete and the migrations, uploads and function deployment are authorized and completed, the private export pipeline alone does not make the current question banks private.
