import Link from 'next/link'
import { redirect } from 'next/navigation'
import { verifyAdminAction } from '@/utils/auth'
import { AdminDocumentDirectory } from '@/components/AdminDocumentDirectory'

export default async function AdminDocumentsPage() {
  const auth = await verifyAdminAction()
  if (!auth.authorized || !auth.admin) {
    redirect('/student')
  }

  const { data: documents } = await auth.supabase
    .from('documents')
    .select(
      'id, title, description, category, status, tracks_completion, target_departments, target_semesters, target_sections, expires_at, created_at',
    )
    .order('created_at', { ascending: false })

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-5xl mx-auto space-y-6 w-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-gray-200">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 tracking-tight">
            Document Management
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
            Inspect uploaded PDFs, update metadata, events, and timetables, or control publication lifecycle.
          </p>
        </div>
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#176b61] hover:bg-[#12564f] text-white text-xs font-semibold rounded-full shadow-2xs transition-colors self-start sm:self-auto whitespace-nowrap"
        >
          <span>+ Upload Document</span>
        </Link>
      </div>

      <AdminDocumentDirectory documents={documents ?? []} />
    </div>
  )
}
