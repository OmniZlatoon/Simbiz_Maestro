/** Helpers shared by the store-plan screens (DEC-0067). */

import type { PlanCode, StorePlan } from './billing-api.ts'

/** Shown before the live plans load (same values as migration 0031). */
export const FALLBACK_PLANS: StorePlan[] = [
  { code: 'trial', name: { en: 'Free trial', fr: 'Essai gratuit' }, is_active: true, product_spaces: 10, reel_max_seconds: 30, reels_per_month: 8, price_monthly: null, price_weekly: null, trial_days: 30, analytics: 'basic', extras: [] },
  { code: 'growth', name: { en: 'Growth', fr: 'Croissance' }, is_active: true, product_spaces: 40, reel_max_seconds: 120, reels_per_month: 30, price_monthly: 3000, price_weekly: 799, trial_days: null, analytics: 'views_enquiries', extras: ['store_customisation'] },
  { code: 'business', name: { en: 'Business', fr: 'Business' }, is_active: true, product_spaces: 150, reel_max_seconds: 180, reels_per_month: 60, price_monthly: 7000, price_weekly: 1799, trial_days: null, analytics: 'detailed', extras: ['store_customisation', 'staff_accounts'] },
]

export function seconds(value: number): string {
  if (value < 60) return `${value} s`
  const minutes = Math.floor(value / 60)
  const rest = value % 60
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`
}

export function isPaidPlan(code: PlanCode | string | null | undefined): code is 'growth' | 'business' {
  return code === 'growth' || code === 'business'
}
