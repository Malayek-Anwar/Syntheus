'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import { validateNewPassword } from '@/lib/auth/password-validation'

export type ResetPasswordState = {
  error: string | null
}

export async function updatePasswordFromRecovery(
  _prevState: ResetPasswordState,
  formData: FormData,
): Promise<ResetPasswordState> {
  const password = String(formData.get('password') ?? '')
  const confirmPassword = String(formData.get('confirmPassword') ?? '')

  const validation = validateNewPassword(password, confirmPassword)
  if (!validation.valid) {
    return { error: validation.error }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return {
      error: 'Your password reset session has expired. Please request a fresh recovery link.',
    }
  }

  const { error: updateError } = await supabase.auth.updateUser({
    password: validation.password,
  })

  if (updateError) {
    return { error: updateError.message }
  }

  const [{ data: adminRecord }, { data: studentRecord }] = await Promise.all([
    supabase.from('admins').select('id').eq('id', user.id).maybeSingle(),
    supabase.from('students').select('id, account_status').eq('id', user.id).maybeSingle(),
  ])

  if (adminRecord) {
    redirect('/admin')
  }

  if (studentRecord?.account_status === 'active') {
    redirect('/student')
  }

  await supabase.auth.signOut()

  if (studentRecord?.account_status === 'pending') {
    redirect('/login?pending=true')
  }

  redirect(
    `/login?message=${encodeURIComponent('Password updated successfully. Please sign in with your new password.')}`,
  )
}
