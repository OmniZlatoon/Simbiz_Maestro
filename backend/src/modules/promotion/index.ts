import type { Pool } from 'pg'
import { createAuthzService, type AuthzService } from '../../platform/authz/authz.ts'
import { resolveJwtSecret } from '../../platform/authz/jwt.ts'
import type { AppConfig } from '../../platform/config/config.ts'
import { createPromotionController } from './promotion.controller.ts'
import { createPromotionRepository } from './promotion.repository.ts'
import { createPromotionRouter } from './promotion.routes.ts'

export type { PromotionRepository } from './promotion.repository.ts'

export interface PromotionModuleDeps {
  pool: Pick<Pool, 'query' | 'connect'>
  config: AppConfig
}

/**
 * Promotion (SRS "Subscription & Promotion"): boosts for now (DEC-0065,
 * DEC-0066). Staff switch boosts on in the admin portal; vendors will buy
 * them once payment is built (FR-BILL-011). The pipeline reads live boosts
 * through platform/ranking/boosts.ts.
 */
export function createPromotionModule(deps: PromotionModuleDeps) {
  const authz: AuthzService = createAuthzService(deps.pool, resolveJwtSecret(deps.config))
  const repository = createPromotionRepository(deps.pool)
  const controller = createPromotionController({ repository })
  return { router: createPromotionRouter({ controller, authz }), repository }
}
