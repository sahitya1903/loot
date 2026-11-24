'use client'

// Edit loot: the create form filled in with the loot as it is, sending only what changed.
// Drafts and live loot can be edited; expired and archived loot can't.

import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { isLootEditable } from '@loot/shared/models'
import { getMyBusiness, queryKeys, updateLoot } from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import { useLoot } from '@/hooks/use-loot'
import { LootForm } from '@/components/pro/LootForm'
import { SetUpBusinessPrompt, primaryButton, secondaryButton } from '@/components/pro/form'

export default function EditLootPage() {
  const { id } = useParams()
  const router = useRouter()
  const qc = useQueryClient()
  const businessId = useAuthStore((s) => s.profile?.businessId)
  const business = useQuery({
    queryKey: queryKeys.business.mine(),
    queryFn: getMyBusiness,
    enabled: !!businessId,
  })
  const loot = useLoot(businessId ? id : null)

  if (!businessId) return <SetUpBusinessPrompt title="Edit loot" />
  if (business.isPending || loot.isPending) {
    return <div className="h-96 max-w-xl animate-pulse rounded-2xl bg-white/5" />
  }
  if (business.isError || loot.isError) {
    return (
      <div className="max-w-xl space-y-3 text-sm text-white/65">
        <p>Couldn&apos;t load this loot.</p>
        <button
          type="button"
          onClick={() => (business.isError ? business.refetch() : loot.refetch())}
          className={secondaryButton}
        >
          Try again
        </button>
      </div>
    )
  }

  const current = loot.data.loot
  if (current.businessId !== businessId || !isLootEditable(current)) {
    return (
      <div className="max-w-xl space-y-4">
        <h1 className="text-2xl font-bold text-white">Edit loot</h1>
        <p className="text-sm text-white/65">
          {current.businessId !== businessId
            ? 'Only the business that posted this loot can edit it.'
            : "Expired and archived loot can't be edited. Create a new one instead."}
        </p>
        <Link href="/pro/dashboard" className={primaryButton}>
          My loot
        </Link>
      </div>
    )
  }

  return (
    <LootForm
      heading="Edit loot"
      intro={
        current.status === 'draft'
          ? 'Changes save to the draft. Publish it from My loot.'
          : 'Changes show in feeds straight away. Codes already issued stay valid.'
      }
      branches={business.data.business.branchLocations}
      loot={current}
      actions={[{ key: 'save', label: 'Save changes' }]}
      onSubmit={async (changes) => {
        await updateLoot({ lootId: current.id, ...changes })
        qc.invalidateQueries({ queryKey: queryKeys.loot.detail(current.id) })
        qc.invalidateQueries({ queryKey: ['business'] })
        qc.invalidateQueries({ queryKey: ['feed'] })
        router.replace(`/loot/${current.id}`)
      }}
    />
  )
}
