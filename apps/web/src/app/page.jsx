'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/hooks/use-auth'
import Link from 'next/link'
import {
  LOOT_DROPS,
  LandingCursor,
  LandingPreloader,
  LootDropCard,
  ThemeToggle,
} from '@/components/landing'

/* ── Section IDs for nav dots ── */
const SECTIONS = ['hero', 'pillars', 'howitworks', 'cta']
const SECTION_LABELS = {
  hero: 'Home',
  pillars: 'Features',
  howitworks: 'How it works',
  cta: 'Get Started',
}

export default function LandingPage() {
  const router = useRouter()
  const { isAuthenticated, isInitialized } = useAuth()
  const pbRef = useRef(null)
  const secNavRef = useRef(null)

  // Redirect authenticated users
  useEffect(() => {
    if (isInitialized && isAuthenticated) {
      router.push('/feed')
    }
  }, [isInitialized, isAuthenticated, router])

  // Single scroll handler: progress bar + nav state + section dots
  useEffect(() => {
    const pb = pbRef.current
    const lnav = document.getElementById('lnav')
    const secNav = secNavRef.current

    // Pre-cache section elements
    const sectionEls = SECTIONS.map((id) => document.getElementById(id))
    const dotEls = SECTIONS.map((id) => secNav?.querySelector(`[data-sec="${id}"]`) ?? null)

    const onScroll = () => {
      const sy = window.scrollY
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight

      // Progress bar
      if (pb) pb.style.width = ((sy / maxScroll) * 100).toFixed(1) + '%'

      // Nav scrolled state
      if (lnav) lnav.classList.toggle('scrolled', sy > 60)

      // Section dots — use offsetTop (no reflow when layout is stable)
      const mid = sy + window.innerHeight * 0.4
      SECTIONS.forEach((_, i) => {
        const el = sectionEls[i]
        const dot = dotEls[i]
        if (!el || !dot) return
        dot.classList.toggle('active', mid >= el.offsetTop && mid < el.offsetTop + el.offsetHeight)
      })
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    onScroll()

    // Click to scroll
    secNav?.querySelectorAll('.lsndot').forEach((dot) => {
      dot.addEventListener('click', () => {
        const id = dot.getAttribute('data-sec')
        if (id) document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    })

    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Scroll reveal IntersectionObserver
  useEffect(() => {
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('in')
            obs.unobserve(e.target)
          }
        })
      },
      { threshold: 0.1 }
    )

    document.querySelectorAll('.l-sr').forEach((el) => obs.observe(el))
    return () => obs.disconnect()
  }, [])

  const ctaHref = isAuthenticated ? '/feed' : '/login'

  return (
    <div
      className="landing-page min-h-screen overflow-x-hidden"
      style={{ background: 'var(--ivory)' }}
    >
      {/* Fixed overlays */}
      <LandingPreloader />
      <LandingCursor />
      <div id="lpb" ref={pbRef} />

      {/* Section nav dots */}
      <div id="lsecnav" ref={secNavRef}>
        {SECTIONS.map((id, i) => (
          <div
            key={id}
            className={['lsndot', i === 0 ? 'active' : ''].filter(Boolean).join(' ')}
            data-sec={id}
            data-label={SECTION_LABELS[id]}
          />
        ))}
      </div>

      {/* Navigation */}
      <LandingNav ctaHref={ctaHref} />

      {/* 1. Hero */}
      <LandingHero ctaHref={ctaHref} />

      {/* 2. Marquee */}
      <LandingMarquee />

      {/* 3. Feature Pillars */}
      <LandingFeaturePillars />

      {/* 4. How It Works */}
      <LandingHowItWorks />

      {/* 5. CTA */}
      <LandingCTA ctaHref={ctaHref} />

      {/* 6. Footer marquee strip */}
      <div className="l-footer-mq">
        <div className="l-mt rev" style={{ animationDuration: '25s' }}>
          {Array(12)
            .fill(null)
            .map((_, i) => (
              <div className="l-mi" key={i}>
                <span className="l-md" />
                {['Loot', 'Nearby', 'Right now', 'Gone soon'][i % 4]}
              </div>
            ))}
        </div>
      </div>

      {/* 7. Footer */}
      <LandingFooterNew />
    </div>
  )
}

