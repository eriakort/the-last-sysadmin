-- M15 multi-track progress sync (SQL, Automation & AI Security) regression and RLS isolation tests.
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

-- AI Security merge: one lab ID per account, solved/peeked unions, files and history.
-- Device A (lab made by itself, seedSetAt 0) syncs first: the account takes its lab.
select public.merge_track_progress('aisec', '{"seed":"SNTL-AAAA-1111","seedSetAt":0,"solved":{"tel-schema":true},"peeked":{"tel-gaps":true},"flags":{"atk-rag":["cdn-sync-1a2b.drop.example","12"]},"choices":{"tel-schema":[1,1,2]},"files":{"tool_hash.py":"print(1)"},"history":["index=ai_security | head 1"],"syncUpdatedAt":"2026-12-16T10:00:00Z"}'::jsonb);
-- Device B, newer (a future timestamp, because the server stamps rows with now()) but with its own self-made lab (seedSetAt 0): the account keeps lab AAAA, and B's typed answers for its own lab are dropped.
select public.merge_track_progress('aisec', '{"seed":"SNTL-BBBB-2222","seedSetAt":0,"solved":{"tel-trace":true},"peeked":{"det-exfil":true},"flags":{"atk-rag":["wrong-lab.example","3"]},"files":{"gates.py":"print(2)"},"history":["index=ai_security | stats count","index=ai_security | head 1"],"syncUpdatedAt":"2099-01-01T10:05:00Z"}'::jsonb);

select test.sync_expect('AI Security keeps the account lab over a device''s self-made lab',
  (select data->>'seed' = 'SNTL-AAAA-1111' from public.track_progress where user_id=:'U1' and track='aisec'));
select test.sync_expect('AI Security keeps typed answers from the winning lab only',
  (select data->'flags'->'atk-rag'->>0 = 'cdn-sync-1a2b.drop.example' from public.track_progress where user_id=:'U1' and track='aisec'));
select test.sync_expect('AI Security solved and peeked are unions',
  (select (data->'solved'->>'tel-schema')::boolean and (data->'solved'->>'tel-trace')::boolean
      and (data->'peeked'->>'tel-gaps')::boolean and (data->'peeked'->>'det-exfil')::boolean
     from public.track_progress where user_id=:'U1' and track='aisec'));
select test.sync_expect('AI Security keeps Python files from both devices',
  (select (data->'files' ? 'tool_hash.py') and (data->'files' ? 'gates.py') from public.track_progress where user_id=:'U1' and track='aisec'));
select test.sync_expect('AI Security keeps choices from the older device',
  (select data->'choices'->'tel-schema' = '[1,1,2]'::jsonb from public.track_progress where user_id=:'U1' and track='aisec'));
select test.sync_expect('AI Security history: newer first, no repeats',
  (select data->'history' = '["index=ai_security | stats count","index=ai_security | head 1"]'::jsonb from public.track_progress where user_id=:'U1' and track='aisec'));

-- "New lab" on a device (seedSetAt set) replaces the account lab.
select public.merge_track_progress('aisec', '{"seed":"SNTL-CCCC-3333","seedSetAt":1797000000000,"solved":{},"syncUpdatedAt":"2099-01-01T10:10:00Z"}'::jsonb);
select test.sync_expect('AI Security: a deliberate new lab replaces the account lab, solved missions stay',
  (select data->>'seed' = 'SNTL-CCCC-3333' and (data->>'seedSetAt')::numeric = 1797000000000 and (data->'solved'->>'tel-trace')::boolean
     from public.track_progress where user_id=:'U1' and track='aisec'));
-- An older device still on lab AAAA (seedSetAt 0) does not bring it back.
select public.merge_track_progress('aisec', '{"seed":"SNTL-AAAA-1111","seedSetAt":0,"solved":{"tel-gaps":true},"syncUpdatedAt":"2099-01-01T10:20:00Z"}'::jsonb);
select test.sync_expect('AI Security: an older lab does not come back',
  (select data->>'seed' = 'SNTL-CCCC-3333' and (data->'solved'->>'tel-gaps')::boolean from public.track_progress where user_id=:'U1' and track='aisec'));
