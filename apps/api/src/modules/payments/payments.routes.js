// Boosts and Pro plans, paid on the website through Razorpay. The Android app sells nothing (Google
// Play's payments policy): it reads GET /me/billing and spends boost credits.
//
//   POST /me/checkout          open a Razorpay order for a product (a boost needs its live loot)
//   POST /me/checkout/verify   Checkout's signed result: applies the purchase at once
//   POST /payments/razorpay/webhook   order.paid: applies it if the browser never came back
//   POST /me/boost-credits     spend a Pro boost credit on a live loot

import {
  BOOST_CREDIT_HOURS,
  BoostCreditBody,
  CheckoutBody,
  MAX_BOOST_MULTIPLIER,
  PLAN_LIMITS,
  PRODUCT_IDS,
  VerifyCheckoutBody,
  boostFits,
  findProduct,
} from '@loot/shared'
import { Router } from 'express'
import { Schema, model } from 'mongoose'
import { badRequest, conflict, forbidden, notFound, serviceUnavailable } from '../../lib/errors.js'
import { parseObjectId } from '../../lib/ids.js'
import { getAuth } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { Business, planFor } from '../businesses/business.model.js'
import { Loot, liveLootFilter } from '../loot/loot.model.js'
import { toLoot } from '../loot/loot.serialize.js'
// One row per checkout. `created` until Razorpay confirms the payment (Checkout's signed result or the
// order.paid webhook, whichever comes first); the flip to `paid` is what applies the purchase, once.
const paymentSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: 'Business', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    productId: { type: String, enum: PRODUCT_IDS, required: true },
    lootId: { type: Schema.Types.ObjectId, ref: 'Loot' },
    amountPaise: { type: Number, required: true },
    currency: { type: String, required: true },
    status: { type: String, enum: ['created', 'paid'], default: 'created', required: true },
    razorpayOrderId: { type: String, unique: true, sparse: true },
    razorpayPaymentId: { type: String },
    paidAt: { type: Date },
  },
  { collection: 'payments', timestamps: true },
)
// Billing page: a business's payments, newest first.
paymentSchema.index({ businessId: 1, status: 1, _id: -1 })

const Payment = model('Payment', paymentSchema)

/** Payment document → the shared `Payment` shape. */
function toPayment(payment) {
  const product = findProduct(payment.productId)
  return {
    paymentId: payment._id.toString(),
    productId: payment.productId,
    label: product?.kind === 'boost' ? `Boost for ${product.label}` : (product?.label ?? payment.productId),
    amountPaise: payment.amountPaise,
    status: payment.status,
    lootId: payment.lootId?.toString() ?? null,
    createdAt: payment.createdAt.toISOString(),
    paidAt: payment.paidAt?.toISOString() ?? null,
  }
}

const HOUR_MS = 3600_000
const CURRENCY = 'INR'

function addMonths(date, months) {
  const next = new Date(date)
  next.setUTCMonth(next.getUTCMonth() + months)
  return next
}

const lootNotLive = () => conflict('loot_not_live', 'Only live loot can be boosted')

/**
 * Refills a Pro business's boost credits when a month has turned since the last refill.
 * @returns {Promise<object>} the business, refreshed when it changed
 */
async function refreshCredits(business, now) {
  const resetsAt = business.boostCredits?.resetsAt
  if (planFor(business, now).tier !== 'pro' || !resetsAt || resetsAt > now) return business
  let next = new Date(resetsAt)
  while (next <= now) next = addMonths(next, 1)
  // Conditional on resetsAt, so two requests at once refill once.
  const updated = await Business.findOneAndUpdate(
    { _id: business._id, 'boostCredits.resetsAt': resetsAt },
    { $set: { 'boostCredits.balance': PLAN_LIMITS.pro.boostCreditsPerMonth, 'boostCredits.resetsAt': next } },
    { returnDocument: 'after' },
  )
  return updated ?? (await Business.findById(business._id))
}

/**
 * Starts or extends a loot's boost. A running boost is extended from its end; it never outlasts
 * the loot.
 */
