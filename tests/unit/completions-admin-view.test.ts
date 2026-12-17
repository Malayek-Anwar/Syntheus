import { describe, expect, it } from 'vitest'
import {
  filterAdminCompletions,
  mapAdminCompletionRows,
  type RawCompletionJoinRow,
} from '@/lib/completions/admin-view'

describe('admin completion mapping and filtering', () => {
  const sampleRows: RawCompletionJoinRow[] = [
    {
      id: 'c1',
      student_id: 's1',
      document_id: 'd1',
      document_title: 'Semester 5 Fee Circular',
      completed_at: '2026-12-17T10:00:00.000Z',
      verified_by: null,
      verified_at: null,
      students: {
        roll_number: '22CSE001',
        institutional_name: 'Aarav Sharma',
        display_name: 'Aarav',
        department: 'CSE',
        semester: 5,
        section: 'A',
      },
    },
    {
      id: 'c2',
      student_id: 's2',
      document_id: null,
      document_title: 'Archived Hostel Form',
      completed_at: '2026-12-16T08:30:00.000Z',
      verified_by: 'admin-1',
      verified_at: '2026-12-16T09:00:00.000Z',
      students: [
        {
          roll_number: '22ECE014',
          institutional_name: 'Priya Nair',
          display_name: null,
          department: 'ECE',
          semester: 3,
          section: null,
        },
      ],
    },
  ]

  it('maps Supabase completion + student join rows cleanly including null document_id history', () => {
    const mapped = mapAdminCompletionRows(sampleRows)

    expect(mapped).toHaveLength(2)
    expect(mapped[0]).toEqual({
      id: 'c1',
      student_id: 's1',
      document_id: 'd1',
      document_title: 'Semester 5 Fee Circular',
      completed_at: '2026-12-17T10:00:00.000Z',
      verified_by: null,
      verified_at: null,
      is_verified: false,
      student_name: 'Aarav Sharma',
      roll_number: '22CSE001',
      department: 'CSE',
      semester: 5,
      section: 'A',
    })
    expect(mapped[1].document_id).toBeNull()
    expect(mapped[1].is_verified).toBe(true)
    expect(mapped[1].student_name).toBe('Priya Nair')
  })

  it('computes tab counts and filters by pending/verified tab and search query', () => {
    const items = mapAdminCompletionRows(sampleRows)

    const pendingRes = filterAdminCompletions(items, 'pending', '')
    expect(pendingRes.counts).toEqual({ pending: 1, verified: 1, all: 2 })
    expect(pendingRes.filtered.map((item) => item.id)).toEqual(['c1'])

    const verifiedRes = filterAdminCompletions(items, 'verified', '')
    expect(verifiedRes.filtered.map((item) => item.id)).toEqual(['c2'])

    const searchByRoll = filterAdminCompletions(items, 'all', '22ece014')
    expect(searchByRoll.filtered.map((item) => item.id)).toEqual(['c2'])

    const searchByTitle = filterAdminCompletions(items, 'all', 'fee circular')
    expect(searchByTitle.filtered.map((item) => item.id)).toEqual(['c1'])
  })
})
