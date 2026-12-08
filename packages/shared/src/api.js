// REST client for apps/api: one function per endpoint under /v1, plus TanStack Query keys.
// Call configureLootClient() once at startup before using any of these.

import { ApiError, apiRequest, getLootClient, pathParam, publicRequest, toAuthTokens } from './client.js'

// ---------------------------------------------------------------- keys

// TanStack Query key factory.
// Centralizing keys means cache invalidation stays in sync across the app.

export const queryKeys = {
  feed: {
    nearby: (lat, lng, radius, category) => [
      'feed',
      'nearby',
      lat.toFixed(3),
      lng.toFixed(3),
      radius,
      category ?? null,
    ],
    // Coordinates only set distanceKm here; pass them when you send them.
    following: (userId, category, lat, lng) => [
      'feed',
      'following',
      userId,
      category ?? null,
      lat?.toFixed(3) ?? null,
      lng?.toFixed(3) ?? null,
    ],
    trending: (lat, lng, radius, category) => [
      'feed',
      'trending',
      lat.toFixed(3),
      lng.toFixed(3),
      radius ?? null,
      category ?? null,
    ],
    fresh: (lat, lng, radius, category) => ['feed', 'fresh', lat.toFixed(3), lng.toFixed(3), radius, category ?? null],
    search: (q, lat, lng, radius) => ['feed', 'search', q, lat.toFixed(3), lng.toFixed(3), radius],
  },
  admin: {
    reports: () => ['admin', 'reports'],
    verifications: () => ['admin', 'verifications'],
  },
  loot: {
    detail: (id) => ['loot', id],
    media: (id) => ['loot', id, 'media'],
    redemption: (id) => ['loot', id, 'redemption'],
    counters: (id) => ['loot', id, 'counters'],
    similar: (id) => ['loot', id, 'similar'],
  },
  business: {
    mine: () => ['business', 'me'],
    detail: (id) => ['business', id],
    reviews: (id) => ['business', id, 'reviews'],
    loots: (id, status) => ['business', id, 'loots', status ?? 'all_active'],
    analytics: (days, timeZone) => ['business', 'me', 'analytics', days, timeZone],
    billing: () => ['business', 'me', 'billing'],
  },
  user: {
    me: () => ['user', 'me'],
    saved: (id) => ['user', id, 'saved'],
    claimed: (id) => ['user', id, 'claimed'],
  },
  alerts: () => ['alerts'],
  locality: (geoCellId) => ['locality', geoCellId],
}

// ---------------------------------------------------------------- auth

// Auth — phone OTP sign-in against apps/api. Tokens go to the app's token store.

/**
 * Sends a 6-digit code to the phone number over WhatsApp.
 * @param {{ phoneNumber: string }} req E.164, e.g. +919876543210
 * @returns {Promise<{ expiresInSeconds: number }>}
 */
export function sendOtp({ phoneNumber }) {
  return publicRequest('POST', '/v1/auth/otp/send', { body: { phoneNumber } })
}

/**
 * Verifies the code and starts a session. Creates the account on first sign-in.
 * @param {{ phoneNumber: string, code: string }} req
 * @returns {Promise<{ user: import('./models.js').AppUser, isNewUser: boolean }>}
 */
export async function verifyOtp({ phoneNumber, code }) {
  const { user, isNewUser, ...tokens } = await publicRequest('POST', '/v1/auth/otp/verify', {
    body: { phoneNumber, code },
  })
  await getLootClient().tokenStore.set(toAuthTokens(tokens))
  return { user, isNewUser }
}

/** Ends the session on the server (best effort) and clears local tokens. */
export async function logout() {
  const { tokenStore } = getLootClient()
  const tokens = await tokenStore.get()
  await tokenStore.set(null)
  if (tokens) {
    await publicRequest('POST', '/v1/auth/logout', { body: { refreshToken: tokens.refreshToken } }).catch(() => {})
  }
}

/** True when a session exists locally (the API may still reject it). */
export async function hasSession() {
  return !!(await getLootClient().tokenStore.get())
}

