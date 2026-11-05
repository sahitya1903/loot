import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { loadEnv } from '../src/config/env.js'
import { OtpCode } from '../src/modules/auth/otp.model.js'
import { TEST_ENV_SOURCE, startTestServer } from './helpers.js'

const REVIEW_PHONE = '+910000000001'
const REVIEW_CODE = '424242'

let server

beforeAll(async () => {
  server = await startTestServer({ env: { REVIEW_PHONE_NUMBER: REVIEW_PHONE, REVIEW_OTP_CODE: REVIEW_CODE } })
})
beforeEach(() => server.reset())
afterAll(() => server.stop())

const send = (phoneNumber) => request(server.app).post('/v1/auth/otp/send').send({ phoneNumber })
const verify = (phoneNumber, code) => request(server.app).post('/v1/auth/otp/verify').send({ phoneNumber, code })

describe('store-review login', () => {
  it('signs the review number in with the configured code, sending nothing', async () => {
    await send(REVIEW_PHONE).expect(200)
    expect(server.otpSender.codes.has(REVIEW_PHONE)).toBe(false)

    const res = await verify(REVIEW_PHONE, REVIEW_CODE).expect(200)
    expect(res.body.user.phoneNumber).toBe(REVIEW_PHONE)
    expect(res.body.accessToken).toBeTruthy()
  })

  it('still needs a code to be requested first, and each code works once', async () => {
    await verify(REVIEW_PHONE, REVIEW_CODE).expect(400)
    await send(REVIEW_PHONE).expect(200)
    await verify(REVIEW_PHONE, REVIEW_CODE).expect(200)
    await verify(REVIEW_PHONE, REVIEW_CODE).expect(400)
  })

  it('keeps the attempt limit for the review number', async () => {
    await send(REVIEW_PHONE).expect(200)
    for (let i = 0; i < 5; i++) await verify(REVIEW_PHONE, '000000').expect(400)
    const res = await verify(REVIEW_PHONE, REVIEW_CODE).expect(429)
    expect(res.body.error.code).toBe('otp_attempts_exceeded')
    expect(await OtpCode.countDocuments()).toBe(0)
  })

  it('gives every other number a random code', async () => {
    const phone = '+919876543210'
    await send(phone).expect(200)
    expect(server.otpSender.codes.get(phone)).toMatch(/^\d{6}$/)
    await verify(phone, server.otpSender.codes.get(phone)).expect(200)
  })
})

describe('review login config', () => {
  const load = (extra) => () => loadEnv({ ...TEST_ENV_SOURCE, ...extra })

  it('is off by default', () => {
    const env = load({ REVIEW_PHONE_NUMBER: '', REVIEW_OTP_CODE: ' ' })()
    expect(env.REVIEW_PHONE_NUMBER).toBeUndefined()
    expect(env.REVIEW_OTP_CODE).toBeUndefined()
  })

  it('needs both variables, in the right format', () => {
    expect(load({ REVIEW_PHONE_NUMBER: REVIEW_PHONE })).toThrow(/together/)
    expect(load({ REVIEW_OTP_CODE: REVIEW_CODE })).toThrow(/together/)
    expect(load({ REVIEW_PHONE_NUMBER: '98765', REVIEW_OTP_CODE: REVIEW_CODE })).toThrow(/international/)
    expect(load({ REVIEW_PHONE_NUMBER: REVIEW_PHONE, REVIEW_OTP_CODE: '12ab' })).toThrow(/6 digits/)
  })
})
