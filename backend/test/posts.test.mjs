import assert from 'node:assert/strict'
import { once } from 'node:events'
import test, { after, before } from 'node:test'
import { resolveTestDatabaseUrl as resolveDatabaseUrl } from './support/database.mjs'
import { createApp } from '../dist/app.js'
import { loadConfig } from '../dist/platform/config/config.js'
import { createDatabasePool } from '../dist/platform/database/pool.js'
import { loadViewerAffinity, AFFINITY_WEIGHTS } from '../dist/platform/ranking/affinity.js'

const TEST_JWT_SECRET = 'posts-test-jwt-secret'

let pool
let server
let baseUrl
let seq = 0

function uniqueEmail() {
  seq += 1
  return `t16-user-${Date.now()}-${seq}@example.test`
}

async function api(method, urlPath, { token, body } = {}) {
  const headers = { 'content-type': 'application/json' }
  if (token !== undefined) headers.authorization = `Bearer ${token}`
  const response = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  let json = null
  try { json = JSON.parse(text) } catch { /* non-json */ }
  return { status: response.status, body: json, headers: response.headers }
}

async function registerAndLogin(overrides = {}) {
  const email = uniqueEmail()
  const registered = await api('POST', '/api/v1/auth/register', {
    body: {
      email,
      password: 'Str0ngPassw0rd!',
      display_name: `T16 User ${seq}`,
      locale: 'en',
      ...overrides,
    },
  })
  assert.equal(registered.status, 201, JSON.stringify(registered.body))
  return { user: registered.body.user, tokens: registered.body.tokens }
}

async function onboard(token, overrides = {}) {
  return api('POST', '/api/v1/vendor/onboarding', {
    token,
    body: {
      business_name: `T16 Biz ${Date.now()}-${seq}-${Math.random().toString(36).slice(2, 8)}`,
      business_description: 'Test vendor business',
      consents: { terms_accepted: true },
      ...overrides,
    },
  })
}

async function setVendorStatus(vendorId, status) {
  await pool.query('UPDATE vendors SET status = $2 WHERE id = $1', [vendorId, status])
}

async function seedActiveStore() {
  const { user, tokens } = await registerAndLogin()
  const created = await onboard(tokens.access_token, { business_name: `T16 Store ${Date.now()}-${seq}-${Math.random().toString(36).slice(2, 8)}` })
  assert.equal(created.status, 201, JSON.stringify(created.body))
  await setVendorStatus(created.body.vendor.id, 'active')
  const storeId = created.body.main_store.id
  await pool.query(`UPDATE stores SET status = 'active' WHERE id = $1`, [storeId])
  return { user, token: tokens.access_token, vendorId: created.body.vendor.id, storeId, storeSlug: created.body.main_store.slug }
}

async function insertMediaAsset({ storeId = null, ownerUserId = null, status = 'approved', kind = 'image' } = {}) {
  const result = await pool.query(
    `INSERT INTO media_assets (provider, provider_public_id, secure_url, owner_user_id, store_id, kind, status)
     VALUES ('cloudinary', $1, $2, $3, $4, $5, $6)
     RETURNING id`,
    [
      `t16-${Date.now()}-${seq}-${Math.random().toString(36).slice(2, 8)}`,
      `https://res.cloudinary.com/test/image/upload/t16-${seq}.${kind === 'video' ? 'mp4' : 'jpg'}`,
      ownerUserId,
      storeId,
      kind,
      status,
    ],
  )
  return result.rows[0].id
}

before(async () => {
  pool = createDatabasePool(resolveDatabaseUrl())
  try {
    await pool.query('SELECT 1')
  } catch {
    await pool.end()
    return
  }
  const config = loadConfig({
    DATABASE_URL: resolveDatabaseUrl(),
    JWT_SECRET: TEST_JWT_SECRET,
    NODE_ENV: 'test',
  })
  const app = createApp({ async checkDatabase() {} }, { pool, config })
  server = app.listen(0)
  await once(server, 'listening')
  const address = server.address()
  baseUrl = `http://127.0.0.1:${address.port}`
})

