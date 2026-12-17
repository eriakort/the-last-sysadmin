-- M20: time-limited, scope-based access codes for people and cohorts.
-- Codes are stored as SHA-256 hashes. Plaintext is returned once at creation.
-- Only the access-codes Edge Function (service_role) can manage or redeem codes.

begin;

create table if not exists public.access_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  code_prefix text not null,
  label text not null,
  scopes text[] not null,
  allowed_emails text[] not null default '{}',
  created_by uuid not null references auth.users(id) on delete restrict,
  max_redemptions integer not null default 1 check (max_redemptions between 1 and 10000),
  redemption_count integer not null default 0 check (redemption_count >= 0),
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint access_codes_valid_window check (expires_at > starts_at),
  constraint access_codes_valid_scopes check (
    cardinality(scopes) > 0
    and scopes <@ array['full_app','linux_sysadmin','network_sysadmin','sql_sysadmin','automation','ai_security']::text[]
  )
);

create table if not exists public.user_access_grants (
  id uuid primary key default gen_random_uuid(),
  access_code_id uuid not null references public.access_codes(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  scopes text[] not null,
  starts_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (access_code_id, user_id),
  constraint user_access_grants_valid_window check (expires_at > starts_at),
  constraint user_access_grants_valid_scopes check (
    cardinality(scopes) > 0
    and scopes <@ array['full_app','linux_sysadmin','network_sysadmin','sql_sysadmin','automation','ai_security']::text[]
  )
);

alter table public.access_codes enable row level security;
alter table public.user_access_grants enable row level security;
revoke all on public.access_codes from public, anon, authenticated;
revoke all on public.user_access_grants from public, anon, authenticated;
grant all on public.access_codes to service_role;
grant all on public.user_access_grants to service_role;

-- Atomic, concurrency-safe redemption. The caller identity and email come from
-- the Edge Function after Auth getUser() verifies the submitted JWT.
create or replace function public.redeem_access_code(
  p_code_hash text,
  p_user_id uuid,
  p_email text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c public.access_codes%rowtype;
  existing_grant public.user_access_grants%rowtype;
begin
  if p_user_id is null or p_code_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid access code' using errcode = '22023';
  end if;

  select * into c
    from public.access_codes
    where code_hash = p_code_hash
    for update;

  if not found or c.revoked_at is not null or c.starts_at > now()
     or c.expires_at <= now() or c.redemption_count >= c.max_redemptions then
    raise exception 'This access code is invalid, expired, revoked, or fully redeemed'
      using errcode = '22023';
  end if;

  if cardinality(c.allowed_emails) > 0
     and lower(coalesce(p_email, '')) <> all(c.allowed_emails) then
    raise exception 'This access code is restricted to a different email address'
      using errcode = '42501';
  end if;

  select * into existing_grant
    from public.user_access_grants
    where access_code_id = c.id and user_id = p_user_id;

  if found then
    if existing_grant.revoked_at is null and existing_grant.expires_at > now() then
      return jsonb_build_object('ok', true, 'already_redeemed', true, 'expires_at', existing_grant.expires_at, 'scopes', existing_grant.scopes);
    end if;
    raise exception 'This account has already redeemed this code'
      using errcode = '22023';
  end if;

  insert into public.user_access_grants
    (access_code_id, user_id, scopes, starts_at, expires_at)
  values
    (c.id, p_user_id, c.scopes, greatest(c.starts_at, now()), c.expires_at);

  update public.access_codes
    set redemption_count = redemption_count + 1
    where id = c.id;

  return jsonb_build_object('ok', true, 'already_redeemed', false, 'expires_at', c.expires_at, 'scopes', c.scopes);
end;
$$;

revoke all on function public.redeem_access_code(text, uuid, text) from public, anon, authenticated;
grant execute on function public.redeem_access_code(text, uuid, text) to service_role;

-- Existing paid/trial entitlements remain intact. Access-code scopes add
-- temporary, revocable entitlements; a full_app grant unlocks every feature.
create or replace function public.has_feature(p_feature text)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_plan text := 'free';
  v_status text := 'none';
  v_period_end timestamptz;
  v_trial_end timestamptz;
  v_granted boolean := false;
begin
  if v_uid is null then return false; end if;

  select exists (
    select 1
    from public.user_access_grants g
    where g.user_id = v_uid
      and g.revoked_at is null
      and g.starts_at <= now()
      and g.expires_at > now()
      and (
        'full_app' = any(g.scopes)
        or (p_feature = 'access_linux_sysadmin' and 'linux_sysadmin' = any(g.scopes))
        or (p_feature = 'access_network_sysadmin' and 'network_sysadmin' = any(g.scopes))
        or (p_feature = 'access_sql_sysadmin' and 'sql_sysadmin' = any(g.scopes))
        or (p_feature = 'access_automation' and 'automation' = any(g.scopes))
        or (p_feature = 'access_ai_security' and 'ai_security' = any(g.scopes))
      )
  ) into v_granted;

  if v_granted then return true; end if;

  select s.plan_id, s.status, s.current_period_end
    into v_plan, v_status, v_period_end
    from public.subscriptions s where s.user_id = v_uid limit 1;

  if not found then
    select t.trial_ends_at into v_trial_end
      from public.user_trials t where t.user_id = v_uid limit 1;
    if v_trial_end is not null and v_trial_end > now() then
      return p_feature in ('full_exam_banks','cloud_sync','ai_assist','teacher_authoring','team_seats');
    end if;
    return p_feature in ('cloud_sync','ai_assist');
  end if;

  if v_status not in ('trialing','active')
     or (v_period_end is not null and v_period_end <= now()) then
    return p_feature in ('cloud_sync','ai_assist');
  end if;

  if p_feature in ('cloud_sync','ai_assist') then return true; end if;
  if p_feature in ('full_exam_banks','teacher_authoring') then return v_plan in ('pro_monthly','pro_annual','team'); end if;
  if p_feature = 'team_seats' then return v_plan = 'team'; end if;
  return false;
end;
$$;
revoke all on function public.has_feature(text) from public, anon;
grant execute on function public.has_feature(text) to authenticated, service_role;

create or replace function public.get_my_access_scopes()
returns text[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(distinct u.scope order by u.scope), '{}'::text[])
  from public.user_access_grants g
  cross join lateral unnest(g.scopes) as u(scope)
  where g.user_id = auth.uid()
    and g.revoked_at is null
    and g.starts_at <= now()
    and g.expires_at > now();
$$;
revoke all on function public.get_my_access_scopes() from public, anon;
grant execute on function public.get_my_access_scopes() to authenticated, service_role;

commit;
