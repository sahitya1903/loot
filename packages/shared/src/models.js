// Loot domain model: enum values (used for validation on both sides) and JSDoc
// shapes of what the API returns. Timestamps are ISO-8601 strings.

export const ACCOUNT_TYPES = ['personal', 'professional']

export const LOOT_STATUSES = ['draft', 'active', 'trending', 'expiring', 'expired', 'archived']

export const LOOT_TYPES = ['deal', 'drop', 'experience', 'flash', 'opportunity']

export const REDEMPTION_TYPES = ['in_store', 'online_code', 'first_come', 'none']

export const LOOT_CATEGORIES = [
  'food_drink',
  'nightlife',
  'retail',
  'wellness',
  'entertainment',
  'services',
  'experiences',
  'flash_commerce',
  'creator',
  'other',
]

export const BUSINESS_CATEGORIES = [
  'cafe',
  'restaurant',
  'bar_club',
  'retail_store',
  'salon_spa',
  'gym_studio',
  'venue',
  'service_provider',
  'creator',
  'other',
]

export const FEED_SOURCES = [
  'nearby',
  'following',
  'trending',
  'fresh',
  'business',
  'search',
  'detail',
  'notification',
  'similar',
]

export const SHARE_CHANNELS = ['native', 'whatsapp', 'copy_link', 'other']

export const LOOT_ALERT_TYPES = [
  'new_loot_nearby',
  'loot_ending_soon',
  'trending_near_you',
  'followed_business_drop',
  'claim_velocity',
  'redemption_reminder',
]

/** Devices that can register for push notifications: the app (through Expo) and browsers (Web Push). */
export const PUSH_PLATFORMS = ['android', 'ios', 'web']

/** Radius choices for "new loot near you" alerts, in km. Hyperlocal on purpose. */
export const NEARBY_ALERT_RADII_KM = [1, 2, 5]

/** Boost multipliers are capped so paid reach never dominates ranking. */
export const MAX_BOOST_MULTIPLIER = 1.3

// ---------------------------------------------------------------- plans & boosts
// Businesses pay on the website (Razorpay). Prices are PLACEHOLDERS until the company sets them;
// amounts are in paise (₹1 = 100 paise), as Razorpay takes them.

/** One-off boosts for one live loot: ranked ×MAX_BOOST_MULTIPLIER for this long. */
export const BOOST_PACKS = [
  { productId: 'boost_6h', label: '6 hours', hours: 6, pricePaise: 4_900 },
  { productId: 'boost_24h', label: '24 hours', hours: 24, pricePaise: 14_900 },
  { productId: 'boost_3d', label: '3 days', hours: 72, pricePaise: 34_900 },
]

/** Prepaid Pro: no auto-renew. Buying again adds the time to what's left. */
export const PRO_PLANS = [
  { productId: 'pro_month', label: 'Pro for a month', months: 1, pricePaise: 49_900 },
  { productId: 'pro_year', label: 'Pro for a year', months: 12, pricePaise: 499_900 },
]

export const PRODUCT_IDS = [...BOOST_PACKS, ...PRO_PLANS].map((p) => p.productId)

/**
 * Whether a boost pack can be bought for a loot: it must still have at least ¾ of the pack's length
 * left. A boost never outlasts its loot, so it may end up to a quarter early.
 */
export function boostFits(pack, expiryAt, now = Date.now()) {
  return new Date(expiryAt).getTime() - now >= pack.hours * 3_600_000 * 0.75
}

/** A boost credit (Pro includes some each month) boosts one loot for this long, or until it ends. */
export const BOOST_CREDIT_HOURS = 24

/** What each plan allows; null means no limit. */
export const PLAN_LIMITS = {
  free: { branches: 1, liveLoot: 3, analyticsDays: 7, boostCreditsPerMonth: 0 },
  pro: { branches: 10, liveLoot: null, analyticsDays: 90, boostCreditsPerMonth: 2 },
}

