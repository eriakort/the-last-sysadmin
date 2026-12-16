-- M16: Adversarial RLS, entitlement, webhook idempotency, and AI monthly quota tests.
\set ON_ERROR_STOP on

\set U_FREE  'f1111111-1111-1111-1111-111111111111'
\set U_PRO   'f2222222-2222-2222-2222-222222222222'
\set U_TEAM  'f3333333-3333-3333-3333-333333333333'
\set U_TRIAL 'f4444444-4444-4444-4444-444444444444'

reset role;
insert into auth.users (id, email) values
  (:'U_FREE', 'free@example.com'),
  (:'U_PRO', 'pro@example.com'),
  (:'U_TEAM', 'team@example.com'),
  (:'U_TRIAL', 'trial@example.com')
on conflict do nothing;

-- U_FREE represents an account whose 14-day trial already ended.
insert into public.user_trials (user_id, trial_started_at, trial_ends_at)
values (:'U_FREE', now() - interval '20 days', now() - interval '6 days')
on conflict (user_id) do update set
  trial_started_at = excluded.trial_started_at,
  trial_ends_at = excluded.trial_ends_at;

-- 1. Privilege checks: anon/authenticated cannot write billing tables or call service_role RPCs.
do $$
begin
  if has_function_privilege('anon', 'public.user_plan_tier(uuid)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.user_plan_tier(uuid)', 'EXECUTE') then
    raise exception 'user_plan_tier must be restricted to service_role';
  end if;
  if has_function_privilege('anon', 'public.consume_ai_assist_quota(uuid, integer)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.consume_ai_assist_quota(uuid, integer)', 'EXECUTE') then
    raise exception 'consume_ai_assist_quota must be restricted to service_role';
  end if;
  if has_function_privilege('anon', 'public.apply_subscription_event(text,text,uuid,text,text,text,text,integer,timestamptz,boolean,text,timestamptz)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.apply_subscription_event(text,text,uuid,text,text,text,text,integer,timestamptz,boolean,text,timestamptz)', 'EXECUTE') then
    raise exception 'apply_subscription_event must be restricted to service_role';
  end if;
end $$;

-- 2. Apply subscription events as service_role (idempotency, ordering, retries).
-- psql :variables are not substituted inside DO $$ blocks, so the IDs are written out here.
do $$
declare
  v_res jsonb;
  v_pro constant uuid := 'f2222222-2222-2222-2222-222222222222';
  v_team constant uuid := 'f3333333-3333-3333-3333-333333333333';
