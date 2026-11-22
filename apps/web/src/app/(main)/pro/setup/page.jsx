'use client'

// Set up a business: the business itself plus its first branch, pinned with the browser's location
// or a preset area. Same form as the app's business/onboard screen. The API turns the account into
// a business account when this succeeds.

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { LocateFixed, Loader2 } from 'lucide-react'
import clsx from 'clsx'
import { BUSINESS_CATEGORIES, categoryLabel } from '@loot/shared/models'
import { OnboardBusinessBody } from '@loot/shared/schemas'
import { PRESET_AREAS } from '@loot/shared/geo'
import { onboardBusiness } from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import { useGeoStore } from '@/hooks/use-geo'
import { refreshProfile } from '@/lib/auth'
import {
  Chip,
  ChipGroup,
  Field,
  FormFailure,
  fieldErrors,
  inputClass,
  primaryButton,
} from '@/components/pro/form'

/** Starts from where the feed looks, so a business set up on site is already pinned. */
function startingSpot() {
  const { area, gps } = useGeoStore.getState()
  if (area) return { ...area, source: 'area' }
  if (gps) return { latitude: gps.lat, longitude: gps.lng, source: 'gps' }
  return null
}

export default function BusinessSetupPage() {
  const router = useRouter()
  const profile = useAuthStore((s) => s.profile)
  const setBusiness = useAuthStore((s) => s.setBusiness)
  const [form, setForm] = useState({
    businessName: '',
    username: '',
    category: null,
    branchName: '',
    address: '',
  })
  const [spot, setSpot] = useState(startingSpot)
  const [locating, setLocating] = useState(false)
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

  const pinHere = async () => {
    setFailure(null)
    setLocating(true)
    await useGeoStore.getState().request()
    setLocating(false)
    const { status, gps } = useGeoStore.getState()
    if (status === 'granted' && gps) {
      setSpot({ latitude: gps.lat, longitude: gps.lng, source: 'gps' })
    } else {
      setFailure("Couldn't get your location. Pick the nearest area instead.")
    }
  }

  const submit = async (e) => {
    e.preventDefault()
    const parsed = OnboardBusinessBody.safeParse({
      businessName: form.businessName,
      username: form.username,
      category: form.category ?? undefined,
      branch: {
        name: form.branchName,
        address: form.address,
        latitude: spot?.latitude,
        longitude: spot?.longitude,
      },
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

      <Field id="branchName" label="Branch name" error={errors['branch.name']}>
        <input
          id="branchName"
          value={form.branchName}
          onChange={(e) => set('branchName')(e.target.value)}
          maxLength={80}
          placeholder="Indiranagar"
          className={inputClass}
        />
      </Field>

      <Field id="address" label="Address" error={errors['branch.address']}>
        <input
          id="address"
          value={form.address}
          onChange={(e) => set('address')(e.target.value)}
          maxLength={200}
          placeholder="100 Feet Rd, Indiranagar"
          className={inputClass}
        />
      </Field>

      <ChipGroup
        label="Pin on the map"
        error={errors['branch.latitude'] && 'Choose where your business is'}
      >
        <Chip
          label={
            <>
              {locating ? (
                <Loader2 size={14} className="animate-spin" aria-hidden />
              ) : (
                <LocateFixed size={14} aria-hidden />
              )}
              Where I am now
            </>
          }
          selected={spot?.source === 'gps'}
          disabled={locating}
          onClick={pinHere}
        />
        {PRESET_AREAS.map((a) => (
          <Chip
            key={a.label}
            label={a.label}
            selected={spot?.source === 'area' && spot.label === a.label}
            onClick={() => setSpot({ ...a, source: 'area' })}
          />
        ))}
      </ChipGroup>
      <p className="-mt-3 text-sm text-white/55">
        {spot
          ? `Pinned at ${spot.latitude.toFixed(4)}, ${spot.longitude.toFixed(4)}`
          : 'Not pinned yet'}
      </p>

      <FormFailure message={failure} />

      <button type="submit" disabled={busy} className={clsx(primaryButton, 'w-full')}>
        {busy && <Loader2 size={16} className="animate-spin" aria-hidden />}
        Create business
      </button>
    </form>
  )
}
