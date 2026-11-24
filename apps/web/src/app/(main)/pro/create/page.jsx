'use client'

// Create loot: the same form and checks as the app's business/new-loot screen. Publish now, or
// save a draft to publish later from My loot.

import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createLoot, getMyBusiness, queryKeys } from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import { LootForm } from '@/components/pro/LootForm'
import { SetUpBusinessPrompt, secondaryButton } from '@/components/pro/form'

export default function CreateLootPage() {
  const router = useRouter()
  const qc = useQueryClient()
  const businessId = useAuthStore((s) => s.profile?.businessId)
  const business = useQuery({
    queryKey: queryKeys.business.mine(),
    queryFn: getMyBusiness,
    enabled: !!businessId,
  })

  if (!businessId) return <SetUpBusinessPrompt title="Create loot" />
  if (business.isPending) {
    return <div className="h-96 max-w-xl animate-pulse rounded-2xl bg-white/5" />
  }
  if (business.isError) {
    return (
      <div className="max-w-xl space-y-3 text-sm text-white/65">
        <p>Couldn&apos;t load your business.</p>
        <button type="button" onClick={() => business.refetch()} className={secondaryButton}>
          Try again
        </button>
      </div>
    )
  }

  return (
    <LootForm
      heading="Create loot"
      intro="It goes live for people nearby as soon as you publish."
      branches={business.data.business.branchLocations}
      actions={[
        { key: 'active', label: 'Publish now' },
        { key: 'draft', label: 'Save as draft' },
      ]}
      onSubmit={async (body, status) => {
        // Send the raw body: the API parses it with the same schema.
        const { loot } = await createLoot({ ...body, status })
        qc.invalidateQueries({ queryKey: ['business'] })
        qc.invalidateQueries({ queryKey: ['feed'] })
        router.replace(`/loot/${loot.id}`)
      }}
    />
  )
}
