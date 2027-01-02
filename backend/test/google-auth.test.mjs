// Google sign-in and sign-up, rebuilt (DEC-0078). Tokens are real RS256 JWTs
// signed with a key pair made for the test; the real verifier checks them
// against that key instead of Google's, so nothing reaches Google.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import test, { after, before } from 'node:test'
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose'
import { resolveTestDatabaseUrl } from './support/database.mjs'
import { createApp } from '../dist/app.js'
import { loadConfig } from '../dist/platform/config/config.js'
import { createDatabasePool } from '../dist/platform/database/pool.js'
import { GoogleTokenError, createGoogleTokenVerifier } from '../dist/platform/firebase/google-id-token.js'

const PROJECT = 'simbiz-test-project'
const PASSWORD = 'Str0ngPassw0rd!'
let pool
let server
let noGoogleServer
let baseUrl
let noGoogleUrl
let signingKey
let otherKey
let verifier
let seq = 0

function uniqueEmail() {
  seq += 1
  return `g78-user-${Date.now()}-${seq}@example.test`
}

function uniqueSub() {
  seq += 1
  return `10${Date.now()}${seq}`
}

async function token(claims = {}, { key = signingKey.privateKey, kid = 'test-key', audience = PROJECT, issuer = `https://securetoken.google.com/${PROJECT}`, expiresIn = '1h' } = {}) {
  const now = Math.floor(Date.now() / 1000)
  const { sub = 'firebase-uid-1', googleSub = uniqueSub(), provider = 'google.com', ...rest } = claims
  return new SignJWT({
    auth_time: now - 10,
    email_verified: true,
    name: 'Ada Google',
    firebase: { sign_in_provider: provider, identities: { 'google.com': [googleSub], email: [rest.email ?? 'x@example.test'] } },
    ...rest,
  })
    .setProtectedHeader({ alg: 'RS256', kid })
    .setSubject(sub)
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt(now - 10)
    .setExpirationTime(expiresIn)
    .sign(key)
}

async function api(base, method, path, body) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  let json = null
  try { json = JSON.parse(text) } catch { /* not JSON */ }
  return { status: response.status, body: json }
}

const google = (body) => api(baseUrl, 'POST', '/api/v1/auth/google', body)

before(async () => {
  signingKey = await generateKeyPair('RS256')
  otherKey = await generateKeyPair('RS256')
  const jwk = { ...(await exportJWK(signingKey.publicKey)), kid: 'test-key', alg: 'RS256', use: 'sig' }
  verifier = createGoogleTokenVerifier({ projectId: PROJECT, keys: createLocalJWKSet({ keys: [jwk] }) })

  pool = createDatabasePool(resolveTestDatabaseUrl())
  try {
    await pool.query('SELECT 1')
  } catch {
    await pool.end()
    pool = undefined
    return
  }
  const config = loadConfig({ DATABASE_URL: resolveTestDatabaseUrl(), JWT_SECRET: 'google-test-jwt-secret', NODE_ENV: 'test' })
  server = createApp({ async checkDatabase() {} }, { pool, config, googleVerifier: verifier }).listen(0)
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${server.address().port}`
  noGoogleServer = createApp({ async checkDatabase() {} }, { pool, config }).listen(0)
  await once(noGoogleServer, 'listening')
  noGoogleUrl = `http://127.0.0.1:${noGoogleServer.address().port}`
})

after(async () => {
  for (const running of [server, noGoogleServer]) {
    if (running !== undefined) {
      running.close()
      await once(running, 'close')
    }
  }
  if (pool !== undefined) {
    await pool.query(`UPDATE users SET status = 'deleted', deleted_at = now() WHERE email LIKE 'g78-user-%@example.test' AND deleted_at IS NULL`)
    await pool.end()
  }
})

function dbTest(name, fn) {
  test(name, async (t) => {
    if (baseUrl === undefined) {
      t.skip('test database is not reachable')
      return
    }
    await fn(t)
  })
}

async function rejects(tokenValue, reason) {
  await assert.rejects(verifier.verify(tokenValue), (error) => error instanceof GoogleTokenError && error.reason === reason)
}

