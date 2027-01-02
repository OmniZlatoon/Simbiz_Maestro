import { useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, errorMessage } from '../lib/api.ts'
import {
  createLegalDocument,
  deleteLegalDocument,
  discardLegalDraft,
  getLegalDocument,
  getLegalVersion,
  getPublicPlans,
  hideLegalDocument,
  publishLegalDraft,
  restoreLegalDocument,
  saveLegalDraft,
  updateLegalDocument,
  type LegalAudience,
  type LegalDocumentDetail,
  type LegalSection,
  type LegalVersionSummary,
} from '../lib/endpoints.ts'
import { formatDateTime, formatRelative } from '../lib/format.ts'
import { Badge, Button, Card, Dialog, Empty, ErrorNote, IconButton, Loading, Note, PageHeader, SelectField, TextArea, TextField } from '../components/ui.tsx'
import { useToast } from '../components/toast-context.ts'
import { LegalPreview } from './legal-text.tsx'
import { AUDIENCE_LABELS, LEGAL_TOKENS, SHOWN_LABELS, SHOWN_TONES, slugify } from './legal-tokens.ts'

/**
 * Write, change and approve one term or policy (DEC-0071). Saving keeps a
 * draft: the web app goes on showing the approved version until the draft is
 * approved. Approving sends the time of the draft that was read, so a draft
 * someone else changed meanwhile is not approved unseen.
 */

interface Form {
  title: string
  slug: string
  audience: LegalAudience
  summary: string
  sections: LegalSection[]
  changeNote: string
}

const EMPTY_FORM: Form = { title: '', slug: '', audience: 'everyone', summary: '', sections: [{ heading: '', body: '' }], changeNote: '' }

function formFrom(detail: LegalDocumentDetail): Form {
  const content = detail.draft_content ?? detail.published_content
  return {
    title: content?.title ?? detail.title,
    slug: detail.slug,
    audience: detail.audience,
    summary: content?.summary ?? '',
    sections: content?.sections.map((section) => ({ ...section })) ?? [{ heading: '', body: '' }],
    // A change note belongs to the draft; a new draft starts with none.
    changeNote: detail.draft_content?.change_note ?? '',
  }
}

const VERSION_LABELS: Record<LegalVersionSummary['status'], string> = { draft: 'Draft', published: 'Approved', retired: 'Replaced' }

export default function LegalEditorPage() {
  const { id = 'new' } = useParams()
  const creating = id === 'new'
  const query = useQuery({ queryKey: ['legal', id], queryFn: () => getLegalDocument(id), enabled: !creating })

  if (creating) return <Editor key="new" detail={null} />
  if (query.isError) {
    return (
      <div className="page">
        {query.error instanceof ApiError && query.error.status === 404
          ? <Empty icon="file-text" title="Document not found"><Link to="/legal">Back to Terms & policies</Link></Empty>
          : <ErrorNote error={query.error} onRetry={() => void query.refetch()} />}
      </div>
    )
  }
  if (query.data === undefined) return <div className="page"><Loading rows={6} /></div>
  // Remount when the saved text changes, so the form starts from it.
  return <Editor key={`${query.data.id}:${query.data.draft?.updated_at ?? ''}:${query.data.published?.version ?? 0}`} detail={query.data} />
}

