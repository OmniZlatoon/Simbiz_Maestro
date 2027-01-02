import assert from 'node:assert/strict'
import test from 'node:test'
import { rankFeed, rankFeedWithSponsored, seededRandom, interestOf } from '../dist/platform/ranking/discovery-feed.js'

// Unit tests for the discovery pipeline's ordering engine (DEC-0065). No
// database: the engine is a pure function of candidates, seed and signals.

function candidates(count, { stores = count, categoryOf = () => null } = {}) {
  return Array.from({ length: count }, (_, index) => ({
    id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    storeId: `store-${index % stores}`,
    categoryId: categoryOf(index),
  }))
}

const noAffinity = { stores: new Map(), categories: new Map() }

test('the same seed gives the same order; another seed gives another', () => {
  const items = candidates(40)
  const a = rankFeed(items, { seed: 'visit-seed-a', interestShare: 0.7 })
  const b = rankFeed(items, { seed: 'visit-seed-a', interestShare: 0.7 })
  const c = rankFeed(items, { seed: 'visit-seed-b', interestShare: 0.7 })
  assert.deepEqual(a, b)
  assert.notDeepEqual(a, c)
})

test('every candidate appears exactly once, duplicates dropped', () => {
  const items = candidates(25)
  const order = rankFeed([...items, items[3], items[7]], { seed: 'dedupe-seed', interestShare: 0.7 })
  assert.equal(order.length, 25)
  assert.equal(new Set(order).size, 25)
})

test('without signals every reel has the same chance of coming first (no newest-first bias)', () => {
  const items = candidates(10)
  const firsts = new Map()
  const runs = 5000
  for (let run = 0; run < runs; run += 1) {
    const [first] = rankFeed(items, { seed: `uniform-${run}`, interestShare: 0.7, affinity: noAffinity })
    firsts.set(first, (firsts.get(first) ?? 0) + 1)
  }
  assert.equal(firsts.size, 10, 'every reel must reach the first position')
  for (const count of firsts.values()) {
    // Expected 500 each; allow for store-spread noise and randomness.
    assert.ok(count > 350 && count < 650, `first-position count ${count} is far from 500`)
  }
})

test('about 70% of the early slots go to interest items, the rest to exploration', () => {
  const items = candidates(200, { stores: 20 })
  const affinity = { stores: new Map([['store-0', 5], ['store-1', 2], ['store-2', 2], ['store-3', 1]]), categories: new Map() }
  let interestInTop20 = 0
  const runs = 200
  for (let run = 0; run < runs; run += 1) {
    const order = rankFeed(items, { seed: `mix-${run}`, interestShare: 0.7, affinity })
    const byId = new Map(items.map((item) => [item.id, item]))
    interestInTop20 += order.slice(0, 20).filter((id) => interestOf(byId.get(id), affinity) > 0).length
  }
  const share = interestInTop20 / (runs * 20)
  assert.ok(share > 0.6 && share < 0.8, `interest share ${share.toFixed(2)} is not near 0.70`)
})

test('the share setting is honoured at its limits', () => {
  // Stores 0–3 are interest (20 items), stores 4–7 are not (20 items).
  const items = candidates(40, { stores: 8 })
  const affinity = { stores: new Map([['store-0', 3], ['store-1', 3], ['store-2', 1], ['store-3', 1]]), categories: new Map() }
  const byId = new Map(items.map((item) => [item.id, item]))
  const isInterest = (id) => interestOf(byId.get(id), affinity) > 0
  let allShare = 0
  let noneShare = 0
  const runs = 100
  for (let run = 0; run < runs; run += 1) {
    allShare += rankFeed(items, { seed: `share-all-${run}`, interestShare: 1, affinity }).slice(0, 20).filter(isInterest).length
    noneShare += rankFeed(items, { seed: `share-none-${run}`, interestShare: 0, affinity }).slice(0, 20).filter(isInterest).length
  }
  assert.ok(allShare / (runs * 20) > 0.95, 'share 1: the top 20 should be interest items')
  assert.ok(noneShare / (runs * 20) < 0.05, 'share 0: the top 20 should be exploration items')
})

test('a category match counts as interest, at half the store weight', () => {
  const [item] = candidates(1, { categoryOf: () => 'cat-phones' })
  const affinity = { stores: new Map(), categories: new Map([['cat-phones', 4]]) }
  assert.equal(interestOf(item, affinity), 2)
  assert.equal(interestOf(item, noAffinity), 0)
})

test('reels seen on an earlier visit go after everything unseen', () => {
  const items = candidates(30)
  const seen = new Set(items.slice(0, 10).map((item) => item.id))
  const order = rankFeed(items, { seed: 'seen-seed', interestShare: 0.7, seen })
  assert.ok(order.slice(0, 20).every((id) => !seen.has(id)))
  assert.ok(order.slice(20).every((id) => seen.has(id)))
})

