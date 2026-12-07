import { randomUUID } from 'node:crypto'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { pinoHttp } from 'pino-http'
import { isMongoReady } from './lib/db.js'
import { optionalAuth, requireAccountType, requireAdmin, requireAuth, requireBusiness } from './middleware/auth.js'
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js'
import { noopAlerts } from './modules/alerts/alerts.jobs.js'
import { createAlertsRouter } from './modules/alerts/alerts.routes.js'
import { createAuthRouter } from './modules/auth/auth.routes.js'
import { createAuthService } from './modules/auth/auth.service.js'
import { createTokenService } from './modules/auth/tokens.js'
import { createAnalyticsRouter } from './modules/analytics/analytics.routes.js'
import { createBusinessesRouter } from './modules/businesses/businesses.routes.js'
import { createVerificationRouter } from './modules/businesses/verification.routes.js'
import { createEngagementRouter } from './modules/engagement/engagement.routes.js'
import { createFeedRouter } from './modules/feed/feed.routes.js'
import { noopLifecycleScheduler } from './modules/loot/lifecycle.js'
import { createBusinessLootRouter, createLootRouter } from './modules/loot/loot.routes.js'
import { createStreamWebhook, createVideoRouter, streamFromEnv } from './modules/uploads/stream.js'
import { createMediaStore, createUploadsRouter } from './modules/uploads/uploads.routes.js'
import { createPaymentsRouter, createRazorpayWebhook } from './modules/payments/payments.routes.js'
import { razorpayFromEnv } from './modules/payments/razorpay.js'
import { noopPhotoChecks } from './modules/reports/photoCheck.js'
import { createReportsRouter } from './modules/reports/reports.routes.js'
import { createReviewsRouter } from './modules/reviews/reviews.routes.js'
import { createUsersRouter } from './modules/users/users.routes.js'
import { noopRealtime } from './realtime/socket.js'

/**
 * @param {object} deps
 * @param {{ lootCounters: Function, lootPublished: Function, redemptionUpdated: Function }} [deps.realtime]
 *   Socket.io publisher (src/realtime/socket.js)
 * @param {{ scheduleLoot: Function }} [deps.lifecycle] BullMQ scheduler for expiry jobs
 * @param {{ lootPublished: Function }} [deps.alerts] BullMQ alert fan-out
 * @param {{ lootPhotosChanged: Function }} [deps.photoChecks] automatic photo moderation (Rekognition)
 * @param {ReturnType<typeof createTokenService>} [deps.tokens] shared with Socket.io auth
 * @param {ReturnType<typeof createMediaStore>} [deps.media] photo storage (R2, or disk in development)
 * @param {ReturnType<typeof razorpayFromEnv>} [deps.razorpay] payments; null turns them off
 * @param {ReturnType<typeof streamFromEnv>} [deps.stream] loot video (Cloudflare Stream); null turns it off
 */
export function createApp({
  env,
  logger,
  redis,
  otpSender,
  realtime = noopRealtime,
  lifecycle = noopLifecycleScheduler,
  alerts = noopAlerts,
  photoChecks = noopPhotoChecks,
  tokens = createTokenService(env),
  media = createMediaStore({ env }),
  razorpay = razorpayFromEnv(env),
  stream = streamFromEnv(env),
}) {
  const auth = createAuthService({ env, logger, otpSender, tokens })

  const authenticated = requireAuth(tokens)
  // Route guards. Each array runs left to right; ownership comes from the database, not the client.
  const guards = {
    auth: [authenticated],
    optionalAuth: optionalAuth(tokens),
    personal: [authenticated, requireAccountType('personal')],
    business: [authenticated, requireAccountType('professional'), requireBusiness()],
    admin: [authenticated, requireAdmin()],
  }

  const app = express()
  // Behind one proxy (Railway/Render/load balancer) in production, so req.ip is the client's IP.
  if (env.NODE_ENV === 'production') app.set('trust proxy', 1)

  app.use(
    pinoHttp({
      logger,
      // Honour an upstream request id (load balancer) or mint one; echo it back for support.
      genReqId: (req, res) => {
        const incoming = req.headers['x-request-id']
        const id = typeof incoming === 'string' && /^[\w-]{1,64}$/.test(incoming) ? incoming : randomUUID()
        res.setHeader('X-Request-Id', id)
        return id
      },
    }),
  )
  app.use(helmet())
  app.use(cors({ origin: env.CORS_ORIGINS, credentials: true }))
  // Before the JSON parser: Razorpay and Stream sign the raw body.
  app.post(
    '/v1/payments/razorpay/webhook',
    express.raw({ type: 'application/json', limit: '100kb' }),
    createRazorpayWebhook({ razorpay, logger }),
  )
  app.post(
    '/v1/media/stream/webhook',
    express.raw({ type: 'application/json', limit: '100kb' }),
    createStreamWebhook({ stream, logger }),
  )
  app.use(express.json({ limit: '100kb' }))

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' })
  })

  app.get('/ready', async (_req, res) => {
    // ioredis queues commands while disconnected, so bound the wait.
    const redisReady = await Promise.race([
      redis.ping().then(
        () => true,
        () => false,
      ),
      new Promise((resolve) => setTimeout(() => resolve(false), 1_000)),
    ])
    const ready = isMongoReady() && redisReady
    res
      .status(ready ? 200 : 503)
      .json({ status: ready ? 'ready' : 'not_ready', mongo: isMongoReady(), redis: redisReady })
  })

  const v1 = express.Router()
  v1.use('/auth', createAuthRouter(auth, redis))
  v1.use('/', createUsersRouter(authenticated))
  v1.use('/', createAlertsRouter(guards))
  v1.use('/', createEngagementRouter({ guards, redis, realtime }))
  v1.use('/businesses', createBusinessLootRouter({ guards }))
  v1.use('/businesses', createAnalyticsRouter({ guards }))
  v1.use('/businesses', createPaymentsRouter({ guards, razorpay, logger }))
  v1.use('/', createVerificationRouter(guards))
  v1.use('/businesses', createReviewsRouter(guards))
  v1.use('/businesses', createBusinessesRouter(guards))
  v1.use('/loot', createVideoRouter({ guards, redis, stream, logger }))
  v1.use('/loot', createLootRouter({ guards, redis, lifecycle, realtime, alerts, photoChecks, logger }))
  v1.use('/feed', createFeedRouter({ guards }))
  v1.use('/', createReportsRouter({ guards, redis, realtime, lifecycle, logger }))
  v1.use('/', createUploadsRouter({ guards, redis, media }))
  app.use('/v1', v1)

  app.use(notFoundHandler)
  app.use(createErrorHandler(logger))
  return app
}
