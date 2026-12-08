import {
  BusinessLootQuery,
  CreateLootBody,
  LIVE_LOOT_STATUSES,
  MIN_LOOT_LIFETIME_MS,
  ShareBody,
  SimilarLootQuery,
  TASTE_FLOOR,
  TRENDING_POINTS,
  UpdateLootBody,
  ViewBody,
  checkLootRules,
  haversineKm,
  isLootEditable,
} from '@loot/shared'
import { Router } from 'express'
import { decodeCursor, paginate } from '../../lib/cursor.js'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js'
import { parseObjectId } from '../../lib/ids.js'
import { getAuth } from '../../middleware/auth.js'
import { rateLimit } from '../../middleware/rateLimit.js'
import { validateBody, validateQuery } from '../../middleware/validate.js'
import { recordActivity } from '../analytics/activity.model.js'
import { Business, planFor } from '../businesses/business.model.js'
import { EMBEDDED_FIELDS, similarityExpression } from './embeddings.js'
import { liveStatusFor } from './lifecycle.js'
import { loadViewerStates, toFeedItems } from './loot.hydrate.js'
import { Loot, liveLootFilter } from './loot.model.js'
import { toLoot, toLootCounters } from './loot.serialize.js'

export const lootNotFound = () => notFound('loot_not_found', 'Loot not found')

/** A user's shares of one loot earn trending points once per this window. */
export const SHARE_POINTS_WINDOW_SECONDS = 24 * 3600

/** "More like this nearby": live loot this close to the one shown, the nearest this many considered. */
const SIMILAR_RADIUS_KM = 5
const SIMILAR_CANDIDATES = 200
const SIMILAR_RESULTS = 6

/** Location fields a loot copies from its branch. */
export function branchFields(branch) {
  return {
    branchId: branch._id,
    location: { type: 'Point', coordinates: [...branch.location.coordinates] },
    geoHash: branch.geoHash,
    locationName: branch.name,
    address: branch.address,
    outletInfo: { hours: branch.hours, phone: branch.phone },
  }
}

function findBranch(business, branchId) {
  const branch = business.branches.id(branchId)
  if (!branch) {
    throw badRequest('branch_not_found', 'That branch is not one of your locations', [
      { path: 'branchId', message: 'Unknown branch' },
    ])
  }
  return branch
}

/** The caller's own loot. Other businesses' loot is indistinguishable from missing. */
async function ownLoot(req) {
  const lootId = parseObjectId(req.params.lootId, lootNotFound)
  const loot = await Loot.findOne({ _id: lootId, businessId: req.business._id })
  if (!loot) throw lootNotFound()
  return loot
}

async function isOwner(req, businessId) {
  if (!req.auth) return false
  return Boolean(await Business.exists({ _id: businessId, ownerUserId: req.auth.userId }))
}

/** Loot anyone may read: everything except other businesses' drafts. */
export async function visibleLoot(req) {
  const lootId = parseObjectId(req.params.lootId, lootNotFound)
  const loot = await Loot.findById(lootId)
  if (!loot) throw lootNotFound()
  // Drafts and loot hidden by reports are only for their business.
  if ((loot.status === 'draft' || loot.hiddenAt) && !(await isOwner(req, loot.businessId))) throw lootNotFound()
  return loot
}

/**
 * Free businesses have a few live loot at a time (PLAN_LIMITS). Counted, not locked: two publishes
 * at the same moment can go one over, which is harmless.
 */
async function checkLiveLootLimit(business, now) {
  const { limits } = planFor(business, new Date(now))
  if (limits.liveLoot === null) return
  const live = await Loot.countDocuments({ businessId: business._id, ...liveLootFilter(new Date(now)) })
  if (live >= limits.liveLoot) {
    throw forbidden(
      'pro_required',
      `Free businesses can have ${limits.liveLoot} live loot at a time. Pro has no limit.`,
    )
  }
}