function LandingNav({ ctaHref, bizHref = '/login', bizLabel = 'For Business' }) {
  const [scrolled, setScrolled] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const ctaRef = useRef(null)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 60)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Magnetic CTA effect
  useEffect(() => {
    const btn = ctaRef.current
    if (!btn) return
    const onMove = (e) => {
      const r = btn.getBoundingClientRect()
      const dx = e.clientX - (r.left + r.width / 2)
      const dy = e.clientY - (r.top + r.height / 2)
      btn.style.transform = `translate(${dx * 0.28}px, ${dy * 0.28}px)`
    }
    const onLeave = () => {
      btn.style.transition = 'transform .6s cubic-bezier(.16,1,.3,1)'
      btn.style.transform = 'translate(0,0)'
    }
    const onEnter = () => {
      btn.style.transition = 'transform .1s'
    }
    btn.addEventListener('mousemove', onMove)
    btn.addEventListener('mouseleave', onLeave)
    btn.addEventListener('mouseenter', onEnter)
    return () => {
      btn.removeEventListener('mousemove', onMove)
      btn.removeEventListener('mouseleave', onLeave)
      btn.removeEventListener('mouseenter', onEnter)
    }
  }, [])

  return (
    <nav id="lnav" className={['l-nav', scrolled ? 'scrolled' : ''].filter(Boolean).join(' ')}>
      <div className="l-nav-inner">
        {/* Logo */}
        <Link href="/" className="l-nav-logo">
          <span className="l-nav-logo-text">
            Loot<span className="l-nav-logo-dot">.</span>
          </span>
        </Link>

        {/* Right side */}
        <div className="l-nav-right">
          <Link href={bizHref} className="l-nav-biz">
            {bizLabel}
          </Link>
          <ThemeToggle />
          <Link ref={ctaRef} href={ctaHref} className="l-nav-cta">
            Get Started
          </Link>
          {/* Hamburger */}
          <button
            className="l-nav-ham"
            aria-label="Toggle menu"
            onClick={() => setMenuOpen((v) => !v)}
          >
            <span className={menuOpen ? 'open' : ''} />
            <span className={menuOpen ? 'open' : ''} />
            <span className={menuOpen ? 'open' : ''} />
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      {menuOpen && (
        <div className="l-nav-mob">
          <Link href={bizHref} className="l-nav-link" onClick={() => setMenuOpen(false)}>
            {bizLabel}
          </Link>
          <Link href={ctaHref} className="l-nav-cta" onClick={() => setMenuOpen(false)}>
            Get Started
          </Link>
        </div>
      )}
    </nav>
  )
}

