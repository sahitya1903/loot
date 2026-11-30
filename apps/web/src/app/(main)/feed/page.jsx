'use client'

import { useState, useMemo } from 'react'
import { FeedTabs } from '@/components/feed/FeedTabs'
import { FeedList, NewNearbyBanner } from '@/components/feed/FeedList'
import { LocationBar, NeedsLocation } from '@/components/feed/LocationBar'
import { useGeo } from '@/hooks/use-geo'
import { useFollowingFeed, useFreshFeed, useNearbyFeed, useTrendingFeed } from '@/hooks/use-feeds'
import { useAuthStore } from '@/stores/auth'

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
