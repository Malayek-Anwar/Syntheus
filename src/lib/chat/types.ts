import type { UIMessage } from 'ai'

export type RetrievalMode = 'institutional' | 'personal' | 'both'

export type ChatSourceCitation = {
  source_type: 'institutional' | 'personal'
  document_id: string | null
  personal_document_id: string | null
  source_title: string
}

export type ChatConversationSummary = {
  id: string
  title: string
  created_at: string
  updated_at: string
}

export type SyntheusChatDataTypes = {
  sources: ChatSourceCitation[]
  conversation: ChatConversationSummary
}

export type SyntheusChatMessage = UIMessage<unknown, SyntheusChatDataTypes>
