import type { AcademicEventType } from '@/types/database'
import type {
  BundleEventInput,
  BundleTimetableEntryInput,
  BundleTimetableInput,
  CandidateEvent,
  CandidateTimetable,
} from '@/lib/documents/institutional-types'
import { INSTITUTION_TIME_ZONE_OFFSET } from '@/utils/constants'
import {
  formatInstitutionalInputDate,
  formatInstitutionalInputTime,
  formatTimeInputValue,
} from '@/utils/deadlines'

export interface EventDraft {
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

export interface TimetableSlotDraft {
  clientKey: string
  id: string | null
  day_of_week: number
  start_time: string
  end_time: string
  subject: string
  room: string
  instructor: string
}

export interface TimetableDraft {
  id: string | null
  name: string
  valid_from: string
  valid_until: string
  entries: TimetableSlotDraft[]
}

export const TIMETABLE_DAY_OPTIONS = [
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
  { value: 7, label: 'Sunday' },
] as const

export function nextDraftKey(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

export function toEventDraft(
  ev: CandidateEvent & { id?: string | null },
): EventDraft {
  const allDay = Boolean(ev.all_day)
  return {
    clientKey: ev.id ?? nextDraftKey('ev'),
    id: ev.id ?? null,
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

export function toTimetableDraft(
  tt:
    | (Omit<CandidateTimetable, 'entries'> & {
        id?: string | null
        entries: BundleTimetableEntryInput[]
      })
    | null
    | undefined,
): TimetableDraft | null {
  if (!tt) return null
  return {
    id: tt.id ?? null,
    name: tt.name,
    valid_from: formatInstitutionalInputDate(tt.valid_from),
    valid_until: tt.valid_until ? formatInstitutionalInputDate(tt.valid_until) : '',
    entries: tt.entries.map((slot) => ({
      clientKey: slot.id ?? nextDraftKey('slot'),
      id: slot.id ?? null,
      day_of_week: slot.day_of_week,
      start_time: formatTimeInputValue(slot.start_time) || '09:00',
      end_time: formatTimeInputValue(slot.end_time) || '10:00',
      subject: slot.subject,
      room: slot.room ?? '',
      instructor: slot.instructor ?? '',
    })),
  }
}

export function createEmptyEventDraft(): EventDraft {
  return {
    clientKey: nextDraftKey('ev'),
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

export function createEmptySlotDraft(dayOfWeek = 1): TimetableSlotDraft {
  return {
    clientKey: nextDraftKey('slot'),
    id: null,
    day_of_week: dayOfWeek,
    start_time: '09:00',
    end_time: '10:00',
    subject: '',
    room: '',
    instructor: '',
  }
}

export function createEmptyTimetableDraft(docTitle: string): TimetableDraft {
  return {
    id: null,
    name: `${docTitle.trim() || 'Weekly'} Timetable`.slice(0, 200),
    valid_from: formatInstitutionalInputDate(new Date()),
    valid_until: '',
    entries: [createEmptySlotDraft(1)],
  }
}

export function serializeEventDrafts(
  events: EventDraft[],
): { ok: true; value: BundleEventInput[] } | { ok: false; error: string } {
  const result: BundleEventInput[] = []

  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i]
    const evTitle = ev.title.trim()
    if (!evTitle || evTitle.length > 200) {
      return { ok: false, error: `Event #${i + 1}: Title must contain 1 to 200 characters.` }
    }
    const evDesc = ev.description.trim()
    if (evDesc.length > 2000) {
      return { ok: false, error: `Event "${evTitle}": Notes must be 2000 characters or fewer.` }
    }
    if (!ev.startDate) {
      return { ok: false, error: `Event "${evTitle}": Start date is required.` }
    }
    if (!ev.all_day && !ev.startTime) {
      return { ok: false, error: `Event "${evTitle}": Start time is required for timed events.` }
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
      return {
        ok: false,
        error: `Event "${evTitle}": End date/time cannot precede start date/time.`,
      }
    }

    result.push({
      id: ev.id,
      title: evTitle,
      description: evDesc || null,
      event_type: ev.event_type,
      starts_at: startsAt,
      ends_at: endsAt,
      all_day: ev.all_day,
    })
  }

  return { ok: true, value: result }
}

export function serializeTimetableDraft(
  timetable: TimetableDraft | null,
): { ok: true; value: BundleTimetableInput | null } | { ok: false; error: string } {
  if (!timetable) {
    return { ok: true, value: null }
  }

  const ttName = timetable.name.trim()
  if (!ttName || ttName.length > 200) {
    return { ok: false, error: 'Timetable name must contain 1 to 200 characters.' }
  }
  if (!timetable.valid_from) {
    return { ok: false, error: 'Timetable "Valid From" date is required.' }
  }
  if (timetable.valid_until && timetable.valid_until < timetable.valid_from) {
    return { ok: false, error: 'Timetable "Valid Until" date cannot precede "Valid From".' }
  }
  if (timetable.entries.length < 1 || timetable.entries.length > 500) {
    return { ok: false, error: 'Timetable requires 1 to 500 class slots.' }
  }

  const entries: BundleTimetableEntryInput[] = []
  for (let i = 0; i < timetable.entries.length; i += 1) {
    const slot = timetable.entries[i]
    const subj = slot.subject.trim()
    if (!subj || subj.length > 200) {
      return { ok: false, error: `Timetable slot #${i + 1}: Subject name is required (max 200 chars).` }
    }
    if (!slot.start_time || !slot.end_time || slot.end_time <= slot.start_time) {
      return { ok: false, error: `Timetable slot "${subj}": End time must be after start time.` }
    }
    const room = slot.room.trim()
    if (room.length > 100) {
      return { ok: false, error: `Timetable slot "${subj}": Room must be 100 characters or fewer.` }
    }
    const instructor = slot.instructor.trim()
    if (instructor.length > 200) {
      return { ok: false, error: `Timetable slot "${subj}": Instructor must be 200 characters or fewer.` }
    }

    entries.push({
      id: timetable.id ? slot.id : null,
      day_of_week: slot.day_of_week,
      start_time: slot.start_time,
      end_time: slot.end_time,
      subject: subj,
      room: room || null,
      instructor: instructor || null,
    })
  }

  return {
    ok: true,
    value: {
      id: timetable.id,
      name: ttName,
      valid_from: timetable.valid_from,
      valid_until: timetable.valid_until || null,
      entries,
    },
  }
}