test('the verifier accepts a fresh Google token and refuses everything else', async () => {
  const identity = await verifier.verify(await token({ email: 'Ada@Example.test', googleSub: 'g-123' }))
  assert.equal(identity.googleSub, 'g-123')
  assert.equal(identity.email, 'ada@example.test')
  assert.equal(identity.name, 'Ada Google')

  await rejects('not-a-token', 'invalid')
  await rejects(42, 'invalid')
  await rejects(await token({ email: 'a@example.test' }, { audience: 'another-project' }), 'invalid')
  await rejects(await token({ email: 'a@example.test' }, { issuer: 'https://securetoken.google.com/another-project' }), 'invalid')
  await rejects(await token({ email: 'a@example.test' }, { key: otherKey.privateKey }), 'invalid')
  await rejects(await token({ email: 'a@example.test' }, { expiresIn: Math.floor(Date.now() / 1000) - 120 }), 'expired')
  await rejects(await token({ email: 'a@example.test', provider: 'password' }), 'wrong_provider')
  await rejects(await token({ email: 'a@example.test', email_verified: false }), 'unverified_email')
  await rejects(await token({ email: 'a@example.test', auth_time: Math.floor(Date.now() / 1000) - 10 * 60 }), 'stale')
})

test('FIREBASE_PROJECT_ID must look like a project id', () => {
  assert.throws(() => loadConfig({ DATABASE_URL: 'postgres://u:p@localhost/db_test', NODE_ENV: 'test', FIREBASE_PROJECT_ID: 'Not A Project' }), /FIREBASE_PROJECT_ID/)
  const config = loadConfig({ DATABASE_URL: 'postgres://u:p@localhost/db_test', NODE_ENV: 'test', FIREBASE_PROJECT_ID: 'simbiz-demo-1' })
  assert.equal(config.firebaseProjectId, 'simbiz-demo-1')
  assert.equal(loadConfig({ DATABASE_URL: 'postgres://u:p@localhost/db_test', NODE_ENV: 'test' }).firebaseProjectId, undefined)
})

dbTest('without a Firebase project the endpoint says Google is not set up', async () => {
  const result = await api(noGoogleUrl, 'POST', '/api/v1/auth/google', { id_token: await token({ email: uniqueEmail() }), intent: 'sign_in' })
  assert.equal(result.status, 503)
  assert.equal(result.body.error.code, 'GOOGLE_UNAVAILABLE')
})

dbTest('sign-in with an unknown Google account is refused; sign-up creates it at once', async () => {
  const email = uniqueEmail()
  const googleSub = uniqueSub()
  const unknown = await google({ id_token: await token({ email, googleSub }), intent: 'sign_in' })
  assert.equal(unknown.status, 404)
  assert.equal(unknown.body.error.code, 'ACCOUNT_NOT_FOUND')
  assert.match(unknown.body.error.message, /Sign up with Google first/)

  const created = await google({ id_token: await token({ email, googleSub }), intent: 'sign_up', locale: 'fr' })
  assert.equal(created.status, 201, JSON.stringify(created.body))
  assert.equal(created.body.status, 'signed_in')
  assert.equal(created.body.created, true)
  assert.equal(created.body.user.email, email)
  assert.ok(created.body.tokens.access_token)
  const { rows: [row] } = await pool.query(
    `SELECT u.display_name, u.locale, c.password_hash, c.email_verified
       FROM users u JOIN auth_credentials c ON c.user_id = u.id WHERE u.email = $1`, [email])
  assert.equal(row.display_name, 'Ada Google')
  assert.equal(row.locale, 'fr')
  assert.equal(row.password_hash, null)
  assert.equal(row.email_verified, true)

  // Next time the same Google account simply signs in, also from "sign up".
  const again = await google({ id_token: await token({ email, googleSub }), intent: 'sign_in' })
  assert.equal(again.status, 200)
  assert.equal(again.body.created, false)
  assert.equal(again.body.user.id, created.body.user.id)
  const fromSignUp = await google({ id_token: await token({ email, googleSub }), intent: 'sign_up' })
  assert.equal(fromSignUp.status, 200)
  assert.equal(fromSignUp.body.user.id, created.body.user.id)

  // No password yet: password sign-in does not work until one is set.
  const passwordLogin = await api(baseUrl, 'POST', '/api/v1/auth/login', { identifier: email, password: PASSWORD })
  assert.equal(passwordLogin.status, 401)
})

