'use client'

import { Suspense, useEffect } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useAuth } from '@/hooks/use-auth'
import { RealtimeProvider } from '@/hooks/use-realtime'
import { syncWebPush } from '@/lib/web-push'
import { MobileHeader, Sidebar, SidebarProvider } from '@/components/layout/sidebar'
import {
  Bookmark,
  Compass,
  LayoutDashboard,
  Map,
  Plus,
  Ticket,
  TicketCheck,
  User,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth'

// The signed-in pages are dark only (their text is light whatever the site theme), so the shell
// takes the dark palette even when the landing page and sign-in are in light mode.
const DARK = 'dark [color-scheme:dark]'

function LoadingScreen() {
  return (
    <div className={DARK}>
      <div className="app-page flex min-h-screen items-center justify-center bg-[var(--bg,_#0c0c0e)]">
        <div className="flex flex-col items-center">
          <div className="relative flex h-[80px] w-[80px] animate-pulse items-center justify-center">
            <span className="bg-gradient-to-br from-[var(--accent,_#ff4d6d)] to-[var(--accent-2,_#c4ff3b)] bg-clip-text text-3xl font-black tracking-tight text-transparent">
              Loot
            </span>
          </div>
          <p className="mt-4 text-sm text-white/55">Loading…</p>
        </div>
      </div>
    </div>
  )
}

// Pages anyone can open from a shared link. Signed out (and while the session is being read),
// they get a small public header instead of the app's navigation; the page itself stays in the same
// place in the tree, so it isn't redrawn when the navigation appears.
const PUBLIC_PAGES = /^\/loot\/[^/]+\/?$/

/** Brand + "Sign in" (back to this page), for signed-out visitors on a public page. */
function PublicHeader({ pathname, showSignIn }) {
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-white/10 bg-[var(--bg,_#0c0c0e)] px-4">
      <Link
        href="/"
        className="bg-gradient-to-br from-[var(--accent,_#ff4d6d)] to-[var(--accent-2,_#c4ff3b)] bg-clip-text text-xl font-black tracking-tight text-transparent"
      >
        Loot
      </Link>
      {showSignIn && (
        <Link
          href={`/login?redirect=${encodeURIComponent(pathname)}`}
          className="rounded-full bg-[var(--accent,_#ff4d6d)] px-4 py-1.5 text-sm font-semibold text-black hover:brightness-110"
        >
          Sign in
        </Link>
      )}
    </header>
  )
}

function AuthGuard({ children }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { profile, isAuthenticated, isInitialized, needsOnboarding } = useAuth()
  const isPublic = PUBLIC_PAGES.test(pathname)

  // Activate scroll-reveal for all .sr elements in child pages.
  // MutationObserver inside the hook re-scans on navigation.
  useScrollReveal()

  // A browser that already allows notifications gets this account's pushes.
  const userId = profile?.userId
  useEffect(() => {
    if (userId) syncWebPush().catch(() => {})
  }, [userId])

  useEffect(() => {
    if (isInitialized && !isAuthenticated && !isPublic) {
      const redirectUrl = encodeURIComponent(
        `${pathname}${searchParams.toString() ? `?${searchParams.toString()}` : ''}`
      )
      router.push(`/login?redirect=${redirectUrl}`)
    }
    if (isInitialized && isAuthenticated && needsOnboarding) {
      const redirectUrl = encodeURIComponent(
        `${pathname}${searchParams.toString() ? `?${searchParams.toString()}` : ''}`
      )
      router.push(`/onboarding?redirect=${redirectUrl}`)
    }
  }, [isInitialized, isAuthenticated, isPublic, needsOnboarding, router, pathname, searchParams])

  if (!isPublic && (!isInitialized || !isAuthenticated)) {
    return <LoadingScreen />
  }
  const nav = isAuthenticated

  return (
    <RealtimeProvider enabled={isInitialized} userId={profile?.userId}>
      <SidebarProvider>
        <div className={DARK}>
          <div className="app-page flex min-h-[100dvh] items-start">
            {/* Desktop Sidebar — sticky, scrolls with page */}
            {nav && <Sidebar />}

            {/* Main Content Area */}
            <div className="flex min-w-0 flex-1 flex-col">
              {/* Mobile Header */}
              {nav ? (
                <MobileHeader />
              ) : (
                <PublicHeader pathname={pathname} showSignIn={isInitialized} />
              )}

              {/* Page Content — scrolls with the document */}
              <main id="main-content" className="flex-1" role="main">
                <div className="mx-auto w-full max-w-7xl p-4 pb-28 lg:p-6 lg:pb-10">{children}</div>
              </main>
            </div>

            {/* Bottom Navigation (mobile/tablet only) */}
            {nav && <BottomNav />}
          </div>
        </div>
      </SidebarProvider>
    </RealtimeProvider>
  )
}

export default function MainLayout({ children }) {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <AuthGuard>{children}</AuthGuard>
    </Suspense>
  )
}

/**
 * useScrollReveal
 *
 * Observes every element with the `.sr` class inside the given root
 * (defaults to the entire document) and adds the `in` class when the
 * element enters the viewport, triggering the CSS reveal animation.
 *
 * Respects `prefers-reduced-motion` — if the user has opted out of
 * motion, all `.sr` elements are made visible immediately with no
 * animation.
 *
 * Call once at layout level so every child page benefits automatically.
 */
function useScrollReveal(threshold = 0.12) {
  useEffect(() => {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    // If user prefers reduced motion, reveal everything immediately
    if (prefersReducedMotion) {
      document.querySelectorAll('.sr').forEach((el) => {
        el.classList.add('in')
        el.style.opacity = '1'
        el.style.transform = 'none'
      })
      return
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in')
            observer.unobserve(entry.target)
          }
        })
      },
      { threshold }
    )

    // Observe all current .sr elements
    const observe = () => {
      document.querySelectorAll('.sr:not(.in)').forEach((el) => {
        observer.observe(el)
      })
    }

    observe()

    // MutationObserver picks up elements added after initial mount
    // (e.g. when navigating between app pages without full reload)
    const mutation = new MutationObserver(observe)
    mutation.observe(document.body, { childList: true, subtree: true })

    return () => {
      observer.disconnect()
      mutation.disconnect()
    }
  }, [threshold])
}