/** @returns {Promise<{ user: import('./models.js').AppUser }>} */
export function getMe() {
  return apiRequest('GET', '/v1/me')
}

/** Permanently deletes the signed-in account and everything tied to it, then forgets the session. */
export async function deleteAccount() {
  await apiRequest('DELETE', '/v1/me')
  await getLootClient().tokenStore.set(null)
}

// ---------------------------------------------------------------- profile

// Profile — the signed-in user's own account.

/**
 * @param {{ name?: string, username?: string, about?: string, serviceCity?: string, interests?: string[],
 *   profilePicture?: string | null }} req profilePicture null removes it
 * @returns {Promise<{ user: import('./models.js').AppUser }>}
 */
export function updateProfile(req) {
  return apiRequest('PATCH', '/v1/me', { body: req })
}

export function updateUsername(username) {
  return updateProfile({ username })
}

// ---------------------------------------------------------------- feed

// Feed surfaces — Nearby, Following, Trending, Fresh. All cursor-paginated:
// each returns { items: LootFeedItem[], cursor } where cursor is null at the end.

/** @param {{ latitude: number, longitude: number, radiusKm?: number, category?: string, cursor?: string, limit?: number }} req */
export function getNearbyFeed(req) {
  return apiRequest('GET', '/v1/feed/nearby', { query: req })
}

/**
 * Live loot near a point whose title, offer, description, branch or business name contains every word of `q`.
 * One page of the best matches (cursor is always null).
 * @param {{ q: string, latitude: number, longitude: number, radiusKm?: number }} req
 * @returns {Promise<import('./models.js').Page<import('./models.js').LootFeedItem>>}
 */
export function searchLoot(req) {
  return apiRequest('GET', '/v1/feed/search', { query: req })
}

/**
 * Live loot from businesses the signed-in user follows, newest first. Pass both coordinates to get distanceKm.
 * @param {{ latitude?: number, longitude?: number, category?: string, cursor?: string, limit?: number }} [req]
 */
export function getFollowingFeed(req = {}) {
  return apiRequest('GET', '/v1/feed/following', { query: req })
}

/**
 * Live loot in the area with a trending score, highest first. Empty when nothing nearby is trending.
 * @param {{ latitude: number, longitude: number, radiusKm?: number, category?: string, cursor?: string, limit?: number }} req
 */
export function getTrendingFeed(req) {
  return apiRequest('GET', '/v1/feed/trending', { query: req })
}

/** @param {{ latitude: number, longitude: number, radiusKm?: number, category?: string, cursor?: string, limit?: number }} req */
export function getFreshFeed(req) {
  return apiRequest('GET', '/v1/feed/fresh', { query: req })
}

// ---------------------------------------------------------------- loot

// Loot — CRUD (professional accounts) and reads.

/** @returns {Promise<{ loot: import('./models.js').Loot }>} */
export function createLoot(req) {
  return apiRequest('POST', '/v1/loot', { body: req })
}

export function updateLoot({ lootId, ...changes }) {
  return apiRequest('PATCH', `/v1/loot/${pathParam(lootId)}`, { body: changes })
}

/** Publishes a draft: it goes live in feeds until its expiryAt. */
export function publishLoot({ lootId }) {
  return apiRequest('POST', `/v1/loot/${pathParam(lootId)}/publish`)
}

/**
 * Live loot near this one that's most like it (its text, or its category when recommendations are off).
 * @param {{ lootId: string, latitude?: number, longitude?: number }} req the viewer's position, for distanceKm;
 *   without it distanceKm is measured from this loot
 * @returns {Promise<{ items: import('./models.js').LootFeedItem[] }>}
 */
export function getSimilarLoot({ lootId, latitude, longitude }) {
  return apiRequest('GET', `/v1/loot/${pathParam(lootId)}/similar`, { query: { latitude, longitude } })
}

export function archiveLoot({ lootId }) {
  return apiRequest('POST', `/v1/loot/${pathParam(lootId)}/archive`)
}

