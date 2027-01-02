/**
 * Google sign-in and sign-up through Firebase, rebuilt (DEC-0078).
 *
 * The sign-in and sign-up screens get Firebase ready as soon as they open:
 * the SDK is loaded and its popup helper (a hidden frame on the Firebase auth
 * domain) is started in advance. A click then only has to open Google's
 * window, which keeps it inside the click, so browsers don't block it. The
 * app takes the ID token once, signs Firebase out again and sends the token
 * to the API; the SiMBBiZ session is the only one kept. Firebase stores
 * nothing between visits (in-memory persistence).
 */

import { apiPost, type TokenPair } from './api.ts'

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
}

function present(value: string | undefined): value is string {
  return typeof value === 'string' && value.trim() !== ''
}

/** True when the Firebase web settings are present, so the Google button can work. */
export const GOOGLE_CONFIGURED = present(config.apiKey) && present(config.authDomain) && present(config.projectId) && present(config.appId)

/** The person closed the Google window or chose nothing: not an error to show. */
export class GoogleCancelled extends Error {
  override readonly name = 'GoogleCancelled'
}

export class GoogleProblem extends Error {
  override readonly name = 'GoogleProblem'
  readonly code: string
  constructor(code: string, message: string, options?: ErrorOptions) {
    super(message, options)
    this.code = code
  }
}

/** Firebase's codes, said plainly. */
function describe(code: string): string {
  switch (code) {
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google window. Allow pop-ups for this site, then try again.'
    case 'auth/unauthorized-domain':
      return `Google sign-in is not switched on for ${window.location.hostname} yet. Use your email for now.`
    case 'auth/network-request-failed':
      return 'Could not reach Google. Check your connection and try again.'
    case 'auth/operation-not-allowed':
    case 'auth/invalid-api-key':
    case 'auth/configuration-not-found':
      return 'Google sign-in is not set up correctly yet. Use your email for now.'
    case 'auth/too-many-requests':
      return 'Too many attempts. Wait a moment and try again.'
    case 'auth/user-disabled':
      return 'This Google account cannot be used here.'
    default:
      return 'Google sign-in did not finish. Please try again.'
  }
}

type Sdk = typeof import('firebase/auth')
interface Prepared { sdk: Sdk; auth: import('firebase/auth').Auth }

let prepared: Prepared | null = null
let preparing: Promise<void> | null = null

/** Loads Firebase and starts its popup helper before any click needs it. Safe to call often. */
export function prepareGoogle(): Promise<void> {
  if (!GOOGLE_CONFIGURED) return Promise.reject(new GoogleProblem('not_configured', 'Google sign-in is not set up on this site yet.'))
  if (prepared !== null) return Promise.resolve()
  preparing ??= Promise.all([import('firebase/app'), import('firebase/auth')])
    .then(([firebase, sdk]) => {
      const name = 'simbiz-web'
      const app = firebase.getApps().find((existing) => existing.name === name) ?? firebase.initializeApp(config, name)
      let auth: import('firebase/auth').Auth
      try {
        auth = sdk.initializeAuth(app, { persistence: sdk.inMemoryPersistence, popupRedirectResolver: sdk.browserPopupRedirectResolver })
      } catch {
        auth = sdk.getAuth(app)
      }
      prepared = { sdk, auth }
      // Starts the popup helper now (it answers "no redirect" at once), so the
      // click does not wait for it. A failure here shows up on the click.
      void sdk.getRedirectResult(auth).catch(() => undefined)
    })
    .catch((error: unknown) => {
      preparing = null
      throw new GoogleProblem('load_failed', 'Could not load Google sign-in. Check your connection and reload the page.', { cause: error })
    })
  return preparing
}

export function googleReady(): boolean {
  return prepared !== null
}

/**
 * Opens Google's window and returns a fresh Firebase ID token. Call it
 * straight from the click handler, with nothing awaited before it.
 */
export async function googleIdToken(): Promise<string> {
  const ready = prepared
  if (ready === null) throw new GoogleProblem('not_ready', 'Google sign-in is still getting ready. Try again in a moment.')
  const provider = new ready.sdk.GoogleAuthProvider()
  // Always show the account chooser, so a shared computer never signs in silently.
  provider.setCustomParameters({ prompt: 'select_account' })
  try {
    const credential = await ready.sdk.signInWithPopup(ready.auth, provider)
    return await credential.user.getIdToken()
  } catch (error) {
    const code = typeof (error as { code?: unknown }).code === 'string' ? (error as { code: string }).code : ''
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || code === 'auth/user-cancelled') {
      throw new GoogleCancelled('cancelled', { cause: error })
    }
    throw new GoogleProblem(code || 'unknown', describe(code), { cause: error })
  } finally {
    // SiMBBiZ's session takes over; Firebase keeps nothing.
    await ready.sdk.signOut(ready.auth).catch(() => undefined)
  }
}

export interface GoogleSignedIn {
  status: 'signed_in'
  tokens: TokenPair
  created: boolean
  linked: boolean
  password_removed?: boolean
}

export type GoogleIntent = 'sign_in' | 'sign_up'

export function googleAuthenticate(idToken: string, intent: GoogleIntent): Promise<GoogleSignedIn> {
  const locale = document.documentElement.lang.startsWith('fr') ? 'fr' : 'en'
  return apiPost<GoogleSignedIn>('/auth/google', { id_token: idToken, intent, locale }, { auth: false })
}
