import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { signIn, signInAdmin, signInBusiness, startTestServer } from './helpers.js'

let server

beforeAll(async () => {
  server = await startTestServer()
})
beforeEach(() => server.reset())
afterAll(() => server.stop())

const GSTIN = '29ABCDE1234F1Z5'

const ask = (biz, body = {}) =>
  request(server.app)
    .post('/v1/businesses/me/verification')
    .set(...biz.auth)
    .send({ registrationType: 'gstin', registrationNumber: GSTIN.toLowerCase(), ...body })

const decide = (admin, businessId, body) =>
  request(server.app)
    .post(`/v1/admin/verifications/${businessId}`)
    .set(...admin.auth)
    .send(body)

const queue = async (admin) =>
  (
    await request(server.app)
      .get('/v1/admin/verifications')
      .set(...admin.auth)
      .expect(200)
  ).body.items

const mine = async (biz) =>
  (
    await request(server.app)
      .get('/v1/businesses/me')
      .set(...biz.auth)
      .expect(200)
  ).body.business

describe('business verification', () => {
  it('queues a request, and an approval gives the badge', async () => {
    const biz = await signInBusiness(server)
    const admin = await signInAdmin(server)
    expect((await mine(biz)).verification.status).toBe('unverified')

    const asked = await ask(biz, { note: 'Same name as on the GST certificate' }).expect(201)
    expect(asked.body.business.verification).toMatchObject({
      status: 'pending',
      registrationType: 'gstin',
      registrationNumber: GSTIN,
    })
    const again = await ask(biz).expect(409)
    expect(again.body.error.code).toBe('verification_pending')

    const [item] = await queue(admin)
    expect(item).toMatchObject({
      businessId: biz.business.businessId,
      registrationNumber: GSTIN,
      note: 'Same name as on the GST certificate',
      addresses: ['100ft Road'],
    })

    await decide(admin, biz.business.businessId, { action: 'approve' }).expect(200)
    expect(await queue(admin)).toEqual([])
    const verified = await mine(biz)
    expect(verified).toMatchObject({ verified: true, verification: { status: 'verified' } })
    expect(verified.verifiedAt).toEqual(expect.any(String))
    const viewer = await request(server.app).get(`/v1/businesses/${biz.business.businessId}`).expect(200)
    expect(viewer.body.business.verified).toBe(true)
    expect(viewer.body.business.verification).toBeUndefined()

    expect((await ask(biz).expect(409)).body.error.code).toBe('already_verified')
  })

  it('a rejection says why, and the business can ask again', async () => {
    const biz = await signInBusiness(server)
    const admin = await signInAdmin(server)
    await ask(biz).expect(201)

    await decide(admin, biz.business.businessId, { action: 'reject' }).expect(400)
    await decide(admin, biz.business.businessId, { action: 'reject', reason: 'Name differs from GST records' }).expect(
      200,
    )
    expect((await mine(biz)).verification).toMatchObject({
      status: 'rejected',
      rejectReason: 'Name differs from GST records',
    })
    await decide(admin, biz.business.businessId, { action: 'approve' }).expect(404)

    await ask(biz, { registrationType: 'fssai', registrationNumber: '12345678901234' }).expect(201)
    expect((await mine(biz)).verification).toMatchObject({ status: 'pending', rejectReason: null })
  })

  it('checks the number format, and only admins see the queue', async () => {
    const biz = await signInBusiness(server)
    const hunter = await signIn(server)
    const bad = await ask(biz, { registrationNumber: 'not-a-gstin' }).expect(400)
    expect(JSON.stringify(bad.body)).toContain('15 characters')
    await ask(biz, { registrationType: 'udyam', registrationNumber: 'udyam-ka-03-0012345' }).expect(201)
    await ask(hunter).expect(403)
    await request(server.app)
      .get('/v1/admin/verifications')
      .set(...biz.auth)
      .expect(403)
    await decide(hunter, biz.business.businessId, { action: 'approve' }).expect(403)
  })

  it('renaming a verified business removes the badge', async () => {
    const biz = await signInBusiness(server)
    const admin = await signInAdmin(server)
    await ask(biz).expect(201)
    await decide(admin, biz.business.businessId, { action: 'approve' }).expect(200)

    await request(server.app)
      .patch('/v1/businesses/me')
      .set(...biz.auth)
      .send({ about: 'Now open late' })
      .expect(200)
    expect((await mine(biz)).verified).toBe(true)

    const renamed = await request(server.app)
      .patch('/v1/businesses/me')
      .set(...biz.auth)
      .send({ businessName: 'Fourth Wave Cafe' })
      .expect(200)
    expect(renamed.body.business).toMatchObject({ verified: false, verification: { status: 'unverified' } })
    await ask(biz).expect(201)
  })
})
