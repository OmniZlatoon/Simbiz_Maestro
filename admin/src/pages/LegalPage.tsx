import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { listLegalDocuments } from '../lib/endpoints.ts'
import { formatDateTime, formatRelative } from '../lib/format.ts'
import { Badge, Button, Card, Empty, ErrorNote, Loading, PageHeader } from '../components/ui.tsx'
import { AUDIENCE_LABELS, SHOWN_LABELS, SHOWN_TONES } from './legal-tokens.ts'

/**
 * Terms and policies (DEC-0071). Admin and Super Admin write the documents
 * the web app shows at /legal, save drafts and approve them. An approved
 * version is shown with no "Draft" label; a new draft does not change the web
 * app until it is approved. Every change is in the audit log.
 */

export default function LegalPage() {
  const navigate = useNavigate()
  const query = useQuery({ queryKey: ['legal'], queryFn: listLegalDocuments })

  return (
    <div className="page">
      <PageHeader
        title="Terms & policies"
        description="The terms and policies shown on the web app. Write or change one, check the preview, then approve it: the approved version goes live at once with no Draft label. The store plan terms are accepted at every checkout, so they are shown as a draft until a version is approved."
        actions={<Button variant="primary" icon="plus" onClick={() => navigate('/legal/new')}>New document</Button>}
      />
      <Card padded={false}>
        {query.isError ? (
          <div className="pad"><ErrorNote error={query.error} onRetry={() => void query.refetch()} /></div>
        ) : query.data === undefined ? (
          <div className="pad"><Loading rows={4} /></div>
        ) : query.data.items.length === 0 ? (
          <Empty icon="file-text" title="No terms or policies yet">Use “New document” to write the first one.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table table--rows">
              <thead>
                <tr>
                  <th scope="col">Document</th>
                  <th scope="col">For</th>
                  <th scope="col">On the web app</th>
                  <th scope="col">Draft</th>
                  <th scope="col"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {query.data.items.map((doc) => (
                  <tr key={doc.id}>
                    <th scope="row">
                      <Link to={`/legal/${doc.id}`} className="cell-title">{doc.title}</Link>
                      <span className="cell-sub mono">/legal/{doc.slug}</span>
                      {doc.system && <span className="cell-sub">Accepted at every checkout</span>}
                    </th>
                    <td>{AUDIENCE_LABELS[doc.audience]}</td>
                    <td>
                      <Badge tone={SHOWN_TONES[doc.shown]} icon={doc.shown === 'approved' ? 'check' : doc.shown === 'hidden' ? 'eye-off' : undefined}>{SHOWN_LABELS[doc.shown]}</Badge>
                      {doc.published !== null && (
                        <span className="cell-sub">
                          Version {doc.published.version}{doc.published.published_at !== null ? `, approved ${formatDateTime(doc.published.published_at)}` : ''}{doc.published.published_by !== null ? ` by ${doc.published.published_by}` : ''}
                        </span>
                      )}
                    </td>
                    <td>
                      {doc.draft === null ? <span className="muted small">None</span> : (
                        <>
                          <span className="cell-title">Version {doc.draft.version}</span>
                          <span className="cell-sub">Saved {doc.draft.updated_at !== null ? formatRelative(doc.draft.updated_at) : ''}{doc.draft.updated_by !== null ? ` by ${doc.draft.updated_by}` : ''}</span>
                        </>
                      )}
                    </td>
                    <td className="actions-cell">
                      <Button size="sm" onClick={() => navigate(`/legal/${doc.id}`)}>{doc.draft !== null ? 'Review draft' : 'Open'}</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
