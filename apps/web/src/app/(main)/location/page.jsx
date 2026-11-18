'use client'

// Where the feeds look: the browser's location, or a picked area when location is off or denied.
// Same choices as the app's location screen.

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { LocateFixed, Loader2 } from 'lucide-react'
import clsx from 'clsx'
import { PRESET_AREAS, RADIUS_OPTIONS_KM } from '@loot/shared/geo'
import { useGeo, useGeoStore } from '@/hooks/use-geo'

export default function LocationPage() {
  const router = useRouter()
  const { area, radiusKm, chooseArea, locateMe, setRadiusKm } = useGeo()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState(null)
  // Opened directly (no page to go back to): continue to the feed instead.
  const done = () => (window.history.length > 1 ? router.back() : router.push('/feed'))

  const handleLocate = async () => {
    setBusy(true)
    setProblem(null)
    await locateMe()
    setBusy(false)
    // The hook's values are from before the await; the store has the result.
    const { status } = useGeoStore.getState()
    if (status === 'granted') done()
    else setProblem(status)
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-white">Where should Loot look?</h1>
        <p className="text-sm text-white/55">Your feeds show loot around this spot.</p>
      </header>

      <button
        type="button"
        onClick={handleLocate}
        disabled={busy}
        className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[var(--accent,_#ff4d6d)] px-5 py-3 text-sm font-semibold text-black disabled:opacity-60"
      >
        {busy ? (
          <Loader2 size={16} className="animate-spin" aria-hidden />
        ) : (
          <LocateFixed size={16} aria-hidden />
        )}
        Use my current location
      </button>

      {problem === 'denied' && (
        <p className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-300">
          Location is blocked for this site. Pick an area below, or allow location in your
          browser&apos;s site settings.
        </p>
      )}
      {problem === 'unavailable' && (
        <p className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-300">
          Couldn&apos;t get your location. Pick an area below.
        </p>
      )}

      <section className="space-y-2">
        <h2 className="text-xs font-semibold tracking-wider text-white/40 uppercase">
          Or choose an area
        </h2>
        {PRESET_AREAS.map((a) => (
          <button
            key={a.label}
            type="button"
            aria-pressed={area?.label === a.label}
            onClick={() => {
              chooseArea(a)
              done()
            }}
            className={clsx(
              'block w-full rounded-xl bg-white/5 px-4 py-3 text-left text-sm text-white ring-1 transition hover:bg-white/10',
              area?.label === a.label ? 'ring-[var(--accent,_#ff4d6d)]' : 'ring-white/10'
            )}
          >
            {a.label}
          </button>
        ))}
      </section>

      <section className="space-y-2">
        <h2 className="text-xs font-semibold tracking-wider text-white/40 uppercase">
          Search radius
        </h2>
        <div className="flex flex-wrap gap-2">
          {RADIUS_OPTIONS_KM.map((km) => (
            <button
              key={km}
              type="button"
              aria-pressed={radiusKm === km}
              onClick={() => setRadiusKm(km)}
              className={clsx(
                'rounded-full px-4 py-1.5 text-sm font-medium transition',
                radiusKm === km
                  ? 'bg-[var(--accent,_#ff4d6d)] text-black'
                  : 'bg-white/5 text-white hover:bg-white/10'
              )}
            >
              {km} km
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
