/**
 * Notifications (`/notifications`) — its own page, opened from the bell (DEC-0075).
 *
 * - Ten per page with a pager, and tabs (All, Unread, From stores, Activity,
 *   Account) that the server filters.
 * - A checkbox on every row and a select-all box: mark the chosen ones read or
 *   unread, or delete them. With every row of the page chosen, "Select all"
 *   reaches every notification so they can all be deleted at once.
 * - Press and hold a row (or right-click it, or use its ⋮ button) for a small
 *   menu: Mark as read / unread, Select, Delete.
 * - A notification whose product or store is gone stays readable but no longer
 *   opens anything (DEC-0074).
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { Emblem } from '../../components/Emblem.tsx'
import { Icon } from '../../components/icons.tsx'
import { EmptyBlock, ErrorBlock } from '../../components/ui.tsx'
import { Modal } from '../../components/Modal.tsx'
import { timeAgo } from '../../components/format.ts'
import { useToast } from '../../components/toast-context.ts'
import { qk, queryClient } from '../../app/query.ts'
import { deleteNotifications, listNotifications, markAllNotificationsRead, setNotificationsRead } from '../api.ts'
import type { AppNotification, NotificationFilter } from '../types.ts'
import { dayBucket, finishOf, iconOf, pick, useLongPress, type PressPoint } from './notification-helpers.ts'

const PAGE_SIZE = 10

const FILTERS: { value: NotificationFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'stores', label: 'From stores' },
  { value: 'activity', label: 'Activity' },
  { value: 'account', label: 'Account' },
]

interface MenuState { id: string; x: number; y: number; fromKeyboard: boolean }

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}

export function NotificationsPage() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const top = useRef<HTMLDivElement>(null)
  const [filter, setFilter] = useState<NotificationFilter>('all')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  /** Every notification (not just this page) is chosen — only offered on the All tab. */
  const [everything, setEverything] = useState(false)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const closeMenu = useCallback(() => setMenu(null), [])

  const list = useQuery({
    queryKey: [...qk.notifications, 'list', filter, page],
    queryFn: () => listNotifications(page, PAGE_SIZE, filter),
    placeholderData: keepPreviousData,
  })
  const items = list.data?.items ?? []
  const pagination = list.data?.pagination
  const unreadCount = list.data?.unread_count ?? 0
  const totalPages = pagination?.total_pages ?? 1
  const total = pagination?.total ?? 0

  const clearSelection = () => { setSelected(new Set()); setEverything(false) }
  const goTo = (next: number) => {
    setPage(next)
    clearSelection()
    setMenu(null)
    top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }
  const chooseFilter = (next: NotificationFilter) => {
    setFilter(next)
    setPage(1)
    clearSelection()
    setMenu(null)
  }

  const refresh = () => queryClient.invalidateQueries({ queryKey: qk.notifications })

  const setRead = useMutation({
    mutationFn: ({ ids, read }: { ids: string[]; read: boolean }) => setNotificationsRead(ids, read),
    onSuccess: () => void refresh(),
    onError: () => toast('Could not update the notifications.', 'error'),
  })
  const readAll = useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: () => { void refresh(); clearSelection(); toast('All notifications marked as read.', 'success') },
    onError: () => toast('Could not mark notifications as read.', 'error'),
  })
  const remove = useMutation({
    mutationFn: (selection: string[] | 'all') => deleteNotifications(selection),
    onSuccess: ({ deleted }, selection) => {
      // Emptied this page (or deleted everything): step back to a page that exists.
      if (selection === 'all') setPage(1)
      else if (page > 1 && deleted >= items.length) setPage(page - 1)
      void refresh()
      clearSelection()
      setConfirmDelete(false)
      toast(deleted === 1 ? 'Notification deleted.' : `${plural(deleted, 'notification')} deleted.`, 'success')
    },
    onError: () => toast('Could not delete the notifications.', 'error'),
  })

  const ids = items.map((item) => item.id)
  const chosen = ids.filter((id) => selected.has(id))
  const allOnPage = ids.length > 0 && chosen.length === ids.length
  const someOnPage = chosen.length > 0 && !allOnPage
  const selecting = chosen.length > 0 || everything
  const chosenCount = everything ? total : chosen.length
  const chosenUnread = items.filter((item) => selected.has(item.id) && item.read_at === null).length

  const toggle = (id: string) => {
    setEverything(false)
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  const togglePage = () => {
    setEverything(false)
    setSelected(allOnPage ? new Set() : new Set(ids))
  }

  const open = (item: AppNotification) => {
    if (selecting) { toggle(item.id); return }
    if (item.read_at === null) setRead.mutate({ ids: [item.id], read: true })
    if (item.link) navigate(item.link)
  }

  const bulkRead = (read: boolean) => {
    if (everything) { readAll.mutate(); return }
    setRead.mutate({ ids: chosen, read }, { onSuccess: () => clearSelection() })
  }
  const bulkDelete = () => {
    if (chosenCount === 1 && !everything) remove.mutate(chosen)
    else setConfirmDelete(true)
  }

  const menuItem = menu ? items.find((item) => item.id === menu.id) ?? null : null
  const busy = setRead.isPending || remove.isPending || readAll.isPending

  return (
    <div className="notifications" ref={top}>
      <header className="page-head">
        <div>
          <h1>Notifications</h1>
          <p>{unreadCount > 0 ? `${unreadCount} unread` : 'You’re all caught up'}</p>
        </div>
        <div className="page-head__actions">
          <button type="button" className="btn btn--secondary btn--sm" disabled={unreadCount === 0 || readAll.isPending} onClick={() => readAll.mutate()}>
            <Icon name="check" size={16} /> Mark all read
          </button>
          <button type="button" className="top-icon" aria-label="Notification settings" title="Notification settings" onClick={() => navigate('/account?section=notifications')}>
            <Icon name="settings" size={20} />
          </button>
        </div>
      </header>

      <div className="pill-row" role="group" aria-label="Filter notifications">
        {FILTERS.map((option) => (
          <button key={option.value} type="button" className="pill" aria-pressed={filter === option.value} onClick={() => chooseFilter(option.value)}>
            {option.label}
          </button>
        ))}
      </div>

      <section className="section panel notifications__list" aria-label="Notifications">
        {items.length > 0 ? (
          <div className={`notif-bar${selecting ? ' notif-bar--active' : ''}`} role="toolbar" aria-label="Chosen notifications">
            <label className="notif-check" title={allOnPage ? 'Clear the selection' : 'Select every notification on this page'}>
              <input
                type="checkbox"
                checked={allOnPage || everything}
                ref={(input) => { if (input) input.indeterminate = someOnPage && !everything }}
                onChange={togglePage}
                aria-label={allOnPage ? 'Clear the selection' : 'Select every notification on this page'}
              />
            </label>
            {selecting ? (
              <>
                <span className="notif-bar__count nums" aria-live="polite">{everything ? `All ${total} selected` : `${chosenCount} selected`}</span>
                <span className="notif-bar__actions">
                  <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => bulkRead(true)}>
                    <Icon name="check" size={16} /> <span className="notif-bar__label">Mark as read</span>
                  </button>
                  {!everything ? (
                    <button type="button" className="btn btn--ghost btn--sm" disabled={busy || chosenUnread === chosen.length} onClick={() => bulkRead(false)}>
                      <Icon name="circle-dashed" size={16} /> <span className="notif-bar__label">Mark as unread</span>
                    </button>
                  ) : null}
                  <button type="button" className="btn btn--ghost btn--sm notif-bar__danger" disabled={busy} onClick={bulkDelete}>
                    <Icon name="trash" size={16} /> <span className="notif-bar__label">Delete</span>
                  </button>
                  <button type="button" className="icon-btn notif-bar__close" aria-label="Clear the selection" title="Clear the selection" onClick={clearSelection}>
                    <Icon name="x" size={18} />
                  </button>
                </span>
              </>
            ) : (
              <span className="notif-bar__hint">
                <span className="nums">{pagination ? `${(page - 1) * PAGE_SIZE + 1}–${(page - 1) * PAGE_SIZE + items.length} of ${total}` : null}</span>
                <span className="notif-bar__tip"> · Press and hold a notification for more</span>
              </span>
            )}
          </div>
        ) : null}

        {allOnPage && filter === 'all' && total > items.length ? (
          <div className="notif-everything" role="status">
            {everything ? (
              <>All <strong className="nums">{total}</strong> notifications are selected. <button type="button" className="text-btn" onClick={clearSelection}>Clear selection</button></>
            ) : (
              <>All <strong className="nums">{items.length}</strong> on this page are selected. <button type="button" className="text-btn" onClick={() => setEverything(true)}>Select all {total} notifications</button></>
            )}
          </div>
        ) : null}

        {list.isPending ? (
          <div className="list" aria-hidden="true">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="row-item">
                <span className="shimmer" style={{ width: 40, height: 40, borderRadius: '50%' }} />
                <div className="row-item__main"><div className="shimmer" style={{ height: 12, width: '60%' }} /></div>
              </div>
            ))}
          </div>
        ) : list.isError ? (
          <ErrorBlock message="Notifications could not be loaded." onRetry={() => void list.refetch()} />
        ) : items.length === 0 ? (
          <EmptyBlock
            icon="bell"
            title={filter === 'all' ? 'No notifications yet' : filter === 'unread' ? 'Nothing unread' : 'Nothing here'}
            body={filter === 'unread' ? 'You’re all caught up.' : 'Follow stores to hear about their new products and posts. Activity on your store shows up here too.'}
          />
        ) : (
          <ul className={`list${list.isPlaceholderData ? ' is-loading' : ''}`} role="list">
            {items.map((item, index) => {
              const bucket = dayBucket(item.created_at)
              const previous = index > 0 ? dayBucket(items[index - 1].created_at) : null
              return (
                <li key={item.id}>
                  {bucket !== previous ? <h2 className="list__group">{bucket}</h2> : null}
                  <NotificationRow
                    item={item}
                    checked={everything || selected.has(item.id)}
                    menuOpen={menu?.id === item.id}
                    onToggle={() => toggle(item.id)}
                    onOpen={() => open(item)}
                    onMenu={(point, fromKeyboard) => setMenu({ id: item.id, ...point, fromKeyboard })}
                  />
                </li>
              )
            })}
          </ul>
        )}

        {totalPages > 1 ? (
          <nav className="pager notif-pager" aria-label="Notification pages">
            <button type="button" className="btn btn--secondary btn--sm" disabled={page <= 1} onClick={() => goTo(page - 1)}>
              <Icon name="chevron-left" size={16} /> Newer
            </button>
            <span className="text-muted text-sm nums">Page {page} of {totalPages}</span>
            <button type="button" className="btn btn--secondary btn--sm" disabled={!pagination?.has_next} onClick={() => goTo(page + 1)}>
              Older <Icon name="chevron-right" size={16} />
            </button>
          </nav>
        ) : null}
      </section>

      {menu && menuItem ? (
        <RowMenu
          point={menu}
          fromKeyboard={menu.fromKeyboard}
          unread={menuItem.read_at === null}
          onClose={closeMenu}
          onRead={() => setRead.mutate({ ids: [menuItem.id], read: menuItem.read_at === null })}
          onSelect={() => toggle(menuItem.id)}
          onDelete={() => remove.mutate([menuItem.id])}
        />
      ) : null}

      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={`Delete ${plural(chosenCount, 'notification')}?`}
        footer={(
          <>
            <button type="button" className="btn btn--secondary" onClick={() => setConfirmDelete(false)}>Cancel</button>
            <button type="button" className="btn btn--danger" disabled={remove.isPending} onClick={() => remove.mutate(everything ? 'all' : chosen)}>
              {remove.isPending ? 'Deleting…' : 'Delete'}
            </button>
          </>
        )}
      >
        <p>
          {everything
            ? 'Every notification you have will be removed from this page. This can’t be undone.'
            : 'They will be removed from this page for good. This can’t be undone.'}
        </p>
      </Modal>
    </div>
  )
}

