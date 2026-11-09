'use client'

import { useEffect } from 'react'
import { create } from 'zustand'

// Current device location for the feeds, shared by every component that calls useGeo.

export const useGeoStore = create((set, get) => ({
  coords: null,
  status: 'idle',
  lastUpdated: null,

  request: async () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      set({ status: 'unavailable' })
      return
    }
    set({ status: 'requesting' })
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          set({
            coords: { lat: pos.coords.latitude, lng: pos.coords.longitude },
            status: 'granted',
            lastUpdated: Date.now(),
          })
          resolve()
        },
        (err) => {
          set({ status: err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable' })
          resolve()
        },
        { enableHighAccuracy: false, maximumAge: 5 * 60 * 1000, timeout: 10_000 }
      )
    })
  },

  set: (coords) => set({ coords, status: 'granted', lastUpdated: Date.now() }),
  clear: () => set({ coords: null, status: 'idle', lastUpdated: null }),
}))

const STALE_MS = 5 * 60_000

/**
 * Wires up the geo store: requests location on mount when status is idle,
 * and refreshes if the cached fix is older than STALE_MS.
 */
export function useGeo() {
  const { coords, status, lastUpdated, request } = useGeoStore()

  useEffect(() => {
    if (status === 'idle') {
      void request()
      return
    }
    if (status === 'granted' && lastUpdated && Date.now() - lastUpdated > STALE_MS) {
      void request()
    }
  }, [status, lastUpdated, request])

  return { coords, status, refresh: request }
}
