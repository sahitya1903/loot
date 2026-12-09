# CLAUDE.md — Loot

Guidance for Claude Code when working in this repository.

## What Loot is

**Loot is a hyperlocal real-time discovery platform.** Businesses post **loot** (offers, opportunities, drops) and nearby users discover them in a real-time, urgency-driven feed.

> Primary user goal — *"What exciting thing is happening around me right now?"*
> Primary business goal — *"Get nearby people to discover and convert on my loot."*

Mental model: Instagram Reels discovery + TikTok For You + live local pulse.

**Loot is NOT:** Eventbrite, Meetup, a calendar, a ticketing platform, a static catalog, or a search-heavy directory.

## Forbidden vocabulary & concepts

This repo started as a different product (an event/photo-sharing app). Migration debt is real — when you see any of these, treat it as a bug to fix, not a pattern to follow:

| Do not use | Use instead |
|---|---|
| `event`, `events`, `Event`, `Events` | `loot`, `loots`, `Loot`, `Loots` |
| `organizer`, `host`, `creator` (of content) | `business` |
| `attendee`, `participant` | `user` (or `hunter` in user-facing copy) |
| `RSVP`, `interested`, `going` | `claim`, `saved` |
| `ticket`, `ticket tier`, `seat` | `redemption` |
| `event_feed`, `event_explore`, `event_details`, `event_media`, `event_notification`, `event_expiry`, `event_category` | `loot_feed`, `nearby_loot`, `loot_details`, `loot_media`, `loot_alert`, `loot_expiry`, `loot_category` |

