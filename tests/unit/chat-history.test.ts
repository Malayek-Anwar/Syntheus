import { describe, expect, it } from 'vitest'
import {
  buildOrderedConversationMessages,
  type ChatHistoryRow,
} from '@/lib/chat/history'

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
