import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { LootActivity, recordActivity } from '../src/modules/analytics/activity.model.js'
import { createLoot, signIn, signInBusiness, startTestServer } from './helpers.js'

let server

beforeAll(async () => {
  server = await startTestServer()
})
beforeEach(() => server.reset())
afterAll(() => server.stop())

const dateIn = (timeZone, date) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)

function analytics(biz, query = '') {
  return request(server.app)
    .get(`/v1/businesses/me/analytics${query}`)
    .set(...biz.auth)
}

describe('GET /v1/businesses/me/analytics', () => {
  it('counts views, saves, claims, redemptions and shares per day, with the top loot', async () => {
    const biz = await signInBusiness(server, { pro: true })
    const popular = await createLoot(server, biz, { title: 'Cold brew BOGO' })
    const quiet = await createLoot(server, biz, { title: 'Croissant drop' })
    const otherBiz = await signInBusiness(server, { pro: true })
    const elsewhere = await createLoot(server, otherBiz)
    const [ana, ben] = [await signIn(server), await signIn(server)]

    const view = (loot, who) => {
      const req = request(server.app).post(`/v1/loot/${loot.id}/views`)
      return (who ? req.set(...who.auth) : req).send({ source: 'nearby' }).expect(204)
    }
    await view(popular)
    await view(popular, ana)
    await view(popular, ben)
    await view(quiet)
    await view(elsewhere)
    await request(server.app)
      .put(`/v1/loot/${quiet.id}/save`)
      .set(...ana.auth)
      .expect(200)
    await request(server.app)
      .post(`/v1/loot/${popular.id}/shares`)
      .set(...ben.auth)
      .send({ channel: 'whatsapp' })
      .expect(204)
    const claim = async (who) =>
      (
        await request(server.app)
          .post(`/v1/loot/${popular.id}/claim`)
          .set(...who.auth)
          .expect(201)
      ).body.redemption
    const anaCode = (await claim(ana)).code
    await claim(ben)
    await request(server.app)
      .post('/v1/businesses/me/redemptions')
      .set(...biz.auth)
      .send({ code: anaCode })
      .expect(200)

    const { analytics: result } = (await analytics(biz).expect(200)).body
    expect(result).toMatchObject({ days: 7, timeZone: 'Asia/Kolkata' })
    expect(result.totals).toEqual({ views: 4, saves: 1, claims: 2, redemptions: 1, shares: 1 })
    expect(result.daily).toHaveLength(7)
    expect(result.daily.at(-1)).toEqual({ date: dateIn('Asia/Kolkata', new Date()), ...result.totals })
    expect(result.daily.slice(0, 6).every((day) => day.views === 0 && day.claims === 0)).toBe(true)
    expect(result.topLoot.map((loot) => loot.title)).toEqual(['Cold brew BOGO', 'Croissant drop'])
    expect(result.topLoot[0]).toMatchObject({
      lootId: popular.id,
      status: 'active',
      views: 3,
      claims: 2,
      redemptions: 1,
      shares: 1,
    })
    expect(result.lifetime).toEqual({ views: 4, saves: 1, claims: 2, redemptions: 1, shares: 1, liveLoot: 2 })
  })

  it("puts activity on the business's calendar day", async () => {
    const biz = await signInBusiness(server, { pro: true })
    const loot = await createLoot(server, biz)
    // 20:00 UTC two days ago: the same evening in London, already the next morning in Kolkata.
    const today = new Date()
    const slot = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 2, 20))
    await LootActivity.create({ lootId: loot.id, businessId: biz.business.businessId, slot, views: 5 })

    for (const timeZone of ['Asia/Kolkata', 'Europe/London', 'America/New_York']) {
      const { daily } = (await analytics(biz, `?timeZone=${encodeURIComponent(timeZone)}`).expect(200)).body.analytics
      expect(daily.filter((day) => day.views).map((day) => day.date)).toEqual([dateIn(timeZone, slot)])
    }
    const { daily } = (await analytics(biz, '?days=30').expect(200)).body.analytics
    expect(daily).toHaveLength(30)
  })

  it('counts a view just after midnight in India toward that day', async () => {
    const biz = await signInBusiness(server, { pro: true })
    const loot = await createLoot(server, biz)
    // 18:40 UTC two days ago is 00:10 IST yesterday; an hourly bucket would start at 23:30 IST.
    const today = new Date()
    const at = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 2, 18, 40)
    await recordActivity({ _id: loot.id, businessId: biz.business.businessId }, 'views', at)

    const { daily } = (await analytics(biz).expect(200)).body.analytics
    expect(daily.filter((day) => day.views).map((day) => day.date)).toEqual([dateIn('Asia/Kolkata', new Date(at))])
  })

  it('is for business accounts, and checks the range and time zone', async () => {
    const hunter = await signIn(server)
    await analytics(hunter).expect(403)
    const biz = await signInBusiness(server, { pro: true })
    expect((await analytics(biz, '?days=14').expect(400)).body.error.code).toBe('validation_failed')
    await analytics(biz, '?timeZone=Mars%2FBase').expect(400)
    const empty = (await analytics(biz, '?days=90').expect(200)).body.analytics
    expect(empty.totals).toEqual({ views: 0, saves: 0, claims: 0, redemptions: 0, shares: 0 })
    expect(empty.topLoot).toEqual([])
    expect(empty.lifetime.liveLoot).toBe(0)
  })
})
