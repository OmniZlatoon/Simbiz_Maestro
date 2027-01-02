/**
 * "Sign in with Google" and "Sign up with Google" (DEC-0078). Firebase gets
 * ready when the screen opens; the click opens Google's window at once. A
 * Google account with no SiMBBiZ account is offered sign-up; sign-up creates
 * the account straight away.
 */

import { useEffect, useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../../app/api.ts'
import { useAuth } from '../../app/auth-context.ts'
import {
  GOOGLE_CONFIGURED,
  GoogleCancelled,
  googleAuthenticate,
  googleIdToken,
  googleReady,
  prepareGoogle,
  type GoogleIntent,
  type GoogleSignedIn,
} from '../../app/google.ts'
import { GoogleMark } from './AuthScreen.tsx'

const COPY = {
  notSetUp: 'Google sign-in is not set up on this site yet. Use your email for now.',
  preparing: 'Getting Google ready…',
  working: 'Signing you in…',
  notFound: 'No SiMBBiZ account uses this Google account yet.',
  signUpInstead: 'Sign up with Google',
  generic: 'Google sign-in did not finish. Please try again.',
} as const

function messageOf(error: unknown): { text: string; notFound: boolean } {
  if (error instanceof ApiError) {
    if (error.code === 'ACCOUNT_NOT_FOUND') return { text: COPY.notFound, notFound: true }
    return { text: error.message || COPY.generic, notFound: false }
  }
  return { text: error instanceof Error && error.message !== '' ? error.message : COPY.generic, notFound: false }
}

export function GoogleButton({
  intent,
  label,
  onSignedIn,
  signUpState,
}: {
  intent: GoogleIntent
  label: string
  /** Called once the SiMBBiZ session is in place. */
  onSignedIn: (result: GoogleSignedIn) => void
  /** Router state to carry to the sign-up screen (where to go afterwards). */
  signUpState?: unknown
}) {
  const { adoptTokens } = useAuth()
  const noteId = useId()
  const [ready, setReady] = useState(googleReady)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<{ text: string; notFound: boolean } | null>(null)

  useEffect(() => {
    if (!GOOGLE_CONFIGURED) return
    let live = true
    prepareGoogle()
      .then(() => { if (live) setReady(true) })
      .catch((error: unknown) => { if (live) setProblem(messageOf(error)) })
    return () => { live = false }
  }, [])

  if (!GOOGLE_CONFIGURED) {
    return (
      <div className="google-auth google-auth--inactive">
        <button type="button" className="google-btn" disabled aria-describedby={noteId}>
          <GoogleMark />
          <span>{label}</span>
        </button>
        <p className="google-auth__note" id={noteId}>{COPY.notSetUp}</p>
      </div>
    )
  }

  const start = () => {
    if (busy) return
    setProblem(null)
    // Nothing is awaited before the window opens: it must stay inside the click.
    const opening = googleIdToken()
    setBusy(true)
    void opening
      .then(async (idToken) => {
        const result = await googleAuthenticate(idToken, intent)
        await adoptTokens(result.tokens)
        onSignedIn(result)
      })
      .catch((error: unknown) => {
        setBusy(false)
        if (error instanceof GoogleCancelled) return
        setProblem(messageOf(error))
      })
  }

  return (
    <div className="google-auth">
      <button
        type="button"
        className="google-btn"
        onClick={start}
        disabled={!ready || busy}
        aria-busy={busy || !ready}
        aria-describedby={problem !== null ? noteId : undefined}
      >
        {busy ? <span className="google-btn__spinner" aria-hidden="true" /> : <GoogleMark />}
        <span>{busy ? COPY.working : ready ? label : COPY.preparing}</span>
      </button>
      {problem !== null ? (
        <p className="google-auth__error" id={noteId} role="alert">
          {problem.text}
          {problem.notFound && intent === 'sign_in' ? (
            <> <Link to="/auth/sign-up" state={signUpState}>{COPY.signUpInstead}</Link></>
          ) : null}
        </p>
      ) : null}
    </div>
  )
}
