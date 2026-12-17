-- M20: expiring, scoped access codes for individuals and cohorts.
-- Run after M18. No access-code plaintext is stored in PostgreSQL.

begin;

create table if not exists public.access_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  label text not null check (length(trim(label)) between 1 and 120),
  scopes text[] not null check (
    cardinality(scopes) between 1 and 6
    and scopes <@ array['all','linux_sysadmin','network_sysadmin','sql_sysadmin','automation','ai_security']::text[]
  ),
  allowed_emails text[] not null default '{}',
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  max_redemptions integer not null default 1 check (max_redemptions between 1 and 10000),
  redemption_count integer not null default 0 check (redemption_count >= 0),
  revoked_at timestamptz,
  constraint access_codes_valid_window check (expires_at > starts_at),
  constraint access_codes_full_scope_exclusive check (not ('all' = any(scopes)) or cardinality(scopes) = 1)
);

create table if not exists public.access_code_redemptions (
  id uuid primary key default gen_random_uuid(),
  access_code_id uuid not null references public.access_codes(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  redeemed_at timestamptz not null default now(),
  unique (access_code_id, user_id)
);

create index if not exists access_codes_active_expiry_idx
  on public.access_codes (expires_at) where revoked_at is null;
create index if not exists access_code_redemptions_user_idx
  on public.access_code_redemptions (user_id, redeemed_at desc);

alter table public.access_codes enable row level security;
alter table public.access_code_redemptions enable row level security;
revoke all on public.access_codes, public.access_code_redemptions from public, anon, authenticated;
grant all on public.access_codes, public.access_code_redemptions to service_role;

create or replace function public.redeem_access_code(p_code_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_code public.access_codes%rowtype;
  v_inserted integer;
begin
  if v_uid is null then
    raise exception 'Sign in before redeeming an access code' using errcode = '28000';
  end if;
  if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid access code' using errcode = '22023';
  end if;

  select lower(coalesce(email, '')) into v_email from auth.users where id = v_uid;
  select * into v_code from public.access_codes
    where code_hash = p_code_hash for update;
  if not found or v_code.revoked_at is not null
     or v_code.starts_at > now() or v_code.expires_at <= now()
     or v_code.redemption_count >= v_code.max_redemptions then
    raise exception 'This access code is invalid, expired, revoked, or fully redeemed' using errcode = '22023';
  end if;
  if cardinality(v_code.allowed_emails) > 0
     and not exists (select 1 from unnest(v_code.allowed_emails) allowed_email where lower(allowed_email) = v_email) then
    raise exception 'This access code is restricted to a different email address' using errcode = '42501';
  end if;

  insert into public.access_code_redemptions(access_code_id, user_id)
  values (v_code.id, v_uid)
  on conflict (access_code_id, user_id) do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted = 1 then
    update public.access_codes set redemption_count = redemption_count + 1
      where id = v_code.id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'already_redeemed', v_inserted = 0,
    'scopes', to_jsonb(v_code.scopes),
    'expires_at', v_code.expires_at
  );
end;
$$;
revoke all on function public.redeem_access_code(text) from public, anon;
grant execute on function public.redeem_access_code(text) to authenticated;

create or replace function public.get_my_access_scopes()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(distinct scope), '[]'::jsonb)
  from public.access_code_redemptions r
  join public.access_codes c on c.id = r.access_code_id
  cross join lateral unnest(c.scopes) scope
  where r.user_id = auth.uid()
    and c.revoked_at is null
    and c.starts_at <= now()
    and c.expires_at > now();
$$;
revoke all on function public.get_my_access_scopes() from public, anon;
grant execute on function public.get_my_access_scopes() to authenticated;

-- Preserve the M18 subscription rules and layer scoped access-code grants on top.
do $$
begin
  if to_regprocedure('public.has_feature_subscription(text)') is null
     and to_regprocedure('public.has_feature(text)') is not null then
    alter function public.has_feature(text) rename to has_feature_subscription;
  end if;
end $$;

create or replace function public.has_feature(p_feature text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_scope text;
  v_bank text;
begin
  if auth.uid() is null then return false; end if;

  if p_feature like 'access_bank:%' then
    v_bank := substring(p_feature from length('access_bank:') + 1);
    v_scope := case
      when v_bank = 'linux' then 'linux_sysadmin'
      when v_bank in ('network','ccna','ccna-security','ccnp-enterprise','ccnp-security') then 'network_sysadmin'
      when v_bank = 'sql' then 'sql_sysadmin'
      when v_bank = 'automation' then 'automation'
      when v_bank = 'ai-security' then 'ai_security'
      else null
    end;
  else
    v_scope := case p_feature
      when 'access_linux' then 'linux_sysadmin'
      when 'access_network' then 'network_sysadmin'
      when 'access_sql' then 'sql_sysadmin'
      when 'access_automation' then 'automation'
      when 'access_ai_security' then 'ai_security'
      else null
    end;
  end if;

  if exists (
    select 1
    from public.access_code_redemptions r
    join public.access_codes c on c.id = r.access_code_id
    where r.user_id = auth.uid()
      and c.revoked_at is null
      and c.starts_at <= now()
      and c.expires_at > now()
      and (
        'all' = any(c.scopes)
        or (v_scope is not null and v_scope = any(c.scopes))
      )
  ) then
    return true;
  end if;

  if v_scope is not null then
    return public.has_feature_subscription('full_exam_banks');
  end if;
  return public.has_feature_subscription(p_feature);
end;
$$;
revoke all on function public.has_feature(text) from public, anon;
grant execute on function public.has_feature(text) to authenticated, service_role;
revoke all on function public.has_feature_subscription(text) from public, anon;
grant execute on function public.has_feature_subscription(text) to authenticated, service_role;

commit;
