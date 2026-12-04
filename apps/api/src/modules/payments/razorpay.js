// Razorpay: Orders API to open a payment, and the HMAC checks that prove a payment or webhook is
// Razorpay's. Checkout itself runs on the website (apps/web/src/lib/razorpay.js).
// https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps/

import { createHmac, timingSafeEqual } from 'node:crypto'

const API_URL = 'https://api.razorpay.com/v1'

function hmacHex(secret, data) {
  return createHmac('sha256', secret).update(data).digest('hex')
}

function sameHex(expected, given) {
  const a = Buffer.from(expected, 'hex')
  const b = Buffer.from(String(given), 'hex')
  return a.length === b.length && timingSafeEqual(a, b)
}

/** The client from RAZORPAY_* settings, or null when they're unset (payments off). */
export function razorpayFromEnv(env) {
  if (!env.RAZORPAY_KEY_ID) return null
  return createRazorpay({
    keyId: env.RAZORPAY_KEY_ID,
    keySecret: env.RAZORPAY_KEY_SECRET,
    webhookSecret: env.RAZORPAY_WEBHOOK_SECRET,
  })
}

/**
 * @param {object} config RAZORPAY_* settings
 * @param {string} config.keyId public key id, sent to Checkout
 * @param {string} config.keySecret signs API calls and payment signatures; never leaves the API
 * @param {string} config.webhookSecret the secret set on the webhook in the Razorpay Dashboard
 * @param {typeof fetch} [config.fetch]
 */
export function createRazorpay({ keyId, keySecret, webhookSecret, fetch: fetchImpl = fetch }) {
  return {
    keyId,

    /**
     * @param {{ amount: number, currency: string, receipt: string, notes?: Record<string, string> }} order
     *   amount in paise; receipt: our id, at most 40 characters, unique per order
     * @returns {Promise<{ id: string, amount: number, currency: string, status: string }>}
     */
    async createOrder(order) {
      const res = await fetchImpl(`${API_URL}/orders`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(order),
        signal: AbortSignal.timeout(10_000),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(`Razorpay order failed (${res.status}): ${json.error?.description ?? 'no details'}`)
      return json
    },

    /** Checkout's signature: HMAC-SHA256 of "<our order id>|<payment id>" with the key secret. */
    paymentSignatureValid({ orderId, paymentId, signature }) {
      return sameHex(hmacHex(keySecret, `${orderId}|${paymentId}`), signature)
    },

    /** A webhook's X-Razorpay-Signature: HMAC-SHA256 of the raw body with the webhook secret. */
    webhookSignatureValid(rawBody, signature) {
      return sameHex(hmacHex(webhookSecret, rawBody), signature)
    },
  }
}