/**
 * @param {object} deps
 * @param {{ auth: Function[], optionalAuth: Function, business: Function[] }} deps.guards
 * @param {import('ioredis').Redis} deps.redis
 * @param {{ scheduleLoot: (loot: object) => unknown }} deps.lifecycle
 * @param {{ lootCounters: Function, lootPublished: Function }} deps.realtime Socket.io publisher
 * @param {{ lootPublished: (loot: object) => unknown }} deps.alerts follower alert fan-out
 * @param {{ lootPhotosChanged: (loot: object) => unknown }} deps.photoChecks automatic photo moderation
 * @param {import('pino').Logger} deps.logger
 */
export function createLootRouter({ guards, redis, lifecycle, realtime, alerts, photoChecks, logger }) {
  const router = Router()

  function schedule(loot) {
    Promise.resolve()
      .then(() => lifecycle.scheduleLoot(loot))
      .catch((err) =>
        logger.warn({ err, lootId: loot.id }, 'Could not schedule lifecycle jobs; the sweeper will catch up'),
      )
  }

  function published(loot, business) {
    schedule(loot)
    realtime.lootPublished(loot, business)
    alerts.lootPublished(loot)
    photoChecks.lootPhotosChanged(loot)
  }

  router.post('/', guards.business, validateBody(CreateLootBody), async (req, res) => {
    const { branchId, status, ...fields } = req.body
    const branch = findBranch(req.business, branchId)
    const now = Date.now()
    const live = status === 'active'
    if (live) await checkLiveLootLimit(req.business, now)

    const loot = await Loot.create({
      ...fields,
      ...branchFields(branch),
      businessId: req.business._id,
      status: live ? liveStatusFor(fields.expiryAt, now) : 'draft',
      publishedAt: live ? new Date(now) : undefined,
    })
    if (live) published(loot, req.business)
    res.status(201).json({ loot: toLoot(loot, req.business) })
  })

  router.patch('/:lootId', guards.business, validateBody(UpdateLootBody), async (req, res) => {
    const loot = await ownLoot(req)
    if (!isLootEditable(loot)) {
      throw conflict('loot_not_editable', 'Expired or archived loot cannot be edited')
    }

    const changes = req.body
    const merged = (key) => (key in changes ? (changes[key] ?? undefined) : (loot[key] ?? undefined))
    const issues = []
    checkLootRules(
      {
        offerText: merged('offerText'),
        originalPrice: merged('originalPrice'),
        offerPrice: merged('offerPrice'),
        expiryAt: changes.expiryAt,
      },
      { addIssue: (issue) => issues.push({ path: issue.path.join('.'), message: issue.message }) },
    )
    if (issues.length) throw badRequest('validation_failed', 'Request is invalid', issues)

    const $set = {}
    const $unset = {}
    for (const [key, value] of Object.entries(changes)) {
      if (key === 'branchId') continue
      if (value === null && key !== 'totalQuantity') $unset[key] = ''
      else $set[key] = value
    }
    if (changes.branchId) Object.assign($set, branchFields(findBranch(req.business, changes.branchId)))
    // New text, new embedding (the embeddings job makes it again).
    if (EMBEDDED_FIELDS.some((field) => field in changes)) $unset.embedding = ''
    const isLive = LIVE_LOOT_STATUSES.includes(loot.status)
    if (changes.expiryAt && isLive) $set.status = liveStatusFor(changes.expiryAt, Date.now(), loot.status)

    // Optimistic: the status must not have moved since we read it, and a new quantity can
    // never drop below what has already been claimed (checked atomically against claims).
    const filter = { _id: loot._id, status: loot.status }
    if (changes.totalQuantity != null) filter.claimCount = { $lte: changes.totalQuantity }
    const update = Object.keys($unset).length ? { $set, $unset } : { $set }
    const updated = await Loot.findOneAndUpdate(filter, update, { returnDocument: 'after', runValidators: true })

    if (!updated) {
      const fresh = await Loot.findById(loot._id).select('claimCount').lean()
      if (changes.totalQuantity != null && fresh && fresh.claimCount > changes.totalQuantity) {
        throw conflict('quantity_below_claims', `Already claimed ${fresh.claimCount} times`, {
          claimCount: fresh.claimCount,
        })
      }
      throw conflict('loot_changed', 'This loot changed while you were editing it, try again')
    }

    if (changes.expiryAt && isLive) schedule(updated)
    if (changes.media && isLive) photoChecks.lootPhotosChanged(updated)
    realtime.lootCounters(updated)
    res.json({ loot: toLoot(updated, req.business) })
  })

  router.post('/:lootId/publish', guards.business, async (req, res) => {
    const loot = await ownLoot(req)
    if (loot.status !== 'draft') throw conflict('loot_not_draft', 'Only drafts can be published')
    const now = Date.now()
    if (loot.expiryAt.getTime() < now + MIN_LOOT_LIFETIME_MS) {
      throw conflict('loot_expiry_too_soon', 'Set a later expiry before publishing')
    }
    await checkLiveLootLimit(req.business, now)
    const updated = await Loot.findOneAndUpdate(
      { _id: loot._id, status: 'draft' },
      { status: liveStatusFor(loot.expiryAt, now), publishedAt: new Date(now) },
      { returnDocument: 'after' },
    )
    if (!updated) throw conflict('loot_not_draft', 'Only drafts can be published')
    published(updated, req.business)
    res.json({ loot: toLoot(updated, req.business) })
  })

  router.post('/:lootId/archive', guards.business, async (req, res) => {
    const loot = await ownLoot(req)
    const updated = await Loot.findOneAndUpdate(
      { _id: loot._id, status: { $ne: 'archived' } },
      { status: 'archived', archivedAt: new Date() },
      { returnDocument: 'after' },
    )
    if (!updated) throw conflict('loot_already_archived', 'This loot is already archived')
    realtime.lootCounters(updated)
    res.json({ loot: toLoot(updated, req.business) })
  })

  router.get('/:lootId', guards.optionalAuth, async (req, res) => {
    const loot = await visibleLoot(req)
    const [business, viewers] = await Promise.all([
      Business.findById(loot.businessId).lean(),
      loadViewerStates(req.auth?.userId, [loot]),
    ])
    res.json({ loot: toLoot(loot, business, viewers?.get(loot.id)) })
  })

  // "More like this nearby": live loot within SIMILAR_RADIUS_KM of this one, most similar text first (embeddings.js).
  // Without embeddings (recommendations off, or not made yet), the nearest loot of the same category.
  router.get('/:lootId/similar', guards.optionalAuth, validateQuery(SimilarLootQuery), async (req, res) => {
    const loot = await visibleLoot(req)
    const { embedding } = (await Loot.findById(loot._id).select('+embedding').lean()) ?? {}
    const similarity = embedding ? similarityExpression('$embedding', embedding) : null
    const rows = await Loot.aggregate([
      {
        $geoNear: {
          near: { type: 'Point', coordinates: loot.location.coordinates },
          key: 'location',
          distanceField: 'distanceMeters',
          maxDistance: SIMILAR_RADIUS_KM * 1000,
          spherical: true,
          query: { ...liveLootFilter(), _id: { $ne: loot._id }, ...(similarity ? {} : { category: loot.category }) },
        },
      },
      { $limit: SIMILAR_CANDIDATES },
      ...(similarity
        ? [
            { $addFields: { similarity } },
            { $match: { similarity: { $gt: TASTE_FLOOR } } },
            { $sort: { similarity: -1, distanceMeters: 1 } },
          ]
        : []),
      { $limit: SIMILAR_RESULTS },
      { $project: { embedding: 0 } },
    ])
    const { latitude, longitude } = req.parsedQuery
    const distanceKm =
      latitude === undefined
        ? (row) => Math.round(row.distanceMeters) / 1000
        : (row) => {
            const [lng, lat] = row.location.coordinates
            return Math.round(haversineKm(latitude, longitude, lat, lng) * 1000) / 1000
          }
    res.json({ items: await toFeedItems(rows, { userId: req.auth?.userId, distanceKm }) })
  })

  router.get('/:lootId/media', guards.optionalAuth, async (req, res) => {
    const loot = await visibleLoot(req)
    res.json({
      urls: loot.media.map((m) => ({ url: m.url, thumbnailUrl: m.thumbnailUrl ?? null, mediaType: m.mediaType })),
    })
  })

  // REST fallback for the `loot:counters` socket event: clients poll this while disconnected.
  router.get('/:lootId/counters', guards.optionalAuth, async (req, res) => {
    res.json({ counters: toLootCounters(await visibleLoot(req)) })
  })

  // Engagement counters. Fire-and-forget from the client; never fail the UI.
  router.post('/:lootId/views', guards.optionalAuth, validateBody(ViewBody), async (req, res) => {
    const lootId = parseObjectId(req.params.lootId, lootNotFound)
    const loot = await Loot.findOneAndUpdate(
      { _id: lootId, ...liveLootFilter() },
      { $inc: { viewCount: 1 } },
      { projection: { businessId: 1 } },
    )
    if (loot) await recordActivity(loot, 'views')
    res.status(204).end()
  })

  router.post(
    '/:lootId/shares',
    guards.auth,
    rateLimit(redis, { name: 'share-user', limit: 20, windowSeconds: 60, key: (req) => req.auth?.userId }),
    validateBody(ShareBody),
    async (req, res) => {
      const { userId } = getAuth(req)
      const lootId = parseObjectId(req.params.lootId, lootNotFound)
      // Every share counts, but only a user's first share of a loot per window adds trending
      // points, so one person can't push a loot up by sharing it over and over.
      const firstShare = await redis.set(
        `share-points:${userId}:${lootId}`,
        '1',
        'EX',
        SHARE_POINTS_WINDOW_SECONDS,
        'NX',
      )
      const loot = await Loot.findOneAndUpdate(
        { _id: lootId, status: { $ne: 'draft' } },
        { $inc: { shareCount: 1, ...(firstShare ? { trendingScore: TRENDING_POINTS.share } : {}) } },
        { projection: { businessId: 1 } },
      )
      if (!loot) throw lootNotFound()
      await recordActivity(loot, 'shares')
      res.status(204).end()
    },
  )

  return router
}

