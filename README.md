# Loot

Hyperlocal, real-time discovery: businesses post **loot** (offers, drops, opportunities) and people
nearby find them in an urgency-driven feed. Product rules live in [CLAUDE.md](CLAUDE.md).

## Status

Everything below is built in the API, the Android app and the website, and CI runs lint and every test on each
push. Nothing is deployed yet: the next steps need the company's accounts (WhatsApp, Play Console, Firebase, a
domain, then the hosts). The checklist is [.claude/tasks/launch/TODO.md](.claude/tasks/launch/TODO.md); the
steps are in [DEPLOY.md](DEPLOY.md).

| Area | State |
| --- | --- |
| Feeds, claims, redemption, real-time, alerts + push | ✅ Built |
| Business tools (onboarding, loot, branches, redeem, analytics), app and website | ✅ Built |
| Search, reports + moderation, reviews, verification, map, personalised ranking | ✅ Built |
| Razorpay boosts + Pro plans (website checkout) | ✅ Built; needs Razorpay keys |
| Photo uploads (R2), photo checks (Rekognition), video (Stream), recommendations (Voyage) | ✅ Built; each off until its keys are set |
| Deploy (Atlas, Redis, Railway, Vercel, EAS) and the Play closed test | ⏳ Waiting on company accounts |

**What works today:** sign in with a phone OTP; see live loot near you (GPS or a chosen
area) ranked by distance, freshness, urgency and engagement; save and claim loot and get a one-time
redemption code (QR + text); watch claim counts, stock and "redeemed" update live. Businesses
onboard with a branch, create and publish loot, and redeem customers' codes at the counter.

The Android feed switches between **Nearby**, **Trending** and **Following**; hunters follow a business
from any loot page (business accounts see Nearby and Trending).

**Alerts:** hunters get a push and an entry under the bell on the Feed when a business they follow
drops loot, when loot they saved is about to end, and when a code they claimed is about to expire.
Tapping a push opens the loot. The website lists the same alerts under Notifications.
**New loot near you** is opt-in: on the Alerts screen (app) or Notifications (website) a hunter turns
it on for the feed's location within 1, 2 or 5 km. When loot goes live there, they get an alert, and at
most one push every two hours. Followers of that business get the drop alert instead. The website can
also send the alerts as browser notifications (Web Push, through a service worker) once the hunter
turns them on there.

**Businesses on the website:** the same tools as the app: set up (`/pro/setup`), create loot
(`/pro/create`), edit it (`/pro/edit/<id>`), publish or archive it (`/pro/dashboard`), redeem codes
(`/pro/redeem`), edit the business profile (`/pro/business`) and manage branches (`/pro/branches`).

**Live on both:** the app and the website update stock, claim and save counts and loot status as they
change, offer "new loot nearby" on the feed, and flip a claimed code to *Redeemed* when the business
redeems it. Both use one client from `@loot/shared` (`createRealtimeClient`).

**Sharing:** loot links go to the website's loot page, which anyone can open without signing in and which
shows a preview card in WhatsApp and other apps. The Android app shares them from a loot's Share
button and, once set up (DEPLOY.md §6), opens them itself.

**Analytics:** businesses see views, saves, claims, redemptions and shares for the last 7, 30 or 90 days
(per day in their time zone, with claim and redemption rates and their top loot) on the app's My loot tab
and at `/pro/analytics`. Saves, claims and redemptions come from their own records; views and shares are
also counted per loot per half hour (`loot_activity`, kept about 13 months), so their history starts with this
release.

**Plans and boosts:** a free business can have 3 live loot at a time, 1 branch and 7 days of analytics.
Pro (₹499 a month or ₹4,999 a year, placeholder prices, paid once with no auto-renew) removes the live
loot limit and allows 10 branches, 30 and 90 days of analytics and 2 boost credits a month. A boost
(₹49 for 6 hours, ₹149 for 24 hours, ₹349 for 3 days, or a 24-hour Pro credit) moves one live loot up in
nearby feeds and marks it *Promoted*, and ends when the loot does. Paying happens only on the website
(`/pro/plans`, and *Boost* on `/pro/dashboard`) through Razorpay Checkout. The Android app shows the
plan and spends credits, but sells nothing: Google Play requires its own billing for digital goods sold in
an app. The API confirms a payment from Checkout's signature or Razorpay's `order.paid` webhook,
whichever arrives first.

