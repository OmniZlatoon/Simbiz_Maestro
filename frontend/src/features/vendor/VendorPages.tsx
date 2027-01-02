/**
 * Vendor area entry points (T11, DEC-0067).
 * - `/vendor/onboarding`: public landing + application form. Submits the real
 *   POST /vendor/onboarding (creates the vendor + its main store). The three
 *   illustrated steps explain the 30-day free trial and the plans first.
 *   Auth required — anonymous users are sent to sign-in first.
 * - A vendor whose store was deleted lands here too and opens a new main
 *   store (POST /vendor/stores); the trial is not restarted.
 * - `/vendor/*` studio routes are guarded by RequireVendor and render the
 *   vendor dashboard / store / product management pages (T12+).
 */

import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Badge } from '../../components/Cards.tsx'
import { Icon, type IconName } from '../../components/icons.tsx'
import { useVendor } from '../../app/vendor-context.ts'
import { Button } from '../../components/Button.tsx'
import { Input } from '../../components/FormControls.tsx'
import { LoadingBlock } from '../../components/Feedback.tsx'
import { ApiError } from '../../app/api.ts'
import { canOpenStore, useAuth } from '../../app/auth-context.ts'
import { createVendorStore, getOnboardingStatus, submitVendorOnboarding } from '../api.ts'
import type { OnboardingStatus } from '../api.ts'
import { billingKeys, formatDate, getBilling, getPlans } from '../billing/billing-api.ts'
import { TrialArt } from '../billing/illustrations.tsx'
import { TrialSteps } from '../billing/plan-parts.tsx'

const COPY = {
  landingTitle: 'Sell on SiMBBiZ',
  landingBody:
    'List your products, get discovered by nearby shoppers and receive enquiries on WhatsApp. Shoppers pay you directly: SiMBBiZ does not handle their payments or delivery. Start with 30 days free.',
  ctaSignIn: 'Sign in to apply',
  ctaSignUp: 'Create a vendor account',
  applyTitle: 'Vendor application',
  applySubtitle: 'Tell us about your business. Our team reviews every application before stores go live.',
  businessName: 'Business name',
  businessNamePlaceholder: "Amina's Fabrics",
  description: 'Business description',
  descriptionPlaceholder: 'What do you sell? Where are you based?',
  whatsapp: 'WhatsApp number (E.164)',
  whatsappPlaceholder: '+237 6XX XX XX XX',
  phone: 'Phone (optional)',
  email: 'Business email (optional)',
  city: 'City',
  cityPlaceholder: 'Your city',
  area: 'Area / neighbourhood (optional)',
  country: 'Country',
  countryPlaceholder: 'Two-letter code',
  terms: 'I confirm the information above is accurate and I accept the vendor terms and the store plan terms.',
  submit: 'Submit application',
  submitting: 'Submitting…',
  successTitle: 'Your store is created',
  successBody: 'Your vendor application is pending review. We will notify you once it is approved.',
  statusTitle: 'Your vendor application',
  alreadyVendor: 'Your vendor account is active.',
  backHome: 'Back to home',
  genericError: 'Submission failed. Please check the form and try again.',
  studioTitle: 'Open Vendor Studio',
} as const

const PERKS: { icon: IconName; title: string; body: string }[] = [
  { icon: 'store', title: 'Your own storefront', body: 'A shareable store page with your logo, cover, products, posts and status updates.' },
  { icon: 'chat', title: 'Enquiries on WhatsApp', body: 'Buyers reach you directly. You agree price, payment and pickup yourselves.' },
  { icon: 'megaphone', title: 'Reach followers', body: 'Shoppers follow your store and see your new products, reels and statuses first.' },
]

const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending review',
  active: 'Active',
  rejected: 'Rejected',
  suspended: 'Suspended',
}

/** Trial status line for an existing vendor (DEC-0067). */
function TrialStatus() {
  const billing = useQuery({ queryKey: billingKeys.overview, queryFn: getBilling, staleTime: 60_000 })
  const plan = billing.data?.plan
  if (plan === undefined) return null
  if (plan.state === 'lapsed') {
    return <p className="plan-note plan-note--warn"><strong>Your store is hidden:</strong> your free trial or plan has ended. Nothing is deleted. <Link to="/vendor/plan#plans">Choose a plan</Link> to be visible again.</p>
  }
  return (
    <p className="plan-note">
      {plan.state === 'trial'
        ? <><strong>Free trial:</strong> {plan.days_left} days left, until {formatDate(plan.covered_until)}.</>
        : <><strong>Plan active</strong> until {formatDate(plan.covered_until)}.</>}
      {' '}<Link to="/vendor/plan">Plan & billing</Link>
    </p>
  )
}

