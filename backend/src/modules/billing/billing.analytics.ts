import type { Pool } from 'pg'
import type { DateRange } from '../../platform/http/date-range.ts'

/**
 * Billing analytics for the admin portal (Analytics → Billing & revenue).
 * Aggregates only: revenue, payments, subscriptions and add-ons over a
 * window, the same window before it, a snapshot of now and the latest
 * billing audit entries. Payments are to the platform (FR-BILL-005); there
 * are no buyer payments to report.
 *
 * Definitions (also sent to the portal):
 * - Revenue is the amount of successful payments, counted when Fapshi
 *   confirmed them (confirmed_at; fulfilled_at or the last update when
 *   Fapshi gave no date).
 * - Checkouts and their outcomes are counted when the checkout started.
 * - Trials started exclude the one-time backfill of vendors that existed
 *   before plans (DEC-0067).
 */

const REVENUE_AT = `COALESCE(bp.confirmed_at, bp.fulfilled_at, bp.updated_at)`

export const BILLING_SERIES = [
  'revenue_plan',
  'revenue_extra_spaces',
  'revenue_boost',
  'payments_successful',
  'payments_failed',
  'payments_expired',
  'payments_open',
  'plans_growth',
  'plans_business',
  'trials_started',
] as const

export type BillingSeriesKey = (typeof BILLING_SERIES)[number]

export interface BillingWindowTotals {
  revenue: number
  revenue_plan: number
  revenue_extra_spaces: number
  revenue_boost: number
  successful_payments: number
  paying_vendors: number
  plan_purchases: number
  extra_spaces_sold: number
  boosts_sold: number
  checkouts: number
  checkouts_successful: number
  checkouts_unsuccessful: number
  trials_started: number
}

export interface KeyAmount {
  key: string
  amount: number
  count: number
}

export interface BillingActivity {
  id: string
  action: string
  actor_name: string | null
  target_type: string
  target_id: string | null
  metadata: Record<string, unknown>
  created_at: Date
}

export interface BillingAnalytics {
  buckets: string[]
  series: Record<BillingSeriesKey, number[]>
  totals: BillingWindowTotals
  previous: BillingWindowTotals
  snapshot: {
    vendors_by_plan: KeyAmount[]
    trial: number
    paid: number
    lapsed: number
    extra_spaces_live: number
    purchased_boosts_live: number
    granted_boosts_live: number
    open_payments: number
    unapplied_payments: number
  }
  breakdowns: {
    revenue_by_plan: KeyAmount[]
    revenue_by_method: KeyAmount[]
    boosts_by_kind: KeyAmount[]
  }
  recent_activity: BillingActivity[]
}

function num(value: unknown): number {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) ? parsed : 0
}

