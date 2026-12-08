import { describe, expect, it } from 'vitest'
import {
  CreateLootBody,
  EXPIRY_PRESETS,
  FollowingFeedQuery,
  NearbyAlertsBody,
  NearbyFeedQuery,
  PushTokenBody,
  RemovePushTokenBody,
  RedeemBody,
  UpdateLootBody,
  businessFormFrom,
  checkBranchForm,
  checkBusinessForm,
  checkLootForm,
  codeFromQrPayload,
  emptyBranchForm,
  emptyLootForm,
  expiryFromPreset,
  isWebPushEndpoint,
  lootFormFrom,
  toE164,
  tonight,
} from './schemas.js'
import {
  BUSINESS_CATEGORIES,
  LOOT_CATEGORIES,
  LOOT_STATUSES,
  categoryLabel,
  formatPrice,
  statusLabel,
  stockLabel,
} from './models.js'
import {
  MAX_AFFINITY_LIFT,
  TASTE_FLOOR,
  TRENDING_HALF_LIFE_HOURS,
  affinityOf,
  decayTrendingScore,
  scoreLoot,
} from './ranking.js'

const HOUR = 3600_000
const branchId = '64b7f0c2a1b2c3d4e5f60718'

const validLoot = () => ({
  title: 'Two-for-one cold brew',
  category: 'food_drink',
  branchId,
  offerText: 'Buy 1 Get 1',
  expiryAt: new Date(Date.now() + 3 * HOUR).toISOString(),
})

describe('CreateLootBody', () => {
  it('applies defaults', () => {
    const loot = CreateLootBody.parse(validLoot())
    expect(loot).toMatchObject({ status: 'active', lootType: 'deal', redemptionType: 'in_store', media: [] })
    expect(loot.expiryAt).toBeInstanceOf(Date)
  })

  it('requires an offer description or price', () => {
    const rest = { ...validLoot(), offerText: undefined }
    expect(CreateLootBody.safeParse(rest).success).toBe(false)
    expect(CreateLootBody.safeParse({ ...rest, offerPrice: 99 }).success).toBe(true)
  })

  it('rejects an offer price above the original price', () => {
    const result = CreateLootBody.safeParse({ ...validLoot(), originalPrice: 100, offerPrice: 150 })
    expect(result.error?.issues[0].path).toEqual(['offerPrice'])
  })

  it('rejects past and far-future expiry', () => {
    expect(CreateLootBody.safeParse({ ...validLoot(), expiryAt: new Date(Date.now() - HOUR) }).success).toBe(false)
    expect(CreateLootBody.safeParse({ ...validLoot(), expiryAt: new Date(Date.now() + 40 * 24 * HOUR) }).success).toBe(
      false,
    )
  })

  it('rejects unknown categories and bad branch ids', () => {
    expect(CreateLootBody.safeParse({ ...validLoot(), category: 'concert' }).success).toBe(false)
    expect(CreateLootBody.safeParse({ ...validLoot(), branchId: 'nope' }).success).toBe(false)
  })
})

describe('UpdateLootBody', () => {
  it('allows partial updates and clearing optional fields', () => {
    expect(UpdateLootBody.parse({ totalQuantity: null, offerText: null })).toEqual({
      totalQuantity: null,
      offerText: null,
    })
  })

  it('rejects status changes and unknown fields', () => {
    expect(UpdateLootBody.safeParse({ status: 'active' }).success).toBe(false)
    expect(UpdateLootBody.safeParse({ claimCount: 0 }).success).toBe(false)
  })
})

describe('NearbyFeedQuery', () => {
  it('coerces query strings', () => {
    expect(NearbyFeedQuery.parse({ latitude: '12.97', longitude: '77.59' })).toMatchObject({
      latitude: 12.97,
      longitude: 77.59,
      radiusKm: 10,
      limit: 10,
    })
  })
})

describe('FollowingFeedQuery', () => {
  it('works without a location', () => {
    expect(FollowingFeedQuery.parse({})).toEqual({ limit: 10 })
  })

  it('takes latitude and longitude only together', () => {
    expect(FollowingFeedQuery.parse({ latitude: '12.97', longitude: '77.59' })).toMatchObject({
      latitude: 12.97,
      longitude: 77.59,
    })
    expect(FollowingFeedQuery.safeParse({ latitude: '12.97' }).success).toBe(false)
  })
})

describe('RedeemBody', () => {
  it('normalizes the code', () => {
    expect(RedeemBody.parse({ code: ' loot-7q3 xab ' }).code).toBe('LOOT-7Q3XAB')
    expect(RedeemBody.parse({ code: '7Q3XAB' }).code).toBe('LOOT-7Q3XAB')
    expect(RedeemBody.safeParse({ code: 'LOOT-12' }).success).toBe(false)
  })
})

