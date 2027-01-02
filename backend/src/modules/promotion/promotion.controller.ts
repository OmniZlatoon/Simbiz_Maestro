import type { Request, Response } from 'express'
import { sendApiError } from '../../platform/http/errors.ts'
import type {
  BoostRow,
  BoostSource,
  BoostStateFilter,
  BoostTargetType,
  PromotionRepository,
} from './promotion.repository.ts'

/**
 * Boosts in the admin portal (DEC-0065, DEC-0066). Admin and Super Admin
 * (permission `boosts.manage`) switch boosts on for a public product, store or
 * reel, and may change the dates of, or end, the boosts staff granted. A
 * boost a vendor paid for is read-only here: every change is refused with
 * BOOST_LOCKED.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TARGET_TYPES: readonly BoostTargetType[] = ['product', 'store', 'post']
const STATE_FILTERS: readonly BoostStateFilter[] = ['live', 'scheduled', 'past', 'all']
const SOURCES: readonly BoostSource[] = ['granted', 'purchased']
const DAY_MS = 24 * 60 * 60 * 1000
/** Longest boost staff may grant (Proposed, DEC-0066). */
export const MAX_GRANTED_BOOST_DAYS = 90
/** A start this far in the past still counts as "now" (clock drift, slow forms). */
const START_GRACE_MS = 5 * 60 * 1000
const LOCKED_MESSAGE = 'The vendor paid for this boost, so it cannot be changed or ended from the portal.'

export interface PromotionControllerDeps {
  repository: PromotionRepository
}

function boostView(row: BoostRow) {
  return {
    id: row.id,
    target_type: row.target_type,
    target_id: row.target_id,
    target_name: row.target_name,
    target_visible: row.target_visible,
    store: { id: row.store_id, name: row.store_name, slug: row.store_slug },
    source: row.source,
    state: row.state,
    starts_at: row.starts_at.toISOString(),
    ends_at: row.ends_at.toISOString(),
    ended_at: row.ended_at?.toISOString() ?? null,
    note: row.note,
    created_by: row.created_by_name,
    ended_by: row.ended_by_name,
    /** Staff may change or end it: granted, and not over yet. */
    editable: row.source === 'granted' && (row.state === 'live' || row.state === 'scheduled'),
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  }
}

function readDate(value: unknown): Date | null | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value.length > 40) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function readNote(value: unknown): string | null | undefined {
  if (value === undefined) return undefined
  if (value === null) return null
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed.slice(0, 500)
}

function queryString(request: Request, name: string, maxLength = 120): string | undefined {
  const value = request.query[name]
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed.slice(0, maxLength)
}

/** The period rules for a granted boost; an error message, or null when valid. */
function periodError(startsAt: Date, endsAt: Date, now: Date, checkStart: boolean): string | null {
  if (checkStart && startsAt.getTime() < now.getTime() - START_GRACE_MS) return 'A boost cannot start in the past.'
  if (endsAt.getTime() <= startsAt.getTime()) return 'The end must be after the start.'
  if (endsAt.getTime() <= now.getTime()) return 'The end must be in the future.'
  if (endsAt.getTime() - startsAt.getTime() > MAX_GRANTED_BOOST_DAYS * DAY_MS) {
    return `A boost can last at most ${MAX_GRANTED_BOOST_DAYS} days.`
  }
  return null
}

