import Link from 'next/link'
import { BrandLogo } from '@/components/BrandLogo'
import { ForgotPasswordForm } from '@/components/ForgotPasswordForm'

export default function ForgotPasswordPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-4 sm:px-6 lg:px-8">
      <div className="w-full max-w-md space-y-6 bg-white p-8 sm:p-10 shadow-sm border border-gray-200 rounded-2xl">
        <div className="flex flex-col items-center justify-center text-center">
          <BrandLogo iconSize="w-10 h-10" textSize="text-3xl" className="justify-center" />
          <h1 className="mt-6 text-xl font-bold tracking-tight text-gray-900">
            Reset your password
          </h1>
          <p className="mt-2 text-sm text-gray-600">
            Enter your campus email address and we will send a recovery link.
          </p>
        </div>

        <ForgotPasswordForm />

        <div className="text-center pt-2">
          <Link
            href="/login"
            className="text-sm font-semibold text-[#176b61] hover:text-[#12564f] hover:underline transition-colors"
          >
            ← Back to sign in
          </Link>
        </div>
      </div>
    </div>
  )
}
