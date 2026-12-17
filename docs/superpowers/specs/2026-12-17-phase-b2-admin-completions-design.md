# Phase B2 — Admin Completion Verification UI (Option A)

**Date:** 2026-12-17  
**Status:** Approved by user (Option A dedicated `/admin/completions` route + `/admin` summary link)  
**Database Isolation:** Requires zero SQL migrations (`document_completions` RLS and `validate_completion_verifier()` trigger already support admin verification and unverification cleanly).

## 1. Intent & Why

Students can already mark `tracks_completion = true` circulars finished on `/student/attention` and `/student/notices/[id]`, and `verifyCompletion()` already exists in `src/app/student/attention/actions.ts`, yet administrators currently have no interface to review submitted completions, distinguish self-marked from verified records, or catch unverified claims.

## 2. Goals, Non-Goals & Constraints

* **Goals:**
  * Expose a dedicated `/admin/completions` workspace linked from `AdminSidebarNav` (`Dashboard` & `Completions`).
  * Surface pending verification counts, verified totals, and tracked-document counts on both `/admin/completions` and a summary card linking from `/admin`.
  * Support one-click **Verify ✓** and **Revert** actions (`verifyCompletion` / `unverifyCompletion` in `src/app/student/attention/actions.ts`) with validation, not-found detection, and `revalidatePath`.
  * Render historical completions accurately even when the source document has since been hard-deleted (`document_id === null`, displaying preserved `document_title`).
* **Non-Goals:**
  * Student-side rejection notes or CSV export (can layer cleanly in Phase C without schema redesign).
* **Constraints:**
  * Every server query and mutation enforces `verifyAdminAction()`.
  * Keep deterministic `en-IN` (`Asia/Kolkata`) formatting, `.no-scrollbar` responsive mobile tabs, zero ESLint warnings, strict TypeScript, unit tests, E2E checks against `Syntheus E2E`, and live browser QA.
