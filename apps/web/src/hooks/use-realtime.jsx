'use client'

// Socket.io for the website: live counters on loot cards and the loot page, "new loot nearby" on
// the feed, and redemption updates on Claims. The connection and what it watches live in
// `createRealtimeClient` from @loot/shared (the app uses the same); this file is the React side.
// Everything is an enhancement: pages load over REST, and without a provider (or while
// disconnected) components simply show what they loaded.

import { createContext, useContext, useEffect, useMemo, useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { io } from 'socket.io-client'
import { createRealtimeClient, validAccessToken } from '@loot/shared'
import { getLootCounters, queryKeys } from '@loot/shared/api'
import { API_URL } from '@/lib/api'

const OFFLINE_STATE = { connected: false, nearbyNew: [] }

/** Stands in when there's no provider: nothing is watched and nothing arrives. */
const OFFLINE = {
  subscribe: () => () => {},
  getState: () => OFFLINE_STATE,
  counters: () => undefined,
  watch() {},
  unwatch() {},
  watchArea() {},
  clearNearbyNew() {},
}

const RealtimeContext = createContext(OFFLINE)

/**
 * One connection for the signed-in pages and the public loot page. Anonymous visitors connect
 * too (counters are public); `userId` reconnects it when someone signs in or out, so redemption
 * updates reach the right account.
 * @param {{ enabled: boolean, userId?: string | null, children: React.ReactNode }} props
 */
export function RealtimeProvider({ enabled, userId = null, children }) {
  const queryClient = useQueryClient()
  const client = useMemo(
    () =>
      createRealtimeClient({
        io,
        url: API_URL,
        getToken: validAccessToken,
        onRedemption: (redemption) => {
          queryClient.setQueryData(queryKeys.loot.redemption(redemption.lootId), { redemption })
          queryClient.invalidateQueries({ queryKey: ['user'] })
        },
      }),
    [queryClient]
  )

  useEffect(() => {
    if (!enabled) return undefined
    client.connect()
    return () => client.disconnect()
  }, [enabled, userId, client])

  return <RealtimeContext.Provider value={client}>{children}</RealtimeContext.Provider>
}

function useRealtimeState(client) {
  return useSyncExternalStore(client.subscribe, client.getState, client.getState)
}

/** Watches these loot ids while the calling component is mounted. */
export function useWatchLoot(ids) {
  const client = useContext(RealtimeContext)
  const key = ids.join(',')
  useEffect(() => {
    const list = key ? key.split(',') : []
    client.watch(list)
    return () => client.unwatch(list)
  }, [client, key]) // `key` stands in for `ids`
}

/**
 * Newly live loot within `radiusKm` of `coords` ({ lat, lng } from useGeo), newest first.
 * @returns {{ nearbyNew: import('@loot/shared').LootFeedItem[], clearNearbyNew: () => void }}
 */
export function useWatchArea(coords, radiusKm) {
  const client = useContext(RealtimeContext)
  const { nearbyNew } = useRealtimeState(client)
  const latitude = coords?.lat
  const longitude = coords?.lng
  useEffect(() => {
    if (latitude != null && longitude != null) client.watchArea({ latitude, longitude, radiusKm })
  }, [client, latitude, longitude, radiusKm])
  return { nearbyNew, clearNearbyNew: client.clearNearbyNew }
}

/** Pushed counters for a loot this page already watches, or null (keep the loaded values). */
export function useCountersFor(lootId) {
  const client = useContext(RealtimeContext)
  const read = () => client.counters(lootId)
  return useSyncExternalStore(client.subscribe, read, read) ?? null
}

/**
 * Live counters for one loot: pushed over the socket, or polled over REST every `pollMs` while
 * the socket is down. Null until either has data.
 */
export function useLiveCounters(lootId, { pollMs = 15_000 } = {}) {
  const client = useContext(RealtimeContext)
  const { connected } = useRealtimeState(client)
  useWatchLoot(lootId ? [lootId] : [])
  const pushed = useCountersFor(lootId)
  const polled = useQuery({
    queryKey: queryKeys.loot.counters(lootId),
    queryFn: () => getLootCounters({ lootId }).then((r) => r.counters),
    enabled: Boolean(lootId) && !connected,
    refetchInterval: pollMs,
  })
  return pushed ?? (connected ? null : (polled.data ?? null))
}
