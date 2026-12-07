import { createHmac } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { createLogger } from '../src/lib/logger.js'
import { Loot } from '../src/modules/loot/loot.model.js'
import { createStream } from '../src/modules/uploads/stream.js'
import { createLoot, signInBusiness, startTestServer, testEnv } from './helpers.js'

const WEBHOOK_SECRET = 'stream-webhook-secret'

// The real client against a fake Stream API: uploads get uids vid1, vid2, …
const calls = []
const stream = createStream({
  accountId: 'acc1',
  apiToken: 'token1',
  webhookSecret: WEBHOOK_SECRET,
  fetch: async (url, init) => {
    calls.push({ url, method: init.method, body: init.body && JSON.parse(init.body), auth: init.headers.Authorization })
    const uid = `vid${calls.length}`
    const result = init.method === 'POST' ? { uid, uploadURL: `https://upload.videodelivery.net/${uid}` } : null
    return { ok: true, status: 200, json: async () => ({ success: true, result }) }
  },
})

let server
beforeAll(async () => {
  server = await startTestServer({ stream })
})
beforeEach(async () => {
  calls.length = 0
  await server.reset()
})
afterAll(() => server.stop())

const hls = (uid) => `https://customer-abc123.cloudflarestream.com/${uid}/manifest/video.m3u8`

function webhook(body, { time = Math.floor(Date.now() / 1000), secret = WEBHOOK_SECRET } = {}) {
  const raw = JSON.stringify(body)
  const sig = createHmac('sha256', secret).update(`${time}.${raw}`).digest('hex')
  return request(server.app)
    .post('/v1/media/stream/webhook')
    .set('Content-Type', 'application/json')
    .set('Webhook-Signature', `time=${time},sig1=${sig}`)
    .send(raw)
}
const ready = (uid) => ({
  uid,
  readyToStream: true,
  status: { state: 'ready' },
  playback: { hls: hls(uid) },
  thumbnail: `https://customer-abc123.cloudflarestream.com/${uid}/thumbnails/thumbnail.jpg`,
  duration: 12.5,
})

const getLoot = async (id) => (await request(server.app).get(`/v1/loot/${id}`).expect(200)).body.loot
const upload = (biz, lootId) =>
  request(server.app)
    .post(`/v1/loot/${lootId}/video`)
    .set(...biz.auth)

describe('loot video', () => {
  it('hands out a one-time Stream upload URL, and plays once the webhook says it is ready', async () => {
    const biz = await signInBusiness(server)
    const loot = await createLoot(server, biz)

    const res = await upload(biz, loot.id).expect(201)
    expect(res.body.upload).toEqual({ uploadUrl: 'https://upload.videodelivery.net/vid1', uid: 'vid1', maxSeconds: 60 })
    expect(calls[0]).toMatchObject({
      url: 'https://api.cloudflare.com/client/v4/accounts/acc1/stream/direct_upload',
      method: 'POST',
      auth: 'Bearer token1',
      body: { maxDurationSeconds: 60, creator: biz.business.businessId, meta: { lootId: loot.id } },
    })
    expect((await getLoot(loot.id)).video).toEqual({
      status: 'processing',
      hlsUrl: null,
      iframeUrl: null,
      thumbnailUrl: null,
      durationSeconds: null,
    })

    await webhook({ uid: 'vid1', readyToStream: false, status: { state: 'inprogress' } }).expect(200)
    expect((await getLoot(loot.id)).video.status).toBe('processing')
    await webhook(ready('vid1')).expect(200)
    expect((await getLoot(loot.id)).video).toEqual({
      status: 'ready',
      hlsUrl: hls('vid1'),
      iframeUrl: 'https://customer-abc123.cloudflarestream.com/vid1/iframe',
      thumbnailUrl: 'https://customer-abc123.cloudflarestream.com/vid1/thumbnails/thumbnail.jpg',
      durationSeconds: 12.5,
    })
  })

  it('replaces and removes a video, deleting the old one from Stream', async () => {
    const biz = await signInBusiness(server)
    const loot = await createLoot(server, biz)
    await upload(biz, loot.id).expect(201)
    await upload(biz, loot.id).expect(201)
    expect(calls.map((c) => [c.method, c.url.split('/stream')[1]])).toEqual([
      ['POST', '/direct_upload'],
      ['POST', '/direct_upload'],
      ['DELETE', '/vid1'],
    ])
    // The replaced clip's webhook changes nothing.
    await webhook(ready('vid1')).expect(200)
    expect((await getLoot(loot.id)).video.status).toBe('processing')

    const removed = await request(server.app)
      .delete(`/v1/loot/${loot.id}/video`)
      .set(...biz.auth)
      .expect(200)
    expect(removed.body.loot.video).toBeNull()
    expect(calls.at(-1)).toMatchObject({ method: 'DELETE', url: expect.stringMatching(/\/stream\/vid2$/) })
  })

  it('marks a failed encode', async () => {
    const biz = await signInBusiness(server)
    const loot = await createLoot(server, biz)
    await upload(biz, loot.id).expect(201)
    await webhook({ uid: 'vid1', readyToStream: false, status: { state: 'error', errReasonCode: 'ERR_NON_VIDEO' } })
    expect((await getLoot(loot.id)).video.status).toBe('failed')
  })

  it('refuses bad or stale signatures, other businesses’ loot and expired loot', async () => {
    const biz = await signInBusiness(server)
    const other = await signInBusiness(server)
    const loot = await createLoot(server, biz)
    await upload(biz, loot.id).expect(201)

    await webhook(ready('vid1'), { secret: 'wrong' }).expect(400)
    await webhook(ready('vid1'), { time: Math.floor(Date.now() / 1000) - 600 }).expect(400)
    expect((await getLoot(loot.id)).video.status).toBe('processing')

    await upload(other, loot.id).expect(404)
    await Loot.updateOne({ _id: loot.id }, { expiryAt: new Date(Date.now() - 1000) })
    expect((await upload(biz, loot.id).expect(409)).body.error.code).toBe('loot_not_editable')
  })

  it('is off without the Cloudflare settings', async () => {
    // Same database and token secret, no Stream.
    const off = createApp({
      env: testEnv,
      logger: createLogger(testEnv),
      redis: server.redis,
      otpSender: server.otpSender,
      stream: null,
    })
    const biz = await signInBusiness(server)
    const loot = await createLoot(server, biz)
    const res = await request(off)
      .post(`/v1/loot/${loot.id}/video`)
      .set(...biz.auth)
      .expect(503)
    expect(res.body.error.code).toBe('video_unavailable')
    await request(off).post('/v1/media/stream/webhook').send({}).expect(404)
  })
})
