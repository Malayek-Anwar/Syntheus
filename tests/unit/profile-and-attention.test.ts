import { describe, expect, it } from 'vitest'
import {
  normalizeDisplayName,
  sanitizeSafeRedirectPath,
  validateNewPassword,
} from '@/lib/auth/password-validation'
import { countPendingAttentionDocuments } from '@/lib/completions/attention-count'
import {
  serializeEventDrafts,
  serializeTimetableDraft,
  type EventDraft,
  type TimetableDraft,
} from '@/lib/documents/bundle-editor'
import {
  normalizeUniqueStudentIds,
  parseAdminStudentUpdatePayload,
} from '@/lib/admin/student-validation'

describe('admin student validation and bulk helpers', () => {
  it('normalizes and validates student academic claim edits', () => {
    const valid = parseAdminStudentUpdatePayload({
      studentId: '11111111-1111-4111-8111-111111111111',
      institutional_name: '  Aarav Sharma  ',
      roll_number: '  22cse042 ',
      department: 'CSE',
      semester: '5',
      section: '  b ',
    })
    expect(valid).toEqual({
      studentId: '11111111-1111-4111-8111-111111111111',
      institutional_name: 'Aarav Sharma',
      roll_number: '22CSE042',
      department: 'CSE',
      semester: 5,
      section: 'B',
    })

    expect(() =>
      parseAdminStudentUpdatePayload({
        studentId: '11111111-1111-4111-8111-111111111111',
        institutional_name: 'Bad Sem',
        roll_number: '22CSE042',
        department: 'CSE',
        semester: 9,
      }),
    ).toThrow()
  })

  it('deduplicates and guards bulk student selection lists', () => {
    const id1 = '11111111-1111-4111-8111-111111111111'
    const id2 = '22222222-2222-4222-8222-222222222222'
    expect(normalizeUniqueStudentIds([id1, ` ${id1} `, id2])).toEqual([id1, id2])
    expect(() => normalizeUniqueStudentIds([])).toThrow('Select at least one student')
    expect(() => normalizeUniqueStudentIds(['not-a-uuid'])).toThrow('invalid student ID')
  })
})

describe('password recovery and display name validation', () => {
  it('validates new password strength and confirmation equality', () => {
    expect(validateNewPassword('12345', '12345')).toEqual({
      valid: false,
      error: 'Password must contain at least 6 characters.',
    })
    expect(validateNewPassword('secret12', 'mismatch')).toEqual({
      valid: false,
      error: 'Passwords do not match.',
    })
    expect(validateNewPassword('secret12', 'secret12')).toEqual({
      valid: true,
      password: 'secret12',
    })
  })

  it('prevents open redirects in callback next paths', () => {
    expect(sanitizeSafeRedirectPath('/reset-password')).toBe('/reset-password')
    expect(sanitizeSafeRedirectPath('/student/profile?saved=1')).toBe('/student/profile?saved=1')
    expect(sanitizeSafeRedirectPath('https://evil.example/phish')).toBe('/reset-password')
    expect(sanitizeSafeRedirectPath('//evil.example/phish')).toBe('/reset-password')
    expect(sanitizeSafeRedirectPath('/\\evil.example')).toBe('/reset-password')
    expect(sanitizeSafeRedirectPath(null, '/student')).toBe('/student')
  })

  it('trims and bounds student display names', () => {
    expect(normalizeDisplayName('   ')).toEqual({
      valid: false,
      error: 'Display name must contain 1 to 100 characters.',
    })
    expect(normalizeDisplayName('a'.repeat(101))).toEqual({
      valid: false,
      error: 'Display name must contain 1 to 100 characters.',
    })
    expect(normalizeDisplayName('  Aarav Sharma  ')).toEqual({
      valid: true,
      displayName: 'Aarav Sharma',
    })
  })
})

