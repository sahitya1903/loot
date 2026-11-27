'use client'

// The loot form behind Create loot and Edit loot, matching the app's. checkLootForm (from
// @loot/shared) checks it the way the API will and builds the body: the whole loot when creating,
// only the changes when editing.

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { LOOT_CATEGORIES, categoryLabel } from '@loot/shared/models'
import { EXPIRY_PRESETS, checkLootForm, emptyLootForm, lootFormFrom } from '@loot/shared/schemas'
import {
  Chip,
  ChipGroup,
  Field,
  FormFailure,
  PhotoUpload,
  fieldErrors,
  inputClass,
  primaryButton,
  secondaryButton,
} from '@/components/pro/form'

const isImageLink = (text) => /^https?:\/\/\S+$/.test(text.trim())

/**
 * @param {{
 *   heading: string,
 *   intro: string,
 *   branches: import('@loot/shared/models').BranchLocation[],
 *   loot?: import('@loot/shared/models').Loot,
 *   actions: { key: string, label: string }[],
 *   onSubmit: (body: object, actionKey: string) => Promise<void>,
 * }} props `actions[0]` is the main (submit) button. `onSubmit` throws to show an error.
 */
export function LootForm({ heading, intro, branches, loot, actions, onSubmit }) {
  const [form, setForm] = useState(() =>
    loot ? lootFormFrom(loot) : emptyLootForm(branches[0]?.branchId ?? null)
  )
  const [errors, setErrors] = useState({})
  const [failure, setFailure] = useState(null)
  const [busy, setBusy] = useState(null)
  const set = (key) => (value) => setForm((prev) => ({ ...prev, [key]: value }))
  const onText = (key) => (e) => set(key)(e.target.value)

  const submit = async (action) => {
    // Worked out on submit, so "3 hours" means 3 hours from now.
    const { body, errors: found } = checkLootForm(form, { loot })
    if (Object.keys(found).length) {
      setErrors(found)
      setFailure('Check the highlighted fields.')
      return
    }
    if (loot && Object.keys(body).length === 0) {
      setErrors({})
      setFailure('Nothing has changed yet.')
      return
    }
    setErrors({})
    setFailure(null)
    setBusy(action)
    try {
      await onSubmit(body, action)
    } catch (err) {
      setErrors(fieldErrors(err))
      setFailure(err instanceof Error ? err.message : 'Something went wrong, please try again')
      setBusy(null)
    }
  }

  const [main, ...others] = actions
  const keepLabel = loot
    ? `Keep (ends ${new Date(loot.expiryAt).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })})`
    : null

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        submit(main.key)
      }}
      noValidate
      className="max-w-xl space-y-5"
    >
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-white">{heading}</h1>
        <p className="text-sm text-white/55">{intro}</p>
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

      <Field
        id="totalQuantity"
        label="How many?"
        error={errors.totalQuantity}
        hint={loot ? `${loot.claimCount} claimed so far.` : undefined}
      >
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
        {keepLabel && (
          <Chip
            label={keepLabel}
            selected={form.expiry === null}
            onClick={() => set('expiry')(null)}
          />
        )}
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

      <PhotoUpload
        purpose="loot"
        label={form.imageUrl.trim() ? 'Change photo' : 'Upload a photo'}
        onUploaded={set('imageUrl')}
      />
      <Field
        id="imageUrl"
        label="Or paste a photo link"
        error={errors['media.0.url']}
        hint="An https image link."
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
          {busy === main.key && <Loader2 size={16} className="animate-spin" aria-hidden />}
          {main.label}
        </button>
        {others.map((a) => (
          <button
            key={a.key}
            type="button"
            onClick={() => submit(a.key)}
            disabled={!!busy}
            className={secondaryButton}
          >
            {busy === a.key && <Loader2 size={16} className="animate-spin" aria-hidden />}
            {a.label}
          </button>
        ))}
      </div>
    </form>
  )
}