/** @returns {Promise<{ loot: import('./models.js').Loot }>} */
export function getLoot({ lootId }) {
  return apiRequest('GET', `/v1/loot/${pathParam(lootId)}`)
}

/** @returns {Promise<{ urls: Array<{ url: string, thumbnailUrl?: string, mimeType: string }> }>} */
export function getLootMediaUrls({ lootId }) {
  return apiRequest('GET', `/v1/loot/${pathParam(lootId)}/media`)
}

/** @param {{ lootId: string, source: string, watchTimeMs?: number }} req source is one of FEED_SOURCES */
export function trackLootView({ lootId, source, watchTimeMs }) {
  return apiRequest('POST', `/v1/loot/${pathParam(lootId)}/views`, { body: { source, watchTimeMs } })
}

/**
 * Live counters without the full loot: the REST fallback when the socket is down.
 * @returns {Promise<{ counters: import('./models.js').LootCounters }>}
 */
export function getLootCounters({ lootId }) {
  return apiRequest('GET', `/v1/loot/${pathParam(lootId)}/counters`)
}

// ---------------------------------------------------------------- claim

// Claim / save / share / review / redemption — personal accounts.

/**
 * Claims the loot and issues a redemption code. Idempotent: claiming again returns the same
 * redemption. Fails with `loot_sold_out`, `loot_expired` or `loot_not_claimable`.
 * @returns {Promise<{ redemption: import('./models.js').Redemption }>}
 */
export function claimLoot({ lootId }) {
  return apiRequest('POST', `/v1/loot/${pathParam(lootId)}/claim`)
}

export function saveLoot({ lootId }) {
  return apiRequest('PUT', `/v1/loot/${pathParam(lootId)}/save`)
}

export function unsaveLoot({ lootId }) {
  return apiRequest('DELETE', `/v1/loot/${pathParam(lootId)}/save`)
}

/** @param {{ lootId: string, channel: string }} req channel is one of SHARE_CHANNELS */
export function shareLoot({ lootId, channel }) {
  return apiRequest('POST', `/v1/loot/${pathParam(lootId)}/shares`, { body: { channel } })
}

/** @returns {Promise<{ redemption: import('./models.js').Redemption | null }>} */
export function getRedemptionByLoot(lootId) {
  return apiRequest('GET', `/v1/loot/${pathParam(lootId)}/redemption`)
}

/** @returns {Promise<import('./models.js').Page<import('./models.js').LootFeedItem>>} */
export function getMySavedLoot({ cursor, limit } = {}) {
  return apiRequest('GET', '/v1/me/saved', { query: { cursor, limit } })
}

/** Each item also carries its `redemption`. */
export function getMyClaimedLoot({ cursor, limit } = {}) {
  return apiRequest('GET', '/v1/me/claims', { query: { cursor, limit } })
}

/**
 * Business side: marks a customer's redemption code as used. Each code redeems once.
 * Fails with `redemption_not_found`, `redemption_already_used` or `redemption_expired`.
 * @param {{ code: string }} req e.g. "LOOT-7Q3XAB" (case, spaces and the prefix are optional)
 * @returns {Promise<{ redemption: import('./models.js').Redemption, loot: import('./models.js').LootFeedItem }>}
 */
export function redeemCode({ code }) {
  return apiRequest('POST', '/v1/businesses/me/redemptions', { body: { code } })
}

// ---------------------------------------------------------------- business

// Business — onboarding, profile, branches, follow.

/**
 * @param {{ accountType: 'personal' | 'professional' }} req
 * @returns {Promise<{ user: import('./models.js').AppUser }>}
 */
export function chooseAccountType({ accountType }) {
  return apiRequest('PUT', '/v1/me/account-type', { body: { accountType } })
}

/**
 * Creates the signed-in user's business and upgrades them to a professional account.
 * @returns {Promise<{ business: import('./models.js').Business }>}
 */
export function onboardBusiness(req) {
  return apiRequest('POST', '/v1/businesses', { body: req })
}

