# PLAN — Launch Loot

Every feature step (TODO phases 1 and 3–5) is built in the API, the Android app and the website; the
website has the same business tools as the app (decided 2026-12-08). What's left needs the company's
accounts: WhatsApp, Play Console, Firebase, a domain, then the hosts (TODO step 0 and phase 2).

## Order and why

1. **Accounts first.** WhatsApp template approval, Play review and the Play closed test (12 testers ×
   14 days for personal developer accounts) take calendar time, so start them before anything else.
2. **Deploy** in DEPLOY.md's order: Atlas + Redis + API, then the website, then the EAS build.
3. **Play internal test, then the closed test.** Optional services (R2, Razorpay, Rekognition, Stream,
   Voyage) can be switched on at any point: each is off until its keys are set.

## Design rules

- Loot embeds a GeoJSON `location` point (copied from the branch) with a `2dsphere` index.
- Counters live on the loot (`$inc`). Saves, claims and redemptions have a dated record each; views and
  shares are also counted per loot per half hour (`loot_activity`, TTL ~13 months) for analytics.
- Trending = decaying points in `trendingScore` on the loot: engagement `$inc`s it, a BullMQ job decays it
  (half-life 3 h) and sets `active ⇄ trending`. Not Redis sorted sets: every engagement already writes the
  loot, so a second store added nothing. Boost multiplier capped at 1.3; no single signal dominates.
- Expiry = delayed BullMQ job at `expiryAt` + a sweeper. Never a TTL index on loot (we archive, not delete).
- Unique `{userId, lootId}` indexes on saves and claims; OTPs and refresh tokens stored hashed.
- Recommendations: Voyage embeddings scored exactly over `$geoNear` results; Atlas Vector Search only if
  they go city-wide.

## Open questions

- Email OTP (SES) from the old backend was not carried over: confirm whether it's needed.
- npm workspaces for now; pnpm + Turborepo only if installs or CI get slow.
