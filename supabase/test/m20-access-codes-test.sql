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
select test.expect('correct email redeems a restricted code',
  (select case when (public.redeem_access_code(repeat('c',64),:'LEARNER','allowed@example.com')->>'ok')::boolean then 1 else 0 end),1);
select test.expect_denied('wrong email cannot redeem a restricted code',
  $q$select public.redeem_access_code(repeat('c',64),'f3333333-3333-3333-3333-333333333333','other@example.com')$q$);
reset role;

\echo 'M20 time-limited access-code tests passed.'
