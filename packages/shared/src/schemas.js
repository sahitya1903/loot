// Request schemas (zod) shared by apps/api (validation) and the apps (forms).
// The API is the authority: it parses every body and query with these, so a
// client that skips them still gets a 400 `validation_failed`.

import { z } from 'zod'
import {
  ACCOUNT_TYPES,
  ANALYTICS_RANGES,
  BUSINESS_CATEGORIES,
  DEFAULT_TIME_ZONE,
  FEED_SOURCES,
  LOOT_CATEGORIES,
  LOOT_TYPES,
  NEARBY_ALERT_RADII_KM,
  PRODUCT_IDS,
  REDEMPTION_TYPES,
  REGISTRATION_TYPES,
  REVIEW_MAX_LENGTH,
  REPORT_ACTIONS,
  REPORT_REASONS,
  REPORT_TARGETS,
  SEARCH_MIN_LENGTH,
  SHARE_CHANNELS,
  findProduct,
} from './models.js'

const MINUTE_MS = 60_000
const DAY_MS = 24 * 60 * MINUTE_MS

/** A loot must stay live at least this long after it is published. */
export const MIN_LOOT_LIFETIME_MS = 5 * MINUTE_MS
/** Loot is urgent by design: no expiry further out than this. */
export const MAX_LOOT_LIFETIME_MS = 30 * DAY_MS

/** Expiry choices in the create-loot forms. `ms: null` means tonight(). */
export const EXPIRY_PRESETS = [
  { label: '30 min', ms: 30 * MINUTE_MS },
  { label: '1 hour', ms: 60 * MINUTE_MS },
  { label: '3 hours', ms: 3 * 60 * MINUTE_MS },
  { label: '6 hours', ms: 6 * 60 * MINUTE_MS },
  { label: 'Tonight', ms: null },
  { label: '1 day', ms: DAY_MS },
  { label: '3 days', ms: 3 * DAY_MS },
  { label: '7 days', ms: 7 * DAY_MS },
]

/** 11:59 pm today (local time), or tomorrow's if that's under an hour away. */
export function tonight(now = new Date()) {
  const end = new Date(now)
  end.setHours(23, 59, 0, 0)
  if (end.getTime() - now.getTime() < 60 * MINUTE_MS) end.setDate(end.getDate() + 1)
  return end
}

/** The expiry a preset label stands for, as a Date. */
export function expiryFromPreset(label, now = new Date()) {
  const preset = EXPIRY_PRESETS.find((p) => p.label === label)
  if (!preset) throw new Error(`Unknown expiry preset: ${label}`)
  return preset.ms ? new Date(now.getTime() + preset.ms) : tonight(now)
}

/**
 * Phone input → E.164. Accepts "98765 43210", "+91 98765-43210" or "919876543210";
 * a bare 10-digit number is taken as Indian (+91). The API validates the result.
 */
export function toE164(input) {
  const digits = input.replace(/[^\d+]/g, '')
  if (digits.startsWith('+')) return digits
  if (digits.length === 10) return `+91${digits}`
  return `+${digits}`
}

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid id')

const latitude = z.coerce.number().min(-90).max(90)
const longitude = z.coerce.number().min(-180).max(180)
const webUrl = z.url({ protocol: /^https?$/, message: 'Must be an http(s) URL' })
const optionalText = (max) => z.string().trim().max(max).optional()

export const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_.]{3,30}$/, '3-30 letters, numbers, dots or underscores')

// ---------------------------------------------------------------- profile

export const UpdateProfileBody = z
  .object({
    name: optionalText(60),
    username: username.optional(),
    about: optionalText(300),
    serviceCity: optionalText(60),
    interests: z.array(z.enum(LOOT_CATEGORIES)).max(LOOT_CATEGORIES.length).optional(),
    /** An uploaded photo's URL (purpose `avatar`); null removes it. */
    profilePicture: webUrl.nullable().optional(),
  })
  .strict()

export const AccountTypeBody = z.object({ accountType: z.enum(ACCOUNT_TYPES) })

// ---------------------------------------------------------------- business

export const BranchBody = z.object({
  name: z.string().trim().min(1).max(80),
  address: z.string().trim().min(1).max(200),
  latitude,
  longitude,
  hours: optionalText(100),
  phone: optionalText(20),
})

