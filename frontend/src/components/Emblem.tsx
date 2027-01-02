/**
 * Emblem (DEC-0076): a crafted badge mark. It is an SVG plate (shield,
 * hexagon, medal or rounded tile) in a finish with several colour stops, a
 * bevelled rim, a soft highlight and the glyph in the centre. The finishes are
 * fixed metal and enamel colours, the way a real medal looks the same in any
 * light, so they read on every theme. 'locked' is the muted finish for a badge
 * not yet earned.
 */

import { useId } from 'react'
import { Icon, type IconName } from './icons.tsx'

export type EmblemShape = 'shield' | 'hex' | 'medal' | 'tile'
export type EmblemFinish =
  | 'gold' | 'silver' | 'bronze'
  | 'onyx' | 'emerald' | 'sapphire' | 'ruby' | 'teal' | 'amber' | 'slate'
  | 'locked'

interface Finish {
  /** Plate gradient, top-left to bottom-right. */
  stops: [string, string, string, string]
  /** Rim: light edge, dark edge. */
  rim: [string, string]
  glyph: string
}

const FINISHES: Record<EmblemFinish, Finish> = {
  gold: { stops: ['#fbe7a1', '#e0b64c', '#b8860b', '#8a5f07'], rim: ['#fff3c4', '#6e4a05'], glyph: '#4a3204' },
  silver: { stops: ['#f4f6f8', '#cfd5dc', '#9aa4b0', '#6f7986'], rim: ['#ffffff', '#555e69'], glyph: '#2f3640' },
  bronze: { stops: ['#f3c49b', '#cd8a52', '#a4622c', '#6f3f17'], rim: ['#ffdcbd', '#5a3210'], glyph: '#fff7ef' },
  onyx: { stops: ['#4a4d55', '#2b2d33', '#18191d', '#0c0c0f'], rim: ['#d9c38f', '#6b5a33'], glyph: '#f1deb0' },
  emerald: { stops: ['#7fe0b0', '#1fa672', '#0b7a50', '#064d33'], rim: ['#c9f5de', '#033624'], glyph: '#ffffff' },
  sapphire: { stops: ['#9cc3ff', '#3b82f6', '#1a56c4', '#0d347e'], rim: ['#d6e6ff', '#0a275e'], glyph: '#ffffff' },
  ruby: { stops: ['#ffa3ad', '#e5485a', '#b71f34', '#7a0f20'], rim: ['#ffd6db', '#5c0a17'], glyph: '#ffffff' },
  teal: { stops: ['#8eeaea', '#19a7a8', '#0b7778', '#064c4d'], rim: ['#cff7f7', '#043a3b'], glyph: '#ffffff' },
  amber: { stops: ['#ffd98a', '#f4a62a', '#c97a06', '#8a5203'], rim: ['#ffecc2', '#633a02'], glyph: '#3d2600' },
  slate: { stops: ['#a7b0bd', '#6b7686', '#4a5463', '#2e3540'], rim: ['#dde2e9', '#222831'], glyph: '#ffffff' },
  locked: { stops: ['#e9ebee', '#d3d7dc', '#bcc2c9', '#a3aab3'], rim: ['#f7f8f9', '#8b929b'], glyph: '#7b838d' },
}

