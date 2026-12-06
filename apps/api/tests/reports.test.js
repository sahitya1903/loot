import { REPORT_HIDE_THRESHOLD } from '@loot/shared'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Report } from '../src/modules/reports/report.model.js'
import { User } from '../src/modules/users/user.model.js'
import { ORIGIN, createLoot, signIn, signInBusiness, startTestServer } from './helpers.js'

let server

beforeAll(async () => {
  server = await startTestServer()
})
beforeEach(() => server.reset())
afterAll(() => server.stop())

const report = (who, body) =>
  request(server.app)
    .post('/v1/reports')
    .set(...who.auth)
    .send({ reason: 'misleading', ...body })

async function signInAdmin() {
  const admin = await signIn(server)
  await User.updateOne({ _id: admin.user.userId }, { isAdmin: true })
  return admin
}

const nearbyIds = async () =>
  (await request(server.app).get('/v1/feed/nearby').query(ORIGIN).expect(200)).body.items.map((i) => i.id)

/** Reports `lootId` from `count` different people. */
async function reportedBy(count, lootId) {
  for (let i = 0; i < count; i++)
    await report(await signIn(server), { targetType: 'loot', targetId: lootId }).expect(201)
}

describe('POST /v1/reports', () => {
  it('saves one report per person per target', async () => {
    const biz = await signInBusiness(server)
    const loot = await createLoot(server, biz)
    const hunter = await signIn(server)

    await report(hunter, { targetType: 'loot', targetId: loot.id, note: '  Price is wrong  ' }).expect(201)
    await report(hunter, { targetType: 'loot', targetId: loot.id, reason: 'spam' }).expect(200)
    await report(hunter, { targetType: 'business', targetId: biz.business.businessId, reason: 'scam' }).expect(201)

    const saved = await Report.find().sort({ _id: 1 }).lean()
    expect(saved).toHaveLength(2)
    expect(saved[0]).toMatchObject({ targetType: 'loot', reason: 'misleading', note: 'Price is wrong', status: 'open' })
    expect(saved[1]).toMatchObject({ targetType: 'business', reason: 'scam' })
  })

  it('refuses your own loot or business, drafts, unknown targets and bad reasons', async () => {
    const biz = await signInBusiness(server)
    const loot = await createLoot(server, biz)
    const draft = await createLoot(server, biz, { status: 'draft' })
    const hunter = await signIn(server)

    const own = await report(biz, { targetType: 'loot', targetId: loot.id }).expect(403)
    expect(own.body.error.code).toBe('own_content')
    await report(biz, { targetType: 'business', targetId: biz.business.businessId }).expect(403)
    await report(hunter, { targetType: 'loot', targetId: draft.id }).expect(404)
    await report(hunter, { targetType: 'loot', targetId: '0123456789abcdef01234567' }).expect(404)
    await report(hunter, { targetType: 'loot', targetId: loot.id, reason: 'boring' }).expect(400)
    await request(server.app)
      .post('/v1/reports')
      .send({ targetType: 'loot', targetId: loot.id, reason: 'spam' })
      .expect(401)
  })

  it(`hides a live loot after ${REPORT_HIDE_THRESHOLD} people report it`, async () => {
    const biz = await signInBusiness(server)
    const loot = await createLoot(server, biz)

    await reportedBy(REPORT_HIDE_THRESHOLD - 1, loot.id)
    expect(await nearbyIds()).toContain(loot.id)

    await reportedBy(1, loot.id)
    expect(await nearbyIds()).not.toContain(loot.id)
    expect(server.realtime.events).toContainEqual(expect.objectContaining({ lootId: loot.id, status: 'archived' }))

    // Only its business can still open it, and sees why.
    await request(server.app).get(`/v1/loot/${loot.id}`).expect(404)
    const own = await request(server.app)
      .get(`/v1/loot/${loot.id}`)
      .set(...biz.auth)
      .expect(200)
    expect(own.body.loot).toMatchObject({ status: 'archived', hiddenAt: expect.any(String) })
    const hunter = await signIn(server)
    await request(server.app)
      .post(`/v1/loot/${loot.id}/claim`)
      .set(...hunter.auth)
      .expect(409)
  })
})

