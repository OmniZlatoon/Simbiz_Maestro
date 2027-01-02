import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { fetchBillingAnalytics, type BillingAnalytics, type BillingSeriesKey, type KeyAmount } from '../lib/endpoints.ts'
import { formatDateTime, formatNumber, formatRelative } from '../lib/format.ts'
import { PERMISSIONS, useCan } from '../lib/session.ts'
import { BarList, TrendChart, type SeriesSpec } from '../components/charts.tsx'
import { STATUS_COLORS } from '../components/palette.ts'
import { StatTile } from '../components/StatTile.tsx'
import { Button, Card, ErrorNote, Loading, Note } from '../components/ui.tsx'
import { describeAudit } from './audit-text.ts'

/**
 * Analytics → Billing and revenue (billing.view): what vendors paid SiMBBiZ
 * for plans and add-ons, how checkouts went, subscriptions and trials, a
 * snapshot of now and the latest billing audit entries. Aggregates only.
 * Colours: revenue by kind uses palette slots 0–2 in order; payment outcomes
 * use the reserved status colours, always with a legend, tooltip and table.
 */

export type RangeParams = { days?: number; from?: string; to?: string; granularity?: string }

const fcfa = (value: number) => `${formatNumber(value)} FCFA`
const percent = (value: number) => `${formatNumber(Math.round(value * 10) / 10)}%`

const PLAN_NAMES: Record<string, string> = { trial: 'Free trial', growth: 'Growth', business: 'Business' }
const METHOD_NAMES: Record<string, string> = { 'mobile money': 'Mobile Money', 'orange money': 'Orange Money', unknown: 'Not reported' }

function planLabel(key: string): string {
  if (key === 'lapsed') return 'Hidden: no trial or plan'
  if (key === 'trial') return 'Free trial'
  const [code = key, billing] = key.split('_')
  return `${PLAN_NAMES[code] ?? code}${billing !== undefined ? ` · ${billing}` : ''}`
}

function boostLabel(key: string): string {
  const [type = key, days] = key.split('_')
  return `${type.charAt(0).toUpperCase()}${type.slice(1)} · ${days ?? '?'} days`
}

const toItems = (rows: KeyAmount[], label: (key: string) => string, hint: (row: KeyAmount) => string) =>
  rows.map((row) => ({ key: row.key, label: label(row.key), value: row.amount, hint: hint(row) }))

function csvFor(data: BillingAnalytics): string {
  const keys = Object.keys(data.series) as BillingSeriesKey[]
  const rows = [['period_start_utc', ...keys].join(',')]
  data.buckets.forEach((bucket, index) => rows.push([bucket, ...keys.map((key) => String(data.series[key][index] ?? 0))].join(',')))
  return `${rows.join('\r\n')}\r\n`
}

function successRate(totals: BillingAnalytics['totals']): number | null {
  const settled = totals.checkouts_successful + totals.checkouts_unsuccessful
  return settled === 0 ? null : (totals.checkouts_successful / settled) * 100
}

