import fs from 'node:fs'
import path from 'node:path'

const EXPECTED_E2E_HOST = 'emvrcgavfknkxmfhuhoc.supabase.co'
const PRODUCTION_HOST = 'itokhmwixconkhvyzduh.supabase.co'

function parseEnvFile(filePath: string): Record<string, string> {
  const raw = fs.readFileSync(filePath, 'utf8')
  const env: Record<string, string> = {}

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIndex = trimmed.indexOf('=')
    if (eqIndex <= 0) continue

    const key = trimmed.slice(0, eqIndex).trim()
    let value = trimmed.slice(eqIndex + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    env[key] = value
  }

  return env
}

export type E2EEnv = {
  NEXT_PUBLIC_SUPABASE_URL: string
  NEXT_PUBLIC_SUPABASE_ANON_KEY: string
  SUPABASE_SERVICE_ROLE_KEY: string
  GROQ_API_KEY: string
}

/**
 * Loads `.env.test.local` and enforces strict isolation from production `.env.local`.
 */
export function loadIsolatedE2EEnv(): E2EEnv {
  const root = process.cwd()
  const testEnvPath = path.join(root, '.env.test.local')

  if (!fs.existsSync(testEnvPath)) {
    throw new Error('Missing .env.test.local: refusing to run E2E tests without an isolated database.')
  }

  const testEnv = parseEnvFile(testEnvPath)
  const testUrl = testEnv.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const anonKey = (testEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || testEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY)?.trim()
  const serviceKey = (testEnv.SUPABASE_SECRET_KEY || testEnv.SUPABASE_SERVICE_ROLE_KEY)?.trim()
  const groqKey = testEnv.GROQ_API_KEY?.trim()

  if (!testUrl || !anonKey || !serviceKey || !groqKey) {
    throw new Error('.env.test.local must define NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, and GROQ_API_KEY.')
  }

  const parsedTestUrl = new URL(testUrl)
  if (parsedTestUrl.hostname === PRODUCTION_HOST || parsedTestUrl.hostname !== EXPECTED_E2E_HOST) {
    throw new Error(
      `Refusing to run E2E tests against "${parsedTestUrl.hostname}". Expected isolated E2E host "${EXPECTED_E2E_HOST}".`,
    )
  }

  return {
    NEXT_PUBLIC_SUPABASE_URL: testUrl,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey,
    SUPABASE_SERVICE_ROLE_KEY: serviceKey,
    GROQ_API_KEY: groqKey,
  }
}
