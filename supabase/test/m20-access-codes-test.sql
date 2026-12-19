-- M20: scope and expiry enforcement for special access grants.
\set ON_ERROR_STOP on
\set OWNER 'f1111111-1111-1111-1111-111111111111'
\set LEARNER 'f2222222-2222-2222-2222-222222222222'
\set OTHER 'f3333333-3333-3333-3333-333333333333'

reset role;
insert into auth.users(id,email) values
  (:'OWNER','access-admin@example.com'),
  (:'LEARNER','allowed@example.com'),
  (:'OTHER','other@example.com')
on conflict do nothing;

insert into public.access_codes
  (id,code_hash,code_prefix,label,scopes,allowed_emails,created_by,max_redemptions,redemption_count,starts_at,expires_at)
values
  ('f4444444-4444-4444-4444-444444444444',repeat('b',64),'LSA-TEST…','M20 one-person code',
   array['sql_sysadmin'],array['allowed@example.com'],:'OWNER',1,0,now()-interval '1 minute',now()+interval '2 days')
on conflict(id) do nothing;

insert into public.access_codes
  (id,code_hash,code_prefix,label,scopes,allowed_emails,created_by,max_redemptions,redemption_count,starts_at,expires_at)
values
  ('f5555555-5555-5555-5555-555555555555',repeat('c',64),'LSA-TEST…','M20 redeemable code',
   array['sql_sysadmin'],array['allowed@example.com'],:'OWNER',1,0,now()-interval '1 minute',now()+interval '2 days')
on conflict(id) do nothing;

insert into public.user_access_grants(access_code_id,user_id,scopes,starts_at,expires_at)
values
  ('f4444444-4444-4444-4444-444444444444',:'LEARNER',array['linux_sysadmin'],now()-interval '1 minute',now()+interval '2 days'),
  ('f4444444-4444-4444-4444-444444444444',:'OTHER',array['automation'],now()-interval '1 day',now()-interval '1 hour')
on conflict(access_code_id,user_id) do nothing;

set role authenticated;
select test.login(:'LEARNER');
select test.expect('Linux grant unlocks Linux track feature',
  (select case when public.has_feature('access_linux_sysadmin') then 1 else 0 end),1);
select test.expect('Linux grant does not unlock SQL track feature',
  (select case when public.has_feature('access_sql_sysadmin') then 1 else 0 end),0);
select test.expect('single-track grant does not unlock unrelated paid feature',
  (select case when public.has_feature('teacher_authoring') then 1 else 0 end),0);
select test.expect_denied('users cannot read access-code hashes',
  $q$select code_hash from public.access_codes$q$);
select test.expect('active scope RPC reports current grant',
  (select case when 'linux_sysadmin'=any(public.get_my_access_scopes()) then 1 else 0 end),1);

select test.login(:'OTHER');
select test.expect('expired access grant is not effective',
  (select case when public.has_feature('access_automation') then 1 else 0 end),0);

reset role;
set role service_role;
select test.expect_denied('wrong email cannot redeem a restricted code',
  $q$select public.redeem_access_code(repeat('c',64),'f3333333-3333-3333-3333-333333333333','other@example.com')$q$);
select test.expect('correct email redeems a restricted code',
  (select case when (public.redeem_access_code(repeat('c',64),:'LEARNER','allowed@example.com')->>'ok')::boolean then 1 else 0 end),1);

reset role;
insert into auth.users(id,email) values
  ('f9999999-9999-9999-9999-999999999999','m20-grant@example.com')
on conflict do nothing;
insert into public.access_codes
  (id,code_hash,code_prefix,label,scopes,allowed_emails,created_by,max_redemptions,redemption_count,starts_at,expires_at)
values
  ('f8888888-8888-8888-8888-888888888888',repeat('d',64),'LSA-FULL…','M20 full app code',
   array['full_app'],'{}'::text[],:'OWNER',2,0,now()-interval '1 minute',now()+interval '7 days')
on conflict(id) do nothing;
insert into public.user_trials(user_id,trial_started_at,trial_ends_at)
values ('f9999999-9999-9999-9999-999999999999',now()-interval '30 days',now()-interval '16 days')
on conflict(user_id) do update set trial_ends_at=excluded.trial_ends_at;
set role service_role;
select test.expect('full_app code redemption succeeds',
  (select case when (public.redeem_access_code(repeat('d',64),'f9999999-9999-9999-9999-999999999999','m20-grant@example.com')->>'ok')::boolean then 1 else 0 end),1);
select test.expect('full_app grant elevates user_plan_tier to team',
  (select case when public.user_plan_tier('f9999999-9999-9999-9999-999999999999')='team' then 1 else 0 end),1);
reset role;
set role authenticated;
select test.login('f9999999-9999-9999-9999-999999999999');
select test.expect('full_app grant reports team tier in get_my_entitlements',
  (select case when (public.get_my_entitlements()->>'tier')='team' then 1 else 0 end),1);
select test.expect('full_app grant reports access_full_app plan_id',
  (select case when (public.get_my_entitlements()->>'plan_id')='access_full_app' then 1 else 0 end),1);
select test.expect('full_app grant sets 500 monthly AI limit',
  (select ((public.get_my_entitlements()->>'ai_monthly_limit')::int)),500);
reset role;

\echo 'M20 time-limited access-code tests passed.'
