import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND')
  },
}))
vi.mock('@loot/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getLoot: vi.fn(),
  getSimilarLoot: vi.fn(async () => ({ items: [] })),
}))

import { getLoot, getSimilarLoot } from '@loot/shared/api'
import { useGeoStore } from '@/hooks/use-geo'
import { useAuthStore } from '@/stores/auth'
import LootPage, { generateMetadata } from './page'

const ID = '64b000000000000000000001'
const loot = (overrides = {}) => ({
  id: ID,
  businessId: 'b1',
  business: { businessId: 'b1', businessName: 'Third Wave Coffee', logo: null, verified: true },
  title: 'Cold brew BOGO',
  description: 'Two cold brews for the price of one.',
  offerText: '2 for 1',
  offerPrice: 249,
  originalPrice: 498,
  currency: 'INR',
  remainingQuantity: 12,
  terms: null,
  media: [],
  location: { name: 'Indiranagar', address: '100 Feet Rd' },
  status: 'active',
  expiryAt: new Date(Date.now() + 3 * 3_600_000).toISOString(),
  viewCount: 1520,
  saveCount: 88,
  claimCount: 41,
  ...overrides,
})

/** The API as the server sees it: no session, one loot or a 404. */
function serveLoot(body) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      body
        ? new Response(JSON.stringify({ loot: body }), { status: 200 })
        : new Response(JSON.stringify({ error: { code: 'loot_not_found' } }), { status: 404 })
    )
  )
}

async function renderPage() {
  const page = await LootPage({ params: Promise.resolve({ id: ID }) })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(<QueryClientProvider client={client}>{page}</QueryClientProvider>)
}

beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({ profile: null, isInitialized: true })
})
afterEach(() => vi.unstubAllGlobals())

describe('LootPage (a shared link)', () => {
  it('reads the loot without a session and fills in the link preview', async () => {
    serveLoot(loot())
    const metadata = await generateMetadata({ params: Promise.resolve({ id: ID }) })
    expect(fetch).toHaveBeenCalledWith(
      `http://localhost:4000/v1/loot/${ID}`,
      expect.objectContaining({ cache: 'no-store' })
    )
    expect(metadata.title).toBe('Cold brew BOGO · Third Wave Coffee')
    expect(metadata.openGraph.description).toBe(
      '2 for 1 · ₹249 · Indiranagar — Two cold brews for the price of one.'
    )
    expect(metadata.twitter.card).toBe('summary_large_image')
  })

  it('says an ended loot has ended', async () => {
    serveLoot(loot({ status: 'expired' }))
    const metadata = await generateMetadata({ params: Promise.resolve({ id: ID }) })
    expect(metadata.description).toBe('Ended. 2 for 1 · ₹249 · Indiranagar')
    await renderPage()
    expect(screen.getByText('This loot is expired.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sign in to find more loot' })).toBeInTheDocument()
  })

  it('shows the loot to a signed-out visitor, with a sign-in link back to it', async () => {
    serveLoot(loot())
    await renderPage()
    expect(screen.getByRole('heading', { name: 'Cold brew BOGO' })).toBeInTheDocument()
    expect(screen.getByText('Third Wave Coffee')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Sign in to claim' })).toHaveAttribute(
      'href',
      `/login?redirect=${encodeURIComponent(`/loot/${ID}`)}`
    )
    expect(getLoot).not.toHaveBeenCalled()
  })

  it('gives a signed-in visitor claim and save with their own state', async () => {
    serveLoot(loot())
    useAuthStore.setState({ profile: { userId: 'u1' } })
    getLoot.mockResolvedValue({ loot: loot({ viewer: { saved: true, claimed: true } }) })
    await renderPage()
    expect(await screen.findByRole('button', { name: 'Claimed' })).toBeDisabled()
    expect(screen.getByRole('button', { pressed: true })).toBeInTheDocument()
    expect(getLoot).toHaveBeenCalledWith({ lootId: ID })
  })

  it('shows not found for a missing loot or a draft', async () => {
    serveLoot(null)
    expect(await generateMetadata({ params: Promise.resolve({ id: ID }) })).toEqual({
      title: 'Loot not found',
    })
    await expect(renderPage()).rejects.toThrow('NEXT_NOT_FOUND')
  })

  it('shows more like this nearby, without asking for the location', async () => {
    serveLoot(loot())
    getSimilarLoot.mockResolvedValueOnce({
      items: [
        {
          id: '64b000000000000000000002',
          businessId: 'b2',
          businessName: 'Brew Lab Cafe',
          businessUsername: 'brewlab',
          businessVerified: false,
          businessLogo: null,
          branchName: 'Indiranagar',
          title: 'Iced latte, half price',
          offerText: '50% off',
          thumbnailUrl: null,
          primaryMediaUrl: null,
          primaryMediaType: 'image',
          category: 'food_drink',
          status: 'active',
          expiryAt: new Date(Date.now() + 3 * 3_600_000).toISOString(),
          createdAt: new Date().toISOString(),
          latitude: 12.97,
          longitude: 77.64,
          distanceKm: 0.4,
          claimCount: 4,
          saveCount: 2,
          trendingScore: 0,
          remainingQuantity: null,
          boost: null,
          hiddenAt: null,
        },
      ],
    })
    const geolocation = { getCurrentPosition: vi.fn(), watchPosition: vi.fn() }
    vi.stubGlobal('navigator', { ...navigator, geolocation })
    useGeoStore.setState({ hydrated: true, area: null, gps: null })
    await renderPage()

    expect(
      await screen.findByRole('heading', { name: 'More like this nearby' })
    ).toBeInTheDocument()
    expect(screen.getByText('Iced latte, half price')).toBeInTheDocument()
    expect(getSimilarLoot).toHaveBeenCalledWith({
      lootId: ID,
      latitude: undefined,
      longitude: undefined,
    })
    expect(geolocation.getCurrentPosition).not.toHaveBeenCalled()
  })
})