export const OnboardBusinessBody = z.object({
  businessName: z.string().trim().min(2).max(80),
  username,
  category: z.enum(BUSINESS_CATEGORIES),
  about: optionalText(500),
  logo: webUrl.optional(),
  banner: webUrl.optional(),
  /** Every business starts with one operating location. */
  branch: BranchBody,
})

/** Every field optional; `null` removes the logo or banner. */
export const UpdateBusinessBody = z
  .object({
    businessName: z.string().trim().min(2).max(80).optional(),
    category: z.enum(BUSINESS_CATEGORIES).optional(),
    about: optionalText(500),
    logo: webUrl.nullable().optional(),
    banner: webUrl.nullable().optional(),
  })
  .strict()

// ---------------------------------------------------------------- loot

export const LootMediaInput = z.object({
  url: webUrl,
  mediaType: z.enum(['image', 'video']),
  thumbnailUrl: webUrl.optional(),
})

const price = z.coerce.number().min(0).max(10_000_000)

const lootFields = z.object({
  title: z.string().trim().min(3).max(80),
  description: z.string().trim().max(1000).default(''),
  category: z.enum(LOOT_CATEGORIES),
  lootType: z.enum(LOOT_TYPES).default('deal'),
  redemptionType: z.enum(REDEMPTION_TYPES).default('in_store'),
  branchId: objectId,
  /** Short headline for the offer, e.g. "Buy 1 Get 1" or "40% off". */
  offerText: optionalText(60),
  originalPrice: price.optional(),
  offerPrice: price.optional(),
  /** null (or omitted) = unlimited. */
  totalQuantity: z.coerce.number().int().min(1).max(100_000).nullable().optional(),
  expiryAt: z.coerce.date(),
  media: z.array(LootMediaInput).max(10).default([]),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).default([]),
  terms: optionalText(500),
  visibilityRadiusKm: z.coerce.number().min(1).max(50).default(10),
})

/**
 * Checks that need the whole loot (or the merged result of an update):
 * the offer is described, the price drops, the expiry is in range.
 * @param {{ offerText?: string, originalPrice?: number, offerPrice?: number, expiryAt?: Date }} loot
 * @param {{ addIssue: (issue: object) => void }} ctx
 * @param {number} [now]
 */
export function checkLootRules(loot, ctx, now = Date.now()) {
  if (!loot.offerText && loot.offerPrice === undefined) {
    ctx.addIssue({ code: 'custom', path: ['offerText'], message: 'Describe the offer or set an offer price' })
  }
  if (loot.offerPrice !== undefined && loot.originalPrice !== undefined && loot.offerPrice > loot.originalPrice) {
    ctx.addIssue({ code: 'custom', path: ['offerPrice'], message: 'Offer price cannot be above the original price' })
  }
  if (loot.expiryAt) {
    const ms = loot.expiryAt.getTime()
    if (ms < now + MIN_LOOT_LIFETIME_MS) {
      ctx.addIssue({ code: 'custom', path: ['expiryAt'], message: 'Must be at least 5 minutes from now' })
    } else if (ms > now + MAX_LOOT_LIFETIME_MS) {
      ctx.addIssue({ code: 'custom', path: ['expiryAt'], message: 'Must be within 30 days' })
    }
  }
}

export const CreateLootBody = lootFields
  .extend({ status: z.enum(['draft', 'active']).default('active') })
  .superRefine((loot, ctx) => checkLootRules(loot, ctx))

/**
 * Every field optional; `null` clears offerText/prices/quantity/terms. Status changes use publish/archive.
 * Fields with defaults are redeclared without them: `.partial()` would still fill defaults in.
 */
export const UpdateLootBody = lootFields
  .extend({
    lootType: z.enum(LOOT_TYPES),
    redemptionType: z.enum(REDEMPTION_TYPES),
    description: z.string().trim().max(1000),
    media: z.array(LootMediaInput).max(10),
    tags: z.array(z.string().trim().min(1).max(30)).max(10),
    visibilityRadiusKm: z.coerce.number().min(1).max(50),
    offerText: z.string().trim().max(60).nullable(),
    originalPrice: price.nullable(),
    offerPrice: price.nullable(),
    terms: z.string().trim().max(500).nullable(),
  })
  .partial()
  .strict()

