import type { Pool } from 'pg'

/**
 * Store plans (DEC-0067). Values live in `plans.config` and
 * `platform_config` so the portal can change them without code (BR-032).
 */

export type PlanCode = 'trial' | 'growth' | 'business'
export type PlanBilling = 'weekly' | 'monthly'

export interface StorePlan {
  code: string
  name: { en: string; fr: string }
  isActive: boolean
  productSpaces: number
  reelMaxSeconds: number
  reelsPerMonth: number
  /** FCFA; null when the plan is not sold that way (the trial). */
  priceMonthly: number | null
  priceWeekly: number | null
  trialDays: number | null
  analytics: string
  extras: string[]
  sortOrder: number
}

export interface BillingPrices {
  extraSpacePrice: number
  extraSpaceDays: number
  boostPrice3Days: number
  boostPrice7Days: number
}

/** Days a paid period lasts (DEC-0067, Proposed: a month is 30 days). */
export const BILLING_DAYS: Readonly<Record<PlanBilling, number>> = { weekly: 7, monthly: 30 }
export const DAY_MS = 86_400_000

type Queryable = Pick<Pool, 'query'>

function integer(value: unknown, fallback: number): number {
  const parsed = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback
}

function price(value: unknown): number | null {
  if (value === null || value === undefined) return null
  const parsed = integer(value, -1)
  return parsed >= 100 ? parsed : null
}

export function readPlan(row: { code: string; name: unknown; is_active: boolean; config: unknown }): StorePlan {
  const config = (typeof row.config === 'object' && row.config !== null ? row.config : {}) as Record<string, unknown>
  const name = (typeof row.name === 'object' && row.name !== null ? row.name : {}) as Record<string, unknown>
  const en = typeof name.en === 'string' ? name.en : row.code
  return {
    code: row.code,
    name: { en, fr: typeof name.fr === 'string' ? name.fr : en },
    isActive: row.is_active,
    productSpaces: integer(config.product_spaces, 0),
    reelMaxSeconds: integer(config.reel_max_seconds, 30),
    reelsPerMonth: integer(config.reels_per_month, 0),
    priceMonthly: price(config.price_monthly),
    priceWeekly: price(config.price_weekly),
    trialDays: config.trial_days === undefined ? null : integer(config.trial_days, 30),
    analytics: typeof config.analytics === 'string' ? config.analytics : 'basic',
    extras: Array.isArray(config.extras) ? config.extras.filter((item): item is string => typeof item === 'string') : [],
    sortOrder: integer(config.sort_order, 0),
  }
}

/** Store plans in display order (trial first). */
export async function loadStorePlans(db: Queryable): Promise<StorePlan[]> {
  const result = await db.query<{ code: string; name: unknown; is_active: boolean; config: unknown }>(
    `SELECT code, name, is_active, config FROM plans WHERE code IN ('trial', 'growth', 'business')`,
  )
  return result.rows.map(readPlan).sort((a, b) => a.sortOrder - b.sortOrder)
}

export function planPrice(plan: StorePlan, billing: PlanBilling): number | null {
  return billing === 'weekly' ? plan.priceWeekly : plan.priceMonthly
}

export async function loadBillingPrices(db: Queryable): Promise<BillingPrices> {
  const result = await db.query<{ key: string; value: unknown }>(
    `SELECT key, value FROM platform_config
     WHERE key IN ('billing.extra_space_price', 'billing.extra_space_days',
                   'billing.boost_price_3_days', 'billing.boost_price_7_days')`,
  )
  const values = new Map(result.rows.map((row) => [row.key, row.value]))
  return {
    extraSpacePrice: Math.max(1, integer(values.get('billing.extra_space_price'), 200)),
    extraSpaceDays: Math.max(1, integer(values.get('billing.extra_space_days'), 30)),
    boostPrice3Days: Math.max(100, integer(values.get('billing.boost_price_3_days'), 500)),
    boostPrice7Days: Math.max(100, integer(values.get('billing.boost_price_7_days'), 1000)),
  }
}
