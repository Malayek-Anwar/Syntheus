'use server'

import { revalidatePath } from 'next/cache'
import { verifyStudentSession } from '@/utils/auth'
import { getErrorMessage } from '@/utils/errors'
import {
  normalizeDisplayName,
  validateNewPassword,
} from '@/lib/auth/password-validation'

export async function updateStudentDisplayName(
  displayName: string,
): Promise<{ success: boolean; displayName?: string; error?: string }> {
  try {
    const auth = await verifyStudentSession()
    if (!auth.authorized || !auth.student) {
      return { success: false, error: auth.error || 'Active student authentication required' }
    }

    const parsed = normalizeDisplayName(displayName)
    if (!parsed.valid) {
      return { success: false, error: parsed.error }
    }

    const { error } = await auth.supabase
      .from('students')
      .update({
        display_name: parsed.displayName,
        updated_at: new Date().toISOString(),
      })
      .eq('id', auth.student.id)

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath('/student', 'layout')
    revalidatePath('/student/profile')
    return { success: true, displayName: parsed.displayName }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) }
  }
}

export async function changeStudentPassword(payload: {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}): Promise<{ success: boolean; error?: string }> {
  try {
    const auth = await verifyStudentSession()
    if (!auth.authorized || !auth.user?.email) {
      return { success: false, error: auth.error || 'Active student authentication required' }
    }

    if (!payload.currentPassword) {
      return { success: false, error: 'Current password is required.' }
    }

    const validation = validateNewPassword(payload.newPassword, payload.confirmPassword)
    if (!validation.valid) {
      return { success: false, error: validation.error }
    }

    if (payload.currentPassword === validation.password) {
      return { success: false, error: 'New password must differ from your current password.' }
    }

    const { data: verifyData, error: verifyError } =
      await auth.supabase.auth.signInWithPassword({
        email: auth.user.email,
        password: payload.currentPassword,
      })

    if (verifyError || verifyData.user?.id !== auth.user.id) {
      return { success: false, error: 'Current password is incorrect.' }
    }

    const { error: updateError } = await auth.supabase.auth.updateUser({
      password: validation.password,
    })

    if (updateError) {
      return { success: false, error: updateError.message }
    }

    revalidatePath('/student/profile')
    return { success: true }
  } catch (err: unknown) {
    return { success: false, error: getErrorMessage(err) }
  }
}
