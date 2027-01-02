import type { Pool } from 'pg'
import { vendorCoveredSql } from '../../platform/billing/visibility.ts'

/** Stores are public only while the vendor's trial or plan covers now (DEC-0067). */
const VENDOR_COVERED = vendorCoveredSql('v.id')

/**
 * Boosts (migration 0030, DEC-0065, DEC-0066). Staff switch boosts on and may
 * change or end the ones they granted; a boost a vendor paid for
 * (source 'purchased') is never changed here.
 *
 * Reads other modules' tables (products, posts, stores, vendors, users) with
 * read-only SQL to name and check boost targets; writes only `boosts` and
 * `audit_log`.
 */

export type BoostTargetType = 'product' | 'store' | 'post'
export type BoostSource = 'granted' | 'purchased'
export type BoostState = 'scheduled' | 'live' | 'finished' | 'ended_early'
export type BoostStateFilter = 'live' | 'scheduled' | 'past' | 'all'

export interface BoostRow {
  id: string
  target_type: BoostTargetType
  target_id: string
  target_name: string | null
  /** Whether the item is public now; a hidden item's boost is not shown. */
  target_visible: boolean
  store_id: string
  store_name: string | null
  store_slug: string | null
  source: BoostSource
  state: BoostState
  starts_at: Date
  ends_at: Date
  ended_at: Date | null
  note: string | null
  created_by_name: string | null
  ended_by_name: string | null
  created_at: Date
  updated_at: Date
}

export interface BoostTarget {
  id: string
  target_type: BoostTargetType
  name: string
  store_id: string
  store_name: string
}

export interface ListBoostsFilters {
  state: BoostStateFilter
  targetType?: BoostTargetType
  source?: BoostSource
  page: number
  limit: number
}

export interface PromotionRepository {
  listBoosts(filters: ListBoostsFilters): Promise<{ items: BoostRow[]; total: number; counts: Record<'live' | 'scheduled', number> }>
  getBoost(id: string): Promise<BoostRow | null>
  /** Public items staff may boost, matched by name (or the exact id). */
  searchTargets(targetType: BoostTargetType, q: string, limit: number): Promise<BoostTarget[]>
  /** The public item, or null when it is not public (or, for a post, not a reel). */
  findTarget(targetType: BoostTargetType, id: string): Promise<BoostTarget | null>
  /** Whether another boost that has not been ended covers part of this period. */
  hasOverlap(targetType: BoostTargetType, targetId: string, startsAt: Date, endsAt: Date, exceptId?: string): Promise<boolean>
  createGranted(input: { actorId: string; target: BoostTarget; startsAt: Date; endsAt: Date; note: string | null }): Promise<string>
  /** Updates a granted boost; false when it is not a granted boost that is still scheduled or live. */
  updateGranted(input: { actorId: string; id: string; startsAt: Date; endsAt: Date; note: string | null; changes: Record<string, unknown> }): Promise<boolean>
  /** Ends a granted boost now; false when it is not a granted boost that is still scheduled or live. */
  endGranted(input: { actorId: string; id: string; reason: string | null }): Promise<boolean>
}

const STATE_SQL = `CASE
  WHEN b.ended_at IS NOT NULL THEN 'ended_early'
  WHEN b.ends_at <= now() THEN 'finished'
  WHEN b.starts_at > now() THEN 'scheduled'
  ELSE 'live' END`

const OPEN_CLAUSE = 'b.ended_at IS NULL AND b.ends_at > now()'

/** Public gates, kept close to the public feeds' own (discovery, posts). */
const STORE_PUBLIC = `s.deleted_at IS NULL AND s.status = 'active' AND s.visibility = 'published'
  AND EXISTS (SELECT 1 FROM vendors v WHERE v.id = s.vendor_id AND v.deleted_at IS NULL AND v.status = 'active' AND ${VENDOR_COVERED})`
const PRODUCT_PUBLIC = `pr.deleted_at IS NULL AND pr.status = 'published'`
const POST_PUBLIC = `po.deleted_at IS NULL AND po.status = 'published' AND 'reels' = ANY(po.placements)`