/**
 * A product by id, with its kind.
 * @returns {({ kind: 'boost' | 'pro', productId: string, label: string, pricePaise: number, hours?: number, months?: number }) | null}
 */
export function findProduct(productId) {
  const boost = BOOST_PACKS.find((p) => p.productId === productId)
  if (boost) return { kind: 'boost', ...boost }
  const plan = PRO_PLANS.find((p) => p.productId === productId)
  return plan ? { kind: 'pro', ...plan } : null
}

/** 'pro' while `proUntil` is in the future, else 'free'. */
export function planTier(proUntil, now = Date.now()) {
  return proUntil && new Date(proUntil).getTime() > now ? 'pro' : 'free'
}

/** Paise → "₹149", "₹4,999", "₹1,49,999.50" (Indian digit grouping). */
export function formatRupees(paise) {
  const rupees = Math.floor(paise / 100)
  const rest = paise % 100
  const digits = String(rupees)
  const grouped =
    digits.length > 3 ? `${digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${digits.slice(-3)}` : digits
  return `₹${grouped}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`
}

// ---------------------------------------------------------------- reports and search

/** What can be reported. */
export const REPORT_TARGETS = ['loot', 'business', 'review']

/** Why someone reports a loot or a business. */
export const REPORT_REASONS = ['misleading', 'scam', 'offensive', 'prohibited', 'spam', 'other']

/**
 * Open reports from different people that hide a live loot or a review until an admin looks at it.
 * Businesses are never hidden automatically.
 */
export const REPORT_HIDE_THRESHOLD = 3

/** What an admin can do with a reported loot or business. */
export const REPORT_ACTIONS = {
  // dismiss also shows a hidden loot again
  loot: ['hide', 'dismiss'],
  business: ['actioned', 'dismiss'],
  review: ['hide', 'dismiss'],
}

/** Shortest search text the API accepts. */
export const SEARCH_MIN_LENGTH = 2

/**
 * Map tiles for the map views: OpenFreeMap's dark style, free with no key or account (it asks for the
 * OpenStreetMap attribution the map shows). The apps can point at another MapLibre style by env.
 */
export const DEFAULT_MAP_STYLE_URL = 'https://tiles.openfreemap.org/styles/dark'

// ---------------------------------------------------------------- reviews

/** Longest review text. Hunters who redeemed loot at a business may review it, once. */
export const REVIEW_MAX_LENGTH = 1000

/** "4.3" for an average rating; null (no reviews) stays null. */
export function formatRating(average) {
  return average == null ? null : average.toFixed(1)
}

// ---------------------------------------------------------------- verification

/**
 * Registration numbers a business can be verified with. An admin checks the number on the government
 * portal; no document is uploaded (uploads are public).
 */
export const REGISTRATION_TYPES = ['gstin', 'udyam', 'shop_licence', 'fssai']

/** A business's verification, as its owner sees it. */
export const VERIFICATION_STATUSES = ['unverified', 'pending', 'verified', 'rejected']

// ---------------------------------------------------------------- display labels

const REPORT_REASON_LABELS = {
  misleading: 'Misleading offer',
  scam: 'Scam or fraud',
  offensive: 'Offensive or inappropriate',
  prohibited: 'Prohibited item or service',
  spam: 'Spam',
  other: 'Something else',
}

export function reportReasonLabel(value) {
  return REPORT_REASON_LABELS[value] ?? value
}

const REGISTRATION_TYPE_LABELS = {
  gstin: 'GSTIN',
  udyam: 'Udyam registration',
  shop_licence: 'Shop and establishment licence',
  fssai: 'FSSAI licence',
}

export function registrationTypeLabel(value) {
  return REGISTRATION_TYPE_LABELS[value] ?? value
}

