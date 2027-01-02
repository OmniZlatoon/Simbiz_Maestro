import type { Request, Response } from 'express'
import { afterResponse } from '../../platform/http/after-response.ts'
import { sendApiError } from '../../platform/http/errors.ts'
import { GoogleTokenError, type GoogleIdentity, type GoogleTokenVerifier } from '../../platform/firebase/google-id-token.ts'
import { keyedDigest } from '../../platform/security/codes.ts'
import type { GoogleRepository } from './google.repository.ts'
import type { IdentityRepository, UserRecord } from './identity.repository.ts'
import type { AuthOutcome, SecurityRepository } from './security.repository.ts'

/**
 * Google sign-in and sign-up for the web app, rebuilt (DEC-0078).
 *
 * POST /auth/google {id_token, intent: 'sign_in' | 'sign_up', locale?}
 *   1. A Google account already linked signs in to its SiMBBiZ account.
 *   2. Otherwise, a SiMBBiZ account with the same email is linked to it and
 *      signs in, keeping everything it has (Google takes priority, DEC-0043).
 *   3. Otherwise: sign_in answers 404 ACCOUNT_NOT_FOUND; sign_up creates the
 *      account straight away (the second-device check is dropped, DEC-0078).
 * The SiMBBiZ session is the only one kept; the browser signs Firebase out.
 */

export interface GoogleAuthControllerDeps {
  repository: IdentityRepository
  security: SecurityRepository
  google: GoogleRepository
  verifier: GoogleTokenVerifier | undefined
  pepper: string
  issueSession(response: Response, userId: string, request: Request): Promise<{ body: object } | null>
  /** Welcome email after a Google sign-up (DEC-0057). */
  welcome?: (request: Request, user: UserRecord, kind: 'member' | 'staff') => Promise<void>
}

const TOKEN_ANSWERS: Record<GoogleTokenError['reason'], { status: number; code: string; message: string }> = {
  invalid: { status: 401, code: 'GOOGLE_TOKEN_INVALID', message: 'Google sign-in could not be confirmed. Please try again.' },
  expired: { status: 401, code: 'GOOGLE_SIGN_IN_EXPIRED', message: 'That Google sign-in has expired. Please sign in with Google again.' },
  stale: { status: 401, code: 'GOOGLE_SIGN_IN_EXPIRED', message: 'That Google sign-in is too old. Please sign in with Google again.' },
  wrong_provider: { status: 400, code: 'GOOGLE_TOKEN_INVALID', message: 'Only Google accounts can be used here.' },
  unverified_email: { status: 403, code: 'GOOGLE_EMAIL_UNVERIFIED', message: 'Your Google account’s email address is not verified. Verify it with Google, then try again.' },
  unavailable: { status: 503, code: 'GOOGLE_UNAVAILABLE', message: 'Google sign-in is not available right now. Please try again shortly.' },
}

function displayNameFor(name: string | null, email: string): string {
  if (name !== null && name !== '') return name
  const local = email.split('@')[0] ?? ''
  return local.slice(0, 120) || 'SiMBBiZ user'
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505'
}

