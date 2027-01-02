/**
 * The five scenes of the sign-in showcase (DEC-0077), one per caption:
 * Discover, Connect, Sell, Watch and Trust. Each is a small composition of
 * SiMBBiZ screens drawn in HTML and CSS on a 520 × 340 canvas that the stage
 * scales to fit. A scene plays its entrance and its one action when it becomes
 * active and holds the end state until the caption turns. The names, numbers
 * and words are illustrations, not data. Nothing here shows a cart, checkout
 * or payment: buyers find a store and contact it directly.
 */

import type { CSSProperties } from 'react'
import { WhatsAppLogo } from '@simbiz/ui-theme/brand-icons'
import { Icon, type IconName } from '../../components/icons.tsx'

/** Start time of an element inside a scene, in milliseconds. */
function at(ms: number): CSSProperties {
  return { '--at': `${ms}ms` } as CSSProperties
}

export function SceneDiscover() {
  const tiles: { name: string; km: string; hue: string; icon: IconName }[] = [
    { name: 'Leather sandals', km: '0.8 km', hue: 'a', icon: 'tag' },
    { name: 'Woven basket', km: '1.2 km', hue: 'b', icon: 'package' },
    { name: 'Shea butter', km: '2.1 km', hue: 'c', icon: 'sparkles' },
    { name: 'Print fabric', km: '2.6 km', hue: 'd', icon: 'layers' },
  ]
  return (
    <>
      <div className="sc-card sc-search" style={at(0)}>
        <span className="sc-search__bar">
          <Icon name="search" size={16} />
          <span className="sc-type">handmade near me</span>
          <span className="sc-caret" />
        </span>
        <ul className="sc-tiles">
          {tiles.map((tile, index) => (
            <li key={tile.name} className="sc-tile" style={at(1250 + index * 110)}>
              <span className={`sc-tile__img sc-hue--${tile.hue}`}><Icon name={tile.icon} size={22} /></span>
              <span className="sc-tile__name">{tile.name}</span>
              <span className="sc-tile__km"><Icon name="map-pin" size={11} filled />{tile.km}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="sc-card sc-map" style={at(220)}>
        <svg className="sc-map__roads" viewBox="0 0 170 196" preserveAspectRatio="none">
          <path d="M-5 60 C40 70 90 40 175 58" />
          <path d="M-5 140 C50 120 110 150 175 128" />
          <path d="M52 -5 C60 60 44 130 58 201" />
          <path d="M120 -5 C112 70 132 120 118 201" />
        </svg>
        <span className="sc-map__you" style={{ left: '46%', top: '52%' }} />
        {[
          { left: '24%', top: '26%', ms: 700 },
          { left: '72%', top: '34%', ms: 850 },
          { left: '30%', top: '76%', ms: 1000 },
          { left: '78%', top: '72%', ms: 1150 },
        ].map((pin) => (
          <span key={pin.left + pin.top} className="sc-map__pin" style={{ left: pin.left, top: pin.top, ...at(pin.ms) }}>
            <Icon name="store" size={12} filled />
          </span>
        ))}
      </div>
      <span className="sc-chip sc-discover-chip" style={at(1800)}>
        <Icon name="compass" size={14} /> 12 stores within 3 km
      </span>
    </>
  )
}

export function SceneConnect() {
  return (
    <>
      <div className="sc-card sc-chat" style={at(0)}>
        <div className="sc-chat__head">
          <span className="sc-avatar sc-hue--a"><Icon name="store-front" size={16} filled /></span>
          <span className="sc-chat__who">
            <strong>Leather &amp; Co.</strong>
            <small><span className="sc-online" /> Replies in minutes</small>
          </span>
        </div>
        <div className="sc-chat__thread">
          <p className="sc-bubble sc-bubble--out" style={at(450)}>Hello! Are the brown sandals still available in size 42?</p>
          <div className="sc-bubble-slot">
            <p className="sc-bubble sc-bubble--typing" style={at(1150)}><span /><span /><span /></p>
            <p className="sc-bubble sc-bubble--in" style={at(1900)}>Yes, they are. Come by the shop today and try them on.</p>
          </div>
        </div>
      </div>
      <div className="sc-contact" style={at(2400)}>
        <span className="sc-contact__btn sc-contact__btn--wa"><WhatsAppLogo size={16} tone="current" /> WhatsApp</span>
        <span className="sc-contact__btn"><Icon name="phone" size={15} /> Call</span>
      </div>
      <span className="sc-chip sc-connect-chip" style={at(700)}>
        <Icon name="map-pin" size={14} /> 1.2 km · Open now
      </span>
    </>
  )
}

export function SceneSell() {
  const steps = ['Store details', 'First product', 'First post']
  return (
    <>
      <div className="sc-card sc-setup" style={at(0)}>
        <div className="sc-setup__head">
          <strong>Your store</strong>
          <span className="sc-pill"><Icon name="sparkles" size={12} /> Free trial · 30 days</span>
        </div>
        <ul className="sc-steps">
          {steps.map((step, index) => (
            <li key={step} className="sc-step" style={at(500 + index * 420)}>
              <span className="sc-step__tick"><Icon name="check" size={13} /></span>
              {step}
            </li>
          ))}
        </ul>
        <div className="sc-meter">
          <span className="sc-meter__head"><span>Products</span><span className="nums">7 / 10</span></span>
          <span className="sc-meter__track"><span className="sc-meter__fill" style={at(1700)} /></span>
        </div>
      </div>
      <div className="sc-card sc-views" style={at(260)}>
        <span className="sc-views__label"><Icon name="eye" size={14} /> Store views</span>
        <strong className="sc-views__value nums">1,284</strong>
        <span className="sc-views__delta" style={at(2300)}><Icon name="trending" size={13} /> 38% this week</span>
        <svg className="sc-spark" viewBox="0 0 180 60" preserveAspectRatio="none">
          <path className="sc-spark__area" style={at(1500)} d="M0 52 L20 46 L40 48 L60 38 L80 40 L100 28 L120 30 L140 18 L160 20 L180 8 L180 60 L0 60 Z" />
          <path className="sc-spark__line" style={at(1100)} pathLength="100" d="M0 52 L20 46 L40 48 L60 38 L80 40 L100 28 L120 30 L140 18 L160 20 L180 8" />
        </svg>
      </div>
    </>
  )
}

export function SceneWatch() {
  return (
    <>
      <div className="sc-reel" style={at(0)}>
        <span className="sc-reel__video" />
        <span className="sc-reel__top"><span className="sc-reel__bar"><span style={at(300)} /></span></span>
        <span className="sc-reel__side">
          <span className="sc-reel__action" style={at(1600)}><Icon name="heart" size={20} filled /><small className="nums">248</small></span>
          <span className="sc-reel__action"><Icon name="chat" size={20} filled /><small className="nums">32</small></span>
          <span className="sc-reel__action"><Icon name="share" size={20} /></span>
        </span>
        <span className="sc-reel__foot">
          <span className="sc-avatar sc-avatar--sm sc-hue--b"><Icon name="store-front" size={12} filled /></span>
          <span>
            <strong>Bead Studio</strong>
            <small>New colours in</small>
          </span>
        </span>
        <span className="sc-reel__burst" style={at(1600)}><Icon name="heart" size={46} filled /></span>
      </div>
      <div className="sc-feed">
        {[
          { store: 'Green Market', text: 'Fresh this morning', hue: 'c', ms: 500 },
          { store: 'Atelier Ndop', text: 'New print fabrics in', hue: 'd', ms: 800 },
        ].map((post) => (
          <div key={post.store} className="sc-card sc-post" style={at(post.ms)}>
            <span className={`sc-post__img sc-hue--${post.hue}`}><Icon name="image" size={20} /></span>
            <span className="sc-post__text">
              <strong>{post.store}</strong>
              <small>{post.text}</small>
            </span>
          </div>
        ))}
        <span className="sc-chip" style={at(1200)}><Icon name="video" size={14} /> Reels near you</span>
      </div>
    </>
  )
}

export function SceneTrust() {
  const bars = [82, 12, 4, 1, 1]
  return (
    <>
      <div className="sc-card sc-rating" style={at(0)}>
        <strong className="sc-rating__value nums">4.8</strong>
        <span className="sc-stars" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((index) => (
            <span key={index} className="sc-star" style={at(350 + index * 120)}><Icon name="star" size={16} filled /></span>
          ))}
        </span>
        <small className="sc-rating__count nums">128 reviews</small>
        <ul className="sc-dist">
          {bars.map((value, index) => (
            <li key={index}>
              <span className="nums">{5 - index}</span>
              <span className="sc-dist__track"><span className="sc-dist__fill" style={{ width: `${value}%`, ...at(700 + index * 80) }} /></span>
            </li>
          ))}
        </ul>
      </div>
      <div className="sc-card sc-review sc-review--back" style={at(500)}>
        <span className="sc-lines"><span /><span /></span>
      </div>
      <div className="sc-card sc-review" style={at(900)}>
        <div className="sc-review__head">
          <span className="sc-initials">AD</span>
          <span>
            <strong>Aminata D.</strong>
            <span className="sc-stars sc-stars--sm">
              {[0, 1, 2, 3, 4].map((index) => <Icon key={index} name="star" size={12} filled />)}
            </span>
          </span>
        </div>
        <p className="sc-review__quote">“Beautiful work, and the seller answered every question before I came by.”</p>
        <span className="sc-review__helpful" style={at(2200)}><Icon name="check-circle" size={13} /> Helpful · 24</span>
      </div>
    </>
  )
}
