/**
 * Studio → Plan & billing (`/vendor/plan`, DEC-0067).
 *
 * Shows where the vendor stands (trial countdown, paid plan, or hidden after
 * the end) with what the plan allows against what is used, the plans with a
 * weekly/monthly switch, extra product spaces, boosts and the payment list.
 * Every purchase goes through one confirm dialog with the terms, then to the
 * Fapshi hosted checkout; the return page confirms the result.
 */

import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError } from '../../app/api.ts'
import { useToast } from '../../components/toast-context.ts'
import { Icon } from '../../components/icons.tsx'
import { Modal } from '../../components/Modal.tsx'
import { Button } from '../../components/Button.tsx'
import { LoadingBlock } from '../../components/Feedback.tsx'
import { ErrorBlock } from '../../components/ui.tsx'
import {
  billingKeys,
  endPlan,
  fcfa,
  formatDate,
  getBilling,
  listBoostTargets,
  monthlySaving,
  PAYMENT_STATUS_LABELS,
  planLabel,
  purposeLabel,
  startCheckout,
  type BillingOverview,
  type BoostTarget,
  type CheckoutInput,
  type PlanBilling,
  type PlanSummary,
  type StorePlan,
} from './billing-api.ts'
import { HiddenStoreArt } from './illustrations.tsx'
import { BillingSwitch, IconBadge, PaymentSteps, PlanCard, SegmentedControl, TermsHighlights, UsageMeter } from './plan-parts.tsx'
import { isPaidPlan, seconds } from './plan-utils.ts'

interface PendingCheckout {
  input: CheckoutInput
  title: string
  subtitle: string
  amount: number
  lines: string[]
}

function DaysRing({ left, total, ending }: { left: number; total: number; ending: boolean }) {
  const circumference = 2 * Math.PI * 54
  const share = Math.max(0, Math.min(1, left / total))
  return (
    <div className={`plan-ring${ending ? ' plan-ring--ending' : ''}`} role="img" aria-label={`${left} ${left === 1 ? 'day' : 'days'} left`}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle cx="60" cy="60" r="54" className="plan-ring__track" />
        <circle cx="60" cy="60" r="54" className="plan-ring__value" strokeDasharray={`${share * circumference} ${circumference}`} transform="rotate(-90 60 60)" />
      </svg>
      <span><strong>{left}</strong><small>{left === 1 ? 'day left' : 'days left'}</small></span>
    </div>
  )
}

