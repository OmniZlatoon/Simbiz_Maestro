import type { Request, Response } from 'express'
import type { Pool } from 'pg'
import { sendApiError } from '../../platform/http/errors.ts'

/**
 * Profile badges (DEC-0076): labels on a person's own profile for their role,
 * their account and store state, and what they have done on SiMBBiZ.
 *
 * Shown only to the person (GET /users/me/badges); nothing here is public.
 * Only good news becomes a badge — a lapsed plan or a suspended store never
 * shows as one. Every threshold below is Proposed until the product owner
 * approves it.
 */

type Text = { en: string; fr: string }

export type BadgeKind = 'role' | 'status' | 'achievement'

export interface Badge {
  key: string
  kind: BadgeKind
  /** 1–3 for achievements with levels; higher is rarer. */
  tier: number | null
  label: Text
  hint: Text
  icon: string
}

export interface NextBadge {
  key: string
  label: Text
  hint: Text
  icon: string
  current: number
  target: number
}

export interface BadgeFacts {
  roles: string[]
  createdAt: Date
  emailVerified: boolean
  phoneVerified: boolean
  vendorStatus: string | null
  vendorVerified: boolean
  vendorCertified: boolean
  activeStores: number
  plan: { billing: string; name: Text } | null
  reviews: number
  comments: number
  follows: number
  saves: number
  products: number
  posts: number
  followers: number
  storeRating: { average: number; count: number } | null
}

const STAFF: { role: string; label: Text }[] = [
  { role: 'super_admin', label: { en: 'Super Admin', fr: 'Super administrateur' } },
  { role: 'admin', label: { en: 'Admin', fr: 'Administrateur' } },
  { role: 'moderator', label: { en: 'Moderator', fr: 'Modérateur' } },
  { role: 'support', label: { en: 'Support', fr: 'Assistance' } },
]

type Facts = BadgeFacts & { yearsOnPlatform: number }

interface Ladder {
  key: string
  icon: string
  vendorOnly?: boolean
  count: (facts: Facts) => number
  steps: { at: number; label: Text; hint: Text }[]
}