**Search:** the website's Discover page and the app's search button (Feed header) find live loot near the
feed's location whose title, offer, description, branch or business name contains every word typed
(partial words count), best matches first.

**Reports and moderation:** anyone signed in can report a loot or a business (website and app) for
a reason from a short list. A live loot that 3 different people report is hidden straight away: it leaves
every feed, can't be claimed, and only its business can open it (marked *Hidden after reports* on My loot).
Loot admins review the queue on the website at `/admin/reports` (linked from Settings) and keep a loot hidden
or show it again; business reports are marked handled or dismissed. Make an account an admin with
`npm run admin --workspace=apps/api -- +91…` (it must have signed in once).

**Automatic photo checks:** with AWS keys set, each new photo on live loot goes to AWS Rekognition once; a photo
it flags as explicit, violent, disturbing or hateful hides the loot and adds an *automatic* report to the same
queue. Without the keys it's off.

**Reviews:** a hunter who has redeemed loot at a business can give it 1–5 stars and a short review (website
business page; in the app from the loot screen or *Rate* on a redeemed claim), and change or delete it later.
The business shows its average. Reviews can be reported; 3 reports hide one until an admin decides.

**Business verification:** a business submits a registration number (GSTIN, Udyam, shop licence or FSSAI) from
its business profile. Admins check it on the website at `/admin/verifications` (with lookup links) and verify or
reject it with a reason. Verified businesses show a badge; renaming the business removes it.

**Map:** the website's `/map` (from Nearby) and the app's map button pin the best live loot near the feed's
location on a dark MapLibre map (OpenFreeMap tiles, no key); tapping a pin shows its card. In the app the map
needs a development or EAS build; Expo Go shows a message instead.

**Video:** with Cloudflare Stream set up, a business adds one video of up to 60 seconds to a loot (*Edit loot*,
website and app). Stream encodes it, and the loot page plays it. Without the Stream settings it's off.

**Personalised ranking:** Nearby lifts loot from businesses you follow, categories you've saved or claimed in the
last 30 days and, with recommendations on, offers whose text is like what you saved and claimed, by at most 20%
in all, so distance, freshness and urgency still lead.

**Recommendations:** with a Voyage AI key, every live loot gets a text embedding (voyage-4-lite, 256 numbers,
made by a job within a minute of publishing or editing). Each loot page (website and app) ends with *More like
this nearby*: live loot within 5 km whose text is most like it. Without the key it shows the nearest loot of the
same category. Similarity is computed exactly over the loot near you, not with Atlas Vector Search: every query is
bounded by distance first, which approximate vector search can't filter on.

**Business profiles in the app:** tapping a business name on a loot opens its profile: banner, logo, verified
badge, about, followers, rating (opens reviews), Follow, and its live loot.

**Unused media is deleted:** an hourly job removes uploaded photos nothing shows any more (forms never saved,
replaced logos, removed loot photos, deleted accounts), checking each a day after upload and monthly while in
use, and deletes the Stream video of loot that ended 30 days ago.

## Repo

```
apps/api          Node + Express 5 API — MongoDB (Mongoose), Redis, BullMQ, Socket.io, zod, jose JWT
apps/web          Next.js 16 — landing page, feed pages, business tools, checkout, admin queues
apps/mobile       Expo SDK 58 (React Native, Expo Router) — the Android app
packages/shared   @loot/shared — REST client, zod request schemas, ranking, realtime contract, geo helpers
```

Plain JavaScript (ESM) everywhere, npm workspaces, Node 26+.

## Run it

This section is for local development. To put Loot online, follow [DEPLOY.md](DEPLOY.md).

Install once from the repo root. Use the folder's exact on-disk casing (`loot`, lowercase) or
Next and Metro can't resolve `@loot/shared`. A postinstall step ([scripts/patch-metro.mjs](scripts/patch-metro.mjs))
patches Expo's Metro file watcher so it doesn't mistake files for symlinks on Windows; it warns if an
Expo update changes the code it patches.

