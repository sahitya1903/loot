'use client'

// A business's own loot by status (Live, Drafts, Expired, Archived), with publish and archive.
// Same lists as the app's My loot tab. Rows are compact, not feed cards: feed cards record views,
// and an owner checking their own loot shouldn't count as one.

import { useState } from 'react'
import Link from 'next/link'
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus } from 'lucide-react'
import clsx from 'clsx'
import { archiveLoot, getBusinessLoot, publishLoot, queryKeys } from '@loot/shared/api'
import { statusLabel, stockLabel } from '@loot/shared/models'
import { useAuthStore } from '@/stores/auth'
import { LootCountdown } from '@/components/loot/LootCountdown'

const FILTERS = [
  { status: 'all_active', label: 'Live', empty: 'No live loot. Drop something for people nearby.' },
  { status: 'draft', label: 'Drafts', empty: 'No drafts.' },
  { status: 'expired', label: 'Expired', empty: 'Nothing has expired yet.' },
  { status: 'archived', label: 'Archived', empty: 'Nothing archived.' },
]

const LIVE = ['active', 'trending', 'expiring']

const primaryButton =
  'inline-flex items-center justify-center gap-1.5 rounded-full bg-[var(--accent-2,_#c4ff3b)] px-4 py-2 text-sm font-semibold text-black disabled:opacity-60'
const secondaryButton =
  'inline-flex items-center justify-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60'

export default function DashboardPage() {
  const businessId = useAuthStore((s) => s.profile?.businessId)
  const qc = useQueryClient()
  const [status, setStatus] = useState('all_active')
  const filter = FILTERS.find((f) => f.status === status)

  const list = useInfiniteQuery({
    queryKey: queryKeys.business.loots(businessId, status),
    enabled: !!businessId,
    initialPageParam: null,
    queryFn: ({ pageParam }) =>
      getBusinessLoot({ businessId, status, cursor: pageParam ?? undefined, limit: 20 }),
    getNextPageParam: (last) => last?.cursor ?? null,
  })
  const items = list.data?.pages.flatMap((p) => p.items) ?? []

  // Publishing or archiving moves loot between tabs and changes the public business page.
  const refreshAll = () => qc.invalidateQueries({ queryKey: ['business'] })
  const publish = useMutation({
    mutationFn: (lootId) => publishLoot({ lootId }),
    onSuccess: refreshAll,
  })
  const archive = useMutation({
    mutationFn: (lootId) => archiveLoot({ lootId }),
    onSuccess: refreshAll,
  })
  const failure = publish.error ?? archive.error

  const confirmArchive = (item) => {
    const ok = window.confirm(
      `Archive "${item.title}"? It disappears from feeds. Codes already issued stay valid.`
    )
    if (ok) archive.mutate(item.id)
  }

  if (!businessId) {
    return (
      <div className="max-w-xl space-y-4">
        <h1 className="text-2xl font-bold text-white">My loot</h1>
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
    <div className="max-w-2xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">My loot</h1>
          <Link href={`/business/${businessId}`} className="text-sm text-white/55 hover:text-white">
            View your business page
          </Link>
        </div>
        <Link href="/pro/create" className={primaryButton}>
          <Plus size={16} aria-hidden /> New loot
        </Link>
      </header>

      <div role="tablist" aria-label="Loot status" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.status}
            type="button"
            role="tab"
            aria-selected={status === f.status}
            onClick={() => setStatus(f.status)}
            className={clsx(
              'rounded-full px-3 py-1.5 text-sm ring-1 transition',
              status === f.status
                ? 'bg-[var(--accent-2,_#c4ff3b)] text-black ring-transparent'
                : 'bg-white/5 text-white/80 ring-white/10 hover:bg-white/10'
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      {failure && (
        <p role="alert" className="rounded-xl bg-red-500/10 p-3 text-sm text-red-300">
          {failure.message}
        </p>
      )}

      {list.isPending ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-white/5" />
          ))}
        </div>
      ) : list.isError ? (
        <div className="space-y-3 text-sm text-white/65">
          <p>Couldn&apos;t load your loot.</p>
          <button type="button" onClick={() => list.refetch()} className={secondaryButton}>
            Try again
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="space-y-3 rounded-2xl bg-white/5 p-6 text-center">
          <p className="text-sm text-white/65">{filter.empty}</p>
          <Link href="/pro/create" className={primaryButton}>
            Create loot
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <LootRow key={item.id} item={item}>
              {item.status === 'draft' ? (
                <button
                  type="button"
                  onClick={() => publish.mutate(item.id)}
                  disabled={publish.isPending && publish.variables === item.id}
                  className={primaryButton}
                >
                  {publish.isPending && publish.variables === item.id && (
                    <Loader2 size={14} className="animate-spin" aria-hidden />
                  )}
                  Publish now
                </button>
              ) : LIVE.includes(item.status) ? (
                <button
                  type="button"
                  onClick={() => confirmArchive(item)}
                  disabled={archive.isPending && archive.variables === item.id}
                  className={secondaryButton}
                >
                  Archive
                </button>
              ) : null}
            </LootRow>
          ))}
        </ul>
      )}

      {list.hasNextPage && (
        <button
          type="button"
          onClick={() => list.fetchNextPage()}
          disabled={list.isFetchingNextPage}
          className={clsx(secondaryButton, 'w-full')}
        >
          {list.isFetchingNextPage && <Loader2 size={14} className="animate-spin" aria-hidden />}
          Load more
        </button>
      )}
    </div>
  )
}

function LootRow({ item, children }) {
  const live = LIVE.includes(item.status)
  const stock = stockLabel(item.remainingQuantity)
  return (
    <li className="flex items-center gap-3 rounded-2xl bg-[var(--surface,_#161618)] p-4 ring-1 ring-white/5">
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={clsx(
              'rounded-full px-2 py-0.5 text-[11px] font-semibold',
              live
                ? 'bg-[var(--accent-2,_#c4ff3b)]/15 text-[var(--accent-2,_#c4ff3b)]'
                : 'bg-white/10 text-white/60'
            )}
          >
            {statusLabel(item.status)}
          </span>
          {live && <LootCountdown expiryAt={item.expiryAt} />}
        </div>
        <Link
          href={`/loot/${item.id}`}
          className="block truncate font-semibold text-white hover:underline"
        >
          {item.title}
        </Link>
        <p className="text-xs text-white/55">
          {item.branchName} · {item.claimCount} claimed · {item.saveCount} saved
          {stock && ` · ${stock}`}
        </p>
      </div>
      {children}
    </li>
  )
}