function Editor({ detail }: { detail: LegalDocumentDetail | null }) {
  const navigate = useNavigate()
  const client = useQueryClient()
  const toast = useToast()
  const baseline = useMemo(() => (detail === null ? EMPTY_FORM : formFrom(detail)), [detail])
  const [form, setForm] = useState<Form>(baseline)
  const [slugEdited, setSlugEdited] = useState(detail !== null)
  const [preview, setPreview] = useState(false)
  const [approving, setApproving] = useState(false)
  const [confirm, setConfirm] = useState<'discard' | 'hide' | 'delete' | null>(null)
  const [viewing, setViewing] = useState<number | null>(null)
  const plans = useQuery({ queryKey: ['public-plans'], queryFn: getPublicPlans, staleTime: 5 * 60_000 })

  const dirty = JSON.stringify(form) !== JSON.stringify(baseline)
  const settingsChanged = detail !== null && (form.slug !== detail.slug || form.audience !== detail.audience)
  const nextVersion = detail === null ? 1 : detail.draft?.version ?? (Math.max(0, ...detail.versions.map((version) => version.version)) + 1)

  const update = (changes: Partial<Form>) => setForm((current) => ({ ...current, ...changes }))
  const setSection = (index: number, changes: Partial<LegalSection>) =>
    setForm((current) => ({ ...current, sections: current.sections.map((section, i) => (i === index ? { ...section, ...changes } : section)) }))
  const moveSection = (index: number, by: -1 | 1) => setForm((current) => {
    const sections = [...current.sections]
    const target = index + by
    if (target < 0 || target >= sections.length) return current
    const [moved] = sections.splice(index, 1)
    if (moved !== undefined) sections.splice(target, 0, moved)
    return { ...current, sections }
  })

  const refresh = (next?: LegalDocumentDetail) => {
    if (next !== undefined) client.setQueryData(['legal', next.id], next)
    void client.invalidateQueries({ queryKey: ['legal'] })
  }

  const content = () => ({
    title: form.title.trim(),
    summary: form.summary.trim() === '' ? null : form.summary.trim(),
    sections: form.sections.map((section) => ({ heading: section.heading.trim(), body: section.body.trim() })),
    change_note: form.changeNote.trim() === '' ? null : form.changeNote.trim(),
  })

  const save = useMutation({
    mutationFn: async () => {
      if (detail === null) return createLegalDocument({ ...content(), slug: form.slug.trim(), audience: form.audience })
      let next = detail
      if (settingsChanged) {
        next = await updateLegalDocument(detail.id, {
          ...(form.slug !== detail.slug ? { slug: form.slug.trim() } : {}),
          ...(form.audience !== detail.audience ? { audience: form.audience } : {}),
        })
      }
      const contentChanged = JSON.stringify({ ...form, slug: '', audience: '' }) !== JSON.stringify({ ...baseline, slug: '', audience: '' })
      return contentChanged ? saveLegalDraft(detail.id, content()) : next
    },
    onSuccess: (next) => {
      refresh(next)
      toast.show(detail === null ? 'Document saved as a draft.' : next.draft !== null ? `Draft version ${next.draft.version} saved. The web app is unchanged until you approve it.` : 'Saved.')
      if (detail === null) navigate(`/legal/${next.id}`, { replace: true })
    },
  })

  const publish = useMutation({
    mutationFn: () => {
      const stamp = detail?.draft_content?.updated_at
      if (detail === null || stamp === undefined) throw new Error('Save the draft first.')
      return publishLegalDraft(detail.id, stamp)
    },
    onSuccess: (next) => {
      refresh(next)
      setApproving(false)
      toast.show(`Version ${next.published?.version ?? ''} approved. It is on the web app now.`)
    },
  })

  const act = useMutation({
    mutationFn: async (action: 'discard' | 'hide' | 'restore' | 'delete') => {
      if (detail === null) throw new Error('Nothing to change yet.')
      if (action === 'discard') return discardLegalDraft(detail.id)
      if (action === 'hide') return hideLegalDocument(detail.id)
      if (action === 'restore') return restoreLegalDocument(detail.id)
      await deleteLegalDocument(detail.id)
      return null
    },
    onSuccess: (next, action) => {
      setConfirm(null)
      if (next === null) {
        void client.invalidateQueries({ queryKey: ['legal'] })
        toast.show('Document deleted.')
        navigate('/legal', { replace: true })
        return
      }
      refresh(next)
      toast.show(action === 'discard' ? 'Draft discarded. The approved version is unchanged.' : action === 'hide' ? 'Taken off the web app.' : 'Back on the web app.')
    },
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    save.mutate()
  }

  const canApprove = detail !== null && detail.draft !== null && !dirty
  const replaces = detail?.published?.version

  return (
    <div className="page">
      <PageHeader
        title={detail === null ? 'New term or policy' : detail.title}
        description={detail === null
          ? 'It is saved as a draft and appears on the web app only once you approve it.'
          : (
            <span className="badges">
              <Badge tone={SHOWN_TONES[detail.shown]}>{SHOWN_LABELS[detail.shown]}</Badge>
              {detail.published !== null && <Badge>Approved: version {detail.published.version}</Badge>}
              {detail.draft !== null && <Badge tone="warning">Draft: version {detail.draft.version}</Badge>}
              {detail.system && <Badge icon="lock">Accepted at every checkout</Badge>}
            </span>
          )}
        actions={(
          <>
            <Link to="/legal" className="btn btn--ghost btn--md">All documents</Link>
            <Button icon="eye" onClick={() => setPreview(true)}>Preview</Button>
            {detail !== null && (
              <Button variant="primary" icon="check" disabled={!canApprove} onClick={() => setApproving(true)} title={dirty ? 'Save your changes first' : detail.draft === null ? 'There is no draft to approve' : undefined}>
                Approve and publish
              </Button>
            )}
          </>
        )}
      />

      {detail !== null && detail.draft === null && detail.published !== null && (
        <Note>You are reading the approved version {detail.published.version}. Saving a change starts draft version {nextVersion}; the web app keeps version {detail.published.version} until you approve the draft.</Note>
      )}
      {detail?.shown === 'draft' && (
        <Note tone="warning">The web app shows this draft with a “Draft awaiting final approval” label, because vendors accept these terms at checkout. Approve it to remove the label.</Note>
      )}
      {dirty && detail !== null && <Note tone="warning">You have unsaved changes. Save them before approving.</Note>}

      <form className="legal-editor" onSubmit={submit}>
        <div className="stack">
          <Card title="Document">
            <div className="stack">
              <TextField
                label="Title"
                value={form.title}
                maxLength={120}
                required
                onChange={(event) => {
                  const title = event.target.value
                  update(detail === null && !slugEdited ? { title, slug: slugify(title) } : { title })
                }}
              />
              <div className="grid-2">
                <TextField
                  label="Web address"
                  value={form.slug}
                  maxLength={60}
                  required
                  disabled={detail?.system === true}
                  hint={detail?.system === true ? 'Checkout links here, so it cannot change.' : `Shown at /legal/${form.slug || '…'}`}
                  onChange={(event) => { setSlugEdited(true); update({ slug: event.target.value.toLowerCase() }) }}
                />
                <SelectField label="For" value={form.audience} onChange={(event) => update({ audience: event.target.value as LegalAudience })}>
                  {Object.entries(AUDIENCE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </SelectField>
              </div>
              <TextArea label="Summary (optional)" hint="One or two sentences under the title." value={form.summary} maxLength={600} rows={2} onChange={(event) => update({ summary: event.target.value })} />
            </div>
          </Card>

          <Card title="Sections" subtitle="Each section has a heading and its text. The web app lists the headings on the side.">
            <ol className="legal-sections">
              {form.sections.map((section, index) => (
                <li key={index} className="legal-section">
                  <div className="legal-section__head">
                    <span className="legal-section__num">{index + 1}</span>
                    <div className="legal-section__tools">
                      <IconButton icon="chevron-up" label={`Move section ${index + 1} up`} disabled={index === 0} onClick={() => moveSection(index, -1)} />
                      <IconButton icon="chevron-down" label={`Move section ${index + 1} down`} disabled={index === form.sections.length - 1} onClick={() => moveSection(index, 1)} />
                      <IconButton icon="trash" label={`Remove section ${index + 1}`} disabled={form.sections.length === 1} onClick={() => setForm((current) => ({ ...current, sections: current.sections.filter((_, i) => i !== index) }))} />
                    </div>
                  </div>
                  <TextField label="Heading" value={section.heading} maxLength={120} required onChange={(event) => setSection(index, { heading: event.target.value })} />
                  <TextArea label="Text" value={section.body} maxLength={10_000} rows={6} required onChange={(event) => setSection(index, { body: event.target.value })} />
                </li>
              ))}
            </ol>
            <div className="row">
              <Button icon="plus" disabled={form.sections.length >= 40} onClick={() => update({ sections: [...form.sections, { heading: '', body: '' }] })}>Add a section</Button>
            </div>
          </Card>

          <Card>
            <div className="stack">
              <TextField label="What changed (optional)" hint="Kept in the history and the audit log." value={form.changeNote} maxLength={300} onChange={(event) => update({ changeNote: event.target.value })} />
              {save.isError && <Note tone="danger">{errorMessage(save.error)}</Note>}
              <div className="row row--end">
                {detail !== null && dirty && <Button variant="ghost" onClick={() => setForm(baseline)}>Undo changes</Button>}
                <Button type="submit" variant="primary" busy={save.isPending} disabled={detail !== null && !dirty}>
                  {detail === null ? 'Save as draft' : settingsChanged && JSON.stringify({ ...form, slug: '', audience: '' }) === JSON.stringify({ ...baseline, slug: '', audience: '' }) ? 'Save' : `Save draft (version ${nextVersion})`}
                </Button>
              </div>
            </div>
          </Card>
        </div>

        <aside className="stack legal-editor__aside">

          {detail !== null && (
            <Card title="History" subtitle="Approved versions are kept: vendors accepted them.">
              <ol className="legal-history">
                {detail.versions.map((version) => (
                  <li key={version.version}>
                    <div>
                      <span className="cell-title">Version {version.version} · {VERSION_LABELS[version.status]}</span>
                      <span className="cell-sub">
                        {version.status === 'draft'
                          ? `Saved ${formatRelative(version.updated_at)}${version.updated_by !== null ? ` by ${version.updated_by}` : ''}`
                          : `Approved ${version.published_at !== null ? formatDateTime(version.published_at) : ''}${version.published_by !== null ? ` by ${version.published_by}` : ''}`}
                      </span>
                      {version.change_note !== null && <span className="cell-sub">“{version.change_note}”</span>}
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => setViewing(version.version)}>View</Button>
                  </li>
                ))}
              </ol>
            </Card>
          )}

          {detail !== null && (
            <Card title="Other actions">
              <div className="stack">
                {detail.draft !== null && detail.published !== null && (
                  <Button variant="ghost" icon="x" onClick={() => setConfirm('discard')}>Discard draft {detail.draft.version}</Button>
                )}
                {!detail.system && !detail.hidden && detail.published !== null && (
                  <Button variant="ghost" icon="eye-off" onClick={() => setConfirm('hide')}>Take off the web app</Button>
                )}
                {detail.hidden && <Button variant="ghost" icon="eye" busy={act.isPending} onClick={() => act.mutate('restore')}>Put back on the web app</Button>}
                {detail.deletable && <Button variant="ghost" icon="trash" onClick={() => setConfirm('delete')}>Delete this document</Button>}
                {detail.system && <p className="muted small">Vendors accept these terms at every checkout, so they cannot be hidden or deleted.</p>}
                {!detail.system && !detail.deletable && <p className="muted small">Approved documents are kept. Take it off the web app instead of deleting it.</p>}
                {act.isError && confirm === null && <Note tone="danger">{errorMessage(act.error)}</Note>}
              </div>
            </Card>
          )}
          <Card title="Writing the text" className="legal-help-card">
            <ul className="legal-help">
              <li>Leave a blank line between paragraphs.</li>
              <li>Start a line with <code>- </code> for a list.</li>
              <li>Put <code>**two stars**</code> around words to make them bold.</li>
              <li>Use these to show live values, so the text never disagrees with what is charged:</li>
            </ul>
            <dl className="legal-tokens">
              {LEGAL_TOKENS.map((item) => (
                <div key={item.token}><dt><code>{`{{${item.token}}}`}</code></dt><dd>{item.meaning}</dd></div>
              ))}
            </dl>
          </Card>
        </aside>
      </form>

      <Dialog open={preview} title="Preview" size="lg" onClose={() => setPreview(false)}>
        <LegalPreview
          title={form.title}
          summary={form.summary}
          sections={form.sections}
          draft={detail?.system === true && detail.published === null}
          plans={plans.data?.items}
          addOns={plans.data?.add_ons}
        />
      </Dialog>

      <Dialog open={approving} title={`Approve version ${detail?.draft?.version ?? ''}?`} onClose={() => { publish.reset(); setApproving(false) }}>
        <div className="stack">
          <p>
            It goes on the web app at once{replaces !== undefined ? `, in place of version ${replaces}` : ''}, with no Draft label.
            {detail?.system === true ? ' New checkouts record that vendors accepted this version.' : ''}
          </p>
          <p className="muted small">Approved versions cannot be changed. To change the text later, save a new draft and approve it.</p>
          {publish.isError && <Note tone="danger">{errorMessage(publish.error)}</Note>}
          <div className="row row--end">
            <Button variant="ghost" onClick={() => { publish.reset(); setApproving(false) }}>Cancel</Button>
            <Button variant="primary" icon="check" busy={publish.isPending} onClick={() => publish.mutate()}>Approve and publish</Button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={confirm !== null}
        title={confirm === 'discard' ? 'Discard this draft?' : confirm === 'hide' ? 'Take this document off the web app?' : 'Delete this document?'}
        onClose={() => { act.reset(); setConfirm(null) }}
      >
        <div className="stack">
          <p>
            {confirm === 'discard' ? `Draft version ${detail?.draft?.version ?? ''} is thrown away. The approved version stays on the web app.`
              : confirm === 'hide' ? 'Its page stops showing on the web app. Its versions are kept and you can put it back at any time.'
                : 'It was never approved, so nobody has seen it. This cannot be undone.'}
          </p>
          {act.isError && <Note tone="danger">{errorMessage(act.error)}</Note>}
          <div className="row row--end">
            <Button variant="ghost" onClick={() => { act.reset(); setConfirm(null) }}>Keep it</Button>
            <Button variant="danger" busy={act.isPending} onClick={() => { if (confirm !== null) act.mutate(confirm) }}>
              {confirm === 'discard' ? 'Discard draft' : confirm === 'hide' ? 'Take it off' : 'Delete'}
            </Button>
          </div>
        </div>
      </Dialog>

      {detail !== null && viewing !== null && <VersionDialog id={detail.id} version={viewing} system={detail.system} plans={plans.data} onClose={() => setViewing(null)} />}
    </div>
  )
}

function VersionDialog({ id, version, system, plans, onClose }: {
  id: string
  version: number
  system: boolean
  plans: Awaited<ReturnType<typeof getPublicPlans>> | undefined
  onClose: () => void
}) {
  const query = useQuery({ queryKey: ['legal', id, 'version', version], queryFn: () => getLegalVersion(id, version) })
  return (
    <Dialog open title={`Version ${version}`} size="lg" onClose={onClose}>
      {query.isError ? <ErrorNote error={query.error} /> : query.data === undefined ? <Loading rows={4} /> : (
        <div className="stack">
          <p className="muted small">
            {VERSION_LABELS[query.data.status]}
            {query.data.published_at !== null ? ` · approved ${formatDateTime(query.data.published_at)}${query.data.published_by !== null ? ` by ${query.data.published_by}` : ''}` : ` · saved ${formatDateTime(query.data.updated_at)}`}
            {query.data.retired_at !== null ? ` · replaced ${formatDateTime(query.data.retired_at)}` : ''}
          </p>
          <LegalPreview
            title={query.data.title}
            summary={query.data.summary}
            sections={query.data.sections}
            draft={system && query.data.status === 'draft'}
            plans={plans?.items}
            addOns={plans?.add_ons}
          />
        </div>
      )}
    </Dialog>
  )
}