const CATEGORY_LABELS = {
  food_drink: 'Food & drink',
  nightlife: 'Nightlife',
  retail: 'Retail',
  wellness: 'Wellness',
  entertainment: 'Entertainment',
  services: 'Services',
  experiences: 'Experiences',
  flash_commerce: 'Flash sales',
  creator: 'Creators',
  other: 'Other',
  cafe: 'Café',
  restaurant: 'Restaurant',
  bar_club: 'Bar or club',
  retail_store: 'Retail store',
  salon_spa: 'Salon or spa',
  gym_studio: 'Gym or studio',
  venue: 'Venue',
  service_provider: 'Services',
}

/** Label for a loot or business category (they share one table). */
export function categoryLabel(value) {
  return CATEGORY_LABELS[value] ?? value
}

const STATUS_LABELS = {
  draft: 'Draft',
  active: 'Live',
  trending: 'Trending',
  expiring: 'Ending soon',
  expired: 'Expired',
  archived: 'Archived',
}

export function statusLabel(value) {
  return STATUS_LABELS[value] ?? value
}

/** "₹1,200", "Free", or null when there's no price. */
export function formatPrice(amount, currency = 'INR') {
  if (amount == null) return null
  if (amount === 0) return 'Free'
  return currency === 'INR' ? `₹${amount.toLocaleString('en-IN')}` : `${currency} ${amount}`
}

/** "Only 3 left", "40 left", "Sold out", or null when stock is unlimited. */
export function stockLabel(remaining) {
  if (remaining == null) return null
  if (remaining === 0) return 'Sold out'
  return remaining <= 5 ? `Only ${remaining} left` : `${remaining} left`
}

/**
 * @typedef {object} AppUser
 * @property {string} userId
 * @property {string} phoneNumber
 * @property {string} name
 * @property {string | null} username
 * @property {string} profilePicture
 * @property {string} about
 * @property {'personal' | 'professional'} accountType
 * @property {string | null} businessId set when accountType is 'professional'
 * @property {number} followingCount
 * @property {number} savesCount
 * @property {number} claimsCount
 * @property {string | null} serviceCity
 * @property {string[]} interests
 * @property {NearbyAlerts | null} nearbyAlerts set when "new loot near you" alerts are on
 * @property {boolean} isAdmin can review reports (set with apps/api's `npm run admin`)
 * @property {string} createdAt
 * @property {string} updatedAt
 */

/**
 * The area a user gets "new loot near you" alerts for. The API keeps the point to about 100 m.
 * @typedef {object} NearbyAlerts
 * @property {number} latitude
 * @property {number} longitude
 * @property {number} radiusKm one of NEARBY_ALERT_RADII_KM
 */

/**
 * @typedef {object} BranchLocation
 * @property {string} branchId
 * @property {string} name
 * @property {string} address
 * @property {number} latitude
 * @property {number} longitude
 * @property {string} geoHash
 * @property {string} [hours]
 * @property {string} [phone]
 */

/**
 * @typedef {object} Business
 * @property {string} businessId
 * @property {string} ownerUserId
 * @property {string} businessName
 * @property {string} username unique @-handle
 * @property {string} category one of BUSINESS_CATEGORIES
 * @property {string} [logo]
 * @property {string} [banner]
 * @property {string} [about]
 * @property {boolean} verified
 * @property {string} [verifiedAt]
 * @property {BranchLocation[]} branchLocations
 * @property {number} followersCount
 * @property {number} lootCount active + trending + expiring
 * @property {number} totalClaimsCount
 * @property {string} createdAt
 * @property {string} updatedAt
 * @property {{ average: number | null, count: number }} rating from visible reviews; average 1–5, null with none
 * @property {Verification} [verification] only on the owner's own business (GET /v1/businesses/me)
 */

/**
 * @typedef {object} Review
 * @property {string} reviewId
 * @property {string} businessId
 * @property {number} rating 1–5
 * @property {string} text may be empty
 * @property {{ userId: string, name: string, username: string | null, profilePicture: string }} author
 * @property {string | null} hiddenAt set when reports hid it (only its author sees it then)
 * @property {string} createdAt
 * @property {string} updatedAt
 */

