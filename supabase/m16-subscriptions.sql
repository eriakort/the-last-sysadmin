-- M16: Subscription billing customers, entitlements, webhook idempotency,
-- and tiered AI assistant monthly quotas.
-- Safe to re-run (idempotent).

begin;

create table if not exists public.billing_customers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  provider text not null default 'stripe' check (provider in ('stripe')),
  customer_id text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.billing_customers enable row level security;
revoke all on public.billing_customers from public, anon, authenticated;
grant all on public.billing_customers to service_role;

create table if not exists public.subscriptions (
  id text primary key,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  plan_id text not null default 'free' check (plan_id in ('free', 'pro_monthly', 'pro_annual', 'team')),
  status text not null default 'active' check (status in ('trialing', 'active', 'past_due', 'canceled', 'incomplete', 'unpaid')),
  seat_limit integer not null default 1 check (seat_limit >= 1 and seat_limit <= 5000),
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  provider text not null default 'stripe' check (provider in ('stripe')),
  provider_price_id text,
  updated_at timestamptz not null default now()
);

alter table public.subscriptions enable row level security;
create index if not exists subscriptions_user_idx on public.subscriptions (user_id);
revoke all on public.subscriptions from public, anon, authenticated;
grant select on public.subscriptions to authenticated;
grant all on public.subscriptions to service_role;

drop policy if exists subscriptions_select_own on public.subscriptions;
create policy subscriptions_select_own on public.subscriptions
  for select to authenticated
  using (user_id = auth.uid());

create table if not exists public.billing_webhook_events (
  event_id text primary key,
  provider text not null default 'stripe' check (provider in ('stripe')),
  event_type text not null,
  processed_at timestamptz not null default now()
);

alter table public.billing_webhook_events enable row level security;
revoke all on public.billing_webhook_events from public, anon, authenticated;
grant all on public.billing_webhook_events to service_role;

create table if not exists public.ai_assist_monthly_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  period_month text not null check (period_month ~ '^[0-9]{4}-[0-9]{2}$'),
  request_count integer not null default 0 check (request_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, period_month)
);

alter table public.ai_assist_monthly_usage enable row level security;
revoke all on public.ai_assist_monthly_usage from public, anon, authenticated;
grant select on public.ai_assist_monthly_usage to authenticated;
grant all on public.ai_assist_monthly_usage to service_role;

drop policy if exists ai_usage_select_own on public.ai_assist_monthly_usage;
create policy ai_usage_select_own on public.ai_assist_monthly_usage
  for select to authenticated
  using (user_id = auth.uid());

create table if not exists public.user_trials (
  user_id uuid primary key references auth.users(id) on delete cascade,
  trial_started_at timestamptz not null default now(),
  trial_ends_at timestamptz not null default (now() + interval '14 days'),
  created_at timestamptz not null default now()
);

alter table public.user_trials enable row level security;
revoke all on public.user_trials from public, anon, authenticated;
grant select on public.user_trials to authenticated;
grant all on public.user_trials to service_role;

drop policy if exists user_trials_select_own on public.user_trials;
create policy user_trials_select_own on public.user_trials
  for select to authenticated
  using (user_id = auth.uid());

