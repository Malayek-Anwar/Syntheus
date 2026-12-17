import { StudentShell } from '@/components/StudentShell'
import { signout } from '@/app/login/actions'
import { verifyStudentSession } from '@/utils/auth'
import { countPendingAttentionDocuments } from '@/lib/completions/attention-count'
import { redirect } from 'next/navigation'

export default async function StudentLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const auth = await verifyStudentSession()

  if (!auth.authorized || !auth.student) {
    redirect('/login')
  }

  const { student, supabase } = auth

  const [attentionDocsRes, completionsRes] = await Promise.all([
    supabase
      .from('documents')
      .select('id, tracks_completion, expires_at, target_departments, target_semesters, target_sections')
      .eq('status', 'published')
      .eq('tracks_completion', true),
    supabase
      .from('document_completions')
      .select('document_id')
      .eq('student_id', student.id),
  ])

  const completedDocIds = new Set(
    (completionsRes.data ?? []).map((c) => c.document_id).filter((id): id is string => Boolean(id)),
  )

  const attentionCount = countPendingAttentionDocuments(
    attentionDocsRes.data ?? [],
    completedDocIds,
    {
      department: student.department,
      semester: student.semester,
      section: student.section,
    },
  )

  const deptStr = student.department
    ? `${student.department} · Sem ${student.semester || 1}${student.section ? ` · Sec ${student.section}` : ''}`
    : 'Student'

  const fullName = student.display_name || student.institutional_name || auth.user?.email || 'Student'

  return (
    <StudentShell
      userName={fullName}
      userEmail={auth.user?.email || ''}
      userDepartment={deptStr}
      attentionCount={attentionCount}
      signOutAction={signout}
    >
      {children}
    </StudentShell>
  )
}
