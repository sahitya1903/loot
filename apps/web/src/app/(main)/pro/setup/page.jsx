'use client'

// Set up a business: the business itself plus its first branch, pinned with the browser's location
// or a preset area. Same form as the app's business/onboard screen. The API turns the account into
// a business account when this succeeds.

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import clsx from 'clsx'
import { BUSINESS_CATEGORIES, categoryLabel } from '@loot/shared/models'
import { OnboardBusinessBody, checkBranchForm, emptyBranchForm } from '@loot/shared/schemas'
import { onboardBusiness } from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import { refreshProfile } from '@/lib/auth'
import { BranchFields, startingSpot } from '@/components/pro/BranchFields'
import {
  Chip,
  ChipGroup,
  Field,
  FormFailure,
  fieldErrors,
  inputClass,
  primaryButton,
} from '@/components/pro/form'

/** { 'branch.name': m } → { name: m }, for BranchFields. */
const branchErrors = (errors) =>
  Object.fromEntries(
    Object.entries(errors)
      .filter(([key]) => key.startsWith('branch.'))
      .map(([key, message]) => [key.slice('branch.'.length), message])
  )

export default function BusinessSetupPage() {
  const router = useRouter()
  const profile = useAuthStore((s) => s.profile)
  const setBusiness = useAuthStore((s) => s.setBusiness)
  const [form, setForm] = useState({ businessName: '', username: '', category: null })
  const [branch, setBranch] = useState(() => emptyBranchForm(startingSpot()))
  const [errors, setErrors] = useState({})
  const [failure, setFailure] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (key) => (value) => setForm((prev) => ({ ...prev, [key]: value }))

  if (profile?.businessId) {
    return (
      <div className="max-w-xl space-y-4">
        <h1 className="text-2xl font-bold text-white">Your business is set up</h1>
        <button
          type="button"
          onClick={() => router.replace('/pro/dashboard')}
          className={primaryButton}
        >
          Go to your dashboard
        </button>
      </div>
    )
  }

  const submit = async (e) => {
    e.preventDefault()
    const parsed = OnboardBusinessBody.safeParse({
      businessName: form.businessName,
      username: form.username,
      category: form.category ?? undefined,
      branch: checkBranchForm(branch).body,
    })
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues))
      return
    }
    setErrors({})
    setFailure(null)
    setBusy(true)
    try {
      const { business } = await onboardBusiness(parsed.data)
      setBusiness(business)
      await refreshProfile()
      router.replace('/pro/dashboard')
    } catch (err) {
      setErrors(fieldErrors(err))
      setFailure(err instanceof Error ? err.message : 'Something went wrong, please try again')
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="max-w-xl space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-white">Set up your business</h1>
        <p className="text-sm text-white/55">
          Business accounts post loot and redeem codes. They can&apos;t claim loot themselves.
        </p>
      </header>

      <Field id="businessName" label="Business name" error={errors.businessName}>
        <input
          id="businessName"
          value={form.businessName}
          onChange={(e) => set('businessName')(e.target.value)}
          maxLength={80}
          className={inputClass}
        />
      </Field>

      <Field
        id="username"
        label="Username"
        error={errors.username}
        hint="Letters, numbers, dots and underscores."
      >
        <input
          id="username"
          value={form.username}
          onChange={(e) => set('username')(e.target.value.toLowerCase())}
          autoCapitalize="none"
          autoCorrect="off"
          maxLength={30}
          placeholder="brewlab"
          className={inputClass}
        />
      </Field>

      <ChipGroup label="Category" error={errors.category && 'Pick a category'}>
        {BUSINESS_CATEGORIES.map((c) => (
          <Chip
            key={c}
            label={categoryLabel(c)}
            selected={form.category === c}
            onClick={() => set('category')(c)}
          />
        ))}
      </ChipGroup>

      <h2 className="pt-2 text-lg font-semibold text-white">Your first location</h2>

      <BranchFields value={branch} onChange={setBranch} errors={branchErrors(errors)} />

      <FormFailure message={failure} />

      <button type="submit" disabled={busy} className={clsx(primaryButton, 'w-full')}>
        {busy && <Loader2 size={16} className="animate-spin" aria-hidden />}
        Create business
      </button>
    </form>
  )
}
