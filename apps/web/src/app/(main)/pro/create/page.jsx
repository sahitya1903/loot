'use client'

// Create loot: the same form and CreateLootBody checks as the app's business/new-loot screen.
// Publish now, or save a draft to publish later from My loot.

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { LOOT_CATEGORIES, categoryLabel } from '@loot/shared/models'
import { CreateLootBody, EXPIRY_PRESETS, expiryFromPreset } from '@loot/shared/schemas'
import { createLoot, getMyBusiness, queryKeys } from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import {
  Chip,
  ChipGroup,
  Field,
  FormFailure,
  fieldErrors,
  inputClass,
  primaryButton,
  secondaryButton,
} from '@/components/pro/form'

const toNumber = (text) => (text.trim() === '' ? undefined : Number(text))
const isImageLink = (text) => /^https:\/\/\S+$/.test(text.trim())

export default function CreateLootPage() {
  const businessId = useAuthStore((s) => s.profile?.businessId)
  const business = useQuery({
    queryKey: queryKeys.business.mine(),
    queryFn: getMyBusiness,
    enabled: !!businessId,
  })

  if (!businessId) {
    return (
      <div className="max-w-xl space-y-4">
        <h1 className="text-2xl font-bold text-white">Create loot</h1>
        <p className="text-sm text-white/65">
          Set up your business and its first location to post loot to people nearby.
        </p>
        <Link href="/pro/setup" className={primaryButton}>
          Set up your business
        </Link>
      </div>
    )
  }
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
  return <CreateLootForm branches={business.data.business.branchLocations} />
}

