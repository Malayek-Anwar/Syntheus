# Phase B1 — Student AI Chat: Multi-Conversation, Retrieval Scope & Grounded Citations

**Date:** 2026-12-17  
**Status:** Approved by user (Option A collapsible sidebar matching `StudentShell` UI + inline verification loop)  
**Database Isolation:** Requires zero SQL migrations; runs strictly against `Syntheus E2E` (`emvrcgavfknkxmfhuhoc`) during automated/browser verification.

## 1. Intent & Why

Backend actions (`createConversation`, `listConversations`, `deleteConversation`, `clearChatHistory`), `retrievalMode` (`institutional | personal | both`) filtering, and atomic `message_sources` persistence already exist in `src/app/student/chat/actions.ts` and `src/app/api/chat/route.ts`, yet `/student/chat` only renders a single unnamed chat thread without source citations or search-scope controls. Completing B1 exposes all three capabilities cleanly to verified students.

## 2. Goals, Non-Goals & Constraints

* **Goals:**
  * Support listing, creating (`+ New Chat` & `?q=` entry), switching (`?c=<id>`), and deleting multiple student-owned conversations inside a collapsible sidebar matching `StudentShell.tsx` styling (`#ffffff` surface, `#dfe7e3` borders, `#e8f3f0` / `#176b61` active pills, mobile slide-over sheet).
  * Expose the retrieval scope selector (`All Sources`, `Official Docs`, `My Vault`) wired to `retrievalMode` in `POST /api/chat`.
  * Persist & display clickable deduplicated source citations under assistant responses (`data-sources` stream part on live responses; `message_sources` hydration from DB on page load/switch), linking institutional docs to `/student/notices/[id]` and personal docs to `/student/my-documents`.
* **Non-Goals:**
  * Token-budget context windowing (deferred to Phase C).
  * Editing/deleting individual messages inside a thread or renaming threads via custom UI (threads get titled from the initial prompt up to 60 chars, matching `api/chat/route.ts`).
* **Constraints:**
  * Never expose chunks or documents to non-active or non-targeted students (`verifyStudentSession` + existing SQL RPCs).
  * Keep all files local and uncommitted; preserve zero ESLint warnings, strict TypeScript (`tsc --noEmit`), unit tests, E2E suite, and live browser QA (`0` console/hydration errors).

## 3. Architecture & Component Boundaries

1. **Shared Types & Helpers (`src/lib/chat/types.ts`, `src/lib/chat/sources.ts`, `src/lib/chat/history.ts`):**
   * `SyntheusChatMessage = UIMessage<unknown, SyntheusChatDataTypes>` with `data-sources: ChatSourceCitation[]` and `data-conversation: ChatConversationMeta`.
   * Pure `deduplicateChatSources()` merges multiple chunk hits pointing to the same document (`source_type` + `document_id ?? personal_document_id`), preserving relevance order.
   * Pure `isNoAnswerResponse()` ensures empty/no-evidence fallback replies do not persist or display misleading citation pills.
2. **Backend Route & Actions (`src/app/api/chat/route.ts`, `src/app/student/chat/actions.ts`):**
   * Accept `{ messages, conversationId, createNewConversation, retrievalMode }`.
   * When `conversationId` is valid & owned, append to it; when omitted/`createNewConversation` is true (e.g., `+ New Chat` or `?q=`), insert a new `chat_conversations` row titled from `lastMessage.slice(0, 60)` rather than reusing the old latest thread.
   * Stream via `createUIMessageStream` + standalone `toUIMessageStream({ stream: result.stream, ... })` (non-deprecated AI SDK v7), writing transient `data-conversation` metadata immediately and non-transient `data-sources` citations right before `finish` after atomic `finalize_student_chat_response` succeeds.
   * Add `getConversationMessages(conversationId)` in `student/chat/actions.ts` (or URL `?c=` server load + `clearChatHistory(conversationId)`) returning messages + deduplicated `message_sources` scoped to active student.
3. **Server Page & UI (`src/app/student/chat/page.tsx`, `src/components/StudentChat.tsx`, `src/components/ChatHistorySidebar.tsx`):**
   * `page.tsx` reads `searchParams` (`q?: string`, `c?: string`): loads `listConversations` + active conversation messages joined with `message_sources`. If `?q=` is passed without `?c=`, renders a fresh thread view ready to launch the initial prompt in a new conversation.
   * `ChatHistorySidebar.tsx`: collapsible left rail (`w-64 border-r border-[#dfe7e3] bg-[#fbfcfb]`) matching `StudentShell` nav pills + mobile drawer overlay, `+ New Chat` button, active thread highlight (`bg-[#e8f3f0] text-[#176b61]`), relative/IST date label (`formatInstitutionalDate`), and delete-thread confirmation/action.
   * `StudentChat.tsx`: toggle button for collapsing/opening conversation sidebar, `Both / Official Docs / My Vault` segmented control, `useChat({ id, transport, messages, onData })`, live + persisted clickable citation badges under assistant turns, and scoped `Clear Messages` / `Clear Thread` action.
