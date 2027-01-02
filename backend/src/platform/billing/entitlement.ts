import type { Pool } from 'pg'
import { loadStorePlans, type StorePlan } from './plans.ts'

/**
 * What a vendor may do right now (DEC-0067). One plan covers the vendor and
 * all its stores. A vendor is covered while a period in vendor_plan_periods
 * covers now; the covering period with the latest start is the current plan.
 * Without one the vendor has lapsed: its stores are hidden from the public
 * (see visibility.ts) and it cannot add products or posts until it pays.
 */

export type EntitlementState = 'trial' | 'paid' | 'lapsed'

export interface PlanPeriod {
  id: string
  planCode: string
  billing: 'trial' | 'weekly' | 'monthly'
  startsAt: Date
  endsAt: Date
  source: string
  paymentId: string | null
}

export interface VendorEntitlement {
  state: EntitlementState
  current: PlanPeriod | null
  plan: StorePlan | null
  /** Paid periods that start later (renewals, lower plans). */
  queued: PlanPeriod[]
  /** End of unbroken cover from now, queued periods included; null when lapsed. */
  coveredUntil: Date | null
  /** The vendor's one trial, whether running, over or ended early by an upgrade. */
  trial: { startsAt: Date; endsAt: Date; endedEarly: boolean } | null
  productSpaces: number
  /** Extra spaces in force; they count only on a paid plan. */
  extraSpaces: number
  /** Products the vendor may have published (and created) now. */
  allowance: number
  reelMaxSeconds: number
  reelsPerMonth: number
}

type Queryable = Pick<Pool, 'query'>

interface PeriodRow {
  id: string
  plan_code: string
  billing: 'trial' | 'weekly' | 'monthly'
  starts_at: Date
  ends_at: Date
  cut_short_from: Date | null
  source: string
  payment_id: string | null
}

function toPeriod(row: PeriodRow): PlanPeriod {
  return {
    id: row.id,
    planCode: row.plan_code,
    billing: row.billing,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    source: row.source,
    paymentId: row.payment_id,
  }
}

/** End of unbroken cover starting with `current`, joining queued periods that touch it. */
export function coverEnd(current: PlanPeriod, queued: readonly PlanPeriod[]): Date {
  let end = current.endsAt.getTime()
  for (const period of [...queued].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())) {
    if (period.startsAt.getTime() > end + 1000) break
    end = Math.max(end, period.endsAt.getTime())
  }
  return new Date(end)
}

export async function loadVendorEntitlement(
  db: Queryable,
  vendorId: string,
  options: { now?: Date; plans?: StorePlan[] } = {},
): Promise<VendorEntitlement> {
  const now = options.now ?? new Date()
  const [periods, extras, plans] = await Promise.all([
    db.query<PeriodRow>(
      `SELECT id, plan_code, billing, starts_at, ends_at, cut_short_from, source, payment_id
       FROM vendor_plan_periods
       WHERE vendor_id = $1 AND cancelled_at IS NULL AND (ends_at > $2 OR billing = 'trial')
       ORDER BY starts_at`,
      [vendorId, now],
    ),
    db.query<{ total: string | null }>(
      `SELECT COALESCE(sum(quantity), 0)::text AS total FROM vendor_extra_spaces
       WHERE vendor_id = $1 AND starts_at <= $2 AND ends_at > $2`,
      [vendorId, now],
    ),
    options.plans !== undefined ? Promise.resolve(options.plans) : loadStorePlans(db),
  ])

  const at = now.getTime()
  const rows = periods.rows
  const trialRow = rows.find((row) => row.billing === 'trial')
  const live = rows.filter((row) => row.ends_at.getTime() > at)
  const covering = live.filter((row) => row.starts_at.getTime() <= at)
  const currentRow = covering.length > 0 ? covering[covering.length - 1] : undefined
  const current = currentRow !== undefined ? toPeriod(currentRow) : null
  const queued = live.filter((row) => row.starts_at.getTime() > at).map(toPeriod)
  const plan = current !== null ? plans.find((item) => item.code === current.planCode) ?? null : null

  const state: EntitlementState = current === null || plan === null
    ? 'lapsed'
    : current.billing === 'trial' ? 'trial' : 'paid'
  const extraSpaces = state === 'paid' ? Number(extras.rows[0]?.total ?? 0) : 0
  const productSpaces = state === 'lapsed' || plan === null ? 0 : plan.productSpaces

  return {
    state,
    current: state === 'lapsed' ? null : current,
    plan: state === 'lapsed' ? null : plan,
    queued,
    coveredUntil: state === 'lapsed' || current === null ? null : coverEnd(current, queued),
    trial: trialRow !== undefined
      ? { startsAt: trialRow.starts_at, endsAt: trialRow.ends_at, endedEarly: trialRow.cut_short_from !== null }
      : null,
    productSpaces,
    extraSpaces,
    allowance: productSpaces + extraSpaces,
    reelMaxSeconds: state === 'lapsed' || plan === null ? 0 : plan.reelMaxSeconds,
    reelsPerMonth: state === 'lapsed' || plan === null ? 0 : plan.reelsPerMonth,
  }
}