create or replace function public.user_plan_tier(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when exists (
      select 1 from public.subscriptions s
      where s.user_id = p_user_id
        and s.status in ('trialing', 'active')
        and (s.current_period_end is null or s.current_period_end > now())
        and s.plan_id = 'team'
    ) then 'team'
    when exists (
      select 1 from public.subscriptions s
      where s.user_id = p_user_id
        and s.status in ('trialing', 'active')
        and (s.current_period_end is null or s.current_period_end > now())
        and s.plan_id in ('pro_monthly', 'pro_annual')
    ) then 'pro'
    when not exists (
      select 1 from public.subscriptions s where s.user_id = p_user_id
    ) and exists (
      select 1 from public.user_trials t
      where t.user_id = p_user_id and t.trial_ends_at > now()
    ) then 'team'
    else 'free'
  end;
$$;

revoke all on function public.user_plan_tier(uuid) from public, anon, authenticated;
grant execute on function public.user_plan_tier(uuid) to service_role;

create or replace function public.get_my_entitlements()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_sub record;
  v_has_sub_row boolean := false;
  v_trial record;
  v_trial_active boolean := false;
  v_trial_expired boolean := false;
  v_trial_started_at timestamptz := null;
  v_trial_ends_at timestamptz := null;
  v_trial_days_remaining integer := 0;
  v_tier text := 'free';
  v_plan_id text := 'free';
  v_status text := 'none';
  v_seat_limit integer := 1;
  v_period_end timestamptz := null;
  v_cancel_at_end boolean := false;
  v_period_month text := to_char((clock_timestamp() at time zone 'UTC'), 'YYYY-MM');
  v_ai_used integer := 0;
  v_ai_limit integer := 10;
begin
  if v_uid is null then
    return jsonb_build_object(
      'authenticated', false,
      'tier', 'free',
      'plan_id', 'free',
      'status', 'none',
      'seat_limit', 1,
      'current_period_end', null,
      'cancel_at_period_end', false,
      'trial_active', false,
      'trial_expired', false,
      'trial_started_at', null,
      'trial_ends_at', null,
      'trial_days_remaining', 0,
      'ai_used_this_month', 0,
      'ai_monthly_limit', 10,
      'features', jsonb_build_object(
        'full_exam_banks', false,
        'cloud_sync', false,
        'ai_assist', false,
        'teacher_authoring', false,
        'team_seats', false
      )
    );
  end if;

  select * into v_sub
  from public.subscriptions s
  where s.user_id = v_uid
  limit 1;
  v_has_sub_row := found;

  -- Record the user's one-time 14-day trial window on their very first login
  if not v_has_sub_row then
    insert into public.user_trials (user_id, trial_started_at, trial_ends_at)
    values (v_uid, now(), now() + interval '14 days')
    on conflict (user_id) do nothing;
  end if;

  select * into v_trial
  from public.user_trials t
  where t.user_id = v_uid
  limit 1;
  if found then
    v_trial_started_at := v_trial.trial_started_at;
    v_trial_ends_at := v_trial.trial_ends_at;
  end if;

  if v_has_sub_row then
    v_plan_id := v_sub.plan_id;
    v_status := v_sub.status;
    v_period_end := v_sub.current_period_end;
    v_cancel_at_end := v_sub.cancel_at_period_end;
    if v_sub.status in ('trialing', 'active')
      and (v_sub.current_period_end is null or v_sub.current_period_end > now()) then
      if v_sub.plan_id = 'team' then
        v_tier := 'team';
        v_seat_limit := greatest(v_sub.seat_limit, 5);
      elsif v_sub.plan_id in ('pro_monthly', 'pro_annual') then
        v_tier := 'pro';
        v_seat_limit := 1;
      end if;
    elsif v_trial_ends_at is not null and v_trial_ends_at <= now() then
      v_trial_expired := true;
    end if;
  elsif v_trial_ends_at is not null and v_trial_ends_at > now() then
    v_trial_active := true;
    v_tier := 'team';
    v_plan_id := 'trial_14d';
    v_status := 'trialing';
    v_seat_limit := 25;
    v_period_end := v_trial_ends_at;
    v_trial_days_remaining := greatest(1, ceil(extract(epoch from (v_trial_ends_at - now())) / 86400.0)::integer);
  elsif v_trial_ends_at is not null then
    v_trial_expired := true;
  end if;

  if v_tier = 'team' then
    v_ai_limit := 500;
  elsif v_tier = 'pro' then
    v_ai_limit := 300;
  else
    v_ai_limit := 10;
  end if;

  select coalesce(u.request_count, 0) into v_ai_used
  from public.ai_assist_monthly_usage u
  where u.user_id = v_uid and u.period_month = v_period_month;
  if not found then
    v_ai_used := 0;
  end if;

  return jsonb_build_object(
    'authenticated', true,
    'tier', v_tier,
    'plan_id', v_plan_id,
    'status', v_status,
    'seat_limit', v_seat_limit,
    'current_period_end', v_period_end,
    'cancel_at_period_end', v_cancel_at_end,
    'trial_active', v_trial_active,
    'trial_expired', v_trial_expired,
    'trial_started_at', v_trial_started_at,
    'trial_ends_at', v_trial_ends_at,
    'trial_days_remaining', v_trial_days_remaining,
    'ai_used_this_month', v_ai_used,
    'ai_monthly_limit', v_ai_limit,
    'features', jsonb_build_object(
      'full_exam_banks', v_tier in ('pro', 'team'),
      'cloud_sync', true,
      'ai_assist', true,
      'teacher_authoring', v_tier in ('pro', 'team'),
      'team_seats', v_tier = 'team'
    )
  );
end;
$$;

revoke all on function public.get_my_entitlements() from public, anon;
grant execute on function public.get_my_entitlements() to authenticated, service_role;

create or replace function public.consume_ai_assist_quota(
  p_user_id uuid,
  p_minute_limit integer default 20
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tier text;
  v_monthly_limit integer;
  v_period_month text := to_char((clock_timestamp() at time zone 'UTC'), 'YYYY-MM');
  v_new_count integer;
  v_current_count integer;
begin
  if p_user_id is null then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'unauthorized',
      'tier', 'free',
      'used', 0,
      'limit', 0
    );
  end if;

  if not exists (select 1 from public.subscriptions s where s.user_id = p_user_id)
     and exists (select 1 from auth.users u where u.id = p_user_id) then
    insert into public.user_trials (user_id, trial_started_at, trial_ends_at)
    values (p_user_id, now(), now() + interval '14 days')
    on conflict (user_id) do nothing;
  end if;

  v_tier := public.user_plan_tier(p_user_id);
  v_monthly_limit := case
    when v_tier = 'team' then 500
    when v_tier = 'pro' then 300
    else 10
  end;

  if not public.consume_ai_assist_rate_limit(p_user_id, p_minute_limit) then
    select coalesce(u.request_count, 0) into v_current_count
    from public.ai_assist_monthly_usage u
    where u.user_id = p_user_id and u.period_month = v_period_month;
    return jsonb_build_object(
      'allowed', false,
      'reason', 'rate_limit',
      'tier', v_tier,
      'used', coalesce(v_current_count, 0),
      'limit', v_monthly_limit
    );
  end if;

  insert into public.ai_assist_monthly_usage (user_id, period_month, request_count, updated_at)
  values (p_user_id, v_period_month, 1, now())
  on conflict (user_id, period_month)
  do update set
    request_count = public.ai_assist_monthly_usage.request_count + 1,
    updated_at = now()
  where public.ai_assist_monthly_usage.request_count < v_monthly_limit
  returning request_count into v_new_count;

  if v_new_count is null then
    select coalesce(u.request_count, 0) into v_current_count
    from public.ai_assist_monthly_usage u
    where u.user_id = p_user_id and u.period_month = v_period_month;
    return jsonb_build_object(
      'allowed', false,
      'reason', 'monthly_quota',
      'tier', v_tier,
      'used', coalesce(v_current_count, v_monthly_limit),
      'limit', v_monthly_limit
    );
  end if;

  return jsonb_build_object(
    'allowed', true,
    'reason', 'ok',
    'tier', v_tier,
    'used', v_new_count,
    'limit', v_monthly_limit
  );
end;
$$;

revoke all on function public.consume_ai_assist_quota(uuid, integer) from public, anon, authenticated;
grant execute on function public.consume_ai_assist_quota(uuid, integer) to service_role;

-- Stripe event time of the last change applied to each subscription, so a
-- late-arriving older event cannot overwrite newer state.
alter table public.subscriptions add column if not exists provider_event_at timestamptz;

-- The first version of this function had no event time; drop it so only one signature exists.
drop function if exists public.apply_subscription_event(text, text, uuid, text, text, text, text, integer, timestamptz, boolean, text);

create or replace function public.apply_subscription_event(
  p_event_id text,
  p_event_type text,
  p_user_id uuid,
  p_customer_id text,
  p_subscription_id text,
  p_plan_id text,
  p_status text,
  p_seat_limit integer default 1,
  p_period_end timestamptz default null,
  p_cancel_at_period_end boolean default false,
  p_price_id text default null,
  p_event_created timestamptz default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_inserted_event text;
  v_uid uuid := p_user_id;
  v_sub_id text;
  v_event_at timestamptz := coalesce(p_event_created, now());
  v_existing public.subscriptions%rowtype;
  v_changed integer;
begin
  if p_event_id is null or length(trim(p_event_id)) = 0 then
    raise exception 'event_id is required';
  end if;
  if p_plan_id is null or p_plan_id not in ('free', 'pro_monthly', 'pro_annual', 'team') then
    raise exception 'invalid plan_id %', p_plan_id;
  end if;
  if p_status is null or p_status not in ('trialing', 'active', 'past_due', 'canceled', 'incomplete', 'unpaid') then
    raise exception 'invalid status %', p_status;
  end if;

  insert into public.billing_webhook_events (event_id, provider, event_type)
  values (p_event_id, 'stripe', coalesce(nullif(trim(p_event_type), ''), 'unknown'))
  on conflict (event_id) do nothing
  returning event_id into v_inserted_event;

  if v_inserted_event is null then
    return jsonb_build_object('applied', false, 'duplicate', true);
  end if;

  if v_uid is null and p_customer_id is not null and length(trim(p_customer_id)) > 0 then
    select bc.user_id into v_uid
    from public.billing_customers bc
    where bc.customer_id = p_customer_id
    limit 1;
  end if;

  if v_uid is null or not exists (select 1 from auth.users u where u.id = v_uid) then
    -- Not recorded as processed, so Stripe's retry can apply it once the customer is linked.
    delete from public.billing_webhook_events where event_id = p_event_id;
    return jsonb_build_object('applied', false, 'duplicate', false, 'reason', 'user_not_found');
  end if;

  if p_customer_id is not null and length(trim(p_customer_id)) > 0 then
    insert into public.billing_customers (user_id, provider, customer_id, updated_at)
    values (v_uid, 'stripe', p_customer_id, now())
    on conflict (user_id) do update set
      customer_id = excluded.customer_id,
      updated_at = now();
  end if;

  v_sub_id := coalesce(nullif(trim(p_subscription_id), ''), 'sub_' || v_uid::text);
  select * into v_existing from public.subscriptions where user_id = v_uid;

  if found and p_event_type <> 'checkout.session.completed'
     and v_existing.provider_event_at is not null and v_event_at < v_existing.provider_event_at then
    return jsonb_build_object('applied', false, 'duplicate', false, 'reason', 'stale', 'user_id', v_uid);
  end if;

  -- Checkout completion only starts access; it never overrides a subscription that
  -- customer.subscription.* events already describe (they carry the authoritative status,
  -- period and quantity). It is saved without an event time, so those events always win
  -- even when Stripe stamped them a moment before the Checkout event.
  if p_event_type = 'checkout.session.completed' and found
     and v_existing.status in ('trialing', 'active', 'past_due')
     and (v_existing.id = v_sub_id or v_existing.provider_event_at is not null) then
    return jsonb_build_object('applied', false, 'duplicate', false, 'reason', 'already_active', 'user_id', v_uid);
  end if;

  insert into public.subscriptions (
    id, user_id, plan_id, status, seat_limit,
    current_period_end, cancel_at_period_end, provider, provider_price_id, provider_event_at, updated_at
  )
  values (
    v_sub_id,
    v_uid,
    p_plan_id,
    p_status,
    least(greatest(coalesce(p_seat_limit, 1), 1), 5000),
    p_period_end,
    coalesce(p_cancel_at_period_end, false),
    'stripe',
    p_price_id,
    case when p_event_type = 'checkout.session.completed' then null else v_event_at end,
    now()
  )
  on conflict (user_id) do update set
    id = excluded.id,
    plan_id = excluded.plan_id,
    status = excluded.status,
    seat_limit = excluded.seat_limit,
    current_period_end = excluded.current_period_end,
    cancel_at_period_end = excluded.cancel_at_period_end,
    provider_price_id = excluded.provider_price_id,
    provider_event_at = excluded.provider_event_at,
    updated_at = now()
  where p_event_type = 'checkout.session.completed'
     or public.subscriptions.provider_event_at is null
     or excluded.provider_event_at >= public.subscriptions.provider_event_at;
  get diagnostics v_changed = row_count;

  if v_changed = 0 then
    return jsonb_build_object('applied', false, 'duplicate', false, 'reason', 'stale', 'user_id', v_uid);
  end if;
  return jsonb_build_object('applied', true, 'duplicate', false, 'user_id', v_uid);
end;
$$;

revoke all on function public.apply_subscription_event(text, text, uuid, text, text, text, text, integer, timestamptz, boolean, text, timestamptz) from public, anon, authenticated;
grant execute on function public.apply_subscription_event(text, text, uuid, text, text, text, text, integer, timestamptz, boolean, text, timestamptz) to service_role;

commit;
