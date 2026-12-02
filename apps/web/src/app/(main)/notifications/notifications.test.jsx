import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiError } from '@loot/shared'

vi.mock('@loot/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  listLootAlerts: vi.fn(),
  markAlertRead: vi.fn(),
  markAllAlertsRead: vi.fn(),
  setNearbyAlerts: vi.fn(),
  turnOffNearbyAlerts: vi.fn(),
}))

import {
  listLootAlerts,
  markAlertRead,
  markAllAlertsRead,
  setNearbyAlerts,
  turnOffNearbyAlerts,
} from '@loot/shared/api'
import { useGeoStore } from '@/hooks/use-geo'
import { useAuthStore } from '@/stores/auth'
import NotificationsPage from './page'

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } })
  return render(
    <QueryClientProvider client={client}>
      <NotificationsPage />
    </QueryClientProvider>
  )
}

const INDIRANAGAR = { label: 'Indiranagar, Bengaluru', latitude: 12.9719, longitude: 77.6412 }

beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({ profile: { userId: 'u1', accountType: 'personal', nearbyAlerts: null } })
  useGeoStore.setState({ hydrated: true, area: INDIRANAGAR, gps: null, status: 'idle' })
  listLootAlerts.mockResolvedValue({ items: [], cursor: null, unreadCount: 0 })
})

describe('NotificationsPage', () => {
  it('shows an empty state', async () => {
    listLootAlerts.mockResolvedValue({ items: [], cursor: null, unreadCount: 0 })
    renderPage()
    expect(await screen.findByText('All quiet')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark all read' })).not.toBeInTheDocument()
  })

  it('offers a retry on other errors', async () => {
    listLootAlerts.mockRejectedValue(new ApiError(500, 'internal', 'Boom'))
    renderPage()
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('lists alerts and marks one read when opened', async () => {
    listLootAlerts.mockResolvedValue({
      items: [
        {
          alertId: 'a1',
          title: 'Cold brew ending soon',
          body: '20 min left',
          lootId: 'l1',
          readAt: null,
        },
      ],
      cursor: null,
      unreadCount: 1,
    })
    markAlertRead.mockResolvedValue({})
    renderPage()
    await userEvent.click(await screen.findByText('Cold brew ending soon'))
    expect(markAlertRead).toHaveBeenCalledWith('a1')
  })

  it("turns on new-loot-near-you alerts for the feed's area at the chosen distance", async () => {
    const on = { latitude: 12.972, longitude: 77.641, radiusKm: 5 }
    setNearbyAlerts.mockResolvedValue({
      user: { userId: 'u1', accountType: 'personal', nearbyAlerts: on },
    })
    renderPage()
    expect(screen.getByText(/within 2 km of Indiranagar, Bengaluru/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: '5 km' }))
    await userEvent.click(screen.getByRole('button', { name: 'Turn on' }))
    expect(setNearbyAlerts).toHaveBeenCalledWith({
      latitude: 12.9719,
      longitude: 77.6412,
      radiusKm: 5,
    })
    expect(await screen.findByText(/On: a ping .* within 5 km/)).toBeInTheDocument()
    // The area is where the feed is: nothing to move.
    expect(screen.queryByRole('button', { name: /Move to/ })).not.toBeInTheDocument()
  })

  it('moves the area to the feed location when asked, and turns off', async () => {
    const away = { latitude: 12.9352, longitude: 77.6245, radiusKm: 1 }
    useAuthStore.setState({
      profile: { userId: 'u1', accountType: 'personal', nearbyAlerts: away },
    })
    setNearbyAlerts.mockResolvedValue({
      user: { userId: 'u1', accountType: 'personal', nearbyAlerts: { ...away, latitude: 12.972 } },
    })
    turnOffNearbyAlerts.mockResolvedValue({
      user: { userId: 'u1', accountType: 'personal', nearbyAlerts: null },
    })
    renderPage()

    await userEvent.click(screen.getByRole('button', { name: 'Move to Indiranagar, Bengaluru' }))
    expect(setNearbyAlerts).toHaveBeenCalledWith({
      latitude: 12.9719,
      longitude: 77.6412,
      radiusKm: 1,
    })
    await userEvent.click(screen.getByRole('button', { name: 'Turn off' }))
    await waitFor(() => expect(turnOffNearbyAlerts).toHaveBeenCalled())
    expect(await screen.findByRole('button', { name: 'Turn on' })).toBeInTheDocument()
  })

  it('shows no alert settings to business accounts', async () => {
    useAuthStore.setState({ profile: { userId: 'u1', accountType: 'professional' } })
    renderPage()
    expect(await screen.findByText('All quiet')).toBeInTheDocument()
    expect(screen.queryByText('New loot near you')).not.toBeInTheDocument()
  })

  it('marks everything read', async () => {
    listLootAlerts.mockResolvedValue({
      items: [{ alertId: 'a1', title: 'Drop', body: 'New loot', lootId: 'l1', readAt: null }],
      cursor: null,
      unreadCount: 1,
    })
    markAllAlertsRead.mockResolvedValue({ updated: 1 })
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Mark all read' }))
    await waitFor(() => expect(markAllAlertsRead).toHaveBeenCalled())
  })
})
