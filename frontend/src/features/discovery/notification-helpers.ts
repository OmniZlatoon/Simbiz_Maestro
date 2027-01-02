/**
 * Helpers for the Notifications page (DEC-0075): which tab and icon a
 * notification belongs to, picking the reader's language, day headings, and
 * the press-and-hold gesture that opens a row's menu.
 */

import { useCallback, useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import type { EmblemFinish } from '../../components/Emblem.tsx'
import type { IconName } from '../../components/icons.tsx'

export type NotificationTab = 'stores' | 'activity' | 'account'

const STORE_TYPES = new Set(['store.new_product', 'store.new_post'])
const ACTIVITY_TYPES = new Set([
  'comment.reply_created',
  'product.liked', 'post.liked',
  'product.comment_created', 'post_comment',
  'product.review_created', 'store.review_created',
  'store.followed',
])

/** Mirrors the server's groups, so a row's colour matches the tab that lists it. */
export function categoryOf(type: string): NotificationTab {
  if (STORE_TYPES.has(type)) return 'stores'
  if (ACTIVITY_TYPES.has(type)) return 'activity'
  return 'account'
}

export function iconOf(type: string): IconName {
  if (type === 'store.new_product') return 'package'
  if (type === 'store.new_post') return 'megaphone'
  if (type.endsWith('.liked')) return 'heart'
  if (type === 'comment.reply_created' || type.includes('comment')) return 'chat'
  if (type.includes('review')) return 'star'
  if (type === 'store.followed') return 'users'
  if (type.startsWith('billing.')) return 'tag'
  if (type === 'store.suspended' || type === 'store.closed' || type === 'store.deleted') return 'circle-alert'
  if (type === 'store.approved' || type === 'store.live' || type === 'store.reactivated' || type === 'vendor.approved') return 'check-circle'
  if (type.startsWith('store.') || type.startsWith('vendor.') || type.startsWith('admin.')) return 'store-front'
  return 'bell'
}

/** The emblem finish for a row: one colour per kind of news, the same on every theme. */
export function finishOf(type: string): EmblemFinish {
  if (STORE_TYPES.has(type)) return 'sapphire'
  if (type.endsWith('.liked')) return 'ruby'
  if (type.includes('review')) return 'gold'
  if (type === 'store.followed') return 'sapphire'
  if (type === 'comment.reply_created' || type.includes('comment')) return 'teal'
  if (type === 'store.suspended' || type === 'store.closed' || type === 'store.deleted') return 'amber'
  if (type.startsWith('billing.')) return 'emerald'
  if (type === 'store.approved' || type === 'store.live' || type === 'store.reactivated' || type === 'vendor.approved') return 'emerald'
  return 'onyx'
}

export function pick(record: Record<string, string>): string {
  const lang = document.documentElement.lang.startsWith('fr') ? 'fr' : 'en'
  return record[lang] ?? record.en ?? Object.values(record)[0] ?? ''
}

export function dayBucket(iso: string): string {
  const diff = (Date.now() - new Date(iso).getTime()) / 86_400_000
  if (diff < 1) return 'Today'
  if (diff < 7) return 'This week'
  return 'Earlier'
}

export const LONG_PRESS_MS = 500
const MOVE_TOLERANCE = 10

export interface PressPoint { x: number; y: number }

/**
 * Press and hold (touch, pen or mouse) calls onHold with where the finger is.
 * Moving more than a few pixels, as in a scroll, cancels it. After a hold the
 * click that follows is swallowed, so holding never also opens the row.
 */
export function useLongPress(onHold: (point: PressPoint) => void) {
  const timer = useRef<number | null>(null)
  const start = useRef<PressPoint | null>(null)
  const held = useRef(false)

  const cancel = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = null
    start.current = null
  }, [])

  useEffect(() => cancel, [cancel])

  return {
    onPointerDown(event: ReactPointerEvent) {
      if (event.pointerType === 'mouse' && event.button !== 0) return
      held.current = false
      const point = { x: event.clientX, y: event.clientY }
      start.current = point
      timer.current = window.setTimeout(() => {
        timer.current = null
        held.current = true
        navigator.vibrate?.(12)
        onHold(point)
      }, LONG_PRESS_MS)
    },
    onPointerMove(event: ReactPointerEvent) {
      const origin = start.current
      if (origin && Math.hypot(event.clientX - origin.x, event.clientY - origin.y) > MOVE_TOLERANCE) cancel()
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    /** True once, right after a hold: the caller skips its click. */
    consumeHold(): boolean {
      const was = held.current
      held.current = false
      return was
    },
  }
}