after(async () => {
  if (server !== undefined) {
    server.close()
    await once(server, 'close')
  }
  if (pool !== undefined) {
    await pool.query(
      `UPDATE users SET status = 'deleted', deleted_at = now()
       WHERE email LIKE 't16-user-%@example.test' AND deleted_at IS NULL`,
    )
    await pool.end()
  }
})

function dbTest(name, fn) {
  test(name, async (t) => {
    if (baseUrl === undefined) {
      t.skip('development database is not reachable')
      return
    }
    await fn(t)
  })
}

dbTest('public feed: published-only, store/media filters, reels endpoint', async () => {
  const { user, token, storeId } = await seedActiveStore()
  const imageId = await insertMediaAsset({ storeId, kind: 'image' })
  const videoId = await insertMediaAsset({ storeId, kind: 'video' })

  const imagePost = await api('POST', `/api/v1/vendor/stores/${storeId}/posts`, {
    token,
    body: { body: `T16 image post ${seq}`, media_ids: [imageId] },
  })
  assert.equal(imagePost.status, 201, JSON.stringify(imagePost.body))
  const videoPost = await api('POST', `/api/v1/vendor/stores/${storeId}/posts`, {
    token,
    body: { body: `T16 video post ${seq}`, media_ids: [videoId] },
  })
  assert.equal(videoPost.status, 201, JSON.stringify(videoPost.body))

  const feed = await api('GET', `/api/v1/posts?store_id=${storeId}`)
  assert.equal(feed.status, 200)
  const ids = feed.body.items.map((item) => item.id)
  assert.ok(ids.includes(imagePost.body.post.id))
  assert.ok(ids.includes(videoPost.body.post.id))

  const imagesOnly = await api('GET', `/api/v1/posts?store_id=${storeId}&media=image`)
  assert.ok(imagesOnly.body.items.every((item) => item.media.every((m) => m.kind === 'image')))
  assert.ok(imagesOnly.body.items.some((item) => item.id === imagePost.body.post.id))
  assert.ok(!imagesOnly.body.items.some((item) => item.id === videoPost.body.post.id))

  // The pipeline shuffles reels (DEC-0065), so read a page large enough to hold them all.
  const reels = await api('GET', '/api/v1/posts/reels?limit=100')
  assert.equal(reels.status, 200)
  assert.ok(reels.body.items.some((item) => item.id === videoPost.body.post.id))
  // Reels hold photo and video posts placed in reels (PO decision D4);
  // a video post without explicit placements defaults into reels.
  assert.ok(reels.body.items.every((item) => item.placements.includes('reels')))
  assert.ok(reels.body.items.every((item) => item.media.some((m) => m.kind === 'video' || m.kind === 'image')))
  assert.ok(!reels.body.items.some((item) => item.id === imagePost.body.post.id))

  // Hide the video post — it must vanish from feed and reels.
  const hidden = await api('POST', `/api/v1/vendor/stores/${storeId}/posts/${videoPost.body.post.id}/status`, {
    token,
    body: { status: 'hidden' },
  })
  assert.equal(hidden.status, 200)
  const feedAfter = await api('GET', `/api/v1/posts?store_id=${storeId}`)
  assert.ok(!feedAfter.body.items.some((item) => item.id === videoPost.body.post.id))
  const detail = await api('GET', `/api/v1/posts/${videoPost.body.post.id}`)
  assert.equal(detail.status, 404)

  // Invalid params.
  const badStore = await api('GET', '/api/v1/posts?store_id=not-a-uuid')
  assert.equal(badStore.status, 400)
  const badMedia = await api('GET', '/api/v1/posts?media=audio')
  assert.equal(badMedia.status, 400)

  void user
})

