import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('@loot/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  searchLoot: vi.fn(),
  getNearbyFeed: vi.fn(),
}))

import { getNearbyFeed, searchLoot } from '@loot/shared/api'
import { PRESET_AREAS } from '@loot/shared'
import { useGeoStore } from '@/hooks/use-geo'
import SearchPage from './page'

const area = PRESET_AREAS[0]

const item = {
  id: 'l1',
  businessId: 'b1',
  businessName: 'Brew Lab Cafe',
  businessUsername: 'brewlab',
  businessVerified: false,
  businessLogo: null,
  branchName: 'Indiranagar',
  title: 'Iced latte half price',
  offerText: '50% off',
  thumbnailUrl: null,
  primaryMediaUrl: null,
  primaryMediaType: 'image',
  category: 'food_drink',
  status: 'active',
  expiryAt: new Date(Date.now() + 3 * 3600_000).toISOString(),
  createdAt: new Date().toISOString(),
  latitude: 12.97,
  longitude: 77.64,
  distanceKm: 1.2,
  claimCount: 4,
  saveCount: 2,
  trendingScore: 0,
  remainingQuantity: null,
  boost: null,
  hiddenAt: null,
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <SearchPage />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  useGeoStore.setState({ hydrated: true, area, gps: null, status: 'idle' })
  searchLoot.mockResolvedValue({ items: [item], cursor: null })
  getNearbyFeed.mockResolvedValue({ items: [], cursor: null })
})

describe('SearchPage', () => {
  it('searches near the chosen area once typing pauses', async () => {
    renderPage()
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search loot near you' }), ' latte ')

    expect(await screen.findByText('Iced latte half price')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Results for “latte”' })).toBeInTheDocument()
    expect(searchLoot).toHaveBeenCalledTimes(1)
    expect(searchLoot).toHaveBeenCalledWith({
      q: 'latte',
      latitude: area.latitude,
      longitude: area.longitude,
      radiusKm: 20,
    })
    // Categories come back when the search is cleared.
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(await screen.findByRole('button', { name: 'Food & drink' })).toBeInTheDocument()
  })

  it('waits for two letters and says when nothing matches', async () => {
    searchLoot.mockResolvedValue({ items: [], cursor: null })
    renderPage()
    const box = screen.getByRole('searchbox', { name: 'Search loot near you' })
    await userEvent.type(box, 'x')
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)))
    expect(searchLoot).not.toHaveBeenCalled()

    await userEvent.type(box, 'yz')
    expect(await screen.findByText('No live loot matches')).toBeInTheDocument()
  })
})
