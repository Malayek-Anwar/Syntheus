export type CompletionFilterTab = 'pending' | 'verified' | 'all'

export type RawCompletionStudentInfo = {
  roll_number: string | null
  institutional_name: string | null
  display_name: string | null
  department: string | null
  semester: number | null
  section: string | null
}

export type RawCompletionJoinRow = {
  id: string
  student_id: string
  document_id: string | null
  document_title: string
  completed_at: string
  verified_by: string | null
  verified_at: string | null
  students?: RawCompletionStudentInfo | RawCompletionStudentInfo[] | null
}

export type AdminCompletionItem = {
  id: string
  student_id: string
  document_id: string | null
  document_title: string
  completed_at: string
  verified_by: string | null
  verified_at: string | null
  is_verified: boolean
  student_name: string
  roll_number: string | null
  department: string | null
  semester: number | null
  section: string | null
}

function resolveJoinedStudent(
  students: RawCompletionJoinRow['students'],
): RawCompletionStudentInfo | null {
  if (!students) return null
  return Array.isArray(students) ? (students[0] ?? null) : students
}

/**
 * Normalizes document_completions + joined student metadata rows for the admin
 * completion review UI, keeping preserved titles when source documents were deleted.
 */
export function mapAdminCompletionRows(
  rows: RawCompletionJoinRow[],
): AdminCompletionItem[] {
  return rows.map((row) => {
    const student = resolveJoinedStudent(row.students)
    return {
      id: row.id,
      student_id: row.student_id,
      document_id: row.document_id ?? null,
      document_title: row.document_title,
      completed_at: row.completed_at,
      verified_by: row.verified_by ?? null,
      verified_at: row.verified_at ?? null,
      is_verified: Boolean(row.verified_at || row.verified_by),
      student_name:
        student?.institutional_name || student?.display_name || 'Student Record',
      roll_number: student?.roll_number ?? null,
      department: student?.department ?? null,
      semester: student?.semester ?? null,
      section: student?.section ?? null,
    }
  })
}

/**
 * Computes tab counts and filters admin completion records by status tab and
 * student/document keyword query.
 */
export function filterAdminCompletions(
  items: AdminCompletionItem[],
  activeTab: CompletionFilterTab,
  searchQuery: string,
): {
  counts: { pending: number; verified: number; all: number }
  filtered: AdminCompletionItem[]
} {
  let pending = 0
  let verified = 0

  for (const item of items) {
    if (item.is_verified) verified += 1
    else pending += 1
  }

  const q = searchQuery.trim().toLowerCase()
  const filtered = items.filter((item) => {
    if (activeTab === 'pending' && item.is_verified) return false
    if (activeTab === 'verified' && !item.is_verified) return false

    if (q) {
      const haystacks = [
        item.document_title,
        item.student_name,
        item.roll_number ?? '',
        item.department ?? '',
      ]
      return haystacks.some((value) => value.toLowerCase().includes(q))
    }

    return true
  })

  return {
    counts: { pending, verified, all: items.length },
    filtered,
  }
}
