// The shared ranking formula (@loot/shared scoreLoot) as a MongoDB aggregation expression,
// so the feed can score, sort and page inside the database. tests/feed.test.js asserts the
// two give the same numbers; change them together.

import {
  AFFINITY_WEIGHTS,
  MAX_AFFINITY_LIFT,
  MAX_BOOST_MULTIPLIER,
  RANKING_PARAMS,
  RANKING_WEIGHTS,
  TASTE_FLOOR,
} from '@loot/shared'
import { similarityExpression } from '../loot/embeddings.js'

const HOUR_MS = 3600_000

const ratio = (value, halfSaturation) => ({ $divide: [value, { $add: [value, halfSaturation] }] })

/**
 * @param {object} options
 * @param {number} options.radiusKm the viewer's search radius
 * @param {number} options.now epoch ms — fixed per feed session so scores are stable across pages
 * @param {string} [options.distanceField] meters, from $geoNear
 * @param {{ followedBusinessIds: import('mongoose').Types.ObjectId[], categoryShares: Record<string, number>, taste?: number[] | null }} [options.viewer]
 *   a signed-in viewer's affinity signals (viewerAffinity in feed.routes.js); none when signed out
 */
export function scoreExpression({ radiusKm, now, distanceField = '$distanceMeters', viewer }) {
  const p = RANKING_PARAMS
  const w = RANKING_WEIGHTS
  const nowDate = new Date(now)

  const ageHours = {
    $max: [0, { $divide: [{ $subtract: [nowDate, { $ifNull: ['$publishedAt', '$createdAt'] }] }, HOUR_MS] }],
  }
  const hoursLeft = { $max: [0, { $divide: [{ $subtract: ['$expiryAt', nowDate] }, HOUR_MS] }] }
  const actions = {
    $add: [
      { $ifNull: ['$saveCount', 0] },
      { $multiply: [2, { $ifNull: ['$claimCount', 0] }] },
      { $ifNull: ['$shareCount', 0] },
    ],
  }
  const velocity = { $divide: [actions, { $add: [ageHours, 2] }] }
  const trendingScore = { $max: [0, { $ifNull: ['$trendingScore', 0] }] }

  const distance = { $subtract: [1, { $min: [{ $divide: [{ $divide: [distanceField, 1000] }, radiusKm] }, 1] }] }
  const freshness = { $divide: [p.freshnessHalfLifeHours, { $add: [p.freshnessHalfLifeHours, ageHours] }] }
  const urgency = { $max: [0, { $subtract: [1, { $divide: [hoursLeft, p.urgencyWindowHours] }] }] }
  const engagement = ratio(velocity, p.engagementHalfSaturation)
  const trending = ratio(trendingScore, p.trendingHalfSaturation)

  const base = {
    $add: [
      { $multiply: [w.distance, distance] },
      { $multiply: [w.freshness, freshness] },
      { $multiply: [w.urgency, urgency] },
      { $multiply: [w.engagement, engagement] },
      { $multiply: [w.trending, trending] },
    ],
  }
  const multiplier = {
    $cond: [
      { $and: [{ $eq: ['$boost.active', true] }, { $gt: ['$boost.endsAt', nowDate] }] },
      { $min: [{ $max: [{ $ifNull: ['$boost.multiplier', 1] }, 1] }, MAX_BOOST_MULTIPLIER] },
      1,
    ],
  }
  if (!viewer) return { $multiply: [base, multiplier] }

  const followed = { $cond: [{ $in: ['$businessId', viewer.followedBusinessIds] }, 1, 0] }
  const shares = Object.entries(viewer.categoryShares)
  const categoryShare = shares.length
    ? {
        $switch: {
          branches: shares.map(([category, share]) => ({
            case: { $eq: ['$category', category] },
            then: Math.min(Math.max(share, 0), 1),
          })),
          default: 0,
        },
      }
    : 0
  // tasteMatch() from @loot/shared: the similarity above TASTE_FLOOR, scaled to 0..1; 0 without embeddings.
  const tasteMatch = viewer.taste
    ? {
        $let: {
          vars: { similarity: similarityExpression('$embedding', viewer.taste) },
          in: {
            $cond: [
              { $eq: ['$$similarity', null] },
              0,
              {
                $min: [1, { $max: [0, { $divide: [{ $subtract: ['$$similarity', TASTE_FLOOR] }, 1 - TASTE_FLOOR] }] }],
              },
            ],
          },
        },
      }
    : 0
  const affinity = {
    $min: [
      1,
      {
        $add: [
          { $multiply: [AFFINITY_WEIGHTS.follow, followed] },
          { $multiply: [AFFINITY_WEIGHTS.category, categoryShare] },
          { $multiply: [AFFINITY_WEIGHTS.taste, tasteMatch] },
        ],
      },
    ],
  }
  return { $multiply: [base, multiplier, { $add: [1, { $multiply: [MAX_AFFINITY_LIFT, affinity] }] }] }
}
