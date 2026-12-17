# Phase B1 — Student Chat Workspace Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Wire multi-conversation history (`createConversation`/`listConversations`/`deleteConversation`), retrieval scope toggling (`institutional | personal | both`), and live + persisted clickable `message_sources` citations into `/student/chat` with a collapsible sidebar matching `StudentShell`.

**Architecture:** Extract shared AI SDK v7 chat types and source deduplication helpers in `src/lib/chat/`, update `POST /api/chat` to emit typed `data-conversation` and `data-sources` chunks around atomic DB persistence, expose `message_sources`-hydrated conversation loaders in `src/app/student/chat/`, and compose a modular collapsible `ChatHistorySidebar` + updated `StudentChat` component.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 5 strict, AI SDK v7 (`ai@^7`, `@ai-sdk/react@^4`), Supabase SSR/PostgreSQL, Vitest 4.

**Spec:** `docs/superpowers/specs/2026-12-17-phase-b1-student-chat-design.md`

## Global Constraints

- Only active verified students (`verifyStudentSession`) may access `/student/chat`, its server actions, or `POST /api/chat`.
- Cross-student and non-targeted document isolation via `student_matches_target` and `personal_documents.student_id = auth.uid()` remains strictly enforced server/DB-side.
- Keep zero ESLint warnings, strict `tsc --noEmit`, `Asia/Kolkata` (`en-IN`) deterministic date formatting, and zero React hydration warnings.
- Run live E2E and browser checks strictly against `Syntheus E2E` (`emvrcgavfknkxmfhuhoc`); clean up all test rows afterward; do NOT commit to GitHub.

## Review Focus

- **Citation deduplication:** Multiple chunk matches from the same PDF must collapse to one unique citation badge per assistant turn (never duplicate pills).
- **No phantom citations on fallback answers:** When retrieval finds 0 chunks or the assistant answers `"I couldn't find that in the official campus documents or your uploaded files."`, `p_sources` and `data-sources` must be empty.
- **New Chat / `?q=` isolation:** Clicking `+ New Chat` or arriving via `"Ask AI"` (`?q=...` without `?c=...`) must start a separate `chat_conversations` thread instead of appending to the previous conversation.
- **Delete active or inactive conversation:** Deleting the active conversation must transition cleanly to the next newest thread (or empty new-chat state) without `404` or stale messages; deleting another student's `conversationId` must fail/be ignored by RLS.
- **Hydration & mobile responsiveness:** Collapsible sidebar must work cleanly on `1280x800` desktop and `390x844` mobile drawer without overlapping composer controls or generating console/hydration errors.

---

### Task 1: Shared Chat Types, Citation Deduplication & DB Hydration Helpers

**Files:**
- Create: `src/lib/chat/types.ts`
- Create: `src/lib/chat/sources.ts`
- Test: `tests/unit/chat-history.test.ts`

**Interfaces:**
- Produces `src/lib/chat/types.ts`: `RetrievalMode`, `ChatSourceCitation`, `ChatConversationSummary`, `SyntheusChatDataTypes`, `SyntheusChatMessage`.
- Produces `src/lib/chat/sources.ts`:
  - `deduplicateChatSources(sources: ChatSourceCitation[]): ChatSourceCitation[]`
  - `mapPersistedMessagesToUi(rows: PersistedMessageWithSources[]): SyntheusChatMessage[]`
  - `isNoAnswerText(text: string): boolean`
  - `getCitationHref(source: ChatSourceCitation): string | null` (`'/student/notices/' + document_id` or `'/student/my-documents'`)

- [ ] **Step 1: Write failing unit tests for source deduplication, UI message mapping, fallback detection, and citation links**

Add unit tests in `tests/unit/chat-history.test.ts` covering `deduplicateChatSources`, `mapPersistedMessagesToUi` (attaching `data-sources` only on assistant rows with deduplicated citations), `isNoAnswerText`, and `getCitationHref`.

- [ ] **Step 2: Run unit test to confirm failure**

Run: `npx vitest run tests/unit/chat-history.test.ts`
Expected: FAIL resolving `@/lib/chat/sources`

- [ ] **Step 3: Implement `src/lib/chat/types.ts` and `src/lib/chat/sources.ts`**

Create clean types compatible with AI SDK v7 `UIMessage<unknown, SyntheusChatDataTypes>` and implement pure helper functions with docstrings.

- [ ] **Step 4: Run unit tests to verify pass**

Run: `npx vitest run tests/unit/chat-history.test.ts`
Expected: PASS

---

### Task 2: Stream Citations, Conversation Creation & Scope Routing in `/api/chat`

**Files:**
- Modify: `src/app/api/chat/route.ts`
- Test: `tests/e2e/syntheus.e2e.ts` (verify `retrievalMode`, `createNewConversation`, `message_sources` disambiguation)

