-- M15 multi-track progress sync (SQL & Automation) regression and RLS isolation tests.
\set U1 'f1111111-1111-1111-1111-111111111111'
\set U2 'f2222222-2222-2222-2222-222222222222'
reset role;
insert into auth.users(id,email) values (:'U1','sync1@test.invalid'),(:'U2','sync2@test.invalid') on conflict do nothing;
insert into public.profiles(id,display_name) values (:'U1','Sync One'),(:'U2','Sync Two') on conflict do nothing;

set role anon;
select test.expect_denied('anonymous caller cannot execute merge_track_progress',
  $q$ select public.merge_track_progress('sql', '{"solved":{"pg-join":true}}'::jsonb) $q$);
reset role;

set role authenticated;
select test.login(:'U1');

-- SQL merge: disjoint solved missions, fastest time, and diagnose 'right' preservation.
select public.merge_track_progress('sql', '{"engine":"postgres","solved":{"pg-join":true},"diagnosed":{"pg-join":"right"},"times":{"pg-join":45000},"recall":{"cards":{"m:pg-join":{"stage":1,"dueAt":1800000000000,"lapses":1}}},"quizHistory":[{"score":5,"total":6,"pct":83,"at":"2026-12-13T10:00:00Z"}],"syncUpdatedAt":"2026-12-13T10:00:00Z"}'::jsonb);
select public.merge_track_progress('sql', '{"engine":"mssql","solved":{"ms-log-chain":true},"diagnosed":{"pg-join":"wrong","ms-log-chain":"right"},"times":{"pg-join":30000},"recall":{"cards":{"m:pg-join":{"stage":2,"dueAt":1900000000000,"lastReviewedAt":1700000000000,"lapses":0}}},"quizHistory":[{"score":6,"total":6,"pct":100,"at":"2026-12-13T10:05:00Z"}],"syncUpdatedAt":"2026-12-13T10:05:00Z"}'::jsonb);

select test.sync_expect('SQL solved union survives',
  (select (data->'solved'->>'pg-join')::boolean and (data->'solved'->>'ms-log-chain')::boolean from public.track_progress where user_id=:'U1' and track='sql'));
select test.sync_expect('SQL diagnose preserves right',
  (select data->'diagnosed'->>'pg-join' = 'right' and data->'diagnosed'->>'ms-log-chain' = 'right' from public.track_progress where user_id=:'U1' and track='sql'));
select test.sync_expect('SQL keeps fastest mission time',
  (select (data->'times'->>'pg-join')::int = 30000 from public.track_progress where user_id=:'U1' and track='sql'));
select test.sync_expect('SQL keeps higher recall stage and lapses',
  (select (data->'recall'->'cards'->'m:pg-join'->>'stage')::int = 2 and (data->'recall'->'cards'->'m:pg-join'->>'lapses')::int = 1 from public.track_progress where user_id=:'U1' and track='sql'));
select test.sync_expect('SQL merges quizHistory',
  (select jsonb_array_length(data->'quizHistory') = 2 from public.track_progress where user_id=:'U1' and track='sql'));

-- Automation merge: solved union, work preservation, and quiz best domain scores.
select public.merge_track_progress('automation', '{"solved":{"au-json":true},"diagnosed":{"au-json":"right"},"work":{"au-json":{"files":{"app.py":"print(1)"}}},"quiz":{"best":{"1.0":80},"missed":["q1"],"history":[{"score":8,"total":10,"pct":80}]},"syncUpdatedAt":"2026-12-13T10:00:00Z"}'::jsonb);
select public.merge_track_progress('automation', '{"solved":{"au-yaml":true},"work":{"au-yaml":{"files":{"run.py":"print(2)"}}},"quiz":{"best":{"1.0":60,"2.0":90},"missed":[],"history":[{"score":9,"total":10,"pct":90}]},"syncUpdatedAt":"2026-12-13T10:06:00Z"}'::jsonb);

select test.sync_expect('Automation solved union survives',
  (select (data->'solved'->>'au-json')::boolean and (data->'solved'->>'au-yaml')::boolean from public.track_progress where user_id=:'U1' and track='automation'));
select test.sync_expect('Automation work files from both sessions survive',
  (select (data->'work' ? 'au-json') and (data->'work' ? 'au-yaml') from public.track_progress where user_id=:'U1' and track='automation'));
select test.sync_expect('Automation quiz best keeps maximum per domain',
  (select (data->'quiz'->'best'->>'1.0')::int = 80 and (data->'quiz'->'best'->>'2.0')::int = 90 from public.track_progress where user_id=:'U1' and track='automation'));

-- Invalid track rejected.
select test.expect_denied('invalid track rejected by merge_track_progress',
  $q$ select public.merge_track_progress('invalid', '{}'::jsonb) $q$);

-- Cross-user isolation & direct table writes denied.
select test.login(:'U2');
select public.merge_track_progress('sql', '{"solved":{"pg-select":true}}'::jsonb);
select test.sync_expect('User U2 sees only their own SQL row',
  (select count(*) = 1 from public.track_progress where track = 'sql'));
select test.expect_denied('authenticated clients cannot insert track_progress directly',
  $q$ insert into public.track_progress(user_id,track,data) values ('f2222222-2222-2222-2222-222222222222','sql','{}'::jsonb) $q$);
select test.expect_denied('authenticated clients cannot update track_progress directly',
  $q$ update public.track_progress set data='{}'::jsonb where user_id='f2222222-2222-2222-2222-222222222222' $q$);

reset role;
\echo 'ALL MULTI-TRACK PROGRESS SYNC TESTS PASSED'
