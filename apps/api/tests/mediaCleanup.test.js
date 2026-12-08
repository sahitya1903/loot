import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createLogger } from '../src/lib/logger.js'
import { Business } from '../src/modules/businesses/business.model.js'
import { runLifecycleJob } from '../src/modules/loot/lifecycle.jobs.js'
import { Loot } from '../src/modules/loot/loot.model.js'
import { RECHECK_MS, UPLOAD_GRACE_MS, Upload, VIDEO_KEEP_MS, cleanUpMedia } from '../src/modules/uploads/cleanup.js'
import { User } from '../src/modules/users/user.model.js'
import { createLoot, signIn, signInBusiness, startTestServer, testEnv } from './helpers.js'

let server
const logger = createLogger(testEnv)
const DAY_MS = 24 * 3600_000

beforeAll(async () => {
  server = await startTestServer()
})
beforeEach(() => server.reset())
afterAll(() => server.stop())

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
const pathOf = (url) => {
  const { pathname, search } = new URL(url)
  return pathname + search
}

/** Signs an upload for `purpose` and sends the file; returns its public URL. */
async function upload(session, purpose) {
  const res = await request(server.app)
    .post('/v1/uploads')
    .set(...session.auth)
    .send({ purpose, contentType: 'image/png', size: PNG.length })
    .expect(201)
  const { uploadUrl, publicUrl } = res.body.upload
  await request(server.app).put(pathOf(uploadUrl)).set('Content-Type', 'image/png').send(PNG).expect(200)
  return publicUrl
}

const served = (url) => request(server.app).get(pathOf(url))
const later = (ms) => new Date(Date.now() + ms)

describe('media cleanup: photos', () => {
  it('records each upload and leaves it alone during the grace period', async () => {
    const biz = await signInBusiness(server)
    await upload(biz, 'loot')
    const [record] = await Upload.find().lean()
    expect(record).toMatchObject({ purpose: 'loot', ownerId: expect.anything() })
    expect(record.ownerId.toString()).toBe(biz.business.businessId)

    const result = await cleanUpMedia({ media: server.media, stream: null, logger, now: later(UPLOAD_GRACE_MS / 2) })
    expect(result).toEqual({ photosDeleted: 0, photosKept: 0, videosDeleted: 0 })
  })

  it('deletes photos nobody shows after a day and keeps the ones in use', async () => {
    const biz = await signInBusiness(server)
    const hunter = await signIn(server)
    const unused = await upload(biz, 'loot')
    const lootPhoto = await upload(biz, 'loot')
    const logo = await upload(biz, 'logo')
    const avatar = await upload(hunter, 'avatar')

    const loot = await createLoot(server, biz)
    await Loot.updateOne({ _id: loot.id }, { $push: { media: { url: lootPhoto, mediaType: 'image' } } })
    await Business.updateOne({ _id: biz.business.businessId }, { logo })
    await User.updateOne({ _id: hunter.user.userId }, { profilePicture: avatar })

    const now = later(UPLOAD_GRACE_MS + 60_000)
    const result = await cleanUpMedia({ media: server.media, stream: null, logger, now })
    expect(result).toEqual({ photosDeleted: 1, photosKept: 3, videosDeleted: 0 })

    await served(unused).expect(404)
    for (const url of [lootPhoto, logo, avatar]) await served(url).expect(200)
    expect(await Upload.exists({ publicUrl: unused })).toBeNull()
    const kept = await Upload.findOne({ publicUrl: logo }).lean()
    expect(kept.checkAfter.getTime()).toBe(now.getTime() + RECHECK_MS)

    // Checked again later: a replaced logo goes, the rest stay.
    await Business.updateOne({ _id: biz.business.businessId }, { logo: 'https://img.example/new-logo.png' })
    const again = await cleanUpMedia({
      media: server.media,
      stream: null,
      logger,
      now: later(UPLOAD_GRACE_MS + RECHECK_MS + 120_000),
    })
    expect(again).toEqual({ photosDeleted: 1, photosKept: 2, videosDeleted: 0 })
    await served(logo).expect(404)
    await served(lootPhoto).expect(200)
  })

  it("doesn't count another business's loot showing the same URL", async () => {
    const owner = await signInBusiness(server)
    const other = await signInBusiness(server, { username: 'otherbiz' })
    const photo = await upload(owner, 'loot')
    const loot = await createLoot(server, other)
    await Loot.updateOne({ _id: loot.id }, { $push: { media: { url: photo, mediaType: 'image' } } })

    const result = await cleanUpMedia({
      media: server.media,
      stream: null,
      logger,
      now: later(UPLOAD_GRACE_MS + 60_000),
    })
    expect(result.photosDeleted).toBe(1)
  })

  it('does nothing to photos while upload is off', async () => {
    const biz = await signInBusiness(server)
    await upload(biz, 'loot')
    const result = await cleanUpMedia({ media: null, stream: null, logger, now: later(UPLOAD_GRACE_MS * 2) })
    expect(result.photosDeleted).toBe(0)
    expect(await Upload.countDocuments()).toBe(1)
  })
})

