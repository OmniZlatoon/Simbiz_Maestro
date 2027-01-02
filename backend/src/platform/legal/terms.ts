import type { Pool } from 'pg'

/**
 * The store plan terms version a vendor accepts at checkout (DEC-0067,
 * DEC-0071). The terms live in `legal_documents` (slug `store-plans`) and are
 * edited in the admin portal: the approved version when there is one, else the
 * draft, which the web app labels "Draft".
 *
 * The label is `v<number>`, or `v<number>-draft` while no version is approved.
 * Before migration 0033 is applied the first version's date is used, as
 * before.
 */

export const STORE_PLAN_TERMS_SLUG = 'store-plans'
const LEGACY_VERSION = '2027-01-02'

export interface TermsVersion {
  version: string
  approved: boolean
}

export async function storePlanTermsVersion(pool: Pick<Pool, 'query'>): Promise<TermsVersion> {
  try {
    const result = await pool.query<{ number: number; status: string }>(
      `SELECT v.number, v.status
       FROM legal_document_versions v
       JOIN legal_documents d ON d.id = v.document_id
       WHERE d.slug = $1 AND v.status IN ('published', 'draft')
       ORDER BY (v.status = 'published') DESC
       LIMIT 1`,
      [STORE_PLAN_TERMS_SLUG],
    )
    const row = result.rows[0]
    if (row === undefined) return { version: LEGACY_VERSION, approved: false }
    return row.status === 'published'
      ? { version: `v${row.number}`, approved: true }
      : { version: `v${row.number}-draft`, approved: false }
  } catch (error) {
    // 42P01: the table does not exist yet (migration 0033 not applied).
    if (typeof error === 'object' && error !== null && (error as { code?: string }).code === '42P01') {
      return { version: LEGACY_VERSION, approved: false }
    }
    throw error
  }
}
