import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const replace = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useParams: () => ({ id: 'l1' }),
}))
vi.mock('@loot/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getMyBusiness: vi.fn(),
  getLoot: vi.fn(),
  updateLoot: vi.fn(),
  uploadLootVideo: vi.fn(),
  removeLootVideo: vi.fn(),
}))

import { ApiError } from '@loot/shared'
import {
  getLoot,
  getMyBusiness,
  removeLootVideo,
  updateLoot,
  uploadLootVideo,
} from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import EditLootPage from './page'

const BRANCH = '64b000000000000000000001'
const loot = (overrides = {}) => ({
  id: 'l1',
  businessId: 'b1',
  branchId: BRANCH,
  title: '2-for-1 cold brew',
  description: '',
  category: 'food_drink',
  offerText: 'Buy 1 Get 1',
  originalPrice: 300,
  offerPrice: null,
  totalQuantity: 20,
  terms: null,
  media: [],
  status: 'active',
  claimCount: 4,
  expiryAt: new Date(Date.now() + 2 * 3_600_000).toISOString(),
  ...overrides,
})

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <EditLootPage />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({
    profile: { userId: 'u1', accountType: 'professional', businessId: 'b1' },
  })
  getMyBusiness.mockResolvedValue({
    business: { branchLocations: [{ branchId: BRANCH, name: 'Indiranagar' }] },
  })
  updateLoot.mockResolvedValue({ loot: loot() })
})

describe('EditLootPage', () => {
  it('fills in the loot and sends only what changed', async () => {
    getLoot.mockResolvedValue({ loot: loot() })
    renderPage()
    const title = await screen.findByLabelText('Title')
    expect(title).toHaveValue('2-for-1 cold brew')
    expect(screen.getByText('4 claimed so far.')).toBeInTheDocument()

    await userEvent.clear(title)
    await userEvent.type(title, 'Cold brew BOGO')
    await userEvent.clear(screen.getByLabelText('Original price (₹)'))
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(updateLoot).toHaveBeenCalledWith({
      lootId: 'l1',
      title: 'Cold brew BOGO',
      originalPrice: null,
    })
    expect(replace).toHaveBeenCalledWith('/loot/l1')
  })

  it('says when nothing has changed', async () => {
    getLoot.mockResolvedValue({ loot: loot() })
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Save changes' }))
    expect(screen.getByText('Nothing has changed yet.')).toBeInTheDocument()
    expect(updateLoot).not.toHaveBeenCalled()
  })

  it("doesn't offer to edit expired loot", async () => {
    getLoot.mockResolvedValue({
      loot: loot({ expiryAt: new Date(Date.now() - 60_000).toISOString() }),
    })
    renderPage()
    expect(await screen.findByText(/can't be edited/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Title')).not.toBeInTheDocument()
  })

  describe('video', () => {
    const file = new File(['clip'], 'clip.mp4', { type: 'video/mp4' })
    beforeEach(() => getLoot.mockResolvedValue({ loot: loot() }))

    it('uploads a clip and says it is being prepared', async () => {
      uploadLootVideo.mockImplementation(async () => {
        getLoot.mockResolvedValue({ loot: loot({ video: { status: 'processing' } }) })
        return { uid: 'vid1' }
      })
      renderPage()
      await userEvent.upload(await screen.findByLabelText('Add a video'), file)
      expect(uploadLootVideo).toHaveBeenCalledWith({ lootId: 'l1', file })
      expect(await screen.findByText(/Getting your video ready/)).toBeInTheDocument()
    })

    it('plays a ready clip and can remove it', async () => {
      getLoot.mockResolvedValue({
        loot: loot({
          video: {
            status: 'ready',
            iframeUrl: 'https://customer-x.cloudflarestream.com/vid1/iframe',
          },
        }),
      })
      removeLootVideo.mockResolvedValue({})
      renderPage()
      expect(await screen.findByTitle("Your loot's video")).toHaveAttribute(
        'src',
        'https://customer-x.cloudflarestream.com/vid1/iframe'
      )
      await userEvent.click(screen.getByRole('button', { name: 'Remove video' }))
      expect(removeLootVideo).toHaveBeenCalledWith({ lootId: 'l1' })
    })

    it('says so when the server has no video', async () => {
      uploadLootVideo.mockRejectedValue(new ApiError(503, 'video_unavailable', 'off'))
      renderPage()
      await userEvent.upload(await screen.findByLabelText('Add a video'), file)
      expect(await screen.findByText("Video isn't available yet.")).toBeInTheDocument()
    })
  })
})
