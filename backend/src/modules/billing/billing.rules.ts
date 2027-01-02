import type { PlanPeriod, VendorEntitlement } from '../../platform/billing/entitlement.ts'
import { BILLING_DAYS, DAY_MS, planPrice, type PlanBilling, type StorePlan } from '../../platform/billing/plans.ts'

/**
 * How a confirmed plan payment changes a vendor's cover (DEC-0067). Pure, so
 * the rules are tested without a database.
 *
 * - No cover (lapsed): the new period starts now.
 * - During the trial: starts now, and the trial days left are added at the
 *   end (the trial is cut short and marked so).
 * - A higher plan while paid: starts now; the unused value of the current and
 *   queued periods is converted into days of the new plan.
 * - The same or a lower plan while paid: queued after the current cover ends.
 */

export type PlanChangeKind = 'new' | 'trial_upgrade' | 'upgrade' | 'renewal'

export interface PlanChange {
  kind: PlanChangeKind
  startsAt: Date
  endsAt: Date
  /** Period to end now (the trial or the current paid period). */
  cutShortId: string | null
  /** Queued periods replaced by an upgrade; their value moved into the new period. */
  cancelIds: string[]
  /** Days added on top of the plan's own length (trial days left or converted value). */
  carriedDays: number
}

/** FCFA per day of a plan bought a given way; 0 when it is not sold. */
export function dailyRate(plan: StorePlan | undefined, billing: PlanPeriod['billing']): number {
  if (plan === undefined || billing === 'trial') return 0
  const price = planPrice(plan, billing) ?? (plan.priceMonthly !== null ? plan.priceMonthly * (BILLING_DAYS[billing] / BILLING_DAYS.monthly) : null)
  return price === null ? 0 : price / BILLING_DAYS[billing]
}

function roundToMinute(ms: number): number {
  return Math.round(ms / 60_000) * 60_000
}

export function planChangeFor(input: {
  now: Date
  entitlement: VendorEntitlement
  plans: readonly StorePlan[]
  plan: StorePlan
  billing: PlanBilling
}): PlanChange {
  const { now, entitlement, plans, plan, billing } = input
  const at = now.getTime()
  const length = BILLING_DAYS[billing] * DAY_MS
  const current = entitlement.current

  if (entitlement.state === 'lapsed' || current === null) {
    return { kind: 'new', startsAt: now, endsAt: new Date(at + length), cutShortId: null, cancelIds: [], carriedDays: 0 }
  }

  if (entitlement.state === 'trial') {
    const left = Math.max(0, current.endsAt.getTime() - at)
    return {
      kind: 'trial_upgrade',
      startsAt: now,
      endsAt: new Date(roundToMinute(at + length + left)),
      cutShortId: current.id,
      cancelIds: entitlement.queued.map((period) => period.id),
      carriedDays: left / DAY_MS,
    }
  }

  const currentPlan = entitlement.plan
  const higher = currentPlan !== null && plan.sortOrder > currentPlan.sortOrder
  if (!higher) {
    const startsAt = entitlement.coveredUntil ?? now
    return {
      kind: 'renewal',
      startsAt,
      endsAt: new Date(startsAt.getTime() + length),
      cutShortId: null,
      cancelIds: [],
      carriedDays: 0,
    }
  }

  // Upgrade: value left (FCFA) in the current and queued periods, at the
  // rate each was bought, becomes days of the new plan.
  const byCode = new Map(plans.map((item) => [item.code, item]))
  let value = 0
  for (const period of [current, ...entitlement.queued]) {
    const remaining = period.endsAt.getTime() - Math.max(period.startsAt.getTime(), at)
    if (remaining > 0) value += (remaining / DAY_MS) * dailyRate(byCode.get(period.planCode), period.billing)
  }
  const rate = dailyRate(plan, billing)
  const carriedDays = rate > 0 ? value / rate : 0
  return {
    kind: 'upgrade',
    startsAt: now,
    endsAt: new Date(roundToMinute(at + length + carriedDays * DAY_MS)),
    cutShortId: current.id,
    cancelIds: entitlement.queued.map((period) => period.id),
    carriedDays,
  }
}
