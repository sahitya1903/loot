// The 1200×630 card shown when someone shares a loot link: photo, title, offer, price and whether
// it's still live. Next adds the og:image tags to the loot page. Messaging apps keep a preview
// once they've fetched it, so the card says "Live now" or "Ended" rather than a countdown.

import { ImageResponse } from 'next/og'
import { LIVE_LOOT_STATUSES, formatPrice } from '@loot/shared/models'
import { fetchPublicLoot } from '@/lib/public-loot'

export const alt = 'This loot: its offer, price and whether it’s still live'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

const ACCENT = '#ff4d6d'
const LIME = '#c4ff3b'
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const PHOTO_SIZE = 630

export default async function Image({ params }) {
  const { id } = await params
  const loot = await fetchPublicLoot(id, { next: { revalidate: 300 } })
  if (!loot) return card(<Brand size={120} />)

  const media = loot.media[0]
  const photo = await photoData(media?.mediaType === 'video' ? media.thumbnailUrl : media?.url)
  const live = LIVE_LOOT_STATUSES.includes(loot.status)
  const price = formatPrice(loot.offerPrice, loot.currency)
  const business = `${loot.business.businessName}${loot.business.verified ? ' · Verified' : ''}`

  return card(
    <>
      {photo && (
        // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- drawn into a PNG
        <img
          src={photo}
          width={PHOTO_SIZE}
          height={PHOTO_SIZE}
          style={{ flexShrink: 0, objectFit: 'cover' }}
        />
      )}
      {/* The renderer doesn't grow flex items reliably here, so the column gets an explicit width. */}
      <div
        style={{
          display: 'flex',
          width: size.width - (photo ? PHOTO_SIZE : 0),
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: 56,
        }}
      >
        <div style={{ display: 'flex', fontSize: 28, color: 'rgba(255,255,255,0.7)' }}>
          {business}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div
            style={{ display: 'flex', fontSize: photo ? 54 : 72, lineHeight: 1.1, lineClamp: 3 }}
          >
            {loot.title}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
            {loot.offerText && (
              <div
                style={{
                  display: 'flex',
                  background: ACCENT,
                  color: '#0c0c0e',
                  borderRadius: 14,
                  padding: '8px 22px',
                  fontSize: 36,
                }}
              >
                {loot.offerText}
              </div>
            )}
            {price && <div style={{ display: 'flex', fontSize: 40 }}>{price}</div>}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div
            style={{
              display: 'flex',
              fontSize: 26,
              color: live ? LIME : 'rgba(255,255,255,0.5)',
            }}
          >
            {live ? `Live now · ${loot.location.name}` : 'This loot has ended'}
          </div>
          <Brand size={44} />
        </div>
      </div>
    </>
  )
}

function card(children) {
  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        width: '100%',
        height: '100%',
        alignItems: 'stretch',
        justifyContent: 'center',
        background: '#0c0c0e',
        color: '#ffffff',
      }}
    >
      {children}
    </div>,
    size
  )
}

function Brand({ size: fontSize }) {
  return (
    <div
      style={{ display: 'flex', alignSelf: 'center', fontSize, color: ACCENT, letterSpacing: -1 }}
    >
      Loot
    </div>
  )
}

/**
 * The loot's photo as a data URL, or null: the card is drawn without a photo when it can't be
 * fetched within a few seconds or isn't JPEG, PNG or WebP.
 */
async function photoData(url) {
  if (!url) return null
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) })
    const type = res.headers.get('content-type')?.split(';')[0].trim()
    if (!res.ok || !PHOTO_TYPES.includes(type)) return null
    return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`
  } catch {
    return null
  }
}
