import assert from 'node:assert/strict'
import { once } from 'node:events'
import http from 'node:http'
import test, { after, before } from 'node:test'
import { resolveTestDatabaseUrl as resolveDatabaseUrl } from './support/database.mjs'
import { adminTokenFor } from './support/admin-session.mjs'
import { createApp } from '../dist/app.js'
import { loadConfig } from '../dist/platform/config/config.js'
import { createDatabasePool } from '../dist/platform/database/pool.js'
import { parseFapshiConfig } from '../dist/platform/payments/fapshi.js'
import { planChangeFor } from '../dist/modules/billing/billing.rules.js'
import { createBillingMaintenance } from '../dist/modules/billing/index.js'

/**
 * Store plans and Fapshi payments (DEC-0067): the 30-day trial, hiding a
 * lapsed store, paying through a fake Fapshi server, server-side
 * confirmation, product spaces, reel limits and vendor-bought boosts.
 */

const TEST_JWT_SECRET = 'billing-test-jwt-secret'
const WEBHOOK_SECRET = 'billing-test-webhook-secret'
const PASSWORD = 'Str0ngPassw0rd!'
const DAY = 24 * 60 * 60 * 1000

let pool
let server
let baseUrl
let config
let seq = 0

// ---- Fake Fapshi -----------------------------------------------------------

const fake = { server: undefined, url: undefined, transactions: new Map(), counter: 0, calls: [] }

function startFakeFapshi() {
  fake.server = http.createServer((request, response) => {
    let raw = ''
    request.on('data', (chunk) => { raw += chunk })
    request.on('end', () => {
      fake.calls.push({ method: request.method, url: request.url, apiuser: request.headers.apiuser, apikey: request.headers.apikey })
      const send = (status, body) => {
        response.writeHead(status, { 'content-type': 'application/json' })
        response.end(JSON.stringify(body))
      }
      if (request.headers.apiuser !== 'sandbox-user' || request.headers.apikey !== 'sandbox-key') {
        send(401, { message: 'bad keys' })
        return
      }
      if (request.method === 'POST' && request.url === '/initiate-pay') {
        const body = JSON.parse(raw)
        fake.counter += 1
        const transId = `fk${Date.now()}${fake.counter}`
        fake.transactions.set(transId, {
          transId, status: 'CREATED', amount: body.amount, externalId: body.externalId, userId: body.userId,
          medium: null, dateConfirmed: null, redirectUrl: body.redirectUrl,
        })
        send(200, { message: 'ok', link: `https://checkout.fapshi.test/pay/${transId}`, transId, dateInitiated: new Date().toISOString() })
        return
      }
      const status = /^\/payment-status\/([\w-]+)$/.exec(request.url ?? '')
      if (request.method === 'GET' && status) {
        const transaction = fake.transactions.get(status[1])
        if (transaction === undefined) send(400, { message: 'not found' })
        else send(200, transaction)
        return
      }
      send(404, { message: 'no route' })
    })
  })
  fake.server.listen(0, '127.0.0.1')
  return once(fake.server, 'listening').then(() => {
    fake.url = `http://127.0.0.1:${fake.server.address().port}`
  })
}

function settle(transId, status, overrides = {}) {
  const transaction = fake.transactions.get(transId)
  Object.assign(transaction, {
    status,
    medium: status === 'SUCCESSFUL' ? 'mobile money' : null,
    dateConfirmed: status === 'SUCCESSFUL' ? new Date().toISOString() : null,
    ...overrides,
  })
}

// ---- Helpers ----------------------------------------------------------------

