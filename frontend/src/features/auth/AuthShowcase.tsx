/**
 * The left side of the sign-in and sign-up screens on wide screens (DEC-0077):
 * what SiMBBiZ is, in captions that change every 4 seconds, over a slowly
 * moving glow. Under the caption a stage plays the scene that goes with it:
 * Discover, Connect, Sell, Watch, Trust, so words and picture turn together.
 * Hovering or focusing the panel holds the caption and its scene. Phones and
 * tablets don't show this panel (the form only, as before the split).
 */

import { useEffect, useRef, useState, type ComponentType } from 'react'
import { NavLink } from 'react-router-dom'
import { Wordmark } from '../../components/Wordmark.tsx'
import { SceneConnect, SceneDiscover, SceneSell, SceneTrust, SceneWatch } from './AuthScenes.tsx'

interface Caption {
  eyebrow: string
  lead: string
  highlight: string
  tail: string
  body: string
}

/** Every line describes something SiMBBiZ does today (discovery and direct contact, no checkout). */
const CAPTIONS: Caption[] = [
  {
    eyebrow: 'Discover',
    lead: 'Find what’s made and sold ',
    highlight: 'near you',
    tail: '.',
    body: 'Browse products from local stores, follow the ones you love and hear first when something new arrives.',
  },
  {
    eyebrow: 'Connect',
    lead: 'Talk to sellers ',
    highlight: 'directly',
    tail: '.',
    body: 'Every store shows how to reach it. Ask about a product on WhatsApp or by phone and agree the details together.',
  },
  {
    eyebrow: 'Sell',
    lead: 'Open your store ',
    highlight: 'in minutes',
    tail: '.',
    body: 'Start with a free 30-day trial: list up to 10 products, share posts and reels, and see who is looking.',
  },
  {
    eyebrow: 'Watch',
    lead: 'Reels and posts from ',
    highlight: 'your neighbourhood',
    tail: '.',
    body: 'Short videos and updates from stores around you, in one feed.',
  },
  {
    eyebrow: 'Trust',
    lead: 'Reviews from ',
    highlight: 'real shoppers',
    tail: '.',
    body: 'People rate products and stores and say what they think, so good local sellers stand out.',
  },
]

const SCENES: ComponentType[] = [SceneDiscover, SceneConnect, SceneSell, SceneWatch, SceneTrust]

/** The scenes are drawn on this canvas and scaled to the room the stage has. */
const CANVAS = { width: 520, height: 340 }

const TURN_MS = 4000

export function AuthShowcase() {
  const [active, setActive] = useState(0)
  const [held, setHeld] = useState(false)
  const stage = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (held) return
    const timer = window.setTimeout(() => setActive((current) => (current + 1) % CAPTIONS.length), TURN_MS)
    return () => window.clearTimeout(timer)
  }, [active, held])

  useEffect(() => {
    const element = stage.current
    if (!element) return
    const fit = () => {
      const scale = Math.min(element.clientWidth / CANVAS.width, element.clientHeight / CANVAS.height, 1.45)
      element.style.setProperty('--stage-scale', String(Math.max(scale, 0.5)))
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  return (
    <aside
      className="auth-showcase"
      aria-label="About SiMBBiZ"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span className="auth-showcase__orb auth-showcase__orb--a" aria-hidden="true" />
      <span className="auth-showcase__orb auth-showcase__orb--b" aria-hidden="true" />
      <span className="auth-showcase__orb auth-showcase__orb--c" aria-hidden="true" />

      <NavLink to="/" className="brand auth-showcase__brand" aria-label="SiMBBiZ home">
        <Wordmark />
      </NavLink>

      <div className="auth-captions">
        {CAPTIONS.map((caption, index) => (
          <div key={caption.eyebrow} className={`auth-caption${index === active ? ' is-active' : ''}`} aria-hidden={index !== active}>
            <p className="auth-caption__eyebrow">{caption.eyebrow}</p>
            <h2 className="auth-caption__title">
              {caption.lead}<span className="auth-caption__highlight">{caption.highlight}</span>{caption.tail}
            </h2>
            <p className="auth-caption__body">{caption.body}</p>
          </div>
        ))}
      </div>

      <div className="auth-stage" ref={stage} aria-hidden="true">
        {SCENES.map((Scene, index) => (
          <div key={CAPTIONS[index].eyebrow} className={`auth-scene auth-scene--${CAPTIONS[index].eyebrow.toLowerCase()}${index === active ? ' is-active' : ''}`}>
            <div className="auth-scene__canvas">
              <Scene />
            </div>
          </div>
        ))}
      </div>
    </aside>
  )
}
