-- Transactional post-publish editing for institutional documents, linked academic events,
-- and weekly timetables + entries, plus supporting integrity constraints.

-- 1. Enforce at most one timetable per institutional document at the database level
--    (replaces the prior non-unique index on source_document_id).
drop index if exists public.timetables_source_document_id_idx;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'timetables_source_document_id_key'
      and conrelid = 'public.timetables'::regclass
  ) then
    alter table public.timetables
      add constraint timetables_source_document_id_key unique (source_document_id);
  end if;
end
$$;

-- 2. Enforce non-blank length bounds on academic events, timetables, and timetable slots.
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'academic_events_title_not_blank'
      and conrelid = 'public.academic_events'::regclass
  ) then
    alter table public.academic_events
      add constraint academic_events_title_not_blank
      check (nullif(btrim(title), '') is not null and char_length(btrim(title)) <= 200);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'timetables_name_not_blank'
      and conrelid = 'public.timetables'::regclass
  ) then
    alter table public.timetables
      add constraint timetables_name_not_blank
      check (nullif(btrim(name), '') is not null and char_length(btrim(name)) <= 200);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'timetable_entries_subject_not_blank'
      and conrelid = 'public.timetable_entries'::regclass
  ) then
    alter table public.timetable_entries
      add constraint timetable_entries_subject_not_blank
      check (nullif(btrim(subject), '') is not null and char_length(btrim(subject)) <= 200);
  end if;
end
$$;

