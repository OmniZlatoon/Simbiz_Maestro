import type { Pool } from 'pg'
import { createAuthzService, type AuthzService } from '../../platform/authz/authz.ts'
import { resolveJwtSecret } from '../../platform/authz/jwt.ts'
import type { AppConfig } from '../../platform/config/config.ts'
import { createLegalController } from './legal.controller.ts'
import { createLegalRepository } from './legal.repository.ts'
import { createLegalRouter } from './legal.routes.ts'

export type { LegalRepository } from './legal.repository.ts'

export interface LegalModuleDeps {
  pool: Pick<Pool, 'query' | 'connect'>
  config: AppConfig
}

/**
 * Terms and policies (DEC-0071): documents staff write and approve in the
 * admin portal and the web app shows at /legal/<slug>. The store plan terms
 * (slug store-plans) are the version vendors accept at checkout; billing reads
 * that version through platform/legal/terms.ts.
 */
export function createLegalModule(deps: LegalModuleDeps) {
  const authz: AuthzService = createAuthzService(deps.pool, resolveJwtSecret(deps.config))
  const repository = createLegalRepository(deps.pool)
  const controller = createLegalController({ repository })
  return { router: createLegalRouter({ controller, authz }), repository }
}
