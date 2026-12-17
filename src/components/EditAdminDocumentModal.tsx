'use client'

import { useState, useEffect, useCallback } from 'react'
import {
  getAdminDocumentBundle,
  updateDocumentBundle,
  type DocumentBundleData,
} from '@/app/admin/actions'
import { getErrorMessage } from '@/utils/errors'
import { useRouter } from 'next/navigation'
import type { AcademicEventType, DocumentCategory } from '@/types/database'
import {
  ACADEMIC_EVENT_TYPES,
  ALL_DOCUMENT_CATEGORIES,
  CATEGORY_META,
  EVENT_TYPE_META,
  INSTITUTION_TIME_ZONE_OFFSET,
} from '@/utils/constants'
import {
  formatInstitutionalInputDate,
  formatInstitutionalInputTime,
  formatTimeInputValue,
} from '@/utils/deadlines'

const ALL_DEPTS = ['CSE', 'ECE', 'ME', 'CE', 'IT']
const ALL_SEMS = [1, 2, 3, 4, 5, 6, 7, 8]
const DAY_OPTIONS = [
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
  { value: 7, label: 'Sunday' },
]

type ModalTab = 'metadata' | 'events' | 'timetable'

interface EventDraft {
  clientKey: string
  id: string | null
  title: string
  description: string
  event_type: AcademicEventType
  all_day: boolean
  startDate: string
  startTime: string
  endDate: string
  endTime: string
}

interface TimetableSlotDraft {
  clientKey: string
  id: string | null
  day_of_week: number
  start_time: string
  end_time: string
  subject: string
  room: string
  instructor: string
}

interface TimetableDraft {
  id: string | null
  name: string
  valid_from: string
  valid_until: string
  entries: TimetableSlotDraft[]
}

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

