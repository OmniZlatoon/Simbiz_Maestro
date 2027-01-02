/**
 * Shared pieces of the store-plan screens (DEC-0067): the three-step start,
 * plan cards with the weekly/monthly switch, usage meters, the payment steps
 * and the short terms. Used by onboarding, the Studio plan page and the terms
 * page. Visual language: quiet outlined cards, tonal icon badges, regular-
 * weight headings; purple stays on primary buttons only (DEC-0026).
 */

import { Link } from 'react-router-dom'
import { Icon, type IconName } from '../../components/icons.tsx'
import {
  fcfa,
  monthlySaving,
  type AddOnPrices,
  type PlanBilling,
  type StorePlan,
} from './billing-api.ts'
import { seconds } from './plan-utils.ts'
import { MobileMoneyArt, PlanArt, StoreArt, TrialArt } from './illustrations.tsx'

/** A round tonal badge holding one icon. */
export function IconBadge({ icon, tone = 'neutral', size = 40 }: { icon: IconName; tone?: 'neutral' | 'ok' | 'warn' | 'danger'; size?: number }) {
  return (
    <span className={`g-badge g-badge--${tone}`} style={{ width: size, height: size }} aria-hidden="true">
      <Icon name={icon} size={Math.round(size * 0.5)} />
    </span>
  )
}

/** Only what the platform enforces today (DEC-0067); nothing promised that is not built. */
function planFeatures(plan: StorePlan): string[] {
  return [
    `${plan.product_spaces} product spaces`,
    `${plan.reels_per_month} reels a month, up to ${seconds(plan.reel_max_seconds)} each`,
    'One plan for all your stores',
    'Extra spaces and boosts when you need them',
  ]
}

/** The three steps every new vendor sees: store, free trial, plan. */
export function TrialSteps({ trial, compact = false }: { trial?: StorePlan | undefined; compact?: boolean }) {
  const days = trial?.trial_days ?? 30
  const spaces = trial?.product_spaces ?? 10
  const steps = [
    { art: <StoreArt />, title: 'Open your store', body: 'Tell shoppers who you are, where you are and how to reach you on WhatsApp.' },
    { art: <TrialArt days={days} spaces={spaces} />, title: `${days} days free`, body: `List up to ${spaces} products and share reels and statuses. No payment, no card.` },
    { art: <PlanArt />, title: 'Choose a plan', body: 'Before the trial ends, pick Growth or Business to stay visible. Pay with Mobile Money.' },
  ]
  return (
    <ol className={`plan-steps${compact ? ' plan-steps--compact' : ''}`} aria-label="How selling on SiMBBiZ starts">
      {steps.map((step, index) => (
        <li key={step.title} className="plan-step">
          <div className="plan-step__art">{step.art}</div>
          <div className="plan-step__text">
            <span className="plan-step__number">Step {index + 1}</span>
            <strong>{step.title}</strong>
            <small>{step.body}</small>
          </div>
        </li>
      ))}
    </ol>
  )
}

/** How a payment goes: a three-step stepper with the phone illustration. */
export function PaymentSteps() {
  const steps = [
    { title: 'Choose and confirm', body: 'Pick a plan or add-on and accept the store plan terms.' },
    { title: 'Approve on your phone', body: 'On the secure Fapshi page, pay with MTN Mobile Money or Orange Money.' },
    { title: 'It starts once confirmed', body: 'Back on SiMBBiZ, we confirm the payment, usually within a minute.' },
  ]
  return (
    <section className="g-card pay-steps" id="how" aria-labelledby="pay-steps-title">
      <div className="pay-steps__art"><MobileMoneyArt /></div>
      <div className="pay-steps__body">
        <h2 id="pay-steps-title" className="g-title-lg">How paying works</h2>
        <ol className="g-stepper">
          {steps.map((step, index) => (
            <li key={step.title}>
              <span className="g-stepper__dot" aria-hidden="true">{index + 1}</span>
              <strong>{step.title}</strong>
              <small>{step.body}</small>
            </li>
          ))}
        </ol>
        <p className="g-footnote"><Icon name="shield-check" size={16} /> SiMBBiZ never sees your PIN. This pays SiMBBiZ for your store; shoppers still pay you directly.</p>
      </div>
    </section>
  )
}

/** Material-style segmented button: the selected segment carries a check. */
export function SegmentedControl<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: { value: T; label: string; badge?: string | null }[]
  onChange: (value: T) => void
  label: string
}) {
  return (
    <div className="g-segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => {
        const selected = option.value === value
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={selected}
            className={`g-segmented__option${selected ? ' is-selected' : ''}`}
            onClick={() => onChange(option.value)}
          >
            {selected ? <Icon name="check" size={16} /> : null}
            <span>{option.label}</span>
            {option.badge ? <span className="g-segmented__badge">{option.badge}</span> : null}
          </button>
        )
      })}
    </div>
  )
}

export function BillingSwitch({ value, onChange, saving }: { value: PlanBilling; onChange: (value: PlanBilling) => void; saving?: string | null }) {
  return (
    <SegmentedControl
      label="How often to pay"
      value={value}
      onChange={onChange}
      options={[
        { value: 'monthly', label: 'Monthly', badge: saving ?? null },
        { value: 'weekly', label: 'Weekly' },
      ]}
    />
  )
}