// ---------------------------------------------------------------- loot form (create + edit)

/**
 * The create/edit loot form as typed: numbers stay text, `expiry` is an EXPIRY_PRESETS label, or
 * null when editing to keep the current expiry.
 * @typedef {object} LootForm
 * @property {string} title
 * @property {string} description
 * @property {string | null} category
 * @property {string} offerText
 * @property {string} originalPrice
 * @property {string} offerPrice
 * @property {string} totalQuantity empty = unlimited
 * @property {string | null} expiry
 * @property {string} imageUrl
 * @property {string} terms
 * @property {string | null} branchId
 */

/** @returns {LootForm} */
export function emptyLootForm(branchId = null) {
  return {
    title: '',
    description: '',
    category: null,
    offerText: '',
    originalPrice: '',
    offerPrice: '',
    totalQuantity: '',
    expiry: '3 hours',
    imageUrl: '',
    terms: '',
    branchId,
  }
}

const numberText = (value) => (value == null ? '' : String(value))

/**
 * The form for editing an existing loot. Only the first photo is editable; the rest are kept.
 * @param {import('./models.js').Loot} loot
 * @returns {LootForm}
 */
export function lootFormFrom(loot) {
  return {
    title: loot.title,
    description: loot.description ?? '',
    category: loot.category,
    offerText: loot.offerText ?? '',
    originalPrice: numberText(loot.originalPrice),
    offerPrice: numberText(loot.offerPrice),
    totalQuantity: numberText(loot.totalQuantity),
    expiry: null,
    imageUrl: loot.media?.[0]?.url ?? '',
    terms: loot.terms ?? '',
    branchId: loot.branchId,
  }
}

const toNumber = (text) => (text.trim() === '' ? undefined : Number(text))
/** A zod result's issues as { 'field.path': 'message' }; empty when it passed. */
const errorsOf = (result) =>
  result.success ? {} : Object.fromEntries(result.error.issues.map((i) => [i.path.join('.'), i.message]))
const sameValue = (a, b) => (typeof a === 'string' && typeof b === 'string' ? a.trim() === b.trim() : a === b)
const toMedia = (m) => ({ url: m.url, mediaType: m.mediaType, thumbnailUrl: m.thumbnailUrl ?? undefined })

/**
 * Checks a loot form the way the API will. Without `loot` it's a new loot and `body` is the
 * CreateLootBody input (add `status`). With `loot` it's an edit: `body` holds only what changed
 * (UpdateLootBody; an emptied optional field is null), and the expiry stays unless a preset was
 * picked. `errors` is keyed by field path and empty when the form is fine.
 * @param {LootForm} form
 * @param {{ loot?: import('./models.js').Loot, now?: Date }} [options]
 * @returns {{ body: object, errors: Record<string, string> }}
 */
export function checkLootForm(form, { loot, now = new Date() } = {}) {
  const imageUrl = form.imageUrl.trim()
  const full = {
    title: form.title,
    description: form.description,
    category: form.category ?? undefined,
    branchId: form.branchId ?? undefined,
    offerText: form.offerText.trim() || undefined,
    originalPrice: toNumber(form.originalPrice),
    offerPrice: toNumber(form.offerPrice),
    totalQuantity: toNumber(form.totalQuantity),
    expiryAt: form.expiry ? expiryFromPreset(form.expiry, now).toISOString() : loot?.expiryAt,
    media: imageUrl ? [{ url: imageUrl, mediaType: 'image' }] : [],
    terms: form.terms.trim() || undefined,
  }
  const errors = errorsOf(CreateLootBody.safeParse(full))
  if (!loot) return { body: full, errors }

  // A kept expiry is the API's business only if it's changed, even when it's about to run out.
  if (!form.expiry) delete errors.expiryAt
  const before = lootFormFrom(loot)
  const changed = (key) => !sameValue(form[key], before[key])
  const body = {}
  for (const key of ['title', 'description', 'category', 'branchId']) {
    if (changed(key)) body[key] = full[key]
  }
  for (const key of ['offerText', 'terms', 'originalPrice', 'offerPrice', 'totalQuantity']) {
    if (changed(key)) body[key] = full[key] ?? null
  }
  if (changed('imageUrl')) body.media = [...full.media, ...(loot.media ?? []).slice(1).map(toMedia)]
  if (form.expiry) body.expiryAt = full.expiryAt
  return { body, errors }
}

