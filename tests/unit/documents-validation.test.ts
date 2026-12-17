import { describe, expect, it } from 'vitest'
import { chunkText } from '@/lib/documents/chunk-text'
import {
  parseAiInstitutionalMetadata,
  parsePublishDocumentPayload,
  parseUpdateDocumentPayload,
  parseUpdateDocumentBundlePayload,
} from '@/lib/documents/validate-institutional-metadata'
import { validatePdfUpload } from '@/lib/documents/validate-pdf-upload'
import {
  formatInstitutionalInputDate,
  formatInstitutionalInputTime,
  formatTimeInputValue,
} from '@/utils/deadlines'
import { buildMinimalPdfBuffer } from '../helpers/pdf-fixture'

describe('chunkText', () => {
  it('splits words cleanly into bounded chunks and validates maxWords', () => {
    expect(chunkText('  one   two three four five ', 2)).toEqual([
      'one two',
      'three four',
      'five',
    ])
    expect(chunkText('   ', 10)).toEqual([])
    expect(() => chunkText('hello', 0)).toThrow()
    expect(() => chunkText('hello', 1.5)).toThrow()
  })
})

describe('validatePdfUpload', () => {
  it('rejects non-files, wrong MIME types, empty files, and invalid signatures', async () => {
    await expect(validatePdfUpload('not-a-file')).rejects.toThrow('A PDF file is required')

    const txtFile = new File(['hello'], 'notes.txt', { type: 'text/plain' })
    await expect(validatePdfUpload(txtFile)).rejects.toThrow('Only PDF documents are supported')

    const emptyPdf = new File([], 'empty.pdf', { type: 'application/pdf' })
    await expect(validatePdfUpload(emptyPdf)).rejects.toThrow('cannot be empty')

    const fakePdf = new File(['not-really-a-pdf'], 'fake.pdf', { type: 'application/pdf' })
    await expect(validatePdfUpload(fakePdf)).rejects.toThrow('valid PDF signature')
  })

  it('rejects scanned/no-text PDFs with explicit V1 OCR notice and accepts valid PDFs', async () => {
    const blankPdf = new File([new Uint8Array(buildMinimalPdfBuffer(''))], 'scan.pdf', {
      type: 'application/pdf',
    })
    await expect(validatePdfUpload(blankPdf)).rejects.toThrow('require OCR')

    const textPdf = new File(
      [new Uint8Array(buildMinimalPdfBuffer('Syntheus End Semester Exam Notice'))],
      'exam.pdf',
      { type: 'application/pdf' },
    )
    const validated = await validatePdfUpload(textPdf)
    expect(validated.text).toContain('Syntheus End Semester Exam Notice')
    expect(validated.buffer.subarray(0, 5).toString('ascii')).toBe('%PDF-')
  })
})

