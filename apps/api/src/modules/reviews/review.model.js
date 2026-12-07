import { Schema, model } from 'mongoose'
import { Business, toRating } from '../businesses/business.model.js'

// One review per person per business, from people who redeemed loot there. A review hidden by reports
// (`hiddenAt`) leaves the business's rating until an admin shows it again.
const reviewSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    rating: { type: Number, min: 1, max: 5, required: true },
    text: { type: String, default: '' },
    hiddenAt: { type: Date },
  },
  { collection: 'reviews', timestamps: true },
)
reviewSchema.index({ userId: 1, businessId: 1 }, { unique: true })
// A business's reviews, newest first; also the rating recount.
reviewSchema.index({ businessId: 1, _id: -1 })

export const Review = model('Review', reviewSchema)

/**
 * Recounts a business's rating from its visible reviews and stores it. A recount, not an increment, so
 * edits, hides and deletions can't drift it.
 */
export async function refreshRating(businessId) {
  const [totals] = await Review.aggregate([
    { $match: { businessId, hiddenAt: null } },
    { $group: { _id: null, sum: { $sum: '$rating' }, count: { $sum: 1 } } },
  ])
  const rating = { sum: totals?.sum ?? 0, count: totals?.count ?? 0 }
  await Business.updateOne({ _id: businessId }, { rating })
  return toRating(rating)
}

/** Review (author populated or passed) → the shared `Review` shape. */
export function toPublicReview(review, author) {
  return {
    reviewId: review._id.toString(),
    businessId: review.businessId.toString(),
    rating: review.rating,
    text: review.text,
    author: {
      userId: review.userId.toString(),
      name: author?.name ?? '',
      username: author?.username ?? null,
      profilePicture: author?.profilePicture ?? '',
    },
    hiddenAt: review.hiddenAt?.toISOString() ?? null,
    createdAt: review.createdAt.toISOString(),
    updatedAt: review.updatedAt.toISOString(),
  }
}