export function BillingAnalyticsSection({ params }: { params: RangeParams }) {
  const can = useCan()
  const query = useQuery({
    queryKey: ['billing-analytics', params],
    queryFn: () => fetchBillingAnalytics(params),
    placeholderData: keepPreviousData,
  })
  const data = query.data

  const revenueTrend = useMemo(() => {
    if (data === undefined) return []
    return data.buckets.map((_, index) => (data.series.revenue_plan[index] ?? 0) + (data.series.revenue_extra_spaces[index] ?? 0) + (data.series.revenue_boost[index] ?? 0))
  }, [data])

  const download = () => {
    if (data === undefined) return
    const url = URL.createObjectURL(new Blob([csvFor(data)], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `simbiz-billing-${data.range.from}-to-${data.range.to}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const s = (key: BillingSeriesKey) => data?.series[key] ?? []
  const spec = (key: BillingSeriesKey, label: string, slot: number, color?: string): SeriesSpec => ({ key, label, slot, values: s(key), ...(color !== undefined ? { color } : {}) })
  const rate = data === undefined ? null : successRate(data.totals)

  return (
    <section className="analytics-section" aria-labelledby="billing-analytics-title">
      <header className="analytics-section__head">
        <div>
          <h2 id="billing-analytics-title" className="analytics-section__title">Billing and revenue</h2>
          <p className="analytics-section__desc">
            What vendors paid SiMBBiZ for store plans and add-ons, through Fapshi. Amounts are FCFA. Shoppers never pay through SiMBBiZ.
          </p>
        </div>
        <div className="page-header__actions">
          <Button icon="external" size="sm" onClick={download} disabled={data === undefined}>Download billing CSV</Button>
          <Link to="/billing" className="btn btn--ghost btn--sm">Plans &amp; payments</Link>
        </div>
      </header>

      {query.isError && <ErrorNote error={query.error} onRetry={() => void query.refetch()} />}
      {data === undefined ? (
        query.isPending ? <Loading rows={6} /> : null
      ) : (
        <>
          <div className="stat-grid">
            <StatTile label="Revenue (FCFA)" value={data.totals.revenue} previous={data.previous.revenue} trend={revenueTrend} slot={0} hint={data.definitions.revenue} />
            <StatTile label="Plans (FCFA)" value={data.totals.revenue_plan} previous={data.previous.revenue_plan} trend={s('revenue_plan')} slot={0} hint="Growth and Business plans, weekly and monthly" />
            <StatTile
              label="Add-ons (FCFA)"
              value={data.totals.revenue_extra_spaces + data.totals.revenue_boost}
              previous={data.previous.revenue_extra_spaces + data.previous.revenue_boost}
              trend={s('revenue_extra_spaces').map((value, index) => value + (s('revenue_boost')[index] ?? 0))}
              slot={1}
              hint="Extra product spaces and boosts"
            />
            <StatTile label="Paying vendors" value={data.totals.paying_vendors} previous={data.previous.paying_vendors} slot={5} hint={data.definitions.paying_vendors} />
          </div>

          <div className="stat-grid stat-grid--compact">
            {[
              ['Successful payments', formatNumber(data.totals.successful_payments), undefined],
              ['Checkout success', rate === null ? '—' : percent(rate), data.definitions.success_rate],
              ['Plans bought', formatNumber(data.totals.plan_purchases), undefined],
              ['Extra spaces sold', formatNumber(data.totals.extra_spaces_sold), 'Product spaces bought on top of a plan'],
              ['Boosts sold', formatNumber(data.totals.boosts_sold), 'Boosts vendors paid for (not staff grants)'],
              ['Trials started', formatNumber(data.totals.trials_started), data.definitions.trials_started],
            ].map(([label, value, hint]) => (
              <div className="stat" key={label}>
                <p className="stat__label" title={hint}>{label}</p>
                <p className="stat__value">{value}</p>
              </div>
            ))}
          </div>

          {data.snapshot.unapplied_payments > 0 && (
            <Note tone="warning">
              {formatNumber(data.snapshot.unapplied_payments)} confirmed payment{data.snapshot.unapplied_payments === 1 ? ' has' : 's have'} not been applied yet. The upkeep job retries every minute; you can also check them in <Link to="/billing">Plans &amp; payments</Link>.
            </Note>
          )}

          <TrendChart
            title="Revenue"
            subtitle="By what was bought, when the payment was confirmed (FCFA)"
            buckets={data.buckets}
            granularity={data.range.granularity}
            kind="stacked"
            height={300}
            format={fcfa}
            series={[spec('revenue_plan', 'Plans', 0), spec('revenue_extra_spaces', 'Extra spaces', 1), spec('revenue_boost', 'Boosts', 2)]}
            footnote={data.definitions.revenue}
          />

          <div className="grid-2">
            <TrendChart
              title="Checkouts"
              subtitle="Payments started, by what happened to them"
              buckets={data.buckets}
              granularity={data.range.granularity}
              kind="stacked"
              series={[
                spec('payments_successful', 'Successful', 0, STATUS_COLORS.good),
                spec('payments_open', 'Waiting for approval', 1, STATUS_COLORS.warning),
                spec('payments_expired', 'Expired', 2, STATUS_COLORS.serious),
                spec('payments_failed', 'Failed', 3, STATUS_COLORS.critical),
              ]}
              footnote={data.definitions.checkouts}
            />
            <TrendChart
              title="Subscriptions"
              subtitle="Paid plans bought, by plan"
              buckets={data.buckets}
              granularity={data.range.granularity}
              kind="bars"
              series={[spec('plans_growth', 'Growth', 0), spec('plans_business', 'Business', 1)]}
              footnote="Each payment for a plan counts once: new plans, renewals and upgrades."
            />
          </div>

          <div className="grid-3">
            <Card title="Vendors by plan" subtitle="Right now">
              <BarList
                items={data.snapshot.vendors_by_plan.map((row) => ({ key: row.key, label: planLabel(row.key), value: row.count }))}
                slot={6}
                empty="No vendors yet."
              />
            </Card>
            <Card title="Plan revenue" subtitle="By plan and billing, in the period">
              <BarList items={toItems(data.breakdowns.revenue_by_plan, planLabel, (row) => `${formatNumber(row.count)} payments`)} slot={0} format={fcfa} empty="No plan payments in this period." />
            </Card>
            <Card title="Payment methods" subtitle="Revenue by how vendors paid">
              <BarList items={toItems(data.breakdowns.revenue_by_method, (key) => METHOD_NAMES[key] ?? key, (row) => `${formatNumber(row.count)} payments`)} slot={0} format={fcfa} empty="No payments in this period." />
            </Card>
            <Card title="Boosts sold" subtitle="By what was boosted and for how long">
              <BarList items={toItems(data.breakdowns.boosts_by_kind, boostLabel, (row) => `${formatNumber(row.count)} boosts`)} slot={2} format={fcfa} empty="No boosts sold in this period." />
            </Card>
            <Card title="Running now" subtitle="Add-ons and payments at this moment">
              <ul className="plain-list">
                <li><span>Extra spaces in use</span><strong>{formatNumber(data.snapshot.extra_spaces_live)}</strong></li>
                <li><span>Paid boosts running</span><strong>{formatNumber(data.snapshot.purchased_boosts_live)}</strong></li>
                <li><span>Staff-granted boosts running</span><strong>{formatNumber(data.snapshot.granted_boosts_live)}</strong></li>
                <li><span>Payments waiting for approval</span><strong>{formatNumber(data.snapshot.open_payments)}</strong></li>
                <li><span>Hidden stores (no trial or plan)</span><strong>{formatNumber(data.snapshot.lapsed)}</strong></li>
              </ul>
            </Card>
            <Card
              title="Billing activity"
              subtitle="Latest entries in the audit log"
              actions={can(PERMISSIONS.audit) ? <Link to="/audit?action=billing." className="btn btn--ghost btn--sm">Audit log</Link> : undefined}
            >
              {data.recent_activity.length === 0 ? (
                <p className="muted small">No billing activity yet.</p>
              ) : (
                <ul className="activity">
                  {data.recent_activity.map((entry) => (
                    <li key={entry.id}>
                      <span className="activity__dot" aria-hidden="true" />
                      <div>
                        <p>{describeAudit(entry)}</p>
                        <p className="muted small"><time dateTime={entry.created_at} title={formatDateTime(entry.created_at)}>{formatRelative(entry.created_at)}</time> · {entry.actor_name ?? 'System'}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </section>
  )
}
