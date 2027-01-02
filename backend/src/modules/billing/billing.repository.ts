import type { Pool, PoolClient } from 'pg'
import { syncProductAllowance } from '../../platform/billing/allowance.ts'
import { loadVendorEntitlement, type VendorEntitlement } from '../../platform/billing/entitlement.ts'
import { openPendingStoresOfPaidVendor } from '../../platform/billing/ownership.ts'
import { DAY_MS, loadBillingPrices, loadStorePlans, readPlan, type BillingPrices, type StorePlan } from '../../platform/billing/plans.ts'
import { vendorCoveredSql } from '../../platform/billing/visibility.ts'
import { storePlanTermsVersion, type TermsVersion } from '../../platform/legal/terms.ts'
import { insertNotification, type NotificationInput } from '../../platform/notifications.ts'
import { planChangeFor, type PlanChange } from './billing.rules.ts'

/**
 * Billing data (DEC-0067): store plans, payments to the platform (FR-BILL-005;
 * never buyer payments), plan periods and add-ons.
 *
 * Cross-module writes, documented here: fulfilment inserts a purchased row
 * in `boosts` (promotion owns staff changes to it) and pauses or restores
 * products through platform/billing/allowance.ts. Reads `vendors`, `stores`,
 * `products`, `posts` to check ownership and what may be boosted.
 */

export type PaymentPurpose = 'plan' | 'extra_spaces' | 'boost'
export type PaymentStatus = 'created' | 'pending' | 'successful' | 'failed' | 'expired'
export type BoostTargetType = 'product' | 'store' | 'post'

export interface PaymentRow {
  id: string
  vendor_id: string
  user_id: string | null
  purpose: PaymentPurpose
  details: Record<string, unknown>
  amount: number
  currency: string
  provider_trans_id: string | null
  checkout_url: string | null
  status: PaymentStatus
  medium: string | null
  last_checked_at: Date | null
  confirmed_at: Date | null
  fulfilled_at: Date | null
  fulfilment: Record<string, unknown> | null
  created_at: Date
  updated_at: Date
}

export interface AdminPaymentRow extends PaymentRow {
  business_name: string | null
  store_name: string | null
  store_slug: string | null
}

export interface VendorSummary {
  id: string
  status: string
  business_name: string | null
  created_at: Date
  main_store: { id: string; name: string; slug: string; status: string } | null
  store_count: number
}

export interface UsageCounts {
  products: number
  published: number
  paused: number
  reels_this_month: number
}

export interface BoostTarget {
  target_type: BoostTargetType
  id: string
  name: string
  store_id: string
}

export interface SubscriptionRow {
  vendor_id: string
  business_name: string | null
  store_name: string | null
  store_slug: string | null
  plan_code: string | null
  billing: string | null
  ends_at: Date | null
  trial_ends_at: Date | null
  vendor_created_at: Date
  paid_total: number
}

export interface ReminderCandidate {
  vendor_id: string
  user_id: string
  plan_code: string
  billing: string
  ends_at: Date
}

const PAYMENT_COLUMNS = `bp.id, bp.vendor_id, bp.user_id, bp.purpose, bp.details, bp.amount, bp.currency,
  bp.provider_trans_id, bp.checkout_url, bp.status, bp.medium, bp.last_checked_at, bp.confirmed_at,
  bp.fulfilled_at, bp.fulfilment, bp.created_at, bp.updated_at`

const COVERED = vendorCoveredSql('v.id')
const STORE_PUBLIC = `s.deleted_at IS NULL AND s.status = 'active' AND s.visibility = 'published'`

function mapPayment(row: Record<string, unknown>): PaymentRow {
  return {
    id: String(row.id),
    vendor_id: String(row.vendor_id),
    user_id: (row.user_id as string | null) ?? null,
    purpose: row.purpose as PaymentPurpose,
    details: (row.details as Record<string, unknown> | null) ?? {},
    amount: Number(row.amount),
    currency: String(row.currency),
    provider_trans_id: (row.provider_trans_id as string | null) ?? null,
    checkout_url: (row.checkout_url as string | null) ?? null,
    status: row.status as PaymentStatus,
    medium: (row.medium as string | null) ?? null,
    last_checked_at: (row.last_checked_at as Date | null) ?? null,
    confirmed_at: (row.confirmed_at as Date | null) ?? null,
    fulfilled_at: (row.fulfilled_at as Date | null) ?? null,
    fulfilment: (row.fulfilment as Record<string, unknown> | null) ?? null,
    created_at: row.created_at as Date,
    updated_at: row.updated_at as Date,
  }
}

