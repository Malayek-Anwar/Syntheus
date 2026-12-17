import Link from 'next/link'
import { redirect } from 'next/navigation'
import { verifyAdminAction } from '@/utils/auth'
import { fetchAdminStudentsWithEmails } from '@/lib/admin/students'
import { AdminStudentDirectory } from '@/components/AdminStudentDirectory'

export default async function AdminStudentsPage() {
  const auth = await verifyAdminAction()
  if (!auth.authorized || !auth.admin) {
    redirect('/student')
  }

  const students = await fetchAdminStudentsWithEmails(auth.supabase)

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-5xl mx-auto space-y-6 w-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-gray-200">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 tracking-tight">
            Student Academic Directory
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
            Verify pending claims, edit cohort details, and promote semesters safely across cohorts.
          </p>
        </div>
        <Link
          href="/admin"
          className="text-xs font-semibold text-[#176b61] hover:text-[#12564f] hover:underline self-start sm:self-auto"
        >
          ← Back to Admin Dashboard
        </Link>
      </div>

      <AdminStudentDirectory students={students} />
    </div>
  )
}
