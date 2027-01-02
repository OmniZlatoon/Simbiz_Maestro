import { Router } from 'express'
import { requireAdminAuth, requirePermission, type AuthzService } from '../../platform/authz/authz.ts'
import { PERMISSIONS } from '../../platform/authz/permissions.ts'
import { createRateLimiter } from '../../platform/http/rate-limit.ts'
import type { createPromotionController } from './promotion.controller.ts'

export interface PromotionRouterDeps {
  controller: ReturnType<typeof createPromotionController>
  authz: AuthzService
}

/**
 * Boost management in the admin portal (DEC-0066): an admin-portal token and
 * `boosts.manage` (Admin and Super Admin). Changes are rate limited and
 * written to the audit log.
 */
export function createPromotionRouter(deps: PromotionRouterDeps) {
  const { controller, authz } = deps
  const router = Router()
  const can = [requireAdminAuth(authz), requirePermission(authz, PERMISSIONS.boostsManage)]
  const actionLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30 })

  router.get('/admin/boosts', ...can, controller.listBoosts)
  router.get('/admin/boosts/targets', ...can, controller.searchTargets)
  router.post('/admin/boosts', ...can, actionLimiter('boost-create'), controller.createBoost)
  router.patch('/admin/boosts/:id', ...can, actionLimiter('boost-change'), controller.updateBoost)
  router.post('/admin/boosts/:id/end', ...can, actionLimiter('boost-change'), controller.endBoost)

  return router
}
