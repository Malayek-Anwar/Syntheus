-- Sync Syntheus E2E schema to match Institution Database (main database) exactly.

-- 1. Clean up existing triggers, storage policies, tables, functions, and enum types on E2E.
drop trigger if exists on_auth_user_created_create_app_user on auth.users;
drop trigger if exists on_auth_user_created_set_role on auth.users;

do $$
declare
  pol record;
begin
  for pol in
    select policyname
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
  loop
    execute format('drop policy if exists %I on storage.objects', pol.policyname);
  end loop;
end;
$$;

drop table if exists public.timetable_entries cascade;
drop table if exists public.timetables cascade;
drop table if exists public.academic_events cascade;
drop table if exists public.document_completions cascade;
drop table if exists public.message_sources cascade;
drop table if exists public.chat_messages cascade;
drop table if exists public.chat_conversations cascade;
drop table if exists public.personal_document_chunks cascade;
drop table if exists public.personal_documents cascade;
drop table if exists public.document_chunks cascade;
drop table if exists public.documents cascade;
drop table if exists public.admins cascade;
drop table if exists public.students cascade;
drop table if exists public.app_users cascade;

drop function if exists public.finalize_student_chat_response(uuid, uuid, text, uuid, text, jsonb, boolean) cascade;
drop function if exists public.finalize_student_chat_response(uuid, uuid, text, jsonb, boolean) cascade;
drop function if exists public.match_student_institutional_chunks(text, extensions.vector, integer, boolean) cascade;
drop function if exists public.match_student_personal_chunks(text, extensions.vector, integer) cascade;
drop function if exists public.publish_institutional_document(uuid, text, text, public.document_category, boolean, text[], smallint[], text[], timestamptz, jsonb, jsonb, boolean) cascade;
drop function if exists public.update_institutional_document_metadata(uuid, text, text, public.document_category, boolean, text[], smallint[], text[], timestamptz) cascade;
drop function if exists public.is_admin() cascade;
drop function if exists public.is_student() cascade;
drop function if exists public.is_target_match(text[], smallint[], text[], text, smallint, text) cascade;
drop function if exists public.match_document_chunks(extensions.vector, integer, uuid[]) cascade;
drop function if exists public.match_personal_document_chunks(extensions.vector, uuid, integer, uuid[]) cascade;
drop function if exists public.protect_student_academic_fields() cascade;

drop function if exists private.finalize_student_chat_response(uuid, uuid, text, uuid, text, jsonb, boolean) cascade;
drop function if exists private.match_student_institutional_chunks(text, extensions.vector, integer, boolean) cascade;
drop function if exists private.match_student_personal_chunks(text, extensions.vector, integer) cascade;
drop function if exists private.student_can_access_document(uuid) cascade;
drop function if exists private.student_matches_target(text[], smallint[], text[]) cascade;
drop function if exists private.is_active_student() cascade;
drop function if exists private.is_admin() cascade;
drop function if exists private.is_student() cascade;
drop function if exists private.handle_new_app_user() cascade;
drop function if exists private.protect_student_identity_fields() cascade;
drop function if exists private.set_updated_at() cascade;
drop function if exists private.validate_completion_verifier() cascade;
drop function if exists private.validate_student_completion() cascade;

drop type if exists public.academic_event_type cascade;
drop type if exists public.chat_message_role cascade;
drop type if exists public.personal_document_status cascade;
drop type if exists public.document_category cascade;
drop type if exists public.document_status cascade;
drop type if exists public.account_status cascade;

-- 2. Ensure extensions schema for vector and private schema exist.
do $$
begin
  if exists (
    select 1
    from pg_extension e
    join pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'vector' and n.nspname = 'public'
  ) then
    alter extension vector set schema extensions;
  end if;
end;
$$;

create schema if not exists private;

