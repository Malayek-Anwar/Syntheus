import { describe, expect, it } from 'vitest'
import {
  formatInstitutionalDate,
  formatInstitutionalInputDate,
  getInstitutionalWeekday,
  isNoticeActive,
  isNoticeArchived,
  isNoticeDeadlinePassed,
  safeDateInputValue,
  safeIsoDate,
} from '@/utils/deadlines'
import {
  ACADEMIC_EVENT_TYPES,
  ALL_DOCUMENT_CATEGORIES,
  generatePersonalizedSuggestions,
  MAX_PDF_UPLOAD_SIZE_BYTES,
} from '@/utils/constants'

describe('deadlines utilities', () => {
  it('handles ISO parsing and input date extraction safely', () => {
    expect(safeIsoDate(null)).toBeNull()
    expect(safeIsoDate('not-a-date')).toBeNull()
    expect(safeIsoDate('2026-10-08T10:00:00Z')).toBe('2026-10-08T10:00:00.000Z')
    expect(safeDateInputValue('2026-10-08T10:00:00Z')).toBe('2026-10-08')
    expect(safeDateInputValue('invalid')).toBe('')
  })

  it('treats date-only deadlines as active through end of day', () => {
    const midday = new Date(2026, 9, 8, 12, 0, 0)
    const nextDay = new Date(2026, 9, 9, 0, 1, 0)
    expect(isNoticeDeadlinePassed('2026-10-08', midday)).toBe(false)
    expect(isNoticeDeadlinePassed('2026-10-08', nextDay)).toBe(true)
  })

  it('determines active vs archived status accurately', () => {
    const now = new Date('2026-10-10T12:00:00.000Z')
    expect(isNoticeActive({ is_archived: true }, now)).toBe(false)
    expect(isNoticeArchived({ is_archived: true }, now)).toBe(true)
    expect(isNoticeActive({ starts_at: '2026-10-11T00:00:00Z' }, now)).toBe(false)
    expect(
      isNoticeActive({ starts_at: '2026-10-01T00:00:00Z', deadline: '2026-10-20T00:00:00Z' }, now),
    ).toBe(true)
  })

  it('formats dates in the institutional timezone deterministically', () => {
    expect(
      formatInstitutionalDate('2026-10-08T18:30:00.000Z', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }),
    ).toBe('9 Oct 2026')
    expect(formatInstitutionalInputDate('2026-12-01T18:29:59.999Z')).toBe('2026-12-01')
    expect(formatInstitutionalInputDate('2026-12-01T18:30:00.000Z')).toBe('2026-12-02')
    // 2026-12-13 is a Sunday in Asia/Kolkata -> ISO weekday 7
    expect(getInstitutionalWeekday(new Date('2026-12-13T10:00:00.000Z'))).toBe(7)
    // 2026-12-14 is Monday in IST (starts 2026-12-13T18:30:00Z) -> weekday 1
    expect(getInstitutionalWeekday(new Date('2026-12-13T19:00:00.000Z'))).toBe(1)
  })
})

describe('canonical constants and suggestions', () => {
  it('retains the 16 canonical document categories, 10 event types, and 25 MiB cap', () => {
    expect(ALL_DOCUMENT_CATEGORIES).toHaveLength(16)
    expect(ACADEMIC_EVENT_TYPES).toHaveLength(10)
    expect(MAX_PDF_UPLOAD_SIZE_BYTES).toBe(25 * 1024 * 1024)
  })

  it('caps personalized suggestions at 4 unique prompts', () => {
    const suggestions = generatePersonalizedSuggestions({
      department: 'CSE',
      semester: 5,
      personalDocuments: [{ title: 'OS Notes.pdf' }],
      institutionalDocuments: [{ title: 'Fee Circular', category: 'fees' }],
      upcomingEvents: [{ title: 'End Sem Exam' }],
    })
    expect(suggestions).toHaveLength(4)
    expect(new Set(suggestions.map((s) => s.query)).size).toBe(4)
  })
})
