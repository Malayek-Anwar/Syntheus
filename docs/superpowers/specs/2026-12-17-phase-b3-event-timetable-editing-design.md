# Phase B3 Design Spec — Transactional Post-Publish Event & Timetable Editing

**Date:** 2026-12-17  
**Scope:** Transactional PostgreSQL RPC + schema constraints + Zod validation + unified admin Save action + tabbed `EditAdminDocumentModal` (`Metadata` | `Events` | `Timetable`).

---

## 1. Inspected Schema & Existing RPC Findings

Verified against live `Syntheus E2E` (`emvrcgavfknkxmfhuhoc`) and `Institution Database` (`itokhmwixconkhvyzduh`):

- **Foreign keys & cascades:**
  - `academic_events.source_document_id` -> `documents(id) ON DELETE CASCADE`
  - `timetables.source_document_id` -> `documents(id) ON DELETE CASCADE` (previously had a non-unique index and no uniqueness constraint; both DBs currently have 0 documents with > 1 timetable)
  - `timetable_entries.timetable_id` -> `timetables(id) ON DELETE CASCADE`
  - `document_completions.document_id` -> `documents(id) ON DELETE SET NULL`
  - `documents.uploaded_by` -> `admins(id) ON DELETE RESTRICT`
- **Table constraints & triggers:**
  - `academic_events`: `academic_events_time_check` (`ends_at IS NULL OR ends_at >= starts_at`), `academic_events_target_semesters_check`
  - `timetables`: `timetables_valid_dates_check` (`valid_until IS NULL OR valid_until >= valid_from`), `timetables_target_semesters_check`, `BEFORE UPDATE` `set_updated_at()` trigger
  - `timetable_entries`: `timetable_entries_day_check` (`day_of_week BETWEEN 1 AND 7`), `timetable_entries_time_check` (`end_time > start_time`)
  - `documents`: `BEFORE UPDATE` `set_updated_at()` trigger
- **Existing `public.update_institutional_document_metadata(...)`:**
  - `SECURITY INVOKER`, `SET search_path = ''`, grants `EXECUTE` only to `authenticated`, checks `(select auth.uid()) is not null and (select private.is_admin())`.
  - Locks `documents` row `FOR UPDATE` where `status in ('draft', 'published', 'archived')` (note: any admin can edit since `202612170001`).
  - Updates document metadata/targeting and propagates targeting arrays to existing `academic_events` and `timetables`, but cannot create, update, or delete events, timetable headers, or timetable slots.

---

## 2. Bundle Payload Contract & Deletion Semantics

To keep existing metadata-only callers backward-compatible, `update_institutional_document_metadata` stays unchanged while a new transactional RPC `public.update_institutional_document_bundle` owns full post-publish editing.

### Desired-State Reconciliation (ID-Preserving Snapshot)

All child collections (`p_events` and `p_timetable`) communicate **the complete desired post-edit state** for `p_document_id`, using `id` to preserve UUIDs of edited rows and strictly enforce document ownership:

1. **Events (`p_events jsonb`, required JSON array, 0..200 items):**
   - Passing `null` or non-array is rejected (prevents accidental clears from uninitialized callers).
   - Passing `[]` explicitly deletes **all** `academic_events` for `p_document_id`.
   - Each element object:
     ```json
     {
       "id": "uuid | null (optional)",
       "title": "string (1..200 trimmed)",
       "description": "string (<=2000) | null (optional)",
       "event_type": "academic_event_type enum value",
       "starts_at": "ISO-8601 timestamptz with Z or ±HH:MM",
       "ends_at": "ISO-8601 timestamptz (>= starts_at) | null (optional)",
       "all_day": "boolean (default false)"
     }
     ```
   - **Update:** non-null `id` must exist in `public.academic_events` with `source_document_id = p_document_id`. Duplicate `id`s inside `p_events` are rejected. Updates fields + syncs document targeting (`target_departments`, `target_semesters`, `target_sections`) in-place, preserving `id` and `created_at`.
   - **Insert:** `id` omitted or `null` inserts a new row linked to `p_document_id` and synced with document targeting.
   - **Delete:** any existing `academic_events` row with `source_document_id = p_document_id` whose `id` is **omitted** from `p_events` is deleted.

2. **Timetable Header (`p_timetable jsonb`, nullable object):**
   - Passing `null` explicitly deletes any existing `public.timetables` row with `source_document_id = p_document_id` (and cascades to `public.timetable_entries`).
   - Non-null object:
     ```json
     {
       "id": "uuid | null (optional)",
       "name": "string (1..200 trimmed)",
       "valid_from": "YYYY-MM-DD",
       "valid_until": "YYYY-MM-DD (>= valid_from) | null (optional)",
       "entries": [ ... 1..500 slots ... ]
     }
     ```
   - If `id` is non-null: it must match an existing row in `public.timetables` with `source_document_id = p_document_id`. Header fields and targeting arrays are updated in-place (`created_at` and `timetables.id` preserved).
   - If `id` is `null` or omitted: any prior timetable for `p_document_id` is deleted (cascading old slots) and a fresh `timetables` row is inserted with synced targeting; in this creation/replacement path, every slot in `entries` must have `id = null` (or omitted) so stale/foreign slot IDs are rejected.

