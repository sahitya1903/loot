import { createHmac } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Business } from '../src/modules/businesses/business.model.js'
import { Loot } from '../src/modules/loot/loot.model.js'
import { createRazorpay } from '../src/modules/payments/razorpay.js'
import { createLoot, lootBody, signIn, signInBusiness, startTestServer } from './helpers.js'

const HOUR = 3600_000
const DAY = 24 * HOUR
const KEY_SECRET = 'test-key-secret'
const WEBHOOK_SECRET = 'test-webhook-secret'

// The real client against a fake Razorpay API: orders get ids order_TEST1, order_TEST2, …
const orders = []
const razorpay = createRazorpay({
  keyId: 'rzp_test_key',
  keySecret: KEY_SECRET,
  webhookSecret: WEBHOOK_SECRET,
  fetch: async (url, init) => {
    const body = JSON.parse(init.body)
    orders.push({ url, body, auth: init.headers.Authorization })
    const order = { id: `order_TEST${orders.length}`, ...body, status: 'created' }
    return { ok: true, status: 200, json: async () => order }
  },
})

let server
beforeAll(async () => {
  server = await startTestServer({ razorpay })
})
beforeEach(async () => {
  orders.length = 0
  await server.reset()
})
afterAll(() => server.stop())

const sign = (secret, data) => createHmac('sha256', secret).update(data).digest('hex')

const billing = (biz) =>
  request(server.app)
    .get('/v1/businesses/me/billing')
    .set(...biz.auth)

const checkout = (biz, body) =>
  request(server.app)
    .post('/v1/businesses/me/checkout')
    .set(...biz.auth)
    .send(body)

const verify = (biz, orderId, paymentId, signature = sign(KEY_SECRET, `${orderId}|${paymentId}`)) =>
  request(server.app)
    .post('/v1/businesses/me/checkout/verify')
    .set(...biz.auth)
    .send({ orderId, paymentId, signature })

function webhook(event, signature) {
  const raw = JSON.stringify(event)
  return request(server.app)
    .post('/v1/payments/razorpay/webhook')
    .set('Content-Type', 'application/json')
    .set('X-Razorpay-Signature', signature ?? sign(WEBHOOK_SECRET, raw))
    .send(raw)
}

const orderPaid = (orderId, amount, paymentId = 'pay_HOOK1') => ({
  entity: 'event',
  event: 'order.paid',
  contains: ['payment', 'order'],
  payload: {
    payment: { entity: { id: paymentId, order_id: orderId, amount, currency: 'INR', status: 'captured' } },
    order: { entity: { id: orderId, amount, amount_paid: amount, currency: 'INR', status: 'paid' } },
  },
})

describe('free plan limits', () => {
  it('caps live loot, branches and the analytics range, and says Pro lifts them', async () => {
    const biz = await signInBusiness(server)
    for (let i = 0; i < 3; i++) await createLoot(server, biz)
    const fourth = await request(server.app)
      .post('/v1/loot')
      .set(...biz.auth)
      .send(lootBody(biz.branchId))
      .expect(403)
    expect(fourth.body.error).toMatchObject({ code: 'pro_required', message: expect.stringContaining('3 live loot') })

    // Drafts are fine; publishing one is not.
    const draft = await createLoot(server, biz, { status: 'draft' })
    await request(server.app)
      .post(`/v1/loot/${draft.id}/publish`)
      .set(...biz.auth)
      .expect(403)

    await request(server.app)
      .post('/v1/businesses/me/branches')
      .set(...biz.auth)
      .send({ name: 'Koramangala', address: '80ft Road', latitude: 12.93, longitude: 77.62 })
      .expect(403)
    await request(server.app)
      .get('/v1/businesses/me/analytics')
      .query({ days: 30 })
      .set(...biz.auth)
      .expect(403)
    await request(server.app)
      .get('/v1/businesses/me/analytics')
      .query({ days: 7 })
      .set(...biz.auth)
      .expect(200)

    const { body } = await billing(biz).expect(200)
    expect(body.billing).toMatchObject({
      tier: 'free',
      proUntil: null,
      limits: { branches: 1, liveLoot: 3, analyticsDays: 7 },
      boostCredits: 0,
      liveLoot: 3,
      branches: 1,
      checkout: { enabled: true, keyId: 'rzp_test_key' },
      payments: [],
    })
  })

  it('is for business accounts only', async () => {
    const hunter = await signIn(server)
    await billing(hunter).expect(403)
    await checkout(hunter, { productId: 'pro_month' }).expect(403)
  })
})