function NotificationRow({ item, checked, menuOpen, onToggle, onOpen, onMenu }: {
  item: AppNotification
  checked: boolean
  menuOpen: boolean
  onToggle: () => void
  onOpen: () => void
  onMenu: (point: PressPoint, fromKeyboard: boolean) => void
}) {
  const press = useLongPress((point) => onMenu(point, false))
  const unread = item.read_at === null
  const title = pick(item.title)
  const body = Object.keys(item.body).length > 0 ? pick(item.body) : ''
  const classes = ['notif-row', unread ? 'notif--unread' : '', checked ? 'is-selected' : '', menuOpen ? 'is-menu' : '', item.link_gone ? 'notif--gone' : ''].filter(Boolean).join(' ')

  return (
    <div className={classes}>
      <label className="notif-check notif-check--row">
        <input type="checkbox" checked={checked} onChange={onToggle} aria-label={`Select: ${title}`} />
      </label>
      <button
        type="button"
        className="row-item notif"
        aria-describedby={item.link_gone ? `gone-${item.id}` : undefined}
        onPointerDown={press.onPointerDown}
        onPointerMove={press.onPointerMove}
        onPointerUp={press.onPointerUp}
        onPointerCancel={press.onPointerCancel}
        onPointerLeave={press.onPointerLeave}
        onContextMenu={(event) => { event.preventDefault(); onMenu({ x: event.clientX, y: event.clientY }, false) }}
        onClick={() => { if (!press.consumeHold()) onOpen() }}
      >
        <Emblem icon={iconOf(item.type)} shape="tile" finish={finishOf(item.type)} size={40} className={`notif__emblem${unread ? '' : ' notif__emblem--read'}`} />
        <span className="row-item__main">
          <span className="notif__title">{title}</span>
          {body ? <span className="notif__body">{body}</span> : null}
          {item.link_gone ? <span className="notif__gone" id={`gone-${item.id}`}><Icon name="info" size={14} /> No longer available</span> : null}
        </span>
        <span className="row-item__end">
          <time dateTime={item.created_at}>{timeAgo(item.created_at)}</time>
          {unread ? <span className="notif__dot" aria-label="Unread" /> : null}
        </span>
      </button>
      <button
        type="button"
        className="icon-btn notif-row__more"
        aria-label={`More actions: ${title}`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect()
          onMenu({ x: box.right, y: box.bottom }, event.detail === 0)
        }}
      >
        <Icon name="more-vertical" size={18} />
      </button>
    </div>
  )
}

