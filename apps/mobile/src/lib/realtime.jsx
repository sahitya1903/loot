// Socket.io for the app: one connection per signed-in session. Screens say which loot and area
// they show; the server pushes counters, new nearby loot and redemption updates. The connection
// and what it watches live in `createRealtimeClient` from @loot/shared (the website uses the
// same); this file is the React side. Everything here is an enhancement — screens still load
// over REST and poll while disconnected.

import {
  createRealtimeClient,
  getLootCounters,
  queryKeys,
  validAccessToken,
} from '@loot/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from 'react';
import { io } from 'socket.io-client';
import { API_URL } from './api';

const RealtimeContext = createContext(null);

export function RealtimeProvider({ enabled, children }) {
  const queryClient = useQueryClient();
  const client = useMemo(
    () =>
      createRealtimeClient({
        io,
        url: API_URL,
        getToken: validAccessToken,
        onRedemption: (redemption) => {
          queryClient.setQueryData(
            queryKeys.loot.redemption(redemption.lootId),
            { redemption },
          );
          queryClient.invalidateQueries({ queryKey: ['user'] });
        },
      }),
    [queryClient],
  );

  useEffect(() => {
    if (!enabled) return undefined;
    client.connect();
    return () => client.disconnect();
  }, [enabled, client]);

  return (
    <RealtimeContext.Provider value={client}>
      {children}
    </RealtimeContext.Provider>
  );
}

function useRealtime() {
  const client = useContext(RealtimeContext);
  if (!client)
    throw new Error('Realtime hooks must be used inside <RealtimeProvider>');
  return client;
}

function useRealtimeState() {
  const client = useRealtime();
  return useSyncExternalStore(client.subscribe, client.getState);
}

/** Watches these loot ids while the calling screen is mounted. */
export function useWatchLoot(ids) {
  const client = useRealtime();
  const key = ids.join(',');
  useEffect(() => {
    const list = key ? key.split(',') : [];
    client.watch(list);
    return () => client.unwatch(list);
  }, [client, key]); // `key` stands in for `ids`
}

/** Announces newly live loot within `radiusKm` of this point. */
export function useWatchArea(location, radiusKm) {
  const client = useRealtime();
  const { nearbyNew } = useRealtimeState();
  const latitude = location?.latitude;
  const longitude = location?.longitude;
  useEffect(() => {
    if (latitude != null && longitude != null)
      client.watchArea({ latitude, longitude, radiusKm });
  }, [client, latitude, longitude, radiusKm]);
  return { nearbyNew, clearNearbyNew: client.clearNearbyNew };
}

/**
 * Live counters for one loot: pushed over the socket, or polled over REST every
 * `pollMs` while the socket is down. Returns null until either has data.
 */
export function useLiveCounters(lootId, { pollMs = 15_000 } = {}) {
  const client = useRealtime();
  const { connected } = useRealtimeState();
  useWatchLoot(lootId ? [lootId] : []);
  const pushed = useSyncExternalStore(client.subscribe, () =>
    client.counters(lootId),
  );
  const polled = useQuery({
    queryKey: queryKeys.loot.counters(lootId),
    queryFn: () => getLootCounters({ lootId }).then((r) => r.counters),
    enabled: Boolean(lootId) && !connected,
    refetchInterval: pollMs,
  });
  return pushed ?? (connected ? null : (polled.data ?? null));
}

/** Pushed counters for a feed card, or null (the card keeps its REST values). */
export function useCountersFor(lootId) {
  const client = useRealtime();
  return (
    useSyncExternalStore(client.subscribe, () => client.counters(lootId)) ??
    null
  );
}

export function useRealtimeStatus() {
  return useRealtimeState().connected;
}
