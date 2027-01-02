import type { Pool } from 'pg'
import { DEFAULT_SPONSORED_EVERY } from './discovery-feed.ts'

/**
 * Boosts the discovery pipeline shows in Sponsored slots (DEC-0065, DEC-0066).
 * Read-only: staff manage boosts in the promotion module and vendors buy
 * them in the billing module (DEC-0067). A boosted item is labelled
 * "Sponsored" everywhere it appears while the boost is live (FR-BILL-011).
 */

export type BoostTargetType = 'product' | 'store' | 'post'

/** The smallest gap the portal setting allows: at most 1 in every 6 (DEC-0065). */
export const MIN_SPONSORED_EVERY = DEFAULT_SPONSORED_EVERY

type Queryable = Pick<Pool, 'query'>

/**
 * Ids of the items of one kind that have a live boost now: started, not yet
 * at its end, not ended early. Whether the item itself is public is left to
 * the feed (a hidden item is not a candidate, so its boost is not shown).
 */
export async function loadLiveBoosts(db: Queryable, targetType: BoostTargetType): Promise<Set<string>> {
  const result = await db.query<{ target_id: string }>(
    `SELECT DISTINCT target_id FROM boosts
     WHERE target_type = $1 AND ended_at IS NULL AND starts_at <= now() AND ends_at > now()`,
    [targetType],
  )
  return new Set(result.rows.map((row) => row.target_id))
}

/**
 * The ids among `ids` that have a live boost now, for the "Sponsored" label on
 * every card, page and list that shows them (FR-BILL-011, ODP-0013).
 */
export async function liveBoostsAmong(db: Queryable, targetType: BoostTargetType, ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const result = await db.query<{ target_id: string }>(
    `SELECT DISTINCT target_id FROM boosts
     WHERE target_type = $1 AND target_id = ANY($2::uuid[])
       AND ended_at IS NULL AND starts_at <= now() AND ends_at > now()`,
    [targetType, [...new Set(ids)]],
  )
  return new Set(result.rows.map((row) => row.target_id))
}

/** Sets `sponsored` on each item: true while the item has a live boost. */
export async function labelSponsored<T extends { id: string }>(
  db: Queryable,
  targetType: BoostTargetType,
  items: readonly T[],
): Promise<Array<T & { sponsored: boolean }>> {
  const boosted = await liveBoostsAmong(db, targetType, items.map((item) => item.id))
  return items.map((item) => ({ ...item, sponsored: boosted.has(item.id) }))
}

/** Reads `discovery.sponsored_every`: one Sponsored slot in every N items, 6 by default. */
export async function loadSponsoredEvery(db: Queryable): Promise<number> {
  const result = await db.query<{ value: unknown }>(
    `SELECT value FROM platform_config WHERE key = 'discovery.sponsored_every'`,
  )
  const value = Number(result.rows[0]?.value)
  return Number.isInteger(value) && value >= MIN_SPONSORED_EVERY ? value : DEFAULT_SPONSORED_EVERY
}
