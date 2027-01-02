/**
 * Profile badges (DEC-0076): crafted emblems under the name on the Profile
 * card, for role (shield), account and store state (hexagon) and achievements
 * (medal in bronze, silver or gold for levels I to III). "All badges" opens a
 * dialog with every badge earned and the next ones to aim for. The server
 * works them out (GET /users/me/badges); they are shown only to the person.
 */

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Emblem, type EmblemFinish, type EmblemShape } from '../../components/Emblem.tsx'
import { Icon, type IconName } from '../../components/icons.tsx'
import { Modal } from '../../components/Modal.tsx'
import { getMyBadges } from '../api.ts'
import type { NextProfileBadge, ProfileBadge } from '../types.ts'

const ICONS = new Set<string>([
  'shield', 'shield-check', 'store', 'store-front', 'user', 'sparkles', 'zap', 'mail', 'phone',
  'clock', 'star', 'chat', 'compass', 'bookmark', 'package', 'megaphone', 'users',
])

function iconFor(name: string): IconName {
  return (ICONS.has(name) ? name : 'sparkles') as IconName
}

function text(record: Record<string, string>): string {
  const lang = document.documentElement.lang.startsWith('fr') ? 'fr' : 'en'
  return record[lang] ?? record.en ?? ''
}

const TIER_FINISH: EmblemFinish[] = ['bronze', 'bronze', 'silver', 'gold']
const LEVELS = ['', 'Level I', 'Level II', 'Level III']
const HEADER_LIMIT = 6

function lookOf(badge: ProfileBadge): { shape: EmblemShape; finish: EmblemFinish } {
  if (badge.kind === 'role') return { shape: 'shield', finish: badge.key === 'role_member' ? 'slate' : 'onyx' }
  if (badge.kind === 'status') {
    if (badge.key === 'plan_paid') return { shape: 'hex', finish: 'gold' }
    if (badge.key === 'plan_trial') return { shape: 'hex', finish: 'sapphire' }
    if (badge.key.startsWith('vendor_')) return { shape: 'hex', finish: 'emerald' }
    return { shape: 'hex', finish: 'teal' }
  }
  return { shape: 'medal', finish: TIER_FINISH[badge.tier ?? 1] ?? 'bronze' }
}

export function ProfileBadges() {
  const [open, setOpen] = useState(false)
  const query = useQuery({ queryKey: ['me', 'badges'], queryFn: getMyBadges, staleTime: 60_000 })

  if (query.isPending) {
    return (
      <div className="badge-row" aria-hidden="true">
        {[96, 120, 104].map((width) => <span key={width} className="shimmer badge-pill--loading" style={{ width }} />)}
      </div>
    )
  }
  if (query.isError) return null

  const { badges, next } = query.data
  const shown = badges.slice(0, HEADER_LIMIT)
  const hidden = badges.length - shown.length

  return (
    <>
      <ul className="badge-row" aria-label="Your badges">
        {shown.map((badge) => {
          const look = lookOf(badge)
          return (
            <li key={badge.key}>
              <span className="badge-pill" title={text(badge.hint)}>
                <Emblem icon={iconFor(badge.icon)} shape={look.shape} finish={look.finish} size={22} />
                <span className="badge-pill__label">{text(badge.label)}</span>
              </span>
            </li>
          )
        })}
        <li>
          <button type="button" className="badge-pill badge-pill--more" onClick={() => setOpen(true)} aria-haspopup="dialog">
            {hidden > 0 ? `+${hidden} more` : 'All badges'}
            <Icon name="chevron-right" size={16} />
          </button>
        </li>
      </ul>

      <Modal open={open} onClose={() => setOpen(false)} title="Your badges">
        <div className="badge-sheet">
          <section aria-labelledby="badges-earned">
            <h3 id="badges-earned" className="badge-sheet__title">Earned <span className="nums">{badges.length}</span></h3>
            <ul className="badge-grid">
              {badges.map((badge, index) => <EarnedBadge key={badge.key} badge={badge} index={index} />)}
            </ul>
          </section>
          {next.length > 0 ? (
            <section aria-labelledby="badges-next">
              <h3 id="badges-next" className="badge-sheet__title">Next to earn</h3>
              <ul className="badge-next">
                {next.map((badge) => <UpcomingBadge key={badge.key} badge={badge} />)}
              </ul>
            </section>
          ) : null}
          <p className="badge-sheet__note"><Icon name="lock" size={14} /> Only you can see your badges.</p>
        </div>
      </Modal>
    </>
  )
}

function EarnedBadge({ badge, index }: { badge: ProfileBadge; index: number }) {
  const look = lookOf(badge)
  const level = badge.kind === 'achievement' && badge.tier ? LEVELS[badge.tier] : null
  return (
    <li className="badge-card" style={{ animationDelay: `${Math.min(index, 12) * 40}ms` }}>
      <Emblem icon={iconFor(badge.icon)} shape={look.shape} finish={look.finish} size={56} className="badge-card__emblem" />
      <strong className="badge-card__name">{text(badge.label)}</strong>
      {level ? <span className={`badge-card__level badge-card__level--${look.finish}`}>{level}</span> : null}
      <small className="badge-card__hint">{text(badge.hint)}</small>
    </li>
  )
}

function UpcomingBadge({ badge }: { badge: NextProfileBadge }) {
  const percent = Math.min(100, Math.round((badge.current / badge.target) * 100))
  return (
    <li className="badge-upcoming">
      <Emblem icon={iconFor(badge.icon)} shape="medal" finish="locked" size={40} />
      <span className="badge-upcoming__main">
        <span className="badge-upcoming__head">
          <strong>{text(badge.label)}</strong>
          <span className="nums text-muted">{Math.min(badge.current, badge.target)} / {badge.target}</span>
        </span>
        <small>{text(badge.hint)}</small>
        <span className="badge-progress" role="progressbar" aria-label={`${text(badge.label)} progress`} aria-valuemin={0} aria-valuemax={badge.target} aria-valuenow={Math.min(badge.current, badge.target)}>
          <span style={{ width: `${percent}%` }} />
        </span>
      </span>
    </li>
  )
}
