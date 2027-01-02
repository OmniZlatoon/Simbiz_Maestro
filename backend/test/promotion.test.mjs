import assert from 'node:assert/strict'
import { once } from 'node:events'
import test, { after, before } from 'node:test'
import { resolveTestDatabaseUrl as resolveDatabaseUrl } from './support/database.mjs'
import { adminTokenFor } from './support/admin-session.mjs'
import { createApp } from '../dist/app.js'
import { loadConfig } from '../dist/platform/config/config.js'
import { createDatabasePool } from '../dist/platform/database/pool.js'

/**
 * Boosts (DEC-0065, DEC-0066): staff switch boosts on and may change or end
 * the ones they granted; a boost the vendor paid for is locked; boosted items
 * fill the Sponsored slots of the pipeline feeds and carry sponsored: true.
 */

const TEST_JWT_SECRET = 'promotion-test-jwt-secret'
const PASSWORD = 'Str0ngPassw0rd!'
const HOUR = 60 * 60 * 1000

let pool
let server
let baseUrl
let seq = 0
const madeBoosts = []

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

async function register(label) {
  seq += 1
  const email = `t30-${label}-${Date.now()}-${seq}@example.test`
  const response = await api('POST', '/api/v1/auth/register', { body: { email, password: PASSWORD, display_name: `T30 ${label} ${seq}`, locale: 'en' } })
  assert.equal(response.status, 201, JSON.stringify(response.body))
  return { user: response.body.user, token: response.body.tokens.access_token }
}

async function staff(role) {
  seq += 1
  const inserted = await pool.query('INSERT INTO users (email, display_name) VALUES ($1, $2) RETURNING id', [`t30-${role}-${Date.now()}-${seq}@example.test`, `T30 Staff ${seq}`])
  const id = inserted.rows[0].id
  await pool.query('INSERT INTO user_roles (user_id, role_key, granted_by) VALUES ($1, $2, $1)', [id, role])
  return { id, token: await adminTokenFor(pool, TEST_JWT_SECRET, id) }
}

