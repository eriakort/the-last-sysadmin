-- M17: remove unintended anonymous execution from classroom SECURITY DEFINER
-- functions while preserving the authenticated calls required by RLS policies,
-- class creation defaults, and the classroom RPC API.
--
-- This project intentionally supports Supabase Auth anonymous sign-in. Such
-- users still assume the authenticated Postgres role; this migration therefore
-- distinguishes the anon API role from authenticated sessions.
--
-- Safe to re-run.

begin;

-- RPCs intentionally callable by signed-in users. The function bodies enforce
-- identity / membership checks; only the anon and PUBLIC grants are removed.
revoke all on function public.enroll_by_code(text) from public, anon;
grant execute on function public.enroll_by_code(text) to authenticated;

revoke all on function public.enroll_by_email(uuid, text) from public, anon;
grant execute on function public.enroll_by_email(uuid, text) to authenticated;

revoke all on function public.get_class_missions(uuid) from public, anon;
grant execute on function public.get_class_missions(uuid) to authenticated;

revoke all on function public.get_class_net_scenarios(uuid) from public, anon;
grant execute on function public.get_class_net_scenarios(uuid) to authenticated;

-- These helpers are called by authenticated RLS policies. Keep them available
-- to authenticated users, but never expose them to unauthenticated API clients.
revoke all on function public.is_class_member(uuid) from public, anon;
grant execute on function public.is_class_member(uuid) to authenticated;

revoke all on function public.is_class_owner(uuid) from public, anon;
grant execute on function public.is_class_owner(uuid) to authenticated;

revoke all on function public.is_class_staff(uuid) from public, anon;
grant execute on function public.is_class_staff(uuid) to authenticated;

revoke all on function public.staffs_class_of(uuid) from public, anon;
grant execute on function public.staffs_class_of(uuid) to authenticated;

-- Used by the classes.join_code column default during authenticated class
-- creation, so authenticated must retain EXECUTE. It is not a public RPC.
revoke all on function public.gen_join_code() from public, anon;
grant execute on function public.gen_join_code() to authenticated;

-- Invoked only by the auth.users trigger. No API role needs direct execution.
revoke all on function public.handle_new_user() from public, anon, authenticated;

commit;
