import { createHash } from 'node:crypto'
import type { Pool } from 'pg'
import { EMAIL_DEFAULT_OFF_TYPES } from './notification-types.ts'

/**
 * Shared notification writers (FR-NOT-001/002/004, FR-SOC-011, DEC-0075).
 *
 * Modules cannot import each other, so producers that need the same delivery
 * contract (preference check + daily dedupe key) call these helpers. Read
 * state and preferences stay owned by `modules/analytics`.
 *
 * Each notification reaches a person in the app, by email, or both, as their
 * preferences say (`user_profiles.notification_preferences`, a jsonb object):
 * - `in_app: false` pauses every in-app notification; `disabled_types` mutes
 *   single types in the app;
 * - `email: false` pauses every notification email; `email_disabled_types`
 *   mutes single types by email. Until someone saves that list, the types in
 *   EMAIL_DEFAULT_OFF_TYPES stay off by email.
 * A row is stored when at least one channel is on: `in_app` says whether it
 * shows on the Notifications page, and `email_state` starts `pending` when an
 * email is due (the notification email job sends it) or `skipped` otherwise.
 */

export interface LocalizedText {
  en: string
  fr: string
}

export interface NotificationInput {
  userId: string
  type: string
  title: LocalizedText
  body?: LocalizedText | undefined
  link?: string | null | undefined
  /** Identifies the event; combined with type, recipient and UTC day. */
  dedupeSeed: string
  /** Replaces the UTC day in the dedupe key, for notices sent once ever. */
  dedupeDay?: string | undefined
}

export interface FollowerNotificationInput {
  storeId: string
  type: string
  title: LocalizedText
  body?: LocalizedText | undefined
  link?: string | null | undefined
  dedupeSeed: string
  /** Never notify this user (typically the acting vendor owner). */
  excludeUserId?: string | undefined
}

export interface NotificationPreferences {
  in_app: boolean
  email: boolean
  disabled_types: string[]
  email_disabled_types: string[]
}

const MAX_TYPES = 100

function typeList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((type): type is string => typeof type === 'string').slice(0, MAX_TYPES) : []
}

/** Reads stored preferences; missing keys take their defaults. */
export function parseNotificationPreferences(raw: unknown): NotificationPreferences {
  const record = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? raw as Record<string, unknown> : {}
  return {
    in_app: record.in_app !== false,
    email: record.email !== false,
    disabled_types: typeList(record.disabled_types),
    email_disabled_types: 'email_disabled_types' in record ? typeList(record.email_disabled_types) : [...EMAIL_DEFAULT_OFF_TYPES],
  }
}

/** Where a notification of `type` goes under these preferences. */
export function notificationChannels(preferences: NotificationPreferences, type: string): { inApp: boolean; email: boolean } {
  return {
    inApp: preferences.in_app && !preferences.disabled_types.includes(type),
    email: preferences.email && !preferences.email_disabled_types.includes(type),
  }
}

function utcDay(): string {
  return new Date().toISOString().slice(0, 10)
}

export function notificationDedupeKey(type: string, seed: string, userId: string, day = utcDay()): string {
  return createHash('sha256').update(`${type}:${seed}:${userId}:${day}`).digest('hex')
}

/** Inserts one notification unless every channel is off or it was already sent today. */
export async function insertNotification(pool: Pick<Pool, 'query'>, input: NotificationInput): Promise<void> {
  const prefs = await pool.query<{ notification_preferences: unknown }>(
    `SELECT notification_preferences FROM user_profiles WHERE user_id = $1`,
    [input.userId],
  )
  const channels = notificationChannels(parseNotificationPreferences(prefs.rows[0]?.notification_preferences), input.type)
  if (!channels.inApp && !channels.email) return
  await pool.query(
    `INSERT INTO notifications (user_id, type, title, body, link, dedupe_key, in_app, email_state)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`,
    [
      input.userId,
      input.type,
      JSON.stringify(input.title),
      JSON.stringify(input.body ?? {}),
      input.link ?? null,
      notificationDedupeKey(input.type, input.dedupeSeed, input.userId, input.dedupeDay),
      channels.inApp,
      channels.email ? 'pending' : 'skipped',
    ],
  )
}

/**
 * The same channel rules as notificationChannels, in SQL, for `up` (a
 * user_profiles row, possibly missing). `type` and `defaultOff` are SQL
 * expressions (placeholders) for the type and EMAIL_DEFAULT_OFF_TYPES.
 */
export function inAppAllowedSql(type: string): string {
  return `(COALESCE(up.notification_preferences->>'in_app', 'true') <> 'false'
    AND NOT COALESCE(jsonb_typeof(up.notification_preferences->'disabled_types') = 'array'
      AND (up.notification_preferences->'disabled_types') ? ${type}, false))`
}

export function emailAllowedSql(type: string, defaultOff: string): string {
  return `(COALESCE(up.notification_preferences->>'email', 'true') <> 'false'
    AND NOT (CASE WHEN up.notification_preferences ? 'email_disabled_types'
      THEN COALESCE(jsonb_typeof(up.notification_preferences->'email_disabled_types') = 'array'
        AND (up.notification_preferences->'email_disabled_types') ? ${type}, false)
      ELSE ${type} = ANY(${defaultOff}) END))`
}

/**
 * Fans a notification out to every active follower of a store in one
 * statement, honouring each follower's preferences in SQL. The dedupe key
 * uses the same formula as `notificationDedupeKey`.
 */
export async function notifyStoreFollowers(pool: Pick<Pool, 'query'>, input: FollowerNotificationInput): Promise<number> {
  const result = await pool.query(
    `WITH recipients AS (
       SELECT f.user_id, ${inAppAllowedSql('$2')} AS in_app, ${emailAllowedSql('$2', '$9::text[]')} AS email
       FROM follows f
       JOIN users u ON u.id = f.user_id AND u.deleted_at IS NULL AND u.status = 'active'
       LEFT JOIN user_profiles up ON up.user_id = f.user_id
       WHERE f.store_id = $1
         AND f.deleted_at IS NULL
         AND ($8::uuid IS NULL OR f.user_id <> $8::uuid)
     )
     INSERT INTO notifications (user_id, type, title, body, link, dedupe_key, in_app, email_state)
     SELECT r.user_id, $2, $3::jsonb, $4::jsonb, $5,
            encode(sha256(convert_to($2 || ':' || $6 || ':' || r.user_id::text || ':' || $7, 'UTF8')), 'hex'),
            r.in_app, CASE WHEN r.email THEN 'pending' ELSE 'skipped' END
     FROM recipients r
     WHERE r.in_app OR r.email
     ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING`,
    [
      input.storeId,
      input.type,
      JSON.stringify(input.title),
      JSON.stringify(input.body ?? {}),
      input.link ?? null,
      input.dedupeSeed,
      utcDay(),
      input.excludeUserId ?? null,
      EMAIL_DEFAULT_OFF_TYPES,
    ],
  )
  return result.rowCount ?? 0
}
