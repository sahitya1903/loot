import { REPORT_REASONS, REPORT_TARGETS } from '@loot/shared'
import { Schema, model } from 'mongoose'

export const REPORT_STATUSES = ['open', 'actioned', 'dismissed']

const reportSchema = new Schema(
  {
    // Unset on the automatic photo check's report (modules/reports/photoCheck.js): one per loot.
    reporterId: { type: Schema.Types.ObjectId, ref: 'User' },
    automatic: { type: Boolean },
    targetType: { type: String, enum: REPORT_TARGETS, required: true },
    targetId: { type: Schema.Types.ObjectId, required: true },
    reason: { type: String, enum: REPORT_REASONS, required: true },
    note: { type: String },
    status: { type: String, enum: REPORT_STATUSES, default: 'open', required: true },
    resolvedAt: { type: Date },
    resolvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { collection: 'reports', timestamps: true },
)

// One report per person per loot or business.
reportSchema.index({ reporterId: 1, targetType: 1, targetId: 1 }, { unique: true })
// The admin queue and the auto-hide count.
reportSchema.index({ status: 1, targetType: 1, targetId: 1 })

export const Report = model('Report', reportSchema)
