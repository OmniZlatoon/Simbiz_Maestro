import { Router } from 'express'
import { requireAdminAuth, requireAuth, requirePermission, type AuthzService } from '../../platform/authz/authz.ts'
import { PERMISSIONS } from '../../platform/authz/permissions.ts'
import { createRateLimiter } from '../../platform/http/rate-limit.ts'
import type { createBillingController } from './billing.controller.ts'

export interface BillingRouterDeps {
  controller: ReturnType<typeof createBillingController>
  authz: AuthzService
}

/** Path Fapshi posts payment notices to (set it in the Fapshi dashboard). */
export const FAPSHI_WEBHOOK_PATH = '/payments/fapshi/webhook'

/**
 * Store plans and payments (DEC-0067):
 * - public: GET /plans;
 * - vendors (`vendor.manage`): their plan, checkout, payments, ending a
 *   paid plan (DEC-0073);
 * - Fapshi: the webhook (secret header, then re-checked with Fapshi);
 * - portal: `billing.view` (Admin, Super Admin) reads; `billing.manage`
 *   (Super Admin) changes plan values and add-on prices.
 */
export function createBillingRouter(deps: BillingRouterDeps) {
  const { controller, authz } = deps
  const router = Router()
  const vendor = [requireAuth(authz), requirePermission(authz, PERMISSIONS.vendorManage)]
  const view = [requireAdminAuth(authz), requirePermission(authz, PERMISSIONS.billingView)]
  const manage = [requireAdminAuth(authz), requirePermission(authz, PERMISSIONS.billingManage)]
  // Per address; each vendor is also held to 6 checkouts in 10 minutes.
  const checkoutLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30 })
  const statusLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 60 })
  const webhookLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 120 })
  const adminLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30 })
  const endPlanLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 10 })

  router.get('/plans', controller.listPlans)

  router.get('/vendor/billing', ...vendor, controller.overview)
  router.get('/vendor/billing/boost-targets', ...vendor, controller.boostTargets)
  router.post('/vendor/billing/checkout', ...vendor, checkoutLimiter('billing-checkout'), controller.checkout)
  router.post('/vendor/billing/end-plan', ...vendor, endPlanLimiter('billing-end-plan'), controller.endPlan)
  router.get('/vendor/billing/payments', ...vendor, controller.listPayments)
  router.get('/vendor/billing/payments/:id', ...vendor, statusLimiter('billing-status'), controller.getPayment)

  router.post(FAPSHI_WEBHOOK_PATH, webhookLimiter('fapshi-webhook'), controller.webhook)

  router.get('/admin/billing/payments', ...view, controller.adminPayments)
  router.post('/admin/billing/payments/:id/refresh', ...view, adminLimiter('billing-refresh'), controller.adminRefreshPayment)
  router.get('/admin/billing/subscriptions', ...view, controller.adminSubscriptions)
  router.get('/admin/billing/analytics', ...view, controller.adminAnalytics)
  router.get('/admin/billing/plans', ...view, controller.adminPlans)
  router.patch('/admin/billing/plans/:code', ...manage, adminLimiter('billing-plan'), controller.adminUpdatePlan)
  router.patch('/admin/billing/add-ons', ...manage, adminLimiter('billing-add-ons'), controller.adminUpdateAddOns)

  return router
}
