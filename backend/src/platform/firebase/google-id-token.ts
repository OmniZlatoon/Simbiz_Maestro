import { createRemoteJWKSet, errors, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose'

/**
 * Google sign-in through Firebase Authentication, rebuilt (DEC-0078).
 *
 * The browser signs in with Google in a Firebase popup and sends the Firebase
 * ID token once. This checks it against Google's published signing keys for
 * Firebase (no Admin SDK and no service-account key): RS256 signature, issuer
 * and audience of this Firebase project, expiry. SiMBBiZ's own rules follow:
 * the token must come from the Google provider, carry a verified email and
 * prove a sign-in from the last 5 minutes. The keys are fetched once and
 * cached; only the token's claims are read, nothing is sent to Google.
 */

export interface GoogleIdentity {
  /** Google account id (`sub` of the Google identity), stable across Firebase projects. */
  googleSub: string
  email: string
  name: string | null
  /** When the person signed in with Google. */
  authTime: Date
}

export type GoogleTokenFailure = 'invalid' | 'expired' | 'wrong_provider' | 'unverified_email' | 'stale' | 'unavailable'

export class GoogleTokenError extends Error {
  override readonly name = 'GoogleTokenError'
  readonly reason: GoogleTokenFailure
  /** A short technical code (for example `ERR_JWT_CLAIM_VALIDATION_FAILED`), for the server log only. */
  readonly detail: string | undefined
  constructor(reason: GoogleTokenFailure, detail?: string) {
    super(`Google token rejected: ${reason}`)
    this.reason = reason
    this.detail = detail
  }
}

export interface GoogleTokenVerifier {
  verify(idToken: unknown): Promise<GoogleIdentity>
}

/** Google's public keys for Firebase ID tokens. */
export const FIREBASE_TOKEN_KEYS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
/** A Google sign-in older than this must be repeated before it opens a session. */
export const MAX_GOOGLE_AUTH_AGE_SECONDS = 5 * 60
const MAX_TOKEN_LENGTH = 4096
const CLOCK_TOLERANCE_SECONDS = 60

/**
 * Applies SiMBBiZ's rules to claims whose signature, issuer, audience and
 * expiry are already verified. Exported for tests; never call it with
 * unverified claims.
 */
export function checkGoogleClaims(claims: JWTPayload, nowMs: number = Date.now()): GoogleIdentity {
  if (typeof claims.sub !== 'string' || claims.sub === '' || claims.sub.length > 128) throw new GoogleTokenError('invalid', 'sub')
  const firebase = claims.firebase as { sign_in_provider?: unknown; identities?: Record<string, unknown> } | undefined
  if (firebase?.sign_in_provider !== 'google.com') throw new GoogleTokenError('wrong_provider')
  const googleIds = firebase.identities?.['google.com']
  const googleSub = Array.isArray(googleIds) ? googleIds[0] : undefined
  if (typeof googleSub !== 'string' || !/^[0-9A-Za-z_-]{1,255}$/.test(googleSub)) throw new GoogleTokenError('invalid', 'google_identity')

  const email = typeof claims.email === 'string' ? claims.email.trim().toLowerCase() : ''
  if (email === '' || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new GoogleTokenError('unverified_email')
  if (claims.email_verified !== true) throw new GoogleTokenError('unverified_email')

  const authTime = Number(claims.auth_time)
  if (!Number.isFinite(authTime)) throw new GoogleTokenError('invalid', 'auth_time')
  const ageSeconds = nowMs / 1000 - authTime
  if (ageSeconds > MAX_GOOGLE_AUTH_AGE_SECONDS || ageSeconds < -CLOCK_TOLERANCE_SECONDS) throw new GoogleTokenError('stale')

  const rawName = typeof claims.name === 'string' ? claims.name.replace(/\s+/g, ' ').trim() : ''
  return { googleSub, email, name: rawName === '' ? null : rawName.slice(0, 120), authTime: new Date(authTime * 1000) }
}

function failureOf(error: unknown): GoogleTokenError {
  if (error instanceof GoogleTokenError) return error
  if (error instanceof errors.JWTExpired) return new GoogleTokenError('expired', error.code)
  // Keys that could not be fetched: Google or the network, not the person.
  if (error instanceof errors.JWKSTimeout || error instanceof errors.JWKSInvalid) return new GoogleTokenError('unavailable', error.code)
  if (error instanceof errors.JOSEError) return new GoogleTokenError('invalid', error.code)
  if (error instanceof TypeError) return new GoogleTokenError('unavailable', 'fetch_failed')
  return new GoogleTokenError('invalid', error instanceof Error ? error.name : 'unknown')
}

export function createGoogleTokenVerifier(options: {
  projectId: string
  /** Tests pass local keys; production fetches Google's. */
  keys?: JWTVerifyGetKey
  now?: () => number
}): GoogleTokenVerifier {
  const keys = options.keys ?? createRemoteJWKSet(new URL(FIREBASE_TOKEN_KEYS_URL), { timeoutDuration: 5000, cooldownDuration: 30_000, cacheMaxAge: 6 * 60 * 60_000 })
  const now = options.now ?? Date.now
  const issuer = `https://securetoken.google.com/${options.projectId}`

  return {
    async verify(idToken) {
      if (typeof idToken !== 'string' || idToken.length > MAX_TOKEN_LENGTH || idToken.split('.').length !== 3) {
        throw new GoogleTokenError('invalid', 'shape')
      }
      try {
        const { payload } = await jwtVerify(idToken, keys, {
          issuer,
          audience: options.projectId,
          algorithms: ['RS256'],
          clockTolerance: CLOCK_TOLERANCE_SECONDS,
          currentDate: new Date(now()),
        })
        return checkGoogleClaims(payload, now())
      } catch (error) {
        throw failureOf(error)
      }
    },
  }
}