dbTest('vendor CRUD: auth, permission, ownership, validation', async () => {
  const { token, storeId } = await seedActiveStore()
  const other = await seedActiveStore()
  const imageId = await insertMediaAsset({ storeId, kind: 'image' })
  const pendingId = await insertMediaAsset({ storeId, status: 'pending', kind: 'image' })

  // Anonymous cannot create.
  const anon = await api('POST', `/api/v1/vendor/stores/${storeId}/posts`, { body: { body: 'anon' } })
  assert.equal(anon.status, 401)

  // Regular user without vendor role cannot create.
  const plain = await registerAndLogin()
  const forbidden = await api('POST', `/api/v1/vendor/stores/${storeId}/posts`, {
    token: plain.tokens.access_token,
    body: { body: 'nope' },
  })
  assert.equal(forbidden.status, 403)

  // Empty body rejected; pending media rejected.
  const empty = await api('POST', `/api/v1/vendor/stores/${storeId}/posts`, { token, body: { body: '   ' } })
  assert.equal(empty.status, 400)
  const pending = await api('POST', `/api/v1/vendor/stores/${storeId}/posts`, {
    token,
    body: { body: 'pending media', media_ids: [pendingId] },
  })
  assert.equal(pending.status, 400)
  assert.equal(pending.body.error.code, 'MEDIA_NOT_ATTACHABLE')

  // Foreign store is a 404, not a leak.
  const foreign = await api('POST', `/api/v1/vendor/stores/${other.storeId}/posts`, {
    token,
    body: { body: 'foreign store' },
  })
  assert.equal(foreign.status, 404)

  // Create + update + delete round-trip.
  const created = await api('POST', `/api/v1/vendor/stores/${storeId}/posts`, {
    token,
    body: { body: `T16 crud ${seq}`, media_ids: [imageId] },
  })
  assert.equal(created.status, 201, JSON.stringify(created.body))
  const postId = created.body.post.id
  assert.equal(created.body.post.media.length, 1)
  assert.equal(created.body.post.media[0].id, imageId)

  const vendorList = await api('GET', `/api/v1/vendor/stores/${storeId}/posts`, { token })
  assert.ok(vendorList.body.items.some((item) => item.id === postId))

  const updated = await api('PATCH', `/api/v1/vendor/stores/${storeId}/posts/${postId}`, {
    token,
    body: { body: `T16 crud updated ${seq}` },
  })
  assert.equal(updated.status, 200)
  assert.equal(updated.body.post.body, `T16 crud updated ${seq}`)

  // Status endpoint rejects moderation-reserved values.
  const badStatus = await api('POST', `/api/v1/vendor/stores/${storeId}/posts/${postId}/status`, {
    token,
    body: { status: 'removed' },
  })
  assert.equal(badStatus.status, 400)

  const deleted = await api('DELETE', `/api/v1/vendor/stores/${storeId}/posts/${postId}`, { token })
  assert.equal(deleted.status, 200)
  const gone = await api('GET', `/api/v1/posts/${postId}`)
  assert.equal(gone.status, 404)
})

dbTest('post comments: auth required, create, vendor-owner notification', async () => {
  const { user: commenter } = await registerAndLogin()
  const { token: vendorToken, storeId, user: vendorUser } = await seedActiveStore()
  const imageId = await insertMediaAsset({ storeId, kind: 'image' })
  const created = await api('POST', `/api/v1/vendor/stores/${storeId}/posts`, {
    token: vendorToken,
    body: { body: `T16 comments ${seq}`, media_ids: [imageId] },
  })
  assert.equal(created.status, 201)
  const postId = created.body.post.id

  // Anonymous comment → 401.
  const anon = await api('POST', `/api/v1/posts/${postId}/comments`, { body: { body: 'hi' } })
  assert.equal(anon.status, 401)

  // Vendor commenting on own post → allowed but no self-notification.
  const own = await api('POST', `/api/v1/posts/${postId}/comments`, {
    token: vendorToken,
    body: { body: 'vendor self comment' },
  })
  assert.equal(own.status, 201)

  // Regular user comment → 201 + notification to vendor owner.
  const { tokens: commenterTokens } = await registerAndLogin()
  void commenter
  const commented = await api('POST', `/api/v1/posts/${postId}/comments`, {
    token: commenterTokens.access_token,
    body: { body: 'nice post' },
  })
  assert.equal(commented.status, 201, JSON.stringify(commented.body))

  const list = await api('GET', `/api/v1/posts/${postId}/comments`)
  assert.ok(list.body.items.some((item) => item.body === 'nice post'))

  const notif = await pool.query(
    `SELECT count(*)::int AS c FROM notifications
     WHERE user_id = $1 AND type = 'post_comment'`,
    [vendorUser.id],
  )
  assert.ok(notif.rows[0].c >= 1, 'expected post_comment notification for vendor owner')
})

