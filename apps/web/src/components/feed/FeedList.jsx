'use client'

import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { LootCard, LootCardSkeleton } from '@/components/loot/LootCard'
import { useWatchArea, useWatchLoot } from '@/hooks/use-realtime'
import { ArrowUp, Compass } from 'lucide-react'

export function FeedList({ items, source, isLoading, hasMore, onLoadMore, emptyTitle, emptyBody }) {
  const sentinelRef = useRef(null)
  // Live counters (stock, claims, status) for every card on screen.
  useWatchLoot(items.map((item) => item.id))

  useEffect(() => {
    if (!sentinelRef.current || !onLoadMore || !hasMore) return
    const obs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) onLoadMore()
      },
      { rootMargin: '600px 0px 0px 0px' }
    )
    obs.observe(sentinelRef.current)
    return () => obs.disconnect()
  }, [onLoadMore, hasMore])

  if (isLoading && items.length === 0) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <LootCardSkeleton key={i} />
        ))}
      </div>
    )
  }

  if (!isLoading && items.length === 0) {
    return <FeedEmpty title={emptyTitle} body={emptyBody} />
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item) => (
        <LootCard key={item.id} item={item} source={source} />
      ))}
      {hasMore && <div ref={sentinelRef} className="col-span-full h-10" />}
    </div>
  )
}

/**
 * "3 new loot nearby": loot that went live within the radius since the feed loaded. Tapping it
 * reloads the feeds and scrolls up to show it.
 * @param {{ coords: { lat: number, lng: number } | null, radiusKm: number }} props
 */
export function NewNearbyBanner({ coords, radiusKm }) {
  const queryClient = useQueryClient()
  const { nearbyNew, clearNearbyNew } = useWatchArea(coords, radiusKm)
  if (!nearbyNew.length) return null

  const show = () => {
    clearNearbyNew()
    queryClient.invalidateQueries({ queryKey: ['feed'] })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  return (
    <div className="sticky top-16 z-20 flex justify-center">
      <button
        type="button"
        onClick={show}
        className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent,_#ff4d6d)] px-4 py-2 text-sm font-semibold text-black shadow-lg hover:brightness-110"
      >
        <ArrowUp size={16} aria-hidden />
        {nearbyNew.length === 1 ? '1 new loot nearby' : `${nearbyNew.length} new loot nearby`}
      </button>
    </div>
  )
}

function FeedEmpty({
  title = 'Quiet around here',
  body = 'Try a wider radius or check the Trending tab.',
  action,
}) {
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center px-6 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-white/5">
        <Compass className="h-6 w-6 text-white/60" aria-hidden />
      </div>
      <h2 className="text-lg font-semibold text-white">{title}</h2>
      <p className="mt-1 max-w-sm text-sm text-white/60">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