`node_modules/@loot/shared` must be a link to `packages/shared` (a junction on Windows). If edits to
`packages/shared` don't show up in the API or web app, it has become a plain copy, for example after
copying `node_modules` between folders: delete `node_modules/@loot` and run `npm install` again.

```bash
npm install
```

### API

Needs MongoDB and Redis, for example:

```bash
docker run -d --name loot-mongo -p 27017:27017 mongo:9
docker run -d --name loot-redis -p 6379:6379 redis:8-alpine
```

```bash
cp apps/api/.env.example apps/api/.env   # fill in JWT_ACCESS_SECRET and OTP_SECRET (32+ chars each)
npm run seed                             # demo businesses + live loot around Bengaluru (re-runnable)
npm run api                              # http://localhost:4000 — /health, /ready; Socket.io on the same port
```

Locally the same process also runs the background jobs (BullMQ): each live loot gets delayed "ending soon"
and "expired" jobs, a sweeper runs every minute to catch anything missed, a trending pass runs every five
minutes, and alerts fan out to followers and nearby hunters. Feeds and claims also check `expiryAt`
directly, so expired loot never shows or sells even if a job is late.

In production the jobs can run in their own process: `npm run worker --workspace=apps/api`
(`node src/worker.js`) with `RUN_JOBS=false` on the API, which then only adds jobs to the queues. The worker
has no HTTP port; its real-time updates reach the API's sockets through Redis.

### Mobile (Android)

**Expo Go** — fastest for development. Start the API first, then:

```bash
npm run mobile   # press `a` for the Android emulator, or scan the QR code with Expo Go on a phone
```

Or start the API and Metro together with `npm run dev:mobile`. It runs in raw mode so Expo keeps its
QR code and key shortcuts, which means API and Metro logs share the terminal without name prefixes.

The app is Android/iOS only and doesn't open in a browser (`w` in Expo does nothing). The browser
version of Loot is the website: `npm run web`, below.

The app calls the API on the machine running Metro, port 4000 (its LAN IP from a phone). On the
Android emulator, `10.0.2.2` is more reliable than the LAN IP (no firewall prompts):

```bash
cd apps/mobile && EXPO_PUBLIC_API_URL=http://10.0.2.2:4000 npx expo start --android
```

**Standalone APK** — the JavaScript is bundled in, so no Metro is needed. The API URL is baked in at
build time, so pick the one the device will reach (`10.0.2.2` for the emulator, your LAN IP for a phone
on the same Wi-Fi):

```bash
cd apps/mobile
EXPO_PUBLIC_API_URL=http://10.0.2.2:4000 npx expo prebuild -p android
cd android && EXPO_PUBLIC_API_URL=http://10.0.2.2:4000 ./gradlew assembleRelease
# → android/app/build/outputs/apk/release/app-release.apk  (adb install -r <that file>)
```

