# Final commercial release acceptance — Batch 8

**Current decision: NO-GO.** This batch adds an evidence ledger and a deterministic release gate. It does not manufacture evidence or claim that production, learner, payment, accessibility or legal checks have happened.

## How to run

```sh
node tools/check-commercial-release.js
node test-commercial-release-gate.js
```

The release check exits non-zero while any gate is pending/blocked, or when a gate marked passed lacks all of: owner, independent reviewer, review date, approval and at least one evidence reference. Evidence must relate to the exact release candidate and target environment. A passing local unit test is not evidence that a production control is deployed.

## Evidence ledger

Update `evidence-ledger.json` only after the work is actually performed. For every gate:
- set status to `passed` only after verification; otherwise leave `pending` or set `blocked`;
- identify the accountable owner and a reviewer distinct from the owner;
- link durable evidence (test run, redacted report, deployment record, pilot results or signed review);
- record an ISO-8601 review timestamp and explicit approval.

Do not put secrets, access tokens, personal learner data, payment data or unredacted security findings in the ledger. Store restricted evidence in an appropriately access-controlled system and link to its reference.

## Release blockers carried forward

1. **Production Supabase:** M17, M18 and M19 have not been applied to the live project. Deployment and verification require an authorised operator; this PR does not run migrations.
2. **Premium content:** M19 is only the private-delivery foundation. Bank exports/uploads and quiz-module endpoint migration remain incomplete; premium content is still embedded in public client assets until that work is completed.
3. **Billing:** Stripe sandbox products/prices/webhook configuration and full lifecycle acceptance remain outstanding. This PR creates no Stripe resources.
4. **Learning efficacy:** the pilot protocol exists, but no pilot has been conducted. Results must be recorded using the pilot results template.
5. **Question quality:** the structural audit found eight existing content defects; vendor-objective accuracy review and remediation remain required.
6. **Identity:** password recovery, OAuth reliability, session lifecycle, account deletion and cross-account isolation require end-to-end verification.
7. **Accessibility, compatibility, legal/privacy and operations:** manual reviews, qualified jurisdictional review, browser/device coverage, backup/restore and rollback rehearsals remain outstanding.

## Go/no-go rule

The release is **GO** only when every required gate in the ledger is passed with evidence and independent approval, the evidence is for the same release commit, and no unresolved critical/high-risk issue remains. Otherwise the decision is **NO-GO**. Any exception requires documented risk acceptance by the accountable business owner, mitigation and expiry; security, privacy and payment-integrity controls are not waivable.

## Operator boundary

This repository change is documentation and local validation only. It does not deploy code, apply Supabase migrations, alter production settings, configure Stripe, run a learner study or provide legal approval.
