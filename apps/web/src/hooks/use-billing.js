'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getBilling, queryKeys, startCheckout, verifyCheckout } from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'

// The business's plan (GET /v1/businesses/me/billing) and buying on the website: open a Razorpay
// order, show Checkout, then confirm the signed result so the purchase applies at once.

/** @returns {import('@tanstack/react-query').UseQueryResult<import('@loot/shared/models').Billing>} */
export function useBilling(enabled = true) {
  return useQuery({
    queryKey: queryKeys.business.billing(),
    queryFn: () => getBilling().then((r) => r.billing),
    enabled,
  })
}

/** Keeps the plan, the loot lists (boosts) and analytics in step after a change. */
export function useBillingChanged() {
  const qc = useQueryClient()
  return (billing) => {
    if (billing) qc.setQueryData(queryKeys.business.billing(), billing)
    qc.invalidateQueries({ queryKey: ['business'] })
  }
}

/**
 * Buys a boost (`{ productId, lootId }`) or a Pro plan (`{ productId }`). The mutation's data is the
 * new Billing, or null when the buyer closed Checkout without paying.
 */
export function usePurchase() {
  const profile = useAuthStore((s) => s.profile)
  const changed = useBillingChanged()
  return useMutation({
    mutationFn: async ({ productId, lootId }) => {
      const { checkout } = await startCheckout({ productId, lootId })
      const result = await payWithRazorpay(checkout, {
        prefill: { name: profile?.name || undefined, contact: profile?.phoneNumber },
      })
      if (!result) return null
      return (await verifyCheckout(result)).billing
    },
    onSuccess: (billing) => billing && changed(billing),
  })
}

// Razorpay Checkout: Razorpay's own payment window (cards, UPI, netbanking), loaded on first use.
// The API opens the order and confirms the result; this file only shows the window.
// https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/

const SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js'

let loading = null

function loadCheckout() {
  if (window.Razorpay) return Promise.resolve(window.Razorpay)
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT_URL
    script.async = true
    script.onload = () => resolve(window.Razorpay)
    script.onerror = () => {
      loading = null
      reject(new Error("Couldn't load the payment window. Check your connection and try again."))
    }
    document.head.appendChild(script)
  })
  return loading
}

/**
 * Opens Checkout for an order from `startCheckout`.
 * @param {import('@loot/shared/models').CheckoutOrder} checkout
 * @param {{ prefill?: { name?: string, contact?: string } }} [options]
 * @returns {Promise<{ orderId: string, paymentId: string, signature: string } | null>} the signed
 *   result to send to `verifyCheckout`, or null when the window was closed without paying. Rejects
 *   when it was closed after a failed attempt (Checkout lets the buyer retry before that).
 */
async function payWithRazorpay(checkout, { prefill } = {}) {
  const Razorpay = await loadCheckout()
  return new Promise((resolve, reject) => {
    let failure = null
    const checkoutWindow = new Razorpay({
      key: checkout.keyId,
      order_id: checkout.orderId,
      amount: checkout.amountPaise,
      currency: checkout.currency,
      name: 'Loot',
      description: checkout.description,
      prefill,
      theme: { color: '#ff4d6d' },
      handler: (result) =>
        resolve({
          orderId: result.razorpay_order_id,
          paymentId: result.razorpay_payment_id,
          signature: result.razorpay_signature,
        }),
      modal: { ondismiss: () => (failure ? reject(new Error(failure)) : resolve(null)) },
    })
    checkoutWindow.on('payment.failed', (result) => {
      failure = result.error?.description || 'The payment failed.'
    })
    checkoutWindow.open()
  })
}
