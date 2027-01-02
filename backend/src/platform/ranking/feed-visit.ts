import type { Request } from 'express'
import type { Pool } from 'pg'
import { anonymousSessionIdFrom } from '../events.ts'
import { loadInterestShare, loadViewerAffinity } from './affinity.ts'
import { labelSponsored, loadLiveBoosts, loadSponsoredEvery, type BoostTargetType } from './boosts.ts'
import type { FeedAffinity } from './discovery-feed.ts'

/** Most items the pipeline orders in one request, newest first (DEC-0065). */
export const FEED_CANDIDATE_LIMIT = 5000

/** Visit seed sent by the web app: 8–64 letters, digits, '-' or '_'. */
const FEED_SEED_PATTERN = /^[A-Za-z0-9_-]{8,64}$/

export const FEED_VISIT_ERROR = 'seed must be 8-64 letters, digits, "-" or "_", and since an ISO date-time.'

/** Signals for the discovery pipeline, read from the database (DEC-0065, DEC-0066). */
export interface FeedSignals {
  loadAffinity(userId: string): Promise<FeedAffinity>
  loadInterestShare(): Promise<number>
  /** Ids with a live boost of this kind. */
  loadBoosted(targetType: BoostTargetType): Promise<Set<string>>
  /** One Sponsored slot in every N items. */
  loadSponsoredEvery(): Promise<number>
  /** Sets `sponsored` on each item while it has a live boost (FR-BILL-011). */
  labelSponsored<T extends { id: string }>(targetType: BoostTargetType, items: readonly T[]): Promise<Array<T & { sponsored: boolean }>>
}

export function createFeedSignals(db: Pick<Pool, 'query'>): FeedSignals {
  return {
    loadAffinity: (userId) => loadViewerAffinity(db, userId),
    loadInterestShare: () => loadInterestShare(db),
    loadBoosted: (targetType) => loadLiveBoosts(db, targetType),
    loadSponsoredEvery: () => loadSponsoredEvery(db),
    labelSponsored: (targetType, items) => labelSponsored(db, targetType, items),
  }
}

/**
 * The visit a pipeline request belongs to (DEC-0065): `seed` fixes the order,
 * `since` is when the visit began. Returns null when either is malformed.
 */
export function parseFeedVisit(request: Request, now: Date): { seed: string; since: Date } | null {
  const query = (request.query ?? {}) as Record<string, unknown>
  const rawSeed = query.seed
  const rawSince = query.since
  let seed: string
  if (rawSeed === undefined) {
    // Older clients: one order per guest session, else one per day.
    seed = anonymousSessionIdFrom(request) ?? `day-${now.toISOString().slice(0, 10)}`
  } else if (typeof rawSeed === 'string' && FEED_SEED_PATTERN.test(rawSeed)) {
    seed = rawSeed
  } else {
    return null
  }
  let since = now
  if (rawSince !== undefined) {
    if (typeof rawSince !== 'string' || rawSince.length > 40) return null
    const parsed = new Date(rawSince)
    if (Number.isNaN(parsed.getTime())) return null
    since = parsed.getTime() < now.getTime() ? parsed : now
  }
  return { seed, since }
}