const PERSONAL_NAV = [
  { href: '/feed', icon: Compass, label: 'Feed' },
  { href: '/nearby', icon: Map, label: 'Nearby' },
  { href: '/saved', icon: Bookmark, label: 'Saved' },
  { href: '/claims', icon: Ticket, label: 'Claims' },
  { href: '/profile', icon: User, label: 'Profile' },
]

// Same tabs as the app's business account; Analytics and Branches join as they're built.
const PRO_NAV = [
  { href: '/feed', icon: Compass, label: 'Feed' },
  { href: '/pro/dashboard', icon: LayoutDashboard, label: 'My loot' },
  { href: '/pro/create', icon: Plus, label: 'Create' },
  { href: '/pro/redeem', icon: TicketCheck, label: 'Redeem' },
  { href: '/profile', icon: User, label: 'Profile' },
]

const VISIBLE_PREFIXES = ['/feed', '/nearby', '/saved', '/claims', '/profile', '/pro']

function BottomNav() {
  const pathname = usePathname()
  const profile = useAuthStore((s) => s.profile)
  const isPro = profile?.accountType === 'professional'

  const items = isPro ? PRO_NAV : PERSONAL_NAV
  const isVisible = VISIBLE_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + '/'))
  if (!isVisible) return null

  return (
    <nav
      className="fixed right-3 bottom-3 left-3 z-50 flex h-[58px] items-center justify-around rounded-full bg-[var(--surface,_#161618)]/90 px-2 backdrop-blur lg:hidden"
      style={{ boxShadow: '0 8px 30px -10px rgba(0,0,0,0.5)' }}
    >
      {items.map((item) => {
        const isActive = pathname === item.href || pathname.startsWith(item.href + '/')
        const Icon = item.icon
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              'flex h-[44px] w-[44px] flex-col items-center justify-center gap-0.5 rounded-full transition-colors',
              isActive ? 'text-[var(--accent,_#ff4d6d)]' : 'text-white/60 hover:text-white'
            )}
            aria-label={item.label}
          >
            <Icon className="h-[22px] w-[22px]" aria-hidden />
            <span className="text-[9px] tracking-wide">{item.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