**Interfaces:**
- Consumes `src/lib/chat/types.ts` and `src/lib/chat/sources.ts`
- Accepts POST body: `{ messages?: SyntheusChatMessage[], conversationId?: string, createNewConversation?: boolean, retrievalMode?: RetrievalMode }`
- Streams: transient `data-conversation` (`ChatConversationSummary`), text deltas via non-deprecated `toUIMessageStream({ stream: result.stream, ... })`, and non-transient `data-sources` (`ChatSourceCitation[]`) on grounded answers after `finalize_student_chat_response` commits.

- [ ] **Step 1: Write failing unit/helper assertion or E2E route contract test for conversation creation & `retrievalMode` validation**

Ensure `resolveConversationMode` and `filterSourcesForPersistence(assistantContent, selectedSources)` are tested in `tests/unit/chat-history.test.ts` (so when assistant emits no-answer text, zero sources are persisted/emitted).

- [ ] **Step 2: Run Vitest unit suite to verify failure**

Run: `npx vitest run tests/unit/chat-history.test.ts`
Expected: FAIL on missing helper exports

- [ ] **Step 3: Implement helper + update `src/app/api/chat/route.ts`**

Extract small helper(s) for conversation resolution/creation and grounded response streaming using `createUIMessageStream<SyntheusChatMessage>` and `toUIMessageStream`. Only fall back to creating a new conversation titled `lastMessage.slice(0, 60)` when `!conversationId || createNewConversation === true` (or when supplied `conversationId` doesn't belong to the student).

- [ ] **Step 4: Verify TypeScript + Vitest pass**

Run: `npm run typecheck && npm test`
Expected: PASS

---

### Task 3: Server Actions & Page Data Loading with Persisted `message_sources`

**Files:**
- Modify: `src/app/student/chat/actions.ts`
- Modify: `src/app/student/chat/page.tsx`

**Interfaces:**
- Consumes `ChatConversationSummary`, `SyntheusChatMessage`, `mapPersistedMessagesToUi`
- Updates `listConversations(): Promise<ChatConversationSummary[]>`, adds `loadConversationMessages(conversationId: string): Promise<SyntheusChatMessage[]>`, keeps `createConversation`, `deleteConversation`, `clearChatHistory` student-scoped.
- `page.tsx` accepts Next.js 16 `searchParams: Promise<{ q?: string; c?: string }>`, resolves active conversation (if `?q=` without `?c=`, starts an empty draft thread rather than appending to old conversation!), queries `chat_messages` with `message_sources(document_id, personal_document_id, source_title)`, and passes `conversations`, `initialConversationId`, `initialMessages`, `initialQuery`, and `suggestions` to `StudentChat`.

- [ ] **Step 1: Add `loadConversationMessages` & source-joined query helper in `src/app/student/chat/actions.ts`**
- [ ] **Step 2: Update `src/app/student/chat/page.tsx` to load conversations, `?c=`/`?q=` state, and `message_sources`**
- [ ] **Step 3: Run `npm run typecheck` to verify server types compile**

---

### Task 4: Collapsible Conversation Sidebar, Retrieval Scope Switcher & Citation Badges UI

**Files:**
- Create: `src/components/ChatHistorySidebar.tsx`
- Modify: `src/components/StudentChat.tsx`
- Modify: `tests/e2e/syntheus.e2e.ts` (cover `/student/chat?c=...` SSR & `retrievalMode` API persistence checks)

**Interfaces:**
- `ChatHistorySidebar` props: `{ conversations: ChatConversationSummary[], activeConversationId: string | null, isOpen: boolean, isBusy: boolean, onSelectConversation: (id: string) => void, onNewChat: () => void, onDeleteConversation: (id: string) => Promise<void>, onCloseMobile: () => void }`
- Visually mirrors `StudentShell.tsx` + `StudentSidebarNav.tsx` (`bg-[#fbfcfb]` / `bg-white`, `border-[#dfe7e3]`, active pill `bg-[#e8f3f0] text-[#176b61] font-semibold`, hover `hover:bg-[#f1f5f3]`, IST dates via `formatInstitutionalDate`).

- [ ] **Step 1: Build `src/components/ChatHistorySidebar.tsx` with accessible desktop collapse + mobile slide-over drawer**
- [ ] **Step 2: Update `src/components/StudentChat.tsx` with sidebar state, conversation switching via `loadConversationMessages` + `window.history.replaceState` / router, `Both / Official Docs / My Vault` scope segmented selector, `onData` transient conversation sync, and clickable source citation pills below assistant messages**
- [ ] **Step 3: Expand `tests/e2e/syntheus.e2e.ts` with multi-conversation & `message_sources` verification**
- [ ] **Step 4: Run full validation gate (`npm run check` + `npm run test:e2e`) and live browser desktop + mobile QA against seeded `Syntheus E2E`**
