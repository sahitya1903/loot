# Deploying Loot

How to put the API, website and Android app online. Follow the sections in order: each one needs
the URL or credentials from the one before.

```
Android app (EAS build) ─┐
                         ├──► API  api.<your-domain>  (Docker, always on) ──► MongoDB Atlas
Website (Vercel) ────────┘        HTTP + Socket.io (+ background jobs)   ──► Redis
                                  worker (optional, same image): jobs    ──► MongoDB, Redis
  <your-domain>                                                          ──► WhatsApp Cloud API (OTP)
     │                                                                   ──► Cloudflare R2 (signs photo uploads)
     │                                                                   ──► Razorpay (orders; order.paid webhook)
     │                                                                   ──► AWS Rekognition (photo checks, optional)
     │                                                                   ──► Cloudflare Stream (video, optional)
     │                                                                   ──► Voyage AI (embeddings, optional)
     └── apps and website upload photos straight to R2; media.<your-domain> serves them
```

Replace `<your-domain>` everywhere with your real domain, e.g. `getloot.in`.

---

## 0. Before you start

**Accounts:** MongoDB Atlas, a Redis provider, an API host (Railway, Render, Fly.io or a VPS),
Vercel, Meta (WhatsApp), Cloudflare (photo storage), Razorpay (payments, the company's account), Expo (already linked to the app), Google Play
Console, and a domain.

**Generate two secrets** and keep them in a password manager. Run this twice:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

The first value is `JWT_ACCESS_SECRET` (it signs session tokens), the second is `OTP_SECRET`
(it hashes sign-in codes). They must be different. Changing them later signs everyone out.

**Region: Singapore** for the API, MongoDB and Redis. Every API request talks to both databases,
so they must sit together, and Railway and Render have no Mumbai region; Singapore is the closest
they offer.

---

## 1. MongoDB Atlas

1. Create a project, then a cluster in **AWS Singapore (ap-southeast-1)**.
   - Closed beta: the free tier is enough.
   - Public launch: a paid tier (M10 or above), which adds automatic backups. The free tier has none.
2. **Database Access:** add a database user with a long random password and the
   *Read and write to any database* role.
3. **Network Access:** add the API host's outbound IP addresses. If your host has no fixed IP
   (Railway and Render's lower plans don't), allow `0.0.0.0/0`. The password is then the only
   protection, so keep it long.
4. **Connect → Drivers** gives a connection string. Add the database name `loot` before the `?`:

   ```
   mongodb+srv://<user>:<password>@<cluster>.mongodb.net/loot?retryWrites=true&w=majority
   ```

   This is `MONGODB_URI`. The API creates its collections and indexes (including the geo
   indexes) on first start.

---

## 2. Redis

The API uses Redis for rate limits, live updates across connections and the background jobs
(expiry, ending-soon and trending). Requirements:

- **Redis 7** or newer.
- **Eviction policy `noeviction`.** The job queue (BullMQ) loses jobs if Redis evicts keys.
  Most providers default to an evicting policy; change it in the database settings.
- **Persistence on**, so queued jobs survive a Redis restart.
- **Same region as the API.**

Good options: **Redis Cloud** (set the eviction policy to `noeviction`), or the Redis add-on of
your API host (Railway and Render both offer one). Serverless per-request plans such as Upstash
work, but the job queue polls constantly, so pick a fixed-price plan there.

The connection URL is `REDIS_URL`. Use `rediss://` (two s's) when the provider requires TLS.

---

## 3. WhatsApp Cloud API (sign-in codes)

The API won't start in production without these. **Start this first:** Meta's business
verification and template review can take days.

1. In [Meta for Developers](https://developers.facebook.com/), create an app of type
   **Business** and add the **WhatsApp** product. It asks you to pick or create a business portfolio.
2. **Add a phone number** for sending. It must not be registered on the WhatsApp app already.
   Use a new SIM or a number you're happy to dedicate to Loot.
3. **Create the message template** (WhatsApp Manager → Message templates):
   - Category: **Authentication**
   - Name: **`send_otp`** (or set `WHATSAPP_OTP_TEMPLATE` to your name)
   - Language: **English (US)**, which the API sends as `en_US`
   - Button: **Copy code**

   Wait for it to be approved.
4. **Create a permanent access token.** The token on the *API Setup* page expires after 24 hours;
   don't use it in production. Instead go to Business settings → *System users*, add a system user
   (Admin), assign it the app and the WhatsApp account, then generate a token with the
   `whatsapp_business_messaging` and `whatsapp_business_management` permissions and no expiry.
   This is `WHATSAPP_ACCESS_TOKEN`.
5. Copy the **Phone number ID** from *API Setup*. It's a long number, not the phone number itself.
   This is `WHATSAPP_PHONE_NUMBER_ID`.
6. **Add a payment method** to the WhatsApp account. Authentication messages are charged per
   message. **Complete business verification** to raise the daily sending limit.

---

## 3b. Cloudflare R2 (photo uploads)

Optional: without it the API runs with photo upload off, and businesses paste image links instead.
The API never handles the photos: it signs a 5-minute upload link for one file of a stated type and
size, the app or website sends the photo straight to R2, and R2 refuses anything else.

1. In the Cloudflare dashboard, **R2 → Create bucket**, e.g. `loot-media`, location hint
   **Asia-Pacific**. This is `R2_BUCKET`.
2. **Public access:** bucket → *Settings → Custom domains* → add `media.<your-domain>` (the domain
   must be on Cloudflare). `https://media.<your-domain>` is `R2_PUBLIC_URL`. Don't use the
   `r2.dev` address in production: it's rate-limited and meant for testing.
3. **CORS**, so the website may upload: bucket → *Settings → CORS policy*:

   ```json
   [
     {
       "AllowedOrigins": ["https://<your-domain>", "https://www.<your-domain>"],
       "AllowedMethods": ["PUT"],
       "AllowedHeaders": ["content-type"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

   The Android app doesn't need this.
4. **API token:** *R2 → Manage API tokens → Create API token*, permission **Object Read & Write**,
   limited to this bucket. Copy the **Access Key ID** (`R2_ACCESS_KEY_ID`), the **Secret Access Key**
   (`R2_SECRET_ACCESS_KEY`, shown once) and the **S3 endpoint**,
   `https://<account-id>.r2.cloudflarestorage.com` (`R2_ENDPOINT`).

## 3c. Web Push (browser notifications)

The website can show alerts as browser notifications. The API signs each one with a VAPID key pair;
there is no account to create. Skip this step to leave browser notifications off (the app's pushes
and the website's Notifications page work without it).

1. Make the key pair once, anywhere: `npx web-push generate-vapid-keys`.
2. API (step 4): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT`, a contact the push
   services can reach (`mailto:<support address>` or `https://<your-domain>`).
3. Website (step 5): `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, the **same** public key.

Keep the private key with the other secrets. Changing the pair later stops every browser
subscription until its owner turns notifications on again.

---

## 3d. Razorpay (boosts and Pro plans)

Businesses pay for boosts and Pro on the website only, through Razorpay Checkout. The Android app shows
the plan and spends boost credits but sells nothing, because Google Play requires its own billing for
digital goods sold in an app. Skip this step to leave payments off: the website's buy buttons are
disabled and everything else works.

The Razorpay account must belong to the company (KYC, bank account and settlements are in its name).
Prices are in `BOOST_PACKS` and `PRO_PLANS` in `packages/shared/src/models.js`; they are placeholders
until the company sets them.

1. Razorpay Dashboard → switch to **Test mode** → *Account & Settings* → *API keys* → *Generate key*.
   Note the Key ID (`rzp_test_…`) and Key Secret (shown once).
2. *Account & Settings* → *Webhooks* → *Add new webhook*:
   - URL: `https://api.<your-domain>/v1/payments/razorpay/webhook`
   - Secret: a new random value (the step 0 command makes one)
   - Active events: **`order.paid`** only
3. API (step 4): `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`.
4. Test a purchase with Razorpay's test cards or UPI IDs (step 7). The website confirms a payment as soon
   as Checkout returns; the webhook covers a browser closed before that. Razorpay can't send webhooks to
   `localhost`, so locally only the first path runs.
5. For real money, finish activation in the dashboard, switch to **Live mode** and repeat steps 1–3 with
   live keys and a live webhook (test and live webhooks are separate).

The API applies a payment once, whichever path arrives first. If the loot ended between paying and
the confirmation, the boost isn't applied and the API logs a warning to refund it from the dashboard.

## 3e. AWS Rekognition (automatic photo checks)

When loot goes live, or a live loot's photos change, a background job sends each new photo to
Rekognition once. A photo that Rekognition is at least `MODERATION_MIN_CONFIDENCE` % (default 80) sure is
explicit, violent, visually disturbing or a hate symbol hides the loot and puts an *automatic* report in
the admin queue, where an admin restores or keeps it hidden. Skip this step to leave it off: reports
and the admin queue still work. The AWS account must belong to the company (it bills per image).

1. AWS console → **IAM → Users → Create user** (e.g. `loot-rekognition`), no console access.
2. Attach a policy that allows only `rekognition:DetectModerationLabels` on `*`.
3. *Security credentials → Create access key* (application running outside AWS). Copy the key ID and
   secret (shown once).
4. API (step 4): `AWS_REGION=ap-southeast-1` (Singapore, next to the API), `AWS_ACCESS_KEY_ID`,
   `AWS_SECRET_ACCESS_KEY`; optionally `MODERATION_MIN_CONFIDENCE` (50–100; lower hides more).

The job downloads each photo from its public URL (`R2_PUBLIC_URL`), so the API or worker must be able to
reach it.

## 3f. Cloudflare Stream (loot video)

Businesses can add one video of up to 60 seconds to live or draft loot. The app or website uploads it
straight to Stream; Stream encodes it and tells the API by webhook, and the loot page then plays it.
Skip this step to leave video off: the upload button says video isn't available. Stream is a paid
Cloudflare add-on (billed per minute stored and delivered), so the company must turn it on.

1. Cloudflare dashboard → **Stream** → subscribe. Your account ID is on the dashboard's overview page
   (`CLOUDFLARE_ACCOUNT_ID`).
2. *My Profile → API Tokens → Create Token → Custom*: permission **Account → Stream → Edit**, for this
   account only. This is `CLOUDFLARE_STREAM_API_TOKEN`.
3. Point Stream's webhook at the API (once per account; it returns the signing secret):

   ```bash
   curl -X PUT "https://api.cloudflare.com/client/v4/accounts/<account-id>/stream/webhook"      -H "Authorization: Bearer <stream-api-token>" -H "Content-Type: application/json"      --data '{"notificationUrl":"https://api.<your-domain>/v1/media/stream/webhook"}'
   ```

   Copy `result.secret` from the reply: it is `CLOUDFLARE_STREAM_WEBHOOK_SECRET`.
4. API (step 4): `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_STREAM_API_TOKEN`, `CLOUDFLARE_STREAM_WEBHOOK_SECRET`.

Stream can't reach `localhost`, so locally a video stays *processing*; test it against a deployed API.

The hourly cleanup job deletes the Stream video of loot that ended 30 days ago, and photos nothing uses any more.

## 3g. Voyage AI (recommendations)

With a key, a job embeds the text of each live loot (voyage-4-lite, about $0.02 per million tokens; a loot is
under 200 tokens, and each Voyage account starts with 200 million free tokens). Loot pages then show *More like
this nearby*, and Nearby also lifts offers like the ones a hunter saved or claimed. Skip it to leave
recommendations at the same-category fallback. Voyage AI belongs to MongoDB; the account should be the company's.

1. Sign up at voyageai.com (dashboard.voyageai.com) → *API keys* → *Create new secret key*.
2. API (step 4): `VOYAGE_API_KEY`. Within a minute of starting, the job embeds all live loot (100 a minute).

---

## 4. Deploy the API

The API ships as a Docker image ([apps/api/Dockerfile](apps/api/Dockerfile)). It installs only the
API's own dependencies, so it builds in about a minute. Build it **from the repo root**:

```bash
docker build -f apps/api/Dockerfile -t loot-api .
```

### Environment variables

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` (already set in the image) |
| `MONGODB_URI` | from step 1 |
| `REDIS_URL` | from step 2 |
| `JWT_ACCESS_SECRET` | secret 1 from step 0 |
| `OTP_SECRET` | secret 2 from step 0 |
| `WHATSAPP_PHONE_NUMBER_ID` | from step 3 |
| `WHATSAPP_ACCESS_TOKEN` | from step 3 |
| `CORS_ORIGINS` | `https://<your-domain>,https://www.<your-domain>` (the website, step 5) |
| `PORT` | leave unset where the host sets it; the image defaults to `4000` |
| `LOG_LEVEL` | optional, default `info` |
| `RUN_JOBS` | optional, default `true`: the API runs the background jobs too. `false` once a worker runs them (see *Worker* below) |
| `EXPO_ACCESS_TOKEN` | optional; only if you turn on *enhanced push security* for the Expo project |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | optional; from step 3c. Set all three or none: without them browsers get no notifications |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | optional; from step 3d. Set all three or none: without them payments are off |
| `SENTRY_DSN` | optional; the DSN of a Sentry project for the API. Errors are reported only when set |
| `REVIEW_PHONE_NUMBER` | optional; the Play reviewer's sign-in number, e.g. `+910000000001` (see *Google Play*) |
| `REVIEW_OTP_CODE` | optional; its fixed 6-digit code. Set both or neither |
| `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_PUBLIC_URL` | optional; from step 3b. Set all five or none: without them photo upload is off |
| `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | optional; from step 3e. Set all three or none: without them photos aren't checked automatically |
| `MODERATION_MIN_CONFIDENCE` | optional, default `80`: how sure Rekognition must be before a photo hides its loot |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_STREAM_API_TOKEN`, `CLOUDFLARE_STREAM_WEBHOOK_SECRET` | optional; from step 3f. Set all three or none: without them video is off |
| `VOYAGE_API_KEY` | optional; from step 3g. Without it recommendations fall back to the same category |

The API checks these on start and exits with a clear message if one is missing or invalid.

### Worker (optional)

The background jobs (loot expiry and ending-soon, the trending pass, alert fan-out and push) run inside the
API by default, which is fine for one instance at launch. To keep a burst of jobs (a business with many
followers drops loot) from slowing requests, run them in a second service from the **same image**:

- Start command `node src/worker.js`, the same environment variables as the API, same region. No port, no
  domain and no health check path: it serves no HTTP. Its log says `Loot worker running`.
- Then set `RUN_JOBS=false` on the API and redeploy it. The API still adds jobs; the worker processes them.
  Never set `RUN_JOBS=false` without a worker running: loot would then only expire through the feeds'
  own `expiryAt` checks, and no alerts or pushes would go out.
- More workers or API instances can be added at any time: BullMQ gives each job to one worker, and
  Socket.io updates reach every instance through Redis.

On Railway: *New* → *GitHub repo* → this repo again, the same variables (and `RAILWAY_DOCKERFILE_PATH`),
then *Settings* → *Custom Start Command* `node src/worker.js`. On Render: a *Background Worker* with the
same Dockerfile settings and the start command `node src/worker.js`.

### Rules for any host

- **Always on.** Not serverless and not a free tier that sleeps: live updates hold connections
  open and the background jobs run inside the API process.
- **One instance** for now. Running two needs sticky sessions for Socket.io; not worth it yet.
- **Health check path: `/ready`.** It returns 200 only when MongoDB and Redis are both connected.
  (`/health` only says the process is up.)
- **HTTPS** with a custom domain: `api.<your-domain>`.
- The API trusts exactly one proxy in front of it (the host's load balancer) when working out
  client IPs for rate limits. Don't put a second proxy, such as Cloudflare's orange cloud, in front
  without telling the code.

### Railway

1. New project → *Deploy from GitHub repo* → this repo.
2. Service → *Variables*: add the table above, plus `RAILWAY_DOCKERFILE_PATH=apps/api/Dockerfile`.
   Leave the root directory empty; the build needs the whole repo.
3. *Settings*: region **Southeast Asia (Singapore)**; health check path `/ready`; app sleeping off.
   For Redis, add Railway's Redis database to the same project (same region) and set
   `REDIS_URL=${{Redis.REDIS_URL}}?family=0` on the API: the reference keeps the URL current, and
   `family=0` lets ioredis reach Railway's private network over IPv4 or IPv6.
4. *Networking*: add the custom domain `api.<your-domain>` and create the CNAME it shows at your DNS provider.

### Render

1. New → *Web Service* → this repo → runtime **Docker**.
2. Dockerfile path `apps/api/Dockerfile`, Docker build context `.`.
3. Region Singapore, a paid instance type (the free one sleeps), health check path `/ready`.
4. Add the environment variables, then the custom domain `api.<your-domain>`.

### Your own server (VPS)

```bash
docker build -f apps/api/Dockerfile -t loot-api .
docker run -d --name loot-api --restart unless-stopped --env-file api.env -p 127.0.0.1:4000:4000 loot-api
```

Put [Caddy](https://caddyserver.com/) in front for automatic HTTPS. Caddy passes WebSockets
through, so Socket.io works:

```
api.<your-domain> {
  reverse_proxy 127.0.0.1:4000
}
```

### Check it

```bash
curl https://api.<your-domain>/ready
# {"status":"ready","mongo":true,"redis":true}
```

The logs should show `MongoDB connected`, `Redis connected`, `Loot lifecycle jobs started` and
`Loot API listening`. On redeploys the host sends SIGTERM and the API shuts down cleanly.

Don't seed production: `npm run seed` refuses to run with `NODE_ENV=production`. Real businesses
sign up through the Android app or the website (`/pro/setup`).

---

## 5. Deploy the website (Vercel)

1. *Add New → Project* → import this repo.
2. **Root Directory: `apps/web`.** Keep *Include files outside the root directory* on, because the
   site imports `packages/shared`. Vercel detects Next.js and the npm workspace on its own.
3. Environment variables (Production):

   | Variable | Value |
   |---|---|
   | `NEXT_PUBLIC_API_URL` | `https://api.<your-domain>` (no trailing slash) |
   | `NEXT_PUBLIC_APP_URL` | `https://<your-domain>` (link previews use it for the preview image's full URL) |
   | `NEXT_PUBLIC_ANDROID_APP_URL` | optional: the Play Store or APK link (adds a download button on business pages) |
   | `NEXT_PUBLIC_SUPPORT_EMAIL` | the contact address shown on `/privacy`, `/terms` and the landing footer |
   | `NEXT_PUBLIC_SENTRY_DSN` | optional; the DSN of a Sentry project for the website |
   | `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | optional; the API's `VAPID_PUBLIC_KEY` (step 3c), for browser notifications |
   | `NEXT_PUBLIC_MAP_STYLE_URL` | optional; a MapLibre style URL for `/map`. Default: OpenFreeMap's free dark style (no key) |
   | `ANDROID_CERT_SHA256` | optional until the app is built: its signing key fingerprint, for loot links that open the app (§6, *Open loot links in the app*) |

   `NEXT_PUBLIC_` values are baked in at build time: **redeploy after changing one**.
4. Deploy, then add the domains `<your-domain>` and `www.<your-domain>` under *Settings → Domains*.
5. **Make sure the API allows the website:** `CORS_ORIGINS` on the API must list both domains
   exactly as the browser shows them (`https://`, no trailing slash). Redeploy the API after
   changing it. Vercel preview URLs aren't in the list, so sign-in fails on preview deployments.

### Check it

Open the site and sign in with your phone; the code arrives on WhatsApp. Then run the smoke tests
against the live site from `apps/web`:

```bash
npx playwright install chromium
PLAYWRIGHT_BASE_URL=https://<your-domain> npx playwright test --project=chromium
```

On Windows PowerShell, set the URL first with `$env:PLAYWRIGHT_BASE_URL = "https://<your-domain>"`,
then run `npx playwright test --project=chromium`. With that variable set, Playwright tests the
deployed site instead of starting a local dev server.

---

## 6. Android app (EAS Build)

The app is already linked to its Expo project (`extra.eas.projectId` in
[apps/mobile/app.json](apps/mobile/app.json)). Run these from `apps/mobile`.

1. Sign in: `npx eas-cli@latest login`.
2. **Point the app at the API.** The URL is baked into each build:

   ```bash
   npx eas-cli@latest env:set --name EXPO_PUBLIC_API_URL --value https://api.<your-domain> --environment production --visibility plaintext
   npx eas-cli@latest env:set --name EXPO_PUBLIC_API_URL --value https://api.<your-domain> --environment preview --visibility plaintext
   npx eas-cli@latest env:set --name EXPO_PUBLIC_WEB_URL --value https://<your-domain> --environment production --visibility plaintext
   npx eas-cli@latest env:set --name EXPO_PUBLIC_WEB_URL --value https://<your-domain> --environment preview --visibility plaintext
   ```

   `EXPO_PUBLIC_WEB_URL` is the website: the app links to its privacy policy and terms, shares
   loot as links to its loot pages, and opens those links itself (Android App Links, below).
   For error reporting, also set `EXPO_PUBLIC_SENTRY_DSN` the same way (the DSN of a Sentry project
   for the app). `EXPO_PUBLIC_MAP_STYLE_URL` swaps the map's tiles like the website's
   `NEXT_PUBLIC_MAP_STYLE_URL`. Release stack traces stay minified until source map upload is set up (the
   `@sentry/react-native` Expo plugin with `SENTRY_AUTH_TOKEN`).

   Or add it on expo.dev → the project → *Environment variables*. With an `https://` URL, the build
   blocks plain-http traffic and includes every phone CPU type (see [apps/mobile/app.config.js](apps/mobile/app.config.js)).
3. **Turn on push notifications.** The API sends pushes through Expo's push service, which hands
   Android pushes to Google's Firebase Cloud Messaging (FCM). FCM is only the delivery pipe; Loot
   has no Firebase backend. Without these steps the app works, but it gets no push alerts (the
   in-app Alerts list still fills).
   1. In the [Firebase console](https://console.firebase.google.com) create a project, then add an
      **Android app** with package name **`app.loot.mobile`**. Download its `google-services.json`.
   2. Give it to EAS builds as a file variable (it's gitignored, so it stays out of the repo):

      ```bash
      npx eas-cli@latest env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment production --environment preview --visibility secret
      ```

      For local builds (`npx expo run:android`), put the same file at `apps/mobile/google-services.json`.
   3. Firebase console → *Project settings* → *Service accounts* → **Generate new private key**.
      Upload that JSON to Expo: `npx eas-cli@latest credentials` → Android → *production* →
      *Google Service Account* → *Push Notifications (FCM V1)*. Or use expo.dev → the project →
      *Credentials*.
   4. Build again (below). Push tokens come only from builds made after this step.
4. **Open loot links in the app** (Android App Links). A build with an `https://` `EXPO_PUBLIC_WEB_URL`
   asks Android to open `https://<that host>/loot/…` links in the app. Android only does so once the
   website vouches for the app's signing key:
   1. After the first EAS build, run `npx eas-cli@latest credentials -p android`, pick the build
      profile and copy the **SHA256 Fingerprint**. Apps installed from Google Play are re-signed by
      Google: add the fingerprint from Play Console → *Test and release → App integrity → App
      signing* as well.
   2. Set `ANDROID_CERT_SHA256` on Vercel to the fingerprint (several: comma-separated) and redeploy
      the website.
   3. Check that `https://<your-domain>/.well-known/assetlinks.json` returns JSON with
      `app.loot.mobile`, without a redirect. The host must be the one in `EXPO_PUBLIC_WEB_URL`
      (`<your-domain>` and `www.<your-domain>` count as different hosts).
   4. Install the build, then check with `adb shell pm get-app-links app.loot.mobile`: the host
      should say `verified`. Android checks when the app is installed, so reinstall after changing
      the file.

   Without this, shared links still work; they open the loot page in the browser.

### Closed beta: an APK you share by link

```bash
npx eas-cli@latest build --platform android --profile preview
```

EAS gives you a link to the APK to send to testers. On the first build it offers to generate an
Android signing key and keeps it on Expo's servers; say yes. Don't share the APKs from
`npx expo run:android --variant release`: those are signed with the debug key.

### Google Play

```bash
npx eas-cli@latest build --platform android --profile production
```

This builds an `.aab` and bumps the Android version code automatically (`autoIncrement` in
[apps/mobile/eas.json](apps/mobile/eas.json)).

1. In Play Console create the app; the package name is **`app.loot.mobile`**. Keep *Play App Signing* on.
2. Upload the `.aab` to **Internal testing** first (up to 100 testers, available within minutes).
3. Before production review, Play requires:
   - a **privacy policy URL**: `https://<your-domain>/privacy`. Read it and `/terms` first and
     have them checked: they describe what the code does today, not legal advice.
   - the **Data safety** form: the app collects phone number and approximate/precise location
   - **Data deletion:** in the app, *Profile → Delete account*; on the web,
     `https://<your-domain>/delete-account` (give Play this URL)
   - content rating, target audience and the store listing (icon, screenshots, description)
   - **User-generated content:** businesses post the loot, so Play expects a way to report it and
     someone to act on reports. Loot and businesses can be reported in the app and on the website;
     make at least one admin (step 7) and check `/admin/reports` regularly.
   - **App access:** reviewers can't receive a WhatsApp code, so set `REVIEW_PHONE_NUMBER` and
     `REVIEW_OTP_CODE` on the API and give Play that number and code. The API sends nothing for
     that number and accepts only that code. The usual limits still apply: 3 code requests per
     10 minutes and 5 wrong tries per code.
4. **Personal developer accounts** (not organisation accounts) must run a **closed test with at
   least 12 testers for 14 days** before they can publish to production. Start it early.

Later uploads can use `npx eas-cli@latest submit --platform android` once a Google service account
key is set up.

---

## 7. After the first deploy

- [ ] `https://api.<your-domain>/ready` returns `ready`.
- [ ] Sign in on the website with your phone (WhatsApp code arrives).
- [ ] On Android: sign in, *Profile → Set up a business account*, add a branch, publish loot with
      an uploaded photo (if R2 is set up). The photo loads from `media.<your-domain>`.
- [ ] On a second phone: the loot appears under Nearby; claim it; the business redeems the code;
      the hunter's screen flips to *Redeemed* live.
- [ ] Share that loot from the app to WhatsApp: the message shows a preview card with the photo
      and offer. Tapping the link on a phone with the app opens the loot in the app; on a computer
      it opens the loot page, which works without signing in.
- [ ] On the second phone, follow the business and allow notifications. Publish another loot from
      the first: a push arrives, and tapping it opens the loot.
- [ ] On a third account that doesn't follow the business, turn on *New loot near you* (Alerts) at the
      business's area, and on the website turn on *Notifications in this browser*. Publish loot: the
      phone and the browser both get "New loot … away", and clicking the browser's opens the loot page.
- [ ] With Razorpay test keys: on the website, a free business opens *Profile → Plans and boosts* → *Get
      Pro* and pays with a test card. The page shows Pro, and the Razorpay dashboard shows the webhook
      delivered with a 200. *My loot → Boost* on live loot spends a credit; the loot shows *Promoted* in
      hunters' feeds.
- [ ] If Stream is set up: on *Edit loot*, add a short video. It shows *Processing*, then plays on the loot
      page in the app and on the website.
- [ ] If Rekognition is set up: the API or worker log shows no "Automatic photo checks are off" line.
- [ ] If Voyage is set up: open a loot with similar loot nearby; *More like this nearby* lists offers like it,
      not only its own category.
- [ ] Make the people who review reports admins, from a computer with the production `MONGODB_URI`:
      `MONGODB_URI=<atlas uri> npm run admin --workspace=apps/api -- +91…` (each must have signed in once;
      `-- +91… --remove` takes it away, no argument lists them). Their website Settings then shows *Reports* and *Verifications* (the business verification queue).
- [ ] Add an uptime monitor (e.g. UptimeRobot) on `/ready`, and Atlas alerts for disk and connections.
- [ ] Note where every secret lives: MongoDB, Redis, JWT, OTP, WhatsApp token, R2 token, VAPID private key, Razorpay key secret and webhook secret, AWS access key, Cloudflare Stream token and webhook secret, Voyage API key, Expo account.

## Known gaps before a public launch

- **Media:** video and automatic photo checks are off until the company sets up steps 3e and 3f. Photos uploaded
  before upload records existed are never cleaned up.
- **Map:** the default tiles are OpenFreeMap's free public service (no key, no SLA). For heavy use, the
  company can host its own or pay a provider and set the `*_MAP_STYLE_URL` values.
- **Backups:** the Atlas free tier has none. Move to a paid tier before real users rely on it.