**Concepts to delete entirely** (not rename — they don't fit Loot):
- attendee/participant lists
- multi-day event spans, schedule blocks, start+end datetime pairs (use `expiryAt` only)
- ticket tiers, seat assignment, check-in
- invite-only whitelisting / RSVP coordination

## Architectural pillars

Loot architecture optimizes for, in order:

1. **Real-time feed systems** — Nearby, Following, Trending, Fresh
2. **Geospatial discovery** — geoHash, radius filters, distance ranking, clustering, locality
3. **Ranking & recommendation** — distance, freshness, engagement velocity, saves, claims, shares, completion rate, follow & category affinity
4. **Engagement velocity & urgency** — expiry countdowns, ending-soon, trending boosts, auto-archive
5. **Media-first mobile-native UX** — immersive, vertical scroll, swipe, dark/high-contrast, energetic

Do **not** optimize for: scheduling, attendee coordination, ticket management, event logistics, static catalogs.

Do **not** let any single signal dominate ranking (no follower-count-only or paid-boost-only feeds).

## Account model — strict separation

Two account types. They are not interchangeable.

**Personal accounts (consumer):** follow businesses, save loot, claim loot, react, share, review. **Cannot create loot.**

**Professional accounts (business):** create & manage loot, access analytics, manage branches/outlets, boost loot. Onboarding requires business category, verification, operating locations, branding assets. UI distinguishes pro accounts visually from personal.

## Loot lifecycle

`draft → active → trending → expiring → expired → archived`

Urgency is a first-class concern: feed ranking, notifications, UI badges, and recommendations all consume lifecycle state.

## Repo structure

```
/apps/api          The backend — Node.js + Express 5 (JavaScript ESM), MongoDB (Mongoose), Redis,
                   zod validation, jose JWT auth. Tests: Vitest + Supertest + mongodb-memory-server;
                   k6 load test in load/ (claim race, Nearby feed latency)
/apps/web          Next.js 16 App Router — landing, share-link pages, business dashboard
                   (JavaScript/JSX, Tailwind 4, Radix, TanStack Query, Zustand)
/apps/mobile       Expo (React Native) — the consumer feed app
/packages/shared   @loot/shared — framework-free REST client for apps/api, domain constants +
                   JSDoc model shapes, query keys, geo + ranking helpers
```

**JavaScript only.** The whole repo is plain JavaScript (ESM; `.jsx` for files containing JSX).
Do not add TypeScript files or `tsconfig.json`. Document shapes with JSDoc (`@typedef`, `@param`)
where it helps; validate data at runtime with zod in the API.

**Keep the codebase small.** Don't give a small function or component its own file when one other file uses
it: put it in that file. No barrel `index.js` files that only re-export. Delete code nothing imports.

**apps/api is the only backend.** There is no Firebase (no Auth, Firestore, Functions or Storage);
the old `Backend/` Firebase project was deleted and lives only in git history.

npm workspaces: run `npm install` once at the repo root (covers `apps/*` and `packages/*`).
Run the API with `npm run api` after copying `apps/api/.env.example` to `apps/api/.env` (needs MongoDB + Redis);
`npm run seed` loads demo businesses and loot around Bengaluru.
Root scripts: `npm run lint`, `npm test` run across every workspace.

Domain code more than one app needs (API calls, enum constants, query keys, geo/ranking helpers)
goes in `packages/shared`, never duplicated into an app. It must stay React-, DOM- and Node-built-in-free
(only `fetch`, `FormData` and ES globals) and use explicit `.js` extensions on relative imports so Node can load it.
Each app calls `configureLootClient({ baseUrl, tokenStore })` once at startup; every API function in
`@loot/shared/api` maps to a REST endpoint under `/v1` that apps/api implements: add a client function in the
same change as its endpoint, not before.

Production setup is in `DEPLOY.md`. The API ships as a Docker image built from the repo root
(`docker build -f apps/api/Dockerfile .`); if you add a workspace, copy its `package.json` in that Dockerfile.

`apps/web/` has its own `CLAUDE.md`; `apps/mobile/` has `CLAUDE.md` + `AGENTS.md`. `README.md` covers how to
run everything and the current project status. The launch plan and checklist live in `.claude/tasks/launch/`.

## Infrastructure

In use:
- MongoDB — primary database (Atlas, Singapore region in production, next to the API); `2dsphere` indexes for geo
- Redis — rate limits, the BullMQ queue and the Socket.io adapter
- BullMQ — loot lifecycle jobs: delayed ending-soon and expiry jobs, a one-minute sweeper, a five-minute
  trending job that decays `trendingScore` and moves loot between `active` and `trending`, an hourly
  `media-cleanup` (`uploads/cleanup.js`: unused photos via `Upload` records, Stream videos of loot that ended 30 days
  ago) and, with `VOYAGE_API_KEY`, a one-minute `embeddings` job (`loot/embeddings.js`). The API process runs
  the jobs unless `RUN_JOBS=false`; then `apps/api/src/worker.js` (same image) does. Both start from
  `src/runtime.js`. The worker publishes Socket.io updates through the Redis adapter without serving HTTP, so
  job code must not assume it runs in the API process
- BullMQ `loot-alerts` queue — alert fan-out: follow drops, new loot near you (opt-in areas on users, a `$geoNear`
  over them), ending-soon and redemption reminders, written to an inbox (`GET /v1/me/alerts`) and pushed through
  Expo's push service (Android delivery via FCM credentials held by EAS) and, to browsers, Web Push (`web-push`, VAPID
  keys; the website's service worker is `apps/web/public/sw.js`)
- Socket.io — live loot counters, new-loot-nearby announcements and redemption updates; the event contract and the client
  both apps wrap (`createRealtimeClient`, given socket.io-client's `io`) are in `@loot/shared` (`realtime.js`)
- WhatsApp Cloud API — phone OTP delivery (the API issues its own JWT sessions)
- Cloudflare R2 — photo uploads (loot photos, logos, banners; profile pictures for any account): `POST /v1/uploads` signs a PUT URL for one file of a
  stated type and size; clients upload straight to R2 (`uploadPhoto` in `@loot/shared/api`). Without `R2_*` settings,
  development stores uploads on disk and serves them from `/v1/media`; production turns upload off
- Sentry — error reporting in all three apps, on only when a DSN is set (`SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`,
  `EXPO_PUBLIC_SENTRY_DSN`). The API reports whatever its logger logs at error level with an `err`
- Razorpay — boosts and Pro plans (prepaid, no auto-renew; prices and limits are `BOOST_PACKS`, `PRO_PLANS` and
  `PLAN_LIMITS` in `@loot/shared`). Checkout is **website only**: Google Play requires its own billing for digital
  goods sold in an app, so the Android app shows the plan and spends boost credits but must not sell or link to a
  purchase. The API (`modules/payments/`) creates an order, then applies the payment once, from Checkout's signature
  (`POST /v1/businesses/me/checkout/verify`) or the `order.paid` webhook (`/v1/payments/razorpay/webhook`, raw body).
  The API enforces the free plan's limits (live loot, branches, analytics days); without `RAZORPAY_*` checkout is off

- Cloudflare Stream — one video per loot (up to 60 s): `POST /v1/loot/:id/video` makes a direct-upload URL, the
  client posts the file to Stream (`uploadLootVideo`), and Stream's signed webhook (`/v1/media/stream/webhook`, raw
  body) marks it ready (`modules/uploads/stream.js`). Off without `CLOUDFLARE_*`
- AWS Rekognition — automatic photo checks (`modules/reports/photoCheck.js`, BullMQ `photo-checks` queue): each new
  photo of live loot is checked once; a flagged photo hides the loot and files an automatic report for the admin
  queue. Off without `AWS_*`: moderation is then user reports + the admin queue
- Map tiles — MapLibre (`maplibre-gl` on the website, `@maplibre/maplibre-react-native` in the app) on OpenFreeMap's
  free dark style (`DEFAULT_MAP_STYLE_URL`); no key. `*_MAP_STYLE_URL` swaps the provider

Also built: reviews (`modules/reviews/`, only after a redemption; a business's average lives on the business),
business verification (`businesses/verification.routes.js`: the business submits a registration number, an admin
approves it; the badge is `verified`), and personalised Nearby ranking (follow + category affinity, capped so it
can't dominate: `affinityOf` in `@loot/shared/ranking`, mirrored in `feed/score.js`).

- Voyage AI — text embeddings of live loot (voyage-4-lite, 256 dimensions, stored at length 1 on the loot,
  `select: false`; an edit to the text clears it). Used exactly, not through Atlas Vector Search: every query is
  bounded by distance first, so a dot product (`similarityExpression`) over the `$geoNear` candidates scores
  `GET /v1/loot/:id/similar` ("More like this nearby") and the taste part of Nearby affinity. Off without
  `VOYAGE_API_KEY`. Atlas Vector Search / Automated Embedding is the upgrade for city-wide recommendations

## Task continuity

For any multi-step task, write a plan + checklist in `.claude/tasks/<task-slug>/PLAN.md` and `TODO.md`. Mark items `- [x]` immediately when each step completes. When resuming, read the existing plan first and continue from the first unchecked item. Delete the task folder once every item is done — git history keeps it.

## graphify

No knowledge graph is checked in — the old `graphify-out/` graphs were built against the pre-Loot TypeScript code and were deleted. If you use graphify, build a fresh graph from a subfolder (`graphify .`) and trust the current source over it.