export function createBillingAnalytics(pool: Pick<Pool, 'query'>) {
  async function buckets(range: DateRange): Promise<string[]> {
    const result = await pool.query<{ bucket: string }>(
      `SELECT to_char(b, 'YYYY-MM-DD') AS bucket
       FROM generate_series(
         date_trunc($3, $1::timestamptz AT TIME ZONE 'UTC'),
         date_trunc($3, ($2::timestamptz - interval '1 millisecond') AT TIME ZONE 'UTC'),
         ('1 ' || $3)::interval
       ) AS b`,
      [range.from, range.to, range.granularity],
    )
    return result.rows.map((row) => row.bucket)
  }

  async function series(range: DateRange, labels: string[]): Promise<Record<BillingSeriesKey, number[]>> {
    const index = new Map(labels.map((label, position) => [label, position]))
    const out = Object.fromEntries(BILLING_SERIES.map((key) => [key, labels.map(() => 0)])) as Record<BillingSeriesKey, number[]>
    const add = (key: BillingSeriesKey, bucket: string, value: number) => {
      const position = index.get(bucket)
      if (position !== undefined) out[key][position] = (out[key][position] ?? 0) + value
    }
    const params = [range.from, range.to, range.granularity]
    const [revenue, outcomes, trials] = await Promise.all([
      pool.query<{ bucket: string; purpose: string; plan_code: string | null; amount: string; count: string }>(
        `SELECT to_char(date_trunc($3, ${REVENUE_AT} AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS bucket,
                bp.purpose, bp.details ->> 'plan_code' AS plan_code,
                sum(bp.amount)::text AS amount, count(*)::text AS count
         FROM billing_payments bp
         WHERE bp.status = 'successful' AND ${REVENUE_AT} >= $1 AND ${REVENUE_AT} < $2
         GROUP BY 1, 2, 3`,
        params,
      ),
      pool.query<{ bucket: string; status: string; count: string }>(
        `SELECT to_char(date_trunc($3, bp.created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS bucket,
                bp.status, count(*)::text AS count
         FROM billing_payments bp
         WHERE bp.created_at >= $1 AND bp.created_at < $2
         GROUP BY 1, 2`,
        params,
      ),
      pool.query<{ bucket: string; count: string }>(
        `SELECT to_char(date_trunc($3, p.starts_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS bucket, count(*)::text AS count
         FROM vendor_plan_periods p
         WHERE p.billing = 'trial' AND p.source = 'trial' AND p.starts_at >= $1 AND p.starts_at < $2
         GROUP BY 1`,
        params,
      ),
    ])
    for (const row of revenue.rows) {
      const amount = num(row.amount)
      if (row.purpose === 'plan') {
        add('revenue_plan', row.bucket, amount)
        if (row.plan_code === 'growth') add('plans_growth', row.bucket, num(row.count))
        if (row.plan_code === 'business') add('plans_business', row.bucket, num(row.count))
      } else if (row.purpose === 'extra_spaces') {
        add('revenue_extra_spaces', row.bucket, amount)
      } else if (row.purpose === 'boost') {
        add('revenue_boost', row.bucket, amount)
      }
    }
    for (const row of outcomes.rows) {
      const key: BillingSeriesKey = row.status === 'successful'
        ? 'payments_successful'
        : row.status === 'failed'
          ? 'payments_failed'
          : row.status === 'expired' ? 'payments_expired' : 'payments_open'
      add(key, row.bucket, num(row.count))
    }
    for (const row of trials.rows) add('trials_started', row.bucket, num(row.count))
    return out
  }

  async function windowTotals(from: Date, to: Date): Promise<BillingWindowTotals> {
    const [payments, trials] = await Promise.all([
      pool.query<Record<string, string>>(
        `WITH paid AS (
           SELECT bp.* FROM billing_payments bp
           WHERE bp.status = 'successful' AND ${REVENUE_AT} >= $1 AND ${REVENUE_AT} < $2
         ), started AS (
           SELECT bp.status FROM billing_payments bp WHERE bp.created_at >= $1 AND bp.created_at < $2
         )
         SELECT
           (SELECT COALESCE(sum(amount), 0) FROM paid)::text AS revenue,
           (SELECT COALESCE(sum(amount), 0) FROM paid WHERE purpose = 'plan')::text AS revenue_plan,
           (SELECT COALESCE(sum(amount), 0) FROM paid WHERE purpose = 'extra_spaces')::text AS revenue_extra_spaces,
           (SELECT COALESCE(sum(amount), 0) FROM paid WHERE purpose = 'boost')::text AS revenue_boost,
           (SELECT count(*) FROM paid)::text AS successful_payments,
           (SELECT count(DISTINCT vendor_id) FROM paid)::text AS paying_vendors,
           (SELECT count(*) FROM paid WHERE purpose = 'plan')::text AS plan_purchases,
           (SELECT COALESCE(sum((details ->> 'quantity')::integer), 0) FROM paid WHERE purpose = 'extra_spaces')::text AS extra_spaces_sold,
           (SELECT count(*) FROM paid WHERE purpose = 'boost')::text AS boosts_sold,
           (SELECT count(*) FROM started)::text AS checkouts,
           (SELECT count(*) FROM started WHERE status = 'successful')::text AS checkouts_successful,
           (SELECT count(*) FROM started WHERE status IN ('failed', 'expired'))::text AS checkouts_unsuccessful`,
        [from, to],
      ),
      pool.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM vendor_plan_periods p
         WHERE p.billing = 'trial' AND p.source = 'trial' AND p.starts_at >= $1 AND p.starts_at < $2`,
        [from, to],
      ),
    ])
    const row = payments.rows[0] ?? {}
    return {
      revenue: num(row.revenue),
      revenue_plan: num(row.revenue_plan),
      revenue_extra_spaces: num(row.revenue_extra_spaces),
      revenue_boost: num(row.revenue_boost),
      successful_payments: num(row.successful_payments),
      paying_vendors: num(row.paying_vendors),
      plan_purchases: num(row.plan_purchases),
      extra_spaces_sold: num(row.extra_spaces_sold),
      boosts_sold: num(row.boosts_sold),
      checkouts: num(row.checkouts),
      checkouts_successful: num(row.checkouts_successful),
      checkouts_unsuccessful: num(row.checkouts_unsuccessful),
      trials_started: num(trials.rows[0]?.count),
    }
  }

  async function snapshot(): Promise<BillingAnalytics['snapshot']> {
    const [plans, live] = await Promise.all([
      pool.query<{ plan_code: string | null; billing: string | null; count: string }>(
        `SELECT cur.plan_code, cur.billing, count(*)::text AS count
         FROM vendors v
         LEFT JOIN LATERAL (
           SELECT p.plan_code, p.billing FROM vendor_plan_periods p
           WHERE p.vendor_id = v.id AND p.cancelled_at IS NULL AND p.starts_at <= now() AND p.ends_at > now()
           ORDER BY p.starts_at DESC LIMIT 1
         ) cur ON true
         WHERE v.deleted_at IS NULL
         GROUP BY 1, 2`,
      ),
      pool.query<Record<string, string>>(
        `SELECT
           (SELECT COALESCE(sum(quantity), 0) FROM vendor_extra_spaces WHERE starts_at <= now() AND ends_at > now())::text AS extra_spaces_live,
           (SELECT count(*) FROM boosts WHERE source = 'purchased' AND ended_at IS NULL AND starts_at <= now() AND ends_at > now())::text AS purchased_boosts_live,
           (SELECT count(*) FROM boosts WHERE source = 'granted' AND ended_at IS NULL AND starts_at <= now() AND ends_at > now())::text AS granted_boosts_live,
           (SELECT count(*) FROM billing_payments WHERE status IN ('created', 'pending') AND created_at > now() - interval '25 hours')::text AS open_payments,
           (SELECT count(*) FROM billing_payments WHERE status = 'successful' AND fulfilled_at IS NULL)::text AS unapplied_payments`,
      ),
    ])
    let trial = 0
    let paid = 0
    let lapsed = 0
    const byPlan = new Map<string, number>()
    for (const row of plans.rows) {
      const count = num(row.count)
      const key = row.plan_code === null ? 'lapsed' : row.plan_code === 'trial' ? 'trial' : `${row.plan_code}_${row.billing ?? 'monthly'}`
      byPlan.set(key, (byPlan.get(key) ?? 0) + count)
      if (row.plan_code === null) lapsed += count
      else if (row.plan_code === 'trial') trial += count
      else paid += count
    }
    const order = ['trial', 'growth_weekly', 'growth_monthly', 'business_weekly', 'business_monthly', 'lapsed']
    const rank = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length)
    const vendorsByPlan = [...byPlan.entries()]
      .map(([key, count]) => ({ key, amount: count, count }))
      .sort((a, b) => rank(a.key) - rank(b.key))
    const row = live.rows[0] ?? {}
    return {
      vendors_by_plan: vendorsByPlan,
      trial,
      paid,
      lapsed,
      extra_spaces_live: num(row.extra_spaces_live),
      purchased_boosts_live: num(row.purchased_boosts_live),
      granted_boosts_live: num(row.granted_boosts_live),
      open_payments: num(row.open_payments),
      unapplied_payments: num(row.unapplied_payments),
    }
  }

  async function breakdowns(range: DateRange): Promise<BillingAnalytics['breakdowns']> {
    const params = [range.from, range.to]
    const window = `bp.status = 'successful' AND ${REVENUE_AT} >= $1 AND ${REVENUE_AT} < $2`
    const [plans, methods, boosts] = await Promise.all([
      pool.query<{ key: string; amount: string; count: string }>(
        `SELECT (bp.details ->> 'plan_code') || '_' || (bp.details ->> 'billing') AS key,
                sum(bp.amount)::text AS amount, count(*)::text AS count
         FROM billing_payments bp WHERE bp.purpose = 'plan' AND ${window}
         GROUP BY 1 ORDER BY sum(bp.amount) DESC`,
        params,
      ),
      pool.query<{ key: string; amount: string; count: string }>(
        `SELECT COALESCE(NULLIF(lower(bp.medium), ''), 'unknown') AS key, sum(bp.amount)::text AS amount, count(*)::text AS count
         FROM billing_payments bp WHERE ${window}
         GROUP BY 1 ORDER BY sum(bp.amount) DESC`,
        params,
      ),
      pool.query<{ key: string; amount: string; count: string }>(
        `SELECT (bp.details ->> 'target_type') || '_' || (bp.details ->> 'days') AS key,
                sum(bp.amount)::text AS amount, count(*)::text AS count
         FROM billing_payments bp WHERE bp.purpose = 'boost' AND ${window}
         GROUP BY 1 ORDER BY count(*) DESC`,
        params,
      ),
    ])
    const map = (rows: { key: string; amount: string; count: string }[]) => rows.map((row) => ({ key: row.key, amount: num(row.amount), count: num(row.count) }))
    return { revenue_by_plan: map(plans.rows), revenue_by_method: map(methods.rows), boosts_by_kind: map(boosts.rows) }
  }

  async function recentActivity(limit: number): Promise<BillingActivity[]> {
    const result = await pool.query<Record<string, unknown>>(
      `SELECT a.id, a.action, a.target_type, a.target_id, a.metadata, a.created_at, u.display_name AS actor_name
       FROM audit_log a LEFT JOIN users u ON u.id = a.actor_user_id
       WHERE a.action LIKE 'billing.%'
       ORDER BY a.created_at DESC LIMIT $1`,
      [limit],
    )
    return result.rows.map((row) => ({
      id: String(row.id),
      action: String(row.action),
      actor_name: (row.actor_name as string | null) ?? null,
      target_type: String(row.target_type),
      target_id: (row.target_id as string | null) ?? null,
      metadata: (row.metadata as Record<string, unknown> | null) ?? {},
      created_at: row.created_at as Date,
    }))
  }

  return {
    async load(range: DateRange, previous: DateRange): Promise<BillingAnalytics> {
      const labels = await buckets(range)
      const [seriesValues, totals, before, now, parts, recent] = await Promise.all([
        series(range, labels),
        windowTotals(range.from, range.to),
        windowTotals(previous.from, previous.to),
        snapshot(),
        breakdowns(range),
        recentActivity(10),
      ])
      return { buckets: labels, series: seriesValues, totals, previous: before, snapshot: now, breakdowns: parts, recent_activity: recent }
    },
  }
}

export type BillingAnalyticsReader = ReturnType<typeof createBillingAnalytics>
