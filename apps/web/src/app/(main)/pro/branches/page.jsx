'use client'

// A business's branches: remove one, or add another (pinned like at setup). Branches can't be
// edited in place, since live loot keeps its branch's location: add the new one, then remove the old.

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, MapPin } from 'lucide-react'
import { checkBranchForm, emptyBranchForm } from '@loot/shared/schemas'
import { addBranch, getMyBusiness, queryKeys, removeBranch } from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import { BranchFields, startingSpot } from '@/components/pro/BranchFields'
import {
  FormFailure,
  SetUpBusinessPrompt,
  fieldErrors,
  primaryButton,
  secondaryButton,
} from '@/components/pro/form'

export default function BranchesPage() {
  const businessId = useAuthStore((s) => s.profile?.businessId)
  const qc = useQueryClient()
  const business = useQuery({
    queryKey: queryKeys.business.mine(),
    queryFn: getMyBusiness,
    enabled: !!businessId,
  })
  const [form, setForm] = useState(() => emptyBranchForm(startingSpot()))
  const [errors, setErrors] = useState({})

  const refresh = () => qc.invalidateQueries({ queryKey: ['business'] })
  const add = useMutation({
    mutationFn: (body) => addBranch(body),
    onSuccess: () => {
      setForm(emptyBranchForm(form.spot))
      refresh()
    },
    onError: (err) => setErrors(fieldErrors(err)),
  })
  const remove = useMutation({
    mutationFn: (branchId) => removeBranch({ branchId }),
    onSuccess: refresh,
  })

  if (!businessId) return <SetUpBusinessPrompt title="Branches" />
  if (business.isPending) {
    return <div className="h-64 max-w-xl animate-pulse rounded-2xl bg-white/5" />
  }
  if (business.isError) {
    return (
      <div className="max-w-xl space-y-3 text-sm text-white/65">
        <p>Couldn&apos;t load your branches.</p>
        <button type="button" onClick={() => business.refetch()} className={secondaryButton}>
          Try again
        </button>
      </div>
    )
  }

  const branches = business.data.business.branchLocations
  const confirmRemove = (b) => {
    if (window.confirm(`Remove ${b.name}? New loot can't be posted there any more.`)) {
      remove.mutate(b.branchId)
    }
  }
  const submit = (e) => {
    e.preventDefault()
    const { body, errors: found } = checkBranchForm(form)
    setErrors(found)
    if (Object.keys(found).length === 0) add.mutate(body)
  }

  return (
    <div className="max-w-xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-white">Branches</h1>
        <p className="text-sm text-white/55">
          Where your loot is posted from. Moved? Add the new place, then remove the old one.
        </p>
      </header>

      <FormFailure message={remove.error?.message} />
      <ul className="space-y-3">
        {branches.map((b) => (
          <li
            key={b.branchId}
            className="flex items-start gap-3 rounded-2xl bg-[var(--surface,_#161618)] p-4 ring-1 ring-white/5"
          >
            <MapPin
              size={18}
              className="mt-0.5 shrink-0 text-[var(--accent-2,_#c4ff3b)]"
              aria-hidden
            />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-white">{b.name}</p>
              <p className="text-sm text-white/60">{b.address}</p>
              {(b.hours || b.phone) && (
                <p className="text-xs text-white/45">
                  {[b.hours, b.phone].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
            {branches.length > 1 && (
              <button
                type="button"
                onClick={() => confirmRemove(b)}
                disabled={remove.isPending && remove.variables === b.branchId}
                className="rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>

      <form onSubmit={submit} noValidate className="space-y-5">
        <h2 className="text-lg font-semibold text-white">Add a branch</h2>
        <BranchFields value={form} onChange={setForm} errors={errors} withContact />
        <FormFailure message={add.error?.message} />
        <button type="submit" disabled={add.isPending} className={`${primaryButton} w-full`}>
          {add.isPending && <Loader2 size={16} className="animate-spin" aria-hidden />}
          Add branch
        </button>
      </form>
    </div>
  )
}
