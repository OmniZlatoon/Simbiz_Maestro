import { useState, type FormEvent } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { errorMessage } from '../lib/api.ts'
import {
  createBoost,
  endBoost,
  listBoosts,
  searchBoostTargets,
  updateBoost,
  type BoostRow,
  type BoostTarget,
  type BoostTargetType,
} from '../lib/endpoints.ts'
import { formatDateTime, formatRelative } from '../lib/format.ts'
import { Badge, Button, Card, Dialog, Empty, ErrorNote, FilterSelect, Loading, Note, PageHeader, Pager, SearchBox, Segmented, SelectField, TextArea, TextField, Toolbar } from '../components/ui.tsx'
import { usePageSize } from '../components/use-page-size.ts'
import { useToast } from '../components/toast-context.ts'
import { useDebounced } from './use-debounced.ts'

/**
 * Boosts (DEC-0065, DEC-0066). Staff switch a boost on for a public product,
 * store or reel; boosted items take the Sponsored slots of the discovery
 * feeds. Staff may change or end the boosts staff granted. A boost the vendor
 * paid for is shown but locked: nobody on staff can change or end it.
 */

const TYPE_LABELS: Record<BoostTargetType, string> = { product: 'Product', store: 'Store', post: 'Reel' }
const STATE_LABELS: Record<BoostRow['state'], string> = { live: 'Live', scheduled: 'Scheduled', finished: 'Finished', ended_early: 'Ended early' }
const STATE_TONES: Record<BoostRow['state'], 'success' | 'primary' | 'neutral' | 'warning'> = { live: 'success', scheduled: 'primary', finished: 'neutral', ended_early: 'warning' }
const DAY_MS = 24 * 60 * 60 * 1000

/** ISO → the value of a datetime-local input, in the browser's time zone. */
function toLocalInput(iso: string | Date): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

