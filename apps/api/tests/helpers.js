import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import RedisMock from 'ioredis-mock'
import { MongoMemoryServer } from 'mongodb-memory-server'
import mongoose from 'mongoose'
import request from 'supertest'
import { createApp } from '../src/app.js'
import { Business } from '../src/modules/businesses/business.model.js'
import { loadEnv } from '../src/config/env.js'
import { createLogger } from '../src/lib/logger.js'
import { createTokenService } from '../src/modules/auth/tokens.js'
import { User } from '../src/modules/users/user.model.js'
import { createMediaStore } from '../src/modules/uploads/uploads.routes.js'
import { createSocketRealtime } from '../src/realtime/socket.js'

export const TEST_ENV_SOURCE = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  MONGODB_URI: 'unused-in-tests',
  REDIS_URL: 'unused-in-tests',
  JWT_ACCESS_SECRET: 'test-jwt-secret-that-is-at-least-32-chars',
  OTP_SECRET: 'test-otp-secret-that-is-at-least-32-chars',
}

export const testEnv = loadEnv(TEST_ENV_SOURCE)

/** Captures OTPs instead of sending them, so tests can read the latest code per phone. */
export function createCapturingOtpSender() {
  const codes = new Map()
  const sender = {
    codes,
    fail: false,
    async send(phoneNumber, code) {
      if (sender.fail) throw new Error('simulated delivery failure')
      codes.set(phoneNumber, code)
    },
  }
  return sender
}

/** Records Socket.io broadcasts instead of sending them. */
export function createCapturingRealtime() {
  const events = []
  return {
    events,
    lootCounters(loot) {
      events.push({ type: 'counters', lootId: loot._id.toString(), claimCount: loot.claimCount, status: loot.status })
    },
    lootPublished(loot, business) {
      events.push({ type: 'published', lootId: loot._id.toString(), businessId: business._id.toString() })
    },
    redemptionUpdated(claim) {
      events.push({ type: 'redemption', code: claim.code, status: claim.status })
    },
    async close() {},
  }
}

/** Records alert hook calls instead of queueing fan-out jobs. */
export function createCapturingAlerts() {
  const calls = []
  return {
    calls,
    lootPublished(loot) {
      calls.push({ type: 'published', lootId: loot._id.toString() })
    },
    lootEndingSoon(loot) {
      calls.push({ type: 'endingSoon', lootId: loot._id.toString() })
    },
  }
}

/** Records pushes instead of sending them; tokens added to `deadTokens` come back as unregistered. */
export function createCapturingPushSender() {
  const sender = {
    sent: [],
    deadTokens: new Set(),
    async send(messages) {
      sender.sent.push(...messages)
      const live = messages.filter((m) => !sender.deadTokens.has(m.to))
      return {
        deadTokens: messages.map((m) => m.to).filter((t) => sender.deadTokens.has(t)),
        tickets: live.map((m, i) => ({ id: `ticket-${sender.sent.length}-${i}`, token: m.to })),
      }
    },
    async checkReceipts() {
      return { deadTokens: [] }
    },
  }
  return sender
}

/**
 * @param {object} [options]
 * @param {boolean} [options.socket] serve over a real HTTP port with Socket.io attached
 *   (no Redis adapter); `url` is then the base URL and `realtime.events` stays empty.
 * @param {Record<string, string>} [options.env] env variables to set on top of the test defaults
 * @param {object} [options.razorpay] a Razorpay client (payments are off without one)
 */
