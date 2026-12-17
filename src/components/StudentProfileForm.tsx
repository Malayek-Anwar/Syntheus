'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  updateStudentDisplayName,
  changeStudentPassword,
} from '@/app/student/profile/actions'
import { getErrorMessage } from '@/utils/errors'

interface StudentProfileFormProps {
  initialDisplayName: string
}

export function StudentProfileForm({ initialDisplayName }: StudentProfileFormProps) {
  const router = useRouter()

  const [displayName, setDisplayName] = useState(initialDisplayName)
  const [nameSaving, setNameSaving] = useState(false)
  const [nameError, setNameError] = useState<string | null>(null)
  const [nameSuccess, setNameSuccess] = useState<string | null>(null)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null)

  const handleDisplayNameSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setNameSaving(true)
    setNameError(null)
    setNameSuccess(null)

    try {
      const res = await updateStudentDisplayName(displayName)
      if (!res.success) {
        setNameError(res.error || 'Failed to update display name')
        return
      }
      if (res.displayName) setDisplayName(res.displayName)
      setNameSuccess('Display name updated.')
      router.refresh()
    } catch (err) {
      setNameError(getErrorMessage(err))
    } finally {
      setNameSaving(false)
    }
  }

  const handlePasswordSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setPasswordSaving(true)
    setPasswordError(null)
    setPasswordSuccess(null)

    try {
      const res = await changeStudentPassword({
        currentPassword,
        newPassword,
        confirmPassword,
      })
      if (!res.success) {
        setPasswordError(res.error || 'Failed to update password')
        return
      }
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPasswordSuccess('Password updated cleanly.')
    } catch (err) {
      setPasswordError(getErrorMessage(err))
    } finally {
      setPasswordSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Display Name Card */}
      <form
        onSubmit={handleDisplayNameSubmit}
        className="bg-white rounded-2xl border border-[#dfe7e3] p-5 sm:p-6 shadow-xs space-y-4"
      >
        <div>
          <h2 className="text-base font-bold text-slate-900">Preferred Display Name</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Personalize how your name appears in the portal sidebar and chat workspace.
          </p>
        </div>

        {nameError && (
          <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium">
            {nameError}
          </div>
        )}
        {nameSuccess && (
          <div role="status" className="p-3 bg-[#edf6f3] border border-[#cce5df] text-[#176b61] text-xs rounded-xl font-semibold">
            ✓ {nameSuccess}
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-1">
            <label htmlFor="student-display-name" className="block text-xs font-semibold text-gray-700 mb-1">
              Display Name *
            </label>
            <input
              id="student-display-name"
              type="text"
              required
              maxLength={100}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-xl border border-gray-300 px-3.5 py-2 text-sm text-gray-900 focus:border-[#176b61] outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={nameSaving}
            className="px-5 py-2 bg-[#176b61] hover:bg-[#12564f] text-white text-xs font-bold rounded-full shadow-2xs transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap self-start sm:self-auto"
          >
            {nameSaving ? 'Saving...' : 'Save Name'}
          </button>
        </div>
      </form>

      {/* Change Password Card */}
      <form
        onSubmit={handlePasswordSubmit}
        className="bg-white rounded-2xl border border-[#dfe7e3] p-5 sm:p-6 shadow-xs space-y-4"
      >
        <div>
          <h2 className="text-base font-bold text-slate-900">Change Password</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Verify your current password to set a new sign-in password.
          </p>
        </div>

        {passwordError && (
          <div role="alert" className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium">
            {passwordError}
          </div>
        )}
        {passwordSuccess && (
          <div role="status" className="p-3 bg-[#edf6f3] border border-[#cce5df] text-[#176b61] text-xs rounded-xl font-semibold">
            ✓ {passwordSuccess}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="profile-current-password" className="block text-xs font-semibold text-gray-700 mb-1">
              Current Password *
            </label>
            <input
              id="profile-current-password"
              type="password"
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-[#176b61] outline-none"
            />
          </div>

          <div>
            <label htmlFor="profile-new-password" className="block text-xs font-semibold text-gray-700 mb-1">
              New Password *
            </label>
            <input
              id="profile-new-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min 6 characters"
              className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-[#176b61] outline-none"
            />
          </div>

          <div>
            <label htmlFor="profile-confirm-password" className="block text-xs font-semibold text-gray-700 mb-1">
              Confirm Password *
            </label>
            <input
              id="profile-confirm-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-[#176b61] outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={passwordSaving}
            className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold rounded-full shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
          >
            {passwordSaving ? 'Updating Password...' : 'Update Password'}
          </button>
        </div>
      </form>
    </div>
  )
}