const MENU_WIDTH = 216
const MENU_GAP = 8

function RowMenu({ point, fromKeyboard, unread, onClose, onRead, onSelect, onDelete }: {
  point: PressPoint
  fromKeyboard: boolean
  unread: boolean
  onClose: () => void
  onRead: () => void
  onSelect: () => void
  onDelete: () => void
}) {
  const panel = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState<{ left: number; top: number; origin: string } | null>(null)

  // Open beside the finger, kept inside the screen.
  useLayoutEffect(() => {
    const height = panel.current?.offsetHeight ?? 160
    const right = point.x + MENU_WIDTH + MENU_GAP > window.innerWidth
    const below = point.y + height + MENU_GAP <= window.innerHeight
    const left = Math.max(MENU_GAP, right ? point.x - MENU_WIDTH : point.x)
    const top = below ? point.y + 4 : Math.max(MENU_GAP, point.y - height - 4)
    setPlace({ left: Math.min(left, window.innerWidth - MENU_WIDTH - MENU_GAP), top, origin: `${right ? 'right' : 'left'} ${below ? 'top' : 'bottom'}` })
  }, [point.x, point.y])

  useEffect(() => {
    if (fromKeyboard) panel.current?.querySelector<HTMLButtonElement>('button')?.focus()
    const away = (event: PointerEvent) => { if (!panel.current?.contains(event.target as Node)) onClose() }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      const buttons = [...(panel.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
      const next = event.key === 'ArrowDown' ? (at + 1) % buttons.length : (at - 1 + buttons.length) % buttons.length
      buttons[next]?.focus()
      event.preventDefault()
    }
    // Wait a tick so the press that opened the menu does not close it.
    const timer = window.setTimeout(() => {
      document.addEventListener('pointerdown', away)
      window.addEventListener('scroll', onClose, { passive: true, once: true })
      window.addEventListener('resize', onClose, { once: true })
    }, 0)
    document.addEventListener('keydown', key)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', key)
      window.removeEventListener('scroll', onClose)
      window.removeEventListener('resize', onClose)
    }
  }, [fromKeyboard, onClose])

  const act = (run: () => void) => () => { run(); onClose() }

  return (
    <div
      ref={panel}
      className="notif-menu"
      role="menu"
      aria-label="Notification actions"
      style={place ? { left: place.left, top: place.top, transformOrigin: place.origin } : { visibility: 'hidden', left: 0, top: 0 }}
    >
      <button type="button" role="menuitem" onClick={act(onRead)}>
        <Icon name={unread ? 'check' : 'circle-dashed'} size={18} /> {unread ? 'Mark as read' : 'Mark as unread'}
      </button>
      <button type="button" role="menuitem" onClick={act(onSelect)}>
        <Icon name="check-circle" size={18} /> Select
      </button>
      <hr />
      <button type="button" role="menuitem" className="notif-menu__danger" onClick={act(onDelete)}>
        <Icon name="trash" size={18} /> Delete
      </button>
    </div>
  )
}
