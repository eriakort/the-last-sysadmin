-- M16: Adversarial RLS, entitlement, webhook idempotency, and AI monthly quota tests.
\set ON_ERROR_STOP on

\set U_FREE 'f1111111-1111-1111-1111-111111111111'
\set U_PRO  'f2222222-2222-2222-2222-222222222222'
\set U_TEAM 'f3333333-3333-3333-3333-333333333333'

reset role;
insert into auth.users (id, email) values
  (:'U_FREE', 'free@example.com'),
  (:'U_PRO', 'pro@example.com'),
  (:'U_TEAM', 'team@example.com')
on conflict do nothing;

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
  if has_function_privilege('anon', 'public.apply_subscription_event(text,text,uuid,text,text,text,text,integer,timestamptz,boolean,text)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.apply_subscription_event(text,text,uuid,text,text,text,text,integer,timestamptz,boolean,text)', 'EXECUTE') then
    raise exception 'apply_subscription_event must be restricted to service_role';
  end if;
end $$;

-- 2. Apply subscription events as service_role (and check idempotency on duplicate event IDs).
do $$
declare
  v_res jsonb;
begin
  v_res := public.apply_subscription_event(
    'evt_pro_1', 'checkout.session.completed', :'U_PRO'::uuid, 'cus_pro_1', 'sub_pro_1',
    'pro_monthly', 'active', 1, now() + interval '30 days', false, 'price_pro_m'
  );
  if (v_res->>'applied')::boolean is not true then
    raise exception 'expected evt_pro_1 to apply: %', v_res;
  end if;

  -- Replay same event_id with tampered plan must be ignored.
  v_res := public.apply_subscription_event(
    'evt_pro_1', 'checkout.session.completed', :'U_PRO'::uuid, 'cus_pro_1', 'sub_pro_1',
    'team', 'active', 50, now() + interval '30 days', false, 'price_team'
  );
  if (v_res->>'duplicate')::boolean is not true or (v_res->>'applied')::boolean is true then
    raise exception 'duplicate webhook event must be rejected idempotently: %', v_res;
  end if;

  -- Team subscription resolves customer_id on subsequent event without explicit user_id.
  v_res := public.apply_subscription_event(
    'evt_team_1', 'checkout.session.completed', :'U_TEAM'::uuid, 'cus_team_1', 'sub_team_1',
    'team', 'active', 25, now() + interval '30 days', false, 'price_team'
  );
  if (v_res->>'applied')::boolean is not true then
    raise exception 'expected evt_team_1 to apply: %', v_res;
  end if;

  v_res := public.apply_subscription_event(
    'evt_team_2', 'customer.subscription.updated', null, 'cus_team_1', 'sub_team_1',
    'team', 'active', 40, now() + interval '60 days', true, 'price_team'
  );
  if (v_res->>'applied')::boolean is not true then
    raise exception 'expected customer_id lookup on evt_team_2: %', v_res;
  end if;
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
    v_q := public.consume_ai_assist_quota(:'U_FREE'::uuid, 50);
    if (v_q->>'allowed')::boolean is not true then
      raise exception 'free AI request % should succeed: %', i, v_q;
    end if;
  end loop;
  v_q := public.consume_ai_assist_quota(:'U_FREE'::uuid, 50);
  if (v_q->>'allowed')::boolean is true or v_q->>'reason' <> 'monthly_quota' then
    raise exception '11th free AI request must hit monthly_quota, got %', v_q;
  end if;

  -- U_TEAM has 500/month cap; 11th request must succeed.
  for i in 1..12 loop
    v_q := public.consume_ai_assist_quota(:'U_TEAM'::uuid, 50);
    if (v_q->>'allowed')::boolean is not true then
      raise exception 'team AI request % should succeed: %', i, v_q;
    end if;
  end loop;
end $$;

select 'ok: M16 subscriptions, webhook idempotency, expiration downgrade, and tiered AI monthly quotas verified' as result;
