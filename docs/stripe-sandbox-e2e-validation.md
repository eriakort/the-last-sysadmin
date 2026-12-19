# Stripe sandbox end-to-end validation

This runbook is for **The Last Sysadmin** Stripe integration. Use a dedicated Stripe
sandbox, never live mode, for all acceptance testing.

## Current verified state

The connected Stripe sandbox was inspected read-only on 2026-12-16. It contained
no products, active prices, subscriptions, or webhook endpoints. Therefore the
application's Checkout and renewal lifecycle cannot yet be validated against a
real Stripe sandbox event stream.

The repository has automated tests for the shared billing core, Checkout request
construction, signature verification, event mapping, duplicate/stale-event
handling, and the self-hosted billing router. The Edge Function contract is also
checked by `test-billing-edge-contract.mjs`. These tests do not substitute for
a real Checkout-to-webhook acceptance run.

## Required sandbox configuration

Create the following in a dedicated Stripe sandbox, then store the resulting
values only in Supabase Edge Function secrets:

- One recurring product/price for Pro Monthly (USD 15 / month).
- One recurring product/price for Pro Annual (USD 120 / year).
- One recurring product/price for Team (USD 49 / month; one unit represents
  25 seats).
- A webhook endpoint pointing to the deployed `billing-webhook` function.
- Subscribe to `checkout.session.completed`,
  `customer.subscription.created`, `customer.subscription.updated`, and
  `customer.subscription.deleted`.

Set these secrets: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
`STRIPE_PRICE_PRO_MONTHLY`, `STRIPE_PRICE_PRO_ANNUAL`, and
`STRIPE_PRICE_TEAM_MONTHLY`. Keep the service-role key and Stripe secrets
server-side only. Deploy `billing-webhook` with Supabase JWT verification
disabled; Stripe signature verification is its authentication mechanism.
Deploy `billing-api` with `--no-verify-jwt` because `GET /plans` is public;
`POST /checkout` and `POST /portal` verify the caller's Bearer JWT inside the function.
Do not deploy M19's premium-bank function until M17, M18, and M19 have been
applied to the production Supabase project in order.

## Acceptance sequence

1. Confirm the plan catalog reports all three paid plans as configured.
2. Create a fresh test learner and start Pro Monthly Checkout.
3. Complete Checkout with a Stripe test payment method.
4. Confirm the webhook event is accepted once and the subscription row becomes
   active with the correct user, plan, price, and period end.
5. Replay the same event; confirm no second state change occurs.
6. Send an older subscription update after a newer one; confirm it is ignored.
7. Update the subscription quantity for Team; confirm seat capacity is
   derived server-side as 25 seats per paid unit.
8. Cancel at period end; confirm access remains until the period expires.
9. Cancel immediately; confirm the subscription becomes canceled and paid
   entitlements are withdrawn.
10. Open the customer portal and verify plan changes and cancellation work.
11. Verify unrelated Stripe products/events are ignored.
12. Verify invalid signatures, expired signatures, and oversized payloads fail.

Record the Stripe event IDs, expected database state, observed database state,
and result for every step. Never paste secret values into issue comments, logs,
or chat.

## Release gate

The Stripe integration is not commercially accepted until the above sequence
has been executed in the sandbox and the database state has been checked.
A green CI run alone is not proof of a successful payment lifecycle.