On Windows, build from a short path without spaces (copy the repo to e.g. `C:\lb` and `npm install`
there): React Native's native build fails on paths with spaces, and a OneDrive folder would sync
gigabytes of build output. Gradle needs **JDK 17** (React Native's supported version): newer JDKs,
including the JDK 25 now bundled with Android Studio, fail the CMake configure step with
"A restricted method in java.lang.System has been called". Point `JAVA_HOME` at a JDK 17, e.g.
Temurin 17, or the one Gradle auto-provisions into `%USERPROFILE%\.gradle\jdks\`. The first build
also downloads the NDK and CMake (~1 GB) and takes 10–20 minutes. An http API URL makes
[app.config.js](apps/mobile/app.config.js) allow cleartext traffic and build only `arm64-v8a` +
`x86_64`; an https URL keeps the release strict and builds every ABI. The release APK is signed
with the debug keystore — fine for demos, not for the Play Store.

With an Expo account you can build in the cloud instead: `npx eas-cli@latest build -p android --profile preview`
(profiles in [eas.json](apps/mobile/eas.json); set `EXPO_PUBLIC_API_URL` to a URL the phone can reach).

The generated `android/` folder is gitignored; change native settings in `app.json` / `app.config.js`.

### Web

```bash
npm run web      # http://localhost:3000 — first run creates apps/web/.env.dev from .env.example
npm run dev      # API + web together, logs prefixed [api] / [web]
```

## Demo script

With the API running and `npm run seed` done:

| Who | Phone (type without +91) | Sign-in code |
| --- | --- | --- |
| Hunter (personal) | `9999900100` | printed in the API log |
| Brew Lab Cafe | `9999900001` | 〃 |
| Neon Alley | `9999900002` | 〃 |
| Kinetic Studio | `9999900003` | 〃 |
| Thread & Loom | `9999900004` | 〃 |

1. **Hunter:** sign in → *Choose an area* → *Indiranagar, Bengaluru*. The feed shows 12 live loot,
   most urgent and nearest first, with countdowns, distance, price and stock.
2. Open *Buy 1 Get 1 cold brew* → *Claim this loot*. A QR code and a `LOOT-XXXXXX` code appear;
   claiming again returns the same code. It's also under the *Claims* tab.
3. Leave that screen open. On a second device (or with the API), sign in as **Brew Lab Cafe** →
   *Redeem* tab → *Scan QR code* and point it at the hunter's QR, or type the code (case and the
   `LOOT-` prefix don't matter). The hunter's screen flips to *Redeemed* live; redeeming the same code
   again is refused.
4. **Business:** *My loot* → *+ New loot* → fill in an offer, pick *Ends in 1 hour* → *Publish now*.
   It goes live in hunters' feeds straight away (an open Nearby feed shows a "new loot nearby" pill).
5. **Following and Trending:** the hunter follows Brew Lab Cafe and Thread & Loom, so the feed's
   *Following* switch lists their loot; a few seeded loot have trending scores for *Trending*. Open
   loot from another business and tap *Follow* to add it to Following.
6. **No GPS needed:** deny location or pick any preset area; the choice is remembered.
7. **Search and reports:** Discover (website) or the search button on the app's Feed finds "cold brew";
   *Report this loot* on its page sends a report. `npm run admin --workspace=apps/api -- +919999900100`
   makes the demo hunter an admin; reload the website and its Settings shows *Reports* and *Verifications*.
8. **Reviews, map, verification:** after step 3 the hunter can rate Brew Lab Cafe (*Rate* on the redeemed
   claim, or the business page on the website). The map button (app tabs header, or *Map* on the website's
   Nearby) pins the loot around Indiranagar. Brew Lab Cafe's *Edit business* asks for a registration number;
   the admin from step 7 verifies it at `/admin/verifications`.
9. **Plans:** Brew Lab Cafe is seeded as Pro for 30 days with 2 boost credits; the other businesses are
   on the free plan. On the website, *Profile* → *Plans and boosts* shows the plan, and *My loot* →
   *Boost* spends a credit or, with Razorpay test keys set, opens Checkout.

## Development stand-ins

These are deliberate fallbacks so everything runs locally without third-party accounts. None of them
pretends the production integration exists.

| Production | In development |
| --- | --- |
| WhatsApp Cloud API sends the OTP | Without `WHATSAPP_*` credentials the API logs each OTP (`DEV OTP` line) instead; production refuses to start without them |
| Cloudflare R2 photo upload | Without `R2_*` settings the API stores uploads in `apps/api/.uploads` and serves them from `/v1/media`, with the same signed-link flow; production turns upload off instead. A pasted https link still works; the seed uses placeholder photos |
| Push notifications | Expo's push service works locally too, but Android needs a build with `google-services.json` (not Expo Go, see [DEPLOY.md](DEPLOY.md) step 6). Without it the app skips push and the Alerts screen still lists everything |
| Browser notifications | Work on `http://localhost` with a VAPID key pair (`VAPID_*` in `apps/api/.env`, the public key as `NEXT_PUBLIC_VAPID_PUBLIC_KEY` in the website's env; see [DEPLOY.md](DEPLOY.md) step 3c). Without the keys the website hides the setting. Private windows can't get them |
| Razorpay payments | Use test-mode keys (`RAZORPAY_*` in `apps/api/.env`, see [DEPLOY.md](DEPLOY.md) step 3d): Checkout takes Razorpay's test cards and UPI IDs, and the website confirms each payment itself. Razorpay can't send webhooks to `localhost`. Without the keys the website turns its buy buttons off ("Payments aren't set up yet"); seeded Pro and its credits still work |
| AWS Rekognition photo checks | Off without `AWS_*`: photos are moderated only through reports. With keys, it checks locally stored photos too (the job downloads them from the API) |
| Cloudflare Stream video | Off without `CLOUDFLARE_*`: *Add a video* says video isn't available. With keys, uploads work locally but stay *processing*, because Stream can't reach a `localhost` webhook |
| Voyage AI embeddings | Off without `VOYAGE_API_KEY`: *More like this nearby* shows the same category, and taste adds nothing to ranking. A free key works locally (Voyage gives 200M free tokens) |
| Map tiles | OpenFreeMap's public dark style, no key, in development and production; `NEXT_PUBLIC_MAP_STYLE_URL` / `EXPO_PUBLIC_MAP_STYLE_URL` swap it. In the app the map needs a development build (Expo Go shows a message) |

## Known limitations

- **Media:** video and automatic photo checks are off until the AWS and Cloudflare Stream settings are filled in
  (Stream can't send its "ready" webhook to `localhost`, so locally a video stays *processing*). The QR code encodes `loot:redeem:<code>`; the app scans it, the website takes the typed code.
- **Feeds:** Trending pages are best-effort: scores move every 5 minutes, so a later page can
  occasionally repeat or skip an item.
- **Recommendations:** `TASTE_FLOOR` (the similarity that counts as no match) is a starting guess; tune it with
  real data. Photos uploaded before upload records existed are never cleaned up.
- **Trending:** saves, claims and shares add points to `trendingScore` (a user's shares of one loot
  count once a day); a job every 5 minutes halves points every 3 hours and moves loot between `active`
  and `trending`. Views don't count.
- **Live "new loot nearby"** covers geohash cells about 20 km around the viewer; beyond that, loot appears on refresh.
- **Sockets** keep the identity they connected with after the 15-minute access token expires; on the next reconnect the client refreshes the token first.
- **Local release APKs** (`expo run:android --variant release`) are signed with the debug key and, when
  pointed at an http API, allow cleartext traffic. Builds to share come from EAS (see [DEPLOY.md](DEPLOY.md)).

## Check

```bash
npm run lint     # every workspace (the mobile app uses `expo lint`)
npm test         # API (Vitest + in-memory MongoDB + Socket.io), web, shared
```

`TEST_REDIS_URL=redis://localhost:6379/15 npm test --workspace=apps/api` also runs the BullMQ test
against a real Redis (database 15 is wiped by that test).

### Load test

[k6](https://k6.io/) scripts in `apps/api/load/`, run against a local API (not in CI). Use a separate
database so the load data stays out of your demo data:

```bash
cd apps/api
MONGODB_URI=mongodb://localhost:27017/loot_load node load/prepare.js     # 200 users, 600 loot, tokens → load/.data.json
MONGODB_URI=mongodb://localhost:27017/loot_load LOG_LEVEL=warn npm start # in another terminal
k6 run load/k6.js                                                         # or Docker, see the top of k6.js
MONGODB_URI=mongodb://localhost:27017/loot_load node load/prepare.js --clean
```

`claim_race` has every user claim one loot with 50 in stock at the same moment: exactly 50 must win and the
rest get `loot_sold_out`. `nearby_feed` then sends 50 Nearby requests a second for a minute (`FEED_RATE`,
`FEED_DURATION`). On a laptop (API, MongoDB and Redis in Docker, December 2026): no oversell, Nearby p95
about 20 ms, and the 200 simultaneous claims finished within 0.45 s (about 1.1 s on a just-started API while
MongoDB connections open).

A pre-commit hook runs ESLint and Prettier on staged files. GitHub Actions ([ci.yml](.github/workflows/ci.yml))
runs lint and every test on Node 26 for each push to `main` and each pull request, with a Redis
service so the BullMQ test runs too.

## License

[MIT](LICENSE)
