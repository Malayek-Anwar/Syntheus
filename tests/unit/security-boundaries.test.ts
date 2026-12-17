import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { SIGNED_URL_TTL_SECONDS } from '@/utils/storage'

const SRC_ROOT = path.resolve(process.cwd(), 'src')

function collectFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  const results: string[] = []
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...collectFiles(fullPath))
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      results.push(fullPath)
    }
  }
  return results
}

describe('static security and integrity invariants', () => {
  const allSrcFiles = collectFiles(SRC_ROOT)

  it('never imports service-role utilities or references SUPABASE_SERVICE_ROLE_KEY in client components', () => {
    const clientFiles = allSrcFiles.filter((filePath) => {
      const content = fs.readFileSync(filePath, 'utf8')
      return /^\s*['"]use client['"]/.test(content)
    })

    expect(clientFiles.length).toBeGreaterThan(0)

    for (const filePath of clientFiles) {
      const content = fs.readFileSync(filePath, 'utf8')
      expect(content).not.toContain('SUPABASE_SERVICE_ROLE_KEY')
      expect(content).not.toContain('createServiceRoleClient')
      expect(content).not.toContain('supabase/service-role')
    }
  })

  it('restricts SUPABASE_SERVICE_ROLE_KEY and SUPABASE_SECRET_KEY access exclusively to service-role.ts', () => {
    const referencingFiles = allSrcFiles.filter((filePath) => {
      const content = fs.readFileSync(filePath, 'utf8')
      return (
        content.includes('SUPABASE_SERVICE_ROLE_KEY') ||
        content.includes('SUPABASE_SECRET_KEY')
      )
    })
    expect(referencingFiles).toEqual([
      path.join(SRC_ROOT, 'utils', 'supabase', 'service-role.ts'),
    ])
  })

  it('never uses public bucket URLs and keeps signed URL TTL <= 15 minutes', () => {
    expect(SIGNED_URL_TTL_SECONDS).toBeGreaterThan(0)
    expect(SIGNED_URL_TTL_SECONDS).toBeLessThanOrEqual(15 * 60)

    for (const filePath of allSrcFiles) {
      const content = fs.readFileSync(filePath, 'utf8')
      expect(content).not.toContain('.getPublicUrl(')
    }
  })

  it('requires domain-table auth checks in all admin, student, and chat backend handlers', () => {
    const adminFiles = [
      path.join(SRC_ROOT, 'app', 'admin', 'actions.ts'),
      path.join(SRC_ROOT, 'app', 'admin', 'students', 'actions.ts'),
      path.join(SRC_ROOT, 'app', 'admin', 'page.tsx'),
      path.join(SRC_ROOT, 'app', 'admin', 'students', 'page.tsx'),
      path.join(SRC_ROOT, 'app', 'admin', 'documents', 'page.tsx'),
      path.join(SRC_ROOT, 'app', 'admin', 'completions', 'page.tsx'),
    ]
    for (const filePath of adminFiles) {
      expect(fs.readFileSync(filePath, 'utf8')).toContain('verifyAdminAction')
    }

    const studentActionFiles = [
      path.join(SRC_ROOT, 'app', 'student', 'attention', 'actions.ts'),
      path.join(SRC_ROOT, 'app', 'student', 'chat', 'actions.ts'),
      path.join(SRC_ROOT, 'app', 'student', 'my-documents', 'actions.ts'),
      path.join(SRC_ROOT, 'app', 'student', 'profile', 'actions.ts'),
      path.join(SRC_ROOT, 'app', 'student', 'profile', 'page.tsx'),
      path.join(SRC_ROOT, 'app', 'api', 'chat', 'route.ts'),
    ]
    for (const filePath of studentActionFiles) {
      expect(fs.readFileSync(filePath, 'utf8')).toContain('verifyStudentSession')
    }
  })

  it('locks student signup to pending status on the server', () => {
    const signupContent = fs.readFileSync(
      path.join(SRC_ROOT, 'app', 'signup', 'actions.ts'),
      'utf8',
    )
    expect(signupContent).toContain("account_status: 'pending'")
    expect(signupContent).not.toContain("account_status: 'active'")
  })
})
