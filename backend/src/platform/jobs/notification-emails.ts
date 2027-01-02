import type { Pool } from 'pg'
import type { AppConfig } from '../config/config.ts'
import { emailTone, renderEmail } from '../messaging/email-layout.ts'
import type { EmailSender } from '../messaging/email.ts'
import { notificationEmailContent, type Locale } from '../messaging/notification-email.ts'
import { notificationChannels, parseNotificationPreferences } from '../notifications.ts'

/**
 * Sends notification emails (DEC-0075). Producers store each notification
 * with `email_state = 'pending'` when the person wants it by email; this job
 * sends them, oldest first, through EMAIL_DELIVERY.
 *
 * - Nothing happens unless NOTIFICATION_EMAILS is on and email delivery works.
 * - Only fresh notifications are mailed: ones still pending after
 *   FRESH_MINUTES are skipped, so turning emails on never mails a backlog.
 * - Only to active accounts with a verified email, and only if the person
 *   still wants this type by email when the job runs.
 * - At most DAILY_CAP notification emails per person per day; the rest stay
 *   in the app only.
 * - Each row is claimed before sending (SKIP LOCKED), so two runs never send
 *   the same email; a failed send is marked `failed` and not retried.
 */

export const FRESH_MINUTES = 30
export const DAILY_CAP = 20
const BATCH = 50

export interface NotificationEmailResult {
  sent: number
  skipped: number
  failed: number
}

type EmailJobConfig = Pick<AppConfig, 'notificationEmails' | 'defaultTimeZone'> &
  Partial<Pick<AppConfig, 'webAppUrl' | 'adminAppUrl' | 'emailAssetBaseUrl'>>

interface ClaimedRow {
  id: string
  user_id: string
  type: string
  title: Record<string, unknown>
  body: Record<string, unknown>
  link: string | null
  email: string | null
  display_name: string
  locale: string
  email_verified: boolean
  active: boolean
  notification_preferences: unknown
  sent_today: string
}

export async function runNotificationEmails(
  pool: Pick<Pool, 'query'>,
  email: EmailSender,
  config: EmailJobConfig,
  options: { now?: Date; batch?: number } = {},
): Promise<NotificationEmailResult> {
  const result: NotificationEmailResult = { sent: 0, skipped: 0, failed: 0 }
  if (!config.notificationEmails || !email.available) return result
  const now = options.now ?? new Date()

  const stale = await pool.query(
    `UPDATE notifications SET email_state = 'skipped'
     WHERE email_state = 'pending' AND created_at < $1::timestamptz - make_interval(mins => $2)`,
    [now, FRESH_MINUTES],
  )
  result.skipped += stale.rowCount ?? 0

  // Claim a batch (marked sent now; failures are set back below).
  const claimed = await pool.query<ClaimedRow>(
    `WITH batch AS (
       SELECT id FROM notifications
       WHERE email_state = 'pending'
       ORDER BY created_at, id
       LIMIT $1
       FOR UPDATE SKIP LOCKED
     ), marked AS (
       UPDATE notifications n SET email_state = 'sent', emailed_at = $2
       FROM batch WHERE n.id = batch.id
       RETURNING n.id, n.user_id, n.type, n.title, n.body, n.link
     )
     SELECT m.id, m.user_id, m.type, m.title, m.body, m.link,
            u.email, u.display_name, u.locale, COALESCE(c.email_verified, false) AS email_verified,
            (u.status = 'active' AND u.deleted_at IS NULL) AS active,
            up.notification_preferences,
            (SELECT count(*) FROM notifications s
              WHERE s.user_id = m.user_id AND s.email_state = 'sent'
                AND s.emailed_at >= date_trunc('day', $2::timestamptz) AND s.id <> m.id)::text AS sent_today
     FROM marked m
     JOIN users u ON u.id = m.user_id
     LEFT JOIN auth_credentials c ON c.user_id = m.user_id
     LEFT JOIN user_profiles up ON up.user_id = m.user_id
     ORDER BY m.id`,
    [options.batch ?? BATCH, now],
  )

  const webAppUrl = config.webAppUrl ?? 'http://localhost:5173'
  const adminAppUrl = config.adminAppUrl ?? 'http://localhost:5174'
  const assetBaseUrl = config.emailAssetBaseUrl ?? webAppUrl
  const sentNow = new Map<string, number>()
  const skip = async (id: string) => {
    await pool.query(`UPDATE notifications SET email_state = 'skipped', emailed_at = NULL WHERE id = $1`, [id])
    result.skipped += 1
  }

  for (const row of claimed.rows) {
    const wanted = notificationChannels(parseNotificationPreferences(row.notification_preferences), row.type).email
    const already = Number(row.sent_today) + (sentNow.get(row.user_id) ?? 0)
    if (!row.active || !row.email_verified || row.email === null || !wanted || already >= DAILY_CAP) {
      await skip(row.id)
      continue
    }
    const locale: Locale = row.locale === 'fr' ? 'fr' : 'en'
    const content = notificationEmailContent({ type: row.type, title: row.title, body: row.body, link: row.link, locale, webAppUrl, adminAppUrl })
    const rendered = renderEmail(content, { tone: emailTone(config.defaultTimeZone, now), assetBaseUrl, appUrl: webAppUrl })
    try {
      await email.send({
        to: row.email,
        toName: row.display_name,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        tags: ['notification', row.type],
      })
      sentNow.set(row.user_id, (sentNow.get(row.user_id) ?? 0) + 1)
      result.sent += 1
    } catch (error) {
      await pool.query(`UPDATE notifications SET email_state = 'failed', emailed_at = NULL WHERE id = $1`, [row.id])
      result.failed += 1
      console.error(JSON.stringify({
        event: 'notification_email_failed',
        type: row.type,
        errorType: error instanceof Error ? error.name : 'UnknownError',
      }))
    }
  }
  return result
}

export interface NotificationEmailJobHandle {
  stop(): void
}

/** Runs the sender every minute in the local server (Vercel uses the cron route). */
export function startNotificationEmailJob(
  pool: Pick<Pool, 'query'>,
  email: EmailSender,
  config: EmailJobConfig,
  options: { intervalMs?: number } = {},
): NotificationEmailJobHandle {
  let running = false
  const timer = setInterval(() => {
    if (running || !config.notificationEmails) return
    running = true
    runNotificationEmails(pool, email, config)
      .then((result) => {
        if (result.sent + result.failed > 0) console.log(JSON.stringify({ event: 'notification_emails', ...result }))
      })
      .catch((error: unknown) => {
        console.error(JSON.stringify({
          event: 'notification_email_job_failed',
          errorType: error instanceof Error ? error.name : 'UnknownError',
        }))
      })
      .finally(() => { running = false })
  }, options.intervalMs ?? 60_000)
  timer.unref()
  return { stop: () => clearInterval(timer) }
}