const BOOST_SELECT = `
  SELECT b.id, b.target_type, b.target_id, b.store_id, b.source, b.starts_at, b.ends_at, b.ended_at, b.note,
         b.created_at, b.updated_at,
         ${STATE_SQL} AS state,
         CASE b.target_type
           WHEN 'product' THEN pr.name
           WHEN 'post' THEN left(po.body, 80)
           ELSE s.name END AS target_name,
         (s.id IS NOT NULL AND ${STORE_PUBLIC} AND CASE b.target_type
           WHEN 'product' THEN pr.id IS NOT NULL AND ${PRODUCT_PUBLIC}
           WHEN 'post' THEN po.id IS NOT NULL AND ${POST_PUBLIC}
           ELSE true END) AS target_visible,
         s.name AS store_name, s.slug AS store_slug,
         cu.display_name AS created_by_name, eu.display_name AS ended_by_name
  FROM boosts b
  LEFT JOIN stores s ON s.id = b.store_id
  LEFT JOIN products pr ON b.target_type = 'product' AND pr.id = b.target_id
  LEFT JOIN posts po ON b.target_type = 'post' AND po.id = b.target_id
  LEFT JOIN users cu ON cu.id = b.created_by
  LEFT JOIN users eu ON eu.id = b.ended_by`

