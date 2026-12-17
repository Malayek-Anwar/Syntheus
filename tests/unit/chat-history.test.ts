import { describe, expect, it } from 'vitest'
import {
  buildOrderedConversationMessages,
  type ChatHistoryRow,
} from '@/lib/chat/history'
import {
  deduplicateChatSources,
  filterGroundedSources,
  formatConversationTitle,
  getCitationHref,
  isNoAnswerText,
  mapPersistedMessagesToUi,
  selectChunksForPersistence,
} from '@/lib/chat/sources'
import type { ChatSourceCitation } from '@/lib/chat/types'

describe('buildOrderedConversationMessages', () => {
  it('reverses descending DB history into chronological order before appending the active turn', () => {
    const descendingHistory: ChatHistoryRow[] = [
      { id: 'm4', role: 'assistant', content: 'Answer 2' },
      { id: 'm3', role: 'user', content: 'Question 2' },
      { id: 'm2', role: 'assistant', content: 'Answer 1' },
      { id: 'm1', role: 'user', content: 'Question 1' },
    ]
    const currentTurn: ChatHistoryRow = {
      id: 'm5',
      role: 'user',
      content: 'Question 3',
    }

    const ordered = buildOrderedConversationMessages(descendingHistory, currentTurn)

    expect(ordered.map((m) => m.id)).toEqual(['m1', 'm2', 'm3', 'm4', 'm5'])
    // Must not mutate the original array from the Supabase query.
    expect(descendingHistory.map((m) => m.id)).toEqual(['m4', 'm3', 'm2', 'm1'])
  })

  it('handles empty conversation history cleanly', () => {
    const currentTurn: ChatHistoryRow = {
      id: 'm1',
      role: 'user',
      content: 'First question',
    }

    expect(buildOrderedConversationMessages([], currentTurn)).toEqual([currentTurn])
  })
})

describe('chat source citations and persisted message hydration', () => {
  it('deduplicates multiple chunk references pointing to the same institutional or personal document', () => {
    const raw: ChatSourceCitation[] = [
      {
        source_type: 'institutional',
        document_id: 'doc-1',
        personal_document_id: null,
        source_title: 'Exam Circular',
      },
      {
        source_type: 'institutional',
        document_id: 'doc-1',
        personal_document_id: null,
        source_title: 'Exam Circular',
      },
      {
        source_type: 'personal',
        document_id: null,
        personal_document_id: 'pdoc-1',
        source_title: 'OS Revision Sheet',
      },
      {
        source_type: 'personal',
        document_id: null,
        personal_document_id: 'pdoc-1',
        source_title: 'OS Revision Sheet',
      },
      {
        source_type: 'institutional',
        document_id: null,
        personal_document_id: null,
        source_title: 'Deleted Historical Circular',
      },
    ]

    const deduped = deduplicateChatSources(raw)
    expect(deduped).toHaveLength(3)
    expect(deduped.map((s) => s.source_title)).toEqual([
      'Exam Circular',
      'OS Revision Sheet',
      'Deleted Historical Circular',
    ])
  })

  it('resolves clickable student portal routes for active citations and null for deleted documents', () => {
    expect(
      getCitationHref({
        source_type: 'institutional',
        document_id: 'doc-123',
        personal_document_id: null,
        source_title: 'Fee Notice',
      }),
    ).toBe('/student/notices/doc-123')

    expect(
      getCitationHref({
        source_type: 'personal',
        document_id: null,
        personal_document_id: 'pdoc-456',
        source_title: 'Private Notes',
      }),
    ).toBe('/student/my-documents')

    expect(
      getCitationHref({
        source_type: 'institutional',
        document_id: null,
        personal_document_id: null,
        source_title: 'Removed Notice',
      }),
    ).toBeNull()
  })

  it('suppresses citations when the model returns the fallback no-answer response', () => {
    const candidate: ChatSourceCitation[] = [
      {
        source_type: 'institutional',
        document_id: 'doc-1',
        personal_document_id: null,
        source_title: 'Weak Match Notice',
      },
    ]

    expect(
      isNoAnswerText("I couldn't find that in the official campus documents or your uploaded files."),
    ).toBe(true)
    expect(
      filterGroundedSources(
        "  I couldn't find that in the official campus documents or your uploaded files. ",
        candidate,
      ),
    ).toEqual([])
    expect(
      filterGroundedSources('Your exam begins on 15 Nov according to Weak Match Notice.', candidate),
    ).toEqual(candidate)
  })

  it('hydrates DB messages with deduplicated data-sources parts on grounded assistant turns', () => {
    const messages = mapPersistedMessagesToUi([
      {
        id: 'm1',
        role: 'user',
        content: 'When is DBMS exam?',
        message_sources: [],
      },
      {
        id: 'm2',
        role: 'assistant',
        content: 'It is scheduled for 22 Feb.',
        message_sources: [
          {
            document_id: 'doc-exam',
            personal_document_id: null,
            source_title: 'Mid-Sem Schedule',
          },
          {
            document_id: 'doc-exam',
            personal_document_id: null,
            source_title: 'Mid-Sem Schedule',
          },
          {
            document_id: null,
            personal_document_id: 'pdoc-notes',
            source_title: 'Syllabus Notes',
          },
        ],
      },
      {
        id: 'm3',
        role: 'assistant',
        content: "I couldn't find that in the official campus documents or your uploaded files.",
        message_sources: [],
      },
    ])

    expect(messages).toHaveLength(3)
    expect(messages[0].parts).toEqual([{ type: 'text', text: 'When is DBMS exam?' }])
    expect(messages[1].parts).toEqual([
      { type: 'text', text: 'It is scheduled for 22 Feb.' },
      {
        type: 'data-sources',
        data: [
          {
            source_type: 'institutional',
            document_id: 'doc-exam',
            personal_document_id: null,
            source_title: 'Mid-Sem Schedule',
          },
          {
            source_type: 'personal',
            document_id: null,
            personal_document_id: 'pdoc-notes',
            source_title: 'Syllabus Notes',
          },
        ],
      },
    ])
    expect(messages[2].parts).toEqual([
      {
        type: 'text',
        text: "I couldn't find that in the official campus documents or your uploaded files.",
      },
    ])
  })

  it('normalizes whitespace and length when deriving conversation titles', () => {
    expect(formatConversationTitle('   \n  When  is   OS   exam?  ')).toBe('When is OS exam?')
    expect(formatConversationTitle('   ')).toBe('New Chat')
    expect(formatConversationTitle('A'.repeat(90))).toHaveLength(60)
  })

  it('keeps chunk IDs for persistence when grounded and clears them for fallback no-answer turns', () => {
    const chunks = [{ id: 'c1' }, { id: 'c2' }]
    expect(selectChunksForPersistence('Grounded answer', chunks)).toEqual(chunks)
    expect(
      selectChunksForPersistence(
        "I couldn't find that in the official campus documents or your uploaded files.",
        chunks,
      ),
    ).toEqual([])
    expect(selectChunksForPersistence('   ', chunks)).toEqual([])
  })
})
