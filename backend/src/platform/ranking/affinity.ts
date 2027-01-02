import type { Pool } from 'pg'
import type { FeedAffinity } from './discovery-feed.ts'

/**
 * Reads one signed-in viewer's interest in stores and categories from their
 * own activity (DEC-0065). Only live rows count: deleted follows, likes and the
 * rest are ignored, as are deleted stores (DEC-0062). Guests have no affinity.
 *
 * Weights (Proposed, DEC-0065): a follow 5; a like, save, comment or review 2;
 * a WhatsApp contact click 3; a product or store page view 1 (at most 5 per
 * store); a watched reel 0.5 (at most 6 per store); a viewed status 0.5 (at
 * most 6 per store). Everything except follows
 * counts only within the last SIGNAL_WINDOW_DAYS. A store's total is capped at
 * MAX_AFFINITY so one store cannot crowd out the others.
 */

export const AFFINITY_WEIGHTS = {
  follow: 5,
  like: 2,
  save: 2,
  comment: 2,
  review: 2,
  contactClick: 3,
  pageView: 1,
  reelView: 0.5,
  statusView: 0.5,
} as const
export const SIGNAL_WINDOW_DAYS = 180
export const MAX_AFFINITY = 20
const MAX_PAGE_VIEWS_PER_STORE = 5
const MAX_REEL_VIEWS_PER_STORE = 6
const MAX_STATUS_VIEWS_PER_STORE = 6

type Queryable = Pick<Pool, 'query'>

/** Store that a like/save/comment points at, for product and post targets. */
function engagementSignal(table: 'likes' | 'saves' | 'comments', weight: number): string {
  return `
    SELECT COALESCE(po.store_id, pr.store_id) AS store_id, ${weight}::float8 AS w
    FROM ${table} x
    LEFT JOIN posts po ON x.target_type = 'post' AND po.id = x.target_id
    LEFT JOIN products pr ON x.target_type = 'product' AND pr.id = x.target_id
    WHERE x.user_id = $1 AND x.deleted_at IS NULL AND x.created_at > now() - ($2 || ' days')::interval`
}

export async function loadViewerAffinity(db: Queryable, userId: string): Promise<FeedAffinity> {
  const w = AFFINITY_WEIGHTS
  const window = String(SIGNAL_WINDOW_DAYS)
  const storeRows = await db.query<{ store_id: string; category_id: string | null; weight: number }>(
    `WITH signals AS (
       SELECT f.store_id, ${w.follow}::float8 AS w
       FROM follows f WHERE f.user_id = $1 AND f.deleted_at IS NULL
       UNION ALL ${engagementSignal('likes', w.like)}
       UNION ALL ${engagementSignal('saves', w.save)}
       UNION ALL ${engagementSignal('comments', w.comment)}
       UNION ALL
       SELECT pr.store_id, ${w.review}::float8
       FROM product_reviews r JOIN products pr ON pr.id = r.product_id
       WHERE r.user_id = $1 AND r.deleted_at IS NULL AND r.created_at > now() - ($2 || ' days')::interval
       UNION ALL
       SELECT r.store_id, ${w.review}::float8
       FROM store_reviews r
       WHERE r.user_id = $1 AND r.deleted_at IS NULL AND r.created_at > now() - ($2 || ' days')::interval
       UNION ALL
       SELECT c.store_id, ${w.contactClick}::float8
       FROM contact_clicks c
       WHERE c.user_id = $1 AND c.created_at > now() - ($2 || ' days')::interval
       UNION ALL
       SELECT e.store_id, LEAST(count(*), ${MAX_PAGE_VIEWS_PER_STORE}) * ${w.pageView}::float8
       FROM events e
       WHERE e.actor_user_id = $1 AND e.store_id IS NOT NULL
         AND e.event_name IN ('USER_VIEWED_PRODUCT', 'USER_VIEWED_STORE')
         AND e.occurred_at > now() - ($2 || ' days')::interval
       GROUP BY e.store_id
       UNION ALL
       SELECT po.store_id, LEAST(count(*), ${MAX_REEL_VIEWS_PER_STORE}) * ${w.reelView}::float8
       FROM reel_views rv JOIN posts po ON po.id = rv.post_id
       WHERE rv.user_id = $1 AND rv.last_viewed_at > now() - ($2 || ' days')::interval
       GROUP BY po.store_id
       UNION ALL
       SELECT po.store_id, LEAST(count(*), ${MAX_STATUS_VIEWS_PER_STORE}) * ${w.statusView}::float8
       FROM status_views sv JOIN posts po ON po.id = sv.post_id
       WHERE sv.user_id = $1 AND po.deleted_at IS NULL AND sv.viewed_at > now() - ($2 || ' days')::interval
       GROUP BY po.store_id
     )
     SELECT s.id AS store_id, s.category_id, LEAST(sum(g.w), ${MAX_AFFINITY})::float8 AS weight
     FROM signals g JOIN stores s ON s.id = g.store_id
     WHERE g.store_id IS NOT NULL AND s.deleted_at IS NULL
     GROUP BY s.id, s.category_id`,
    [userId, window],
  )

  // Categories of the products the viewer liked, saved or opened.
  const productRows = await db.query<{ category_id: string; weight: number }>(
    `SELECT pr.category_id, sum(x.w)::float8 AS weight
     FROM (
       SELECT l.target_id AS product_id, ${w.like}::float8 AS w FROM likes l
       WHERE l.user_id = $1 AND l.target_type = 'product' AND l.deleted_at IS NULL
         AND l.created_at > now() - ($2 || ' days')::interval
       UNION ALL
       SELECT s.target_id, ${w.save}::float8 FROM saves s
       WHERE s.user_id = $1 AND s.target_type = 'product' AND s.deleted_at IS NULL
         AND s.created_at > now() - ($2 || ' days')::interval
       UNION ALL
       SELECT e.target_id, ${w.pageView}::float8 FROM events e
       WHERE e.actor_user_id = $1 AND e.event_name = 'USER_VIEWED_PRODUCT' AND e.target_id IS NOT NULL
         AND e.occurred_at > now() - ($2 || ' days')::interval
     ) x
     JOIN products pr ON pr.id = x.product_id
     WHERE pr.deleted_at IS NULL AND pr.category_id IS NOT NULL
     GROUP BY pr.category_id`,
    [userId, window],
  )

  const stores = new Map<string, number>()
  const categories = new Map<string, number>()
  const addCategory = (id: string | null, weight: number) => {
    if (id === null || !(weight > 0)) return
    categories.set(id, Math.min(MAX_AFFINITY, (categories.get(id) ?? 0) + weight))
  }
  for (const row of storeRows.rows) {
    const weight = Number(row.weight)
    if (!(weight > 0)) continue
    stores.set(row.store_id, weight)
    addCategory(row.category_id, weight)
  }
  for (const row of productRows.rows) addCategory(row.category_id, Number(row.weight))
  return { stores, categories }
}

/** Reads `discovery.interest_share` (percent) as a 0–1 share; 70% by default. */
export async function loadInterestShare(db: Queryable): Promise<number> {
  const result = await db.query<{ value: unknown }>(
    `SELECT value FROM platform_config WHERE key = 'discovery.interest_share'`,
  )
  const value = Number(result.rows[0]?.value)
  if (!Number.isFinite(value) || value < 0 || value > 100) return DEFAULT_INTEREST_SHARE
  return value / 100
}

export const DEFAULT_INTEREST_SHARE = 0.7