function LandingHero({ ctaHref }) {
  const collageRef = useRef(null)

  useEffect(() => {
    const cards = collageRef.current
      ? Array.from(collageRef.current.querySelectorAll('[data-sp]'))
      : []
    if (!cards.length) return

    // Pre-read parallax strengths once
    const strengths = cards.map((c) => parseFloat(c.getAttribute('data-sp') ?? '0'))
    let rafPending = false

    const onMove = (e) => {
      if (rafPending) return
      rafPending = true
      requestAnimationFrame(() => {
        rafPending = false
        const dx = e.clientX - window.innerWidth / 2
        const dy = e.clientY - window.innerHeight / 2
        cards.forEach((c, i) => {
          c.style.translate = `${dx * strengths[i]}px ${dy * strengths[i]}px`
        })
      })
    }
    document.addEventListener('mousemove', onMove)
    return () => document.removeEventListener('mousemove', onMove)
  }, [])

  return (
    <section className="l-hero" id="hero">
      {/* background text */}
      <div className="l-hbgn">✦</div>

      {/* LEFT col */}
      <div className="l-hl">
        <h1 className="l-ht">
          <span className="l-htl">
            <span className="l-htli">Nearby.</span>
          </span>
          <span className="l-htl">
            <span className="l-htli">Right now.</span>
          </span>
          <span className="l-htl">
            <span className="l-htli">Gone soon.</span>
          </span>
        </h1>

        <p className="l-hd">
          Loot is the live feed of what&apos;s happening around you — flash deals, limited drops and
          pop-up offers from businesses nearby. Every loot has a clock on it, so claim it before
          it&apos;s gone.
        </p>

        <div className="l-ha">
          <Link href={ctaHref} className="l-bp">
            Explore Loot
          </Link>
          <Link href="/login" className="l-bs">
            For Business
          </Link>
        </div>
      </div>

      {/* RIGHT col — polaroid collage */}
      <div className="l-hr" ref={collageRef} id="lhcollage">
        {LOOT_DROPS.map((drop) => (
          <LootDropCard key={drop.cls} drop={drop} />
        ))}

        {/* wavy lines deco */}
        <svg className="l-dco l-dw" width="200" height="65" viewBox="0 0 200 65" fill="none">
          <path
            d="M0 16 Q25 2 50 16 Q75 30 100 16 Q125 2 150 16 Q175 30 200 16"
            stroke="var(--ink)"
            strokeWidth="1.3"
            fill="none"
          />
          <path
            d="M0 32 Q25 18 50 32 Q75 46 100 32 Q125 18 150 32 Q175 46 200 32"
            stroke="var(--ink)"
            strokeWidth="1.3"
            fill="none"
          />
          <path
            d="M0 48 Q25 34 50 48 Q75 62 100 48 Q125 34 150 48 Q175 62 200 48"
            stroke="var(--ink)"
            strokeWidth="1.3"
            fill="none"
          />
        </svg>

        {/* star spinner 1 */}
        <svg className="l-dco l-ds1" width="56" height="56" viewBox="0 0 56 56" fill="none">
          <g transform="translate(28,28)">
            {[0, 45, 90, 135, 22.5, 67.5, 112.5, 157.5].map((a, i) => (
              <line
                key={i}
                x1={Math.cos((a * Math.PI) / 180) * -25}
                y1={Math.sin((a * Math.PI) / 180) * -25}
                x2={Math.cos((a * Math.PI) / 180) * 25}
                y2={Math.sin((a * Math.PI) / 180) * 25}
                stroke="var(--ink)"
                strokeWidth="1"
              />
            ))}
          </g>
        </svg>

        {/* star spinner 2 */}
        <svg className="l-dco l-ds2" width="46" height="46" viewBox="0 0 46 46" fill="none">
          <g transform="translate(23,23)">
            {[0, 45, 90, 135, 22.5, 67.5, 112.5, 157.5].map((a, i) => (
              <line
                key={i}
                x1={Math.cos((a * Math.PI) / 180) * -21}
                y1={Math.sin((a * Math.PI) / 180) * -21}
                x2={Math.cos((a * Math.PI) / 180) * 21}
                y2={Math.sin((a * Math.PI) / 180) * 21}
                stroke="var(--ink)"
                strokeWidth="1"
              />
            ))}
          </g>
        </svg>

        {/* spiral */}
        <svg className="l-dco l-dsp" width="88" height="88" viewBox="0 0 88 88" fill="none">
          <path
            d="M44 8C65 8,80 23,80 44C80 65,65 80,44 80C23 80,8 65,8 44C8 28,20 15,36 12C52 9,65 20,68 36C71 52,60 65,44 68C28 71,18 60,18 44C18 32,28 24,40 24C52 24,60 34,57 46"
            stroke="var(--ink)"
            strokeWidth="1.3"
            fill="none"
            strokeLinecap="round"
          />
        </svg>

        {/* dashed circle */}
        <svg className="l-dco l-dci" width="60" height="60" viewBox="0 0 60 60" fill="none">
          <circle
            cx="30"
            cy="30"
            r="28"
            stroke="var(--amber)"
            strokeWidth="1.5"
            strokeDasharray="6 4"
          />
        </svg>
      </div>

      {/* stats row */}
      <div className="l-hstats">
        {[
          { val: '5', sup: 'km', label: 'Discovery radius' },
          { val: '4', sup: '', label: 'Live feeds' },
          { val: '1', sup: 'tap', label: 'To claim' },
          { val: 'Free', sup: '', label: 'For hunters' },
        ].map((s) => (
          <div key={s.label}>
            <div className="l-hsn">
              {s.val}
              <sup>{s.sup}</sup>
            </div>
            <div className="l-hsl">{s.label}</div>
          </div>
        ))}
      </div>
    </section>
  )
}

const ROW_1 = ['Flash deals', 'Drops', 'Restocks', 'Pop-ups', 'Happy hours', 'Free trials']
const ROW_2 = ['Food & drink', 'Nightlife', 'Retail', 'Wellness', 'Entertainment', 'Experiences']
const ITEMS_1 = [...ROW_1, ...ROW_1]
const ITEMS_2 = [...ROW_2, ...ROW_2]

