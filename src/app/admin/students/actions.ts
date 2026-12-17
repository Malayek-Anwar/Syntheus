'use server'

import { verifyAdminAction } from '@/utils/auth'
import { getErrorMessage } from '@/utils/errors'
import { revalidatePath } from 'next/cache'
import {
  normalizeUniqueStudentIds,
  parseAdminStudentUpdatePayload,
  type AdminStudentUpdateInput,
} from '@/lib/admin/student-validation'
import {
  fetchAdminStudentsWithEmails,
  type AdminStudentItem,
} from '@/lib/admin/students'

function revalidateStudentAdminPaths() {
  revalidatePath('/admin')
  revalidatePath('/admin/students')
  revalidatePath('/admin/completions')
  revalidatePath('/student', 'layout')
  revalidatePath('/student')
}

export async function verifyStudentAccount(studentId: string): Promise<{ success: boolean; error?: string }> {
  try {
    if (!studentId?.trim()) {
      return { success: false, error: 'Student ID is required' }
    }
    const auth = await verifyAdminAction()
    if (!auth.authorized) {
      return { success: false, error: auth.error || 'Admin privileges required' }
    }

    const { data, error } = await auth.supabase
      .from('students')
      .update({
        account_status: 'active',
        updated_at: new Date().toISOString(),
      })
      .eq('id', studentId)
      .select('id')
      .maybeSingle()

    if (error) throw new Error(error.message)
    if (!data) return { success: false, error: 'Student registration not found' }

    revalidateStudentAdminPaths()
    return { success: true }
  } catch (error: unknown) {
    console.error('Error verifying student account:', error)
    return { success: false, error: getErrorMessage(error) }
  }
}

export async function suspendStudentAccount(studentId: string): Promise<{ success: boolean; error?: string }> {
  try {
    if (!studentId?.trim()) {
      return { success: false, error: 'Student ID is required' }
    }
    const auth = await verifyAdminAction()
    if (!auth.authorized) {
      return { success: false, error: auth.error || 'Admin privileges required' }
    }

    const { data, error } = await auth.supabase
      .from('students')
      .update({
        account_status: 'suspended',
        updated_at: new Date().toISOString(),
      })
      .eq('id', studentId)
      .select('id')
      .maybeSingle()

    if (error) throw new Error(error.message)
    if (!data) return { success: false, error: 'Student registration not found' }

    revalidateStudentAdminPaths()
    return { success: true }
  } catch (error: unknown) {
    console.error('Error suspending student account:', error)
    return { success: false, error: getErrorMessage(error) }
  }
}

export async function updateStudentAcademicProfile(
  payload: AdminStudentUpdateInput,
): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await verifyAdminAction()
    if (!auth.authorized) {
      return { success: false, error: auth.error || 'Admin privileges required' }
    }

    const validated = parseAdminStudentUpdatePayload(payload)

    const { data: duplicateRoll, error: dupError } = await auth.supabase
      .from('students')
      .select('id')
      .ilike('roll_number', validated.roll_number)
      .neq('id', validated.studentId)
      .maybeSingle()

    if (dupError) throw new Error(dupError.message)
    if (duplicateRoll) {
      return {
        success: false,
        error: `Roll number "${validated.roll_number}" is already assigned to another student.`,
      }
    }

    const { data: updated, error } = await auth.supabase
      .from('students')
      .update({
        institutional_name: validated.institutional_name,
        roll_number: validated.roll_number,
        department: validated.department,
        semester: validated.semester,
        section: validated.section,
        updated_at: new Date().toISOString(),
      })
      .eq('id', validated.studentId)
      .select('id')
      .maybeSingle()

    if (error) {
      if (error.code === '23505') {
        return {
          success: false,
          error: `Roll number "${validated.roll_number}" is already registered.`,
        }
      }
      throw new Error(error.message)
    }
    if (!updated) {
      return { success: false, error: 'Student record not found' }
    }

    revalidateStudentAdminPaths()
    return { success: true }
  } catch (error: unknown) {
    console.error('Error updating student profile:', error)
    return { success: false, error: getErrorMessage(error) }
  }
}

export async function bulkVerifyStudents(
  studentIds: string[],
): Promise<{ success: boolean; updatedCount?: number; error?: string }> {
  try {
    const auth = await verifyAdminAction()
    if (!auth.authorized) {
      return { success: false, error: auth.error || 'Admin privileges required' }
    }

    const ids = normalizeUniqueStudentIds(studentIds)
    const { data: updated, error } = await auth.supabase
      .from('students')
      .update({
        account_status: 'active',
        updated_at: new Date().toISOString(),
      })
      .in('id', ids)
      .in('account_status', ['pending', 'suspended'])
      .select('id')

    if (error) throw new Error(error.message)

    revalidateStudentAdminPaths()
    return { success: true, updatedCount: (updated ?? []).length }
  } catch (error: unknown) {
    console.error('Error bulk verifying students:', error)
    return { success: false, error: getErrorMessage(error) }
  }
}

export async function promoteStudentsSemester(studentIds: string[]): Promise<{
  success: boolean
  promotedCount?: number
  skippedGraduatingCount?: number
  error?: string
}> {
  try {
    const auth = await verifyAdminAction()
    if (!auth.authorized) {
      return { success: false, error: auth.error || 'Admin privileges required' }
    }

    const ids = normalizeUniqueStudentIds(studentIds)
    const { data: targets, error: fetchError } = await auth.supabase
      .from('students')
      .select('id, semester')
      .in('id', ids)

    if (fetchError) throw new Error(fetchError.message)
    const rows = targets ?? []

    const buckets = new Map<number, string[]>()
    let skippedGraduatingCount = 0

    for (const row of rows) {
      const sem = row.semester
      if (typeof sem !== 'number' || !Number.isInteger(sem) || sem < 1 || sem >= 8) {
        skippedGraduatingCount += 1
        continue
      }
      const list = buckets.get(sem) ?? []
      list.push(row.id)
      buckets.set(sem, list)
    }

    const nowIso = new Date().toISOString()
    let promotedCount = 0

    for (const [sem, bucketIds] of buckets.entries()) {
      const { data: updatedRows, error: updateError } = await auth.supabase
        .from('students')
        .update({
          semester: sem + 1,
          updated_at: nowIso,
        })
        .in('id', bucketIds)
        .eq('semester', sem)
        .select('id')

      if (updateError) throw new Error(updateError.message)
      promotedCount += (updatedRows ?? []).length
    }

    revalidateStudentAdminPaths()
    return { success: true, promotedCount, skippedGraduatingCount }
  } catch (error: unknown) {
    console.error('Error promoting student semesters:', error)
    return { success: false, error: getErrorMessage(error) }
  }
}

export async function getStudentRegistrations(): Promise<{
  success: boolean
  students?: AdminStudentItem[]
  error?: string
}> {
  try {
    const auth = await verifyAdminAction()
    if (!auth.authorized) {
      return { success: false, error: auth.error || 'Admin privileges required' }
    }

    const students = await fetchAdminStudentsWithEmails(auth.supabase)
    return { success: true, students }
  } catch (error: unknown) {
    console.error('Error fetching student registrations:', error)
    return { success: false, error: getErrorMessage(error) }
  }
}
