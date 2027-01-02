/**
 * Store plans and payments (DEC-0067): the 30-day free trial, Growth and
 * Business, extra product spaces and boosts, paid to SiMBBiZ through Fapshi
 * (MTN Mobile Money, Orange Money). Never buyer payments (FR-BILL-005).
 */

import { apiGet, apiPost } from '../../app/api.ts'

export type PlanCode = 'trial' | 'growth' | 'business'
export type PlanBilling = 'weekly' | 'monthly'
export type PlanState = 'trial' | 'paid' | 'lapsed'
export type PaymentStatus = 'created' | 'pending' | 'successful' | 'failed' | 'expired'
export type PaymentPurpose = 'plan' | 'extra_spaces' | 'boost'
export type BoostTargetType = 'product' | 'store' | 'post'

export interface StorePlan {
  code: PlanCode
  name: { en: string; fr: string }
  is_active: boolean
  product_spaces: number
  reel_max_seconds: number
  reels_per_month: number
  price_monthly: number | null
  price_weekly: number | null
  trial_days: number | null
  analytics: string
  extras: string[]
}

export interface AddOnPrices {
  extra_space_price: number
  extra_space_days: number
  boost_price_3_days: number
  boost_price_7_days: number
}

export interface PlanSummary {
  state: PlanState
  plan_code: PlanCode | null
  plan_name: { en: string; fr: string } | null
  billing: 'trial' | PlanBilling | null
  period_starts_at: string | null
  period_ends_at: string | null
  covered_until: string | null
  days_left: number | null
  trial: { starts_at: string; ends_at: string; ended_early: boolean; running: boolean } | null
  queued: { plan_code: PlanCode; billing: PlanBilling; starts_at: string; ends_at: string }[]
  product_spaces: number
  extra_spaces: number
  allowance: number
  reel_max_seconds: number
  reels_per_month: number
  usage: { products: number; published: number; paused: number; reels_this_month: number }
}

export interface BillingPayment {
  id: string
  purpose: PaymentPurpose
  details: Record<string, unknown>
  amount: number
  currency: string
  status: PaymentStatus
  medium: string | null
  checkout_url: string | null
  created_at: string
  confirmed_at: string | null
  fulfilled_at: string | null
  fulfilment: Record<string, unknown> | null
}

export interface BillingOverview {
  vendor: {
    id: string
    status: string
    created_at: string
    has_store: boolean
    main_store: { id: string; name: string; slug: string; status: string } | null
  }
  plan: PlanSummary
  plans: StorePlan[]
  add_ons: AddOnPrices
  payments_available: boolean
  terms_version: string
  /** False while the store plan terms are a draft awaiting approval (DEC-0071). */
  terms_approved?: boolean
  payments: BillingPayment[]
}

export interface PublicPlans {
  items: StorePlan[]
  add_ons: AddOnPrices
  currency: 'XAF'
  terms_version: string
  /** False while the store plan terms are a draft awaiting approval (DEC-0071). */
  terms_approved?: boolean
}

export interface BoostTarget {
  target_type: BoostTargetType
  id: string
  name: string
  store_id: string
}

export type CheckoutInput =
  | { purpose: 'plan'; plan_code: 'growth' | 'business'; billing: PlanBilling }
  | { purpose: 'extra_spaces'; quantity: number }
  | { purpose: 'boost'; target_type: BoostTargetType; target_id: string; days: 3 | 7 }

export function getPlans(): Promise<PublicPlans> {
  return apiGet('/plans', { auth: false })
}

export function getBilling(): Promise<BillingOverview> {
  return apiGet('/vendor/billing')
}

export function listBoostTargets(): Promise<{ items: BoostTarget[] }> {
  return apiGet('/vendor/billing/boost-targets')
}

export function startCheckout(input: CheckoutInput): Promise<{ payment: BillingPayment; checkout_url: string }> {
  return apiPost('/vendor/billing/checkout', { ...input, accept_terms: true })
}

export function getPayment(id: string): Promise<{ payment: BillingPayment; plan: PlanSummary }> {
  return apiGet(`/vendor/billing/payments/${encodeURIComponent(id)}`)
}

export interface EndedPlan {
  plan_code: string
  billing: string
  was_ending_at: string
  ended_at: string
  cancelled_periods: number
  products_paused: number
  refund: false
}

/** Ends the vendor's paid plan now (DEC-0073); nothing is refunded. */
export function endPlan(): Promise<{ ended: EndedPlan; plan: PlanSummary }> {
  return apiPost('/vendor/billing/end-plan', { confirm: true })
}

export function listPayments(): Promise<{ items: BillingPayment[] }> {
  return apiGet('/vendor/billing/payments')
}

export const billingKeys = {
  overview: ['vendor', 'billing'] as const,
  plans: ['plans'] as const,
  payment: (id: string) => ['vendor', 'billing', 'payment', id] as const,
  boostTargets: ['vendor', 'billing', 'boost-targets'] as const,
}

/** 3000 → "3,000 FCFA". */
export function fcfa(amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return '—'
  return `${new Intl.NumberFormat('en-US').format(amount)} FCFA`
}

export function formatDate(iso: string | null | undefined, withTime = false): string {
  if (iso === null || iso === undefined) return '—'
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(new Date(iso))
}

export function planLabel(code: string | null | undefined): string {
  if (code === 'trial') return 'Free trial'
  if (code === 'growth') return 'Growth'
  if (code === 'business') return 'Business'
  return 'No plan'
}

export function purposeLabel(payment: BillingPayment): string {
  const details = payment.details
  if (payment.purpose === 'plan') return `${planLabel(String(details.plan_code))} plan · ${details.billing === 'weekly' ? 'weekly' : 'monthly'}`
  if (payment.purpose === 'extra_spaces') return `${String(details.quantity)} extra product space${details.quantity === 1 ? '' : 's'}`
  return `Boost · ${String(details.days)} days${typeof details.target_name === 'string' ? ` · ${details.target_name}` : ''}`
}

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  created: 'Waiting for payment',
  pending: 'Confirming',
  successful: 'Paid',
  failed: 'Failed',
  expired: 'Expired',
}

/** Monthly price saved by paying monthly instead of about 4.3 weeks. */
export function monthlySaving(plan: StorePlan): number | null {
  if (plan.price_monthly === null || plan.price_weekly === null) return null
  const weeks = (plan.price_weekly * 30) / 7
  const saving = Math.round(weeks - plan.price_monthly)
  return saving > 0 ? saving : null
}