begin
  v_res := public.apply_subscription_event(
    'evt_pro_1', 'checkout.session.completed', v_pro, 'cus_pro_1', 'sub_pro_1',
    'pro_monthly', 'active', 1, null, false, 'price_pro_m', now() - interval '10 minutes'
  );
  if (v_res->>'applied')::boolean is not true then
    raise exception 'expected evt_pro_1 to apply: %', v_res;
  end if;

  -- Replay of the same event ID with a tampered plan is ignored.
  v_res := public.apply_subscription_event(
    'evt_pro_1', 'checkout.session.completed', v_pro, 'cus_pro_1', 'sub_pro_1',
    'team', 'active', 50, null, false, 'price_team', now()
  );
  if (v_res->>'duplicate')::boolean is not true or (v_res->>'applied')::boolean is true then
    raise exception 'duplicate webhook event must be rejected idempotently: %', v_res;
  end if;

  -- Stripe stamps subscription.created a moment before checkout.session.completed:
  -- it still applies (the Checkout event saved no event time) and sets the period.
  v_res := public.apply_subscription_event(
    'evt_pro_created', 'customer.subscription.created', v_pro, 'cus_pro_1', 'sub_pro_1',
    'pro_monthly', 'active', 1, now() + interval '30 days', false, 'price_pro_m', now() - interval '11 minutes'
  );
  if (v_res->>'applied')::boolean is not true then
    raise exception 'subscription.created must override checkout-started access: %', v_res;
  end if;
  if (select current_period_end from public.subscriptions where user_id = v_pro) is null then
    raise exception 'period end must come from the subscription event';
  end if;

  -- A later Checkout completion for the same subscription does not wipe the period.
  v_res := public.apply_subscription_event(
    'evt_pro_checkout_late', 'checkout.session.completed', v_pro, 'cus_pro_1', 'sub_pro_1',
    'pro_monthly', 'active', 1, null, false, 'price_pro_m', now()
  );
  if v_res->>'reason' <> 'already_active' or (select current_period_end from public.subscriptions where user_id = v_pro) is null then
    raise exception 'late checkout event must not overwrite the subscription: %', v_res;
  end if;

  -- An older event delivered after a newer one is ignored.
  v_res := public.apply_subscription_event(
    'evt_pro_old', 'customer.subscription.updated', v_pro, 'cus_pro_1', 'sub_pro_1',
    'pro_monthly', 'past_due', 1, now() + interval '30 days', false, 'price_pro_m', now() - interval '1 day'
  );
  if v_res->>'reason' <> 'stale' or (select status from public.subscriptions where user_id = v_pro) <> 'active' then
    raise exception 'stale event must not change the subscription: %', v_res;
  end if;

  -- Team: a later event finds the user through the customer ID.
  v_res := public.apply_subscription_event(
    'evt_team_1', 'checkout.session.completed', v_team, 'cus_team_1', 'sub_team_1',
    'team', 'active', 25, null, false, 'price_team', now() - interval '5 minutes'
  );
  if (v_res->>'applied')::boolean is not true then
    raise exception 'expected evt_team_1 to apply: %', v_res;
  end if;
  v_res := public.apply_subscription_event(
    'evt_team_2', 'customer.subscription.updated', null, 'cus_team_1', 'sub_team_1',
    'team', 'active', 50, now() + interval '60 days', true, 'price_team', now() - interval '4 minutes'
  );
  if (v_res->>'applied')::boolean is not true or (select seat_limit from public.subscriptions where user_id = v_team) <> 50 then
    raise exception 'expected customer_id lookup and paid seats on evt_team_2: %', v_res;
  end if;

  -- Unknown user: not recorded as processed, so Stripe's retry can apply it later.
  v_res := public.apply_subscription_event(
    'evt_orphan', 'customer.subscription.updated', null, 'cus_unknown', 'sub_x',
    'pro_monthly', 'active', 1, null, false, 'price_pro_m', now()
  );
  if v_res->>'reason' <> 'user_not_found' or exists (select 1 from public.billing_webhook_events where event_id = 'evt_orphan') then
    raise exception 'unknown-user event must stay retryable: %', v_res;
  end if;
end $$;

-- Invalid plan or status is rejected (so the webhook answers with an error and Stripe retries).
do $$
begin
  begin
    perform public.apply_subscription_event('evt_bad_plan', 'customer.subscription.updated', 'f2222222-2222-2222-2222-222222222222', 'cus_pro_1', 'sub_pro_1',
      'platinum', 'active', 1, null, false, null, now());
    raise exception 'invalid plan was accepted';
  exception when others then
    if sqlerrm not like 'invalid plan_id%' then raise; end if;
  end;
end $$;

-- 3. Authenticated user isolation & anti-self-upgrade checks.
set role authenticated;
select test.login(:'U_FREE');
select test.expect('U_FREE sees 0 subscriptions', (select count(*) from public.subscriptions), 0);
select test.expect_denied('U_FREE cannot self-insert a pro subscription',
  $q$ insert into public.subscriptions (id, user_id, plan_id, status) values ('hack1', 'f1111111-1111-1111-1111-111111111111', 'pro_monthly', 'active') $q$);
select test.expect_denied('U_FREE cannot read billing_customers',
  $q$ select count(*) from public.billing_customers $q$);
select test.expect_denied('U_FREE cannot read billing_webhook_events',
  $q$ select count(*) from public.billing_webhook_events $q$);

do $$
declare
  v_ent jsonb;
begin
  v_ent := public.get_my_entitlements();
  if v_ent->>'tier' <> 'free' or (v_ent->>'ai_monthly_limit')::int <> 10 then
    raise exception 'expected free tier entitlements, got %', v_ent;
  end if;
end $$;

select test.login(:'U_PRO');
select test.expect('U_PRO sees only its own subscription (1)', (select count(*) from public.subscriptions), 1);
select test.expect('U_PRO cannot see U_TEAM subscription',
  (select count(*) from public.subscriptions where user_id = :'U_TEAM'::uuid), 0);
select test.expect_denied('U_PRO cannot self-upgrade its subscription to team',
  $q$ update public.subscriptions set plan_id = 'team', seat_limit = 100 where user_id = 'f2222222-2222-2222-2222-222222222222' $q$);

do $$
declare
  v_ent jsonb;
begin
  v_ent := public.get_my_entitlements();
  if v_ent->>'tier' <> 'pro' or (v_ent->>'ai_monthly_limit')::int <> 300
     or (v_ent->'features'->>'full_exam_banks')::boolean is not true then
    raise exception 'expected pro tier entitlements, got %', v_ent;
  end if;
