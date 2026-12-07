import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'b1' }) }))
vi.mock('@loot/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getBusiness: vi.fn(),
  getBusinessLoot: vi.fn(),
  getBusinessReviews: vi.fn(),
  saveReview: vi.fn(),
}))

import { getBusiness, getBusinessLoot, getBusinessReviews, saveReview } from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import BusinessPage from './page'

const business = {
  businessId: 'b1',
  businessName: 'Brew Lab',
  username: 'brewlab',
  category: 'cafe',
  about: '',
  logo: null,
  banner: null,
  verified: true,
  followersCount: 12,
  branchLocations: [{ branchId: 'br1' }],
  rating: { average: 4.5, count: 2 },
}
const review = (overrides) => ({
  reviewId: 'r1',
  businessId: 'b1',
  rating: 5,
  text: 'Best cold brew in Indiranagar',
  author: { userId: 'u2', name: 'Asha', username: 'asha', profilePicture: '' },
  hiddenAt: null,
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
  ...overrides,
})

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <BusinessPage />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({ profile: { userId: 'u1', accountType: 'personal' } })
  getBusiness.mockResolvedValue({ business, isFollowing: false })
  getBusinessLoot.mockResolvedValue({ items: [], cursor: null })
  getBusinessReviews.mockResolvedValue({
    items: [
      review(),
      review({
        reviewId: 'r2',
        rating: 4,
        text: '',
        author: { userId: 'u3', name: '', username: null },
      }),
    ],
    cursor: null,
    mine: null,
    canReview: false,
  })
})

describe('business page reviews', () => {
  it('shows the rating and reviews, each reportable', async () => {
    renderPage()
    expect(await screen.findByText('Best cold brew in Indiranagar')).toBeInTheDocument()
    expect(screen.getByText(/4\.5 out of 5 from 2/)).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '5 out of 5 stars' })).toBeInTheDocument()
    expect(screen.getByText('A hunter')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Report this review' })).toHaveLength(2)
    expect(screen.queryByText(/How was it/)).not.toBeInTheDocument()
  })

  it('lets someone who redeemed here post a review', async () => {
    getBusinessReviews.mockResolvedValue({ items: [], cursor: null, mine: null, canReview: true })
    saveReview.mockResolvedValue({
      review: review({ author: { userId: 'u1' } }),
      rating: { average: 4, count: 1 },
    })
    renderPage()
    const post = await screen.findByRole('button', { name: 'Post review' })
    expect(post).toBeDisabled()
    await userEvent.click(screen.getByRole('radio', { name: '4 stars' }))
    await userEvent.type(screen.getByLabelText(/Your review/), '  Friendly staff ')
    await userEvent.click(post)
    expect(saveReview).toHaveBeenCalledWith({ businessId: 'b1', rating: 4, text: 'Friendly staff' })
  })

  it('shows your own review apart, with its hidden state', async () => {
    getBusinessReviews.mockResolvedValue({
      items: [],
      cursor: null,
      mine: review({ author: { userId: 'u1', name: 'Me' }, hiddenAt: '2026-12-02T10:00:00Z' }),
      canReview: true,
    })
    renderPage()
    expect(await screen.findByText('Your review')).toBeInTheDocument()
    expect(screen.getByText('Hidden after reports, under review')).toBeInTheDocument()
    expect(screen.getByText('No other reviews yet.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }))
    expect(screen.getByRole('radio', { name: '5 stars' })).toHaveAttribute('aria-checked', 'true')
  })
})