/**
 * GET /v1/businesses/:id/reviews
 * @typedef {Page<Review> & { mine: Review | null, canReview: boolean }} ReviewPage
 */

/**
 * A loot's video. Until Stream has encoded it only `status` is set; play it only when `ready`.
 * @typedef {object} LootVideo
 * @property {'processing' | 'ready' | 'failed'} status
 * @property {string | null} hlsUrl HLS manifest (the app plays it with expo-video)
 * @property {string | null} iframeUrl Stream's player (the website embeds it)
 * @property {string | null} thumbnailUrl
 * @property {number | null} durationSeconds
 */

/**
 * @typedef {object} Verification
 * @property {string} status one of VERIFICATION_STATUSES
 * @property {string | null} registrationType one of REGISTRATION_TYPES
 * @property {string | null} registrationNumber
 * @property {string | null} note
 * @property {string | null} requestedAt
 * @property {string | null} reviewedAt
 * @property {string | null} rejectReason why an admin rejected the last request
 */

/**
 * A business waiting for verification, in the admin queue (GET /v1/admin/verifications).
 * @typedef {object} VerificationRequest
 * @property {string} businessId
 * @property {string} businessName
 * @property {string} username
 * @property {string} category
 * @property {string | null} logo
 * @property {string[]} addresses its branches' addresses
 * @property {string} registrationType
 * @property {string} registrationNumber
 * @property {string | null} note
 * @property {string} requestedAt
 * @property {string} createdAt when the business joined
 */

/** Live statuses: visible in feeds and claimable until expiryAt. */
export const LIVE_LOOT_STATUSES = ['active', 'trending', 'expiring']

/**
 * Whether its business can still edit a loot: drafts, and live loot before its expiry.
 * @param {{ status: string, expiryAt: string | Date }} loot
 */
export function isLootEditable(loot, now = Date.now()) {
  if (loot.status === 'draft') return true
  return LIVE_LOOT_STATUSES.includes(loot.status) && new Date(loot.expiryAt).getTime() > now
}

/** A live loot switches to `expiring` this long before expiryAt. */
/** Periods the analytics screens offer, in days. */
export const ANALYTICS_RANGES = [7, 30, 90]

/** Analytics days are calendar days here unless the client sends its own time zone. */
export const DEFAULT_TIME_ZONE = 'Asia/Kolkata'

/** "12%" (claims per view, redemptions per claim…), or null when there's nothing to divide by. */
export function ratePercent(part, whole) {
  if (!whole) return null
  const rate = (part / whole) * 100
  return `${rate >= 10 ? Math.round(rate) : Number(rate.toFixed(1))}%`
}

/** 940, "1.2K", "12K", "3.4M": counts on tiles and axes. */
export function compactNumber(n) {
  if (n < 1000) return String(n)
  const short = (value, unit) => `${value < 10 ? Number(value.toFixed(1)) : Math.round(value)}${unit}`
  // 999,999 would round to "1000K".
  return Math.round(n / 1000) < 1000 ? short(n / 1000, 'K') : short(n / 1_000_000, 'M')
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "2026-12-03" (an analytics day) → "3 Dec". */
export function dayLabel(date) {
  const [, month, day] = date.split('-').map(Number)
  return `${day} ${MONTHS[month - 1]}`
}

/**
 * Clean y-axis ticks from 0 for counts up to `max`: `count` equal whole-number steps of 1, 2, 2.5
 * or 5 × 10ⁿ (0, 25, 50, 75, 100). The last tick is the top of the axis.
 */
export function axisTicks(max, count = 4) {
  const rough = Math.max(1, max / count)
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => Number.isInteger(s) && s >= rough)
  return Array.from({ length: count + 1 }, (_, i) => i * step)
}

export const ENDING_SOON_MS = 2 * 3600_000

/**
 * @typedef {object} LootMedia
 * @property {string} url
 * @property {string} [thumbnailUrl]
 * @property {'image' | 'video'} mediaType
 */