/** Photo uploads go to a temporary folder, removed by stop(). */
export async function startTestServer({ socket = false, env: envOverrides, razorpay = null, stream = null } = {}) {
  const env = envOverrides ? loadEnv({ ...TEST_ENV_SOURCE, ...envOverrides }) : testEnv
  const mongo = await MongoMemoryServer.create()
  await mongoose.connect(mongo.getUri())
  // Build unique and TTL indexes up front so uniqueness is enforced in tests.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()))

  const logger = createLogger(testEnv)
  const tokens = createTokenService(testEnv)
  const redis = new RedisMock()
  const otpSender = createCapturingOtpSender()
  const realtime = socket ? createSocketRealtime({ env: testEnv, tokens, logger }) : createCapturingRealtime()
  const scheduled = []
  const lifecycle = { scheduleLoot: (loot) => scheduled.push(loot._id.toString()) }
  const alerts = createCapturingAlerts()
  const photoChecked = []
  const photoChecks = { lootPhotosChanged: (loot) => photoChecked.push(loot._id.toString()) }
  const uploadsDir = await mkdtemp(path.join(tmpdir(), 'loot-uploads-'))
  const media = createMediaStore({ env, localDir: uploadsDir })
  const app = createApp({
    env,
    logger,
    redis,
    otpSender,
    realtime,
    lifecycle,
    alerts,
    photoChecks,
    tokens,
    media,
    razorpay,
    stream,
  })

  let url
  if (socket) {
    const httpServer = createServer(app)
    realtime.io.attach(httpServer)
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve))
    url = `http://127.0.0.1:${httpServer.address().port}`
  }

  return {
    app,
    url,
    redis,
    otpSender,
    realtime,
    scheduled,
    alerts,
    photoChecked,
    media,
    async reset() {
      await redis.flushall()
      otpSender.codes.clear()
      if (realtime.events) realtime.events.length = 0
      scheduled.length = 0
      alerts.calls.length = 0
      photoChecked.length = 0
      otpSender.fail = false
      await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})))
    },
    async stop() {
      await realtime.close()
      await mongoose.disconnect()
      await mongo.stop()
      await rm(uploadsDir, { recursive: true, force: true })
    },
  }
}

// ---------------------------------------------------------------- fixtures

/** Bengaluru, Indiranagar 100ft Road. */
export const ORIGIN = { latitude: 12.9719, longitude: 77.6412 }

/** A point `km` north of ORIGIN (1 degree of latitude ≈ 111.2 km). */
export function north(km) {
  return { latitude: ORIGIN.latitude + km / 111.195, longitude: ORIGIN.longitude }
}

let phoneSeq = 0

/** Signs in a fresh phone number; returns { token, user, auth: [header, value] }. */
export async function signIn(server, phoneNumber = `+9198${String(++phoneSeq).padStart(8, '0')}`) {
  await request(server.app).post('/v1/auth/otp/send').send({ phoneNumber }).expect(200)
  const code = server.otpSender.codes.get(phoneNumber)
  const res = await request(server.app).post('/v1/auth/otp/verify').send({ phoneNumber, code }).expect(200)
  return { token: res.body.accessToken, user: res.body.user, auth: ['Authorization', `Bearer ${res.body.accessToken}`] }
}

/** Signs in a fresh account with admin rights (the reports and verification queues). */
export async function signInAdmin(server) {
  const admin = await signIn(server)
  await User.updateOne({ _id: admin.user.userId }, { isAdmin: true })
  return admin
}

/**
 * Signs in and onboards a business with one branch at `at`. `pro: true` gives it a month of Pro
 * (no free-plan limits on branches, live loot or analytics).
 */
export async function signInBusiness(server, { at = ORIGIN, username = `biz${++phoneSeq}`, pro = false } = {}) {
  const session = await signIn(server)
  const res = await request(server.app)
    .post('/v1/businesses')
    .set(...session.auth)
    .send({
      businessName: 'Third Wave Cafe',
      username,
      category: 'cafe',
      branch: { name: 'Indiranagar', address: '100ft Road', ...at },
    })
    .expect(201)
  if (pro) {
    await Business.updateOne(
      { _id: res.body.business.businessId },
      { proUntil: new Date(Date.now() + 30 * 24 * 3600_000) },
    )
  }
  return { ...session, business: res.body.business, branchId: res.body.business.branchLocations[0].branchId }
}

export function lootBody(branchId, overrides = {}) {
  return {
    title: 'Two-for-one cold brew',
    description: 'Every cold brew is buy one get one until the timer runs out.',
    category: 'food_drink',
    branchId,
    offerText: 'Buy 1 Get 1',
    originalPrice: 240,
    offerPrice: 120,
    expiryAt: new Date(Date.now() + 6 * 3600_000).toISOString(),
    media: [{ url: 'https://images.example.com/brew.jpg', mediaType: 'image' }],
    ...overrides,
  }
}

/** Creates a published loot as `biz`; returns the API's loot. */
export async function createLoot(server, biz, overrides = {}) {
  const res = await request(server.app)
    .post('/v1/loot')
    .set(...biz.auth)
    .send(lootBody(biz.branchId, overrides))
  if (res.status !== 201) throw new Error(`createLoot ${res.status}: ${JSON.stringify(res.body)}`)
  return res.body.loot
}
