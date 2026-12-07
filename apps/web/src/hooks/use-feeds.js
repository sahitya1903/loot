'use client'

// TanStack Query hooks for the four feeds and search. Coordinates are { lat, lng } from useGeo.

import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import {
  getFollowingFeed,
  getFreshFeed,
  getNearbyFeed,
  getTrendingFeed,
  queryKeys,
  searchLoot,
} from '@loot/shared/api'
import { SEARCH_MIN_LENGTH } from '@loot/shared/models'

/** Live loot near `coords` matching `text` (one page). Off until the text is long enough. */
export function useLootSearch({ text, coords, radiusKm }) {
  const q = text.trim()
  return useQuery({
    queryKey: queryKeys.feed.search(q.toLowerCase(), coords?.lat ?? 0, coords?.lng ?? 0, radiusKm),
    enabled: !!coords && q.length >= SEARCH_MIN_LENGTH,
    queryFn: () => searchLoot({ q, latitude: coords.lat, longitude: coords.lng, radiusKm }),
    staleTime: 30_000,
    placeholderData: (previous) => previous,
  })
}

/**
 * Infinite-scroll Nearby feed. Disabled until coords are available so we never
 * fire a query without geo.
 */
export function useNearbyFeed({ coords, radiusKm = 5, category, enabled = true, limit = 20 }) {
  return useInfiniteQuery({
    queryKey: [
      ...queryKeys.feed.nearby(coords?.lat ?? 0, coords?.lng ?? 0, radiusKm, category),
      limit,
    ],
    enabled: !!coords && enabled,
    initialPageParam: null,
    queryFn: ({ pageParam }) =>
      getNearbyFeed({
        latitude: coords.lat,
        longitude: coords.lng,
        radiusKm,
        category,
        cursor: pageParam ?? undefined,
        limit,
      }),
    getNextPageParam: (last) => last?.cursor ?? null,
    staleTime: 30_000, // 30s — this feed moves fast
    refetchOnWindowFocus: true,
  })
}

export function useFollowingFeed(userId) {
  return useInfiniteQuery({
    queryKey: queryKeys.feed.following(userId ?? 'anon'),
    enabled: !!userId,
    initialPageParam: null,
    queryFn: ({ pageParam }) => getFollowingFeed({ cursor: pageParam ?? undefined, limit: 20 }),
    getNextPageParam: (last) => last?.cursor ?? null,
    staleTime: 60_000,
  })
}

// One page of what's hot nearby. Trending scores move every few minutes, so this list is
// refetched rather than paged.
export function useTrendingFeed(coords, category) {
  return useQuery({
    queryKey: queryKeys.feed.trending(coords?.lat ?? 0, coords?.lng ?? 0, null, category),
    enabled: !!coords,
    queryFn: () =>
      getTrendingFeed({
        latitude: coords.lat,
        longitude: coords.lng,
        category,
        limit: 20,
      }),
    staleTime: 60_000,
  })
}

export function useFreshFeed(coords, radiusKm = 5, category) {
  return useQuery({
    queryKey: queryKeys.feed.fresh(coords?.lat ?? 0, coords?.lng ?? 0, radiusKm, category),
    enabled: !!coords,
    queryFn: () =>
      getFreshFeed({
        latitude: coords.lat,
        longitude: coords.lng,
        radiusKm,
        category,
        limit: 20,
      }),
    staleTime: 30_000,
  })
}