-- 3. Transactional RPC: atomically update document metadata/targeting, reconcile
--    academic_events (insert/update/delete), and reconcile timetables + timetable_entries
--    (create/update/replace/delete) under administrator + row lock checks.
create or replace function public.update_institutional_document_bundle(
  p_document_id uuid,
  p_title text,
  p_description text,
  p_category public.document_category,
  p_tracks_completion boolean,
  p_target_departments text[],
  p_target_semesters smallint[],
  p_target_sections text[],
  p_expires_at timestamptz,
  p_events jsonb,
  p_timetable jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_item jsonb;
  v_now timestamptz := now();
  v_uuid_pattern constant text :=
    '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$';
  v_iso_ts_pattern constant text :=
    '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,9})?(Z|[+-][0-9]{2}:[0-9]{2})$';
  v_event_id uuid;
  v_event_ids uuid[] := '{}'::uuid[];
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_requested_timetable_id uuid := null;
  v_active_timetable_id uuid := null;
  v_valid_from date;
  v_valid_until date;
  v_entry_id uuid;
  v_entry_ids uuid[] := '{}'::uuid[];
  v_start_time time;
  v_end_time time;
begin
  if (select auth.uid()) is null or not (select private.is_admin()) then
    raise exception 'An administrator session is required';
  end if;

  if p_document_id is null then raise exception 'A document ID is required'; end if;
  if nullif(btrim(p_title), '') is null or char_length(btrim(p_title)) > 200 then
    raise exception 'Document title must contain 1 to 200 characters';
  end if;
  if p_description is not null and char_length(btrim(p_description)) > 5000 then
    raise exception 'Document description must be 5000 characters or fewer';
  end if;
  if p_category is null then raise exception 'A document category is required'; end if;
  if p_tracks_completion is null then raise exception 'Completion tracking value is required'; end if;

  if p_target_departments is not null and (
    cardinality(p_target_departments) < 1 or cardinality(p_target_departments) > 5
    or exists (
      select 1 from unnest(p_target_departments) as target(department)
      where target.department is null
        or target.department not in ('CSE', 'ECE', 'ME', 'CE', 'IT')
    )
    or (select count(distinct target.department)
        from unnest(p_target_departments) as target(department))
      <> cardinality(p_target_departments)
  ) then
    raise exception 'Target departments must contain 1 to 5 unique valid department codes';
  end if;

  if p_target_semesters is not null and (
    cardinality(p_target_semesters) < 1 or cardinality(p_target_semesters) > 8
    or exists (
      select 1 from unnest(p_target_semesters) as target(semester)
      where target.semester is null or target.semester < 1 or target.semester > 8
    )
    or (select count(distinct target.semester)
        from unnest(p_target_semesters) as target(semester))
      <> cardinality(p_target_semesters)
  ) then
    raise exception 'Target semesters must contain 1 to 8 unique values between 1 and 8';
  end if;

  if p_target_sections is not null and (
    cardinality(p_target_sections) < 1 or cardinality(p_target_sections) > 30
    or exists (
      select 1 from unnest(p_target_sections) as target(section)
      where nullif(btrim(target.section), '') is null
        or char_length(btrim(target.section)) > 10
        or target.section <> upper(btrim(target.section))
    )
    or (select count(distinct target.section)
        from unnest(p_target_sections) as target(section))
      <> cardinality(p_target_sections)
  ) then
    raise exception 'Target sections must contain 1 to 30 unique, uppercase, trimmed values of at most 10 characters';
  end if;

  -- Validate events array (omitting an existing event deletes it; [] deletes all events).
  if p_events is null or jsonb_typeof(p_events) <> 'array' then
    raise exception 'Events payload must be a JSON array';
  end if;
  if jsonb_array_length(p_events) > 200 then
    raise exception 'At most 200 academic events are allowed';
  end if;

  for v_item in select value from jsonb_array_elements(p_events) as items(value)
  loop
    if jsonb_typeof(v_item) <> 'object'
      or jsonb_typeof(v_item -> 'title') is distinct from 'string'
      or nullif(btrim(v_item ->> 'title'), '') is null
      or char_length(btrim(v_item ->> 'title')) > 200
      or jsonb_typeof(v_item -> 'event_type') is distinct from 'string'
      or coalesce(v_item ->> 'event_type', '') not in (
        'exam', 'assignment_deadline', 'registration_deadline',
        'admission_deadline', 'scholarship_deadline', 'semester_start',
        'semester_end', 'holiday', 'class_event', 'other'
      )
      or jsonb_typeof(v_item -> 'starts_at') is distinct from 'string'
      or coalesce(v_item ->> 'starts_at', '') !~ v_iso_ts_pattern
      or (v_item ? 'description' and v_item -> 'description' <> 'null'::jsonb
        and (jsonb_typeof(v_item -> 'description') is distinct from 'string'
          or char_length(btrim(v_item ->> 'description')) > 2000))
      or (v_item ? 'ends_at' and v_item -> 'ends_at' <> 'null'::jsonb
        and (jsonb_typeof(v_item -> 'ends_at') is distinct from 'string'
          or coalesce(v_item ->> 'ends_at', '') !~ v_iso_ts_pattern))
      or (v_item ? 'all_day' and v_item -> 'all_day' <> 'null'::jsonb
        and jsonb_typeof(v_item -> 'all_day') is distinct from 'boolean')
    then
      raise exception 'Academic events contain an invalid or out-of-range value';
    end if;

    v_starts_at := (v_item ->> 'starts_at')::timestamptz;
    v_ends_at := nullif(v_item ->> 'ends_at', '')::timestamptz;
    if v_ends_at is not null and v_ends_at < v_starts_at then
      raise exception 'Academic event end time precedes its start time';
    end if;

    if v_item ? 'id' and v_item -> 'id' <> 'null'::jsonb then
      if jsonb_typeof(v_item -> 'id') is distinct from 'string'
        or coalesce(v_item ->> 'id', '') !~ v_uuid_pattern
      then
        raise exception 'Academic event ID must be a valid UUID or null';
      end if;
      v_event_id := (v_item ->> 'id')::uuid;
      if v_event_id = any(v_event_ids) then
        raise exception 'Duplicate academic event ID in payload';
      end if;
      v_event_ids := array_append(v_event_ids, v_event_id);
    end if;
  end loop;

  -- Validate timetable object (null deletes any linked timetable and its slots).
  if p_timetable is not null and jsonb_typeof(p_timetable) <> 'object' then
    raise exception 'Timetable must be an object or null';
  end if;

  if p_timetable is not null then
    if p_timetable ? 'id' and p_timetable -> 'id' <> 'null'::jsonb then
      if jsonb_typeof(p_timetable -> 'id') is distinct from 'string'
        or coalesce(p_timetable ->> 'id', '') !~ v_uuid_pattern
      then
        raise exception 'Timetable ID must be a valid UUID or null';
      end if;
      v_requested_timetable_id := (p_timetable ->> 'id')::uuid;
    end if;

    if jsonb_typeof(p_timetable -> 'name') is distinct from 'string'
      or nullif(btrim(p_timetable ->> 'name'), '') is null
      or char_length(btrim(p_timetable ->> 'name')) > 200
      or jsonb_typeof(p_timetable -> 'valid_from') is distinct from 'string'
      or coalesce(p_timetable ->> 'valid_from', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or (p_timetable ? 'valid_until'
        and p_timetable -> 'valid_until' <> 'null'::jsonb
        and (jsonb_typeof(p_timetable -> 'valid_until') is distinct from 'string'
          or coalesce(p_timetable ->> 'valid_until', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'))
      or coalesce(jsonb_typeof(p_timetable -> 'entries'), '') <> 'array'
      or jsonb_array_length(p_timetable -> 'entries') < 1
      or jsonb_array_length(p_timetable -> 'entries') > 500
    then
      raise exception 'Timetable must have a valid name, start date, and 1 to 500 entries';
    end if;

    v_valid_from := (p_timetable ->> 'valid_from')::date;
    v_valid_until := nullif(p_timetable ->> 'valid_until', '')::date;
    if v_valid_until is not null and v_valid_until < v_valid_from then
      raise exception 'Timetable end date precedes its start date';
    end if;

    for v_item in
      select value
      from jsonb_array_elements(p_timetable -> 'entries') as items(value)
    loop
      if jsonb_typeof(v_item) <> 'object'
        or jsonb_typeof(v_item -> 'day_of_week') <> 'number'
        or coalesce(v_item ->> 'day_of_week', '') !~ '^[1-7]$'
        or jsonb_typeof(v_item -> 'start_time') is distinct from 'string'
        or coalesce(v_item ->> 'start_time', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
        or jsonb_typeof(v_item -> 'end_time') is distinct from 'string'
        or coalesce(v_item ->> 'end_time', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
        or jsonb_typeof(v_item -> 'subject') is distinct from 'string'
        or nullif(btrim(v_item ->> 'subject'), '') is null
        or char_length(btrim(v_item ->> 'subject')) > 200
        or (v_item ? 'room' and v_item -> 'room' <> 'null'::jsonb
          and (jsonb_typeof(v_item -> 'room') is distinct from 'string'
            or char_length(btrim(v_item ->> 'room')) > 100))
        or (v_item ? 'instructor' and v_item -> 'instructor' <> 'null'::jsonb
          and (jsonb_typeof(v_item -> 'instructor') is distinct from 'string'
            or char_length(btrim(v_item ->> 'instructor')) > 200))
      then
        raise exception 'Timetable contains an invalid or out-of-range entry';
      end if;

      v_start_time := (v_item ->> 'start_time')::time;
      v_end_time := (v_item ->> 'end_time')::time;
      if v_end_time <= v_start_time then
        raise exception 'Timetable slot end time must be after start time';
      end if;

      if v_item ? 'id' and v_item -> 'id' <> 'null'::jsonb then
        if v_requested_timetable_id is null then
          raise exception 'Timetable slot IDs cannot be supplied without the owning timetable ID';
        end if;
        if jsonb_typeof(v_item -> 'id') is distinct from 'string'
          or coalesce(v_item ->> 'id', '') !~ v_uuid_pattern
        then
          raise exception 'Timetable slot ID must be a valid UUID or null';
        end if;
        v_entry_id := (v_item ->> 'id')::uuid;
        if v_entry_id = any(v_entry_ids) then
          raise exception 'Duplicate timetable slot ID in payload';
        end if;
        v_entry_ids := array_append(v_entry_ids, v_entry_id);
      end if;
    end loop;
  end if;

  -- Acquire row lock on parent document before cross-document ownership checks and writes.
  perform 1
  from public.documents as d
  where d.id = p_document_id
    and d.status in (
      'draft'::public.document_status,
      'published'::public.document_status,
      'archived'::public.document_status
    )
  for update;

  if not found then
    raise exception 'Document not found or is still processing';
  end if;

  -- Verify all referenced event IDs belong to p_document_id.
  if exists (
    select 1
    from unnest(v_event_ids) as req(id)
    where not exists (
      select 1
      from public.academic_events e
      where e.id = req.id
        and e.source_document_id = p_document_id
    )
  ) then
    raise exception 'Referenced academic event ID does not belong to this document';
  end if;

  -- Verify requested timetable ID and slot IDs belong to p_document_id.
  if v_requested_timetable_id is not null then
    perform 1
    from public.timetables t
    where t.id = v_requested_timetable_id
      and t.source_document_id = p_document_id
    for update;

    if not found then
      raise exception 'Referenced timetable ID does not belong to this document';
    end if;

    if exists (
      select 1
      from unnest(v_entry_ids) as req(id)
      where not exists (
        select 1
        from public.timetable_entries te
        where te.id = req.id
          and te.timetable_id = v_requested_timetable_id
      )
    ) then
      raise exception 'Referenced timetable slot ID does not belong to this document';
    end if;
  end if;

  -- 1. Update parent document metadata and targeting (preserves lifecycle status & published_at).
  update public.documents
  set title = btrim(p_title),
      description = nullif(btrim(p_description), ''),
      category = p_category,
      tracks_completion = p_tracks_completion,
      target_departments = p_target_departments,
      target_semesters = p_target_semesters,
      target_sections = p_target_sections,
      expires_at = p_expires_at,
      updated_at = v_now
  where id = p_document_id;

  -- 2. Reconcile academic_events (delete omitted, update existing by ID, insert new).
  delete from public.academic_events e
  where e.source_document_id = p_document_id
    and not (e.id = any(v_event_ids));

  for v_item in select value from jsonb_array_elements(p_events) as items(value)
  loop
    if v_item ? 'id' and v_item -> 'id' <> 'null'::jsonb then
      update public.academic_events
      set title = btrim(v_item ->> 'title'),
          description = nullif(btrim(v_item ->> 'description'), ''),
          event_type = (v_item ->> 'event_type')::public.academic_event_type,
          starts_at = (v_item ->> 'starts_at')::timestamptz,
          ends_at = nullif(v_item ->> 'ends_at', '')::timestamptz,
          all_day = coalesce((v_item ->> 'all_day')::boolean, false),
          target_departments = p_target_departments,
          target_semesters = p_target_semesters,
          target_sections = p_target_sections
      where id = (v_item ->> 'id')::uuid
        and source_document_id = p_document_id;
    else
      insert into public.academic_events (
        source_document_id,
        title,
        description,
        event_type,
        starts_at,
        ends_at,
        all_day,
        target_departments,
        target_semesters,
        target_sections
      )
      values (
        p_document_id,
        btrim(v_item ->> 'title'),
        nullif(btrim(v_item ->> 'description'), ''),
        (v_item ->> 'event_type')::public.academic_event_type,
        (v_item ->> 'starts_at')::timestamptz,
        nullif(v_item ->> 'ends_at', '')::timestamptz,
        coalesce((v_item ->> 'all_day')::boolean, false),
        p_target_departments,
        p_target_semesters,
        p_target_sections
      );
    end if;
  end loop;

  -- 3. Reconcile timetables and timetable_entries.
  if p_timetable is null then
    delete from public.timetables
    where source_document_id = p_document_id;
  elsif v_requested_timetable_id is not null then
    v_active_timetable_id := v_requested_timetable_id;

    update public.timetables
    set name = btrim(p_timetable ->> 'name'),
        target_departments = p_target_departments,
        target_semesters = p_target_semesters,
        target_sections = p_target_sections,
        valid_from = v_valid_from,
        valid_until = v_valid_until,
        updated_at = v_now
    where id = v_active_timetable_id
      and source_document_id = p_document_id;

    delete from public.timetable_entries te
    where te.timetable_id = v_active_timetable_id
      and not (te.id = any(v_entry_ids));

    for v_item in
      select value
      from jsonb_array_elements(p_timetable -> 'entries') as items(value)
    loop
      if v_item ? 'id' and v_item -> 'id' <> 'null'::jsonb then
        update public.timetable_entries
        set day_of_week = (v_item ->> 'day_of_week')::smallint,
            start_time = (v_item ->> 'start_time')::time,
            end_time = (v_item ->> 'end_time')::time,
            subject = btrim(v_item ->> 'subject'),
            room = nullif(btrim(v_item ->> 'room'), ''),
            instructor = nullif(btrim(v_item ->> 'instructor'), '')
        where id = (v_item ->> 'id')::uuid
          and timetable_id = v_active_timetable_id;
      else
        insert into public.timetable_entries (
          timetable_id,
          day_of_week,
          start_time,
          end_time,
          subject,
          room,
          instructor
        )
        values (
          v_active_timetable_id,
          (v_item ->> 'day_of_week')::smallint,
          (v_item ->> 'start_time')::time,
          (v_item ->> 'end_time')::time,
          btrim(v_item ->> 'subject'),
          nullif(btrim(v_item ->> 'room'), ''),
          nullif(btrim(v_item ->> 'instructor'), '')
        );
      end if;
    end loop;
  else
    -- Creating a brand new timetable header (or replacing any previous one when id is null).
    delete from public.timetables
    where source_document_id = p_document_id;

    insert into public.timetables (
      source_document_id,
      name,
      target_departments,
      target_semesters,
      target_sections,
      valid_from,
      valid_until,
      updated_at
    )
    values (
      p_document_id,
      btrim(p_timetable ->> 'name'),
      p_target_departments,
      p_target_semesters,
      p_target_sections,
      v_valid_from,
      v_valid_until,
      v_now
    )
    returning id into v_active_timetable_id;

    insert into public.timetable_entries (
      timetable_id,
      day_of_week,
      start_time,
      end_time,
      subject,
      room,
      instructor
    )
    select
      v_active_timetable_id,
      entry.day_of_week,
      entry.start_time,
      entry.end_time,
      btrim(entry.subject),
      nullif(btrim(entry.room), ''),
      nullif(btrim(entry.instructor), '')
    from jsonb_to_recordset(p_timetable -> 'entries') as entry(
      day_of_week smallint,
      start_time time,
      end_time time,
      subject text,
      room text,
      instructor text
    );
  end if;

  return p_document_id;
end;
$$;

revoke all on function public.update_institutional_document_bundle(
  uuid, text, text, public.document_category, boolean, text[], smallint[],
  text[], timestamptz, jsonb, jsonb
) from public, anon;
grant execute on function public.update_institutional_document_bundle(
  uuid, text, text, public.document_category, boolean, text[], smallint[],
  text[], timestamptz, jsonb, jsonb
) to authenticated;