function LandingMarquee() {
  const track1Ref = useRef(null)
  const track2Ref = useRef(null)

  useEffect(() => {
    const tracks = [track1Ref.current, track2Ref.current]
    tracks.forEach((t) => {
      if (!t) return
      t.parentElement?.addEventListener('mouseenter', () => {
        t.style.animationPlayState = 'paused'
      })
      t.parentElement?.addEventListener('mouseleave', () => {
        t.style.animationPlayState = 'running'
      })
    })
  }, [])

  return (
    <>
      {/* Band 1 — dark, Playfair italic */}
      <div className="l-mw">
        <div className="l-mt" ref={track1Ref}>
          {ITEMS_1.map((item, i) => (
            <div className="l-mi" key={i}>
              <span className="l-md" />
              {item}
            </div>
          ))}
        </div>
      </div>

      {/* Band 2 — rust tint, uppercase */}
      <div className="l-mw l-mw2">
        <div className="l-mt rev" ref={track2Ref}>
          {ITEMS_2.map((item, i) => (
            <div className="l-mi" key={i}>
              <span className="l-md" />
              {item}
            </div>
          ))}
        </div>
      </div>
    </>
  )
}

const PILLARS = [
  { num: '01', name: 'Nearby', tag: 'Walking distance · Live map' },
  { num: '02', name: 'Right now', tag: 'Countdowns · Ending soon' },
  { num: '03', name: 'Claim', tag: 'Codes · QR · In-store' },
  { num: '04', name: 'Follow', tag: 'Your favourite spots' },
]

function LandingFeaturePillars() {
  return (
    <section className="l-svs" id="pillars">
      <div className="l-svh l-sr l-sru">
        <h2 className="l-stitle">
          What
          <br />
          Loot does
        </h2>
        <a href="#howitworks" className="l-slink">
          How it works →
        </a>
      </div>

      <div className="l-svl l-sr l-sru l-sd2">
        {PILLARS.map((p) => (
          <div key={p.num} className="l-sr2">
            <span className="l-sn2">{p.num}</span>
            <span className="l-sname">{p.name}</span>
            <span className="l-stg">{p.tag}</span>
            <span className="l-sarr">↗</span>
          </div>
        ))}
      </div>
    </section>
  )
}

const IconPin = () => (
  <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
    <path
      d="M11 20s6.5-5.6 6.5-11a6.5 6.5 0 1 0-13 0c0 5.4 6.5 11 6.5 11Z"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    <circle cx="11" cy="9" r="2.5" stroke="currentColor" strokeWidth="1.5" />
  </svg>
)

const IconClock = () => (
  <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
    <circle cx="11" cy="12" r="8" stroke="currentColor" strokeWidth="1.5" />
    <path
      d="M11 8v4l2.5 2.5M8.5 2h5"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    />
  </svg>
)

const IconQR = () => (
  <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
    <rect x="2" y="2" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.5" />
    <rect x="13" y="2" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.5" />
    <rect x="2" y="13" width="7" height="7" rx="1" stroke="currentColor" strokeWidth="1.5" />
    <rect x="4" y="4" width="3" height="3" fill="currentColor" />
    <rect x="15" y="4" width="3" height="3" fill="currentColor" />
    <rect x="4" y="15" width="3" height="3" fill="currentColor" />
    <path d="M13 13h2v2h-2zM17 13h2v2h-2zM13 17h2v2h-2zM17 17h2v2h-2z" fill="currentColor" />
  </svg>
)

const IconStore = () => (
  <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
    <path
      d="M3 8.5 4.5 3h13L19 8.5"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
    <path
      d="M3 8.5c0 1.4 1.1 2.5 2.7 2.5S8.3 9.9 8.3 8.5c0 1.4 1.2 2.5 2.7 2.5s2.7-1.1 2.7-2.5c0 1.4 1.1 2.5 2.6 2.5S19 9.9 19 8.5"
      stroke="currentColor"
      strokeWidth="1.5"
    />
    <path
      d="M4.5 11v8h13v-8M9 19v-4.5h4V19"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  </svg>
)

const STEPS = [
  {
    Icon: IconPin,
    num: '01',
    title: 'Open the feed',
    desc: 'See what businesses around you are dropping right now — Nearby, Following, Trending and Fresh.',
  },
  {
    Icon: IconClock,
    num: '02',
    title: 'Watch the clock',
    desc: 'Every loot expires. Drops that are ending soon pulse, so you never miss the good ones.',
  },
  {
    Icon: IconQR,
    num: '03',
    title: 'Claim it',
    desc: 'One tap gets you a code or QR. Show it at the counter or use it online.',
  },
  {
    Icon: IconStore,
    num: '04',
    title: 'Run a business?',
    desc: 'Drop loot in a minute and reach the people nearby who are looking for something to do now.',
  },
]