const LADDERS: Ladder[] = [
  {
    key: 'member_years', icon: 'clock', count: (facts) => facts.yearsOnPlatform,
    steps: [
      { at: 1, label: { en: '1 year on SiMBBiZ', fr: '1 an sur SiMBBiZ' }, hint: { en: 'A member for a year', fr: 'Membre depuis un an' } },
      { at: 2, label: { en: '2 years on SiMBBiZ', fr: '2 ans sur SiMBBiZ' }, hint: { en: 'A member for two years', fr: 'Membre depuis deux ans' } },
      { at: 5, label: { en: '5 years on SiMBBiZ', fr: '5 ans sur SiMBBiZ' }, hint: { en: 'A member for five years', fr: 'Membre depuis cinq ans' } },
    ],
  },
  {
    key: 'reviews', icon: 'star', count: (facts) => facts.reviews,
    steps: [
      { at: 1, label: { en: 'First review', fr: 'Premier avis' }, hint: { en: 'Wrote a review of a product or store', fr: 'A écrit un avis sur un produit ou une boutique' } },
      { at: 5, label: { en: 'Reviewer', fr: 'Critique' }, hint: { en: 'Wrote 5 reviews', fr: 'A écrit 5 avis' } },
      { at: 25, label: { en: 'Top reviewer', fr: 'Grand critique' }, hint: { en: 'Wrote 25 reviews', fr: 'A écrit 25 avis' } },
    ],
  },
  {
    key: 'comments', icon: 'chat', count: (facts) => facts.comments,
    steps: [
      { at: 5, label: { en: 'Joined the conversation', fr: 'Dans la conversation' }, hint: { en: 'Left 5 comments', fr: 'A laissé 5 commentaires' } },
      { at: 25, label: { en: 'Regular voice', fr: 'Voix régulière' }, hint: { en: 'Left 25 comments', fr: 'A laissé 25 commentaires' } },
      { at: 100, label: { en: 'Community voice', fr: 'Voix de la communauté' }, hint: { en: 'Left 100 comments', fr: 'A laissé 100 commentaires' } },
    ],
  },
  {
    key: 'follows', icon: 'compass', count: (facts) => facts.follows,
    steps: [
      { at: 5, label: { en: 'Explorer', fr: 'Explorateur' }, hint: { en: 'Follows 5 stores', fr: 'Suit 5 boutiques' } },
      { at: 25, label: { en: 'Local insider', fr: 'Initié local' }, hint: { en: 'Follows 25 stores', fr: 'Suit 25 boutiques' } },
    ],
  },
  {
    key: 'saves', icon: 'bookmark', count: (facts) => facts.saves,
    steps: [
      { at: 10, label: { en: 'Collector', fr: 'Collectionneur' }, hint: { en: 'Saved 10 items', fr: 'A enregistré 10 éléments' } },
      { at: 50, label: { en: 'Curator', fr: 'Curateur' }, hint: { en: 'Saved 50 items', fr: 'A enregistré 50 éléments' } },
    ],
  },
  {
    key: 'products', icon: 'package', vendorOnly: true, count: (facts) => facts.products,
    steps: [
      { at: 1, label: { en: 'First product', fr: 'Premier produit' }, hint: { en: 'Published a product', fr: 'A publié un produit' } },
      { at: 10, label: { en: 'Growing catalogue', fr: 'Catalogue en croissance' }, hint: { en: '10 products published', fr: '10 produits publiés' } },
      { at: 50, label: { en: 'Full shelves', fr: 'Rayons pleins' }, hint: { en: '50 products published', fr: '50 produits publiés' } },
    ],
  },
  {
    key: 'posts', icon: 'megaphone', vendorOnly: true, count: (facts) => facts.posts,
    steps: [
      { at: 1, label: { en: 'First post', fr: 'Première publication' }, hint: { en: 'Shared a store post', fr: 'A partagé une publication' } },
      { at: 25, label: { en: 'Storyteller', fr: 'Conteur' }, hint: { en: 'Shared 25 store posts', fr: 'A partagé 25 publications' } },
    ],
  },
  {
    key: 'followers', icon: 'users', vendorOnly: true, count: (facts) => facts.followers,
    steps: [
      { at: 10, label: { en: '10 followers', fr: '10 abonnés' }, hint: { en: '10 people follow your stores', fr: '10 personnes suivent vos boutiques' } },
      { at: 100, label: { en: '100 followers', fr: '100 abonnés' }, hint: { en: '100 people follow your stores', fr: '100 personnes suivent vos boutiques' } },
      { at: 1000, label: { en: '1K followers', fr: '1 k abonnés' }, hint: { en: '1,000 people follow your stores', fr: '1 000 personnes suivent vos boutiques' } },
    ],
  },
]

const TOP_RATED = { average: 4.5, count: 5 }

