import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { REALTIME_EVENTS } from '@loot/shared'

// socket.io-client stand-in: one socket per connection, and the test plays the server.
const sockets = []
vi.mock('socket.io-client', () => ({
  io: vi.fn(() => {
    const handlers = new Map()
    const socket = {
      connected: false,
      sent: [],
      on: (event, handler) => handlers.set(event, handler),
      emit: (event, payload) => socket.sent.push([event, payload]),
      disconnect: () => {
        socket.connected = false
      },
      serverConnect() {
        socket.connected = true
        handlers.get('connect')()
      },
      push: (event, payload) => handlers.get(event)(payload),
    }
    sockets.push(socket)
    return socket
  }),
}))
vi.mock('@loot/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getLootMediaUrls: vi.fn(async () => ({ urls: [] })),
  trackLootView: vi.fn(async () => {}),
  getMyClaimedLoot: vi.fn(),
  getLootCounters: vi.fn(),
}))

import { getMyClaimedLoot } from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import { RealtimeProvider } from './use-realtime'
import { FeedList, NewNearbyBanner } from '@/components/feed/FeedList'
import { LootStats } from '@/components/loot/LootCard'
import ClaimsPage from '@/app/(main)/claims/page'

const HERE = { lat: 12.9719, lng: 77.6412 }
const card = (overrides = {}) => ({
  id: 'l1',
  businessId: 'b1',
  businessName: 'Third Wave Coffee',
  businessUsername: 'thirdwave',
  businessVerified: false,
  businessLogo: null,
  title: 'Cold brew BOGO',
  offerText: '2 for 1',
  offerPrice: 249,
  originalPrice: null,
  currency: 'INR',
  remainingQuantity: 12,
  status: 'active',
  trendingScore: 0,
  primaryMediaType: 'image',
  expiryAt: new Date(Date.now() + 3_600_000).toISOString(),
  distanceKm: 0.4,
  latitude: HERE.lat,
  longitude: HERE.lng,
  ...overrides,
})

function renderLive(ui) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RealtimeProvider enabled userId="u1">
        {ui}
      </RealtimeProvider>
    </QueryClientProvider>
  )
  const socket = sockets.at(-1)
  act(() => socket.serverConnect())
  return { ...view, socket, queryClient }
}

beforeEach(() => {
  sockets.length = 0
  vi.clearAllMocks()
  useAuthStore.setState({ profile: { userId: 'u1' }, isInitialized: true })
})

describe('live updates on the website', () => {
  it('watches the cards on screen and shows pushed stock', () => {
    const { socket } = renderLive(<FeedList items={[card()]} source="nearby" />)
    expect(socket.sent).toContainEqual([REALTIME_EVENTS.watchLoot, { lootIds: ['l1'] }])
    expect(screen.getByText('12 left')).toBeInTheDocument()

    act(() =>
      socket.push(REALTIME_EVENTS.lootCounters, {
        lootId: 'l1',
        status: 'active',
        claimCount: 9,
        saveCount: 2,
        remainingQuantity: 3,
      })
    )
    expect(screen.getByText('Only 3 left')).toBeInTheDocument()

    act(() =>
      socket.push(REALTIME_EVENTS.lootCounters, {
        lootId: 'l1',
        status: 'expired',
        claimCount: 9,
        saveCount: 2,
        remainingQuantity: 3,
      })
    )
    expect(screen.getByRole('button', { name: 'Claim' })).toBeDisabled()
  })

  it('announces new loot within the radius and reloads the feed on tap', async () => {
    const { socket, queryClient } = renderLive(<NewNearbyBanner coords={HERE} radiusKm={5} />)
    expect(socket.sent).toContainEqual([
      REALTIME_EVENTS.watchArea,
      { latitude: HERE.lat, longitude: HERE.lng },
    ])
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    window.scrollTo = vi.fn()

    act(() => socket.push(REALTIME_EVENTS.lootPublished, card({ id: 'far', latitude: 13.3 })))
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    act(() => socket.push(REALTIME_EVENTS.lootPublished, card({ id: 'new1' })))
    act(() => socket.push(REALTIME_EVENTS.lootPublished, card({ id: 'new2' })))

    await userEvent.click(screen.getByRole('button', { name: '2 new loot nearby' }))
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['feed'] })
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('keeps the loot page claim count live', () => {
    const { socket } = renderLive(
      <LootStats loot={{ id: 'l1', viewCount: 1520, saveCount: 4, claimCount: 7 }} />
    )
    expect(screen.getByText('7')).toBeInTheDocument()
    act(() =>
      socket.push(REALTIME_EVENTS.lootCounters, {
        lootId: 'l1',
        status: 'active',
        claimCount: 8,
        saveCount: 4,
        remainingQuantity: null,
      })
    )
    expect(screen.getByText('8')).toBeInTheDocument()
    expect(screen.getByText('1.5k')).toBeInTheDocument()
  })

  it('flips a claim to Redeemed when the business redeems it', async () => {
    const claim = (status) => ({
      items: [
        {
          ...card(),
          redemption: { lootId: 'l1', code: 'LOOT-7Q3XAB', status },
        },
      ],
      cursor: null,
    })
    getMyClaimedLoot.mockResolvedValueOnce(claim('issued')).mockResolvedValue(claim('used'))
    const { socket } = renderLive(<ClaimsPage />)
    expect(await screen.findByText('Show at the counter')).toBeInTheDocument()

    act(() =>
      socket.push(REALTIME_EVENTS.redemptionUpdated, {
        redemption: { lootId: 'l1', code: 'LOOT-7Q3XAB', status: 'used' },
      })
    )
    expect(await screen.findByText('Redeemed')).toBeInTheDocument()
  })
})
