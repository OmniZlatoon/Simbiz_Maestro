import type { AuditEntry } from '../lib/endpoints.ts'

/** Plain-language descriptions for audit actions; unknown ones fall back to the key. */
const ACTIONS: Record<string, string> = {
  'auth.admin_login': 'Signed in to the admin portal',
  'auth.admin_logout': 'Signed out of the admin portal',
  'auth.login': 'Signed in to the web app',
  'auth.logout': 'Signed out of the web app',
  'auth.password_changed': 'Changed their password',
  'auth.password_reset_requested': 'Asked for a password reset code',
  'auth.password_reset_code_verified': 'Entered a correct password reset code',
  'messaging.whatsapp_delivery_failed': 'A WhatsApp code could not be delivered',
  'auth.password_reset_completed': 'Reset their password',
  'auth.mfa_enabled': 'Turned on the authenticator app',
  'auth.mfa_recovery_code_used': 'Used a recovery code to sign in',
  'auth.refresh_token_reuse_detected': 'Stolen-session alarm: an old sign-in token was reused',
  'auth.sessions_revoked': 'Signed out of every device',
  'user.registered': 'Created an account',
  'user.activated': 'Activated their account',
  'user.profile_updated': 'Updated their profile',
  'user.deactivated': 'Deactivated their account',
  'user.delete_requested': 'Asked to delete their account',
  'user.suspended': 'Suspended an account',
  'user.reactivated': 'Reactivated an account',
  'user.unlocked': 'Unlocked an account',
  'user.sessions_revoked_by_admin': 'Signed an account out everywhere',
  'staff.created': 'Created a staff account',
  'staff.activation_code_sent': 'Sent an activation code',
  'staff.role_granted': 'Granted a staff role',
  'staff.role_revoked': 'Removed a staff role',
  'staff.mfa_reset': 'Reset a staff member’s authenticator',
  'admin.user_viewed': 'Viewed an account’s details',
  'admin.category_created': 'Created a category',
  'admin.category_updated': 'Updated a category',
  'admin.attribute_created': 'Added a category attribute',
  'admin.attribute_updated': 'Updated a category attribute',
  'admin.attribute_deleted': 'Deleted a category attribute',
  'audit.exported': 'Exported the audit log',
  'moderation.report_updated': 'Updated a report',
  'config.updated': 'Changed a platform setting',
  'vendor.onboarding_submitted': 'Became a vendor',
  'store.created': 'Created a store',
  'store.status_changed': 'Changed a store’s status',
  'store.visibility_changed': 'Changed a store’s visibility',
  'store.deleted': 'Deleted a store',
  'product.created': 'Created a product',
  'product.published': 'Published a product',
  'product.deleted': 'Deleted a product',
  'product.reported': 'Reported a product',
  'social_content.reported': 'Reported a comment or review',
  'media.moderate': 'Reviewed media',
  'media.deleted': 'Deleted media',
  'boost.granted': 'Granted a boost',
  'boost.changed': 'Changed a boost',
  'boost.ended': 'Ended a boost',
  'billing.checkout_started': 'Started a payment',
  'billing.checkout_failed': 'A payment could not be started',
  'billing.plan_paid': 'Paid for a plan',
  'billing.extra_spaces_paid': 'Paid for extra product spaces',
  'billing.boost_paid': 'Paid for a boost',
  'billing.payment_failed': 'A payment failed',
  'billing.payment_expired': 'A payment expired unpaid',
  'billing.payment_mismatch': 'A payment was refused: wrong amount or reference',
  'billing.payment_checked': 'Checked a payment with Fapshi again',
  'billing.plan_ended': 'A trial or plan ended; the store is hidden',
  'billing.plan_cancelled': 'The vendor ended their plan; the store is hidden',
  'billing.plan_changed': 'Changed a store plan',
  'billing.prices_changed': 'Changed add-on prices',
  'legal.document_created': 'Wrote a new term or policy',
  'legal.draft_saved': 'Saved a draft of a term or policy',
  'legal.draft_discarded': 'Discarded a draft of a term or policy',
  'legal.published': 'Approved a term or policy; it is now on the web app',
  'legal.document_changed': 'Changed the address or audience of a term or policy',
  'legal.document_hidden': 'Took a term or policy off the web app',
  'legal.document_restored': 'Put a term or policy back on the web app',
  'legal.document_deleted': 'Deleted a term or policy that was never published',
}

const PLAN_NAMES: Record<string, string> = { trial: 'free trial', growth: 'Growth', business: 'Business' }

const fcfa = (value: unknown) => (typeof value === 'number' ? `${new Intl.NumberFormat('en-US').format(value)} FCFA` : null)

/** "Growth · monthly", "2 spaces", "store boost · 7 days" from a billing entry's details. */
function billingDetail(meta: Record<string, unknown>): string | null {
  if (typeof meta.plan_code === 'string') return `${PLAN_NAMES[meta.plan_code] ?? meta.plan_code}${typeof meta.billing === 'string' && meta.billing !== 'trial' ? ` · ${meta.billing}` : ''}`
  if (typeof meta.quantity === 'number') return `${meta.quantity} space${meta.quantity === 1 ? '' : 's'}`
  if (typeof meta.target_type === 'string' && typeof meta.days === 'number') return `${meta.target_type} boost · ${meta.days} days`
  if (typeof meta.plan === 'string') return PLAN_NAMES[meta.plan] ?? meta.plan
  return null
}

export function describeAction(action: string): string {
  return ACTIONS[action] ?? action.replace(/[._]/g, ' ')
}

export function describeAudit(entry: AuditEntry): string {
  const base = describeAction(entry.action)
  const meta = entry.metadata ?? {}
  if (entry.action === 'config.updated' && typeof meta.key === 'string') return `${base}: ${meta.key}`
  if ((entry.action === 'staff.role_granted' || entry.action === 'staff.role_revoked') && typeof meta.role === 'string') return `${base}: ${meta.role}`
  if (entry.action.startsWith('billing.')) {
    const parts = [billingDetail(meta), fcfa(meta.amount)].filter((part): part is string => part !== null)
    if (entry.action === 'billing.payment_checked' && typeof meta.status_after === 'string') parts.push(`now ${meta.status_after}`)
    return parts.length > 0 ? `${base}: ${parts.join(', ')}` : base
  }
  if (entry.action.startsWith('legal.')) {
    const parts = [typeof meta.title === 'string' ? `“${meta.title}”` : typeof meta.slug === 'string' ? meta.slug : null, typeof meta.version === 'number' ? `version ${meta.version}` : null]
      .filter((part): part is string => part !== null)
    return parts.length > 0 ? `${base}: ${parts.join(', ')}` : base
  }
  if (entry.action === 'moderation.report_updated' && typeof meta.status === 'string') return `${base}: ${String(meta.status).replace('_', ' ')}${meta.action && meta.action !== 'none' ? `, content ${meta.action === 'hide' ? 'hidden' : 'removed'}` : ''}`
  return base
}
