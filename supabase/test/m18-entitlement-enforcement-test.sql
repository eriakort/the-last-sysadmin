-- M18: subscription entitlements are enforced by RLS and enrollment RPCs.
\set ON_ERROR_STOP on
\set FREE 'e1111111-1111-1111-1111-111111111111'
\set PRO 'e2222222-2222-2222-2222-222222222222'
\set TEAM 'e3333333-3333-3333-3333-333333333333'
\set S1 'e4444444-4444-4444-4444-444444444444'
\set S2 'e5555555-5555-5555-5555-555555555555'
\set S3 'e6666666-6666-6666-6666-666666666666'

reset role;
insert into auth.users(id,email) values
  (:'FREE','m18-free@example.com'), (:'PRO','m18-pro@example.com'),
  (:'TEAM','m18-team@example.com'), (:'S1','m18-s1@example.com'),
  (:'S2','m18-s2@example.com'), (:'S3','m18-s3@example.com')
on conflict do nothing;
insert into public.profiles(id,display_name,is_teacher) values
  (:'FREE','M18 Free',true), (:'PRO','M18 Pro',true), (:'TEAM','M18 Team',true),
  (:'S1','M18 Student 1',false), (:'S2','M18 Student 2',false), (:'S3','M18 Student 3',false)
on conflict(id) do nothing;

insert into public.user_trials(user_id,trial_started_at,trial_ends_at)
values (:'FREE',now()-interval '30 days',now()-interval '16 days')
on conflict(user_id) do update set trial_ends_at=excluded.trial_ends_at;

insert into public.subscriptions(id,user_id,plan_id,status,seat_limit,current_period_end)
values ('sub_m18_pro',:'PRO','pro_monthly','active',1,now()+interval '30 days'),
       ('sub_m18_team',:'TEAM','team','active',2,now()+interval '30 days')
on conflict(user_id) do update set plan_id=excluded.plan_id,status=excluded.status,
  seat_limit=excluded.seat_limit,current_period_end=excluded.current_period_end;

set role authenticated;
select test.login(:'FREE');
select test.expect('free user lacks teacher authoring',
  (select case when public.has_feature('teacher_authoring') then 1 else 0 end),0);
select test.expect_denied('free user cannot create authored mission',
  $q$insert into public.authored_missions(author_id,title,objective,check_type)
     values ('e1111111-1111-1111-1111-111111111111','blocked','blocked','file_exists')$q$);
select test.expect_denied('free user cannot create network scenario',
  $q$insert into public.net_scenarios(author_id,title,data)
     values ('e1111111-1111-1111-1111-111111111111','blocked','{}'::jsonb)$q$);

select test.login(:'PRO');
select test.expect('pro user has teacher authoring',
  (select case when public.has_feature('teacher_authoring') then 1 else 0 end),1);
insert into public.authored_missions(author_id,title,objective,check_type)
values (:'PRO','pro mission','practice','file_exists');
insert into public.net_scenarios(author_id,title,data)
values (:'PRO','pro network scenario','{}'::jsonb);

-- Pro includes authoring, but not student/team seats. Seed the class as the
-- database owner so this fixture does not depend on the class-creation UI policy.
reset role;
insert into public.classes(id,owner_id,name,join_code)
values ('e0111111-1111-1111-1111-111111111111',:'PRO','Pro class','M18PRO');
set role authenticated;
select test.login(:'PRO');
select test.expect_denied('pro-only class cannot enroll a student',
  $q$select * from public.enroll_by_code('M18PRO')$q$);

-- Team seat limit is enforced in the same RPC transaction. Seed the class
-- as the database owner, then exercise the public RPC as authenticated users.
reset role;
insert into public.classes(id,owner_id,name,join_code)
values ('e0222222-2222-2222-2222-222222222222',:'TEAM','Team class','M18TEAM');
set role authenticated;
select test.login(:'TEAM');
select test.expect('team user has team seats',
  (select case when public.has_feature('team_seats') then 1 else 0 end),1);
select test.login(:'S1');
select test.expect('first student can join team class',
  (select count(*) from public.enroll_by_code('M18TEAM')),1);
select test.login(:'S2');
select test.expect('second student can join team class',
  (select count(*) from public.enroll_by_code('M18TEAM')),1);
select test.login(:'S3');
select test.expect_denied('third student is rejected at the two-seat limit',
  $q$select * from public.enroll_by_code('M18TEAM')$q$);

-- Rejoining is idempotent even when the roster has reached capacity.
select test.login(:'S2');
select test.expect('already-enrolled student can repeat join safely',
  (select count(*) from public.enroll_by_code('M18TEAM')),1);

select test.login(:'FREE');
select test.expect_denied('free user cannot create class',
  $q$insert into public.classes(owner_id,name,join_code)
     values ('e1111111-1111-1111-1111-111111111111','Blocked class','BLKCLS')$q$);
select test.expect_denied('free user cannot create scenario',
  $q$insert into public.scenarios(author_id,title)
     values ('e1111111-1111-1111-1111-111111111111','Blocked scenario')$q$);

select test.login(:'TEAM');
select test.expect('email enrollment is blocked when team seats are full',
  (select case when public.enroll_by_email('e0222222-2222-2222-2222-222222222222','m18-s3@example.com') ? 'error' then 1 else 0 end),1);
select test.expect_denied('direct enrollment insert is blocked when team seats are full',
  $q$insert into public.enrollments(class_id,user_id,role)
     values ('e0222222-2222-2222-2222-222222222222','e6666666-6666-6666-6666-666666666666','student')$q$);

-- A second class owned by the same Team owner shares the account-wide seat pool.
reset role;
insert into public.classes(id,owner_id,name,join_code)
values ('e0333333-3333-3333-3333-333333333333',:'TEAM','Team class 2','M18TM2');
set role authenticated;
select test.login(:'S1');
select test.expect('already-seated student can join owner second class without using another seat',
  (select count(*) from public.enroll_by_code('M18TM2')),1);
select test.login(:'S3');
select test.expect_denied('new student cannot bypass account-wide seat limit via a second class',
  $q$select * from public.enroll_by_code('M18TM2')$q$);

reset role;
\echo 'M18 entitlement enforcement tests passed.'