/**
 * The signed-in professional's own business, including its branches.
 * @returns {Promise<{ business: import('./models.js').Business }>}
 */
export function getMyBusiness() {
  return apiRequest('GET', '/v1/businesses/me')
}

/**
 * The signed-in business's engagement over the last `days` calendar days in `timeZone`.
 * @param {{ days?: number, timeZone?: string }} [query] days: one of ANALYTICS_RANGES (default 7)
 * @returns {Promise<{ analytics: import('./models.js').BusinessAnalytics }>}
 */
export function getBusinessAnalytics({ days, timeZone } = {}) {
  return apiRequest('GET', '/v1/businesses/me/analytics', { query: { days, timeZone } })
}

/**
 * The signed-in business's plan, limits, boost credits and recent payments.
 * @returns {Promise<{ billing: import('./models.js').Billing }>}
 */
export function getBilling() {
  return apiRequest('GET', '/v1/businesses/me/billing')
}

/**
 * Opens a payment for a boost (with `lootId`) or a Pro plan; pass the result to Razorpay Checkout.
 * Website only: the Android app doesn't sell anything (Google Play's payments policy).
 * @param {{ productId: string, lootId?: string }} req productId from BOOST_PACKS or PRO_PLANS
 * @returns {Promise<{ checkout: import('./models.js').CheckoutOrder }>}
 */
export function startCheckout({ productId, lootId }) {
  return apiRequest('POST', '/v1/businesses/me/checkout', { body: lootId ? { productId, lootId } : { productId } })
}

/**
 * Sends Razorpay Checkout's result, so the purchase applies at once (the webhook would also apply it).
 * @param {{ orderId: string, paymentId: string, signature: string }} req
 * @returns {Promise<{ billing: import('./models.js').Billing }>}
 */
export function verifyCheckout({ orderId, paymentId, signature }) {
  return apiRequest('POST', '/v1/businesses/me/checkout/verify', { body: { orderId, paymentId, signature } })
}

/**
 * Spends one boost credit on a live loot (BOOST_CREDIT_HOURS, or until it ends).
 * @returns {Promise<{ loot: import('./models.js').Loot, billing: import('./models.js').Billing }>}
 */
export function spendBoostCredit({ lootId }) {
  return apiRequest('POST', '/v1/businesses/me/boost-credits', { body: { lootId } })
}

/**
 * Asks the Loot team to verify the signed-in business (VerificationRequestBody). Fails with
 * `verification_pending` or `already_verified` (409).
 * @param {{ registrationType: string, registrationNumber: string, note?: string }} req
 * @returns {Promise<{ business: import('./models.js').Business }>}
 */
export function requestVerification({ registrationType, registrationNumber, note }) {
  return apiRequest('POST', '/v1/businesses/me/verification', {
    body: note ? { registrationType, registrationNumber, note } : { registrationType, registrationNumber },
  })
}

export function updateBusiness(req) {
  return apiRequest('PATCH', '/v1/businesses/me', { body: req })
}

/** @returns {Promise<{ branch: import('./models.js').BranchLocation }>} */
export function addBranch(req) {
  return apiRequest('POST', '/v1/businesses/me/branches', { body: req })
}

export function removeBranch({ branchId }) {
  return apiRequest('DELETE', `/v1/businesses/me/branches/${pathParam(branchId)}`)
}

// ---------------------------------------------------------------- uploads

/**
 * A short-lived link to upload one photo to. Profile pictures (`avatar`) are open to every account;
 * the rest need a business. Fails with `uploads_unavailable` (503) when the server has no storage.
 * @param {{ purpose: 'loot' | 'logo' | 'banner' | 'avatar', contentType: string, size: number }} req
 * @returns {Promise<{ upload: { uploadUrl: string, method: 'PUT', headers: Record<string, string>,
 *   publicUrl: string, expiresAt: string } }>}
 */
export function createUpload(req) {
  return apiRequest('POST', '/v1/uploads', { body: req })
}

