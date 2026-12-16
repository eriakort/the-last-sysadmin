-- M18: enforce teacher-authoring and team-seat entitlements in PostgreSQL.
-- UI checks are advisory only; these policies and SECURITY DEFINER RPC guards
-- are the actual authorization boundary.
-- Safe to re-run.

begin;

-- Read the caller's authoritative plan without trusting client-supplied tier
-- values. Anonymous API role has no execute permission.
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
begin
  if v_uid is null then return false; end if;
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
  if p_feature = 'full_exam_banks' then return v_plan in ('pro_monthly','pro_annual','team'); end if;
  if p_feature = 'teacher_authoring' then return v_plan in ('pro_monthly','pro_annual','team'); end if;
  if p_feature = 'team_seats' then return v_plan = 'team'; end if;
  return false;
end;
$$;
revoke all on function public.has_feature(text) from public, anon;
grant execute on function public.has_feature(text) to authenticated, service_role;

-- Internal helper used only by enrollment RPCs. The limit applies to student
-- and TA roster rows; already-enrolled users remain idempotent.
create or replace function public.class_owner_seat_limit(p_class_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner uuid;
  v_plan text;
  v_status text;
  v_period_end timestamptz;
  v_seat_limit integer;
  v_trial_end timestamptz;
begin
  select c.owner_id into v_owner from public.classes c where c.id = p_class_id;
  if v_owner is null then return 0; end if;

  select s.plan_id, s.status, s.current_period_end, s.seat_limit
    into v_plan, v_status, v_period_end, v_seat_limit
    from public.subscriptions s where s.user_id = v_owner limit 1;

  if found then
    if v_plan = 'team' and v_status in ('trialing','active')
       and (v_period_end is null or v_period_end > now()) then
      return greatest(1, least(coalesce(v_seat_limit, 25), 5000));
    end if;
    return 0;
  end if;

  select t.trial_ends_at into v_trial_end
    from public.user_trials t where t.user_id = v_owner limit 1;
  if v_trial_end is not null and v_trial_end > now() then return 25; end if;
  return 0;
end;
$$;
revoke all on function public.class_owner_seat_limit(uuid) from public, anon, authenticated, service_role;

-- Preserve read access to existing authored work after downgrade, but gate
-- creation and mutation of Linux/automation-style authored missions and sets.
drop policy if exists "authors manage own missions" on public.authored_missions;
drop policy if exists authored_missions_select_own on public.authored_missions;
drop policy if exists authored_missions_insert_entitled on public.authored_missions;
drop policy if exists authored_missions_update_entitled on public.authored_missions;
drop policy if exists authored_missions_delete_entitled on public.authored_missions;

create policy authored_missions_select_own on public.authored_missions
  for select to authenticated using (author_id = auth.uid());
create policy authored_missions_insert_entitled on public.authored_missions
  for insert to authenticated
  with check (author_id = auth.uid() and public.has_feature('teacher_authoring'));
create policy authored_missions_update_entitled on public.authored_missions
  for update to authenticated
  using (author_id = auth.uid() and public.has_feature('teacher_authoring'))
  with check (author_id = auth.uid() and public.has_feature('teacher_authoring'));
create policy authored_missions_delete_entitled on public.authored_missions
  for delete to authenticated
  using (author_id = auth.uid() and public.has_feature('teacher_authoring'));

-- Same policy boundary for network scenario authoring.
drop policy if exists "authors manage own net scenarios" on public.net_scenarios;
drop policy if exists net_scenarios_select_own on public.net_scenarios;
drop policy if exists net_scenarios_insert_entitled on public.net_scenarios;
drop policy if exists net_scenarios_update_entitled on public.net_scenarios;
drop policy if exists net_scenarios_delete_entitled on public.net_scenarios;

create policy net_scenarios_select_own on public.net_scenarios
  for select to authenticated using (author_id = auth.uid());
create policy net_scenarios_insert_entitled on public.net_scenarios
  for insert to authenticated
  with check (author_id = auth.uid() and public.has_feature('teacher_authoring'));
create policy net_scenarios_update_entitled on public.net_scenarios
  for update to authenticated
  using (author_id = auth.uid() and public.has_feature('teacher_authoring'))
  with check (author_id = auth.uid() and public.has_feature('teacher_authoring'));
create policy net_scenarios_delete_entitled on public.net_scenarios
  for delete to authenticated
  using (author_id = auth.uid() and public.has_feature('teacher_authoring'));

-- Rebuild join-by-code with an atomic owner entitlement + seat-capacity check.
create or replace function public.enroll_by_code(code text)
returns table (cid uuid, cname text, already_enrolled boolean)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c public.classes%rowtype;
  norm text := upper(regexp_replace(coalesce(code, ''), '\s', '', 'g'));
  existed boolean;
  seat_limit integer;
  roster_count integer;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to join a class' using errcode = '28000';
  end if;
  if norm = '' then raise exception 'Enter a join code' using errcode = '22023'; end if;

  select * into c from public.classes where join_code = norm for update;
  if not found then raise exception 'That join code is not valid' using errcode = '22023'; end if;

  select exists (select 1 from public.enrollments e
    where e.class_id = c.id and e.user_id = auth.uid()) into existed;

  if not existed then
    seat_limit := public.class_owner_seat_limit(c.id);
    if seat_limit < 1 then
      raise exception 'This class requires an active Team or trial seat entitlement' using errcode = '42501';
    end if;
    select count(*) into roster_count from public.enrollments e where e.class_id = c.id;
    if roster_count >= seat_limit then
      raise exception 'This class has reached its seat limit' using errcode = '54000';
    end if;
  end if;

  insert into public.enrollments (class_id, user_id, role)
  values (c.id, auth.uid(), 'student')
  on conflict (class_id, user_id) do nothing;

  cid := c.id; cname := c.name; already_enrolled := existed;
  return next;
end;
$$;
revoke all on function public.enroll_by_code(text) from public, anon;
grant execute on function public.enroll_by_code(text) to authenticated;

-- Email enrollment uses the class owner's seat pool, not the enrolling staff
-- member's personal plan. Capacity is checked and the insert is performed in
-- the same transaction/function call.
create or replace function public.enroll_by_email(p_class_id uuid, p_email text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  uid uuid;
  seat_limit integer;
  roster_count integer;
  already_enrolled boolean;
begin
  if not public.is_class_staff(p_class_id) then
    return jsonb_build_object('error', 'not staff of this class');
  end if;
  perform 1 from public.classes c where c.id = p_class_id for update;
  select id into uid from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if uid is null then return jsonb_build_object('error', 'no user with that email'); end if;

  select exists(select 1 from public.enrollments e
    where e.class_id = p_class_id and e.user_id = uid) into already_enrolled;
  if not already_enrolled then
    seat_limit := public.class_owner_seat_limit(p_class_id);
    if seat_limit < 1 then
      return jsonb_build_object('error', 'this class requires an active Team or trial seat entitlement');
    end if;
    select count(*) into roster_count from public.enrollments e where e.class_id = p_class_id;
    if roster_count >= seat_limit then
      return jsonb_build_object('error', 'this class has reached its seat limit');
    end if;
  end if;

  insert into public.enrollments (class_id, user_id, role)
  values (p_class_id, uid, 'student')
  on conflict (class_id, user_id) do nothing;
  return jsonb_build_object('ok', true, 'user_id', uid);
end;
$$;
revoke all on function public.enroll_by_email(uuid, text) from public, anon;
grant execute on function public.enroll_by_email(uuid, text) to authenticated;

commit;
