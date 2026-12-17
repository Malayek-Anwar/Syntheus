export const MIN_PASSWORD_LENGTH = 6
export const MAX_DISPLAY_NAME_LENGTH = 100

export function validateNewPassword(
  password: string,
  confirmPassword: string,
): { valid: true; password: string } | { valid: false; error: string } {
  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      error: `Password must contain at least ${MIN_PASSWORD_LENGTH} characters.`,
    }
  }
  if (password.length > 128) {
    return {
      valid: false,
      error: 'Password must be 128 characters or fewer.',
    }
  }
  if (password !== confirmPassword) {
    return {
      valid: false,
      error: 'Passwords do not match.',
    }
  }
  return { valid: true, password }
}

export function sanitizeSafeRedirectPath(
  nextPath: string | null | undefined,
  fallback = '/reset-password',
): string {
  if (!nextPath) return fallback
  const trimmed = nextPath.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return fallback
  }
  return trimmed
}

export function normalizeDisplayName(
  rawName: string,
): { valid: true; displayName: string } | { valid: false; error: string } {
  const trimmed = rawName.trim()
  if (!trimmed || trimmed.length > MAX_DISPLAY_NAME_LENGTH) {
    return {
      valid: false,
      error: `Display name must contain 1 to ${MAX_DISPLAY_NAME_LENGTH} characters.`,
    }
  }
  return { valid: true, displayName: trimmed }
}
