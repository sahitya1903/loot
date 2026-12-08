// Feed ranking, trending decay and urgency countdowns.

import { MAX_BOOST_MULTIPLIER } from './models.js'

const HOUR_MS = 3600_000
const TWO_HOURS_MS = 2 * HOUR_MS
const DAY_MS = 24 * HOUR_MS

// ---------------------------------------------------------------- feed score

// Feed ranking score. Each signal is normalized to 0..1 and weighted, so no single
// signal dominates; a paid boost multiplies the total by at most MAX_BOOST_MULTIPLIER,
// and a signed-in viewer's affinity (followed business, favourite categories, taste) by at most
// 1 + MAX_AFFINITY_LIFT. Both reorder close calls; neither buries a better nearby loot.
//
// apps/api evaluates the same formula inside MongoDB (src/modules/feed/score.js);
// a test there asserts both agree. Change the two together.

export const RANKING_WEIGHTS = Object.freeze({
  distance: 0.35,
  freshness: 0.2,
  urgency: 0.15,
  engagement: 0.2,
  trending: 0.1,
})

export const RANKING_PARAMS = Object.freeze({
  /** Freshness is 0.5 at this age. */
  freshnessHalfLifeHours: 12,
  /** Urgency rises linearly over the last this-many hours. */
  urgencyWindowHours: 24,
  /** Engagement velocity (weighted actions per hour) that scores 0.5. */
  engagementHalfSaturation: 5,
  /** trendingScore that scores 0.5. */
  trendingHalfSaturation: 10,
})

/** A viewer's affinity lifts a loot's score by at most this share (×1.2). */
export const MAX_AFFINITY_LIFT = 0.2

/**
 * How affinity is made: following the business, how much of the viewer's recent activity is in the category, and
 * how close the loot's text is to what they saved and claimed recently (taste, from embeddings).
 */
export const AFFINITY_WEIGHTS = Object.freeze({ follow: 0.5, category: 0.3, taste: 0.2 })

/**
 * Embedding similarity (cosine, -1..1) at or below this counts as no match. Text embeddings of unrelated offers
 * still score well above 0, so the match is measured from here. A starting value: tune it with real data.
 */
export const TASTE_FLOOR = 0.5

/** Saves and claims from this many days back shape a viewer's favourite categories. */
export const AFFINITY_WINDOW_DAYS = 30

const clamp01 = (value) => Math.min(Math.max(value, 0), 1)

/** How well a similarity (cosine of two embeddings) matches, 0..1; 0 without one. */
export function tasteMatch(similarity) {
  if (similarity == null) return 0
  return clamp01((similarity - TASTE_FLOOR) / (1 - TASTE_FLOOR))
}

/**
 * A viewer's affinity for one loot, 0..1.
 * @param {{ followed: boolean, categoryShare: number, similarity?: number | null }} signals categoryShare: the
 *   share (0..1) of the viewer's recent saves and claims (claims count double) that were in this loot's category;
 *   similarity: the cosine between the loot's embedding and the viewer's taste (none without embeddings)
 */
export function affinityOf({ followed, categoryShare, similarity }) {
  return Math.min(
    1,
    AFFINITY_WEIGHTS.follow * (followed ? 1 : 0) +
      AFFINITY_WEIGHTS.category * clamp01(categoryShare ?? 0) +
      AFFINITY_WEIGHTS.taste * tasteMatch(similarity),
  )
}

/**
 * @param {object} loot
 * @param {number} loot.distanceKm
 * @param {number} loot.radiusKm the radius the viewer searched
 * @param {string | number | Date} loot.createdAt
 * @param {string | number | Date} loot.expiryAt
 * @param {number} [loot.saveCount]
 * @param {number} [loot.claimCount]
 * @param {number} [loot.shareCount]
 * @param {number} [loot.trendingScore]
 * @param {{ active?: boolean, multiplier?: number, endsAt?: string | number | Date }} [loot.boost]
 * @param {number} [loot.affinity] the viewer's affinity (affinityOf), 0..1; 0 when signed out
 * @param {number} [now] epoch ms
 * @returns {number}
 */
