/**
 * `/legal/:slug` and `/terms/store-plans`: a term or policy as staff approved
 * it in the admin portal (DEC-0071). The store plan terms are shown with a
 * "Draft" label until a version is approved; an approved version has none.
 * Live plan values fill the {{tokens}} of the text.
 * Layout: a policy-style page with a sticky table of contents on desktop.
 */

import { useMemo, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Icon } from '../../components/icons.tsx'
import { Button } from '../../components/Button.tsx'
import { EmptyState, Skeleton } from '../../components/Feedback.tsx'
import { ApiError } from '../../app/api.ts'
import { billingKeys, fcfa, formatDate, getPlans } from '../billing/billing-api.ts'
import { TermsHighlights } from '../billing/plan-parts.tsx'
import { FALLBACK_PLANS, seconds } from '../billing/plan-utils.ts'
import { AUDIENCE_LABELS, getLegalDocument, legalKeys } from './legal-api.ts'
import { LegalBody, type BlockRenderers, type TokenValues } from './legal-text.tsx'
import { sectionAnchors, usesTokens } from './legal-utils.ts'

export function LegalDocumentPage({ slug: fixedSlug, footer }: { slug?: string; footer?: ReactNode }) {
  const params = useParams()
  const slug = fixedSlug ?? params.slug ?? ''
  const doc = useQuery({ queryKey: legalKeys.document(slug), queryFn: () => getLegalDocument(slug), staleTime: 60_000, retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2 })
  const needsPlans = doc.data !== undefined && usesTokens(doc.data.sections.map((section) => section.body))
  const plans = useQuery({ queryKey: billingKeys.plans, queryFn: getPlans, staleTime: 5 * 60_000, enabled: needsPlans })

  const { values, blocks } = useMemo(() => {
    const items = plans.data?.items ?? FALLBACK_PLANS
    const trial = items.find((plan) => plan.code === 'trial')
    const paid = items.filter((plan) => plan.code !== 'trial')
    const addOns = plans.data?.add_ons
    const tokenValues: TokenValues = {
      trial_days: String(trial?.trial_days ?? 30),
      trial_products: String(trial?.product_spaces ?? 10),
      extra_space_price: addOns ? fcfa(addOns.extra_space_price) : '200 FCFA',
      extra_space_days: String(addOns?.extra_space_days ?? 30),
      boost_price_3_days: addOns ? fcfa(addOns.boost_price_3_days) : '500 FCFA',
      boost_price_7_days: addOns ? fcfa(addOns.boost_price_7_days) : '1,000 FCFA',
    }
    const renderers: BlockRenderers = {
      plan_highlights: () => <div className="terms-page__summary"><TermsHighlights trial={trial} addOns={addOns} /></div>,
      plans_table: () => (
        <div className="table-wrap">
          <table className="g-table">
            <thead><tr><th>Plan</th><th>Price</th><th>Product spaces</th><th>Reels</th></tr></thead>
            <tbody>
              {trial ? <tr><td>Free trial</td><td>Free, {trial.trial_days ?? 30} days, once</td><td>{trial.product_spaces}</td><td>{trial.reels_per_month} a month, up to {seconds(trial.reel_max_seconds)}</td></tr> : null}
              {paid.map((plan) => (
                <tr key={plan.code}>
                  <td>{plan.name.en}</td>
                  <td>{fcfa(plan.price_monthly)} a month or {fcfa(plan.price_weekly)} a week</td>
                  <td>{plan.product_spaces}</td>
                  <td>{plan.reels_per_month} a month, up to {seconds(plan.reel_max_seconds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ),
    }
    return { values: tokenValues, blocks: renderers }
  }, [plans.data])

  if (doc.isError) {
    const missing = doc.error instanceof ApiError && doc.error.status === 404
    return (
      <EmptyState
        icon="file-text"
        title={missing ? 'This page is not available' : 'Couldn’t load this page'}
        description={missing ? 'It may have moved or is not published yet.' : 'Check your connection and try again.'}
        action={missing
          ? <Link to="/legal" className="btn btn--secondary btn--md">See all terms and policies</Link>
          : <Button variant="secondary" onClick={() => void doc.refetch()}>Try again</Button>}
      />
    )
  }

  if (doc.data === undefined) {
    return (
      <article className="terms-page" aria-busy="true">
        <Skeleton style={{ height: 48, width: '60%' }} />
        <Skeleton style={{ height: 20, width: '80%' }} />
        <Skeleton style={{ height: 240 }} />
      </article>
    )
  }

  const data = doc.data
  const anchors = sectionAnchors(data.sections.map((section) => section.heading))
  const draft = data.status === 'draft'

  return (
    <article className="terms-page">
      <header className="terms-page__hero">
        <div className="terms-page__meta">
          <span className="g-chip"><Icon name="file-text" size={16} /> {AUDIENCE_LABELS[data.audience]}</span>
          {draft ? <span className="g-chip g-chip--warn"><Icon name="info" size={16} /> Draft awaiting final approval</span> : null}
        </div>
        <h1>{data.title}</h1>
        {data.summary !== null ? <p>{data.summary}</p> : null}
        <p className="g-footnote">
          Version {data.version}
          {draft ? ` · last changed ${formatDate(data.updated_at)}` : data.published_at !== null ? ` · in effect since ${formatDate(data.published_at)}` : ''}
        </p>
      </header>

      <div className="terms-page__layout">
        {data.sections.length > 1 ? (
          <nav className="terms-toc" aria-label="On this page">
            <p>On this page</p>
            {data.sections.map((section, index) => <a key={anchors[index]} href={`#${anchors[index]}`}>{section.heading}</a>)}
          </nav>
        ) : <span />}

        <div className="terms-page__content">
          {data.sections.map((section, index) => (
            <section key={anchors[index]} id={anchors[index]} aria-labelledby={`${anchors[index]}-title`}>
              <h2 id={`${anchors[index]}-title`}>{section.heading}</h2>
              <LegalBody body={section.body} values={values} blocks={blocks} />
            </section>
          ))}
          {footer !== undefined ? <footer className="terms-page__foot">{footer}</footer> : null}
        </div>
      </div>
    </article>
  )
}

export default function LegalDocumentRoute() {
  return <LegalDocumentPage />
}
