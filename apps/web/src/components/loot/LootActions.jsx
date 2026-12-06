'use client'

import { useState } from 'react'
import Link from 'next/link'
import { LIVE_LOOT_STATUSES, isLootEditable } from '@loot/shared/models'
import { useAuth } from '@/hooks/use-auth'
import { useClaimLoot, useLoot, useSaveLoot, useShareLoot } from '@/hooks/use-loot'
import { useCountersFor } from '@/hooks/use-realtime'
import { ReportButton } from '@/components/ReportButton'
import { Bookmark, Send, Sparkles } from 'lucide-react'
import clsx from 'clsx'

/**
 * The loot page's actions. The server renders the page without a session, so a signed-in
 * visitor's own state (saved, claimed, their own loot) is read here in the browser; a signed-out
 * visitor gets a sign-in link that comes back to this loot.
 * @param {{ loot: import('@loot/shared').Loot }} props the loot as the server read it
 */
export function LootDetailActions({ loot }) {
  const { isAuthenticated, isInitialized } = useAuth()
  const mine = useLoot(isAuthenticated ? loot.id : null)
  // The page watches this loot (LootStats): claiming turns off as soon as it ends or sells out.
  const live = useCountersFor(loot.id)

  if (!isInitialized || (isAuthenticated && !mine.data)) return <div className="h-10" aria-hidden />
  if (!isAuthenticated) {
    const live = LIVE_LOOT_STATUSES.includes(loot.status)
    return (
      <Link
        href={`/login?redirect=${encodeURIComponent(`/loot/${loot.id}`)}`}
        className="flex items-center justify-center gap-1.5 rounded-full bg-[var(--accent,_#ff4d6d)] px-4 py-2.5 text-sm font-semibold text-black hover:brightness-110"
      >
        <Sparkles size={16} aria-hidden />
        {live ? 'Sign in to claim' : 'Sign in to find more loot'}
      </Link>
    )
  }
  const current = mine.data.loot
  return (
    <div className="space-y-4">
      <LootActions
        lootId={current.id}
        viewer={current.viewer}
        disabled={
          !LIVE_LOOT_STATUSES.includes(live?.status ?? current.status) ||
          live?.remainingQuantity === 0
        }
        editable={isLootEditable(current)}
      />
      {!current.viewer?.owned && <ReportButton targetType="loot" targetId={current.id} />}
    </div>
  )
}

/**
 * @param {{ lootId: string, viewer?: import('@loot/shared').LootViewerState, disabled?: boolean,
 *   editable?: boolean, onClaimed?: () => void }} props `editable` turns the owner's
 *   "Your loot" into an edit link.
 */
export function LootActions({ lootId, viewer, disabled = false, editable = false, onClaimed }) {
  const [saved, setSaved] = useState(viewer?.saved ?? false)
  const [claimed, setClaimed] = useState(viewer?.claimed ?? false)

  const claim = useClaimLoot()
  const save = useSaveLoot()
  const share = useShareLoot()

  const handleClaim = async () => {
    if (claimed || disabled) return
    await claim.mutateAsync(lootId)
    setClaimed(true)
    onClaimed?.()
  }

  const handleSave = async () => {
    const next = !saved
    setSaved(next)
    try {
      await save.mutateAsync({ lootId, save: next })
    } catch {
      setSaved(!next)
    }
  }

  const handleShare = async () => {
    const url = typeof window !== 'undefined' ? `${window.location.origin}/loot/${lootId}` : ''
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ url, title: 'Check this loot' })
        await share.mutateAsync({ lootId, channel: 'native' })
      } catch {
        /* dismissed */
      }
    } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(url)
      await share.mutateAsync({ lootId, channel: 'copy_link' })
    }
  }

  return (
    <div className="flex items-center gap-2">
      {viewer?.owned && editable ? (
        <Link
          href={`/pro/edit/${lootId}`}
          className="inline-flex flex-1 items-center justify-center rounded-full bg-[var(--accent-2,_#c4ff3b)] px-4 py-2.5 text-sm font-semibold text-black"
        >
          Edit your loot
        </Link>
      ) : viewer?.owned ? (
        <span className="inline-flex flex-1 items-center justify-center rounded-full border border-white/15 px-4 py-2.5 text-sm font-semibold text-white/60">
          Your loot
        </span>
      ) : (
        <button
          type="button"
          onClick={handleClaim}
          disabled={disabled || claimed || claim.isPending}
          className={clsx(
            'inline-flex flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-semibold tracking-tight transition-all',
            'bg-[var(--accent,_#ff4d6d)] text-black hover:brightness-110 active:scale-[0.98]',
            'disabled:cursor-not-allowed disabled:opacity-60',
            claimed && 'bg-emerald-500/90'
          )}
        >
          <Sparkles size={16} aria-hidden />
          {claimed ? 'Claimed' : 'Claim'}
        </button>
      )}

      <button
        type="button"
        onClick={handleSave}
        aria-pressed={saved}
        className={clsx(
          'inline-flex h-10 w-10 items-center justify-center rounded-full border transition-all active:scale-[0.95]',
          saved
            ? 'border-[var(--accent,_#ff4d6d)] bg-[var(--accent,_#ff4d6d)]/10 text-[var(--accent,_#ff4d6d)]'
            : 'border-white/15 text-white hover:bg-white/5'
        )}
      >
        <Bookmark size={18} fill={saved ? 'currentColor' : 'none'} aria-hidden />
      </button>

      <button
        type="button"
        onClick={handleShare}
        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 text-white hover:bg-white/5 active:scale-[0.95]"
        aria-label="Share loot"
      >
        <Send size={18} aria-hidden />
      </button>
    </div>
  )
}
