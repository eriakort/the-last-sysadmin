-- Transactional multi-track progress sync for the SQL, Automation and AI Security workspaces.
-- Apply after supabase-setup.sql and m11-transactional-progress-sync.sql. Safe to re-run:
-- re-running it on a project that already has it adds the AI Security track ('aisec') and its exam practice merge.

create table if not exists public.track_progress (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  track      text not null check (track in ('sql', 'automation', 'aisec')),
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, track)
);

-- Projects created before the AI Security track have the older two-track check: replace it.
alter table public.track_progress drop constraint if exists track_progress_track_check;
alter table public.track_progress add constraint track_progress_track_check check (track in ('sql', 'automation', 'aisec'));

alter table public.track_progress enable row level security;

drop policy if exists "users read their own track progress" on public.track_progress;
create policy "users read their own track progress"
  on public.track_progress for select using (auth.uid() = user_id);

drop policy if exists "users insert their own track progress" on public.track_progress;
drop policy if exists "users update their own track progress" on public.track_progress;
drop policy if exists "users delete their own track progress" on public.track_progress;

create or replace function public.merge_track_progress(
  p_track text,
  p_data jsonb
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_uid uuid := auth.uid();
  v_existing jsonb;
  v_existing_updated_at timestamptz;
  v_local_time timestamptz;
  v_remote_time timestamptz;
  v_preferred jsonb;
  v_other jsonb;
  v_merged jsonb;
  v_ex_diag jsonb;
  v_in_diag jsonb;
  v_ex_cards jsonb;
  v_in_cards jsonb;
  v_ex_times jsonb;
  v_in_times jsonb;
  v_solved jsonb;
  v_diagnosed jsonb;
  v_cards jsonb;
  v_times jsonb;
  v_history jsonb;
  v_best jsonb;
  v_quiz jsonb;
  v_seed_re constant text := '^SNTL-[A-Z0-9]{4}-[A-Z0-9]{4}$';
  v_ex_seed_ok boolean;
  v_in_seed_ok boolean;
  v_ex_seed_at numeric;
  v_in_seed_at numeric;
  v_seed_src jsonb;
  v_peeked jsonb;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if p_track is null or p_track not in ('sql', 'automation', 'aisec') or jsonb_typeof(p_data) is distinct from 'object' then
    raise exception 'Invalid track progress payload' using errcode = '22023';
  end if;

  insert into public.track_progress (user_id, track, data, updated_at)
  values (v_uid, p_track, p_data, now())
  on conflict (user_id, track) do nothing;

  select data, updated_at
    into v_existing, v_existing_updated_at
    from public.track_progress
    where user_id = v_uid and track = p_track
    for update;

  if v_existing is null or jsonb_typeof(v_existing) is distinct from 'object' then
    v_existing := '{}'::jsonb;
  end if;

  v_local_time := case
    when coalesce(v_existing->>'syncUpdatedAt', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?Z$'
      then (v_existing->>'syncUpdatedAt')::timestamptz
    else null
  end;
  v_remote_time := case
    when coalesce(p_data->>'syncUpdatedAt', '') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?Z$'
      then (p_data->>'syncUpdatedAt')::timestamptz
    else null
  end;

  if coalesce(v_remote_time, '-infinity'::timestamptz) >= coalesce(v_local_time, v_existing_updated_at, '-infinity'::timestamptz) then
    v_preferred := p_data;
    v_other := v_existing;
  else
    v_preferred := v_existing;
    v_other := p_data;
  end if;

  v_merged := v_preferred;

  -- 1. Solved map: lossless union preserving truthy completions from either device.
  select coalesce(jsonb_object_agg(k, true), '{}'::jsonb)
    into v_solved
    from (
      select key as k
        from jsonb_each(
          (case when jsonb_typeof(v_existing->'solved') = 'object' then v_existing->'solved' else '{}'::jsonb end) ||
          (case when jsonb_typeof(p_data->'solved') = 'object' then p_data->'solved' else '{}'::jsonb end)
        )
        where value = 'true'::jsonb
    ) s;
  v_merged := jsonb_set(v_merged, '{solved}', v_solved, true);

  -- 2. Diagnosed map: prefer 'right' if achieved on either device.
  v_ex_diag := case when jsonb_typeof(v_existing->'diagnosed') = 'object' then v_existing->'diagnosed' else '{}'::jsonb end;
  v_in_diag := case when jsonb_typeof(p_data->'diagnosed') = 'object' then p_data->'diagnosed' else '{}'::jsonb end;
  select coalesce(jsonb_object_agg(
    k,
    case
      when v_ex_diag->>k = 'right' or v_in_diag->>k = 'right' then to_jsonb('right'::text)
      else coalesce(v_in_diag->k, v_ex_diag->k)
    end
  ), '{}'::jsonb)
    into v_diagnosed
    from (
      select jsonb_object_keys(v_ex_diag || v_in_diag) as k
    ) dk;
  v_merged := jsonb_set(v_merged, '{diagnosed}', v_diagnosed, true);

  -- 3. Best mission solve times: keep fastest positive duration per mission.
  v_ex_times := case when jsonb_typeof(v_existing->'times') = 'object' then v_existing->'times' else '{}'::jsonb end;
  v_in_times := case when jsonb_typeof(p_data->'times') = 'object' then p_data->'times' else '{}'::jsonb end;
  select coalesce(jsonb_object_agg(
    k,
    case
      when v_ex_times->k is null then v_in_times->k
      when v_in_times->k is null then v_ex_times->k
      when jsonb_typeof(v_ex_times->k) = 'number' and jsonb_typeof(v_in_times->k) = 'number'
        then to_jsonb(least((v_ex_times->>k)::numeric, (v_in_times->>k)::numeric))
      when jsonb_typeof(v_ex_times->k) = 'object' and jsonb_typeof(v_in_times->k) = 'object'
        and (v_ex_times->k->>'ms') ~ '^[0-9]+(\.[0-9]+)?$' and (v_in_times->k->>'ms') ~ '^[0-9]+(\.[0-9]+)?$'
        then case when (v_in_times->k->>'ms')::numeric < (v_ex_times->k->>'ms')::numeric then v_in_times->k else v_ex_times->k end
      else v_in_times->k
    end
  ), '{}'::jsonb)
    into v_times
    from (
      select jsonb_object_keys(v_ex_times || v_in_times) as k
    ) tk;
  v_merged := jsonb_set(v_merged, '{times}', v_times, true);

  -- 4. Spaced recall cards: preserve highest stage / latest review and combined max lapses.
  v_ex_cards := case when jsonb_typeof(v_existing->'recall'->'cards') = 'object' then v_existing->'recall'->'cards' else '{}'::jsonb end;
  v_in_cards := case when jsonb_typeof(p_data->'recall'->'cards') = 'object' then p_data->'recall'->'cards' else '{}'::jsonb end;
  select coalesce(jsonb_object_agg(
    k,
    case
      when v_ex_cards->k is null then v_in_cards->k
      when v_in_cards->k is null then v_ex_cards->k
      when coalesce((v_in_cards->k->>'lastReviewedAt')::numeric, 0) >= coalesce((v_ex_cards->k->>'lastReviewedAt')::numeric, 0)
        and coalesce((v_in_cards->k->>'stage')::numeric, 0) >= coalesce((v_ex_cards->k->>'stage')::numeric, 0)
        then jsonb_set(v_in_cards->k, '{lapses}', to_jsonb(greatest(coalesce((v_ex_cards->k->>'lapses')::int, 0), coalesce((v_in_cards->k->>'lapses')::int, 0))), true)
      when coalesce((v_ex_cards->k->>'stage')::numeric, 0) > coalesce((v_in_cards->k->>'stage')::numeric, 0)
        then jsonb_set(v_ex_cards->k, '{lapses}', to_jsonb(greatest(coalesce((v_ex_cards->k->>'lapses')::int, 0), coalesce((v_in_cards->k->>'lapses')::int, 0))), true)
      else jsonb_set(v_in_cards->k, '{lapses}', to_jsonb(greatest(coalesce((v_ex_cards->k->>'lapses')::int, 0), coalesce((v_in_cards->k->>'lapses')::int, 0))), true)
    end
  ), '{}'::jsonb)
    into v_cards
    from (
      select jsonb_object_keys(v_ex_cards || v_in_cards) as k
    ) ck;
  v_merged := jsonb_set(v_merged, '{recall}', jsonb_build_object('cards', v_cards), true);

  if p_track = 'sql' then
    select coalesce(jsonb_agg(item), '[]'::jsonb)
      into v_history
      from (
        select item from (
          select value as item
            from jsonb_array_elements(case when jsonb_typeof(v_existing->'quizHistory') = 'array' then v_existing->'quizHistory' else '[]'::jsonb end)
          union
          select value as item
            from jsonb_array_elements(case when jsonb_typeof(p_data->'quizHistory') = 'array' then p_data->'quizHistory' else '[]'::jsonb end)
        ) q
        limit 50
      ) q2;
    v_merged := jsonb_set(v_merged, '{quizHistory}', v_history, true);
  elsif p_track = 'aisec' then
    -- AI Security: one lab ID per account. The seed set most recently on purpose
    -- (seedSetAt, milliseconds; 0 for a seed a device made by itself) wins; on a tie
    -- the account keeps the seed it already has.
    v_ex_seed_ok := coalesce(v_existing->>'seed', '') ~ v_seed_re;
    v_in_seed_ok := coalesce(p_data->>'seed', '') ~ v_seed_re;
    v_ex_seed_at := case when jsonb_typeof(v_existing->'seedSetAt') = 'number' then greatest((v_existing->>'seedSetAt')::numeric, 0) else 0 end;
    v_in_seed_at := case when jsonb_typeof(p_data->'seedSetAt') = 'number' then greatest((p_data->>'seedSetAt')::numeric, 0) else 0 end;
    v_seed_src := case
      when v_ex_seed_ok and (not v_in_seed_ok or v_ex_seed_at >= v_in_seed_at) then v_existing
      when v_in_seed_ok then p_data
      else null
    end;
    if v_seed_src is null then
      v_merged := v_merged - 'seed' - 'seedSetAt';
    else
      v_merged := jsonb_set(v_merged, '{seed}', v_seed_src->'seed', true);
      v_merged := jsonb_set(v_merged, '{seedSetAt}', to_jsonb(case when v_seed_src is not distinct from v_existing then v_ex_seed_at else v_in_seed_at end), true);
    end if;

    -- Worked solutions viewed: union.
    select coalesce(jsonb_object_agg(k, true), '{}'::jsonb)
      into v_peeked
      from (
        select key as k
          from jsonb_each(
            (case when jsonb_typeof(v_existing->'peeked') = 'object' then v_existing->'peeked' else '{}'::jsonb end) ||
            (case when jsonb_typeof(p_data->'peeked') = 'object' then p_data->'peeked' else '{}'::jsonb end)
          )
          where value = 'true'::jsonb
      ) pk;
    v_merged := jsonb_set(v_merged, '{peeked}', v_peeked, true);

    -- Typed answers belong to a lab: when the two sides have different labs, keep only the winning lab's.
    if v_ex_seed_ok and v_in_seed_ok and v_existing->>'seed' is distinct from p_data->>'seed' then
      v_merged := jsonb_set(v_merged, '{flags}',
        case when jsonb_typeof(v_seed_src->'flags') = 'object' then v_seed_src->'flags' else '{}'::jsonb end, true);
    else
      v_merged := jsonb_set(v_merged, '{flags}',
        (case when jsonb_typeof(v_other->'flags') = 'object' then v_other->'flags' else '{}'::jsonb end) ||
        (case when jsonb_typeof(v_preferred->'flags') = 'object' then v_preferred->'flags' else '{}'::jsonb end), true);
    end if;

    -- Quiz choices and Python files: per key, the newer side wins.
    v_merged := jsonb_set(v_merged, '{choices}',
      (case when jsonb_typeof(v_other->'choices') = 'object' then v_other->'choices' else '{}'::jsonb end) ||
      (case when jsonb_typeof(v_preferred->'choices') = 'object' then v_preferred->'choices' else '{}'::jsonb end), true);
    v_merged := jsonb_set(v_merged, '{files}',
      (case when jsonb_typeof(v_other->'files') = 'object' then v_other->'files' else '{}'::jsonb end) ||
      (case when jsonb_typeof(v_preferred->'files') = 'object' then v_preferred->'files' else '{}'::jsonb end), true);

    -- Recent searches: the newer side's list first, then the other side's, without repeats, at most 20.
    select coalesce(jsonb_agg(q order by src, ord), '[]'::jsonb)
      into v_history
      from (
        select q, src, ord from (
          select value as q, 0 as src, ord
            from jsonb_array_elements(case when jsonb_typeof(v_preferred->'history') = 'array' then v_preferred->'history' else '[]'::jsonb end) with ordinality as a(value, ord)
          union all
          select value as q, 1 as src, ord
            from jsonb_array_elements(case when jsonb_typeof(v_other->'history') = 'array' then v_other->'history' else '[]'::jsonb end) with ordinality as b(value, ord)
        ) all_q
        where jsonb_typeof(q) = 'string'
          and not (src = 1 and q in (select value from jsonb_array_elements(case when jsonb_typeof(v_preferred->'history') = 'array' then v_preferred->'history' else '[]'::jsonb end)))
        order by src, ord
        limit 20
      ) h;
    v_merged := jsonb_set(v_merged, '{history}', v_history, true);

    -- Exam practice (SecAI+ and AAISM): best score per domain from either device, sessions from
    -- both (at most 50), and the newer side's last session and missed list.
    if jsonb_typeof(v_existing->'quiz') = 'object' or jsonb_typeof(p_data->'quiz') = 'object' then
      select coalesce(jsonb_object_agg(
        k,
        to_jsonb(greatest(
          case when jsonb_typeof(v_existing->'quiz'->'best'->k) = 'number' then (v_existing->'quiz'->'best'->>k)::numeric else 0 end,
          case when jsonb_typeof(p_data->'quiz'->'best'->k) = 'number' then (p_data->'quiz'->'best'->>k)::numeric else 0 end
        ))
      ), '{}'::jsonb)
        into v_best
        from (
          select jsonb_object_keys(
            (case when jsonb_typeof(v_existing->'quiz'->'best') = 'object' then v_existing->'quiz'->'best' else '{}'::jsonb end) ||
            (case when jsonb_typeof(p_data->'quiz'->'best') = 'object' then p_data->'quiz'->'best' else '{}'::jsonb end)
          ) as k
        ) bk;

      select coalesce(jsonb_agg(item), '[]'::jsonb)
        into v_history
        from (
          select item from (
            select value as item
              from jsonb_array_elements(case when jsonb_typeof(v_existing->'quiz'->'history') = 'array' then v_existing->'quiz'->'history' else '[]'::jsonb end)
            union
            select value as item
              from jsonb_array_elements(case when jsonb_typeof(p_data->'quiz'->'history') = 'array' then p_data->'quiz'->'history' else '[]'::jsonb end)
          ) h
          limit 50
        ) h2;

      v_quiz := jsonb_build_object(
        'best', v_best,
        'last', coalesce(v_preferred->'quiz'->'last', v_other->'quiz'->'last', 'null'::jsonb),
        'missed', case
          when jsonb_typeof(v_preferred->'quiz'->'missed') = 'array' then v_preferred->'quiz'->'missed'
          when jsonb_typeof(v_other->'quiz'->'missed') = 'array' then v_other->'quiz'->'missed'
          else '[]'::jsonb
        end,
        'history', v_history
      );
      v_merged := jsonb_set(v_merged, '{quiz}', v_quiz, true);
    end if;
  else
    -- Automation: merge answers, workspace files, sandbox work, and quiz best/history.
    v_merged := jsonb_set(
      v_merged,
      '{answers}',
      (case when jsonb_typeof(v_other->'answers') = 'object' then v_other->'answers' else '{}'::jsonb end) ||
      (case when jsonb_typeof(v_preferred->'answers') = 'object' then v_preferred->'answers' else '{}'::jsonb end),
      true
    );
    v_merged := jsonb_set(
      v_merged,
      '{work}',
      (case when jsonb_typeof(v_other->'work') = 'object' then v_other->'work' else '{}'::jsonb end) ||
      (case when jsonb_typeof(v_preferred->'work') = 'object' then v_preferred->'work' else '{}'::jsonb end),
      true
    );
    v_merged := jsonb_set(
      v_merged,
      '{sandbox}',
      jsonb_build_object(
        'preset', coalesce(v_preferred->'sandbox'->'preset', v_other->'sandbox'->'preset', 'null'::jsonb),
        'work',
          (case when jsonb_typeof(v_other->'sandbox'->'work') = 'object' then v_other->'sandbox'->'work' else '{}'::jsonb end) ||
          (case when jsonb_typeof(v_preferred->'sandbox'->'work') = 'object' then v_preferred->'sandbox'->'work' else '{}'::jsonb end)
      ),
      true
    );

    select coalesce(jsonb_object_agg(
      k,
      to_jsonb(greatest(
        coalesce((v_existing->'quiz'->'best'->>k)::numeric, 0),
        coalesce((p_data->'quiz'->'best'->>k)::numeric, 0)
      ))
    ), '{}'::jsonb)
      into v_best
      from (
        select jsonb_object_keys(
          (case when jsonb_typeof(v_existing->'quiz'->'best') = 'object' then v_existing->'quiz'->'best' else '{}'::jsonb end) ||
          (case when jsonb_typeof(p_data->'quiz'->'best') = 'object' then p_data->'quiz'->'best' else '{}'::jsonb end)
        ) as k
      ) bk;

    select coalesce(jsonb_agg(item), '[]'::jsonb)
      into v_history
      from (
        select item from (
          select value as item
            from jsonb_array_elements(case when jsonb_typeof(v_existing->'quiz'->'history') = 'array' then v_existing->'quiz'->'history' else '[]'::jsonb end)
          union
          select value as item
            from jsonb_array_elements(case when jsonb_typeof(p_data->'quiz'->'history') = 'array' then p_data->'quiz'->'history' else '[]'::jsonb end)
        ) h
        limit 50
      ) h2;

    v_quiz := jsonb_build_object(
      'best', v_best,
      'last', coalesce(v_preferred->'quiz'->'last', v_other->'quiz'->'last', 'null'::jsonb),
      'missed', case when jsonb_typeof(v_preferred->'quiz'->'missed') = 'array' then v_preferred->'quiz'->'missed' else '[]'::jsonb end,
      'history', v_history
    );
    v_merged := jsonb_set(v_merged, '{quiz}', v_quiz, true);
  end if;

  v_merged := jsonb_set(
    v_merged,
    '{syncUpdatedAt}',
    to_jsonb(to_char(greatest(coalesce(v_local_time, '-infinity'::timestamptz), coalesce(v_remote_time, '-infinity'::timestamptz), now()) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),
    true
  );

  update public.track_progress
    set data = v_merged,
        updated_at = now()
    where user_id = v_uid and track = p_track;

  return v_merged;
end;
$$;

revoke insert, update, delete on public.track_progress from PUBLIC, anon, authenticated;
revoke all on function public.merge_track_progress(text, jsonb) from PUBLIC;
revoke all on function public.merge_track_progress(text, jsonb) from anon;
grant execute on function public.merge_track_progress(text, jsonb) to authenticated;
