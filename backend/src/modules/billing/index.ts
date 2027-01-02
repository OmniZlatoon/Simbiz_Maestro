import type { Pool } from 'pg'
import { createAuthzService, type AuthzService } from '../../platform/authz/authz.ts'
import { resolveJwtSecret } from '../../platform/authz/jwt.ts'
import type { AppConfig } from '../../platform/config/config.ts'
import { createDeliveryContexts } from '../../platform/http/delivery-context.ts'
import { createFapshiClient } from '../../platform/payments/fapshi.ts'
import { createBillingAnalytics } from './billing.analytics.ts'
import { createBillingController } from './billing.controller.ts'
import { createBillingRepository } from './billing.repository.ts'
import { createBillingRouter } from './billing.routes.ts'
import { createBillingService } from './billing.service.ts'

export { createBillingMaintenance, startBillingJob, type BillingJobHandle } from './billing.jobs.ts'
export { FAPSHI_WEBHOOK_PATH } from './billing.routes.ts'

export interface BillingModuleDeps {
  pool: Pick<Pool, 'query' | 'connect'>
  config: AppConfig
  trustsOrigin?: (origin: string) => Promise<boolean>
}

/**
 * Billing (SRS §7.10, DEC-0067): the 30-day trial, Growth and Business
 * plans, extra product spaces and vendor-bought boosts, paid to the platform
 * through Fapshi (Mobile Money). Visibility, allowances and limits are read by
 * other modules through platform/billing; this module owns payments.
 */
export function createBillingModule(deps: BillingModuleDeps) {
  const authz: AuthzService = createAuthzService(deps.pool, resolveJwtSecret(deps.config))
  const repository = createBillingRepository(deps.pool)
  const fapshi = deps.config.fapshi !== undefined ? createFapshiClient(deps.config.fapshi) : null
  const service = createBillingService({ repository, fapshi })
  const controller = createBillingController({
    repository,
    service,
    fapshi,
    deliveryContext: createDeliveryContexts(deps.config, deps.trustsOrigin),
    analytics: createBillingAnalytics(deps.pool),
    paymentsUnavailableReason: fapshi === null
      ? (deps.config.fapshiConfigError ?? 'Fapshi keys are not set.')
      : undefined,
    webhookSecret: deps.config.fapshi?.webhookSecret,
  })
  return { router: createBillingRouter({ controller, authz }), repository, service }
}
