import { createHash, timingSafeEqual } from 'node:crypto'
import type { Request, Response } from 'express'
import type { VendorEntitlement } from '../../platform/billing/entitlement.ts'
import { DAY_MS, planPrice, type BillingPrices, type PlanBilling, type StorePlan } from '../../platform/billing/plans.ts'
import { parseDateRange, previousRange, rangeLabels } from '../../platform/http/date-range.ts'
import type { DeliveryContextFor } from '../../platform/http/delivery-context.ts'
import { sendApiError } from '../../platform/http/errors.ts'
import { FapshiError, type FapshiClient } from '../../platform/payments/fapshi.ts'
import type {
  BillingRepository,
  BoostTargetType,
  PaymentPurpose,
  PaymentRow,
  PaymentStatus,
  UsageCounts,
} from './billing.repository.ts'
import type { BillingAnalyticsReader } from './billing.analytics.ts'
import type { BillingService } from './billing.service.ts'

/**
 * Store plans and payments (DEC-0067).
 *
 * Vendors see their trial or plan, what it allows and what they use, and pay
 * Fapshi's hosted checkout for a plan, extra product spaces or a boost. The
 * browser returns to /vendor/plan/return; the payment counts once the server
 * has confirmed it with Fapshi (webhook, return page or reconciliation job).
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PAID_PLANS = ['growth', 'business'] as const
const BOOST_TYPES: readonly BoostTargetType[] = ['product', 'store', 'post']
const PAYMENT_STATUSES: readonly PaymentStatus[] = ['created', 'pending', 'successful', 'failed', 'expired']
const PURPOSES: readonly PaymentPurpose[] = ['plan', 'extra_spaces', 'boost']
const MAX_CHECKOUTS_PER_10_MIN = 6
const MAX_EXTRA_SPACES = 100
const PLAN_REQUIRED_MESSAGE = 'Your free trial or plan has ended. Choose a plan first; nothing has been deleted.'

export interface BillingControllerDeps {
  repository: BillingRepository
  service: BillingService
  fapshi: FapshiClient | null
  deliveryContext: DeliveryContextFor
  analytics: BillingAnalyticsReader
  paymentsUnavailableReason?: string | undefined
  /** Fapshi's x-wh-secret; without one the webhook is only a hint to re-check. */
  webhookSecret?: string | undefined
}

function planView(plan: StorePlan) {
  return {
    code: plan.code,
    name: plan.name,
    is_active: plan.isActive,
    product_spaces: plan.productSpaces,
    reel_max_seconds: plan.reelMaxSeconds,
    reels_per_month: plan.reelsPerMonth,
    price_monthly: plan.priceMonthly,
    price_weekly: plan.priceWeekly,
    trial_days: plan.trialDays,
    analytics: plan.analytics,
    extras: plan.extras,
  }
}

function pricesView(prices: BillingPrices) {
  return {
    extra_space_price: prices.extraSpacePrice,
    extra_space_days: prices.extraSpaceDays,
    boost_price_3_days: prices.boostPrice3Days,
    boost_price_7_days: prices.boostPrice7Days,
  }
}

export function paymentView(payment: PaymentRow) {
  const open = payment.status === 'created' || payment.status === 'pending'
  return {
    id: payment.id,
    purpose: payment.purpose,
    details: payment.details,
    amount: payment.amount,
    currency: payment.currency,
    status: payment.status,
    medium: payment.medium,
    checkout_url: open ? payment.checkout_url : null,
    created_at: payment.created_at,
    confirmed_at: payment.confirmed_at,
    fulfilled_at: payment.fulfilled_at,
    fulfilment: payment.fulfilment,
  }
}

function daysLeft(until: Date | null, now = Date.now()): number | null {
  if (until === null) return null
  return Math.max(0, Math.ceil((until.getTime() - now) / DAY_MS))
}

function entitlementView(entitlement: VendorEntitlement, usage: UsageCounts) {
  const current = entitlement.current
  return {
    state: entitlement.state,
    plan_code: entitlement.plan?.code ?? null,
    plan_name: entitlement.plan?.name ?? null,
    billing: current?.billing ?? null,
    period_starts_at: current?.startsAt ?? null,
    period_ends_at: current?.endsAt ?? null,
    covered_until: entitlement.coveredUntil,
    days_left: daysLeft(entitlement.coveredUntil),
    trial: entitlement.trial === null
      ? null
      : {
          starts_at: entitlement.trial.startsAt,
          ends_at: entitlement.trial.endsAt,
          ended_early: entitlement.trial.endedEarly,
          running: entitlement.state === 'trial',
        },
    queued: entitlement.queued.map((period) => ({
      plan_code: period.planCode,
      billing: period.billing,
      starts_at: period.startsAt,
      ends_at: period.endsAt,
    })),
    product_spaces: entitlement.productSpaces,
    extra_spaces: entitlement.extraSpaces,
    allowance: entitlement.allowance,
    reel_max_seconds: entitlement.reelMaxSeconds,
    reels_per_month: entitlement.reelsPerMonth,
    usage,
  }
}