/** A paid plan the vendor ended (DEC-0073). */
export interface EndedPlan {
  period_id: string
  plan_code: string
  billing: string
  /** When the plan was due to end before the vendor ended it. */
  was_ending_at: Date
  ended_at: Date
  cancelled_period_ids: string[]
  products_paused: number
}

export interface FulfilResult {
  fulfilled: boolean
  payment: PaymentRow | null
}

export interface BillingRepository {
  loadPlans(): Promise<StorePlan[]>
  loadPrices(): Promise<BillingPrices>
  findVendorForUser(userId: string): Promise<VendorSummary | null>
  loadEntitlement(vendorId: string): Promise<VendorEntitlement>
  usage(vendorId: string): Promise<UsageCounts>
  findBoostTarget(vendorId: string, targetType: BoostTargetType, id: string): Promise<BoostTarget | null>
  listBoostTargets(vendorId: string): Promise<BoostTarget[]>
  countRecentCheckouts(vendorId: string, minutes: number): Promise<number>
  createPayment(input: { vendorId: string; userId: string; purpose: PaymentPurpose; details: Record<string, unknown>; amount: number }): Promise<PaymentRow>
  attachCheckout(id: string, transId: string, url: string): Promise<void>
  markCheckoutFailed(id: string): Promise<void>
  findPayment(id: string): Promise<PaymentRow | null>
  findPaymentByTransId(transId: string): Promise<PaymentRow | null>
  listVendorPayments(vendorId: string, limit: number): Promise<PaymentRow[]>
  /** Saves what Fapshi reported; a final status never changes again. */
  recordProviderStatus(id: string, input: { status: PaymentStatus; medium: string | null; confirmedAt: Date | null }): Promise<PaymentRow | null>
  /**
   * Ends the vendor's paid plan now (DEC-0073): the current period is cut
   * short and booked periods are cancelled; nothing is refunded. Null when the
   * vendor is not on a paid plan.
   */
  endPlan(vendorId: string, userId: string, now: Date): Promise<EndedPlan | null>
  /** Applies a confirmed payment once (idempotent, transactional). */
  fulfil(paymentId: string): Promise<FulfilResult>
  openPaymentsToCheck(limit: number): Promise<PaymentRow[]>
  syncAllowances(vendorId?: string): Promise<{ paused: number; restored: number }>
  reminderCandidates(): Promise<ReminderCandidate[]>
  lapsedCandidates(): Promise<ReminderCandidate[]>
  /** Records a vendor's trial or plan ending in the audit log, once per ending. */
  auditLapse(candidate: ReminderCandidate): Promise<boolean>
  notify(input: NotificationInput): Promise<void>
  adminListPayments(filter: { status?: PaymentStatus; purpose?: PaymentPurpose; q?: string; page: number; limit: number }): Promise<{ items: AdminPaymentRow[]; total: number }>
  adminListSubscriptions(filter: { state?: 'trial' | 'paid' | 'lapsed'; q?: string; page: number; limit: number }): Promise<{ items: SubscriptionRow[]; total: number }>
  updatePlan(code: string, changes: Record<string, unknown>, actorId: string): Promise<StorePlan | null>
  updatePrices(changes: Record<string, number>, actorId: string): Promise<BillingPrices>
  auditPayment(actorId: string | null, action: string, paymentId: string, metadata: Record<string, unknown>): Promise<void>
  /** The store plan terms version shown now (DEC-0071): approved, or the draft. */
  termsVersion(): Promise<TermsVersion>
}