describe('buying Pro', () => {
  it('opens an order, confirms the signed result once, and grants Pro with boost credits', async () => {
    const biz = await signInBusiness(server)
    const { body } = await checkout(biz, { productId: 'pro_month' }).expect(201)
    expect(body.checkout).toEqual({
      keyId: 'rzp_test_key',
      orderId: 'order_TEST1',
      amountPaise: 49_900,
      currency: 'INR',
      description: 'Pro for a month',
    })
    expect(orders[0]).toMatchObject({
      url: 'https://api.razorpay.com/v1/orders',
      auth: `Basic ${Buffer.from(`rzp_test_key:${KEY_SECRET}`).toString('base64')}`,
      body: { amount: 49_900, currency: 'INR', receipt: expect.stringMatching(/^[a-f\d]{24}$/) },
    })

    const forged = await verify(biz, 'order_TEST1', 'pay_ONE', 'f'.repeat(64)).expect(400)
    expect(forged.body.error.code).toBe('invalid_payment_signature')
    expect((await billing(biz)).body.billing.tier).toBe('free')

    const paid = await verify(biz, 'order_TEST1', 'pay_ONE').expect(200)
    const until = Date.parse(paid.body.billing.proUntil)
    expect(until - Date.now()).toBeGreaterThan(27 * DAY)
    expect(until - Date.now()).toBeLessThan(32 * DAY)
    expect(paid.body.billing).toMatchObject({
      tier: 'pro',
      limits: { branches: 10, liveLoot: null, analyticsDays: 90 },
      boostCredits: 2,
      payments: [{ productId: 'pro_month', label: 'Pro for a month', amountPaise: 49_900, status: 'paid' }],
    })

    // The webhook for the same order arrives too: nothing more is added.
    await webhook(orderPaid('order_TEST1', 49_900)).expect(200)
    expect((await billing(biz)).body.billing.proUntil).toBe(paid.body.billing.proUntil)

    // Buying again adds a year to what's left.
    await checkout(biz, { productId: 'pro_year' }).expect(201)
    const renewed = await verify(biz, 'order_TEST2', 'pay_TWO').expect(200)
    expect(Date.parse(renewed.body.billing.proUntil) - until).toBeGreaterThan(364 * DAY)
    expect(renewed.body.billing.boostCredits).toBe(2)
  })

  it("won't confirm another business's order", async () => {
    const biz = await signInBusiness(server)
    const other = await signInBusiness(server)
    await checkout(biz, { productId: 'pro_month' }).expect(201)
    await verify(other, 'order_TEST1', 'pay_ONE').expect(404)
  })
})

describe('boosts', () => {
  it('only fits live loot with at least three quarters of the boost left', async () => {
    const biz = await signInBusiness(server)
    const short = await createLoot(server, biz, { expiryAt: new Date(Date.now() + 4 * HOUR).toISOString() })
    const res = await checkout(biz, { productId: 'boost_6h', lootId: short.id }).expect(409)
    expect(res.body.error.code).toBe('boost_outlasts_loot')
    const enough = await createLoot(server, biz, { expiryAt: new Date(Date.now() + 5 * HOUR).toISOString() })
    await checkout(biz, { productId: 'boost_6h', lootId: enough.id }).expect(201)

    const draft = await createLoot(server, biz, { status: 'draft' })
    await checkout(biz, { productId: 'boost_6h', lootId: draft.id }).expect(409)
    await checkout(biz, { productId: 'boost_6h' }).expect(400)

    const other = await signInBusiness(server)
    const theirs = await createLoot(server, other)
    await checkout(biz, { productId: 'boost_6h', lootId: theirs.id }).expect(409)
  })

  it('applies a paid boost from the webhook, once, and labels the loot as boosted', async () => {
    const biz = await signInBusiness(server)
    const loot = await createLoot(server, biz, { expiryAt: new Date(Date.now() + 2 * DAY).toISOString() })
    const { body } = await checkout(biz, { productId: 'boost_24h', lootId: loot.id }).expect(201)
    expect(body.checkout.description).toBe('Boost "Two-for-one cold brew" for 24 hours')
    expect(orders[0].body.notes).toMatchObject({ productId: 'boost_24h', lootId: loot.id })

    await webhook(orderPaid('order_TEST1', 14_900), 'a'.repeat(64)).expect(400)
    await webhook(orderPaid('order_TEST1', 14_900)).expect(200)
    const boosted = (await request(server.app).get(`/v1/loot/${loot.id}`).expect(200)).body.loot
    expect(boosted.boost).toMatchObject({ active: true, multiplier: 1.3 })
    const endsAt = Date.parse(boosted.boost.endsAt)
    expect(endsAt - Date.now()).toBeGreaterThan(23.9 * HOUR)

    // A repeat of the event changes nothing.
    await webhook(orderPaid('order_TEST1', 14_900)).expect(200)
    expect((await Loot.findById(loot.id)).boost.endsAt.getTime()).toBe(endsAt)
  })

  it('ignores an order.paid whose amount is short', async () => {
    const biz = await signInBusiness(server)
    const loot = await createLoot(server, biz)
    await checkout(biz, { productId: 'boost_6h', lootId: loot.id }).expect(201)
    await webhook(orderPaid('order_TEST1', 100)).expect(200)
    expect((await Loot.findById(loot.id)).boost).toBeUndefined()
    await webhook(orderPaid('order_NOPE', 100)).expect(200)
  })
})

describe('boost credits', () => {
  const spend = (biz, lootId) =>
    request(server.app)
      .post('/v1/businesses/me/boost-credits')
      .set(...biz.auth)
      .send({ lootId })

  it('come with Pro: two a month, spent on live loot, never past its end', async () => {
    const free = await signInBusiness(server)
    const freeLoot = await createLoot(server, free)
    expect((await spend(free, freeLoot.id).expect(403)).body.error.code).toBe('pro_required')

    const biz = await signInBusiness(server)
    await checkout(biz, { productId: 'pro_month' }).expect(201)
    await verify(biz, 'order_TEST1', 'pay_ONE').expect(200)
    const loot = await createLoot(server, biz) // ends in 6 hours

    const first = await spend(biz, loot.id).expect(200)
    expect(first.body.billing.boostCredits).toBe(1)
    expect(Date.parse(first.body.loot.boost.endsAt)).toBe(Date.parse(loot.expiryAt))
    await spend(biz, loot.id).expect(200)
    expect((await spend(biz, loot.id).expect(409)).body.error.code).toBe('no_boost_credits')

    // A month later the balance is back to two, and the next refill is in the future.
    const lastMonth = new Date(Date.now() - DAY)
    await Business.updateOne({ _id: biz.business.businessId }, { 'boostCredits.resetsAt': lastMonth })
    const refilled = (await billing(biz).expect(200)).body.billing
    expect(refilled.boostCredits).toBe(2)
    expect(Date.parse(refilled.creditsResetAt)).toBeGreaterThan(Date.now())
  })
})
