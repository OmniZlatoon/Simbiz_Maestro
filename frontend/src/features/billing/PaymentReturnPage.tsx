/**
 * `/vendor/plan/return?payment=<id>` — where Fapshi sends the vendor back
 * (DEC-0067). Coming back proves nothing, so the page asks SiMBBiZ, which
 * asks Fapshi, every few seconds until the payment is paid, failed or
 * expired. A paid plan, space or boost is applied on the server first.
 */

import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useVendor } from '../../app/vendor-context.ts'
import { Icon } from '../../components/icons.tsx'
import { LoadingBlock } from '../../components/Feedback.tsx'
import { billingKeys, fcfa, formatDate, getPayment, planLabel, purposeLabel, type BillingPayment } from './billing-api.ts'
import { ConfirmedArt, HiddenStoreArt, WaitingArt } from './illustrations.tsx'

const POLL_MS = 4_000
/** After this the page stops asking and explains what happens next. */
const POLL_LIMIT_MS = 3 * 60_000
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function isOpen(payment: BillingPayment | undefined): boolean {
  return payment === undefined || payment.status === 'created' || payment.status === 'pending' || (payment.status === 'successful' && payment.fulfilled_at === null)
}

function startedText(payment: BillingPayment): string {
  const fulfilment = payment.fulfilment ?? {}
  if (payment.purpose === 'plan') {
    const start = typeof fulfilment.starts_at === 'string' ? fulfilment.starts_at : null
    const end = typeof fulfilment.ends_at === 'string' ? fulfilment.ends_at : null
    const queued = start !== null && Date.parse(start) > Date.now() + 60_000
    return queued
      ? `Your ${planLabel(String(payment.details.plan_code))} plan starts on ${formatDate(start)} and runs until ${formatDate(end)}.`
      : `Your ${planLabel(String(payment.details.plan_code))} plan is active until ${formatDate(end)}. Your store is visible to shoppers.`
  }
  if (payment.purpose === 'extra_spaces') {
    return `${String(payment.details.quantity)} extra product spaces are added until ${formatDate(typeof fulfilment.ends_at === 'string' ? fulfilment.ends_at : null)}.`
  }
  return `Your boost runs from ${formatDate(typeof fulfilment.starts_at === 'string' ? fulfilment.starts_at : null, true)} to ${formatDate(typeof fulfilment.ends_at === 'string' ? fulfilment.ends_at : null, true)}.`
}

