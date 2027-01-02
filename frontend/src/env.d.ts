/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * Origin of the API when it is not on the web app's own origin, for example
   * an ngrok tunnel to port 4001. Leave unset to use `/api/v1` on the same
   * origin through the Vite proxy.
   */
  readonly VITE_API_ORIGIN?: string
  readonly VITE_APP_VERSION?: string
  /** Firebase web settings for Google sign-in (DEC-0078); the Google button is off without them. */
  readonly VITE_FIREBASE_API_KEY?: string
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string
  readonly VITE_FIREBASE_PROJECT_ID?: string
  readonly VITE_FIREBASE_APP_ID?: string
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
