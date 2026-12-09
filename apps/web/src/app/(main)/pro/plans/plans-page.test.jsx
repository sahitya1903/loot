import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('@loot/shared/api', async (importOriginal) => ({
  ...(await importOriginal()),
  getBilling: vi.fn(),
  startCheckout: vi.fn(),
  verifyCheckout: vi.fn(),
}))

import { getBilling, startCheckout, verifyCheckout } from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import PlansPage from './page'

const free = {
  tier: 'free',
  proUntil: null,
  limits: { liveLoot: 3, branches: 1, analyticsDays: 7, boostCreditsPerMonth: 0 },
  boostCredits: 0,
  creditsResetAt: null,
  liveLoot: 2,
  branches: 1,
  checkout: { enabled: true, keyId: 'rzp_test_key' },
  payments: [],
}
const pro = {
  ...free,
  tier: 'pro',
  proUntil: '2027-12-09T10:00:00Z',
  limits: { liveLoot: null, branches: 10, analyticsDays: 90, boostCreditsPerMonth: 2 },
  boostCredits: 2,
  creditsResetAt: '2027-01-09T10:00:00Z',
  payments: [
    {
      paymentId: 'p1',
      productId: 'pro_year',
      label: 'Pro for a year',
      amountPaise: 499_900,
      status: 'paid',
      lootId: null,
      createdAt: '2026-12-09T10:00:00Z',
      paidAt: '2026-12-09T10:00:00Z',
    },
  ],
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <PlansPage />
    </QueryClientProvider>
  )
}

/**
 * A stand-in for Razorpay Checkout (window.Razorpay, so checkout.js isn't loaded): `pay` is what the buyer
 * does — a signed result, or null to close the window without paying. `opened` records the options.
 */
function fakeCheckout(pay) {
  const opened = []
  window.Razorpay = class {
    constructor(options) {
      this.options = options
      opened.push(options)
    }
    on() {}
    open() {
      const result = pay(this.options)
      if (result) this.options.handler(result)
      else this.options.modal.ondismiss()
    }
  }
  return opened
}

beforeEach(() => {
  vi.clearAllMocks()
  delete window.Razorpay
  useAuthStore.setState({
    profile: { userId: 'u1', businessId: 'b1', name: 'Asha', phoneNumber: '+919800000001' },
  })
})

describe('PlansPage', () => {
  it('shows the free plan with its usage and both Pro plans', async () => {
    getBilling.mockResolvedValue({ billing: free })
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Free plan' })).toBeInTheDocument()
    expect(screen.getByText('2 of 3')).toBeInTheDocument()
    expect(screen.getByText('₹499')).toBeInTheDocument()
    expect(screen.getByText('₹4,999')).toBeInTheDocument()
    expect(screen.getByText('₹417 a month, paid once')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Get Pro' })).toHaveLength(2)
  })

  it('buys Pro through Razorpay Checkout and confirms the payment', async () => {
    getBilling.mockResolvedValueOnce({ billing: free }).mockResolvedValue({ billing: pro })
    const checkout = {
      keyId: 'rzp_test_key',
      orderId: 'order_1',
      amountPaise: 499_900,
      currency: 'INR',
      description: 'Pro for a year',
    }
    startCheckout.mockResolvedValue({ checkout })
    const signed = { orderId: 'order_1', paymentId: 'pay_1', signature: 'f'.repeat(64) }
    const opened = fakeCheckout(() => ({
      razorpay_order_id: 'order_1',
      razorpay_payment_id: 'pay_1',
      razorpay_signature: 'f'.repeat(64),
    }))
    verifyCheckout.mockResolvedValue({ billing: pro })
    renderPage()

    const [, yearly] = await screen.findAllByRole('button', { name: 'Get Pro' })
    await userEvent.click(yearly)
    expect(startCheckout).toHaveBeenCalledWith({ productId: 'pro_year', lootId: undefined })
    expect(opened).toEqual([
      expect.objectContaining({
        key: 'rzp_test_key',
        order_id: 'order_1',
        amount: 499_900,
        currency: 'INR',
        prefill: { name: 'Asha', contact: '+919800000001' },
      }),
    ])
    expect(verifyCheckout).toHaveBeenCalledWith(signed)
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Payment received. Pro is on until 9 Dec 2027.'
    )
    // The plan card and the new payment row.
    expect(await screen.findAllByText('Pro for a year')).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: /Add a/ })).toHaveLength(2)
  })

  it('does nothing more when Checkout is closed without paying', async () => {
    getBilling.mockResolvedValue({ billing: free })
    startCheckout.mockResolvedValue({ checkout: {} })
    fakeCheckout(() => null)
    renderPage()
    const [monthly] = await screen.findAllByRole('button', { name: 'Get Pro' })
    await userEvent.click(monthly)
    expect(verifyCheckout).not.toHaveBeenCalled()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('hides buying when payments are not set up', async () => {
    getBilling.mockResolvedValue({
      billing: { ...free, checkout: { enabled: false, keyId: null } },
    })
    renderPage()
    expect(await screen.findByText("Payments aren't set up yet.")).toBeInTheDocument()
    for (const button of screen.getAllByRole('button', { name: 'Get Pro' }))
      expect(button).toBeDisabled()
  })
})
