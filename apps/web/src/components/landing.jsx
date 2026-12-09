'use client'

// Pieces the landing page and sign-in share: preloader, custom cursor, theme toggle and the loot drop cards.

import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Moon, Sun } from 'lucide-react'
import { useTheme } from '@/hooks/use-theme'
import { cn } from '@/lib/utils'

export function LandingPreloader() {
  const [phase, setPhase] = useState('init')

  useEffect(() => {
    const onLoad = () => {
      setTimeout(() => setPhase('ps1'), 200)
      setTimeout(() => setPhase('ps2'), 1100)
      setTimeout(() => setPhase('done'), 2000)
    }

    if (document.readyState === 'complete') {
      onLoad()
    } else {
      window.addEventListener('load', onLoad)
      return () => window.removeEventListener('load', onLoad)
    }
  }, [])

  if (phase === 'done') return null

  return (
    <div id="lpre" className={phase === 'ps2' ? 'lps1 lps2' : phase === 'ps1' ? 'lps1' : ''}>
      <div id="lpl" />
      <div id="lpr" />
      <div id="lplogo">
        Loot<span>.</span>
      </div>
    </div>
  )
}

export function LandingCursor() {
  const canvasRef = useRef(null)
  const dotRef = useRef(null)
  const ringRef = useRef(null)
  const labelRef = useRef(null)

  useEffect(() => {
    if (window.matchMedia('(pointer: coarse)').matches) return

    const dot = dotRef.current
    const ring = ringRef.current
    const label = labelRef.current
    const canvas = canvasRef.current
    if (!dot || !ring || !label || !canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let mx = 0,
      my = 0,
      rx = 0,
      ry = 0,
      rafId = 0

    const resize = () => {
      canvas.width = window.innerWidth
      canvas.height = window.innerHeight
    }
    resize()
    window.addEventListener('resize', resize)
    const MAX_PARTICLES = 30
    let particles = []

    const onMouseMove = (e) => {
      mx = e.clientX
      my = e.clientY
      dot.style.left = mx + 'px'
      dot.style.top = my + 'px'
      label.style.left = mx + 'px'
      label.style.top = my + 'px'

      if (particles.length < MAX_PARTICLES) {
        for (let i = 0; i < 2; i++) {
          particles.push({
            x: e.clientX,
            y: e.clientY,
            vx: (Math.random() - 0.5) * 1.5,
            vy: (Math.random() - 0.5) * 1.5,
            life: 1,
            size: Math.random() * 3 + 1,
          })
        }
      }
    }

    document.addEventListener('mousemove', onMouseMove)

    // Single unified RAF loop — ring lerp + particles
    const tick = () => {
      // Ring lerp
      rx += (mx - rx) * 0.11
      ry += (my - ry) * 0.11
      ring.style.left = rx + 'px'
      ring.style.top = ry + 'px'

      // Particles
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      particles = particles.filter((p) => p.life > 0.01)
      for (const p of particles) {
        p.x += p.vx
        p.y += p.vy
        p.life *= 0.88
        p.size *= 0.95
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
        ctx.fillStyle = `rgba(200,75,47,${p.life * 0.6})`
        ctx.fill()
      }

      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)

    // Hover effects
    const landing = document.querySelector('.landing-page')
    if (landing) {
      const addHover = (el) => {
        el.addEventListener('mouseenter', () => document.body.classList.add('lcl'))
        el.addEventListener('mouseleave', () => document.body.classList.remove('lcl'))
      }
      const addView = (el) => {
        el.addEventListener('mouseenter', () => {
          document.body.classList.add('lcv')
          label.textContent = 'View'
        })
        el.addEventListener('mouseleave', () => document.body.classList.remove('lcv'))
      }
      landing.querySelectorAll('a,button').forEach(addHover)
      landing.querySelectorAll('.lcvt').forEach(addView)
    }

    return () => {
      cancelAnimationFrame(rafId)
      document.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('resize', resize)
    }
  }, [])

  return (
    <>
      <canvas ref={canvasRef} id="lcanvas" />
      <div ref={dotRef} id="lcd" />
      <div ref={ringRef} id="lcr" />
      <div ref={labelRef} id="lct">
        View
      </div>
    </>
  )
}

// Reads and changes the app theme through ThemeProvider, which persists it
// under the same key the no-flash script in app/layout.jsx reads.
export function ThemeToggle({ className }) {
  const { resolvedTheme: theme, toggleTheme, mounted } = useTheme()

  // Prevent hydration mismatch
  if (!mounted) {
    return (
      <button
        className={cn(
          'flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)]',
          'text-[var(--ink-muted)]',
          className
        )}
        disabled
      >
        <div className="h-4 w-4" />
      </button>
    )
  }

  return (
    <motion.button
      onClick={toggleTheme}
      className={cn(
        'flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)]',
        'text-[var(--ink-muted)]',
        'transition-colors duration-200',
        'hover:bg-[color-mix(in_srgb,var(--ink)_7%,transparent)] hover:text-[var(--ink)]',
        'focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:outline-none',
        className
      )}
      whileTap={{ scale: 0.95 }}
      aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
    >
      <motion.div
        initial={false}
        animate={{ rotate: theme === 'dark' ? 180 : 0 }}
        transition={{ duration: 0.3, ease: 'easeInOut' }}
      >
        {theme === 'light' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </motion.div>
    </motion.button>
  )
}

// Illustrative loot drops for the landing hero and login collage — polaroid
// cards drawn with CSS (no photos). They're examples, not live data.

export const LOOT_DROPS = [
  {
    cls: 'l-hc1',
    cf: 'l-cf1',
    emoji: '☕',
    cap: 'Free cold brew',
    chip: 'ends in 42m',
    dist: '350 m',
    sp: '0.06',
    tape: { col: 'rgba(212,168,67,.7)', type: 'solid', rot: '-8deg', left: '20%' },
  },
  {
    cls: 'l-hc2',
    cf: 'l-cf2',
    emoji: '🍕',
    cap: '2-for-1 slices',
    chip: 'ends in 2h',
    dist: '1.2 km',
    sp: '-0.04',
    tape: { col: 'rgba(200,75,47,.65)', type: 'stripe', rot: '6deg', left: '25%' },
  },
  {
    cls: 'l-hc3',
    cf: 'l-cf3',
    emoji: '🎧',
    cap: 'Vinyl drop',
    chip: '12 left',
    dist: '800 m',
    sp: '0.05',
    tape: null,
  },
  {
    cls: 'l-hc4',
    cf: 'l-cf4',
    emoji: '🧘',
    cap: 'Free trial class',
    chip: 'today only',
    dist: '2.1 km',
    sp: '-0.07',
    tape: { col: 'rgba(120,160,200,.6)', type: 'dots', rot: '-4deg', left: '20%' },
  },
  {
    cls: 'l-hc5',
    cf: 'l-cf5',
    emoji: '👟',
    cap: 'Sneaker restock',
    chip: 'ends in 9m',
    dist: '600 m',
    sp: '0.09',
    tape: null,
  },
]

/** One polaroid-style loot card. `data-sp` drives the mouse parallax in the collages. */
export function LootDropCard({ drop }) {
  return (
    <div className={`l-hc ${drop.cls} l-pol`} data-sp={drop.sp}>
      <div className={`l-cf l-drop ${drop.cf}`} style={{ height: 'calc(100% - 34px)' }}>
        <span className="l-drop-chip">{drop.chip}</span>
        <span className="l-drop-emoji" aria-hidden>
          {drop.emoji}
        </span>
        <span className="l-drop-dist">{drop.dist}</span>
      </div>
      <span className="l-pol-cap">{drop.cap}</span>
      {drop.tape && (
        <div
          className={`l-tape l-tape-${drop.tape.type}`}
          style={{
            ['--tape-col']: drop.tape.col,
            position: 'absolute',
            width: '70px',
            top: '-7px',
            left: drop.tape.left,
            transform: `rotate(${drop.tape.rot})`,
            zIndex: 10,
          }}
        >
          <div className="l-tape-inner" />
        </div>
      )}
    </div>
  )
}