/** GET /v1/businesses/:businessId/loot — public live loot, or any status for the owner. */
export function createBusinessLootRouter({ guards }) {
  const router = Router()

  router.get('/:businessId/loot', guards.optionalAuth, validateQuery(BusinessLootQuery), async (req, res) => {
    const businessId = parseObjectId(req.params.businessId, () => notFound('business_not_found', 'Business not found'))
    const { status, cursor, limit } = req.parsedQuery
    if (status !== 'all_active' && !(await isOwner(req, businessId))) {
      throw forbidden('not_owner', 'Only the business can list these loot')
    }

    const now = new Date()
    const statusFilter = {
      all_active: liveLootFilter(now),
      draft: { status: 'draft' },
      expired: { $or: [{ status: 'expired' }, { status: { $in: LIVE_LOOT_STATUSES }, expiryAt: { $lte: now } }] },
      archived: { status: 'archived' },
      all: {},
    }[status]

    const after = decodeCursor(cursor)
    const query = { businessId, ...statusFilter }
    if (after)
      query._id = { $lt: parseObjectId(after.id, () => badRequest('invalid_cursor', 'Pagination cursor is invalid')) }

    const rows = await Loot.find(query)
      .sort({ _id: -1 })
      .limit(limit + 1)
    const { page, cursor: next } = paginate(rows, limit, (last) => ({ id: last.id }))
    res.json({ items: await toFeedItems(page, { userId: req.auth?.userId }), cursor: next })
  })

  return router
}
