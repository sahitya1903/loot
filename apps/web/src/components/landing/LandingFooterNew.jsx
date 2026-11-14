'use client'

import Link from 'next/link'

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

export function LandingFooterNew() {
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
