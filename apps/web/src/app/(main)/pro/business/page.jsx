'use client'

// Edit the business profile hunters see: name, category, about, logo and banner links. The
// username can't change. Sends only what changed (checkBusinessForm from @loot/shared).
// Below it, the verified badge: ask with a registration number, see the review's outcome.

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BadgeCheck, Loader2 } from 'lucide-react'
import {
  BUSINESS_CATEGORIES,
  REGISTRATION_TYPES,
  categoryLabel,
  registrationTypeLabel,
} from '@loot/shared/models'
import { VerificationRequestBody, businessFormFrom, checkBusinessForm } from '@loot/shared/schemas'
import { getMyBusiness, queryKeys, requestVerification, updateBusiness } from '@loot/shared/api'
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
  return (
    <div className="max-w-xl space-y-10">
      <BusinessForm business={business.data.business} />
      <VerificationCard business={business.data.business} />
    </div>
  )
}

const NUMBER_HINTS = {
  gstin: '15 characters, like 29ABCDE1234F1Z5',
  udyam: 'Like UDYAM-KA-03-0012345',
  shop_licence: 'As printed on the licence',
  fssai: '14 digits',
}

function VerificationCard({ business }) {
  const qc = useQueryClient()
  const setBusiness = useAuthStore((s) => s.setBusiness)
  const v = business.verification
  const [form, setForm] = useState({
    registrationType: v?.registrationType ?? 'gstin',
    registrationNumber: v?.registrationNumber ?? '',
    note: '',
  })
  const [errors, setErrors] = useState({})
  const [failure, setFailure] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    const parsed = VerificationRequestBody.safeParse(form)
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues))
      setFailure(null)
      return
    }
    setErrors({})
    setFailure(null)
    setBusy(true)
    try {
      const { business: saved } = await requestVerification(parsed.data)
      setBusiness(saved)
      qc.setQueryData(queryKeys.business.mine(), { business: saved })
    } catch (err) {
      setErrors(fieldErrors(err))
      setFailure(err instanceof Error ? err.message : 'Something went wrong, please try again')
    } finally {
      setBusy(false)
    }
  }

  const status = v?.status ?? (business.verified ? 'verified' : 'unverified')
  return (
    <section aria-labelledby="verification" className="space-y-4">
      <header className="space-y-1">
        <h2 id="verification" className="flex items-center gap-2 text-lg font-bold text-white">
          <BadgeCheck size={20} className="text-sky-400" aria-hidden />
          Verified badge
        </h2>
        <p className="text-sm text-white/55">
          The badge shows hunters the Loot team checked your business is registered under this name.
        </p>
      </header>

      {status === 'verified' && (
        <p className="rounded-xl bg-sky-500/10 p-4 text-sm text-sky-100">
          Your business is verified. Changing its name removes the badge until we check again.
        </p>
      )}
      {status === 'pending' && (
        <p className="rounded-xl bg-white/5 p-4 text-sm text-white/75">
          Waiting for review: {registrationTypeLabel(v.registrationType)} {v.registrationNumber}. We
          usually decide within two working days.
        </p>
      )}
      {(status === 'unverified' || status === 'rejected') && (
        <form onSubmit={submit} noValidate className="space-y-4">
          {status === 'rejected' && (
            <p role="status" className="rounded-xl bg-red-500/10 p-4 text-sm text-red-100">
              <span className="block font-semibold">We couldn&apos;t verify it</span>
              {v.rejectReason}
            </p>
          )}
          <ChipGroup label="Registration" error={errors.registrationType}>
            {REGISTRATION_TYPES.map((t) => (
              <Chip
                key={t}
                label={registrationTypeLabel(t)}
                selected={form.registrationType === t}
                onClick={() => setForm((prev) => ({ ...prev, registrationType: t }))}
              />
            ))}
          </ChipGroup>
          <Field
            id="registrationNumber"
            label={`${registrationTypeLabel(form.registrationType)} number`}
            error={errors.registrationNumber}
            hint={NUMBER_HINTS[form.registrationType]}
          >
            <input
              id="registrationNumber"
              value={form.registrationNumber}
              onChange={(e) => setForm((prev) => ({ ...prev, registrationNumber: e.target.value }))}
              autoCapitalize="characters"
              autoCorrect="off"
              maxLength={40}
              className={inputClass}
            />
          </Field>
          <Field
            id="verificationNote"
            label="Anything we should know (optional)"
            error={errors.note}
          >
            <textarea
              id="verificationNote"
              value={form.note}
              onChange={(e) => setForm((prev) => ({ ...prev, note: e.target.value }))}
              maxLength={500}
              rows={2}
              placeholder="For example, the name on the certificate if it differs"
              className={inputClass}
            />
          </Field>
          <FormFailure message={failure} />
          <button type="submit" disabled={busy} className={secondaryButton}>
            {busy && <Loader2 size={16} className="animate-spin" aria-hidden />}
            Ask for verification
          </button>
        </form>
      )}
    </section>
  )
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
    <form onSubmit={submit} noValidate className="space-y-5">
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
