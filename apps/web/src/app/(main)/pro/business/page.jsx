'use client'

// Edit the business profile hunters see: name, category, about, logo and banner links. The
// username can't change. Sends only what changed (checkBusinessForm from @loot/shared).

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { BUSINESS_CATEGORIES, categoryLabel } from '@loot/shared/models'
import { businessFormFrom, checkBusinessForm } from '@loot/shared/schemas'
import { getMyBusiness, queryKeys, updateBusiness } from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import {
  Chip,
  ChipGroup,
  Field,
  FormFailure,
  PhotoUpload,
  SetUpBusinessPrompt,
  fieldErrors,
  inputClass,
  primaryButton,
  secondaryButton,
} from '@/components/pro/form'

const isImageLink = (text) => /^https?:\/\/\S+$/.test(text.trim())

export default function BusinessProfilePage() {
  const businessId = useAuthStore((s) => s.profile?.businessId)
  const business = useQuery({
    queryKey: queryKeys.business.mine(),
    queryFn: getMyBusiness,
    enabled: !!businessId,
  })

  if (!businessId) return <SetUpBusinessPrompt title="Business profile" />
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
  return <BusinessForm business={business.data.business} />
}

function BusinessForm({ business }) {
  const router = useRouter()
  const qc = useQueryClient()
  const setBusiness = useAuthStore((s) => s.setBusiness)
  const [form, setForm] = useState(() => businessFormFrom(business))
  const [errors, setErrors] = useState({})
  const [failure, setFailure] = useState(null)
  const [busy, setBusy] = useState(false)
  const onText = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    const { body, errors: found } = checkBusinessForm(form, business)
    setErrors(found)
    if (Object.keys(found).length) {
      setFailure('Check the highlighted fields.')
      return
    }
    if (Object.keys(body).length === 0) {
      setFailure('Nothing has changed yet.')
      return
    }
    setFailure(null)
    setBusy(true)
    try {
      const { business: saved } = await updateBusiness(body)
      setBusiness(saved)
      qc.invalidateQueries({ queryKey: ['business'] })
      router.push(`/business/${saved.businessId}`)
    } catch (err) {
      setErrors(fieldErrors(err))
      setFailure(err instanceof Error ? err.message : 'Something went wrong, please try again')
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="max-w-xl space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-white">Business profile</h1>
        <p className="text-sm text-white/55">
          @{business.username} · what hunters see on your page.
        </p>
      </header>

      <Field id="businessName" label="Business name" error={errors.businessName}>
        <input
          id="businessName"
          value={form.businessName}
          onChange={onText('businessName')}
          maxLength={80}
          className={inputClass}
        />
      </Field>

      <ChipGroup label="Category" error={errors.category}>
        {BUSINESS_CATEGORIES.map((c) => (
          <Chip
            key={c}
            label={categoryLabel(c)}
            selected={form.category === c}
            onClick={() => setForm((prev) => ({ ...prev, category: c }))}
          />
        ))}
      </ChipGroup>

      <Field id="about" label="About" error={errors.about}>
        <textarea
          id="about"
          value={form.about}
          onChange={onText('about')}
          maxLength={500}
          rows={3}
          placeholder="What you're known for"
          className={inputClass}
        />
      </Field>

      {[
        ['logo', 'logo', 'h-20 w-20 rounded-full'],
        ['banner', 'banner', 'h-32 w-full rounded-xl'],
      ].map(([key, noun, previewClass]) => (
        <div key={key} className="space-y-3">
          <PhotoUpload
            purpose={key}
            label={form[key].trim() ? `Change ${noun}` : `Upload a ${noun}`}
            onUploaded={(url) => setForm((prev) => ({ ...prev, [key]: url }))}
          />
          <Field
            id={key}
            label={`Or paste a ${noun} link`}
            error={errors[key]}
            hint="Leave empty for none."
          >
            <input
              id={key}
              type="url"
              value={form[key]}
              onChange={onText(key)}
              autoCapitalize="none"
              autoCorrect="off"
              placeholder="https://…"
              className={inputClass}
            />
          </Field>
          {isImageLink(form[key]) && (
            // A preview of any link the business pastes; next/image only loads configured hosts.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={form[key].trim()}
              alt=""
              className={`${previewClass} bg-white/5 object-cover`}
            />
          )}
        </div>
      ))}

      <FormFailure message={failure} />

      <button type="submit" disabled={busy} className={`${primaryButton} w-full`}>
        {busy && <Loader2 size={16} className="animate-spin" aria-hidden />}
        Save profile
      </button>
    </form>
  )
}
