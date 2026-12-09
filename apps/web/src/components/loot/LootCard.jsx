'use client'

import Link from 'next/link'
import { useEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { LootCountdown } from './LootCountdown'
import { LootMedia } from './LootMedia'
import { LootActions } from './LootActions'
import { useLootMedia, useTrackLootView } from '@/hooks/use-loot'
import { useCountersFor, useLiveCounters } from '@/hooks/use-realtime'
import { useGeoStore } from '@/hooks/use-geo'
import clsx from 'clsx'
import { BadgeCheck, Flame, MapPin } from 'lucide-react'
import { formatDistance } from '@loot/shared/geo'
import {
  LIVE_LOOT_STATUSES,
  categoryLabel,
  compactNumber,
  formatPrice,
  stockLabel,
} from '@loot/shared/models'
import { getSimilarLoot, queryKeys } from '@loot/shared/api'

export function LootCard({ item, source }) {
  const cardRef = useRef(null)
  const trackView = useTrackLootView()

  // Hydrate signed media URLs lazily — only when the card scrolls into view
  const { data: media } = useLootMedia(item.id)
  const primary = media?.urls?.[0]

  // Fire `trackLootView` once per card per session as it enters viewport
  useEffect(() => {
    if (!cardRef.current) return
    let fired = false
    const obs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!fired && e.intersectionRatio > 0.5) {
            fired = true
            trackView.mutate({ lootId: item.id, source })
            obs.disconnect()
            break
          }
        }
      },
      { threshold: [0, 0.5, 1] }
    )
    obs.observe(cardRef.current)
    return () => obs.disconnect()
  }, [item.id, source, trackView])

  // Pushed while FeedList watches this card: the status can move on (trending, sold out, ended).
  const status = useCountersFor(item.id)?.status ?? item.status
  const isTrending = status === 'trending' || item.trendingScore > 1.5

  return (
    <article
      ref={cardRef}
      className="overflow-hidden rounded-[20px] bg-[var(--surface,_#161618)] shadow-[0_2px_30px_-12px_rgba(0,0,0,0.6)] ring-1 ring-white/5"
    >
      <div className="relative">
        <Link href={`/loot/${item.id}`} className="block">
          <LootMedia
            url={primary?.url ?? null}
            thumbnailUrl={primary?.thumbnailUrl ?? null}
            mediaType={item.primaryMediaType}
            alt={item.title}
          />
        </Link>

        {/* overlay: countdown + distance */}
        <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between">
          <LootCountdown expiryAt={item.expiryAt} />
          {item.distanceKm != null && (
            <span className="inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 text-[11px] font-medium text-white backdrop-blur">
              <MapPin size={12} aria-hidden />
              {formatDistance(item.distanceKm)}
            </span>
          )}
        </div>

        {isTrending && (
          <span className="pointer-events-none absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-gradient-to-br from-[var(--accent,_#ff4d6d)] to-[var(--accent-2,_#c4ff3b)] px-2.5 py-1 text-[11px] font-bold text-black">
            <Flame size={12} aria-hidden />
            Trending
          </span>
        )}
        {item.boost && (
          <span className="pointer-events-none absolute right-3 bottom-3 rounded-full bg-black/60 px-2 py-1 text-[11px] font-medium text-white/85 backdrop-blur">
            Promoted
          </span>
        )}
      </div>

      <div className="space-y-3 p-4">
        <Link href={`/loot/${item.id}`} className="block">
          <h3 className="text-lg leading-tight font-semibold text-balance text-white">
            {item.title}
          </h3>
        </Link>

        <LootOffer loot={item} />

        <LootMeta item={item} />

        <LootActions
          lootId={item.id}
          viewer={item.viewer}
          disabled={!LIVE_LOOT_STATUSES.includes(status)}
        />
      </div>
    </article>
  )
}

export function LootCardSkeleton({ className }) {
  return (
    <div
      className={clsx(
        'animate-pulse overflow-hidden rounded-[20px] bg-[var(--surface,_#161618)] ring-1 ring-white/5',
        className
      )}
    >
      <div className="aspect-[4/5] w-full bg-zinc-800/60" />
      <div className="space-y-3 p-4">
        <div className="h-5 w-3/4 rounded bg-zinc-800/60" />
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-full bg-zinc-800/60" />
          <div className="h-3 w-1/3 rounded bg-zinc-800/60" />
        </div>
      </div>
    </div>
  )
}