function StatusCard({ plan, overview }: { plan: PlanSummary; overview: BillingOverview }) {
  const lapsed = plan.state === 'lapsed'
  const left = plan.days_left ?? 0
  const ending = !lapsed && left <= 7
  const total = plan.trial !== null && plan.state === 'trial'
    ? Math.max(1, Math.round((Date.parse(plan.trial.ends_at) - Date.parse(plan.trial.starts_at)) / 86_400_000))
    : plan.billing === 'weekly' ? 7 : 30
  const trialEnded = plan.trial !== null && !plan.trial.ended_early && overview.payments.every((item) => item.status !== 'successful')
  const tone = lapsed ? 'danger' : ending ? 'warn' : plan.state === 'paid' ? 'ok' : 'neutral'

  const chip = lapsed
    ? <><Icon name="eye-off" size={16} /> Hidden from shoppers</>
    : plan.state === 'trial'
      ? <><Icon name="sparkles" size={16} /> Free trial</>
      : <><Icon name="check-circle" size={16} /> {planLabel(plan.plan_code)} · {plan.billing === 'weekly' ? 'weekly' : 'monthly'}</>

  const title = lapsed
    ? (trialEnded ? 'Your free trial has ended' : 'Your plan has ended')
    : plan.state === 'trial' ? 'You’re on your free trial' : `Your ${planLabel(plan.plan_code)} plan is active`

  return (
    <section className={`g-card plan-status plan-status--${tone}`} aria-labelledby="plan-status-title">
      <div className="plan-status__top">
        <div className="plan-status__body">
          <span className={`g-chip g-chip--${tone}`}>{chip}</span>
          <h2 id="plan-status-title" className="g-headline">{title}</h2>
          <p>
            {lapsed
              ? 'Your store, products, posts and reels are safe; nothing has been deleted. Shoppers can’t see them until you choose a plan. As soon as the payment is confirmed, everything is visible again.'
              : plan.state === 'trial'
                ? <>Your trial ends on <strong>{formatDate(plan.covered_until)}</strong>. Choose a plan before then to keep your store visible. If you pay now, the trial days you have left are added at the end.</>
                : <>You’re covered until <strong>{formatDate(plan.covered_until)}</strong>{plan.queued.length > 0 ? ', including the renewal already paid' : ''}. Plans don’t renew by themselves: renew before the end to stay visible.</>}
          </p>
          {plan.queued.length > 0 ? (
            <ul className="plan-queued">
              {plan.queued.map((period) => (
                <li key={period.starts_at}><Icon name="clock" size={16} /> {planLabel(period.plan_code)} ({period.billing}) from {formatDate(period.starts_at)} to {formatDate(period.ends_at)}</li>
              ))}
            </ul>
          ) : null}
          <div className="plan-status__actions">
            <a href="#plans" className={`btn ${lapsed ? 'btn--primary' : 'btn--secondary'} btn--md`}>{plan.state === 'paid' ? 'Renew or change plan' : 'Choose a plan'}</a>
            <a href="#how" className="btn btn--ghost btn--md">How paying works</a>
          </div>
        </div>
        <div className="plan-status__visual">
          {lapsed ? <div className="plan-status__art"><HiddenStoreArt /></div> : <DaysRing left={left} total={total} ending={ending} />}
        </div>
      </div>

      {!lapsed ? (
        <div className="plan-status__usage" aria-label="What your plan allows">
          <UsageMeter
            icon="package"
            label="Product spaces"
            used={plan.usage.products}
            limit={plan.allowance}
            hint={plan.extra_spaces > 0 ? `${plan.product_spaces} in your plan + ${plan.extra_spaces} extra` : 'Drafts and unpublished products count too.'}
          />
          <UsageMeter icon="video" label="Reels this month" used={plan.usage.reels_this_month} limit={plan.reels_per_month} hint={`Each reel can be up to ${seconds(plan.reel_max_seconds)}.`} />
        </div>
      ) : null}

      {plan.usage.paused > 0 ? (
        <div className="g-inline-note g-inline-note--warn" role="status">
          <Icon name="pause" size={18} />
          <span><strong>{plan.usage.paused} product{plan.usage.paused === 1 ? ' is' : 's are'} paused</strong> because your plan has fewer spaces than your published products. They come back by themselves, oldest first, when you unpublish others, upgrade or add extra spaces.</span>
          <Link to="/vendor/products" className="btn btn--ghost btn--sm">See products</Link>
        </div>
      ) : null}
    </section>
  )
}

function CheckoutDialog({ pending, onClose, available }: { pending: PendingCheckout | null; onClose: () => void; available: boolean }) {
  const [accepted, setAccepted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const close = () => {
    if (busy) return
    setAccepted(false)
    setError(null)
    onClose()
  }
  const pay = async () => {
    if (pending === null) return
    setBusy(true)
    setError(null)
    try {
      const { checkout_url } = await startCheckout(pending.input)
      window.location.assign(checkout_url)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The payment could not be started. Please try again.')
      setBusy(false)
    }
  }
  return (
    <Modal
      open={pending !== null}
      onClose={close}
      title={pending?.title ?? 'Confirm'}
      footer={(
        <>
          <Button variant="ghost" onClick={close} disabled={busy}>Cancel</Button>
          <Button onClick={() => void pay()} loading={busy} disabled={!accepted || !available}>
            {busy ? 'Opening payment…' : `Pay ${pending ? fcfa(pending.amount) : ''}`}
          </Button>
        </>
      )}
    >
      {pending !== null ? (
        <div className="checkout">
          <div className="checkout__amount">
            <span>{pending.subtitle}</span>
            <strong>{fcfa(pending.amount)}</strong>
          </div>
          <ul className="checkout__lines">
            {pending.lines.map((line) => <li key={line}><Icon name="check" size={18} /> {line}</li>)}
          </ul>
          <div className="checkout__next">
            <strong>What happens next</strong>
            <ol>
              <li>You go to the secure Fapshi payment page.</li>
              <li>You pay with MTN Mobile Money or Orange Money and approve on your phone.</li>
              <li>You come back here; it starts once the payment is confirmed.</li>
            </ol>
          </div>
          <label className="checkout__accept">
            <input type="checkbox" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} />
            <span>I have read and accept the <Link to="/terms/store-plans" target="_blank" rel="noopener">store plan terms</Link>.</span>
          </label>
          {!available ? <p className="field__error" role="alert">Payments are not available right now. Please try again later.</p> : null}
          {error ? <p className="field__error" role="alert">{error}</p> : null}
        </div>
      ) : null}
    </Modal>
  )
}

