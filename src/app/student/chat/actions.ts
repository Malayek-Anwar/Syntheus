'use server'

import { revalidatePath } from 'next/cache'
import { fetchConversationMessages, fetchStudentConversations } from '@/lib/chat/queries'
import type { ChatConversationSummary, SyntheusChatMessage } from '@/lib/chat/types'
import { verifyStudentSession } from '@/utils/auth'

async function requireStudentAuth() {
  const auth = await verifyStudentSession()
  if (!auth.authorized || !auth.student) {
    throw new Error('Unauthorized')
  }
  return { student: auth.student, supabase: auth.supabase }
}

export async function createConversation(
  title: string = 'New Conversation',
): Promise<ChatConversationSummary> {
  const { student, supabase } = await requireStudentAuth()
  const nowIso = new Date().toISOString()

  const { data, error } = await supabase
    .from('chat_conversations')
    .insert({
      student_id: student.id,
      title: title.trim().slice(0, 60) || 'New Conversation',
      updated_at: nowIso,
    })
    .select('id, title, created_at, updated_at')
    .single()

  if (error || !data) {
    console.error('Error creating conversation:', error)
    throw new Error('Failed to create conversation')
  }

  revalidatePath('/student/chat')
  return data as ChatConversationSummary
}

export async function listConversations(): Promise<ChatConversationSummary[]> {
  const auth = await verifyStudentSession()
  if (!auth.authorized || !auth.student) {
    return []
  }

  return fetchStudentConversations(auth.supabase, auth.student.id)
}

export async function loadConversationMessages(
  conversationId: string,
): Promise<SyntheusChatMessage[]> {
  const { student, supabase } = await requireStudentAuth()
  const trimmedId = conversationId.trim()
  if (!trimmedId) {
    throw new Error('Conversation ID is required')
  }

  const messages = await fetchConversationMessages(supabase, student.id, trimmedId)
  if (!messages) {
    throw new Error('Conversation not found')
  }

  return messages
}

export async function deleteConversation(conversationId: string): Promise<void> {
  const { student, supabase } = await requireStudentAuth()
  const trimmedId = conversationId.trim()
  if (!trimmedId) {
    throw new Error('Conversation ID is required')
  }

  const { error } = await supabase
    .from('chat_conversations')
    .delete()
    .eq('id', trimmedId)
    .eq('student_id', student.id)

  if (error) {
    console.error('Error deleting conversation:', error)
    throw new Error('Failed to delete conversation')
  }

  revalidatePath('/student/chat')
}

export async function clearChatHistory(conversationId?: string): Promise<void> {
  const { student, supabase } = await requireStudentAuth()

  if (conversationId) {
    const trimmedId = conversationId.trim()
    const { data: ownedConv, error: checkError } = await supabase
      .from('chat_conversations')
      .select('id')
      .eq('id', trimmedId)
      .eq('student_id', student.id)
      .maybeSingle()

    if (checkError || !ownedConv) {
      throw new Error('Conversation not found')
    }

    const { error } = await supabase
      .from('chat_messages')
      .delete()
      .eq('conversation_id', trimmedId)
    if (error) {
      console.error('Error clearing conversation messages:', error)
      throw new Error('Failed to clear chat history')
    }
  } else {
    // Delete all conversations for this student (cascades to messages and sources)
    const { error } = await supabase
      .from('chat_conversations')
      .delete()
      .eq('student_id', student.id)
    if (error) {
      console.error('Error clearing chat history:', error)
      throw new Error('Failed to clear chat history')
    }
  }

  revalidatePath('/student/chat')
}
