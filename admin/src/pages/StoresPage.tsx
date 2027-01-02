import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { errorMessage } from '../lib/api.ts'
import { deleteStores, listStores, PAID_CLOSE_REASONS, updateStore, type AdminStore } from '../lib/endpoints.ts'
import { useStaff } from '../lib/session.ts'
import { formatDate, formatDateTime, formatNumber } from '../lib/format.ts'
import { Badge, Button, Card, Dialog, Empty, ErrorNote, Loading, Note, PageHeader, Pager, SearchBox, Segmented, SelectField, StatusBadge, TextArea, TextField, Toolbar } from '../components/ui.tsx'
import { usePageSize } from '../components/use-page-size.ts'
import { useToast } from '../components/toast-context.ts'
import { BulkDeleteDialog, SelectAllCell, SelectionBar, SelectRowCell, type BulkItem } from '../components/BulkDelete.tsx'
import { allMatchingOf, useRowSelection } from '../components/use-row-selection.ts'
import { useDebounced } from './use-debounced.ts'

type Change = { store: AdminStore; status: 'active' | 'suspended' | 'closed' } | null
type StatusFilter = 'pending' | 'active' | 'suspended' | 'closed' | 'all'

const FILTERS: StatusFilter[] = ['pending', 'active', 'suspended', 'closed', 'all']
const NOUN = { one: 'store', many: 'stores' }

/** The vendor's plan, as a chip (DEC-0072). */
function PlanBadge({ state }: { state: AdminStore['plan_state'] }) {
  if (state === 'paid') return <Badge tone="primary" icon="shield-check">Paid plan</Badge>
  if (state === 'trial') return <Badge>Free trial</Badge>
  if (state === 'lapsed') return <Badge tone="warning">No plan</Badge>
  return null
}

/**
 * Who may close (DEC-0072, DEC-0073): only a Super Admin closes or declines a
 * store; a paid store also needs a reason and an authenticator code.
 */
function canClose(store: AdminStore, superAdmin: boolean): boolean {
  return superAdmin && store.status !== 'closed'
}

