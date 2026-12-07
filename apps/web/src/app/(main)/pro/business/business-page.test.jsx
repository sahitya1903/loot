import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
vi.mock('@loot/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getMyBusiness: vi.fn(),
  updateBusiness: vi.fn(),
  requestVerification: vi.fn(),
}))

import { getMyBusiness, requestVerification, updateBusiness } from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import BusinessProfilePage from './page'

const business = {
  businessId: 'b1',
  businessName: 'Brew Lab',
  username: 'brewlab',
  category: 'cafe',
  about: '',
  logo: 'https://img.example/logo.png',
  banner: null,
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <BusinessProfilePage />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({
    profile: { userId: 'u1', accountType: 'professional', businessId: 'b1' },
  })
  getMyBusiness.mockResolvedValue({ business })
  updateBusiness.mockResolvedValue({ business: { ...business, about: 'Small-batch coffee' } })
})

describe('BusinessProfilePage', () => {
  it('saves only the changes and removes a cleared logo', async () => {
    renderPage()
    await userEvent.type(await screen.findByLabelText('About'), 'Small-batch coffee')
    await userEvent.clear(screen.getByLabelText('Or paste a logo link'))
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }))
    expect(updateBusiness).toHaveBeenCalledWith({ about: 'Small-batch coffee', logo: null })
    expect(useAuthStore.getState().business.about).toBe('Small-batch coffee')
    expect(push).toHaveBeenCalledWith('/business/b1')
  })

  it('flags a banner that is not a link', async () => {
    renderPage()
    await userEvent.type(await screen.findByLabelText('Or paste a banner link'), 'my banner')
    await userEvent.click(screen.getByRole('button', { name: 'Save profile' }))
    expect(screen.getByText('Check the highlighted fields.')).toBeInTheDocument()
    expect(updateBusiness).not.toHaveBeenCalled()
  })

  it('asks for verification with a checked registration number', async () => {
    const pending = {
      ...business,
      verification: {
        status: 'pending',
        registrationType: 'fssai',
        registrationNumber: '12345678901234',
      },
    }
    requestVerification.mockResolvedValue({ business: pending })
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'FSSAI licence' }))
    await userEvent.type(screen.getByLabelText('FSSAI licence number'), '1234')
    await userEvent.click(screen.getByRole('button', { name: 'Ask for verification' }))
    expect(screen.getByText('An FSSAI licence number has 14 digits')).toBeInTheDocument()
    expect(requestVerification).not.toHaveBeenCalled()

    await userEvent.type(screen.getByLabelText('FSSAI licence number'), '5678901234')
    await userEvent.click(screen.getByRole('button', { name: 'Ask for verification' }))
    expect(requestVerification).toHaveBeenCalledWith({
      registrationType: 'fssai',
      registrationNumber: '12345678901234',
      note: '',
    })
    expect(await screen.findByText(/Waiting for review/)).toBeInTheDocument()
  })

  it('shows why a request was rejected', async () => {
    getMyBusiness.mockResolvedValue({
      business: {
        ...business,
        verification: {
          status: 'rejected',
          registrationType: 'gstin',
          registrationNumber: '29ABCDE1234F1Z5',
          rejectReason: 'The GST name is different.',
        },
      },
    })
    renderPage()
    expect(await screen.findByText('The GST name is different.')).toBeInTheDocument()
    expect(screen.getByLabelText('GSTIN number')).toHaveValue('29ABCDE1234F1Z5')
  })
})
