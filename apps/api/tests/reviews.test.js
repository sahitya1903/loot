import { REPORT_HIDE_THRESHOLD } from '@loot/shared'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createLoot, signIn, signInAdmin, signInBusiness, startTestServer } from './helpers.js'

let server

beforeAll(async () => {
  server = await startTestServer()
})
beforeEach(() => server.reset())
afterAll(() => server.stop())

/** A hunter who claimed loot at `biz` and had it redeemed there. */
async function redeemedAt(biz) {
  const loot = await createLoot(server, biz)
  const hunter = await signIn(server)
  await request(server.app)
    .patch('/v1/me')
    .set(...hunter.auth)
    .send({ name: `Hunter ${hunter.user.userId.slice(-4)}` })
    .expect(200)
  const claimed = await request(server.app)
    .post(`/v1/loot/${loot.id}/claim`)
    .set(...hunter.auth)
    .expect(201)
  await request(server.app)
    .post('/v1/businesses/me/redemptions')
    .set(...biz.auth)
    .send({ code: claimed.body.redemption.code })
    .expect(200)
  return hunter
}

const review = (who, businessId, body) =>
  request(server.app)
    .put(`/v1/businesses/${businessId}/reviews/me`)
    .set(...who.auth)
    .send(body)

const list = (businessId, who) => {
  const req = request(server.app).get(`/v1/businesses/${businessId}/reviews`)
  return (who ? req.set(...who.auth) : req).expect(200).then((res) => res.body)
}

const ratingOf = async (businessId) =>
  (await request(server.app).get(`/v1/businesses/${businessId}`).expect(200)).body.business.rating

describe('reviews', () => {
  it('lets people who redeemed loot review once, and keeps the rating in step', async () => {
    const biz = await signInBusiness(server)
    const id = biz.business.businessId
    const [ana, ben] = [await redeemedAt(biz), await redeemedAt(biz)]
    expect(await ratingOf(id)).toEqual({ average: null, count: 0 })

    const first = await review(ana, id, { rating: 5, text: '  Great coffee, quick service  ' }).expect(200)
    expect(first.body.review).toMatchObject({ rating: 5, text: 'Great coffee, quick service', hiddenAt: null })
    expect(first.body.review.author.name).toMatch(/^Hunter /)
    expect(first.body.rating).toEqual({ average: 5, count: 1 })
    await review(ben, id, { rating: 2 }).expect(200)
    expect(await ratingOf(id)).toEqual({ average: 3.5, count: 2 })

    // Writing again replaces the review.
    await review(ana, id, { rating: 4, text: 'Still good' }).expect(200)
    expect(await ratingOf(id)).toEqual({ average: 3, count: 2 })

    const page = await list(id, ana)
    expect(page.items.map((r) => r.rating)).toEqual([2, 4])
    expect(page.mine).toMatchObject({ rating: 4, text: 'Still good' })
    expect(page.canReview).toBe(true)
    const anonymous = await list(id)
    expect(anonymous).toMatchObject({ mine: null, canReview: false })

    const removed = await request(server.app)
      .delete(`/v1/businesses/${id}/reviews/me`)
      .set(...ben.auth)
      .expect(200)
    expect(removed.body.rating).toEqual({ average: 4, count: 1 })
  })

  it('needs a redemption at that business, and a personal account', async () => {
    const biz = await signInBusiness(server)
    const other = await signInBusiness(server)
    const id = biz.business.businessId
    const stranger = await signIn(server)
    const elsewhere = await redeemedAt(other)

    const res = await review(stranger, id, { rating: 5 }).expect(403)
    expect(res.body.error.code).toBe('review_needs_redemption')
    await review(elsewhere, id, { rating: 5 }).expect(403)
    expect((await list(id, stranger)).canReview).toBe(false)
    await review(biz, id, { rating: 5 }).expect(403)
    await review(await redeemedAt(biz), id, { rating: 6 }).expect(400)
    await review(stranger, '0123456789abcdef01234567', { rating: 5 }).expect(404)
  })

  it('pages newest first', async () => {
    const biz = await signInBusiness(server)
    const id = biz.business.businessId
    for (const rating of [1, 2, 3]) await review(await redeemedAt(biz), id, { rating }).expect(200)
    const first = await request(server.app).get(`/v1/businesses/${id}/reviews`).query({ limit: 2 }).expect(200)
    expect(first.body.items.map((r) => r.rating)).toEqual([3, 2])
    const second = await request(server.app)
      .get(`/v1/businesses/${id}/reviews`)
      .query({ limit: 2, cursor: first.body.cursor })
      .expect(200)
    expect(second.body).toMatchObject({ items: [{ rating: 1 }], cursor: null })
  })

  it(`hides a review after ${REPORT_HIDE_THRESHOLD} reports, out of the rating, until an admin shows it`, async () => {
    const biz = await signInBusiness(server)
    const id = biz.business.businessId
    const author = await redeemedAt(biz)
    const { review: written } = (await review(author, id, { rating: 1, text: 'Rude staff' }).expect(200)).body
    const report = (who) =>
      request(server.app)
        .post('/v1/reports')
        .set(...who.auth)
        .send({ targetType: 'review', targetId: written.reviewId, reason: 'offensive' })

    await report(author).expect(403)
    for (let i = 0; i < REPORT_HIDE_THRESHOLD; i++) await report(await signIn(server)).expect(201)

    expect((await list(id)).items).toEqual([])
    expect(await ratingOf(id)).toEqual({ average: null, count: 0 })
    expect((await list(id, author)).mine.hiddenAt).toEqual(expect.any(String))

    const admin = await signInAdmin(server)
    const queue = await request(server.app)
      .get('/v1/admin/reports')
      .set(...admin.auth)
      .expect(200)
    expect(queue.body.items[0]).toMatchObject({
      targetType: 'review',
      title: expect.stringMatching(/^★☆☆☆☆ by Hunter /),
      businessName: 'Third Wave Cafe',
      businessId: id,
      description: 'Rude staff',
      hiddenAt: expect.any(String),
    })

    await request(server.app)
      .post('/v1/admin/reports/resolve')
      .set(...admin.auth)
      .send({ targetType: 'review', targetId: written.reviewId, action: 'dismiss' })
      .expect(200)
    expect((await list(id)).items).toHaveLength(1)
    expect(await ratingOf(id)).toEqual({ average: 1, count: 1 })
  })

  it('goes away with its author’s account', async () => {
    const biz = await signInBusiness(server)
    const id = biz.business.businessId
    const author = await redeemedAt(biz)
    await review(author, id, { rating: 5 }).expect(200)
    await request(server.app)
      .delete('/v1/me')
      .set(...author.auth)
      .expect(204)
    expect(await ratingOf(id)).toEqual({ average: null, count: 0 })
    expect((await list(id)).items).toEqual([])
  })
})
