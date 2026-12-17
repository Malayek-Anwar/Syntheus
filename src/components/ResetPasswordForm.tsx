'use client'

import { useActionState } from 'react'
import { updatePasswordFromRecovery, type ResetPasswordState } from '@/app/reset-password/actions'

const INITIAL_STATE: ResetPasswordState = {
  error: null,
}

export function ResetPasswordForm() {
  const [state, formAction, isPending] = useActionState(
    updatePasswordFromRecovery,
    INITIAL_STATE,
  )

  return (
    <form action={formAction} className="mt-6 space-y-4">
      {state.error && (
        <div
          role="alert"
          className="p-3.5 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl"
        >
          {state.error}
        </div>
      )}

      <div>
        <label htmlFor="new-password" className="block text-sm font-medium text-gray-700">
          New password
        </label>
        <input
          id="new-password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={6}
          required
          disabled={isPending}
          placeholder="Minimum 6 characters"
          className="mt-1 block w-full rounded-lg border-0 py-2.5 px-3 text-gray-900 ring-1 ring-inset ring-gray-300 focus:ring-2 focus:ring-inset focus:ring-[#176b61] sm:text-sm sm:leading-6 shadow-xs disabled:opacity-60"
        />
      </div>

      <div>
        <label htmlFor="confirm-password" className="block text-sm font-medium text-gray-700">
          Confirm new password
        </label>
        <input
          id="confirm-password"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          minLength={6}
          required
          disabled={isPending}
          placeholder="Re-enter password"
          className="mt-1 block w-full rounded-lg border-0 py-2.5 px-3 text-gray-900 ring-1 ring-inset ring-gray-300 focus:ring-2 focus:ring-inset focus:ring-[#176b61] sm:text-sm sm:leading-6 shadow-xs disabled:opacity-60"
        />
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="flex w-full justify-center rounded-lg bg-[#176b61] px-3 py-2.5 text-sm font-semibold text-white hover:bg-[#12564f] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#176b61] transition-colors shadow-xs cursor-pointer disabled:opacity-60"
      >
        {isPending ? 'Updating password...' : 'Save new password'}
      </button>
    </form>
  )
}