function nextClientKey(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function toEventDraft(ev: DocumentBundleData['events'][number]): EventDraft {
  const allDay = Boolean(ev.all_day)
  return {
    clientKey: ev.id,
    id: ev.id,
    title: ev.title,
    description: ev.description ?? '',
    event_type: ev.event_type,
    all_day: allDay,
    startDate: formatInstitutionalInputDate(ev.starts_at),
    startTime: allDay ? '09:00' : formatInstitutionalInputTime(ev.starts_at) || '09:00',
    endDate: ev.ends_at ? formatInstitutionalInputDate(ev.ends_at) : '',
    endTime: ev.ends_at && !allDay ? formatInstitutionalInputTime(ev.ends_at) : '',
  }
}

function toTimetableDraft(
  tt: DocumentBundleData['timetable'],
): TimetableDraft | null {
  if (!tt) return null
  return {
    id: tt.id,
    name: tt.name,
    valid_from: formatInstitutionalInputDate(tt.valid_from),
    valid_until: tt.valid_until ? formatInstitutionalInputDate(tt.valid_until) : '',
    entries: tt.entries.map((slot) => ({
      clientKey: slot.id,
      id: slot.id,
      day_of_week: slot.day_of_week,
      start_time: formatTimeInputValue(slot.start_time) || '09:00',
      end_time: formatTimeInputValue(slot.end_time) || '10:00',
      subject: slot.subject,
      room: slot.room ?? '',
      instructor: slot.instructor ?? '',
    })),
  }
}

function createEmptyEventDraft(): EventDraft {
  return {
    clientKey: nextClientKey('ev'),
    id: null,
    title: '',
    description: '',
    event_type: 'exam',
    all_day: true,
    startDate: formatInstitutionalInputDate(new Date()),
    startTime: '09:00',
    endDate: '',
    endTime: '',
  }
}

function createEmptySlotDraft(dayOfWeek = 1): TimetableSlotDraft {
  return {
    clientKey: nextClientKey('slot'),
    id: null,
    day_of_week: dayOfWeek,
    start_time: '09:00',
    end_time: '10:00',
    subject: '',
    room: '',
    instructor: '',
  }
}

function createEmptyTimetableDraft(docTitle: string): TimetableDraft {
  return {
    id: null,
    name: `${docTitle.trim() || 'Weekly'} Timetable`.slice(0, 200),
    valid_from: formatInstitutionalInputDate(new Date()),
    valid_until: '',
    entries: [createEmptySlotDraft(1)],
  }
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

  const updateEventField = <K extends keyof EventDraft>(
    clientKey: string,
    field: K,
    value: EventDraft[K],
  ) => {
    setEvents((prev) =>
      prev.map((ev) => (ev.clientKey === clientKey ? { ...ev, [field]: value } : ev)),
    )
  }

  const removeEvent = (clientKey: string) => {
    setEvents((prev) => prev.filter((ev) => ev.clientKey !== clientKey))
  }

  const addEvent = () => {
    if (events.length >= 200) return
    setEvents((prev) => [...prev, createEmptyEventDraft()])
  }

  const updateSlotField = <K extends keyof TimetableSlotDraft>(
    clientKey: string,
    field: K,
    value: TimetableSlotDraft[K],
  ) => {
    setTimetable((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        entries: prev.entries.map((slot) =>
          slot.clientKey === clientKey ? { ...slot, [field]: value } : slot,
        ),
      }
    })
  }

  const addTimetableSlot = () => {
    setTimetable((prev) => {
      if (!prev || prev.entries.length >= 500) return prev
      const lastDay = prev.entries[prev.entries.length - 1]?.day_of_week ?? 1
      return {
        ...prev,
        entries: [...prev.entries, createEmptySlotDraft(lastDay)],
      }
    })
  }

  const removeTimetableSlot = (clientKey: string) => {
    setTimetable((prev) => {
      if (!prev || prev.entries.length <= 1) return prev
      return {
        ...prev,
        entries: prev.entries.filter((slot) => slot.clientKey !== clientKey),
      }
    })
  }

  const handleRemoveTimetable = () => {
    if (!timetable) return
    if (timetable.id) {
      setRemovedTimetableSnapshot(timetable)
    }
    setTimetable(null)
  }

  const handleUndoRemoveTimetable = () => {
    if (!removedTimetableSnapshot) return
    setTimetable(removedTimetableSnapshot)
    setRemovedTimetableSnapshot(null)
  }

  const handleCreateNewTimetable = () => {
    setRemovedTimetableSnapshot(null)
    setTimetable(createEmptyTimetableDraft(title))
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

    const serializedEvents = []
    for (let i = 0; i < events.length; i += 1) {
      const ev = events[i]
      const evTitle = ev.title.trim()
      if (!evTitle || evTitle.length > 200) {
        setActiveTab('events')
        setError(`Event #${i + 1}: Title must contain 1 to 200 characters.`)
        return
      }
      if (!ev.startDate) {
        setActiveTab('events')
        setError(`Event "${evTitle}": Start date is required.`)
        return
      }
      if (!ev.all_day && !ev.startTime) {
        setActiveTab('events')
        setError(`Event "${evTitle}": Start time is required for timed events.`)
        return
      }

      const startsAt = ev.all_day
        ? `${ev.startDate}T00:00:00${INSTITUTION_TIME_ZONE_OFFSET}`
        : `${ev.startDate}T${ev.startTime}:00${INSTITUTION_TIME_ZONE_OFFSET}`

      let endsAt: string | null = null
      if (ev.all_day) {
        if (ev.endDate) {
          endsAt = `${ev.endDate}T23:59:59.999${INSTITUTION_TIME_ZONE_OFFSET}`
        }
      } else if (ev.endDate || ev.endTime) {
        const resolvedEndDate = ev.endDate || ev.startDate
        const resolvedEndTime = ev.endTime || ev.startTime
        endsAt = `${resolvedEndDate}T${resolvedEndTime}:00${INSTITUTION_TIME_ZONE_OFFSET}`
      }

      if (endsAt && Date.parse(endsAt) < Date.parse(startsAt)) {
        setActiveTab('events')
        setError(`Event "${evTitle}": End date/time cannot precede start date/time.`)
        return
      }

      serializedEvents.push({
        id: ev.id,
        title: evTitle,
        description: ev.description.trim() || null,
        event_type: ev.event_type,
        starts_at: startsAt,
        ends_at: endsAt,
        all_day: ev.all_day,
      })
    }

    let serializedTimetable: {
      id: string | null
      name: string
      valid_from: string
      valid_until: string | null
      entries: Array<{
        id: string | null
        day_of_week: number
        start_time: string
        end_time: string
        subject: string
        room: string | null
        instructor: string | null
      }>
    } | null = null

    if (timetable) {
      const ttName = timetable.name.trim()
      if (!ttName || ttName.length > 200) {
        setActiveTab('timetable')
        setError('Timetable name must contain 1 to 200 characters.')
        return
      }
      if (!timetable.valid_from) {
        setActiveTab('timetable')
        setError('Timetable "Valid From" date is required.')
        return
      }
      if (timetable.valid_until && timetable.valid_until < timetable.valid_from) {
        setActiveTab('timetable')
        setError('Timetable "Valid Until" date cannot precede "Valid From".')
        return
      }
      if (timetable.entries.length < 1 || timetable.entries.length > 500) {
        setActiveTab('timetable')
        setError('Timetable requires at least 1 class slot (or remove the timetable).')
        return
      }

      const serializedEntries = []
      for (let i = 0; i < timetable.entries.length; i += 1) {
        const slot = timetable.entries[i]
        const subj = slot.subject.trim()
        if (!subj || subj.length > 200) {
          setActiveTab('timetable')
          setError(`Timetable slot #${i + 1}: Subject name is required (max 200 chars).`)
          return
        }
        if (!slot.start_time || !slot.end_time || slot.end_time <= slot.start_time) {
          setActiveTab('timetable')
          setError(`Timetable slot "${subj}": End time must be after start time.`)
          return
        }
        serializedEntries.push({
          id: timetable.id ? slot.id : null,
          day_of_week: slot.day_of_week,
          start_time: slot.start_time,
          end_time: slot.end_time,
          subject: subj,
          room: slot.room.trim() || null,
          instructor: slot.instructor.trim() || null,
        })
      }

      serializedTimetable = {
        id: timetable.id,
        name: ttName,
        valid_from: timetable.valid_from,
        valid_until: timetable.valid_until || null,
        entries: serializedEntries,
      }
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
        events: serializedEvents,
        timetable: serializedTimetable,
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
                {/* Title and Category */}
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

                {/* Description */}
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

                {/* Completion Tracking & Expiration */}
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

                {/* Audience Targeting */}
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
              <div className="space-y-4">
                {bundleStatus === 'loading' ? (
                  <div className="py-12 text-center space-y-2 text-xs text-gray-500">
                    <span className="inline-block w-6 h-6 border-2 border-[#176b61] border-t-transparent rounded-full animate-spin" />
                    <p>Loading linked academic events...</p>
                  </div>
                ) : (
                  <>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-bold text-gray-900">
                          Linked Academic Events ({events.length})
                        </h4>
                        <p className="text-[11px] text-gray-500">
                          Add, edit, or remove exam dates and deadlines (timestamps in IST / Asia/Kolkata).
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={addEvent}
                        disabled={events.length >= 200 || bundleStatus !== 'ready'}
                        className="px-3.5 py-1.5 bg-[#edf6f3] hover:bg-[#dceee9] text-[#176b61] border border-[#cce5df] rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 self-start sm:self-auto"
                      >
                        + Add Event
                      </button>
                    </div>

                    {events.length === 0 ? (
                      <div className="p-8 text-center rounded-xl border border-dashed border-gray-300 bg-gray-50/50 space-y-2">
                        <p className="text-xs font-semibold text-gray-700">No academic events linked</p>
                        <p className="text-[11px] text-gray-500">
                          Add calendar milestones so targeted students see them on their Academic Calendar.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {events.map((ev, index) => (
                          <div
                            key={ev.clientKey}
                            className="p-4 rounded-xl border border-gray-200 bg-gray-50/40 space-y-3"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] font-bold text-gray-700">
                                  Event #{index + 1}
                                </span>
                                <span
                                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                                    ev.id
                                      ? 'bg-[#edf6f3] text-[#176b61] border border-[#cce5df]'
                                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                                  }`}
                                >
                                  {ev.id ? 'Existing' : 'New'}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => removeEvent(ev.clientKey)}
                                className="text-xs font-semibold text-red-600 hover:text-red-800 hover:bg-red-50 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                              >
                                Remove Event
                              </button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                              <div className="sm:col-span-7">
                                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                                  Event Title *
                                </label>
                                <input
                                  type="text"
                                  aria-label={`Event ${index + 1} title`}
                                  value={ev.title}
                                  onChange={(e) => updateEventField(ev.clientKey, 'title', e.target.value)}
                                  placeholder="e.g. Operating Systems Mid-Sem Exam"
                                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-900 focus:border-[#176b61] outline-none"
                                />
                              </div>

                              <div className="sm:col-span-5">
                                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                                  Event Type *
                                </label>
                                <select
                                  aria-label={`Event ${index + 1} type`}
                                  value={ev.event_type}
                                  onChange={(e) =>
                                    updateEventField(
                                      ev.clientKey,
                                      'event_type',
                                      e.target.value as AcademicEventType,
                                    )
                                  }
                                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-900 focus:border-[#176b61] outline-none"
                                >
                                  {ACADEMIC_EVENT_TYPES.map((t) => (
                                    <option key={t} value={t}>
                                      {EVENT_TYPE_META[t].icon} {EVENT_TYPE_META[t].label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                id={`event-allday-${ev.clientKey}`}
                                checked={ev.all_day}
                                onChange={(e) => updateEventField(ev.clientKey, 'all_day', e.target.checked)}
                                className="w-3.5 h-3.5 text-[#176b61] rounded border-gray-300 focus:ring-[#176b61]"
                              />
                              <label
                                htmlFor={`event-allday-${ev.clientKey}`}
                                className="text-xs font-medium text-gray-700 cursor-pointer"
                              >
                                All-day milestone
                              </label>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                              <div>
                                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                                  Start Date *
                                </label>
                                <input
                                  type="date"
                                  aria-label={`Event ${index + 1} start date`}
                                  value={ev.startDate}
                                  onChange={(e) => updateEventField(ev.clientKey, 'startDate', e.target.value)}
                                  className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                                />
                              </div>

                              {!ev.all_day && (
                                <div>
                                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                                    Start Time (IST) *
                                  </label>
                                  <input
                                    type="time"
                                    aria-label={`Event ${index + 1} start time`}
                                    value={ev.startTime}
                                    onChange={(e) => updateEventField(ev.clientKey, 'startTime', e.target.value)}
                                    className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                                  />
                                </div>
                              )}

                              <div>
                                <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                                  End Date (optional)
                                </label>
                                <input
                                  type="date"
                                  aria-label={`Event ${index + 1} end date`}
                                  value={ev.endDate}
                                  onChange={(e) => updateEventField(ev.clientKey, 'endDate', e.target.value)}
                                  className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                                />
                              </div>

                              {!ev.all_day && (
                                <div>
                                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                                    End Time (IST)
                                  </label>
                                  <input
                                    type="time"
                                    aria-label={`Event ${index + 1} end time`}
                                    value={ev.endTime}
                                    onChange={(e) => updateEventField(ev.clientKey, 'endTime', e.target.value)}
                                    className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                                  />
                                </div>
                              )}
                            </div>

                            <div>
                              <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                                Event Notes (optional)
                              </label>
                              <input
                                type="text"
                                aria-label={`Event ${index + 1} description`}
                                value={ev.description}
                                onChange={(e) => updateEventField(ev.clientKey, 'description', e.target.value)}
                                placeholder="Hall, instructions, or cutoff details..."
                                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-900 focus:border-[#176b61] outline-none"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* TAB 3: WEEKLY TIMETABLE */}
            {activeTab === 'timetable' && (
              <div className="space-y-4">
                {bundleStatus === 'loading' ? (
                  <div className="py-12 text-center space-y-2 text-xs text-gray-500">
                    <span className="inline-block w-6 h-6 border-2 border-[#176b61] border-t-transparent rounded-full animate-spin" />
                    <p>Loading linked weekly timetable...</p>
                  </div>
                ) : !timetable ? (
                  <div className="space-y-3">
                    {removedTimetableSnapshot && (
                      <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900">
                        <span>
                          Timetable &ldquo;{removedTimetableSnapshot.name}&rdquo; will be deleted when you save changes.
                        </span>
                        <button
                          type="button"
                          onClick={handleUndoRemoveTimetable}
                          className="px-3 py-1 bg-white border border-amber-300 rounded-lg font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer self-start sm:self-auto"
                        >
                          Undo Remove
                        </button>
                      </div>
                    )}

                    <div className="p-8 text-center rounded-xl border border-dashed border-gray-300 bg-gray-50/50 space-y-3">
                      <p className="text-xs font-semibold text-gray-700">
                        No weekly timetable attached to this document
                      </p>
                      <p className="text-[11px] text-gray-500 max-w-md mx-auto">
                        Create a structured weekly schedule to populate targeted students&apos; Weekly Timetable tab.
                      </p>
                      <button
                        type="button"
                        onClick={handleCreateNewTimetable}
                        disabled={bundleStatus !== 'ready'}
                        className="px-4 py-2 bg-[#176b61] hover:bg-[#12564f] text-white text-xs font-semibold rounded-full shadow-2xs cursor-pointer disabled:opacity-50"
                      >
                        + Create Weekly Timetable
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Timetable Header Controls */}
                    <div className="p-4 rounded-xl border border-gray-200 bg-gray-50/50 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-bold text-gray-900">Timetable Header</h4>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                              timetable.id
                                ? 'bg-[#edf6f3] text-[#176b61] border border-[#cce5df]'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {timetable.id ? 'Existing' : 'New'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={handleRemoveTimetable}
                          className="text-xs font-semibold text-red-600 hover:text-red-800 hover:bg-red-50 px-2.5 py-1 rounded-lg whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                        >
                          Remove Timetable
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-6">
                          <label htmlFor="edit-tt-name" className="block text-[11px] font-semibold text-gray-700 mb-1">
                            Schedule Name *
                          </label>
                          <input
                            id="edit-tt-name"
                            type="text"
                            value={timetable.name}
                            onChange={(e) =>
                              setTimetable((prev) => (prev ? { ...prev, name: e.target.value } : prev))
                            }
                            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs text-gray-900 focus:border-[#176b61] outline-none"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label htmlFor="edit-tt-from" className="block text-[11px] font-semibold text-gray-700 mb-1">
                            Valid From *
                          </label>
                          <input
                            id="edit-tt-from"
                            type="date"
                            value={timetable.valid_from}
                            onChange={(e) =>
                              setTimetable((prev) => (prev ? { ...prev, valid_from: e.target.value } : prev))
                            }
                            className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                          />
                        </div>

                        <div className="sm:col-span-3">
                          <label htmlFor="edit-tt-until" className="block text-[11px] font-semibold text-gray-700 mb-1">
                            Valid Until
                          </label>
                          <input
                            id="edit-tt-until"
                            type="date"
                            value={timetable.valid_until}
                            onChange={(e) =>
                              setTimetable((prev) => (prev ? { ...prev, valid_until: e.target.value } : prev))
                            }
                            className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Timetable Slots */}
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold text-gray-900 uppercase tracking-wider">
                          Class Slots ({timetable.entries.length})
                        </h4>
                        <p className="text-[11px] text-gray-500">
                          At least 1 slot is required while a timetable is attached.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={addTimetableSlot}
                        disabled={timetable.entries.length >= 500}
                        className="px-3.5 py-1.5 bg-[#edf6f3] hover:bg-[#dceee9] text-[#176b61] border border-[#cce5df] rounded-full text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        + Add Slot
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {timetable.entries.map((slot, index) => (
                        <div
                          key={slot.clientKey}
                          className="p-3.5 rounded-xl border border-gray-200 bg-white space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-gray-700">
                              Slot #{index + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => removeTimetableSlot(slot.clientKey)}
                              disabled={timetable.entries.length <= 1}
                              title={
                                timetable.entries.length <= 1
                                  ? 'At least one slot is required. Use Remove Timetable above to delete the whole schedule.'
                                  : 'Remove slot'
                              }
                              className="text-xs font-semibold text-red-600 hover:text-red-800 hover:bg-red-50 px-2 py-0.5 rounded transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              Remove Slot
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                            <div className="sm:col-span-4">
                              <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                                Day *
                              </label>
                              <select
                                aria-label={`Slot ${index + 1} day`}
                                value={slot.day_of_week}
                                onChange={(e) =>
                                  updateSlotField(slot.clientKey, 'day_of_week', Number(e.target.value))
                                }
                                className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                              >
                                {DAY_OPTIONS.map((d) => (
                                  <option key={d.value} value={d.value}>
                                    {d.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="sm:col-span-4">
                              <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                                Start Time *
                              </label>
                              <input
                                type="time"
                                aria-label={`Slot ${index + 1} start time`}
                                value={slot.start_time}
                                onChange={(e) =>
                                  updateSlotField(slot.clientKey, 'start_time', e.target.value)
                                }
                                className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                              />
                            </div>

                            <div className="sm:col-span-4">
                              <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                                End Time *
                              </label>
                              <input
                                type="time"
                                aria-label={`Slot ${index + 1} end time`}
                                value={slot.end_time}
                                onChange={(e) =>
                                  updateSlotField(slot.clientKey, 'end_time', e.target.value)
                                }
                                className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                            <div className="sm:col-span-5">
                              <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                                Subject *
                              </label>
                              <input
                                type="text"
                                aria-label={`Slot ${index + 1} subject`}
                                value={slot.subject}
                                onChange={(e) =>
                                  updateSlotField(slot.clientKey, 'subject', e.target.value)
                                }
                                placeholder="e.g. Operating Systems"
                                className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                              />
                            </div>

                            <div className="sm:col-span-3">
                              <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                                Room
                              </label>
                              <input
                                type="text"
                                aria-label={`Slot ${index + 1} room`}
                                value={slot.room}
                                onChange={(e) =>
                                  updateSlotField(slot.clientKey, 'room', e.target.value)
                                }
                                placeholder="e.g. CS-204"
                                className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                              />
                            </div>

                            <div className="sm:col-span-4">
                              <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                                Instructor
                              </label>
                              <input
                                type="text"
                                aria-label={`Slot ${index + 1} instructor`}
                                value={slot.instructor}
                                onChange={(e) =>
                                  updateSlotField(slot.clientKey, 'instructor', e.target.value)
                                }
                                placeholder="e.g. Dr. Kavita Rao"
                                className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900"
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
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
