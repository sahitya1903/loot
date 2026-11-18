'use client'

// Location UI for the feeds: which area they show, and what to do when there's no location.

import Link from 'next/link'
import { MapPin } from 'lucide-react'

/** "Indiranagar, Bengaluru · 10 km — Change", linking to /location. */
export function LocationBar({ label, radiusKm }) {
  if (!label) return null
  return (
    <Link
      href="/location"
      className="flex items-center gap-2 rounded-full bg-white/5 px-3 py-1.5 text-xs text-white/70 ring-1 ring-white/10 transition hover:bg-white/10"
    >
      <MapPin size={13} className="shrink-0 text-[var(--accent,_#ff4d6d)]" aria-hidden />
      <span className="truncate">
        {label}
        {radiusKm ? ` · ${radiusKm} km` : ''}
      </span>
      <span className="ml-auto shrink-0 font-semibold text-white">Change</span>
    </Link>
  )
}

/** Shown instead of a feed when location is denied or unavailable and no area is picked. */
export function NeedsLocation() {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center px-6 text-center">
      <h2 className="text-xl font-semibold text-white">Where are you?</h2>
      <p className="mt-1 max-w-sm text-sm text-white/60">
        Loot shows what&apos;s happening around you right now. Location is off, so pick an area to
        see loot there.
      </p>
      <Link
        href="/location"
        className="mt-4 rounded-full bg-[var(--accent,_#ff4d6d)] px-5 py-2 text-sm font-semibold text-black"
      >
        Choose an area
      </Link>
    </div>
  )
}