dbTest('a matching email is linked; an unverified email loses its password and sessions', async () => {
  const email = uniqueEmail()
  const registered = await api(baseUrl, 'POST', '/api/v1/auth/register', { email, password: PASSWORD, display_name: 'Pat Password', locale: 'en' })
  assert.equal(registered.status, 201, JSON.stringify(registered.body))
  const refreshBefore = registered.body.tokens.refresh_token

  const linked = await google({ id_token: await token({ email }), intent: 'sign_in' })
  assert.equal(linked.status, 200, JSON.stringify(linked.body))
  assert.equal(linked.body.linked, true)
  assert.equal(linked.body.password_removed, true)
  assert.equal(linked.body.user.id, registered.body.user.id)

  const oldRefresh = await api(baseUrl, 'POST', '/api/v1/auth/refresh', { refresh_token: refreshBefore })
  assert.equal(oldRefresh.status, 401)
  const passwordLogin = await api(baseUrl, 'POST', '/api/v1/auth/login', { identifier: email, password: PASSWORD })
  assert.equal(passwordLogin.status, 401)
})

dbTest('a verified account keeps its password when linked; a second Google account is refused', async () => {
  const email = uniqueEmail()
  const registered = await api(baseUrl, 'POST', '/api/v1/auth/register', { email, password: PASSWORD, display_name: 'Val Verified', locale: 'en' })
  assert.equal(registered.status, 201)
  await pool.query('UPDATE auth_credentials SET email_verified = true, email_verified_at = now() WHERE user_id = $1', [registered.body.user.id])

  const linked = await google({ id_token: await token({ email, googleSub: 'first-google' + seq }), intent: 'sign_up' })
  assert.equal(linked.status, 200)
  assert.equal(linked.body.linked, true)
  assert.equal(linked.body.password_removed, false)
  const passwordLogin = await api(baseUrl, 'POST', '/api/v1/auth/login', { identifier: email, password: PASSWORD })
  assert.equal(passwordLogin.status, 200)

  const conflict = await google({ id_token: await token({ email, googleSub: uniqueSub() }), intent: 'sign_in' })
  assert.equal(conflict.status, 409)
  assert.equal(conflict.body.error.code, 'GOOGLE_ACCOUNT_CONFLICT')
})

dbTest('suspended accounts cannot sign in with Google; bad input is refused', async () => {
  const email = uniqueEmail()
  const googleSub = uniqueSub()
  const created = await google({ id_token: await token({ email, googleSub }), intent: 'sign_up' })
  assert.equal(created.status, 201)
  await pool.query(`UPDATE users SET status = 'suspended' WHERE id = $1`, [created.body.user.id])
  const blocked = await google({ id_token: await token({ email, googleSub }), intent: 'sign_in' })
  assert.equal(blocked.status, 403)
  assert.equal(blocked.body.error.code, 'ACCOUNT_INACTIVE')

  assert.equal((await google({ intent: 'sign_in' })).status, 400)
  assert.equal((await google({ id_token: await token({ email }), intent: 'register' })).status, 400)
  const stale = await google({ id_token: await token({ email, auth_time: Math.floor(Date.now() / 1000) - 3600 }), intent: 'sign_in' })
  assert.equal(stale.status, 401)
  assert.equal(stale.body.error.code, 'GOOGLE_SIGN_IN_EXPIRED')
  const unverified = await google({ id_token: await token({ email, email_verified: false }), intent: 'sign_in' })
  assert.equal(unverified.status, 403)
  assert.equal(unverified.body.error.code, 'GOOGLE_EMAIL_UNVERIFIED')
})
