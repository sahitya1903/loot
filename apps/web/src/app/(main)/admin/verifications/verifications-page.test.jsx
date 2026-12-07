import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('@loot/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getVerificationQueue: vi.fn(),
  reviewVerification: vi.fn(),
}))

import { getVerificationQueue, reviewVerification } from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import AdminVerificationsPage from './page'

const request = {
  businessId: 'b1',
  businessName: 'Brew Lab Cafe',
  username: 'brewlab',
  category: 'cafe',
  logo: null,
  addresses: ['12 CMH Road, Indiranagar'],
  registrationType: 'gstin',
  registrationNumber: '29ABCDE1234F1Z5',
  note: 'Registered as Brew Lab Foods',
  requestedAt: '2026-12-08T09:00:00Z',
  createdAt: '2026-11-01T09:00:00Z',
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <AdminVerificationsPage />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({ profile: { userId: 'u1', isAdmin: true } })
  getVerificationQueue.mockResolvedValue({ items: [request] })
  reviewVerification.mockResolvedValue({ ok: true })
})

describe('AdminVerificationsPage', () => {
  it('shows the number with a lookup link, and verifies', async () => {
    renderPage()
    expect(await screen.findByText('Brew Lab Cafe')).toBeInTheDocument()
    expect(screen.getByText('“Registered as Brew Lab Foods”')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Look it up/ })).toHaveAttribute(
      'href',
      'https://services.gst.gov.in/services/searchtp'
    )
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }))
    expect(reviewVerification).toHaveBeenCalledWith({ businessId: 'b1', action: 'approve' })
  })

  it('rejects with a reason', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Reject…' }))
    const reject = screen.getByRole('button', { name: 'Reject' })
    expect(reject).toBeDisabled()
    await userEvent.type(screen.getByLabelText(/The business sees this/), 'Name does not match')
    await userEvent.click(reject)
    expect(reviewVerification).toHaveBeenCalledWith({
      businessId: 'b1',
      action: 'reject',
      reason: 'Name does not match',
    })
  })

  it('is only for admins', () => {
    useAuthStore.setState({ profile: { userId: 'u2' } })
    renderPage()
    expect(screen.getByText('This page is for the Loot team.')).toBeInTheDocument()
    expect(getVerificationQueue).not.toHaveBeenCalled()
  })
})