function LandingHowItWorks() {
  return (
    <section className="l-ps" id="howitworks">
      <h2 className="l-stitle l-sr l-sru">
        How it
        <br />
        works
      </h2>

      <div className="l-pst">
        {STEPS.map((s, i) => (
          <div key={s.num} className={`l-pp l-sr l-sru l-sd${i + 1}`}>
            <div className="l-piw">
              <span className="l-pic">
                <s.Icon />
              </span>
              <span className="l-pno">{s.num}</span>
            </div>
            <div className="l-ptitle">{s.title}</div>
            <p className="l-pdesc">{s.desc}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

function LandingCTA({ ctaHref }) {
  const btnRef = useRef(null)

  useEffect(() => {
    const btn = btnRef.current
    if (!btn) return

    const onMove = (e) => {
      const r = btn.getBoundingClientRect()
      const dx = ((e.clientX - (r.left + r.width / 2)) / (r.width / 2)) * 20
      const dy = ((e.clientY - (r.top + r.height / 2)) / (r.height / 2)) * 20
      btn.style.transform = `translate(${dx}px,${dy}px)`
    }
    const onLeave = () => {
      btn.style.transition = 'transform .5s cubic-bezier(.16,1,.3,1)'
      btn.style.transform = 'translate(0,0)'
      setTimeout(() => {
        btn.style.transition = ''
      }, 500)
    }

    btn.addEventListener('mousemove', onMove)
    btn.addEventListener('mouseleave', onLeave)
    return () => {
      btn.removeEventListener('mousemove', onMove)
      btn.removeEventListener('mouseleave', onLeave)
    }
  }, [])

  return (
    <section className="l-ctas" id="cta">
      <div className="l-ctabc l-cb1" />
      <div className="l-ctabc l-cb2" />

      <div className="l-sr l-sru">
        <span className="l-ctaey">Something&apos;s dropping near you</span>
        <h2 className="l-ctatitle">
          Don&apos;t miss
          <br />
          what&apos;s
          <br />
          <span className="it">happening now.</span>
        </h2>
        <p className="l-ctasub">
          Loot is free for hunters. Businesses can start dropping loot in minutes.
        </p>
        <div className="l-mag">
          <Link href={ctaHref} className="l-bcta" ref={btnRef}>
            Start hunting →
          </Link>
        </div>
        <div className="l-ctanote">Free to join · Sign in with your phone · Loot near you</div>
      </div>
    </section>
  )
}

const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL

const LINKS = [
  {
    heading: 'Product',
    items: [
      { label: 'How it works', href: '#howitworks' },
      { label: 'Features', href: '#pillars' },
      { label: 'For business', href: '/login' },
    ],
  },
  {
    heading: 'Legal',
    items: [
      { label: 'Privacy', href: '/privacy' },
      { label: 'Terms', href: '/terms' },
      { label: 'Delete account', href: '/delete-account' },
    ],
  },
  ...(SUPPORT_EMAIL
    ? [{ heading: 'Contact', items: [{ label: SUPPORT_EMAIL, href: `mailto:${SUPPORT_EMAIL}` }] }]
    : []),
]

const SOCIALS = ['𝕏', 'in', '◎', '▶']

function LandingFooterNew() {
  return (
    <footer className="l-footer">
      <div className="l-ft">
        {/* Brand col */}
        <div>
          <Link href="/" className="l-flogo">
            Loot<span>.</span>
          </Link>
          <p className="l-ftag">
            The live feed of what&apos;s happening around you — deals, drops and pop-ups nearby.
          </p>
          <div className="l-fsocs">
            {SOCIALS.map((s) => (
              <div key={s} className="l-fsoc">
                {s}
              </div>
            ))}
          </div>
        </div>

        {/* Link cols */}
        {LINKS.map((col) => (
          <div key={col.heading} className="l-fc">
            <h5>{col.heading}</h5>
            <ul>
              {col.items.map((item) => (
                <li key={item.label}>
                  <a href={item.href}>{item.label}</a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {/* Big watermark */}
      <div className="l-fbig">Loot.</div>

      <div className="l-fb">
        <span>© 2026 Loot. All rights reserved.</span>
        <span>Crafted with love ✦</span>
        <span>Nearby. Right now.</span>
      </div>
    </footer>
  )
}
