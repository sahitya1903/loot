'use client'

import { useEffect } from 'react'
import { create } from 'zustand'

// Where the feeds look: the browser's location, or an area the user picked (PRESET_AREAS from
// @loot/shared), which wins over GPS. The picked area and the radius survive reloads.

const STORAGE_KEY = 'loot_location'
const STALE_MS = 5 * 60_000

function loadSaved() {
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEY)) ?? {}
  } catch {
    return {}
  }
}

function save({ area, radiusKm }) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ area, radiusKm }))
  } catch {
    // not persisted; still used for this visit
  }
}

export const useGeoStore = create((set, get) => ({
  hydrated: false,
  /** Browser location, `{ lat, lng }`. */
  gps: null,
  /** GPS permission and fix: idle | requesting | granted | denied | unavailable */
  status: 'idle',
  lastUpdated: null,
  /** A picked area `{ label, latitude, longitude }`; when set, GPS isn't used. */
  area: null,
  radiusKm: 10,

  hydrate: () => {
    if (get().hydrated) return
    const saved = loadSaved()
    set({ hydrated: true, area: saved.area ?? null, radiusKm: saved.radiusKm ?? 10 })
  },

  request: () => {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      set({ status: 'unavailable' })
      return Promise.resolve()
    }
    set({ status: 'requesting' })
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          set({
            gps: { lat: pos.coords.latitude, lng: pos.coords.longitude },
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

  chooseArea: (area) => {
    set({ area: { label: area.label, latitude: area.latitude, longitude: area.longitude } })
    save(get())
  },

  /** Drops the picked area and asks the browser again. */
  locateMe: async () => {
    set({ area: null })
    save(get())
    await get().request()
  },

  setRadiusKm: (radiusKm) => {
    set({ radiusKm })
    save(get())
  },
}))

/**
 * The feed location. Asks the browser on first use unless an area is picked, and refreshes a
 * GPS fix older than STALE_MS. `needsArea` is true when there's no location to use: show the
 * area picker.
 */
export function useGeo() {
  const state = useGeoStore()
  const { hydrated, hydrate, area, gps, status, lastUpdated, request } = state

  useEffect(() => {
    if (!hydrated) return hydrate()
    if (area) return
    if (status === 'idle') void request()
    else if (status === 'granted' && lastUpdated && Date.now() - lastUpdated > STALE_MS)
      void request()
  }, [hydrated, hydrate, area, status, lastUpdated, request])

  return {
    coords: area ? { lat: area.latitude, lng: area.longitude } : gps,
    label: area?.label ?? (gps ? 'Current location' : null),
    area,
    status,
    radiusKm: state.radiusKm,
    needsArea: hydrated && !area && (status === 'denied' || status === 'unavailable'),
    refresh: request,
    chooseArea: state.chooseArea,
    locateMe: state.locateMe,
    setRadiusKm: state.setRadiusKm,
  }
}
