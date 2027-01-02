import { useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { errorMessage } from '../lib/api.ts'
import {
  getBillingPlans,
  listBillingPayments,
  listSubscriptions,
  refreshBillingPayment,
  updateBillingAddOns,
  updateBillingPlan,
  type AdminAddOns,
  type AdminBillingPayment,
  type AdminPlan,
  type BillingPaymentStatus,
} from '../lib/endpoints.ts'
import { formatDateTime } from '../lib/format.ts'
import { PERMISSIONS, useCan } from '../lib/session.ts'
import { Badge, Button, Card, Dialog, Empty, ErrorNote, FilterSelect, Loading, Note, PageHeader, Pager, SearchBox, Segmented, TextField, Toolbar } from '../components/ui.tsx'
import { usePageSize } from '../components/use-page-size.ts'
import { useToast } from '../components/toast-context.ts'
import { useDebounced } from './use-debounced.ts'

/**
 * Store plans and payments (DEC-0067). Admin and Super Admin (billing.view)
 * see vendor trials and plans, and every payment to the platform, and can ask
 * Fapshi again about an open payment. Only the Super Admin (billing.manage)
 * changes plan values and add-on prices; changes apply at once and are
 * audited. Payments can't be edited here: they follow Fapshi.
 */

const STATUS_LABELS: Record<BillingPaymentStatus, string> = { created: 'Waiting', pending: 'Confirming', successful: 'Paid', failed: 'Failed', expired: 'Expired' }
const STATUS_TONES: Record<BillingPaymentStatus, 'success' | 'warning' | 'danger' | 'neutral'> = { created: 'warning', pending: 'warning', successful: 'success', failed: 'danger', expired: 'neutral' }
const PLAN_LABELS: Record<string, string> = { trial: 'Free trial', growth: 'Growth', business: 'Business' }

function fcfa(amount: number | null): string {
  return amount === null ? '—' : `${new Intl.NumberFormat('en-US').format(amount)} FCFA`
}

function purpose(payment: AdminBillingPayment): string {
  const details = payment.details
  if (payment.purpose === 'plan') return `${PLAN_LABELS[String(details.plan_code)] ?? 'Plan'} · ${details.billing === 'weekly' ? 'weekly' : 'monthly'}`
  if (payment.purpose === 'extra_spaces') return `${String(details.quantity)} extra spaces`
  return `Boost · ${String(details.days)} days${typeof details.target_name === 'string' ? ` · ${details.target_name}` : ''}`
}

export default function BillingPage() {
  const [tab, setTab] = useState<'subscriptions' | 'payments' | 'plans'>('subscriptions')
  return (
    <div className="page">
      <PageHeader
        title="Plans & payments"
        description="Every vendor gets a 30-day free trial, then pays for Growth or Business with Mobile Money through Fapshi. A store is hidden while its vendor has no trial or plan; nothing is deleted. These are payments to SiMBBiZ, never shopper payments."
      />
      <Toolbar>
        <Segmented
          label="View"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'subscriptions', label: 'Vendors' },
            { value: 'payments', label: 'Payments' },
            { value: 'plans', label: 'Plans & prices' },
          ]}
        />
      </Toolbar>
      {tab === 'subscriptions' ? <Subscriptions /> : tab === 'payments' ? <Payments /> : <Plans />}
    </div>
  )
}