/** Works the badges out from the facts. Pure, so the rules are easy to test. */
export function computeBadges(input: BadgeFacts, now: Date = new Date()): { badges: Badge[]; next: NextBadge[] } {
  const facts: Facts = { ...input, yearsOnPlatform: Math.floor((now.getTime() - input.createdAt.getTime()) / (365.25 * 86_400_000)) }
  const badges: Badge[] = []
  const next: NextBadge[] = []
  const isVendor = facts.vendorStatus === 'active'

  // Role.
  const staff = STAFF.find((entry) => facts.roles.includes(entry.role))
  if (staff) {
    badges.push({ key: 'role_staff', kind: 'role', tier: null, label: staff.label, hint: { en: 'Part of the SiMBBiZ team', fr: 'Membre de l’équipe SiMBBiZ' }, icon: 'shield' })
  }
  if (isVendor && facts.activeStores > 0) {
    badges.push({ key: 'role_store_owner', kind: 'role', tier: null, label: { en: 'Store owner', fr: 'Propriétaire de boutique' }, hint: { en: 'Runs a store on SiMBBiZ', fr: 'Tient une boutique sur SiMBBiZ' }, icon: 'store-front' })
  } else if (isVendor) {
    badges.push({ key: 'role_vendor', kind: 'role', tier: null, label: { en: 'Vendor', fr: 'Vendeur' }, hint: { en: 'Sells on SiMBBiZ', fr: 'Vend sur SiMBBiZ' }, icon: 'store' })
  }
  if (!staff && !isVendor) {
    badges.push({ key: 'role_member', kind: 'role', tier: null, label: { en: 'Member', fr: 'Membre' }, hint: { en: 'Discovers local stores on SiMBBiZ', fr: 'Découvre les boutiques locales sur SiMBBiZ' }, icon: 'user' })
  }

  // Account and store state.
  if (facts.vendorCertified) badges.push({ key: 'vendor_certified', kind: 'status', tier: null, label: { en: 'Certified vendor', fr: 'Vendeur certifié' }, hint: { en: 'Certified by SiMBBiZ', fr: 'Certifié par SiMBBiZ' }, icon: 'shield-check' })
  else if (facts.vendorVerified) badges.push({ key: 'vendor_verified', kind: 'status', tier: null, label: { en: 'Verified vendor', fr: 'Vendeur vérifié' }, hint: { en: 'Identity checked by SiMBBiZ', fr: 'Identité vérifiée par SiMBBiZ' }, icon: 'shield-check' })
  if (isVendor && facts.plan) {
    badges.push(facts.plan.billing === 'trial'
      ? { key: 'plan_trial', kind: 'status', tier: null, label: { en: 'Free trial', fr: 'Essai gratuit' }, hint: { en: 'Your store is on the 30-day free trial', fr: 'Votre boutique est en essai gratuit de 30 jours' }, icon: 'sparkles' }
      : { key: 'plan_paid', kind: 'status', tier: null, label: { en: `${facts.plan.name.en} plan`, fr: `Forfait ${facts.plan.name.fr}` }, hint: { en: 'Your store has a paid plan', fr: 'Votre boutique a un forfait payant' }, icon: 'zap' })
  }
  if (facts.emailVerified) badges.push({ key: 'email_verified', kind: 'status', tier: null, label: { en: 'Email verified', fr: 'E-mail vérifié' }, hint: { en: 'Your email address is confirmed', fr: 'Votre adresse e-mail est confirmée' }, icon: 'mail' })
  if (facts.phoneVerified) badges.push({ key: 'phone_verified', kind: 'status', tier: null, label: { en: 'Phone verified', fr: 'Téléphone vérifié' }, hint: { en: 'Your phone number is confirmed', fr: 'Votre numéro est confirmé' }, icon: 'phone' })

  // Achievements: the highest level reached, and the next one to aim for.
  if (isVendor && facts.storeRating && facts.storeRating.count >= TOP_RATED.count && facts.storeRating.average >= TOP_RATED.average) {
    badges.push({ key: 'top_rated', kind: 'achievement', tier: 3, label: { en: 'Top rated', fr: 'Très bien noté' }, hint: { en: `Your stores average ${facts.storeRating.average.toFixed(1)} stars`, fr: `Vos boutiques ont en moyenne ${facts.storeRating.average.toFixed(1).replace('.', ',')} étoiles` }, icon: 'star' })
  }
  for (const ladder of LADDERS) {
    if (ladder.vendorOnly && !isVendor) continue
    const count = ladder.count(facts)
    let reached = -1
    ladder.steps.forEach((step, index) => { if (count >= step.at) reached = index })
    const step = ladder.steps[reached]
    if (step) {
      badges.push({ key: ladder.key, kind: 'achievement', tier: Math.min(3, reached + 1), label: step.label, hint: step.hint, icon: ladder.icon })
    }
    const upcoming = ladder.steps[reached + 1]
    if (upcoming) next.push({ key: ladder.key, label: upcoming.label, hint: upcoming.hint, icon: ladder.icon, current: count, target: upcoming.at })
  }
  next.sort((a, b) => b.current / b.target - a.current / a.target)
  return { badges, next }
}

interface FactsRow {
  created_at: Date
  email_verified: boolean | null
  phone_verified: boolean | null
  vendor_status: string | null
  verification_status: string | null
  certification_status: string | null
  active_stores: number
  plan_billing: string | null
  plan_name: Text | null
  reviews: number
  comments: number
  follows: number
  saves: number
  products: number
  posts: number
  followers: number
  rating_average: string | null
  rating_count: number
}

/**
 * Read-only SQL over users, auth_credentials, vendors, stores,
 * vendor_plan_periods/plans, reviews, comments, follows, saves, products and
 * posts — counts only.
 */