/** An active vendor with a public main store, `count` published products and one reel. */
async function vendorWithItems(count) {
  const owner = await register('vendor')
  const onboarded = await api('POST', '/api/v1/vendor/onboarding', {
    token: owner.token,
    body: { business_name: `T30 Biz ${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, business_description: 'Boost test vendor', consents: { terms_accepted: true } },
  })
  assert.equal(onboarded.status, 201, JSON.stringify(onboarded.body))
  const store = onboarded.body.main_store
  await pool.query(`UPDATE vendors SET status = 'active' WHERE id = $1`, [onboarded.body.vendor.id])
  await pool.query(`UPDATE stores SET status = 'active' WHERE id = $1`, [store.id])
  const category = await pool.query(
    `INSERT INTO categories (slug, names, is_physical_goods, allows_services) VALUES ($1, $2, true, false) RETURNING id`,
    [`t30-cat-${Date.now()}-${seq}`, JSON.stringify({ en: 'T30', fr: 'T30' })],
  )
  const products = []
  for (let index = 0; index < count; index += 1) {
    const created = await api('POST', `/api/v1/vendor/stores/${store.id}/products`, {
      token: owner.token,
      body: { name: `T30 Product ${index} ${Math.random().toString(36).slice(2, 8)}`, description: 'Boost test', price_minor_units: 1000, category_id: category.rows[0].id, attributes: {} },
    })
    assert.equal(created.status, 201, JSON.stringify(created.body))
    await pool.query(`UPDATE products SET status = 'published', published_at = now() WHERE id = $1`, [created.body.id])
    products.push(created.body.id)
  }
  const media = await pool.query(
    `INSERT INTO media_assets (provider, provider_public_id, secure_url, store_id, kind, status)
     VALUES ('cloudinary', $1, 'https://res.cloudinary.com/test/image/upload/t30.jpg', $2, 'image', 'approved') RETURNING id`,
    [`t30-${Date.now()}-${seq}`, store.id],
  )
  const reel = await pool.query(
    `INSERT INTO posts (store_id, author_user_id, body, status, placements)
     VALUES ($1, $2, 'T30 boosted reel', 'published', ARRAY['reels']::text[]) RETURNING id`,
    [store.id, owner.user.id],
  )
  await pool.query(`INSERT INTO post_media (post_id, media_id, sort_order, is_primary) VALUES ($1, $2, 0, true)`, [reel.rows[0].id, media.rows[0].id])
  const community = await pool.query(
    `INSERT INTO posts (store_id, author_user_id, body, status, placements)
     VALUES ($1, $2, 'T30 community post', 'published', ARRAY['community']::text[]) RETURNING id`,
    [store.id, owner.user.id],
  )
  return { owner, store, products, reelId: reel.rows[0].id, communityPostId: community.rows[0].id }
}

async function grant(token, body) {
  const result = await api('POST', '/api/v1/admin/boosts', { token, body })
  if (result.status === 201) madeBoosts.push(result.body.id)
  return result
}

async function insertPurchased(targetType, targetId, storeId) {
  const result = await pool.query(
    `INSERT INTO boosts (target_type, target_id, store_id, source, starts_at, ends_at)
     VALUES ($1, $2, $3, 'purchased', now() - interval '1 hour', now() + interval '3 days') RETURNING id`,
    [targetType, targetId, storeId],
  )
  madeBoosts.push(result.rows[0].id)
  return result.rows[0].id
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
  if (pool !== undefined) {
    // Later test files must not see this file's boosts in their feeds.
    if (madeBoosts.length > 0) await pool.query('DELETE FROM boosts WHERE id = ANY($1::uuid[])', [madeBoosts]).catch(() => {})
    await pool.end()
  }
})

dbTest('boosts: staff grant, change and end them; paid boosts are locked', async () => {
  const admin = await staff('admin')
  const superAdmin = await staff('super_admin')
  const shopper = await register('shopper')
  const { store, products, reelId, communityPostId } = await vendorWithItems(3)
  const inAWeek = new Date(Date.now() + 7 * 24 * HOUR).toISOString()

  // Only portal staff with boosts.manage.
  assert.equal((await api('GET', '/api/v1/admin/boosts')).status, 401)
  assert.ok([401, 403].includes((await api('GET', '/api/v1/admin/boosts', { token: shopper.token })).status))

  // Finding items to boost.
  const found = await api('GET', `/api/v1/admin/boosts/targets?type=product&q=${products[0]}`, { token: admin.token })
  assert.equal(found.status, 200, JSON.stringify(found.body))
  assert.deepEqual(found.body.items.map((item) => item.id), [products[0]])
  assert.equal((await api('GET', '/api/v1/admin/boosts/targets?type=product&q=x', { token: admin.token })).status, 400)

  // Admin switches one on (starts now).
  const created = await grant(admin.token, { target_type: 'product', target_id: products[0], ends_at: inAWeek, note: 'Launch week' })
  assert.equal(created.status, 201, JSON.stringify(created.body))
  assert.equal(created.body.state, 'live')
  assert.equal(created.body.source, 'granted')
  assert.equal(created.body.editable, true)
  assert.equal(created.body.store.id, store.id)

  // Super Admin too; a scheduled one on a store.
  const later = new Date(Date.now() + 2 * 24 * HOUR).toISOString()
  const scheduled = await grant(superAdmin.token, { target_type: 'store', target_id: store.id, starts_at: later, ends_at: inAWeek })
  assert.equal(scheduled.status, 201, JSON.stringify(scheduled.body))
  assert.equal(scheduled.body.state, 'scheduled')

  // Rules: no overlap, public items only, reels only for posts, valid periods.
  assert.equal((await grant(admin.token, { target_type: 'product', target_id: products[0], ends_at: inAWeek })).body.error.code, 'BOOST_OVERLAP')
  await pool.query(`UPDATE products SET status = 'draft' WHERE id = $1`, [products[2]])
  assert.equal((await grant(admin.token, { target_type: 'product', target_id: products[2], ends_at: inAWeek })).body.error.code, 'TARGET_NOT_PUBLIC')
  assert.equal((await grant(admin.token, { target_type: 'post', target_id: communityPostId, ends_at: inAWeek })).body.error.code, 'TARGET_NOT_PUBLIC')
  assert.equal((await grant(admin.token, { target_type: 'product', target_id: products[1], ends_at: new Date(Date.now() - HOUR).toISOString() })).status, 400)
  assert.equal((await grant(admin.token, { target_type: 'product', target_id: products[1], ends_at: new Date(Date.now() + 91 * 24 * HOUR).toISOString() })).status, 400)
  assert.equal((await grant(admin.token, { target_type: 'product', target_id: products[1], starts_at: new Date(Date.now() - 24 * HOUR).toISOString(), ends_at: inAWeek })).status, 400)

  // Changing a granted boost: the end of a live one, anything of a scheduled one.
  const sooner = new Date(Date.now() + 3 * 24 * HOUR).toISOString()
  const changed = await api('PATCH', `/api/v1/admin/boosts/${created.body.id}`, { token: admin.token, body: { ends_at: sooner } })
  assert.equal(changed.status, 200, JSON.stringify(changed.body))
  assert.equal(changed.body.ends_at, sooner)
  const moveStart = await api('PATCH', `/api/v1/admin/boosts/${created.body.id}`, { token: admin.token, body: { starts_at: later } })
  assert.equal(moveStart.body.error.code, 'BOOST_STARTED')
  const reschedule = await api('PATCH', `/api/v1/admin/boosts/${scheduled.body.id}`, { token: admin.token, body: { starts_at: sooner } })
  assert.equal(reschedule.status, 200, JSON.stringify(reschedule.body))

  // Ending it (the scheduled one is cancelled).
  const ended = await api('POST', `/api/v1/admin/boosts/${scheduled.body.id}/end`, { token: admin.token, body: { reason: 'Store asked to stop' } })
  assert.equal(ended.status, 200, JSON.stringify(ended.body))
  assert.equal(ended.body.state, 'ended_early')
  assert.equal(ended.body.editable, false)
  assert.equal((await api('POST', `/api/v1/admin/boosts/${scheduled.body.id}/end`, { token: admin.token })).body.error.code, 'BOOST_OVER')

  // A boost the vendor paid for: listed, never changed or ended by staff.
  const paid = await insertPurchased('post', reelId, store.id)
  for (const token of [admin.token, superAdmin.token]) {
    const edit = await api('PATCH', `/api/v1/admin/boosts/${paid}`, { token, body: { ends_at: inAWeek } })
    assert.equal(edit.status, 409)
    assert.equal(edit.body.error.code, 'BOOST_LOCKED')
    assert.equal((await api('POST', `/api/v1/admin/boosts/${paid}/end`, { token })).body.error.code, 'BOOST_LOCKED')
  }
  const unchanged = await pool.query('SELECT ended_at, ends_at > now() + interval \'2 days\' AS still_long FROM boosts WHERE id = $1', [paid])
  assert.equal(unchanged.rows[0].ended_at, null)
  assert.equal(unchanged.rows[0].still_long, true)

  const listed = await api('GET', '/api/v1/admin/boosts?state=live', { token: admin.token })
  assert.equal(listed.status, 200, JSON.stringify(listed.body))
  const paidRow = listed.body.items.find((item) => item.id === paid)
  assert.equal(paidRow.source, 'purchased')
  assert.equal(paidRow.editable, false)
  assert.equal(paidRow.target_visible, true)
  assert.ok(listed.body.counts.live >= 2)
  assert.equal((await api('GET', '/api/v1/admin/boosts?state=nope', { token: admin.token })).status, 400)

  // Hidden with the item: the boost stays, the listing says it is not shown.
  await pool.query(`UPDATE posts SET status = 'hidden' WHERE id = $1`, [reelId])
  const hidden = await api('GET', '/api/v1/admin/boosts?state=live&target_type=post', { token: admin.token })
  assert.equal(hidden.body.items.find((item) => item.id === paid).target_visible, false)
  await pool.query(`UPDATE posts SET status = 'published' WHERE id = $1`, [reelId])

  // Every change is in the audit log.
  const audit = await pool.query(
    `SELECT action FROM audit_log WHERE target_type = 'boost' AND target_id = ANY($1::uuid[]) ORDER BY created_at`,
    [[created.body.id, scheduled.body.id]],
  )
  const actions = audit.rows.map((row) => row.action)
  assert.equal(actions.filter((action) => action === 'boost.granted').length, 2)
  assert.equal(actions.filter((action) => action === 'boost.changed').length, 2)
  assert.equal(actions.filter((action) => action === 'boost.ended').length, 1)
})

dbTest('boosts: Sponsored slots in the products, stores and reels feeds', async () => {
  const admin = await staff('admin')
  const { store, products, reelId } = await vendorWithItems(8)
  const inAWeek = new Date(Date.now() + 7 * 24 * HOUR).toISOString()
  const seed = 'sponsored-visit-01'
  const productFeed = async () => {
    const result = await api('GET', `/api/v1/products?sort=for_you&seed=${seed}&store=${store.slug}&limit=50`)
    assert.equal(result.status, 200, JSON.stringify(result.body))
    return result.body.items
  }

  // No boosts: nothing is Sponsored.
  assert.ok((await productFeed()).every((item) => item.sponsored === false))

  // Two boosted products among eight: the 6th slot, then after the last organic item.
  for (const productId of products.slice(0, 2)) {
    assert.equal((await grant(admin.token, { target_type: 'product', target_id: productId, ends_at: inAWeek })).status, 201)
  }
  const boostedFeed = await productFeed()
  assert.equal(boostedFeed.length, 8)
  const sponsoredAt = boostedFeed.map((item, index) => (item.sponsored ? index : -1)).filter((index) => index >= 0)
  assert.deepEqual(sponsoredAt, [5, 7])
  assert.deepEqual(new Set(sponsoredAt.map((index) => boostedFeed[index].id)), new Set(products.slice(0, 2)))

  // The label follows the boosted item everywhere it appears (FR-BILL-011):
  // other sorts keep their order but label it, and so do the store's list,
  // the product page and search.
  const boostedIds = new Set(products.slice(0, 2))
  const labelledIn = (items) => items.filter((item) => item.sponsored).map((item) => item.id).sort()
  const newest = await api('GET', `/api/v1/products?sort=newest&store=${store.slug}&limit=50`)
  assert.deepEqual(labelledIn(newest.body.items), [...boostedIds].sort())
  const storeList = await api('GET', `/api/v1/stores/${store.slug}/products?limit=50`)
  assert.equal(storeList.status, 200, JSON.stringify(storeList.body))
  assert.deepEqual(labelledIn(storeList.body.items), [...boostedIds].sort())
  const detail = await api('GET', `/api/v1/products/${products[0]}`)
  assert.equal(detail.status, 200, JSON.stringify(detail.body))
  assert.equal(detail.body.sponsored, true)
  assert.equal((await api('GET', `/api/v1/products/${products[4]}`)).body.sponsored, false)

  // A hidden item's boost is not shown; an ended boost stops at once.
  await pool.query(`UPDATE products SET status = 'draft' WHERE id = $1`, [products[0]])
  const withoutHidden = await productFeed()
  assert.equal(withoutHidden.length, 7)
  assert.deepEqual(withoutHidden.filter((item) => item.sponsored).map((item) => item.id), [products[1]])
  await pool.query(`UPDATE products SET status = 'published' WHERE id = $1`, [products[0]])
  const live = await api('GET', '/api/v1/admin/boosts?state=live&target_type=product', { token: admin.token })
  for (const row of live.body.items.filter((item) => products.includes(item.target_id))) {
    assert.equal((await api('POST', `/api/v1/admin/boosts/${row.id}/end`, { token: admin.token })).status, 200)
  }
  assert.ok((await productFeed()).every((item) => item.sponsored === false))

  // Stores and reels.
  assert.equal((await grant(admin.token, { target_type: 'store', target_id: store.id, ends_at: inAWeek })).status, 201)
  const stores = []
  for (let page = 1; page <= 20; page += 1) {
    const result = await api('GET', `/api/v1/stores?sort=for_you&seed=${seed}&page=${page}&limit=50`)
    assert.equal(result.status, 200, JSON.stringify(result.body))
    stores.push(...result.body.items)
    if (!result.body.has_next) break
  }
  assert.equal(stores.find((item) => item.id === store.id)?.sponsored, true)
  assert.equal(stores.filter((item) => item.sponsored).length, 1)
  const storePage = await api('GET', `/api/v1/stores/${store.slug}`)
  assert.equal(storePage.status, 200, JSON.stringify(storePage.body))
  assert.equal(storePage.body.sponsored, true)
  const popular = await api('GET', '/api/v1/stores?sort=new&limit=50')
  assert.equal(popular.body.items.find((item) => item.id === store.id)?.sponsored, true)

  // A shopper's own lists label them too: Following and Saved.
  const shopper = await register('sponsored-shopper')
  assert.ok((await api('PUT', `/api/v1/stores/${store.id}/follow`, { token: shopper.token })).status < 300)
  const following = await api('GET', '/api/v1/users/me/following', { token: shopper.token })
  assert.equal(following.status, 200, JSON.stringify(following.body))
  assert.equal(following.body.items.find((item) => item.store_id === store.id)?.sponsored, true)
  assert.equal((await grant(admin.token, { target_type: 'product', target_id: products[2], ends_at: inAWeek })).status, 201)
  for (const productId of [products[2], products[3]]) {
    const saved = await api('PUT', '/api/v1/saves', { token: shopper.token, body: { target_type: 'product', target_id: productId } })
    assert.ok(saved.status < 300, JSON.stringify(saved.body))
  }
  const savedList = await api('GET', '/api/v1/users/me/saved', { token: shopper.token })
  assert.equal(savedList.status, 200, JSON.stringify(savedList.body))
  const savedById = new Map(savedList.body.items.map((item) => [item.target_id, item.product?.sponsored]))
  assert.equal(savedById.get(products[2]), true)
  assert.equal(savedById.get(products[3]), false)

  assert.equal((await grant(admin.token, { target_type: 'post', target_id: reelId, ends_at: inAWeek })).status, 201)
  const reels = []
  for (let page = 1; page <= 50; page += 1) {
    const result = await api('GET', `/api/v1/posts/reels?seed=${seed}&page=${page}&limit=50`)
    assert.equal(result.status, 200, JSON.stringify(result.body))
    reels.push(...result.body.items)
    if (!result.body.pagination.has_next) break
  }
  const reelIndex = reels.findIndex((item) => item.id === reelId)
  assert.ok(reelIndex >= 0)
  assert.equal(reels[reelIndex].sponsored, true)
  // The same post on its own page and in the store's post list.
  const postPage = await api('GET', `/api/v1/posts/${reelId}`)
  assert.equal(postPage.status, 200, JSON.stringify(postPage.body))
  assert.equal(postPage.body.post.sponsored, true)
  const community = await api('GET', `/api/v1/posts?store_id=${store.id}&placement=reels&limit=50`)
  assert.equal(community.status, 200, JSON.stringify(community.body))
  assert.equal(community.body.items.find((item) => item.id === reelId)?.sponsored, true)
  // Boosted reels sit in Sponsored slots: the 6th, 12th, … (other boosted reels may be live).
  const sponsoredReels = reels.map((item, index) => (item.sponsored ? index : -1)).filter((index) => index >= 0)
  const slots = Math.floor(reels.length / 6)
  for (const [rank, index] of sponsoredReels.entries()) {
    if (rank < slots) assert.equal(index, rank * 6 + 5)
  }
})
