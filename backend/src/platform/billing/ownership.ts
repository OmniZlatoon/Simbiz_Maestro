import type { Pool } from 'pg'
import { loadVendorEntitlement } from './entitlement.ts'

/**
 * Store ownership on a paid plan (DEC-0072). While a vendor's trial runs, or
 * after it lapses, platform staff review the store and what it publishes.
 * Once the vendor pays for a plan, the stores are theirs: staff can still see
 * them and suspend them for a while, but cannot remove their media, products
 * or posts, and only a Super Admin can close them, after an authenticator
 * code and a stated reason.
 */

type Queryable = Pick<Pool, 'query'>

export async function vendorOnPaidPlan(db: Queryable, vendorId: string): Promise<boolean> {
  const entitlement = await loadVendorEntitlement(db, vendorId)
  return entitlement.state === 'paid'
}

/** True when the store's vendor is on a paid plan now. Unknown stores are not. */
export async function storeOnPaidPlan(db: Queryable, storeId: string | null): Promise<boolean> {
  if (storeId === null) return false
  const result = await db.query<{ vendor_id: string }>('SELECT vendor_id FROM stores WHERE id = $1', [storeId])
  const vendorId = result.rows[0]?.vendor_id
  return vendorId === undefined ? false : vendorOnPaidPlan(db, vendorId)
}

/** True when the product's store is on a paid plan now. */
export async function productOnPaidPlan(db: Queryable, productId: string): Promise<boolean> {
  const result = await db.query<{ store_id: string }>('SELECT store_id FROM products WHERE id = $1', [productId])
  return storeOnPaidPlan(db, result.rows[0]?.store_id ?? null)
}

/**
 * A vendor on a paid plan does not wait for store approval: its stores still
 * waiting for review become active. Returns the ids of the stores opened.
 */
export async function openPendingStoresOfPaidVendor(db: Queryable, vendorId: string): Promise<string[]> {
  if (!(await vendorOnPaidPlan(db, vendorId))) return []
  const result = await db.query<{ id: string }>(
    `UPDATE stores SET status = 'active', status_reason = NULL, updated_at = now()
      WHERE vendor_id = $1 AND status = 'pending' AND deleted_at IS NULL
      RETURNING id`,
    [vendorId],
  )
  return result.rows.map((row) => row.id)
}

/** Reasons a Super Admin may give for closing a store on a paid plan. */
export const PAID_STORE_CLOSE_REASONS = ['not_operational', 'owner_deceased', 'legal_order', 'fraud', 'owner_request'] as const
export type PaidStoreCloseReason = (typeof PAID_STORE_CLOSE_REASONS)[number]

export function isPaidStoreCloseReason(value: unknown): value is PaidStoreCloseReason {
  return typeof value === 'string' && (PAID_STORE_CLOSE_REASONS as readonly string[]).includes(value)
}