export async function loadBadgeFacts(pool: Pick<Pool, 'query'>, userId: string, roles: string[]): Promise<BadgeFacts | null> {
  const result = await pool.query<FactsRow>(
    `WITH v AS (SELECT id, status, verification_status, certification_status FROM vendors WHERE user_id = $1 AND deleted_at IS NULL LIMIT 1),
          s AS (SELECT st.id, st.status FROM stores st JOIN v ON v.id = st.vendor_id WHERE st.deleted_at IS NULL),
          period AS (
            SELECT p.billing, pl.name FROM vendor_plan_periods p JOIN v ON v.id = p.vendor_id JOIN plans pl ON pl.code = p.plan_code
            WHERE p.cancelled_at IS NULL AND p.starts_at <= now() AND p.ends_at > now()
            ORDER BY p.starts_at DESC LIMIT 1
          ),
          rating AS (
            SELECT avg(r.rating)::numeric(3,2)::text AS average, count(*)::int AS count
            FROM store_reviews r JOIN s ON s.id = r.store_id WHERE r.status = 'visible' AND r.deleted_at IS NULL
          )
     SELECT u.created_at, c.email_verified, c.phone_verified,
            v.status AS vendor_status, v.verification_status, v.certification_status,
            (SELECT count(*) FROM s WHERE s.status = 'active')::int AS active_stores,
            period.billing AS plan_billing, period.name AS plan_name,
            ((SELECT count(*) FROM product_reviews WHERE user_id = $1 AND status = 'visible' AND deleted_at IS NULL)
              + (SELECT count(*) FROM store_reviews WHERE user_id = $1 AND status = 'visible' AND deleted_at IS NULL))::int AS reviews,
            (SELECT count(*) FROM comments WHERE user_id = $1 AND status = 'visible' AND deleted_at IS NULL)::int AS comments,
            (SELECT count(*) FROM follows WHERE user_id = $1 AND deleted_at IS NULL)::int AS follows,
            (SELECT count(*) FROM saves WHERE user_id = $1 AND deleted_at IS NULL)::int AS saves,
            (SELECT count(*) FROM products pr JOIN s ON s.id = pr.store_id WHERE pr.status = 'published' AND pr.deleted_at IS NULL)::int AS products,
            (SELECT count(*) FROM posts po JOIN s ON s.id = po.store_id WHERE po.status = 'published' AND po.deleted_at IS NULL)::int AS posts,
            (SELECT count(DISTINCT f.user_id) FROM follows f JOIN s ON s.id = f.store_id WHERE f.deleted_at IS NULL AND f.user_id <> $1)::int AS followers,
            rating.average AS rating_average, rating.count AS rating_count
     FROM users u
     LEFT JOIN auth_credentials c ON c.user_id = u.id
     LEFT JOIN v ON true
     LEFT JOIN period ON true
     LEFT JOIN rating ON true
     WHERE u.id = $1 AND u.deleted_at IS NULL`,
    [userId],
  )
  const row = result.rows[0]
  if (row === undefined) return null
  return {
    roles,
    createdAt: row.created_at,
    emailVerified: row.email_verified === true,
    phoneVerified: row.phone_verified === true,
    vendorStatus: row.vendor_status,
    vendorVerified: row.verification_status === 'verified',
    vendorCertified: row.certification_status === 'certified',
    activeStores: row.active_stores,
    plan: row.plan_billing !== null && row.plan_name !== null ? { billing: row.plan_billing, name: row.plan_name } : null,
    reviews: row.reviews,
    comments: row.comments,
    follows: row.follows,
    saves: row.saves,
    products: row.products,
    posts: row.posts,
    followers: row.followers,
    storeRating: row.rating_average !== null && row.rating_count > 0 ? { average: Number(row.rating_average), count: row.rating_count } : null,
  }
}

export function createBadgesController(deps: { pool: Pick<Pool, 'query'> }) {
  return {
    async getMyBadges(request: Request, response: Response) {
      const auth = request.auth
      if (auth === undefined) {
        sendApiError(response, 401, 'UNAUTHORIZED', 'Authentication is required.', request.requestId)
        return
      }
      const facts = await loadBadgeFacts(deps.pool, auth.userId, auth.roles)
      if (facts === null) {
        sendApiError(response, 404, 'NOT_FOUND', 'The requested resource was not found.', request.requestId)
        return
      }
      response.status(200).json(computeBadges(facts))
    },
  }
}

export type BadgesController = ReturnType<typeof createBadgesController>
