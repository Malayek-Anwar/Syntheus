import type { ChatSourceCitation, SyntheusChatMessage } from '@/lib/chat/types'

export const NO_ANSWER_RESPONSE =
  "I couldn't find that in the official campus documents or your uploaded files."

export type PersistedSourceRow = {
  document_id: string | null
  personal_document_id: string | null
  source_title: string
}

export type PersistedMessageRow = {
  id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  message_sources?: PersistedSourceRow[] | null
}

function getSourceIdentityKey(source: ChatSourceCitation): string {
  if (source.document_id) return `inst:${source.document_id}`
  if (source.personal_document_id) return `pers:${source.personal_document_id}`
  return `deleted:${source.source_type}:${source.source_title}`
}

/**
 * Collapses multiple retrieved chunk entries pointing to the same underlying
 * institutional notice or personal document while preserving relevance order.
 */
export function deduplicateChatSources<T extends ChatSourceCitation>(
  sources: T[],
): T[] {
  const seen = new Set<string>()
  const unique: T[] = []

  for (const source of sources) {
    const key = getSourceIdentityKey(source)
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(source)
  }

  return unique
}

/**
 * Maps a persisted or streamed citation into a student portal route, or null
 * when the underlying document has since been hard-deleted.
 */
export function getCitationHref(source: ChatSourceCitation): string | null {
  if (source.document_id) {
    return `/student/notices/${source.document_id}`
  }
  if (source.personal_document_id) {
    return '/student/my-documents'
  }
  return null
}

/**
 * Returns true when the assistant reply matches the canonical grounded
 * no-answer fallback statement.
 */
export function isNoAnswerText(text: string): boolean {
  return text.trim().toLowerCase() === NO_ANSWER_RESPONSE.toLowerCase()
}

/**
 * Returns deduplicated citations only when the assistant produced a grounded
 * answer (suppressing phantom citations on fallback no-answer turns).
 */
export function formatConversationTitle(prompt: string): string {
  const normalized = prompt.replace(/\s+/g, ' ').trim()
  return normalized ? normalized.slice(0, 60).trim() : 'New Chat'
}

export function filterGroundedSources<T extends ChatSourceCitation>(
  assistantContent: string,
  sources: T[],
): T[] {
  if (!assistantContent.trim() || isNoAnswerText(assistantContent)) {
    return []
  }

  return deduplicateChatSources(sources)
}

/**
 * Keeps selected chunk references for atomic DB citation persistence when the
 * assistant produced a grounded response, or clears them for fallback turns.
 */
export function selectChunksForPersistence<T>(
  assistantContent: string,
  chunks: T[],
): T[] {
  if (!assistantContent.trim() || isNoAnswerText(assistantContent)) {
    return []
  }
  return chunks
}

/**
 * Maps database chat_messages + joined message_sources rows into typed AI SDK
 * UI messages for initial render and thread switching.
 */
export function mapPersistedMessagesToUi(
  rows: PersistedMessageRow[],
): SyntheusChatMessage[] {
  return rows.map((row) => {
    const parts: SyntheusChatMessage['parts'] = [
      { type: 'text', text: row.content },
    ]

    if (row.role === 'assistant' && !isNoAnswerText(row.content)) {
      const citations = deduplicateChatSources(
        (row.message_sources ?? []).map((src) => ({
          source_type: src.personal_document_id ? 'personal' : 'institutional',
          document_id: src.document_id ?? null,
          personal_document_id: src.personal_document_id ?? null,
          source_title: src.source_title,
        })),
      )

      if (citations.length > 0) {
        parts.push({ type: 'data-sources', data: citations })
      }
    }

    return {
      id: row.id,
      role: row.role,
      parts,
    }
  })
}
