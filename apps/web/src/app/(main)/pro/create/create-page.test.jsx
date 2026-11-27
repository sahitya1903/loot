import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const replace = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }) }))
vi.mock('@loot/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getMyBusiness: vi.fn(),
  createLoot: vi.fn(),
  uploadPhoto: vi.fn(),
}))

import { createLoot, getMyBusiness, uploadPhoto } from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import CreateLootPage from './page'

const BRANCH_A = '64b000000000000000000001'
const BRANCH_B = '64b000000000000000000002'

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <CreateLootPage />
    </QueryClientProvider>
  )
}

async function fillLoot() {
  await userEvent.type(await screen.findByLabelText('Title'), '2-for-1 cold brew')
  await userEvent.type(screen.getByLabelText('Offer headline'), 'Buy 1 Get 1')
  await userEvent.type(screen.getByLabelText('How many?'), '20')
  await userEvent.click(screen.getByRole('button', { name: 'Food & drink' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({
    profile: { userId: 'u1', accountType: 'professional', businessId: 'b1' },
  })
  getMyBusiness.mockResolvedValue({
    business: {
      branchLocations: [
        { branchId: BRANCH_A, name: 'Indiranagar' },
        { branchId: BRANCH_B, name: 'Koramangala' },
      ],
    },
  })
  createLoot.mockResolvedValue({ loot: { id: 'l9' } })
})

describe('CreateLootPage', () => {
  it('highlights missing fields and sends nothing', async () => {
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Publish now' }))
    expect(screen.getByText('Check the highlighted fields.')).toBeInTheDocument()
    expect(screen.getByText('Pick a category')).toBeInTheDocument()
    expect(createLoot).not.toHaveBeenCalled()
  })

  it('publishes at the chosen branch and opens the loot', async () => {
    renderPage()
    await fillLoot()
    await userEvent.click(screen.getByRole('button', { name: 'Koramangala' }))
    await userEvent.click(screen.getByRole('button', { name: '1 hour' }))
    const before = Date.now()
    await userEvent.click(screen.getByRole('button', { name: 'Publish now' }))

    const body = createLoot.mock.calls[0][0]
    expect(body).toMatchObject({
      title: '2-for-1 cold brew',
      offerText: 'Buy 1 Get 1',
      totalQuantity: 20,
      category: 'food_drink',
      branchId: BRANCH_B,
      media: [],
      status: 'active',
    })
    const hour = new Date(body.expiryAt).getTime() - before
    expect(hour).toBeGreaterThan(59 * 60_000)
    expect(hour).toBeLessThan(61 * 60_000)
    expect(replace).toHaveBeenCalledWith('/loot/l9')
  })

  it('saves a draft', async () => {
    renderPage()
    await fillLoot()
    await userEvent.click(screen.getByRole('button', { name: 'Save as draft' }))
    expect(createLoot).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'draft', branchId: BRANCH_A })
    )
  })

  it('uploads a photo and publishes with it', async () => {
    uploadPhoto.mockResolvedValue('https://media.example.com/loot/b1/photo.jpg')
    renderPage()
    await fillLoot()
    const photo = new File(['jpeg bytes'], 'brew.jpg', { type: 'image/jpeg' })
    await userEvent.upload(screen.getByLabelText('Upload a photo'), photo)
    expect(uploadPhoto).toHaveBeenCalledWith({ purpose: 'loot', body: photo })
    expect(await screen.findByLabelText('Or paste a photo link')).toHaveValue(
      'https://media.example.com/loot/b1/photo.jpg'
    )

    await userEvent.click(screen.getByRole('button', { name: 'Publish now' }))
    expect(createLoot).toHaveBeenCalledWith(
      expect.objectContaining({
        media: [{ url: 'https://media.example.com/loot/b1/photo.jpg', mediaType: 'image' }],
      })
    )
  })

  it('refuses a file that is not a photo', async () => {
    renderPage()
    const pdf = new File(['%PDF'], 'menu.pdf', { type: 'application/pdf' })
    await userEvent.upload(await screen.findByLabelText('Upload a photo'), pdf, {
      applyAccept: false,
    })
    expect(screen.getByText('Pick a JPEG, PNG or WebP photo.')).toBeInTheDocument()
    expect(uploadPhoto).not.toHaveBeenCalled()
  })
})