/** Outlines in a 48 × 48 box; the inner line sits 3 units inside for the bevel. */
const OUTLINES: Record<EmblemShape, { outer: string; inner: string }> = {
  shield: {
    outer: 'M24 2.5 41.5 8.6v13.9c0 11.2-7.3 19.6-17.5 23-10.2-3.4-17.5-11.8-17.5-23V8.6z',
    inner: 'M24 5.8 38.5 10.8v11.7c0 9.5-6 16.7-14.5 19.8-8.5-3.1-14.5-10.3-14.5-19.8V10.8z',
  },
  hex: {
    outer: 'M21.2 3.3a5.6 5.6 0 0 1 5.6 0l14.9 8.6a5.6 5.6 0 0 1 2.8 4.9v17.2a5.6 5.6 0 0 1-2.8 4.9l-14.9 8.6a5.6 5.6 0 0 1-5.6 0L6.3 38.9a5.6 5.6 0 0 1-2.8-4.9V16.8a5.6 5.6 0 0 1 2.8-4.9z',
    inner: 'M22.2 6.5a3.6 3.6 0 0 1 3.6 0l13.2 7.6a3.6 3.6 0 0 1 1.8 3.1v15.6a3.6 3.6 0 0 1-1.8 3.1l-13.2 7.6a3.6 3.6 0 0 1-3.6 0L9 35.9a3.6 3.6 0 0 1-1.8-3.1V17.2A3.6 3.6 0 0 1 9 14.1z',
  },
  medal: {
    outer: 'M24 2a22 22 0 1 0 0 44 22 22 0 1 0 0-44z',
    inner: 'M24 5.5a18.5 18.5 0 1 0 0 37 18.5 18.5 0 1 0 0-37z',
  },
  tile: {
    outer: 'M14 2h20a12 12 0 0 1 12 12v20a12 12 0 0 1-12 12H14A12 12 0 0 1 2 34V14A12 12 0 0 1 14 2z',
    inner: 'M14.5 4.5h19a10 10 0 0 1 10 10v19a10 10 0 0 1-10 10h-19a10 10 0 0 1-10-10v-19a10 10 0 0 1 10-10z',
  },
}

/** Shields carry their glyph a little high, where the plate is widest. */
const GLYPH_OFFSET: Record<EmblemShape, number> = { shield: -1.5, hex: 0, medal: 0, tile: 0 }

export function Emblem({
  icon,
  shape = 'medal',
  finish = 'slate',
  size = 40,
  className,
  label,
}: {
  icon: IconName
  shape?: EmblemShape
  finish?: EmblemFinish
  size?: number
  className?: string
  /** Leave out when text next to the emblem already names it. */
  label?: string
}) {
  const id = useId().replace(/:/g, '')
  const tone = FINISHES[finish]
  const outline = OUTLINES[shape]
  const glyph = Math.round(size * (shape === 'tile' ? 0.46 : 0.42))
  const flat = finish === 'locked'

  return (
    <span
      className={`emblem emblem--${shape} emblem--${finish}${className ? ` ${className}` : ''}`}
      style={{ width: size, height: size }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <svg viewBox="0 0 48 48" width={size} height={size} focusable="false">
        <defs>
          <linearGradient id={`${id}-plate`} x1="0.15" y1="0" x2="0.85" y2="1">
            <stop offset="0" stopColor={tone.stops[0]} />
            <stop offset="0.38" stopColor={tone.stops[1]} />
            <stop offset="0.72" stopColor={tone.stops[2]} />
            <stop offset="1" stopColor={tone.stops[3]} />
          </linearGradient>
          <linearGradient id={`${id}-rim`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={tone.rim[0]} stopOpacity="0.95" />
            <stop offset="0.55" stopColor={tone.rim[0]} stopOpacity="0.15" />
            <stop offset="1" stopColor={tone.rim[1]} stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id={`${id}-field`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={tone.stops[2]} stopOpacity="0" />
            <stop offset="1" stopColor={tone.stops[3]} stopOpacity="0.45" />
          </linearGradient>
          <radialGradient id={`${id}-gloss`} cx="0.32" cy="0.12" r="0.75">
            <stop offset="0" stopColor="#ffffff" stopOpacity={flat ? 0.35 : 0.55} />
            <stop offset="0.45" stopColor="#ffffff" stopOpacity="0.08" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
          </radialGradient>
          <clipPath id={`${id}-clip`}><path d={outline.outer} /></clipPath>
        </defs>
        <path d={outline.outer} fill={`url(#${id}-plate)`} />
        <g clipPath={`url(#${id}-clip)`}>
          <path d={outline.inner} fill={`url(#${id}-field)`} />
          <rect x="0" y="0" width="48" height="48" fill={`url(#${id}-gloss)`} />
        </g>
        <path d={outline.inner} fill="none" stroke={`url(#${id}-rim)`} strokeWidth="1.1" />
        <path d={outline.outer} fill="none" stroke={tone.rim[1]} strokeOpacity="0.55" strokeWidth="0.8" />
      </svg>
      <span className="emblem__glyph" style={{ color: tone.glyph, transform: `translateY(${(GLYPH_OFFSET[shape] * size) / 48}px)` }}>
        <Icon name={icon} size={glyph} filled />
      </span>
    </span>
  )
}