async function applyBoost(lootId, hours, now) {
  const loot = await Loot.findById(lootId)
  if (!loot) return null
  const running = loot.boost?.active && loot.boost.endsAt > now
  const from = running ? loot.boost.endsAt.getTime() : now.getTime()
  loot.boost = {
    active: true,
    multiplier: MAX_BOOST_MULTIPLIER,
    startedAt: running ? loot.boost.startedAt : now,
    endsAt: new Date(Math.min(from + hours * HOUR_MS, loot.expiryAt.getTime())),
  }
  await loot.save()
  return loot
}

/** Adds Pro time to what's left. A business becoming Pro gets this month's boost credits. */
async function extendPro(businessId, months, now) {
  const business = await Business.findById(businessId)
  if (!business) return
  const wasPro = planFor(business, now).tier === 'pro'
  const update = { proUntil: addMonths(wasPro ? business.proUntil : now, months) }
  if (!wasPro) {
    update.boostCredits = { balance: PLAN_LIMITS.pro.boostCreditsPerMonth, resetsAt: addMonths(now, 1) }
  }
  await Business.updateOne({ _id: businessId }, { $set: update })
}

/**
 * Marks a payment paid and applies what it bought. Checkout's result and the webhook both call
 * this; only the first one to flip the status applies the purchase.
 * @returns {Promise<boolean>} whether this call applied it
 */
export async function fulfilPayment(payment, razorpayPaymentId, { logger, now = new Date() }) {
  const paid = await Payment.findOneAndUpdate(
    { _id: payment._id, status: 'created' },
    { status: 'paid', razorpayPaymentId, paidAt: now },
    { returnDocument: 'after' },
  )
  if (!paid) return false
  const product = findProduct(paid.productId)
  if (product.kind === 'pro') {
    await extendPro(paid.businessId, product.months, now)
  } else {
    const loot = await applyBoost(paid.lootId, product.hours, now)
    // Ended or archived between checkout and payment: nothing to boost.
    if (!loot || loot.boost.endsAt <= now || loot.status === 'archived') {
      logger.warn(
        { paymentId: paid.id, lootId: paid.lootId?.toString() },
        'Paid boost for loot that is no longer live: refund it',
      )
    }
  }
  logger.info({ paymentId: paid.id, productId: paid.productId }, 'Payment applied')
  return true
}

/** The shared `Billing` shape, read fresh (a purchase may have just changed the business). */
async function billingFor(businessId, razorpay, now) {
  const fresh = await refreshCredits(await Business.findById(businessId), now)
  const { tier, limits } = planFor(fresh, now)
  const [liveLoot, payments] = await Promise.all([
    Loot.countDocuments({ businessId: fresh._id, ...liveLootFilter(now) }),
    Payment.find({ businessId: fresh._id, status: 'paid' }).sort({ _id: -1 }).limit(10).lean(),
  ])
  return {
    tier,
    proUntil: fresh.proUntil?.toISOString() ?? null,
    limits,
    boostCredits: tier === 'pro' ? (fresh.boostCredits?.balance ?? 0) : 0,
    creditsResetAt: tier === 'pro' ? (fresh.boostCredits?.resetsAt?.toISOString() ?? null) : null,
    liveLoot,
    branches: fresh.branches.length,
    checkout: { enabled: Boolean(razorpay), keyId: razorpay?.keyId ?? null },
    payments: payments.map(toPayment),
  }
}

/**
 * @param {object} deps
 * @param {{ business: Function[] }} deps.guards
 * @param {ReturnType<typeof import('./razorpay.js').createRazorpay> | null} deps.razorpay null: payments off
 * @param {import('pino').Logger} deps.logger
 */
