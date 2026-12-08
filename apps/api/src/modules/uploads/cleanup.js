// Media nobody uses any more, removed by the hourly `media-cleanup` lifecycle job (lifecycle.jobs.js):
//   - photos: every signed upload is recorded (Upload). A day after signing, and every 30 days after that while
//     it's in use, the job checks whether its owner still shows it (loot photos, logo, banner, profile picture).
//     Unused photos are deleted from R2 (or the local folder) with their record: forms never saved, replaced
//     logos, removed loot photos, deleted accounts.
//   - videos: Stream bills for stored minutes, so the clip of loot that ended (or was archived) 30 days ago is
//     deleted from Stream and from the loot.
// Uploads signed before the records existed are never checked.

import { Schema, model } from 'mongoose'
import { Business } from '../businesses/business.model.js'
import { Loot } from '../loot/loot.model.js'
import { User } from '../users/user.model.js'

const DAY_MS = 24 * 3600_000
/** Time to finish the form an upload belongs to. */
export const UPLOAD_GRACE_MS = DAY_MS
/** How often a photo in use is checked again (a logo can be replaced, a loot photo removed). */
export const RECHECK_MS = 30 * DAY_MS
/** How long a loot's video is kept after the loot ends. */
export const VIDEO_KEEP_MS = 30 * DAY_MS
/** Most uploads and videos handled per run; the rest wait for the next hour. */
const BATCH = 200

const uploadSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    publicUrl: { type: String, required: true },
    purpose: { type: String, enum: ['loot', 'logo', 'banner', 'avatar'], required: true },
    // The business (loot, logo, banner) or the user (avatar) the key is filed under.
    ownerId: { type: Schema.Types.ObjectId, required: true },
    checkAfter: { type: Date, required: true },
  },
  { timestamps: true },
)
uploadSchema.index({ checkAfter: 1 })

export const Upload = model('Upload', uploadSchema)

/** Whether the photo is still shown where it was uploaded for. */
function inUse({ purpose, ownerId, publicUrl }) {
  switch (purpose) {
    case 'loot':
      return Loot.exists({ businessId: ownerId, 'media.url': publicUrl })
    case 'logo':
    case 'banner':
      return Business.exists({ _id: ownerId, [purpose]: publicUrl })
    default:
      return User.exists({ _id: ownerId, profilePicture: publicUrl })
  }
}

/**
 * @param {object} deps
 * @param {{ remove: (key: string) => Promise<void> } | null} deps.media null when photo upload is off
 * @param {{ deleteVideo: (uid: string) => Promise<unknown> } | null} deps.stream null when video is off
 * @param {import('pino').Logger} deps.logger
 * @param {Date} [deps.now]
 * @returns {Promise<{ photosDeleted: number, photosKept: number, videosDeleted: number }>}
 */
export async function cleanUpMedia({ media, stream, logger, now = new Date() }) {
  let photosDeleted = 0
  let photosKept = 0
  if (media) {
    const due = await Upload.find({ checkAfter: { $lte: now } })
      .sort({ checkAfter: 1 })
      .limit(BATCH)
      .lean()
    for (const upload of due) {
      if (await inUse(upload)) {
        await Upload.updateOne({ _id: upload._id }, { checkAfter: new Date(now.getTime() + RECHECK_MS) })
        photosKept += 1
        continue
      }
      try {
        await media.remove(upload.key)
        await Upload.deleteOne({ _id: upload._id })
        photosDeleted += 1
      } catch (err) {
        logger.warn({ err, key: upload.key }, 'Could not delete an unused photo')
      }
    }
  }

  let videosDeleted = 0
  if (stream) {
    const cutoff = new Date(now.getTime() - VIDEO_KEEP_MS)
    const ended = await Loot.find({
      'video.uid': { $exists: true },
      // Loot hidden by reports may be shown again, so its video stays.
      $or: [{ expiryAt: { $lt: cutoff } }, { archivedAt: { $lt: cutoff }, hiddenAt: { $exists: false } }],
    })
      .select('video.uid')
      .limit(BATCH)
      .lean()
    for (const loot of ended) {
      try {
        await stream.deleteVideo(loot.video.uid)
      } catch (err) {
        // Already gone from Stream: forget it all the same.
        if (err.status !== 404) {
          logger.warn({ err, lootId: loot._id }, 'Could not delete an old video from Stream')
          continue
        }
      }
      await Loot.updateOne({ _id: loot._id, 'video.uid': loot.video.uid }, { $unset: { video: 1 } })
      videosDeleted += 1
    }
  }

  if (photosDeleted || videosDeleted) logger.info({ photosDeleted, videosDeleted }, 'Removed unused media')
  return { photosDeleted, photosKept, videosDeleted }
}