-- 3. Create canonical enums.
create type public.account_status as enum ('pending', 'active', 'suspended');
create type public.document_status as enum ('draft', 'processing', 'published', 'archived');
create type public.document_category as enum (
  'notice', 'circular', 'schedule', 'calendar', 'syllabus', 'form', 'admission',
  'registration', 'scholarship', 'placement', 'fees', 'notes', 'reference_material',
  'question_paper', 'question_bank', 'assignment'
);
create type public.personal_document_status as enum ('processing', 'ready');
create type public.chat_message_role as enum ('user', 'assistant');
create type public.academic_event_type as enum (
  'exam', 'assignment_deadline', 'registration_deadline', 'admission_deadline',
  'scholarship_deadline', 'semester_start', 'semester_end', 'holiday', 'class_event', 'other'
);

-- 4. Create all 14 tables with exact columns, defaults, constraints, and indexes.
create table public.app_users (
  id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.students (
  id uuid primary key references public.app_users(id) on delete cascade,
  roll_number text,
  account_status public.account_status not null default 'pending',
  institutional_name text not null,
  display_name text,
  department text,
  semester smallint,
  section text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint students_semester_check check (semester is null or semester between 1 and 8)
);

create unique index students_roll_number_unique
  on public.students (roll_number)
  where roll_number is not null;
create index students_department_semester_section_idx
  on public.students (department, semester, section);

create table public.admins (
  id uuid primary key references public.app_users(id) on delete cascade,
  name text not null,
  position text not null,
  department text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index admins_department_idx on public.admins (department);

create table public.documents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  category public.document_category not null,
  status public.document_status not null default 'draft',
  tracks_completion boolean not null default false,
  target_departments text[],
  target_semesters smallint[],
  target_sections text[],
  expires_at timestamptz,
  storage_bucket text not null,
  storage_path text not null,
  mime_type text not null,
  file_size bigint not null,
  uploaded_by uuid not null references public.admins(id) on delete restrict,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint documents_file_size_check check (file_size > 0),
  constraint documents_mime_type_check check (mime_type = 'application/pdf'),
  constraint documents_target_semesters_check check (
    target_semesters is null or target_semesters <@ array[1,2,3,4,5,6,7,8]::smallint[]
  )
);

create index documents_uploaded_by_idx on public.documents (uploaded_by);
create index documents_status_idx on public.documents (status);
create index documents_category_idx on public.documents (category);
create index documents_expires_at_idx on public.documents (expires_at);
create index documents_target_departments_gin_idx on public.documents using gin (target_departments);
create index documents_target_semesters_gin_idx on public.documents using gin (target_semesters);
create index documents_target_sections_gin_idx on public.documents using gin (target_sections);

create table public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  chunk_index integer not null,
  content text not null,
  embedding extensions.vector(384) not null,
  search_vector tsvector generated always as (
    to_tsvector('english'::regconfig, content)
  ) stored,
  page_number integer,
  created_at timestamptz not null default now(),
  constraint document_chunks_chunk_index_check check (chunk_index >= 0),
  constraint document_chunks_page_number_check check (page_number is null or page_number > 0),
  constraint document_chunks_document_chunk_unique unique (document_id, chunk_index)
);
create index document_chunks_document_id_idx on public.document_chunks (document_id);
create index document_chunks_search_vector_gin_idx
  on public.document_chunks using gin (search_vector);
create index document_chunks_embedding_hnsw_idx
  on public.document_chunks using hnsw (embedding extensions.vector_cosine_ops);

create table public.personal_documents (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  title text not null,
  description text,
  status public.personal_document_status not null default 'processing',
  storage_bucket text not null,
  storage_path text not null,
  mime_type text not null,
  file_size bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint personal_documents_file_size_check check (file_size > 0),
  constraint personal_documents_mime_type_check check (mime_type = 'application/pdf')
);
create index personal_documents_student_id_idx on public.personal_documents (student_id);

create table public.personal_document_chunks (
  id uuid primary key default gen_random_uuid(),
  personal_document_id uuid not null references public.personal_documents(id) on delete cascade,
  chunk_index integer not null,
  content text not null,
  embedding extensions.vector(384) not null,
  search_vector tsvector generated always as (
    to_tsvector('english'::regconfig, content)
  ) stored,
  page_number integer,
  created_at timestamptz not null default now(),
  constraint personal_document_chunks_chunk_index_check check (chunk_index >= 0),
  constraint personal_document_chunks_page_number_check check (page_number is null or page_number > 0),
  constraint personal_document_chunks_unique unique (personal_document_id, chunk_index)
);
create index personal_document_chunks_document_id_idx
  on public.personal_document_chunks (personal_document_id);
