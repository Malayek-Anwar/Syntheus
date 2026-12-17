import Link from 'next/link'
import { verifyAdminAction } from '@/utils/auth'
import { redirect } from 'next/navigation'
import { AdminUploadForm } from '@/components/AdminUploadForm'
import type { Student } from '@/types/database'

export default async function AdminDashboard() {
  const auth = await verifyAdminAction()
  if (!auth.authorized) {
    redirect('/student')
  }

  const { supabase } = auth

  // Concurrently fetch overview counts across documents, students, and completion records
  const [docsRes, studentsRes, completionsRes] = await Promise.all([
    supabase
      .from('documents')
      .select('id, status, tracks_completion, expires_at'),
    supabase
      .from('students')
      .select('id, account_status'),
    supabase
      .from('document_completions')
      .select('id, verified_at, verified_by'),
  ])

  const documents = docsRes.data ?? []
  const students = (studentsRes.data as Pick<Student, 'id' | 'account_status'>[]) ?? []
  const completions = completionsRes.data ?? []
  const now = new Date()

  let liveCount = 0
  let draftCount = 0
  let archivedCount = 0
  let completionTrackingCount = 0

  for (const doc of documents) {
    if (doc.tracks_completion) {
      completionTrackingCount++
    }
    if (doc.status === 'archived' || (doc.expires_at && new Date(doc.expires_at) <= now)) {
      archivedCount++
    } else if (doc.status === 'draft') {
      draftCount++
    } else if (doc.status === 'published') {
      liveCount++
    }
  }

  const pendingStudentsCount = students.filter((s) => s.account_status === 'pending').length
  const activeStudentsCount = students.filter((s) => s.account_status === 'active').length
  const pendingCompletionsCount = completions.filter((c) => !c.verified_at && !c.verified_by).length
  const verifiedCompletionsCount = completions.length - pendingCompletionsCount

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-5xl mx-auto space-y-8 sm:space-y-10 w-full">
      {/* Dashboard Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-gray-200">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 tracking-tight">Admin Dashboard</h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
            Publish institutional documents, extract structured events, and coordinate campus verification.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {pendingCompletionsCount > 0 && (
            <Link
              href="/admin/completions"
              className="inline-flex items-center text-xs font-bold text-[#176b61] bg-[#edf6f3] hover:bg-[#dceee9] px-3 py-1.5 rounded-full border border-[#cce5df] transition-colors"
            >
              📋 {pendingCompletionsCount} Completion Claims
            </Link>
          )}
          {pendingStudentsCount > 0 && (
            <Link
              href="/admin/students"
              className="inline-flex items-center text-xs font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 px-3 py-1.5 rounded-full border border-amber-300 transition-colors"
            >
              ⏳ {pendingStudentsCount} Pending Approvals
            </Link>
          )}
          <span className="inline-flex items-center text-xs font-semibold text-gray-700 bg-gray-100 px-3 py-1.5 rounded-full border border-gray-200">
            Administrator
          </span>
        </div>
      </div>

      {/* Quick Stats Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Link
          href="/admin/documents"
          className="bg-white rounded-xl border border-[#dfe7e3] hover:border-[#176b61]/40 p-4 sm:p-5 space-y-1 shadow-xs transition-all block min-w-0"
        >
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider truncate">
            Live Documents
          </p>
          <p className="text-3xl font-extrabold text-[#176b61] tracking-tight">{liveCount}</p>
          <p className="text-[11px] text-slate-400">Targeted to students</p>
        </Link>

        <Link
          href="/admin/documents"
          className="bg-white rounded-xl border border-[#dfe7e3] hover:border-amber-300 p-4 sm:p-5 space-y-1 shadow-xs transition-all block min-w-0"
        >
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider truncate">
            Drafts
          </p>
          <p className="text-3xl font-extrabold text-amber-700 tracking-tight">{draftCount}</p>
          <p className="text-[11px] text-slate-400">Hidden from students</p>
        </Link>

        <Link
          href="/admin/students"
          className="bg-white rounded-xl border border-[#dfe7e3] hover:border-amber-300 p-4 sm:p-5 space-y-1 shadow-xs transition-all block min-w-0"
        >
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider truncate">
            Pending Students
          </p>
          <p className="text-3xl font-extrabold text-amber-600 tracking-tight">{pendingStudentsCount}</p>
          <p className="text-[11px] text-slate-400">{activeStudentsCount} active verified</p>
        </Link>

        <Link
          href="/admin/documents"
          className="bg-white rounded-xl border border-[#dfe7e3] hover:border-slate-300 p-4 sm:p-5 space-y-1 shadow-xs transition-all block min-w-0"
        >
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider truncate">
            Archived
          </p>
          <p className="text-3xl font-extrabold text-slate-700 tracking-tight">{archivedCount}</p>
          <p className="text-[11px] text-slate-400">Historical records</p>
        </Link>
      </section>

      {/* Workspace Quick Links */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
        <Link
          href="/admin/students"
          className="rounded-xl border border-[#dfe7e3] bg-white hover:border-[#176b61]/40 p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-2xs transition-all min-w-0"
        >
          <div className="space-y-1 min-w-0">
            <h2 className="text-sm font-bold text-slate-900">🎓 Student Roster</h2>
            <p className="text-xs text-slate-500">
              {pendingStudentsCount} pending · {activeStudentsCount} active verified
            </p>
          </div>
          <span className="text-xs font-semibold text-[#176b61] self-start">Manage Roster →</span>
        </Link>

        <Link
          href="/admin/documents"
          className="rounded-xl border border-[#dfe7e3] bg-white hover:border-[#176b61]/40 p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-2xs transition-all min-w-0"
        >
          <div className="space-y-1 min-w-0">
            <h2 className="text-sm font-bold text-slate-900">📄 Document Directory</h2>
            <p className="text-xs text-slate-500">
              {documents.length} total circulars &amp; schedules
            </p>
          </div>
          <span className="text-xs font-semibold text-[#176b61] self-start">Browse Directory →</span>
        </Link>

        <Link
          href="/admin/completions"
          className="rounded-xl border border-[#cce5df] bg-[#f4faf8] hover:bg-[#edf6f3] p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-2xs transition-all min-w-0"
        >
          <div className="space-y-1 min-w-0">
            <h2 className="text-sm font-bold text-slate-900">✅ Completion Verification</h2>
            <p className="text-xs text-slate-600">
              <strong className="text-amber-700">{pendingCompletionsCount} pending</strong> ·{' '}
              <strong className="text-[#176b61]">{verifiedCompletionsCount} verified</strong> ({completionTrackingCount} tracked)
            </p>
          </div>
          <span className="text-xs font-bold text-[#176b61] self-start">
            Review Completions →
          </span>
        </Link>
      </section>

      {/* Institutional Document Publishing Studio */}
      <section className="space-y-4 pt-4 border-t border-gray-200">
        <div>
          <h2 className="text-xl font-bold text-gray-900 tracking-tight">Institutional Document Publishing Studio</h2>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
            Upload institutional PDFs across Institute and Study categories. Review, edit, and publish metadata, calendar events, and timetables.
          </p>
        </div>

        <AdminUploadForm />
      </section>
    </div>
  )
}
