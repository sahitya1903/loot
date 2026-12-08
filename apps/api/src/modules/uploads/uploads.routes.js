// Photo uploads (loot photos, logos, banners, profile pictures). The API never handles the bytes in production:
// POST /v1/uploads checks the request and returns a short-lived signed PUT URL to Cloudflare R2,
// the client sends the file there, then saves `publicUrl` on the loot or business like any https link.
//
// Each signed upload is recorded, so the media-cleanup job (cleanup.js) can delete photos that end up unused.
//
// Without R2 settings, development and tests use a stand-in with the same flow: the PUT goes to
// this API, which writes the file to disk and serves it from /v1/media. Production without R2
// answers 503, and the forms' paste-a-link field still works.

import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { UploadBody } from '@loot/shared'
import { Router } from 'express'
import { badRequest, forbidden, notFound, serviceUnavailable } from '../../lib/errors.js'
import { getAuth } from '../../middleware/auth.js'
import { rateLimit } from '../../middleware/rateLimit.js'
import { validateBody } from '../../middleware/validate.js'
import { Business } from '../businesses/business.model.js'
import { UPLOAD_GRACE_MS, Upload } from './cleanup.js'

const UPLOAD_URL_TTL_SECONDS = 5 * 60
const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
const DEFAULT_LOCAL_DIR = fileURLToPath(new URL('../../../.uploads/', import.meta.url))

/**
 * Where photos go: R2 when configured, a local folder outside production, otherwise nowhere.
 * @param {{ env: object, localDir?: string }} options
 * @returns {null | { kind: 'r2' | 'local', presign: Function, remove: (key: string) => Promise<void>, localDir?: string, secret?: string }}
 */
export function createMediaStore({ env, localDir = DEFAULT_LOCAL_DIR }) {
  if (env.R2_ENDPOINT) {
    const client = new S3Client({
      region: 'auto',
      endpoint: env.R2_ENDPOINT,
      credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY },
      // The SDK's default upload checksums aren't supported on R2 presigned URLs.
      requestChecksumCalculation: 'WHEN_REQUIRED',
    })
    const publicBase = env.R2_PUBLIC_URL.replace(/\/$/, '')
    return {
      kind: 'r2',
      async presign({ key, contentType, size }) {
        const command = new PutObjectCommand({
          Bucket: env.R2_BUCKET,
          Key: key,
          ContentType: contentType,
          ContentLength: size,
        })
        // Signing the type and length makes R2 refuse any other file.
        const uploadUrl = await getSignedUrl(client, command, {
          expiresIn: UPLOAD_URL_TTL_SECONDS,
          signableHeaders: new Set(['content-type', 'content-length']),
        })
        return { uploadUrl, publicUrl: `${publicBase}/${key}` }
      },
      async remove(key) {
        // Deleting a key that was never uploaded succeeds too.
        await client.send(new DeleteObjectCommand({ Bucket: env.R2_BUCKET, Key: key }))
      },
    }
  }
  if (env.NODE_ENV === 'production') return null

  const secret = env.JWT_ACCESS_SECRET
  return {
    kind: 'local',
    localDir,
    secret,
    presign({ key, contentType, size, origin }) {
      const expires = Math.floor(Date.now() / 1000) + UPLOAD_URL_TTL_SECONDS
      const signature = signLocal(secret, { key, contentType, size, expires })
      const query = new URLSearchParams({ type: contentType, size: String(size), expires: String(expires), signature })
      return {
        uploadUrl: `${origin}/v1/uploads/local/${key}?${query}`,
        publicUrl: `${origin}/v1/media/${key}`,
      }
    },
    async remove(key) {
      if (!KEY_PATTERN.test(key)) throw new Error(`Not an upload key: ${key}`)
      await rm(path.join(localDir, key), { force: true })
    },
  }
}

