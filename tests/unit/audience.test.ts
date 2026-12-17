import { describe, expect, it } from 'vitest'
import {
  isAudienceVisibleToStudent,
  isDocumentVisibleToStudent,
  normalizeAudience,
  normalizeSection,
} from '@/utils/audience'

describe('normalizeSection', () => {
  it('trims and uppercases non-empty sections', () => {
    expect(normalizeSection(' a ')).toBe('A')
    expect(normalizeSection('b1')).toBe('B1')
  })

  it('returns null for blank or missing sections', () => {
    expect(normalizeSection('')).toBeNull()
    expect(normalizeSection('   ')).toBeNull()
    expect(normalizeSection(null)).toBeNull()
    expect(normalizeSection(undefined)).toBeNull()
  })
})

describe('normalizeAudience', () => {
  it('normalizes aliases, odd/even semesters, and uppercase unique sections', () => {
    expect(
      normalizeAudience(['computer science', 'CSE', 'ECE'], 'odd', ' a , b , A '),
    ).toEqual({
      target_departments: ['CSE', 'ECE'],
      target_semesters: [1, 3, 5, 7],
      target_sections: ['A', 'B'],
    })

    expect(normalizeAudience('all', 'even', 'all')).toEqual({
      target_departments: null,
      target_semesters: [2, 4, 6, 8],
      target_sections: null,
    })
  })

  it('treats All / empty values as universal NULL targeting', () => {
    expect(normalizeAudience('All', 'All', '')).toEqual({
      target_departments: null,
      target_semesters: null,
      target_sections: null,
    })
  })
})

describe('isDocumentVisibleToStudent', () => {
  it('allows matching department, semester, and section with case-insensitive section matching', () => {
    expect(
      isDocumentVisibleToStudent(
        {
          target_departments: ['CSE'],
          target_semesters: [5],
          target_sections: ['A'],
        },
        { department: 'cse', semester: 5, section: 'a' },
      ),
    ).toBe(true)
  })

  it('enforces strict student NULL non-bypass rule on targeted dimensions', () => {
    expect(
      isDocumentVisibleToStudent(
        { target_departments: ['CSE'], target_semesters: null, target_sections: null },
        { department: null, semester: 5, section: 'A' },
      ),
    ).toBe(false)

    expect(
      isDocumentVisibleToStudent(
        { target_departments: null, target_semesters: [5], target_sections: null },
        { department: 'CSE', semester: null, section: 'A' },
      ),
    ).toBe(false)

    expect(
      isDocumentVisibleToStudent(
        { target_departments: null, target_semesters: null, target_sections: ['A'] },
        { department: 'CSE', semester: 5, section: null },
      ),
    ).toBe(false)
  })

  it('matches universal NULL targets even when student section is NULL', () => {
    expect(
      isDocumentVisibleToStudent(
        { target_departments: null, target_semesters: null, target_sections: null },
        { department: 'CSE', semester: 5, section: null },
      ),
    ).toBe(true)

    expect(
      isAudienceVisibleToStudent(
        { target_departments: ['ECE'], target_semesters: [3] },
        'CSE',
        3,
        null,
      ),
    ).toBe(false)
  })
})