export function PaymentReturnPage() {
  const [params] = useSearchParams()
  const id = params.get('payment') ?? ''
  const valid = UUID.test(id)
  const queryClient = useQueryClient()
  const vendor = useVendor()
  const [startedAt] = useState(() => Date.now())
  const [timedOut, setTimedOut] = useState(false)

  const result = useQuery({
    queryKey: billingKeys.payment(id),
    queryFn: () => getPayment(id),
    enabled: valid,
    refetchInterval: (query) => (isOpen(query.state.data?.payment) && Date.now() - startedAt < POLL_LIMIT_MS ? POLL_MS : false),
  })
  const payment = result.data?.payment
  const done = payment !== undefined && !isOpen(payment)

  // When the polling window closes, say so ("still waiting").
  useEffect(() => {
    if (done) return
    const timer = window.setTimeout(() => setTimedOut(true), POLL_LIMIT_MS + 500)
    return () => window.clearTimeout(timer)
  }, [done])

  // A confirmed payment changes the plan, products and store visibility.
  useEffect(() => {
    if (payment?.status !== 'successful' || payment.fulfilled_at === null) return
    void queryClient.invalidateQueries({ queryKey: billingKeys.overview })
    void vendor.refresh()
    // Only when it turns successful.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payment?.status, payment?.fulfilled_at])

  if (!valid) {
    return (
      <div className="pay-result">
        <h1>Payment not found</h1>
        <p className="muted">This link is missing its payment reference.</p>
        <Link to="/vendor/plan" className="btn btn--primary btn--md">Go to Plan & billing</Link>
      </div>
    )
  }
  if (result.isPending) return <LoadingBlock label="Checking your payment…" />
  if (result.isError || payment === undefined) {
    return (
      <div className="pay-result">
        <div className="pay-result__art"><HiddenStoreArt /></div>
        <h1>We couldn’t check this payment</h1>
        <p className="muted">Check your connection and try again. If money left your account, it will still be applied: we keep checking with Fapshi.</p>
        <div className="pay-result__actions">
          <button type="button" className="btn btn--primary btn--md" onClick={() => void result.refetch()}>Try again</button>
          <Link to="/vendor/plan" className="btn btn--secondary btn--md">Plan & billing</Link>
        </div>
      </div>
    )
  }

  if (payment.status === 'successful' && payment.fulfilled_at !== null) {
    return (
      <div className="pay-result" role="status">
        <div className="pay-result__art"><ConfirmedArt /></div>
        <span className="g-chip g-chip--ok"><Icon name="check-circle" size={16} /> Payment confirmed</span>
        <h1>Thank you, you’re all set</h1>
        <p>{startedText(payment)}</p>
        <dl className="pay-result__receipt">
          <div><dt>For</dt><dd>{purposeLabel(payment)}</dd></div>
          <div><dt>Amount</dt><dd>{fcfa(payment.amount)}</dd></div>
          <div><dt>Paid with</dt><dd>{payment.medium ?? 'Mobile Money'}</dd></div>
          <div><dt>Confirmed</dt><dd>{formatDate(payment.confirmed_at ?? payment.fulfilled_at, true)}</dd></div>
        </dl>
        <div className="pay-result__actions">
          <Link to="/vendor" className="btn btn--primary btn--md">Go to Studio</Link>
          <Link to="/vendor/plan" className="btn btn--secondary btn--md">Plan & billing</Link>
        </div>
      </div>
    )
  }

  if (payment.status === 'failed' || payment.status === 'expired') {
    return (
      <div className="pay-result" role="alert">
        <div className="pay-result__art"><HiddenStoreArt /></div>
        <span className="g-chip g-chip--danger"><Icon name="alert" size={16} /> {payment.status === 'expired' ? 'Payment expired' : 'Payment not completed'}</span>
        <h1>{payment.status === 'expired' ? 'This payment link has expired' : 'The payment didn’t go through'}</h1>
        <p className="muted">Nothing was applied for this attempt. Check that your Mobile Money account has enough balance and that you approved the prompt, then try again. If money left your account anyway, contact us with the reference <strong>{payment.id.slice(0, 8).toUpperCase()}</strong>.</p>
        <div className="pay-result__actions">
          <Link to="/vendor/plan#plans" className="btn btn--primary btn--md">Try again</Link>
          <Link to="/vendor" className="btn btn--secondary btn--md">Back to Studio</Link>
        </div>
      </div>
    )
  }

  return (
    <div className="pay-result" role="status" aria-live="polite">
      <div className="pay-result__art pay-result__art--waiting"><WaitingArt /></div>
      <h1>{timedOut ? 'Still waiting for confirmation' : 'Confirming your payment…'}</h1>
      <p className="muted">
        {timedOut
          ? 'Fapshi hasn’t confirmed this payment yet. If you approved it on your phone, it will be applied automatically within a few minutes; check Plan & billing later. You can leave this page.'
          : 'Approve the Mobile Money prompt on your phone if you haven’t yet. This usually takes less than a minute.'}
      </p>
      <dl className="pay-result__receipt">
        <div><dt>For</dt><dd>{purposeLabel(payment)}</dd></div>
        <div><dt>Amount</dt><dd>{fcfa(payment.amount)}</dd></div>
      </dl>
      <div className="pay-result__actions">
        {payment.checkout_url ? <a href={payment.checkout_url} className="btn btn--secondary btn--md">Open the payment page again</a> : null}
        {timedOut ? <button type="button" className="btn btn--primary btn--md" onClick={() => void result.refetch()}>Check again</button> : null}
        <Link to="/vendor/plan" className="btn btn--secondary btn--md">Plan & billing</Link>
      </div>
    </div>
  )
}
