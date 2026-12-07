import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

// jsdom has no WebGL: a stand-in map that puts each marker's element in the container.
const maps = []
vi.mock('maplibre-gl', () => {
  class Map {
    constructor(options) {
      this.options = options
      this.handlers = {}
      maps.push(this)
    }
    addControl() {}
    on(name, handler) {
      this.handlers[name] = handler
    }
    fitBounds(bounds) {
      this.bounds = bounds
    }
    remove() {}
  }
  class Marker {
    constructor({ element }) {
      this.element = element
    }
    setLngLat(lngLat) {
      this.lngLat = lngLat
      return this
    }
    addTo(map) {
      map.options.container.appendChild(this.element)
      return this
    }
    remove() {
      this.element.remove()
    }
  }
  class LngLatBounds {
    points = []
    extend(point) {
      this.points.push(point)
    }
  }
  return { Map, Marker, LngLatBounds, NavigationControl: class {}, setWorkerUrl: () => {} }
})
vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}))
vi.mock('@loot/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getNearbyFeed: vi.fn(),
}))

import { getNearbyFeed } from '@loot/shared/api'
import { DEFAULT_MAP_STYLE_URL, PRESET_AREAS } from '@loot/shared'
import { useGeoStore } from '@/hooks/use-geo'
import MapPage from './page'

const area = PRESET_AREAS[0]
const item = (id, title, offerText) => ({
  id,
  businessId: 'b1',
  businessName: 'Brew Lab Cafe',
  businessUsername: 'brewlab',
  businessVerified: false,
  businessLogo: null,
  branchName: 'Indiranagar',
  title,
  offerText,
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
})

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MapPage />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  maps.length = 0
  useGeoStore.setState({ hydrated: true, area, gps: null, status: 'idle', radiusKm: 5 })
  getNearbyFeed.mockResolvedValue({
    items: [item('l1', 'Iced latte half price', '50% off'), item('l2', 'Croissant drop', '')],
    cursor: null,
  })
})

describe('MapPage', () => {
  it('pins the best nearby loot on free tiles, and a pin opens its card', async () => {
    renderPage()
    const pin = await screen.findByRole('button', { name: 'Iced latte half price, Brew Lab Cafe' })
    expect(pin).toHaveTextContent('50% off')
    expect(screen.getByRole('button', { name: 'Croissant drop, Brew Lab Cafe' })).toHaveTextContent(
      'Croissant drop'
    )
    expect(getNearbyFeed).toHaveBeenCalledWith(
      expect.objectContaining({ latitude: area.latitude, longitude: area.longitude, limit: 30 })
    )
    expect(maps).toHaveLength(1)
    expect(maps[0].options).toMatchObject({
      style: DEFAULT_MAP_STYLE_URL,
      center: [area.longitude, area.latitude],
    })
    expect(maps[0].bounds.points).toHaveLength(3)
    expect(screen.getByText('The best 2 live loot within 5 km.')).toBeInTheDocument()

    await userEvent.click(pin)
    expect(await screen.findByRole('link', { name: /Iced latte half price/ })).toBeInTheDocument()
  })
})
