import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { mapPersistedMessagesToUi, type PersistedMessageRow } from '@/lib/chat/sources'
import type { ChatConversationSummary, SyntheusChatMessage } from '@/lib/chat/types'

export async function fetchStudentConversations(
  supabase: SupabaseClient,
  studentId: string,
): Promise<ChatConversationSummary[]> {
  const { data, error } = await supabase
    .from('chat_conversations')
    .select('id, title, created_at, updated_at')
    .eq('student_id', studentId)
    .order('updated_at', { ascending: false })

  if (error) {
    console.error('Error listing conversations:', error)
    return []
  }

  return (data ?? []) as ChatConversationSummary[]
}

export async function fetchConversationMessages(
  supabase: SupabaseClient,
  studentId: string,
  conversationId: string,
): Promise<SyntheusChatMessage[] | null> {
  const { data: ownedConv, error: convError } = await supabase
    .from('chat_conversations')
    .select('id')
    .eq('id', conversationId)
    .eq('student_id', studentId)
    .maybeSingle()

  if (convError) {
    console.error('Error checking conversation ownership:', convError)
    throw new Error('Failed to load conversation')
  }

  if (!ownedConv) {
    return null
  }

  const { data, error } = await supabase
    .from('chat_messages')
    .select('id, role, content, message_sources(document_id, personal_document_id, source_title)')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })

  if (error) {
    console.error('Error fetching conversation messages:', error)
    throw new Error('Failed to load conversation messages')
  }

  return mapPersistedMessagesToUi((data ?? []) as unknown as PersistedMessageRow[])
}
