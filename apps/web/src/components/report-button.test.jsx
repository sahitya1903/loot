import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('@loot/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  reportContent: vi.fn(),
}))

import { reportContent } from '@loot/shared/api'
import { ReportButton } from './ReportButton'

function renderButton(props) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ReportButton {...props} />
    </QueryClientProvider>
  )
}

beforeEach(() => vi.clearAllMocks())

describe('ReportButton', () => {
  it('sends a reason and an optional note, then thanks the reporter', async () => {
    reportContent.mockResolvedValue({ ok: true })
    renderButton({ targetType: 'loot', targetId: 'l1' })

    await userEvent.click(screen.getByRole('button', { name: 'Report this loot' }))
    const send = screen.getByRole('button', { name: 'Send report' })
    expect(send).toBeDisabled()
    await userEvent.click(screen.getByRole('radio', { name: 'Misleading offer' }))
    await userEvent.type(
      screen.getByRole('textbox', { name: /Anything else/ }),
      '  Price is wrong '
    )
    await userEvent.click(send)

    expect(reportContent).toHaveBeenCalledWith({
      targetType: 'loot',
      targetId: 'l1',
      reason: 'misleading',
      note: 'Price is wrong',
    })
    expect(await screen.findByRole('status')).toHaveTextContent(
      'The Loot team will look at this loot.'
    )
  })

  it('shows why a report failed and can be cancelled', async () => {
    reportContent.mockRejectedValue(new Error("You can't report your own loot or business"))
    renderButton({ targetType: 'business', targetId: 'b1' })

    await userEvent.click(screen.getByRole('button', { name: 'Report this business' }))
    await userEvent.click(screen.getByRole('radio', { name: 'Spam' }))
    await userEvent.click(screen.getByRole('button', { name: 'Send report' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "You can't report your own loot or business"
    )
    expect(reportContent).toHaveBeenCalledWith({
      targetType: 'business',
      targetId: 'b1',
      reason: 'spam',
      note: undefined,
    })

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Report this business' })).toBeInTheDocument()
  })
})