function signLocal(secret, { key, contentType, size, expires }) {
  return createHmac('sha256', secret).update(`${key}\n${contentType}\n${size}\n${expires}`).digest('base64url')
}

function sameSignature(a, b) {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

// Keys look like loot/<businessId>/<uuid>.jpg (avatar/<userId>/…): no dots or slashes a path could climb out with.
const KEY_PATTERN = /^(loot|logo|banner|avatar)\/[a-f\d]{24}\/[a-f\d-]{36}\.(jpg|png|webp)$/

/**
 * @param {{ guards: object, redis: import('ioredis').Redis, media: ReturnType<typeof createMediaStore> }} deps
 */
export function createUploadsRouter({ guards, redis, media }) {
  const router = Router()

  router.post(
    '/uploads',
    guards.auth,
    rateLimit(redis, { name: 'uploads', limit: 60, windowSeconds: 3600, key: (req) => getAuth(req).userId }),
    validateBody(UploadBody),
    async (req, res) => {
      if (!media)
        throw serviceUnavailable('uploads_unavailable', "Photo upload isn't set up yet. Paste a link instead.")
      const { purpose, contentType, size } = req.body
      const { userId } = getAuth(req)
      // Profile pictures are filed under the user; everything else belongs to their business.
      let ownerId = userId
      if (purpose !== 'avatar') {
        const business = await Business.findOne({ ownerUserId: userId }).select('_id').lean()
        if (!business)
          throw forbidden('account_type_required', 'Only a business can upload loot photos, logos and banners')
        ownerId = business._id
      }
      const key = `${purpose}/${ownerId}/${randomUUID()}.${EXTENSIONS[contentType]}`
      const origin = `${req.protocol}://${req.get('host')}`
      const { uploadUrl, publicUrl } = await media.presign({ key, contentType, size, origin })
      await Upload.create({ key, publicUrl, purpose, ownerId, checkAfter: new Date(Date.now() + UPLOAD_GRACE_MS) })
      res.status(201).json({
        upload: {
          uploadUrl,
          method: 'PUT',
          headers: { 'Content-Type': contentType },
          publicUrl,
          expiresAt: new Date(Date.now() + UPLOAD_URL_TTL_SECONDS * 1000).toISOString(),
        },
      })
    },
  )

  if (media?.kind !== 'local') return router

  // The local stand-in for R2: the signed PUT and the public GET.
  router.put('/uploads/local/*key', async (req, res) => {
    const key = req.params.key.join('/')
    const { type, size, expires, signature } = req.query
    const expected = signLocal(media.secret, { key, contentType: type, size: Number(size), expires: Number(expires) })
    if (
      !KEY_PATTERN.test(key) ||
      typeof signature !== 'string' ||
      !sameSignature(signature, expected) ||
      Number(expires) < Date.now() / 1000
    ) {
      throw badRequest('upload_url_invalid', 'This upload link is invalid or has expired')
    }
    if (req.get('content-type') !== type || Number(req.get('content-length')) !== Number(size)) {
      throw badRequest('upload_mismatch', 'The file is not the one this upload link was made for')
    }
    const file = path.join(media.localDir, key)
    await mkdir(path.dirname(file), { recursive: true })
    await pipeline(req, createWriteStream(file))
    res.status(200).end()
  })

  router.get('/media/*key', async (req, res) => {
    const key = req.params.key.join('/')
    if (!KEY_PATTERN.test(key)) throw notFound('media_not_found', 'No such file')
    const body = await readFile(path.join(media.localDir, key)).catch(() => null)
    if (!body) throw notFound('media_not_found', 'No such file')
    const contentType = Object.keys(EXTENSIONS).find((t) => key.endsWith(`.${EXTENSIONS[t]}`))
    // Helmet allows same-origin only by default; the website loads these from another port.
    res.set({
      'Content-Type': contentType,
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Cache-Control': 'public, max-age=31536000, immutable',
    })
    res.send(body)
  })

  return router
}
