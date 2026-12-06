import { Schema, model } from 'mongoose'
import { fromPoint, pointSchema } from '../../lib/geo.js'

export const ACCOUNT_TYPES = ['personal', 'professional']

const userSchema = new Schema(
  {
    phoneNumber: { type: String, required: true, unique: true },
    name: { type: String, default: '' },
    // Chosen during profile setup; sparse so users without one don't collide.
    username: { type: String, lowercase: true, trim: true, unique: true, sparse: true },
    profilePicture: { type: String, default: '' },
    about: { type: String, default: '' },

    accountType: { type: String, enum: ACCOUNT_TYPES, default: 'personal', required: true },
    businessId: { type: Schema.Types.ObjectId, ref: 'Business' },

    followingCount: { type: Number, default: 0 },
    savesCount: { type: Number, default: 0 },
    claimsCount: { type: Number, default: 0 },

    serviceCity: { type: String },
    interests: { type: [String], default: [] },
    // Reviews reports (GET /v1/admin/reports). Granted with `npm run admin` (scripts/admin.js).
    isAdmin: { type: Boolean, default: false },

    // "New loot near you": the area the user chose (PUT /v1/me/nearby-alerts). Unset means off.
    nearbyAlerts: {
      type: new Schema({ location: { type: pointSchema, required: true }, radiusKm: Number }, { _id: false }),
    },
  },
  { collection: 'users', timestamps: true },
)
// Who is near a new loot. 2dsphere indexes skip documents without the field, so it only holds
// users who turned the alerts on.
userSchema.index({ 'nearbyAlerts.location': '2dsphere' })

export const User = model('User', userSchema)

/** The user shape returned by the API. Never return raw documents. */
export function toPublicUser(user) {
  return {
    userId: user._id.toString(),
    phoneNumber: user.phoneNumber,
    name: user.name,
    username: user.username ?? null,
    profilePicture: user.profilePicture,
    about: user.about,
    accountType: user.accountType,
    businessId: user.businessId?.toString() ?? null,
    followingCount: user.followingCount,
    savesCount: user.savesCount,
    claimsCount: user.claimsCount,
    serviceCity: user.serviceCity ?? null,
    interests: user.interests,
    nearbyAlerts: user.nearbyAlerts?.location
      ? { ...fromPoint(user.nearbyAlerts.location), radiusKm: user.nearbyAlerts.radiusKm }
      : null,
    isAdmin: Boolean(user.isAdmin),
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  }
}