describe('admin reports', () => {
  it('is only for admins', async () => {
    const hunter = await signIn(server)
    const res = await request(server.app)
      .get('/v1/admin/reports')
      .set(...hunter.auth)
      .expect(403)
    expect(res.body.error.code).toBe('admin_required')
    await request(server.app).get('/v1/admin/reports').expect(401)

    const admin = await signInAdmin()
    const me = await request(server.app)
      .get('/v1/me')
      .set(...admin.auth)
      .expect(200)
    expect(me.body.user.isAdmin).toBe(true)
    expect(hunter.user.isAdmin).toBe(false)
  })

  it('lists reported loot and businesses, most reported first', async () => {
    const biz = await signInBusiness(server)
    const loot = await createLoot(server, biz, { title: 'Too good to be true' })
    await reportedBy(2, loot.id)
    await report(await signIn(server), {
      targetType: 'business',
      targetId: biz.business.businessId,
      reason: 'scam',
      note: 'Never honoured my code',
    }).expect(201)

    const admin = await signInAdmin()
    const { items } = (
      await request(server.app)
        .get('/v1/admin/reports')
        .set(...admin.auth)
        .expect(200)
    ).body
    expect(items).toEqual([
      expect.objectContaining({
        targetType: 'loot',
        targetId: loot.id,
        title: 'Too good to be true',
        imageUrl: 'https://images.example.com/brew.jpg',
        businessName: 'Third Wave Cafe',
        description: 'Buy 1 Get 1 · Every cold brew is buy one get one until the timer runs out.',
        hiddenAt: null,
        openReports: 2,
        reports: [expect.objectContaining({ reason: 'misleading', note: null }), expect.anything()],
      }),
      expect.objectContaining({
        targetType: 'business',
        title: 'Third Wave Cafe',
        openReports: 1,
        reports: [expect.objectContaining({ reason: 'scam', note: 'Never honoured my code' })],
      }),
    ])
  })

  it('dismissing reports on a hidden loot puts it back in the feed', async () => {
    const biz = await signInBusiness(server)
    const loot = await createLoot(server, biz)
    await reportedBy(REPORT_HIDE_THRESHOLD, loot.id)
    expect(await nearbyIds()).not.toContain(loot.id)

    const admin = await signInAdmin()
    await request(server.app)
      .post('/v1/admin/reports/resolve')
      .set(...admin.auth)
      .send({ targetType: 'loot', targetId: loot.id, action: 'dismiss' })
      .expect(200)

    expect(await nearbyIds()).toContain(loot.id)
    const restored = (await request(server.app).get(`/v1/loot/${loot.id}`).expect(200)).body.loot
    expect(restored).toMatchObject({ status: 'active', hiddenAt: null })
    expect(server.scheduled).toContain(loot.id)
    expect(await Report.countDocuments({ status: 'dismissed' })).toBe(REPORT_HIDE_THRESHOLD)
    const queue = await request(server.app)
      .get('/v1/admin/reports')
      .set(...admin.auth)
    expect(queue.body.items).toEqual([])
  })

  it('hiding keeps a loot its business had archived archived after a later dismissal', async () => {
    const biz = await signInBusiness(server)
    const loot = await createLoot(server, biz)
    const admin = await signInAdmin()
    await reportedBy(1, loot.id)

    await request(server.app)
      .post('/v1/admin/reports/resolve')
      .set(...admin.auth)
      .send({ targetType: 'loot', targetId: loot.id, action: 'hide' })
      .expect(200)
    expect(await nearbyIds()).not.toContain(loot.id)
    expect(await Report.countDocuments({ status: 'actioned' })).toBe(1)

    // A second loot the business archived itself before it was reported and hidden.
    const archived = await createLoot(server, biz)
    await request(server.app)
      .post(`/v1/loot/${archived.id}/archive`)
      .set(...biz.auth)
      .expect(200)
    await reportedBy(1, archived.id)
    for (const action of ['hide', 'dismiss']) {
      await request(server.app)
        .post('/v1/admin/reports/resolve')
        .set(...admin.auth)
        .send({ targetType: 'loot', targetId: archived.id, action })
        .expect(200)
    }
    const after = (
      await request(server.app)
        .get(`/v1/loot/${archived.id}`)
        .set(...biz.auth)
    ).body.loot
    expect(after).toMatchObject({ status: 'archived', hiddenAt: null })
  })

  it('takes only the actions that suit the target', async () => {
    const biz = await signInBusiness(server)
    const admin = await signInAdmin()
    await request(server.app)
      .post('/v1/admin/reports/resolve')
      .set(...admin.auth)
      .send({ targetType: 'business', targetId: biz.business.businessId, action: 'hide' })
      .expect(400)
    await report(await signIn(server), { targetType: 'business', targetId: biz.business.businessId }).expect(201)
    await request(server.app)
      .post('/v1/admin/reports/resolve')
      .set(...admin.auth)
      .send({ targetType: 'business', targetId: biz.business.businessId, action: 'actioned' })
      .expect(200)
    expect(await Report.findOne().lean()).toMatchObject({ status: 'actioned', resolvedBy: expect.anything() })
  })
})
