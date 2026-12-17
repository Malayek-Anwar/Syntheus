import { redirect } from 'next/navigation'
import { verifyStudentSession } from '@/utils/auth'
import { formatInstitutionalDate } from '@/utils/deadlines'
import { StudentProfileForm } from '@/components/StudentProfileForm'

export default async function StudentProfilePage() {
  const auth = await verifyStudentSession()
  if (!auth.authorized || !auth.student) {
    redirect('/login')
  }

  const student = auth.student
  const email = auth.user?.email || '—'

  return (
    <div className="p-4 sm:p-6 md:p-8 max-w-3xl mx-auto space-y-6 w-full">
      <div className="pb-3 border-b border-[#dfe7e3] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            My Profile &amp; Account
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Inspect your verified institutional academic identity and update personal preferences.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 self-start sm:self-auto">
          <span>✓</span>
          <span>VERIFIED STUDENT</span>
        </span>
      </div>

      {/* Authoritative Read-Only Academic Identity */}
      <section className="bg-white rounded-2xl border border-[#dfe7e3] p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <h2 className="text-base font-bold text-slate-900">Verified Institutional Record</h2>
          <span className="text-[11px] font-medium text-slate-500">
            Managed by institution administrators
          </span>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="p-3 rounded-xl bg-[#f8fbfa] border border-[#e5efec]">
            <dt className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Institutional Name
            </dt>
            <dd className="font-semibold text-slate-900 mt-1">
              {student.institutional_name || '—'}
            </dd>
          </div>

          <div className="p-3 rounded-xl bg-[#f8fbfa] border border-[#e5efec]">
            <dt className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Roll / Enrollment Number
            </dt>
            <dd className="font-mono font-bold text-slate-900 mt-1">
              {student.roll_number || '—'}
            </dd>
          </div>

          <div className="p-3 rounded-xl bg-[#f8fbfa] border border-[#e5efec]">
            <dt className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Department &amp; Cohort
            </dt>
            <dd className="font-semibold text-[#176b61] mt-1">
              {student.department || '—'} · Sem {student.semester ?? '—'}
              {student.section ? ` · Sec ${student.section}` : ''}
            </dd>
          </div>

          <div className="p-3 rounded-xl bg-[#f8fbfa] border border-[#e5efec]">
            <dt className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
              Registered Email
            </dt>
            <dd className="font-medium text-slate-800 mt-1 break-all">{email}</dd>
          </div>
        </dl>

        <p className="text-[11px] text-slate-400">
          Account registered {formatInstitutionalDate(student.created_at, { year: 'numeric', month: 'short', day: 'numeric' })}. Need a cohort or roll number correction? Contact your department administrator.
        </p>
      </section>

      <StudentProfileForm
        initialDisplayName={student.display_name || student.institutional_name || ''}
      />
    </div>
  )
}
