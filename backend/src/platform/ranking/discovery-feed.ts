import { createHash } from 'node:crypto'

/**
 * Discovery pipeline: the ordering engine behind the reels feed (DEC-0065), and
 * later the product and store surfaces. Pure and deterministic: the same
 * candidates, seed and signals always give the same order, so a feed can be
 * paged without repeats for as long as the client keeps its seed (one visit).
 *
 * How an order is built:
 * 1. Every candidate gets a random key from hash(seed, id). With no signals
 *    this is a plain shuffle: every item has the same chance of any position.
 * 2. Candidates from stores (or store categories) the viewer engaged with are
 *    "interest" items. Their key is weighted by the affinity (weighted random
 *    sampling, key = r^(1/w)), so stronger interest tends to come earlier but
 *    is never a fixed position.
 * 3. Interest and exploration items are interleaved so that about
 *    `interestShare` of the slots hold interest items (70% by default). When
 *    one list runs out the other fills the rest.
 * 4. Items the viewer has already seen are ranked the same way and placed
 *    after everything unseen.
 * 5. The same store is not shown twice in a row while another store still has
 *    items left.
 * 6. A pinned item (the reel someone tapped) goes first.
 *
 * Boosted items (DEC-0065, DEC-0066) are not ranked with the rest:
 * `placeSponsored` puts them in every Nth slot of the finished order.
 */

export interface FeedCandidate {
  id: string
  storeId: string
  categoryId: string | null
}

export interface FeedAffinity {
  /** Interest per store, from the viewer's own activity (0 or absent = none). */
  stores: ReadonlyMap<string, number>
  /** Interest per category, derived from the same activity. */
  categories: ReadonlyMap<string, number>
}

export interface FeedRankOptions {
  seed: string
  /** Share of slots for interest items, 0–1. */
  interestShare: number
  affinity?: FeedAffinity | undefined
  /** Ids the viewer saw before this visit; they go after everything unseen. */
  seen?: ReadonlySet<string> | undefined
  /** Id to place first (when it is a candidate). */
  pinnedId?: string | null | undefined
}

/** A category match counts half as much as the same interest in the store itself. */
export const CATEGORY_AFFINITY_FACTOR = 0.5

/** Uniform number in (0, 1) from the seed and the id. */
export function seededRandom(seed: string, id: string): number {
  const digest = createHash('sha256').update(seed).update('\u0000').update(id).digest()
  // 48 bits are plenty for ordering; +1 keeps the value above 0 for r^(1/w).
  return (digest.readUIntBE(0, 6) + 1) / (2 ** 48 + 2)
}

/** The viewer's interest in one candidate; 0 means none. */
export function interestOf(candidate: FeedCandidate, affinity: FeedAffinity | undefined): number {
  if (affinity === undefined) return 0
  const store = affinity.stores.get(candidate.storeId) ?? 0
  const category = candidate.categoryId === null ? 0 : (affinity.categories.get(candidate.categoryId) ?? 0)
  const total = store + CATEGORY_AFFINITY_FACTOR * category
  return Number.isFinite(total) && total > 0 ? total : 0
}

interface Keyed {
  candidate: FeedCandidate
  key: number
  interest: boolean
}

function byKeyDesc(a: Keyed, b: Keyed): number {
  if (b.key !== a.key) return b.key - a.key
  return a.candidate.id < b.candidate.id ? -1 : a.candidate.id > b.candidate.id ? 1 : 0
}

/** Interleaves interest and exploration items at the requested share. */
function interleave(interest: Keyed[], explore: Keyed[], share: number): Keyed[] {
  const out: Keyed[] = []
  let i = 0
  let e = 0
  let interestTaken = 0
  while (i < interest.length || e < explore.length) {
    const slot = out.length + 1
    const wantInterest = interestTaken < Math.ceil(share * slot - 1e-9)
    const nextInterest = interest[i]
    const nextExplore = explore[e]
    if (nextInterest !== undefined && (wantInterest || nextExplore === undefined)) {
      out.push(nextInterest)
      i += 1
      interestTaken += 1
    } else if (nextExplore !== undefined) {
      out.push(nextExplore)
      e += 1
    }
  }
  return out
}

/**
 * Avoids the same store twice in a row: the nearest later item from another
 * store moves up. When only one store's items are left, they stay as they are
 * (and the pass stops, so a store with many reels costs no extra work).
 */
function spreadStores(items: Keyed[]): Keyed[] {
  const out = [...items]
  const storeAt = (index: number) => out[index]?.candidate.storeId
  for (let index = 1; index < out.length; index += 1) {
    const previous = storeAt(index - 1)
    if (storeAt(index) !== previous) continue
    let next = index + 1
    while (next < out.length && storeAt(next) === previous) next += 1
    if (next >= out.length) break
    const [moved] = out.splice(next, 1)
    if (moved !== undefined) out.splice(index, 0, moved)
  }
  return out
}