dbTest('comment replies: one-level threads on posts, notifications, cascade delete', async () => {
  const { token: vendorToken, storeId } = await seedActiveStore()
  const imageId = await insertMediaAsset({ storeId, kind: 'image' })
  const created = await api('POST', `/api/v1/vendor/stores/${storeId}/posts`, {
    token: vendorToken,
    body: { body: `T16 replies ${seq}`, media_ids: [imageId] },
  })
  assert.equal(created.status, 201)
  const postId = created.body.post.id
  const { user: authorUser, tokens: author } = await registerAndLogin()
  const { tokens: replier } = await registerAndLogin()

  const root = await api('POST', `/api/v1/posts/${postId}/comments`, {
    token: author.access_token,
    body: { body: 'Does it come in blue?' },
  })
  assert.equal(root.status, 201, JSON.stringify(root.body))
  const rootId = root.body.comment.id

  // Replying needs an account.
  assert.equal((await api('POST', `/api/v1/comments/${rootId}/replies`, { body: { body: 'hi' } })).status, 401)

  const reply = await api('POST', `/api/v1/comments/${rootId}/replies`, {
    token: replier.access_token,
    body: { body: 'Yes, I bought the blue one.' },
  })
  assert.equal(reply.status, 201, JSON.stringify(reply.body))
  assert.equal(reply.body.parent_id, rootId)
  assert.equal(reply.body.target_type, 'post')

  // A reply to a reply joins the same top-level thread.
  const nested = await api('POST', `/api/v1/comments/${reply.body.id}/replies`, {
    token: author.access_token,
    body: { body: 'Thanks!' },
  })
  assert.equal(nested.status, 201, JSON.stringify(nested.body))
  assert.equal(nested.body.parent_id, rootId)

  // Validation and unknown parents.
  assert.equal((await api('POST', `/api/v1/comments/${rootId}/replies`, {
    token: replier.access_token,
    body: { body: '  ' },
  })).status, 400)
  assert.equal((await api('POST', '/api/v1/comments/00000000-0000-4000-8000-000000000000/replies', {
    token: replier.access_token,
    body: { body: 'hello' },
  })).status, 404)

  // The post list holds top-level comments only, with a reply count.
  const list = await api('GET', `/api/v1/posts/${postId}/comments`)
  assert.equal(list.body.items.length, 1)
  assert.equal(list.body.items[0].reply_count, 2)

  const replies = await api('GET', `/api/v1/comments/${rootId}/replies`)
  assert.equal(replies.status, 200)
  assert.deepEqual(replies.body.items.map((item) => item.body), ['Yes, I bought the blue one.', 'Thanks!'])
  assert.equal(replies.body.pagination.total, 2)

  // The thread starter is told about the reply.
  const notif = await pool.query(
    `SELECT count(*)::int AS c FROM notifications WHERE user_id = $1 AND type = 'comment.reply_created'`,
    [authorUser.id],
  )
  assert.ok(notif.rows[0].c >= 1, 'expected comment.reply_created notification')

  // Deleting the top-level comment removes its thread.
  assert.equal((await api('DELETE', `/api/v1/comments/${rootId}`, { token: author.access_token })).status, 200)
  assert.equal((await api('GET', `/api/v1/comments/${rootId}/replies`)).status, 404)
  assert.equal((await api('GET', `/api/v1/posts/${postId}/comments`)).body.items.length, 0)
})

dbTest('post engagement: like/save target_type=post via social endpoints', async () => {
  const { token, storeId } = await seedActiveStore()
  const { tokens: fanTokens } = await registerAndLogin()
  const imageId = await insertMediaAsset({ storeId, kind: 'image' })
  const created = await api('POST', `/api/v1/vendor/stores/${storeId}/posts`, {
    token,
    body: { body: `T16 engage ${seq}`, media_ids: [imageId] },
  })
  const postId = created.body.post.id

  const like = await api('POST', '/api/v1/likes', {
    token: fanTokens.access_token,
    body: { target_type: 'post', target_id: postId },
  })
  assert.equal(like.status, 201, JSON.stringify(like.body))
  assert.equal(like.body.liked, true)

  const detail = await api('GET', `/api/v1/posts/${postId}`)
  assert.equal(detail.status, 200)
  assert.ok(detail.body.post.engagement.like_count >= 1)

  const unlike = await api('DELETE', '/api/v1/likes', {
    token: fanTokens.access_token,
    body: { target_type: 'post', target_id: postId },
  })
  assert.equal(unlike.status, 200)
})