describe('institutional metadata and publish validation', () => {
  it('normalizes date-only expiry and candidate events for Asia/Kolkata', () => {
    const parsed = parseAiInstitutionalMetadata({
      title: 'Mid-Sem Schedule',
      description: 'Official exam schedule',
      category: 'schedule',
      tracks_completion: false,
      expires_at: '2026-11-30',
      target_departments: ['CSE'],
      target_semesters: [5],
      target_sections: ['a'],
      candidate_events: [
        {
          title: 'DBMS Mid-Sem',
          event_type: 'exam',
          starts_at: '2026-11-15',
          ends_at: '2026-11-15',
          all_day: true,
        },
      ],
      candidate_timetable: {
        name: 'CSE Sem 5',
        valid_from: '2026-08-01',
        valid_until: '2026-12-15',
        entries: [
          {
            day_of_week: 1,
            start_time: '09:00',
            end_time: '10:00',
            subject: 'Operating Systems',
            room: 'CS-101',
            instructor: 'Dr. Rao',
          },
        ],
      },
    })

    expect(parsed.expires_at).toBe('2026-11-30T18:29:59.999Z')
    expect(parsed.candidate_events[0].starts_at).toBe('2026-11-14T18:30:00.000Z')
    expect(parsed.candidate_timetable?.entries[0].subject).toBe('Operating Systems')
  })

  it('rejects reversed dates/times and invalid publish payloads', () => {
    expect(() =>
      parsePublishDocumentPayload({
        documentId: '11111111-1111-4111-8111-111111111111',
        title: 'Bad Event',
        category: 'notice',
        tracks_completion: false,
        target_departments: ['CSE'],
        target_semesters: [5],
        target_sections: ['a'],
        candidate_events: [
          {
            title: 'Invalid Range',
            event_type: 'exam',
            starts_at: '2026-11-20',
            ends_at: '2026-11-19',
            all_day: true,
          },
        ],
      }),
    ).toThrow()

    expect(() =>
      parsePublishDocumentPayload({
        documentId: '11111111-1111-4111-8111-111111111111',
        title: 'Bad Timetable',
        category: 'schedule',
        tracks_completion: false,
        target_departments: null,
        target_semesters: null,
        target_sections: null,
        candidate_timetable: {
          name: 'Broken TT',
          valid_from: '2026-08-01',
          entries: [
            {
              day_of_week: 1,
              start_time: '11:00',
              end_time: '10:00',
              subject: 'Networks',
            },
          ],
        },
      }),
    ).toThrow()
  })

  it('uppercases target_sections on publish payload', () => {
    const published = parsePublishDocumentPayload({
      documentId: '11111111-1111-4111-8111-111111111111',
      title: 'Fee Circular',
      category: 'fees',
      tracks_completion: true,
      target_departments: ['CSE'],
      target_semesters: [5],
      target_sections: ['a', 'b'],
    })

    expect(published.target_sections).toEqual(['A', 'B'])
    expect(published.isDraft).toBe(false)
  })

  it('normalizes update payload expires_at to end-of-day IST and deduplicates sections', () => {
    const updated = parseUpdateDocumentPayload({
      id: '11111111-1111-4111-8111-111111111111',
      title: '  Updated Fee Circular  ',
      description: '   ',
      category: 'fees',
      tracks_completion: false,
      target_departments: ['CSE'],
      target_semesters: [5],
      target_sections: ['a', ' A ', 'b'],
      expires_at: '2026-12-01',
    })

    expect(updated.title).toBe('Updated Fee Circular')
    expect(updated.description).toBeNull()
    expect(updated.target_sections).toEqual(['A', 'B'])
    expect(updated.expires_at).toBe('2026-12-01T18:29:59.999Z')

    const cleared = parseUpdateDocumentPayload({
      id: '11111111-1111-4111-8111-111111111111',
      title: 'No Expiry Notice',
      description: 'Keep forever',
      category: 'notice',
      tracks_completion: true,
      target_departments: null,
      target_semesters: null,
      target_sections: null,
      expires_at: null,
    })

    expect(cleared.description).toBe('Keep forever')
    expect(cleared.expires_at).toBeNull()
  })

  it('validates and normalizes full document bundle payloads and guards ID integrity', () => {
    const docId = '11111111-1111-4111-8111-111111111111'
    const evId = '22222222-2222-4222-8222-222222222222'
    const ttId = '33333333-3333-4333-8333-333333333333'
    const slotId = '44444444-4444-4444-8444-444444444444'

    const valid = parseUpdateDocumentBundlePayload({
      id: docId,
      title: '  Updated Bundle Notice  ',
      description: '  Synced description  ',
      category: 'schedule',
      tracks_completion: true,
      target_departments: ['CSE'],
      target_semesters: [5],
      target_sections: ['a', ' A '],
      expires_at: '2027-03-15',
      events: [
        {
          id: evId,
          title: '  Mid-Sem Exam  ',
          description: '   ',
          event_type: 'exam',
          starts_at: '2027-02-20',
          ends_at: null,
          all_day: true,
        },
        {
          id: null,
          title: 'New Quiz',
          event_type: 'class_event',
          starts_at: '2027-02-25T09:30:00+05:30',
          ends_at: '2027-02-25T10:30:00+05:30',
          all_day: false,
        },
      ],
      timetable: {
        id: ttId,
        name: '  CSE Sem 5  ',
        valid_from: '2027-01-10',
        valid_until: null,
        entries: [
          {
            id: slotId,
            day_of_week: 1,
            start_time: '09:00',
            end_time: '10:00',
            subject: '  Operating Systems  ',
            room: '   ',
            instructor: '  Dr. Rao  ',
          },
        ],
      },
    })

    expect(valid.target_sections).toEqual(['A'])
    expect(valid.events).toHaveLength(2)
    expect(valid.events[0]).toMatchObject({
      id: evId,
      title: 'Mid-Sem Exam',
      description: null,
      starts_at: '2027-02-19T18:30:00.000Z',
    })
    expect(valid.events[1].id).toBeNull()
    expect(valid.timetable).toMatchObject({
      id: ttId,
      name: 'CSE Sem 5',
      valid_until: null,
    })
    expect(valid.timetable?.entries[0]).toMatchObject({
      id: slotId,
      subject: 'Operating Systems',
      room: null,
      instructor: 'Dr. Rao',
    })

    // Empty events [] and timetable null are explicit deletion signals
    const deletions = parseUpdateDocumentBundlePayload({
      id: docId,
      title: 'Cleared Schedule',
      description: null,
      category: 'notice',
      tracks_completion: false,
      target_departments: null,
      target_semesters: null,
      target_sections: null,
      expires_at: null,
      events: [],
      timetable: null,
    })
    expect(deletions.events).toEqual([])
    expect(deletions.timetable).toBeNull()

    // Duplicate event IDs rejected
    expect(() =>
      parseUpdateDocumentBundlePayload({
        id: docId,
        title: 'Dup Event ID',
        category: 'notice',
        tracks_completion: false,
        target_departments: null,
        target_semesters: null,
        target_sections: null,
        events: [
          { id: evId, title: 'One', event_type: 'exam', starts_at: '2027-02-20', all_day: true },
          { id: evId, title: 'Two', event_type: 'exam', starts_at: '2027-02-21', all_day: true },
        ],
        timetable: null,
      }),
    ).toThrow('Duplicate academic event ID')

    // Entry ID without owning timetable ID rejected
    expect(() =>
      parseUpdateDocumentBundlePayload({
        id: docId,
        title: 'Orphan Entry ID',
        category: 'schedule',
        tracks_completion: false,
        target_departments: null,
        target_semesters: null,
        target_sections: null,
        events: [],
        timetable: {
          id: null,
          name: 'New TT',
          valid_from: '2027-01-10',
          entries: [
            {
              id: slotId,
              day_of_week: 1,
              start_time: '09:00',
              end_time: '10:00',
              subject: 'OS',
            },
          ],
        },
      }),
    ).toThrow('Timetable slot IDs cannot be set')
  })

  it('formats institutional dates and times consistently in Asia/Kolkata', () => {
    expect(formatInstitutionalInputDate('2027-02-14T18:30:00.000Z')).toBe('2027-02-15')
    expect(formatInstitutionalInputTime('2027-02-14T18:30:00.000Z')).toBe('00:00')
    expect(formatInstitutionalInputTime('2027-02-15T04:00:00.000Z')).toBe('09:30')
    expect(formatTimeInputValue('09:15:00')).toBe('09:15')
    expect(formatTimeInputValue('invalid')).toBe('')
  })
})
