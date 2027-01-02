import assert from 'node:assert/strict'
import { once } from 'node:events'
import test, { after, before } from 'node:test'
import { resolveTestDatabaseUrl as resolveDatabaseUrl } from './support/database.mjs'
import { adminTokenFor } from './support/admin-session.mjs'
import { createApp } from '../dist/app.js'
import { loadConfig } from '../dist/platform/config/config.js'
import { createDatabasePool } from '../dist/platform/database/pool.js'

/**
 * Terms and policies (DEC-0071): Admin and Super Admin write, approve, hide and
 * delete documents in the portal; the web app shows the approved version, and
 * the store plan terms as a labelled draft until a version is approved.
 */

const TEST_JWT_SECRET = 'legal-test-jwt-secret'

let pool
let server
let baseUrl
let seq = 0

async function api(method, path, { token, body } = {}) {
  const headers = { 'content-type': 'application/json' }
  if (token !== undefined) headers.authorization = `Bearer ${token}`
  const response = await fetch(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await response.text()
  let json = null
  try { json = JSON.parse(text) } catch { /* empty */ }
  return { status: response.status, body: json }
}

function dbTest(name, fn) {
  test(name, async (t) => {
    if (baseUrl === undefined) {
      t.skip('test database is not reachable')
      return
    }
    await fn(t)
  })
}

async function staff(role) {
  seq += 1
  const inserted = await pool.query('INSERT INTO users (email, display_name) VALUES ($1, $2) RETURNING id', [`t33-${role}-${Date.now()}-${seq}@example.test`, `T33 Staff ${seq}`])
  const id = inserted.rows[0].id
  await pool.query('INSERT INTO user_roles (user_id, role_key, granted_by) VALUES ($1, $2, $1)', [id, role])
  return { id, token: await adminTokenFor(pool, TEST_JWT_SECRET, id) }
}

/** Puts the store plan terms back to their migration state: version 1, a draft. */
async function resetStorePlanTerms() {
  const doc = await pool.query(`SELECT id FROM legal_documents WHERE slug = 'store-plans'`)
  const id = doc.rows[0]?.id
  if (id === undefined) return
  await pool.query('DELETE FROM legal_document_versions WHERE document_id = $1 AND number > 1', [id])
  await pool.query(
    `UPDATE legal_document_versions SET status = 'draft', published_at = NULL, published_by = NULL, retired_at = NULL WHERE document_id = $1 AND number = 1`,
    [id],
  )
}

const sections = (text) => [
  { heading: 'What we collect', body: `${text}\n\n- Your name\n- Your **email**` },
  { heading: 'How long we keep it', body: 'As long as your account is open.' },
]

before(async () => {
  pool = createDatabasePool(resolveDatabaseUrl())
  try {
    await pool.query('SELECT 1')
  } catch {
    await pool.end()
    pool = undefined
    return
  }
  await resetStorePlanTerms()
  const config = loadConfig({ DATABASE_URL: resolveDatabaseUrl(), JWT_SECRET: TEST_JWT_SECRET, NODE_ENV: 'test' })
  server = createApp({ async checkDatabase() {} }, { pool, config }).listen(0)
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  if (server !== undefined) {
    server.close()
    await once(server, 'close')
  }
  if (pool !== undefined) {
    await pool.query(`DELETE FROM legal_documents WHERE slug LIKE 't33-%'`)
    await resetStorePlanTerms()
    await pool.end()
  }
})

dbTest('legal: the store plan terms are a labelled draft until approved, then checkout records the approved version', async () => {
  const shown = await api('GET', '/api/v1/legal/store-plans')
  assert.equal(shown.status, 200, JSON.stringify(shown.body))
  assert.equal(shown.body.status, 'draft')
  assert.equal(shown.body.version, 1)
  assert.equal(shown.body.title, 'Store plan terms')
  assert.equal(shown.body.sections.length, 9)
  assert.match(shown.body.sections[2].body, /\{\{trial_days\}\}/)
  let plans = await api('GET', '/api/v1/plans')
  assert.equal(plans.body.terms_version, 'v1-draft')
  assert.equal(plans.body.terms_approved, false)

  const moderator = await staff('moderator')
  assert.equal((await api('GET', '/api/v1/admin/legal', { token: moderator.token })).status, 403)

  const admin = await staff('admin')
  const list = await api('GET', '/api/v1/admin/legal', { token: admin.token })
  assert.equal(list.status, 200)
  const terms = list.body.items.find((item) => item.slug === 'store-plans')
  assert.equal(terms.shown, 'draft')
  assert.equal(terms.system, true)
  assert.equal(terms.deletable, false)

  // The platform needs this document: no hiding, deleting or moving it.
  assert.equal((await api('POST', `/api/v1/admin/legal/${terms.id}/hide`, { token: admin.token })).body.error.code, 'SYSTEM_DOCUMENT')
  assert.equal((await api('DELETE', `/api/v1/admin/legal/${terms.id}`, { token: admin.token })).body.error.code, 'SYSTEM_DOCUMENT')
  assert.equal((await api('PATCH', `/api/v1/admin/legal/${terms.id}`, { token: admin.token, body: { slug: 'plan-terms' } })).body.error.code, 'SYSTEM_DOCUMENT')

  const detail = await api('GET', `/api/v1/admin/legal/${terms.id}`, { token: admin.token })
  assert.equal(detail.body.draft_content.version, 1)
  const approved = await api('POST', `/api/v1/admin/legal/${terms.id}/publish`, { token: admin.token, body: { draft_updated_at: detail.body.draft_content.updated_at } })
  assert.equal(approved.status, 200, JSON.stringify(approved.body))
  assert.equal(approved.body.shown, 'approved')
  assert.equal(approved.body.published.published_by, 'T33 Staff ' + String(seq))

  const live = await api('GET', '/api/v1/legal/store-plans')
  assert.equal(live.body.status, 'approved')
  assert.ok(live.body.published_at !== null)
  plans = await api('GET', '/api/v1/plans')
  assert.equal(plans.body.terms_version, 'v1')
  assert.equal(plans.body.terms_approved, true)

  const audit = await pool.query(`SELECT actor_user_id, metadata FROM audit_log WHERE action = 'legal.published' AND target_id = $1 ORDER BY created_at DESC LIMIT 1`, [terms.id])
  assert.equal(audit.rows[0].actor_user_id, admin.id)
  assert.equal(audit.rows[0].metadata.slug, 'store-plans')
  assert.equal(audit.rows[0].metadata.version, 1)
})

dbTest('legal: staff create, edit, approve, hide and delete documents; versions are kept and audited', async () => {
  const admin = await staff('super_admin')
  const slug = `t33-privacy-${Date.now()}`

  // Validation.
  assert.equal((await api('POST', '/api/v1/admin/legal', { token: admin.token, body: { slug: 'Bad Slug', title: 'X', sections: sections('a') } })).status, 400)
  assert.equal((await api('POST', '/api/v1/admin/legal', { token: admin.token, body: { slug, title: 'Privacy', sections: [] } })).status, 400)
  assert.equal((await api('POST', '/api/v1/admin/legal', { token: admin.token, body: { slug, title: 'Privacy', sections: [{ heading: 'Empty', body: '  ' }] } })).status, 400)

  const created = await api('POST', '/api/v1/admin/legal', {
    token: admin.token,
    body: { slug, audience: 'everyone', title: 'Privacy policy', summary: 'How we use your data.', sections: sections('First text.'), change_note: 'First draft' },
  })
  assert.equal(created.status, 201, JSON.stringify(created.body))
  const id = created.body.id
  assert.equal(created.body.shown, 'not_shown')
  assert.equal(created.body.deletable, true)
  assert.equal((await api('POST', '/api/v1/admin/legal', { token: admin.token, body: { slug, title: 'Again', sections: sections('b') } })).body.error.code, 'SLUG_TAKEN')
  // A draft that was never approved is not on the web app.
  assert.equal((await api('GET', `/api/v1/legal/${slug}`)).status, 404)
  assert.equal((await api('DELETE', `/api/v1/admin/legal/${id}/draft`, { token: admin.token })).body.error.code, 'ONLY_VERSION')

  // Save, then approve only the text that was read.
  const saved = await api('PUT', `/api/v1/admin/legal/${id}/draft`, { token: admin.token, body: { title: 'Privacy policy', summary: null, sections: sections('Second text.') } })
  assert.equal(saved.status, 200)
  assert.equal(saved.body.draft_content.version, 1)
  const stale = await api('POST', `/api/v1/admin/legal/${id}/publish`, { token: admin.token, body: { draft_updated_at: created.body.draft_content.updated_at } })
  assert.equal(stale.body.error.code, 'DRAFT_CHANGED')
  const published = await api('POST', `/api/v1/admin/legal/${id}/publish`, { token: admin.token, body: { draft_updated_at: saved.body.draft_content.updated_at } })
  assert.equal(published.status, 200)
  assert.equal(published.body.shown, 'approved')
  assert.equal(published.body.deletable, false)
  let shown = await api('GET', `/api/v1/legal/${slug}`)
  assert.equal(shown.body.status, 'approved')
  assert.match(shown.body.sections[0].body, /Second text/)
  assert.ok((await api('GET', '/api/v1/legal')).body.items.some((item) => item.slug === slug && item.sections === undefined))

  // A new draft does not change the web app until it is approved.
  const draft2 = await api('PUT', `/api/v1/admin/legal/${id}/draft`, { token: admin.token, body: { title: 'Privacy policy', sections: sections('Third text.'), change_note: 'Shorter' } })
  assert.equal(draft2.body.draft_content.version, 2)
  shown = await api('GET', `/api/v1/legal/${slug}`)
  assert.equal(shown.body.version, 1)
  assert.match(shown.body.sections[0].body, /Second text/)
  await api('POST', `/api/v1/admin/legal/${id}/publish`, { token: admin.token, body: { draft_updated_at: draft2.body.draft_content.updated_at } })
  shown = await api('GET', `/api/v1/legal/${slug}`)
  assert.equal(shown.body.version, 2)
  const history = await api('GET', `/api/v1/admin/legal/${id}`, { token: admin.token })
  assert.deepEqual(history.body.versions.map((version) => [version.version, version.status]), [[2, 'published'], [1, 'retired']])
  const old = await api('GET', `/api/v1/admin/legal/${id}/versions/1`, { token: admin.token })
  assert.match(old.body.sections[0].body, /Second text/)

  // Discarding a draft keeps the approved version.
  await api('PUT', `/api/v1/admin/legal/${id}/draft`, { token: admin.token, body: { title: 'Privacy policy', sections: sections('Fourth.') } })
  const discarded = await api('DELETE', `/api/v1/admin/legal/${id}/draft`, { token: admin.token })
  assert.equal(discarded.status, 200)
  assert.equal(discarded.body.draft, null)
  assert.equal(discarded.body.published.version, 2)

  // Audience and address.
  const moved = await api('PATCH', `/api/v1/admin/legal/${id}`, { token: admin.token, body: { slug: `${slug}-v2`, audience: 'shoppers' } })
  assert.equal(moved.body.slug, `${slug}-v2`)
  assert.equal(moved.body.audience, 'shoppers')
  assert.equal((await api('GET', `/api/v1/legal/${slug}-v2`)).status, 200)

  // Published documents are hidden, not deleted.
  assert.equal((await api('DELETE', `/api/v1/admin/legal/${id}`, { token: admin.token })).body.error.code, 'WAS_PUBLISHED')
  const hidden = await api('POST', `/api/v1/admin/legal/${id}/hide`, { token: admin.token })
  assert.equal(hidden.body.shown, 'hidden')
  assert.equal((await api('GET', `/api/v1/legal/${slug}-v2`)).status, 404)
  const restored = await api('POST', `/api/v1/admin/legal/${id}/restore`, { token: admin.token })
  assert.equal(restored.body.shown, 'approved')

  // A document never published can be deleted.
  const scratch = await api('POST', '/api/v1/admin/legal', { token: admin.token, body: { slug: `${slug}-scratch`, title: 'Scratch', sections: sections('x') } })
  assert.equal((await api('DELETE', `/api/v1/admin/legal/${scratch.body.id}`, { token: admin.token })).status, 204)
  assert.equal((await api('GET', `/api/v1/admin/legal/${scratch.body.id}`, { token: admin.token })).status, 404)

  const actions = await pool.query(
    `SELECT action, actor_user_id, metadata FROM audit_log WHERE target_id = ANY($1::uuid[]) AND action LIKE 'legal.%' ORDER BY created_at`,
    [[id, scratch.body.id]],
  )
  const names = actions.rows.map((row) => row.action)
  for (const action of ['legal.document_created', 'legal.draft_saved', 'legal.published', 'legal.draft_discarded', 'legal.document_changed', 'legal.document_hidden', 'legal.document_restored', 'legal.document_deleted']) {
    assert.ok(names.includes(action), `missing ${action}`)
  }
  assert.equal(names.filter((name) => name === 'legal.published').length, 2)
  assert.ok(actions.rows.every((row) => row.actor_user_id === admin.id))
  // Metadata holds the facts of the change, never the document text.
  assert.ok(actions.rows.every((row) => row.metadata.sections === undefined || typeof row.metadata.sections === 'number'))
  assert.ok(!JSON.stringify(actions.rows).includes('Second text'))
})
