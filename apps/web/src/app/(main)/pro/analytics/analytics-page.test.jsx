import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('@loot/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getBusinessAnalytics: vi.fn(),
  getBilling: vi.fn(),
}))

import { getBilling, getBusinessAnalytics } from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import AnalyticsPage from './page'

const day = (date, counts = {}) => ({
  date,
  views: 0,
  saves: 0,
  claims: 0,
  redemptions: 0,
  shares: 0,
  ...counts,
})

const analytics = (days = 7) => ({
  analytics: {
    days,
    timeZone: 'Asia/Kolkata',
    totals: { views: 1520, saves: 30, claims: 76, redemptions: 19, shares: 4 },
    daily: [
      ...Array.from({ length: days - 2 }, (_, i) =>
        day(`2026-11-${String(10 + i).padStart(2, '0')}`)
      ),
      day('2026-12-08', { views: 1000, claims: 50, redemptions: 12 }),
      day('2026-12-09', { views: 520, saves: 30, claims: 26, redemptions: 7, shares: 4 }),
    ],
    topLoot: [
      {
        lootId: 'l1',
        title: 'Cold brew BOGO',
        status: 'active',
        views: 1200,
        saves: 20,
        claims: 60,
        redemptions: 15,
        shares: 3,
      },
    ],
    lifetime: { views: 9000, saves: 300, claims: 410, redemptions: 120, shares: 40, liveLoot: 3 },
  },
})

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <AnalyticsPage />
    </QueryClientProvider>
  )
}

const plan = (tier) => ({
  billing: { tier, limits: { analyticsDays: tier === 'pro' ? 90 : 7 } },
})

beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({ profile: { userId: 'u1', businessId: 'b1' } })
  getBilling.mockResolvedValue(plan('pro'))
})

describe('AnalyticsPage', () => {
  it('sends free businesses to Pro plans for the longer ranges', async () => {
    getBilling.mockResolvedValue(plan('free'))
    getBusinessAnalytics.mockResolvedValue(analytics())
    renderPage()
    const locked = await screen.findByRole('link', { name: /Last 30 days/ })
    expect(locked).toHaveAttribute('href', '/pro/plans')
    expect(screen.getByRole('link', { name: /Last 90 days/ })).toHaveAttribute('href', '/pro/plans')
    expect(screen.getByRole('button', { name: 'Last 7 days' })).toBeInTheDocument()
  })

  it('shows totals with rates, claims per day and the top loot', async () => {
    getBusinessAnalytics.mockResolvedValue(analytics())
    renderPage()
    expect(await screen.findByText('1.5K')).toBeInTheDocument()
    expect(screen.getByText('5% of views')).toBeInTheDocument()
    expect(screen.getByText('25% of claims')).toBeInTheDocument()
    expect(getBusinessAnalytics).toHaveBeenCalledWith({
      days: 7,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })

    expect(screen.getByRole('heading', { name: 'Claims per day' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '8 Dec: 50 claims' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Views' }))
    expect(screen.getByRole('button', { name: '8 Dec: 1000 views' })).toBeInTheDocument()

    expect(screen.getByRole('link', { name: 'Cold brew BOGO' })).toHaveAttribute('href', '/loot/l1')
    expect(screen.getByText('5% of views · 15 redeemed')).toBeInTheDocument()
  })

  it('loads another period', async () => {
    getBusinessAnalytics.mockImplementation(async ({ days }) => analytics(days))
    renderPage()
    await screen.findByText('1.5K')
    await userEvent.click(screen.getByRole('button', { name: 'Last 30 days' }))
    expect(getBusinessAnalytics).toHaveBeenLastCalledWith(expect.objectContaining({ days: 30 }))
    expect(screen.getByRole('button', { name: 'Last 30 days' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
  })

  it('asks an account without a business to set one up', () => {
    useAuthStore.setState({ profile: { userId: 'u1', businessId: null } })
    renderPage()
    expect(screen.getByRole('link', { name: 'Set up your business' })).toHaveAttribute(
      'href',
      '/pro/setup'
    )
    expect(getBusinessAnalytics).not.toHaveBeenCalled()
  })
})