function ExtraSpaces({ overview, onBuy }: { overview: BillingOverview; onBuy: (pending: PendingCheckout) => void }) {
  const [quantity, setQuantity] = useState(5)
  const { plan, add_ons: addOns } = overview
  const paid = plan.state === 'paid'
  const amount = quantity * addOns.extra_space_price
  return (
    <section className="g-card addon" aria-labelledby="spaces-title">
      <header className="addon__head">
        <IconBadge icon="package" />
        <div>
          <h3 id="spaces-title">Extra product spaces</h3>
          <p>{fcfa(addOns.extra_space_price)} per space, for {addOns.extra_space_days} days, on top of a Growth or Business plan.</p>
        </div>
      </header>
      {paid ? (
        <>
          <div className="addon__body">
            <span className="addon__label" id="spaces-count">Spaces to add</span>
            <div className="g-stepper-input" role="group" aria-labelledby="spaces-count">
              <button type="button" onClick={() => setQuantity((value) => Math.max(1, value - 1))} aria-label="Fewer spaces" disabled={quantity <= 1}>−</button>
              <input type="number" min={1} max={100} value={quantity} onChange={(event) => setQuantity(Math.max(1, Math.min(100, Math.round(Number(event.target.value) || 1))))} aria-label="Spaces" />
              <button type="button" onClick={() => setQuantity((value) => Math.min(100, value + 1))} aria-label="More spaces" disabled={quantity >= 100}>+</button>
            </div>
          </div>
          <div className="addon__actions">
            <span className="addon__total">{fcfa(amount)}</span>
            <Button
              variant="secondary"
              onClick={() => onBuy({
                input: { purpose: 'extra_spaces', quantity },
                title: 'Add extra product spaces',
                subtitle: `${quantity} extra space${quantity === 1 ? '' : 's'} · ${addOns.extra_space_days} days`,
                amount,
                lines: [`${quantity} extra product space${quantity === 1 ? '' : 's'}`, `Start now, last ${addOns.extra_space_days} days`, 'Count only while a Growth or Business plan is active'],
              })}
            >
              Add spaces
            </Button>
          </div>
        </>
      ) : (
        <p className="addon__locked"><Icon name="lock" size={16} /> Available once you’re on a Growth or Business plan.</p>
      )}
    </section>
  )
}

