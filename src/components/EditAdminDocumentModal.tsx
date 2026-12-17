'use client'

import { useState, useEffect, useCallback } from 'react'
import {
  getAdminDocumentBundle,
  updateDocumentBundle,
} from '@/app/admin/actions'
import { getErrorMessage } from '@/utils/errors'
import { useRouter } from 'next/navigation'
import type { DocumentCategory } from '@/types/database'
import {
  ALL_DOCUMENT_CATEGORIES,
  CATEGORY_META,
} from '@/utils/constants'
import { formatInstitutionalInputDate } from '@/utils/deadlines'
import {
  serializeEventDrafts,
  serializeTimetableDraft,
  toEventDraft,
  toTimetableDraft,
  type EventDraft,
  type TimetableDraft,
} from '@/lib/documents/bundle-editor'
import { DocumentEventsEditor } from './DocumentEventsEditor'
import { DocumentTimetableEditor } from './DocumentTimetableEditor'

const ALL_DEPTS = ['CSE', 'ECE', 'ME', 'CE', 'IT']
const ALL_SEMS = [1, 2, 3, 4, 5, 6, 7, 8]

type ModalTab = 'metadata' | 'events' | 'timetable'

export interface AdminDocumentItem {
  id: string
  title: string
  description?: string | null
  category: DocumentCategory
  status: 'published' | 'draft' | 'archived' | 'processing'
  tracks_completion: boolean
  target_departments?: string[] | null
  target_semesters?: number[] | null
  target_sections?: string[] | null
  expires_at?: string | null
  created_at: string
}

interface EditAdminDocumentModalProps {
  document: AdminDocumentItem | null
  isOpen: boolean
  onClose: () => void
}

export function EditAdminDocumentModal({
  document,
  isOpen,
  onClose,
}: EditAdminDocumentModalProps) {
  const router = useRouter()

  if (!isOpen || !document) return null

  return (
    <EditAdminDocumentModalForm
      key={document.id}
      document={document}
      onClose={onClose}
      router={router}
    />
  )
}

