'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  verifyCompletion,
  unverifyCompletion,
} from '@/app/student/attention/actions'
import {
  filterAdminCompletions,
  type AdminCompletionItem,
  type CompletionFilterTab,
} from '@/lib/completions/admin-view'
import { formatInstitutionalDate } from '@/utils/deadlines'

interface AdminCompletionDirectoryProps {
  completions: AdminCompletionItem[]
}

export function AdminCompletionDirectory({
  completions = [],
}: AdminCompletionDirectoryProps) {
  const [activeTab, setActiveTab] = useState<CompletionFilterTab>('pending')
  const [searchQuery, setSearchQuery] = useState('')
  const [processingId, setProcessingId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const router = useRouter()

  const { counts, filtered } = useMemo(
    () => filterAdminCompletions(completions, activeTab, searchQuery),
    [completions, activeTab, searchQuery],
  )

  const handleVerificationToggle = async (completionId: string, shouldVerify: boolean) => {
    setProcessingId(completionId)
    setActionError(null)
    try {
      const res = shouldVerify
        ? await verifyCompletion(completionId)
        : await unverifyCompletion(completionId)
      if (res.success) {
        router.refresh()
      } else {
        setActionError(
          res.error ||
            (shouldVerify
              ? 'Failed to verify completion claim'
              : 'Failed to revert completion verification'),
        )
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'An unexpected error occurred',
      )
    } finally {
      setProcessingId(null)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-900 tracking-tight">
            Student Completion Claims
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Verify student self-marked task completions so records become official and tamper-locked.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search roll #, student, or circular..."
            className="w-full text-xs sm:text-sm pl-9 pr-8 py-2 rounded-xl bg-white border border-gray-300 shadow-2xs focus:border-[#176b61] focus:ring-1 focus:ring-[#176b61] transition-all placeholder:text-gray-400"
          />
          <svg
            className="w-4 h-4 text-gray-400 absolute left-3 top-2.5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-2.5 text-xs text-gray-400 hover:text-gray-600 p-0.5 cursor-pointer"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium flex items-center justify-between gap-2"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-red-500 hover:text-red-700 font-semibold px-1.5 py-0.5 rounded cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar border-b border-[#dfe7e3]">
        <button
          type="button"
          onClick={() => setActiveTab('pending')}
          className={`flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-full whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'pending'
              ? 'bg-amber-600 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-amber-50 bg-white border border-[#dfe7e3]'
          }`}
        >
          <span>Pending Verification</span>
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
              activeTab === 'pending'
                ? 'bg-white/20 text-white'
                : 'bg-slate-100 text-slate-500'
            }`}
          >
            {counts.pending}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('verified')}
          className={`flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium rounded-full whitespace-nowrap transition-all cursor-pointer ${
            activeTab === 'verified'
              ? 'bg-[#176b61] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-[#edf6f3] bg-white border border-[#dfe7e3]'
          }`}
        >
          <span>Verified</span>
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
              activeTab === 'verified'
                ? 'bg-white/20 text-white'
                : 'bg-slate-100 text-slate-500'
            }`}
          >
            {counts.verified}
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
          <span>All Claims</span>
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${
              activeTab === 'all'
                ? 'bg-white/20 text-white'
                : 'bg-slate-100 text-slate-500'
            }`}
          >
            {counts.all}
          </span>
        </button>
      </div>

      {/* Claims List */}
      {filtered.length > 0 ? (
        <div className="bg-white rounded-xl shadow-xs border border-[#dfe7e3] overflow-hidden divide-y divide-[#dfe7e3]">
          {filtered.map((item) => {
            const isProcessing = processingId === item.id

            return (
              <div
                key={item.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#fbfcfb] transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold px-2 py-0.5 bg-slate-100 text-slate-800 rounded border border-slate-200">
                      {item.roll_number || 'No Roll #'}
                    </span>

                    {item.is_verified ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 bg-emerald-50 text-emerald-800 rounded-full border border-emerald-200 flex items-center gap-1">
                        <span>✓</span>
                        <span>ADMIN VERIFIED</span>
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold px-2 py-0.5 bg-amber-50 text-amber-800 rounded-full border border-amber-200 flex items-center gap-1">
                        <span>⏳</span>
                        <span>SELF-MARKED</span>
                      </span>
                    )}

                    {item.document_id === null && (
                      <span className="text-[10px] font-medium px-2 py-0.5 bg-slate-100 text-slate-600 rounded-full border border-slate-200">
                        Source circular removed
                      </span>
                    )}
                  </div>

                  <h3 className="text-sm sm:text-base font-semibold text-slate-900 leading-snug">
                    {item.document_title}
                  </h3>

                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                    <span className="text-slate-700 font-medium">{item.student_name}</span>
                    <span>·</span>
                    <span>{item.department || 'No Dept'}</span>
                    <span>·</span>
                    <span>Sem {item.semester || 'N/A'}</span>
                    {item.section && (
                      <>
                        <span>·</span>
                        <span>Sec {item.section}</span>
                      </>
                    )}
                    <span>·</span>
                    <span>
                      Submitted{' '}
                      {formatInstitutionalDate(item.completed_at, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </span>
                    {item.verified_at && (
                      <>
                        <span>·</span>
                        <span className="text-[#176b61] font-medium">
                          Verified{' '}
                          {formatInstitutionalDate(item.verified_at, {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-shrink-0 pt-2 sm:pt-0">
                  {!item.is_verified ? (
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => handleVerificationToggle(item.id, true)}
                      className="px-3.5 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-2xs transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1"
                    >
                      <span>✓</span>
                      <span>{isProcessing ? 'Verifying...' : 'Verify Completion'}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isProcessing}
                      onClick={() => handleVerificationToggle(item.id, false)}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-600 hover:text-amber-800 hover:bg-amber-50 border border-slate-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isProcessing ? 'Reverting...' : 'Revert Verification'}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="text-center py-12 bg-white rounded-xl border border-gray-200 border-dashed space-y-2">
          <span className="text-3xl">📋</span>
          <h3 className="text-sm font-bold text-gray-900">
            {searchQuery
              ? 'No completion claims match your search'
              : activeTab === 'pending'
                ? 'All caught up!'
                : `No ${activeTab !== 'all' ? activeTab : ''} completion records`}
          </h3>
          <p className="text-xs text-gray-500 max-w-sm mx-auto">
            {activeTab === 'pending'
              ? 'There are no pending student completion claims waiting for verification.'
              : 'Completions submitted by students on tracked circulars will appear here.'}
          </p>
        </div>
      )}
    </div>
  )
}