describe('codeFromQrPayload', () => {
  it('reads the code from a claim QR and rejects anything else', () => {
    expect(codeFromQrPayload('loot:redeem:LOOT-7Q3XAB')).toBe('LOOT-7Q3XAB')
    expect(codeFromQrPayload(' loot:redeem:loot-7q3xab ')).toBe('LOOT-7Q3XAB')
    expect(codeFromQrPayload('LOOT-7Q3XAB')).toBeNull()
    expect(codeFromQrPayload('https://example.com')).toBeNull()
    expect(codeFromQrPayload('loot:redeem:nope')).toBeNull()
  })
})

describe('PushTokenBody', () => {
  it('accepts Expo push tokens from both token formats', () => {
    expect(PushTokenBody.parse({ token: ' ExponentPushToken[abc-123] ', platform: 'android' })).toEqual({
      token: 'ExponentPushToken[abc-123]',
      platform: 'android',
    })
    expect(PushTokenBody.safeParse({ token: 'ExpoPushToken[abc]', platform: 'ios' }).success).toBe(true)
  })

  it('rejects raw FCM tokens and unknown platforms', () => {
    expect(PushTokenBody.safeParse({ token: 'fcm-device-token', platform: 'android' }).success).toBe(false)
    expect(PushTokenBody.safeParse({ token: 'ExponentPushToken[abc]', platform: 'web' }).success).toBe(false)
    expect(PushTokenBody.safeParse({ token: 'ExponentPushToken[abc]', platform: 'desktop' }).success).toBe(false)
  })

  const keys = {
    p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
    auth: 'tBHItJI5svbpez7KI4CCXg',
  }
  const endpoint = 'https://fcm.googleapis.com/fcm/send/dpH5lCsTSSM:APA91bHq'

  it('accepts a browser subscription with its keys', () => {
    expect(PushTokenBody.parse({ platform: 'web', token: endpoint, keys })).toEqual({
      platform: 'web',
      token: endpoint,
      keys,
    })
    expect(PushTokenBody.safeParse({ platform: 'web', token: endpoint }).success).toBe(false)
    expect(RemovePushTokenBody.safeParse({ token: endpoint }).success).toBe(true)
  })

  it('accepts only https endpoints on the browsers push services', () => {
    expect(isWebPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/gAAAA')).toBe(true)
    expect(isWebPushEndpoint('https://wns2-pn1p.notify.windows.com/w/?token=BQYAAA')).toBe(true)
    expect(isWebPushEndpoint('https://web.push.apple.com/QGuQyavXutnMH')).toBe(true)
    expect(isWebPushEndpoint('http://fcm.googleapis.com/fcm/send/x')).toBe(false)
    expect(isWebPushEndpoint('https://fcm.googleapis.com.evil.example/fcm/send/x')).toBe(false)
    expect(isWebPushEndpoint('https://notify.windows.com.evil.example/x')).toBe(false)
    expect(isWebPushEndpoint('https://fcm.googleapis.com:8443/fcm/send/x')).toBe(false)
    expect(isWebPushEndpoint('https://10.0.0.1/push')).toBe(false)
    expect(isWebPushEndpoint('not a url')).toBe(false)
    expect(PushTokenBody.safeParse({ platform: 'web', token: 'http://localhost:4000/v1/me', keys }).success).toBe(false)
  })
})

describe('NearbyAlertsBody', () => {
  it('takes a point and one of the radius choices', () => {
    expect(NearbyAlertsBody.parse({ latitude: 12.97, longitude: 77.64, radiusKm: 2 })).toEqual({
      latitude: 12.97,
      longitude: 77.64,
      radiusKm: 2,
    })
    expect(NearbyAlertsBody.safeParse({ latitude: 12.97, longitude: 77.64, radiusKm: 3 }).success).toBe(false)
    expect(NearbyAlertsBody.safeParse({ latitude: 95, longitude: 77.64, radiusKm: 1 }).success).toBe(false)
  })
})

describe('scoreLoot', () => {
  const now = Date.now()
  const base = { radiusKm: 10, createdAt: now - HOUR, expiryAt: now + 48 * HOUR }

  it('prefers closer loot, all else equal', () => {
    expect(scoreLoot({ ...base, distanceKm: 0.5 }, now)).toBeGreaterThan(scoreLoot({ ...base, distanceKm: 8 }, now))
  })

  it('boosts loot that is ending soon', () => {
    const soon = { ...base, distanceKm: 2, expiryAt: now + HOUR }
    expect(scoreLoot(soon, now)).toBeGreaterThan(scoreLoot({ ...base, distanceKm: 2 }, now))
  })

  it('caps the paid boost so it never dominates', () => {
    const plain = scoreLoot({ ...base, distanceKm: 2 }, now)
    const boosted = scoreLoot(
      { ...base, distanceKm: 2, boost: { active: true, multiplier: 5, endsAt: now + HOUR } },
      now,
    )
    expect(boosted / plain).toBeCloseTo(1.3)
  })

  it('lifts loot the viewer likes, by at most MAX_AFFINITY_LIFT', () => {
    const plain = scoreLoot({ ...base, distanceKm: 2 }, now)
    const liked = scoreLoot(
      { ...base, distanceKm: 2, affinity: affinityOf({ followed: true, categoryShare: 1, similarity: 1 }) },
      now,
    )
    expect(liked / plain).toBeCloseTo(1 + MAX_AFFINITY_LIFT)
    expect(scoreLoot({ ...base, distanceKm: 2, affinity: 7 }, now)).toBeCloseTo(liked)
    expect(affinityOf({ followed: false, categoryShare: 0.5 })).toBeCloseTo(0.15)
    expect(affinityOf({ followed: true, categoryShare: 0 })).toBeCloseTo(0.5)
    expect(affinityOf({ followed: false, categoryShare: 0, similarity: 0.75 })).toBeCloseTo(0.1)
    // Similarity at or below the floor, or none, adds nothing.
    expect(affinityOf({ followed: false, categoryShare: 0, similarity: TASTE_FLOOR })).toBe(0)
    expect(affinityOf({ followed: false, categoryShare: 0, similarity: -1 })).toBe(0)
    expect(affinityOf({ followed: false, categoryShare: 0, similarity: null })).toBe(0)
    // A followed loot doesn't jump a much closer one.
    expect(scoreLoot({ ...base, distanceKm: 9, affinity: 1 }, now)).toBeLessThan(
      scoreLoot({ ...base, distanceKm: 1 }, now),
    )
  })

  it('stays between 0 and 1.3', () => {
    const huge = { ...base, distanceKm: 0, saveCount: 1e6, claimCount: 1e6, trendingScore: 1e6 }
    expect(scoreLoot(huge, now)).toBeLessThanOrEqual(1)
  })
})

describe('decayTrendingScore', () => {
  it('halves every half-life and drops dust to 0', () => {
    expect(decayTrendingScore(8, TRENDING_HALF_LIFE_HOURS * HOUR)).toBeCloseTo(4)
    expect(decayTrendingScore(8, 0)).toBe(8)
    expect(decayTrendingScore(0.015, TRENDING_HALF_LIFE_HOURS * HOUR)).toBe(0)
    expect(decayTrendingScore(-3, HOUR)).toBe(0)
  })
})

describe('form helpers', () => {
  it('normalises phone input to E.164, defaulting to India', () => {
    expect(toE164('98765 43210')).toBe('+919876543210')
    expect(toE164('+91 98765-43210')).toBe('+919876543210')
    expect(toE164('919876543210')).toBe('+919876543210')
    expect(toE164('+44 20 7946 0958')).toBe('+442079460958')
  })

  it('ends tonight at 11:59 pm, or tomorrow when that is under an hour away', () => {
    const evening = new Date(2026, 11, 8, 18, 0)
    expect(tonight(evening)).toEqual(new Date(2026, 11, 8, 23, 59))
    const late = new Date(2026, 11, 8, 23, 30)
    expect(tonight(late)).toEqual(new Date(2026, 11, 9, 23, 59))
  })

  it('turns every expiry preset into an expiry the API accepts', () => {
    const now = new Date(2026, 11, 8, 12, 0)
    expect(expiryFromPreset('1 hour', now)).toEqual(new Date(now.getTime() + HOUR))
    for (const { label } of EXPIRY_PRESETS) {
      const result = CreateLootBody.safeParse({
        title: 'Two-for-one cold brew',
        category: 'food_drink',
        branchId,
        offerText: 'Buy 1 Get 1',
        expiryAt: expiryFromPreset(label).toISOString(),
      })
      expect(result.success, label).toBe(true)
    }
    expect(() => expiryFromPreset('forever')).toThrow()
  })
})

describe('checkLootForm', () => {
  // The API's expiry rules use the real clock, so these do too.
  const now = new Date()
  const filled = () => ({
    ...emptyLootForm(branchId),
    title: 'Two-for-one cold brew',
    category: 'food_drink',
    offerText: 'Buy 1 Get 1',
    totalQuantity: '20',
    expiry: '1 hour',
  })
  const existing = {
    branchId,
    title: 'Two-for-one cold brew',
    description: '',
    category: 'food_drink',
    offerText: 'Buy 1 Get 1',
    originalPrice: 300,
    offerPrice: null,
    totalQuantity: 20,
    terms: null,
    expiryAt: new Date(Date.now() + 60_000).toISOString(),
    media: [
      { url: 'https://img.example/a.jpg', mediaType: 'image', thumbnailUrl: null },
      { url: 'https://img.example/b.mp4', mediaType: 'video', thumbnailUrl: 'https://img.example/b.jpg' },
    ],
  }

  it('builds a create body from a new form', () => {
    const { body, errors } = checkLootForm(filled(), { now })
    expect(errors).toEqual({})
    expect(body).toMatchObject({ totalQuantity: 20, media: [], branchId })
    expect(body.expiryAt).toBe(new Date(now.getTime() + HOUR).toISOString())
  })

  it('reports errors by field', () => {
    const { errors } = checkLootForm({ ...filled(), category: null, offerText: '', offerPrice: 'abc' })
    expect(Object.keys(errors).sort()).toEqual(['category', 'offerPrice'])
  })

  it('sends only the changes when editing, with null to clear', () => {
    const form = {
      ...lootFormFrom(existing),
      title: ' Two-for-one cold brew ',
      originalPrice: '',
      terms: 'Dine-in only',
    }
    const { body, errors } = checkLootForm(form, { loot: existing, now })
    expect(errors).toEqual({})
    expect(body).toEqual({ originalPrice: null, terms: 'Dine-in only' })
    expect(UpdateLootBody.safeParse(body).success).toBe(true)
  })

  it('keeps an about-to-end expiry unless a new one is picked', () => {
    expect(checkLootForm(lootFormFrom(existing), { loot: existing }).errors).toEqual({})
    const { body } = checkLootForm({ ...lootFormFrom(existing), expiry: '1 day' }, { loot: existing, now })
    expect(body.expiryAt).toBe(new Date(now.getTime() + 24 * HOUR).toISOString())
  })

  it('replaces only the first photo and keeps the rest', () => {
    const form = { ...lootFormFrom(existing), imageUrl: 'https://img.example/c.jpg' }
    const { body } = checkLootForm(form, { loot: existing })
    expect(body.media).toEqual([
      { url: 'https://img.example/c.jpg', mediaType: 'image' },
      { url: 'https://img.example/b.mp4', mediaType: 'video', thumbnailUrl: 'https://img.example/b.jpg' },
    ])
    expect(UpdateLootBody.safeParse(body).success).toBe(true)
  })
})

describe('business forms', () => {
  const business = {
    businessName: 'Third Wave Cafe',
    category: 'cafe',
    about: '',
    logo: 'https://img.example/logo.png',
    banner: null,
  }

  it('sends only the business changes, with null for a removed logo', () => {
    const form = { ...businessFormFrom(business), about: 'Specialty coffee', logo: ' ' }
    expect(checkBusinessForm(form, business)).toEqual({
      body: { about: 'Specialty coffee', logo: null },
      errors: {},
    })
  })

  it('rejects a logo that is not a web link', () => {
    const form = { ...businessFormFrom(business), banner: 'not a link' }
    expect(Object.keys(checkBusinessForm(form, business).errors)).toEqual(['banner'])
  })

  it('needs a pinned branch, and keeps hours and phone optional', () => {
    const form = { ...emptyBranchForm(), name: 'Koramangala', address: '80ft Road' }
    expect(Object.keys(checkBranchForm(form).errors).sort()).toEqual(['latitude', 'longitude'])
    const pinned = checkBranchForm({ ...form, spot: { latitude: 12.93, longitude: 77.62 } })
    expect(pinned.errors).toEqual({})
    expect(pinned.body).toEqual({
      name: 'Koramangala',
      address: '80ft Road',
      latitude: 12.93,
      longitude: 77.62,
      hours: undefined,
      phone: undefined,
    })
  })
})

describe('display labels', () => {
  it('has a label for every category and status', () => {
    for (const value of [...LOOT_CATEGORIES, ...BUSINESS_CATEGORIES]) expect(categoryLabel(value)).not.toBe(value)
    for (const value of LOOT_STATUSES) expect(statusLabel(value)).not.toBe(value)
  })

  it('formats prices and stock', () => {
    expect(formatPrice(1200)).toBe('₹1,200')
    expect(formatPrice(0)).toBe('Free')
    expect(formatPrice(null)).toBeNull()
    expect(stockLabel(null)).toBeNull()
    expect(stockLabel(0)).toBe('Sold out')
    expect(stockLabel(3)).toBe('Only 3 left')
    expect(stockLabel(40)).toBe('40 left')
  })
})