async function api(method, path, { token, body, headers: extra } = {}) {
  const headers = { 'content-type': 'application/json', ...(extra ?? {}) }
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

async function register(label) {
  seq += 1
  const email = `t31-${label}-${Date.now()}-${seq}@example.test`
  const response = await api('POST', '/api/v1/auth/register', { body: { email, password: PASSWORD, display_name: `T31 ${label} ${seq}`, locale: 'en' } })
  assert.equal(response.status, 201, JSON.stringify(response.body))
  return { user: response.body.user, token: response.body.tokens.access_token }
}

async function staff(role) {
  seq += 1
  const inserted = await pool.query('INSERT INTO users (email, display_name) VALUES ($1, $2) RETURNING id', [`t31-${role}-${Date.now()}-${seq}@example.test`, `T31 Staff ${seq}`])
  const id = inserted.rows[0].id
  await pool.query('INSERT INTO user_roles (user_id, role_key, granted_by) VALUES ($1, $2, $1)', [id, role])
  return { id, token: await adminTokenFor(pool, TEST_JWT_SECRET, id) }
}

/** A vendor with an approved main store on its free trial. */
async function vendor() {
  const owner = await register('vendor')
  const onboarded = await api('POST', '/api/v1/vendor/onboarding', {
    token: owner.token,
    body: { business_name: `T31 Biz ${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, business_description: 'Plan test vendor', consents: { terms_accepted: true } },
  })
  assert.equal(onboarded.status, 201, JSON.stringify(onboarded.body))
  const vendorId = onboarded.body.vendor.id
  const store = onboarded.body.main_store
  await pool.query(`UPDATE vendors SET status = 'active' WHERE id = $1`, [vendorId])
  await pool.query(`UPDATE stores SET status = 'active' WHERE id = $1`, [store.id])
  return { owner, vendorId, store }
}

async function category() {
  seq += 1
  const result = await pool.query(
    `INSERT INTO categories (slug, names, is_physical_goods, allows_services) VALUES ($1, $2, true, false) RETURNING id`,
    [`t31-cat-${Date.now()}-${seq}`, JSON.stringify({ en: 'T31', fr: 'T31' })],
  )
  return result.rows[0].id
}

/** Inserts `count` published products, published one minute apart (oldest first). */
async function publishedProducts(storeId, count) {
  const categoryId = await category()
  const result = await pool.query(
    `INSERT INTO products (store_id, category_id, name, slug, price_minor_units, currency, status, published_at)
     SELECT $1, $2, 'T31 Product ' || g || ' ' || $3, 't31-' || $3 || '-' || g, 1000, 'XAF', 'published', now() - make_interval(mins => $4 - g)
     FROM generate_series(1, $4) g
     RETURNING id`,
    [storeId, categoryId, `${Date.now()}${seq}`, count],
  )
  return result.rows.map((row) => row.id)
}

async function lapse(vendorId) {
  await pool.query(
    `UPDATE vendor_plan_periods SET starts_at = now() - interval '31 days', ends_at = now() - interval '1 day' WHERE vendor_id = $1`,
    [vendorId],
  )
}

async function payFor(token, body, { settleAs = 'SUCCESSFUL', overrides } = {}) {
  const checkout = await api('POST', '/api/v1/vendor/billing/checkout', { token, body: { accept_terms: true, ...body } })
  assert.equal(checkout.status, 201, JSON.stringify(checkout.body))
  const payment = checkout.body.payment
  const transId = [...fake.transactions.values()].find((item) => item.externalId === payment.id).transId
  settle(transId, settleAs, overrides)
  const status = await api('GET', `/api/v1/vendor/billing/payments/${payment.id}`, { token })
  assert.equal(status.status, 200, JSON.stringify(status.body))
  return { checkout: checkout.body, transId, payment: status.body.payment, plan: status.body.plan }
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
  await startFakeFapshi()
  config = loadConfig({
    DATABASE_URL: resolveDatabaseUrl(),
    JWT_SECRET: TEST_JWT_SECRET,
    NODE_ENV: 'test',
    FAPSHI_BASE_URL: fake.url,
    FAPSHI_API_USER: 'sandbox-user',
    FAPSHI_API_KEY: 'sandbox-key',
    FAPSHI_WEBHOOK_SECRET: WEBHOOK_SECRET,
  })
  server = createApp({ async checkDatabase() {} }, { pool, config }).listen(0)
  await once(server, 'listening')
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  if (server !== undefined) {
    server.close()
    await once(server, 'close')
  }
  if (fake.server !== undefined) {
    fake.server.close()
    await once(fake.server, 'close')
  }
  if (pool !== undefined) await pool.end()
})

// ---- Pure rules ---------------------------------------------------------------

const PLANS = [
  { code: 'trial', name: { en: 'Free trial', fr: 'Essai' }, isActive: true, productSpaces: 10, reelMaxSeconds: 30, reelsPerMonth: 8, priceMonthly: null, priceWeekly: null, trialDays: 30, analytics: 'basic', extras: [], sortOrder: 0 },
  { code: 'growth', name: { en: 'Growth', fr: 'Croissance' }, isActive: true, productSpaces: 40, reelMaxSeconds: 120, reelsPerMonth: 30, priceMonthly: 3000, priceWeekly: 799, trialDays: null, analytics: 'views', extras: [], sortOrder: 1 },
  { code: 'business', name: { en: 'Business', fr: 'Business' }, isActive: true, productSpaces: 150, reelMaxSeconds: 180, reelsPerMonth: 60, priceMonthly: 7000, priceWeekly: 1799, trialDays: null, analytics: 'detailed', extras: [], sortOrder: 2 },
]

function entitlement(state, current, queued = []) {
  const plan = current === null ? null : PLANS.find((item) => item.code === current.planCode)
  return { state, current, plan, queued, coveredUntil: current?.endsAt ?? null, trial: null, productSpaces: 0, extraSpaces: 0, allowance: 0, reelMaxSeconds: 0, reelsPerMonth: 0 }
}

test('plan rules: trial days carry over, upgrades convert value, renewals queue', () => {
  const now = new Date('2027-01-10T12:00:00Z')
  const growth = PLANS[1]
  const business = PLANS[2]

  const lapsed = planChangeFor({ now, entitlement: entitlement('lapsed', null), plans: PLANS, plan: growth, billing: 'monthly' })
  assert.equal(lapsed.kind, 'new')
  assert.equal(lapsed.endsAt.getTime() - now.getTime(), 30 * DAY)

  const trial = { id: 't', planCode: 'trial', billing: 'trial', startsAt: new Date(now.getTime() - 20 * DAY), endsAt: new Date(now.getTime() + 10 * DAY), source: 'trial', paymentId: null }
  const upgrade = planChangeFor({ now, entitlement: entitlement('trial', trial), plans: PLANS, plan: growth, billing: 'weekly' })
  assert.equal(upgrade.kind, 'trial_upgrade')
  assert.equal(upgrade.cutShortId, 't')
  assert.equal(upgrade.endsAt.getTime() - now.getTime(), 17 * DAY, '7 days bought + 10 trial days left')

  const monthly = { id: 'g', planCode: 'growth', billing: 'monthly', startsAt: new Date(now.getTime() - 15 * DAY), endsAt: new Date(now.getTime() + 15 * DAY), source: 'payment', paymentId: 'p' }
  const renewal = planChangeFor({ now, entitlement: entitlement('paid', monthly), plans: PLANS, plan: growth, billing: 'monthly' })
  assert.equal(renewal.kind, 'renewal')
  assert.equal(renewal.startsAt.getTime(), monthly.endsAt.getTime())
  assert.equal(renewal.cutShortId, null)

  const higher = planChangeFor({ now, entitlement: entitlement('paid', monthly), plans: PLANS, plan: business, billing: 'monthly' })
  assert.equal(higher.kind, 'upgrade')
  assert.equal(higher.cutShortId, 'g')
  // 15 days of Growth (100 FCFA/day) = 1,500 FCFA = 6.43 days of Business (233.33 FCFA/day).
  assert.ok(Math.abs(higher.carriedDays - 1500 / (7000 / 30)) < 0.01, String(higher.carriedDays))

  const lower = planChangeFor({ now, entitlement: entitlement('paid', { ...monthly, planCode: 'business' }), plans: PLANS, plan: growth, billing: 'monthly' })
  assert.equal(lower.kind, 'renewal', 'a lower plan waits for the current one to end')
})

test('Fapshi settings: live needs FAPSHI_ALLOW_LIVE, keys fall back to API_USER / API_SECRET', () => {
  assert.deepEqual(parseFapshiConfig({}), {})
  assert.match(parseFapshiConfig({ FAPSHI_BASE_URL: 'https://live.fapshi.com', FAPSHI_API_USER: 'u', FAPSHI_API_KEY: 'k' }).error, /live service/)
  assert.equal(parseFapshiConfig({ FAPSHI_BASE_URL: 'https://live.fapshi.com', FAPSHI_API_USER: 'u', FAPSHI_API_KEY: 'k', FAPSHI_ALLOW_LIVE: 'true' }).config.live, true)
  const sandbox = parseFapshiConfig({ FAPSHI_BASE_URL: 'https://sandbox.fapshi.com/', API_USER: 'u', API_SECRET: 'k' }).config
  assert.equal(sandbox.baseUrl, 'https://sandbox.fapshi.com')
  assert.equal(sandbox.apiUser, 'u')
  assert.equal(sandbox.live, false)
  assert.match(parseFapshiConfig({ FAPSHI_BASE_URL: 'https://sandbox.fapshi.com' }).error, /together/)
  assert.match(parseFapshiConfig({ FAPSHI_BASE_URL: 'http://sandbox.fapshi.com', API_USER: 'u', API_SECRET: 'k' }).error, /https/)
  // An unsafe Fapshi setting turns payments off instead of stopping the API.
  const off = loadConfig({ NODE_ENV: 'test', DATABASE_URL: 'postgres://x:y@127.0.0.1:5432/z', FAPSHI_BASE_URL: 'https://live.fapshi.com', API_USER: 'u', API_SECRET: 'k' })
  assert.equal(off.fapshi, undefined)
  assert.match(off.fapshiConfigError, /live service/)
})

// ---- Trial, visibility, payments ------------------------------------------------

dbTest('a new vendor starts a 30-day trial with 10 product spaces', async () => {
  const plans = await api('GET', '/api/v1/plans')
  assert.equal(plans.status, 200)
  assert.deepEqual(plans.body.items.map((item) => item.code), ['trial', 'growth', 'business'])
  assert.equal(plans.body.add_ons.extra_space_price, 200)

  const { owner } = await vendor()
  const overview = await api('GET', '/api/v1/vendor/billing', { token: owner.token })
  assert.equal(overview.status, 200, JSON.stringify(overview.body))
  assert.equal(overview.body.plan.state, 'trial')
  assert.equal(overview.body.plan.allowance, 10)
  assert.equal(overview.body.plan.days_left, 30)
  assert.equal(overview.body.plan.reels_per_month, 8)
  assert.equal(overview.body.vendor.has_store, true)
  assert.equal(overview.body.payments_available, true)

  const stranger = await register('shopper')
  assert.equal((await api('GET', '/api/v1/vendor/billing', { token: stranger.token })).status, 403)
})

dbTest('a lapsed store is hidden, keeps its content and cannot add any; paying brings it back', async () => {
  const { owner, vendorId, store } = await vendor()
  const [productId] = await publishedProducts(store.id, 1)
  assert.equal((await api('GET', `/api/v1/stores/${store.slug}`)).status, 200)

  await lapse(vendorId)
  assert.equal((await api('GET', `/api/v1/stores/${store.slug}`)).status, 404)
  const listed = await api('GET', `/api/v1/stores/${store.slug}/products`)
  assert.ok(listed.status === 404 || !listed.body.items.some((item) => item.id === productId), 'hidden from the public')
  const everywhere = await api('GET', '/api/v1/products?limit=50&sort=newest')
  assert.equal(everywhere.body.items.some((item) => item.id === productId), false)
  const mine = await api('GET', `/api/v1/vendor/products/${productId}`, { token: owner.token })
  assert.equal(mine.status, 200, 'still in the Studio')
  assert.equal(mine.body.status, 'published', 'nothing is deleted or changed')

  const created = await api('POST', `/api/v1/vendor/stores/${store.id}/products`, {
    token: owner.token,
    body: { name: `T31 Blocked ${seq}`, price_minor_units: 1000, attributes: {} },
  })
  assert.equal(created.status, 409)
  assert.equal(created.body.error.code, 'PLAN_REQUIRED')
  const post = await api('POST', `/api/v1/vendor/stores/${store.id}/posts`, { token: owner.token, body: { body: 'Hello' } })
  assert.equal(post.status, 409)
  assert.equal(post.body.error.code, 'PLAN_REQUIRED')

  const noTerms = await api('POST', '/api/v1/vendor/billing/checkout', { token: owner.token, body: { purpose: 'plan', plan_code: 'growth', billing: 'monthly' } })
  assert.equal(noTerms.status, 400)
  assert.equal(noTerms.body.error.code, 'TERMS_REQUIRED')

  const { checkout, payment, plan } = await payFor(owner.token, { purpose: 'plan', plan_code: 'growth', billing: 'monthly' })
  assert.match(checkout.checkout_url, /^https:\/\/checkout\.fapshi\.test\/pay\//)
  const call = fake.transactions.get([...fake.transactions.values()].find((item) => item.externalId === payment.id).transId)
  assert.equal(call.amount, 3000)
  assert.match(call.redirectUrl, new RegExp(`/vendor/plan/return\\?payment=${payment.id}$`))
  assert.equal(payment.status, 'successful')
  assert.notEqual(payment.fulfilled_at, null)
  assert.equal(plan.state, 'paid')
  assert.equal(plan.plan_code, 'growth')
  assert.equal(plan.days_left, 30)
  assert.equal((await api('GET', `/api/v1/stores/${store.slug}`)).status, 200, 'visible again')
})

dbTest('upgrading during the trial keeps the trial days left; the webhook is checked and idempotent', async () => {
  const { owner, vendorId } = await vendor()
  const checkout = await api('POST', '/api/v1/vendor/billing/checkout', { token: owner.token, body: { accept_terms: true, purpose: 'plan', plan_code: 'business', billing: 'weekly' } })
  assert.equal(checkout.status, 201, JSON.stringify(checkout.body))
  const transId = [...fake.transactions.values()].find((item) => item.externalId === checkout.body.payment.id).transId

  const bad = await api('POST', '/api/v1/payments/fapshi/webhook', { body: { transId, status: 'SUCCESSFUL' }, headers: { 'x-wh-secret': 'wrong' } })
  assert.equal(bad.status, 401)

  // A webhook claiming success is not believed until Fapshi says so.
  const early = await api('POST', '/api/v1/payments/fapshi/webhook', { body: { transId, status: 'SUCCESSFUL' }, headers: { 'x-wh-secret': WEBHOOK_SECRET } })
  assert.equal(early.status, 200)
  let row = (await pool.query(`SELECT status, fulfilled_at FROM billing_payments WHERE id = $1`, [checkout.body.payment.id])).rows[0]
  assert.equal(row.status, 'created')
  assert.equal(row.fulfilled_at, null)

  settle(transId, 'SUCCESSFUL')
  for (let index = 0; index < 2; index += 1) {
    const hook = await api('POST', '/api/v1/payments/fapshi/webhook', { body: { transId }, headers: { 'x-wh-secret': WEBHOOK_SECRET } })
    assert.equal(hook.status, 200)
  }
  row = (await pool.query(`SELECT status, fulfilled_at, fulfilment FROM billing_payments WHERE id = $1`, [checkout.body.payment.id])).rows[0]
  assert.equal(row.status, 'successful')
  assert.equal(row.fulfilment.kind, 'trial_upgrade')
  const periods = await pool.query(`SELECT billing, starts_at, ends_at, cut_short_from FROM vendor_plan_periods WHERE vendor_id = $1 ORDER BY starts_at`, [vendorId])
  assert.equal(periods.rows.length, 2, 'fulfilled once')
  assert.notEqual(periods.rows[0].cut_short_from, null, 'the trial was cut short')
  const length = periods.rows[1].ends_at.getTime() - periods.rows[1].starts_at.getTime()
  assert.ok(Math.abs(length - 37 * DAY) < 5 * 60_000, `7 days + 30 trial days, got ${length / DAY}`)

  const overview = await api('GET', '/api/v1/vendor/billing', { token: owner.token })
  assert.equal(overview.body.plan.plan_code, 'business')
  assert.equal(overview.body.plan.allowance, 150)
  assert.equal(overview.body.plan.trial.ended_early, true)
})

dbTest('a short or mismatched payment is never applied; failures are recorded', async () => {
  const { owner, vendorId } = await vendor()
  const short = await payFor(owner.token, { purpose: 'plan', plan_code: 'growth', billing: 'monthly' }, { overrides: { amount: 100 } })
  assert.equal(short.payment.status, 'failed')
  assert.equal(short.payment.fulfilled_at, null)
  const mismatch = await pool.query(`SELECT 1 FROM audit_log WHERE action = 'billing.payment_mismatch' AND target_id = $1`, [short.payment.id])
  assert.equal(mismatch.rows.length, 1)

  const failed = await payFor(owner.token, { purpose: 'plan', plan_code: 'growth', billing: 'weekly' }, { settleAs: 'FAILED' })
  assert.equal(failed.payment.status, 'failed')
  const periods = await pool.query(`SELECT count(*)::int AS n FROM vendor_plan_periods WHERE vendor_id = $1`, [vendorId])
  assert.equal(periods.rows[0].n, 1, 'only the trial')
})

dbTest('products above the plan pause newest first; extra spaces restore them; the job confirms missed payments', async () => {
  const { owner, vendorId, store } = await vendor()
  const ids = await publishedProducts(store.id, 45)

  const onTrial = await api('POST', '/api/v1/vendor/billing/checkout', { token: owner.token, body: { accept_terms: true, purpose: 'extra_spaces', quantity: 5 } })
  assert.equal(onTrial.status, 409)
  assert.equal(onTrial.body.error.code, 'PAID_PLAN_REQUIRED')

  await lapse(vendorId)
  await payFor(owner.token, { purpose: 'plan', plan_code: 'growth', billing: 'monthly' })
  const statuses = await pool.query(`SELECT id, status FROM products WHERE id = ANY($1::uuid[])`, [ids])
  const paused = statuses.rows.filter((row) => row.status === 'paused').map((row) => row.id)
  assert.deepEqual(paused.sort(), ids.slice(40).sort(), 'the 5 most recently published pause')

  const blocked = await api('POST', `/api/v1/vendor/products/${paused[0]}/publish`, { token: owner.token })
  assert.equal(blocked.status, 409)
  assert.equal(blocked.body.error.code, 'PRODUCT_PAUSED')

  // Extra spaces: the return page is skipped; the upkeep job confirms the payment.
  const checkout = await api('POST', '/api/v1/vendor/billing/checkout', { token: owner.token, body: { accept_terms: true, purpose: 'extra_spaces', quantity: 5 } })
  assert.equal(checkout.status, 201, JSON.stringify(checkout.body))
  assert.equal(checkout.body.payment.amount, 1000)
  const transId = [...fake.transactions.values()].find((item) => item.externalId === checkout.body.payment.id).transId
  settle(transId, 'SUCCESSFUL')
  const result = await createBillingMaintenance(pool, config)()
  assert.ok(result.checked >= 1)
  const restored = await pool.query(`SELECT count(*)::int AS n FROM products WHERE id = ANY($1::uuid[]) AND status = 'published'`, [ids])
  assert.equal(restored.rows[0].n, 45)
  const overview = await api('GET', '/api/v1/vendor/billing', { token: owner.token })
  assert.equal(overview.body.plan.allowance, 45)
  assert.equal(overview.body.plan.usage.paused, 0)

  const full = await api('POST', `/api/v1/vendor/stores/${store.id}/products`, {
    token: owner.token,
    body: { name: `T31 Over ${seq}`, price_minor_units: 1000, attributes: {} },
  })
  assert.equal(full.status, 409)
  assert.equal(full.body.error.code, 'LISTING_LIMIT_REACHED')
})

dbTest('reels follow the plan: a monthly count and a maximum length', async () => {
  const { owner, store } = await vendor()
  const media = async (seconds) => (await pool.query(
    `INSERT INTO media_assets (provider, provider_public_id, secure_url, owner_user_id, store_id, kind, status, duration_sec)
     VALUES ('cloudinary', $1, 'https://res.cloudinary.com/test/video/upload/t31.mp4', $2, $3, 'video', 'approved', $4) RETURNING id`,
    [`t31-${Date.now()}-${Math.random()}`, owner.user.id, store.id, seconds],
  )).rows[0].id

  const tooLong = await api('POST', `/api/v1/vendor/stores/${store.id}/posts`, { token: owner.token, body: { body: 'Long', media_ids: [await media(45)], placements: ['reels'] } })
  assert.equal(tooLong.status, 400)
  assert.equal(tooLong.body.error.code, 'REEL_TOO_LONG')

  await pool.query(
    `INSERT INTO posts (store_id, author_user_id, body, status, placements)
     SELECT $1, $2, 'T31 reel ' || g, 'published', ARRAY['reels']::text[] FROM generate_series(1, 8) g`,
    [store.id, owner.user.id],
  )
  const overLimit = await api('POST', `/api/v1/vendor/stores/${store.id}/posts`, { token: owner.token, body: { body: 'Ninth', media_ids: [await media(20)], placements: ['reels'] } })
  assert.equal(overLimit.status, 409)
  assert.equal(overLimit.body.error.code, 'REEL_LIMIT_REACHED')
  const community = await api('POST', `/api/v1/vendor/stores/${store.id}/posts`, { token: owner.token, body: { body: 'Still fine', placements: ['community'] } })
  assert.equal(community.status, 201, JSON.stringify(community.body))
})

dbTest('a vendor buys a boost: it is purchased, locked for staff, and queued after a running one', async () => {
  const { owner, store } = await vendor()
  const [productId] = await publishedProducts(store.id, 1)
  const targets = await api('GET', '/api/v1/vendor/billing/boost-targets', { token: owner.token })
  assert.ok(targets.body.items.some((item) => item.id === productId))

  const foreign = await api('POST', '/api/v1/vendor/billing/checkout', { token: owner.token, body: { accept_terms: true, purpose: 'boost', target_type: 'product', target_id: '00000000-0000-4000-8000-000000000000', days: 3 } })
  assert.equal(foreign.status, 409)
  assert.equal(foreign.body.error.code, 'TARGET_NOT_PUBLIC')

  const first = await payFor(owner.token, { purpose: 'boost', target_type: 'product', target_id: productId, days: 3 })
  assert.equal(first.payment.amount, 500)
  const second = await payFor(owner.token, { purpose: 'boost', target_type: 'product', target_id: productId, days: 7 })
  assert.equal(second.payment.amount, 1000)
  const boosts = await pool.query(`SELECT id, source, starts_at, ends_at FROM boosts WHERE target_id = $1 ORDER BY starts_at`, [productId])
  assert.equal(boosts.rows.length, 2)
  assert.ok(boosts.rows.every((row) => row.source === 'purchased'))
  assert.equal(boosts.rows[1].starts_at.getTime(), boosts.rows[0].ends_at.getTime(), 'the second starts when the first ends')

  const admin = await staff('admin')
  const change = await api('POST', `/api/v1/admin/boosts/${boosts.rows[0].id}/end`, { token: admin.token, body: {} })
  assert.equal(change.status, 409)
  assert.equal(change.body.error.code, 'BOOST_LOCKED')
  await pool.query(`DELETE FROM boosts WHERE target_id = $1`, [productId])
})

dbTest('portal: Admin reads billing; only Super Admin changes plans, and spaces apply at once', async () => {
  const admin = await staff('admin')
  const superAdmin = await staff('super_admin')
  const payments = await api('GET', '/api/v1/admin/billing/payments?status=successful', { token: admin.token })
  assert.equal(payments.status, 200, JSON.stringify(payments.body))
  assert.ok(payments.body.total >= 1)
  const subscriptions = await api('GET', '/api/v1/admin/billing/subscriptions?state=trial', { token: admin.token })
  assert.equal(subscriptions.status, 200)
  assert.ok(subscriptions.body.items.every((item) => item.state === 'trial'))
  assert.equal((await api('PATCH', '/api/v1/admin/billing/plans/growth', { token: admin.token, body: { price_monthly: 3500 } })).status, 403)

  const { owner, store } = await vendor()
  await publishedProducts(store.id, 3)
  const invalid = await api('PATCH', '/api/v1/admin/billing/plans/trial', { token: superAdmin.token, body: { price_monthly: 100 } })
  assert.equal(invalid.status, 400)
  const changed = await api('PATCH', '/api/v1/admin/billing/plans/trial', { token: superAdmin.token, body: { product_spaces: 2 } })
  try {
    assert.equal(changed.status, 200, JSON.stringify(changed.body))
    assert.equal(changed.body.plan.product_spaces, 2)
    const overview = await api('GET', '/api/v1/vendor/billing', { token: owner.token })
    assert.equal(overview.body.plan.usage.paused, 1)
  } finally {
    await api('PATCH', '/api/v1/admin/billing/plans/trial', { token: superAdmin.token, body: { product_spaces: 10 } })
  }
  const audit = await pool.query(`SELECT metadata FROM audit_log WHERE action = 'billing.plan_changed' AND actor_user_id = $1 ORDER BY created_at`, [superAdmin.id])
  assert.deepEqual(audit.rows[0].metadata.to, { product_spaces: 2 })
})

dbTest('portal: billing analytics reports revenue, add-ons and checkouts; billing actions are audited once', async () => {
  const admin = await staff('admin')
  const moderator = await staff('moderator')
  const path = '/api/v1/admin/billing/analytics?days=7'
  assert.equal((await api('GET', path, { token: moderator.token })).status, 403, 'needs billing.view')
  assert.equal((await api('GET', '/api/v1/admin/billing/analytics?from=2027-13-01', { token: admin.token })).status, 400)

  const before = await api('GET', path, { token: admin.token })
  assert.equal(before.status, 200, JSON.stringify(before.body))
  assert.equal(before.body.range.granularity, 'day')
  assert.equal(before.body.buckets.length, 7)
  assert.equal(before.body.range.currency, 'XAF')

  const { owner, vendorId } = await vendor()
  const plan = await payFor(owner.token, { purpose: 'plan', plan_code: 'growth', billing: 'monthly' })
  const spaces = await payFor(owner.token, { purpose: 'extra_spaces', quantity: 2 })
  const failed = await payFor(owner.token, { purpose: 'plan', plan_code: 'business', billing: 'weekly' }, { settleAs: 'FAILED' })
  assert.equal(failed.payment.status, 'failed')
  // A staff re-check of a finished payment is audited, and the failure is not logged twice.
  const checked = await api('POST', `/api/v1/admin/billing/payments/${failed.payment.id}/refresh`, { token: admin.token })
  assert.equal(checked.status, 200)

  const after = await api('GET', path, { token: admin.token })
  assert.equal(after.status, 200)
  const delta = (key) => after.body.totals[key] - before.body.totals[key]
  const spaceAmount = spaces.payment.amount
  assert.equal(delta('revenue'), 3000 + spaceAmount)
  assert.equal(delta('revenue_plan'), 3000)
  assert.equal(delta('revenue_extra_spaces'), spaceAmount)
  assert.equal(delta('successful_payments'), 2)
  assert.equal(delta('plan_purchases'), 1)
  assert.equal(delta('extra_spaces_sold'), 2)
  assert.equal(delta('checkouts'), 3)
  assert.equal(delta('checkouts_unsuccessful'), 1)
  assert.equal(delta('trials_started'), 1, 'the new vendor started its trial')
  const sum = (body, key) => body.series[key].reduce((total, value) => total + value, 0)
  assert.equal(sum(after.body, 'revenue_plan') - sum(before.body, 'revenue_plan'), 3000)
  assert.equal(sum(after.body, 'plans_growth') - sum(before.body, 'plans_growth'), 1)
  assert.equal(sum(after.body, 'payments_failed') - sum(before.body, 'payments_failed'), 1)
  assert.ok(after.body.snapshot.paid >= 1)
  assert.ok(after.body.breakdowns.revenue_by_plan.some((row) => row.key === 'growth_monthly' && row.amount >= 3000))
  assert.ok(after.body.recent_activity.some((entry) => entry.action === 'billing.plan_paid' && entry.target_id === plan.payment.id))
  assert.ok(after.body.recent_activity.every((entry) => entry.action.startsWith('billing.')))
  assert.equal(JSON.stringify(after.body).includes(owner.user.email), false, 'no emails in analytics')

  const audit = async (action, id) => (await pool.query(`SELECT actor_user_id, metadata FROM audit_log WHERE action = $1 AND target_id = $2`, [action, id])).rows
  assert.equal((await audit('billing.checkout_started', plan.payment.id)).length, 1)
  assert.equal((await audit('billing.checkout_started', plan.payment.id))[0].actor_user_id, owner.user.id)
  assert.equal((await audit('billing.checkout_started', failed.payment.id))[0].metadata.plan_code, 'business')
  assert.equal((await audit('billing.payment_failed', failed.payment.id)).length, 1)
  const staffCheck = await audit('billing.payment_checked', failed.payment.id)
  assert.equal(staffCheck.length, 1)
  assert.equal(staffCheck[0].actor_user_id, admin.id)
  assert.equal(staffCheck[0].metadata.status_after, 'failed')

  // A trial or plan ending is logged once, however often the upkeep job runs.
  const { vendorId: lapsedId } = await vendor()
  await lapse(lapsedId)
  await createBillingMaintenance(pool, config)()
  await createBillingMaintenance(pool, config)()
  const ended = await pool.query(`SELECT metadata FROM audit_log WHERE action = 'billing.plan_ended' AND target_id = $1`, [lapsedId])
  assert.equal(ended.rows.length, 1)
  assert.equal(ended.rows[0].metadata.plan_code, 'trial')
  assert.notEqual(vendorId, lapsedId)
})

dbTest('ending a plan (DEC-0073): the main store can then be deleted; a new store needs cover; a trial store comes back free', async () => {
  // A vendor on a paid month, with the next month already booked.
  const paying = await vendor()
  await lapse(paying.vendorId)
  await payFor(paying.owner.token, { purpose: 'plan', plan_code: 'growth', billing: 'monthly' })
  await pool.query(
    `INSERT INTO vendor_plan_periods (vendor_id, plan_code, billing, starts_at, ends_at, source)
     SELECT vendor_id, 'growth', 'monthly', ends_at, ends_at + interval '30 days', 'backfill'
     FROM vendor_plan_periods WHERE vendor_id = $1 AND source = 'payment'`,
    [paying.vendorId],
  )
  const token = paying.owner.token
  const deleteMain = () => api('DELETE', `/api/v1/vendor/stores/${paying.store.id}`, { token, body: { confirm_name: paying.store.name } })

  // While the plan runs, the main store cannot be deleted.
  const blocked = await deleteMain()
  assert.equal(blocked.status, 409, JSON.stringify(blocked.body))
  assert.equal(blocked.body.error.code, 'PLAN_ACTIVE')

  // Ending the plan needs a confirmation; nothing is refunded.
  assert.equal((await api('POST', '/api/v1/vendor/billing/end-plan', { token, body: {} })).body.error.code, 'CONFIRMATION_REQUIRED')
  const ended = await api('POST', '/api/v1/vendor/billing/end-plan', { token, body: { confirm: true } })
  assert.equal(ended.status, 200, JSON.stringify(ended.body))
  assert.equal(ended.body.ended.plan_code, 'growth')
  assert.equal(ended.body.ended.cancelled_periods, 1)
  assert.equal(ended.body.ended.refund, false)
  assert.equal(ended.body.plan.state, 'lapsed')
  assert.equal((await api('POST', '/api/v1/vendor/billing/end-plan', { token, body: { confirm: true } })).body.error.code, 'NO_PAID_PLAN')
  const audit = await pool.query(`SELECT actor_user_id, metadata FROM audit_log WHERE action = 'billing.plan_cancelled' AND target_id = $1`, [paying.vendorId])
  assert.equal(audit.rows.length, 1)
  assert.equal(audit.rows[0].actor_user_id, paying.owner.user.id)
  assert.equal(audit.rows[0].metadata.refund, false)

  // The vendor was told at once; the lapse job does not announce it again.
  await createBillingMaintenance(pool, config)()
  const notices = await pool.query(`SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND type = 'billing.plan_ended'`, [paying.owner.user.id])
  assert.equal(notices.rows[0].n, 1)
  const jobAudit = await pool.query(`SELECT count(*)::int AS n FROM audit_log WHERE action = 'billing.plan_ended' AND target_id = $1`, [paying.vendorId])
  assert.equal(jobAudit.rows[0].n, 0)

  // Now the store can go; without cover a new one needs a plan first.
  const removed = await deleteMain()
  assert.equal(removed.status, 200, JSON.stringify(removed.body))
  const again = await api('POST', '/api/v1/vendor/stores', { token, body: { name: `T31 Again ${Date.now()}` } })
  assert.equal(again.status, 409, JSON.stringify(again.body))
  assert.equal(again.body.error.code, 'PLAN_REQUIRED')

  // A vendor in the trial deletes the store and opens a new one for free; the trial is not restarted.
  const trial = await vendor()
  const before = await pool.query(`SELECT starts_at, ends_at FROM vendor_plan_periods WHERE vendor_id = $1 AND billing = 'trial'`, [trial.vendorId])
  const gone = await api('DELETE', `/api/v1/vendor/stores/${trial.store.id}`, { token: trial.owner.token, body: { confirm_name: trial.store.name } })
  assert.equal(gone.status, 200, JSON.stringify(gone.body))
  const reopened = await api('POST', '/api/v1/vendor/stores', { token: trial.owner.token, body: { name: `T31 Fresh ${Date.now()}` } })
  assert.equal(reopened.status, 201, JSON.stringify(reopened.body))
  assert.equal(reopened.body.is_main, true)
  const after = await pool.query(`SELECT starts_at, ends_at FROM vendor_plan_periods WHERE vendor_id = $1 AND billing = 'trial'`, [trial.vendorId])
  assert.deepEqual(after.rows, before.rows)
  assert.equal((await api('GET', '/api/v1/vendor/billing', { token: trial.owner.token })).body.plan.state, 'trial')

  // Only a Super Admin declines (closes) a store, even one in its trial.
  const admin = await staff('admin')
  const decline = await api('PATCH', `/api/v1/admin/stores/${reopened.body.id}`, { token: admin.token, body: { status: 'closed', reason: 'Not a real shop' } })
  assert.equal(decline.status, 403, JSON.stringify(decline.body))
  assert.equal(decline.body.error.code, 'CLOSE_SUPER_ADMIN_ONLY')
  const superAdmin = await staff('super_admin')
  assert.equal((await api('PATCH', `/api/v1/admin/stores/${reopened.body.id}`, { token: superAdmin.token, body: { status: 'closed', reason: 'Not a real shop' } })).status, 200)
})
