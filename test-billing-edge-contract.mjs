// Static deployment and security contract for the Supabase Stripe Edge Functions.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const api = readFileSync(new URL("./supabase/functions/billing-api/index.ts", import.meta.url), "utf8");
const webhook = readFileSync(new URL("./supabase/functions/billing-webhook/index.ts", import.meta.url), "utf8");
const core = readFileSync(new URL("./supabase/functions/_shared/billing-core.mjs", import.meta.url), "utf8");

assert.match(api, /auth\.getUser\(token\)/, "Checkout and portal must validate the supplied user token");
assert.match(api, /PAID_PLAN_IDS\.includes\(planId\)/, "Checkout must allow only known paid plans");
assert.match(api, /alreadySubscribed: true/, "A second active subscription must be rejected");
assert.match(api, /checkoutForm\(/, "Checkout must use the shared, tested form builder");
assert.match(api, /isStripeHostedUrl\(data\.url\)/, "Only Stripe-hosted Checkout and portal URLs may be returned");
assert.match(api, /BILLING_ALLOWED_ORIGINS/, "Billing API must enforce configured browser origins");
assert.match(api, /Cache-Control.*no-store/, "Billing responses must not be cached");
assert.doesNotMatch(api, /console\.(log|error)\([^\n]*(STRIPE_SECRET_KEY|service_role)/i, "Secrets must never be logged");

assert.match(webhook, /await req\.text\(\)/, "Webhook signature must be checked against the exact raw body");
assert.match(webhook, /verifySignature\(rawBody/, "Webhook must verify Stripe's signature");
assert.match(webhook, /mapStripeEvent\(event/, "Webhook must use the shared event mapper");
assert.match(webhook, /admin\.rpc\("apply_subscription_event"/, "Webhook must persist through the idempotent database function");
assert.match(webhook, /webhookStatusFor\(data\)/, "Retryable orphan events must return a non-2xx response");
assert.match(webhook, /512 \* 1024/, "Webhook must cap request size");
assert.match(webhook, /STRIPE_WEBHOOK_SECRET/, "Webhook signing secret must be required");

assert.match(core, /APP_TAG = 'the-last-sysadmin'/);
assert.match(core, /for \(const prefix of \['metadata', 'subscription_data\\[metadata\\]'\]\)/, "Checkout must set metadata on both the session and subscription");
assert.match(core, /f\.set\(\x60\$\{prefix\}\\[app\\]\x60, APP_TAG\)/, "Checkout metadata must identify this application");
assert.match(core, /f\.set\(\x60\$\{prefix\}\\[user_id\\]\x60, user\.id\)/, "Checkout and subscription metadata must preserve the account owner");
assert.match(core, /Math\.abs\(nowSec - parsed\.timestamp\) > toleranceSec/, "Webhook signatures must enforce replay tolerance");
assert.match(core, /customer\.subscription\.updated/, "Subscription updates must be handled");
assert.match(core, /not_this_app/, "Events belonging to other products on a shared Stripe account must be ignored");

console.log("Stripe Edge Function security and deployment contract passed.");