function Boosts({ overview, onBuy }: { overview: BillingOverview; onBuy: (pending: PendingCheckout) => void }) {
  const lapsed = overview.plan.state === 'lapsed'
  const targets = useQuery({ queryKey: billingKeys.boostTargets, queryFn: listBoostTargets, enabled: !lapsed })
  const [targetId, setTargetId] = useState('')
  const [days, setDays] = useState<3 | 7>(3)
  const items = targets.data?.items ?? []
  const target: BoostTarget | undefined = items.find((item) => item.id === targetId) ?? items[0]
  const price = days === 3 ? overview.add_ons.boost_price_3_days : overview.add_ons.boost_price_7_days
  const typeLabel = (type: string) => (type === 'post' ? 'Reel' : type === 'store' ? 'Store' : 'Product')
  return (
    <section className="g-card addon" aria-labelledby="boost-title">
      <header className="addon__head">
        <IconBadge icon="zap" />
        <div>
          <h3 id="boost-title">Boost a product, store or reel</h3>
          <p>Boosted items take the Sponsored places in Home, Explore and Reels, and show a “Sponsored” label wherever they appear.</p>
        </div>
      </header>
      {lapsed ? (
        <p className="addon__locked"><Icon name="lock" size={16} /> Choose a plan first: hidden stores can’t be boosted.</p>
      ) : targets.isPending ? (
        <p className="addon__locked">Loading your items…</p>
      ) : items.length === 0 ? (
        <p className="addon__locked">Publish a product, or share a reel from an approved store, to boost it.</p>
      ) : (
        <>
          <div className="addon__body addon__body--stack">
            <label className="g-field">
              <span>What to boost</span>
              <select value={target?.id ?? ''} onChange={(event) => setTargetId(event.target.value)}>
                {items.map((item) => <option key={`${item.target_type}:${item.id}`} value={item.id}>{typeLabel(item.target_type)} · {item.name}</option>)}
              </select>
              <Icon name="chevron-down" size={18} />
            </label>
            <SegmentedControl
              label="Boost length"
              value={days}
              onChange={setDays}
              options={[
                { value: 3, label: `3 days · ${fcfa(overview.add_ons.boost_price_3_days)}` },
                { value: 7, label: `7 days · ${fcfa(overview.add_ons.boost_price_7_days)}` },
              ]}
            />
          </div>
          <div className="addon__actions">
            <span className="addon__total">{fcfa(price)}</span>
            <Button
              variant="secondary"
              disabled={target === undefined}
              onClick={() => target && onBuy({
                input: { purpose: 'boost', target_type: target.target_type, target_id: target.id, days },
                title: 'Boost this item',
                subtitle: `${typeLabel(target.target_type)} · ${days} days`,
                amount: price,
                lines: [`${typeLabel(target.target_type)}: ${target.name}`, `${days} days in the Sponsored places, labelled “Sponsored”`, 'Starts once paid (after any boost already running on it)', 'A paid boost can’t be changed or refunded'],
              })}
            >
              Boost
            </Button>
          </div>
        </>
      )}
    </section>
  )
}