/** What an audit entry says about a checkout (no checkout link, no names). */
function checkoutAudit(payment: PaymentRow): Record<string, unknown> {
  const keep = ['plan_code', 'billing', 'quantity', 'target_type', 'target_id', 'days']
  const details = Object.fromEntries(Object.entries(payment.details).filter(([key]) => keep.includes(key)))
  return { purpose: payment.purpose, amount: payment.amount, vendor_id: payment.vendor_id, ...details }
}

function sha256(value: string): Buffer {
  return createHash('sha256').update(value).digest()
}

function parsePage(value: unknown, fallback: number, max: number): number | null {
  if (value === undefined || value === '') return fallback
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= max ? parsed : null
}

function integerIn(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null
}

export function createBillingController(deps: BillingControllerDeps) {
  const { repository, service, fapshi } = deps

  function sendError(response: Response, request: Request, status: number, code: string, message: string) {
    sendApiError(response, status, code, message, request.requestId)
  }

  async function vendorOr404(request: Request, response: Response) {
    const userId = request.auth?.userId
    if (userId === undefined) {
      sendError(response, request, 401, 'UNAUTHORIZED', 'Authentication is required.')
      return null
    }
    const vendor = await repository.findVendorForUser(userId)
    if (vendor === null) {
      sendError(response, request, 404, 'NOT_A_VENDOR', 'Create your store first to start the free trial.')
      return null
    }
    return { userId, vendor }
  }

  async function summary(vendorId: string) {
    const [entitlement, usage] = await Promise.all([repository.loadEntitlement(vendorId), repository.usage(vendorId)])
    return entitlementView(entitlement, usage)
  }

  return {
    /** GET /plans — public plan list for onboarding, pricing and terms pages. */
    async listPlans(_request: Request, response: Response) {
      const [plans, prices, terms] = await Promise.all([repository.loadPlans(), repository.loadPrices(), repository.termsVersion()])
      response.status(200).json({
        items: plans.filter((plan) => plan.isActive).map(planView),
        add_ons: pricesView(prices),
        currency: 'XAF',
        terms_version: terms.version,
        terms_approved: terms.approved,
      })
    },

    /** GET /vendor/billing — the vendor's plan, usage, prices and recent payments. */
    async overview(request: Request, response: Response) {
      const context = await vendorOr404(request, response)
      if (context === null) return
      const { vendor } = context
      const [plan, plans, prices, payments, terms] = await Promise.all([
        summary(vendor.id),
        repository.loadPlans(),
        repository.loadPrices(),
        repository.listVendorPayments(vendor.id, 10),
        repository.termsVersion(),
      ])
      response.status(200).json({
        vendor: {
          id: vendor.id,
          status: vendor.status,
          created_at: vendor.created_at,
          has_store: vendor.main_store !== null,
          main_store: vendor.main_store,
        },
        plan,
        plans: plans.filter((item) => item.isActive).map(planView),
        add_ons: pricesView(prices),
        payments_available: service.available,
        terms_version: terms.version,
        terms_approved: terms.approved,
        payments: payments.map(paymentView),
      })
    },

    /** GET /vendor/billing/boost-targets — public items the vendor may boost. */
    async boostTargets(request: Request, response: Response) {
      const context = await vendorOr404(request, response)
      if (context === null) return
      const items = await repository.listBoostTargets(context.vendor.id)
      response.status(200).json({ items })
    },

    /**
     * POST /vendor/billing/checkout — starts a Fapshi hosted checkout for a
     * plan, extra product spaces or a boost. Returns the link to open.
     */
    async checkout(request: Request, response: Response) {
      const context = await vendorOr404(request, response)
      if (context === null) return
      const { vendor, userId } = context
      if (vendor.status === 'suspended' || vendor.status === 'rejected') {
        sendError(response, request, 409, 'VENDOR_NOT_ELIGIBLE', 'This vendor account cannot make payments. Contact support.')
        return
      }
      const body = (typeof request.body === 'object' && request.body !== null ? request.body : {}) as Record<string, unknown>
      if (body.accept_terms !== true) {
        sendError(response, request, 400, 'TERMS_REQUIRED', 'Please read and accept the store plan terms to continue.')
        return
      }
      const purpose = body.purpose
      if (typeof purpose !== 'string' || !(PURPOSES as readonly string[]).includes(purpose)) {
        sendError(response, request, 400, 'VALIDATION_ERROR', 'purpose must be plan, extra_spaces or boost.')
        return
      }

      const [entitlement, plans, prices] = await Promise.all([
        repository.loadEntitlement(vendor.id),
        repository.loadPlans(),
        repository.loadPrices(),
      ])

      let amount: number
      let details: Record<string, unknown>
      let message: string
      if (purpose === 'plan') {
        const plan = plans.find((item) => item.code === body.plan_code)
        if (plan === undefined || !(PAID_PLANS as readonly string[]).includes(plan.code) || !plan.isActive) {
          sendError(response, request, 400, 'VALIDATION_ERROR', 'plan_code must be growth or business.')
          return
        }
        if (body.billing !== 'weekly' && body.billing !== 'monthly') {
          sendError(response, request, 400, 'VALIDATION_ERROR', 'billing must be weekly or monthly.')
          return
        }
        const billing: PlanBilling = body.billing
        const price = planPrice(plan, billing)
        if (price === null) {
          sendError(response, request, 409, 'PLAN_NOT_SOLD', `The ${plan.name.en} plan is not sold ${billing} at the moment.`)
          return
        }
        amount = price
        details = { plan_code: plan.code, billing, product_spaces: plan.productSpaces }
        message = `SiMBBiZ ${plan.name.en} plan (${billing})`
      } else if (purpose === 'extra_spaces') {
        if (entitlement.state !== 'paid') {
          sendError(response, request, 409, 'PAID_PLAN_REQUIRED', 'Extra product spaces are added on top of a Growth or Business plan. Choose a plan first.')
          return
        }
        const quantity = integerIn(body.quantity, 1, MAX_EXTRA_SPACES)
        if (quantity === null) {
          sendError(response, request, 400, 'VALIDATION_ERROR', `quantity must be a whole number from 1 to ${MAX_EXTRA_SPACES}.`)
          return
        }
        amount = quantity * prices.extraSpacePrice
        details = { quantity, unit_price: prices.extraSpacePrice, days: prices.extraSpaceDays }
        message = `SiMBBiZ ${quantity} extra product space${quantity === 1 ? '' : 's'}`
      } else {
        if (entitlement.state === 'lapsed') {
          sendError(response, request, 409, 'PLAN_REQUIRED', PLAN_REQUIRED_MESSAGE)
          return
        }
        const targetType = body.target_type
        if (typeof targetType !== 'string' || !(BOOST_TYPES as readonly string[]).includes(targetType) || typeof body.target_id !== 'string' || !UUID_PATTERN.test(body.target_id)) {
          sendError(response, request, 400, 'VALIDATION_ERROR', 'target_type (product, store or post) and target_id are required.')
          return
        }
        const days = body.days === 3 || body.days === 7 ? body.days : null
        if (days === null) {
          sendError(response, request, 400, 'VALIDATION_ERROR', 'days must be 3 or 7.')
          return
        }
        const target = await repository.findBoostTarget(vendor.id, targetType as BoostTargetType, body.target_id)
        if (target === null) {
          sendError(response, request, 409, 'TARGET_NOT_PUBLIC', 'Only your published products, your approved stores and your reels can be boosted.')
          return
        }
        amount = days === 3 ? prices.boostPrice3Days : prices.boostPrice7Days
        details = { target_type: target.target_type, target_id: target.id, target_name: target.name, store_id: target.store_id, days }
        message = `SiMBBiZ boost, ${days} days`
      }

      if (fapshi === null) {
        sendError(response, request, 503, 'PAYMENTS_UNAVAILABLE', 'Payments are not available right now. Please try again later.')
        return
      }
      if ((await repository.countRecentCheckouts(vendor.id, 10)) >= MAX_CHECKOUTS_PER_10_MIN) {
        sendError(response, request, 429, 'TOO_MANY_CHECKOUTS', 'Too many payment attempts. Finish or wait for the ones you started, then try again in a few minutes.')
        return
      }

      const payment = await repository.createPayment({
        vendorId: vendor.id,
        userId,
        purpose: purpose as PaymentPurpose,
        details: { ...details, terms_version: (await repository.termsVersion()).version },
        amount,
      })
      const { appUrl } = await deps.deliveryContext(request, 'web')
      try {
        const checkout = await fapshi.initiatePay({
          amount,
          redirectUrl: `${appUrl}/vendor/plan/return?payment=${payment.id}`,
          userId: vendor.id,
          externalId: payment.id,
          message,
        })
        await repository.attachCheckout(payment.id, checkout.transId, checkout.link)
        await repository.auditPayment(userId, 'billing.checkout_started', payment.id, { ...checkoutAudit(payment), provider_trans_id: checkout.transId })
        const saved = await repository.findPayment(payment.id)
        response.status(201).json({ payment: paymentView(saved ?? payment), checkout_url: checkout.link })
      } catch (error) {
        await repository.markCheckoutFailed(payment.id)
        await repository.auditPayment(userId, 'billing.checkout_failed', payment.id, {
          ...checkoutAudit(payment),
          provider_status: error instanceof FapshiError ? error.status : null,
        })
        if (error instanceof FapshiError) {
          console.error(JSON.stringify({ event: 'fapshi_checkout_failed', paymentId: payment.id, status: error.status }))
          sendError(response, request, 502, 'PAYMENT_PROVIDER_ERROR', 'The payment service could not start the payment. Please try again in a moment.')
          return
        }
        throw error
      }
    },

    /**
     * POST /vendor/billing/end-plan — the vendor ends a paid plan now
     * (DEC-0073). Body `{ confirm: true }`. Nothing is refunded (store plan
     * terms); the store is hidden until a plan is chosen again, and the main
     * store can then be deleted.
     */
    async endPlan(request: Request, response: Response) {
      const context = await vendorOr404(request, response)
      if (context === null) return
      const body = (request.body ?? {}) as Record<string, unknown>
      if (body.confirm !== true) {
        sendError(response, request, 400, 'CONFIRMATION_REQUIRED', 'Confirm that you want to end your plan now.')
        return
      }
      const { vendor, userId } = context
      const ended = await repository.endPlan(vendor.id, userId, new Date())
      if (ended === null) {
        sendError(response, request, 409, 'NO_PAID_PLAN', 'You are not on a paid plan.')
        return
      }
      await repository.notify({
        userId,
        type: 'billing.plan_ended',
        title: { en: 'You ended your plan', fr: 'Vous avez mis fin à votre forfait' },
        body: {
          en: 'Your store is hidden from shoppers until you choose a plan again. Your products, posts and reels are kept safe. You can now delete your store.',
          fr: 'Votre boutique est masquée jusqu\u2019au choix d\u2019un nouveau forfait. Vos produits, publications et reels sont conservés. Vous pouvez maintenant supprimer votre boutique.',
        },
        link: '/vendor/plan',
        dedupeSeed: `${vendor.id}:${ended.ended_at.toISOString()}`,
        dedupeDay: 'once',
      })
      response.status(200).json({
        ended: {
          plan_code: ended.plan_code,
          billing: ended.billing,
          was_ending_at: ended.was_ending_at.toISOString(),
          ended_at: ended.ended_at.toISOString(),
          cancelled_periods: ended.cancelled_period_ids.length,
          products_paused: ended.products_paused,
          refund: false,
        },
        plan: await summary(vendor.id),
      })
    },

    /** GET /vendor/billing/payments — the vendor's payments, newest first. */
    async listPayments(request: Request, response: Response) {
      const context = await vendorOr404(request, response)
      if (context === null) return
      const items = await repository.listVendorPayments(context.vendor.id, 50)
      response.status(200).json({ items: items.map(paymentView) })
    },

    /**
     * GET /vendor/billing/payments/:id — one payment; an open one is checked
     * with Fapshi first (throttled), so the return page shows the real result.
     */
    async getPayment(request: Request, response: Response) {
      const context = await vendorOr404(request, response)
      if (context === null) return
      const id = request.params.id
      if (typeof id !== 'string' || !UUID_PATTERN.test(id)) {
        sendError(response, request, 400, 'VALIDATION_ERROR', 'id must be a UUID.')
        return
      }
      const found = await repository.findPayment(id)
      if (found === null || found.vendor_id !== context.vendor.id) {
        sendError(response, request, 404, 'NOT_FOUND', 'The requested resource was not found.')
        return
      }
      const payment = await service.refresh(found)
      response.status(200).json({ payment: paymentView(payment), plan: await summary(context.vendor.id) })
    },

    /**
     * POST /payments/fapshi/webhook — Fapshi's notice that a payment changed.
     * The body is only a hint: the status is asked from Fapshi again before
     * anything is applied, and unknown ids are acknowledged silently.
     */
    async webhook(request: Request, response: Response) {
      const expected = deps.webhookSecret
      if (expected !== undefined) {
        const supplied = request.get('x-wh-secret') ?? ''
        if (!timingSafeEqual(sha256(supplied), sha256(expected))) {
          sendError(response, request, 401, 'UNAUTHORIZED', 'Invalid webhook secret.')
          return
        }
      }
      const body = (typeof request.body === 'object' && request.body !== null ? request.body : {}) as Record<string, unknown>
      const transId = typeof body.transId === 'string' && /^[a-zA-Z0-9\-_]{1,100}$/.test(body.transId) ? body.transId : null
      if (transId !== null) {
        const payment = await repository.findPaymentByTransId(transId)
        if (payment !== null) await service.refresh(payment, { force: true })
      }
      response.status(200).json({ received: true })
    },

    // ---- Admin portal --------------------------------------------------

    async adminPayments(request: Request, response: Response) {
      const query = request.query as Record<string, unknown>
      const page = parsePage(query.page, 1, 10_000)
      const limit = parsePage(query.limit, 25, 100)
      if (page === null || limit === null) {
        sendError(response, request, 400, 'VALIDATION_ERROR', 'page and limit must be positive integers.')
        return
      }
      const status = typeof query.status === 'string' && (PAYMENT_STATUSES as readonly string[]).includes(query.status) ? query.status as PaymentStatus : undefined
      const purpose = typeof query.purpose === 'string' && (PURPOSES as readonly string[]).includes(query.purpose) ? query.purpose as PaymentPurpose : undefined
      const q = typeof query.q === 'string' ? query.q.trim().slice(0, 100) : undefined
      const { items, total } = await repository.adminListPayments({ page, limit, ...(status ? { status } : {}), ...(purpose ? { purpose } : {}), ...(q ? { q } : {}) })
      response.status(200).json({
        items: items.map((item) => ({
          ...paymentView(item),
          provider_trans_id: item.provider_trans_id,
          vendor_id: item.vendor_id,
          business_name: item.business_name,
          store_name: item.store_name,
          store_slug: item.store_slug,
        })),
        total,
        page,
        limit,
      })
    },

    /** POST /admin/billing/payments/:id/refresh — asks Fapshi again (support). */
    async adminRefreshPayment(request: Request, response: Response) {
      const id = request.params.id
      if (typeof id !== 'string' || !UUID_PATTERN.test(id)) {
        sendError(response, request, 400, 'VALIDATION_ERROR', 'id must be a UUID.')
        return
      }
      const found = await repository.findPayment(id)
      if (found === null) {
        sendError(response, request, 404, 'NOT_FOUND', 'The requested resource was not found.')
        return
      }
      const payment = await service.refresh(found)
      await repository.auditPayment(request.auth?.userId ?? null, 'billing.payment_checked', payment.id, {
        vendor_id: payment.vendor_id,
        amount: payment.amount,
        status_before: found.status,
        status_after: payment.status,
        applied: payment.fulfilled_at !== null,
      })
      response.status(200).json({ payment: paymentView(payment) })
    },

    /** GET /admin/billing/analytics — revenue, payments and add-ons over a window (aggregates). */
    async adminAnalytics(request: Request, response: Response) {
      const range = parseDateRange(request, response)
      if (range === null) return
      const data = await deps.analytics.load(range, previousRange(range))
      response.status(200).json({
        range: { ...rangeLabels(range), granularity: range.granularity, timezone: 'UTC', currency: 'XAF' },
        previous_range: rangeLabels(previousRange(range)),
        ...data,
        definitions: {
          revenue: 'Successful payments to SiMBBiZ (plans and add-ons), counted when Fapshi confirmed them. Amounts are FCFA (XAF). Never shopper payments.',
          checkouts: 'Payments started in the period, by what happened to them. Open ones are still waiting for the vendor to approve on their phone.',
          paying_vendors: 'Vendors with at least one successful payment in the period.',
          success_rate: 'Successful checkouts out of those started in the period that have finished (successful, failed or expired).',
          trials_started: 'New vendors starting the 30-day free trial. Vendors that existed before plans are not counted.',
          snapshot: 'Right now: every vendor by the plan that covers it today; hidden vendors have no trial or plan.',
        },
      })
    },

    async adminSubscriptions(request: Request, response: Response) {
      const query = request.query as Record<string, unknown>
      const page = parsePage(query.page, 1, 10_000)
      const limit = parsePage(query.limit, 25, 100)
      if (page === null || limit === null) {
        sendError(response, request, 400, 'VALIDATION_ERROR', 'page and limit must be positive integers.')
        return
      }
      const state = query.state === 'trial' || query.state === 'paid' || query.state === 'lapsed' ? query.state : undefined
      const q = typeof query.q === 'string' ? query.q.trim().slice(0, 100) : undefined
      const { items, total } = await repository.adminListSubscriptions({ page, limit, ...(state ? { state } : {}), ...(q ? { q } : {}) })
      response.status(200).json({
        items: items.map((item) => ({
          ...item,
          state: item.plan_code === null ? 'lapsed' : item.plan_code === 'trial' ? 'trial' : 'paid',
          days_left: daysLeft(item.ends_at),
        })),
        total,
        page,
        limit,
      })
    },

    async adminPlans(_request: Request, response: Response) {
      const [plans, prices] = await Promise.all([repository.loadPlans(), repository.loadPrices()])
      response.status(200).json({ items: plans.map(planView), add_ons: pricesView(prices), payments_available: service.available, payments_unavailable_reason: deps.paymentsUnavailableReason ?? null })
    },

    /** PATCH /admin/billing/plans/:code — Super Admin changes prices and limits. */
    async adminUpdatePlan(request: Request, response: Response) {
      const code = request.params.code
      if (code !== 'trial' && code !== 'growth' && code !== 'business') {
        sendError(response, request, 404, 'NOT_FOUND', 'The requested resource was not found.')
        return
      }
      const body = (typeof request.body === 'object' && request.body !== null ? request.body : {}) as Record<string, unknown>
      const rules: Record<string, [number, number]> = {
        product_spaces: [1, 10_000],
        reel_max_seconds: [10, 600],
        reels_per_month: [0, 1_000],
        ...(code === 'trial' ? { trial_days: [1, 90] as [number, number] } : { price_monthly: [100, 1_000_000] as [number, number], price_weekly: [100, 1_000_000] as [number, number] }),
      }
      const changes: Record<string, number> = {}
      for (const [key, value] of Object.entries(body)) {
        const rule = rules[key]
        if (rule === undefined) {
          sendError(response, request, 400, 'VALIDATION_ERROR', `${key} cannot be changed here. Allowed: ${Object.keys(rules).join(', ')}.`)
          return
        }
        const parsed = integerIn(value, rule[0], rule[1])
        if (parsed === null) {
          sendError(response, request, 400, 'VALIDATION_ERROR', `${key} must be a whole number from ${rule[0]} to ${rule[1]}.`)
          return
        }
        changes[key] = parsed
      }
      if (Object.keys(changes).length === 0) {
        sendError(response, request, 400, 'VALIDATION_ERROR', 'Nothing to change.')
        return
      }
      const plan = await repository.updatePlan(code, changes, request.auth?.userId ?? '')
      if (plan === null) {
        sendError(response, request, 404, 'NOT_FOUND', 'The requested resource was not found.')
        return
      }
      response.status(200).json({ plan: planView(plan) })
    },

    /** PATCH /admin/billing/add-ons — Super Admin changes add-on prices. */
    async adminUpdateAddOns(request: Request, response: Response) {
      const body = (typeof request.body === 'object' && request.body !== null ? request.body : {}) as Record<string, unknown>
      const rules: Record<string, [number, number]> = {
        extra_space_price: [100, 100_000],
        extra_space_days: [1, 365],
        boost_price_3_days: [100, 1_000_000],
        boost_price_7_days: [100, 1_000_000],
      }
      const changes: Record<string, number> = {}
      for (const [key, value] of Object.entries(body)) {
        const rule = rules[key]
        const parsed = rule === undefined ? null : integerIn(value, rule[0], rule[1])
        if (rule === undefined || parsed === null) {
          sendError(response, request, 400, 'VALIDATION_ERROR', rule === undefined ? `${key} cannot be changed here.` : `${key} must be a whole number from ${rule[0]} to ${rule[1]}.`)
          return
        }
        changes[key] = parsed
      }
      if (Object.keys(changes).length === 0) {
        sendError(response, request, 400, 'VALIDATION_ERROR', 'Nothing to change.')
        return
      }
      const prices = await repository.updatePrices(changes, request.auth?.userId ?? '')
      response.status(200).json({ add_ons: pricesView(prices) })
    },
  }
}
