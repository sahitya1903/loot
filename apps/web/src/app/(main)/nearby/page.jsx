'use client'

import Link from 'next/link'
import { Map as MapIcon } from 'lucide-react'
import { FeedList, NewNearbyBanner } from '@/components/feed/FeedList'
import { LocationBar, NeedsLocation } from '@/components/feed/LocationBar'
import { useGeo } from '@/hooks/use-geo'
import { useNearbyFeed } from '@/hooks/use-feeds'
import { useState } from 'react'
import { LOOT_CATEGORIES, categoryLabel } from '@loot/shared/models'
import clsx from 'clsx'

export default function NearbyPage() {
  const { coords, label, radiusKm, needsArea } = useGeo()
  const [category, setCategory] = useState(undefined)

  const q = useNearbyFeed({ coords, category, radiusKm })
  const items = q.data?.pages.flatMap((p) => p.items) ?? []

  if (needsArea) return <NeedsLocation />

  return (
    <div className="space-y-4">
      <header className="flex items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-white">Nearby</h1>
          <p className="text-sm text-white/55">
            What&apos;s dropping within {radiusKm} km right now.
          </p>
        </div>
        <Link
          href="/map"
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-sm text-white hover:bg-white/5"
        >
          <MapIcon size={14} aria-hidden />
          Map
        </Link>
      </header>

      <LocationBar label={label} />
      <NewNearbyBanner coords={coords} radiusKm={radiusKm} />

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0">
        <Chip active={!category} onClick={() => setCategory(undefined)}>
          All
        </Chip>
        {LOOT_CATEGORIES.map((c) => (
          <Chip key={c} active={category === c} onClick={() => setCategory(c)}>
            {categoryLabel(c)}
          </Chip>
        ))}
      </div>

      <FeedList
        items={items}
        source="nearby"
        isLoading={q.isLoading}
        hasMore={q.hasNextPage}
        onLoadMore={() => q.fetchNextPage()}
      />
    </div>
  )
}

function Chip({ active, children, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        'shrink-0 rounded-full px-3 py-1 text-xs font-medium capitalize transition',
        active ? 'bg-white text-black' : 'bg-white/5 text-white/70 hover:bg-white/10'
      )}
    >
      {children}
    </button>
  )
}
