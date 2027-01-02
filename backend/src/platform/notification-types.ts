import type { LocalizedText } from './notifications.ts'

/**
 * Every kind of notification SiMBBiZ sends (DEC-0075), grouped the way people
 * choose them in Settings > Notifications. One catalogue serves three places:
 * the settings screen (GET /users/me/notification-preferences lists the groups
 * a person can receive), the filters on the Notifications page, and the email
 * sent for each notification.
 *
 * - audience: who sees the group in settings (everyone, store owners, staff).
 * - emailDefault: whether email is on until the person chooses. Frequent,
 *   low-stakes events (likes, follows, new products of followed stores) start
 *   off so inboxes stay quiet; the rest start on.
 * - filter: the Notifications page tab the group belongs to.
 */

export type NotificationAudience = 'everyone' | 'vendor' | 'staff'
export type NotificationFilter = 'stores' | 'activity' | 'account'

export interface NotificationGroup {
  key: string
  label: LocalizedText
  hint: LocalizedText
  audience: NotificationAudience
  filter: NotificationFilter
  emailDefault: boolean
  types: readonly string[]
  /** The email's button. */
  action: LocalizedText
  /** Which app the notification's link opens in. */
  surface: 'web' | 'admin'
}

export const NOTIFICATION_GROUPS: readonly NotificationGroup[] = [
  {
    key: 'new_products',
    label: { en: 'New products', fr: 'Nouveaux produits' },
    hint: { en: 'When a store you follow publishes a product', fr: 'Quand une boutique suivie publie un produit' },
    audience: 'everyone', filter: 'stores', emailDefault: false,
    types: ['store.new_product'],
    action: { en: 'See the product', fr: 'Voir le produit' }, surface: 'web',
  },
  {
    key: 'store_posts',
    label: { en: 'Store posts', fr: 'Publications des boutiques' },
    hint: { en: 'When a store you follow shares a post or reel', fr: 'Quand une boutique suivie partage une publication ou un reel' },
    audience: 'everyone', filter: 'stores', emailDefault: false,
    types: ['store.new_post'],
    action: { en: 'See the post', fr: 'Voir la publication' }, surface: 'web',
  },
  {
    key: 'replies',
    label: { en: 'Replies', fr: 'Réponses' },
    hint: { en: 'When someone replies to your comment', fr: 'Quand quelqu\u2019un répond à votre commentaire' },
    audience: 'everyone', filter: 'activity', emailDefault: true,
    types: ['comment.reply_created'],
    action: { en: 'Read the reply', fr: 'Lire la réponse' }, surface: 'web',
  },
  {
    key: 'likes',
    label: { en: 'Likes', fr: 'J\u2019aime' },
    hint: { en: 'When shoppers like your products or posts', fr: 'Quand des clients aiment vos produits ou publications' },
    audience: 'vendor', filter: 'activity', emailDefault: false,
    types: ['product.liked', 'post.liked'],
    action: { en: 'Open SiMBBiZ', fr: 'Ouvrir SiMBBiZ' }, surface: 'web',
  },
  {
    key: 'comments',
    label: { en: 'Comments', fr: 'Commentaires' },
    hint: { en: 'Comments on your products and posts', fr: 'Commentaires sur vos produits et publications' },
    audience: 'vendor', filter: 'activity', emailDefault: true,
    types: ['product.comment_created', 'post_comment'],
    action: { en: 'Read the comment', fr: 'Lire le commentaire' }, surface: 'web',
  },
  {
    key: 'reviews',
    label: { en: 'Reviews', fr: 'Avis' },
    hint: { en: 'New reviews of your store and products', fr: 'Nouveaux avis sur votre boutique et vos produits' },
    audience: 'vendor', filter: 'activity', emailDefault: true,
    types: ['product.review_created', 'store.review_created'],
    action: { en: 'Read the review', fr: 'Lire l\u2019avis' }, surface: 'web',
  },
  {
    key: 'followers',
    label: { en: 'New followers', fr: 'Nouveaux abonnés' },
    hint: { en: 'When someone follows your store', fr: 'Quand quelqu\u2019un suit votre boutique' },
    audience: 'vendor', filter: 'activity', emailDefault: false,
    types: ['store.followed'],
    action: { en: 'See your store', fr: 'Voir votre boutique' }, surface: 'web',
  },
  {
    key: 'store_status',
    label: { en: 'Store status', fr: 'Statut de la boutique' },
    hint: { en: 'Review, approval, going live, suspension and closure', fr: 'Examen, approbation, mise en ligne, suspension et fermeture' },
    audience: 'vendor', filter: 'account', emailDefault: true,
    types: ['store.pending_approval', 'store.approved', 'store.live', 'store.suspended', 'store.reactivated', 'store.closed', 'store.deleted'],
    action: { en: 'Open Vendor Studio', fr: 'Ouvrir Vendor Studio' }, surface: 'web',
  },
  {
    key: 'billing',
    label: { en: 'Plan & billing', fr: 'Forfait et facturation' },
    hint: { en: 'Reminders before your trial or plan ends, and when it ends', fr: 'Rappels avant la fin de votre essai ou forfait, et à sa fin' },
    audience: 'vendor', filter: 'account', emailDefault: true,
    types: ['billing.plan_ending', 'billing.plan_ended'],
    action: { en: 'Open Plan & billing', fr: 'Ouvrir Forfait et facturation' }, surface: 'web',
  },
  {
    key: 'staff_stores',
    label: { en: 'Stores to review', fr: 'Boutiques à examiner' },
    hint: { en: 'When a new store waits for review (staff)', fr: 'Quand une nouvelle boutique attend un examen (équipe)' },
    audience: 'staff', filter: 'account', emailDefault: true,
    types: ['admin.store_pending'],
    action: { en: 'Open the admin portal', fr: 'Ouvrir le portail d\u2019administration' }, surface: 'admin',
  },
]

const GROUP_BY_TYPE = new Map(NOTIFICATION_GROUPS.flatMap((group) => group.types.map((type) => [type, group] as const)))

/** The group a type belongs to; unknown types are account notices. */
export function groupOfType(type: string): NotificationGroup | undefined {
  return GROUP_BY_TYPE.get(type)
}

/** Types whose email is off until the person turns it on. */
export const EMAIL_DEFAULT_OFF_TYPES: readonly string[] = NOTIFICATION_GROUPS.filter((group) => !group.emailDefault).flatMap((group) => group.types)

/** Every known type on one Notifications page tab. */
export function typesForFilter(filter: NotificationFilter): string[] {
  return NOTIFICATION_GROUPS.filter((group) => group.filter === filter).flatMap((group) => group.types)
}

/** Every known type. */
export const KNOWN_NOTIFICATION_TYPES: readonly string[] = NOTIFICATION_GROUPS.flatMap((group) => group.types)

/** The groups someone with these roles can receive. */
export function groupsForRoles(roles: readonly string[]): NotificationGroup[] {
  const vendor = roles.includes('vendor')
  const staff = roles.some((role) => role === 'admin' || role === 'super_admin' || role === 'moderator')
  return NOTIFICATION_GROUPS.filter((group) =>
    group.audience === 'everyone' || (group.audience === 'vendor' && vendor) || (group.audience === 'staff' && staff))
}
