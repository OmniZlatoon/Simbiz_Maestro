import type { Pool } from 'pg'

/**
 * Keeps published products within each covered vendor's allowance
 * (DEC-0067): plan product spaces plus extra spaces (paid plans only).
 *
 * Products are ranked by when they were first published, oldest first. The
 * first `allowance` stay published and the rest are paused, so the most
 * recently published pause first and the oldest come back first when space
 * returns. A vendor chooses what stays visible by unpublishing products:
 * the freed space restores paused ones. Lapsed vendors are left alone; their
 * stores are hidden whole (visibility.ts) and nothing changes until they pay.
 *
 * Writes `products.status` / `paused_at` directly: a cross-module write owned
 * by billing rules, documented here and in DEC-0067.
 */

const ALLOWANCE_SQL = `
WITH covered AS (
  SELECT v.id AS vendor_id, cur.plan_code
  FROM vendors v
  JOIN LATERAL (
    SELECT p.plan_code FROM vendor_plan_periods p
    WHERE p.vendor_id = v.id AND p.cancelled_at IS NULL
      AND p.starts_at <= now() AND p.ends_at > now()
    ORDER BY p.starts_at DESC LIMIT 1
  ) cur ON true
  WHERE ($1::uuid IS NULL OR v.id = $1::uuid)
),
allowance AS (
  SELECT c.vendor_id,
    COALESCE((pl.config ->> 'product_spaces')::integer, 0)
    + CASE WHEN c.plan_code = 'trial' THEN 0 ELSE COALESCE((
        SELECT sum(x.quantity) FROM vendor_extra_spaces x
        WHERE x.vendor_id = c.vendor_id AND x.starts_at <= now() AND x.ends_at > now()
      ), 0) END AS allowance
  FROM covered c
  JOIN plans pl ON pl.code = c.plan_code
),
ranked AS (
  SELECT pr.id, a.allowance,
    row_number() OVER (
      PARTITION BY a.vendor_id
      ORDER BY pr.published_at ASC NULLS LAST, pr.created_at ASC, pr.id ASC
    ) AS rank
  FROM products pr
  JOIN stores s ON s.id = pr.store_id
  JOIN allowance a ON a.vendor_id = s.vendor_id
  WHERE pr.deleted_at IS NULL AND pr.status IN ('published', 'paused')
),
target AS (
  SELECT id, CASE WHEN rank <= allowance THEN 'published' ELSE 'paused' END AS status FROM ranked
)
UPDATE products p
SET status = t.status,
    paused_at = CASE WHEN t.status = 'paused' THEN now() ELSE NULL END
FROM target t
WHERE p.id = t.id AND p.status <> t.status
RETURNING p.id, p.status`

export interface AllowanceSyncResult {
  paused: number
  restored: number
}

/** Pauses or restores products for one vendor, or every covered vendor. */
export async function syncProductAllowance(
  db: Pick<Pool, 'query'>,
  vendorId: string | null = null,
): Promise<AllowanceSyncResult> {
  const result = await db.query<{ id: string; status: string }>(ALLOWANCE_SQL, [vendorId])
  let paused = 0
  for (const row of result.rows) if (row.status === 'paused') paused += 1
  return { paused, restored: result.rows.length - paused }
}