function mapBoost(row: Record<string, unknown>): BoostRow {
  return {
    id: String(row.id),
    target_type: row.target_type as BoostTargetType,
    target_id: String(row.target_id),
    target_name: (row.target_name as string | null) ?? null,
    target_visible: row.target_visible === true,
    store_id: String(row.store_id),
    store_name: (row.store_name as string | null) ?? null,
    store_slug: (row.store_slug as string | null) ?? null,
    source: row.source as BoostSource,
    state: row.state as BoostState,
    starts_at: row.starts_at as Date,
    ends_at: row.ends_at as Date,
    ended_at: (row.ended_at as Date | null) ?? null,
    note: (row.note as string | null) ?? null,
    created_by_name: (row.created_by_name as string | null) ?? null,
    ended_by_name: (row.ended_by_name as string | null) ?? null,
    created_at: row.created_at as Date,
    updated_at: row.updated_at as Date,
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function targetQuery(targetType: BoostTargetType): string {
  switch (targetType) {
    case 'product':
      return `SELECT pr.id, pr.name, s.id AS store_id, s.name AS store_name
              FROM products pr JOIN stores s ON s.id = pr.store_id
              WHERE ${PRODUCT_PUBLIC} AND ${STORE_PUBLIC}`
    case 'post':
      return `SELECT po.id, left(po.body, 80) AS name, s.id AS store_id, s.name AS store_name
              FROM posts po JOIN stores s ON s.id = po.store_id
              WHERE ${POST_PUBLIC} AND ${STORE_PUBLIC}`
    default:
      return `SELECT s.id, s.name, s.id AS store_id, s.name AS store_name
              FROM stores s WHERE ${STORE_PUBLIC}`
  }
}

function nameColumn(targetType: BoostTargetType): string {
  return targetType === 'product' ? 'pr.name' : targetType === 'post' ? 'po.body' : 's.name'
}

function idColumn(targetType: BoostTargetType): string {
  return targetType === 'product' ? 'pr.id' : targetType === 'post' ? 'po.id' : 's.id'
}

export function createPromotionRepository(pool: Pick<Pool, 'query' | 'connect'>): PromotionRepository {
  async function audit(actorId: string, action: string, boostId: string, metadata: Record<string, unknown>) {
    await pool.query(
      `INSERT INTO audit_log (actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'boost', $3, $4::jsonb)`,
      [actorId, action, boostId, JSON.stringify(metadata)],
    )
  }

  return {
    async listBoosts(filters) {
      const where: string[] = []
      const params: unknown[] = []
      if (filters.state === 'live') where.push(`${OPEN_CLAUSE} AND b.starts_at <= now()`)
      else if (filters.state === 'scheduled') where.push(`${OPEN_CLAUSE} AND b.starts_at > now()`)
      else if (filters.state === 'past') where.push(`NOT (${OPEN_CLAUSE})`)
      if (filters.targetType !== undefined) {
        params.push(filters.targetType)
        where.push(`b.target_type = $${params.length}`)
      }
      if (filters.source !== undefined) {
        params.push(filters.source)
        where.push(`b.source = $${params.length}`)
      }
      const whereSql = where.length === 0 ? '' : `WHERE ${where.join(' AND ')}`
      const [count, rows, counts] = await Promise.all([
        pool.query<{ total: string }>(`SELECT count(*)::text AS total FROM boosts b ${whereSql}`, params),
        pool.query(
          `${BOOST_SELECT} ${whereSql}
           ORDER BY (b.ended_at IS NULL AND b.ends_at > now()) DESC, b.starts_at DESC, b.id
           LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
          [...params, filters.limit, (filters.page - 1) * filters.limit],
        ),
        pool.query<{ live: string; scheduled: string }>(
          `SELECT count(*) FILTER (WHERE b.starts_at <= now())::text AS live,
                  count(*) FILTER (WHERE b.starts_at > now())::text AS scheduled
           FROM boosts b WHERE ${OPEN_CLAUSE}`,
        ),
      ])
      return {
        items: rows.rows.map(mapBoost),
        total: Number(count.rows[0]?.total ?? 0),
        counts: { live: Number(counts.rows[0]?.live ?? 0), scheduled: Number(counts.rows[0]?.scheduled ?? 0) },
      }
    },

    async getBoost(id) {
      const result = await pool.query(`${BOOST_SELECT} WHERE b.id = $1`, [id])
      const row = result.rows[0]
      return row === undefined ? null : mapBoost(row)
    },

    async searchTargets(targetType, q, limit) {
      const exactId = UUID_PATTERN.test(q) ? q : null
      const result = await pool.query<{ id: string; name: string; store_id: string; store_name: string }>(
        `${targetQuery(targetType)}
           AND (${idColumn(targetType)} = $1::uuid OR ${nameColumn(targetType)} ILIKE $2 OR s.name ILIKE $2)
         ORDER BY ${nameColumn(targetType)}
         LIMIT $3`,
        [exactId, `%${q.replace(/[\\%_]/g, (match) => `\\${match}`)}%`, limit],
      )
      return result.rows.map((row) => ({ ...row, target_type: targetType }))
    },

    async findTarget(targetType, id) {
      const result = await pool.query<{ id: string; name: string; store_id: string; store_name: string }>(
        `${targetQuery(targetType)} AND ${idColumn(targetType)} = $1`,
        [id],
      )
      const row = result.rows[0]
      return row === undefined ? null : { ...row, target_type: targetType }
    },

    async hasOverlap(targetType, targetId, startsAt, endsAt, exceptId) {
      const result = await pool.query(
        `SELECT 1 FROM boosts b
         WHERE b.target_type = $1 AND b.target_id = $2 AND b.ended_at IS NULL
           AND b.starts_at < $4 AND b.ends_at > $3
           AND ($5::uuid IS NULL OR b.id <> $5)
         LIMIT 1`,
        [targetType, targetId, startsAt, endsAt, exceptId ?? null],
      )
      return result.rows.length > 0
    },

    async createGranted({ actorId, target, startsAt, endsAt, note }) {
      const result = await pool.query<{ id: string }>(
        `INSERT INTO boosts (target_type, target_id, store_id, source, starts_at, ends_at, note, created_by, updated_by)
         VALUES ($1, $2, $3, 'granted', $4, $5, $6, $7, $7)
         RETURNING id`,
        [target.target_type, target.id, target.store_id, startsAt, endsAt, note, actorId],
      )
      const id = String(result.rows[0]?.id)
      await audit(actorId, 'boost.granted', id, {
        target_type: target.target_type,
        target_id: target.id,
        store_id: target.store_id,
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
      })
      return id
    },

    async updateGranted({ actorId, id, startsAt, endsAt, note, changes }) {
      const result = await pool.query(
        `UPDATE boosts b SET starts_at = $2, ends_at = $3, note = $4, updated_by = $5, updated_at = now()
         WHERE b.id = $1 AND b.source = 'granted' AND ${OPEN_CLAUSE}
         RETURNING b.id`,
        [id, startsAt, endsAt, note, actorId],
      )
      if (result.rows.length === 0) return false
      await audit(actorId, 'boost.changed', id, changes)
      return true
    },

    async endGranted({ actorId, id, reason }) {
      const result = await pool.query(
        `UPDATE boosts b SET ended_at = now(), ended_by = $2, updated_by = $2, updated_at = now()
         WHERE b.id = $1 AND b.source = 'granted' AND ${OPEN_CLAUSE}
         RETURNING b.id`,
        [id, actorId],
      )
      if (result.rows.length === 0) return false
      await audit(actorId, 'boost.ended', id, reason === null ? {} : { reason })
      return true
    },
  }
}
