# Commercial release acceptance gates

Status: **Not yet accepted for commercial release**. This document defines evidence required; it does not assert that the gates have passed.

## 1. Product and learning outcomes
- [ ] Run the learner pilot in `docs/learner-pilot/PROTOCOL.md` with the planned learner segments.
- [ ] Record participant counts, completion rates, task success, time-on-task, hint use, pre/post results and delayed recall.
- [ ] Publish an anonymised findings summary; do not make learning-effectiveness claims before results support them.
- [ ] Resolve all critical learner-blocking defects and retest the release candidate.

## 2. Identity, access and data
- [ ] Apply reviewed database migrations M17, M18 and M19 to the intended Supabase project in order.
- [ ] Verify database grants and RLS with anon, authenticated, free, paid and team-seat test identities.
- [ ] Deploy the premium question-bank Edge Function with JWT verification enabled; verify the function independently validates the bearer token and entitlement.
- [ ] Move all premium question-bank content out of publicly served JavaScript and confirm unauthenticated users cannot retrieve it through static assets, APIs, source maps, caches or direct Storage URLs.
- [ ] Exercise account creation, OAuth, sign-in, sign-out, session expiry, password recovery, account deletion and cross-account progress isolation.
- [ ] Confirm backup, restore, retention, deletion and incident-response procedures.

## 3. Billing
- [ ] Configure Stripe sandbox products/prices and webhook endpoint only after an authorised operator approves the configuration.
- [ ] Test checkout, successful payment, cancellation, renewal, failed payment, refund, subscription downgrade/upgrade and webhook replay/idempotency.
- [ ] Verify entitlements are derived server-side and revoked/updated correctly after subscription state changes.
- [ ] Verify Team seat allocation, over-limit behavior and member removal.
- [ ] Complete sandbox acceptance before enabling live payments. Record evidence and operator sign-off.

## 4. Security and operations
- [ ] Review secrets, environment separation, least privilege, dependency alerts and deployment permissions.
- [ ] Run security tests against the deployed environment, not only local fixtures.
- [ ] Confirm rate limits, abuse controls, logging, monitoring, alert ownership and support escalation.
- [ ] Verify no sensitive tokens, personal data or premium content appear in client logs or analytics.
- [ ] Document rollback steps and perform a rollback rehearsal.

## 5. Accessibility and compatibility
- [ ] Complete the accessibility checklist in `ACCESSIBILITY-REVIEW.md`.
- [ ] Test keyboard-only operation, visible focus, screen-reader names/status, zoom/reflow, contrast and reduced motion.
- [ ] Test supported desktop and mobile browsers, narrow viewports and touch interaction.
- [ ] Fix critical and serious accessibility blockers before release.

## 6. Legal, privacy and commercial disclosures
- [ ] Obtain qualified review of Terms of Service, Privacy Notice, cookie/analytics disclosures and refund/cancellation terms for target jurisdictions.
- [ ] Identify the legal entity, contact details, governing law, support route and complaint process.
- [ ] Document controller/processor roles, subprocessors, international transfers, retention periods and data-subject request handling.
- [ ] Confirm consent flows and age/eligibility requirements for the intended audience.
- [ ] Review trademark/certification references and state clearly that the product is independent and not endorsed by certification vendors unless written authorisation exists.
- [ ] Review pricing, taxes, renewal cadence, cancellation and trial terms for clarity.

## Release decision
Release is blocked until every applicable critical gate has evidence, an owner and a recorded approval. A checked box without linked evidence is not acceptance. Record exceptions with risk owner, mitigation and expiry date; do not waive security, privacy or payment-integrity controls.