export function scoreLoot(loot, now = Date.now()) {
  const p = RANKING_PARAMS
  const w = RANKING_WEIGHTS

  const distance = 1 - Math.min(loot.distanceKm / loot.radiusKm, 1)

  const ageHours = Math.max(0, (now - new Date(loot.createdAt).getTime()) / HOUR_MS)
  const freshness = p.freshnessHalfLifeHours / (p.freshnessHalfLifeHours + ageHours)

  const hoursLeft = Math.max(0, (new Date(loot.expiryAt).getTime() - now) / HOUR_MS)
  const urgency = Math.max(0, 1 - hoursLeft / p.urgencyWindowHours)

  const actions = (loot.saveCount ?? 0) + 2 * (loot.claimCount ?? 0) + (loot.shareCount ?? 0)
  const velocity = actions / (ageHours + 2)
  const engagement = velocity / (velocity + p.engagementHalfSaturation)

  const trendingScore = Math.max(0, loot.trendingScore ?? 0)
  const trending = trendingScore / (trendingScore + p.trendingHalfSaturation)

  const base =
    w.distance * distance +
    w.freshness * freshness +
    w.urgency * urgency +
    w.engagement * engagement +
    w.trending * trending

  const boost = loot.boost
  const boosted = boost?.active && boost.endsAt && new Date(boost.endsAt).getTime() > now
  const multiplier = boosted ? Math.min(Math.max(boost.multiplier ?? 1, 1), MAX_BOOST_MULTIPLIER) : 1

  const affinity = Math.min(Math.max(loot.affinity ?? 0, 0), 1)
  return base * multiplier * (1 + MAX_AFFINITY_LIFT * affinity)
}

// ---------------------------------------------------------------- trending

// Trending score: engagement points that decay exponentially, so it measures what's hot
// right now rather than all-time totals. apps/api adds points as people save, claim and
// share, and a job decays every live loot's score and moves it between `active` and `trending`.

/** Points one action adds. Same weights as the engagement signal in scoreLoot. */
export const TRENDING_POINTS = Object.freeze({ save: 1, claim: 2, share: 1 })

/** A point is worth half as much after this many hours. */
export const TRENDING_HALF_LIFE_HOURS = 3

/** A live loot becomes `trending` at this score, and drops back to `active` below half of it. */
export const TRENDING_THRESHOLD = 10

/** Scores below this are rounded down to 0, so long-dead loot leaves the Trending feed. */
export const TRENDING_MIN_SCORE = 0.01

/**
 * The score after `elapsedMs` of decay.
 * @param {number} score
 * @param {number} elapsedMs
 */
export function decayTrendingScore(score, elapsedMs) {
  const decayed = Math.max(0, score) * 0.5 ** (Math.max(0, elapsedMs) / (TRENDING_HALF_LIFE_HOURS * 3600_000))
  return decayed < TRENDING_MIN_SCORE ? 0 : decayed
}

// ---------------------------------------------------------------- urgency

// Urgency tier and countdown label: drive the expiry chip, pulse and "Ending soon" copy.

/**
 * @param {string | number | null | undefined} expiryAt ISO-8601 string (as the API returns) or epoch ms
 * @returns {number} epoch ms, or 0 when missing/unparseable
 */
export function expiryAtToMs(expiryAt) {
  if (!expiryAt) return 0
  if (typeof expiryAt === 'number') return expiryAt
  const ms = Date.parse(expiryAt)
  return Number.isNaN(ms) ? 0 : ms
}

/** @returns {'normal' | 'warm' | 'urgent' | 'expired'} */
export function urgencyTier(expiryAt) {
  const ms = expiryAtToMs(expiryAt) - Date.now()
  if (ms <= 0) return 'expired'
  if (ms < TWO_HOURS_MS) return 'urgent'
  if (ms < DAY_MS) return 'warm'
  return 'normal'
}

export function countdown(expiryAt) {
  const ms = expiryAtToMs(expiryAt) - Date.now()
  if (ms <= 0) {
    return { totalSeconds: 0, label: 'Expired', tier: 'expired' }
  }
  const totalSeconds = Math.floor(ms / 1000)
  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  let label
  if (days > 0) label = `${days}d ${hours}h`
  else if (hours > 0) label = `${hours}h ${minutes}m`
  else if (minutes >= 1) label = `${minutes}m ${seconds.toString().padStart(2, '0')}s`
  else label = `${seconds}s`

  return { totalSeconds, label, tier: urgencyTier(expiryAt) }
}
