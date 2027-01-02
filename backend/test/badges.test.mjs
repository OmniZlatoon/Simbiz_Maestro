import assert from 'node:assert/strict'
import { once } from 'node:events'
import test, { after, before } from 'node:test'
import { resolveTestDatabaseUrl as resolveDatabaseUrl } from './support/database.mjs'
import { createApp } from '../dist/app.js'
import { loadConfig } from '../dist/platform/config/config.js'
import { createDatabasePool } from '../dist/platform/database/pool.js'
import { computeBadges } from '../dist/modules/analytics/badges.js'

/** Profile badges (DEC-0076): the rules, and GET /users/me/badges. */

const TEST_JWT_SECRET = 'badges-test-jwt-secret'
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
  const email = `t76-${label}-${Date.now()}-${seq}@example.test`
  const response = await api('POST', '/api/v1/auth/register', { body: { email, password: 'Str0ngPassw0rd!', display_name: `Ama ${label}`, locale: 'en' } })
  assert.equal(response.status, 201, JSON.stringify(response.body))
  return { email, user: response.body.user, token: response.body.tokens.access_token }
}

const keys = (list) => list.map((badge) => badge.key)

const base = {
  roles: ['user'], createdAt: new Date('2026-06-01T00:00:00Z'), emailVerified: false, phoneVerified: false,
  vendorStatus: null, vendorVerified: false, vendorCertified: false, activeStores: 0, plan: null,
  reviews: 0, comments: 0, follows: 0, saves: 0, products: 0, posts: 0, followers: 0, storeRating: null,
}
const NOW = new Date('2027-01-02T12:00:00Z')

test('badge rules: roles, state, levels and the next badge to earn', () => {
  // A new member: one role badge, nothing earned yet, next steps listed.
  const fresh = computeBadges(base, NOW)
  assert.deepEqual(keys(fresh.badges), ['role_member'])
  assert.ok(keys(fresh.next).includes('reviews'))
  assert.ok(!keys(fresh.next).includes('products'), 'store achievements are for vendors only')

  // Levels: the highest reached shows; the next one is the aim.
  const active = computeBadges({ ...base, emailVerified: true, reviews: 7, follows: 5, createdAt: new Date('2025-12-01T00:00:00Z') }, NOW)
  const reviews = active.badges.find((badge) => badge.key === 'reviews')
  assert.equal(reviews.label.en, 'Reviewer')
  assert.equal(reviews.tier, 2)
  assert.deepEqual(active.next.find((badge) => badge.key === 'reviews'), { key: 'reviews', label: { en: 'Top reviewer', fr: 'Grand critique' }, hint: { en: 'Wrote 25 reviews', fr: 'A écrit 25 avis' }, icon: 'star', current: 7, target: 25 })
  assert.equal(active.badges.find((badge) => badge.key === 'follows').label.en, 'Explorer')
  assert.equal(active.badges.find((badge) => badge.key === 'member_years').label.en, '1 year on SiMBBiZ')
  assert.ok(keys(active.badges).includes('email_verified'))

  // A store owner on a paid plan with a well-rated store.
  const owner = computeBadges({
    ...base, roles: ['user', 'vendor'], vendorStatus: 'active', activeStores: 1, vendorVerified: true,
    plan: { billing: 'month', name: { en: 'Growth', fr: 'Croissance' } }, products: 12, followers: 150,
    storeRating: { average: 4.6, count: 8 },
  }, NOW)
  assert.deepEqual(keys(owner.badges).slice(0, 3), ['role_store_owner', 'vendor_verified', 'plan_paid'])
  assert.equal(owner.badges.find((badge) => badge.key === 'plan_paid').label.en, 'Growth plan')
  assert.ok(keys(owner.badges).includes('top_rated'))
  assert.equal(owner.badges.find((badge) => badge.key === 'products').label.en, 'Growing catalogue')
  assert.equal(owner.badges.find((badge) => badge.key === 'followers').label.en, '100 followers')
  assert.ok(!keys(owner.badges).includes('role_member'))

  // Bad news is never a badge: no plan, few reviews, a pending vendor.
  const lapsed = computeBadges({ ...base, roles: ['user', 'vendor'], vendorStatus: 'active', activeStores: 0, storeRating: { average: 5, count: 2 } }, NOW)
  assert.deepEqual(keys(lapsed.badges), ['role_vendor'])
  const pending = computeBadges({ ...base, roles: ['user', 'vendor'], vendorStatus: 'pending', products: 3 }, NOW)
  assert.deepEqual(keys(pending.badges), ['role_member'])

  // Staff.
  const staff = computeBadges({ ...base, roles: ['user', 'moderator'] }, NOW)
  assert.equal(staff.badges[0].label.en, 'Moderator')
  assert.ok(!keys(staff.badges).includes('role_member'))

  // Next badges: closest first.
  const close = computeBadges({ ...base, reviews: 4, saves: 1 }, NOW)
  assert.equal(close.next[0].key, 'reviews')
})

test('GET /users/me/badges: own badges from real data', async (t) => {
  if (baseUrl === undefined) { t.skip('test database is not reachable'); return }
  assert.equal((await api('GET', '/api/v1/users/me/badges')).status, 401)

  const member = await register('member')
  const mine = await api('GET', '/api/v1/users/me/badges', { token: member.token })
  assert.equal(mine.status, 200)
  assert.deepEqual(keys(mine.body.badges), ['role_member'])
  assert.ok(Array.isArray(mine.body.next) && mine.body.next.length > 0)

  // A vendor with an active store on the free trial, checked by staff.
  const owner = await register('owner')
  const onboarded = await api('POST', '/api/v1/vendor/onboarding', {
    token: owner.token,
    body: { business_name: `T76 Biz ${Date.now()}-${seq}`, business_description: 'Badge test vendor', consents: { terms_accepted: true } },
  })
  assert.equal(onboarded.status, 201, JSON.stringify(onboarded.body))
  await pool.query(`UPDATE vendors SET status = 'active', verification_status = 'verified' WHERE id = $1`, [onboarded.body.vendor.id])
  await pool.query(`UPDATE stores SET status = 'active' WHERE id = $1`, [onboarded.body.main_store.id])
  await pool.query(`UPDATE auth_credentials SET email_verified = true WHERE user_id = $1`, [owner.user.id])
  // The member follows the store: a follower for the owner, a follow for the member.
  await pool.query(`INSERT INTO follows (user_id, store_id) VALUES ($1, $2)`, [member.user.id, onboarded.body.main_store.id])

  const badges = await api('GET', '/api/v1/users/me/badges', { token: owner.token })
  assert.equal(badges.status, 200)
  assert.deepEqual(keys(badges.body.badges), ['role_store_owner', 'vendor_verified', 'plan_trial', 'email_verified'])
  assert.deepEqual(badges.body.next.find((badge) => badge.key === 'followers'), {
    key: 'followers', label: { en: '10 followers', fr: '10 abonnés' }, hint: { en: '10 people follow your stores', fr: '10 personnes suivent vos boutiques' }, icon: 'users', current: 1, target: 10,
  })
  const memberNext = (await api('GET', '/api/v1/users/me/badges', { token: member.token })).body.next
  assert.equal(memberNext.find((badge) => badge.key === 'follows').current, 1)
})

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
