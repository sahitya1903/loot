// Reports and the moderation queue.
//   POST /reports                 any signed-in user reports a loot or a business (once each)
//   GET  /admin/reports           admins: reported loot and businesses with open reports
//   POST /admin/reports/resolve   admins: close one target's open reports (hide, dismiss, actioned)
// A live loot with REPORT_HIDE_THRESHOLD open reports from different people is hidden at once: archived
// with `hiddenAt`, so every "live" check already leaves it out, and only its business can open it.

import { REPORT_HIDE_THRESHOLD, ReportBody, ResolveReportsBody } from '@loot/shared'
import { Router } from 'express'
import { forbidden, notFound } from '../../lib/errors.js'
import { getAuth } from '../../middleware/auth.js'
import { rateLimit } from '../../middleware/rateLimit.js'
import { validateBody } from '../../middleware/validate.js'
import { Business } from '../businesses/business.model.js'
import { liveStatusFor } from '../loot/lifecycle.js'
import { Loot } from '../loot/loot.model.js'
import { Report } from './report.model.js'

const QUEUE_LIMIT = 100
const REPORTS_SHOWN = 10

const targetNotFound = () => notFound('report_target_not_found', 'There is nothing to report there')

/** Hides a loot (idempotent). Returns the loot when this call hid it. */
async function hideLoot(lootId, now) {
  const loot = await Loot.findOne({ _id: lootId, status: { $ne: 'draft' }, hiddenAt: null })
  if (!loot) return null
  return Loot.findOneAndUpdate(
    { _id: loot._id, hiddenAt: null },
    { hiddenAt: now, status: 'archived', archivedAt: loot.status === 'archived' ? loot.archivedAt : now },
    { returnDocument: 'after' },
  )
}

/** Shows a hidden loot again, back in its lifecycle unless its business had archived it. */
async function unhideLoot(lootId, now) {
  const loot = await Loot.findOne({ _id: lootId, hiddenAt: { $ne: null } })
  if (!loot) return null
  const archivedByReports = loot.archivedAt?.getTime() === loot.hiddenAt.getTime()
  return Loot.findOneAndUpdate(
    { _id: loot._id, hiddenAt: loot.hiddenAt },
    archivedByReports
      ? { $set: { status: liveStatusFor(loot.expiryAt, now.getTime()) }, $unset: { hiddenAt: 1, archivedAt: 1 } }
      : { $unset: { hiddenAt: 1 } },
    { returnDocument: 'after' },
  )
}

/** The loot's or business's owner, or throws when there's nothing visible to report. */
async function targetOwner({ targetType, targetId }) {
  if (targetType === 'business') {
    const business = await Business.findById(targetId).select('ownerUserId').lean()
    if (!business) throw targetNotFound()
    return business.ownerUserId
  }
  const loot = await Loot.findById(targetId).select('businessId status').lean()
  if (!loot || loot.status === 'draft') throw targetNotFound()
  const business = await Business.findById(loot.businessId).select('ownerUserId').lean()
  return business?.ownerUserId ?? null
}

/** Titles and pictures for the queue; a deleted target still shows, so its reports can be closed. */
async function describeTargets(groups) {
  const ids = (type) => groups.filter((g) => g._id.targetType === type).map((g) => g._id.targetId)
  const [loot, businesses] = await Promise.all([
    Loot.find({ _id: { $in: ids('loot') } })
      .select('title offerText description media businessId hiddenAt')
      .lean(),
    Business.find({ _id: { $in: ids('business') } })
      .select('businessName logo about')
      .lean(),
  ])
  const owners = await Business.find({ _id: { $in: loot.map((l) => l.businessId) } })
    .select('businessName')
    .lean()
  const byId = (rows) => new Map(rows.map((row) => [row._id.toString(), row]))
  const lootById = byId(loot)
  const businessById = byId([...businesses, ...owners])

  return groups.map(({ _id: { targetType, targetId }, openReports, lastReportedAt, reports }) => {
    const id = targetId.toString()
    const lootRow = targetType === 'loot' ? lootById.get(id) : null
    const businessRow = businessById.get(targetType === 'loot' ? lootRow?.businessId.toString() : id)
    return {
      targetType,
      targetId: id,
      title: (targetType === 'loot' ? lootRow?.title : businessRow?.businessName) ?? 'Deleted',
      imageUrl: (targetType === 'loot' ? lootRow?.media?.[0]?.url : businessRow?.logo) || null,
      businessName: targetType === 'loot' ? (businessRow?.businessName ?? null) : null,
      // What the reporters saw: hidden loot can't be opened from its public page.
      description:
        (targetType === 'loot'
          ? [lootRow?.offerText, lootRow?.description].filter(Boolean).join(' · ')
          : businessRow?.about) || null,
      hiddenAt: lootRow?.hiddenAt?.toISOString() ?? null,
      openReports,
      reports: reports.map((r) => ({ reason: r.reason, note: r.note ?? null, createdAt: r.createdAt.toISOString() })),
      lastReportedAt: lastReportedAt.toISOString(),
    }
  })
}

