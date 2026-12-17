import Link from 'next/link'
import { redirect } from 'next/navigation'
import { AdminCompletionDirectory } from '@/components/AdminCompletionDirectory'
import {
  mapAdminCompletionRows,
  type RawCompletionJoinRow,
} from '@/lib/completions/admin-view'
import { verifyAdminAction } from '@/utils/auth'

export default async function AdminCompletionsPage() {
  const auth = await verifyAdminAction()
  if (!auth.authorized) {
    redirect('/student')
  }

  const { supabase } = auth

  const [completionsRes, trackedDocsRes] = await Promise.all([
    supabase
      .from('document_completions')
      .select(
        'id, student_id, document_id, document_title, completed_at, verified_by, verified_at, students(roll_number, institutional_name, display_name, department, semester, section)',
      )
      .order('completed_at', { ascending: false }),
    supabase
      .from('documents')
      .select('id', { count: 'exact', head: true })
      .eq('tracks_completion', true),
  ])

  const completions = mapAdminCompletionRows(
    (completionsRes.data ?? []) as unknown as RawCompletionJoinRow[],
  )
  const pendingCount = completions.filter((item) => !item.is_verified).length
  const verifiedCount = completions.filter((item) => item.is_verified).length
  const trackedDocumentsCount = trackedDocsRes.count ?? 0

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-5xl mx-auto space-y-6 sm:space-y-8 w-full">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-gray-200">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 tracking-tight">
            Completion Verification
          </h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
            Review student completion submissions across tracked notices and circulars.
          </p>
        </div>

        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#176b61] bg-[#edf6f3] hover:bg-[#dceee9] px-3.5 py-2 rounded-full border border-[#cce5df] transition-colors self-start sm:self-auto"
        >
          <span>←</span>
          <span>Back to Dashboard</span>
        </Link>
      </div>

      {/* Summary Stats */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white rounded-xl border border-[#dfe7e3] p-5 space-y-1 shadow-xs">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Pending Review
          </p>
          <p className="text-3xl font-extrabold text-amber-700 tracking-tight">
            {pendingCount}
          </p>
          <p className="text-[11px] text-slate-400">Self-marked by students</p>
        </div>

        <div className="bg-white rounded-xl border border-[#dfe7e3] p-5 space-y-1 shadow-xs">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Verified Completions
          </p>
          <p className="text-3xl font-extrabold text-[#176b61] tracking-tight">
            {verifiedCount}
          </p>
          <p className="text-[11px] text-slate-400">Confirmed & tamper-locked</p>
        </div>

        <div className="bg-white rounded-xl border border-[#dfe7e3] p-5 space-y-1 shadow-xs">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Tracked Circulars
          </p>
          <p className="text-3xl font-extrabold text-slate-800 tracking-tight">
            {trackedDocumentsCount}
          </p>
          <p className="text-[11px] text-slate-400">Documents requiring action</p>
        </div>
      </section>

      <AdminCompletionDirectory completions={completions} />
    </div>
  )
}