export default function StoresPage() {
  const superAdmin = useStaff().roles.includes('super_admin')
  const [params, setParams] = useSearchParams()
  const initial = params.get('status')
  const [status, setStatus] = useState<StatusFilter>(FILTERS.includes(initial as StatusFilter) ? (initial as StatusFilter) : 'pending')
  const [search, setSearch] = useState('')
  const q = useDebounced(search.trim())
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = usePageSize()
  const [change, setChange] = useState<Change>(null)

  useEffect(() => {
    setParams((current) => {
      if (current.get('status') === status) return current
      const next = new URLSearchParams(current)
      next.set('status', status)
      return next
    }, { replace: true })
  }, [status, setParams])

  const query = useQuery({
    queryKey: ['stores', { status, q, page, pageSize }],
    queryFn: () => listStores({ status: status === 'all' ? '' : status, q, page, limit: pageSize }),
    placeholderData: keepPreviousData,
  })

  // Bulk delete (DEC-0054): press and hold a store, or use "Select".
  const client = useQueryClient()
  const items = query.data?.items ?? []
  // "Select all N" covers every page of the current search and filter (DEC-0060).
  const filters = { status: status === 'all' ? '' : status, q }
  const selection = useRowSelection(items.map((store) => store.id), undefined, undefined, { total: query.data?.total ?? 0, scope: JSON.stringify(filters) })
  const [deleting, setDeleting] = useState<BulkItem[] | null>(null)

  return (
    <div className="page">
      <PageHeader
        title="Stores"
        description={superAdmin
          ? 'Stores in their free trial stay hidden until approved. A store on a paid plan belongs to its owner: it can be suspended for a while, and closed only with a reason and your authenticator code. Press and hold a store to select several and delete them.'
          : 'Stores in their free trial stay hidden until approved. You can approve them, and suspend any store for a while. Only a Super Admin can decline, close or delete a store.'}
      />
      <Toolbar>
        <Segmented
          label="Status"
          value={status}
          onChange={(value) => { setStatus(value); setPage(1) }}
          options={[{ value: 'pending', label: 'Waiting' }, { value: 'active', label: 'Approved' }, { value: 'suspended', label: 'Suspended' }, { value: 'closed', label: 'Closed' }, { value: 'all', label: 'All' }]}
        />
        <SearchBox label="Search stores" placeholder="Store or vendor name" value={search} onChange={(value) => { setSearch(value); setPage(1) }} />
        {superAdmin && !selection.active && items.length > 0 && (
          <Button size="sm" variant="ghost" icon="check" className="toolbar__end" onClick={() => selection.start()} title="Or press and hold a store">Select</Button>
        )}
      </Toolbar>
      <SelectionBar
        selection={selection}
        noun={NOUN}
        onDelete={() => setDeleting(selection.allMatching ? [] : items.filter((store) => selection.selected.includes(store.id)).map((store) => ({ id: store.id, name: store.name })))}
      />

      <Card padded={false}>
        {query.isError ? (
          <div className="pad"><ErrorNote error={query.error} onRetry={() => void query.refetch()} /></div>
        ) : query.data === undefined ? (
          <div className="pad"><Loading rows={6} /></div>
        ) : query.data.items.length === 0 ? (
          <Empty icon="store" title={status === 'pending' ? 'No stores waiting for approval' : 'No stores match'} />
        ) : (
          <div className="table-wrap">
            <table className={`table table--rows${superAdmin ? ' table--selectable' : ''}`}>
              <thead>
                <tr>
                  {selection.active && <SelectAllCell selection={selection} noun={NOUN.many} />}
                  <th scope="col">Store</th>
                  <th scope="col">Owner</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="num">Products</th>
                  <th scope="col" className="num">Followers</th>
                  <th scope="col">Created</th>
                  <th scope="col"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((store) => (
                  <tr key={store.id} {...(superAdmin ? selection.rowProps(store.id) : {})}>
                    {selection.active && <SelectRowCell selection={selection} id={store.id} name={store.name} />}
                    <th scope="row">
                      <span className="store-cell">
                        {store.logo_url !== null ? <img src={store.logo_url} alt="" width={36} height={36} loading="lazy" referrerPolicy="no-referrer" /> : <span className="store-cell__logo" aria-hidden="true">{store.name.charAt(0)}</span>}
                        <span>
                          <span className="cell-title">{store.name}</span>
                          <span className="cell-sub">{store.vendor.business_name}{store.city !== null ? ` · ${store.city}` : ''}</span>
                        </span>
                      </span>
                    </th>
                    <td>
                      <span className="cell-title">{store.owner.display_name}</span>
                      <span className="cell-sub">{store.owner.email ?? ''}</span>
                    </td>
                    <td>
                      <span className="badges">
                        <StatusBadge status={store.status} />
                        <PlanBadge state={store.plan_state} />
                        <Badge>{store.visibility === 'published' ? 'Published by vendor' : 'Draft'}</Badge>
                      </span>
                      {store.status === 'suspended' && store.suspended_until !== null && <span className="cell-sub">Until {formatDateTime(store.suspended_until)}</span>}
                      {store.status_reason !== null && store.status !== 'active' && <span className="cell-sub">“{store.status_reason}”</span>}
                    </td>
                    <td className="num">{formatNumber(store.published_product_count)} / {formatNumber(store.total_product_count)}</td>
                    <td className="num">{formatNumber(store.follower_count)}</td>
                    <td>{formatDate(store.created_at)}</td>
                    <td className="actions-cell">
                      <span className="row-actions" hidden={selection.active}>
                        {store.status === 'pending' && <Button size="sm" variant="primary" icon="check" onClick={() => setChange({ store, status: 'active' })}>Approve</Button>}
                        {(store.status === 'suspended' || store.status === 'closed') && <Button size="sm" variant="primary" onClick={() => setChange({ store, status: 'active' })}>Reopen</Button>}
                        {(store.status === 'active' || store.status === 'suspended') && <Button size="sm" onClick={() => setChange({ store, status: 'suspended' })}>{store.status === 'suspended' ? 'Change suspension' : 'Suspend'}</Button>}
                        {canClose(store, superAdmin) && <Button size="sm" variant="ghost" onClick={() => setChange({ store, status: 'closed' })}>{store.status === 'pending' ? 'Decline' : 'Close'}</Button>}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {query.data !== undefined && <Pager page={page} totalPages={query.data.total_pages} total={query.data.total} noun="stores" onPage={setPage} pageSize={pageSize} onPageSize={setPageSize} />}
      </Card>
      <ChangeDialog change={change} onClose={() => setChange(null)} />
      <BulkDeleteDialog
        open={deleting !== null}
        items={deleting ?? []}
        all={allMatchingOf(selection, filters)}
        noun={NOUN}
        warning={<>The stores and their products leave SiMBBiZ for good. Each owner is told, with your reason. A store with sub-stores is deleted only if its sub-stores are selected too.</>}
        reasonHint="Shown to the store owner and kept in the audit log."
        run={deleteStores}
        onClose={() => setDeleting(null)}
        onDone={() => {
          selection.stop()
          void client.invalidateQueries({ queryKey: ['stores'] })
          void client.invalidateQueries({ queryKey: ['overview'] })
        }}
      />
    </div>
  )
}

function ChangeDialog({ change, onClose }: { change: Change; onClose: () => void }) {
  const toast = useToast()
  const client = useQueryClient()
  const [reason, setReason] = useState('')
  const [days, setDays] = useState('7')
  const [closeReason, setCloseReason] = useState('')
  const [code, setCode] = useState('')
  // Closing a store on a paid plan: a listed reason, a note and the
  // authenticator code (DEC-0072).
  const paidClose = change?.status === 'closed' && change.store.plan_state === 'paid'
  const mutation = useMutation({
    mutationFn: (input: NonNullable<Change>) =>
      updateStore(input.store.id, {
        status: input.status,
        ...(reason.trim() !== '' ? { reason: reason.trim() } : {}),
        ...(input.status === 'suspended' ? { duration_days: Number(days) } : {}),
        ...(paidClose ? { close_reason: closeReason, mfa_code: code } : {}),
      }),
    onSuccess: (_store, input) => {
      toast.show(input.status === 'active' ? 'Store is live. The vendor was notified.' : input.status === 'suspended' ? 'Store suspended. The vendor was notified.' : 'Store closed. The vendor was notified.')
      void client.invalidateQueries({ queryKey: ['stores'] })
      void client.invalidateQueries({ queryKey: ['overview'] })
      setReason('')
      setCloseReason('')
      setCode('')
      onClose()
    },
    onError: () => setCode(''),
  })
  const daysValue = Number(days)
  const invalidDays = change?.status === 'suspended' && (!Number.isInteger(daysValue) || daysValue < 1 || daysValue > 365)
  const paidIncomplete = paidClose && (closeReason === '' || reason.trim().length < 10 || !/^\d{6}$/.test(code))
  const verb = change === null ? '' : change.status === 'active' ? (change.store.status === 'pending' ? 'Approve' : 'Reopen') : change.status === 'suspended' ? 'Suspend' : change.store.status === 'pending' ? 'Decline' : 'Close'

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (change !== null && !invalidDays) mutation.mutate(change)
  }

  return (
    <Dialog open={change !== null} title={change === null ? '' : `${verb} ${change.store.name}`} size="sm" onClose={() => { mutation.reset(); onClose() }}>
      <form className="stack" onSubmit={submit}>
        {change?.status === 'active' && <p>The store becomes visible to everyone once the vendor has published it.</p>}
        {change?.status === 'suspended' && <TextField label="Days" type="number" min={1} max={365} value={days} onChange={(event) => setDays(event.target.value)} required hint="The store reopens by itself afterwards." />}
        {change?.status === 'closed' && !paidClose && <p>The store and its products are hidden until an admin reopens it.</p>}
        {paidClose && (
          <>
            <Note tone="warning">This store is on a paid plan and belongs to its owner. Close it only for a serious reason; consider suspending it for a while instead.</Note>
            <SelectField label="Why must it close?" value={closeReason} onChange={(event) => setCloseReason(event.target.value)} required>
              <option value="" disabled>Choose a reason</option>
              {PAID_CLOSE_REASONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </SelectField>
          </>
        )}
        <TextArea
          label={change?.status === 'active' ? 'Note to the vendor (optional)' : paidClose ? 'What happened (shown to the vendor, at least 10 characters)' : 'Reason (shown to the vendor)'}
          value={reason}
          maxLength={500}
          rows={3}
          onChange={(event) => setReason(event.target.value)}
          required={paidClose}
        />
        {paidClose && (
          <TextField
            label="Code from your authenticator app"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
            hint="Each code works once. This confirms it is really you."
            required
          />
        )}
        {mutation.isError && <Note tone="danger">{errorMessage(mutation.error)}</Note>}
        <div className="row row--end">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant={change?.status === 'active' ? 'primary' : 'danger'} busy={mutation.isPending} disabled={invalidDays || paidIncomplete}>{verb}</Button>
        </div>
      </form>
    </Dialog>
  )
}
