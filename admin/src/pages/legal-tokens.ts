import type { Tone } from '../components/ui.tsx'
import type { LegalShown } from '../lib/endpoints.ts'

/** The {{tokens}} a term or policy can use (DEC-0071); the web app fills them from the live plans. */
export const LEGAL_TOKENS: { token: string; meaning: string; block?: boolean }[] = [
  { token: 'trial_days', meaning: 'Length of the free trial, in days' },
  { token: 'trial_products', meaning: 'Products a vendor can list during the trial' },
  { token: 'extra_space_price', meaning: 'Price of one extra product space' },
  { token: 'extra_space_days', meaning: 'Days an extra product space lasts' },
  { token: 'boost_price_3_days', meaning: 'Price of a 3-day boost' },
  { token: 'boost_price_7_days', meaning: 'Price of a 7-day boost' },
  { token: 'plans_table', meaning: 'Table of the plans, prices and limits (on a line of its own)', block: true },
  { token: 'plan_highlights', meaning: 'Short list of the plan terms (on a line of its own)', block: true },
]

export const AUDIENCE_LABELS = { everyone: 'Everyone', vendors: 'Vendors', shoppers: 'Shoppers' } as const

export const SHOWN_LABELS = {
  approved: 'Approved, on the web app',
  draft: 'Shown as a draft',
  not_shown: 'Not on the web app yet',
  hidden: 'Hidden',
} as const

export const SHOWN_TONES: Record<LegalShown, Tone> = { approved: 'success', draft: 'warning', not_shown: 'neutral', hidden: 'neutral' }

/** "Privacy Policy!" → "privacy-policy". */
export function slugify(text: string): string {
  return text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '')
}