/**
 * A vendor whose store was deleted opens a new main store (DEC-0073): free for
 * the days left while the one trial runs (it is never restarted), at once on a
 * paid plan, and only after choosing a plan once the trial has ended.
 */
function NewMainStoreForm() {
  const vendor = useVendor()
  const navigate = useNavigate()
  const billing = useQuery({ queryKey: billingKeys.overview, queryFn: getBilling, staleTime: 60_000 })
  const plan = billing.data?.plan
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [city, setCity] = useState('')
  const [area, setArea] = useState('')
  const [country, setCountry] = useState('CM')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (plan?.state === 'lapsed') return
    setError(null)
    setSubmitting(true)
    try {
      const store = await createVendorStore({
        name: name.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(whatsapp.trim() ? { whatsapp_e164: whatsapp.trim() } : {}),
        ...(city.trim() ? { city: city.trim() } : {}),
        ...(area.trim() ? { area: area.trim() } : {}),
        ...(country.trim() ? { country: country.trim() } : {}),
      })
      await vendor.refresh()
      vendor.setActiveStoreId(store.id)
      navigate('/vendor', { replace: true })
    } catch (err) {
      if (err instanceof ApiError && err.code === 'PLAN_REQUIRED') void billing.refetch()
      setError(err instanceof ApiError ? err.message : COPY.genericError)
      setSubmitting(false)
    }
  }

  if (billing.isPending) return <div className="onboard__panel"><LoadingBlock label="Loading…" /></div>

  if (plan?.state === 'lapsed') {
    return (
      <div className="onboard__panel onboard__panel--center" aria-labelledby="new-store-title">
        <span className="plan-pill"><Icon name="store-front" size={12} /> Your vendor account is kept</span>
        <h2 id="new-store-title">Choose a plan to open your store</h2>
        <p>Your previous store was deleted and your free trial has ended. Pick a store plan to open a new store; it goes live without waiting for review.</p>
        <Link to="/vendor/plan#plans" className="btn btn--primary btn--lg btn--block">Choose a plan</Link>
        <Link to="/" className="btn btn--secondary btn--md btn--block">{COPY.backHome}</Link>
      </div>
    )
  }

  return (
    <form className="onboard__panel" onSubmit={submit} aria-labelledby="new-store-title">
      <header>
        <span className="plan-pill"><Icon name="store-front" size={12} /> Your vendor account is kept</span>
        <h2 id="new-store-title">Open your store again</h2>
        <p>
          Your previous store was deleted. Create a new main store to keep selling.
          {plan?.state === 'trial'
            ? ' It is free for the rest of your trial; the trial is not restarted.'
            : ' Your plan covers it.'}
        </p>
      </header>
      <TrialStatus />
      <Input label="Store name" required placeholder={COPY.businessNamePlaceholder} value={name} onChange={(e) => setName(e.target.value)} />
      <Input label="What you sell" optional placeholder={COPY.descriptionPlaceholder} value={description} onChange={(e) => setDescription(e.target.value)} />
      <Input label={COPY.whatsapp} type="tel" inputMode="tel" placeholder={COPY.whatsappPlaceholder} value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} hint="Include the country code, starting with +." />
      <div className="form-grid form-grid--3">
        <Input label={COPY.city} placeholder={COPY.cityPlaceholder} value={city} onChange={(e) => setCity(e.target.value)} />
        <Input label={COPY.area} placeholder="Neighbourhood" value={area} onChange={(e) => setArea(e.target.value)} />
        <Input label={COPY.country} placeholder={COPY.countryPlaceholder} value={country} maxLength={2} onChange={(e) => setCountry(e.target.value.toUpperCase())} />
      </div>
      <p className="muted plan-small">
        {plan?.state === 'paid'
          ? 'On a paid plan your store opens at once.'
          : 'During the free trial, a platform administrator approves new stores before they go live.'}
      </p>
      {error ? <p className="field__error" role="alert">{error}</p> : null}
      <Button type="submit" size="lg" block loading={submitting} disabled={name.trim() === ''}>
        {submitting ? 'Creating…' : 'Create my store'}
      </Button>
    </form>
  )
}

