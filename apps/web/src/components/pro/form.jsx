// Shared pieces for the business pages (setup, create, edit, redeem, My loot), in the business accent.

'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ImageUp, Loader2 } from 'lucide-react'
import clsx from 'clsx'
import { ApiError } from '@loot/shared'
import { MAX_UPLOAD_BYTES, UPLOAD_CONTENT_TYPES } from '@loot/shared/schemas'
import { uploadPhoto } from '@loot/shared/api'

export const inputClass =
  'w-full rounded-xl bg-white/5 px-4 py-3 text-white ring-1 ring-white/10 outline-none placeholder:text-white/30 focus:ring-[var(--accent-2,_#c4ff3b)]'

export const primaryButton =
  'inline-flex items-center justify-center gap-2 rounded-full bg-[var(--accent-2,_#c4ff3b)] px-5 py-3 text-sm font-semibold text-black disabled:opacity-60'

export const secondaryButton =
  'inline-flex items-center justify-center gap-2 rounded-full bg-white/10 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60'

/**
 * Field errors keyed by path ('branch.address'), from zod issues or from an API
 * `validation_failed` error (anything else gives none).
 */
export function fieldErrors(source) {
  const issues = Array.isArray(source)
    ? source
    : source instanceof ApiError && source.code === 'validation_failed'
      ? (source.details ?? [])
      : []
  return Object.fromEntries(
    issues.map((i) => [Array.isArray(i.path) ? i.path.join('.') : i.path, i.message])
  )
}

export function Field({ id, label, error, hint, children }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-xs tracking-wide text-white/45 uppercase">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-sm text-red-400">{error}</p>
      ) : (
        hint && <p className="text-xs text-white/40">{hint}</p>
      )}
    </div>
  )
}

/** A labelled group of chips; `error` shows under them. */
export function ChipGroup({ label, error, children }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1.5 text-xs tracking-wide text-white/45 uppercase">{label}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
      {error && <p className="text-sm text-red-400">{error}</p>}
    </fieldset>
  )
}

export function Chip({ label, selected, disabled, onClick }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
      className={clsx(
        'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm ring-1 transition disabled:opacity-60',
        selected
          ? 'bg-[var(--accent-2,_#c4ff3b)] text-black ring-transparent'
          : 'bg-white/5 text-white/80 ring-white/10 hover:bg-white/10'
      )}
    >
      {label}
    </button>
  )
}

export function FormFailure({ message }) {
  if (!message) return null
  return (
    <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-300">
      {message}
    </p>
  )
}

/** What a business page shows an account that hasn't set up its business yet. */
export function SetUpBusinessPrompt({ title }) {
  return (
    <div className="max-w-xl space-y-4">
      <h1 className="text-2xl font-bold text-white">{title}</h1>
      <p className="text-sm text-white/65">
        Set up your business and its first location to post loot to people nearby.
      </p>
      <Link href="/pro/setup" className={primaryButton}>
        Set up your business
      </Link>
    </div>
  )
}

/**
 * "Upload a photo": picks a file, uploads it and hands back its https URL.
 * @param {{ purpose: 'loot' | 'logo' | 'banner', label: string,
 *   onUploaded: (url: string) => void | Promise<void> }} props `onUploaded` may save the URL; its errors show here.
 */
export function PhotoUpload({ purpose, label, onUploaded }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(null)

  const upload = async (file) => {
    setProblem(null)
    if (!UPLOAD_CONTENT_TYPES.includes(file.type)) {
      setProblem('Pick a JPEG, PNG or WebP photo.')
      return
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setProblem('That photo is over 5 MB. Pick a smaller one.')
      return
    }
    setBusy(true)
    try {
      await onUploaded(await uploadPhoto({ purpose, body: file }))
    } catch (err) {
      setProblem(err instanceof Error ? err.message : 'The photo didn’t upload. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-1.5">
      <label
        className={clsx(
          secondaryButton,
          'cursor-pointer',
          busy && 'pointer-events-none opacity-60'
        )}
      >
        {busy ? (
          <Loader2 size={16} className="animate-spin" aria-hidden />
        ) : (
          <ImageUp size={16} aria-hidden />
        )}
        {label}
        <input
          type="file"
          accept={UPLOAD_CONTENT_TYPES.join(',')}
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) upload(file)
          }}
        />
      </label>
      {problem && <p className="text-sm text-red-400">{problem}</p>}
    </div>
  )
}
