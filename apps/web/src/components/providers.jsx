'use client'

import '@/lib/api' // configures the @loot/shared API client before any request
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState, useEffect } from 'react'
import { ThemeProvider } from '@/hooks/use-theme'
import { restoreSession } from '@/lib/auth'
import { useAuthStore } from '@/stores/auth'
import { ReactLenis } from 'lenis/react'

export function Providers({ children }) {
  // Restore the signed-in user once; the auth store persists across navigation.
  useEffect(() => {
    restoreSession()
  }, [])

  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 5 * 60 * 1000,
            retry: 1,
          },
        },
      })
  )

  // After a sign-out or an account switch (here or in another tab), nothing cached for the
  // previous account may show: drop it and refetch what's on screen.
  useEffect(
    () =>
      useAuthStore.subscribe((state, prev) => {
        if (prev.profile && state.profile?.userId !== prev.profile.userId) {
          queryClient.resetQueries()
        }
      }),
    [queryClient]
  )

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <SmoothScrollProvider>{children}</SmoothScrollProvider>
      </ThemeProvider>
    </QueryClientProvider>
  )
}

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function SmoothScrollProvider({ children }) {
  const shouldDisable = typeof window !== 'undefined' && prefersReducedMotion()

  if (shouldDisable) {
    return <>{children}</>
  }

  return (
    <ReactLenis
      root
      options={{
        lerp: 0.1,
        duration: 1.2,
        smoothWheel: true,
        touchMultiplier: 1.5,
      }}
    >
      {children}
    </ReactLenis>
  )
}
