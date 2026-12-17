# Phase B2 — Admin Completion Verification UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a dedicated `/admin/completions` verification console and `/admin` dashboard link backed by hardened `verifyCompletion` / `unverifyCompletion` server actions.

**Architecture:** Extract pure completion mapping/filtering logic into `src/lib/completions/admin-view.ts` under TDD, harden `document_completions` mutations in `src/app/student/attention/actions.ts`, build `AdminCompletionDirectory` matching `AdminStudentDirectory`, add `/admin/completions/page.tsx` + `AdminSidebarNav` link, and update `/admin/page.tsx` metrics.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 5 strict, Supabase SSR/PostgreSQL, Vitest 4.

**Spec:** `docs/superpowers/specs/2026-12-17-phase-b2-admin-completions-design.md`

## Global Constraints

- Admin verification routes and actions require `verifyAdminAction()`.
- Date displays must use `formatInstitutionalDate` (`en-IN`, `Asia/Kolkata`) to avoid hydration drift.
- Horizontal filter strips must include `no-scrollbar`.
- Keep changes local/uncommitted and verify E2E strictly against `Syntheus E2E`.

---

### Task 1: Completion Mapping & Filter Helpers (TDD)

**Files:**
- Create: `src/lib/completions/admin-view.ts`
- Test: `tests/unit/completions-admin-view.test.ts`

- [ ] **Step 1:** Write failing unit tests for `mapAdminCompletionRows` and `filterAdminCompletions` (tab counts, search by roll/name/dept/title, null `document_id` preservation).
- [ ] **Step 2:** Verify Vitest failure (RED).
- [ ] **Step 3:** Implement `src/lib/completions/admin-view.ts` (GREEN) and verify Vitest passes.

### Task 2: Harden Verification Server Actions & Security Invariants

**Files:**
- Modify: `src/app/student/attention/actions.ts`
- Modify: `tests/unit/security-boundaries.test.ts`

- [ ] **Step 1:** Add `/admin/completions/page.tsx` to `adminFiles` in `tests/unit/security-boundaries.test.ts`.
- [ ] **Step 2:** Consolidate `verifyCompletion` and add `unverifyCompletion` via shared helper in `src/app/student/attention/actions.ts` (`verifyAdminAction`, empty ID guard, `.select('id').maybeSingle()`, `revalidatePath`).

### Task 3: Admin Completions Route, Navigation, Directory UI & Dashboard Link

**Files:**
- Modify: `src/components/AdminSidebarNav.tsx`
- Create: `src/components/AdminCompletionDirectory.tsx`
- Create: `src/app/admin/completions/page.tsx`
- Modify: `src/app/admin/page.tsx`
- Modify: `tests/e2e/syntheus.e2e.ts`

- [ ] **Step 1:** Add `Completions` nav item to `AdminSidebarNav.tsx`.
- [ ] **Step 2:** Create `AdminCompletionDirectory.tsx` with Pending / Verified / All tabs (`no-scrollbar`), search, Verify/Revert actions, error banner, and source-deleted indicator.
- [ ] **Step 3:** Create `src/app/admin/completions/page.tsx` and surface completion verification summary card/link on `src/app/admin/page.tsx`.
- [ ] **Step 4:** Expand `tests/e2e/syntheus.e2e.ts` to verify `/admin/completions` SSR access boundaries (student blocked, admin 200 with student completion claim rendered) and `verify_by`/`verified_at` DB revert semantics.
- [ ] **Step 5:** Run `npm run check`, `npm run test:e2e`, and live browser desktop + mobile QA on `/admin` and `/admin/completions`.
