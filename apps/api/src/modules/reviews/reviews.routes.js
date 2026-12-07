// Reviews of a business, by people who redeemed loot there.
//   GET    /businesses/:businessId/reviews      newest first; signed in, also your own and whether you may review
//   PUT    /businesses/:businessId/reviews/me   write or replace your review (personal accounts)
//   DELETE /businesses/:businessId/reviews/me
// Reviews are reportable (modules/reports); hidden ones leave the list and the rating.

import { PageQuery, ReviewBody } from '@loot/shared'
import { Router } from 'express'
import { decodeCursor, paginate } from '../../lib/cursor.js'
import { badRequest, forbidden, notFound } from '../../lib/errors.js'
import { parseObjectId } from '../../lib/ids.js'
import { getAuth } from '../../middleware/auth.js'
import { validateBody, validateQuery } from '../../middleware/validate.js'
import { Business } from '../businesses/business.model.js'
import { Claim } from '../engagement/claim.model.js'
import { User } from '../users/user.model.js'
import { Review, refreshRating, toPublicReview } from './review.model.js'

const AUTHOR_FIELDS = 'name username profilePicture'

const businessNotFound = () => notFound('business_not_found', 'Business not found')

async function existingBusinessId(req) {
  const businessId = parseObjectId(req.params.businessId, businessNotFound)
  if (!(await Business.exists({ _id: businessId }))) throw businessNotFound()
  return businessId
}

/** Whether the user redeemed loot at the business. */
const hasRedeemedAt = (userId, businessId) => Claim.exists({ userId, businessId, status: 'used' }).then(Boolean)

/** @param {{ optionalAuth: Function, personal: Function[] }} guards */
export function createReviewsRouter(guards) {
  const router = Router()

  router.get('/:businessId/reviews', guards.optionalAuth, validateQuery(PageQuery), async (req, res) => {
    const businessId = await existingBusinessId(req)
    const { cursor, limit } = req.parsedQuery
    const after = decodeCursor(cursor)
    const invalidCursor = () => badRequest('invalid_cursor', 'Pagination cursor is invalid')
    const rows = await Review.find({
      businessId,
      hiddenAt: null,
      ...(after ? { _id: { $lt: parseObjectId(after.id, invalidCursor) } } : {}),
    })
      .sort({ _id: -1 })
      .limit(limit + 1)
      .populate('userId', AUTHOR_FIELDS)
      .lean()
    const { page, cursor: next } = paginate(rows, limit, (last) => ({ id: last._id.toString() }))
    const withAuthor = (review) => toPublicReview({ ...review, userId: review.userId._id }, review.userId)

    // Only personal accounts claim loot, so a redemption also means the viewer can review.
    const userId = req.auth?.userId
    const [mine, canReview] = await Promise.all([
      userId ? Review.findOne({ userId, businessId }).populate('userId', AUTHOR_FIELDS).lean() : null,
      userId ? hasRedeemedAt(userId, businessId) : false,
    ])
    res.json({
      items: page.filter((r) => r.userId).map(withAuthor),
      cursor: next,
      mine: mine ? withAuthor(mine) : null,
      canReview,
    })
  })

  router.put('/:businessId/reviews/me', guards.personal, validateBody(ReviewBody), async (req, res) => {
    const { userId } = getAuth(req)
    const businessId = await existingBusinessId(req)
    if (!(await hasRedeemedAt(userId, businessId))) {
      throw forbidden('review_needs_redemption', 'Redeem loot here first, then tell people how it went')
    }
    const { rating, text } = req.body
    const review = await Review.findOneAndUpdate(
      { userId, businessId },
      { rating, text },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    )
    const [author, businessRating] = await Promise.all([
      User.findById(userId).select(AUTHOR_FIELDS).lean(),
      refreshRating(businessId),
    ])
    res.json({ review: toPublicReview(review, author), rating: businessRating })
  })

  router.delete('/:businessId/reviews/me', guards.personal, async (req, res) => {
    const { userId } = getAuth(req)
    const businessId = parseObjectId(req.params.businessId, businessNotFound)
    await Review.deleteOne({ userId, businessId })
    res.json({ rating: await refreshRating(businessId) })
  })

  return router
}
