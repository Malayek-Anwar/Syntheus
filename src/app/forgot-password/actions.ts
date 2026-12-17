'use server'

import { headers } from 'next/headers'
import { createClient } from '@/utils/supabase/server'

export type ForgotPasswordState = {
  status: 'idle' | 'sent' | 'error'
  message: string
}

async function resolveAppOrigin(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim()
  if (configured && /^https?:\/\/[^/]+/i.test(configured)) {
    return configured.replace(/\/+$/, '')
  }

  const headerStore = await headers()
  const originHeader = headerStore.get('origin')?.trim()
  if (originHeader && /^https?:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(originHeader)) {
    return originHeader
  }

  const host = (headerStore.get('x-forwarded-host') || headerStore.get('host'))?.trim()
  const rawProto = headerStore.get('x-forwarded-proto')?.trim()
  const proto = rawProto === 'https' || rawProto === 'http' ? rawProto : 'http'
  if (host && /^[a-z0-9.-]+(?::\d+)?$/i.test(host)) {
    return `${proto}://${host}`
  }

  return 'http://localhost:3000'
}

export async function requestPasswordReset(
  _prevState: ForgotPasswordState,
  formData: FormData,
): Promise<ForgotPasswordState> {
  const email = String(formData.get('email') ?? '').trim().toLowerCase()

  if (!email || !email.includes('@')) {
    return {
      status: 'error',
      message: 'Please enter a valid institutional email address.',
    }
  }

  try {
    const supabase = await createClient()
    const origin = await resolveAppOrigin()
    const redirectTo = `${origin}/auth/callback?next=${encodeURIComponent('/reset-password')}`

    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })
    if (error) {
      // Log internal failure without exposing account existence to callers.
      console.error('Password reset request error:', error.message)
    }
  } catch (err) {
    console.error('Unexpected password reset dispatch failure:', err)
  }

  return {
    status: 'sent',
    message:
      'If an account exists for that email address, a password reset link has been sent. Please check your inbox.',
  }
}