describe('media cleanup: videos', () => {
  async function lootWithVideo(biz, uid, fields) {
    const loot = await createLoot(server, biz)
    await Loot.updateOne({ _id: loot.id }, { video: { uid, status: 'ready' }, ...fields })
    return loot.id
  }

  it('deletes the clips of loot that ended over 30 days ago', async () => {
    const biz = await signInBusiness(server)
    const old = new Date(Date.now() - VIDEO_KEEP_MS - DAY_MS)
    const recent = new Date(Date.now() - DAY_MS)
    const ended = await lootWithVideo(biz, 'uid-ended', { status: 'expired', expiryAt: old })
    const archived = await lootWithVideo(biz, 'uid-archived', { status: 'archived', archivedAt: old })
    const hidden = await lootWithVideo(biz, 'uid-hidden', { status: 'archived', archivedAt: old, hiddenAt: old })
    const fresh = await lootWithVideo(biz, 'uid-fresh', { status: 'expired', expiryAt: recent })
    const live = await lootWithVideo(biz, 'uid-live', {})

    const deleteVideo = vi.fn(async (uid) => {
      if (uid === 'uid-archived') throw Object.assign(new Error('gone'), { status: 404 })
    })
    const result = await cleanUpMedia({ media: null, stream: { deleteVideo }, logger })
    expect(result.videosDeleted).toBe(2)
    expect(deleteVideo.mock.calls.map(([uid]) => uid).sort()).toEqual(['uid-archived', 'uid-ended'])

    const videoOf = async (id) => (await Loot.findById(id).lean()).video
    expect(await videoOf(ended)).toBeUndefined()
    expect(await videoOf(archived)).toBeUndefined()
    for (const id of [hidden, fresh, live]) expect((await videoOf(id)).uid).toBeTruthy()
  })

  it('keeps the clip when Stream fails, to try again next time', async () => {
    const biz = await signInBusiness(server)
    const id = await lootWithVideo(biz, 'uid-x', {
      status: 'expired',
      expiryAt: new Date(Date.now() - VIDEO_KEEP_MS - DAY_MS),
    })
    const deleteVideo = vi.fn(async () => {
      throw Object.assign(new Error('Stream is down'), { status: 503 })
    })
    const result = await cleanUpMedia({ media: null, stream: { deleteVideo }, logger })
    expect(result.videosDeleted).toBe(0)
    expect((await Loot.findById(id).lean()).video.uid).toBe('uid-x')
  })
})

describe('media-cleanup lifecycle job', () => {
  it('runs the cleanup it was given, and nothing without one', async () => {
    const cleanUp = vi.fn(async () => ({ photosDeleted: 0 }))
    const realtime = { lootCounters() {} }
    expect(await runLifecycleJob({ name: 'media-cleanup', data: {} }, { realtime, cleanUpMedia: cleanUp })).toEqual({
      photosDeleted: 0,
    })
    expect(cleanUp).toHaveBeenCalledOnce()
    expect(await runLifecycleJob({ name: 'media-cleanup', data: {} }, { realtime })).toBeNull()
  })
})
