import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('@loot/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getBusinessLoot: vi.fn(),
  publishLoot: vi.fn(),
  archiveLoot: vi.fn(),
  getBilling: vi.fn(),
  spendBoostCredit: vi.fn(),
}))

import {
  archiveLoot,
  getBilling,
  getBusinessLoot,
  publishLoot,
  spendBoostCredit,
} from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import DashboardPage from './page'

const inAnHour = () => new Date(Date.now() + 3_600_000).toISOString()
const loot = (id, status, title) => ({
  id,
  status,
  title,
  branchName: 'Indiranagar',
  expiryAt: inAnHour(),
  claimCount: 3,
  saveCount: 7,
  remainingQuantity: null,
})

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <DashboardPage />
    </QueryClientProvider>
  )
}

const billing = (overrides = {}) => ({
  billing: {
    tier: 'free',
    proUntil: null,
    limits: { liveLoot: 3, branches: 1, analyticsDays: 7 },
    boostCredits: 0,
    liveLoot: 1,
    branches: 1,
    checkout: { enabled: true, keyId: 'rzp_test_key' },
    payments: [],
    ...overrides,
  },
})

beforeEach(() => {
  vi.clearAllMocks()
  getBilling.mockResolvedValue(billing())
  useAuthStore.setState({
    profile: { userId: 'u1', accountType: 'professional', businessId: 'b1' },
  })
  getBusinessLoot.mockImplementation(async ({ status }) => ({
    items:
      status === 'draft'
        ? [loot('l2', 'draft', 'Latte art class')]
        : status === 'all_active'
          ? [loot('l1', 'active', '2-for-1 cold brew')]
          : [],
    cursor: null,
  }))
})

describe('DashboardPage', () => {
  it('lists live loot and switches tabs by status', async () => {
    renderPage()
    expect(await screen.findByText('2-for-1 cold brew')).toBeInTheDocument()
    expect(screen.getByText(/3 claimed · 7 saved/)).toBeInTheDocument()
    expect(getBusinessLoot).toHaveBeenCalledWith(
      expect.objectContaining({ businessId: 'b1', status: 'all_active' })
    )

    await userEvent.click(screen.getByRole('tab', { name: 'Archived' }))
    expect(await screen.findByText('Nothing archived.')).toBeInTheDocument()
  })

  it('publishes a draft', async () => {
    publishLoot.mockResolvedValue({ loot: {} })
    renderPage()
    await userEvent.click(screen.getByRole('tab', { name: 'Drafts' }))
    const row = (await screen.findByText('Latte art class')).closest('li')
    await userEvent.click(within(row).getByRole('button', { name: 'Publish now' }))
    expect(publishLoot).toHaveBeenCalledWith({ lootId: 'l2' })
  })

  it('archives live loot only after confirming', async () => {
    archiveLoot.mockResolvedValue({ loot: {} })
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    renderPage()
    const archive = await screen.findByRole('button', { name: 'Archive' })

    await userEvent.click(archive)
    expect(archiveLoot).not.toHaveBeenCalled()
    await userEvent.click(archive)
    expect(archiveLoot).toHaveBeenCalledWith({ lootId: 'l1' })
    confirm.mockRestore()
  })

  it('sends an account without a business to setup', () => {
    useAuthStore.setState({ profile: { userId: 'u1', accountType: 'personal', businessId: null } })
    renderPage()
    expect(screen.getByRole('link', { name: 'Set up your business' })).toHaveAttribute(
      'href',
      '/pro/setup'
    )
    expect(getBusinessLoot).not.toHaveBeenCalled()
  })

  it('shows the plan and offers the boosts that fit before the loot ends', async () => {
    renderPage()
    expect(await screen.findByText(/Free plan: 1 of 3 live loot/)).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: 'Boost' }))
    // Ends in an hour: no pack fits, and a free business has no credits.
    expect(screen.getByText('This loot ends too soon for a paid boost.')).toBeInTheDocument()
  })

  it('spends a Pro boost credit', async () => {
    getBilling.mockResolvedValue(
      billing({ tier: 'pro', proUntil: '2027-01-09T00:00:00Z', boostCredits: 2 })
    )
    spendBoostCredit.mockResolvedValue({
      loot: {},
      billing: billing({ tier: 'pro', proUntil: '2027-01-09T00:00:00Z', boostCredits: 1 }).billing,
    })
    renderPage()
    expect(await screen.findByText(/Pro until .* 2 boost credits left/)).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: 'Boost' }))
    await userEvent.click(screen.getByRole('button', { name: /Use a credit \(2 left\)/ }))
    expect(spendBoostCredit).toHaveBeenCalledWith({ lootId: 'l1' })
  })
})
