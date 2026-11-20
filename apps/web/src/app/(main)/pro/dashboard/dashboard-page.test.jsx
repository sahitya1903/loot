import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('@loot/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getBusinessLoot: vi.fn(),
  publishLoot: vi.fn(),
  archiveLoot: vi.fn(),
}))

import { archiveLoot, getBusinessLoot, publishLoot } from '@loot/shared/api'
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

beforeEach(() => {
  vi.clearAllMocks()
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
})
