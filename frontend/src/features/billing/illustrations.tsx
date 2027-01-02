/**
 * Step illustrations for store plans (DEC-0067): onboarding, payment and the
 * lapsed state. Drawn inline with theme tokens (styles/plans.css, `.art-*`),
 * so they follow every appearance theme and keep purple for primary actions
 * only (UI brief D2). Decorative: each has an accessible caption next to it.
 */

const BOX = '0 0 240 160'

/** Step 1: open your store. */
export function StoreArt() {
  return (
    <svg viewBox={BOX} className="art" aria-hidden="true" focusable="false">
      <ellipse cx="120" cy="146" rx="92" ry="8" className="art-shadow" />
      <rect x="44" y="52" width="152" height="92" rx="8" className="art-fill art-line" />
      <path d="M36 52 L48 24 H192 L204 52 Z" className="art-soft art-line" />
      {[0, 1, 2, 3, 4, 5].map((index) => (
        <path key={index} d={`M${36 + index * 28} 52 q14 16 28 0`} className={index % 2 === 0 ? 'art-ink-fill' : 'art-fill'} />
      ))}
      <rect x="58" y="74" width="64" height="48" rx="4" className="art-bg art-line" />
      <rect x="66" y="82" width="20" height="16" rx="3" className="art-ok-soft" />
      <rect x="92" y="82" width="22" height="16" rx="3" className="art-warn-soft" />
      <rect x="66" y="104" width="48" height="10" rx="3" className="art-soft" />
      <rect x="134" y="74" width="46" height="70" rx="4" className="art-bg art-line" />
      <circle cx="170" cy="110" r="3" className="art-ink-fill" />
      <rect x="86" y="32" width="68" height="14" rx="7" className="art-fill art-line" />
      <rect x="96" y="37" width="48" height="4" rx="2" className="art-ink-fill" />
    </svg>
  )
}

/** Step 2: the free trial (30 days, 10 products by default; values come from the plan). */
export function TrialArt({ days = 30, spaces = 10 }: { days?: number; spaces?: number }) {
  return (
    <svg viewBox={BOX} className="art" aria-hidden="true" focusable="false">
      <ellipse cx="120" cy="146" rx="92" ry="8" className="art-shadow" />
      <rect x="40" y="26" width="104" height="112" rx="10" className="art-fill art-line" />
      <rect x="40" y="26" width="104" height="26" rx="10" className="art-soft" />
      <rect x="40" y="42" width="104" height="10" className="art-soft" />
      <rect x="62" y="18" width="8" height="18" rx="4" className="art-ink-fill" />
      <rect x="114" y="18" width="8" height="18" rx="4" className="art-ink-fill" />
      <text x="92" y="104" textAnchor="middle" className="art-number">{days}</text>
      <text x="92" y="124" textAnchor="middle" className="art-caption">days free</text>
      <g transform="translate(150 50)">
        <rect width="58" height="76" rx="8" className="art-bg art-line" />
        {Array.from({ length: 12 }, (_, index) => (
          <rect key={index} x={8 + (index % 3) * 15} y={8 + Math.floor(index / 3) * 15} width="11" height="11" rx="2.5" className={index < Math.min(spaces, 12) ? 'art-ok-soft' : 'art-soft'} />
        ))}
        <text x="29" y="71" textAnchor="middle" className="art-caption art-caption--sm">{spaces} products</text>
      </g>
      <circle cx="196" cy="46" r="14" className="art-ok" />
      <path d="M189 46 l5 5 l9 -10" className="art-check" />
    </svg>
  )
}

/** Step 3: choose Growth or Business before the trial ends. */
export function PlanArt() {
  return (
    <svg viewBox={BOX} className="art" aria-hidden="true" focusable="false">
      <ellipse cx="120" cy="146" rx="92" ry="8" className="art-shadow" />
      <g transform="rotate(-6 80 86)">
        <rect x="30" y="34" width="92" height="100" rx="10" className="art-fill art-line" />
        <rect x="42" y="48" width="40" height="6" rx="3" className="art-ink-fill" />
        <rect x="42" y="62" width="58" height="10" rx="4" className="art-soft" />
        {[0, 1, 2].map((row) => (
          <g key={row} transform={`translate(42 ${84 + row * 14})`}>
            <circle cx="4" cy="4" r="4" className="art-ok-soft" />
            <rect x="12" y="1.5" width="48" height="5" rx="2.5" className="art-soft" />
          </g>
        ))}
      </g>
      <g transform="rotate(5 160 80)">
        <rect x="112" y="22" width="100" height="112" rx="12" className="art-fill art-line art-line--strong" />
        <rect x="124" y="36" width="46" height="6" rx="3" className="art-ink-fill" />
        <rect x="124" y="50" width="66" height="12" rx="5" className="art-soft" />
        {[0, 1, 2, 3].map((row) => (
          <g key={row} transform={`translate(124 ${74 + row * 13})`}>
            <circle cx="4" cy="4" r="4" className="art-ok" />
            <rect x="12" y="1.5" width={56 - row * 6} height="5" rx="2.5" className="art-soft" />
          </g>
        ))}
        <circle cx="200" cy="30" r="12" className="art-warn" />
        <path d="M200 23 l2.2 4.6 5 .7 -3.6 3.5 .9 5 -4.5 -2.4 -4.5 2.4 .9 -5 -3.6 -3.5 5 -.7 z" className="art-star" />
      </g>
    </svg>
  )
}