describe('countPendingAttentionDocuments', () => {
  const now = new Date('2026-12-17T12:00:00.000Z')
  const student = { department: 'CSE', semester: 5, section: 'A' }

  it('counts only active, targeted, incomplete completion-tracked documents', () => {
    const docs = [
      // Matches and incomplete -> count (1)
      {
        id: 'doc-due',
        tracks_completion: true,
        expires_at: '2026-12-20T00:00:00.000Z',
        target_departments: ['CSE'],
        target_semesters: [5],
        target_sections: ['A'],
      },
      // Universal target, no expiry -> count (2)
      {
        id: 'doc-universal',
        tracks_completion: true,
        expires_at: null,
        target_departments: null,
        target_semesters: null,
        target_sections: null,
      },
      // Already completed -> skip
      {
        id: 'doc-done',
        tracks_completion: true,
        expires_at: '2026-12-20T00:00:00.000Z',
        target_departments: ['CSE'],
        target_semesters: [5],
        target_sections: ['A'],
      },
      // Expired -> skip
      {
        id: 'doc-expired',
        tracks_completion: true,
        expires_at: '2026-12-16T00:00:00.000Z',
        target_departments: ['CSE'],
        target_semesters: [5],
        target_sections: ['A'],
      },
      // Wrong department -> skip
      {
        id: 'doc-ece',
        tracks_completion: true,
        expires_at: null,
        target_departments: ['ECE'],
        target_semesters: [5],
        target_sections: ['A'],
      },
      // Not tracking completion -> skip
      {
        id: 'doc-info',
        tracks_completion: false,
        expires_at: null,
        target_departments: null,
        target_semesters: null,
        target_sections: null,
      },
    ]

    const completed = new Set(['doc-done'])
    expect(countPendingAttentionDocuments(docs, completed, student, now)).toBe(2)
  })
})

describe('shared bundle editor serializers', () => {
  it('serializes event drafts cleanly in Asia/Kolkata and rejects inverted ranges', () => {
    const valid: EventDraft[] = [
      {
        clientKey: 'e1',
        id: null,
        title: '  Mid-Sem Exam  ',
        description: '  Main Hall  ',
        event_type: 'exam',
        all_day: false,
        startDate: '2027-02-22',
        startTime: '09:30',
        endDate: '2027-02-22',
        endTime: '11:30',
      },
    ]

    expect(serializeEventDrafts(valid)).toEqual({
      ok: true,
      value: [
        {
          id: null,
          title: 'Mid-Sem Exam',
          description: 'Main Hall',
          event_type: 'exam',
          starts_at: '2027-02-22T09:30:00+05:30',
          ends_at: '2027-02-22T11:30:00+05:30',
          all_day: false,
        },
      ],
    })

    const bad = serializeEventDrafts([
      {
        ...valid[0],
        startTime: '14:00',
        endTime: '13:00',
      },
    ])
    expect(bad.ok).toBe(false)
  })

  it('clears slot IDs when header ID is null and preserves them when editing existing timetable', () => {
    const baseTt: TimetableDraft = {
      id: null,
      name: '  CSE Schedule  ',
      valid_from: '2027-01-10',
      valid_until: '',
      entries: [
        {
          clientKey: 's1',
          id: '44444444-4444-4444-8444-444444444444',
          day_of_week: 1,
          start_time: '09:00',
          end_time: '10:00',
          subject: '  OS  ',
          room: ' ',
          instructor: ' Dr. Rao ',
        },
      ],
    }

    const createdRes = serializeTimetableDraft(baseTt)
    expect(createdRes.ok).toBe(true)
    if (createdRes.ok) {
      expect(createdRes.value?.entries[0].id).toBeNull()
      expect(createdRes.value?.entries[0].room).toBeNull()
    }

    const updatedRes = serializeTimetableDraft({
      ...baseTt,
      id: '33333333-3333-4333-8333-333333333333',
    })
    expect(updatedRes.ok).toBe(true)
    if (updatedRes.ok) {
      expect(updatedRes.value?.entries[0].id).toBe('44444444-4444-4444-8444-444444444444')
    }
  })
})
