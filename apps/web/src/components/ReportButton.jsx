'use client'

import { useId, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { reportContent } from '@loot/shared/api'
import { REPORT_REASONS, reportReasonLabel } from '@loot/shared/models'
import { Flag, Loader2 } from 'lucide-react'
import clsx from 'clsx'

/**
 * "Report this loot" / "Report this business": opens a short form in place (a reason, an optional note)
 * and sends it to the Loot team. For signed-in visitors who don't own it.
 * @param {{ targetType: 'loot' | 'business', targetId: string }} props
 */
export function ReportButton({ targetType, targetId }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState(null)
  const [note, setNote] = useState('')
  const formId = useId()
  const send = useMutation({
    mutationFn: () =>
      reportContent({ targetType, targetId, reason, note: note.trim() || undefined }),
  })
  const what = targetType === 'loot' ? 'loot' : 'business'

  if (send.isSuccess) {
    return (
      <p role="status" className="text-sm text-white/65">
        Thanks. The Loot team will look at this {what}.
      </p>
    )
  }
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 text-xs text-white/50 underline-offset-2 hover:text-white/80 hover:underline"
      >
        <Flag size={12} aria-hidden />
        Report this {what}
      </button>
    )
  }

  return (
    <form
      id={formId}
      onSubmit={(e) => {
        e.preventDefault()
        if (reason) send.mutate()
      }}
      className="space-y-3 rounded-2xl bg-white/5 p-4"
    >
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-semibold text-white">
          What&apos;s wrong with this {what}?
        </legend>
        <div className="flex flex-wrap gap-2">
          {REPORT_REASONS.map((value) => (
            <label
              key={value}
              className={clsx(
                'cursor-pointer rounded-full border px-3 py-1.5 text-sm transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-white/60',
                reason === value
                  ? 'border-[var(--accent,_#ff4d6d)] bg-[var(--accent,_#ff4d6d)]/15 text-white'
                  : 'border-white/15 text-white/75 hover:bg-white/5'
              )}
            >
              <input
                type="radio"
                name={`${formId}-reason`}
                value={value}
                checked={reason === value}
                onChange={() => setReason(value)}
                className="sr-only"
              />
              {reportReasonLabel(value)}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block space-y-1 text-sm">
        <span className="text-white/65">Anything else? (optional)</span>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
          rows={2}
          className="w-full rounded-xl bg-black/30 px-3 py-2 text-white ring-1 ring-white/10 outline-none focus:ring-white/40"
        />
      </label>
      {send.error && (
        <p role="alert" className="text-sm text-red-300">
          {send.error.message}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!reason || send.isPending}
          className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-black disabled:opacity-50"
        >
          {send.isPending && <Loader2 size={14} className="animate-spin" aria-hidden />}
          Send report
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-full px-4 py-2 text-sm text-white/70 hover:bg-white/5"
        >
          Cancel
        </button>
      </div>
    </form>
  )
}
