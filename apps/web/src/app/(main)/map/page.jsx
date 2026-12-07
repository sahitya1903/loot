'use client'

// Nearby loot on a map: the top-ranked live loot in the area as pins; tapping one shows its card.
// MapLibre with OpenFreeMap tiles (no key); NEXT_PUBLIC_MAP_STYLE_URL points at another style.

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { DEFAULT_MAP_STYLE_URL } from '@loot/shared/models'
import { List } from 'lucide-react'
import 'maplibre-gl/dist/maplibre-gl.css'
import { LootCard } from '@/components/loot/LootCard'
import { LocationBar, NeedsLocation } from '@/components/feed/LocationBar'
import { useGeo } from '@/hooks/use-geo'
import { useNearbyFeed } from '@/hooks/use-feeds'

const STYLE_URL = process.env.NEXT_PUBLIC_MAP_STYLE_URL || DEFAULT_MAP_STYLE_URL
/** The Nearby feed's largest page: the map shows the best of what's around, not everything. */
const PINS = 30

/** A pin: the offer (or title) on a pill, so the map reads without tapping. */
function pinElement(item, onSelect) {
  const el = document.createElement('button')
  el.type = 'button'
  el.className =
    'max-w-36 truncate rounded-full bg-[var(--accent,_#ff4d6d)] px-2.5 py-1 text-xs font-bold text-black shadow-lg ring-2 ring-black/40 transition hover:scale-105'
  el.textContent = item.offerText || item.title
  el.setAttribute('aria-label', `${item.title}, ${item.businessName}`)
  el.addEventListener('click', (e) => {
    e.stopPropagation()
    onSelect(item.id)
  })
  return el
}

export default function MapPage() {
  const { coords, label, radiusKm, needsArea } = useGeo()
  const feed = useNearbyFeed({ coords, radiusKm, limit: PINS })
  const page = feed.data?.pages[0]
  const items = useMemo(() => page?.items ?? [], [page])
  const [selectedId, setSelectedId] = useState(null)
  const selected = items.find((item) => item.id === selectedId)

  const container = useRef(null)
  const map = useRef(null)
  const lib = useRef(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)

  // One map for the page; maplibre-gl touches `window`, so it loads in the browser only.
  useEffect(() => {
    if (!coords || map.current) return
    let cancelled = false
    import('maplibre-gl')
      .then((maplibre) => {
        if (cancelled || !container.current) return
        lib.current = maplibre
        // maplibre-gl finds its worker next to its own file, which the bundler moves: point it at the
        // copy the bundler emits.
        maplibre.setWorkerUrl(
          new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href
        )
        const instance = new maplibre.Map({
          container: container.current,
          style: STYLE_URL,
          center: [coords.lng, coords.lat],
          zoom: 13,
          cooperativeGestures: false,
        })
        instance.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right')
        instance.on('click', () => setSelectedId(null))
        map.current = instance
        setReady(true)
      })
      .catch(() => setFailed(true))
    return () => {
      cancelled = true
    }
  }, [coords])

  useEffect(
    () => () => {
      map.current?.remove()
      map.current = null
    },
    []
  )

  // Pins follow the feed; the view fits them once, so refreshes don't move the map under the user.
  const fitted = useRef(false)
  useEffect(() => {
    if (!ready || !lib.current) return
    const { Marker, LngLatBounds } = lib.current
    const markers = items.map((item) =>
      new Marker({ element: pinElement(item, setSelectedId), anchor: 'bottom' })
        .setLngLat([item.longitude, item.latitude])
        .addTo(map.current)
    )
    if (!fitted.current && items.length > 0) {
      const bounds = new LngLatBounds()
      for (const item of items) bounds.extend([item.longitude, item.latitude])
      bounds.extend([coords.lng, coords.lat])
      map.current.fitBounds(bounds, { padding: 60, maxZoom: 15, duration: 0 })
      fitted.current = true
    }
    return () => markers.forEach((marker) => marker.remove())
  }, [ready, items, coords])

  if (needsArea) return <NeedsLocation />

  return (
    <div className="space-y-4">
      <header className="flex items-end justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-white">Map</h1>
          <p className="text-sm text-white/55">
            {feed.isLoading
              ? 'Finding loot…'
              : items.length
                ? `The best ${items.length} live loot within ${radiusKm} km.`
                : `No live loot within ${radiusKm} km right now.`}
          </p>
        </div>
        <Link
          href="/nearby"
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-sm text-white hover:bg-white/5"
        >
          <List size={14} aria-hidden />
          List
        </Link>
      </header>

      <LocationBar label={label} />

      <div className="relative h-[65vh] min-h-80 overflow-hidden rounded-2xl bg-zinc-900 ring-1 ring-white/5">
        {/* Sized, not absolutely placed: maplibre's CSS makes its container position: relative. */}
        <div ref={container} className="h-full w-full" data-testid="map" />
        {failed && (
          <p
            role="alert"
            className="absolute inset-0 grid place-items-center p-6 text-sm text-white/65"
          >
            The map couldn&apos;t load. The list view still works.
          </p>
        )}
      </div>

      {selected && (
        <div className="max-w-sm">
          <LootCard item={selected} source="nearby" />
        </div>
      )}
    </div>
  )
}