/**
 * Uploads a photo end to end: gets a link, sends the bytes there, and returns the https URL to
 * save on the loot or business.
 * @param {{ purpose: 'loot' | 'logo' | 'banner' | 'avatar', body: Blob, contentType?: string, size?: number }} req
 *   contentType and size default to the Blob's.
 * @returns {Promise<string>}
 */
export async function uploadPhoto({ purpose, body, contentType = body.type, size = body.size }) {
  const { upload } = await createUpload({ purpose, contentType, size })
  const res = await fetch(upload.uploadUrl, { method: upload.method, headers: upload.headers, body })
  if (!res.ok) throw new ApiError(res.status, 'upload_failed', 'The photo didn’t upload. Try again.')
  return upload.publicUrl
}

/**
 * Uploads a loot's video (one per loot; a new one replaces it) straight to Cloudflare Stream. `file` is a
 * browser File, or in React Native `{ uri, name, type }`. The video plays once Stream has encoded it
 * (`loot.video.status` becomes `ready`). Fails with `video_unavailable` (503) when the server has no Stream.
 * @param {{ lootId: string, file: Blob | { uri: string, name: string, type: string } }} req
 */
export async function uploadLootVideo({ lootId, file }) {
  const { upload } = await apiRequest('POST', `/v1/loot/${pathParam(lootId)}/video`)
  const form = new FormData()
  form.append('file', file)
  const res = await fetch(upload.uploadUrl, { method: 'POST', body: form })
  if (!res.ok) throw new ApiError(res.status, 'upload_failed', 'The video didn’t upload. Try again.')
  return upload
}

/** Removes a loot's video. */
export function removeLootVideo({ lootId }) {
  return apiRequest('DELETE', `/v1/loot/${pathParam(lootId)}/video`)
}

export function followBusiness({ businessId }) {
  return apiRequest('PUT', `/v1/businesses/${pathParam(businessId)}/follow`)
}

export function unfollowBusiness({ businessId }) {
  return apiRequest('DELETE', `/v1/businesses/${pathParam(businessId)}/follow`)
}

/**
 * A business's reviews, newest first. Signed in, `mine` is your own review (even hidden) and `canReview`
 * says whether you've redeemed loot there.
 * @param {{ businessId: string, cursor?: string, limit?: number }} req
 * @returns {Promise<import('./models.js').ReviewPage>}
 */
export function getBusinessReviews({ businessId, ...query }) {
  return apiRequest('GET', `/v1/businesses/${pathParam(businessId)}/reviews`, { query })
}

/**
 * Writes or replaces your review. Needs a redeemed claim at the business (`review_needs_redemption`, 403).
 * @param {{ businessId: string, rating: number, text?: string }} req
 * @returns {Promise<{ review: import('./models.js').Review, rating: { average: number | null, count: number } }>}
 */
export function saveReview({ businessId, rating, text = '' }) {
  return apiRequest('PUT', `/v1/businesses/${pathParam(businessId)}/reviews/me`, { body: { rating, text } })
}

/** @returns {Promise<{ rating: { average: number | null, count: number } }>} */
export function deleteReview({ businessId }) {
  return apiRequest('DELETE', `/v1/businesses/${pathParam(businessId)}/reviews/me`)
}

/** @returns {Promise<{ business: import('./models.js').Business, isFollowing: boolean }>} */
export function getBusiness({ businessId }) {
  return apiRequest('GET', `/v1/businesses/${pathParam(businessId)}`)
}

/**
 * @param {{ businessId: string, status?: string, cursor?: string, limit?: number }} req
 *   status 'all_active' (default) = active + trending + expiring. The owner can also ask for
 *   'draft', 'expired', 'archived' or 'all'.
 * @returns {Promise<import('./models.js').Page<import('./models.js').LootFeedItem>>}
 */
export function getBusinessLoot({ businessId, ...query }) {
  return apiRequest('GET', `/v1/businesses/${pathParam(businessId)}/loot`, { query })
}

// ---------------------------------------------------------------- alerts

// Loot alerts — the signed-in user's notification inbox and push devices.

