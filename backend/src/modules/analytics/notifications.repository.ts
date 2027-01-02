import type { Pool } from 'pg'
import { KNOWN_NOTIFICATION_TYPES, typesForFilter, type NotificationFilter } from '../../platform/notification-types.ts'
import { parseNotificationPreferences, type NotificationPreferences } from '../../platform/notifications.ts'

/**
 * Data access for notifications and notification preferences (T9, DEC-0075).
 *
 * Owns reads/writes against `notifications` (rows are created by the shared
 * writers in platform/notifications.ts; this module owns the read state, the
 * list, deleting and the preferences) and `user_profiles.notification_preferences`
 * (migration 0014).
 *
 * Documented cross-module READ-ONLY queries: `user_profiles` (preference
 * storage), and `products` / `stores` to tell whether a notification's link
 * still opens something (DEC-0074: a deleted product keeps its notice but
 * loses the link).
 */

export interface NotificationRow {
  id: string
  type: string
  title: Record<string, unknown>
  body: Record<string, unknown>
  link: string | null
  /** The link pointed at a product or store that is no longer public. */
  link_gone: boolean
  read_at: Date | null
  created_at: Date
}

export type { NotificationPreferences }

/** `unread`, or one of the Notifications page tabs. */
export type NotificationListFilter = 'all' | 'unread' | NotificationFilter

export type NotificationSelection = { ids: string[] } | { all: true }

const MAX_TYPE_LENGTH = 100
const MAX_TYPES = 100

export interface NotificationsRepository {
  listNotifications(
    userId: string,
    page: number,
    limit: number,
    filter?: NotificationListFilter,
  ): Promise<{ items: NotificationRow[]; total: number; unreadCount: number }>
  markRead(userId: string, notificationId: string): Promise<'updated' | 'missing'>
  markAllRead(userId: string): Promise<number>
  /** Marks the chosen notifications read (or unread); returns how many changed. */
  setRead(userId: string, ids: string[], read: boolean): Promise<number>
  /** Deletes the person's chosen notifications, or all of them. */
  deleteNotifications(userId: string, selection: NotificationSelection): Promise<number>
  getPreferences(userId: string): Promise<NotificationPreferences>
  /** Validates and persists preferences; returns null on invalid input. */
  putPreferences(userId: string, preferences: unknown): Promise<NotificationPreferences | null>
  /**
   * Returns true when a notification of `type` should show in the app under
   * the user's preferences.
   */
  shouldDeliver(userId: string, type: string): Promise<boolean>
}

function mapNotificationRow(row: Record<string, unknown>): NotificationRow {
  const gone = row.link_gone === true
  return {
    id: row.id as string,
    type: row.type as string,
    title: (row.title as Record<string, unknown>) ?? {},
    body: (row.body as Record<string, unknown>) ?? {},
    link: gone ? null : (row.link as string | null) ?? null,
    link_gone: gone,
    read_at: (row.read_at as Date | null) ?? null,
    created_at: row.created_at as Date,
  }
}

/** Filter clause for the list; `$1` is the user and `push` adds parameters. */
function filterSql(filter: NotificationListFilter, push: (value: unknown) => string): string {
  switch (filter) {
    case 'unread':
      return 'AND n.read_at IS NULL'
    case 'stores':
    case 'activity':
      return `AND n.type = ANY(${push(typesForFilter(filter))}::text[])`
    case 'account':
      // Account notices, and any type the catalogue does not know yet.
      return `AND (n.type = ANY(${push(typesForFilter('account'))}::text[]) OR NOT (n.type = ANY(${push([...KNOWN_NOTIFICATION_TYPES])}::text[])))`
    default:
      return ''
  }
}

/**
 * True when the link is to a product or store page that no longer shows:
 * deleted, not published, or (for a store) not active.
 */
const LINK_GONE_SQL = `(
  CASE
    WHEN n.link LIKE '/product/%' THEN NOT EXISTS (
      SELECT 1 FROM products p
      WHERE (p.slug = substring(n.link FROM '^/product/([^/?#]+)') OR p.id::text = substring(n.link FROM '^/product/([^/?#]+)'))
        AND p.deleted_at IS NULL AND p.status = 'published')
    WHEN n.link LIKE '/store/%' THEN NOT EXISTS (
      SELECT 1 FROM stores s
      WHERE s.slug = substring(n.link FROM '^/store/([^/?#]+)')
        AND s.deleted_at IS NULL AND s.status = 'active')
    ELSE false
  END
) AS link_gone`

