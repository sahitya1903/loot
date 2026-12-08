// Loot video on Cloudflare Stream.
//   POST   /loot/:lootId/video            the business gets a one-time upload URL; the app uploads straight to Stream
//   DELETE /loot/:lootId/video
//   POST   /media/stream/webhook          Stream says a video is encoded (or failed); raw body, signed
// One clip per loot (a new upload replaces it), at most VIDEO_MAX_SECONDS. Off without the CLOUDFLARE_* settings.
// https://developers.cloudflare.com/stream/uploading-videos/direct-creator-uploads/

import { createHmac, timingSafeEqual } from 'node:crypto'
import { VIDEO_MAX_SECONDS, isLootEditable } from '@loot/shared'
import { Router } from 'express'
import { badRequest, conflict, notFound, serviceUnavailable } from '../../lib/errors.js'
import { parseObjectId } from '../../lib/ids.js'
import { rateLimit } from '../../middleware/rateLimit.js'
import { Loot } from '../loot/loot.model.js'
import { toLoot } from '../loot/loot.serialize.js'

const API_URL = 'https://api.cloudflare.com/client/v4/accounts'
/** Stream signs webhooks with the send time; older ones are refused, so a captured one can't be replayed. */
const WEBHOOK_MAX_AGE_SECONDS = 5 * 60
/** How long an upload URL works. */
const UPLOAD_WINDOW_MS = 60 * 60_000

/** The client from CLOUDFLARE_* settings, or null when they're unset (video off). */
export function streamFromEnv(env) {
  if (!env.CLOUDFLARE_ACCOUNT_ID) return null
  return createStream({
    accountId: env.CLOUDFLARE_ACCOUNT_ID,
    apiToken: env.CLOUDFLARE_STREAM_API_TOKEN,
    webhookSecret: env.CLOUDFLARE_STREAM_WEBHOOK_SECRET,
  })
}

/**
 * @param {object} config
 * @param {string} config.accountId
 * @param {string} config.apiToken a token with Stream: Edit
 * @param {string} config.webhookSecret returned when the webhook URL is set (DEPLOY.md)
 * @param {typeof fetch} [config.fetch]
 */
export function createStream({ accountId, apiToken, webhookSecret, fetch: fetchImpl = fetch }) {
  async function call(method, path, body) {
    const res = await fetchImpl(`${API_URL}/${accountId}/stream${path}`, {
      method,
      headers: { Authorization: `Bearer ${apiToken}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok || json.success === false) {
      const err = new Error(
        `Cloudflare Stream ${method} ${path} failed (${res.status}): ${json.errors?.[0]?.message ?? ''}`,
      )
      err.status = res.status
      throw err
    }
    return json.result
  }

  return {
    /** @returns {Promise<{ uid: string, uploadURL: string }>} */
    createDirectUpload({ lootId, businessId }) {
      return call('POST', '/direct_upload', {
        maxDurationSeconds: VIDEO_MAX_SECONDS,
        expiry: new Date(Date.now() + UPLOAD_WINDOW_MS).toISOString(),
        creator: businessId,
        meta: { lootId },
      })
    },

    deleteVideo(uid) {
      return call('DELETE', `/${encodeURIComponent(uid)}`)
    },

    /** `Webhook-Signature: time=<unix seconds>,sig1=<hex HMAC-SHA256 of "<time>.<raw body>">` */
    webhookSignatureValid(rawBody, header, now = Date.now()) {
      const parts = Object.fromEntries(
        String(header)
          .split(',')
          .map((part) => part.split('=')),
      )
      const time = Number(parts.time)
      if (!Number.isFinite(time) || Math.abs(now / 1000 - time) > WEBHOOK_MAX_AGE_SECONDS) return false
      const expected = createHmac('sha256', webhookSecret).update(`${parts.time}.`).update(rawBody).digest()
      const given = Buffer.from(String(parts.sig1 ?? ''), 'hex')
      return given.length === expected.length && timingSafeEqual(given, expected)
    },
  }
}

/**
 * @param {object} deps
 * @param {{ business: Function[] }} deps.guards
 * @param {import('ioredis').Redis} deps.redis
 * @param {ReturnType<typeof streamFromEnv>} deps.stream null turns video off
 * @param {import('pino').Logger} deps.logger
 */
export function createVideoRouter({ guards, redis, stream, logger }) {
  const router = Router()
  const lootNotFound = () => notFound('loot_not_found', 'Loot not found')

  async function ownLoot(req) {
    const loot = await Loot.findOne({
      _id: parseObjectId(req.params.lootId, lootNotFound),
      businessId: req.business._id,
    })
    if (!loot) throw lootNotFound()
    return loot
  }

  /** Deletes a replaced or removed clip from Stream; a failure only leaves storage to clean up. */
  function forget(uid) {
    if (!uid) return
    stream.deleteVideo(uid).catch((err) => logger.warn({ err, uid }, 'Could not delete a video from Stream'))
  }

  router.post(
    '/:lootId/video',
    guards.business,
    rateLimit(redis, { name: 'video-upload', limit: 30, windowSeconds: 60 * 60, key: (req) => req.auth?.userId }),
    async (req, res) => {
      if (!stream) throw serviceUnavailable('video_unavailable', 'Video upload is not set up on this server')
      const loot = await ownLoot(req)
      if (!isLootEditable(loot)) throw conflict('loot_not_editable', 'Expired or archived loot cannot be edited')
      const upload = await stream.createDirectUpload({
        lootId: loot.id,
        businessId: req.business.id,
      })
      const previous = loot.video?.uid
      await Loot.updateOne({ _id: loot._id }, { video: { uid: upload.uid, status: 'processing' } })
      forget(previous)
      res.status(201).json({ upload: { uploadUrl: upload.uploadURL, uid: upload.uid, maxSeconds: VIDEO_MAX_SECONDS } })
    },
  )

  router.delete('/:lootId/video', guards.business, async (req, res) => {
    const loot = await ownLoot(req)
    const uid = loot.video?.uid
    const updated = await Loot.findOneAndUpdate(
      { _id: loot._id },
      { $unset: { video: 1 } },
      { returnDocument: 'after' },
    )
    if (uid && stream) forget(uid)
    res.json({ loot: toLoot(updated, req.business) })
  })

  return router
}

/** Raw-body handler for Stream's webhook (mounted before the JSON parser, like Razorpay's). */
export function createStreamWebhook({ stream, logger }) {
  return async (req, res) => {
    if (!stream) return res.status(404).end()
    const signature = req.get('webhook-signature')
    if (!Buffer.isBuffer(req.body) || !signature || !stream.webhookSignatureValid(req.body, signature)) {
      throw badRequest('invalid_webhook_signature', 'Signature does not match')
    }
    const video = JSON.parse(req.body.toString('utf8'))
    const ready = video.readyToStream === true && video.status?.state === 'ready' && video.playback?.hls
    const failed = video.status?.state === 'error'
    if (!ready && !failed) return res.json({ received: true })

    const result = await Loot.updateOne(
      { 'video.uid': video.uid },
      ready
        ? {
            $set: {
              'video.status': 'ready',
              'video.hlsUrl': video.playback.hls,
              'video.thumbnailUrl': video.thumbnail,
              'video.durationSeconds': video.duration,
            },
          }
        : { $set: { 'video.status': 'failed' } },
    )
    if (result.matchedCount === 0) logger.info({ uid: video.uid }, 'Stream webhook for a video no loot uses')
    if (failed) logger.warn({ uid: video.uid, reason: video.status?.errReasonCode }, 'A loot video failed to encode')
    res.json({ received: true })
  }
}