3. **Timetable Slots (`p_timetable.entries`, 1..500 items when `p_timetable` is non-null):**
   - Each slot object:
     ```json
     {
       "id": "uuid | null (optional)",
       "day_of_week": "integer 1..7",
       "start_time": "HH:MM or HH:MM:SS",
       "end_time": "HH:MM or HH:MM:SS (> start_time)",
       "subject": "string (1..200 trimmed)",
       "room": "string (<=100) | null (optional)",
       "instructor": "string (<=200) | null (optional)"
     }
     ```
   - **Update:** non-null `id` must exist in `public.timetable_entries` with `timetable_id = v_timetable_id`. Duplicate `id`s inside `entries` are rejected. Updates row in-place.
   - **Insert:** `id` omitted or `null` inserts a new slot for `v_timetable_id`.
   - **Delete:** any existing slot for `v_timetable_id` whose `id` is **omitted** from `entries` is deleted.

---

## 3. Migration & Security Architecture

New migration: `supabase/migrations/202612170002_transactional_document_bundle_edit.sql`

- **Schema constraints added (non-destructive, pre-verified against `Institution Database` data):**
  1. Replace non-unique `timetables_source_document_id_idx` with `timetables_source_document_id_key` (`UNIQUE (source_document_id)` on `public.timetables`), enforcing at most 1 timetable per institutional document at DB level.
  2. Add non-blank length checks:
     - `academic_events_title_not_blank`: `nullif(btrim(title), '') is not null and char_length(btrim(title)) <= 200`
     - `timetables_name_not_blank`: `nullif(btrim(name), '') is not null and char_length(btrim(name)) <= 200`
     - `timetable_entries_subject_not_blank`: `nullif(btrim(subject), '') is not null and char_length(btrim(subject)) <= 200`
- **Authorization & safety in `public.update_institutional_document_bundle(...)`:**
  - `SECURITY INVOKER`, `SET search_path = ''`, `REVOKE ALL FROM public, anon`, `GRANT EXECUTE TO authenticated`.
  - Requires `(select auth.uid()) is not null and (select private.is_admin())`.
  - Locks `public.documents` row `FOR UPDATE` requiring `status in ('draft', 'published', 'archived')` (processing docs rejected).
  - Validates ALL payload parameters, bounds, formats, chronological ordering (`ends_at >= starts_at`, `valid_until >= valid_from`, `end_time > start_time`), duplicate IDs, and cross-document ownership **before / atomically with** writes so any failure rolls back the entire transaction cleanly.

---

## 4. App Layer & Tabbed Edit Modal

- **Validation (`src/lib/documents/validate-institutional-metadata.ts` & `src/lib/documents/institutional-types.ts`):**
  - Export `BundleEventInput`, `BundleTimetableEntryInput`, `BundleTimetableInput`, `DocumentBundleData`, `UpdateDocumentBundlePayload`.
  - Export `parseUpdateDocumentBundlePayload` validating document metadata/targeting + optional `id`s on events, timetable, and slots, normalizing timestamps in `Asia/Kolkata` (`+05:30`) and deduplicating uppercase sections.
- **Server Actions (`src/app/admin/actions.ts`):**
  - `getAdminDocumentBundle(documentId: string)`: gated by `verifyAdminAction()`, fetches existing `academic_events` + `timetables` (with `timetable_entries`) scoped to `source_document_id = documentId`.
  - `updateDocumentBundle(payload: UpdateDocumentBundlePayload)`: gated by `verifyAdminAction()`, validates via `parseUpdateDocumentBundlePayload`, calls `update_institutional_document_bundle` RPC, and calls `revalidatePath` on `/admin`, `/admin/completions`, `/student`, `/student/calendar`, `/student/notices`, `/student/notices/${id}`, `/student/archive`, `/student/attention`, and `/student/study`.
- **UI (`src/components/EditAdminDocumentModal.tsx`):**
  - Loads existing events + timetable once on modal open via `getAdminDocumentBundle(document.id)`. Disables Save while loading or if bundle fetch fails (with a Retry action) so un-fetched data can never be overwritten.
  - Controlled React state across 3 tabs (`Metadata` | `Events (N)` | `Timetable`):
    - **Metadata:** existing title, category, description, completion tracking, expiration date, departments, semesters, sections.
    - **Events:** add/edit/delete events with `Asia/Kolkata` date + time splitting (`all_day` toggle switches between date-only and date+time inputs), event type select, optional description.
    - **Timetable:** create/edit/remove weekly timetable header (`name`, `valid_from`, `valid_until`) + add/edit/delete weekday slots (`day_of_week`, `start_time`, `end_time`, `subject`, `room`, `instructor`) with pre-save Undo if timetable removed.
  - Single `"Save All Changes"` submit validates all 3 tabs (auto-switching to a tab with validation errors) and saves atomically through `updateDocumentBundle`.