dbTest('repost: an expired status comes back as a new 24-hour status', async () => {
  const { token, storeId } = await seedActiveStore()
  const imageId = await insertMediaAsset({ storeId, kind: 'image' })
  const created = await api('POST', `/api/v1/vendor/stores/${storeId}/posts`, {
    token,
    body: { body: 'Weekend sale', media_ids: [imageId], placements: ['status'], background: 'sunset' },
  })
  assert.equal(created.status, 201, JSON.stringify(created.body))
  const statusId = created.body.post.id
  const repostUrl = `/api/v1/vendor/stores/${storeId}/posts/${statusId}/repost`

  // Still live: nothing to repost yet.
  const live = await api('POST', repostUrl, { token })
  assert.equal(live.status, 409)
  assert.equal(live.body.error.code, 'STATUS_STILL_LIVE')

  await pool.query(`UPDATE posts SET status_expires_at = now() - interval '1 minute' WHERE id = $1`, [statusId])

  // Only the owner can repost.
  const stranger = await seedActiveStore()
  const foreign = await api('POST', `/api/v1/vendor/stores/${stranger.storeId}/posts/${statusId}/repost`, { token: stranger.token })
  assert.equal(foreign.status, 404)
  assert.equal((await api('POST', repostUrl)).status, 401)

  const reposted = await api('POST', repostUrl, { token })
  assert.equal(reposted.status, 201, JSON.stringify(reposted.body))
  const post = reposted.body.post
  assert.equal(reposted.body.reposted_from, statusId)
  assert.notEqual(post.id, statusId)
  assert.equal(post.body, 'Weekend sale')
  assert.deepEqual(post.placements, ['status'])
  assert.equal(post.background, 'sunset')
  assert.deepEqual(post.media.map((item) => item.id), [imageId])
  const opensFor = new Date(post.status_expires_at).getTime() - Date.now()
  assert.ok(opensFor > 23.9 * 3600_000 && opensFor <= 24 * 3600_000, `open for ${opensFor} ms`)

  // Shoppers see the new status; the expired one stays in the Studio list.
  const open = await api('GET', `/api/v1/statuses?store_id=${storeId}`)
  assert.equal(open.status, 200)
  const openIds = (open.body.items ?? open.body.statuses ?? []).map((item) => item.id)
  assert.ok(openIds.includes(post.id), JSON.stringify(open.body))
  assert.ok(!openIds.includes(statusId))
  const studio = await api('GET', `/api/v1/vendor/stores/${storeId}/posts?placement=status`, { token })
  const studioIds = studio.body.items.map((item) => item.id)
  assert.ok(studioIds.includes(statusId) && studioIds.includes(post.id))

  // The caption alone comes back when its photo was deleted.
  await pool.query(`UPDATE posts SET status_expires_at = now() - interval '1 minute' WHERE id = $1`, [post.id])
  await pool.query('UPDATE media_assets SET deleted_at = now() WHERE id = $1', [imageId])
  const captionOnly = await api('POST', `/api/v1/vendor/stores/${storeId}/posts/${post.id}/repost`, { token })
  assert.equal(captionOnly.status, 201, JSON.stringify(captionOnly.body))
  assert.deepEqual(captionOnly.body.post.media, [])

  // No caption and no remaining media: nothing to repost. (Set up in SQL:
  // these writes share the 20-per-minute post-write limit with other tests.)
  const emptyId = captionOnly.body.post.id
  await pool.query(`UPDATE posts SET body = '', status_expires_at = now() - interval '1 minute' WHERE id = $1`, [emptyId])
  const nothing = await api('POST', `/api/v1/vendor/stores/${storeId}/posts/${emptyId}/repost`, { token })
  assert.equal(nothing.status, 409)
  assert.equal(nothing.body.error.code, 'NOTHING_TO_REPOST')

  // A post that is not a status cannot be reposted.
  await pool.query(`UPDATE posts SET placements = ARRAY['community']::text[], status_expires_at = NULL WHERE id = $1`, [statusId])
  const notStatus = await api('POST', repostUrl, { token })
  assert.equal(notStatus.status, 400)
  assert.equal(notStatus.body.error.code, 'NOT_A_STATUS')
})

