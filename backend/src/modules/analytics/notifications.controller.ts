import type { Request, Response } from 'express'
import { isValidUuid } from '../../platform/events.ts'
import { sendApiError } from '../../platform/http/errors.ts'
import { groupsForRoles } from '../../platform/notification-types.ts'
import type { NotificationListFilter, NotificationRow, NotificationsRepository } from './notifications.repository.ts'

/**
 * Notification endpoints (T9 / Wave J, FR-NOT-*, DEC-0075):
 * - GET  /notifications — own in-app notifications, paginated (`page`,
 *   `limit`, `filter` = all | unread | stores | activity | account), with
 *   unread_count
 * - POST /notifications/:id/read — mark one read (own only)
 * - POST /notifications/read-all — mark all own read
 * - POST /notifications/read — `{ ids, read? }` mark chosen ones read/unread
 * - POST /notifications/delete — `{ ids }` or `{ all: true }`, own only
 * - GET  /users/me/notification-preferences — preferences, the groups this
 *   person can receive and whether notification emails are sent at all
 * - PUT  /users/me/notification-preferences — update preferences (keys sent)
 *
 * Notifications are written by the producing modules through
 * platform/notifications.ts; emails go out from platform/jobs/notification-emails.ts.
 */

const MAX_PAGE = 10_000
const MAX_IDS = 100
const FILTERS: readonly NotificationListFilter[] = ['all', 'unread', 'stores', 'activity', 'account']

export interface NotificationsControllerDeps {
  repository: NotificationsRepository
  /** NOTIFICATION_EMAILS is on and email delivery works. */
  emailsEnabled?: boolean
}

function parsePageParams(request: Request): { page: number; limit: number; filter: NotificationListFilter } | null {
  const page = Number(request.query.page ?? 1)
  const limit = Number(request.query.limit ?? 20)
  const filter = (request.query.filter ?? 'all') as NotificationListFilter
  if (!Number.isInteger(page) || page < 1 || page > MAX_PAGE) return null
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) return null
  if (!FILTERS.includes(filter)) return null
  return { page, limit, filter }
}

/** `{ ids: [uuid, ...] }` with 1–100 ids, or null. */
function parseIds(body: unknown): string[] | null {
  const ids = typeof body === 'object' && body !== null ? (body as Record<string, unknown>).ids : undefined
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_IDS) return null
  if (!ids.every((id) => typeof id === 'string' && isValidUuid(id))) return null
  return [...new Set(ids as string[])]
}

function notificationView(row: NotificationRow) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    link: row.link,
    link_gone: row.link_gone,
    read_at: row.read_at === null ? null : row.read_at.toISOString(),
    created_at: row.created_at.toISOString(),
  }
}

export function createNotificationsController(deps: NotificationsControllerDeps) {
  const { repository } = deps

  function userOf(request: Request, response: Response): string | null {
    const auth = request.auth
    if (auth === undefined) {
      sendApiError(response, 401, 'UNAUTHORIZED', 'Authentication is required.', request.requestId)
      return null
    }
    return auth.userId
  }

  return {
    async listNotifications(request: Request, response: Response) {
      const userId = userOf(request, response)
      if (userId === null) return
      const paging = parsePageParams(request)
      if (paging === null) {
        sendApiError(response, 400, 'VALIDATION_ERROR', `page/limit are invalid, or filter is not one of: ${FILTERS.join(', ')}.`, request.requestId)
        return
      }
      const { items, total, unreadCount } = await repository.listNotifications(userId, paging.page, paging.limit, paging.filter)
      response.status(200).json({
        items: items.map(notificationView),
        unread_count: unreadCount,
        pagination: {
          page: paging.page,
          limit: paging.limit,
          total,
          total_pages: Math.max(1, Math.ceil(total / paging.limit)),
          has_next: paging.page * paging.limit < total,
        },
      })
    },

    async markRead(request: Request, response: Response) {
      const userId = userOf(request, response)
      if (userId === null) return
      const id = String(request.params.id ?? '')
      if (!isValidUuid(id)) {
        sendApiError(response, 404, 'NOT_FOUND', 'The requested resource was not found.', request.requestId)
        return
      }
      const outcome = await repository.markRead(userId, id)
      if (outcome === 'missing') {
        // 404 for foreign/missing ids — never leak existence.
        sendApiError(response, 404, 'NOT_FOUND', 'The requested resource was not found.', request.requestId)
        return
      }
      response.status(200).json({ id, read: true })
    },

    async markAllRead(request: Request, response: Response) {
      const userId = userOf(request, response)
      if (userId === null) return
      const updated = await repository.markAllRead(userId)
      response.status(200).json({ read: true, updated })
    },

    async markSelected(request: Request, response: Response) {
      const userId = userOf(request, response)
      if (userId === null) return
      const ids = parseIds(request.body)
      const read = (request.body as Record<string, unknown> | undefined)?.read ?? true
      if (ids === null || typeof read !== 'boolean') {
        sendApiError(response, 400, 'VALIDATION_ERROR', `ids must be 1 to ${MAX_IDS} notification ids; read must be true or false.`, request.requestId)
        return
      }
      const updated = await repository.setRead(userId, ids, read)
      response.status(200).json({ read, updated })
    },

    async deleteSelected(request: Request, response: Response) {
      const userId = userOf(request, response)
      if (userId === null) return
      const body = (request.body ?? {}) as Record<string, unknown>
      if (body.all === true && body.ids === undefined) {
        const deleted = await repository.deleteNotifications(userId, { all: true })
        response.status(200).json({ deleted })
        return
      }
      const ids = parseIds(body)
      if (ids === null || body.all !== undefined) {
        sendApiError(response, 400, 'VALIDATION_ERROR', `Send ids (1 to ${MAX_IDS} notification ids) or all: true.`, request.requestId)
        return
      }
      const deleted = await repository.deleteNotifications(userId, { ids })
      response.status(200).json({ deleted })
    },

    async getPreferences(request: Request, response: Response) {
      const userId = userOf(request, response)
      if (userId === null) return
      const preferences = await repository.getPreferences(userId)
      const groups = groupsForRoles(request.auth?.roles ?? []).map((group) => ({
        key: group.key,
        label: group.label,
        hint: group.hint,
        types: group.types,
        email_default: group.emailDefault,
      }))
      response.status(200).json({ preferences, groups, email_available: deps.emailsEnabled === true })
    },

    async putPreferences(request: Request, response: Response) {
      const userId = userOf(request, response)
      if (userId === null) return
      const body = request.body
      const preferences = await repository.putPreferences(
        userId,
        typeof body === 'object' && body !== null ? (body as Record<string, unknown>).preferences ?? body : body,
      )
      if (preferences === null) {
        sendApiError(
          response,
          400,
          'VALIDATION_ERROR',
          'preferences must be an object with optional booleans "in_app" and "email" and string arrays "disabled_types" and "email_disabled_types".',
          request.requestId,
        )
        return
      }
      response.status(200).json({ preferences })
    },
  }
}

export type NotificationsController = ReturnType<typeof createNotificationsController>
