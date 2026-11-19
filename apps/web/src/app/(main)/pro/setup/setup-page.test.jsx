import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const replace = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }))
vi.mock('@loot/shared/api', () => ({ onboardBusiness: vi.fn() }))
vi.mock('@/lib/auth', () => ({ refreshProfile: vi.fn() }))

import { onboardBusiness } from '@loot/shared/api'
import { refreshProfile } from '@/lib/auth'
import { useAuthStore } from '@/stores/auth'
import { useGeoStore } from '@/hooks/use-geo'
import BusinessSetupPage from './page'

beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({ profile: { userId: 'u1', accountType: 'personal', businessId: null } })
  useGeoStore.setState({ area: null, gps: null })
})

async function fillBusiness() {
  await userEvent.type(screen.getByLabelText('Business name'), 'Brew Lab')
  await userEvent.type(screen.getByLabelText('Username'), 'BrewLab')
  await userEvent.click(screen.getByRole('button', { name: 'Café' }))
  await userEvent.type(screen.getByLabelText('Branch name'), 'Indiranagar')
  await userEvent.type(screen.getByLabelText('Address'), '100 Feet Rd')
}

describe('BusinessSetupPage', () => {
  it('asks for a pin before sending anything', async () => {
    render(<BusinessSetupPage />)
    await fillBusiness()
    await userEvent.click(screen.getByRole('button', { name: 'Create business' }))
    expect(screen.getByText('Choose where your business is')).toBeInTheDocument()
    expect(onboardBusiness).not.toHaveBeenCalled()
  })

  it('creates the business at a picked area and opens the dashboard', async () => {
    const business = { businessId: 'b1', businessName: 'Brew Lab' }
    onboardBusiness.mockResolvedValue({ business })
    render(<BusinessSetupPage />)
    await fillBusiness()
    await userEvent.click(screen.getByRole('button', { name: 'Koramangala, Bengaluru' }))
    await userEvent.click(screen.getByRole('button', { name: 'Create business' }))

    expect(onboardBusiness).toHaveBeenCalledWith({
      businessName: 'Brew Lab',
      username: 'brewlab',
      category: 'cafe',
      branch: {
        name: 'Indiranagar',
        address: '100 Feet Rd',
        latitude: 12.9352,
        longitude: 77.6245,
      },
    })
    expect(useAuthStore.getState().business).toEqual(business)
    expect(refreshProfile).toHaveBeenCalled()
    expect(replace).toHaveBeenCalledWith('/pro/dashboard')
  })

  it('starts pinned where the feed looks', () => {
    useGeoStore.setState({ gps: { lat: 12.97, lng: 77.64 } })
    render(<BusinessSetupPage />)
    expect(screen.getByText('Pinned at 12.9700, 77.6400')).toBeInTheDocument()
  })
})