// ---------------------------------------------------------------- business forms

/**
 * The edit-business form as typed. Empty logo/banner links mean "none".
 * @param {import('./models.js').Business} business
 */
export function businessFormFrom(business) {
  return {
    businessName: business.businessName,
    category: business.category,
    about: business.about ?? '',
    logo: business.logo ?? '',
    banner: business.banner ?? '',
  }
}

/**
 * Checks the edit-business form; `body` holds only what changed (UpdateBusinessBody), with null
 * for a removed logo or banner.
 * @param {ReturnType<typeof businessFormFrom>} form
 * @param {import('./models.js').Business} business
 * @returns {{ body: object, errors: Record<string, string> }}
 */
export function checkBusinessForm(form, business) {
  const before = businessFormFrom(business)
  const body = {}
  for (const key of ['businessName', 'category', 'about']) {
    if (!sameValue(form[key], before[key])) body[key] = form[key]
  }
  for (const key of ['logo', 'banner']) {
    if (!sameValue(form[key], before[key])) body[key] = form[key].trim() || null
  }
  return { body, errors: errorsOf(UpdateBusinessBody.safeParse(body)) }
}

/** An empty branch form; `spot` is where it's pinned, `{ latitude, longitude, label?, source? }`. */
export function emptyBranchForm(spot = null) {
  return { name: '', address: '', hours: '', phone: '', spot }
}

/**
 * Checks a branch form; `body` is the BranchBody input. A missing pin shows as `errors.latitude`.
 * @param {ReturnType<typeof emptyBranchForm>} form
 * @returns {{ body: object, errors: Record<string, string> }}
 */
export function checkBranchForm(form) {
  const body = {
    name: form.name,
    address: form.address,
    latitude: form.spot?.latitude,
    longitude: form.spot?.longitude,
    hours: form.hours.trim() || undefined,
    phone: form.phone.trim() || undefined,
  }
  return { body, errors: errorsOf(BranchBody.safeParse(body)) }
}

// ---------------------------------------------------------------- feeds & lists

const limit = (max, fallback) => z.coerce.number().int().min(1).max(max).default(fallback)

/** True for an IANA time zone this runtime knows, e.g. "Asia/Kolkata". */
function isTimeZone(value) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return true
  } catch {
    return false
  }
}

// ---------------------------------------------------------------- payments

/** A boost needs the loot it's for; a Pro plan takes none. */
export const CheckoutBody = z
  .object({ productId: z.enum(PRODUCT_IDS), lootId: objectId.optional() })
  .refine((body) => (findProduct(body.productId).kind === 'boost') === Boolean(body.lootId), {
    message: 'A boost needs lootId; a plan takes none',
    path: ['lootId'],
  })

/** What Razorpay Checkout hands back after a payment. */
export const VerifyCheckoutBody = z.object({
  orderId: z.string().regex(/^order_\w{1,40}$/, 'Must be a Razorpay order id'),
  paymentId: z.string().regex(/^pay_\w{1,40}$/, 'Must be a Razorpay payment id'),
  signature: z.string().regex(/^[a-f\d]{64}$/i, 'Must be a signature'),
})

export const BoostCreditBody = z.object({ lootId: objectId })

export const AnalyticsQuery = z.object({
  days: z.coerce
    .number()
    .int()
    .refine((days) => ANALYTICS_RANGES.includes(days), `Must be one of ${ANALYTICS_RANGES.join(', ')}`)
    .default(7),
  timeZone: z
    .string()
    .max(64)
    .refine(isTimeZone, 'Must be a time zone such as Asia/Kolkata')
    .default(DEFAULT_TIME_ZONE),
})

export const PageQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: limit(50, 20),
})

export const NearbyFeedQuery = z.object({
  latitude,
  longitude,
  radiusKm: z.coerce.number().min(0.5).max(50).default(10),
  category: z.enum(LOOT_CATEGORIES).optional(),
  cursor: z.string().max(200).optional(),
  limit: limit(30, 10),
})

/** Same area as Nearby; only loot with a trending score shows. */
export const TrendingFeedQuery = NearbyFeedQuery

