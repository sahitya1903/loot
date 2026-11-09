'use client'

import { useEffect, useRef } from 'react'
import { LootCard, LootCardSkeleton } from '@/components/loot/LootCard'
import { Compass } from 'lucide-react'

export function FeedList({ items, source, isLoading, hasMore, onLoadMore, emptyTitle, emptyBody }) {
  const sentinelRef = useRef(null)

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
