import type { Request, Response } from 'express'
import { sendApiError } from './errors.ts'

/**
 * Reporting windows shared by the portal's analytics endpoints (platform
 * analytics and billing analytics), so both read the same periods.
 */

export type Granularity = 'day' | 'week' | 'month'

export interface DateRange {
  /** Inclusive start (UTC midnight). */
  from: Date
  /** Exclusive end (UTC midnight after the last day). */
  to: Date
  granularity: Granularity
}

const DAY_MS = 24 * 60 * 60 * 1000
export const MAX_RANGE_DAYS = 366

function queryValue(request: Request, name: string): string | undefined {
  const value = request.query[name]
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed.slice(0, 40)
}

function parseDate(value: string | undefined): Date | null | undefined {
  if (value === undefined) return undefined
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const date = new Date(`${value}T00:00:00.000Z`)
  return Number.isNaN(date.getTime()) ? null : date
}

/**
 * ?from=YYYY-MM-DD&to=YYYY-MM-DD (inclusive, UTC) or ?days=N; default the
 * last 30 days. Sends a 400 and returns null when the range is invalid.
 */
export function parseDateRange(request: Request, response: Response): DateRange | null {
  const fromValue = parseDate(queryValue(request, 'from'))
  const toValue = parseDate(queryValue(request, 'to'))
  if (fromValue === null || toValue === null) {
    sendApiError(response, 400, 'VALIDATION_ERROR', 'Dates must use the YYYY-MM-DD format.', request.requestId)
    return null
  }
  const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z')
  let from: Date
  let to: Date
  if (fromValue !== undefined || toValue !== undefined) {
    to = new Date((toValue ?? today).getTime() + DAY_MS)
    from = fromValue ?? new Date(to.getTime() - 30 * DAY_MS)
  } else {
    const days = Math.min(MAX_RANGE_DAYS, Math.max(1, Number.parseInt(String(request.query.days ?? '30'), 10) || 30))
    to = new Date(today.getTime() + DAY_MS)
    from = new Date(to.getTime() - days * DAY_MS)
  }
  if (from >= to) {
    sendApiError(response, 400, 'VALIDATION_ERROR', 'The start date must be before the end date.', request.requestId)
    return null
  }
  if ((to.getTime() - from.getTime()) / DAY_MS > MAX_RANGE_DAYS) {
    sendApiError(response, 400, 'VALIDATION_ERROR', `Choose a range of at most ${MAX_RANGE_DAYS} days.`, request.requestId)
    return null
  }
  const rangeDays = (to.getTime() - from.getTime()) / DAY_MS
  const requested = queryValue(request, 'granularity')
  const granularity: Granularity = requested === 'day' || requested === 'week' || requested === 'month'
    ? requested
    : rangeDays > 180 ? 'month' : rangeDays > 62 ? 'week' : 'day'
  return { from, to, granularity }
}

/** The same window just before `range` (for "vs previous period"). */
export function previousRange(range: DateRange): DateRange {
  const length = range.to.getTime() - range.from.getTime()
  return { from: new Date(range.from.getTime() - length), to: range.from, granularity: range.granularity }
}

/** The inclusive YYYY-MM-DD labels of a range. */
export function rangeLabels(range: DateRange): { from: string; to: string } {
  return { from: range.from.toISOString().slice(0, 10), to: new Date(range.to.getTime() - DAY_MS).toISOString().slice(0, 10) }
}
