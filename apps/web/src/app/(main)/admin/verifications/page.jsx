'use client'

// The verification queue (Loot admins only): businesses asking for the verified badge, oldest first.
// Check the number on the government portal, and that its registered name matches the business, then
// approve, or reject with a reason the business sees.

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getVerificationQueue, queryKeys, reviewVerification } from '@loot/shared/api'
import { categoryLabel, registrationTypeLabel } from '@loot/shared/models'
import { ExternalLink, Loader2 } from 'lucide-react'
import { useAuthStore } from '@/stores/auth'

/** Where each kind of number can be looked up. Shop licences are per state: no single portal. */
const LOOKUP = {
  gstin: 'https://services.gst.gov.in/services/searchtp',
  udyam: 'https://udyamregistration.gov.in/Udyam_Verify.aspx',
  fssai: 'https://foscos.fssai.gov.in/',
}

const when = (iso) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

const button =
  'inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-50'

function VerificationItem({ item }) {
  const qc = useQueryClient()
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const review = useMutation({
    mutationFn: (body) => reviewVerification({ businessId: item.businessId, ...body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.admin.verifications() }),
  })
  const busy = review.isPending

  return (
    <li className="space-y-3 rounded-2xl bg-[var(--surface,_#161618)] p-4 ring-1 ring-white/5">
      <div className="flex gap-3">
        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full bg-white/10">
          {item.logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.logo} alt="" className="h-full w-full object-cover" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="font-semibold text-white">
            <Link href={`/business/${item.businessId}`} className="hover:underline">
              {item.businessName}
            </Link>
          </h2>
          <p className="text-sm text-white/55">
            @{item.username} · {categoryLabel(item.category)} · joined {when(item.createdAt)}
          </p>
          {item.addresses.map((address) => (
            <p key={address} className="text-sm text-white/70">
              {address}
            </p>
          ))}
        </div>
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-white/45">{registrationTypeLabel(item.registrationType)}</dt>
        <dd className="flex flex-wrap items-center gap-2 font-mono text-white">
          {item.registrationNumber}
          {LOOKUP[item.registrationType] && (
            <a
              href={LOOKUP[item.registrationType]}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-sans text-xs text-sky-300 hover:underline"
            >
              Look it up <ExternalLink size={12} aria-hidden />
            </a>
          )}
        </dd>
        <dt className="text-white/45">Asked</dt>
        <dd className="text-white/75">{when(item.requestedAt)}</dd>
        {item.note && (
          <>
            <dt className="text-white/45">Note</dt>
            <dd className="text-white/75">“{item.note}”</dd>
          </>
        )}
      </dl>

      {review.error && (
        <p role="alert" className="text-sm text-red-300">
          {review.error.message}
        </p>
      )}
      {rejecting ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (reason.trim()) review.mutate({ action: 'reject', reason: reason.trim() })
          }}
        >
          <label htmlFor={`reason-${item.businessId}`} className="text-sm text-white/70">
            Why? The business sees this.
          </label>
          <input
            id={`reason-${item.businessId}`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={300}
            placeholder="The registered name doesn't match"
            className="w-full rounded-xl bg-white/5 px-3 py-2 text-sm text-white ring-1 ring-white/10 outline-none focus:ring-white/30"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy || !reason.trim()}
              className={`${button} bg-white text-black`}
            >
              {busy && <Loader2 size={14} className="animate-spin" aria-hidden />}
              Reject
            </button>
            <button
              type="button"
              onClick={() => setRejecting(false)}
              className={`${button} border border-white/15 text-white hover:bg-white/5`}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => review.mutate({ action: 'approve' })}
            className={`${button} bg-white text-black`}
          >
            {busy && <Loader2 size={14} className="animate-spin" aria-hidden />}
            Verify
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setRejecting(true)}
            className={`${button} border border-white/15 text-white hover:bg-white/5`}
          >
            Reject…
          </button>
        </div>
      )}
    </li>
  )
}

export default function AdminVerificationsPage() {
  const isAdmin = useAuthStore((s) => s.profile?.isAdmin)
  const queue = useQuery({
    queryKey: queryKeys.admin.verifications(),
    queryFn: getVerificationQueue,
    enabled: !!isAdmin,
  })

  if (!isAdmin) {
    return <p className="text-sm text-white/65">This page is for the Loot team.</p>
  }

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-white">Verifications</h1>
        <p className="text-sm text-white/55">
          Look up each number and check the registered name matches the business before you verify
          it.
        </p>
      </header>

      {queue.isLoading ? (
        <div className="h-40 animate-pulse rounded-2xl bg-zinc-800/60" />
      ) : queue.error ? (
        <p role="alert" className="text-sm text-red-300">
          {queue.error.message}
        </p>
      ) : queue.data.items.length === 0 ? (
        <p className="text-sm text-white/65">No businesses waiting.</p>
      ) : (
        <ul className="space-y-3">
          {queue.data.items.map((item) => (
            <VerificationItem key={item.businessId} item={item} />
          ))}
        </ul>
      )}
    </div>
  )
}
