/**
 * Resolves the public Supabase project URL.
 * Static property access is required so Next.js inlines NEXT_PUBLIC_* vars in client bundles.
 */
export function getSupabaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  if (!url) {
    throw new Error('Missing Supabase configuration: set NEXT_PUBLIC_SUPABASE_URL.')
  }
  return url
}

/**
 * Resolves the public Supabase URL and publishable/anon key for browser and SSR clients.
 * Static property accesses are required so Next.js inlines NEXT_PUBLIC_* vars in client bundles.
 */
export function getSupabasePublicConfig(): { url: string; key: string } {
  const url = getSupabaseUrl()
  const key = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )?.trim()

  if (!key) {
    throw new Error(
      'Missing Supabase public key: set NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or legacy NEXT_PUBLIC_SUPABASE_ANON_KEY).'
    )
  }

  return { url, key }
}
