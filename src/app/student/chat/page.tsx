import { redirect } from 'next/navigation'
import { StudentChat } from '@/components/StudentChat'
import { fetchConversationMessages, fetchStudentConversations } from '@/lib/chat/queries'
import type { SyntheusChatMessage } from '@/lib/chat/types'
import { isDocumentVisibleToStudent } from '@/utils/audience'
import { verifyStudentSession } from '@/utils/auth'
import { generatePersonalizedSuggestions } from '@/utils/constants'

export default async function StudentChatPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; c?: string }>
}) {
  const auth = await verifyStudentSession()
  if (!auth.authorized || !auth.student) {
    redirect('/login')
  }

  const resolvedParams = await searchParams
  const initialQuery = resolvedParams?.q?.trim() || null
  const requestedConversationId = resolvedParams?.c?.trim() || null

  const { student, supabase } = auth
  const now = new Date()

  // 1. Fetch conversations and personalization context in parallel
  const [conversations, personalDocsRes, eventsRes, docsRes] = await Promise.all([
    fetchStudentConversations(supabase, student.id),
    supabase
      .from('personal_documents')
      .select('id, title, created_at')
      .eq('student_id', student.id)
      .order('created_at', { ascending: false })
      .limit(5),
    supabase
      .from('academic_events')
      .select('title, event_type, starts_at')
      .gte('starts_at', now.toISOString())
      .order('starts_at', { ascending: true })
      .limit(5),
    supabase
      .from('documents')
      .select('id, title, category, description, target_departments, target_semesters, target_sections, expires_at, created_at')
      .in('status', ['published', 'archived'])
      .order('created_at', { ascending: false })
      .limit(50),
  ])

  const matchedRequestedConv = requestedConversationId
    ? conversations.find((conv) => conv.id === requestedConversationId)?.id ?? null
    : null

  // Launching from an "Ask AI" deep link without ?c= starts a fresh thread.
  const activeConversationId =
    matchedRequestedConv ?? (initialQuery ? null : (conversations[0]?.id ?? null))

  let initialMessages: SyntheusChatMessage[] = []
  if (activeConversationId) {
    initialMessages =
      (await fetchConversationMessages(supabase, student.id, activeConversationId)) ?? []
  }

  const visibleInstitutionalDocs = (docsRes.data ?? []).filter((doc) =>
    isDocumentVisibleToStudent(doc, {
      department: student.department,
      semester: student.semester,
      section: student.section,
    }),
  )

  const suggestions = generatePersonalizedSuggestions({
    department: student.department,
    semester: student.semester,
    institutionalDocuments: visibleInstitutionalDocs,
    personalDocuments: personalDocsRes.data ?? [],
    upcomingEvents: eventsRes.data ?? [],
  })

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 bg-gray-50 p-2 sm:p-4 md:p-6 overflow-hidden">
      <div className="w-full max-w-6xl mx-auto flex-1 flex flex-col min-h-0">
        <StudentChat
          initialConversations={conversations}
          initialConversationId={activeConversationId}
          initialMessages={initialMessages}
          initialQuery={initialQuery}
          suggestions={suggestions}
        />
      </div>
    </div>
  )
}
