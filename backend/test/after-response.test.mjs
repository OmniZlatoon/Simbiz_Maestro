import assert from 'node:assert/strict'
import { once } from 'node:events'
import test, { after, before } from 'node:test'
import { resolveTestDatabaseUrl as resolveDatabaseUrl } from './support/database.mjs'
import { createApp } from '../dist/app.js'
import { loadConfig } from '../dist/platform/config/config.js'
import { createDatabasePool } from '../dist/platform/database/pool.js'
import { afterResponse } from '../dist/platform/http/after-response.js'

/**
 * Work after the response on Vercel. A function there is frozen once it
 * answers, so emails sent "after the response" (reset codes, welcome,
 * password notices) never left production. afterResponse hands each task to
 * Vercel's waitUntil. Vercel's request context is faked here the way
 * @vercel/functions reads it: a getter on a global symbol.
 */

const CONTEXT = Symbol.for('@vercel/request-context')
const PASSWORD = 'Str0ngPassw0rd!'
const pending = []
let pool
let seq = 0
const servers = []

function fakeVercel() {
  globalThis[CONTEXT] = { get: () => ({ waitUntil: (promise) => { pending.push(promise) } }) }
}

function capture() {
  const sent = []
  return { sent, available: true, mode: 'log', async send(message) { sent.push(message) } }
}

function uniqueEmail(label) {
  seq += 1
  return `after-${label}-${Date.now()}-${seq}@example.test`
}

async function startApp() {
  const email = capture()
  const config = loadConfig({ DATABASE_URL: resolveDatabaseUrl(), JWT_SECRET: 'after-response-test-jwt-secret', NODE_ENV: 'test' })
  const app = createApp({ async checkDatabase() {} }, { pool, config, messaging: { email, sms: capture() } })
  const server = app.listen(0)
  await once(server, 'listening')
  servers.push(server)
  const baseUrl = `http://127.0.0.1:${server.address().port}`
  async function api(method, path, body) {
    const response = await fetch(`${baseUrl}${path}`, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
    return { status: response.status, body: await response.json().catch(() => null) }
  }
  return { api, email }
}

before(async () => {
  const candidate = createDatabasePool(resolveDatabaseUrl())
  try {
    await candidate.query('SELECT 1')
    pool = candidate
  } catch {
    await candidate.end()
  }
})

after(async () => {
  delete globalThis[CONTEXT]
  for (const server of servers) {
    server.close()
    await once(server, 'close')
  }
  if (pool !== undefined) await pool.end()
})

test('afterResponse runs the task without a Vercel context', async () => {
  delete globalThis[CONTEXT]
  let done = false
  afterResponse('local', new Promise((resolve) => setTimeout(() => { done = true; resolve() }, 10)))
  await new Promise((resolve) => setTimeout(resolve, 40))
  assert.equal(done, true)
})

test('afterResponse hands the task to waitUntil and never rejects', async () => {
  fakeVercel()
  pending.length = 0
  const logged = []
  const original = console.error
  console.error = (line) => { logged.push(String(line)) }
  try {
    afterResponse('fails', Promise.reject(new TypeError('boom')))
    assert.equal(pending.length, 1)
    await pending[0] // resolves: the failure is logged, not thrown
  } finally {
    console.error = original
  }
  assert.equal(logged.length, 1)
  assert.deepEqual(JSON.parse(logged[0]), { event: 'after_response_failed', task: 'fails', errorType: 'TypeError', status: null, code: null })
})

test('the reset-code email is kept alive by waitUntil (web app and admin portal)', async (t) => {
  if (pool === undefined) {
    t.skip('test database is not reachable')
    return
  }
  fakeVercel()
  const { api, email } = await startApp()
  const address = uniqueEmail('reset')
  const registered = await api('POST', '/api/v1/auth/register', { email: address, password: PASSWORD, display_name: 'Ada After', locale: 'en' })
  assert.equal(registered.status, 201, JSON.stringify(registered.body))
  await Promise.all(pending.splice(0))

  const forgot = await api('POST', '/api/v1/auth/forgot-password', { identifier: address, channel: 'email' })
  assert.equal(forgot.status, 200)
  assert.ok(pending.length >= 1, 'the reset task was handed to waitUntil')
  // Once every waitUntil promise settles the email must already be out:
  // that is the moment Vercel may freeze the function.
  await Promise.all(pending.splice(0))
  const message = email.sent.find((each) => /reset code/.test(each.subject))
  assert.ok(message, 'reset email was sent before waitUntil settled')
  assert.match(message.text, /\b\d{8}\b/)
})
