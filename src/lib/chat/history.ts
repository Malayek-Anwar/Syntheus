export type ChatHistoryRow = {
  id: string
  role: 'user' | 'assistant'
  content: string
}

/**
 * Orders descending DB history oldest-first before appending the active user turn.
 */
export function buildOrderedConversationMessages(
  descendingHistory: ChatHistoryRow[],
  currentTurn: ChatHistoryRow,
): ChatHistoryRow[] {
  return [...descendingHistory].reverse().concat(currentTurn)
}
