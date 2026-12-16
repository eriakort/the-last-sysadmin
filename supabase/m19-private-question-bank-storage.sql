-- M19: private storage boundary for premium exam question banks.
-- The Edge Function reads objects with the service key only after checking
-- the caller's JWT and public.has_feature('full_exam_banks').
-- No anon/authenticated storage.objects policy is created for this bucket.

begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'premium-question-banks',
  'premium-question-banks',
  false,
  20971520,
  array['application/json']::text[]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

commit;
