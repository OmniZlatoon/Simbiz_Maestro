import type { Request, Response } from 'express'
import { sendApiError } from '../../platform/http/errors.ts'
import type {
  DocumentRow,
  LegalAudience,
  LegalRepository,
  LegalSection,
  PublicDocumentRow,
  VersionContent,
  VersionRow,
} from './legal.repository.ts'

/**
 * Terms and policies (DEC-0071). Admin and Super Admin (`legal.manage`) write
 * documents in the admin portal, save drafts and approve them. The web app
 * shows the approved version; the store plan terms, which every checkout
 * links to, are shown as a labelled draft until a version is approved.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/
const AUDIENCES: readonly LegalAudience[] = ['everyone', 'vendors', 'shoppers']
export const LEGAL_LIMITS = {
  slug: 60,
  title: 120,
  summary: 600,
  changeNote: 300,
  sections: 40,
  heading: 120,
  body: 10_000,
  total: 100_000,
} as const

export interface LegalControllerDeps {
  repository: LegalRepository
}

function iso(value: Date | null): string | null {
  return value === null ? null : value.toISOString()
}

function documentView(row: DocumentRow) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    audience: row.audience,
    system: row.is_system,
    hidden: row.archived_at !== null,
    hidden_at: iso(row.archived_at),
    published: row.published_number === null ? null : {
      version: row.published_number,
      published_at: iso(row.published_at),
      published_by: row.published_by_name,
    },
    draft: row.draft_number === null ? null : {
      version: row.draft_number,
      updated_at: iso(row.draft_updated_at),
      updated_by: row.draft_updated_by_name,
    },
    /** What the web app shows now. */
    shown: row.archived_at !== null ? 'hidden'
      : row.published_number !== null ? 'approved'
        : row.is_system && row.draft_number !== null ? 'draft' : 'not_shown',
    /** Never published: it can be deleted. Once published it can only be hidden. */
    deletable: !row.is_system && !row.ever_published,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  }
}

function versionSummary(row: VersionRow) {
  return {
    version: row.number,
    status: row.status,
    title: row.title,
    change_note: row.change_note,
    created_by: row.created_by_name,
    updated_by: row.updated_by_name,
    published_by: row.published_by_name,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
    published_at: iso(row.published_at),
    retired_at: iso(row.retired_at),
  }
}

function versionView(row: VersionRow) {
  return { ...versionSummary(row), summary: row.summary, sections: row.sections }
}

function publicView(row: PublicDocumentRow, withSections: boolean) {
  return {
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    audience: row.audience,
    /** 'approved', or 'draft' while the store plan terms await approval. */
    status: row.status === 'published' ? 'approved' : 'draft',
    version: row.number,
    published_at: iso(row.published_at),
    updated_at: row.updated_at.toISOString(),
    ...(withSections ? { sections: row.sections } : {}),
  }
}

type Parsed<T> = { ok: true; value: T } | { ok: false; message: string }

function optionalText(value: unknown, max: number, name: string): Parsed<string | null> {
  if (value === undefined || value === null) return { ok: true, value: null }
  if (typeof value !== 'string') return { ok: false, message: `${name} must be text.` }
  const trimmed = value.trim()
  if (trimmed.length > max) return { ok: false, message: `${name} can be at most ${max} characters.` }
  return { ok: true, value: trimmed === '' ? null : trimmed }
}

/** Title, summary, sections and change note of a draft. */
function parseContent(body: Record<string, unknown>): Parsed<VersionContent> {
  const title = typeof body.title === 'string' ? body.title.trim() : ''
  if (title === '' || title.length > LEGAL_LIMITS.title) return { ok: false, message: `Give the document a title of at most ${LEGAL_LIMITS.title} characters.` }
  const summary = optionalText(body.summary, LEGAL_LIMITS.summary, 'The summary')
  if (!summary.ok) return summary
  const changeNote = optionalText(body.change_note, LEGAL_LIMITS.changeNote, 'The change note')
  if (!changeNote.ok) return changeNote
  if (!Array.isArray(body.sections) || body.sections.length === 0 || body.sections.length > LEGAL_LIMITS.sections) {
    return { ok: false, message: `Add between 1 and ${LEGAL_LIMITS.sections} sections.` }
  }
  const sections: LegalSection[] = []
  let total = 0
  for (const [index, raw] of body.sections.entries()) {
    const item = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
    const heading = typeof item.heading === 'string' ? item.heading.trim() : ''
    const text = typeof item.body === 'string' ? item.body.replace(/\r\n/g, '\n').trim() : null
    if (heading === '' || heading.length > LEGAL_LIMITS.heading) {
      return { ok: false, message: `Section ${index + 1} needs a heading of at most ${LEGAL_LIMITS.heading} characters.` }
    }
    if (text === null || text === '' || text.length > LEGAL_LIMITS.body) {
      return { ok: false, message: `Section ${index + 1} (“${heading}”) needs text of at most ${LEGAL_LIMITS.body.toLocaleString('en')} characters.` }
    }
    total += heading.length + text.length
    sections.push({ heading, body: text })
  }
  if (total > LEGAL_LIMITS.total) return { ok: false, message: `The document is too long: at most ${LEGAL_LIMITS.total.toLocaleString('en')} characters in all.` }
  return { ok: true, value: { title, summary: summary.value, sections, changeNote: changeNote.value } }
}