function EditAdminDocumentModalForm({
  document,
  onClose,
  router,
}: {
  document: AdminDocumentItem
  onClose: () => void
  router: ReturnType<typeof useRouter>
}) {
  const [activeTab, setActiveTab] = useState<ModalTab>('metadata')

  // Controlled Metadata fields so tab switching preserves all edits
  const [title, setTitle] = useState<string>(document.title)
  const [description, setDescription] = useState<string>(document.description || '')
  const [selectedCategory, setSelectedCategory] = useState<DocumentCategory>(document.category || 'notice')
  const [expiresAt, setExpiresAt] = useState<string>(formatInstitutionalInputDate(document.expires_at))
  const [selectedDepts, setSelectedDepts] = useState<string[]>(
    document.target_departments && document.target_departments.length > 0 ? document.target_departments : ['All']
  )
  const [selectedSems, setSelectedSems] = useState<number[]>(document.target_semesters || [])
  const [selectedSections, setSelectedSections] = useState<string>(document.target_sections?.join(', ') || '')
  const [tracksCompletion, setTracksCompletion] = useState<boolean>(document.tracks_completion || false)

  // Linked academic events & timetable bundle state
  const [bundleStatus, setBundleStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [bundleLoadError, setBundleLoadError] = useState<string | null>(null)
  const [events, setEvents] = useState<EventDraft[]>([])
  const [timetable, setTimetable] = useState<TimetableDraft | null>(null)
  const [removedTimetableSnapshot, setRemovedTimetableSnapshot] = useState<TimetableDraft | null>(null)

  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const previousOverflow = window.getComputedStyle(window.document.body).overflow
    window.document.body.style.overflow = 'hidden'
    return () => {
      window.document.body.style.overflow = previousOverflow
    }
  }, [])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isSaving, onClose])

  const loadBundle = useCallback(async () => {
    setBundleStatus('loading')
    setBundleLoadError(null)
    try {
      const res = await getAdminDocumentBundle(document.id)
      if (!res.success || !res.data) {
        setBundleStatus('error')
        setBundleLoadError(res.error || 'Failed to load linked events and timetable')
        return
      }
      setEvents(res.data.events.map(toEventDraft))
      setTimetable(toTimetableDraft(res.data.timetable))
      setRemovedTimetableSnapshot(null)
      setBundleStatus('ready')
    } catch (err) {
      setBundleStatus('error')
      setBundleLoadError(getErrorMessage(err))
    }
  }, [document.id])

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const res = await getAdminDocumentBundle(document.id)
        if (!active) return
        if (!res.success || !res.data) {
          setBundleStatus('error')
          setBundleLoadError(res.error || 'Failed to load linked events and timetable')
          return
        }
        setEvents(res.data.events.map(toEventDraft))
        setTimetable(toTimetableDraft(res.data.timetable))
        setRemovedTimetableSnapshot(null)
        setBundleStatus('ready')
      } catch (err) {
        if (!active) return
        setBundleStatus('error')
        setBundleLoadError(getErrorMessage(err))
      }
    })()
    return () => {
      active = false
    }
  }, [document.id])

  const toggleDept = (dept: string) => {
    if (dept === 'All') {
      setSelectedDepts(['All'])
      return
    }
    const filtered = selectedDepts.filter(d => d !== 'All')
    if (filtered.includes(dept)) {
      const next = filtered.filter(d => d !== dept)
      setSelectedDepts(next.length === 0 ? ['All'] : next)
    } else {
      setSelectedDepts([...filtered, dept])
    }
  }

  const toggleSem = (sem: number) => {
    if (selectedSems.includes(sem)) {
      setSelectedSems(selectedSems.filter(s => s !== sem))
    } else {
      setSelectedSems([...selectedSems, sem].sort((a, b) => a - b))
    }
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (bundleStatus !== 'ready') {
      setError('Wait until linked events and timetable finish loading before saving.')
      return
    }

    setError(null)

    const trimmedTitle = title.trim()
    if (!trimmedTitle || trimmedTitle.length > 200) {
      setActiveTab('metadata')
      setError('Document title must contain 1 to 200 characters.')
      return
    }

    const trimmedDescription = description.trim()
    if (trimmedDescription.length > 5000) {
      setActiveTab('metadata')
      setError('Document description must be 5000 characters or fewer.')
      return
    }

    const serializedEvents = serializeEventDrafts(events)
    if (!serializedEvents.ok) {
      setActiveTab('events')
      setError(serializedEvents.error)
      return
    }

    const serializedTimetable = serializeTimetableDraft(timetable)
    if (!serializedTimetable.ok) {
      setActiveTab('timetable')
      setError(serializedTimetable.error)
      return
    }

    setIsSaving(true)
    try {
      const targetDepts = selectedDepts.includes('All') ? null : selectedDepts
      const targetSems = selectedSems.length === 0 ? null : selectedSems
      const parsedSections = selectedSections.trim()
        ? Array.from(new Set(selectedSections.split(',').map(s => s.trim().toUpperCase()).filter(Boolean)))
        : []
      const targetSecs = parsedSections.length > 0 ? parsedSections : null

      const result = await updateDocumentBundle({
        id: document.id,
        title: trimmedTitle,
        description: trimmedDescription || null,
        category: selectedCategory,
        tracks_completion: tracksCompletion,
        target_departments: targetDepts,
        target_semesters: targetSems,
        target_sections: targetSecs,
        expires_at: expiresAt.trim() || null,
        events: serializedEvents.value,
        timetable: serializedTimetable.value,
      })

      if (!result.success) {
        setError(result.error || 'Failed to update institutional document bundle')
        return
      }

      onClose()
      router.refresh()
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
      aria-labelledby="edit-document-modal-title"
      className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6 animate-in fade-in duration-200"
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-gray-200 max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between bg-gray-50/80 shrink-0">
          <div className="min-w-0 pr-3">
            <h3
              id="edit-document-modal-title"
              className="text-lg font-bold text-gray-900 tracking-tight flex items-center gap-2"
            >
              <span>✏️</span>
              <span className="truncate">Edit Institutional Document</span>
            </h3>
            <p className="text-xs text-gray-500 mt-0.5">
              Update metadata, targeting, academic calendar events, and weekly timetable in one atomic save.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="text-gray-400 hover:text-gray-600 p-1.5 rounded-lg hover:bg-gray-200/60 transition-colors cursor-pointer disabled:opacity-50"
            aria-label="Close edit modal"
          >
            ✕
          </button>
        </div>

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="Edit sections"
          className="px-4 sm:px-6 pt-3 pb-2 border-b border-gray-200 bg-white flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'metadata'}
            onClick={() => setActiveTab('metadata')}
            className={`px-3 sm:px-3.5 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap transition-all cursor-pointer ${
              activeTab === 'metadata'
                ? 'bg-[#176b61] text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-[#edf6f3] bg-white border border-gray-200'
            }`}
          >
            <span className="sm:hidden">📄 Metadata</span>
            <span className="hidden sm:inline">📄 Metadata &amp; Targeting</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'events'}
            onClick={() => setActiveTab('events')}
            className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap transition-all cursor-pointer ${
              activeTab === 'events'
                ? 'bg-[#176b61] text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-[#edf6f3] bg-white border border-gray-200'
            }`}
          >
            <span>📅 Events</span>
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                activeTab === 'events' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
              }`}
            >
              {bundleStatus === 'ready' ? events.length : '…'}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'timetable'}
            onClick={() => setActiveTab('timetable')}
            className={`flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 text-xs font-semibold rounded-full whitespace-nowrap transition-all cursor-pointer ${
              activeTab === 'timetable'
                ? 'bg-[#176b61] text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-[#edf6f3] bg-white border border-gray-200'
            }`}
          >
            <span>🗓️ Timetable</span>
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                activeTab === 'timetable' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
              }`}
            >
              {bundleStatus === 'ready'
                ? timetable
                  ? `${timetable.entries.length} slots`
                  : 'None'
                : '…'}
            </span>
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col flex-1 min-h-0">
          <div className="overflow-y-auto p-6 space-y-6 flex-1">
            {bundleStatus === 'error' && (
              <div
                role="alert"
                className="p-3 bg-amber-50 border border-amber-200 text-amber-900 text-xs rounded-xl flex items-center justify-between gap-3"
              >
                <span>Could not load linked events &amp; timetable: {bundleLoadError}</span>
                <button
                  type="button"
                  onClick={loadBundle}
                  className="px-3 py-1 bg-white border border-amber-300 rounded-lg font-semibold text-amber-900 hover:bg-amber-100 shrink-0 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            {/* TAB 1: METADATA & TARGETING */}
            {activeTab === 'metadata' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-8">
                    <label htmlFor="edit-doc-title" className="block text-xs font-semibold text-gray-700 mb-1">
                      Title *
                    </label>
                    <input
                      id="edit-doc-title"
                      type="text"
                      name="title"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      required
                      className="w-full rounded-xl border border-gray-300 px-3.5 py-2 text-sm text-gray-900 focus:border-[#176b61] outline-none"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label htmlFor="edit-doc-category" className="block text-xs font-semibold text-gray-700 mb-1">
                      Category *
                    </label>
                    <select
                      id="edit-doc-category"
                      value={selectedCategory}
                      onChange={(e) => setSelectedCategory(e.target.value as DocumentCategory)}
                      className="w-full rounded-xl border border-gray-300 px-3.5 py-2 text-sm text-gray-900 focus:border-[#176b61] outline-none bg-white"
                    >
                      <optgroup label="Institute">
                        {ALL_DOCUMENT_CATEGORIES.filter(c => CATEGORY_META[c].group === 'institute').map(c => (
                          <option key={c} value={c}>
                            {CATEGORY_META[c].icon} {CATEGORY_META[c].label}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Study Resources">
                        {ALL_DOCUMENT_CATEGORIES.filter(c => CATEGORY_META[c].group === 'study').map(c => (
                          <option key={c} value={c}>
                            {CATEGORY_META[c].icon} {CATEGORY_META[c].label}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="edit-doc-description" className="block text-xs font-semibold text-gray-700 mb-1">
                    Description
                  </label>
                  <textarea
                    id="edit-doc-description"
                    name="description"
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full rounded-xl border border-gray-300 px-3.5 py-2 text-xs sm:text-sm text-gray-900 focus:border-[#176b61] outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg border border-gray-200 bg-gray-50/60">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="edit_tracks_completion"
                      checked={tracksCompletion}
                      onChange={(e) => setTracksCompletion(e.target.checked)}
                      className="w-4 h-4 text-[#176b61] rounded border-gray-300 focus:ring-[#176b61]"
                    />
                    <label htmlFor="edit_tracks_completion" className="text-xs font-semibold text-gray-800 cursor-pointer">
                      Track Student Completion
                    </label>
                  </div>

                  <div>
                    <label htmlFor="edit-doc-expires" className="block text-xs font-semibold text-gray-700 mb-1">
                      Expiration / Cutoff Date
                    </label>
                    <input
                      id="edit-doc-expires"
                      type="date"
                      name="expires_at"
                      value={expiresAt}
                      onChange={(e) => setExpiresAt(e.target.value)}
                      className="w-full rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-900"
                    />
                  </div>
                </div>

                <div className="space-y-3">
                  <label className="block text-xs font-bold text-gray-900 uppercase tracking-wider">
                    🎯 Academic Profile Targeting
                  </label>
                  <p className="text-[11px] text-gray-500">
                    Targeting changes sync automatically to all linked calendar events and timetables on save.
                  </p>
                  <div>
                    <span className="text-xs font-semibold text-gray-600 block mb-1.5">Departments:</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleDept('All')}
                        className={`px-3 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                          selectedDepts.includes('All')
                            ? 'bg-black text-white border-black'
                            : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                        }`}
                      >
                        All
                      </button>
                      {ALL_DEPTS.map((dept) => (
                        <button
                          key={dept}
                          type="button"
                          onClick={() => toggleDept(dept)}
                          className={`px-3 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                            selectedDepts.includes(dept) && !selectedDepts.includes('All')
                              ? 'bg-[#176b61] text-white border-[#176b61]'
                              : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                          }`}
                        >
                          {dept}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="text-xs font-semibold text-gray-600 block mb-1.5">Semesters:</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {ALL_SEMS.map((sem) => (
                        <button
                          key={sem}
                          type="button"
                          onClick={() => toggleSem(sem)}
                          className={`w-9 h-8 text-xs font-semibold rounded-lg border transition-colors cursor-pointer flex items-center justify-center ${
                            selectedSems.includes(sem)
                              ? 'bg-[#176b61] text-white border-[#176b61]'
                              : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
                          }`}
                        >
                          S{sem}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="edit-doc-sections" className="block text-[11px] font-medium text-gray-600 mb-1">
                      Target Sections (Comma-separated uppercase e.g. A, B — empty means all):
                    </label>
                    <input
                      id="edit-doc-sections"
                      type="text"
                      value={selectedSections}
                      onChange={(e) => setSelectedSections(e.target.value)}
                      className="w-full sm:w-60 rounded-md border border-gray-300 px-2.5 py-1 text-xs uppercase"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: ACADEMIC EVENTS */}
            {activeTab === 'events' && (
              bundleStatus === 'loading' ? (
                <div className="py-12 text-center space-y-2 text-xs text-gray-500">
                  <span className="inline-block w-6 h-6 border-2 border-[#176b61] border-t-transparent rounded-full animate-spin" />
                  <p>Loading linked academic events...</p>
                </div>
              ) : (
                <DocumentEventsEditor
                  events={events}
                  onChange={setEvents}
                  disabled={bundleStatus !== 'ready'}
                  showPersistenceBadges
                />
              )
            )}

            {/* TAB 3: WEEKLY TIMETABLE */}
            {activeTab === 'timetable' && (
              bundleStatus === 'loading' ? (
                <div className="py-12 text-center space-y-2 text-xs text-gray-500">
                  <span className="inline-block w-6 h-6 border-2 border-[#176b61] border-t-transparent rounded-full animate-spin" />
                  <p>Loading linked weekly timetable...</p>
                </div>
              ) : (
                <DocumentTimetableEditor
                  timetable={timetable}
                  docTitle={title}
                  disabled={bundleStatus !== 'ready'}
                  showPersistenceBadge
                  removedSnapshot={removedTimetableSnapshot}
                  onChange={(next) => {
                    if (next) setRemovedTimetableSnapshot(null)
                    setTimetable(next)
                  }}
                  onRemove={() => {
                    if (timetable?.id) setRemovedTimetableSnapshot(timetable)
                    setTimetable(null)
                  }}
                  onUndoRemove={() => {
                    if (!removedTimetableSnapshot) return
                    setTimetable(removedTimetableSnapshot)
                    setRemovedTimetableSnapshot(null)
                  }}
                />
              )
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="mx-6 mb-3 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium shrink-0"
            >
              {error}
            </div>
          )}

          <div className="px-6 py-4 border-t border-gray-200 bg-gray-50/80 flex items-center justify-between gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 text-xs font-semibold text-gray-700 bg-white hover:bg-gray-50 border border-gray-300 rounded-lg shadow-2xs cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving || bundleStatus !== 'ready'}
              className="px-6 py-2 text-xs font-bold text-white bg-[#176b61] hover:bg-[#12564f] rounded-full shadow-md disabled:opacity-50 cursor-pointer transition-all"
            >
              {isSaving ? 'Saving All Changes...' : 'Save All Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
