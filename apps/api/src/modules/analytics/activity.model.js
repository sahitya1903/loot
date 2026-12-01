import { Schema, model } from 'mongoose'

// Views and shares per loot per hour, for business analytics. Saves, claims and redemptions
// already have a dated record each (saves, claims), so analytics reads those; views and shares
// only bump the loot's lifetime counters, so they are counted here as well. One small document
// per loot per hour it was viewed or shared, dropped after ~13 months.
const HOUR_MS = 3_600_000
const KEEP_SECONDS = 400 * 24 * 3600

const activitySchema = new Schema(
  {
    lootId: { type: Schema.Types.ObjectId, ref: 'Loot', required: true },
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    hour: { type: Date, required: true }, // start of the UTC hour
    views: { type: Number, default: 0 },
    shares: { type: Number, default: 0 },
  },
  { collection: 'loot_activity', versionKey: false },
)
activitySchema.index({ lootId: 1, hour: 1 }, { unique: true })
// A business's analytics for a date range.
activitySchema.index({ businessId: 1, hour: 1 })
activitySchema.index({ hour: 1 }, { expireAfterSeconds: KEEP_SECONDS })

export const LootActivity = model('LootActivity', activitySchema)

/**
 * Counts one view or share of a loot in the current hour.
 * @param {{ _id: unknown, businessId: unknown }} loot
 * @param {'views' | 'shares'} field
 */
export function recordActivity(loot, field, now = Date.now()) {
  const hour = new Date(Math.floor(now / HOUR_MS) * HOUR_MS)
  // MongoDB retries an upsert that loses a race on the unique index, so this never duplicates.
  return LootActivity.updateOne(
    { lootId: loot._id, hour },
    { $inc: { [field]: 1 }, $setOnInsert: { businessId: loot.businessId } },
    { upsert: true },
  )
}