end $$;

-- 4. Expired subscription must revert tier to free automatically.
reset role;
update public.subscriptions
  set current_period_end = now() - interval '1 hour'
  where user_id = :'U_PRO'::uuid;

set role authenticated;
select test.login(:'U_PRO');
do $$
declare
  v_ent jsonb;
begin
  v_ent := public.get_my_entitlements();
  if v_ent->>'tier' <> 'free' or (v_ent->>'ai_monthly_limit')::int <> 10 then
    raise exception 'expired pro subscription must downgrade to free, got %', v_ent;
  end if;
end $$;

-- 5. Monthly AI quota enforcement (Free = 10/month; Pro = 300/month).
reset role;
do $$
declare
  i integer;
  v_q jsonb;
begin
  for i in 1..10 loop
    v_q := public.consume_ai_assist_quota('f1111111-1111-1111-1111-111111111111'::uuid, 50);
    if (v_q->>'allowed')::boolean is not true then
      raise exception 'free AI request % should succeed: %', i, v_q;
    end if;
  end loop;
  v_q := public.consume_ai_assist_quota('f1111111-1111-1111-1111-111111111111'::uuid, 50);
  if (v_q->>'allowed')::boolean is true or v_q->>'reason' <> 'monthly_quota' then
    raise exception '11th free AI request must hit monthly_quota, got %', v_q;
  end if;

  -- U_TEAM has 500/month cap; 11th request must succeed.
  for i in 1..12 loop
    v_q := public.consume_ai_assist_quota('f3333333-3333-3333-3333-333333333333'::uuid, 50);
    if (v_q->>'allowed')::boolean is not true then
      raise exception 'team AI request % should succeed: %', i, v_q;
    end if;
  end loop;
end $$;

-- 6. First-login 14-day trial grants full access to everything, cannot be reset by user, and expires cleanly.
set role authenticated;
select test.login(:'U_TRIAL');
do $$
declare
  v_ent jsonb;
  v_ent2 jsonb;
begin
  v_ent := public.get_my_entitlements();
  if (v_ent->>'trial_active')::boolean is not true
     or (v_ent->>'trial_expired')::boolean is true
     or v_ent->>'plan_id' <> 'trial_14d'
     or v_ent->>'status' <> 'trialing'
     or (v_ent->>'trial_days_remaining')::int <> 14
     or (v_ent->>'ai_monthly_limit')::int <> 500
     or (v_ent->'features'->>'full_exam_banks')::boolean is not true
     or (v_ent->'features'->>'teacher_authoring')::boolean is not true
     or (v_ent->'features'->>'team_seats')::boolean is not true then
    raise exception 'expected full-access 14-day trial on first login, got %', v_ent;
  end if;

  -- Second login does not shift trial_started_at or trial_ends_at
  v_ent2 := public.get_my_entitlements();
  if v_ent2->>'trial_ends_at' <> v_ent->>'trial_ends_at' then
    raise exception 'trial_ends_at must stay immutable across logins (% vs %)', v_ent->>'trial_ends_at', v_ent2->>'trial_ends_at';
  end if;
end $$;

select test.expect('U_TRIAL can read only own user_trials row', (select count(*) from public.user_trials), 1);
select test.expect_denied('U_TRIAL cannot extend their own trial via RLS',
  $q$ update public.user_trials set trial_ends_at = now() + interval '90 days' where user_id = 'f4444444-4444-4444-4444-444444444444' $q$);
select test.expect_denied('U_TRIAL cannot delete their user_trials row to restart trial',
  $q$ delete from public.user_trials where user_id = 'f4444444-4444-4444-4444-444444444444' $q$);

reset role;
update public.user_trials
  set trial_ends_at = now() - interval '1 minute'
  where user_id = :'U_TRIAL'::uuid;

set role authenticated;
select test.login(:'U_TRIAL');
do $$
declare
  v_ent jsonb;
begin
  v_ent := public.get_my_entitlements();
  if (v_ent->>'trial_active')::boolean is true
     or (v_ent->>'trial_expired')::boolean is not true
     or v_ent->>'tier' <> 'free'
     or (v_ent->>'ai_monthly_limit')::int <> 10
     or (v_ent->'features'->>'full_exam_banks')::boolean is true then
    raise exception 'expired 14-day trial must downgrade to free, got %', v_ent;
  end if;
end $$;

select 'ok: M16 subscriptions, 14-day first-login trial, webhook idempotency, ordering, retries, expiration downgrade, and tiered AI monthly quotas verified' as result;