create index personal_document_chunks_search_vector_gin_idx
  on public.personal_document_chunks using gin (search_vector);
create index personal_document_chunks_embedding_hnsw_idx
  on public.personal_document_chunks using hnsw (embedding extensions.vector_cosine_ops);

create table public.chat_conversations (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  title text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index chat_conversations_student_id_idx on public.chat_conversations (student_id);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  role public.chat_message_role not null,
  content text not null,
  created_at timestamptz not null default now()
);
create index chat_messages_conversation_id_idx on public.chat_messages (conversation_id);

create table public.message_sources (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  document_id uuid references public.documents(id) on delete set null,
  personal_document_id uuid references public.personal_documents(id) on delete set null,
  source_title text not null,
  created_at timestamptz not null default now(),
  constraint message_sources_exactly_one_source check (
    (document_id is not null) <> (personal_document_id is not null)
  ),
  constraint message_sources_source_reference_check check (
    (document_id is not null and personal_document_id is null)
    or (document_id is null and personal_document_id is not null)
    or (document_id is null and personal_document_id is null)
  )
);
create index message_sources_message_id_idx on public.message_sources (message_id);
create index message_sources_document_id_idx on public.message_sources (document_id);
create index message_sources_personal_document_id_idx
  on public.message_sources (personal_document_id);

create table public.document_completions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  document_id uuid references public.documents(id) on delete set null,
  document_title text not null,
  completed_at timestamptz not null default now(),
  verified_by uuid references public.app_users(id) on delete set null,
  verified_at timestamptz,
  updated_at timestamptz not null default now()
);
create index document_completions_student_id_idx on public.document_completions (student_id);
create index document_completions_document_id_idx on public.document_completions (document_id);
create index document_completions_verified_by_idx on public.document_completions (verified_by);
create unique index document_completions_student_document_unique
  on public.document_completions (student_id, document_id)
  where document_id is not null;

create table public.academic_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  event_type public.academic_event_type not null,
  starts_at timestamptz not null,
  ends_at timestamptz,
  all_day boolean not null default false,
  source_document_id uuid not null references public.documents(id) on delete cascade,
  target_departments text[],
  target_semesters smallint[],
  target_sections text[],
  created_at timestamptz not null default now(),
  constraint academic_events_time_check check (ends_at is null or ends_at >= starts_at),
  constraint academic_events_target_semesters_check check (
    target_semesters is null or target_semesters <@ array[1,2,3,4,5,6,7,8]::smallint[]
  )
);
create index academic_events_source_document_id_idx on public.academic_events (source_document_id);
create index academic_events_starts_at_idx on public.academic_events (starts_at);
create index academic_events_target_departments_gin_idx
  on public.academic_events using gin (target_departments);
create index academic_events_target_semesters_gin_idx
  on public.academic_events using gin (target_semesters);
create index academic_events_target_sections_gin_idx
  on public.academic_events using gin (target_sections);

create table public.timetables (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  source_document_id uuid not null references public.documents(id) on delete cascade,
  target_departments text[],
  target_semesters smallint[],
  target_sections text[],
  valid_from date not null,
  valid_until date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint timetables_valid_dates_check check (
    valid_until is null or valid_until >= valid_from
  ),
  constraint timetables_target_semesters_check check (
    target_semesters is null or target_semesters <@ array[1,2,3,4,5,6,7,8]::smallint[]
  )
);
create index timetables_source_document_id_idx on public.timetables (source_document_id);
create index timetables_valid_from_idx on public.timetables (valid_from);
create index timetables_target_departments_gin_idx
  on public.timetables using gin (target_departments);
create index timetables_target_semesters_gin_idx
  on public.timetables using gin (target_semesters);
create index timetables_target_sections_gin_idx
  on public.timetables using gin (target_sections);