/**
 * @param {object} deps
 * @param {object} deps.guards
 * @param {import('ioredis').Redis} deps.redis
 * @param {{ lootCounters: Function }} deps.realtime
 * @param {{ scheduleLoot: Function }} deps.lifecycle
 * @param {import('pino').Logger} deps.logger
 */
export function createReportsRouter({ guards, redis, realtime, lifecycle, logger }) {
  const router = Router()

  router.post(
    '/reports',
    guards.auth,
    rateLimit(redis, { name: 'report-user', limit: 20, windowSeconds: 60 * 60, key: (req) => req.auth?.userId }),
    validateBody(ReportBody),
    async (req, res) => {
      const { userId } = getAuth(req)
      const { targetType, targetId, reason, note } = req.body
      const owner = await targetOwner(req.body)
      if (owner?.toString() === userId) throw forbidden('own_content', "You can't report your own loot or business")

      let created = false
      try {
        const result = await Report.updateOne(
          { reporterId: userId, targetType, targetId },
          { $setOnInsert: { reason, ...(note ? { note } : {}), status: 'open' } },
          { upsert: true },
        )
        created = result.upsertedCount === 1
      } catch (err) {
        // The same person reporting twice at once: the other request saved it.
        if (err.code !== 11000) throw err
      }

      if (created && targetType === 'loot') {
        const open = await Report.countDocuments({ targetType, targetId, status: 'open' })
        if (open >= REPORT_HIDE_THRESHOLD) {
          const hidden = await hideLoot(targetId, new Date())
          if (hidden) {
            realtime.lootCounters(hidden)
            logger.warn({ lootId: targetId, openReports: open }, 'Loot hidden after reports: review it')
          }
        }
      }
      res.status(created ? 201 : 200).json({ ok: true })
    },
  )

  router.get('/admin/reports', guards.admin, async (_req, res) => {
    const groups = await Report.aggregate([
      { $match: { status: 'open' } },
      { $sort: { _id: -1 } },
      {
        $group: {
          _id: { targetType: '$targetType', targetId: '$targetId' },
          openReports: { $sum: 1 },
          lastReportedAt: { $max: '$createdAt' },
          reports: { $push: { reason: '$reason', note: '$note', createdAt: '$createdAt' } },
        },
      },
      { $sort: { openReports: -1, lastReportedAt: -1 } },
      { $limit: QUEUE_LIMIT },
      { $set: { reports: { $slice: ['$reports', REPORTS_SHOWN] } } },
    ])
    res.json({ items: await describeTargets(groups) })
  })

  router.post('/admin/reports/resolve', guards.admin, validateBody(ResolveReportsBody), async (req, res) => {
    const { targetType, targetId, action } = req.body
    const now = new Date()
    if (targetType === 'loot') {
      const changed = action === 'hide' ? await hideLoot(targetId, now) : await unhideLoot(targetId, now)
      if (changed) {
        realtime.lootCounters(changed)
        if (action === 'dismiss' && changed.status !== 'archived') {
          Promise.resolve()
            .then(() => lifecycle.scheduleLoot(changed))
            .catch((err) =>
              logger.warn({ err, lootId: targetId }, 'Could not schedule lifecycle jobs; the sweeper will catch up'),
            )
        }
      }
    }
    await Report.updateMany(
      { targetType, targetId, status: 'open' },
      {
        status: action === 'dismiss' ? 'dismissed' : 'actioned',
        resolvedAt: now,
        resolvedBy: getAuth(req).userId,
      },
    )
    res.json({ ok: true })
  })

  return router
}
