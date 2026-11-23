'use client'

// Redeem a customer's code by typing it, as on the app's Redeem tab. Each code works once and
// only at the business that issued the loot.

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Loader2 } from 'lucide-react'
import { ApiError } from '@loot/shared'
import { RedeemBody } from '@loot/shared/schemas'
import { redeemCode } from '@loot/shared/api'
import { useAuthStore } from '@/stores/auth'
import { Field, FormFailure, inputClass, primaryButton } from '@/components/pro/form'

/** The API's message, plus when an already-used code was redeemed. */
function failureMessage(err) {
  if (!(err instanceof Error)) return 'Something went wrong, please try again'
  const usedAt = err instanceof ApiError ? err.details?.usedAt : null
  if (usedAt) {
    const when = new Date(usedAt).toLocaleString(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    })
    return `${err.message} (${when}).`
  }
  return err.message
}

export default function RedeemPage() {
  const businessId = useAuthStore((s) => s.profile?.businessId)
  const qc = useQueryClient()
  const [code, setCode] = useState('')
  const valid = RedeemBody.safeParse({ code }).success

  const redeem = useMutation({
    mutationFn: () => redeemCode({ code }),
    onSuccess: () => {
      setCode('')
      qc.invalidateQueries({ queryKey: ['business'] })
    },
  })

  if (!businessId) {
    return (
      <div className="max-w-xl space-y-4">
        <h1 className="text-2xl font-bold text-white">Redeem a code</h1>
        <p className="text-sm text-white/65">
          Set up your business and its first location to post loot to people nearby.
        </p>
        <Link href="/pro/setup" className={primaryButton}>
          Set up your business
        </Link>
      </div>
    )
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (valid && !redeem.isPending) redeem.mutate()
      }}
      className="max-w-xl space-y-5"
    >
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-white">Redeem a code</h1>
        <p className="text-sm text-white/55">
          Type the code on the customer&apos;s screen. Each code works once, only at your business.
        </p>
      </header>

      <Field id="code" label="Code">
        <input
          id="code"
          value={code}
          onChange={(e) => {
            setCode(e.target.value.toUpperCase())
            if (redeem.isSuccess || redeem.isError) redeem.reset()
          }}
          autoCapitalize="characters"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          placeholder="LOOT-7Q3XAB"
          className={`${inputClass} font-mono text-lg tracking-widest`}
        />
      </Field>

      <button
        type="submit"
        disabled={!valid || redeem.isPending}
        className={`${primaryButton} w-full`}
      >
        {redeem.isPending && <Loader2 size={16} className="animate-spin" aria-hidden />}
        Redeem
      </button>

      {redeem.isError && <FormFailure message={failureMessage(redeem.error)} />}

      {redeem.isSuccess && (
        <div
          role="status"
          className="space-y-1 rounded-2xl bg-emerald-500/10 p-5 text-center ring-1 ring-emerald-400/60"
        >
          <p className="flex items-center justify-center gap-2 text-xl font-black text-emerald-300">
            <CheckCircle2 size={22} aria-hidden /> Redeemed
          </p>
          <p className="text-white">{redeem.data.loot.title}</p>
          <p className="font-mono text-lg font-black tracking-widest text-white">
            {redeem.data.redemption.code}
          </p>
          <p className="text-sm text-white/55">
            {redeem.data.loot.offerText ? `${redeem.data.loot.offerText} · ` : ''}
            {redeem.data.loot.claimCount} claimed so far
          </p>
        </div>
      )}
    </form>
  )
}
