import type { Pool, PoolClient } from 'pg'

/**
 * Terms and policies (DEC-0071). A document has versions: at most one draft
 * and one published at a time. Publishing (approving) a draft retires the
 * version it replaces. Published and retired versions never change, because
 * vendors accepted them at checkout. Every change is written to `audit_log`
 * (target_type 'legal_document').
 */

export type LegalAudience = 'everyone' | 'vendors' | 'shoppers'
export type VersionStatus = 'draft' | 'published' | 'retired'

export interface LegalSection {
  heading: string
  body: string
}

export interface VersionContent {
  title: string
  summary: string | null
  sections: LegalSection[]
  changeNote: string | null
}

export interface VersionRow {
  id: string
  number: number
  status: VersionStatus
  title: string
  summary: string | null
  sections: LegalSection[]
  change_note: string | null
  created_by_name: string | null
  updated_by_name: string | null
  published_by_name: string | null
  created_at: Date
  updated_at: Date
  published_at: Date | null
  retired_at: Date | null
}

export interface DocumentRow {
  id: string
  slug: string
  audience: LegalAudience
  is_system: boolean
  archived_at: Date | null
  created_at: Date
  updated_at: Date
  /** Title of the draft, else of the published version. */
  title: string
  published_number: number | null
  published_at: Date | null
  published_by_name: string | null
  draft_number: number | null
  draft_updated_at: Date | null
  draft_updated_by_name: string | null
  ever_published: boolean
}

/** What the web app shows: the approved version, or the draft of a system document. */
export interface PublicDocumentRow {
  slug: string
  audience: LegalAudience
  number: number
  status: 'published' | 'draft'
  title: string
  summary: string | null
  sections: LegalSection[]
  published_at: Date | null
  updated_at: Date
}

export type PublishResult = 'published' | 'no_draft' | 'draft_changed'

export interface LegalRepository {
  listDocuments(): Promise<DocumentRow[]>
  getDocument(id: string): Promise<DocumentRow | null>
  slugTaken(slug: string, exceptId?: string): Promise<boolean>
  listVersions(documentId: string): Promise<VersionRow[]>
  getVersion(documentId: string, number: number): Promise<VersionRow | null>
  createDocument(input: { actorId: string; slug: string; audience: LegalAudience; content: VersionContent }): Promise<string>
  updateDocument(input: { actorId: string; id: string; slug?: string; audience?: LegalAudience; changes: Record<string, unknown> }): Promise<void>
  /** Saves the draft, starting one (the next number) when there is none. Returns its number. */
  saveDraft(input: { actorId: string; id: string; content: VersionContent }): Promise<number>
  /** False when there is no draft. */
  discardDraft(input: { actorId: string; id: string }): Promise<boolean>
  /** Approves the draft last saved at `draftUpdatedAt`. */
  publishDraft(input: { actorId: string; id: string; draftUpdatedAt: Date }): Promise<PublishResult>
  setArchived(input: { actorId: string; id: string; archived: boolean }): Promise<void>
  /** Deletes a document that was never published; false when it was. */
  deleteDocument(input: { actorId: string; id: string }): Promise<boolean>
  listPublic(): Promise<PublicDocumentRow[]>
  getPublic(slug: string): Promise<PublicDocumentRow | null>
}

const DOCUMENT_SELECT = `
  SELECT d.id, d.slug, d.audience, d.is_system, d.archived_at, d.created_at, d.updated_at,
         COALESCE(dv.title, pv.title, '') AS title,
         pv.number AS published_number, pv.published_at, pu.display_name AS published_by_name,
         dv.number AS draft_number, dv.updated_at AS draft_updated_at, du.display_name AS draft_updated_by_name,
         EXISTS (SELECT 1 FROM legal_document_versions x WHERE x.document_id = d.id AND x.status <> 'draft') AS ever_published
  FROM legal_documents d
  LEFT JOIN legal_document_versions pv ON pv.document_id = d.id AND pv.status = 'published'
  LEFT JOIN legal_document_versions dv ON dv.document_id = d.id AND dv.status = 'draft'
  LEFT JOIN users pu ON pu.id = pv.published_by
  LEFT JOIN users du ON du.id = dv.updated_by`

const VERSION_SELECT = `
  SELECT v.id, v.number, v.status, v.title, v.summary, v.sections, v.change_note,
         v.created_at, v.updated_at, v.published_at, v.retired_at,
         cu.display_name AS created_by_name, uu.display_name AS updated_by_name, pu.display_name AS published_by_name
  FROM legal_document_versions v
  LEFT JOIN users cu ON cu.id = v.created_by
  LEFT JOIN users uu ON uu.id = v.updated_by
  LEFT JOIN users pu ON pu.id = v.published_by`

