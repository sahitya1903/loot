'use client'

// The business's plan (GET /v1/businesses/me/billing) and buying on the website: open a Razorpay
// order, show Checkout, then confirm the signed result so the purchase applies at once.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getBilling, queryKeys, startCheckout, verifyCheckout } from '@loot/shared/api'
import { payWithRazorpay } from '@/lib/razorpay'
import { useAuthStore } from '@/stores/auth'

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