export function createPromotionController(deps: PromotionControllerDeps) {
  const { repository } = deps

  async function loadBoost(request: Request, response: Response): Promise<BoostRow | null> {
    const id = String(request.params.id ?? '')
    const boost = UUID_PATTERN.test(id) ? await repository.getBoost(id) : null
    if (boost === null) {
      sendApiError(response, 404, 'NOT_FOUND', 'Boost not found.', request.requestId)
      return null
    }
    if (boost.source === 'purchased') {
      sendApiError(response, 409, 'BOOST_LOCKED', LOCKED_MESSAGE, request.requestId)
      return null
    }
    if (boost.state !== 'live' && boost.state !== 'scheduled') {
      sendApiError(response, 409, 'BOOST_OVER', 'This boost is over and can no longer be changed.', request.requestId)
      return null
    }
    return boost
  }

  return {
    /** GET /admin/boosts?state=live|scheduled|past|all&target_type=&source= */
    async listBoosts(request: Request, response: Response) {
      const page = Math.max(1, Number.parseInt(String(request.query.page ?? '1'), 10) || 1)
      const limit = Math.min(100, Math.max(1, Number.parseInt(String(request.query.limit ?? '25'), 10) || 25))
      const state = queryString(request, 'state') ?? 'all'
      const targetType = queryString(request, 'target_type')
      const source = queryString(request, 'source')
      if (!STATE_FILTERS.includes(state as BoostStateFilter) ||
        (targetType !== undefined && !TARGET_TYPES.includes(targetType as BoostTargetType)) ||
        (source !== undefined && !SOURCES.includes(source as BoostSource))) {
        sendApiError(response, 400, 'VALIDATION_ERROR', 'state is live, scheduled, past or all; target_type is product, store or post; source is granted or purchased.', request.requestId)
        return
      }
      const result = await repository.listBoosts({
        state: state as BoostStateFilter,
        page,
        limit,
        ...(targetType !== undefined ? { targetType: targetType as BoostTargetType } : {}),
        ...(source !== undefined ? { source: source as BoostSource } : {}),
      })
      response.status(200).json({
        items: result.items.map(boostView),
        page,
        limit,
        total: result.total,
        total_pages: Math.max(1, Math.ceil(result.total / limit)),
        has_next: page * limit < result.total,
        counts: result.counts,
      })
    },

    /** GET /admin/boosts/targets?type=product|store|post&q= — public items to pick from. */
    async searchTargets(request: Request, response: Response) {
      const type = queryString(request, 'type')
      const q = queryString(request, 'q', 80)
      if (type === undefined || !TARGET_TYPES.includes(type as BoostTargetType) || q === undefined || q.length < 2) {
        sendApiError(response, 400, 'VALIDATION_ERROR', 'Send type (product, store or post) and q (at least 2 characters).', request.requestId)
        return
      }
      const items = await repository.searchTargets(type as BoostTargetType, q, 10)
      response.status(200).json({ items })
    },

    /** POST /admin/boosts — switch a boost on (source 'granted'). */
    async createBoost(request: Request, response: Response) {
      const body = (request.body ?? {}) as Record<string, unknown>
      const targetType = body.target_type
      const targetId = body.target_id
      if (typeof targetType !== 'string' || !TARGET_TYPES.includes(targetType as BoostTargetType) ||
        typeof targetId !== 'string' || !UUID_PATTERN.test(targetId)) {
        sendApiError(response, 400, 'VALIDATION_ERROR', 'Send target_type (product, store or post) and target_id.', request.requestId)
        return
      }
      const now = new Date()
      const startsAt = readDate(body.starts_at)
      const endsAt = readDate(body.ends_at)
      const note = readNote(body.note)
      if (startsAt === null || endsAt === null || endsAt === undefined || note === undefined && body.note !== undefined) {
        sendApiError(response, 400, 'VALIDATION_ERROR', 'Send ends_at (and optionally starts_at) as ISO date-times, and note as text.', request.requestId)
        return
      }
      const start = startsAt ?? now
      const error = periodError(start, endsAt, now, true)
      if (error !== null) {
        sendApiError(response, 400, 'VALIDATION_ERROR', error, request.requestId)
        return
      }
      const target = await repository.findTarget(targetType as BoostTargetType, targetId)
      if (target === null) {
        sendApiError(response, 409, 'TARGET_NOT_PUBLIC', targetType === 'post'
          ? 'Only a published reel can be boosted.'
          : `This ${targetType} is not public, so a boost would not be shown.`, request.requestId)
        return
      }
      if (await repository.hasOverlap(target.target_type, target.id, start, endsAt)) {
        sendApiError(response, 409, 'BOOST_OVERLAP', 'This item already has a boost in that period.', request.requestId)
        return
      }
      const id = await repository.createGranted({
        actorId: request.auth?.userId ?? '',
        target,
        startsAt: start,
        endsAt,
        note: note ?? null,
      })
      const created = await repository.getBoost(id)
      response.status(201).json(created === null ? { id } : boostView(created))
    },

    /** PATCH /admin/boosts/:id — new dates or note for a granted boost. */
    async updateBoost(request: Request, response: Response) {
      const boost = await loadBoost(request, response)
      if (boost === null) return
      const body = (request.body ?? {}) as Record<string, unknown>
      const startsAt = readDate(body.starts_at)
      const endsAt = readDate(body.ends_at)
      const note = readNote(body.note)
      if (startsAt === null || endsAt === null || (note === undefined && body.note !== undefined)) {
        sendApiError(response, 400, 'VALIDATION_ERROR', 'Send starts_at and ends_at as ISO date-times, and note as text.', request.requestId)
        return
      }
      if (startsAt !== undefined && boost.state === 'live' && startsAt.getTime() !== boost.starts_at.getTime()) {
        sendApiError(response, 409, 'BOOST_STARTED', 'This boost has started; only its end can change.', request.requestId)
        return
      }
      const now = new Date()
      const start = startsAt ?? boost.starts_at
      const end = endsAt ?? boost.ends_at
      const error = periodError(start, end, now, boost.state === 'scheduled' && startsAt !== undefined)
      if (error !== null) {
        sendApiError(response, 400, 'VALIDATION_ERROR', error, request.requestId)
        return
      }
      if (await repository.hasOverlap(boost.target_type, boost.target_id, start, end, boost.id)) {
        sendApiError(response, 409, 'BOOST_OVERLAP', 'This item already has another boost in that period.', request.requestId)
        return
      }
      const nextNote = note === undefined ? boost.note : note
      const changes: Record<string, unknown> = {}
      if (start.getTime() !== boost.starts_at.getTime()) changes.starts_at = { from: boost.starts_at.toISOString(), to: start.toISOString() }
      if (end.getTime() !== boost.ends_at.getTime()) changes.ends_at = { from: boost.ends_at.toISOString(), to: end.toISOString() }
      if (nextNote !== boost.note) changes.note = true
      const updated = await repository.updateGranted({
        actorId: request.auth?.userId ?? '',
        id: boost.id,
        startsAt: start,
        endsAt: end,
        note: nextNote,
        changes,
      })
      if (!updated) {
        sendApiError(response, 409, 'BOOST_OVER', 'This boost is over and can no longer be changed.', request.requestId)
        return
      }
      const fresh = await repository.getBoost(boost.id)
      response.status(200).json(fresh === null ? { id: boost.id } : boostView(fresh))
    },

    /** POST /admin/boosts/:id/end — ends a granted boost now (or cancels a scheduled one). */
    async endBoost(request: Request, response: Response) {
      const boost = await loadBoost(request, response)
      if (boost === null) return
      const reason = readNote(((request.body ?? {}) as Record<string, unknown>).reason) ?? null
      const ended = await repository.endGranted({ actorId: request.auth?.userId ?? '', id: boost.id, reason })
      if (!ended) {
        sendApiError(response, 409, 'BOOST_OVER', 'This boost is over and can no longer be changed.', request.requestId)
        return
      }
      const fresh = await repository.getBoost(boost.id)
      response.status(200).json(fresh === null ? { id: boost.id } : boostView(fresh))
    },
  }
}
