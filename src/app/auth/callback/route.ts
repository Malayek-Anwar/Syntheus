import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { sanitizeSafeRedirectPath } from '@/lib/auth/password-validation'

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code')
  const nextPath = sanitizeSafeRedirectPath(
    request.nextUrl.searchParams.get('next'),
    '/reset-password',
  )

  if (!code) {
    return NextResponse.redirect(
      new URL(
        `/login?message=${encodeURIComponent('Password reset link is missing or expired. Please request a new one.')}`,
        request.url,
      ),
    )
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.exchangeCodeForSession(code)

  if (error) {
    return NextResponse.redirect(
      new URL(
        `/login?message=${encodeURIComponent('Password reset link is invalid or expired. Please request a new one.')}`,
        request.url,
      ),
    )
  }

  return NextResponse.redirect(new URL(nextPath, request.url))
}
