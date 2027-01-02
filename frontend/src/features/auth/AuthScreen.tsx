/**
 * Shared layout pieces for the sign-in, sign-up and recovery screens. Sign-in
 * and sign-up use the split layout (DEC-0077): the SiMBBiZ showcase on the
 * left (60%), the form on the right (40%); phones stack them.
 */

import { useId, useState, type ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { Button } from '../../components/Button.tsx'
import { FormField, Input } from '../../components/FormControls.tsx'
import { Icon } from '../../components/icons.tsx'
import { Wordmark } from '../../components/Wordmark.tsx'
import { AuthShowcase } from './AuthShowcase.tsx'
import { isSafePath, MEMBER_ONLY_PREFIXES } from './auth-paths.ts'

const COPY = {
  showPassword: 'Show password',
  hidePassword: 'Hide password',
  continueAsGuest: 'Continue as guest',
  guestNote: 'Browse, search and contact stores without an account.',
  or: 'or',
} as const

export function AuthScreen({ title, subtitle, children, guest = false, showcase = false }: { title: string; subtitle: string; children: ReactNode; guest?: boolean; showcase?: boolean }) {
  const content = (
    <div className="auth-content" role="region" aria-label={title}>
      <NavLink to="/" className="brand auth-brand" aria-label="SiMBBiZ home">
        <Wordmark />
      </NavLink>
      <h1>{title}</h1>
      <p className="auth-sub">{subtitle}</p>
      {children}
      {guest ? <GuestOption /> : null}
    </div>
  )
  if (!showcase) return <main className="auth-page">{content}</main>
  return (
    <main className="auth-page auth-page--split">
      <AuthShowcase />
      <div className="auth-panel">{content}</div>
    </main>
  )
}

/** Google's standard multi-colour "G". */
export function GoogleMark() {
  return (
    <svg className="google-btn__mark" viewBox="0 0 48 48" width="20" height="20" aria-hidden="true" focusable="false">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}

function GuestOption() {
  const navigate = useNavigate()
  const location = useLocation()
  const state = location.state as { from?: string } | null
  const query = new URLSearchParams(location.search).get('from')
  const from = isSafePath(state?.from) ? state.from : isSafePath(query) ? query : null
  const target = from !== null && !MEMBER_ONLY_PREFIXES.some((prefix) => from.startsWith(prefix)) ? from : '/'
  return (
    <div className="auth-guest">
      <div className="auth-divider" role="separator"><span>{COPY.or}</span></div>
      <Button variant="secondary" size="lg" block onClick={() => navigate(target, { replace: true })}>
        {COPY.continueAsGuest}
      </Button>
      <p className="auth-guest__note">{COPY.guestNote}</p>
    </div>
  )
}

export function PasswordInput({ label, hint, id, ...props }: React.ComponentProps<typeof Input>) {
  const [visible, setVisible] = useState(false)
  const autoId = useId()
  const controlId = id ?? autoId
  return (
    <FormField label={label ?? ''} htmlFor={controlId} hint={hint}>
      <div className="password-field">
        <Input {...props} id={controlId} aria-describedby={hint ? `${controlId}-hint` : undefined} type={visible ? 'text' : 'password'} />
        <button
          type="button"
          className="password-toggle"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? COPY.hidePassword : COPY.showPassword}
          aria-pressed={visible}
        >
          <Icon name={visible ? 'eye-off' : 'eye'} size={17} />
        </button>
      </div>
    </FormField>
  )
}
