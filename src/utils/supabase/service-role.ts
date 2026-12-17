import 'server-only'

import { createClient } from '@supabase/supabase-js'
import { getSupabaseUrl } from './env'

export function createServiceRoleClient() {
  const supabaseUrl = getSupabaseUrl()
  const secretKey = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY
  )?.trim()

  if (!secretKey) {
    throw new Error(
      'Supabase secret key configuration (SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY) is required for document ingestion'
    )
  }

  return createClient(supabaseUrl, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}