// ---------------------------------------------------------------------------
// Discovery pipeline for reels (DEC-0065)

async function insertReel(storeId, authorUserId, label) {
  const mediaId = await insertMediaAsset({ storeId, kind: 'image' })
  const post = await pool.query(
    `INSERT INTO posts (store_id, author_user_id, body, status, placements)
     VALUES ($1, $2, $3, 'published', ARRAY['reels', 'community']::text[]) RETURNING id`,
    [storeId, authorUserId, `Pipeline reel ${label}`],
  )
  await pool.query(
    `INSERT INTO post_media (post_id, media_id, sort_order, is_primary) VALUES ($1, $2, 0, true)`,
    [post.rows[0].id, mediaId],
  )
  return post.rows[0].id
}

/** Every reel id in pipeline order, page by page. */
async function allReelIds(query, token) {
  const ids = []
  for (let page = 1; page <= 50; page += 1) {
    const result = await api('GET', `/api/v1/posts/reels?${query}&page=${page}&limit=7`, { token })
    assert.equal(result.status, 200, JSON.stringify(result.body))
    ids.push(...result.body.items.map((item) => item.id))
    if (!result.body.pagination.has_next) break
  }
  return ids
}

dbTest('viewing a status counts as interest in its store, capped per store, not for deleted statuses', async () => {
  const store = await seedActiveStore()
  const viewer = await registerAndLogin()
  const statusIds = []
  for (let index = 0; index < 8; index += 1) {
    const post = await pool.query(
      `INSERT INTO posts (store_id, author_user_id, body, status, placements, status_expires_at, background)
       VALUES ($1, $2, $3, 'published', ARRAY['status']::text[], now() + interval '1 day', 'purple') RETURNING id`,
      [store.storeId, store.user.id, `Status signal ${index}`],
    )
    statusIds.push(post.rows[0].id)
  }
  const affinityFor = async () => (await loadViewerAffinity(pool, viewer.user.id)).stores.get(store.storeId) ?? 0

  assert.equal(await affinityFor(), 0)
  await pool.query('INSERT INTO status_views (post_id, user_id) VALUES ($1, $2)', [statusIds[0], viewer.user.id])
  assert.equal(await affinityFor(), AFFINITY_WEIGHTS.statusView)

  // Eight views count as six.
  for (const id of statusIds.slice(1)) {
    await pool.query('INSERT INTO status_views (post_id, user_id) VALUES ($1, $2)', [id, viewer.user.id])
  }
  assert.equal(await affinityFor(), 6 * AFFINITY_WEIGHTS.statusView)

  // Deleted statuses no longer count: 3 left.
  await pool.query('UPDATE posts SET deleted_at = now() WHERE id = ANY($1::uuid[])', [statusIds.slice(0, 5)])
  assert.equal(await affinityFor(), 3 * AFFINITY_WEIGHTS.statusView)

  // Views older than the signal window do not count.
  await pool.query(`UPDATE status_views SET viewed_at = now() - interval '200 days' WHERE user_id = $1`, [viewer.user.id])
  assert.equal(await affinityFor(), 0)
})