export function VendorOnboardingPage() {
  const { status, isVendor, vendorStatus, permissions, refreshUser } = useAuth()
  const vendor = useVendor()
  const [existing, setExisting] = useState<OnboardingStatus | null>(null)
  const [statusChecked, setStatusChecked] = useState(false)
  const plans = useQuery({ queryKey: billingKeys.plans, queryFn: getPlans, staleTime: 5 * 60_000 })
  const trialPlan = plans.data?.items.find((plan) => plan.code === 'trial')

  const [businessName, setBusinessName] = useState('')
  const [description, setDescription] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [city, setCity] = useState('')
  const [area, setArea] = useState('')
  const [country, setCountry] = useState('CM')
  const [terms, setTerms] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<OnboardingStatus | null>(null)
  // After onboarding: the trial end as the server recorded it.
  const started = useQuery({ queryKey: billingKeys.overview, queryFn: getBilling, enabled: done !== null })

  // If the account already has a vendor row, show its status instead of the form.
  useEffect(() => {
    if (status !== 'authenticated' || isVendor || !permissions.includes('vendor.onboard')) return
    let cancelled = false
    getOnboardingStatus()
      .then((s) => { if (!cancelled) setExisting(s) })
      .catch(() => { /* 404 = no vendor yet */ })
      .finally(() => { if (!cancelled) setStatusChecked(true) })
    return () => { cancelled = true }
  }, [status, isVendor, permissions])

  const checkingStatus = status === 'authenticated' && !isVendor && permissions.includes('vendor.onboard') && !statusChecked
  if (status === 'loading' || checkingStatus || (isVendor && vendor.status === 'loading')) {
    return <LoadingBlock label="Loading…" />
  }

  const intro = (
    <section className="onboard__intro" aria-labelledby="onboard-title">
      <span className="eyebrow-chip"><Icon name="store" size={14} /> For businesses</span>
      <h1 id="onboard-title">{COPY.landingTitle}</h1>
      <p>{COPY.landingBody}</p>
      <TrialSteps trial={trialPlan} compact />
      <ul className="onboard__perks">
        {PERKS.map((perk) => (
          <li key={perk.title}>
            <span className="onboard__perk-icon"><Icon name={perk.icon} size={18} /></span>
            <span><strong>{perk.title}</strong><small>{perk.body}</small></span>
          </li>
        ))}
      </ul>
      <p className="muted plan-small">After the trial: Growth or Business, weekly or monthly, paid with Mobile Money. <Link to="/terms/store-plans">Read the store plan terms</Link>.</p>
    </section>
  )

  if (status === 'anonymous') {
    return (
      <div className="onboard">
        {intro}
        <div className="onboard__panel onboard__panel--center">
          <h2>Get started</h2>
          <p>Sign in or create an account, then tell us about your business. Your 30-day free trial starts when your store is created.</p>
          <Link to="/auth/sign-up?from=/vendor/onboarding" className="btn btn--primary btn--lg btn--block">{COPY.ctaSignUp}</Link>
          <Link to="/auth/sign-in?from=/vendor/onboarding" className="btn btn--secondary btn--lg btn--block">{COPY.ctaSignIn}</Link>
        </div>
      </div>
    )
  }

  if (!canOpenStore({ status, isVendor, permissions })) {
    return (
      <div className="onboard">
        {intro}
        <div className="onboard__panel onboard__panel--center">
          <h2>Stores can’t be opened from this account</h2>
          <p>Ambassador accounts have every shopping and community feature, but they can’t open a store. Ambassador tools are coming soon.</p>
          <Link to="/" className="btn btn--secondary btn--lg btn--block">Back to Home</Link>
        </div>
      </div>
    )
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      await submitVendorOnboarding({
        business_name: businessName.trim(),
        ...(description.trim() ? { business_description: description.trim() } : {}),
        contact: {
          ...(whatsapp.trim() ? { whatsapp_e164: whatsapp.trim() } : {}),
          ...(phone.trim() ? { phone: phone.trim() } : {}),
          ...(email.trim() ? { email: email.trim() } : {}),
        },
        location: {
          ...(country.trim() ? { country: country.trim() } : {}),
          ...(city.trim() ? { city: city.trim() } : {}),
          ...(area.trim() ? { area: area.trim() } : {}),
        },
        consents: { terms_accepted: true },
      })
      // The account now owns a vendor + draft store: refresh the session and
      // studio context so every screen knows who owns the store.
      void refreshUser().then(() => vendor.refresh())
      // Re-fetch status so the pending card reflects the server state.
      try {
        setDone(await getOnboardingStatus())
      } catch {
        setDone({ vendor_id: '', status: 'pending', verification_status: 'unverified', certification_status: 'none', submitted_at: new Date().toISOString() })
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : COPY.genericError)
    } finally {
      setSubmitting(false)
    }
  }

  const shownStatus = done ?? existing
  const trialDays = trialPlan?.trial_days ?? 30
  const trialSpaces = trialPlan?.product_spaces ?? 10

  if (done !== null) {
    const ends = started.data?.plan.covered_until
      ?? new Date(Date.parse(done.submitted_at || new Date().toISOString()) + trialDays * 86_400_000).toISOString()
    return (
      <div className="onboard onboard--done">
        <div className="onboard__panel onboard__panel--center onboard__panel--wide" role="status">
          <div className="onboard__art"><TrialArt days={trialDays} spaces={trialSpaces} /></div>
          <Badge variant="outline">Free trial started</Badge>
          <h2>{COPY.successTitle}</h2>
          <p>Your {trialDays}-day free trial runs until <strong>{formatDate(ends)}</strong>. List up to {trialSpaces} products and share reels and statuses. A platform administrator approves your store before shoppers can see it.</p>
          <ol className="onboard-steps">
            <li><Icon name="check-circle" size={16} /> <span><strong>Add your first products</strong> with clear photos and prices.</span></li>
            <li><Icon name="check-circle" size={16} /> <span><strong>Complete your store profile:</strong> logo, cover and opening hours.</span></li>
            <li><Icon name="check-circle" size={16} /> <span><strong>Choose a plan before {formatDate(ends)}</strong> to stay visible; trial days left are added if you pay early.</span></li>
          </ol>
          <Link to="/vendor" className="btn btn--primary btn--lg btn--block">{COPY.studioTitle}</Link>
          <Link to="/vendor/plan" className="btn btn--secondary btn--md btn--block">See plans and prices</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="onboard">
      {intro}
      {isVendor && vendor.status === 'ready' && vendor.stores.length === 0 ? (
        <NewMainStoreForm />
      ) : isVendor ? (
        <div className="onboard__panel onboard__panel--center">
          <Badge variant="outline">{STATUS_LABELS[vendorStatus ?? 'active'] ?? 'Active'}</Badge>
          <h2>{COPY.alreadyVendor}</h2>
          <p>Manage your stores, products, posts and statuses in the studio.</p>
          <TrialStatus />
          <Link to="/vendor" className="btn btn--primary btn--lg btn--block">{COPY.studioTitle}</Link>
        </div>
      ) : shownStatus ? (
        <div className="onboard__panel onboard__panel--center" role="status">
          <Badge variant={shownStatus.status === 'rejected' || shownStatus.status === 'suspended' ? 'danger' : 'outline'}>
            {STATUS_LABELS[shownStatus.status] ?? shownStatus.status}
          </Badge>
          <h2>{COPY.statusTitle}</h2>
          <p>
            {shownStatus.status === 'pending'
              ? 'Your application is awaiting review. You will get a notification as soon as a decision is made — meanwhile you can prepare your store in the studio.'
              : `Verification: ${shownStatus.verification_status} · Certification: ${shownStatus.certification_status}`}
          </p>
          {shownStatus.status === 'active' || shownStatus.status === 'pending'
            ? <Link to="/vendor" className="btn btn--primary btn--lg btn--block">{COPY.studioTitle}</Link>
            : null}
          <Link to="/" className="btn btn--secondary btn--md btn--block">{COPY.backHome}</Link>
        </div>
      ) : (
        <form className="onboard__panel" onSubmit={submit} aria-labelledby="apply-title">
          <header>
            <h2 id="apply-title">{COPY.applyTitle}</h2>
            <p>{COPY.applySubtitle}</p>
          </header>
          <div className="plan-note"><Icon name="sparkles" size={16} /> <span><strong>{trialDays} days free</strong> with up to {trialSpaces} products. No payment needed to start.</span></div>
          <Input label={COPY.businessName} required placeholder={COPY.businessNamePlaceholder} value={businessName} onChange={(e) => setBusinessName(e.target.value)} />
          <Input label={COPY.description} optional placeholder={COPY.descriptionPlaceholder} value={description} onChange={(e) => setDescription(e.target.value)} />
          <div className="form-grid">
            <Input label={COPY.whatsapp} required type="tel" inputMode="tel" placeholder={COPY.whatsappPlaceholder} value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} hint="Include the country code, starting with +." />
            <Input label={COPY.phone} type="tel" inputMode="tel" placeholder={COPY.whatsappPlaceholder} value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <Input label={COPY.email} type="email" optional placeholder="you@business.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          <div className="form-grid form-grid--3">
            <Input label={COPY.city} required placeholder={COPY.cityPlaceholder} value={city} onChange={(e) => setCity(e.target.value)} />
            <Input label={COPY.area} placeholder="Neighbourhood" value={area} onChange={(e) => setArea(e.target.value)} />
            <Input label={COPY.country} required placeholder={COPY.countryPlaceholder} value={country} maxLength={2} onChange={(e) => setCountry(e.target.value.toUpperCase())} />
          </div>
          <label className="check-row">
            <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} required />
            <span>{COPY.terms} <Link to="/terms/store-plans" target="_blank" rel="noopener">Read the store plan terms</Link>.</span>
          </label>
          {error ? <p className="field__error" role="alert">{error}</p> : null}
          <Button type="submit" size="lg" block loading={submitting} disabled={!terms || businessName.trim() === ''}>
            {submitting ? COPY.submitting : 'Create my store and start the free trial'}
          </Button>
        </form>
      )}
    </div>
  )
}