export function createPaymentsRouter({ guards, razorpay, logger }) {
  const router = Router()

  router.get('/me/billing', guards.business, async (req, res) => {
    res.json({ billing: await billingFor(req.business._id, razorpay, new Date()) })
  })

  router.post('/me/checkout', guards.business, validateBody(CheckoutBody), async (req, res) => {
    if (!razorpay) throw serviceUnavailable('payments_disabled', 'Payments are not set up yet')
    const now = new Date()
    const product = findProduct(req.body.productId)
    let description = product.label
    let loot
    if (product.kind === 'boost') {
      const lootId = parseObjectId(req.body.lootId, lootNotLive)
      loot = await Loot.findOne({ _id: lootId, businessId: req.business._id, ...liveLootFilter(now) })
      if (!loot) throw lootNotLive()
      if (!boostFits(product, loot.expiryAt, now.getTime())) {
        throw conflict('boost_outlasts_loot', `This loot ends too soon for ${product.label}: pick a shorter boost`)
      }
      description = `Boost "${loot.title}" for ${product.label}`.slice(0, 250)
    }

    const payment = new Payment({
      businessId: req.business._id,
      userId: getAuth(req).userId,
      productId: product.productId,
      lootId: loot?._id,
      amountPaise: product.pricePaise,
      currency: CURRENCY,
    })
    const order = await razorpay.createOrder({
      amount: product.pricePaise,
      currency: CURRENCY,
      receipt: payment.id,
      notes: {
        paymentId: payment.id,
        businessId: req.business.id,
        productId: product.productId,
        ...(loot ? { lootId: loot.id } : {}),
      },
    })
    payment.razorpayOrderId = order.id
    await payment.save()
    res.status(201).json({
      checkout: {
        keyId: razorpay.keyId,
        orderId: order.id,
        amountPaise: product.pricePaise,
        currency: CURRENCY,
        description,
      },
    })
  })

  router.post('/me/checkout/verify', guards.business, validateBody(VerifyCheckoutBody), async (req, res) => {
    if (!razorpay) throw serviceUnavailable('payments_disabled', 'Payments are not set up yet')
    const { orderId, paymentId, signature } = req.body
    const payment = await Payment.findOne({ razorpayOrderId: orderId, businessId: req.business._id })
    if (!payment) throw notFound('payment_not_found', 'Payment not found')
    // Signed over our own copy of the order id, not the one the browser sent back.
    if (!razorpay.paymentSignatureValid({ orderId: payment.razorpayOrderId, paymentId, signature })) {
      throw badRequest('invalid_payment_signature', 'This payment could not be confirmed')
    }
    const now = new Date()
    await fulfilPayment(payment, paymentId, { logger, now })
    res.json({ billing: await billingFor(req.business._id, razorpay, now) })
  })

  router.post('/me/boost-credits', guards.business, validateBody(BoostCreditBody), async (req, res) => {
    const now = new Date()
    const business = await refreshCredits(req.business, now)
    if (planFor(business, now).tier !== 'pro') throw forbidden('pro_required', 'Boost credits come with Pro')
    const lootId = parseObjectId(req.body.lootId, lootNotLive)
    const loot = await Loot.findOne({ _id: lootId, businessId: business._id, ...liveLootFilter(now) })
    if (!loot) throw lootNotLive()
    const spent = await Business.findOneAndUpdate(
      { _id: business._id, 'boostCredits.balance': { $gte: 1 } },
      { $inc: { 'boostCredits.balance': -1 } },
      { returnDocument: 'after' },
    )
    if (!spent) throw conflict('no_boost_credits', 'No boost credits left this month')
    const boosted = await applyBoost(loot._id, BOOST_CREDIT_HOURS, now)
    res.json({ loot: toLoot(boosted, spent), billing: await billingFor(spent._id, razorpay, now) })
  })

  return router
}

/**
 * Razorpay's webhook. Mounted before the JSON body parser: the signature covers the raw bytes.
 * Answers 200 to every signed event (even ones it ignores) so Razorpay stops retrying; a repeat
 * of an event finds the payment already paid and changes nothing.
 */
export function createRazorpayWebhook({ razorpay, logger }) {
  return async (req, res) => {
    if (!razorpay) return res.status(404).end()
    const signature = req.get('x-razorpay-signature')
    if (!Buffer.isBuffer(req.body) || !signature || !razorpay.webhookSignatureValid(req.body, signature)) {
      throw badRequest('invalid_webhook_signature', 'Signature does not match')
    }
    const event = JSON.parse(req.body.toString('utf8'))
    if (event.event === 'order.paid') {
      const order = event.payload?.order?.entity
      const razorpayPayment = event.payload?.payment?.entity
      const payment = order?.id ? await Payment.findOne({ razorpayOrderId: order.id }) : null
      if (!payment) {
        logger.warn({ orderId: order?.id }, 'Razorpay order.paid for an unknown order')
      } else if (order.amount_paid < payment.amountPaise || order.currency !== payment.currency) {
        logger.error({ paymentId: payment.id, orderId: order.id }, 'Razorpay order.paid amount does not match')
      } else {
        await fulfilPayment(payment, razorpayPayment?.id, { logger })
      }
    }
    res.json({ received: true })
  }
}
