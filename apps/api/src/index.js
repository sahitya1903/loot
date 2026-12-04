import { createServer } from 'node:http'
import * as Sentry from '@sentry/node'
import mongoose from 'mongoose'
import { createApp } from './app.js'
import { loadEnv } from './config/env.js'
import { connectMongo, createRedis } from './lib/db.js'
import { createLogger } from './lib/logger.js'
import { createLoggingOtpSender, createWhatsAppOtpSender } from './modules/auth/otpSender.js'
import { createAlertJobs } from './modules/alerts/alerts.jobs.js'
import { createExpoPushSender } from './modules/alerts/expoPush.js'
import { createWebPushSender } from './modules/alerts/webPush.js'
import { createTokenService } from './modules/auth/tokens.js'
import { createLifecycleJobs } from './modules/loot/lifecycle.jobs.js'
import { createMediaStore } from './modules/uploads/uploads.routes.js'
import { createSocketRealtime } from './realtime/socket.js'

// Load .env when present (local development); hosted environments set real env vars.
try {
  process.loadEnvFile()
} catch {
  // no .env file
}

const env = loadEnv()
if (env.SENTRY_DSN) {
  Sentry.init({ dsn: env.SENTRY_DSN, environment: env.NODE_ENV, sendDefaultPii: false, tracesSampleRate: 0 })
}
const logger = createLogger(env)

await connectMongo(env.MONGODB_URI, logger)
const redis = createRedis(env.REDIS_URL, logger)

const otpSender =
  env.WHATSAPP_PHONE_NUMBER_ID && env.WHATSAPP_ACCESS_TOKEN
    ? createWhatsAppOtpSender({
        phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
        accessToken: env.WHATSAPP_ACCESS_TOKEN,
        template: env.WHATSAPP_OTP_TEMPLATE,
      })
    : createLoggingOtpSender(logger)

const tokens = createTokenService(env)
const realtime = createSocketRealtime({ env, tokens, logger, redis })
const push = createExpoPushSender({ accessToken: env.EXPO_ACCESS_TOKEN, logger })
const webPush = env.VAPID_PUBLIC_KEY
  ? createWebPushSender({
      vapid: { subject: env.VAPID_SUBJECT, publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY },
      logger,
    })
  : undefined
if (!webPush) logger.info('Browser push is off: set the VAPID_* settings to turn it on')
const alerts = createAlertJobs({ redisUrl: env.REDIS_URL, redis, push, webPush, logger })
const lifecycle = createLifecycleJobs({ redisUrl: env.REDIS_URL, realtime, alerts, logger })

const media = createMediaStore({ env })
if (media?.kind === 'local') logger.info(`Photo uploads are stored in ${media.localDir} (no R2 settings)`)
if (!media) logger.warn('Photo upload is off: set the R2_* settings to turn it on')
if (!env.RAZORPAY_KEY_ID) logger.info('Payments are off: set the RAZORPAY_* settings to turn them on')

const app = createApp({ env, logger, redis, otpSender, realtime, lifecycle, alerts, tokens, media })
// Express handles plain HTTP; Socket.io takes /socket.io/ on the same port.
const server = createServer(app)
realtime.io.attach(server)
await lifecycle.start()
await alerts.start()

server.listen(env.PORT, () => {
  logger.info(`Loot API listening on http://localhost:${env.PORT}`)
})

async function shutdown(signal) {
  logger.info({ signal }, 'Shutting down')
  // Closing Socket.io also closes the HTTP server.
  await Promise.allSettled([realtime.close(), lifecycle.close(), alerts.close()])
  await Promise.allSettled([mongoose.disconnect(), redis.quit(), Sentry.close(2000)])
  process.exit(0)
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