function CreateLootForm({ branches }) {
  const router = useRouter()
  const qc = useQueryClient()
  const [form, setForm] = useState({
    title: '',
    description: '',
    category: null,
    offerText: '',
    originalPrice: '',
    offerPrice: '',
    totalQuantity: '',
    expiry: '3 hours',
    imageUrl: '',
    terms: '',
    branchId: branches[0]?.branchId ?? null,
  })
  const [errors, setErrors] = useState({})
  const [failure, setFailure] = useState(null)
  const [busy, setBusy] = useState(null)
  const set = (key) => (value) => setForm((prev) => ({ ...prev, [key]: value }))
  const onText = (key) => (e) => set(key)(e.target.value)

  const submit = async (status) => {
    // The expiry is worked out at submit time, so "3 hours" means 3 hours from now.
    const body = {
      title: form.title,
      description: form.description,
      category: form.category ?? undefined,
      branchId: form.branchId ?? undefined,
      offerText: form.offerText.trim() || undefined,
      originalPrice: toNumber(form.originalPrice),
      offerPrice: toNumber(form.offerPrice),
      totalQuantity: toNumber(form.totalQuantity),
      expiryAt: expiryFromPreset(form.expiry).toISOString(),
      media: form.imageUrl.trim() ? [{ url: form.imageUrl.trim(), mediaType: 'image' }] : [],
      terms: form.terms.trim() || undefined,
      status,
    }
    const parsed = CreateLootBody.safeParse(body)
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues))
      setFailure('Check the highlighted fields.')
      return
    }
    setErrors({})
    setFailure(null)
    setBusy(status)
    try {
      // Send the raw body: the API parses it with the same schema.
      const { loot } = await createLoot(body)
      qc.invalidateQueries({ queryKey: ['business'] })
      qc.invalidateQueries({ queryKey: ['feed'] })
      router.replace(`/loot/${loot.id}`)
    } catch (err) {
      setErrors(fieldErrors(err))
      setFailure(err instanceof Error ? err.message : 'Something went wrong, please try again')
      setBusy(null)
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        submit('active')
      }}
      noValidate
      className="max-w-xl space-y-5"
    >
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-white">Create loot</h1>
        <p className="text-sm text-white/55">
          It goes live for people nearby as soon as you publish.
        </p>
      </header>

      <Field id="title" label="Title" error={errors.title}>
        <input
          id="title"
          value={form.title}
          onChange={onText('title')}
          maxLength={80}
          placeholder="Buy 1 Get 1 cold brew"
          className={inputClass}
        />
      </Field>

      <Field id="offerText" label="Offer headline" error={errors.offerText}>
        <input
          id="offerText"
          value={form.offerText}
          onChange={onText('offerText')}
          maxLength={60}
          placeholder="Buy 1 Get 1 · 40% off · Free entry"
          className={inputClass}
        />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field id="originalPrice" label="Original price (₹)" error={errors.originalPrice}>
          <input
            id="originalPrice"
            value={form.originalPrice}
            onChange={onText('originalPrice')}
            inputMode="decimal"
            className={inputClass}
          />
        </Field>
        <Field id="offerPrice" label="Offer price (₹)" error={errors.offerPrice}>
          <input
            id="offerPrice"
            value={form.offerPrice}
            onChange={onText('offerPrice')}
            inputMode="decimal"
            className={inputClass}
          />
        </Field>
      </div>

      <Field id="totalQuantity" label="How many?" error={errors.totalQuantity}>
        <input
          id="totalQuantity"
          value={form.totalQuantity}
          onChange={onText('totalQuantity')}
          inputMode="numeric"
          placeholder="Leave empty for unlimited"
          className={inputClass}
        />
      </Field>

      <ChipGroup label="Ends in" error={errors.expiryAt}>
        {EXPIRY_PRESETS.map((p) => (
          <Chip
            key={p.label}
            label={p.label}
            selected={form.expiry === p.label}
            onClick={() => set('expiry')(p.label)}
          />
        ))}
      </ChipGroup>

      <ChipGroup label="Category" error={errors.category && 'Pick a category'}>
        {LOOT_CATEGORIES.map((c) => (
          <Chip
            key={c}
            label={categoryLabel(c)}
            selected={form.category === c}
            onClick={() => set('category')(c)}
          />
        ))}
      </ChipGroup>

      {branches.length > 1 ? (
        <ChipGroup label="Branch" error={errors.branchId && 'Pick a branch'}>
          {branches.map((b) => (
            <Chip
              key={b.branchId}
              label={b.name}
              selected={form.branchId === b.branchId}
              onClick={() => set('branchId')(b.branchId)}
            />
          ))}
        </ChipGroup>
      ) : (
        <p className="text-sm text-white/55">At {branches[0]?.name}</p>
      )}

      <Field
        id="imageUrl"
        label="Photo link"
        error={errors['media.0.url']}
        hint="Paste an https image link. Direct photo upload is coming."
      >
        <input
          id="imageUrl"
          type="url"
          value={form.imageUrl}
          onChange={onText('imageUrl')}
          autoCapitalize="none"
          autoCorrect="off"
          placeholder="https://…"
          className={inputClass}
        />
      </Field>
      {isImageLink(form.imageUrl) && (
        // A preview of any link the business pastes; next/image only loads configured hosts.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={form.imageUrl.trim()}
          alt="Preview"
          className="h-48 w-full rounded-xl bg-white/5 object-cover"
        />
      )}

      <Field id="description" label="Details" error={errors.description}>
        <textarea
          id="description"
          value={form.description}
          onChange={onText('description')}
          maxLength={1000}
          rows={3}
          placeholder="What do people get, and how do they redeem it?"
          className={inputClass}
        />
      </Field>

      <Field id="terms" label="Terms (optional)" error={errors.terms}>
        <textarea
          id="terms"
          value={form.terms}
          onChange={onText('terms')}
          maxLength={500}
          rows={2}
          className={inputClass}
        />
      </Field>

      <FormFailure message={failure} />

      <div className="grid gap-3 sm:grid-cols-2">
        <button type="submit" disabled={!!busy} className={primaryButton}>
          {busy === 'active' && <Loader2 size={16} className="animate-spin" aria-hidden />}
          Publish now
        </button>
        <button
          type="button"
          onClick={() => submit('draft')}
          disabled={!!busy}
          className={secondaryButton}
        >
          {busy === 'draft' && <Loader2 size={16} className="animate-spin" aria-hidden />}
          Save as draft
        </button>
      </div>
    </form>
  )
}
