'use client'

import { Suspense, useEffect } from 'react'
import Link from 'next/link'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { useAuth } from '@/hooks/use-auth'
import { RealtimeProvider } from '@/hooks/use-realtime'
import { useScrollReveal } from '@/hooks/use-scroll-reveal'
import { syncWebPush } from '@/lib/web-push'
import { Sidebar, SidebarProvider, MobileHeader } from '@/components/layout/sidebar'
import { BottomNav } from '@/components/layout/bottom-nav'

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
