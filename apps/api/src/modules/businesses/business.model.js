import { BUSINESS_CATEGORIES, PLAN_LIMITS, REGISTRATION_TYPES, geoHash, planTier } from '@loot/shared'
import { Schema, model } from 'mongoose'
import { fromPoint, pointSchema, toPoint } from '../../lib/geo.js'

// Branches are embedded: a business has a handful, and loot copies the branch's
// location onto itself (feeds never join branches).
const branchSchema = new Schema({
  name: { type: String, required: true },
  address: { type: String, required: true },
  location: { type: pointSchema, required: true },
  geoHash: { type: String, required: true },
  hours: { type: String },
  phone: { type: String },
})

const businessSchema = new Schema(
  {
    // One business per professional account.
    ownerUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    businessName: { type: String, required: true, trim: true },
    username: { type: String, required: true, lowercase: true, trim: true, unique: true },
    category: { type: String, enum: BUSINESS_CATEGORIES, required: true },
    logo: { type: String },
    banner: { type: String },
    about: { type: String, default: '' },
    verified: { type: Boolean, default: false },
    verifiedAt: { type: Date },
    // The latest verification request (modules/businesses/verification.routes.js). `verified` is the badge.
    verification: {
      status: { type: String, enum: ['pending', 'rejected'] },
      registrationType: { type: String, enum: REGISTRATION_TYPES },
      registrationNumber: { type: String },
      note: { type: String },
      requestedAt: { type: Date },
      reviewedAt: { type: Date },
      reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
      rejectReason: { type: String },
    },
    branches: { type: [branchSchema], default: [] },
    followersCount: { type: Number, default: 0 },
    totalClaimsCount: { type: Number, default: 0 },
    // Visible reviews, recounted on every change (refreshRating in modules/reviews).
    rating: {
      sum: { type: Number, default: 0 },
      count: { type: Number, default: 0 },
    },

    // Pro is prepaid on the website (modules/payments): Pro while proUntil is ahead.
    proUntil: { type: Date },
    // Boost credits that come with Pro: refilled each month while Pro; unused ones don't roll over.
    boostCredits: {
      balance: { type: Number, default: 0 },
      resetsAt: { type: Date },
    },
  },
  { collection: 'businesses', timestamps: true },
)

// The admin's verification queue, oldest request first.
businessSchema.index(
  { 'verification.requestedAt': 1 },
  { partialFilterExpression: { 'verification.status': 'pending' } },
)

export const Business = model('Business', businessSchema)

/** The business's plan now: 'free' or 'pro', and what it allows (PLAN_LIMITS). */
export function planFor(business, now = new Date()) {
  const tier = planTier(business.proUntil, now.getTime())
  return { tier, limits: PLAN_LIMITS[tier] }
}

/** Branch input (BranchBody) → embedded branch fields. */
export function toBranchFields({ name, address, latitude, longitude, hours, phone }) {
  return { name, address, location: toPoint(latitude, longitude), geoHash: geoHash(latitude, longitude), hours, phone }
}

export function toPublicBranch(branch) {
  return {
    branchId: branch._id.toString(),
    name: branch.name,
    address: branch.address,
    ...fromPoint(branch.location),
    geoHash: branch.geoHash,
    hours: branch.hours ?? null,
    phone: branch.phone ?? null,
  }
}

/** Compact business shape embedded in loot responses. */
export function toBusinessSummary(business) {
  return {
    businessId: business._id.toString(),
    businessName: business.businessName,
    username: business.username,
    category: business.category,
    logo: business.logo ?? null,
    verified: business.verified,
  }
}

/** Stored { sum, count } → the shared { average, count } (average to one decimal place). */
export function toRating(rating) {
  const count = rating?.count ?? 0
  return { average: count ? Math.round((rating.sum / count) * 10) / 10 : null, count }
}

/** @param {number} lootCount live loot right now (computed by the caller) */
export function toPublicBusiness(business, lootCount = 0) {
  return {
    ...toBusinessSummary(business),
    ownerUserId: business.ownerUserId.toString(),
    banner: business.banner ?? null,
    about: business.about,
    verifiedAt: business.verifiedAt?.toISOString() ?? null,
    branchLocations: business.branches.map(toPublicBranch),
    followersCount: business.followersCount,
    lootCount,
    totalClaimsCount: business.totalClaimsCount,
    rating: toRating(business.rating),
    createdAt: business.createdAt.toISOString(),
    updatedAt: business.updatedAt.toISOString(),
  }
}

/** The owner's view: the public business plus its verification request (Verification in @loot/shared). */
export function toOwnBusiness(business, lootCount = 0) {
  const v = business.verification ?? {}
  return {
    ...toPublicBusiness(business, lootCount),
    verification: {
      status: business.verified ? 'verified' : (v.status ?? 'unverified'),
      registrationType: v.registrationType ?? null,
      registrationNumber: v.registrationNumber ?? null,
      note: v.note ?? null,
      requestedAt: v.requestedAt?.toISOString() ?? null,
      reviewedAt: v.reviewedAt?.toISOString() ?? null,
      rejectReason: (!business.verified && v.status === 'rejected' && v.rejectReason) || null,
    },
  }
}