export interface PlanCardAction {
  label: string
  onClick?: () => void
  to?: string
  disabled?: boolean
  primary?: boolean
  note?: string
}

export function PlanCard({
  plan,
  billing,
  current = false,
  recommended = false,
  action,
}: {
  plan: StorePlan
  billing: PlanBilling
  current?: boolean
  recommended?: boolean
  action?: PlanCardAction | undefined
}) {
  const price = billing === 'weekly' ? plan.price_weekly : plan.price_monthly
  const saving = monthlySaving(plan)
  const buttonClass = `btn ${action?.primary ? 'btn--primary' : 'btn--secondary'} btn--md btn--block`
  return (
    <article className={`g-card plan-card${recommended ? ' plan-card--featured' : ''}${current ? ' plan-card--current' : ''}`} aria-label={`${plan.name.en} plan`}>
      {recommended || current ? (
        <p className="plan-card__flag">
          {current ? <><Icon name="check-circle" size={16} /> Your current plan</> : <><Icon name="sparkles" size={16} /> Recommended</>}
        </p>
      ) : null}
      <div className="plan-card__main">
        <header className="plan-card__head">
          <h3>{plan.name.en}</h3>
          <p className="plan-card__price">
            <strong>{price === null ? '—' : new Intl.NumberFormat('en-US').format(price)}</strong>
            <span>FCFA / {billing === 'weekly' ? 'week' : 'month'}</span>
          </p>
          <p className="plan-card__save">
            {billing === 'monthly' && saving !== null ? `Save ${fcfa(saving)} compared with weekly` : billing === 'weekly' ? 'Pay a week at a time' : '\u00a0'}
          </p>
        </header>
        {action ? (
          <div className="plan-card__action">
            {action.to !== undefined
              ? <Link to={action.to} className={buttonClass}>{action.label}</Link>
              : <button type="button" className={buttonClass} onClick={action.onClick} disabled={action.disabled}>{action.label}</button>}
            {action.note ? <small>{action.note}</small> : null}
          </div>
        ) : null}
        <ul className="plan-card__features">
          {planFeatures(plan).map((feature) => (
            <li key={feature}><Icon name="check" size={18} /> {feature}</li>
          ))}
        </ul>
      </div>
    </article>
  )
}

export function UsageMeter({ icon, label, used, limit, hint }: { icon: IconName; label: string; used: number; limit: number; hint?: string | undefined }) {
  const ratio = limit <= 0 ? 1 : Math.min(1, used / limit)
  const tone = ratio >= 1 ? 'full' : ratio >= 0.8 ? 'high' : 'ok'
  return (
    <div className="usage">
      <div className="usage__head">
        <IconBadge icon={icon} size={36} />
        <div>
          <span className="usage__label">{label}</span>
          <strong className="usage__value">{used} <span>of {limit} used</span></strong>
        </div>
      </div>
      <div className={`usage__bar usage__bar--${tone}`} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(used, limit)}>
        <span style={{ width: `${Math.max(ratio > 0 ? 2 : 0, Math.round(ratio * 100))}%` }} />
      </div>
      {hint ? <small className="usage__hint">{hint}</small> : null}
    </div>
  )
}

/** Plain-language list of what the plan terms say (the full text is at /terms/store-plans). */
export function TermsHighlights({ trial, addOns }: { trial?: StorePlan | undefined; addOns?: AddOnPrices | undefined }) {
  const days = trial?.trial_days ?? 30
  const spaces = trial?.product_spaces ?? 10
  const items: { icon: IconName; title: string; body: string }[] = [
    { icon: 'clock', title: `${days}-day free trial, once`, body: `Up to ${spaces} products. It starts when your vendor account is created.` },
    { icon: 'eye-off', title: 'Nothing is deleted', body: 'If the trial or a plan ends without a new payment, your store is hidden from shoppers until you pay. You can still sign in and edit.' },
    { icon: 'layers', title: 'One plan covers all your stores', body: 'Pay weekly or monthly. Plans do not renew by themselves; we remind you 7, 3 and 1 days before the end.' },
    { icon: 'pause', title: 'Over your spaces?', body: 'The most recently published products pause and come back when space frees up.' },
    {
      icon: 'zap',
      title: 'Add-ons',
      body: `Extra product spaces${addOns ? ` (${fcfa(addOns.extra_space_price)} each, ${addOns.extra_space_days} days)` : ''} and boosts${addOns ? ` (${fcfa(addOns.boost_price_3_days)} for 3 days, ${fcfa(addOns.boost_price_7_days)} for 7)` : ''}. Boosted items are labelled “Sponsored”.`,
    },
  ]
  return (
    <ul className="g-list">
      {items.map((item) => (
        <li key={item.title} className="g-list__item">
          <IconBadge icon={item.icon} size={36} />
          <span>
            <strong>{item.title}</strong>
            <small>{item.body}</small>
          </span>
        </li>
      ))}
    </ul>
  )
}
