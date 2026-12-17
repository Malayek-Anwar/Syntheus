import { StudentShell } from '@/components/StudentShell'
import { signout } from '@/app/login/actions'
import { verifyStudentSession } from '@/utils/auth'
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

  const student = auth.student
  const deptStr = student.department
    ? `${student.department} · Sem ${student.semester || 1}${student.section ? ` · Sec ${student.section}` : ''}`
    : 'Student'

  const fullName = student.display_name || student.institutional_name || auth.user?.email || 'Student'

  return (
    <StudentShell
      userName={fullName}
      userEmail={auth.user?.email || ''}
      userDepartment={deptStr}
      signOutAction={signout}
    >
      {children}
    </StudentShell>
  )
}
