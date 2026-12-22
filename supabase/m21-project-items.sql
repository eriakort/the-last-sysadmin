-- The Last Sysadmin — M21: cross-track project items.
--
-- Run AFTER m1-classroom.sql. Safe to re-run.
--
-- A class stays track-agnostic. An assignment is a project: a title, a due
-- date, an optional open date, and an ordered list of typed items from any
-- track. mission_ids stays as the attempt keys so existing completion math
-- keeps working.
--
-- Item shape:
--   { track, kind, id, title, attemptKey }
-- track: linux | network | sql | automation | aisec
-- kind:  mission | lab | scenario | quiz | authored
-- attemptKey is what attempts.mission_id stores:
--   linux built-in and authored: bare id (existing rows)
--   network: net:<id>
--   sql: sql:<id>
--   automation: auto:<id>
--   aisec: aisec:<id>

begin;

alter table public.assignments
  add column if not exists items jsonb not null default '[]'::jsonb;

alter table public.assignments
  add column if not exists opens_at timestamptz;

comment on column public.assignments.items is
  'Ordered project items: [{track,kind,id,title,attemptKey}]. mission_ids holds the attempt keys.';

commit;
