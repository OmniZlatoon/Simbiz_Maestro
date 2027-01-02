import { Router } from 'express'
import { requireAdminAuth, requireAuth, requirePermission, type AuthzService } from '../../platform/authz/authz.ts'
import { PERMISSIONS } from '../../platform/authz/permissions.ts'
import { createRateLimiter } from '../../platform/http/rate-limit.ts'
import type { AnalyticsController } from './analytics.controller.ts'
import type { BadgesController } from './badges.ts'
import type { NotificationsController } from './notifications.controller.ts'

export interface AnalyticsRouterDeps {
  controller: AnalyticsController
  notifications: NotificationsController
  badges: BadgesController
  authz: AuthzService
}

/**
 * Mounts the analytics module (T9) under /api/v1:
 * - POST /events/ingest — public, rate-limited, optional-auth event intake
 * - GET /vendor/analytics/{overview,products,stores,insights}?days=N — auth +
 *   analytics.own_view, tenant-scoped to the caller's vendor stores
 * - GET /admin/analytics/platform?days=N — auth + admin.analytics_view,
 *   aggregates only
 * - GET /notifications, POST /notifications/:id/read,
 *   POST /notifications/read-all, POST /notifications/read,
 *   POST /notifications/delete — auth, own notifications only (DEC-0075)
 * - GET/PUT /users/me/notification-preferences — auth, own preferences
 * - GET /users/me/badges — auth, own profile badges (DEC-0076)
 */
export function createAnalyticsRouter(deps: AnalyticsRouterDeps) {
  const { controller, notifications, badges, authz } = deps
  const router = Router()
  const authGuard = requireAuth(authz)

  const ingestLimiter = createRateLimiter({ windowMs: 60_000, maxRequests: 120 })
  const vendorAnalyticsGuard = [authGuard, requirePermission(authz, PERMISSIONS.analyticsOwnView)]
  const adminAnalyticsGuard = [requireAdminAuth(authz), requirePermission(authz, PERMISSIONS.adminAnalyticsView)]

  // Event ingestion (anonymous-capable; actor resolved opportunistically).
  router.post('/events/ingest', ingestLimiter('events-ingest'), controller.ingest)

  // Vendor-scoped analytics.
  router.get('/vendor/analytics/overview', ...vendorAnalyticsGuard, controller.vendorOverview)
  router.get('/vendor/analytics/products', ...vendorAnalyticsGuard, controller.vendorProducts)
  router.get('/vendor/analytics/stores', ...vendorAnalyticsGuard, controller.vendorStores)
  router.get('/vendor/analytics/insights', ...vendorAnalyticsGuard, controller.vendorInsights)

  // Admin aggregate analytics.
  router.get('/admin/analytics/platform', ...adminAnalyticsGuard, controller.adminPlatform)

  // In-app notifications (own data only).
  router.get('/notifications', authGuard, notifications.listNotifications)
  router.post('/notifications/read-all', authGuard, notifications.markAllRead)
  router.post('/notifications/read', authGuard, notifications.markSelected)
  router.post('/notifications/delete', authGuard, notifications.deleteSelected)
  router.post('/notifications/:id/read', authGuard, notifications.markRead)

  // Notification preferences (own profile).
  router.get('/users/me/notification-preferences', authGuard, notifications.getPreferences)
  router.put('/users/me/notification-preferences', authGuard, notifications.putPreferences)

  // Profile badges (own profile only).
  router.get('/users/me/badges', authGuard, badges.getMyBadges)

  return router
}