test('the pinned reel comes first and is not repeated', () => {
  const items = candidates(15)
  const pinned = items[9].id
  const order = rankFeed(items, { seed: 'pin-seed', interestShare: 0.7, pinnedId: pinned })
  assert.equal(order[0], pinned)
  assert.equal(order.filter((id) => id === pinned).length, 1)
  assert.equal(order.length, 15)
  // A pinned id that is not a candidate is ignored.
  const other = rankFeed(items, { seed: 'pin-seed', interestShare: 0.7, pinnedId: 'not-a-candidate' })
  assert.equal(other.length, 15)
})

test('the same store is not shown twice in a row when another store is close by', () => {
  const items = candidates(60, { stores: 3 })
  const byId = new Map(items.map((item) => [item.id, item]))
  for (let run = 0; run < 50; run += 1) {
    const order = rankFeed(items, { seed: `spread-${run}`, interestShare: 0.7 })
    // The last few items may all be one store's, with nothing left to swap in.
    for (let index = 1; index < order.length - 6; index += 1) {
      assert.notEqual(byId.get(order[index]).storeId, byId.get(order[index - 1]).storeId, `run ${run} index ${index}`)
    }
  }
})

test('seededRandom stays inside (0, 1)', () => {
  for (let index = 0; index < 1000; index += 1) {
    const value = seededRandom('range', String(index))
    assert.ok(value > 0 && value < 1)
  }
})

// ---------------------------------------------------------------------------
// Sponsored slots (DEC-0065, DEC-0066)

test('sponsored: boosted items fill every 6th slot and are labelled', () => {
  const items = candidates(60, { stores: 12 })
  const boosted = new Set(items.slice(0, 4).map((item) => item.id))
  const feed = rankFeedWithSponsored(items, { seed: 'sponsored-visit', interestShare: 0.7, boosted })
  assert.equal(feed.ids.length, 60)
  assert.equal(new Set(feed.ids).size, 60)
  assert.deepEqual(feed.sponsored, boosted)
  const positions = feed.ids.map((id, index) => (boosted.has(id) ? index : -1)).filter((index) => index >= 0)
  assert.deepEqual(positions, [5, 11, 17, 23])
  // Any window of 6 holds at most one Sponsored item.
  for (let start = 0; start + 6 <= feed.ids.length; start += 1) {
    assert.ok(feed.ids.slice(start, start + 6).filter((id) => boosted.has(id)).length <= 1)
  }
  assert.deepEqual(feed, rankFeedWithSponsored(items, { seed: 'sponsored-visit', interestShare: 0.7, boosted }))
})

test('sponsored: without boosts the order is the organic one', () => {
  const items = candidates(30)
  const organic = rankFeed(items, { seed: 'plain-visit', interestShare: 0.7 })
  const feed = rankFeedWithSponsored(items, { seed: 'plain-visit', interestShare: 0.7 })
  assert.deepEqual(feed.ids, organic)
  assert.equal(feed.sponsored.size, 0)
})

test('sponsored: more boosts than slots follow the last organic item, still labelled', () => {
  const items = candidates(8)
  const boosted = new Set(items.slice(0, 3).map((item) => item.id))
  const feed = rankFeedWithSponsored(items, { seed: 'overflow-visit', interestShare: 0, boosted })
  const positions = feed.ids.map((id, index) => (boosted.has(id) ? index : -1)).filter((index) => index >= 0)
  assert.deepEqual(positions, [5, 6, 7])
  assert.equal(feed.sponsored.size, 3)
})

test('sponsored: a custom gap, a boosted pinned item first, seen boosts after unseen', () => {
  const items = candidates(40, { stores: 10 })
  const boosted = new Set(items.slice(0, 4).map((item) => item.id))
  const pinnedId = items[0].id
  const seen = new Set([items[1].id])
  const feed = rankFeedWithSponsored(items, { seed: 'gap-visit', interestShare: 0.7, boosted, pinnedId, seen, sponsoredEvery: 10 })
  assert.equal(feed.ids[0], pinnedId)
  assert.ok(feed.sponsored.has(pinnedId))
  const slotted = [feed.ids[9], feed.ids[19], feed.ids[29]]
  assert.ok(slotted.every((id) => boosted.has(id) && id !== pinnedId))
  assert.equal(feed.ids[29], items[1].id, 'the seen boost comes after the unseen ones')
})

test('sponsored: boosted ids that are not candidates are ignored', () => {
  const items = candidates(12)
  const feed = rankFeedWithSponsored(items, { seed: 'ghost-visit', interestShare: 0.7, boosted: new Set(['not-a-candidate']) })
  assert.equal(feed.sponsored.size, 0)
  assert.equal(feed.ids.length, 12)
})
