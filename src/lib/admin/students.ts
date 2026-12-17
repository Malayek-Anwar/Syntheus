import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Student } from '@/types/database'
import type { AdminStudentItem } from '@/lib/admin/student-validation'
import { createServiceRoleClient } from '@/utils/supabase/service-role'

export type { AdminStudentItem } from '@/lib/admin/student-validation'

/**
 * Fetches student records alongside account emails resolved via Service Role Auth admin lookup.
 * Must only be called after verifyAdminAction() succeeds.
 */
export async function fetchAdminStudentsWithEmails(
  adminSupabase: SupabaseClient,
): Promise<AdminStudentItem[]> {
  const { data: studentsData, error: studentsError } = await adminSupabase
    .from('students')
    .select('*')
    .order('created_at', { ascending: false })

  if (studentsError) {
    throw new Error(`Failed to fetch student directory: ${studentsError.message}`)
  }

  const students = (studentsData as Student[]) ?? []
  if (students.length === 0) return []

  const serviceSupabase = createServiceRoleClient()
  const emailByUserId = new Map<string, string>()

  const perPage = 1000
  for (let page = 1; page <= 50; page += 1) {
    const { data: listed, error: listError } =
      await serviceSupabase.auth.admin.listUsers({ page, perPage })
    if (listError) {
      console.error('Failed to resolve student emails from Auth:', listError.message)
      break
    }
    const users = listed?.users ?? []
    for (const user of users) {
      if (user.id && user.email) {
        emailByUserId.set(user.id, user.email)
      }
    }
    if (users.length < perPage) break
  }

  return students.map((student) => ({
    ...student,
    email: emailByUserId.get(student.id) ?? null,
  }))
}