create table public.timetable_entries (
  id uuid primary key default gen_random_uuid(),
  timetable_id uuid not null references public.timetables(id) on delete cascade,
  day_of_week smallint not null,
  start_time time not null,
  end_time time not null,
  subject text not null,
  room text,
  instructor text,
  created_at timestamptz not null default now(),
  constraint timetable_entries_day_check check (day_of_week between 1 and 7),
  constraint timetable_entries_time_check check (end_time > start_time)
);
create index timetable_entries_timetable_id_idx on public.timetable_entries (timetable_id);

-- 5. Create private helper & trigger functions.
create or replace function private.set_updated_at()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function private.handle_new_app_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.app_users (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created_create_app_user
after insert on auth.users
for each row execute function private.handle_new_app_user();

create or replace function private.is_student()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.students s where s.id = (select auth.uid()));
$$;

create or replace function private.is_active_student()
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
      and s.account_status = 'active'
  );
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.id = (select auth.uid()));
$$;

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
      and s.account_status = 'active'
      and (p_departments is null or (s.department is not null and s.department = any(p_departments)))
      and (p_semesters is null or (s.semester is not null and s.semester = any(p_semesters)))
      and (p_sections is null or (s.section is not null and s.section = any(p_sections)))
  );
$$;

create or replace function private.student_can_access_document(p_document_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.documents d
    where d.id = p_document_id
      and d.status in ('published', 'archived')
      and (select private.student_matches_target(
        d.target_departments, d.target_semesters, d.target_sections
      ))
  );
$$;

create or replace function private.protect_student_identity_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.is_admin()) then
    if new.id is distinct from old.id
       or new.roll_number is distinct from old.roll_number
       or new.account_status is distinct from old.account_status
       or new.institutional_name is distinct from old.institutional_name
       or new.department is distinct from old.department
       or new.semester is distinct from old.semester
       or new.section is distinct from old.section
    then
      raise exception 'Only administrators may modify academic student identity fields';
    end if;
  end if;
  return new;
end;
$$;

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
    if new.verified_at is null then new.verified_at := now(); end if;
  else
    new.verified_at := null;
  end if;
  return new;
end;
$$;

create or replace function private.validate_student_completion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare doc public.documents%rowtype;
begin
  if new.student_id <> (select auth.uid()) and not (select private.is_admin()) then
    raise exception 'Students may only create their own completions';
  end if;

  if new.document_id is null then
    if not (select private.is_admin()) then
      raise exception 'Student-created completions must reference a document';
    end if;
    return new;
  end if;

  select * into doc from public.documents where id = new.document_id;
  if not found then raise exception 'Document not found'; end if;

  if not doc.tracks_completion and not (select private.is_admin()) then
    raise exception 'This document does not track completion';
  end if;

  if not (select private.is_admin()) then
    if doc.status not in ('published', 'archived') then
      raise exception 'Document is not available for completion';
    end if;
    if not (select private.student_matches_target(
      doc.target_departments, doc.target_semesters, doc.target_sections
    )) then
      raise exception 'Student is not in the document target audience';
    end if;
  end if;

  if new.document_title is null or new.document_title = '' then
    new.document_title := doc.title;
  end if;
  return new;
end;
$$;

-- 6. Create triggers on public tables.
create trigger app_users_set_updated_at before update on public.app_users
for each row execute function private.set_updated_at();
create trigger students_set_updated_at before update on public.students
for each row execute function private.set_updated_at();
create trigger admins_set_updated_at before update on public.admins
for each row execute function private.set_updated_at();
create trigger documents_set_updated_at before update on public.documents
for each row execute function private.set_updated_at();
create trigger personal_documents_set_updated_at before update on public.personal_documents
for each row execute function private.set_updated_at();
create trigger chat_conversations_set_updated_at before update on public.chat_conversations
for each row execute function private.set_updated_at();
create trigger document_completions_set_updated_at before update on public.document_completions
for each row execute function private.set_updated_at();
create trigger timetables_set_updated_at before update on public.timetables
for each row execute function private.set_updated_at();

create trigger students_protect_identity_fields
before update on public.students
for each row execute function private.protect_student_identity_fields();

create trigger document_completions_validate_verifier
before insert or update on public.document_completions
for each row execute function private.validate_completion_verifier();

create trigger document_completions_validate_student
before insert or update on public.document_completions
for each row execute function private.validate_student_completion();

