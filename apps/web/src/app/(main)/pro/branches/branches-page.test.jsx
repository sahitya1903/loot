import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('@loot/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getMyBusiness: vi.fn(),
  addBranch: vi.fn(),
  removeBranch: vi.fn(),
}))

import { addBranch, getMyBusiness, removeBranch } from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import { useGeoStore } from '@/hooks/use-geo'
import BranchesPage from './page'

const branch = (branchId, name) => ({ branchId, name, address: `${name} Main Rd`, hours: null })

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <BranchesPage />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  useAuthStore.setState({
    profile: { userId: 'u1', accountType: 'professional', businessId: 'b1' },
  })
  useGeoStore.setState({ area: null, gps: null })
  getMyBusiness.mockResolvedValue({
    business: { branchLocations: [branch('br1', 'Indiranagar'), branch('br2', 'Koramangala')] },
  })
})

describe('BranchesPage', () => {
  it('adds a pinned branch with optional hours', async () => {
    addBranch.mockResolvedValue({ branch: branch('br3', 'HSR') })
    renderPage()
    await userEvent.type(await screen.findByLabelText('Branch name'), 'HSR')
    await userEvent.type(screen.getByLabelText('Address'), '27th Main')
    await userEvent.type(screen.getByLabelText('Hours (optional)'), '9 am – 11 pm')
    await userEvent.click(screen.getByRole('button', { name: 'Add branch' }))
    expect(screen.getByText('Choose where this branch is')).toBeInTheDocument()
    expect(addBranch).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Koramangala, Bengaluru' }))
    await userEvent.click(screen.getByRole('button', { name: 'Add branch' }))
    expect(addBranch).toHaveBeenCalledWith({
      name: 'HSR',
      address: '27th Main',
      latitude: 12.9352,
      longitude: 77.6245,
      hours: '9 am – 11 pm',
      phone: undefined,
    })
  })

  it('removes a branch after confirming and shows why one was refused', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    removeBranch.mockRejectedValue(
      new Error('Archive or wait out the live loot at this branch first')
    )
    renderPage()
    const row = (await screen.findByText('Koramangala')).closest('li')
    await userEvent.click(within(row).getByRole('button', { name: 'Remove' }))
    expect(removeBranch).toHaveBeenCalledWith({ branchId: 'br2' })
    expect(await screen.findByRole('alert')).toHaveTextContent('live loot at this branch')
    confirm.mockRestore()
  })

  it("doesn't offer to remove the only branch", async () => {
    getMyBusiness.mockResolvedValue({
      business: { branchLocations: [branch('br1', 'Indiranagar')] },
    })
    renderPage()
    expect(await screen.findByText('Indiranagar')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
  })
})
