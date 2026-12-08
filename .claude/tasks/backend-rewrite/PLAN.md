# PLAN — Rewrite Loot backend as a self-written API

Decided 2026-09-30: replace the Firebase backend (`Backend/`) with a self-written
API. Since then: the API is plain JavaScript (the whole repo dropped TypeScript), and
`Backend/` plus every Firebase dependency in the clients are gone. Clients stay Next.js (web) + Expo (Android). Product rules in the root
`CLAUDE.md` (vocabulary, account model, lifecycle, ranking pillars) do not change.

## Target stack

| Layer | Pick |
|---|---|
| API | `apps/api` — Node.js + Express 5 (JavaScript ESM), zod validation, pino logging |
| Database | MongoDB Atlas (Singapore, next to the API host): `2dsphere` geo; recommendations use Voyage embeddings scored exactly over `$geoNear` results (Atlas Vector Search only if they go city-wide) |
| Data access | Mongoose |
| Cache / counters / rate limits | Redis (ioredis) |
| Jobs | BullMQ (loot lifecycle, trending decay, alert fan-out) |
| Real-time | Socket.io + Redis adapter (rooms per loot and per geohash cell) |
| Auth | WhatsApp Cloud API OTP → JWT access token (15 min, `jose`) + rotating refresh tokens with reuse detection |
| Media | Cloudflare Stream (video, HLS) + R2/Images (images), direct upload from clients |
| Moderation | AWS Rekognition |
| Push | `expo-notifications` in the app; the API sends through Expo's push service (FCM/APNs behind it) |
| Payments | Razorpay (orders, prepaid Pro plans, verified webhooks; website checkout only) |
| Hosting | Railway/Render to start → AWS ap-south-1 later |
| Tests | Vitest + Supertest + mongodb-memory-server + ioredis-mock |
| Monitoring | Sentry, PostHog |

## Phases

**0. Foundations (this session)** — plan, updated tech-stack PDF, `apps/api` scaffold:
config, logging, Mongo + Redis connections, error handling, health check, the full
OTP → JWT → refresh auth flow, account-type guard, tests.

**1. Core API** — users/profile, businesses + branches, loot CRUD with media upload,
Nearby feed (`$geoNear` → filter → score → cursor page), Following/Trending/Fresh feeds,
save/claim/redemption (unique indexes), lifecycle jobs, trending decay, push alerts,
Socket.io real-time.

**2. Clients** — ~~REST client in `@loot/shared`~~, ~~web auth off Firebase~~, ~~the Android MVP
against the new API~~ and ~~shared request schemas (zod)~~ are done; the web pages still need
moving onto the endpoints that now exist.

**3. Business & money** — Razorpay boosts + pro subscriptions, analytics (time-series
events collection), moderation queue, reports.

**4. Launch** — CI (GitHub Actions), deploy. No old data is migrated: the Firestore/Neon
data was unreachable and has been deleted, so MongoDB starts empty.

## Key design rules

- Loot documents embed a GeoJSON `location` point (copied from the branch) with a `2dsphere` index.
- Counters live on documents (`$inc`); raw engagement events go to a time-series collection.
- Trending = decaying engagement points kept in `trendingScore` on the loot itself: engagement `$inc`s it and a
  BullMQ job decays it (half-life 3 h) and sets `active ⇄ trending`. Not Redis sorted sets — every engagement
  already writes the loot, so a second store added nothing (decided 2026-11-03). No single signal dominates;
  boost multiplier capped at 1.3.
- Expiry = delayed BullMQ job at `expiryAt` + periodic sweeper. Never a TTL index on loot (we archive, not delete).
- Unique indexes on `{userId, lootId}` for saves and claims.
- Only `professional` accounts create/manage loot — enforced by `requireAccountType` middleware.
- OTPs and refresh tokens are stored hashed; OTP sends are rate-limited per phone and IP.

## Open questions / notes

- ~~`@loot/shared` can't be imported by the API~~ — resolved: shared is plain JS ESM
  with `.js` import extensions, so Node, Next and Metro all load it as-is (no build step).
- Repo stays on npm workspaces for now; pnpm + Turborepo is optional, decide in phase 4.
- Email OTP (SES) from the old backend is not carried over yet — confirm whether it's still needed.
