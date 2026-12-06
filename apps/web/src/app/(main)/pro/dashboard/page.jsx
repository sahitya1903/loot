'use client'

// A business's own loot by status (Live, Drafts, Expired, Archived), with publish, archive and boost.
// Same lists as the app's My loot tab. Rows are compact, not feed cards: feed cards record views,
// and an owner checking their own loot shouldn't count as one.

import { useState } from 'react'
import Link from 'next/link'
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus, Rocket } from 'lucide-react'
import clsx from 'clsx'
import {
  archiveLoot,
  getBusinessLoot,
  publishLoot,
  queryKeys,
  spendBoostCredit,
} from '@loot/shared/api'
import {
  BOOST_CREDIT_HOURS,
  BOOST_PACKS,
  boostFits,
  formatRupees,
  isLootEditable,
  statusLabel,
  stockLabel,
} from '@loot/shared/models'
import { useBilling, useBillingChanged, usePurchase } from '@/hooks/use-billing'
import { useAuthStore } from '@/stores/auth'
import { LootCountdown } from '@/components/loot/LootCountdown'
import { SetUpBusinessPrompt } from '@/components/pro/form'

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
  const [boosting, setBoosting] = useState(null)
  const filter = FILTERS.find((f) => f.status === status)
  const billing = useBilling(!!businessId).data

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

  if (!businessId) return <SetUpBusinessPrompt title="My loot" />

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

      {billing && <PlanLine billing={billing} />}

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
            <LootRow
              key={item.id}
              item={item}
              panel={
                boosting === item.id && billing ? (
                  <BoostPanel item={item} billing={billing} onClose={() => setBoosting(null)} />
                ) : null
              }
            >
              {isLootEditable(item) && (
                <Link href={`/pro/edit/${item.id}`} className={secondaryButton}>
                  Edit
                </Link>
              )}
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
                <>
                  <button
                    type="button"
                    aria-expanded={boosting === item.id}
                    onClick={() => setBoosting(boosting === item.id ? null : item.id)}
                    className={secondaryButton}
                  >
                    <Rocket size={14} aria-hidden /> Boost
                  </button>
                  <button
                    type="button"
                    onClick={() => confirmArchive(item)}
                    disabled={archive.isPending && archive.variables === item.id}
                    className={secondaryButton}
                  >
                    Archive
                  </button>
                </>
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

const timeLabel = (iso) =>
  new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })

/** "Free plan: 2 of 3 live loot" or "Pro until 9 Jan 2027 · 2 boost credits", with a link to Plans. */
function PlanLine({ billing }) {
  const pro = billing.tier === 'pro'
  return (
    <p className="text-sm text-white/60">
      {pro
        ? `Pro until ${new Date(billing.proUntil).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} · ${billing.boostCredits} boost credit${billing.boostCredits === 1 ? '' : 's'} left`
        : `Free plan: ${billing.liveLoot} of ${billing.limits.liveLoot} live loot`}
      {' · '}
      <Link href="/pro/plans" className="font-semibold text-white hover:underline">
        {pro ? 'Plans' : 'Get Pro'}
      </Link>
    </p>
  )
}

/** Boost one live loot: a Pro credit, or a paid pack that fits before the loot ends. */
function BoostPanel({ item, billing, onClose }) {
  const purchase = usePurchase()
  const changed = useBillingChanged()
  const credit = useMutation({
    mutationFn: () => spendBoostCredit({ lootId: item.id }),
    onSuccess: ({ billing: next }) => {
      changed(next)
      onClose()
    },
  })
  const packs = BOOST_PACKS.filter((pack) => boostFits(pack, item.expiryAt))
  const busy = purchase.isPending || credit.isPending
  const failure = purchase.error ?? credit.error

  return (
    <div className="space-y-3 border-t border-white/5 pt-3">
      <p className="text-sm text-white/65">
        Boosted loot moves up in nearby feeds and shows as Promoted.
        {billing.boostCredits > 0 && ` A credit boosts it for ${BOOST_CREDIT_HOURS} hours.`} A boost
        ends when the loot does.
      </p>
      <div className="flex flex-wrap gap-2">
        {billing.boostCredits > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => credit.mutate()}
            className={primaryButton}
          >
            {credit.isPending && <Loader2 size={14} className="animate-spin" aria-hidden />}
            Use a credit ({billing.boostCredits} left)
          </button>
        )}
        {billing.checkout.enabled &&
          packs.map((pack) => (
            <button
              key={pack.productId}
              type="button"
              disabled={busy}
              onClick={() =>
                purchase.mutate(
                  { productId: pack.productId, lootId: item.id },
                  { onSuccess: (paid) => paid && onClose() }
                )
              }
              className={secondaryButton}
            >
              {purchase.isPending && purchase.variables?.productId === pack.productId && (
                <Loader2 size={14} className="animate-spin" aria-hidden />
              )}
              {pack.label} · {formatRupees(pack.pricePaise)}
            </button>
          ))}
      </div>
      {billing.checkout.enabled && packs.length === 0 && billing.boostCredits === 0 && (
        <p className="text-sm text-white/55">This loot ends too soon for a paid boost.</p>
      )}
      {!billing.checkout.enabled && billing.boostCredits === 0 && (
        <p className="text-sm text-white/55">Payments aren&apos;t set up yet.</p>
      )}
      {failure && (
        <p role="alert" className="text-sm text-red-300">
          {failure.message}
        </p>
      )}
    </div>
  )
}

function LootRow({ item, panel, children }) {
  const live = LIVE.includes(item.status)
  const stock = stockLabel(item.remainingQuantity)
  return (
    <li className="space-y-3 rounded-2xl bg-[var(--surface,_#161618)] p-4 ring-1 ring-white/5">
      <div className="flex items-center gap-3">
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
            {live && item.boost && (
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-white/80">
                Boosted until {timeLabel(item.boost.endsAt)}
              </span>
            )}
            {item.hiddenAt && (
              <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-semibold text-red-200">
                Hidden after reports, under review
              </span>
            )}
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
        <div className="flex shrink-0 flex-col gap-2 sm:flex-row">{children}</div>
      </div>
      {panel}
    </li>
  )
}
