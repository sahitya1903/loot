'use client'

// The moderation queue (Loot admins only): loot, businesses and reviews with open reports, most reported
// first. A loot or review with REPORT_HIDE_THRESHOLD reports is already hidden; "Keep hidden" keeps it
// hidden, "Show it again" dismisses the reports. Admin access is granted with apps/api's `npm run admin`.

import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { getReportQueue, queryKeys, resolveReports } from '@loot/shared/api'
import { REPORT_HIDE_THRESHOLD, reportReasonLabel } from '@loot/shared/models'
import { Loader2 } from 'lucide-react'
import { useAuthStore } from '@/stores/auth'

const when = (iso) =>
  new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })

const button =
  'inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-50'

/** The two choices for each kind of report, as [action, label, primary]. */
function actionsFor(item) {
  if (item.targetType === 'business') {
    return [
      ['actioned', 'Handled', true],
      ['dismiss', 'Dismiss', false],
    ]
  }
  return item.hiddenAt
    ? [
        ['hide', 'Keep hidden', true],
        ['dismiss', 'Show it again', false],
      ]
    : [
        ['hide', `Hide ${item.targetType}`, true],
        ['dismiss', 'Dismiss', false],
      ]
}

function ReportedItem({ item }) {
  const qc = useQueryClient()
  const resolve = useMutation({
    mutationFn: (action) =>
      resolveReports({ targetType: item.targetType, targetId: item.targetId, action }),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.admin.reports() }),
  })
  const href = {
    business: `/business/${item.targetId}`,
    review: item.businessId && `/business/${item.businessId}`,
    loot: !item.hiddenAt && `/loot/${item.targetId}`,
  }[item.targetType]

  return (
    <li className="space-y-3 rounded-2xl bg-[var(--surface,_#161618)] p-4 ring-1 ring-white/5">
      <div className="flex gap-3">
        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-white/10">
          {item.imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.imageUrl} alt="" className="h-full w-full object-cover" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-white/75 uppercase">
              {item.targetType}
            </span>
            {item.hiddenAt && (
              <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-semibold text-red-200">
                Hidden {when(item.hiddenAt)}
              </span>
            )}
          </div>
          <h2 className="font-semibold text-white">
            {href ? (
              <Link href={href} className="hover:underline">
                {item.title}
              </Link>
            ) : (
              item.title
            )}
          </h2>
          {item.businessName && <p className="text-sm text-white/55">{item.businessName}</p>}
          {item.description && <p className="text-sm text-white/70">{item.description}</p>}
        </div>
      </div>

      <div>
        <h3 className="mb-1 text-sm font-semibold text-white">
          {item.openReports} open {item.openReports === 1 ? 'report' : 'reports'}
        </h3>
        <ul className="space-y-1 text-sm text-white/75">
          {item.reports.map((r, i) => (
            <li key={i}>
              <span className="font-medium text-white">{reportReasonLabel(r.reason)}</span>
              <span className="text-white/45"> · {when(r.createdAt)}</span>
              {r.note && <span className="block text-white/65">“{r.note}”</span>}
            </li>
          ))}
        </ul>
      </div>

      {resolve.error && (
        <p role="alert" className="text-sm text-red-300">
          {resolve.error.message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {actionsFor(item).map(([action, label, primary]) => (
          <button
            key={action}
            type="button"
            disabled={resolve.isPending}
            onClick={() => resolve.mutate(action)}
            className={
              primary
                ? `${button} bg-white text-black`
                : `${button} border border-white/15 text-white hover:bg-white/5`
            }
          >
            {resolve.isPending && resolve.variables === action && (
              <Loader2 size={14} className="animate-spin" aria-hidden />
            )}
            {label}
          </button>
        ))}
      </div>
    </li>
  )
}

export default function AdminReportsPage() {
  const isAdmin = useAuthStore((s) => s.profile?.isAdmin)
  const queue = useQuery({
    queryKey: queryKeys.admin.reports(),
    queryFn: getReportQueue,
    enabled: !!isAdmin,
  })

  if (!isAdmin) {
    return <p className="text-sm text-white/65">This page is for the Loot team.</p>
  }

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-white">Reports</h1>
        <p className="text-sm text-white/55">
          Live loot is hidden as soon as {REPORT_HIDE_THRESHOLD} people report it. Decide on each
          item below; the people who reported it aren&apos;t told.
        </p>
      </header>

      {queue.isLoading ? (
        <div className="h-40 animate-pulse rounded-2xl bg-zinc-800/60" />
      ) : queue.error ? (
        <p role="alert" className="text-sm text-red-300">
          {queue.error.message}
        </p>
      ) : queue.data.items.length === 0 ? (
        <p className="text-sm text-white/65">No open reports.</p>
      ) : (
        <ul className="space-y-3">
          {queue.data.items.map((item) => (
            <ReportedItem key={`${item.targetType}-${item.targetId}`} item={item} />
          ))}
        </ul>
      )}
    </div>
  )
}
