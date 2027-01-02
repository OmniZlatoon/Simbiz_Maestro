/**
 * Recently viewed products — kept on this device only (localStorage), never
 * sent to the server as history, so no viewing history is shared with vendors
 * (BR-022). Before Home shows them, their ids are checked against the public
 * list (`GET /products?ids=`, not counted as views) so a deleted or hidden
 * product never shows (DEC-0074).
 */

import type { ProductDetail, ProductListItem } from '../types.ts'

const KEY = 'simbiz-recent'
const MAX = 16

export function readRecentlyViewed(): ProductListItem[] {
  try {
    const raw = window.localStorage.getItem(KEY)
    const parsed = raw === null ? [] : (JSON.parse(raw) as ProductListItem[])
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item?.id === 'string') : []
  } catch {
    return []
  }
}

export function recordRecentlyViewed(product: ProductDetail): void {
  const snapshot: ProductListItem = {
    id: product.id,
    slug: product.slug,
    name: product.name,
    description_excerpt: null,
    price: product.price,
    currency: product.currency,
    availability: product.availability,
    image_url: product.image_url ?? product.media.find((media) => media.kind === 'image')?.url ?? null,
    category: product.category,
    store: product.store ? { slug: product.store.slug, name: product.store.name, logo_url: product.store.logo_url } : null,
    rating: product.rating,
    sponsored: false,
    share_url: product.share_url,
    published_at: product.published_at,
    created_at: product.created_at,
  }
  try {
    const next = [snapshot, ...readRecentlyViewed().filter((item) => item.id !== product.id)].slice(0, MAX)
    window.localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* storage unavailable */
  }
}

/** Takes one product (by id or slug) off the list, e.g. after it answered 404 (DEC-0074). */
export function forgetRecentlyViewed(ref: string): void {
  const list = readRecentlyViewed()
  const next = list.filter((item) => item.id !== ref && item.slug !== ref)
  if (next.length === list.length) return
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* storage unavailable */
  }
}

/**
 * Keeps only the products the server still lists, with their current details,
 * in the order they were viewed (DEC-0074). `ids` are the ones that were checked.
 */
export function keepRecentlyViewed(ids: readonly string[], live: readonly ProductListItem[]): ProductListItem[] {
  const checked = new Set(ids)
  const byId = new Map(live.map((item) => [item.id, { ...item, sponsored: false }]))
  const next = readRecentlyViewed().flatMap((item) => {
    if (!checked.has(item.id)) return [item]
    const fresh = byId.get(item.id)
    return fresh === undefined ? [] : [fresh]
  })
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* storage unavailable */
  }
  return next
}

export function clearRecentlyViewed(): void {
  try {
    window.localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}
