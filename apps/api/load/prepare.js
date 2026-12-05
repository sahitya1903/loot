// Prepares data for the k6 load test (load/k6.js) in the database the API uses:
//   - LOAD_USERS personal users (default 200), with an access token each
//   - LOAD_BUSINESSES businesses (default 20) around Indiranagar, Bengaluru, with LOAD_LOOT live loot between
//     them (default 600), so the Nearby feed ranks a realistic amount
//   - one "race" loot with LOAD_STOCK units (default 50) that every user claims at once
// and writes load/.data.json (ignored by git) for k6. Tokens last ACCESS_TOKEN_TTL_SECONDS (15 minutes by
// default): run k6 within that, or prepare again.
//
//   npm run load:prepare --workspace=apps/api            prepare (replaces the previous load data)
//   npm run load:prepare --workspace=apps/api -- --clean remove the load data only
//
// It only touches its own records (+91 88888… phones, `load_` usernames). Refuses to run in production.

import { writeFile } from 'node:fs/promises'
import { LOOT_CATEGORIES } from '@loot/shared'
import mongoose from 'mongoose'
import { loadEnv } from '../src/config/env.js'
import { LootAlert } from '../src/modules/alerts/alert.model.js'
import { LootActivity } from '../src/modules/analytics/activity.model.js'
import { createTokenService } from '../src/modules/auth/tokens.js'
import { Business, toBranchFields } from '../src/modules/businesses/business.model.js'
import { Claim } from '../src/modules/engagement/claim.model.js'
import { Save } from '../src/modules/engagement/save.model.js'
import { liveStatusFor } from '../src/modules/loot/lifecycle.js'
import { Loot } from '../src/modules/loot/loot.model.js'
import { branchFields } from '../src/modules/loot/loot.routes.js'
import { User } from '../src/modules/users/user.model.js'

try {
  process.loadEnvFile()
} catch {
  // no .env file
}
const env = loadEnv()
if (env.NODE_ENV === 'production') {
  console.error('Refusing to write load-test data in production.')
  process.exit(1)
}

const count = (name, fallback) => {
  const value = Number(process.env[name] ?? fallback)
  if (!Number.isInteger(value) || value < 1) throw new Error(`${name} must be a whole number above 0`)
  return value
}
const USERS = count('LOAD_USERS', 200)
const BUSINESSES = count('LOAD_BUSINESSES', 20)
const LOOT = count('LOAD_LOOT', 600)
const STOCK = count('LOAD_STOCK', 50)
const CENTRE = { latitude: 12.9719, longitude: 77.6412 }
/** Businesses sit within this distance of the centre. */
const SPREAD_M = 4000
const PHONE_PREFIX = '+9188888'
const DATA_FILE = new URL('./.data.json', import.meta.url)
const MIN = 60_000
const METERS_PER_DEGREE = 111_195

const phone = (i) => `${PHONE_PREFIX}${String(i).padStart(5, '0')}`

/** Deterministic points spread evenly over a disc (a sunflower pattern). */
function spot(i, total) {
  const radius = SPREAD_M * Math.sqrt((i + 0.5) / total)
  const angle = i * 2.39996
  const latitudeScale = Math.cos((CENTRE.latitude * Math.PI) / 180)
  return {
    latitude: CENTRE.latitude + (radius * Math.cos(angle)) / METERS_PER_DEGREE,
    longitude: CENTRE.longitude + (radius * Math.sin(angle)) / (METERS_PER_DEGREE * latitudeScale),
  }
}

async function clean() {
  const users = await User.find({ phoneNumber: { $regex: `^\\${PHONE_PREFIX}` } }).select('_id')
  const userIds = users.map((u) => u._id)
  const businesses = await Business.find({ ownerUserId: { $in: userIds } }).select('_id')
  const lootIds = (await Loot.find({ businessId: { $in: businesses.map((b) => b._id) } }).select('_id')).map(
    (l) => l._id,
  )
  await Promise.all([
    Claim.deleteMany({ $or: [{ lootId: { $in: lootIds } }, { userId: { $in: userIds } }] }),
    Save.deleteMany({ $or: [{ lootId: { $in: lootIds } }, { userId: { $in: userIds } }] }),
    LootActivity.deleteMany({ lootId: { $in: lootIds } }),
    LootAlert.deleteMany({ $or: [{ lootId: { $in: lootIds } }, { userId: { $in: userIds } }] }),
  ])
  await Loot.deleteMany({ _id: { $in: lootIds } })
  await Business.deleteMany({ _id: { $in: businesses.map((b) => b._id) } })
  await User.deleteMany({ _id: { $in: userIds } })
  return { users: userIds.length, loot: lootIds.length }
}

