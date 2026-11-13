import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { LootAlert } from '../src/modules/alerts/alert.model.js'
import { PushToken } from '../src/modules/alerts/pushToken.model.js'
import { RefreshToken } from '../src/modules/auth/refreshToken.model.js'
import { Business } from '../src/modules/businesses/business.model.js'
import { Follow } from '../src/modules/businesses/follow.model.js'
import { Claim } from '../src/modules/engagement/claim.model.js'
import { Save } from '../src/modules/engagement/save.model.js'
import { Loot } from '../src/modules/loot/loot.model.js'
import { User } from '../src/modules/users/user.model.js'
import { createLoot, signIn, signInBusiness, startTestServer } from './helpers.js'

let server

beforeAll(async () => {
  server = await startTestServer()
})
beforeEach(() => server.reset())
afterAll(() => server.stop())

const as = (session) => ({
  put: (path) =>
    request(server.app)
      .put(path)
      .set(...session.auth),
  post: (path) =>
    request(server.app)
      .post(path)
      .set(...session.auth),
  get: (path) =>
    request(server.app)
      .get(path)
      .set(...session.auth),
  delete: (path) =>
    request(server.app)
      .delete(path)
      .set(...session.auth),
})

describe('DELETE /v1/me', () => {
  it('needs a signed-in user', async () => {
    await request(server.app).delete('/v1/me').expect(401)
  })

  it('removes a hunter and everything tied to them, and gives stock back', async () => {
    const biz = await signInBusiness(server)
    const loot = await createLoot(server, biz, { totalQuantity: 2 })
    const kept = await createLoot(server, biz, { totalQuantity: 2 })
    const hunter = await signIn(server)
    const userId = hunter.user.userId

    await as(hunter).put(`/v1/loot/${loot.id}/save`).expect(200)
    await as(hunter).post(`/v1/loot/${loot.id}/claim`).expect(201)
    const redeemed = await as(hunter).post(`/v1/loot/${kept.id}/claim`).expect(201)
    await as(biz).post('/v1/businesses/me/redemptions').send({ code: redeemed.body.redemption.code }).expect(200)
    await as(hunter).put(`/v1/businesses/${biz.business.businessId}/follow`).expect(200)
    await PushToken.create({ token: 'ExponentPushToken[abc]', userId, platform: 'android' })
    await LootAlert.create({ userId, type: 'loot_ending_soon', title: 't', body: 'b', lootId: loot.id })

    await as(hunter).delete('/v1/me').expect(204)

    expect(await User.exists({ _id: userId })).toBeNull()
    for (const Model of [Save, Claim, Follow, PushToken, LootAlert, RefreshToken]) {
      expect(await Model.countDocuments({ userId })).toBe(0)
    }
    // The unredeemed claim's unit is free again; the redeemed one stays counted.
    expect(await Loot.findById(loot.id).lean()).toMatchObject({ saveCount: 0, claimCount: 0 })
    expect(await Loot.findById(kept.id).lean()).toMatchObject({ claimCount: 1, redeemedCount: 1 })
    expect((await Business.findById(biz.business.businessId).lean()).followersCount).toBe(0)

    // The old access token no longer reaches an account; signing in again starts fresh.
    const me = await as(hunter).get('/v1/me').expect(401)
    expect(me.body.error.code).toBe('user_not_found')
    const again = await signIn(server, hunter.user.phoneNumber)
    expect(again.user.userId).not.toBe(userId)
  })

  it('deletes an owner’s business and archives its loot, keeping hunters’ claims', async () => {
    const biz = await signInBusiness(server)
    const loot = await createLoot(server, biz)
    const hunter = await signIn(server)
    await as(hunter).put(`/v1/businesses/${biz.business.businessId}/follow`).expect(200)
    await as(hunter).post(`/v1/loot/${loot.id}/claim`).expect(201)

    await as(biz).delete('/v1/me').expect(204)

    expect(await Business.exists({ _id: biz.business.businessId })).toBeNull()
    expect((await Loot.findById(loot.id).lean()).status).toBe('archived')
    expect(await Follow.countDocuments()).toBe(0)
    expect((await User.findById(hunter.user.userId).lean()).followingCount).toBe(0)
    expect(await Claim.countDocuments({ userId: hunter.user.userId })).toBe(1)
  })

  it('can be sent again safely', async () => {
    const hunter = await signIn(server)
    await as(hunter).delete('/v1/me').expect(204)
    await as(hunter).delete('/v1/me').expect(204)
  })
})
