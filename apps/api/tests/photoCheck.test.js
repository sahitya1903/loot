import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { loadEnv } from '../src/config/env.js'
import { createLogger } from '../src/lib/logger.js'
import { Loot } from '../src/modules/loot/loot.model.js'
import { rekognitionFromEnv, runPhotoCheck } from '../src/modules/reports/photoCheck.js'
import { Report } from '../src/modules/reports/report.model.js'
import {
  ORIGIN,
  TEST_ENV_SOURCE,
  createLoot,
  signInAdmin,
  signInBusiness,
  startTestServer,
  testEnv,
} from './helpers.js'

let server

beforeAll(async () => {
  server = await startTestServer()
})
beforeEach(() => server.reset())
afterAll(() => server.stop())

const logger = createLogger(testEnv)
const photo = (url) => ({ url, mediaType: 'image' })

/** Rekognition stand-in: `flags` maps a photo URL to the labels it finds. */
function fakeRekognition(flags = {}) {
  const seen = []
  return {
    seen,
    async labelsFor(bytes) {
      const url = new TextDecoder().decode(bytes)
      seen.push(url)
      return flags[url] ?? []
    },
  }
}
const check = (lootId, rekognition) =>
  runPhotoCheck(lootId, {
    rekognition,
    fetchPhoto: async (url) => new TextEncoder().encode(url),
    realtime: server.realtime,
    logger,
  })

const nearbyIds = async () =>
  (await request(server.app).get('/v1/feed/nearby').query(ORIGIN).expect(200)).body.items.map((i) => i.id)

describe('automatic photo check', () => {
  it('is queued when loot goes live or a live loot’s photos change', async () => {
    const biz = await signInBusiness(server)
    const live = await createLoot(server, biz)
    const draft = await createLoot(server, biz, { status: 'draft' })
    expect(server.photoChecked).toEqual([live.id])

    await request(server.app)
      .patch(`/v1/loot/${draft.id}`)
      .set(...biz.auth)
      .send({ media: [photo('https://cdn.example/a.jpg')] })
      .expect(200)
    await request(server.app)
      .post(`/v1/loot/${draft.id}/publish`)
      .set(...biz.auth)
      .expect(200)
    await request(server.app)
      .patch(`/v1/loot/${live.id}`)
      .set(...biz.auth)
      .send({ title: 'Still cheap' })
      .expect(200)
    await request(server.app)
      .patch(`/v1/loot/${live.id}`)
      .set(...biz.auth)
      .send({ media: [photo('https://cdn.example/b.jpg')] })
      .expect(200)
    expect(server.photoChecked).toEqual([live.id, draft.id, live.id])
  })

  it('passes clean photos and checks each photo once', async () => {
    const biz = await signInBusiness(server)
    const loot = await createLoot(server, biz, { media: [photo('https://cdn.example/cake.jpg')] })
    const rekognition = fakeRekognition()

    expect(await check(loot.id, rekognition)).toEqual({ checked: 1, flagged: false })
    expect(await check(loot.id, rekognition)).toEqual({ checked: 0, flagged: false })
    expect(rekognition.seen).toEqual(['https://cdn.example/cake.jpg'])
    expect(await nearbyIds()).toContain(loot.id)
  })

  it('hides loot with a blocked photo and files an automatic report for the admin queue', async () => {
    const biz = await signInBusiness(server)
    const loot = await createLoot(server, biz, {
      media: [photo('https://cdn.example/ok.jpg'), photo('https://cdn.example/bad.jpg')],
    })
    const rekognition = fakeRekognition({
      'https://cdn.example/ok.jpg': [{ name: 'Alcoholic Beverages', parent: 'Alcohol', confidence: 99 }],
      'https://cdn.example/bad.jpg': [{ name: 'Graphic Violence', parent: 'Violence', confidence: 96.4 }],
    })

    expect(await check(loot.id, rekognition)).toEqual({ checked: 2, flagged: true })
    expect(await nearbyIds()).not.toContain(loot.id)
    expect(server.realtime.events).toContainEqual(expect.objectContaining({ lootId: loot.id, status: 'archived' }))
    const [report] = await Report.find().lean()
    expect(report).toMatchObject({ automatic: true, reason: 'offensive', status: 'open' })
    expect(report.note).toBe('Automatic photo check: Graphic Violence 96%')

    const admin = await signInAdmin(server)
    const queue = await request(server.app)
      .get('/v1/admin/reports')
      .set(...admin.auth)
      .expect(200)
    expect(queue.body.items[0]).toMatchObject({ targetId: loot.id, hiddenAt: expect.any(String), openReports: 1 })

    // "Show it again" sticks: the same photo isn't checked again.
    await request(server.app)
      .post('/v1/admin/reports/resolve')
      .set(...admin.auth)
      .send({ targetType: 'loot', targetId: loot.id, action: 'dismiss' })
      .expect(200)
    expect(await nearbyIds()).toContain(loot.id)
    expect(await check(loot.id, rekognition)).toEqual({ checked: 0, flagged: false })
    expect((await Loot.findById(loot.id)).checkedPhotoUrls).toHaveLength(2)
  })

  it('is off without the AWS settings, and needs all three', () => {
    expect(rekognitionFromEnv(testEnv)).toBeNull()
    const keys = { AWS_REGION: 'ap-south-1', AWS_ACCESS_KEY_ID: 'AKIA', AWS_SECRET_ACCESS_KEY: 'secret' }
    expect(rekognitionFromEnv(loadEnv({ ...TEST_ENV_SOURCE, ...keys }))).toEqual({ labelsFor: expect.any(Function) })
    expect(() => loadEnv({ ...TEST_ENV_SOURCE, AWS_REGION: 'ap-south-1' })).toThrow(/AWS settings/)
  })
})
