/**
 * Remembers, for 10 minutes, that a reset code was emailed to an address, so
 * that the person who leaves the page to read the email (or reloads it, or
 * opens the "Enter the code" button in the email) comes back to the code step
 * with the address filled in. Only the address and the time are kept; never
 * the code or the reset token.
 */

const KEY = 'simbiz-reset-pending'
/** Same life as the code itself. */
const LIFE_MS = 10 * 60_000

export interface PendingReset {
  email: string
  at: number
}

export function readPendingReset(now = Date.now()): PendingReset | null {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (raw === null) return null
    const value = JSON.parse(raw) as Partial<PendingReset>
    if (typeof value.email !== 'string' || typeof value.at !== 'number' || now - value.at > LIFE_MS || value.at > now) {
      window.localStorage.removeItem(KEY)
      return null
    }
    return { email: value.email, at: value.at }
  } catch {
    return null
  }
}

export function savePendingReset(email: string): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ email, at: Date.now() }))
  } catch {
    /* private mode: resuming is a convenience only */
  }
}

export function clearPendingReset(): void {
  try {
    window.localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}

/** A loose shape check; the server has the final say. */
export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim())
}