-- 7. Create private RAG/chat implementations and public RPC wrappers + publishing RPCs.
create or replace function private.match_student_institutional_chunks(
  query_text text,
  query_embedding extensions.vector(384),
  match_count integer default 8,
  include_archived boolean default false
)
returns table (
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
        or (include_archived and d.status = 'archived'::public.document_status)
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

create or replace function private.match_student_personal_chunks(
  query_text text,
  query_embedding extensions.vector(384),
  match_count integer default 8
)
returns table (
  id uuid,
  personal_document_id uuid,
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
    select pc.id, pc.personal_document_id, pc.chunk_index, pc.content,
           pd.title as source_title, pc.embedding, pc.search_vector
    from public.personal_document_chunks pc
    join public.personal_documents pd on pd.id = pc.personal_document_id
    where (select private.is_active_student())
      and pd.student_id = (select auth.uid())
      and pd.status = 'ready'::public.personal_document_status
      and 1 - (pc.embedding operator(extensions.<=>) query_embedding) >= 0.30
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
  select ec.id, ec.personal_document_id, ec.chunk_index, ec.content, ec.source_title,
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
        or (p_include_archived and document.status = 'archived'::public.document_status)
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
        or (p_include_archived and document.status = 'archived'::public.document_status)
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

create or replace function public.match_student_institutional_chunks(
  query_text text,
  query_embedding extensions.vector(384),
  match_count integer default 8,
  include_archived boolean default false
)
returns table (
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
security invoker
set search_path = ''
as $$
  select *
  from private.match_student_institutional_chunks(
    query_text, query_embedding, match_count, include_archived
  );
$$;

create or replace function public.match_student_personal_chunks(
  query_text text,
  query_embedding extensions.vector(384),
  match_count integer default 8
)
returns table (
  id uuid,
  personal_document_id uuid,
  chunk_index integer,
  content text,
  source_title text,
  similarity double precision,
  rrf_score double precision
)
language sql
stable
security invoker
set search_path = ''
as $$
  select *
  from private.match_student_personal_chunks(
    query_text, query_embedding, match_count
  );
$$;

create or replace function public.finalize_student_chat_response(
  p_conversation_id uuid,
  p_user_message_id uuid,
  p_user_content text,
  p_assistant_message_id uuid,
  p_content text,
  p_sources jsonb,
  p_include_archived boolean default false
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.finalize_student_chat_response(
    p_conversation_id,
    p_user_message_id,
    p_user_content,
    p_assistant_message_id,
    p_content,
    p_sources,
    p_include_archived
  );
$$;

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
security invoker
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
    raise exception 'Target departments must contain 1 to 5 valid department codes';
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
    raise exception 'Target semesters must contain 1 to 8 values between 1 and 8';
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
    and d.uploaded_by = (select auth.uid())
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
  where id = p_document_id
    and uploaded_by = (select auth.uid());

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
    where id = p_document_id
      and uploaded_by = (select auth.uid());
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
security invoker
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
    and d.uploaded_by = (select auth.uid())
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
    and uploaded_by = (select auth.uid())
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

-- 8. Enable Row Level Security and create exact consolidated policies.
alter table public.app_users enable row level security;
alter table public.students enable row level security;
alter table public.admins enable row level security;
alter table public.documents enable row level security;
alter table public.document_chunks enable row level security;
alter table public.personal_documents enable row level security;
alter table public.personal_document_chunks enable row level security;
alter table public.chat_conversations enable row level security;
alter table public.chat_messages enable row level security;
alter table public.message_sources enable row level security;
alter table public.document_completions enable row level security;
alter table public.academic_events enable row level security;
alter table public.timetables enable row level security;
alter table public.timetable_entries enable row level security;

create policy app_users_select_own
on public.app_users for select to authenticated
using ((select auth.uid()) = id);

create policy students_select
on public.students for select to authenticated
using ((select private.is_admin()) or (select auth.uid()) = id);

create policy students_update
on public.students for update to authenticated
using ((select private.is_admin()) or (select auth.uid()) = id)
with check ((select private.is_admin()) or (select auth.uid()) = id);

create policy admins_select
on public.admins for select to authenticated
using ((select private.is_admin()) or (select auth.uid()) = id);

create policy documents_select
on public.documents for select to authenticated
using (
  (select private.is_admin())
  or (
    (select private.is_active_student())
    and status in ('published', 'archived')
    and (select private.student_matches_target(
      target_departments, target_semesters, target_sections
    ))
  )
);
create policy documents_insert_admin
on public.documents for insert to authenticated
with check ((select private.is_admin()) and uploaded_by = (select auth.uid()));
create policy documents_update_admin
on public.documents for update to authenticated
using ((select private.is_admin())) with check ((select private.is_admin()));
create policy documents_delete_admin
on public.documents for delete to authenticated
using ((select private.is_admin()));

create policy "Admins can manage document chunks"
on public.document_chunks for all to authenticated
using (private.is_admin())
with check (private.is_admin());

create policy personal_documents_select_owner
on public.personal_documents for select to authenticated
using ((select auth.uid()) = student_id);
create policy personal_documents_insert_owner
on public.personal_documents for insert to authenticated
with check ((select auth.uid()) = student_id);
create policy personal_documents_update_owner
on public.personal_documents for update to authenticated
using ((select auth.uid()) = student_id) with check ((select auth.uid()) = student_id);
create policy personal_documents_delete_owner
on public.personal_documents for delete to authenticated
using ((select auth.uid()) = student_id);

create policy "personal_document_chunks_select_owner"
on public.personal_document_chunks for select to authenticated
using (
  (select private.is_active_student())
  and exists (
    select 1
    from public.personal_documents pd
    where pd.id = personal_document_chunks.personal_document_id
      and pd.student_id = (select auth.uid())
      and pd.status = 'ready'::public.personal_document_status
  )
);

create policy chat_conversations_select_owner
on public.chat_conversations for select to authenticated
using ((select auth.uid()) = student_id);
create policy chat_conversations_insert_owner
on public.chat_conversations for insert to authenticated
with check ((select auth.uid()) = student_id);
create policy chat_conversations_update_owner
on public.chat_conversations for update to authenticated
using ((select auth.uid()) = student_id) with check ((select auth.uid()) = student_id);
create policy chat_conversations_delete_owner
on public.chat_conversations for delete to authenticated
using ((select auth.uid()) = student_id);

create policy chat_messages_select_owner
on public.chat_messages for select to authenticated
using (
  exists (
    select 1 from public.chat_conversations c
    where c.id = conversation_id and c.student_id = (select auth.uid())
  )
);
create policy chat_messages_insert_owner
on public.chat_messages for insert to authenticated
with check (
  exists (
    select 1 from public.chat_conversations c
    where c.id = conversation_id and c.student_id = (select auth.uid())
  )
);
create policy "chat_messages_delete_owner"
on public.chat_messages for delete to authenticated
using (
  exists (
    select 1
    from public.chat_conversations c
    where c.id = chat_messages.conversation_id
      and c.student_id = (select auth.uid())
  )
);

create policy message_sources_select_owner
on public.message_sources for select to authenticated
using (
  exists (
    select 1
    from public.chat_messages m
    join public.chat_conversations c on c.id = m.conversation_id
    where m.id = message_id and c.student_id = (select auth.uid())
  )
);
create policy message_sources_insert_owner
on public.message_sources for insert to authenticated
with check (
  exists (
    select 1
    from public.chat_messages m
    join public.chat_conversations c on c.id = m.conversation_id
    where m.id = message_id and c.student_id = (select auth.uid())
  )
  and (
    (document_id is not null and personal_document_id is null
      and (select private.student_can_access_document(document_id)))
    or
    (document_id is null and personal_document_id is not null
      and exists (
        select 1 from public.personal_documents pd
        where pd.id = personal_document_id and pd.student_id = (select auth.uid())
      ))
  )
);

create policy document_completions_select
on public.document_completions for select to authenticated
using ((select private.is_admin()) or (select auth.uid()) = student_id);
create policy document_completions_insert
on public.document_completions for insert to authenticated
with check (
  (select private.is_admin())
  or (
    (select auth.uid()) = student_id
    and verified_by is null
  )
);
create policy document_completions_update_admin
on public.document_completions for update to authenticated
using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "document_completions_delete"
on public.document_completions for delete to authenticated
using (
  (select private.is_admin())
  or (
    (select private.is_active_student())
    and (select auth.uid()) = student_id
    and verified_by is null
    and verified_at is null
  )
);

create policy academic_events_select
on public.academic_events for select to authenticated
using (
  (select private.is_admin())
  or (
    (select private.is_active_student())
    and (select private.student_can_access_document(source_document_id))
    and (select private.student_matches_target(
      target_departments, target_semesters, target_sections
    ))
  )
);
create policy academic_events_insert_admin
on public.academic_events for insert to authenticated
with check ((select private.is_admin()));
create policy academic_events_update_admin
on public.academic_events for update to authenticated
using ((select private.is_admin())) with check ((select private.is_admin()));
create policy academic_events_delete_admin
on public.academic_events for delete to authenticated
using ((select private.is_admin()));

create policy timetables_select
on public.timetables for select to authenticated
using (
  (select private.is_admin())
  or (
    (select private.is_active_student())
    and (select private.student_can_access_document(source_document_id))
    and (select private.student_matches_target(
      target_departments, target_semesters, target_sections
    ))
  )
);
create policy timetables_insert_admin
on public.timetables for insert to authenticated
with check ((select private.is_admin()));
create policy timetables_update_admin
on public.timetables for update to authenticated
using ((select private.is_admin())) with check ((select private.is_admin()));
create policy timetables_delete_admin
on public.timetables for delete to authenticated
using ((select private.is_admin()));

create policy timetable_entries_select
on public.timetable_entries for select to authenticated
using (
  (select private.is_admin())
  or exists (
    select 1
    from public.timetables t
    where t.id = timetable_id
      and (select private.student_can_access_document(t.source_document_id))
      and (select private.student_matches_target(
        t.target_departments, t.target_semesters, t.target_sections
      ))
  )
);
create policy timetable_entries_insert_admin
on public.timetable_entries for insert to authenticated
with check ((select private.is_admin()));
create policy timetable_entries_update_admin
on public.timetable_entries for update to authenticated
using ((select private.is_admin())) with check ((select private.is_admin()));
create policy timetable_entries_delete_admin
on public.timetable_entries for delete to authenticated
using ((select private.is_admin()));

-- 9. Exact table and function privileges (revoke anon & public access).
revoke all on all tables in schema public from public, anon, authenticated;
grant all on all tables in schema public to service_role;

grant select on public.app_users to authenticated;
grant select, update on public.students to authenticated;
grant select on public.admins to authenticated;
grant select, insert, update, delete on public.documents to authenticated;
grant select, insert, update, delete on public.document_chunks to authenticated;
grant select, insert, update, delete on public.personal_documents to authenticated;
grant select on public.personal_document_chunks to authenticated;
grant select, insert, update, delete on public.chat_conversations to authenticated;
grant select, insert, delete on public.chat_messages to authenticated;
grant select, insert on public.message_sources to authenticated;
grant select, insert, update, delete on public.document_completions to authenticated;
grant select, insert, update, delete on public.academic_events to authenticated;
grant select, insert, update, delete on public.timetables to authenticated;
grant select, insert, update, delete on public.timetable_entries to authenticated;

revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

revoke all on function private.is_student() from public, anon, authenticated, service_role;
revoke all on function private.is_active_student() from public, anon, authenticated, service_role;
revoke all on function private.is_admin() from public, anon, authenticated, service_role;
revoke all on function private.student_matches_target(text[], smallint[], text[]) from public, anon, authenticated, service_role;
revoke all on function private.student_can_access_document(uuid) from public, anon, authenticated, service_role;

grant execute on function private.is_student() to authenticated;
grant execute on function private.is_active_student() to authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.student_matches_target(text[], smallint[], text[]) to authenticated;
grant execute on function private.student_can_access_document(uuid) to authenticated;

revoke all on function private.handle_new_app_user() from public, anon, authenticated, service_role;
revoke all on function private.set_updated_at() from public, anon, authenticated, service_role;
revoke all on function private.protect_student_identity_fields() from public, anon, authenticated, service_role;
revoke all on function private.validate_completion_verifier() from public, anon, authenticated, service_role;
revoke all on function private.validate_student_completion() from public, anon, authenticated, service_role;

revoke all on function private.match_student_institutional_chunks(text, extensions.vector, integer, boolean) from public, anon;
grant execute on function private.match_student_institutional_chunks(text, extensions.vector, integer, boolean) to authenticated, service_role;

revoke all on function private.match_student_personal_chunks(text, extensions.vector, integer) from public, anon;
grant execute on function private.match_student_personal_chunks(text, extensions.vector, integer) to authenticated, service_role;

revoke all on function private.finalize_student_chat_response(uuid, uuid, text, uuid, text, jsonb, boolean) from public, anon;
grant execute on function private.finalize_student_chat_response(uuid, uuid, text, uuid, text, jsonb, boolean) to authenticated, service_role;

revoke all on function public.match_student_institutional_chunks(text, extensions.vector, integer, boolean) from public, anon;
grant execute on function public.match_student_institutional_chunks(text, extensions.vector, integer, boolean) to authenticated, service_role;

revoke all on function public.match_student_personal_chunks(text, extensions.vector, integer) from public, anon;
grant execute on function public.match_student_personal_chunks(text, extensions.vector, integer) to authenticated, service_role;

revoke all on function public.finalize_student_chat_response(uuid, uuid, text, uuid, text, jsonb, boolean) from public, anon;
grant execute on function public.finalize_student_chat_response(uuid, uuid, text, uuid, text, jsonb, boolean) to authenticated, service_role;

revoke all on function public.publish_institutional_document(uuid, text, text, public.document_category, boolean, text[], smallint[], text[], timestamptz, jsonb, jsonb, boolean) from public, anon;
grant execute on function public.publish_institutional_document(uuid, text, text, public.document_category, boolean, text[], smallint[], text[], timestamptz, jsonb, jsonb, boolean) to authenticated, service_role;

revoke all on function public.update_institutional_document_metadata(uuid, text, text, public.document_category, boolean, text[], smallint[], text[], timestamptz) from public, anon;
grant execute on function public.update_institutional_document_metadata(uuid, text, text, public.document_category, boolean, text[], smallint[], text[], timestamptz) to authenticated, service_role;

-- 10. Storage buckets and storage.objects RLS policies.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('institutional-documents', 'institutional-documents', false, null, array['application/pdf']),
  ('personal-documents', 'personal-documents', false, null, array['application/pdf']),
  ('documents', 'documents', false, null, null),
  ('personal_documents', 'personal_documents', false, null, null)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "Institutional documents: admins upload"
on storage.objects for insert to authenticated
with check (bucket_id = 'institutional-documents' and (select private.is_admin()));

create policy "Institutional documents: authorized read"
on storage.objects for select to authenticated
using (
  bucket_id = 'institutional-documents'
  and (
    (select private.is_admin())
    or exists (
      select 1 from public.documents d
      where d.storage_bucket = 'institutional-documents'
        and d.storage_path = storage.objects.name
        and (select private.student_can_access_document(d.id))
    )
  )
);

create policy "Institutional documents: admins update"
on storage.objects for update to authenticated
using (bucket_id = 'institutional-documents' and (select private.is_admin()))
with check (bucket_id = 'institutional-documents' and (select private.is_admin()));

create policy "Institutional documents: admins delete"
on storage.objects for delete to authenticated
using (bucket_id = 'institutional-documents' and (select private.is_admin()));

create policy "Personal documents: owner upload"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'personal-documents'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy "Personal documents: owner read"
on storage.objects for select to authenticated
using (
  bucket_id = 'personal-documents'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy "Personal documents: owner update"
on storage.objects for update to authenticated
using (
  bucket_id = 'personal-documents'
  and (storage.foldername(name))[1] = (select auth.uid())::text
)
with check (
  bucket_id = 'personal-documents'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);

create policy "Personal documents: owner delete"
on storage.objects for delete to authenticated
using (
  bucket_id = 'personal-documents'
  and (storage.foldername(name))[1] = (select auth.uid())::text
);
