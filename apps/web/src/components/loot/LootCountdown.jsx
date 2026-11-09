'use client'

import { useEffect, useState } from 'react'
import { countdown } from '@loot/shared/ranking'
import clsx from 'clsx'

/**
 * Tick a countdown for an `expiryAt` timestamp. Throttled to 1Hz.
 *
 * The tier (`normal | warm | urgent | expired`) drives card visuals — see
 * `LootCountdown` and `LootCard`.
 */
function useCountdown(expiryAt) {
  const [state, setState] = useState(() => countdown(expiryAt))

  useEffect(() => {
    setState(countdown(expiryAt))
    if (!expiryAt) return

    const id = window.setInterval(() => {
      setState((prev) => {
        if (prev.tier === 'expired') {
          window.clearInterval(id)
          return prev
        }
        return countdown(expiryAt)
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [expiryAt])

  return state
}

export function LootCountdown({ expiryAt, compact = false }) {
  const { label, tier } = useCountdown(expiryAt)

  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1 rounded-full font-medium tracking-tight',
        compact ? 'px-2 py-[2px] text-[11px]' : 'px-3 py-1 text-xs',
        tier === 'normal' && 'bg-white/10 text-white',
        tier === 'warm' &&
          'bg-[var(--urgency-amber,_#f5b300)]/15 text-[var(--urgency-amber,_#f5b300)]',
        tier === 'urgent' &&
          'animate-loot-pulse bg-[var(--urgency-red,_#ff3b3b)]/20 text-[var(--urgency-red,_#ff5e5e)]',
        tier === 'expired' && 'bg-zinc-700/40 text-zinc-400 line-through'
      )}
      data-tier={tier}
    >
      <span className="inline-block h-1.5 w-1.5 rounded-full bg-current" aria-hidden />
      {tier === 'expired' ? 'Expired' : tier === 'urgent' ? `Ends in ${label}` : label}
    </span>
  )
}
