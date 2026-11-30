import { describe, expect, it, vi } from 'vitest'
import { geoHash, geoHashCellSize } from './geo.js'
import {
  AREA_CELL_PRECISION,
  MAX_WATCHED_LOOT,
  REALTIME_EVENTS,
  areaCell,
  areaCellsAround,
  createRealtimeClient,
} from './realtime.js'

describe('area cells', () => {
  it('has the documented cell size', () => {
    expect(geoHashCellSize(4)).toEqual({ latDegrees: 180 / 1024, lngDegrees: 360 / 1024 })
    expect(geoHashCellSize(5)).toEqual({ latDegrees: 180 / 4096, lngDegrees: 360 / 8192 })
  })

  it('watches the own cell and its 8 neighbours', () => {
    const cells = areaCellsAround(12.9719, 77.6412)
    expect(cells).toHaveLength(9)
    expect(new Set(cells).size).toBe(9)
    expect(cells).toContain(areaCell(12.9719, 77.6412))
    expect(cells.every((c) => c.length === AREA_CELL_PRECISION)).toBe(true)
  })

  it('catches loot announced just across a cell edge, up to one cell away', () => {
    const { latDegrees, lngDegrees } = geoHashCellSize(AREA_CELL_PRECISION)
    const viewer = { lat: 12.9719, lng: 77.6412 }
    const watched = new Set(areaCellsAround(viewer.lat, viewer.lng))
    for (const [dLat, dLng] of [
      [latDegrees * 0.99, 0],
      [-latDegrees * 0.99, 0],
      [0, lngDegrees * 0.99],
      [0, -lngDegrees * 0.99],
      [latDegrees * 0.99, lngDegrees * 0.99],
    ]) {
      expect(watched.has(areaCell(viewer.lat + dLat, viewer.lng + dLng))).toBe(true)
    }
  })

  it('wraps around the antimeridian and clamps at the poles', () => {
    const east = areaCellsAround(0, 179.99)
    expect(east).toContain(geoHash(0, -179.99, AREA_CELL_PRECISION))
    expect(areaCellsAround(89.99, 0).length).toBeLessThan(9)
  })
})

/** A stand-in for socket.io-client: records what's sent and lets a test play the server. */
function fakeIo() {
  const sockets = []
  const io = vi.fn((url, options) => {
    const handlers = new Map()
    const socket = {
      url,
      options,
      connected: false,
      sent: [],
      on: (event, handler) => handlers.set(event, handler),
      emit: (event, payload) => socket.sent.push([event, payload]),
      disconnect: vi.fn(() => {
        socket.connected = false
        handlers.get('disconnect')?.('io client disconnect')
      }),
      /** Server side: open the connection, or push an event. */
      serverConnect() {
        socket.connected = true
        handlers.get('connect')()
      },
      push: (event, payload) => handlers.get(event)(payload),
    }
    sockets.push(socket)
    return socket
  })
  return { io, sockets }
}

const BENGALURU = { latitude: 12.9719, longitude: 77.6412 }
const item = (id, latitude, longitude) => ({ id, latitude, longitude, title: id })

describe('createRealtimeClient', () => {
  it('connects with the current token, and anonymously without one', async () => {
    const { io, sockets } = fakeIo()
    const client = createRealtimeClient({ io, url: 'https://api.test', getToken: async () => 'abc' })
    client.connect()
    client.connect()
    expect(io).toHaveBeenCalledTimes(1)
    const auth = await new Promise((resolve) => sockets[0].options.auth(resolve))
    expect(auth).toEqual({ token: 'abc' })

    const anon = createRealtimeClient({ io, url: 'https://api.test', getToken: () => null })
    anon.connect()
    expect(await new Promise((resolve) => sockets[1].options.auth(resolve))).toEqual({})
  })

  it('counts watchers, and re-sends what it watches after a reconnect', () => {
    const { io, sockets } = fakeIo()
    const client = createRealtimeClient({ io, url: 'u', getToken: () => null })
    client.watch(['a', 'b'])
    client.connect()
    const socket = sockets[0]
    socket.serverConnect()
    expect(client.getState().connected).toBe(true)
    expect(socket.sent).toEqual([[REALTIME_EVENTS.watchLoot, { lootIds: ['a', 'b'] }]])

    client.watch(['a'])
    client.unwatch(['a'])
    expect(socket.sent).toHaveLength(1)
    client.unwatch(['a'])
    expect(socket.sent.at(-1)).toEqual([REALTIME_EVENTS.unwatchLoot, { lootIds: ['a'] }])

    socket.sent = []
    socket.serverConnect()
    expect(socket.sent).toEqual([[REALTIME_EVENTS.watchLoot, { lootIds: ['b'] }]])
  })

  it('sends long watch lists in chunks the server accepts', () => {
    const { io, sockets } = fakeIo()
    const client = createRealtimeClient({ io, url: 'u', getToken: () => null })
    client.connect()
    sockets[0].serverConnect()
    client.watch(Array.from({ length: MAX_WATCHED_LOOT + 5 }, (_, i) => `id${i}`))
    expect(sockets[0].sent.map(([, { lootIds }]) => lootIds.length)).toEqual([MAX_WATCHED_LOOT, 5])
  })

  it('keeps the latest counters per loot and tells subscribers', () => {
    const { io, sockets } = fakeIo()
    const client = createRealtimeClient({ io, url: 'u', getToken: () => null })
    const listener = vi.fn()
    const stop = client.subscribe(listener)
    client.connect()
    sockets[0].serverConnect()
    sockets[0].push(REALTIME_EVENTS.lootCounters, { lootId: 'a', claimCount: 3 })
    expect(client.counters('a')).toEqual({ lootId: 'a', claimCount: 3 })
    expect(listener).toHaveBeenCalledTimes(2)
    stop()
    client.disconnect()
    expect(client.getState().connected).toBe(false)
    expect(listener).toHaveBeenCalledTimes(2)
  })

  it('announces new loot only within the watched radius, once each', () => {
    const { io, sockets } = fakeIo()
    const client = createRealtimeClient({ io, url: 'u', getToken: () => null })
    client.connect()
    const socket = sockets[0]
    socket.serverConnect()
    client.watchArea({ ...BENGALURU, radiusKm: 5 })
    expect(socket.sent.at(-1)).toEqual([REALTIME_EVENTS.watchArea, BENGALURU])

    socket.push(REALTIME_EVENTS.lootPublished, item('near', 12.975, 77.64))
    socket.push(REALTIME_EVENTS.lootPublished, item('near', 12.975, 77.64))
    socket.push(REALTIME_EVENTS.lootPublished, item('far', 13.2, 77.7))
    expect(client.getState().nearbyNew.map((i) => i.id)).toEqual(['near'])

    client.clearNearbyNew()
    expect(client.getState().nearbyNew).toEqual([])
  })

  it('hands redemption updates to the app', () => {
    const { io, sockets } = fakeIo()
    const onRedemption = vi.fn()
    const client = createRealtimeClient({ io, url: 'u', getToken: () => 't', onRedemption })
    client.connect()
    sockets[0].push(REALTIME_EVENTS.redemptionUpdated, { redemption: { lootId: 'a', status: 'used' } })
    expect(onRedemption).toHaveBeenCalledWith({ lootId: 'a', status: 'used' })
  })
})