export function createNotificationsRepository(pool: Pick<Pool, 'query'>): NotificationsRepository {
  async function getPreferences(userId: string): Promise<NotificationPreferences> {
    const result = await pool.query<{ notification_preferences: unknown }>(
      `SELECT notification_preferences FROM user_profiles WHERE user_id = $1`,
      [userId],
    )
    return parseNotificationPreferences(result.rows[0]?.notification_preferences)
  }

  return {
    async listNotifications(userId, page, limit, filter = 'all') {
      const params: unknown[] = [userId]
      const push = (value: unknown) => { params.push(value); return `$${params.length}` }
      const where = `WHERE n.user_id = $1 AND n.in_app ${filterSql(filter, push)}`
      const limitAt = push(limit)
      const offsetAt = push((page - 1) * limit)
      const [pageResult, unreadResult] = await Promise.all([
        pool.query<Record<string, unknown>>(
          `SELECT n.id, n.type, n.title, n.body, n.link, n.read_at, n.created_at, ${LINK_GONE_SQL},
                  count(*) OVER ()::text AS total_count
           FROM notifications n
           ${where}
           ORDER BY n.created_at DESC, n.id DESC
           LIMIT ${limitAt} OFFSET ${offsetAt}`,
          params,
        ),
        pool.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM notifications
           WHERE user_id = $1 AND in_app AND read_at IS NULL`,
          [userId],
        ),
      ])
      let total = Number(pageResult.rows[0]?.total_count ?? 0)
      if (pageResult.rows.length === 0 && page > 1) {
        // Past the last page (e.g. after deleting): still report the total.
        const counted = await pool.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM notifications n ${where}`,
          params.slice(0, params.length - 2),
        )
        total = Number(counted.rows[0]?.count ?? 0)
      }
      return {
        items: pageResult.rows.map(mapNotificationRow),
        total,
        unreadCount: Number(unreadResult.rows[0]?.count ?? 0),
      }
    },

    async markRead(userId, notificationId) {
      const result = await pool.query(
        `UPDATE notifications SET read_at = now()
         WHERE id = $1 AND user_id = $2 AND read_at IS NULL`,
        [notificationId, userId],
      )
      if ((result.rowCount ?? 0) > 0) return 'updated'
      // Already read answers 200 like a first read; missing or foreign ids
      // answer 404 (controller).
      const exists = await pool.query<{ exists: boolean }>(
        `SELECT EXISTS (SELECT 1 FROM notifications WHERE id = $1 AND user_id = $2) AS exists`,
        [notificationId, userId],
      )
      return exists.rows[0]?.exists === true ? 'updated' : 'missing'
    },

    async markAllRead(userId) {
      const result = await pool.query(
        `UPDATE notifications SET read_at = now()
         WHERE user_id = $1 AND in_app AND read_at IS NULL`,
        [userId],
      )
      return result.rowCount ?? 0
    },

    async setRead(userId, ids, read) {
      const result = await pool.query(
        read
          ? `UPDATE notifications SET read_at = now() WHERE user_id = $1 AND id = ANY($2::uuid[]) AND read_at IS NULL`
          : `UPDATE notifications SET read_at = NULL WHERE user_id = $1 AND id = ANY($2::uuid[]) AND read_at IS NOT NULL`,
        [userId, ids],
      )
      return result.rowCount ?? 0
    },

    async deleteNotifications(userId, selection) {
      // Hard delete: notifications are the person's own messages, with no
      // history kept elsewhere. Emails not sent yet are dropped with them.
      const result = 'all' in selection
        ? await pool.query(`DELETE FROM notifications WHERE user_id = $1 AND in_app`, [userId])
        : await pool.query(`DELETE FROM notifications WHERE user_id = $1 AND id = ANY($2::uuid[])`, [userId, selection.ids])
      return result.rowCount ?? 0
    },

    getPreferences,

    async putPreferences(userId, preferences) {
      if (typeof preferences !== 'object' || preferences === null || Array.isArray(preferences)) {
        return null
      }
      const record = preferences as Record<string, unknown>
      const allowedKeys = new Set(['in_app', 'email', 'disabled_types', 'email_disabled_types'])
      for (const key of Object.keys(record)) {
        if (!allowedKeys.has(key)) return null
      }
      for (const key of ['in_app', 'email']) {
        if (key in record && typeof record[key] !== 'boolean') return null
      }
      for (const key of ['disabled_types', 'email_disabled_types']) {
        if (!(key in record)) continue
        const list = record[key]
        if (!Array.isArray(list) || list.length > MAX_TYPES) return null
        for (const entry of list) {
          if (typeof entry !== 'string' || entry.length === 0 || entry.length > MAX_TYPE_LENGTH) return null
        }
      }
      // A partial update keeps the saved values of the keys not sent.
      const current = await getPreferences(userId)
      const normalized = parseNotificationPreferences({ ...current, ...record })
      await pool.query(
        `INSERT INTO user_profiles (user_id, notification_preferences)
         VALUES ($1, $2::jsonb)
         ON CONFLICT (user_id)
         DO UPDATE SET notification_preferences = $2::jsonb`,
        [userId, JSON.stringify(normalized)],
      )
      return normalized
    },

    async shouldDeliver(userId, type) {
      const prefs = await getPreferences(userId)
      if (!prefs.in_app) return false
      return !prefs.disabled_types.includes(type)
    },
  }
}