function parseSlug(value: unknown): Parsed<string> {
  const slug = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (slug === '' || slug.length > LEGAL_LIMITS.slug || !SLUG_PATTERN.test(slug)) {
    return { ok: false, message: 'The web address uses lower-case letters, numbers and single hyphens, for example privacy-policy.' }
  }
  return { ok: true, value: slug }
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505'
}

export function createLegalController(deps: LegalControllerDeps) {
  const { repository } = deps

  function fail(request: Request, response: Response, status: number, code: string, message: string) {
    sendApiError(response, status, code, message, request.requestId)
  }

  async function documentOr404(request: Request, response: Response): Promise<DocumentRow | null> {
    const id = String(request.params.id ?? '')
    const row = UUID_PATTERN.test(id) ? await repository.getDocument(id) : null
    if (row === null) fail(request, response, 404, 'NOT_FOUND', 'Document not found.')
    return row
  }

  async function detail(id: string) {
    const [document, versions] = await Promise.all([repository.getDocument(id), repository.listVersions(id)])
    if (document === null) return null
    const draft = versions.find((version) => version.status === 'draft')
    const published = versions.find((version) => version.status === 'published')
    return {
      ...documentView(document),
      draft_content: draft === undefined ? null : versionView(draft),
      published_content: published === undefined ? null : versionView(published),
      versions: versions.map(versionSummary),
    }
  }

  return {
    /** GET /legal — documents shown on the web app. */
    async listPublic(_request: Request, response: Response) {
      const rows = await repository.listPublic()
      response.status(200).json({ items: rows.map((row) => publicView(row, false)) })
    },

    /** GET /legal/:slug — one document as the web app shows it. */
    async getPublic(request: Request, response: Response) {
      const slug = String(request.params.slug ?? '').toLowerCase()
      const row = SLUG_PATTERN.test(slug) && slug.length <= LEGAL_LIMITS.slug ? await repository.getPublic(slug) : null
      if (row === null) {
        fail(request, response, 404, 'NOT_FOUND', 'This page does not exist or is not published.')
        return
      }
      response.status(200).json(publicView(row, true))
    },

    /** GET /admin/legal */
    async list(_request: Request, response: Response) {
      const rows = await repository.listDocuments()
      response.status(200).json({ items: rows.map(documentView), limits: LEGAL_LIMITS })
    },

    /** GET /admin/legal/:id — the document, its draft, its approved version and the history. */
    async get(request: Request, response: Response) {
      const document = await documentOr404(request, response)
      if (document === null) return
      response.status(200).json(await detail(document.id))
    },

    /** GET /admin/legal/:id/versions/:version — one version in full. */
    async getVersion(request: Request, response: Response) {
      const document = await documentOr404(request, response)
      if (document === null) return
      const number = Number.parseInt(String(request.params.version ?? ''), 10)
      const version = Number.isInteger(number) && number > 0 ? await repository.getVersion(document.id, number) : null
      if (version === null) {
        fail(request, response, 404, 'NOT_FOUND', 'Version not found.')
        return
      }
      response.status(200).json(versionView(version))
    },

    /** POST /admin/legal — a new document, saved as draft version 1. */
    async create(request: Request, response: Response) {
      const body = (request.body ?? {}) as Record<string, unknown>
      const slug = parseSlug(body.slug)
      if (!slug.ok) return fail(request, response, 400, 'VALIDATION_ERROR', slug.message)
      const audience = body.audience ?? 'everyone'
      if (typeof audience !== 'string' || !AUDIENCES.includes(audience as LegalAudience)) {
        return fail(request, response, 400, 'VALIDATION_ERROR', 'audience is everyone, vendors or shoppers.')
      }
      const content = parseContent(body)
      if (!content.ok) return fail(request, response, 400, 'VALIDATION_ERROR', content.message)
      if (await repository.slugTaken(slug.value)) {
        return fail(request, response, 409, 'SLUG_TAKEN', 'Another document already uses this web address.')
      }
      try {
        const id = await repository.createDocument({
          actorId: request.auth?.userId ?? '',
          slug: slug.value,
          audience: audience as LegalAudience,
          content: content.value,
        })
        response.status(201).json(await detail(id))
      } catch (error) {
        if (isUniqueViolation(error)) return fail(request, response, 409, 'SLUG_TAKEN', 'Another document already uses this web address.')
        throw error
      }
    },

    /** PATCH /admin/legal/:id — web address and audience. */
    async update(request: Request, response: Response) {
      const document = await documentOr404(request, response)
      if (document === null) return
      const body = (request.body ?? {}) as Record<string, unknown>
      const changes: Record<string, unknown> = {}
      let slug: string | undefined
      let audience: LegalAudience | undefined
      if (body.slug !== undefined) {
        const parsed = parseSlug(body.slug)
        if (!parsed.ok) return fail(request, response, 400, 'VALIDATION_ERROR', parsed.message)
        if (parsed.value !== document.slug) {
          if (document.is_system) {
            return fail(request, response, 409, 'SYSTEM_DOCUMENT', 'The platform links to this document, so its web address cannot change.')
          }
          if (await repository.slugTaken(parsed.value, document.id)) {
            return fail(request, response, 409, 'SLUG_TAKEN', 'Another document already uses this web address.')
          }
          slug = parsed.value
          changes.slug = { from: document.slug, to: parsed.value }
        }
      }
      if (body.audience !== undefined) {
        if (typeof body.audience !== 'string' || !AUDIENCES.includes(body.audience as LegalAudience)) {
          return fail(request, response, 400, 'VALIDATION_ERROR', 'audience is everyone, vendors or shoppers.')
        }
        if (body.audience !== document.audience) {
          audience = body.audience as LegalAudience
          changes.audience = { from: document.audience, to: body.audience }
        }
      }
      if (Object.keys(changes).length > 0) {
        try {
          await repository.updateDocument({
            actorId: request.auth?.userId ?? '',
            id: document.id,
            changes,
            ...(slug !== undefined ? { slug } : {}),
            ...(audience !== undefined ? { audience } : {}),
          })
        } catch (error) {
          if (isUniqueViolation(error)) return fail(request, response, 409, 'SLUG_TAKEN', 'Another document already uses this web address.')
          throw error
        }
      }
      response.status(200).json(await detail(document.id))
    },

    /** PUT /admin/legal/:id/draft — save the draft (a new one starts from the sent text). */
    async saveDraft(request: Request, response: Response) {
      const document = await documentOr404(request, response)
      if (document === null) return
      const content = parseContent((request.body ?? {}) as Record<string, unknown>)
      if (!content.ok) return fail(request, response, 400, 'VALIDATION_ERROR', content.message)
      await repository.saveDraft({ actorId: request.auth?.userId ?? '', id: document.id, content: content.value })
      response.status(200).json(await detail(document.id))
    },

    /** DELETE /admin/legal/:id/draft — throw the draft away. */
    async discardDraft(request: Request, response: Response) {
      const document = await documentOr404(request, response)
      if (document === null) return
      if (document.published_number === null && document.draft_number !== null) {
        return fail(request, response, 409, 'ONLY_VERSION', 'This draft is the only version. Delete the document instead, or approve it.')
      }
      const discarded = await repository.discardDraft({ actorId: request.auth?.userId ?? '', id: document.id })
      if (!discarded) return fail(request, response, 404, 'NO_DRAFT', 'There is no draft to discard.')
      response.status(200).json(await detail(document.id))
    },

    /** POST /admin/legal/:id/publish — approve the draft; the web app shows it at once. */
    async publish(request: Request, response: Response) {
      const document = await documentOr404(request, response)
      if (document === null) return
      const body = (request.body ?? {}) as Record<string, unknown>
      const sent = typeof body.draft_updated_at === 'string' ? new Date(body.draft_updated_at) : null
      if (sent === null || Number.isNaN(sent.getTime())) {
        return fail(request, response, 400, 'VALIDATION_ERROR', 'Send draft_updated_at: the time of the draft you read.')
      }
      const result = await repository.publishDraft({ actorId: request.auth?.userId ?? '', id: document.id, draftUpdatedAt: sent })
      if (result === 'no_draft') return fail(request, response, 409, 'NO_DRAFT', 'There is no draft to approve.')
      if (result === 'draft_changed') {
        return fail(request, response, 409, 'DRAFT_CHANGED', 'The draft was changed since you opened it. Read the new text, then approve it.')
      }
      response.status(200).json(await detail(document.id))
    },

    /** POST /admin/legal/:id/hide and /restore — take a document off the web app, or back. */
    async hide(request: Request, response: Response) {
      const document = await documentOr404(request, response)
      if (document === null) return
      if (document.is_system) {
        return fail(request, response, 409, 'SYSTEM_DOCUMENT', 'Vendors accept this document at every checkout, so it cannot be hidden.')
      }
      if (document.archived_at === null) await repository.setArchived({ actorId: request.auth?.userId ?? '', id: document.id, archived: true })
      response.status(200).json(await detail(document.id))
    },

    async restore(request: Request, response: Response) {
      const document = await documentOr404(request, response)
      if (document === null) return
      if (document.archived_at !== null) await repository.setArchived({ actorId: request.auth?.userId ?? '', id: document.id, archived: false })
      response.status(200).json(await detail(document.id))
    },

    /** DELETE /admin/legal/:id — only a document that was never published. */
    async remove(request: Request, response: Response) {
      const document = await documentOr404(request, response)
      if (document === null) return
      if (document.is_system) {
        return fail(request, response, 409, 'SYSTEM_DOCUMENT', 'Vendors accept this document at every checkout, so it cannot be deleted.')
      }
      const deleted = await repository.deleteDocument({ actorId: request.auth?.userId ?? '', id: document.id })
      if (!deleted) {
        return fail(request, response, 409, 'WAS_PUBLISHED', 'This document was published, so its versions are kept. Hide it instead.')
      }
      response.status(204).end()
    },
  }
}
