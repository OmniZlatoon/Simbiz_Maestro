/**
 * Fapshi: Mobile Money (MTN, Orange) payments for vendor plans and add-ons
 * (DEC-0067). Only the hosted checkout is used: `/initiate-pay` returns a
 * link where the vendor pays; `/payment-status/:transId` is the truth.
 *
 * - Auth: headers `apiuser` and `apikey`. Sandbox (https://sandbox.fapshi.com)
 *   and live (https://live.fapshi.com) have separate keys.
 * - No idempotency: a repeated create makes a second transaction, so callers
 *   create one payment row per checkout and never retry a create blindly.
 * - Webhooks carry the static header `x-wh-secret` and are not retried, so a
 *   payment is also confirmed from the return page and a reconciliation job.
 * - Safety: the live service is refused unless FAPSHI_ALLOW_LIVE=true, so a
 *   development machine cannot take real money by accident.
 */

export type FapshiStatus = 'CREATED' | 'PENDING' | 'SUCCESSFUL' | 'FAILED' | 'EXPIRED'

export interface FapshiConfig {
  baseUrl: string
  apiUser: string
  apiKey: string
  webhookSecret?: string
  /** True when the base URL is Fapshi's live service. */
  live: boolean
}

export interface FapshiTransaction {
  transId: string
  status: FapshiStatus
  amount: number
  medium: string | null
  externalId: string | null
  userId: string | null
  dateConfirmed: string | null
}

export class FapshiError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'FapshiError'
    this.status = status
  }
}

export interface FapshiClient {
  initiatePay(input: {
    amount: number
    email?: string
    redirectUrl: string
    userId: string
    externalId: string
    message: string
  }): Promise<{ link: string; transId: string }>
  paymentStatus(transId: string): Promise<FapshiTransaction>
  expirePay(transId: string): Promise<void>
}

const STATUSES: readonly FapshiStatus[] = ['CREATED', 'PENDING', 'SUCCESSFUL', 'FAILED', 'EXPIRED']
const REQUEST_TIMEOUT_MS = 15_000
/** Fapshi's id pattern for userId and externalId. */
const FAPSHI_ID_PATTERN = /^[a-zA-Z0-9\-_]{1,100}$/

/**
 * Reads Fapshi settings. Returns undefined when payments are not configured,
 * and an error message when the configuration is unsafe or incomplete.
 */
export function parseFapshiConfig(environment: Record<string, string | undefined>): { config?: FapshiConfig; error?: string } {
  const value = (name: string) => {
    const raw = environment[name]?.trim()
    return raw === undefined || raw === '' ? undefined : raw
  }
  const baseUrl = value('FAPSHI_BASE_URL')
  // Keys: FAPSHI_API_USER / FAPSHI_API_KEY, or API_USER / API_SECRET as stored first.
  const apiUser = value('FAPSHI_API_USER') ?? value('API_USER')
  const apiKey = value('FAPSHI_API_KEY') ?? value('API_SECRET')
  if (baseUrl === undefined && apiUser === undefined && apiKey === undefined) return {}
  if (baseUrl === undefined || apiUser === undefined || apiKey === undefined) {
    return { error: 'Fapshi needs FAPSHI_BASE_URL, FAPSHI_API_USER and FAPSHI_API_KEY together.' }
  }
  let url: URL
  try {
    url = new URL(baseUrl)
  } catch {
    return { error: 'FAPSHI_BASE_URL must be a full https URL.' }
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
  if (url.protocol !== 'https:' && !local) return { error: 'FAPSHI_BASE_URL must use https.' }
  const live = url.hostname === 'live.fapshi.com'
  if (live && value('FAPSHI_ALLOW_LIVE')?.toLowerCase() !== 'true') {
    return { error: 'FAPSHI_BASE_URL is the live service. Use https://sandbox.fapshi.com, or set FAPSHI_ALLOW_LIVE=true to take real payments.' }
  }
  const webhookSecret = value('FAPSHI_WEBHOOK_SECRET')
  return {
    config: {
      baseUrl: url.toString().replace(/\/+$/, ''),
      apiUser,
      apiKey,
      live,
      ...(webhookSecret !== undefined ? { webhookSecret } : {}),
    },
  }
}

function readTransaction(body: unknown): FapshiTransaction {
  const record = (body ?? {}) as Record<string, unknown>
  const status = typeof record.status === 'string' && (STATUSES as readonly string[]).includes(record.status)
    ? (record.status as FapshiStatus)
    : null
  if (typeof record.transId !== 'string' || status === null) {
    throw new FapshiError('Fapshi returned an unexpected transaction.', 502)
  }
  return {
    transId: record.transId,
    status,
    amount: typeof record.amount === 'number' ? record.amount : Number(record.amount),
    medium: typeof record.medium === 'string' ? record.medium : null,
    externalId: typeof record.externalId === 'string' ? record.externalId : null,
    userId: typeof record.userId === 'string' ? record.userId : null,
    dateConfirmed: typeof record.dateConfirmed === 'string' ? record.dateConfirmed : null,
  }
}

export { readTransaction as readFapshiTransaction }

export function createFapshiClient(config: FapshiConfig, fetchImpl: typeof fetch = fetch): FapshiClient {
  async function call(method: 'GET' | 'POST', path: string, body?: Record<string, unknown>): Promise<unknown> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
    try {
      const response = await fetchImpl(`${config.baseUrl}${path}`, {
        method,
        headers: {
          apiuser: config.apiUser,
          apikey: config.apiKey,
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal,
      })
      const text = await response.text()
      let json: unknown = null
      try { json = text === '' ? null : JSON.parse(text) } catch { /* not JSON */ }
      if (!response.ok) {
        const message = typeof (json as { message?: unknown } | null)?.message === 'string'
          ? String((json as { message: string }).message).slice(0, 200)
          : `HTTP ${response.status}`
        throw new FapshiError(`Fapshi refused the request: ${message}`, response.status)
      }
      return json
    } catch (error) {
      if (error instanceof FapshiError) throw error
      throw new FapshiError('Fapshi could not be reached.', 503)
    } finally {
      clearTimeout(timer)
    }
  }

  return {
    async initiatePay(input) {
      if (!FAPSHI_ID_PATTERN.test(input.userId) || !FAPSHI_ID_PATTERN.test(input.externalId)) {
        throw new FapshiError('Payment ids must be letters, digits, - or _.', 400)
      }
      const body = await call('POST', '/initiate-pay', {
        amount: input.amount,
        redirectUrl: input.redirectUrl,
        userId: input.userId,
        externalId: input.externalId,
        message: input.message.slice(0, 200),
        ...(input.email !== undefined ? { email: input.email } : {}),
      }) as Record<string, unknown> | null
      if (typeof body?.link !== 'string' || typeof body.transId !== 'string') {
        throw new FapshiError('Fapshi returned no payment link.', 502)
      }
      return { link: body.link, transId: body.transId }
    },

    async paymentStatus(transId) {
      if (!FAPSHI_ID_PATTERN.test(transId)) throw new FapshiError('Invalid transaction id.', 400)
      return readTransaction(await call('GET', `/payment-status/${encodeURIComponent(transId)}`))
    },

    async expirePay(transId) {
      if (!FAPSHI_ID_PATTERN.test(transId)) throw new FapshiError('Invalid transaction id.', 400)
      await call('POST', '/expire-pay', { transId })
    },
  }
}
