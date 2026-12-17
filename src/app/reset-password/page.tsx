import Link from 'next/link'
import { createClient } from '@/utils/supabase/server'
import { BrandLogo } from '@/components/BrandLogo'
import { ResetPasswordForm } from '@/components/ResetPasswordForm'

export default async function ResetPasswordPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4 sm:px-6 lg:px-8">
      <div className="w-full max-w-md space-y-6 bg-white p-8 sm:p-10 shadow-sm border border-gray-200 rounded-2xl">
        <div className="flex flex-col items-center justify-center text-center">
          <BrandLogo iconSize="w-10 h-10" textSize="text-3xl" className="justify-center" />
          <h1 className="mt-6 text-xl font-bold tracking-tight text-gray-900">
            Choose a new password
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            {user?.email
              ? `Updating credentials for ${user.email}`
              : 'Password recovery link verification'}
          </p>
        </div>

        {user ? (
          <ResetPasswordForm />
        ) : (
          <div className="space-y-4 text-center">
            <div className="p-4 bg-amber-50 border border-amber-200 text-amber-900 text-sm rounded-xl">
              Your reset link is missing or has expired. Please request a fresh password reset email.
            </div>
            <Link
              href="/forgot-password"
              className="inline-flex w-full justify-center rounded-lg bg-[#176b61] px-3 py-2.5 text-sm font-semibold text-white hover:bg-[#12564f] transition-colors shadow-xs"
            >
              Request new reset link
            </Link>
            <div>
              <Link
                href="/login"
                className="text-sm font-semibold text-gray-600 hover:text-gray-900 hover:underline"
              >
                ← Back to sign in
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
