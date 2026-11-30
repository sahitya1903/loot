// Socket.io contract between apps/api and the apps. Event names and area cells live here
// so the server and every client agree. Real-time is an enhancement: every value it
// pushes can also be fetched over REST (GET /v1/loot/:id/counters, the feeds).

import { geoHash, geoHashNeighborhood, haversineKm } from './geo.js'

export const REALTIME_EVENTS = Object.freeze({
  /** client → server `{ lootIds: string[] }`, ack `{ ok: true } | { ok: false, error }`. Adds to the watched set. */
  watchLoot: 'loot:watch',
  /** client → server `{ lootIds: string[] }`, ack as above. */
  unwatchLoot: 'loot:unwatch',
  /** client → server `{ latitude, longitude }`, ack as above. Replaces the previously watched area. */
  watchArea: 'area:watch',
  /** server → client {@link import('./models.js').LootCounters} for a watched loot. */
  lootCounters: 'loot:counters',
  /** server → client `LootFeedItem` (no `viewer`, `distanceKm` null): new live loot in the watched area. */
  lootPublished: 'loot:published',
  /** server → the claiming user `{ redemption }` when a business redeems their code. */
  redemptionUpdated: 'redemption:updated',
})

/** Most loot rooms one connection may watch (a feed screen's worth, with headroom). */
export const MAX_WATCHED_LOOT = 100

/** geoHash precision of area rooms: ~20 km × ~37 km cells near the equator. */
export const AREA_CELL_PRECISION = 4

/** The area cell a loot at this point is announced in. */
export function areaCell(lat, lng) {
  return geoHash(lat, lng, AREA_CELL_PRECISION)
}

/**
 * Cells a viewer at this point should watch: their own and its neighbours, which covers
 * at least one full cell (~20 km) in every direction. Clients still filter by distance.
 */
export function areaCellsAround(lat, lng) {
  return geoHashNeighborhood(lat, lng, AREA_CELL_PRECISION)
}

/** Most newly announced loot a client keeps for its "new loot nearby" prompt. */
const MAX_NEARBY_NEW = 20

/**
 * @typedef {object} RealtimeState
 * @property {boolean} connected
 * @property {import('./models.js').LootFeedItem[]} nearbyNew newest first, within the watched radius
 */

/**
 * The client half of this contract, shared by the app and the website. It holds one connection,
 * what it watches (re-sent after every reconnect, since rooms don't survive one), the latest
 * pushed counters, new loot within the watched radius, and redemption updates. It has no React
 * and no socket library: each app passes `io` from socket.io-client and wraps this in hooks
 * (`subscribe` + `getState` / `counters` fit React's useSyncExternalStore).
 *
 * @param {object} options
 * @param {(url: string, options: object) => any} options.io socket.io-client's `io`
 * @param {string} options.url API origin
 * @param {() => (string | null | Promise<string | null>)} options.getToken access token, read on
 *   every (re)connect (`validAccessToken`, which refreshes an expiring one); null connects
 *   anonymously (counters are public)
 * @param {(redemption: import('./models.js').Redemption) => void} [options.onRedemption] a business
 *   redeemed one of this user's codes
 */
export function createRealtimeClient({ io, url, getToken, onRedemption }) {
  let socket = null
  /** @type {RealtimeState} */
  let state = { connected: false, nearbyNew: [] }
  /** @type {Map<string, import('./models.js').LootCounters>} */
  const counters = new Map()
  /** How many callers watch each loot id: the room is left when the last one stops. */
  const watchCounts = new Map()
  /** @type {{ latitude: number, longitude: number, radiusKm: number } | null} */
  let area = null
  const listeners = new Set()

  const notify = () => listeners.forEach((listener) => listener())
  const setState = (patch) => {
    state = { ...state, ...patch }
    notify()
  }
  const send = (event, lootIds) => {
    if (!socket?.connected) return
    for (let i = 0; i < lootIds.length; i += MAX_WATCHED_LOOT) {
      socket.emit(event, { lootIds: lootIds.slice(i, i + MAX_WATCHED_LOOT) })
    }
  }
  const sendArea = () => {
    if (socket?.connected && area) {
      socket.emit(REALTIME_EVENTS.watchArea, { latitude: area.latitude, longitude: area.longitude })
    }
  }

  return {
    /** Opens the connection (no-op when open). Watches made before it are sent on connect. */
    connect() {
      if (socket) return
      socket = io(url, {
        transports: ['websocket'],
        auth: (cb) =>
          Promise.resolve()
            .then(getToken)
            .then(
              (token) => cb(token ? { token } : {}),
              () => cb({}),
            ),
        reconnectionDelayMax: 10_000,
      })
      socket.on('connect', () => {
        send(REALTIME_EVENTS.watchLoot, [...watchCounts.keys()])
        sendArea()
        setState({ connected: true })
      })
      socket.on('disconnect', () => setState({ connected: false }))
      socket.on('connect_error', () => setState({ connected: false }))
      socket.on(REALTIME_EVENTS.lootCounters, (value) => {
        counters.set(value.lootId, value)
        notify()
      })
      socket.on(REALTIME_EVENTS.lootPublished, (item) => {
        if (!area) return
        const km = haversineKm(area.latitude, area.longitude, item.latitude, item.longitude)
        if (km > area.radiusKm || state.nearbyNew.some((known) => known.id === item.id)) return
        setState({ nearbyNew: [item, ...state.nearbyNew].slice(0, MAX_NEARBY_NEW) })
      })
      socket.on(REALTIME_EVENTS.redemptionUpdated, ({ redemption }) => onRedemption?.(redemption))
    },

    /** Closes the connection. What's watched is kept for the next `connect`. */
    disconnect() {
      socket?.disconnect()
      socket = null
      if (state.connected) setState({ connected: false })
    },

    /** @param {() => void} listener called on any change; returns an unsubscribe function */
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },

    /** @returns {RealtimeState} the same object until something changes */
    getState: () => state,

    /** Latest pushed counters for a loot, or undefined. */
    counters: (lootId) => counters.get(lootId),

    /** @param {string[]} lootIds start watching (counted: pair every call with `unwatch`) */
    watch(lootIds) {
      const fresh = []
      for (const id of lootIds) {
        const count = watchCounts.get(id) ?? 0
        watchCounts.set(id, count + 1)
        if (count === 0) fresh.push(id)
      }
      send(REALTIME_EVENTS.watchLoot, fresh)
    },

    /** @param {string[]} lootIds */
    unwatch(lootIds) {
      const gone = []
      for (const id of lootIds) {
        const count = (watchCounts.get(id) ?? 1) - 1
        if (count > 0) watchCounts.set(id, count)
        else {
          watchCounts.delete(id)
          gone.push(id)
        }
      }
      send(REALTIME_EVENTS.unwatchLoot, gone)
    },

    /**
     * Announce new live loot within `radiusKm` of this point (replaces the previous area and
     * clears what was announced for it).
     * @param {{ latitude: number, longitude: number, radiusKm: number }} next
     */
    watchArea(next) {
      area = next
      sendArea()
      setState({ nearbyNew: [] })
    },

    /** Forget the announced loot, e.g. after the feed reloads to show it. */
    clearNearbyNew() {
      if (state.nearbyNew.length) setState({ nearbyNew: [] })
    },
  }
}
