import type { FapshiClient, FapshiStatus } from '../../platform/payments/fapshi.ts'
import { FapshiError } from '../../platform/payments/fapshi.ts'
import type { BillingRepository, PaymentRow, PaymentStatus } from './billing.repository.ts'

/**
 * Confirms payments with Fapshi (DEC-0067). A payment counts only after the
 * server asked Fapshi for its status: the webhook, the return page and the
 * reconciliation job all call `refresh`, which never trusts what the browser
 * or a webhook body says. Fulfilment is idempotent, so any of them may win.
 */

/** Fapshi allows 6 status calls a minute per transaction; stay well under. */
export const STATUS_CHECK_INTERVAL_MS = 10_000
/** Fapshi payment links expire after 24 hours; give an hour of slack. */
export const OPEN_PAYMENT_MAX_AGE_MS = 25 * 60 * 60 * 1000

const STATUS_MAP: Readonly<Record<FapshiStatus, PaymentStatus>> = {
  CREATED: 'created',
  PENDING: 'pending',
  SUCCESSFUL: 'successful',
  FAILED: 'failed',
  EXPIRED: 'expired',
}

export interface BillingService {
  readonly available: boolean
  /** Asks Fapshi for the status, saves it and fulfils a confirmed payment. */
  refresh(payment: PaymentRow, options?: { force?: boolean }): Promise<PaymentRow>
}

function isOpen(payment: PaymentRow): boolean {
  return payment.status === 'created' || payment.status === 'pending'
}

export function createBillingService(deps: { repository: BillingRepository; fapshi: FapshiClient | null }): BillingService {
  const { repository, fapshi } = deps

  async function fulfilIfConfirmed(payment: PaymentRow): Promise<PaymentRow> {
    if (payment.status !== 'successful' || payment.fulfilled_at !== null) return payment
    const result = await repository.fulfil(payment.id)
    return result.payment ?? payment
  }

  return {
    available: fapshi !== null,

    async refresh(payment, options = {}) {
      const needsCheck = isOpen(payment) || (payment.status === 'successful' && payment.fulfilled_at === null)
      if (!needsCheck) return payment
      if (payment.status === 'successful') return fulfilIfConfirmed(payment)
      if (fapshi === null || payment.provider_trans_id === null) return payment
      const checkedAt = payment.last_checked_at?.getTime() ?? 0
      if (options.force !== true && Date.now() - checkedAt < STATUS_CHECK_INTERVAL_MS) return payment

      let transaction
      try {
        transaction = await fapshi.paymentStatus(payment.provider_trans_id)
      } catch (error) {
        if (error instanceof FapshiError) {
          console.error(JSON.stringify({ event: 'fapshi_status_failed', paymentId: payment.id, status: error.status }))
          return payment
        }
        throw error
      }

      let status = STATUS_MAP[transaction.status]
      // A success for less than the price, or for another payment, is never applied.
      const mismatch = status === 'successful' && (
        !(transaction.amount >= payment.amount)
        || (transaction.externalId !== null && transaction.externalId !== payment.id)
      )
      if (mismatch) {
        await repository.auditPayment(null, 'billing.payment_mismatch', payment.id, {
          expected_amount: payment.amount,
          reported_amount: transaction.amount,
          external_id_matches: transaction.externalId === null || transaction.externalId === payment.id,
        })
        console.error(JSON.stringify({ event: 'fapshi_payment_mismatch', paymentId: payment.id }))
        status = 'failed'
      }
      // Links expire after a day; a payment still open after that is over.
      if ((status === 'created' || status === 'pending') && Date.now() - payment.created_at.getTime() > OPEN_PAYMENT_MAX_AGE_MS) {
        status = 'expired'
      }

      const saved = await repository.recordProviderStatus(payment.id, {
        status,
        medium: transaction.medium,
        confirmedAt: transaction.dateConfirmed !== null && !Number.isNaN(Date.parse(transaction.dateConfirmed))
          ? new Date(transaction.dateConfirmed)
          : null,
      })
      return fulfilIfConfirmed(saved ?? payment)
    },
  }
}
