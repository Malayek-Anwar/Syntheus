-- Incremental security & parity hardening migration (safe to run on existing databases).
-- Fixes deletion of cited documents, restores storage size/MIME limits and active-student
-- checks on personal storage/tables, restores target matching flexibility, includes expired
-- published documents when include_archived = true, preserves verified_at across admin
-- deletion cascades, and allows any verified admin to edit institutional documents.

-- 1. Drop legacy CHECK constraint that blocked ON DELETE SET NULL / disassociation
--    whenever a cited document or personal document is deleted.
alter table public.message_sources
  drop constraint if exists message_sources_exactly_one_source;

-- 2. Restore 25 MB limit and strict PDF MIME type enforcement on active buckets.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('institutional-documents', 'institutional-documents', false, 26214400, array['application/pdf']),
  ('personal-documents', 'personal-documents', false, 26214400, array['application/pdf'])
on conflict (id) do update
set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 3. Harden personal_documents privileges and RLS (server-only processing -> ready transition).
revoke update on public.personal_documents from authenticated;
grant select, insert, delete on public.personal_documents to authenticated;

drop policy if exists "personal_documents_select_owner" on public.personal_documents;
create policy "personal_documents_select_owner"
on public.personal_documents
for select
to authenticated
using (
  (select private.is_active_student())
  and student_id = (select auth.uid())
);

drop policy if exists "personal_documents_insert_owner" on public.personal_documents;
drop policy if exists "personal_documents_insert_processing_owner" on public.personal_documents;
create policy "personal_documents_insert_processing_owner"
on public.personal_documents
for insert
to authenticated
with check (
  (select private.is_active_student())
  and student_id = (select auth.uid())
  and status = 'processing'::public.personal_document_status
);

drop policy if exists "personal_documents_update_owner" on public.personal_documents;

drop policy if exists "personal_documents_delete_owner" on public.personal_documents;
create policy "personal_documents_delete_owner"
on public.personal_documents
for delete
to authenticated
using (
  (select private.is_active_student())
  and student_id = (select auth.uid())
);

-- 4. Harden personal-documents storage policies (active student + processing DB row gate).
drop policy if exists "Personal documents: owner read" on storage.objects;
drop policy if exists "personal_pdf_select_owner" on storage.objects;
create policy "personal_pdf_select_owner"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'personal-documents'
  and (select private.is_active_student())
  and exists (
    select 1
    from public.personal_documents pd
    where pd.student_id = (select auth.uid())
      and pd.storage_bucket = 'personal-documents'
      and pd.storage_path = storage.objects.name
      and pd.storage_path like (select auth.uid())::text || '/%'
  )
);

drop policy if exists "Personal documents: owner upload" on storage.objects;
drop policy if exists "personal_pdf_insert_processing_owner" on storage.objects;
create policy "personal_pdf_insert_processing_owner"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'personal-documents'
  and (select private.is_active_student())
  and (storage.objects.name like (select auth.uid())::text || '/%')
  and exists (
    select 1
    from public.personal_documents pd
    where pd.student_id = (select auth.uid())
      and pd.storage_bucket = 'personal-documents'
      and pd.storage_path = storage.objects.name
      and pd.status = 'processing'::public.personal_document_status
  )
);

drop policy if exists "Personal documents: owner update" on storage.objects;

drop policy if exists "Personal documents: owner delete" on storage.objects;
drop policy if exists "personal_pdf_delete_owner" on storage.objects;
create policy "personal_pdf_delete_owner"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'personal-documents'
  and (select private.is_active_student())
  and (storage.objects.name like (select auth.uid())::text || '/%')
);

