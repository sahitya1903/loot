import express from 'express'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { loadEnv } from '../src/config/env.js'
import { createLogger } from '../src/lib/logger.js'
import { createErrorHandler } from '../src/middleware/errorHandler.js'
import { createMediaStore, createUploadsRouter } from '../src/modules/uploads/uploads.routes.js'
import { TEST_ENV_SOURCE, signIn, signInBusiness, startTestServer, testEnv } from './helpers.js'

let server

beforeAll(async () => {
  server = await startTestServer()
})
beforeEach(() => server.reset())
afterAll(() => server.stop())

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
/** The path and query of an absolute URL, for supertest. */
const pathOf = (url) => {
  const { pathname, search } = new URL(url)
  return pathname + search
}

function askForUpload(auth, body = {}) {
  return request(server.app)
    .post('/v1/uploads')
    .set(...auth)
    .send({ purpose: 'loot', contentType: 'image/png', size: PNG.length, ...body })
}

describe('photo uploads', () => {
  it('lets a business upload a photo and serves it back', async () => {
    const biz = await signInBusiness(server)
    const res = await askForUpload(biz.auth).expect(201)
    const { upload } = res.body
    expect(upload).toMatchObject({ method: 'PUT', headers: { 'Content-Type': 'image/png' } })
    expect(upload.publicUrl).toMatch(/\/v1\/media\/loot\/[a-f\d]{24}\/[a-f\d-]{36}\.png$/)

    await request(server.app).put(pathOf(upload.uploadUrl)).set('Content-Type', 'image/png').send(PNG).expect(200)

    const served = await request(server.app).get(pathOf(upload.publicUrl)).expect(200)
    expect(served.headers['content-type']).toBe('image/png')
    expect(served.headers['cross-origin-resource-policy']).toBe('cross-origin')
    expect(Buffer.from(served.body)).toEqual(PNG)
  })

  it('refuses a different file, a tampered link and anything but a business', async () => {
    const biz = await signInBusiness(server)
    const { upload } = (await askForUpload(biz.auth).expect(201)).body

    await request(server.app)
      .put(pathOf(upload.uploadUrl))
      .set('Content-Type', 'image/png')
      .send(Buffer.concat([PNG, PNG]))
      .expect(400)
    await request(server.app)
      .put(pathOf(upload.uploadUrl).replace('signature=', 'signature=x'))
      .set('Content-Type', 'image/png')
      .send(PNG)
      .expect(400)

    const hunter = await signIn(server)
    await askForUpload(hunter.auth).expect(403)
  })

  it('lets any account set and remove a profile picture', async () => {
    const hunter = await signIn(server)
    const { upload } = (await askForUpload(hunter.auth, { purpose: 'avatar' }).expect(201)).body
    expect(upload.publicUrl).toContain(`/v1/media/avatar/${hunter.user.userId}/`)
    await request(server.app).put(pathOf(upload.uploadUrl)).set('Content-Type', 'image/png').send(PNG).expect(200)

    const set = await request(server.app)
      .patch('/v1/me')
      .set(...hunter.auth)
      .send({ profilePicture: upload.publicUrl })
      .expect(200)
    expect(set.body.user.profilePicture).toBe(upload.publicUrl)
    const removed = await request(server.app)
      .patch('/v1/me')
      .set(...hunter.auth)
      .send({ profilePicture: null })
      .expect(200)
    expect(removed.body.user.profilePicture).toBe('')
  })

  it('checks the type and size before handing out a link', async () => {
    const biz = await signInBusiness(server)
    const gif = await askForUpload(biz.auth, { contentType: 'image/gif' }).expect(400)
    expect(gif.body.error.code).toBe('validation_failed')
    await askForUpload(biz.auth, { size: 6 * 1024 * 1024 }).expect(400)
  })
})

describe('photo storage', () => {
  const r2 = {
    R2_ENDPOINT: 'https://account.r2.cloudflarestorage.com',
    R2_BUCKET: 'loot-media',
    R2_ACCESS_KEY_ID: 'key-id',
    R2_SECRET_ACCESS_KEY: 'secret',
    R2_PUBLIC_URL: 'https://media.example.com',
  }

  it('signs R2 uploads for exactly the declared type and size', async () => {
    const media = createMediaStore({ env: loadEnv({ ...TEST_ENV_SOURCE, ...r2 }) })
    const { uploadUrl, publicUrl } = await media.presign({
      key: 'loot/64b000000000000000000001/1b4e28ba-2fa1-41d2-883f-0016d3cca427.png',
      contentType: 'image/png',
      size: 1234,
    })
    const url = new URL(uploadUrl)
    expect(url.host).toBe('loot-media.account.r2.cloudflarestorage.com')
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host')
    expect(uploadUrl).not.toMatch(/checksum/i)
    expect(publicUrl).toBe(
      'https://media.example.com/loot/64b000000000000000000001/1b4e28ba-2fa1-41d2-883f-0016d3cca427.png',
    )
  })

  it('needs all the R2 settings or none, and is off in production without them', () => {
    expect(() => loadEnv({ ...TEST_ENV_SOURCE, R2_BUCKET: 'loot-media' })).toThrow(/R2_ENDPOINT/)
    const production = {
      ...TEST_ENV_SOURCE,
      NODE_ENV: 'production',
      WHATSAPP_PHONE_NUMBER_ID: '1',
      WHATSAPP_ACCESS_TOKEN: 't',
    }
    expect(createMediaStore({ env: loadEnv(production) })).toBeNull()
  })

  it('answers 503 when photo upload is off', async () => {
    const app = express()
    const business = (req, _res, next) => {
      req.auth = { userId: 'u1' }
      req.business = { _id: '64b000000000000000000001' }
      next()
    }
    app.use(express.json())
    app.use(createUploadsRouter({ guards: { auth: [business] }, redis: server.redis, media: null }))
    app.use(createErrorHandler(createLogger(testEnv)))
    const res = await request(app)
      .post('/uploads')
      .send({ purpose: 'logo', contentType: 'image/jpeg', size: 1000 })
      .expect(503)
    expect(res.body.error.code).toBe('uploads_unavailable')
  })
})