/**
 * The signed-in user's relationship to a loot. Absent when signed out.
 * @typedef {object} LootViewerState
 * @property {boolean} saved
 * @property {boolean} claimed
 * @property {boolean} owned the loot belongs to the viewer's own business (they can't claim it)
 */

/**
 * Offer and stock fields carried by both Loot and LootFeedItem.
 * @typedef {object} LootOffer
 * @property {string | null} offerText e.g. "Buy 1 Get 1"
 * @property {number | null} originalPrice in `currency`
 * @property {number | null} offerPrice
 * @property {string} currency ISO 4217, "INR"
 * @property {number | null} totalQuantity null = unlimited
 * @property {number | null} remainingQuantity null = unlimited
 */

/**
 * @typedef {LootOffer & object} Loot
 * @property {string} id
 * @property {string} businessId
 * @property {string} branchId
 * @property {{ businessId: string, businessName: string, username: string, category: string, logo: string | null, verified: boolean }} business
 * @property {string} title
 * @property {string} description
 * @property {LootMedia[]} media
 * @property {string} category one of LOOT_CATEGORIES
 * @property {string[]} tags
 * @property {string | null} terms
 * @property {{ name: string, address: string }} location the branch
 * @property {number} latitude
 * @property {number} longitude
 * @property {string} geoHash
 * @property {number} visibilityRadiusKm
 * @property {string} status one of LOOT_STATUSES
 * @property {string} lootType one of LOOT_TYPES
 * @property {string} redemptionType one of REDEMPTION_TYPES
 * @property {{ hours?: string, phone?: string }} outletInfo
 * @property {string} createdAt
 * @property {string} updatedAt
 * @property {string | null} publishedAt
 * @property {string} expiryAt single expiry, never start/end pairs
 * @property {number} viewCount
 * @property {number} saveCount
 * @property {number} claimCount
 * @property {number} redeemedCount
 * @property {number} shareCount
 * @property {number} trendingScore
 * @property {{ active: boolean, multiplier: number, startedAt: string, endsAt: string } | null} boost set while
 *   a paid boost or boost credit is running (cards show it as "Promoted")
 * @property {string | null} hiddenAt set while reports keep it hidden; only its business can open it then
 * @property {LootVideo | null} video one short clip besides the photos (Cloudflare Stream)
 * @property {LootViewerState} [viewer]
 */

/**
 * One reported loot, business or review in the admin queue (GET /v1/admin/reports), with its open reports.
 * @typedef {object} ReportedItem
 * @property {'loot' | 'business' | 'review'} targetType
 * @property {string} targetId
 * @property {string} title the loot's title, the business's name, or a review's stars and author
 * @property {string | null} imageUrl
 * @property {string | null} businessName set for loot and reviews
 * @property {string | null} businessId set for reviews, to link to the business page
 * @property {string | null} description the loot's offer and description, the business's about text, or the review
 * @property {string | null} hiddenAt set for loot and reviews hidden by reports
 * @property {number} openReports
 * @property {{ reason: string, note: string | null, createdAt: string }[]} reports newest first, at most 10
 * @property {string} lastReportedAt
 */

/**
 * The signed-in business's plan, from GET /v1/businesses/me/billing.
 * @typedef {object} Billing
 * @property {'free' | 'pro'} tier
 * @property {string | null} proUntil Pro is prepaid: it ends then unless bought again
 * @property {{ branches: number, liveLoot: number | null, analyticsDays: number, boostCreditsPerMonth: number }} limits
 * @property {number} boostCredits unused credits this month (they don't roll over)
 * @property {string | null} creditsResetAt when the next month's credits arrive (while Pro)
 * @property {number} liveLoot live loot right now
 * @property {number} branches
 * @property {{ enabled: boolean, keyId: string | null }} checkout whether payments are set up on the API
 * @property {Payment[]} payments the most recent, newest first
 */

