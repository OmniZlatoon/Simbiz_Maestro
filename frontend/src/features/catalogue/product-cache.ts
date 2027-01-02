/**
 * Keeping product lists clean (DEC-0074). The server never lists a deleted or
 * hidden product, but screens can still hold one: lists cached for a while,
 * and the recently viewed list kept on this device. These helpers take a
 * product out everywhere at once, so it never shows as a card that opens
 * "Product not found".
 */

import type { QueryClient, QueryKey } from '@tanstack/react-query'
import { forgetRecentlyViewed } from '../discovery/recent.ts'

/** Query key prefixes of every cached list that shows product cards. */
const PRODUCT_LIST_KEYS: readonly QueryKey[] = [
  ['products'],
  ['collection'],
  ['feed', 'products'],
  ['store-products'],
  ['saved'],
  ['recent-check'],
]

type Item = { id?: unknown; slug?: unknown; target_id?: unknown; product_slug?: unknown }

function matches(item: unknown, ref: string): boolean {
  if (item === null || typeof item !== 'object') return false
  const candidate = item as Item
  return candidate.id === ref || candidate.slug === ref || candidate.target_id === ref || candidate.product_slug === ref
}

/**
 * Removes the product from a cached value: a list, a page `{ items }`, a
 * search result `{ products: { items } }` or an infinite list
 * `{ pages: [...] }`. Other values are returned unchanged.
 */
export function withoutProduct<T>(data: T, ref: string): T {
  if (Array.isArray(data)) {
    const kept = data.filter((item) => !matches(item, ref))
    return (kept.length === data.length ? data : kept) as T
  }
  if (data === null || typeof data !== 'object') return data
  const value = data as Record<string, unknown>
  let changed = false
  const next: Record<string, unknown> = { ...value }
  if (Array.isArray(value.items)) {
    const items = value.items.filter((item) => !matches(item, ref))
    if (items.length !== value.items.length) {
      next.items = items
      if (typeof value.total === 'number') next.total = Math.max(0, value.total - (value.items.length - items.length))
      changed = true
    }
  }
  if (Array.isArray(value.pages)) {
    const pages = value.pages.map((page) => withoutProduct(page, ref))
    if (pages.some((page, index) => page !== (value.pages as unknown[])[index])) {
      next.pages = pages
      changed = true
    }
  }
  if (value.products !== undefined && typeof value.products === 'object') {
    const products = withoutProduct(value.products, ref)
    if (products !== value.products) {
      next.products = products
      changed = true
    }
  }
  return (changed ? next : data) as T
}

/** Refetches every product list shown now; the others refetch when next shown. */
export function refreshProductLists(queryClient: QueryClient): void {
  for (const queryKey of PRODUCT_LIST_KEYS) void queryClient.invalidateQueries({ queryKey })
}

/**
 * A product is gone (deleted, unpublished, or answered 404): take it out of
 * every cached list and the recently viewed list, then refresh the lists.
 * `refs` are its id and/or slug.
 */
export function dropProduct(queryClient: QueryClient, ...refs: Array<string | null | undefined>): void {
  const known = refs.filter((ref): ref is string => typeof ref === 'string' && ref !== '')
  for (const ref of known) {
    forgetRecentlyViewed(ref)
    for (const queryKey of PRODUCT_LIST_KEYS) {
      queryClient.setQueriesData({ queryKey }, (data: unknown) => withoutProduct(data, ref))
    }
  }
  refreshProductLists(queryClient)
}