export function createBillingRepository(pool: Pick<Pool, 'query' | 'connect'>): BillingRepository {
  async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const result = await fn(client)
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  }

  /** target: a payment (billing_payment), a plan (plan) or null for add-on prices. */
  async function audit(
    db: Pick<Pool, 'query'>,
    actorId: string | null,
    action: string,
    target: { type: 'billing_payment' | 'plan' | 'platform_config'; id: string | null },
    metadata: Record<string, unknown>,
  ) {
    await db.query(
      `INSERT INTO audit_log (actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, $3, $4, $5)`,
      [actorId, action, target.type, target.id, JSON.stringify(metadata)],
    )
  }

  function targetSql(targetType: BoostTargetType): string {
    switch (targetType) {
      case 'product':
        return `SELECT 'product' AS target_type, pr.id, pr.name, s.id AS store_id
                FROM products pr JOIN stores s ON s.id = pr.store_id
                WHERE s.vendor_id = $1 AND pr.deleted_at IS NULL AND pr.status = 'published' AND ${STORE_PUBLIC}`
      case 'post':
        return `SELECT 'post' AS target_type, po.id, COALESCE(NULLIF(left(po.body, 80), ''), 'Reel') AS name, s.id AS store_id
                FROM posts po JOIN stores s ON s.id = po.store_id
                WHERE s.vendor_id = $1 AND po.deleted_at IS NULL AND po.status = 'published'
                  AND 'reels' = ANY(po.placements) AND ${STORE_PUBLIC}`
      default:
        return `SELECT 'store' AS target_type, s.id, s.name, s.id AS store_id
                FROM stores s WHERE s.vendor_id = $1 AND ${STORE_PUBLIC}`
    }
  }

  /** Applies a plan change inside the fulfilment transaction. */
  async function applyPlan(client: PoolClient, payment: PaymentRow, now: Date): Promise<Record<string, unknown>> {
    const plans = await loadStorePlans(client)
    const code = String(payment.details.plan_code)
    const billing = payment.details.billing === 'weekly' ? 'weekly' : 'monthly'
    const plan = plans.find((item) => item.code === code)
    if (plan === undefined) throw new Error(`Unknown plan ${code}`)
    const entitlement = await loadVendorEntitlement(client, payment.vendor_id, { now, plans })
    const change: PlanChange = planChangeFor({ now, entitlement, plans, plan, billing })
    if (change.cutShortId !== null) {
      await client.query(
        `UPDATE vendor_plan_periods
         SET cut_short_from = ends_at, ends_at = GREATEST(starts_at + interval '1 second', $2::timestamptz)
         WHERE id = $1`,
        [change.cutShortId, now],
      )
    }
    if (change.cancelIds.length > 0) {
      await client.query(
        `UPDATE vendor_plan_periods SET cancelled_at = $2 WHERE id = ANY($1::uuid[])`,
        [change.cancelIds, now],
      )
    }
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO vendor_plan_periods (vendor_id, plan_code, billing, starts_at, ends_at, source, payment_id)
       VALUES ($1, $2, $3, $4, $5, 'payment', $6) RETURNING id`,
      [payment.vendor_id, plan.code, billing, change.startsAt, change.endsAt, payment.id],
    )
    // A paid plan makes the stores the vendor's own: any still waiting for
    // review open now (DEC-0072).
    const opened = await openPendingStoresOfPaidVendor(client, payment.vendor_id)
    return {
      kind: change.kind,
      ...(opened.length > 0 ? { opened_store_ids: opened } : {}),
      period_id: inserted.rows[0]?.id ?? null,
      plan_code: plan.code,
      billing,
      starts_at: change.startsAt.toISOString(),
      ends_at: change.endsAt.toISOString(),
      carried_days: Math.round(change.carriedDays * 100) / 100,
      ...(change.cutShortId !== null ? { cut_short_period_id: change.cutShortId } : {}),
      ...(change.cancelIds.length > 0 ? { cancelled_period_ids: change.cancelIds } : {}),
    }
  }

  async function applyExtraSpaces(client: PoolClient, payment: PaymentRow, now: Date): Promise<Record<string, unknown>> {
    const quantity = Number(payment.details.quantity)
    const days = Number(payment.details.days) > 0 ? Number(payment.details.days) : 30
    const endsAt = new Date(now.getTime() + days * DAY_MS)
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO vendor_extra_spaces (vendor_id, quantity, starts_at, ends_at, payment_id)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [payment.vendor_id, quantity, now, endsAt, payment.id],
    )
    return { extra_spaces_id: inserted.rows[0]?.id ?? null, quantity, starts_at: now.toISOString(), ends_at: endsAt.toISOString() }
  }

  async function applyBoost(client: PoolClient, payment: PaymentRow, now: Date): Promise<Record<string, unknown>> {
    const targetType = String(payment.details.target_type) as BoostTargetType
    const targetId = String(payment.details.target_id)
    const days = Number(payment.details.days)
    const target = await client.query<{ store_id: string }>(
      `SELECT store_id FROM (${targetSql(targetType)}) t WHERE t.id = $2`,
      [payment.vendor_id, targetId],
    )
    // The item left public view after checkout: the boost still starts and is
    // simply skipped while hidden (DEC-0066); the store comes from the payment.
    const storeId = target.rows[0]?.store_id ?? String(payment.details.store_id)
    // A boost already running or booked on this item: start when it ends.
    const busy = await client.query<{ until: Date | null }>(
      `SELECT max(ends_at) AS until FROM boosts
       WHERE target_type = $1 AND target_id = $2 AND ended_at IS NULL AND ends_at > $3`,
      [targetType, targetId, now],
    )
    const until = busy.rows[0]?.until ?? null
    const startsAt = until !== null && until.getTime() > now.getTime() ? until : now
    const endsAt = new Date(startsAt.getTime() + days * DAY_MS)
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO boosts (target_type, target_id, store_id, source, starts_at, ends_at, note, created_by, updated_by)
       VALUES ($1, $2, $3, 'purchased', $4, $5, $6, $7, $7) RETURNING id`,
      [targetType, targetId, storeId, startsAt, endsAt, `Bought by the vendor (${days} days)`, payment.user_id],
    )
    return { boost_id: inserted.rows[0]?.id ?? null, target_type: targetType, target_id: targetId, starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString() }
  }

  return {
    loadPlans: () => loadStorePlans(pool),
    loadPrices: () => loadBillingPrices(pool),

    async findVendorForUser(userId) {
      const result = await pool.query<Record<string, unknown>>(
        `SELECT v.id, v.status, v.business_name, v.created_at,
                ms.id AS store_id, ms.name AS store_name, ms.slug AS store_slug, ms.status AS store_status,
                (SELECT count(*) FROM stores x WHERE x.vendor_id = v.id AND x.deleted_at IS NULL)::int AS store_count
         FROM vendors v
         LEFT JOIN stores ms ON ms.vendor_id = v.id AND ms.is_main AND ms.deleted_at IS NULL
         WHERE v.user_id = $1 AND v.deleted_at IS NULL
         LIMIT 1`,
        [userId],
      )
      const row = result.rows[0]
      if (row === undefined) return null
      return {
        id: String(row.id),
        status: String(row.status),
        business_name: (row.business_name as string | null) ?? null,
        created_at: row.created_at as Date,
        main_store: row.store_id === null
          ? null
          : { id: String(row.store_id), name: String(row.store_name), slug: String(row.store_slug), status: String(row.store_status) },
        store_count: Number(row.store_count ?? 0),
      }
    },

    loadEntitlement: (vendorId) => loadVendorEntitlement(pool, vendorId),

    async usage(vendorId) {
      const result = await pool.query<Record<string, string>>(
        `SELECT
           count(*) FILTER (WHERE pr.id IS NOT NULL)::text AS products,
           count(*) FILTER (WHERE pr.status = 'published')::text AS published,
           count(*) FILTER (WHERE pr.status = 'paused')::text AS paused,
           (SELECT count(*) FROM posts po JOIN stores ps ON ps.id = po.store_id
             WHERE ps.vendor_id = $1 AND 'reels' = ANY(po.placements)
               AND po.created_at >= (date_trunc('month', now() AT TIME ZONE 'Africa/Douala') AT TIME ZONE 'Africa/Douala'))::text AS reels
         FROM stores s
         LEFT JOIN products pr ON pr.store_id = s.id AND pr.deleted_at IS NULL
         WHERE s.vendor_id = $1`,
        [vendorId],
      )
      const row = result.rows[0] ?? {}
      return {
        products: Number(row.products ?? 0),
        published: Number(row.published ?? 0),
        paused: Number(row.paused ?? 0),
        reels_this_month: Number(row.reels ?? 0),
      }
    },

    async findBoostTarget(vendorId, targetType, id) {
      const result = await pool.query<BoostTarget>(
        `SELECT * FROM (${targetSql(targetType)}) t WHERE t.id = $2`,
        [vendorId, id],
      )
      return result.rows[0] ?? null
    },

    async listBoostTargets(vendorId) {
      const result = await pool.query<BoostTarget>(
        `(${targetSql('store')}) UNION ALL (${targetSql('product')} ORDER BY pr.published_at DESC NULLS LAST LIMIT 100)
         UNION ALL (${targetSql('post')} ORDER BY po.created_at DESC LIMIT 50)`,
        [vendorId],
      )
      return result.rows
    },

    async countRecentCheckouts(vendorId, minutes) {
      const result = await pool.query<{ count: string }>(
        `SELECT count(*)::text AS count FROM billing_payments
         WHERE vendor_id = $1 AND created_at > now() - make_interval(mins => $2)`,
        [vendorId, minutes],
      )
      return Number(result.rows[0]?.count ?? 0)
    },

    async createPayment(input) {
      const result = await pool.query<Record<string, unknown>>(
        `INSERT INTO billing_payments AS bp (vendor_id, user_id, purpose, details, amount)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING ${PAYMENT_COLUMNS}`,
        [input.vendorId, input.userId, input.purpose, JSON.stringify(input.details), input.amount],
      )
      return mapPayment(result.rows[0] ?? {})
    },

    async attachCheckout(id, transId, url) {
      await pool.query(
        `UPDATE billing_payments SET provider_trans_id = $2, checkout_url = $3 WHERE id = $1`,
        [id, transId, url],
      )
    },

    async markCheckoutFailed(id) {
      await pool.query(`UPDATE billing_payments SET status = 'failed' WHERE id = $1 AND status = 'created'`, [id])
    },

    async findPayment(id) {
      const result = await pool.query<Record<string, unknown>>(`SELECT ${PAYMENT_COLUMNS} FROM billing_payments bp WHERE bp.id = $1`, [id])
      return result.rows[0] === undefined ? null : mapPayment(result.rows[0])
    },

    async findPaymentByTransId(transId) {
      const result = await pool.query<Record<string, unknown>>(`SELECT ${PAYMENT_COLUMNS} FROM billing_payments bp WHERE bp.provider_trans_id = $1`, [transId])
      return result.rows[0] === undefined ? null : mapPayment(result.rows[0])
    },

    async listVendorPayments(vendorId, limit) {
      const result = await pool.query<Record<string, unknown>>(
        `SELECT ${PAYMENT_COLUMNS} FROM billing_payments bp WHERE bp.vendor_id = $1 ORDER BY bp.created_at DESC LIMIT $2`,
        [vendorId, limit],
      )
      return result.rows.map(mapPayment)
    },

    async recordProviderStatus(id, input) {
      return withTransaction(async (client) => {
        // Row lock, so only one check sees the move to a final status.
        const before = await client.query<{ status: PaymentStatus }>(`SELECT status FROM billing_payments WHERE id = $1 FOR UPDATE`, [id])
        const previous = before.rows[0]?.status
        const result = await client.query<Record<string, unknown>>(
        `UPDATE billing_payments bp
         SET status = CASE WHEN bp.status IN ('created', 'pending') THEN $2 ELSE bp.status END,
             medium = COALESCE($3, bp.medium),
             confirmed_at = CASE WHEN bp.status IN ('created', 'pending') AND $2 = 'successful'
                                 THEN COALESCE($4, now()) ELSE bp.confirmed_at END,
             last_checked_at = now()
         WHERE bp.id = $1
         RETURNING ${PAYMENT_COLUMNS}`,
        [id, input.status, input.medium, input.confirmedAt],
        )
        const saved = result.rows[0] === undefined ? null : mapPayment(result.rows[0])
        if (saved !== null && (previous === 'created' || previous === 'pending') && (saved.status === 'failed' || saved.status === 'expired')) {
          await audit(client, null, `billing.payment_${saved.status}`, { type: 'billing_payment', id: saved.id }, {
            vendor_id: saved.vendor_id,
            purpose: saved.purpose,
            amount: saved.amount,
          })
        }
        return saved
      })
    },

    async fulfil(paymentId) {
      return withTransaction(async (client) => {
        const locked = await client.query<Record<string, unknown>>(
          `SELECT ${PAYMENT_COLUMNS} FROM billing_payments bp WHERE bp.id = $1 FOR UPDATE`,
          [paymentId],
        )
        if (locked.rows[0] === undefined) return { fulfilled: false, payment: null }
        const payment = mapPayment(locked.rows[0])
        if (payment.status !== 'successful' || payment.fulfilled_at !== null) {
          return { fulfilled: false, payment }
        }
        // One change at a time per vendor: periods are computed from the cover.
        await client.query(`SELECT id FROM vendors WHERE id = $1 FOR UPDATE`, [payment.vendor_id])
        // The transaction's own clock, so the new period already covers now()
        // for the product sync and visibility checks inside this transaction.
        const clock = await client.query<{ now: Date }>(`SELECT now() AS now`)
        const now = clock.rows[0]?.now ?? new Date()
        const fulfilment = payment.purpose === 'plan'
          ? await applyPlan(client, payment, now)
          : payment.purpose === 'extra_spaces'
            ? await applyExtraSpaces(client, payment, now)
            : await applyBoost(client, payment, now)
        const updated = await client.query<Record<string, unknown>>(
          `UPDATE billing_payments bp SET fulfilled_at = $2, fulfilment = $3 WHERE bp.id = $1 RETURNING ${PAYMENT_COLUMNS}`,
          [payment.id, now, JSON.stringify(fulfilment)],
        )
        const sync = await syncProductAllowance(client, payment.vendor_id)
        await audit(client, payment.user_id, `billing.${payment.purpose}_paid`, { type: 'billing_payment', id: payment.id }, {
          amount: payment.amount,
          provider_trans_id: payment.provider_trans_id,
          ...fulfilment,
          products_paused: sync.paused,
          products_restored: sync.restored,
        })
        return { fulfilled: true, payment: mapPayment(updated.rows[0] ?? {}) }
      })
    },

    async openPaymentsToCheck(limit) {
      const result = await pool.query<Record<string, unknown>>(
        `SELECT ${PAYMENT_COLUMNS} FROM billing_payments bp
         WHERE bp.provider_trans_id IS NOT NULL
           AND (bp.status IN ('created', 'pending') OR (bp.status = 'successful' AND bp.fulfilled_at IS NULL))
           AND (bp.last_checked_at IS NULL OR bp.last_checked_at < now() - interval '60 seconds')
         ORDER BY bp.last_checked_at ASC NULLS FIRST, bp.created_at ASC
         LIMIT $1`,
        [limit],
      )
      return result.rows.map(mapPayment)
    },

    syncAllowances: (vendorId) => syncProductAllowance(pool, vendorId ?? null),

    async endPlan(vendorId, userId, now) {
      return withTransaction(async (client) => {
        // One change at a time for this vendor (a payment being applied waits).
        await client.query('SELECT id FROM vendors WHERE id = $1 FOR UPDATE', [vendorId])
        const entitlement = await loadVendorEntitlement(client, vendorId, { now })
        if (entitlement.state !== 'paid' || entitlement.current === null) return null
        const current = entitlement.current
        const cut = await client.query<{ ends_at: Date }>(
          `UPDATE vendor_plan_periods
           SET cut_short_from = ends_at, ends_at = GREATEST(starts_at + interval '1 millisecond', $2::timestamptz)
           WHERE id = $1 RETURNING ends_at`,
          [current.id, now],
        )
        const queuedIds = entitlement.queued.map((period) => period.id)
        if (queuedIds.length > 0) {
          await client.query('UPDATE vendor_plan_periods SET cancelled_at = $2 WHERE id = ANY($1::uuid[])', [queuedIds, now])
        }
        const sync = await syncProductAllowance(client, vendorId)
        const endedAt = cut.rows[0]?.ends_at ?? now
        const ended: EndedPlan = {
          period_id: current.id,
          plan_code: current.planCode,
          billing: current.billing,
          was_ending_at: entitlement.coveredUntil ?? current.endsAt,
          ended_at: endedAt,
          cancelled_period_ids: queuedIds,
          products_paused: sync.paused,
        }
        await client.query(
          `INSERT INTO audit_log (actor_user_id, action, target_type, target_id, metadata) VALUES ($1, 'billing.plan_cancelled', 'vendor', $2, $3)`,
          [userId, vendorId, JSON.stringify({
            by: 'vendor',
            plan_code: ended.plan_code,
            billing: ended.billing,
            period_id: ended.period_id,
            was_ending_at: ended.was_ending_at.toISOString(),
            ended_at: endedAt.toISOString(),
            cancelled_period_ids: queuedIds,
            refund: false,
            store_hidden: true,
          })],
        )
        return ended
      })
    },

    async reminderCandidates() {
      // Vendors whose cover (queued periods included) ends within 7 days.
      const result = await pool.query<ReminderCandidate>(
        `SELECT v.id AS vendor_id, v.user_id, cur.plan_code, cur.billing, cur.ends_at
         FROM vendors v
         JOIN LATERAL (
           SELECT p.plan_code, p.billing, p.ends_at FROM vendor_plan_periods p
           WHERE p.vendor_id = v.id AND p.cancelled_at IS NULL AND p.starts_at <= now() AND p.ends_at > now()
           ORDER BY p.starts_at DESC LIMIT 1
         ) cur ON true
         WHERE v.deleted_at IS NULL
           AND cur.ends_at <= now() + interval '7 days'
           AND NOT EXISTS (
             SELECT 1 FROM vendor_plan_periods q
             WHERE q.vendor_id = v.id AND q.cancelled_at IS NULL
               AND q.starts_at <= cur.ends_at + interval '1 second' AND q.ends_at > cur.ends_at
           )`,
      )
      return result.rows
    },

    async lapsedCandidates() {
      // Vendors whose cover ended in the last 3 days (one notice per ending).
      const result = await pool.query<ReminderCandidate>(
        `SELECT v.id AS vendor_id, v.user_id, last.plan_code, last.billing, last.ends_at
         FROM vendors v
         JOIN LATERAL (
           SELECT p.plan_code, p.billing, p.ends_at, p.cut_short_from FROM vendor_plan_periods p
           WHERE p.vendor_id = v.id AND p.cancelled_at IS NULL AND p.ends_at <= now()
           ORDER BY p.ends_at DESC LIMIT 1
         ) last ON true
         -- A plan the vendor ended (cut short, DEC-0073) was announced then.
         WHERE v.deleted_at IS NULL AND last.ends_at > now() - interval '3 days' AND last.cut_short_from IS NULL
           AND NOT ${COVERED}`,
      )
      return result.rows
    },

    async auditLapse(candidate) {
      const endsAt = candidate.ends_at.toISOString()
      const result = await pool.query(
        `INSERT INTO audit_log (actor_user_id, action, target_type, target_id, metadata)
         SELECT NULL, 'billing.plan_ended', 'vendor', $1, $2::jsonb
         WHERE NOT EXISTS (
           SELECT 1 FROM audit_log
           WHERE action = 'billing.plan_ended' AND target_type = 'vendor' AND target_id = $1 AND metadata ->> 'ends_at' = $3
         )`,
        [candidate.vendor_id, JSON.stringify({ plan_code: candidate.plan_code, billing: candidate.billing, ends_at: endsAt, store_hidden: true }), endsAt],
      )
      return (result.rowCount ?? 0) > 0
    },

    async notify(input) {
      await insertNotification(pool, input)
    },

    async adminListPayments(filter) {
      const where: string[] = []
      const params: unknown[] = []
      if (filter.status !== undefined) { params.push(filter.status); where.push(`bp.status = $${params.length}`) }
      if (filter.purpose !== undefined) { params.push(filter.purpose); where.push(`bp.purpose = $${params.length}`) }
      if (filter.q !== undefined && filter.q !== '') {
        params.push(`%${filter.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`)
        where.push(`(v.business_name ILIKE $${params.length} OR ms.name ILIKE $${params.length} OR bp.provider_trans_id ILIKE $${params.length})`)
      }
      const clause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : ''
      const from = `FROM billing_payments bp
        JOIN vendors v ON v.id = bp.vendor_id
        LEFT JOIN stores ms ON ms.vendor_id = v.id AND ms.is_main AND ms.deleted_at IS NULL`
      const total = await pool.query<{ count: string }>(`SELECT count(*)::text AS count ${from} ${clause}`, params)
      params.push(filter.limit, (filter.page - 1) * filter.limit)
      const rows = await pool.query<Record<string, unknown>>(
        `SELECT ${PAYMENT_COLUMNS}, v.business_name, ms.name AS store_name, ms.slug AS store_slug
         ${from} ${clause}
         ORDER BY bp.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      )
      return {
        items: rows.rows.map((row) => ({
          ...mapPayment(row),
          business_name: (row.business_name as string | null) ?? null,
          store_name: (row.store_name as string | null) ?? null,
          store_slug: (row.store_slug as string | null) ?? null,
        })),
        total: Number(total.rows[0]?.count ?? 0),
      }
    },

    async adminListSubscriptions(filter) {
      const where: string[] = ['v.deleted_at IS NULL']
      const params: unknown[] = []
      if (filter.state === 'trial') where.push(`cur.plan_code = 'trial'`)
      if (filter.state === 'paid') where.push(`cur.plan_code IS NOT NULL AND cur.plan_code <> 'trial'`)
      if (filter.state === 'lapsed') where.push(`cur.plan_code IS NULL`)
      if (filter.q !== undefined && filter.q !== '') {
        params.push(`%${filter.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`)
        where.push(`(v.business_name ILIKE $${params.length} OR ms.name ILIKE $${params.length})`)
      }
      const from = `FROM vendors v
        LEFT JOIN stores ms ON ms.vendor_id = v.id AND ms.is_main AND ms.deleted_at IS NULL
        LEFT JOIN LATERAL (
          SELECT p.plan_code, p.billing, p.ends_at FROM vendor_plan_periods p
          WHERE p.vendor_id = v.id AND p.cancelled_at IS NULL AND p.starts_at <= now() AND p.ends_at > now()
          ORDER BY p.starts_at DESC LIMIT 1
        ) cur ON true
        WHERE ${where.join(' AND ')}`
      const total = await pool.query<{ count: string }>(`SELECT count(*)::text AS count ${from}`, params)
      params.push(filter.limit, (filter.page - 1) * filter.limit)
      const rows = await pool.query<Record<string, unknown>>(
        `SELECT v.id AS vendor_id, v.business_name, v.created_at AS vendor_created_at,
                ms.name AS store_name, ms.slug AS store_slug,
                cur.plan_code, cur.billing, cur.ends_at,
                (SELECT t.ends_at FROM vendor_plan_periods t WHERE t.vendor_id = v.id AND t.billing = 'trial') AS trial_ends_at,
                (SELECT COALESCE(sum(amount), 0) FROM billing_payments x WHERE x.vendor_id = v.id AND x.status = 'successful')::int AS paid_total
         ${from}
         ORDER BY cur.ends_at ASC NULLS FIRST, v.created_at DESC
         LIMIT $${params.length - 1} OFFSET $${params.length}`,
        params,
      )
      return {
        items: rows.rows.map((row) => ({
          vendor_id: String(row.vendor_id),
          business_name: (row.business_name as string | null) ?? null,
          store_name: (row.store_name as string | null) ?? null,
          store_slug: (row.store_slug as string | null) ?? null,
          plan_code: (row.plan_code as string | null) ?? null,
          billing: (row.billing as string | null) ?? null,
          ends_at: (row.ends_at as Date | null) ?? null,
          trial_ends_at: (row.trial_ends_at as Date | null) ?? null,
          vendor_created_at: row.vendor_created_at as Date,
          paid_total: Number(row.paid_total ?? 0),
        })),
        total: Number(total.rows[0]?.count ?? 0),
      }
    },

    async updatePlan(code, changes, actorId) {
      return withTransaction(async (client) => {
        const before = await client.query<{ id: string; code: string; name: unknown; is_active: boolean; config: unknown }>(
          `SELECT id, code, name, is_active, config FROM plans WHERE code = $1 FOR UPDATE`,
          [code],
        )
        if (before.rows[0] === undefined) return null
        const updated = await client.query<{ code: string; name: unknown; is_active: boolean; config: unknown }>(
          `UPDATE plans SET config = config || $2::jsonb, updated_at = now() WHERE code = $1
           RETURNING code, name, is_active, config`,
          [code, JSON.stringify(changes)],
        )
        const previous = (before.rows[0].config ?? {}) as Record<string, unknown>
        const from: Record<string, unknown> = {}
        for (const key of Object.keys(changes)) from[key] = previous[key] ?? null
        await audit(client, actorId, 'billing.plan_changed', { type: 'plan', id: before.rows[0].id }, { plan: code, from, to: changes })
        // New product spaces apply at once: pause or restore products.
        await syncProductAllowance(client, null)
        return readPlan(updated.rows[0] ?? before.rows[0])
      })
    },

    async updatePrices(changes, actorId) {
      const keys: Record<string, string> = {
        extra_space_price: 'billing.extra_space_price',
        extra_space_days: 'billing.extra_space_days',
        boost_price_3_days: 'billing.boost_price_3_days',
        boost_price_7_days: 'billing.boost_price_7_days',
      }
      return withTransaction(async (client) => {
        for (const [field, value] of Object.entries(changes)) {
          const key = keys[field]
          if (key === undefined) continue
          await client.query(
            `INSERT INTO platform_config (key, value, updated_by) VALUES ($1, $2::jsonb, $3)
             ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
            [key, JSON.stringify(value), actorId],
          )
        }
        await audit(client, actorId, 'billing.prices_changed', { type: 'platform_config', id: null }, { to: changes })
        return loadBillingPrices(client)
      })
    },

    auditPayment: (actorId, action, paymentId, metadata) => audit(pool, actorId, action, { type: 'billing_payment', id: paymentId }, metadata),

    termsVersion: () => storePlanTermsVersion(pool),
  }
}