async function setInterestShare(value) {
  await pool.query(
    `INSERT INTO platform_config (key, value) VALUES ('discovery.interest_share', $1::jsonb)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [JSON.stringify(value)],
  )
}

dbTest('reels pipeline: shuffled per visit, no repeats across pages, start first, personalised, watched reels last', async () => {
  const followed = await seedActiveStore()
  const other = await seedActiveStore()
  const viewer = await registerAndLogin()
  const viewerToken = viewer.tokens.access_token
  const followedReels = []
  const otherReels = []
  for (let index = 0; index < 6; index += 1) {
    followedReels.push(await insertReel(followed.storeId, followed.user.id, `A${index}`))
    otherReels.push(await insertReel(other.storeId, other.user.id, `B${index}`))
  }
  const ours = new Set([...followedReels, ...otherReels])

  // Guests: one fixed shuffle per visit seed, every reel once across pages.
  const first = await allReelIds('seed=guest-visit-0001')
  const again = await allReelIds('seed=guest-visit-0001')
  assert.deepEqual(first, again, 'the same visit seed must give the same order')
  assert.equal(new Set(first).size, first.length, 'no reel may repeat across pages')
  for (const id of ours) assert.ok(first.includes(id), 'every public reel must be reachable')
  const otherVisit = await allReelIds('seed=guest-visit-0002')
  assert.notDeepEqual(first.filter((id) => ours.has(id)), otherVisit.filter((id) => ours.has(id)), 'a new visit reshuffles')

  // The tapped reel comes first, once.
  const started = await allReelIds(`seed=guest-visit-0001&start=${otherReels[3]}`)
  assert.equal(started[0], otherReels[3])
  assert.equal(started.filter((id) => id === otherReels[3]).length, 1)

  // Validation.
  assert.equal((await api('GET', '/api/v1/posts/reels?seed=short')).status, 400)
  assert.equal((await api('GET', '/api/v1/posts/reels?seed=guest-visit-0001&since=not-a-date')).status, 400)
  assert.equal((await api('GET', '/api/v1/posts/reels?start=not-a-uuid')).status, 400)

  try {
    // A signed-in viewer who follows store A: with every slot for interests,
    // A's reels lead the feed. Only one store is of interest, so the
    // no-store-twice-in-a-row rule puts another reel between each of them:
    // all six sit in the first 12 places.
    await pool.query('INSERT INTO follows (user_id, store_id) VALUES ($1, $2)', [viewer.user.id, followed.storeId])
    await setInterestShare(100)
    const personal = await allReelIds('seed=viewer-visit-01', viewerToken)
    for (const id of followedReels) assert.ok(personal.indexOf(id) < 12, JSON.stringify(personal.slice(0, 12)))

    // Watching a reel: recorded for the viewer, an event for everyone.
    const watched = followedReels[0]
    const view = await api('POST', `/api/v1/posts/${watched}/view`, { token: viewerToken })
    assert.equal(view.status, 200, JSON.stringify(view.body))
    assert.equal(view.body.recorded, true)
    const guestView = await api('POST', `/api/v1/posts/${watched}/view`)
    assert.equal(guestView.body.recorded, false)
    assert.equal((await api('POST', `/api/v1/posts/${crypto.randomUUID()}/view`)).status, 404)
    assert.equal((await api('POST', '/api/v1/posts/not-a-uuid/view')).status, 400)
    await api('POST', `/api/v1/posts/${watched}/view`, { token: viewerToken })
    const rows = await pool.query('SELECT view_count FROM reel_views WHERE user_id = $1 AND post_id = $2', [viewer.user.id, watched])
    assert.equal(rows.rows[0].view_count, 2)

    // Same visit (it began before the view): the order does not change.
    const sameVisit = await allReelIds(`seed=viewer-visit-01&since=${encodeURIComponent(new Date(Date.now() - 60_000).toISOString())}`, viewerToken)
    assert.deepEqual(sameVisit, personal)
    // Next visit (begins now): the watched reel goes after every unseen reel.
    const nextVisit = await allReelIds(`seed=viewer-visit-02&since=${encodeURIComponent(new Date().toISOString())}`, viewerToken)
    const watchedAt = nextVisit.indexOf(watched)
    for (const id of [...followedReels.slice(1), ...otherReels]) assert.ok(nextVisit.indexOf(id) < watchedAt)

    // Analytics event, written in the background.
    let events = 0
    for (let attempt = 0; attempt < 20 && events < 2; attempt += 1) {
      const result = await pool.query(`SELECT count(*)::int AS n FROM events WHERE event_name = 'USER_VIEWED_REEL' AND target_id = $1`, [watched])
      events = result.rows[0].n
      if (events < 2) await new Promise((resolve) => setTimeout(resolve, 50))
    }
    assert.ok(events >= 2)
  } finally {
    await setInterestShare(70)
  }
})