/** Loot from followed businesses, anywhere. Pass both coordinates to get `distanceKm`. */
export const FollowingFeedQuery = z
  .object({
    latitude: latitude.optional(),
    longitude: longitude.optional(),
    category: z.enum(LOOT_CATEGORIES).optional(),
    cursor: z.string().max(200).optional(),
    limit: limit(30, 10),
  })
  .refine((q) => (q.latitude === undefined) === (q.longitude === undefined), {
    message: 'Pass latitude and longitude together',
    path: ['longitude'],
  })

/** "More like this nearby" for one loot. Pass both coordinates to measure `distanceKm` from the viewer. */
export const SimilarLootQuery = z
  .object({ latitude: latitude.optional(), longitude: longitude.optional() })
  .refine((q) => (q.latitude === undefined) === (q.longitude === undefined), {
    message: 'Pass latitude and longitude together',
    path: ['longitude'],
  })

export const BusinessLootQuery = PageQuery.extend({
  status: z.enum(['all_active', 'draft', 'expired', 'archived', 'all']).default('all_active'),
})

// ---------------------------------------------------------------- engagement & redemption

export const ViewBody = z.object({
  source: z.enum(FEED_SOURCES),
  watchTimeMs: z.coerce.number().int().min(0).max(3_600_000).optional(),
})

export const ShareBody = z.object({ channel: z.enum(SHARE_CHANNELS) })

/** POST /v1/reports */
export const ReportBody = z.object({
  targetType: z.enum(REPORT_TARGETS),
  targetId: objectId,
  reason: z.enum(REPORT_REASONS),
  note: z.string().trim().max(500).optional(),
})

/** POST /v1/admin/reports/resolve: the action must suit the target (REPORT_ACTIONS). */
export const ResolveReportsBody = z
  .object({
    targetType: z.enum(REPORT_TARGETS),
    targetId: objectId,
    action: z.enum([...new Set(Object.values(REPORT_ACTIONS).flat())]),
  })
  .refine((body) => REPORT_ACTIONS[body.targetType].includes(body.action), {
    path: ['action'],
    message: 'Not an action for this kind of report',
  })

/** PUT /v1/businesses/:id/reviews/me */
export const ReviewBody = z.object({
  rating: z.coerce.number().int().min(1, 'Pick 1 to 5 stars').max(5, 'Pick 1 to 5 stars'),
  text: z.string().trim().max(REVIEW_MAX_LENGTH).default(''),
})

const REGISTRATION_FORMATS = {
  gstin: [/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[\dA-Z]$/, 'A GSTIN has 15 characters, like 29ABCDE1234F1Z5'],
  udyam: [/^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/, 'A Udyam number looks like UDYAM-KA-03-0012345'],
  fssai: [/^\d{14}$/, 'An FSSAI licence number has 14 digits'],
  shop_licence: [/^[A-Z\d][A-Z\d/ -]{3,39}$/, 'Type the licence number as printed'],
}

/** POST /v1/businesses/me/verification */
export const VerificationRequestBody = z
  .object({
    registrationType: z.enum(REGISTRATION_TYPES),
    registrationNumber: z.string().trim().toUpperCase().min(1, 'Type the number').max(40),
    note: z.string().trim().max(500).optional(),
  })
  .superRefine((body, ctx) => {
    const [pattern, message] = REGISTRATION_FORMATS[body.registrationType]
    if (!pattern.test(body.registrationNumber)) ctx.addIssue({ code: 'custom', path: ['registrationNumber'], message })
  })

/** POST /v1/admin/verifications/:businessId: a rejection says why, so the business can fix it. */
export const ReviewVerificationBody = z
  .object({
    action: z.enum(['approve', 'reject']),
    reason: z.string().trim().max(300).optional(),
  })
  .refine((body) => body.action === 'approve' || Boolean(body.reason), {
    path: ['reason'],
    message: 'Say why, so the business can fix it',
  })

/** GET /v1/feed/search: live loot near a point whose text contains every word. */
export const SearchQuery = z.object({
  q: z.string().trim().min(SEARCH_MIN_LENGTH).max(80),
  latitude,
  longitude,
  radiusKm: z.coerce.number().min(0.5).max(50).default(10),
})

