// Start-up shared by the API (index.js) and the job worker (worker.js): settings, error reporting, logging,
// MongoDB, Redis, the real-time publisher and the BullMQ queues. Both processes add jobs; only the ones
// that call `runJobs` process them.

import * as Sentry from '@sentry/node'
import mongoose from 'mongoose'
import { loadEnv } from './config/env.js'
import { connectMongo, createRedis } from './lib/db.js'
import { createLogger } from './lib/logger.js'
import { createAlertJobs } from './modules/alerts/alerts.jobs.js'
import { createExpoPushSender } from './modules/alerts/expoPush.js'
import { createWebPushSender } from './modules/alerts/webPush.js'
import { createTokenService } from './modules/auth/tokens.js'
import { embedPendingLoot, voyageFromEnv } from './modules/loot/embeddings.js'
import { createLifecycleJobs } from './modules/loot/lifecycle.jobs.js'
import { createPhotoCheckJobs, noopPhotoChecks, rekognitionFromEnv } from './modules/reports/photoCheck.js'
import { cleanUpMedia } from './modules/uploads/cleanup.js'
import { streamFromEnv } from './modules/uploads/stream.js'
import { createMediaStore } from './modules/uploads/uploads.routes.js'
import { createSocketRealtime } from './realtime/socket.js'

/**
 * @param {'api' | 'worker'} role tags Sentry reports, so a job error is told apart from a request error
 */
export async function startRuntime(role) {
  // Load .env when present (local development); hosted environments set real env vars.
  try {
    process.loadEnvFile()
  } catch {
    // no .env file
  }

  const env = loadEnv()
  if (env.SENTRY_DSN) {
    Sentry.init({
      dsn: env.SENTRY_DSN,
      environment: env.NODE_ENV,
      sendDefaultPii: false,
      tracesSampleRate: 0,
      initialScope: { tags: { role } },
    })
  }
  const logger = createLogger(env)

  await connectMongo(env.MONGODB_URI, logger)
  const redis = createRedis(env.REDIS_URL, logger)
  const tokens = createTokenService(env)
  // Through the Redis adapter, an emit reaches sockets on every API instance. The worker never attaches
  // this server to HTTP: it only publishes (counters when loot expires or changes state).
  const realtime = createSocketRealtime({ env, tokens, logger, redis })

  const push = createExpoPushSender({ accessToken: env.EXPO_ACCESS_TOKEN, logger })
  const webPush = env.VAPID_PUBLIC_KEY
    ? createWebPushSender({
        vapid: { subject: env.VAPID_SUBJECT, publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY },
        logger,
      })
    : undefined
  const alerts = createAlertJobs({ redisUrl: env.REDIS_URL, redis, push, webPush, logger })
  // Photo storage and Stream: the API signs uploads with them, the jobs delete unused media.
  const media = createMediaStore({ env })
  const stream = streamFromEnv(env)
  const voyage = voyageFromEnv(env)
  const lifecycle = createLifecycleJobs({
    redisUrl: env.REDIS_URL,
    realtime,
    alerts,
    logger,
    cleanUpMedia: () => cleanUpMedia({ media, stream, logger }),
    embedLoot: voyage ? () => embedPendingLoot({ voyage, logger }) : undefined,
  })
  const rekognition = rekognitionFromEnv(env)
  const photoChecks = rekognition
    ? createPhotoCheckJobs({ redisUrl: env.REDIS_URL, rekognition, realtime, logger })
    : noopPhotoChecks

  async function shutdown(signal) {
    logger.info({ signal }, 'Shutting down')
    // Closing Socket.io also closes the HTTP server attached to it.
    await Promise.allSettled([realtime.close(), lifecycle.close(), alerts.close(), photoChecks.close()])
    await Promise.allSettled([mongoose.disconnect(), redis.quit(), Sentry.close(2000)])
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown('SIGINT'))
  process.on('SIGTERM', () => void shutdown('SIGTERM'))

  return {
    env,
    logger,
    redis,
    tokens,
    realtime,
    alerts,
    lifecycle,
    photoChecks,
    media,
    stream,

    /** Processes the lifecycle, alert and photo check queues in this process. */
    async runJobs() {
      if (!webPush) logger.info('Browser push is off: set the VAPID_* settings to turn it on')
      if (!rekognition) logger.info('Automatic photo checks are off: set the AWS_* settings to turn them on')
      if (!voyage) logger.info('Recommendation embeddings are off: set VOYAGE_API_KEY to turn them on')
      await lifecycle.start()
      await alerts.start()
      await photoChecks.start()
    },
  }
}