export function createGoogleAuthController(deps: GoogleAuthControllerDeps) {
  const { repository, security, google, verifier, pepper, issueSession } = deps

  async function record(request: Request, outcome: AuthOutcome, userId: string | null, reason?: string, email?: string) {
    await security.recordAuthEvent({
      userId,
      surface: 'web',
      method: 'google',
      outcome,
      ...(reason !== undefined ? { reason } : {}),
      ...(email !== undefined ? { identifierHash: keyedDigest(pepper, 'identifier', email) } : {}),
      ip: request.ip ?? undefined,
      userAgent: request.get('user-agent') ?? undefined,
    })
  }

  /** Signs an existing account in after the usual status checks, or answers why not. */
  async function signIn(request: Request, response: Response, userId: string, extra: Record<string, unknown>): Promise<void> {
    await security.liftExpiredSuspension(userId)
    const user = await repository.findUserById(userId)
    if (user === null) {
      sendApiError(response, 401, 'UNAUTHORIZED', 'Account no longer exists.', request.requestId)
      return
    }
    if (user.status === 'pending_activation') {
      await record(request, 'blocked', user.id, 'pending_activation')
      sendApiError(response, 403, 'ACCOUNT_NOT_ACTIVATED', 'Activate your account with the code from your email first.', request.requestId)
      return
    }
    if (user.status !== 'active') {
      await record(request, 'blocked', user.id, `status_${user.status}`)
      sendApiError(response, 403, 'ACCOUNT_INACTIVE', 'This account is not active.', request.requestId)
      return
    }
    await repository.resetLoginFailures(user.id)
    await repository.updateLastLogin(user.id)
    await record(request, 'success', user.id)
    await repository.insertAudit({ actorUserId: user.id, action: 'auth.login', targetType: 'user', targetId: user.id, metadata: { method: 'google' } })
    const session = await issueSession(response, user.id, request)
    if (session !== null) response.status(200).json({ status: 'signed_in', ...extra, ...session.body })
  }

  return {
    async authenticate(request: Request, response: Response) {
      response.setHeader('Cache-Control', 'no-store')
      if (verifier === undefined) {
        sendApiError(response, 503, 'GOOGLE_UNAVAILABLE', 'Google sign-in is not set up on this server yet.', request.requestId)
        return
      }
      const body = (request.body ?? {}) as Record<string, unknown>
      if (typeof body.id_token !== 'string' || body.id_token === '') {
        sendApiError(response, 400, 'VALIDATION_ERROR', 'id_token is required.', request.requestId)
        return
      }
      if (body.intent !== undefined && body.intent !== 'sign_in' && body.intent !== 'sign_up') {
        sendApiError(response, 400, 'VALIDATION_ERROR', "intent must be 'sign_in' or 'sign_up'.", request.requestId)
        return
      }
      const intent = body.intent === 'sign_up' ? 'sign_up' : 'sign_in'
      const locale = body.locale === 'fr' ? 'fr' : 'en'

      let identity: GoogleIdentity
      try {
        identity = await verifier.verify(body.id_token)
      } catch (error) {
        const failure = error instanceof GoogleTokenError ? error : new GoogleTokenError('unavailable')
        // The reason and a short code only, never the token.
        console.warn(JSON.stringify({ event: 'google_token_rejected', requestId: request.requestId, reason: failure.reason, ...(failure.detail !== undefined ? { detail: failure.detail } : {}) }))
        if (failure.reason !== 'unavailable') await record(request, 'failure', null, `google_${failure.reason}`)
        const answer = TOKEN_ANSWERS[failure.reason]
        sendApiError(response, answer.status, answer.code, answer.message, request.requestId)
        return
      }

      // 1. Already linked.
      const linked = await google.findLinkedUser(identity.googleSub)
      if (linked !== null) {
        await google.touchIdentity(linked.identityId)
        await signIn(request, response, linked.userId, { linked: false, created: false })
        return
      }

      // 2. Same email as an existing account: link it.
      const existing = await repository.findUserByIdentifier(identity.email)
      if (existing !== null) {
        if (existing.status === 'pending_activation') {
          await record(request, 'blocked', existing.id, 'pending_activation')
          sendApiError(response, 403, 'ACCOUNT_NOT_ACTIVATED', 'Activate your account with the code from your email first.', request.requestId)
          return
        }
        const link = await google.linkToExisting({ userId: existing.id, subject: identity.googleSub, email: identity.email })
        if (!link.linked) {
          await record(request, 'failure', existing.id, 'google_account_conflict')
          sendApiError(response, 409, 'GOOGLE_ACCOUNT_CONFLICT', 'This SiMBBiZ account is already linked to a different Google account.', request.requestId)
          return
        }
        await repository.insertAudit({
          actorUserId: existing.id,
          action: 'auth.google_linked',
          targetType: 'user',
          targetId: existing.id,
          metadata: { password_removed: link.passwordRemoved },
        })
        await signIn(request, response, existing.id, { linked: true, created: false, password_removed: link.passwordRemoved })
        return
      }

      // 3. No account yet.
      if (intent === 'sign_in') {
        await record(request, 'failure', null, 'unknown_account', identity.email)
        sendApiError(response, 404, 'ACCOUNT_NOT_FOUND', 'No account was found for this Google account in this system. Sign up with Google first.', request.requestId)
        return
      }
      let userId: string
      try {
        userId = await google.createGoogleAccount({
          email: identity.email,
          displayName: displayNameFor(identity.name, identity.email),
          locale,
          subject: identity.googleSub,
        })
      } catch (error) {
        if (!isUniqueViolation(error)) throw error
        sendApiError(response, 409, 'ACCOUNT_EXISTS', 'An account with this email or Google account already exists. Sign in with Google instead.', request.requestId)
        return
      }
      await repository.insertAudit({ actorUserId: userId, action: 'user.registered', targetType: 'user', targetId: userId, metadata: { method: 'google' } })
      await repository.updateLastLogin(userId)
      await record(request, 'success', userId)
      const session = await issueSession(response, userId, request)
      if (session === null) return
      response.status(201).json({ status: 'signed_in', linked: false, created: true, ...session.body })
      if (deps.welcome !== undefined) {
        const created = await repository.findUserById(userId)
        if (created !== null) afterResponse('welcome_email', deps.welcome(request, created, 'member'))
      }
    },
  }
}

export type GoogleAuthController = ReturnType<typeof createGoogleAuthController>