function History({ overview }: { overview: BillingOverview }) {
  if (overview.payments.length === 0) return null
  return (
    <section className="g-card plan-history" aria-labelledby="history-title">
      <header className="g-card__head">
        <h2 id="history-title" className="g-title-lg">Payments</h2>
        <p>Your payments to SiMBBiZ, newest first.</p>
      </header>
      <div className="table-wrap">
        <table className="g-table">
          <thead><tr><th>Date</th><th>For</th><th className="g-table__num">Amount</th><th>Status</th></tr></thead>
          <tbody>
            {overview.payments.map((payment) => (
              <tr key={payment.id}>
                <td>{formatDate(payment.created_at, true)}</td>
                <td>{purposeLabel(payment)}</td>
                <td className="g-table__num">{fcfa(payment.amount)}</td>
                <td>
                  <span className={`g-status g-status--${payment.status}`}>{PAYMENT_STATUS_LABELS[payment.status]}</span>
                  {payment.status === 'created' || payment.status === 'pending'
                    ? <Link to={`/vendor/plan/return?payment=${payment.id}`} className="g-table__link">Check</Link>
                    : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

/**
 * Ending a paid plan (DEC-0073). The vendor unsubscribes here before deleting
 * the main store. It ends now: the stores are hidden, nothing is deleted and,
 * per the store plan terms, the days left are not refunded.
 */
function EndPlan({ plan }: { plan: PlanSummary }) {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [understood, setUnderstood] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const close = () => {
    if (busy) return
    setOpen(false)
    setUnderstood(false)
    setError(null)
  }
  const confirm = async () => {
    setBusy(true)
    setError(null)
    try {
      await endPlan()
      await queryClient.invalidateQueries({ queryKey: billingKeys.overview })
      toast('Your plan has ended. Your store is hidden until you choose a plan again.', 'success')
      setBusy(false)
      setOpen(false)
      setUnderstood(false)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Your plan could not be ended. Please try again.')
      setBusy(false)
    }
  }
  return (
    <section id="end-plan" className="g-card plan-end" aria-labelledby="end-plan-title">
      <header className="g-card__head">
        <h2 id="end-plan-title" className="g-title-lg">End your plan</h2>
        <p>Stop your {planLabel(plan.plan_code)} plan now, for example before you delete your store.</p>
      </header>
      <div className="g-card__foot">
        <Button variant="secondary" onClick={() => setOpen(true)}>End my plan</Button>
      </div>
      <Modal
        open={open}
        onClose={close}
        title="End your plan now?"
        footer={(
          <>
            <Button variant="ghost" onClick={close} disabled={busy}>Keep my plan</Button>
            <Button variant="danger" onClick={() => void confirm()} loading={busy} disabled={!understood}>End my plan</Button>
          </>
        )}
      >
        <div className="checkout">
          <ul className="checkout__lines">
            <li><Icon name="eye-off" size={18} /> Your stores are hidden from shoppers at once.</li>
            <li><Icon name="check" size={18} /> Your products, posts and reels are kept. You can choose a plan again at any time.</li>
            <li><Icon name="info" size={18} /> The days left until {formatDate(plan.covered_until)} are not refunded{plan.queued.length > 0 ? ', and the periods you booked after this one are cancelled' : ''}.</li>
            <li><Icon name="trash" size={18} /> You can then delete your store. Your free trial does not start again.</li>
          </ul>
          <label className="checkout__accept">
            <input type="checkbox" checked={understood} onChange={(event) => setUnderstood(event.target.checked)} />
            <span>I understand that my plan ends now and the days left are not refunded (<Link to="/terms/store-plans" target="_blank" rel="noopener">store plan terms</Link>).</span>
          </label>
          {error ? <p className="field__error" role="alert">{error}</p> : null}
        </div>
      </Modal>
    </section>
  )
}

export function PlanPage() {
  const [params] = useSearchParams()
  const overview = useQuery({ queryKey: billingKeys.overview, queryFn: getBilling })
  const [billing, setBilling] = useState<PlanBilling>(params.get('billing') === 'weekly' ? 'weekly' : 'monthly')
  const [pending, setPending] = useState<PendingCheckout | null>(null)

  const paidPlans = useMemo(() => (overview.data?.plans ?? []).filter((plan) => isPaidPlan(plan.code)), [overview.data])
  const trialPlan = overview.data?.plans.find((plan) => plan.code === 'trial')
  // Links such as /vendor/plan#plans or #end-plan land on their section once it is shown.
  const location = useLocation()
  const loaded = overview.data !== undefined
  useEffect(() => {
    if (!loaded || location.hash.length < 2) return
    document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({ block: 'start' })
  }, [loaded, location.hash])

  if (overview.isPending) return <LoadingBlock label="Loading your plan…" />
  if (overview.isError || overview.data === undefined) {
    return <ErrorBlock message="Your plan could not be loaded." onRetry={() => void overview.refetch()} />
  }
  const data = overview.data
  const plan = data.plan
  const bestSaving = paidPlans.map(monthlySaving).filter((value): value is number => value !== null).sort((a, b) => b - a)[0]

  const choose = (choice: StorePlan) => {
    const price = billing === 'weekly' ? choice.price_weekly : choice.price_monthly
    if (price === null || !isPaidPlan(choice.code)) return
    const days = billing === 'weekly' ? 7 : 30
    const current = plan.plan_code
    const higher = current === 'growth' && choice.code === 'business'
    const start = plan.state === 'lapsed'
      ? 'Starts as soon as the payment is confirmed'
      : plan.state === 'trial'
        ? `Starts now; your ${plan.days_left ?? 0} trial days left are added at the end`
        : higher
          ? 'Starts now; the unused value of your current plan becomes extra days'
          : `Starts when your current cover ends (${formatDate(plan.covered_until)})`
    setPending({
      input: { purpose: 'plan', plan_code: choice.code, billing },
      title: `Get ${choice.name.en}`,
      subtitle: `${choice.name.en} plan · ${billing === 'weekly' ? '7 days' : '30 days'}`,
      amount: price,
      lines: [
        `${choice.product_spaces} product spaces, ${choice.reels_per_month} reels a month (up to ${seconds(choice.reel_max_seconds)})`,
        `${days} days of cover for all your stores`,
        start,
        ...(plan.state !== 'lapsed' && plan.usage.published > choice.product_spaces + (plan.state === 'paid' ? plan.extra_spaces : 0)
          ? [`You have ${plan.usage.published} published products: the newest above ${choice.product_spaces} will pause until space frees up`]
          : []),
      ],
    })
  }

  const actionFor = (choice: StorePlan) => {
    const isCurrent = plan.state === 'paid' && plan.plan_code === choice.code
    const price = billing === 'weekly' ? choice.price_weekly : choice.price_monthly
    return {
      label: price === null ? 'Not sold this way' : isCurrent ? `Renew ${choice.name.en}` : plan.state === 'paid' && plan.plan_code === 'business' && choice.code === 'growth' ? 'Switch at the next renewal' : `Choose ${choice.name.en}`,
      onClick: () => choose(choice),
      disabled: price === null,
      // One purple main action per view (DEC-0026): Growth on the trial, Business for a Growth vendor.
      primary: (plan.state === 'trial' && choice.code === 'growth') || (plan.state === 'paid' && plan.plan_code === 'growth' && choice.code === 'business'),
      ...(isCurrent ? { note: 'Adds the new period after your current one.' } : {}),
    }
  }

  return (
    <div className="studio-page plan-page">
      <header className="plan-head">
        <h1>Plan & billing</h1>
        <p>One plan covers all your stores. You pay SiMBBiZ with Mobile Money; shoppers still pay you directly.</p>
      </header>

      <StatusCard plan={plan} overview={data} />

      <section id="plans" className="plan-section" aria-labelledby="plans-title">
        <div className="plan-section__head">
          <div>
            <h2 id="plans-title" className="g-headline">{plan.state === 'paid' ? 'Renew or change your plan' : 'Choose your plan'}</h2>
            <p>Prices in FCFA. A month is 30 days and a week is 7 days.</p>
          </div>
          <BillingSwitch value={billing} onChange={setBilling} saving={bestSaving ? `Save up to ${fcfa(bestSaving)}` : null} />
        </div>
        <div className="plan-grid">
          {paidPlans.map((choice) => (
            <PlanCard
              key={choice.code}
              plan={choice}
              billing={billing}
              current={plan.state === 'paid' && plan.plan_code === choice.code}
              recommended={choice.code === 'growth' && plan.state !== 'paid'}
              action={actionFor(choice)}
            />
          ))}
        </div>
        {!data.payments_available ? (
          <p className="g-inline-note" role="status"><Icon name="info" size={18} /> <span>Payments are being set up. You can explore the plans; paying will be available soon.</span></p>
        ) : null}
      </section>

      <PaymentSteps />

      <section className="plan-section" aria-labelledby="addons-title">
        <div className="plan-section__head">
          <div>
            <h2 id="addons-title" className="g-headline">Add-ons</h2>
            <p>Grow a little at a time, without changing your plan.</p>
          </div>
        </div>
        <div className="plan-addons">
          <ExtraSpaces overview={data} onBuy={setPending} />
          <Boosts overview={data} onBuy={setPending} />
        </div>
      </section>

      <History overview={data} />

      {plan.state === 'paid' ? <EndPlan plan={plan} /> : null}

      <section className="g-card plan-terms" aria-labelledby="terms-title">
        <header className="g-card__head">
          <h2 id="terms-title" className="g-title-lg">The terms in short</h2>
          <p>What you agree to when you pay for a plan or add-on.</p>
        </header>
        <TermsHighlights trial={trialPlan} addOns={data.add_ons} />
        <div className="g-card__foot">
          <Link to="/terms/store-plans" className="btn btn--ghost btn--md">Read the full store plan terms <Icon name="arrow-right" size={16} /></Link>
        </div>
      </section>

      <CheckoutDialog pending={pending} onClose={() => setPending(null)} available={data.payments_available} />
    </div>
  )
}