/** @returns {Promise<import('./models.js').LootAlertPage>} */
export function listLootAlerts({ cursor, limit } = {}) {
  return apiRequest('GET', '/v1/me/alerts', { query: { cursor, limit } })
}

/** @returns {Promise<{ alert: import('./models.js').LootAlert }>} */
export function markAlertRead(alertId) {
  return apiRequest('POST', `/v1/me/alerts/${pathParam(alertId)}/read`)
}

/** @returns {Promise<{ updated: number }>} */
export function markAllAlertsRead() {
  return apiRequest('POST', '/v1/me/alerts/read-all')
}

/**
 * Sends this device's push token: the app's Expo token, or a browser's push subscription (its
 * endpoint as `token`, plus its `keys`). Call after every sign-in; registering again is harmless,
 * and a token that belonged to another account moves to this one.
 * @param {{ token: string, platform: 'android' | 'ios' | 'web', keys?: { p256dh: string, auth: string } }} req
 */
export function registerPushToken({ token, platform, keys }) {
  return apiRequest('POST', '/v1/me/push-tokens', { body: keys ? { token, platform, keys } : { token, platform } })
}

/** Stops pushes to this device. Call before signing out. */
export function unregisterPushToken({ token }) {
  return apiRequest('DELETE', '/v1/me/push-tokens', { body: { token } })
}

/**
 * Turns on "new loot near you" alerts for an area, or moves it (personal accounts).
 * @param {{ latitude: number, longitude: number, radiusKm: number }} area radiusKm from NEARBY_ALERT_RADII_KM
 * @returns {Promise<{ user: import('./models.js').AppUser }>}
 */
export function setNearbyAlerts({ latitude, longitude, radiusKm }) {
  return apiRequest('PUT', '/v1/me/nearby-alerts', { body: { latitude, longitude, radiusKm } })
}

/** @returns {Promise<{ user: import('./models.js').AppUser }>} */
export function turnOffNearbyAlerts() {
  return apiRequest('DELETE', '/v1/me/nearby-alerts')
}

// ---------------------------------------------------------------- reports and moderation

/**
 * Reports a loot, a business or a review to the Loot team. Reporting the same thing again changes nothing.
 * @param {{ targetType: 'loot' | 'business' | 'review', targetId: string, reason: string, note?: string }} req
 *   reason from REPORT_REASONS
 * @returns {Promise<{ ok: true }>}
 */
export function reportContent({ targetType, targetId, reason, note }) {
  return apiRequest('POST', '/v1/reports', {
    body: note ? { targetType, targetId, reason, note } : { targetType, targetId, reason },
  })
}

/**
 * Admins: reported loot and businesses with open reports, most reported first.
 * @returns {Promise<{ items: import('./models.js').ReportedItem[] }>}
 */
export function getReportQueue() {
  return apiRequest('GET', '/v1/admin/reports')
}

/**
 * Admins: closes the open reports on one loot, business or review (REPORT_ACTIONS). Loot and reviews:
 * `hide` keeps it hidden, `dismiss` shows it again. Business: `actioned` (handled outside the app) or `dismiss`.
 * @param {{ targetType: 'loot' | 'business' | 'review', targetId: string, action: string }} req
 * @returns {Promise<{ ok: true }>}
 */
export function resolveReports({ targetType, targetId, action }) {
  return apiRequest('POST', '/v1/admin/reports/resolve', { body: { targetType, targetId, action } })
}

/**
 * Admins: businesses waiting for verification, oldest request first.
 * @returns {Promise<{ items: import('./models.js').VerificationRequest[] }>}
 */
export function getVerificationQueue() {
  return apiRequest('GET', '/v1/admin/verifications')
}

/**
 * Admins: approves or rejects a business's verification request. A rejection needs a reason.
 * @param {{ businessId: string, action: 'approve' | 'reject', reason?: string }} req
 */
export function reviewVerification({ businessId, action, reason }) {
  return apiRequest('POST', `/v1/admin/verifications/${pathParam(businessId)}`, {
    body: reason ? { action, reason } : { action },
  })
}