/** The approved version; for a system document with none yet, the draft. */
const PUBLIC_SELECT = `
  SELECT DISTINCT ON (d.id) d.slug, d.audience, v.number, v.status, v.title, v.summary, v.sections, v.published_at, v.updated_at
  FROM legal_documents d
  JOIN legal_document_versions v ON v.document_id = d.id
  WHERE d.archived_at IS NULL
    AND (v.status = 'published' OR (v.status = 'draft' AND d.is_system))`

export function createLegalRepository(pool: Pick<Pool, 'query' | 'connect'>): LegalRepository {
  async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const result = await fn(client)
      await client.query('COMMIT')
      return result
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    } finally {
      client.release()
    }
  }

  async function audit(client: Pick<Pool, 'query'>, actorId: string, action: string, id: string, metadata: Record<string, unknown>) {
    await client.query(
      `INSERT INTO audit_log (actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'legal_document', $3, $4::jsonb)`,
      [actorId, action, id, JSON.stringify(metadata)],
    )
  }

  /** Locks the document row so version changes to one document run one at a time. */
  async function lockDocument(client: PoolClient, id: string) {
    const result = await client.query<{ slug: string }>('SELECT slug FROM legal_documents WHERE id = $1 FOR UPDATE', [id])
    return result.rows[0]?.slug ?? null
  }

  return {
    async listDocuments() {
      const result = await pool.query<DocumentRow>(`${DOCUMENT_SELECT}
        ORDER BY d.archived_at IS NOT NULL, d.is_system DESC, lower(COALESCE(dv.title, pv.title, ''))`)
      return result.rows
    },

    async getDocument(id) {
      const result = await pool.query<DocumentRow>(`${DOCUMENT_SELECT} WHERE d.id = $1`, [id])
      return result.rows[0] ?? null
    },

    async slugTaken(slug, exceptId) {
      const result = await pool.query('SELECT 1 FROM legal_documents WHERE slug = $1 AND ($2::uuid IS NULL OR id <> $2)', [slug, exceptId ?? null])
      return (result.rowCount ?? 0) > 0
    },

    async listVersions(documentId) {
      const result = await pool.query<VersionRow>(`${VERSION_SELECT} WHERE v.document_id = $1 ORDER BY v.number DESC`, [documentId])
      return result.rows
    },

    async getVersion(documentId, number) {
      const result = await pool.query<VersionRow>(`${VERSION_SELECT} WHERE v.document_id = $1 AND v.number = $2`, [documentId, number])
      return result.rows[0] ?? null
    },

    async createDocument({ actorId, slug, audience, content }) {
      return withTransaction(async (client) => {
        const created = await client.query<{ id: string }>(
          `INSERT INTO legal_documents (slug, audience, created_by, updated_by) VALUES ($1, $2, $3, $3) RETURNING id`,
          [slug, audience, actorId],
        )
        const id = created.rows[0]!.id
        await client.query(
          `INSERT INTO legal_document_versions (document_id, number, status, title, summary, sections, change_note, created_by, updated_by)
           VALUES ($1, 1, 'draft', $2, $3, $4::jsonb, $5, $6, $6)`,
          [id, content.title, content.summary, JSON.stringify(content.sections), content.changeNote, actorId],
        )
        await audit(client, actorId, 'legal.document_created', id, { slug, audience, title: content.title })
        return id
      })
    },

    async updateDocument({ actorId, id, slug, audience, changes }) {
      await withTransaction(async (client) => {
        await client.query(
          `UPDATE legal_documents SET slug = COALESCE($2, slug), audience = COALESCE($3, audience), updated_by = $4, updated_at = now() WHERE id = $1`,
          [id, slug ?? null, audience ?? null, actorId],
        )
        await audit(client, actorId, 'legal.document_changed', id, changes)
      })
    },

    async saveDraft({ actorId, id, content }) {
      return withTransaction(async (client) => {
        const slug = await lockDocument(client, id)
        const updated = await client.query<{ number: number }>(
          `UPDATE legal_document_versions
           SET title = $2, summary = $3, sections = $4::jsonb, change_note = $5, updated_by = $6, updated_at = now()
           WHERE document_id = $1 AND status = 'draft'
           RETURNING number`,
          [id, content.title, content.summary, JSON.stringify(content.sections), content.changeNote, actorId],
        )
        let number = updated.rows[0]?.number
        let started = false
        if (number === undefined) {
          const inserted = await client.query<{ number: number }>(
            `INSERT INTO legal_document_versions (document_id, number, status, title, summary, sections, change_note, created_by, updated_by)
             SELECT $1, COALESCE(MAX(number), 0) + 1, 'draft', $2, $3, $4::jsonb, $5, $6, $6
             FROM legal_document_versions WHERE document_id = $1
             RETURNING number`,
            [id, content.title, content.summary, JSON.stringify(content.sections), content.changeNote, actorId],
          )
          number = inserted.rows[0]!.number
          started = true
        }
        await client.query('UPDATE legal_documents SET updated_by = $2, updated_at = now() WHERE id = $1', [id, actorId])
        await audit(client, actorId, 'legal.draft_saved', id, {
          slug,
          version: number,
          title: content.title,
          started,
          sections: content.sections.length,
          ...(content.changeNote !== null ? { change_note: content.changeNote } : {}),
        })
        return number
      })
    },

    async discardDraft({ actorId, id }) {
      return withTransaction(async (client) => {
        const slug = await lockDocument(client, id)
        const deleted = await client.query<{ number: number; title: string }>(
          `DELETE FROM legal_document_versions WHERE document_id = $1 AND status = 'draft' RETURNING number, title`,
          [id],
        )
        const row = deleted.rows[0]
        if (row === undefined) return false
        await audit(client, actorId, 'legal.draft_discarded', id, { slug, version: row.number, title: row.title })
        return true
      })
    },

    async publishDraft({ actorId, id, draftUpdatedAt }) {
      return withTransaction(async (client) => {
        const slug = await lockDocument(client, id)
        const draft = await client.query<{ id: string; number: number; title: string; updated_at: Date; change_note: string | null }>(
          `SELECT id, number, title, updated_at, change_note FROM legal_document_versions WHERE document_id = $1 AND status = 'draft' FOR UPDATE`,
          [id],
        )
        const row = draft.rows[0]
        if (row === undefined) return 'no_draft'
        // Approve only the text the approver read (updated_at as sent, to the millisecond).
        if (row.updated_at.getTime() !== draftUpdatedAt.getTime()) return 'draft_changed'
        const retired = await client.query<{ number: number }>(
          `UPDATE legal_document_versions SET status = 'retired', retired_at = now()
           WHERE document_id = $1 AND status = 'published' RETURNING number`,
          [id],
        )
        await client.query(
          `UPDATE legal_document_versions SET status = 'published', published_at = now(), published_by = $2 WHERE id = $1`,
          [row.id, actorId],
        )
        await client.query('UPDATE legal_documents SET updated_by = $2, updated_at = now() WHERE id = $1', [id, actorId])
        await audit(client, actorId, 'legal.published', id, {
          slug,
          version: row.number,
          title: row.title,
          replaces: retired.rows[0]?.number ?? null,
          ...(row.change_note !== null ? { change_note: row.change_note } : {}),
        })
        return 'published'
      })
    },

    async setArchived({ actorId, id, archived }) {
      await withTransaction(async (client) => {
        const slug = await lockDocument(client, id)
        await client.query(
          `UPDATE legal_documents SET archived_at = ${archived ? 'now()' : 'NULL'}, updated_by = $2, updated_at = now() WHERE id = $1`,
          [id, actorId],
        )
        await audit(client, actorId, archived ? 'legal.document_hidden' : 'legal.document_restored', id, { slug })
      })
    },

    async deleteDocument({ actorId, id }) {
      return withTransaction(async (client) => {
        const slug = await lockDocument(client, id)
        const published = await client.query(`SELECT 1 FROM legal_document_versions WHERE document_id = $1 AND status <> 'draft'`, [id])
        if ((published.rowCount ?? 0) > 0) return false
        const title = await client.query<{ title: string }>(`SELECT title FROM legal_document_versions WHERE document_id = $1 ORDER BY number DESC LIMIT 1`, [id])
        await client.query('DELETE FROM legal_documents WHERE id = $1', [id])
        await audit(client, actorId, 'legal.document_deleted', id, { slug, title: title.rows[0]?.title ?? null })
        return true
      })
    },

    async listPublic() {
      const result = await pool.query<PublicDocumentRow>(`SELECT * FROM (${PUBLIC_SELECT}
        ORDER BY d.id, (v.status = 'published') DESC) docs
        ORDER BY lower(title)`)
      return result.rows
    },

    async getPublic(slug) {
      const result = await pool.query<PublicDocumentRow>(`${PUBLIC_SELECT} AND d.slug = $1
        ORDER BY d.id, (v.status = 'published') DESC`, [slug])
      return result.rows[0] ?? null
    },
  }
}