function rankGroup(candidates: FeedCandidate[], options: FeedRankOptions, share: number): Keyed[] {
  const interest: Keyed[] = []
  const explore: Keyed[] = []
  for (const candidate of candidates) {
    const r = seededRandom(options.seed, candidate.id)
    const weight = interestOf(candidate, options.affinity)
    if (weight > 0) interest.push({ candidate, key: r ** (1 / (1 + weight)), interest: true })
    else explore.push({ candidate, key: r, interest: false })
  }
  interest.sort(byKeyDesc)
  explore.sort(byKeyDesc)
  return interleave(interest, explore, share)
}

/** Orders the candidates for one viewer and visit. Returns candidate ids. */
export function rankFeed(candidates: readonly FeedCandidate[], options: FeedRankOptions): string[] {
  const share = Number.isFinite(options.interestShare) ? Math.min(1, Math.max(0, options.interestShare)) : 0
  const seen = options.seen ?? new Set<string>()
  const unique = new Map<string, FeedCandidate>()
  for (const candidate of candidates) if (!unique.has(candidate.id)) unique.set(candidate.id, candidate)

  const pinned = options.pinnedId != null ? unique.get(options.pinnedId) : undefined
  const rest = [...unique.values()].filter((candidate) => candidate !== pinned)
  const unseen = rest.filter((candidate) => !seen.has(candidate.id))
  const seenBefore = rest.filter((candidate) => seen.has(candidate.id))

  // Spread within each group, so a seen item never moves ahead of an unseen one.
  const ordered = [
    ...spreadStores(rankGroup(unseen, options, share)),
    ...spreadStores(rankGroup(seenBefore, options, share)),
  ].map((item) => item.candidate.id)
  return pinned === undefined ? ordered : [pinned.id, ...ordered]
}

/** One Sponsored slot in every 6 items by default (DEC-0065). */
export const DEFAULT_SPONSORED_EVERY = 6

export interface SponsoredFeed {
  ids: string[]
  /** The ids in `ids` that are boosted: they carry the "Sponsored" label. */
  sponsored: Set<string>
}

/**
 * Ranks a feed with Sponsored slots. Boosted candidates leave the organic
 * order; a fair shuffle of them (fixed by the seed, unseen before seen) fills
 * slots every, 2·every, … (1-based). With more boosts than slots, the rest
 * follow the last organic item, still labelled. A pinned item stays first,
 * labelled when it is boosted.
 */
export function rankFeedWithSponsored(
  candidates: readonly FeedCandidate[],
  options: FeedRankOptions & { boosted?: ReadonlySet<string> | undefined; sponsoredEvery?: number | undefined },
): SponsoredFeed {
  const boosted = options.boosted ?? new Set<string>()
  const every = Number.isInteger(options.sponsoredEvery) && (options.sponsoredEvery ?? 0) >= 2
    ? (options.sponsoredEvery as number)
    : DEFAULT_SPONSORED_EVERY
  const pinnedId = options.pinnedId ?? null
  const organicCandidates = candidates.filter((candidate) => !boosted.has(candidate.id) || candidate.id === pinnedId)
  const organic = rankFeed(organicCandidates, options)

  const seen = options.seen ?? new Set<string>()
  const sponsoredSeed = `${options.seed}:sponsored`
  const unique = new Map<string, FeedCandidate>()
  for (const candidate of candidates) {
    if (boosted.has(candidate.id) && candidate.id !== pinnedId && !unique.has(candidate.id)) unique.set(candidate.id, candidate)
  }
  const sponsoredOrder = [...unique.values()]
    .map((candidate) => ({ id: candidate.id, seen: seen.has(candidate.id), key: seededRandom(sponsoredSeed, candidate.id) }))
    .sort((a, b) => (a.seen === b.seen ? b.key - a.key || (a.id < b.id ? -1 : 1) : a.seen ? 1 : -1))
    .map((item) => item.id)

  const ids: string[] = []
  let o = 0
  let s = 0
  while (o < organic.length) {
    const next = (ids.length + 1) % every === 0 && s < sponsoredOrder.length ? sponsoredOrder[s++] : organic[o++]
    if (next !== undefined) ids.push(next)
  }
  while (s < sponsoredOrder.length) {
    const next = sponsoredOrder[s++]
    if (next !== undefined) ids.push(next)
  }
  const sponsored = new Set(ids.filter((id) => boosted.has(id)))
  return { ids, sponsored }
}