/** A datetime-local value → ISO (null when empty or invalid). */
function fromLocalInput(value: string): string | null {
  if (value === '') return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

export default function BoostsPage() {
  const [state, setState] = useState<'live' | 'scheduled' | 'past' | 'all'>('live')
  const [targetType, setTargetType] = useState('')
  const [source, setSource] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = usePageSize()
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<BoostRow | null>(null)
  const [ending, setEnding] = useState<BoostRow | null>(null)

  const query = useQuery({
    queryKey: ['boosts', { state, targetType, source, page, pageSize }],
    queryFn: () => listBoosts({ state, target_type: targetType, source, page, limit: pageSize }),
    placeholderData: keepPreviousData,
  })
  const counts = query.data?.counts

  return (
    <div className="page">
      <PageHeader
        title="Boosts"
        description="Boosted products, stores and reels fill the Sponsored slots of the discovery feeds (Home, Explore “For you” and Reels), at most one in every six items, and carry the “Sponsored” label. You can change or end the boosts staff switched on. A boost the vendor paid for can’t be changed or ended here."
        actions={<Button variant="primary" icon="plus" onClick={() => setCreating(true)}>Boost an item</Button>}
      />
      <Toolbar>
        <Segmented
          label="State"
          value={state}
          onChange={(value) => { setState(value); setPage(1) }}
          options={[
            { value: 'live', label: `Live${counts !== undefined ? ` (${counts.live})` : ''}` },
            { value: 'scheduled', label: `Scheduled${counts !== undefined ? ` (${counts.scheduled})` : ''}` },
            { value: 'past', label: 'Past' },
            { value: 'all', label: 'All' },
          ]}
        />
        <FilterSelect label="Item type" value={targetType} onChange={(value) => { setTargetType(value); setPage(1) }} options={[{ value: '', label: 'All items' }, ...Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }))]} />
        <FilterSelect label="Source" value={source} onChange={(value) => { setSource(value); setPage(1) }} options={[{ value: '', label: 'Staff and vendor' }, { value: 'granted', label: 'Switched on by staff' }, { value: 'purchased', label: 'Paid by the vendor' }]} />
      </Toolbar>

      <Card padded={false}>
        {query.isError ? (
          <div className="pad"><ErrorNote error={query.error} onRetry={() => void query.refetch()} /></div>
        ) : query.data === undefined ? (
          <div className="pad"><Loading rows={5} /></div>
        ) : query.data.items.length === 0 ? (
          <Empty icon="megaphone" title={state === 'live' ? 'No live boosts' : state === 'scheduled' ? 'No scheduled boosts' : 'No boosts here'}>
            {state === 'live' ? 'Use “Boost an item” to give a product, store or reel a Sponsored slot.' : undefined}
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table table--rows">
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col">Source</th>
                  <th scope="col">Period</th>
                  <th scope="col">State</th>
                  <th scope="col"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((boost) => (
                  <tr key={boost.id}>
                    <th scope="row">
                      <span className="cell-title">{boost.target_name ?? 'Item no longer exists'}</span>
                      <span className="cell-sub">{TYPE_LABELS[boost.target_type]}{boost.target_type !== 'store' && boost.store.name !== null ? ` · ${boost.store.name}` : ''}</span>
                      {boost.note !== null && <span className="cell-sub">“{boost.note}”</span>}
                    </th>
                    <td>
                      {boost.source === 'purchased'
                        ? <Badge icon="lock">Paid by the vendor</Badge>
                        : <Badge>Switched on by staff</Badge>}
                      {boost.created_by !== null && <span className="cell-sub">by {boost.created_by}</span>}
                    </td>
                    <td>
                      <span className="cell-title">{formatDateTime(boost.starts_at)}</span>
                      <span className="cell-sub">to {formatDateTime(boost.ends_at)}</span>
                    </td>
                    <td>
                      <span className="badges">
                        <Badge tone={STATE_TONES[boost.state]}>{STATE_LABELS[boost.state]}</Badge>
                        {!boost.target_visible && (boost.state === 'live' || boost.state === 'scheduled') && <Badge tone="warning" icon="eye-off">Item hidden: not shown</Badge>}
                      </span>
                      {boost.state === 'ended_early' && boost.ended_at !== null && (
                        <span className="cell-sub">{formatRelative(boost.ended_at)}{boost.ended_by !== null ? ` by ${boost.ended_by}` : ''}</span>
                      )}
                    </td>
                    <td className="actions-cell">
                      {boost.editable ? (
                        <span className="row-actions">
                          <Button size="sm" onClick={() => setEditing(boost)}>{boost.state === 'scheduled' ? 'Change dates' : 'Change end'}</Button>
                          <Button size="sm" variant="ghost" onClick={() => setEnding(boost)}>{boost.state === 'scheduled' ? 'Cancel' : 'End now'}</Button>
                        </span>
                      ) : boost.source === 'purchased' && (boost.state === 'live' || boost.state === 'scheduled') ? (
                        <span className="muted small">Can’t be changed</span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="pad">
              <Pager page={page} totalPages={query.data.total_pages} total={query.data.total} noun="boosts" onPage={setPage} pageSize={pageSize} onPageSize={setPageSize} />
            </div>
          </div>
        )}
      </Card>

      <CreateBoostDialog open={creating} onClose={() => setCreating(false)} />
      <EditBoostDialog boost={editing} onClose={() => setEditing(null)} />
      <EndBoostDialog boost={ending} onClose={() => setEnding(null)} />
    </div>
  )
}

function useRefreshBoosts() {
  const client = useQueryClient()
  return () => void client.invalidateQueries({ queryKey: ['boosts'] })
}

function CreateBoostDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast()
  const refresh = useRefreshBoosts()
  const [type, setType] = useState<BoostTargetType>('product')
  const [search, setSearch] = useState('')
  const [target, setTarget] = useState<BoostTarget | null>(null)
  const [startNow, setStartNow] = useState(true)
  const [startsAt, setStartsAt] = useState(() => toLocalInput(new Date()))
  const [endsAt, setEndsAt] = useState(() => toLocalInput(new Date(Date.now() + 7 * DAY_MS)))
  const [note, setNote] = useState('')
  const q = useDebounced(search.trim())

  const results = useQuery({
    queryKey: ['boost-targets', type, q],
    queryFn: () => searchBoostTargets(type, q),
    enabled: open && target === null && q.length >= 2,
  })

  const reset = () => {
    setSearch('')
    setTarget(null)
    setStartNow(true)
    setStartsAt(toLocalInput(new Date()))
    setEndsAt(toLocalInput(new Date(Date.now() + 7 * DAY_MS)))
    setNote('')
  }

  const mutation = useMutation({
    mutationFn: () => {
      if (target === null) throw new Error('Choose an item to boost.')
      const ends = fromLocalInput(endsAt)
      if (ends === null) throw new Error('Choose when the boost ends.')
      const starts = startNow ? undefined : fromLocalInput(startsAt) ?? undefined
      return createBoost({
        target_type: target.target_type,
        target_id: target.id,
        ends_at: ends,
        ...(starts !== undefined ? { starts_at: starts } : {}),
        ...(note.trim() !== '' ? { note: note.trim() } : {}),
      })
    },
    onSuccess: (boost) => {
      toast.show(boost.state === 'live' ? 'Boost switched on. It takes a Sponsored slot now.' : 'Boost scheduled.')
      refresh()
      reset()
      onClose()
    },
  })

  const setDuration = (days: number) => {
    const base = startNow ? new Date() : new Date(fromLocalInput(startsAt) ?? Date.now())
    setEndsAt(toLocalInput(new Date(base.getTime() + days * DAY_MS)))
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    mutation.mutate()
  }

  const close = () => {
    mutation.reset()
    onClose()
  }

  return (
    <Dialog open={open} title="Boost an item" onClose={close}>
      <form className="stack" onSubmit={submit}>
        <SelectField label="What to boost" value={type} onChange={(event) => { setType(event.target.value as BoostTargetType); setTarget(null) }}>
          <option value="product">A product</option>
          <option value="store">A store</option>
          <option value="post">A reel</option>
        </SelectField>
        {target === null ? (
          <div className="stack">
            <SearchBox label="Find the item" value={search} onChange={setSearch} placeholder={type === 'store' ? 'Store name' : type === 'post' ? 'Words from the caption, or the store name' : 'Product or store name'} />
            {q.length >= 2 && (
              results.isError ? <ErrorNote error={results.error} /> :
              results.data === undefined ? <Loading rows={2} /> :
              results.data.items.length === 0 ? <p className="muted small">No public {TYPE_LABELS[type].toLowerCase()} matches. Only public items can be boosted{type === 'post' ? ', and only posts placed in Reels' : ''}.</p> : (
                <ul className="pick-list">
                  {results.data.items.map((item) => (
                    <li key={item.id}>
                      <button type="button" className="pick-list__item" onClick={() => setTarget(item)}>
                        <span className="cell-title">{item.name}</span>
                        {item.target_type !== 'store' && <span className="cell-sub">{item.store_name}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )
            )}
          </div>
        ) : (
          <Note icon="check">
            <strong>{target.name}</strong>{target.target_type !== 'store' ? ` · ${target.store_name}` : ''}{' '}
            <Button size="sm" variant="ghost" onClick={() => setTarget(null)}>Change</Button>
          </Note>
        )}

        <label className="check">
          <input type="checkbox" checked={startNow} onChange={(event) => setStartNow(event.target.checked)} />
          <span>Start now</span>
        </label>
        {!startNow && <TextField label="Starts" type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} required />}
        <TextField label="Ends" type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} required hint="Your local time. At most 90 days." />
        <div className="row">
          <Button size="sm" variant="ghost" onClick={() => setDuration(3)}>3 days</Button>
          <Button size="sm" variant="ghost" onClick={() => setDuration(7)}>7 days</Button>
        </div>
        <TextArea label="Note (optional)" hint="Why this item is boosted. Kept with the boost." value={note} maxLength={500} rows={2} onChange={(event) => setNote(event.target.value)} />
        {mutation.isError && <Note tone="danger">{errorMessage(mutation.error)}</Note>}
        <div className="row row--end">
          <Button variant="ghost" onClick={close}>Cancel</Button>
          <Button type="submit" variant="primary" busy={mutation.isPending} disabled={target === null}>Switch boost on</Button>
        </div>
      </form>
    </Dialog>
  )
}

function EditBoostDialog({ boost, onClose }: { boost: BoostRow | null; onClose: () => void }) {
  // Remount per boost so the fields start from its current values.
  return boost === null ? null : <EditBoostForm key={boost.id} boost={boost} onClose={onClose} />
}

function EditBoostForm({ boost, onClose }: { boost: BoostRow; onClose: () => void }) {
  const toast = useToast()
  const refresh = useRefreshBoosts()
  const [startsAt, setStartsAt] = useState(() => toLocalInput(boost.starts_at))
  const [endsAt, setEndsAt] = useState(() => toLocalInput(boost.ends_at))
  const [note, setNote] = useState(boost.note ?? '')
  const scheduled = boost.state === 'scheduled'

  const mutation = useMutation({
    mutationFn: () => {
      const ends = fromLocalInput(endsAt)
      if (ends === null) throw new Error('Choose when the boost ends.')
      const starts = scheduled ? fromLocalInput(startsAt) : null
      return updateBoost(boost.id, {
        ends_at: ends,
        ...(starts !== null ? { starts_at: starts } : {}),
        note: note.trim() === '' ? null : note.trim(),
      })
    },
    onSuccess: () => {
      toast.show('Boost updated.')
      refresh()
      onClose()
    },
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    mutation.mutate()
  }

  return (
    <Dialog open title={scheduled ? 'Change boost dates' : 'Change when the boost ends'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <p><strong>{boost.target_name ?? 'Item'}</strong> · {TYPE_LABELS[boost.target_type]}</p>
        {scheduled
          ? <TextField label="Starts" type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} required />
          : <p className="muted small">Live since {formatDateTime(boost.starts_at)}; only its end can change.</p>}
        <TextField label="Ends" type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} required hint="Your local time. At most 90 days from the start." />
        <TextArea label="Note (optional)" value={note} maxLength={500} rows={2} onChange={(event) => setNote(event.target.value)} />
        {mutation.isError && <Note tone="danger">{errorMessage(mutation.error)}</Note>}
        <div className="row row--end">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" busy={mutation.isPending}>Save</Button>
        </div>
      </form>
    </Dialog>
  )
}

function EndBoostDialog({ boost, onClose }: { boost: BoostRow | null; onClose: () => void }) {
  const toast = useToast()
  const refresh = useRefreshBoosts()
  const [reason, setReason] = useState('')
  const mutation = useMutation({
    mutationFn: (target: BoostRow) => endBoost(target.id, reason.trim() === '' ? undefined : reason.trim()),
    onSuccess: (result) => {
      toast.show(result.starts_at > (result.ended_at ?? '') ? 'Boost cancelled.' : 'Boost ended.')
      refresh()
      setReason('')
      onClose()
    },
  })
  const scheduled = boost?.state === 'scheduled'
  const close = () => {
    mutation.reset()
    onClose()
  }
  return (
    <Dialog open={boost !== null} title={scheduled ? 'Cancel this boost' : 'End this boost now'} onClose={close}>
      <form className="stack" onSubmit={(event) => { event.preventDefault(); if (boost !== null) mutation.mutate(boost) }}>
        <p>{scheduled ? 'The boost will not start.' : 'The item leaves the Sponsored slots at once and goes back to its normal place in the feeds.'}</p>
        <TextArea label="Reason (optional)" hint="Kept in the audit log." value={reason} maxLength={500} rows={2} onChange={(event) => setReason(event.target.value)} />
        {mutation.isError && <Note tone="danger">{errorMessage(mutation.error)}</Note>}
        <div className="row row--end">
          <Button variant="ghost" onClick={close}>Keep it</Button>
          <Button type="submit" variant="danger" busy={mutation.isPending}>{scheduled ? 'Cancel boost' : 'End boost'}</Button>
        </div>
      </form>
    </Dialog>
  )
}
