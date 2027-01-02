import type { Pool } from 'pg'
import { open } from './encryption.ts'
import { verifyTotp } from './totp.ts'

/**
 * Step-up check for the most sensitive staff actions (DEC-0072): the staff
 * member types the current code from their authenticator app again, even
 * though they are signed in. A code works once (the step is claimed
 * atomically, like at sign-in), so a code seen over someone's shoulder cannot
 * be replayed.
 */

type Queryable = Pick<Pool, 'query'>

export type StepUpResult = 'ok' | 'no_authenticator' | 'invalid_code'

export async function verifyStepUpCode(db: Queryable, mfaKey: Buffer, userId: string, rawCode: unknown): Promise<StepUpResult> {
  const result = await db.query<{ secret_ciphertext: string; last_used_step: string | number | null }>(
    `SELECT secret_ciphertext, last_used_step FROM mfa_totp_factors WHERE user_id = $1 AND status = 'active'`,
    [userId],
  )
  const factor = result.rows[0]
  if (factor === undefined) return 'no_authenticator'
  const secret = open(mfaKey, factor.secret_ciphertext, userId)
  if (secret === null) return 'no_authenticator'
  const code = typeof rawCode === 'string' ? rawCode.replace(/\s/g, '') : ''
  const lastUsedStep = factor.last_used_step === null ? null : Number(factor.last_used_step)
  const step = verifyTotp(secret, code, { lastUsedStep })
  if (step === null) return 'invalid_code'
  const claimed = await db.query(
    `UPDATE mfa_totp_factors SET last_used_step = $2
      WHERE user_id = $1 AND status = 'active' AND (last_used_step IS NULL OR last_used_step < $2)`,
    [userId, step],
  )
  return (claimed.rowCount ?? 0) === 1 ? 'ok' : 'invalid_code'
}