async function prepare() {
  const now = Date.now()
  const owners = await User.insertMany(
    Array.from({ length: BUSINESSES }, (_, i) => ({
      phoneNumber: phone(i),
      name: `Load business ${i + 1}`,
      username: `load_owner_${i + 1}`,
      accountType: 'professional',
    })),
  )
  const businesses = await Business.insertMany(
    owners.map((owner, i) => ({
      ownerUserId: owner._id,
      businessName: `Load Test Shop ${i + 1}`,
      username: `load_shop_${i + 1}`,
      category: 'cafe',
      branches: [toBranchFields({ name: `Branch ${i + 1}`, address: 'Load test', ...spot(i, BUSINESSES) })],
      // Pro, so the live loot limit doesn't apply if someone publishes more through the API.
      proUntil: new Date(now + 24 * 60 * MIN),
    })),
  )
  await User.bulkWrite(
    owners.map((owner, i) => ({
      updateOne: { filter: { _id: owner._id }, update: { businessId: businesses[i]._id } },
    })),
  )

  const loot = Array.from({ length: LOOT }, (_, i) => {
    const business = businesses[i % BUSINESSES]
    // Expiries from 30 minutes to about 2 days, so urgency tiers and lifecycle states vary.
    const expiryAt = new Date(now + (30 + ((i * 37) % 2850)) * MIN)
    return {
      ...branchFields(business.branches[0]),
      businessId: business._id,
      title: `Load loot ${i + 1}`,
      description: 'Generated for the load test.',
      category: LOOT_CATEGORIES[i % LOOT_CATEGORIES.length],
      offerText: `${10 + (i % 5) * 10}% off`,
      totalQuantity: i % 3 === 0 ? null : 20 + (i % 50),
      media: [{ url: `https://picsum.photos/seed/load-${i}/800/1000`, mediaType: 'image' }],
      status: liveStatusFor(expiryAt, now),
      publishedAt: new Date(now - ((i * 13) % 600) * MIN),
      expiryAt,
      saveCount: (i * 7) % 40,
      viewCount: (i * 31) % 500,
      claimCount: 0,
      trendingScore: (i * 11) % 9,
    }
  })
  const race = {
    ...loot[0],
    title: 'Load test: claim race',
    totalQuantity: STOCK,
    expiryAt: new Date(now + 6 * 60 * MIN),
    status: 'active',
  }
  const [raceLoot] = await Loot.insertMany([race, ...loot.slice(1)])

  const users = await User.insertMany(
    Array.from({ length: USERS }, (_, i) => ({
      phoneNumber: phone(BUSINESSES + i),
      name: `Load hunter ${i + 1}`,
      username: `load_hunter_${i + 1}`,
      accountType: 'personal',
    })),
  )
  const tokens = createTokenService(env)
  const accessTokens = await Promise.all(users.map((user) => tokens.signAccessToken(user._id.toString())))

  await writeFile(
    DATA_FILE,
    JSON.stringify({
      raceLootId: raceLoot._id.toString(),
      stock: STOCK,
      ...CENTRE,
      tokens: accessTokens,
      tokensExpireAt: new Date(now + env.ACCESS_TOKEN_TTL_SECONDS * 1000).toISOString(),
    }),
  )
  console.log(
    `Prepared ${USERS} users, ${BUSINESSES} businesses and ${LOOT} live loot (race loot ${raceLoot._id}, ` +
      `${STOCK} in stock). Tokens last ${Math.round(env.ACCESS_TOKEN_TTL_SECONDS / 60)} minutes.`,
  )
}

async function main() {
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5_000 })
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()))
  console.log(`Database "${mongoose.connection.db.databaseName}"`)
  const removed = await clean()
  if (removed.users > 0) console.log(`Removed the previous load data (${removed.users} users, ${removed.loot} loot).`)
  if (!process.argv.includes('--clean')) await prepare()
  await mongoose.disconnect()
}

main().catch(async (err) => {
  console.error(err)
  await mongoose.disconnect()
  process.exit(1)
})