-- 5. Restore case/whitespace normalization and 'ALL' tolerance in student target matching.
create or replace function private.student_matches_target(
  p_departments text[],
  p_semesters smallint[],
  p_sections text[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.students s
    where s.id = (select auth.uid())
      and s.account_status = 'active'::public.account_status
      and (
        coalesce(cardinality(p_departments), 0) = 0
        or 'ALL' = any(array(
          select upper(btrim(value))
          from unnest(p_departments) as target(value)
        ))
        or (
          s.department is not null
          and upper(btrim(s.department)) = any(array(
            select upper(btrim(value))
            from unnest(p_departments) as target(value)
          ))
        )
      )
      and (
        coalesce(cardinality(p_semesters), 0) = 0
        or s.semester = any(p_semesters)
      )
      and (
        coalesce(cardinality(p_sections), 0) = 0
        or 'ALL' = any(array(
          select upper(btrim(value))
          from unnest(p_sections) as target(value)
        ))
        or (
          s.section is not null
          and upper(btrim(s.section)) = any(array(
            select upper(btrim(value))
            from unnest(p_sections) as target(value)
          ))
        )
      )
  );
$$;

-- 6. Preserve verified_at if an admin account deletion cascades ON DELETE SET NULL
--    on document_completions.verified_by, unless verified_at was explicitly cleared.
create or replace function private.validate_completion_verifier()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.verified_by is not null then
    if not exists (select 1 from public.admins a where a.id = new.verified_by) then
      raise exception 'Only authorized admin identities may verify completions in V1';
    end if;
    if new.verified_at is null then
      new.verified_at := now();
    end if;
  elsif tg_op = 'INSERT' or old.verified_by is null then
    new.verified_at := null;
  end if;
  return new;
end;
$$;

-- 7. Include expired published documents alongside archived documents when include_archived = true.
create or replace function private.match_student_institutional_chunks(
  query_text text,
  query_embedding extensions.vector,
  match_count integer default 8,
  include_archived boolean default false
)
returns table(
  id uuid,
  document_id uuid,
  chunk_index integer,
  content text,
  source_title text,
  similarity double precision,
  rrf_score double precision
)
language sql
stable
security definer
set search_path = ''
as $$
  with eligible_chunks as (
    select c.id, c.document_id, c.chunk_index, c.content,
           d.title as source_title, c.embedding, c.search_vector
    from public.document_chunks c
    join public.documents d on d.id = c.document_id
    where (select private.is_active_student())
      and (
        (d.status = 'published'::public.document_status
         and (d.expires_at is null or d.expires_at > now()))
        or (
          include_archived
          and (
            d.status = 'archived'::public.document_status
            or (
              d.status = 'published'::public.document_status
              and d.expires_at is not null
              and d.expires_at <= now()
            )
          )
        )
      )
      and (select private.student_matches_target(
        d.target_departments, d.target_semesters, d.target_sections))
      and 1 - (c.embedding operator(extensions.<=>) query_embedding) >= 0.30
  ),
  semantic as (
    select ec.id, row_number() over (
      order by ec.embedding operator(extensions.<=>) query_embedding) as rank_ix
    from eligible_chunks ec
    order by ec.embedding operator(extensions.<=>) query_embedding
    limit least(greatest(match_count, 1), 30) * 3
  ),
  keyword as (
    select ec.id, row_number() over (
      order by ts_rank_cd(ec.search_vector,
        websearch_to_tsquery('english', coalesce(query_text, ''))) desc) as rank_ix
    from eligible_chunks ec
    where ec.search_vector @@ websearch_to_tsquery(
      'english', coalesce(query_text, ''))
    order by rank_ix
    limit least(greatest(match_count, 1), 30) * 3
  ),
  fused as (
    select coalesce(s.id, k.id) as id,
           coalesce(1.0 / (50 + s.rank_ix), 0.0)
           + coalesce(1.0 / (50 + k.rank_ix), 0.0) as rrf_score
    from semantic s full outer join keyword k on k.id = s.id
  )
  select ec.id, ec.document_id, ec.chunk_index, ec.content, ec.source_title,
         1 - (ec.embedding operator(extensions.<=>) query_embedding) as similarity,
         fused.rrf_score
  from fused join eligible_chunks ec on ec.id = fused.id
  order by fused.rrf_score desc
  limit least(greatest(match_count, 1), 30);
$$;

create or replace function private.finalize_student_chat_response(
  p_conversation_id uuid,
  p_user_message_id uuid,
  p_user_content text,
  p_assistant_message_id uuid,
  p_content text,
  p_sources jsonb,
  p_include_archived boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student_id uuid;
  v_conversation_student_id uuid;
  v_requested_source_count integer;
  v_authorized_source_count integer;
begin
  select s.id into v_student_id
  from public.students s
  where s.id = (select auth.uid())
    and s.account_status = 'active'::public.account_status
  for share;

  if not found then raise exception 'An active student session is required'; end if;
  if p_conversation_id is null or p_user_message_id is null
     or p_assistant_message_id is null or p_user_message_id = p_assistant_message_id
    then raise exception 'Valid distinct message IDs are required'; end if;
  if nullif(btrim(p_user_content), '') is null then raise exception 'User message content is required'; end if;
  if nullif(btrim(p_content), '') is null then raise exception 'Assistant response content is required'; end if;
  if p_sources is null or jsonb_typeof(p_sources) <> 'array' then raise exception 'Message sources must be a JSON array'; end if;

  select c.student_id into v_conversation_student_id
  from public.chat_conversations c
  where c.id = p_conversation_id
  for update;

  if not found or v_conversation_student_id <> v_student_id
    then raise exception 'Conversation not found or not owned by the active student'; end if;

  with requested as (
    select distinct input.source_id, input.source_type
    from jsonb_to_recordset(p_sources) as input(source_id uuid, source_type text)
  )
  select count(*)::integer into v_requested_source_count from requested;

  with requested as (
    select distinct input.source_id, input.source_type
    from jsonb_to_recordset(p_sources) as input(source_id uuid, source_type text)
  ),
  authorized as (
    select requested.source_id, requested.source_type
    from requested
    join public.document_chunks chunk on chunk.id = requested.source_id
    join public.documents document on document.id = chunk.document_id
    where requested.source_type = 'institutional'
      and (
        (document.status = 'published'::public.document_status
         and (document.expires_at is null or document.expires_at > now()))
        or (
          p_include_archived
          and (
            document.status = 'archived'::public.document_status
            or (
              document.status = 'published'::public.document_status
              and document.expires_at is not null
              and document.expires_at <= now()
            )
          )
        )
      )
      and (select private.student_matches_target(document.target_departments, document.target_semesters, document.target_sections))
    union all
    select requested.source_id, requested.source_type
    from requested
    join public.personal_document_chunks chunk on chunk.id = requested.source_id
    join public.personal_documents document on document.id = chunk.personal_document_id
    where requested.source_type = 'personal'
      and document.student_id = v_student_id
      and document.status = 'ready'::public.personal_document_status
  )
  select count(*)::integer into v_authorized_source_count from authorized;

  if v_requested_source_count <> v_authorized_source_count
    then raise exception 'One or more retrieved sources are no longer authorized'; end if;

  insert into public.chat_messages (id, conversation_id, role, content)
  values
    (p_user_message_id, p_conversation_id, 'user'::public.chat_message_role, p_user_content),
    (p_assistant_message_id, p_conversation_id, 'assistant'::public.chat_message_role, p_content);

  with requested as (
    select distinct input.source_id, input.source_type
    from jsonb_to_recordset(p_sources) as input(source_id uuid, source_type text)
  ),
  authorized_sources as (
    select document.id as document_id, null::uuid as personal_document_id, document.title as source_title
    from requested
    join public.document_chunks chunk on chunk.id = requested.source_id
    join public.documents document on document.id = chunk.document_id
    where requested.source_type = 'institutional'
      and (
        (document.status = 'published'::public.document_status
         and (document.expires_at is null or document.expires_at > now()))
        or (
          p_include_archived
          and (
            document.status = 'archived'::public.document_status
            or (
              document.status = 'published'::public.document_status
              and document.expires_at is not null
              and document.expires_at <= now()
            )
          )
        )
      )
      and (select private.student_matches_target(document.target_departments, document.target_semesters, document.target_sections))
    union
    select null::uuid as document_id, document.id as personal_document_id, document.title as source_title
    from requested
    join public.personal_document_chunks chunk on chunk.id = requested.source_id
    join public.personal_documents document on document.id = chunk.personal_document_id
    where requested.source_type = 'personal'
      and document.student_id = v_student_id
      and document.status = 'ready'::public.personal_document_status
  )
  insert into public.message_sources (message_id, document_id, personal_document_id, source_title)
  select p_assistant_message_id, document_id, personal_document_id, source_title
  from authorized_sources;

  update public.chat_conversations
  set updated_at = now()
  where id = p_conversation_id and student_id = v_student_id;

  return p_assistant_message_id;
end;
$$;

-- 8. Allow any verified admin (consistent with documents_update_admin RLS)
--    to publish or update institutional documents regardless of original uploader.
create or replace function public.publish_institutional_document(
  p_document_id uuid,
  p_title text,
  p_description text,
  p_category public.document_category,
  p_tracks_completion boolean,
  p_target_departments text[],
  p_target_semesters smallint[],
  p_target_sections text[],
  p_expires_at timestamptz,
  p_candidate_events jsonb,
  p_candidate_timetable jsonb,
  p_is_draft boolean
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_item jsonb;
  v_timetable_id uuid;
  v_now timestamptz := now();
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
  if p_tracks_completion is null or p_is_draft is null then
    raise exception 'Document publishing flags are required';
  end if;
  if p_target_departments is not null and (
    cardinality(p_target_departments) < 1 or cardinality(p_target_departments) > 5
    or exists (
      select 1
      from unnest(p_target_departments) as target(department)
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
      select 1
      from unnest(p_target_sections) as target(section)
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
  if p_candidate_events is null or jsonb_typeof(p_candidate_events) <> 'array' then
    raise exception 'Candidate events must be a JSON array';
  end if;
  if jsonb_array_length(p_candidate_events) > 200 then
    raise exception 'At most 200 candidate events are allowed';
  end if;
  for v_item in select value from jsonb_array_elements(p_candidate_events) as items(value)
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
      or coalesce(v_item ->> 'starts_at', '') !~
        '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,9})?(Z|[+-][0-9]{2}:[0-9]{2})$'
      or (v_item ? 'description' and v_item -> 'description' <> 'null'::jsonb
        and (jsonb_typeof(v_item -> 'description') is distinct from 'string'
          or char_length(btrim(v_item ->> 'description')) > 2000))
      or (v_item ? 'ends_at' and v_item -> 'ends_at' <> 'null'::jsonb
        and (jsonb_typeof(v_item -> 'ends_at') is distinct from 'string'
          or coalesce(v_item ->> 'ends_at', '') !~
            '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,9})?(Z|[+-][0-9]{2}:[0-9]{2})$'))
      or (v_item ? 'all_day' and jsonb_typeof(v_item -> 'all_day') is distinct from 'boolean')
    then
      raise exception 'Candidate events contain an invalid or out-of-range value';
    end if;
  end loop;
  if p_candidate_timetable is not null
    and jsonb_typeof(p_candidate_timetable) <> 'object'
  then
    raise exception 'Candidate timetable must be an object or null';
  end if;
  if p_candidate_timetable is not null
    and coalesce(jsonb_typeof(p_candidate_timetable -> 'entries'), '') <> 'array'
  then
    raise exception 'Candidate timetable entries must be a JSON array';
  end if;
  if p_candidate_timetable is not null then
    if jsonb_typeof(p_candidate_timetable -> 'name') is distinct from 'string'
      or nullif(btrim(p_candidate_timetable ->> 'name'), '') is null
      or char_length(btrim(p_candidate_timetable ->> 'name')) > 200
      or jsonb_typeof(p_candidate_timetable -> 'valid_from') is distinct from 'string'
      or coalesce(p_candidate_timetable ->> 'valid_from', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or (p_candidate_timetable ? 'valid_until'
        and p_candidate_timetable -> 'valid_until' <> 'null'::jsonb
        and (jsonb_typeof(p_candidate_timetable -> 'valid_until') is distinct from 'string'
          or coalesce(p_candidate_timetable ->> 'valid_until', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'))
      or jsonb_array_length(p_candidate_timetable -> 'entries') < 1
      or jsonb_array_length(p_candidate_timetable -> 'entries') > 500
    then
      raise exception 'Candidate timetable must have a valid name, start date, and 1 to 500 entries';
    end if;

    for v_item in
      select value
      from jsonb_array_elements(p_candidate_timetable -> 'entries') as items(value)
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
        raise exception 'Candidate timetable contains an invalid or out-of-range entry';
      end if;
    end loop;
  end if;

  perform 1
  from public.documents as d
  where d.id = p_document_id
    and d.status in ('processing'::public.document_status, 'draft'::public.document_status)
  for update;

  if not found then
    raise exception 'Processing document not found or no longer editable';
  end if;

  update public.documents
  set title = btrim(p_title),
      description = nullif(btrim(p_description), ''),
      category = p_category,
      status = 'draft'::public.document_status,
      tracks_completion = p_tracks_completion,
      target_departments = p_target_departments,
      target_semesters = p_target_semesters,
      target_sections = p_target_sections,
      expires_at = p_expires_at,
      published_at = null,
      updated_at = v_now
  where id = p_document_id;

  delete from public.academic_events
  where source_document_id = p_document_id;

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
  select
    p_document_id,
    event_row.title,
    nullif(btrim(event_row.description), ''),
    event_row.event_type,
    event_row.starts_at,
    event_row.ends_at,
    coalesce(event_row.all_day, false),
    p_target_departments,
    p_target_semesters,
    p_target_sections
  from jsonb_to_recordset(p_candidate_events) as event_row(
    title text,
    description text,
    event_type public.academic_event_type,
    starts_at timestamptz,
    ends_at timestamptz,
    all_day boolean
  );

  delete from public.timetables
  where source_document_id = p_document_id;

  if p_candidate_timetable is not null then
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
      btrim(p_candidate_timetable ->> 'name'),
      p_target_departments,
      p_target_semesters,
      p_target_sections,
      (p_candidate_timetable ->> 'valid_from')::date,
      nullif(p_candidate_timetable ->> 'valid_until', '')::date,
      v_now
    )
    returning id into v_timetable_id;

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
      v_timetable_id,
      entry.day_of_week,
      entry.start_time,
      entry.end_time,
      entry.subject,
      nullif(btrim(entry.room), ''),
      nullif(btrim(entry.instructor), '')
    from jsonb_to_recordset(p_candidate_timetable -> 'entries') as entry(
      day_of_week smallint,
      start_time time,
      end_time time,
      subject text,
      room text,
      instructor text
    );
  end if;

  if not p_is_draft then
    update public.documents
    set status = 'published'::public.document_status,
        published_at = v_now,
        updated_at = v_now
    where id = p_document_id;
  end if;

  return p_document_id;
end;
$$;

create or replace function public.update_institutional_document_metadata(
  p_document_id uuid,
  p_title text,
  p_description text,
  p_category public.document_category,
  p_tracks_completion boolean,
  p_target_departments text[],
  p_target_semesters smallint[],
  p_target_sections text[],
  p_expires_at timestamptz
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_now timestamptz := now();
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
  where id = p_document_id
    and status in (
      'draft'::public.document_status,
      'published'::public.document_status,
      'archived'::public.document_status
    );

  update public.academic_events
  set target_departments = p_target_departments,
      target_semesters = p_target_semesters,
      target_sections = p_target_sections
  where source_document_id = p_document_id;

  update public.timetables
  set target_departments = p_target_departments,
      target_semesters = p_target_semesters,
      target_sections = p_target_sections,
      updated_at = v_now
  where source_document_id = p_document_id;

  return p_document_id;
end;
$$;
