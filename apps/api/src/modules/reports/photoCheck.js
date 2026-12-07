// Automatic photo moderation with AWS Rekognition (DetectModerationLabels), as a BullMQ job.
//   check-<lootId>   when loot goes live or its photos change: checks each photo not checked before
// A flagged photo hides the loot at once (as three reports would) and files an automatic report, so it
// lands in the admin queue; "Show it again" there unhides it, and that photo isn't checked again.
// Off without the AWS_* settings: reports and the admin queue still work.

import { DetectModerationLabelsCommand, RekognitionClient } from '@aws-sdk/client-rekognition'
import { LIVE_LOOT_STATUSES, MAX_UPLOAD_BYTES } from '@loot/shared'
import { Queue, Worker } from 'bullmq'
import { Redis } from 'ioredis'
import { Loot } from '../loot/loot.model.js'
import { Report } from './report.model.js'
import { hideLoot } from './reports.routes.js'

export const PHOTO_CHECK_QUEUE = 'photo-checks'

/**
 * Rekognition's top-level categories that hide loot. Alcohol, tobacco, swimwear and gambling are left out:
 * bars, shops and clubs post them legitimately, and people can still report them.
 */
export const BLOCKED_CATEGORIES = ['Explicit', 'Explicit Nudity', 'Violence', 'Visually Disturbing', 'Hate Symbols']

/** Photo check hooks used when moderation is off (no AWS keys) or in tests. */
export const noopPhotoChecks = {
  lootPhotosChanged() {},
  async start() {},
  async close() {},
}

/**
 * Rekognition, or null when the AWS settings aren't set.
 * @returns {{ labelsFor: (bytes: Uint8Array) => Promise<{ name: string, parent: string | null, confidence: number }[]> } | null}
 */
export function rekognitionFromEnv(env) {
  if (!env.AWS_ACCESS_KEY_ID) return null
  const client = new RekognitionClient({
    region: env.AWS_REGION,
    credentials: { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY },
  })
  return {
    async labelsFor(bytes) {
      const { ModerationLabels = [] } = await client.send(
        new DetectModerationLabelsCommand({ Image: { Bytes: bytes }, MinConfidence: env.MODERATION_MIN_CONFIDENCE }),
      )
      return ModerationLabels.map((l) => ({ name: l.Name, parent: l.ParentName || null, confidence: l.Confidence }))
    },
  }
}

/** Downloads a photo for checking. Uploads are at most MAX_UPLOAD_BYTES; Rekognition takes up to 5 MB. */
async function download(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`Photo download failed: ${res.status}`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  if (bytes.byteLength > MAX_UPLOAD_BYTES) throw new Error('Photo is larger than an upload can be')
  return bytes
}

/**
 * Checks a loot's unchecked photos; hides it and files an automatic report when one is flagged.
 * @param {string} lootId
 * @param {object} deps
 * @param {{ labelsFor: Function }} deps.rekognition
 * @param {(url: string) => Promise<Uint8Array>} [deps.fetchPhoto]
 * @param {{ lootCounters: Function }} deps.realtime
 * @param {import('pino').Logger} deps.logger
 */
export async function runPhotoCheck(lootId, { rekognition, fetchPhoto = download, realtime, logger }) {
  const loot = await Loot.findById(lootId).select('media checkedPhotoUrls status hiddenAt').lean()
  if (!loot || loot.hiddenAt || !LIVE_LOOT_STATUSES.includes(loot.status)) return { checked: 0, flagged: false }
  const checked = new Set(loot.checkedPhotoUrls ?? [])
  const urls = loot.media.filter((m) => m.mediaType === 'image' && !checked.has(m.url)).map((m) => m.url)

  for (const url of urls) {
    const labels = await rekognition.labelsFor(await fetchPhoto(url))
    const blocked = labels.filter((l) => BLOCKED_CATEGORIES.includes(l.name) || BLOCKED_CATEGORIES.includes(l.parent))
    await Loot.updateOne({ _id: lootId }, { $addToSet: { checkedPhotoUrls: url } })
    if (blocked.length === 0) continue

    const found = blocked.map((l) => `${l.name} ${Math.round(l.confidence)}%`).join(', ')
    await Report.updateOne(
      { reporterId: null, targetType: 'loot', targetId: lootId },
      {
        $set: { status: 'open', reason: 'offensive', note: `Automatic photo check: ${found}`, automatic: true },
        $unset: { resolvedAt: 1, resolvedBy: 1 },
      },
      { upsert: true },
    )
    const hidden = await hideLoot(lootId, new Date())
    if (hidden) realtime.lootCounters(hidden)
    logger.warn({ lootId, labels: found }, 'Loot hidden by the automatic photo check: review it')
    return { checked: urls.indexOf(url) + 1, flagged: true }
  }
  return { checked: urls.length, flagged: false }
}

/**
 * @param {object} deps
 * @param {string} deps.redisUrl
 * @param {ReturnType<typeof rekognitionFromEnv>} deps.rekognition
 * @param {{ lootCounters: Function }} deps.realtime
 * @param {import('pino').Logger} deps.logger
 */
export function createPhotoCheckJobs({ redisUrl, rekognition, realtime, logger }) {
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null })
  connection.on('error', (err) => logger.error({ err }, 'BullMQ Redis error'))
  const queue = new Queue(PHOTO_CHECK_QUEUE, {
    connection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 30_000 },
      removeOnComplete: true,
      removeOnFail: { count: 1000 },
    },
  })
  let worker

  return {
    /** Called when loot goes live or a live loot's photos change. Fire-and-forget. */
    lootPhotosChanged(loot) {
      const lootId = loot._id.toString()
      // Photos already checked are skipped, so a job per change costs little.
      queue
        .add('check', { lootId }, { jobId: `check-${lootId}-${Date.now()}`, delay: 5_000 })
        .catch((err) => logger.warn({ err, lootId }, 'Could not queue the photo check'))
    },

    async start() {
      worker = new Worker(
        PHOTO_CHECK_QUEUE,
        (job) => runPhotoCheck(job.data.lootId, { rekognition, realtime, logger }),
        { connection, concurrency: 5 },
      )
      worker.on('failed', (job, err) => logger.warn({ err, jobId: job?.id }, 'Photo check failed'))
      worker.on('error', (err) => logger.error({ err }, 'Photo check worker error'))
      logger.info('Automatic photo checks started')
    },

    async close() {
      await worker?.close()
      await queue.close()
      await connection.quit().catch(() => {})
    },
  }
}
