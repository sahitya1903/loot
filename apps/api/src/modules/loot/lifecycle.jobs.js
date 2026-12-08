// BullMQ runner for loot lifecycle transitions (see lifecycle.js for the transitions).
//   expiring-<lootId>-<expiryMs>  delayed until ENDING_SOON_MS before expiryAt
//   expire-<lootId>-<expiryMs>    delayed until expiryAt
//   sweep                         every minute; catches anything the delayed jobs missed
//   trending                      every 5 minutes; decays trending scores, moves active ⇄ trending
//   media-cleanup                 every hour; deletes unused photos and old videos (uploads/cleanup.js)
//   embeddings                    every minute; embeds live loot that has no embedding (embeddings.js)
// Job ids include the expiry, so editing expiryAt schedules new jobs; the old ones still
// run but change nothing, because every handler re-checks expiryAt against the clock.

import { ENDING_SOON_MS } from '@loot/shared'
import { Queue, Worker } from 'bullmq'
import { Redis } from 'ioredis'
import { noopAlerts } from '../alerts/alerts.jobs.js'
import { expireLoot, markLootExpiring, refreshTrending, sweepLootLifecycle } from './lifecycle.js'

export const LIFECYCLE_QUEUE = 'loot-lifecycle'
export const SWEEP_EVERY_MS = 60_000
export const TRENDING_EVERY_MS = 5 * 60_000
export const MEDIA_CLEANUP_EVERY_MS = 60 * 60_000
export const EMBEDDINGS_EVERY_MS = 60_000

/** The delayed jobs for one live loot. */
export function lifecycleJobsFor(loot, now = Date.now()) {
  const lootId = loot._id.toString()
  const expiryMs = loot.expiryAt.getTime()
  const warnAt = expiryMs - ENDING_SOON_MS
  const jobs = []
  if (warnAt > now) {
    jobs.push({
      name: 'expiring',
      data: { lootId },
      opts: { jobId: `expiring-${lootId}-${expiryMs}`, delay: warnAt - now },
    })
  }
  jobs.push({
    name: 'expire',
    data: { lootId },
    opts: { jobId: `expire-${lootId}-${expiryMs}`, delay: Math.max(0, expiryMs - now) },
  })
  return jobs
}

/**
 * Processes one job, pushes changed counters to watchers and queues ending-soon alerts.
 * @param {{ name: string, data: object }} job
 * @param {{ realtime: { lootCounters: Function }, alerts?: { lootEndingSoon: Function }, cleanUpMedia?: Function, embedLoot?: Function }} deps
 */
export async function runLifecycleJob(job, { realtime, alerts = noopAlerts, cleanUpMedia, embedLoot }) {
  if (job.name === 'media-cleanup') return cleanUpMedia ? cleanUpMedia() : null
  if (job.name === 'embeddings') return embedLoot ? embedLoot() : null
  if (job.name === 'sweep') {
    const { expired, expiring } = await sweepLootLifecycle()
    for (const loot of [...expired, ...expiring]) realtime.lootCounters(loot)
    for (const loot of expiring) alerts.lootEndingSoon(loot)
    return { expired: expired.length, expiring: expiring.length }
  }
  if (job.name === 'trending') {
    const { trending, active } = await refreshTrending()
    for (const loot of [...trending, ...active]) realtime.lootCounters(loot)
    return { trending: trending.length, active: active.length }
  }
  const transition = { expire: expireLoot, expiring: markLootExpiring }[job.name]
  if (!transition) throw new Error(`Unknown lifecycle job: ${job.name}`)
  const changed = await transition(job.data.lootId)
  if (changed) realtime.lootCounters(changed)
  if (changed && job.name === 'expiring') alerts.lootEndingSoon(changed)
  return { changed: Boolean(changed) }
}

/**
 * @param {object} deps
 * @param {string} deps.redisUrl BullMQ needs its own connection (blocking commands, no retry limit)
 * @param {{ lootCounters: Function }} deps.realtime
 * @param {{ lootEndingSoon: Function }} [deps.alerts]
 * @param {import('pino').Logger} deps.logger
 * @param {number} [deps.sweepEveryMs]
 * @param {number} [deps.trendingEveryMs]
 * @param {() => Promise<object>} [deps.cleanUpMedia] the media-cleanup job; without it the job is not scheduled
 * @param {() => Promise<object>} [deps.embedLoot] the embeddings job; without it (no Voyage key) it is not scheduled
 */
export function createLifecycleJobs({
  redisUrl,
  realtime,
  alerts = noopAlerts,
  logger,
  sweepEveryMs = SWEEP_EVERY_MS,
  trendingEveryMs = TRENDING_EVERY_MS,
  cleanUpMedia,
  embedLoot,
}) {
  const connection = new Redis(redisUrl, { maxRetriesPerRequest: null })
  connection.on('error', (err) => logger.error({ err }, 'BullMQ Redis error'))
  const queue = new Queue(LIFECYCLE_QUEUE, {
    connection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5_000 },
      removeOnComplete: true,
      removeOnFail: { count: 1000 },
    },
  })
  let worker

  return {
    queue,

    /** Called when a loot goes live or its expiry changes. */
    async scheduleLoot(loot) {
      await queue.addBulk(lifecycleJobsFor(loot))
    },

    /** Starts processing in this process and registers the sweeper (idempotent across instances). */
    async start() {
      worker = new Worker(
        LIFECYCLE_QUEUE,
        (job) => runLifecycleJob(job, { realtime, alerts, cleanUpMedia, embedLoot }),
        {
          connection,
          concurrency: 10,
        },
      )
      worker.on('failed', (job, err) => logger.warn({ err, jobId: job?.id }, 'Lifecycle job failed'))
      worker.on('error', (err) => logger.error({ err }, 'Lifecycle worker error'))
      await queue.upsertJobScheduler('sweep', { every: sweepEveryMs }, { name: 'sweep' })
      await queue.upsertJobScheduler('trending', { every: trendingEveryMs }, { name: 'trending' })
      if (cleanUpMedia) {
        await queue.upsertJobScheduler('media-cleanup', { every: MEDIA_CLEANUP_EVERY_MS }, { name: 'media-cleanup' })
      }
      if (embedLoot) {
        await queue.upsertJobScheduler('embeddings', { every: EMBEDDINGS_EVERY_MS }, { name: 'embeddings' })
      } else {
        // Turned off since the last start: stop the schedule a previous run registered.
        await queue.removeJobScheduler('embeddings')
      }
      // Catch up right away on anything that expired while the API was down.
      await queue.add('sweep', {})
      logger.info('Loot lifecycle jobs started')
    },

    async close() {
      await worker?.close()
      await queue.close()
      await connection.quit().catch(() => {})
    },
  }
}
