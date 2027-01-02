/**
 * Studio banner for the store plan (DEC-0067): the store is hidden, the trial
 * or plan ends within a week, or products are paused. One message at a
 * time, most urgent first; nothing on the plan pages themselves.
 */

import { Link, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Icon } from '../../components/icons.tsx'
import { billingKeys, formatDate, getBilling } from './billing-api.ts'
import { IconBadge } from './plan-parts.tsx'

export function PlanBanner() {
  const location = useLocation()
  const overview = useQuery({ queryKey: billingKeys.overview, queryFn: getBilling, staleTime: 60_000 })
  if (location.pathname.startsWith('/vendor/plan')) return null
  const plan = overview.data?.plan
  if (plan === undefined) return null

  if (plan.state === 'lapsed') {
    return (
      <div className="plan-banner plan-banner--danger" role="alert">
        <IconBadge icon="eye-off" tone="danger" />
        <p><strong>Your store is hidden from shoppers.</strong> Your {plan.trial?.running === false && overview.data?.payments.some((item) => item.status === 'successful') ? 'plan' : 'free trial'} has ended. Nothing is deleted: choose a plan to be visible again.</p>
        <div className="plan-banner__actions">
          <Link to="/vendor/plan#plans" className="btn btn--solid btn--sm">Choose a plan</Link>
        </div>
      </div>
    )
  }
  const left = plan.days_left ?? 0
  if ((plan.state === 'trial' && left <= 7) || (plan.state === 'paid' && left <= 3)) {
    return (
      <div className="plan-banner plan-banner--warn" role="status">
        <IconBadge icon="clock" tone="warn" />
        <p>
          <strong>{plan.state === 'trial' ? 'Your free trial' : 'Your plan'} ends in {left} {left === 1 ? 'day' : 'days'}</strong> ({formatDate(plan.covered_until)}). After that your store is hidden until you pay.
        </p>
        <div className="plan-banner__actions">
          <Link to="/vendor/plan#plans" className="btn btn--solid btn--sm">{plan.state === 'trial' ? 'Choose a plan' : 'Renew'}</Link>
        </div>
      </div>
    )
  }
  if (plan.usage.paused > 0) {
    return (
      <div className="plan-banner" role="status">
        <IconBadge icon="pause" />
        <p><strong>{plan.usage.paused} product{plan.usage.paused === 1 ? ' is' : 's are'} paused:</strong> your plan has {plan.allowance} product spaces.</p>
        <div className="plan-banner__actions">
          <Link to="/vendor/plan" className="btn btn--secondary btn--sm">See options</Link>
        </div>
      </div>
    )
  }
  if (plan.state === 'trial') {
    return (
      <div className="plan-banner plan-banner--quiet" role="status">
        <IconBadge icon="sparkles" size={32} />
        <p><strong>Free trial</strong> · {left} {left === 1 ? 'day' : 'days'} left · {plan.usage.products} of {plan.allowance} products</p>
        <div className="plan-banner__actions">
          <Link to="/vendor/plan" className="btn btn--ghost btn--sm">See plans <Icon name="chevron-right" size={16} /></Link>
        </div>
      </div>
    )
  }
  return null
}