/** Unambiguous alphabet: no 0/O, 1/I/L. */
export const REDEMPTION_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const REDEMPTION_CODE_LENGTH = 6

/** Accepts "loot-7q3xab", "7Q3 XAB", "LOOT-7Q3XAB"; normalizes to "LOOT-7Q3XAB". */
export const redemptionCode = z
  .string()
  .transform((value) => value.toUpperCase().replace(/[\s-]/g, '').replace(/^LOOT/, ''))
  .pipe(z.string().regex(/^[A-Z0-9]{6}$/, 'Must be a 6-character code'))
  .transform((value) => `LOOT-${value}`)

export const RedeemBody = z.object({ code: redemptionCode })

// ---------------------------------------------------------------- uploads

/** Photo types the uploads accept. */
export const UPLOAD_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp']
/** Largest photo upload, in bytes. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

/** A loot's video: one short clip, played from Cloudflare Stream. 200 MB is Stream's limit for a simple upload. */
export const VIDEO_MAX_SECONDS = 60
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024

export const UploadBody = z.object({
  /** What the photo is for; it decides where it's stored. Only `avatar` is open to every account. */
  purpose: z.enum(['loot', 'logo', 'banner', 'avatar']),
  contentType: z.enum(UPLOAD_CONTENT_TYPES, { message: 'Use a JPEG, PNG or WebP photo' }),
  size: z.coerce.number().int().min(1).max(MAX_UPLOAD_BYTES, { message: 'Photos can be up to 5 MB' }),
})

/**
 * The redemption code in a scanned QR code (`loot:redeem:LOOT-7Q3XAB`, as a claim's qrPayload),
 * or null when it isn't a Loot code.
 * @param {string} text
 * @returns {string | null} e.g. "LOOT-7Q3XAB"
 */
export function codeFromQrPayload(text) {
  const match = /^loot:redeem:(.+)$/i.exec(text.trim())
  if (!match) return null
  const parsed = redemptionCode.safeParse(match[1])
  return parsed.success ? parsed.data : null
}

// ---------------------------------------------------------------- alerts & push

/** An Expo push token, e.g. "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]". */
export const expoPushToken = z
  .string()
  .trim()
  .regex(/^Expo(nent)?PushToken\[[\w-]{1,200}\]$/, 'Must be an Expo push token')

// Browsers' push services: Chrome and other Chromium browsers (FCM), Firefox, Edge (WNS) and Safari.
const WEB_PUSH_HOSTS = [
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  '.notify.windows.com',
  '.push.apple.com',
]

/**
 * Whether a URL is a browser push subscription's endpoint. The API sends requests to it, so only
 * https URLs on the browsers' push services are accepted: any other URL could aim those requests
 * at a server of the sender's choosing.
 */
export function isWebPushEndpoint(value) {
  // https, a bare host (no user, no port), then a path. Not `new URL`: this package keeps to ES
  // globals, and React Native's URL is incomplete.
  const match = typeof value === 'string' ? /^https:\/\/([a-z0-9.-]+)\/\S*$/i.exec(value) : null
  if (!match) return false
  const hostname = match[1].toLowerCase()
  return WEB_PUSH_HOSTS.some((host) => (host.startsWith('.') ? hostname.endsWith(host) : hostname === host))
}

const webPushEndpoint = z.string().trim().max(1000).refine(isWebPushEndpoint, 'Must be a browser push endpoint')
const base64Url = z
  .string()
  .max(200)
  .regex(/^[\w-]+=*$/, 'Must be base64url')

/** The app sends its Expo token; a browser sends its subscription's endpoint and keys. */
export const PushTokenBody = z.discriminatedUnion('platform', [
  z.object({ platform: z.enum(['android', 'ios']), token: expoPushToken }),
  z.object({
    platform: z.literal('web'),
    token: webPushEndpoint,
    keys: z.object({ p256dh: base64Url, auth: base64Url }),
  }),
])

export const RemovePushTokenBody = z.object({ token: z.union([expoPushToken, webPushEndpoint]) })

export const NearbyAlertsBody = z.object({
  latitude,
  longitude,
  radiusKm: z
    .number()
    .refine((km) => NEARBY_ALERT_RADII_KM.includes(km), `Must be one of ${NEARBY_ALERT_RADII_KM.join(', ')} km`),
})
