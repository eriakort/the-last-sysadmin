-- M17 regression tests: SECURITY DEFINER functions must not be callable
-- by the anon API role, while required authenticated paths remain available.

do $$
declare
  v_signature regprocedure;
  v_expected_authenticated boolean;
begin
  for v_signature, v_expected_authenticated in
    select * from (values
      ('public.enroll_by_code(text)'::regprocedure, true),
      ('public.enroll_by_email(uuid,text)'::regprocedure, true),
      ('public.get_class_missions(uuid)'::regprocedure, true),
      ('public.get_class_net_scenarios(uuid)'::regprocedure, true),
      ('public.is_class_member(uuid)'::regprocedure, true),
      ('public.is_class_owner(uuid)'::regprocedure, true),
      ('public.is_class_staff(uuid)'::regprocedure, true),
      ('public.staffs_class_of(uuid)'::regprocedure, true),
      ('public.gen_join_code()'::regprocedure, true),
      ('public.handle_new_user()'::regprocedure, false)
    ) as expected(signature, authenticated_exec)
  loop
    if has_function_privilege('anon', v_signature, 'EXECUTE') then
      raise exception 'M17 FAIL: anon can execute %', v_signature;
    end if;

    if has_function_privilege('authenticated', v_signature, 'EXECUTE')
       is distinct from v_expected_authenticated then
      raise exception 'M17 FAIL: authenticated EXECUTE mismatch for % (expected %)',
        v_signature, v_expected_authenticated;
    end if;
  end loop;
end;
$$;

\echo 'M17 function execution grant tests passed.'