-- A malformed seed is never stored.
select public.merge_track_progress('aisec', '{"seed":"<script>","seedSetAt":9999999999999,"syncUpdatedAt":"2099-01-01T10:30:00Z"}'::jsonb);
select test.sync_expect('AI Security ignores a malformed lab ID',
  (select data->>'seed' = 'SNTL-CCCC-3333' from public.track_progress where user_id=:'U1' and track='aisec'));

-- AI Security exam practice: best per domain from either device, sessions from both.
select public.merge_track_progress('aisec', '{"seed":"SNTL-CCCC-3333","quiz":{"best":{"S2":70,"A1":90},"last":{"exam":"secai","pct":70},"missed":["s2.6-01"],"history":[{"exam":"secai","score":42,"total":60,"pct":70,"at":1}]},"syncUpdatedAt":"2099-01-01T10:40:00Z"}'::jsonb);
select public.merge_track_progress('aisec', '{"seed":"SNTL-CCCC-3333","quiz":{"best":{"S2":85,"A3":60},"last":{"exam":"aaism","pct":60},"missed":["a3.2-01"],"history":[{"exam":"aaism","score":6,"total":10,"pct":60,"at":2}]},"syncUpdatedAt":"2099-01-01T10:50:00Z"}'::jsonb);
select test.sync_expect('AI Security quiz keeps the best score per domain from either device',
  (select (data->'quiz'->'best'->>'S2')::int = 85 and (data->'quiz'->'best'->>'A1')::int = 90 and (data->'quiz'->'best'->>'A3')::int = 60
     from public.track_progress where user_id=:'U1' and track='aisec'));
select test.sync_expect('AI Security quiz keeps sessions from both devices and the newer last session and missed list',
  (select jsonb_array_length(data->'quiz'->'history') = 2 and data->'quiz'->'last'->>'exam' = 'aaism' and data->'quiz'->'missed' = '["a3.2-01"]'::jsonb
     from public.track_progress where user_id=:'U1' and track='aisec'));
-- A device on an older page (no quiz field) does not erase the account's exam practice.
select public.merge_track_progress('aisec', '{"seed":"SNTL-CCCC-3333","solved":{},"syncUpdatedAt":"2099-01-01T11:00:00Z"}'::jsonb);
select test.sync_expect('AI Security quiz survives a sync from a page without exam practice',
  (select (data->'quiz'->'best'->>'S2')::int = 85 and jsonb_array_length(data->'quiz'->'history') = 2 and data->'quiz'->'missed' = '["a3.2-01"]'::jsonb
     from public.track_progress where user_id=:'U1' and track='aisec'));

-- Invalid track rejected.
select test.expect_denied('invalid track rejected by merge_track_progress',
  $q$ select public.merge_track_progress('invalid', '{}'::jsonb) $q$);

-- Cross-user isolation & direct table writes denied.
select test.login(:'U2');
select public.merge_track_progress('sql', '{"solved":{"pg-select":true}}'::jsonb);
select test.sync_expect('User U2 sees only their own SQL row',
  (select count(*) = 1 from public.track_progress where track = 'sql'));
select test.sync_expect('User U2 cannot read U1''s AI Security row',
  (select count(*) = 0 from public.track_progress where track = 'aisec'));
select test.expect_denied('authenticated clients cannot insert track_progress directly',
  $q$ insert into public.track_progress(user_id,track,data) values ('f2222222-2222-2222-2222-222222222222','sql','{}'::jsonb) $q$);
select test.expect_denied('authenticated clients cannot update track_progress directly',
  $q$ update public.track_progress set data='{}'::jsonb where user_id='f2222222-2222-2222-2222-222222222222' $q$);

reset role;
\echo 'ALL MULTI-TRACK PROGRESS SYNC TESTS PASSED'
