import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('@loot/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getReportQueue: vi.fn(),
  resolveReports: vi.fn(),
}))

import { getReportQueue, resolveReports } from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import AdminReportsPage from './page'

const hiddenLoot = {
  targetType: 'loot',
  targetId: 'l1',
  title: 'iPhone for ₹99',
  imageUrl: null,
  businessName: 'Gadget Hub',
  description: '99% off · Pay at the counter.',
  hiddenAt: '2026-12-09T10:00:00Z',
  openReports: 3,
  reports: [
    { reason: 'scam', note: 'Fake deal', createdAt: '2026-12-09T09:58:00Z' },
    { reason: 'misleading', note: null, createdAt: '2026-12-09T09:30:00Z' },
  ],
  lastReportedAt: '2026-12-09T09:58:00Z',
}
const business = {
  targetType: 'business',
  targetId: 'b1',
  title: 'Brew Lab Cafe',
  imageUrl: null,
  businessName: null,
  description: null,
  hiddenAt: null,
  openReports: 1,
  reports: [{ reason: 'spam', note: null, createdAt: '2026-12-08T09:00:00Z' }],
  lastReportedAt: '2026-12-08T09:00:00Z',
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <AdminReportsPage />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({ profile: { userId: 'u1', isAdmin: true } })
  getReportQueue.mockResolvedValue({ items: [hiddenLoot, business] })
  resolveReports.mockResolvedValue({ ok: true })
})

describe('AdminReportsPage', () => {
  it('is only for admins', () => {
    useAuthStore.setState({ profile: { userId: 'u2', isAdmin: false } })
    renderPage()
    expect(screen.getByText('This page is for the Loot team.')).toBeInTheDocument()
    expect(getReportQueue).not.toHaveBeenCalled()
  })

  it('lists reported loot and businesses with their reports', async () => {
    renderPage()
    const loot = (await screen.findByRole('heading', { name: 'iPhone for ₹99' })).closest('li')
    expect(within(loot).getByText('3 open reports')).toBeInTheDocument()
    expect(within(loot).getByText('Scam or fraud')).toBeInTheDocument()
    expect(within(loot).getByText('“Fake deal”')).toBeInTheDocument()
    expect(within(loot).getByText('99% off · Pay at the counter.')).toBeInTheDocument()
    // Hidden loot has no public page to link to.
    expect(within(loot).queryByRole('link')).not.toBeInTheDocument()
    const biz = screen.getByRole('heading', { name: 'Brew Lab Cafe' }).closest('li')
    expect(within(biz).getByRole('link', { name: 'Brew Lab Cafe' })).toHaveAttribute(
      'href',
      '/business/b1'
    )
  })

  it('resolves an item and reloads the queue', async () => {
    renderPage()
    const loot = (await screen.findByRole('heading', { name: 'iPhone for ₹99' })).closest('li')
    getReportQueue.mockResolvedValue({ items: [business] })
    await userEvent.click(within(loot).getByRole('button', { name: 'Show it again' }))
    expect(resolveReports).toHaveBeenCalledWith({
      targetType: 'loot',
      targetId: 'l1',
      action: 'dismiss',
    })
    expect(await screen.findAllByRole('heading', { level: 2 })).toHaveLength(1)

    const biz = screen.getByRole('heading', { name: 'Brew Lab Cafe' }).closest('li')
    await userEvent.click(within(biz).getByRole('button', { name: 'Handled' }))
    expect(resolveReports).toHaveBeenLastCalledWith({
      targetType: 'business',
      targetId: 'b1',
      action: 'actioned',
    })
  })
})
