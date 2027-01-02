/**
 * Preview of a term or policy as the web app shows it (DEC-0071). These are
 * the same text rules as frontend/src/features/legal/legal-text.tsx; keep the
 * two in step:
 * - a blank line starts a new paragraph;
 * - lines starting with "- " make a list;
 * - **bold** text;
 * - {{tokens}} take live plan values; {{plans_table}} and {{plan_highlights}}
 *   on a line of their own become blocks.
 * Unknown tokens are marked so staff can fix them before approving.
 */

import { Fragment, type ReactNode } from 'react'
import type { AdminAddOns, AdminPlan, LegalSection } from '../lib/endpoints.ts'

const INLINE = /(\*\*[^*]+\*\*|\{\{\s*[a-z0-9_]+\s*\}\})/g
const fcfa = (value: number | null | undefined) => (typeof value === 'number' ? `${new Intl.NumberFormat('en-US').format(value)} FCFA` : '—')
/** Same wording as the web app: 30 s, 2 min, 2 min 30 s. */
const seconds = (value: number) => (value < 60 ? `${value} s` : value % 60 === 0 ? `${Math.floor(value / 60)} min` : `${Math.floor(value / 60)} min ${value % 60} s`)

function inline(text: string, values: Record<string, string>): ReactNode[] {
  return text.split(INLINE).filter((part) => part !== '').map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={index}>{inline(part.slice(2, -2), values)}</strong>
    const token = /^\{\{\s*([a-z0-9_]+)\s*\}\}$/.exec(part)
    if (token !== null) {
      const value = values[token[1] ?? '']
      return value !== undefined
        ? <mark key={index} className="legal-token" title={`{{${token[1]}}}`}>{value}</mark>
        : <mark key={index} className="legal-token legal-token--unknown" title="Unknown token: it shows as written">{part}</mark>
    }
    return <Fragment key={index}>{part}</Fragment>
  })
}

function tokenValues(plans: AdminPlan[] | undefined, addOns: AdminAddOns | undefined): Record<string, string> {
  const trial = plans?.find((plan) => plan.code === 'trial')
  return {
    trial_days: String(trial?.trial_days ?? 30),
    trial_products: String(trial?.product_spaces ?? 10),
    extra_space_price: fcfa(addOns?.extra_space_price ?? 200),
    extra_space_days: String(addOns?.extra_space_days ?? 30),
    boost_price_3_days: fcfa(addOns?.boost_price_3_days ?? 500),
    boost_price_7_days: fcfa(addOns?.boost_price_7_days ?? 1000),
  }
}

function PlansTable({ plans }: { plans: AdminPlan[] | undefined }) {
  if (plans === undefined) return <p className="muted small">The plan table (loading the live plans…)</p>
  const trial = plans.find((plan) => plan.code === 'trial')
  const paid = plans.filter((plan) => plan.code !== 'trial' && plan.is_active)
  return (
    <div className="table-wrap legal-preview__table">
      <table className="table">
        <thead><tr><th scope="col">Plan</th><th scope="col">Price</th><th scope="col">Product spaces</th><th scope="col">Reels</th></tr></thead>
        <tbody>
          {trial !== undefined && <tr><td>Free trial</td><td>Free, {trial.trial_days ?? 30} days, once</td><td>{trial.product_spaces}</td><td>{trial.reels_per_month} a month, up to {seconds(trial.reel_max_seconds)}</td></tr>}
          {paid.map((plan) => (
            <tr key={plan.code}><td>{plan.name.en}</td><td>{fcfa(plan.price_monthly)} a month or {fcfa(plan.price_weekly)} a week</td><td>{plan.product_spaces}</td><td>{plan.reels_per_month} a month, up to {seconds(plan.reel_max_seconds)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Body({ body, values, plans }: { body: string; values: Record<string, string>; plans: AdminPlan[] | undefined }) {
  const chunks = body.replace(/\r\n/g, '\n').split(/\n\s*\n/).map((chunk) => chunk.trim()).filter((chunk) => chunk !== '')
  const out: ReactNode[] = []
  chunks.forEach((chunk, chunkIndex) => {
    const block = /^\{\{\s*([a-z0-9_]+)\s*\}\}$/.exec(chunk)?.[1]
    if (block === 'plans_table') { out.push(<PlansTable key={chunkIndex} plans={plans} />); return }
    if (block === 'plan_highlights') {
      out.push(<div key={chunkIndex} className="legal-preview__block">The short list of plan terms, filled from the live plans (the same list vendors see in Plan & billing).</div>)
      return
    }
    let paragraph: string[] = []
    let list: string[] = []
    const flush = (key: string) => {
      if (paragraph.length > 0) out.push(<p key={`${key}p`}>{inline(paragraph.join(' '), values)}</p>)
      if (list.length > 0) out.push(<ul key={`${key}l`}>{list.map((item, index) => <li key={index}>{inline(item, values)}</li>)}</ul>)
      paragraph = []
      list = []
    }
    chunk.split('\n').forEach((raw, lineIndex) => {
      const line = raw.trim()
      if (line.startsWith('- ')) {
        if (paragraph.length > 0) flush(`${chunkIndex}-${lineIndex}`)
        list.push(line.slice(2))
      } else if (line !== '') {
        if (list.length > 0) flush(`${chunkIndex}-${lineIndex}`)
        paragraph.push(line)
      }
    })
    flush(`${chunkIndex}-end`)
  })
  return <>{out}</>
}

/** The document as the web app will show it. */
export function LegalPreview({ title, summary, sections, draft, plans, addOns }: {
  title: string
  summary: string | null
  sections: LegalSection[]
  draft: boolean
  plans: AdminPlan[] | undefined
  addOns: AdminAddOns | undefined
}) {
  const values = tokenValues(plans, addOns)
  return (
    <article className="legal-preview">
      {draft && <p className="legal-preview__draft">Draft awaiting final approval</p>}
      <h1>{title.trim() === '' ? 'Untitled' : title}</h1>
      {summary !== null && summary.trim() !== '' && <p className="legal-preview__summary">{summary}</p>}
      {sections.map((section, index) => (
        <section key={index}>
          <h2>{section.heading.trim() === '' ? `Section ${index + 1}` : section.heading}</h2>
          <Body body={section.body} values={values} plans={plans} />
        </section>
      ))}
    </article>
  )
}