function Subscriptions() {
  const [state, setState] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = usePageSize()
  const q = useDebounced(search.trim())
  const query = useQuery({
    queryKey: ['billing', 'subscriptions', { state, q, page, pageSize }],
    queryFn: () => listSubscriptions({ state, q, page, limit: pageSize }),
    placeholderData: keepPreviousData,
  })
  return (
    <>
      <Toolbar>
        <SearchBox value={search} onChange={(value) => { setSearch(value); setPage(1) }} placeholder="Business or store name" label="Search vendors" />
        <FilterSelect label="Plan" value={state} onChange={(value) => { setState(value); setPage(1) }} options={[{ value: '', label: 'All vendors' }, { value: 'trial', label: 'On the free trial' }, { value: 'paid', label: 'On a paid plan' }, { value: 'lapsed', label: 'Hidden (no plan)' }]} />
      </Toolbar>
      <Card padded={false}>
        {query.isError ? (
          <div className="pad"><ErrorNote error={query.error} onRetry={() => void query.refetch()} /></div>
        ) : query.data === undefined ? (
          <div className="pad"><Loading rows={5} /></div>
        ) : query.data.items.length === 0 ? (
          <Empty icon="store" title="No vendors here" />
        ) : (
          <div className="table-wrap">
            <table className="table table--rows">
              <thead><tr><th scope="col">Vendor</th><th scope="col">Plan</th><th scope="col">Cover ends</th><th scope="col">Trial ends</th><th scope="col">Paid in total</th></tr></thead>
              <tbody>
                {query.data.items.map((row) => (
                  <tr key={row.vendor_id}>
                    <th scope="row">
                      <span className="cell-title">{row.store_name ?? row.business_name ?? 'No store'}</span>
                      <span className="cell-sub">{row.business_name ?? ''}{row.store_name === null ? ' · store deleted' : ''}</span>
                    </th>
                    <td>
                      {row.state === 'lapsed'
                        ? <Badge tone="warning" icon="eye-off">Hidden: no plan</Badge>
                        : <Badge tone={row.state === 'paid' ? 'success' : 'primary'}>{PLAN_LABELS[row.plan_code ?? ''] ?? row.plan_code}{row.billing === 'weekly' || row.billing === 'monthly' ? ` · ${row.billing}` : ''}</Badge>}
                    </td>
                    <td>
                      {row.ends_at === null ? <span className="muted">—</span> : <><span className="cell-title">{formatDateTime(row.ends_at)}</span><span className="cell-sub">{row.days_left} days left</span></>}
                    </td>
                    <td>{row.trial_ends_at === null ? <span className="muted">—</span> : <><span className="cell-title">{formatDateTime(row.trial_ends_at)}</span>{row.state === 'trial' ? null : <span className="cell-sub">Ended</span>}</>}</td>
                    <td>{fcfa(row.paid_total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="pad">
              <Pager page={page} totalPages={Math.max(1, Math.ceil(query.data.total / pageSize))} total={query.data.total} noun="vendors" onPage={setPage} pageSize={pageSize} onPageSize={setPageSize} />
            </div>
          </div>
        )}
      </Card>
    </>
  )
}

function Payments() {
  const toast = useToast()
  const client = useQueryClient()
  const [status, setStatus] = useState('')
  const [purposeFilter, setPurposeFilter] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = usePageSize()
  const q = useDebounced(search.trim())
  const query = useQuery({
    queryKey: ['billing', 'payments', { status, purposeFilter, q, page, pageSize }],
    queryFn: () => listBillingPayments({ status, purpose: purposeFilter, q, page, limit: pageSize }),
    placeholderData: keepPreviousData,
  })
  const refresh = useMutation({
    mutationFn: (id: string) => refreshBillingPayment(id),
    onSuccess: (result) => {
      toast.show(`Fapshi says: ${STATUS_LABELS[result.payment.status]}`, 'success')
      void client.invalidateQueries({ queryKey: ['billing'] })
    },
    onError: (error) => toast.show(errorMessage(error), 'error'),
  })
  return (
    <>
      <Toolbar>
        <SearchBox value={search} onChange={(value) => { setSearch(value); setPage(1) }} placeholder="Business, store or Fapshi id" label="Search payments" />
        <FilterSelect label="Status" value={status} onChange={(value) => { setStatus(value); setPage(1) }} options={[{ value: '', label: 'All statuses' }, ...Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))]} />
        <FilterSelect label="For" value={purposeFilter} onChange={(value) => { setPurposeFilter(value); setPage(1) }} options={[{ value: '', label: 'Everything' }, { value: 'plan', label: 'Plans' }, { value: 'extra_spaces', label: 'Extra spaces' }, { value: 'boost', label: 'Boosts' }]} />
      </Toolbar>
      <Card padded={false}>
        {query.isError ? (
          <div className="pad"><ErrorNote error={query.error} onRetry={() => void query.refetch()} /></div>
        ) : query.data === undefined ? (
          <div className="pad"><Loading rows={5} /></div>
        ) : query.data.items.length === 0 ? (
          <Empty icon="tag" title="No payments here" />
        ) : (
          <div className="table-wrap">
            <table className="table table--rows">
              <thead><tr><th scope="col">Vendor</th><th scope="col">For</th><th scope="col">Amount</th><th scope="col">Status</th><th scope="col">Started</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>
                {query.data.items.map((payment) => (
                  <tr key={payment.id}>
                    <th scope="row">
                      <span className="cell-title">{payment.store_name ?? payment.business_name ?? 'Vendor'}</span>
                      <span className="cell-sub">Ref {payment.id.slice(0, 8).toUpperCase()}{payment.provider_trans_id !== null ? ` · Fapshi ${payment.provider_trans_id}` : ''}</span>
                    </th>
                    <td>{purpose(payment)}</td>
                    <td>{fcfa(payment.amount)}{payment.medium !== null ? <span className="cell-sub">{payment.medium}</span> : null}</td>
                    <td>
                      <Badge tone={STATUS_TONES[payment.status]}>{STATUS_LABELS[payment.status]}</Badge>
                      {payment.status === 'successful' && payment.fulfilled_at === null ? <span className="cell-sub">Not applied yet</span> : null}
                    </td>
                    <td>{formatDateTime(payment.created_at)}</td>
                    <td className="actions-cell">
                      {payment.status === 'created' || payment.status === 'pending' || (payment.status === 'successful' && payment.fulfilled_at === null) ? (
                        <Button size="sm" busy={refresh.isPending && refresh.variables === payment.id} onClick={() => refresh.mutate(payment.id)}>Check with Fapshi</Button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="pad">
              <Pager page={page} totalPages={Math.max(1, Math.ceil(query.data.total / pageSize))} total={query.data.total} noun="payments" onPage={setPage} pageSize={pageSize} onPageSize={setPageSize} />
            </div>
          </div>
        )}
      </Card>
    </>
  )
}

function Plans() {
  const can = useCan()
  const manage = can(PERMISSIONS.billingManage)
  const query = useQuery({ queryKey: ['billing', 'plans'], queryFn: getBillingPlans })
  const [editing, setEditing] = useState<AdminPlan | null>(null)
  const [editingAddOns, setEditingAddOns] = useState(false)
  if (query.isError) return <ErrorNote error={query.error} onRetry={() => void query.refetch()} />
  if (query.data === undefined) return <Loading rows={4} />
  const data = query.data
  return (
    <>
      {!data.payments_available ? (
        <Note tone="warning">Payments are off: {data.payments_unavailable_reason ?? 'Fapshi is not configured.'} Vendors can see plans but can’t pay yet.</Note>
      ) : null}
      {!manage ? <Note>Only the Super Admin can change plans and prices.</Note> : null}
      <div className="billing-plans">
        {data.items.map((plan) => (
          <Card key={plan.code} title={plan.name.en} actions={manage ? <Button size="sm" icon="edit" onClick={() => setEditing(plan)}>Change</Button> : undefined}>
            <dl className="kv">
              {plan.code === 'trial'
                ? <div className="kv__row"><dt>Length</dt><dd>{plan.trial_days} days, once per vendor</dd></div>
                : <><div className="kv__row"><dt>Monthly</dt><dd>{fcfa(plan.price_monthly)}</dd></div><div className="kv__row"><dt>Weekly</dt><dd>{fcfa(plan.price_weekly)}</dd></div></>}
              <div className="kv__row"><dt>Product spaces</dt><dd>{plan.product_spaces}</dd></div>
              <div className="kv__row"><dt>Reels a month</dt><dd>{plan.reels_per_month}</dd></div>
              <div className="kv__row"><dt>Longest reel</dt><dd>{plan.reel_max_seconds} s</dd></div>
            </dl>
          </Card>
        ))}
        <Card title="Add-ons" actions={manage ? <Button size="sm" icon="edit" onClick={() => setEditingAddOns(true)}>Change</Button> : undefined}>
          <dl className="kv">
            <div className="kv__row"><dt>Extra product space</dt><dd>{fcfa(data.add_ons.extra_space_price)} for {data.add_ons.extra_space_days} days</dd></div>
            <div className="kv__row"><dt>Boost, 3 days</dt><dd>{fcfa(data.add_ons.boost_price_3_days)}</dd></div>
            <div className="kv__row"><dt>Boost, 7 days</dt><dd>{fcfa(data.add_ons.boost_price_7_days)}</dd></div>
          </dl>
        </Card>
      </div>
      <PlanDialog plan={editing} onClose={() => setEditing(null)} />
      <AddOnsDialog open={editingAddOns} addOns={data.add_ons} onClose={() => setEditingAddOns(false)} />
    </>
  )
}

function NumberField({ label, value, onChange, hint }: { label: string; value: string; onChange: (value: string) => void; hint?: string }) {
  return <TextField label={label} type="number" inputMode="numeric" min={0} value={value} onChange={(event) => onChange(event.target.value)} hint={hint} />
}

function PlanDialog({ plan, onClose }: { plan: AdminPlan | null; onClose: () => void }) {
  const toast = useToast()
  const client = useQueryClient()
  const [values, setValues] = useState<Record<string, string>>({})
  const [openFor, setOpenFor] = useState<string | null>(null)
  if (plan !== null && openFor !== plan.code) {
    setOpenFor(plan.code)
    setValues({
      product_spaces: String(plan.product_spaces),
      reels_per_month: String(plan.reels_per_month),
      reel_max_seconds: String(plan.reel_max_seconds),
      ...(plan.code === 'trial'
        ? { trial_days: String(plan.trial_days ?? 30) }
        : { price_monthly: String(plan.price_monthly ?? ''), price_weekly: String(plan.price_weekly ?? '') }),
    })
  }
  const close = () => { setOpenFor(null); onClose() }
  const mutation = useMutation({
    mutationFn: () => {
      if (plan === null) throw new Error('No plan')
      const changes: Record<string, number> = {}
      for (const [key, raw] of Object.entries(values)) {
        const value = Number(raw)
        const before = (plan as unknown as Record<string, unknown>)[key]
        if (raw.trim() !== '' && Number.isInteger(value) && value !== before) changes[key] = value
      }
      if (Object.keys(changes).length === 0) throw new Error('Nothing changed.')
      return updateBillingPlan(plan.code, changes)
    },
    onSuccess: () => {
      toast.show('Plan updated. Product spaces apply at once.', 'success')
      void client.invalidateQueries({ queryKey: ['billing'] })
      close()
    },
    onError: (error) => toast.show(errorMessage(error), 'error'),
  })
  const set = (key: string) => (value: string) => setValues((current) => ({ ...current, [key]: value }))
  return (
    <Dialog
      open={plan !== null}
      title={plan === null ? 'Plan' : `Change ${plan.name.en}`}
      onClose={close}
      footer={<><Button onClick={close}>Cancel</Button><Button variant="primary" busy={mutation.isPending} onClick={() => mutation.mutate()}>Save</Button></>}
    >
      {plan !== null ? (
        <div className="stack">
          <Note tone="warning">Changes apply to every vendor at once. Fewer product spaces pause the newest published products; periods already paid keep their dates. Prices apply to new payments only.</Note>
          {plan.code === 'trial'
            ? <NumberField label="Trial length (days)" value={values.trial_days ?? ''} onChange={set('trial_days')} hint="1 to 90. Applies to vendors created from now on." />
            : <>
                <NumberField label="Monthly price (FCFA)" value={values.price_monthly ?? ''} onChange={set('price_monthly')} hint="At least 100." />
                <NumberField label="Weekly price (FCFA)" value={values.price_weekly ?? ''} onChange={set('price_weekly')} hint="At least 100." />
              </>}
          <NumberField label="Product spaces" value={values.product_spaces ?? ''} onChange={set('product_spaces')} />
          <NumberField label="Reels a month" value={values.reels_per_month ?? ''} onChange={set('reels_per_month')} />
          <NumberField label="Longest reel (seconds)" value={values.reel_max_seconds ?? ''} onChange={set('reel_max_seconds')} hint="10 to 600." />
        </div>
      ) : null}
    </Dialog>
  )
}

function AddOnsDialog({ open, addOns, onClose }: { open: boolean; addOns: AdminAddOns; onClose: () => void }) {
  const toast = useToast()
  const client = useQueryClient()
  const [values, setValues] = useState<Record<keyof AdminAddOns, string> | null>(null)
  if (open && values === null) {
    setValues({
      extra_space_price: String(addOns.extra_space_price),
      extra_space_days: String(addOns.extra_space_days),
      boost_price_3_days: String(addOns.boost_price_3_days),
      boost_price_7_days: String(addOns.boost_price_7_days),
    })
  }
  const close = () => { setValues(null); onClose() }
  const mutation = useMutation({
    mutationFn: () => {
      const changes: Partial<AdminAddOns> = {}
      for (const [key, raw] of Object.entries(values ?? {}) as [keyof AdminAddOns, string][]) {
        const value = Number(raw)
        if (Number.isInteger(value) && value !== addOns[key]) changes[key] = value
      }
      if (Object.keys(changes).length === 0) throw new Error('Nothing changed.')
      return updateBillingAddOns(changes)
    },
    onSuccess: () => {
      toast.show('Add-on prices updated.', 'success')
      void client.invalidateQueries({ queryKey: ['billing'] })
      close()
    },
    onError: (error) => toast.show(errorMessage(error), 'error'),
  })
  const set = (key: keyof AdminAddOns) => (value: string) => setValues((current) => (current === null ? current : { ...current, [key]: value }))
  return (
    <Dialog
      open={open}
      title="Change add-on prices"
      onClose={close}
      footer={<><Button onClick={close}>Cancel</Button><Button variant="primary" busy={mutation.isPending} onClick={() => mutation.mutate()}>Save</Button></>}
    >
      {values !== null ? (
        <div className="stack">
          <NumberField label="Extra product space (FCFA each)" value={values.extra_space_price} onChange={set('extra_space_price')} hint="At least 100." />
          <NumberField label="Extra spaces last (days)" value={values.extra_space_days} onChange={set('extra_space_days')} />
          <NumberField label="Boost, 3 days (FCFA)" value={values.boost_price_3_days} onChange={set('boost_price_3_days')} />
          <NumberField label="Boost, 7 days (FCFA)" value={values.boost_price_7_days} onChange={set('boost_price_7_days')} />
        </div>
      ) : null}
    </Dialog>
  )
}
