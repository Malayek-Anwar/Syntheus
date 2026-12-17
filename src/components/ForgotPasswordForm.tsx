'use client'

import { useActionState } from 'react'
import { requestPasswordReset, type ForgotPasswordState } from '@/app/forgot-password/actions'

const INITIAL_STATE: ForgotPasswordState = {
  status: 'idle',
  message: '',
}

export function ForgotPasswordForm() {
  const [state, formAction, isPending] = useActionState(requestPasswordReset, INITIAL_STATE)

  return (
    <form action={formAction} className="mt-6 space-y-5">
      {state.message && (
        <div
          role={state.status === 'error' ? 'alert' : 'status'}
          className={`p-3.5 text-sm rounded-xl border ${
            state.status === 'sent'
              ? 'bg-[#edf6f3] border-[#cce5df] text-[#176b61] font-medium'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {state.message}
        </div>
      )}

      <div>
        <label htmlFor="reset-email" className="block text-sm font-medium text-gray-700">
          Email address
        </label>
        <input
          id="reset-email"
          name="email"
          type="email"
          autoComplete="email"
          required
          disabled={isPending}
          placeholder="name@college.edu"
          className="mt-1 block w-full rounded-lg border-0 py-2.5 px-3 text-gray-900 ring-1 ring-inset ring-gray-300 focus:ring-2 focus:ring-inset focus:ring-[#176b61] sm:text-sm sm:leading-6 shadow-xs disabled:opacity-60"
        />
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="flex w-full justify-center rounded-lg bg-[#176b61] px-3 py-2.5 text-sm font-semibold text-white hover:bg-[#12564f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#176b61] transition-colors shadow-xs cursor-pointer disabled:opacity-60"
      >
        {isPending ? 'Sending reset link...' : 'Send reset link'}
      </button>
    </form>
  )
}