/** Paying: Mobile Money on the phone, confirmed by SiMBBiZ. */
export function MobileMoneyArt() {
  return (
    <svg viewBox={BOX} className="art" aria-hidden="true" focusable="false">
      <ellipse cx="120" cy="148" rx="80" ry="7" className="art-shadow" />
      <rect x="82" y="10" width="76" height="136" rx="14" className="art-ink-fill" />
      <rect x="88" y="20" width="64" height="116" rx="8" className="art-fill" />
      <rect x="108" y="14" width="24" height="3" rx="1.5" className="art-soft" />
      <rect x="96" y="30" width="30" height="5" rx="2.5" className="art-ink-fill" />
      <text x="120" y="60" textAnchor="middle" className="art-amount">3,000</text>
      <text x="120" y="71" textAnchor="middle" className="art-caption art-caption--sm">FCFA</text>
      {[0, 1, 2, 3].map((index) => (
        <circle key={index} cx={105 + index * 10} cy="88" r="3.5" className="art-ink-fill" />
      ))}
      <rect x="96" y="104" width="48" height="16" rx="8" className="art-ok" />
      <path d="M113 112 l4 4 l8 -8" className="art-check" />
      <g transform="translate(30 56)">
        <rect width="44" height="30" rx="6" className="art-bg art-line" />
        <rect x="6" y="7" width="20" height="4" rx="2" className="art-ink-fill" />
        <rect x="6" y="16" width="32" height="6" rx="3" className="art-warn-soft" />
      </g>
      <path d="M74 71 h8" className="art-dash" />
      <g transform="translate(166 64)">
        <rect width="44" height="30" rx="6" className="art-bg art-line" />
        <circle cx="12" cy="15" r="6" className="art-ok" />
        <path d="M9 15 l2.4 2.4 l4.6 -4.8" className="art-check art-check--thin" />
        <rect x="22" y="12" width="16" height="6" rx="3" className="art-soft" />
      </g>
      <path d="M158 79 h8" className="art-dash" />
    </svg>
  )
}

/** Lapsed: the store is hidden, the content is kept safe. */
export function HiddenStoreArt() {
  return (
    <svg viewBox={BOX} className="art" aria-hidden="true" focusable="false">
      <ellipse cx="120" cy="146" rx="92" ry="8" className="art-shadow" />
      <g className="art-faded">
        <rect x="44" y="52" width="152" height="92" rx="8" className="art-fill art-line" />
        <path d="M36 52 L48 24 H192 L204 52 Z" className="art-soft art-line" />
        <rect x="58" y="74" width="64" height="48" rx="4" className="art-bg art-line" />
        <rect x="134" y="74" width="46" height="70" rx="4" className="art-bg art-line" />
      </g>
      <circle cx="120" cy="92" r="30" className="art-fill art-line art-line--strong" />
      <path d="M100 92 q20 -20 40 0 q-20 20 -40 0 z" className="art-eye" />
      <circle cx="120" cy="92" r="5" className="art-ink-fill" />
      <path d="M102 110 L138 74" className="art-slash" />
      <g transform="translate(160 20)">
        <rect width="44" height="34" rx="8" className="art-fill art-line" />
        <rect x="14" y="14" width="16" height="13" rx="3" className="art-warn" />
        <path d="M17 14 v-4 a5 5 0 0 1 10 0 v4" className="art-lock" />
      </g>
    </svg>
  )
}

/** Payment confirmed. */
export function ConfirmedArt() {
  return (
    <svg viewBox={BOX} className="art" aria-hidden="true" focusable="false">
      {[[52, 40, 'art-ok'], [190, 34, 'art-warn'], [40, 110, 'art-warn-soft'], [200, 112, 'art-ok-soft'], [78, 20, 'art-soft'], [168, 138, 'art-soft']].map(([x, y, tone], index) => (
        <circle key={index} cx={x as number} cy={y as number} r={index % 2 === 0 ? 5 : 4} className={tone as string} />
      ))}
      <circle cx="120" cy="80" r="52" className="art-ok-soft" />
      <circle cx="120" cy="80" r="38" className="art-ok" />
      <path d="M102 80 l12 12 l24 -26" className="art-check art-check--bold" />
    </svg>
  )
}

/** Waiting for the payment to be confirmed. */
export function WaitingArt() {
  return (
    <svg viewBox={BOX} className="art" aria-hidden="true" focusable="false">
      <circle cx="120" cy="80" r="52" className="art-soft" />
      <circle cx="120" cy="80" r="38" className="art-fill art-line art-line--strong" />
      <path d="M120 56 v24 l16 10" className="art-hand" />
      <circle cx="120" cy="80" r="42" className="art-spin" />
    </svg>
  )
}
