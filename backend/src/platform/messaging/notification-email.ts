import { groupOfType } from '../notification-types.ts'
import type { EmailContent } from './email-layout.ts'

/**
 * The email for one notification (DEC-0075), in the shared SiMBBiZ layout
 * (DEC-0057). Every notification type has its email, built from the same
 * title and text as the in-app notice, with a button for the group (Read the
 * reply, See the product, Open Plan & billing, ...) and a footnote saying why
 * it came and where to turn it off.
 */

export type Locale = 'en' | 'fr'

export interface NotificationEmailInput {
  type: string
  title: Record<string, unknown>
  body: Record<string, unknown>
  link: string | null
  locale: Locale
  /** Base addresses of the two apps. */
  webAppUrl: string
  adminAppUrl: string
}

const COPY = {
  en: {
    open: 'Open SiMBBiZ',
    why: (label: string) => `You got this email because email notifications for “${label}” are on.`,
    whyGeneral: 'You got this email because email notifications are on.',
    change: 'Change what we email you in Profile > Notifications.',
    fallbackPreheader: 'You have a new notification on SiMBBiZ.',
  },
  fr: {
    open: 'Ouvrir SiMBBiZ',
    why: (label: string) => `Vous recevez cet e-mail car les notifications par e-mail « ${label} » sont activées.`,
    whyGeneral: 'Vous recevez cet e-mail car les notifications par e-mail sont activées.',
    change: 'Choisissez ce que nous vous envoyons dans Profil > Notifications.',
    fallbackPreheader: 'Vous avez une nouvelle notification sur SiMBBiZ.',
  },
} as const

function text(record: Record<string, unknown>, locale: Locale): string {
  const value = record[locale] ?? record.en
  return typeof value === 'string' ? value.trim() : ''
}

/** An app path (`/product/x`) made absolute on `base`; anything else is dropped. */
function absolute(base: string, path: string | null): string | null {
  if (path === null || !path.startsWith('/') || path.startsWith('//')) return null
  try {
    return new URL(path, `${base.replace(/\/+$/, '')}/`).toString()
  } catch {
    return null
  }
}

export function notificationEmailContent(input: NotificationEmailInput): EmailContent & { url: string } {
  const copy = COPY[input.locale]
  const group = groupOfType(input.type)
  const heading = text(input.title, input.locale) || copy.open
  const body = text(input.body, input.locale)
  // Staff notices open the admin portal's store list; the rest open the web app.
  const url = group?.surface === 'admin'
    ? absolute(input.adminAppUrl, '/stores') ?? input.adminAppUrl
    : absolute(input.webAppUrl, input.link) ?? absolute(input.webAppUrl, '/notifications') ?? input.webAppUrl
  const label = group === undefined ? null : group.label[input.locale]
  return {
    subject: heading,
    preheader: body !== '' ? body.slice(0, 140) : copy.fallbackPreheader,
    heading,
    paragraphs: body !== '' ? [body] : [],
    button: { label: group?.action[input.locale] ?? copy.open, url },
    footnotes: [label === null ? copy.whyGeneral : copy.why(label), copy.change],
    url,
  }
}
