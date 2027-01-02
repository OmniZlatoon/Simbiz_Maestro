/**
 * `/legal`: every term and policy the web app shows (DEC-0071), written and
 * approved by staff in the admin portal.
 */

import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Icon } from '../../components/icons.tsx'
import { Button } from '../../components/Button.tsx'
import { EmptyState, Skeleton } from '../../components/Feedback.tsx'
import { formatDate } from '../billing/billing-api.ts'
import { AUDIENCE_LABELS, getLegalDocuments, legalKeys } from './legal-api.ts'

export default function LegalIndexPage() {
  const list = useQuery({ queryKey: legalKeys.list, queryFn: getLegalDocuments, staleTime: 60_000 })

  return (
    <article className="terms-page">
      <header className="terms-page__hero">
        <h1>Terms and policies</h1>
        <p>The rules for using SiMBBiZ, in plain language. SiMBBiZ does not take payments from shoppers: buyers and vendors arrange payment and delivery directly.</p>
      </header>
      {list.isError ? (
        <EmptyState icon="file-text" title="Couldn’t load the terms" description="Check your connection and try again." action={<Button variant="secondary" onClick={() => void list.refetch()}>Try again</Button>} />
      ) : list.data === undefined ? (
        <Skeleton style={{ height: 160 }} />
      ) : list.data.items.length === 0 ? (
        <EmptyState icon="file-text" title="Nothing published yet" />
      ) : (
        <ul className="legal-list">
          {list.data.items.map((item) => (
            <li key={item.slug}>
              <Link to={item.slug === 'store-plans' ? '/terms/store-plans' : `/legal/${item.slug}`} className="legal-list__item">
                <span className="legal-list__icon" aria-hidden="true"><Icon name="file-text" size={20} /></span>
                <span className="legal-list__text">
                  <strong>{item.title}</strong>
                  {item.summary !== null ? <span>{item.summary}</span> : null}
                  <small>
                    {AUDIENCE_LABELS[item.audience]} · Version {item.version}
                    {item.status === 'draft' ? ' · Draft awaiting final approval' : item.published_at !== null ? ` · since ${formatDate(item.published_at)}` : ''}
                  </small>
                </span>
                <Icon name="chevron-right" size={20} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </article>
  )
}
