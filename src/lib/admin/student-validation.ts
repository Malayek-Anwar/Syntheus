import { z } from 'zod'
import type { Student } from '@/types/database'
import { ALL_DEPARTMENTS, normalizeSection } from '@/utils/audience'

export type AdminStudentItem = Student & {
  email: string | null
}

const uuidSchema = z.string().uuid()

const adminStudentUpdateSchema = z.object({
  studentId: uuidSchema,
  institutional_name: z.string().trim().min(1, 'Institutional name is required').max(150),
  roll_number: z.string().trim().min(1, 'Roll number is required').max(40),
  department: z.enum(ALL_DEPARTMENTS),
  semester: z.coerce.number().int().min(1).max(8),
  section: z.string().trim().max(10).nullable().optional(),
})

export type AdminStudentUpdateInput = z.input<typeof adminStudentUpdateSchema>

export function parseAdminStudentUpdatePayload(input: unknown) {
  const parsed = adminStudentUpdateSchema.parse(input)
  return {
    studentId: parsed.studentId,
    institutional_name: parsed.institutional_name.trim(),
    roll_number: parsed.roll_number.trim().toUpperCase(),
    department: parsed.department,
    semester: parsed.semester,
    section: normalizeSection(parsed.section ?? null),
  }
}

export function normalizeUniqueStudentIds(rawIds: unknown): string[] {
  if (!Array.isArray(rawIds)) {
    throw new Error('Student selection list must be an array')
  }
  const unique = Array.from(
    new Set(
      rawIds
        .filter((item): item is string => typeof item === 'string')
        .map((id) => id.trim())
        .filter(Boolean),
    ),
  )

  if (unique.length === 0) {
    throw new Error('Select at least one student first')
  }
  if (unique.length > 200) {
    throw new Error('At most 200 students may be updated in a single batch')
  }

  for (const id of unique) {
    const parsed = uuidSchema.safeParse(id)
    if (!parsed.success) {
      throw new Error('Selected list contains an invalid student ID')
    }
  }

  return unique
}
