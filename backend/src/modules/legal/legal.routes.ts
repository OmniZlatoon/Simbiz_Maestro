import { Router } from 'express'
import { requireAdminAuth, requirePermission, type AuthzService } from '../../platform/authz/authz.ts'
import { PERMISSIONS } from '../../platform/authz/permissions.ts'
import { createRateLimiter } from '../../platform/http/rate-limit.ts'
import type { createLegalController } from './legal.controller.ts'

export interface LegalRouterDeps {
  controller: ReturnType<typeof createLegalController>
  authz: AuthzService
}

/**
 * Terms and policies (DEC-0071). The web app reads /legal without signing in.
 * The admin portal needs an admin-portal token and `legal.manage` (Admin and
 * Super Admin); changes are rate limited and written to the audit log.
 */
export function createLegalRouter(deps: LegalRouterDeps) {
  const { controller, authz } = deps
  const router = Router()
  const can = [requireAdminAuth(authz), requirePermission(authz, PERMISSIONS.legalManage)]
  const writeLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 30 })

  router.get('/legal', controller.listPublic)
  router.get('/legal/:slug', controller.getPublic)

  router.get('/admin/legal', ...can, controller.list)
  router.post('/admin/legal', ...can, writeLimiter('legal-write'), controller.create)
  router.get('/admin/legal/:id', ...can, controller.get)
  router.patch('/admin/legal/:id', ...can, writeLimiter('legal-write'), controller.update)
  router.delete('/admin/legal/:id', ...can, writeLimiter('legal-write'), controller.remove)
  router.get('/admin/legal/:id/versions/:version', ...can, controller.getVersion)
  router.put('/admin/legal/:id/draft', ...can, writeLimiter('legal-write'), controller.saveDraft)
  router.delete('/admin/legal/:id/draft', ...can, writeLimiter('legal-write'), controller.discardDraft)
  router.post('/admin/legal/:id/publish', ...can, writeLimiter('legal-write'), controller.publish)
  router.post('/admin/legal/:id/hide', ...can, writeLimiter('legal-write'), controller.hide)
  router.post('/admin/legal/:id/restore', ...can, writeLimiter('legal-write'), controller.restore)

  return router
}