/**
 * @typedef {object} Payment
 * @property {string} paymentId
 * @property {string} productId
 * @property {string} label
 * @property {number} amountPaise
 * @property {'created' | 'paid'} status created: checkout opened but not (yet) paid
 * @property {string | null} lootId for boosts
 * @property {string} createdAt
 * @property {string | null} paidAt
 */

/**
 * What Razorpay Checkout needs to open, from POST /v1/businesses/me/checkout.
 * @typedef {object} CheckoutOrder
 * @property {string} keyId
 * @property {string} orderId
 * @property {number} amountPaise
 * @property {string} currency
 * @property {string} description
 */

/**
 * Slim shape returned by feed and list endpoints.
 * @typedef {LootOffer & object} LootFeedItem
 * @property {string} id
 * @property {string} businessId
 * @property {string} businessName
 * @property {string} businessUsername
 * @property {boolean} businessVerified
 * @property {string | null} businessLogo
 * @property {string} branchName
 * @property {string} title
 * @property {string | null} thumbnailUrl
 * @property {string | null} primaryMediaUrl
 * @property {'image' | 'video'} primaryMediaType
 * @property {string} category
 * @property {string} status
 * @property {string} expiryAt
 * @property {string} createdAt
 * @property {number} latitude
 * @property {number} longitude
 * @property {number | null} distanceKm null outside location-based feeds
 * @property {number} claimCount
 * @property {number} saveCount
 * @property {number} trendingScore
 * @property {string | null} hiddenAt set while reports keep it hidden (only in its business's own lists)
 * @property {LootViewerState} [viewer]
 */

/**
 * Engagement counts for one period (analytics). `saves` counts saves still standing.
 * @typedef {object} EngagementCounts
 * @property {number} views
 * @property {number} saves
 * @property {number} claims
 * @property {number} redemptions
 * @property {number} shares
 */

/**
 * A business's analytics for the last `days` calendar days in `timeZone` (today so far included).
 * @typedef {object} BusinessAnalytics
 * @property {number} days
 * @property {string} timeZone
 * @property {EngagementCounts} totals the sum of `daily`
 * @property {Array<EngagementCounts & { date: string }>} daily oldest first; `date` is YYYY-MM-DD
 * @property {Array<EngagementCounts & { lootId: string, title: string, status: string }>} topLoot
 *   the most claimed loot in the period (then most viewed), at most 5
 * @property {EngagementCounts & { liveLoot: number }} lifetime every loot's own counters, from
 *   before daily tracking started too
 */

/**
 * Live counters pushed over Socket.io (event `loot:counters`, room `loot:<id>`).
 * @typedef {object} LootCounters
 * @property {string} lootId
 * @property {string} status
 * @property {number} claimCount
 * @property {number} saveCount
 * @property {number | null} remainingQuantity
 */

/**
 * @typedef {object} Redemption
 * @property {string} redemptionId
 * @property {string} userId
 * @property {string} lootId
 * @property {string} businessId
 * @property {string} [branchId]
 * @property {string} redemptionType
 * @property {string} code e.g. "LOOT-7Q3XAB" — the business types or scans this to redeem
 * @property {string} qrPayload what a QR code for this redemption encodes
 * @property {'issued' | 'used' | 'expired'} status `expired` is derived: issued and past expiresAt
 * @property {string} issuedAt
 * @property {string} expiresAt
 * @property {string | null} usedAt
 */

/**
 * @typedef {object} LootAlert
 * @property {string} alertId
 * @property {string} type one of LOOT_ALERT_TYPES
 * @property {string} title
 * @property {string} body
 * @property {string | null} lootId
 * @property {string | null} businessId
 * @property {string | null} imageUrl
 * @property {string} createdAt
 * @property {string | null} readAt
 */

/**
 * GET /v1/me/alerts: a page of the inbox, newest first.
 * @typedef {Page<LootAlert> & { unreadCount: number }} LootAlertPage
 */

/**
 * Cursor-paginated list response.
 * @template T
 * @typedef {object} Page
 * @property {T[]} items
 * @property {string | null} cursor pass back to get the next page; null at the end
 */
