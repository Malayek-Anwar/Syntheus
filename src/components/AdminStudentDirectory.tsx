'use client'

import { useState, useMemo, useEffect } from 'react'
import { formatInstitutionalDate } from '@/utils/deadlines'
import { ALL_DEPARTMENTS, ALL_SEMESTERS } from '@/utils/audience'
import type { AdminStudentItem } from '@/lib/admin/student-validation'
import {
  verifyStudentAccount,
  suspendStudentAccount,
  updateStudentAcademicProfile,
  bulkVerifyStudents,
  promoteStudentsSemester,
} from '@/app/admin/students/actions'
import { getErrorMessage } from '@/utils/errors'
import { useRouter } from 'next/navigation'

interface AdminStudentDirectoryProps {
  students: AdminStudentItem[]
}

type StatusTab = 'pending' | 'active' | 'suspended' | 'all'

export function AdminStudentDirectory({ students = [] }: AdminStudentDirectoryProps) {
  const [activeTab, setActiveTab] = useState<StatusTab>('pending')
  const [searchQuery, setSearchQuery] = useState('')
  const [processingId, setProcessingId] = useState<string | null>(null)
  const [isBulkRunning, setIsBulkRunning] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [editingStudent, setEditingStudent] = useState<AdminStudentItem | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionSuccess, setActionSuccess] = useState<string | null>(null)
  const router = useRouter()

  const counts = useMemo(() => {
    let pending = 0
    let active = 0
    let suspended = 0

    students.forEach((s) => {
      if (s.account_status === 'pending') pending++
      else if (s.account_status === 'active') active++
      else if (s.account_status === 'suspended') suspended++
    })

    return {
      pending,
      active,
      suspended,
      all: students.length,
    }
  }, [students])

  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      if (activeTab !== 'all' && s.account_status !== activeTab) {
        return false
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim()
        const matchRoll = (s.roll_number || '').toLowerCase().includes(q)
        const matchName = (s.institutional_name || '').toLowerCase().includes(q)
        const matchDisplay = (s.display_name || '').toLowerCase().includes(q)
        const matchDept = (s.department || '').toLowerCase().includes(q)
        const matchEmail = (s.email || '').toLowerCase().includes(q)
        return matchRoll || matchName || matchDisplay || matchDept || matchEmail
      }

      return true
    })
  }, [students, activeTab, searchQuery])

  const selectedIdSet = useMemo(() => new Set(selectedIds), [selectedIds])
  const visibleIds = useMemo(() => filteredStudents.map((s) => s.id), [filteredStudents])
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIdSet.has(id))

  const toggleSelect = (studentId: string) => {
    setSelectedIds((prev) =>
      prev.includes(studentId)
        ? prev.filter((id) => id !== studentId)
        : [...prev, studentId],
    )
  }

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleIds)
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)))
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])))
    }
  }

  const handleVerify = async (studentId: string) => {
    setProcessingId(studentId)
    setActionError(null)
    setActionSuccess(null)
    try {
      const res = await verifyStudentAccount(studentId)
      if (!res.success) {
        setActionError(res.error || 'Failed to verify student')
      } else {
        setSelectedIds((prev) => prev.filter((id) => id !== studentId))
        router.refresh()
      }
    } catch {
      setActionError('An error occurred while verifying the student.')
    } finally {
      setProcessingId(null)
    }
  }

  const handleSuspend = async (studentId: string) => {
    setProcessingId(studentId)
    setActionError(null)
    setActionSuccess(null)
    try {
      const res = await suspendStudentAccount(studentId)
      if (!res.success) {
        setActionError(res.error || 'Failed to suspend student')
      } else {
        setSelectedIds((prev) => prev.filter((id) => id !== studentId))
        router.refresh()
      }
    } catch {
      setActionError('An error occurred while suspending the student.')
    } finally {
      setProcessingId(null)
    }
  }

  const handleBulkVerify = async () => {
    if (selectedIds.length === 0) return
    setIsBulkRunning(true)
    setActionError(null)
    setActionSuccess(null)
    try {
      const res = await bulkVerifyStudents(selectedIds)
      if (!res.success) {
        setActionError(res.error || 'Bulk verification failed')
        return
      }
      const count = res.updatedCount ?? 0
      setActionSuccess(
        count > 0
          ? `Verified and activated ${count} student account${count === 1 ? '' : 's'}.`
          : 'Selected students were already active.',
      )
      setSelectedIds([])
      router.refresh()
    } catch (err) {
      setActionError(getErrorMessage(err))
    } finally {
      setIsBulkRunning(false)
    }
  }

  const handleBulkPromote = async () => {
    if (selectedIds.length === 0) return
    setIsBulkRunning(true)
    setActionError(null)
    setActionSuccess(null)
    try {
      const res = await promoteStudentsSemester(selectedIds)
      if (!res.success) {
        setActionError(res.error || 'Semester promotion failed')
        return
      }
      const promoted = res.promotedCount ?? 0
      const skipped = res.skippedGraduatingCount ?? 0
      const skipNote = skipped > 0 ? ` (${skipped} already at Semester 8 skipped)` : ''
      setActionSuccess(
        `Promoted ${promoted} student${promoted === 1 ? '' : 's'} by +1 semester${skipNote}.`,
      )
      setSelectedIds([])
      router.refresh()
    } catch (err) {
      setActionError(getErrorMessage(err))
    } finally {
      setIsBulkRunning(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Header & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-900 tracking-tight">Student Academic Verification</h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Review registration claims, inspect emails, edit cohort details, and promote semesters.
          </p>
        </div>

        <div className="relative w-full sm:w-80">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search roll #, name, email, or dept..."
            className="w-full text-xs sm:text-sm pl-9 pr-8 py-2 rounded-xl bg-white border border-gray-300 shadow-2xs focus:border-[#176b61] focus:ring-1 focus:ring-[#176b61] transition-all placeholder:text-gray-400"
          />
          <svg className="w-4 h-4 text-gray-400 absolute left-3 top-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-2.5 text-xs text-gray-400 hover:text-gray-600 p-0.5"
              aria-label="Clear search"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium">
          {actionError}
        </div>
      )}

      {actionSuccess && (
        <div role="status" className="p-3 bg-[#edf6f3] border border-[#cce5df] text-[#176b61] text-xs rounded-xl font-semibold">
          ✓ {actionSuccess}
        </div>
      )}

      {/* Tabs & Bulk Selection Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 pb-2 border-b border-[#dfe7e3]">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('pending')}
            className={`flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-full whitespace-nowrap transition-all cursor-pointer ${
              activeTab === 'pending'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-amber-50 bg-white border border-[#dfe7e3]'
            }`}
          >
            <span>Pending Claims</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${activeTab === 'pending' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'}`}>
              {counts.pending}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('active')}
            className={`flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-full whitespace-nowrap transition-all cursor-pointer ${
              activeTab === 'active'
                ? 'bg-[#176b61] text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-[#edf6f3] bg-white border border-[#dfe7e3]'
            }`}
          >
            <span>Verified (Active)</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${activeTab === 'active' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'}`}>
              {counts.active}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('suspended')}
            className={`flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-full whitespace-nowrap transition-all cursor-pointer ${
              activeTab === 'suspended'
                ? 'bg-slate-800 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 bg-white border border-[#dfe7e3]'
            }`}
          >
            <span>Suspended</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${activeTab === 'suspended' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'}`}>
              {counts.suspended}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-full whitespace-nowrap transition-all cursor-pointer ${
              activeTab === 'all'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 bg-white border border-[#dfe7e3]'
            }`}
          >
            <span>All Students</span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${activeTab === 'all' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'}`}>
              {counts.all}
            </span>
          </button>
        </div>

        {filteredStudents.length > 0 && (
          <button
            type="button"
            onClick={toggleSelectAllVisible}
            className="text-xs font-semibold text-[#176b61] hover:text-[#12564f] px-2.5 py-1 rounded-lg hover:bg-[#edf6f3] transition-colors cursor-pointer self-start sm:self-auto whitespace-nowrap"
          >
            {allVisibleSelected ? 'Deselect visible' : `Select all visible (${filteredStudents.length})`}
          </button>
        )}
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="p-3.5 rounded-xl border border-[#cce5df] bg-[#f4faf8] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <span className="text-xs font-bold text-slate-900">
            {selectedIds.length} student{selectedIds.length === 1 ? '' : 's'} selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isBulkRunning}
              onClick={handleBulkVerify}
              className="px-3.5 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-2xs transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              ✓ Bulk Verify
            </button>
            <button
              type="button"
              disabled={isBulkRunning}
              onClick={handleBulkPromote}
              className="px-3.5 py-1.5 text-xs font-bold text-white bg-[#176b61] hover:bg-[#12564f] rounded-lg shadow-2xs transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              ↑ Promote +1 Sem
            </button>
            <button
              type="button"
              disabled={isBulkRunning}
              onClick={() => setSelectedIds([])}
              className="px-3 py-1.5 text-xs font-semibold text-gray-600 hover:text-gray-900 bg-white border border-gray-300 rounded-lg cursor-pointer disabled:opacity-50"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Student List */}
      {filteredStudents.length > 0 ? (
        <div className="bg-white rounded-xl shadow-xs border border-[#dfe7e3] overflow-hidden divide-y divide-[#dfe7e3]">
          {filteredStudents.map((student) => {
            const isPending = student.account_status === 'pending'
            const isActive = student.account_status === 'active'
            const isSuspended = student.account_status === 'suspended'
            const isProcessing = processingId === student.id || isBulkRunning
            const isChecked = selectedIdSet.has(student.id)

            return (
              <div
                key={student.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#fbfcfb] transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggleSelect(student.id)}
                    aria-label={`Select ${student.institutional_name || student.roll_number || 'student'}`}
                    className="mt-1 w-4 h-4 text-[#176b61] rounded border-gray-300 focus:ring-[#176b61] shrink-0 cursor-pointer"
                  />

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 bg-slate-100 text-slate-800 rounded border border-slate-200">
                        {student.roll_number || 'No Roll #'}
                      </span>

                      {isPending && (
                        <span className="text-[10px] font-bold px-2 py-0.5 bg-amber-50 text-amber-800 rounded-full border border-amber-200 flex items-center gap-1">
                          <span>⏳</span>
                          <span>PENDING VERIFICATION</span>
                        </span>
                      )}

                      {isActive && (
                        <span className="text-[10px] font-bold px-2 py-0.5 bg-emerald-50 text-emerald-800 rounded-full border border-emerald-200 flex items-center gap-1">
                          <span>✓</span>
                          <span>ACTIVE / VERIFIED</span>
                        </span>
                      )}

                      {isSuspended && (
                        <span className="text-[10px] font-bold px-2 py-0.5 bg-red-50 text-red-800 rounded-full border border-red-200">
                          SUSPENDED
                        </span>
                      )}
                    </div>

                    <h3 className="text-sm sm:text-base font-semibold text-slate-900 leading-snug">
                      {student.institutional_name || student.display_name || 'Anonymous Student'}
                    </h3>

                    {student.email && (
                      <p className="text-xs text-slate-600 break-all">{student.email}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 pt-0.5">
                      <span className="text-slate-700 font-medium">{student.department || 'No Dept'}</span>
                      <span>·</span>
                      <span>Sem {student.semester || 'N/A'}</span>
                      {student.section && (
                        <>
                          <span>·</span>
                          <span>Sec {student.section}</span>
                        </>
                      )}
                      <span>·</span>
                      <span>Registered {formatInstitutionalDate(student.created_at)}</span>
                    </div>
                  </div>
                </div>

                {/* Row Actions */}
                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap justify-end flex-shrink-0 pt-2 sm:pt-0">
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => setEditingStudent(student)}
                    className="px-3 py-1.5 text-xs font-semibold text-gray-700 bg-white hover:bg-gray-50 border border-gray-300 rounded-lg shadow-2xs transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    ✏️ Edit Claim
                  </button>

                  {isPending && (
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => handleVerify(student.id)}
                      className="px-3.5 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-2xs transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>✓</span>
                      <span>{processingId === student.id ? 'Verifying...' : 'Verify & Activate'}</span>
                    </button>
                  )}

                  {isActive && (
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => handleSuspend(student.id)}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-red-700 hover:bg-red-50 border border-slate-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      Suspend
                    </button>
                  )}

                  {isSuspended && (
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => handleVerify(student.id)}
                      className="px-3 py-1.5 text-xs font-semibold text-[#176b61] hover:bg-[#edf6f3] border border-[#cce5df] rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      Restore & Activate
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="text-center py-12 bg-white rounded-xl border border-gray-200 border-dashed space-y-2">
          <span className="text-3xl">🎓</span>
          <h3 className="text-sm font-bold text-gray-900">
            {searchQuery ? 'No students found matching search' : `No ${activeTab !== 'all' ? activeTab : ''} student records`}
          </h3>
          <p className="text-xs text-gray-500 max-w-sm mx-auto">
            {activeTab === 'pending'
              ? 'All student claims have been reviewed and verified!'
              : 'Registered students will appear in this directory.'}
          </p>
        </div>
      )}

      {editingStudent && (
        <EditStudentClaimModal
          key={editingStudent.id}
          student={editingStudent}
          onClose={() => setEditingStudent(null)}
          onSaved={(msg) => {
            setActionSuccess(msg)
            setEditingStudent(null)
            router.refresh()
          }}
        />
      )}
    </div>
  )
}

function EditStudentClaimModal({
  student,
  onClose,
  onSaved,
}: {
  student: AdminStudentItem
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const [name, setName] = useState(student.institutional_name || '')
  const [rollNumber, setRollNumber] = useState(student.roll_number || '')
  const [department, setDepartment] = useState<string>(student.department || 'CSE')
  const [semester, setSemester] = useState<number>(student.semester || 1)
  const [section, setSection] = useState(student.section || '')
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [isSaving, onClose])

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setIsSaving(true)
    setError(null)
    try {
      const res = await updateStudentAcademicProfile({
        studentId: student.id,
        institutional_name: name,
        roll_number: rollNumber,
        department: department as (typeof ALL_DEPARTMENTS)[number],
        semester,
        section: section.trim() || null,
      })
      if (!res.success) {
        setError(res.error || 'Failed to update student claim')
        return
      }
      onSaved(`Updated academic record for ${name.trim()} (${rollNumber.trim().toUpperCase()}).`)
    } catch (err) {
      setError(getErrorMessage(err))
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-student-claim-title"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-gray-200 max-w-md w-full overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between bg-gray-50/80">
          <div>
            <h3 id="edit-student-claim-title" className="text-base font-bold text-gray-900">
              Edit Student Academic Claim
            </h3>
            {student.email && (
              <p className="text-xs text-gray-500 mt-0.5 truncate">{student.email}</p>
            )}
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Close edit student modal"
            className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-200/60 cursor-pointer"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="claim-name" className="block text-xs font-semibold text-gray-700 mb-1">
              Institutional Name *
            </label>
            <input
              id="claim-name"
              type="text"
              required
              maxLength={150}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-[#176b61] outline-none"
            />
          </div>

          <div>
            <label htmlFor="claim-roll" className="block text-xs font-semibold text-gray-700 mb-1">
              Roll Number *
            </label>
            <input
              id="claim-roll"
              type="text"
              required
              maxLength={40}
              value={rollNumber}
              onChange={(e) => setRollNumber(e.target.value)}
              className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm font-mono uppercase text-gray-900 focus:border-[#176b61] outline-none"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="claim-dept" className="block text-xs font-semibold text-gray-700 mb-1">
                Dept *
              </label>
              <select
                id="claim-dept"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full rounded-xl border border-gray-300 px-2.5 py-2 text-sm bg-white text-gray-900 focus:border-[#176b61] outline-none"
              >
                {ALL_DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="claim-sem" className="block text-xs font-semibold text-gray-700 mb-1">
                Sem *
              </label>
              <select
                id="claim-sem"
                value={semester}
                onChange={(e) => setSemester(Number(e.target.value))}
                className="w-full rounded-xl border border-gray-300 px-2.5 py-2 text-sm bg-white text-gray-900 focus:border-[#176b61] outline-none"
              >
                {ALL_SEMESTERS.map((sem) => (
                  <option key={sem} value={sem}>
                    Sem {sem}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="claim-sec" className="block text-xs font-semibold text-gray-700 mb-1">
                Section
              </label>
              <input
                id="claim-sec"
                type="text"
                maxLength={10}
                placeholder="A"
                value={section}
                onChange={(e) => setSection(e.target.value)}
                className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm uppercase text-gray-900 focus:border-[#176b61] outline-none"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-gray-700 bg-white hover:bg-gray-50 border border-gray-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 text-xs font-bold text-white bg-[#176b61] hover:bg-[#12564f] rounded-full shadow-xs cursor-pointer disabled:opacity-50"
            >
              {isSaving ? 'Saving...' : 'Save Claim'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