/** Offer text, price (original struck through) and stock left. Renders nothing when there's none. */
export function LootOffer({ loot }) {
  const remaining = useCountersFor(loot.id)?.remainingQuantity ?? loot.remainingQuantity
  const price = formatPrice(loot.offerPrice, loot.currency)
  const original =
    loot.originalPrice != null && loot.originalPrice !== loot.offerPrice
      ? formatPrice(loot.originalPrice, loot.currency)
      : null
  const stock = stockLabel(remaining)
  if (!loot.offerText && !price && !stock) return null

  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
      {loot.offerText && (
        <span className="font-semibold text-[var(--accent,_#ff4d6d)]">{loot.offerText}</span>
      )}
      {price && <span className="font-semibold text-white">{price}</span>}
      {original && <span className="text-white/40 line-through">{original}</span>}
      {stock && (
        <span
          className={clsx(
            'ml-auto text-xs',
            remaining <= 5 ? 'text-[var(--urgency-amber,_#f5b300)]' : 'text-white/55'
          )}
        >
          {stock}
        </span>
      )}
    </div>
  )
}

/**
 * Views, saves and claims on the loot page. Saves and claims stay live: pushed while connected,
 * polled while not.
 * @param {{ loot: import('@loot/shared').Loot }} props
 */
export function LootStats({ loot }) {
  const live = useLiveCounters(loot.id)
  return (
    <div className="grid grid-cols-3 gap-2 text-center text-xs text-white/60">
      <Stat label="Views" value={compactNumber(loot.viewCount)} />
      <Stat label="Saves" value={compactNumber(live?.saveCount ?? loot.saveCount)} />
      <Stat label="Claims" value={compactNumber(live?.claimCount ?? loot.claimCount)} />
    </div>
  )
}

function Stat({ label, value }) {
  return (
    <div className="rounded-xl bg-white/5 p-3">
      <div className="text-base font-semibold text-white">{value}</div>
      <div className="mt-0.5 text-[10px] tracking-wide text-white/45 uppercase">{label}</div>
    </div>
  )
}

/**
 * "More like this nearby" under a loot (getSimilarLoot): live loot close to it that's most like it. Distances are
 * from the visitor's saved area or last location; this page never asks for the location itself, so a visitor
 * opening a shared link sees no prompt (without one, cards show no distance).
 */
export function MoreLikeThis({ lootId }) {
  const { hydrated, hydrate, area, gps } = useGeoStore()
  useEffect(() => {
    if (!hydrated) return hydrate()
  }, [hydrated, hydrate])
  const at = area ? { lat: area.latitude, lng: area.longitude } : gps
  const { data } = useQuery({
    queryKey: [
      ...queryKeys.loot.similar(lootId),
      at?.lat.toFixed(3) ?? null,
      at?.lng.toFixed(3) ?? null,
    ],
    queryFn: () => getSimilarLoot({ lootId, latitude: at?.lat, longitude: at?.lng }),
    enabled: hydrated,
  })
  if (!data?.items.length) return null
  return (
    <section aria-labelledby="more-like-this" className="space-y-3 pt-2">
      <h2
        id="more-like-this"
        className="text-sm font-semibold tracking-wide text-white/60 uppercase"
      >
        More like this nearby
      </h2>
      <div className="space-y-4">
        {data.items.map((item) => (
          <LootCard
            key={item.id}
            item={at ? item : { ...item, distanceKm: null }}
            source="similar"
          />
        ))}
      </div>
    </section>
  )
}

function LootMeta({ item }) {
  return (
    <div className="flex items-center gap-2.5">
      <Link
        href={`/business/${item.businessId}`}
        className="flex h-8 w-8 shrink-0 overflow-hidden rounded-full bg-white/5 ring-1 ring-white/10"
      >
        {item.businessLogo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.businessLogo}
            alt={item.businessName}
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="flex h-full w-full items-center justify-center text-[11px] font-semibold text-white/70">
            {item.businessName.slice(0, 2).toUpperCase()}
          </span>
        )}
      </Link>
      <div className="flex min-w-0 flex-col leading-tight">
        <Link
          href={`/business/${item.businessId}`}
          className="flex items-center gap-1 truncate text-sm font-medium text-white"
        >
          <span className="truncate">@{item.businessUsername || item.businessName}</span>
          {item.businessVerified && (
            <BadgeCheck
              size={14}
              className="shrink-0 text-[var(--accent,_#ff4d6d)]"
              aria-label="Verified business"
            />
          )}
        </Link>
        <span className={clsx('truncate text-[11px] text-white/55')}>
          {[
            item.category && categoryLabel(item.category),
            formatDistance(item.distanceKm),
            claimsLabel(item.claimCount),
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </div>
    </div>
  )
}

function claimsLabel(count) {
  if (!count) return ''
  if (count < 1000) return `${count} claims`
  return `${(count / 1000).toFixed(1)}k claims`
}
