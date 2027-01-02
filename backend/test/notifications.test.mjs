import assert from 'node:assert/strict'
import { once } from 'node:events'
import test, { after, before } from 'node:test'
import { resolveTestDatabaseUrl as resolveDatabaseUrl } from './support/database.mjs'
import { createApp } from '../dist/app.js'
import { loadConfig } from '../dist/platform/config/config.js'
import { createDatabasePool } from '../dist/platform/database/pool.js'
import { insertNotification } from '../dist/platform/notifications.js'
import { runNotificationEmails } from '../dist/platform/jobs/notification-emails.js'

/**
 * Notifications by app and by email (DEC-0075): channel preferences, the
 * Notifications page list (10 a page, tabs), choosing and deleting, links to
 * things that are gone, and the notification email job.
 */

const TEST_JWT_SECRET = 'notifications-test-jwt-secret'
let pool
let server
let baseUrl
let seq = 0

async function api(method, urlPath, { token, body } = {}) {
  const headers = { 'content-type': 'application/json' }
  if (token !== undefined) headers.authorization = `Bearer ${token}`
  const response = await fetch(`${baseUrl}${urlPath}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await response.text()
  let json = null
  try { json = JSON.parse(text) } catch { /* empty */ }
  return { status: response.status, body: json }
}

async function register(label) {
  seq += 1
  const email = `t75-${label}-${Date.now()}-${seq}@example.test`
  const response = await api('POST', '/api/v1/auth/register', { body: { email, password: 'Str0ngPassw0rd!', display_name: `Ama ${label}`, locale: 'en' } })
  assert.equal(response.status, 201, JSON.stringify(response.body))
  return { email, user: response.body.user, token: response.body.tokens.access_token }
}

function notice(userId, type, extra = {}) {
  seq += 1
  return insertNotification(pool, {
    userId,
    type,
    title: { en: `Notice ${seq}`, fr: `Avis ${seq}` },
    body: { en: 'Something happened.', fr: 'Quelque chose est arrivé.' },
    link: '/vendor',
    dedupeSeed: `t75:${seq}:${Date.now()}`,
    ...extra,
  })
}

async function rows(userId) {
  const result = await pool.query(
    `SELECT id, type, in_app, email_state, link FROM notifications WHERE user_id = $1 ORDER BY created_at, id`,
    [userId],
  )
  return result.rows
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

before(async () => {
  pool = createDatabasePool(resolveDatabaseUrl())
  try {
    await pool.query('SELECT 1')
  } catch {
    await pool.end()
    pool = undefined
    return
  }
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
  if (pool !== undefined) await pool.end()
})

dbTest('channels: in-app and email are chosen apart, per type; frequent types start without email', async () => {
  const { user, token } = await register('channels')
  const prefs = await api('GET', '/api/v1/users/me/notification-preferences', { token })
  assert.equal(prefs.status, 200, JSON.stringify(prefs.body))
  assert.equal(prefs.body.preferences.in_app, true)
  assert.equal(prefs.body.preferences.email, true)
  assert.ok(prefs.body.preferences.email_disabled_types.includes('store.new_product'))
  assert.ok(!prefs.body.preferences.email_disabled_types.includes('comment.reply_created'))
  // A shopper sees the groups for everyone; store and staff groups need those roles.
  assert.deepEqual(prefs.body.groups.map((group) => group.key), ['new_products', 'store_posts', 'replies'])
  assert.equal(prefs.body.email_available, false)

  await notice(user.id, 'comment.reply_created')
  await notice(user.id, 'store.new_product')
  let stored = await rows(user.id)
  assert.deepEqual(stored.map((row) => [row.type, row.in_app, row.email_state]), [
    ['comment.reply_created', true, 'pending'],
    ['store.new_product', true, 'skipped'],
  ])

  // Replies by email only; new products in neither channel.
  const saved = await api('PUT', '/api/v1/users/me/notification-preferences', {
    token,
    body: { disabled_types: ['comment.reply_created', 'store.new_product'], email_disabled_types: ['store.new_product'] },
  })
  assert.equal(saved.status, 200, JSON.stringify(saved.body))
  assert.equal(saved.body.preferences.email, true)
  await notice(user.id, 'comment.reply_created')
  await notice(user.id, 'store.new_product')
  stored = await rows(user.id)
  assert.equal(stored.length, 3)
  assert.deepEqual([stored[2].type, stored[2].in_app, stored[2].email_state], ['comment.reply_created', false, 'pending'])
  // The email-only notice is not on the page.
  const list = await api('GET', '/api/v1/notifications', { token })
  assert.equal(list.body.pagination.total, 2)
  assert.equal(list.body.unread_count, 2)

  // Email off for everything: nothing is queued for email.
  assert.equal((await api('PUT', '/api/v1/users/me/notification-preferences', { token, body: { email: false, disabled_types: [] } })).status, 200)
  await notice(user.id, 'comment.reply_created')
  stored = await rows(user.id)
  assert.deepEqual([stored[3].in_app, stored[3].email_state], [true, 'skipped'])

  assert.equal((await api('PUT', '/api/v1/users/me/notification-preferences', { token, body: { email: 'yes' } })).status, 400)
  assert.equal((await api('PUT', '/api/v1/users/me/notification-preferences', { token, body: { email_disabled_types: [''] } })).status, 400)
})

dbTest('the Notifications page: 10 a page, tabs, choosing, marking, deleting; gone links are dropped', async () => {
  const { user, token } = await register('page')
  const other = await register('other')
  for (let index = 0; index < 12; index += 1) await notice(user.id, index % 2 === 0 ? 'store.new_product' : 'store.approved')
  await notice(other.user.id, 'store.approved')

  const first = await api('GET', '/api/v1/notifications?page=1&limit=10', { token })
  assert.equal(first.status, 200, JSON.stringify(first.body))
  assert.equal(first.body.items.length, 10)
  assert.equal(first.body.pagination.total, 12)
  assert.equal(first.body.pagination.total_pages, 2)
  const second = await api('GET', '/api/v1/notifications?page=2&limit=10', { token })
  assert.equal(second.body.items.length, 2)
  assert.equal((await api('GET', '/api/v1/notifications?filter=stores&limit=10', { token })).body.pagination.total, 6)
  assert.equal((await api('GET', '/api/v1/notifications?filter=account&limit=10', { token })).body.pagination.total, 6)
  assert.equal((await api('GET', '/api/v1/notifications?filter=nope', { token })).status, 400)

  // Mark chosen ones read, then one unread again.
  const chosen = first.body.items.slice(0, 3).map((item) => item.id)
  const read = await api('POST', '/api/v1/notifications/read', { token, body: { ids: chosen } })
  assert.deepEqual(read.body, { read: true, updated: 3 })
  assert.equal((await api('GET', '/api/v1/notifications?filter=unread', { token })).body.pagination.total, 9)
  assert.equal((await api('POST', '/api/v1/notifications/read', { token, body: { ids: [chosen[0]], read: false } })).body.updated, 1)
  assert.equal((await api('GET', '/api/v1/notifications', { token })).body.unread_count, 10)

  // Delete chosen ones; another person's id is never touched.
  const otherId = (await rows(other.user.id))[0].id
  const removed = await api('POST', '/api/v1/notifications/delete', { token, body: { ids: [...chosen, otherId] } })
  assert.deepEqual(removed.body, { deleted: 3 })
  assert.equal((await rows(other.user.id)).length, 1)
  assert.equal((await api('POST', '/api/v1/notifications/delete', { token, body: { ids: [] } })).status, 400)
  assert.equal((await api('POST', '/api/v1/notifications/delete', { token, body: { ids: ['x'] } })).status, 400)
  assert.equal((await api('POST', '/api/v1/notifications/delete', { token, body: { all: true, ids: [chosen[0]] } })).status, 400)

  // A notice about a product that is gone keeps its text and loses the link.
  await notice(user.id, 'store.new_product', { link: '/product/t75-never-existed' })
  const latest = (await api('GET', '/api/v1/notifications?limit=1', { token })).body.items[0]
  assert.equal(latest.link, null)
  assert.equal(latest.link_gone, true)
  assert.match(latest.title.en, /^Notice/)

  // Delete everything.
  const cleared = await api('POST', '/api/v1/notifications/delete', { token, body: { all: true } })
  assert.equal(cleared.body.deleted, 10)
  const empty = await api('GET', '/api/v1/notifications?page=2&limit=10', { token })
  assert.equal(empty.body.pagination.total, 0)
  assert.equal(empty.body.unread_count, 0)
})

dbTest('notification emails: off by default; sent once, only fresh, only to verified addresses', async () => {
  const verified = await register('mailed')
  const unverified = await register('unverified')
  await pool.query(`UPDATE auth_credentials SET email_verified = true WHERE user_id = $1`, [verified.user.id])
  await notice(verified.user.id, 'comment.reply_created', { link: '/product/some-product' })
  await notice(unverified.user.id, 'comment.reply_created')
  await notice(verified.user.id, 'product.review_created')
  // The review notice was left over from an hour ago.
  const [replyRow, reviewRow] = await rows(verified.user.id)
  await pool.query(`UPDATE notifications SET created_at = now() - interval '1 hour' WHERE id = $1`, [reviewRow.id])
  // Earlier test files leave fresh unsent notifications; keep this run to these two people.
  await pool.query(
    `UPDATE notifications SET email_state = 'skipped' WHERE email_state = 'pending' AND user_id <> ALL($1::uuid[])`,
    [[verified.user.id, unverified.user.id]],
  )

  const sent = []
  const sender = { available: true, mode: 'log', async send(message) { sent.push(message) } }
  const config = { notificationEmails: false, defaultTimeZone: 'Africa/Douala', webAppUrl: 'https://app.simbbiz.test', adminAppUrl: 'https://admin.simbbiz.test' }

  // Switched off: nothing happens at all.
  assert.deepEqual(await runNotificationEmails(pool, sender, config), { sent: 0, skipped: 0, failed: 0 })
  assert.equal((await rows(verified.user.id)).find((row) => row.id === replyRow.id).email_state, 'pending')

  await runNotificationEmails(pool, sender, { ...config, notificationEmails: true }, { batch: 500 })
  const mine = sent.filter((message) => message.to === verified.email)
  assert.equal(mine.length, 1)
  assert.match(mine[0].subject, /^Notice/)
  assert.match(mine[0].html, /https:\/\/app\.simbbiz\.test\/product\/some-product/)
  assert.match(mine[0].html, /Read the reply/)
  assert.match(mine[0].text, /email notifications for “Replies” are on/)
  assert.deepEqual(mine[0].tags, ['notification', 'comment.reply_created'])
  assert.equal(sent.filter((message) => message.to === unverified.email).length, 0)
  const states = Object.fromEntries((await rows(verified.user.id)).map((row) => [row.id, row.email_state]))
  assert.deepEqual(states, { [replyRow.id]: 'sent', [reviewRow.id]: 'skipped' })
  assert.deepEqual((await rows(unverified.user.id)).map((row) => row.email_state), ['skipped'])

  // A second run sends nothing again.
  const before = sent.length
  await runNotificationEmails(pool, sender, { ...config, notificationEmails: true }, { batch: 500 })
  assert.equal(sent.filter((message) => message.to === verified.email).length, 1)
  assert.ok(sent.length >= before)
})
