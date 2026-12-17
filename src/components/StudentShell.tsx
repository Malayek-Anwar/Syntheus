'use client'

import Link from 'next/link'
import { useState, useEffect } from 'react'
import { StudentSidebarNav } from './StudentSidebarNav'
import { BrandLogo } from './BrandLogo'

interface StudentShellProps {
  userName?: string
  userEmail: string
  userDepartment: string
  attentionCount?: number
  signOutAction: () => Promise<void>
  children: React.ReactNode
}

export function StudentShell({
  userName,
  userEmail,
  userDepartment,
  attentionCount = 0,
  signOutAction,
  children,
}: StudentShellProps) {
  const primaryLabel = userName || userEmail || 'Student'
  const showSecondaryEmail = Boolean(userName && userEmail && userName !== userEmail)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  useEffect(() => {
    if (!mobileMenuOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mobileMenuOpen])

  return (
    <div className="flex h-screen bg-[#f5f7f6] overflow-hidden">
      {/* 1. Desktop Fixed Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:flex-shrink-0 bg-[#fbfcfb] border-r border-[#dfe7e3] justify-between">
        <div>
          <div className="h-16 flex items-center px-5 border-b border-[#dfe7e3]">
            <BrandLogo 
              iconSize="w-8 h-8" 
              textSize="text-base" 
              subtitle="Student Portal" 
              href="/student" 
            />
          </div>
          <StudentSidebarNav attentionCount={attentionCount} />
        </div>

        <div className="p-4 border-t border-[#dfe7e3]">
          <Link
            href="/student/profile"
            className="block mb-3 px-3 py-1.5 rounded-lg hover:bg-[#edf6f3] transition-colors space-y-0.5"
          >
            <p className="text-sm font-semibold text-gray-900 truncate" title={primaryLabel}>
              {primaryLabel}
            </p>
            {showSecondaryEmail && (
              <p className="text-[11px] text-gray-500 truncate" title={userEmail}>
                {userEmail}
              </p>
            )}
            <p className="text-xs font-medium text-[#176b61] truncate">{userDepartment}</p>
          </Link>
          <form action={signOutAction}>
            <button
              type="submit"
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-red-600 rounded-lg hover:bg-red-50 transition-colors border border-transparent hover:border-red-100 cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
              </svg>
              Sign out
            </button>
          </form>
        </div>
      </aside>

      {/* 2. Mobile Drawer & Backdrop */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-[#24302d]/25 backdrop-blur-xs transition-opacity"
            onClick={() => setMobileMenuOpen(false)}
          />

          {/* Drawer Content */}
          <div className="relative flex-1 flex flex-col max-w-xs w-full bg-white shadow-2xl z-10 animate-in slide-in-from-left duration-200">
            <div className="h-16 flex items-center justify-between px-5 border-b border-[#dfe7e3]">
              <BrandLogo 
                iconSize="w-7 h-7" 
                textSize="text-sm" 
                subtitle="Student Portal" 
                href="/student" 
              />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 cursor-pointer"
                aria-label="Close menu"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              <StudentSidebarNav
                onItemClick={() => setMobileMenuOpen(false)}
                attentionCount={attentionCount}
              />
            </div>

            <div className="p-4 border-t border-[#dfe7e3]">
              <Link
                href="/student/profile"
                onClick={() => setMobileMenuOpen(false)}
                className="block mb-3 px-3 py-1.5 rounded-lg hover:bg-[#edf6f3] transition-colors space-y-0.5"
              >
                <p className="text-sm font-semibold text-gray-900 truncate" title={primaryLabel}>
                  {primaryLabel}
                </p>
                {showSecondaryEmail && (
                  <p className="text-[11px] text-gray-500 truncate" title={userEmail}>
                    {userEmail}
                  </p>
                )}
                <p className="text-xs font-medium text-[#176b61] truncate">{userDepartment}</p>
              </Link>
              <form action={signOutAction}>
                <button
                  type="submit"
                  className="w-full flex items-center justify-center gap-2 px-3 py-2 text-sm font-medium text-red-600 rounded-lg hover:bg-red-50 transition-colors border border-transparent hover:border-red-100 cursor-pointer"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
                  </svg>
                  Sign out
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* 3. Main Content Column */}
      <div className="flex flex-col flex-1 min-w-0 h-screen overflow-hidden">
        {/* Mobile Top Header */}
        <header className="md:hidden flex items-center justify-between h-16 px-4 bg-[#fbfcfb] border-b border-[#dfe7e3] flex-shrink-0 z-10">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="p-2 rounded-lg text-gray-600 hover:text-gray-900 hover:bg-gray-100 focus:outline-none cursor-pointer"
            aria-label="Open navigation menu"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          <BrandLogo iconSize="w-7 h-7" textSize="text-base" href="/student" />
          <div className="w-10" />
        </header>

        {/* Scrollable Main Viewport */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden min-h-0 flex flex-col">
          {children}
        </main>
      </div>
    </div>
  )
}
