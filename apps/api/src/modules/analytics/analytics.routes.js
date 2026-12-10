import { AnalyticsQuery, LIVE_LOOT_STATUSES } from '@loot/shared'
import { Router } from 'express'
import { forbidden } from '../../lib/errors.js'
import { validateQuery } from '../../middleware/validate.js'
import { planFor } from '../businesses/business.model.js'
import { Claim } from '../engagement/claim.model.js'
import { Save } from '../engagement/save.model.js'
import { Loot } from '../loot/loot.model.js'
import { effectiveStatus } from '../loot/loot.serialize.js'
import { LootActivity } from './activity.model.js'

const DAY_MS = 86_400_000
const TOP_LOOT = 5

const zero = () => ({ views: 0, saves: 0, claims: 0, redemptions: 0, shares: 0 })

/** The last `days` calendar dates in `timeZone`, oldest first, as YYYY-MM-DD (today last). */
function lastDates(days, timeZone, now) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(now)
    .split('-')
    .map(Number)
  const [year, month, day] = today
  const dates = []
  for (let back = days - 1; back >= 0; back--) {
    dates.push(new Date(Date.UTC(year, month - 1, day - back)).toISOString().slice(0, 10))
  }
  return dates
}

/**
 * Counts per (date in `timeZone`, loot) since `since`, from any collection with a date field
 * and a `lootId`. `sums` is the $group accumulators, e.g. `{ claims: { $sum: 1 } }`.
 */
function countByDayAndLoot(Model, match, dateField, sums, { since, timeZone }) {
  return Model.aggregate([
    { $match: { ...match, [dateField]: { $gte: since } } },
    {
      $group: {
        _id: {
          date: { $dateToString: { format: '%Y-%m-%d', date: `$${dateField}`, timezone: timeZone } },
          lootId: '$lootId',
        },
        ...sums,
      },
    },
  ])
}

/** Every loot's own lifetime counters, summed, and how many are live now. */
async function lifetimeCounts(businessId, now) {
  const [row] = await Loot.aggregate([
    { $match: { businessId } },
    {
      $group: {
        _id: null,
        views: { $sum: '$viewCount' },
        saves: { $sum: '$saveCount' },
        claims: { $sum: '$claimCount' },
        redemptions: { $sum: '$redeemedCount' },
        shares: { $sum: '$shareCount' },
        liveLoot: {
          $sum: { $cond: [{ $and: [{ $in: ['$status', LIVE_LOOT_STATUSES] }, { $gt: ['$expiryAt', now] }] }, 1, 0] },
        },
      },
    },
    { $project: { _id: 0 } },
  ])
  return row ?? { ...zero(), liveLoot: 0 }
}

/**
 * GET /v1/businesses/me/analytics — engagement over the last 7, 30 or 90 calendar days in the
 * business's time zone. Saves, claims and redemptions come from their own records (a save
 * removed since no longer counts); views and shares from half-hour activity slots (exact in
 * whole- and half-hour time zones; in a 45-minute zone such as Nepal's, a slot that straddles
 * midnight counts toward the day it starts in).
 */
export function createAnalyticsRouter({ guards }) {
  const router = Router()

  router.get('/me/analytics', guards.business, validateQuery(AnalyticsQuery), async (req, res) => {
    const { days, timeZone } = req.parsedQuery
    const businessId = req.business._id
    const now = new Date()
    const { limits } = planFor(req.business, now)
    if (days > limits.analyticsDays) {
      throw forbidden('pro_required', `Free businesses see the last ${limits.analyticsDays} days. Pro shows 30 and 90.`)
    }
    const dates = lastDates(days, timeZone, now)
    // A day more than the range, so the first date is complete in any time zone; the dates
    // outside the range are dropped below.
    const window = { since: new Date(now.getTime() - (days + 1) * DAY_MS), timeZone }

    const lootIds = await Loot.distinct('_id', { businessId })
    const [groups, lifetime] = await Promise.all([
      Promise.all([
        countByDayAndLoot(
          LootActivity,
          { businessId },
          'slot',
          { views: { $sum: '$views' }, shares: { $sum: '$shares' } },
          window,
        ),
        countByDayAndLoot(Save, { lootId: { $in: lootIds } }, 'createdAt', { saves: { $sum: 1 } }, window),
        countByDayAndLoot(Claim, { businessId }, 'createdAt', { claims: { $sum: 1 } }, window),
        countByDayAndLoot(Claim, { businessId, status: 'used' }, 'usedAt', { redemptions: { $sum: 1 } }, window),
      ]),
      lifetimeCounts(businessId, now),
    ])

    const daily = new Map(dates.map((date) => [date, { date, ...zero() }]))
    const perLoot = new Map()
    for (const rows of groups) {
      for (const { _id, ...counts } of rows) {
        const day = daily.get(_id.date)
        if (!day) continue
        const key = _id.lootId.toString()
        if (!perLoot.has(key)) perLoot.set(key, zero())
        const loot = perLoot.get(key)
        for (const [metric, n] of Object.entries(counts)) {
          day[metric] += n
          loot[metric] += n
        }
      }
    }

    const totals = zero()
    for (const day of daily.values()) for (const metric of Object.keys(totals)) totals[metric] += day[metric]

    const top = [...perLoot.entries()]
      .sort(([, a], [, b]) => b.claims - a.claims || b.views - a.views)
      .slice(0, TOP_LOOT)
    const titles = new Map(
      (
        await Loot.find({ _id: { $in: top.map(([id]) => id) } })
          .select('title status expiryAt')
          .lean()
      ).map((loot) => [loot._id.toString(), loot]),
    )

    res.json({
      analytics: {
        days,
        timeZone,
        totals,
        daily: [...daily.values()],
        topLoot: top
          .filter(([id]) => titles.has(id))
          .map(([id, counts]) => ({
            lootId: id,
            title: titles.get(id).title,
            status: effectiveStatus(titles.get(id)),
            ...counts,
          })),
        lifetime,
      },
    })
  })

  return router
}
