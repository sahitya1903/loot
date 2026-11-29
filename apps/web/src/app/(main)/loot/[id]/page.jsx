// The loot page: public and rendered on the server, so a shared link shows the loot to anyone and
// link previews (WhatsApp, X, iMessage) read its title, offer and preview image (opengraph-image.jsx).
// Claim, save and share load the visitor's own state in the browser (LootDetailActions).
// A missing loot shows the not-found page with noindex; the status stays 200 because the (main)
// layout has started streaming by the time the page reads the loot.

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { BadgeCheck, MapPin } from 'lucide-react'
import { LIVE_LOOT_STATUSES, formatPrice, statusLabel } from '@loot/shared/models'
import { fetchPublicLoot } from '@/lib/public-loot'
import { LootCountdown } from '@/components/loot/LootCountdown'
import { LootMedia } from '@/components/loot/LootMedia'
import { LootDetailActions } from '@/components/loot/LootActions'
import { LootOffer } from '@/components/loot/LootCard'

// Counters, stock and status change by the minute: always read the loot fresh.
const FRESH = { cache: 'no-store' }

export async function generateMetadata({ params }) {
  const { id } = await params
  const loot = await fetchPublicLoot(id, FRESH)
  if (!loot) return { title: 'Loot not found' }
  const title = `${loot.title} · ${loot.business.businessName}`
  const description = previewText(loot)
  return {
    title,
    description,
    openGraph: { title, description, url: `/loot/${loot.id}`, type: 'website', siteName: 'Loot' },
    twitter: { card: 'summary_large_image', title, description },
  }
}

export default async function LootPage({ params }) {
  const { id } = await params
  const loot = await fetchPublicLoot(id, FRESH)
  if (!loot) notFound()

  const media = loot.media[0]
  const live = LIVE_LOOT_STATUSES.includes(loot.status)

  return (
    <article className="mx-auto max-w-xl space-y-5">
      <div className="relative overflow-hidden rounded-2xl">
        <LootMedia
          url={media?.url ?? null}
          thumbnailUrl={media?.thumbnailUrl ?? null}
          mediaType={media?.mediaType ?? 'image'}
          alt={loot.title}
        />
        <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between">
          <LootCountdown expiryAt={loot.expiryAt} />
        </div>
      </div>

      <header className="space-y-2">
        <h1 className="text-2xl leading-tight font-bold text-white">{loot.title}</h1>
        <div className="flex items-center gap-2 text-sm text-white/70">
          <MapPin size={14} aria-hidden />
          <span>{loot.location.name}</span>
        </div>
      </header>

      {!live && (
        <p className="rounded-xl bg-white/5 p-3 text-sm text-white/70">
          This loot is {statusLabel(loot.status).toLowerCase()}.
        </p>
      )}

      <LootOffer loot={loot} />

      <Link
        href={`/business/${loot.businessId}`}
        className="flex items-center gap-3 rounded-xl bg-white/5 p-3 transition hover:bg-white/10"
      >
        {loot.business.logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- logos come from any upload host
          <img src={loot.business.logo} alt="" className="h-10 w-10 rounded-full object-cover" />
        ) : (
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-sm font-semibold">
            {loot.business.businessName.slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className="flex flex-1 items-center gap-1 text-sm text-white">
          <span>{loot.business.businessName}</span>
          {loot.business.verified && (
            <BadgeCheck
              size={14}
              className="text-[var(--accent,_#ff4d6d)]"
              aria-label="Verified business"
            />
          )}
        </div>
      </Link>

      <p className="text-sm leading-relaxed whitespace-pre-line text-white/85">
        {loot.description}
      </p>

      {loot.terms && (
        <details className="rounded-xl bg-white/5 p-3 text-sm text-white/70">
          <summary className="cursor-pointer font-medium text-white">Fine print</summary>
          <p className="mt-2 whitespace-pre-line">{loot.terms}</p>
        </details>
      )}

      <div className="grid grid-cols-3 gap-2 text-center text-xs text-white/60">
        <Stat label="Views" value={formatNumber(loot.viewCount)} />
        <Stat label="Saves" value={formatNumber(loot.saveCount)} />
        <Stat label="Claims" value={formatNumber(loot.claimCount)} />
      </div>

      <div className="sticky right-0 bottom-20 left-0 z-20">
        <LootDetailActions loot={loot} />
      </div>
    </article>
  )
}

/** "50% off · ₹199 · Indiranagar — first line of the description", for link previews. */
function previewText(loot) {
  const live = LIVE_LOOT_STATUSES.includes(loot.status)
  const offer = [loot.offerText, formatPrice(loot.offerPrice, loot.currency), loot.location.name]
    .filter(Boolean)
    .join(' · ')
  const text = live ? `${offer} — ${loot.description}` : `Ended. ${offer}`
  return text.length > 200 ? `${text.slice(0, 197)}…` : text
}

function Stat({ label, value }) {
  return (
    <div className="rounded-xl bg-white/5 p-3">
      <div className="text-base font-semibold text-white">{value}</div>
      <div className="mt-0.5 text-[10px] tracking-wide text-white/45 uppercase">{label}</div>
    </div>
  )
}

function formatNumber(n) {
  if (n < 1000) return String(n)
  if (n < 1_000_000) return `${(n / 1000).toFixed(1)}k`
  return `${(n / 1_000_000).toFixed(1)}M`
}
