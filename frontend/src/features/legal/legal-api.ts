/**
 * Terms and policies (DEC-0071), written and approved by staff in the admin
 * portal. The web app shows the approved version; the store plan terms show
 * as a labelled draft until a version is approved.
 */

import { apiGet } from '../../app/api.ts'

export type LegalAudience = 'everyone' | 'vendors' | 'shoppers'

export interface LegalSection {
  heading: string
  body: string
}

export interface LegalSummary {
  slug: string
  title: string
  summary: string | null
  audience: LegalAudience
  status: 'approved' | 'draft'
  version: number
  published_at: string | null
  updated_at: string
}

export interface LegalDocument extends LegalSummary {
  sections: LegalSection[]
}

export function getLegalDocuments(): Promise<{ items: LegalSummary[] }> {
  return apiGet('/legal', { auth: false })
}

export function getLegalDocument(slug: string): Promise<LegalDocument> {
  return apiGet(`/legal/${encodeURIComponent(slug)}`, { auth: false })
}

export const legalKeys = {
  list: ['legal'] as const,
  document: (slug: string) => ['legal', slug] as const,
}

export const AUDIENCE_LABELS: Record<LegalAudience, string> = {
  everyone: 'For everyone',
  vendors: 'For vendors',
  shoppers: 'For shoppers',
}
