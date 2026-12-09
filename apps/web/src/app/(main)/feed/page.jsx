'use client'

import { useMemo, useState } from 'react'
import { FeedList, NewNearbyBanner } from '@/components/feed/FeedList'
import { LocationBar, NeedsLocation } from '@/components/feed/LocationBar'
import { useGeo } from '@/hooks/use-geo'
import { useFollowingFeed, useFreshFeed, useNearbyFeed, useTrendingFeed } from '@/hooks/use-feeds'
import { useAuthStore } from '@/stores/auth'
import clsx from 'clsx'

const EMPTY_COPY = {
  following: {
    title: 'Follow some businesses',
    body: "You'll see new loot from businesses you follow here.",
  },
  trending: {
    title: 'Nothing trending nearby yet',
    body: 'Loot shows up here as people save, claim and share it. Check Nearby for everything live.',
  },
}

export default function FeedPage() {
  const [tab, setTab] = useState('nearby')
  const { coords, label, radiusKm, needsArea } = useGeo()
  const profile = useAuthStore((s) => s.profile)

  const nearby = useNearbyFeed({ coords, radiusKm, enabled: tab === 'nearby' })
  const following = useFollowingFeed(tab === 'following' ? (profile?.userId ?? null) : null)
  const trending = useTrendingFeed(tab === 'trending' ? coords : null)
  const fresh = useFreshFeed(tab === 'fresh' ? coords : null, radiusKm)

  const items = useMemo(() => {
    switch (tab) {
      case 'nearby':
        return nearby.data?.pages.flatMap((p) => p.items) ?? []
      case 'following':
        return following.data?.pages.flatMap((p) => p.items) ?? []
      case 'trending':
        return trending.data?.items ?? []
      case 'fresh':
        return fresh.data?.items ?? []
    }
  }, [tab, nearby.data, following.data, trending.data, fresh.data])

  const isLoading =
    (tab === 'nearby' && nearby.isLoading) ||
    (tab === 'following' && following.isLoading) ||
    (tab === 'trending' && trending.isLoading) ||
    (tab === 'fresh' && fresh.isLoading)

  const source = tab

  if (needsArea && tab !== 'following') {
    return (
      <div className="space-y-4">
        <FeedTabs active={tab} onChange={setTab} />
        <NeedsLocation />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <FeedTabs active={tab} onChange={setTab} />
      {tab !== 'following' && <LocationBar label={label} radiusKm={radiusKm} />}
      {(tab === 'nearby' || tab === 'fresh') && (
        <NewNearbyBanner coords={coords} radiusKm={radiusKm} />
      )}
      <FeedList
        items={items}
        source={source}
        isLoading={isLoading}
        hasMore={
          tab === 'nearby'
            ? nearby.hasNextPage
            : tab === 'following'
              ? following.hasNextPage
              : false
        }
        onLoadMore={() => {
          if (tab === 'nearby') nearby.fetchNextPage()
          else if (tab === 'following') following.fetchNextPage()
        }}
        emptyTitle={EMPTY_COPY[tab]?.title}
        emptyBody={EMPTY_COPY[tab]?.body}
      />
    </div>
  )
}

const TABS = [
  { key: 'nearby', label: 'Nearby' },
  { key: 'following', label: 'Following' },
  { key: 'trending', label: 'Trending' },
  { key: 'fresh', label: 'Fresh' },
]

function FeedTabs({ active, onChange }) {
  return (
    <div
      role="tablist"
      className="sticky top-0 z-10 -mx-4 flex gap-1 overflow-x-auto bg-[var(--bg,_#0c0c0e)]/95 px-4 py-2 backdrop-blur lg:mx-0 lg:px-0"
    >
      {TABS.map((t) => {
        const isActive = active === t.key
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(t.key)}
            className={clsx(
              'shrink-0 rounded-full px-4 py-1.5 text-sm font-medium transition-all',
              isActive
                ? 'bg-white text-black'
                : 'bg-white/5 text-white/70 hover:bg-white/10 hover:text-white'
            )}
          >
            {t.label}
          </button>
        )
      })}
    </div>
  )
}
