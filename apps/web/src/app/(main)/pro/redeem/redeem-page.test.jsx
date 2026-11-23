import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiError } from '@loot/shared'

vi.mock('@loot/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  redeemCode: vi.fn(),
}))

import { redeemCode } from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import RedeemPage from './page'

function renderPage() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <RedeemPage />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({
    profile: { userId: 'u1', accountType: 'professional', businessId: 'b1' },
  })
})

describe('RedeemPage', () => {
  it('enables Redeem only for a well-formed code', async () => {
    renderPage()
    const button = screen.getByRole('button', { name: 'Redeem' })
    await userEvent.type(screen.getByLabelText('Code'), '7q3x')
    expect(button).toBeDisabled()
    await userEvent.type(screen.getByLabelText('Code'), 'ab')
    expect(screen.getByLabelText('Code')).toHaveValue('7Q3XAB')
    expect(button).toBeEnabled()
  })

  it('redeems a code and shows what it was for', async () => {
    redeemCode.mockResolvedValue({
      redemption: { code: 'LOOT-7Q3XAB' },
      loot: { title: '2-for-1 cold brew', offerText: 'Buy 1 Get 1', claimCount: 12 },
    })
    renderPage()
    await userEvent.type(screen.getByLabelText('Code'), 'loot-7q3xab{Enter}')

    expect(redeemCode).toHaveBeenCalledWith({ code: 'LOOT-7Q3XAB' })
    expect(await screen.findByText('Redeemed')).toBeInTheDocument()
    expect(screen.getByText('2-for-1 cold brew')).toBeInTheDocument()
    expect(screen.getByText('Buy 1 Get 1 · 12 claimed so far')).toBeInTheDocument()
    expect(screen.getByLabelText('Code')).toHaveValue('')
  })

  it('says when an already-used code was redeemed', async () => {
    redeemCode.mockRejectedValue(
      new ApiError(409, 'redemption_already_used', 'This code has already been redeemed', {
        usedAt: '2026-12-08T10:30:00.000Z',
      })
    )
    renderPage()
    await userEvent.type(screen.getByLabelText('Code'), '7Q3XAB{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /This code has already been redeemed \(.+\)\./
    )
  })
})
