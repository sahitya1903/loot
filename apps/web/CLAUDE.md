# Loot — Web App (Next.js)

Guidance for Claude Code when working in `apps/web`. Read the root `../../CLAUDE.md` first —
product positioning, forbidden vocabulary and the account model apply here unchanged.

The web app is **mobile-first**: every layout is designed for a vertical phone viewport first;
desktop is a graceful upscale.

## Stack

| Layer        | Tech                                                                  |
| ------------ | --------------------------------------------------------------------- |
| Framework    | Next.js 16 App Router (Turbopack)                                     |
| Language     | JavaScript (ESM, `.jsx` for JSX) + React 19 — no TypeScript           |
| Styling      | TailwindCSS 4 + CSS variables in `src/app/globals.css`                |
| Client state | Zustand 5                                                             |
| Server state | TanStack Query 5                                                      |
| Backend      | `apps/api` (Express) via the `@loot/shared` REST client — no Firebase |
| Animation    | Framer Motion, Lenis (smooth scroll on the landing page)              |
| Testing      | Vitest (unit), Playwright (E2E, `e2e/`)                               |
| Hosting      | Vercel                                                                |

## Commands

```bash
npm run dev            # localhost:3000; copies .env.dev → .env.local (created from .env.example on first run)
npm run dev:staging    # same, with .env.staging
npm run build
npm run lint
npm run test           # Vitest
npm run test:e2e       # Playwright (needs the dev server)
```

## Routes

The primary surface is the **feed**. Loot detail is secondary; business profile, search and
settings are tertiary.

```
src/app/
├── page.jsx                 # Public landing
├── login/                   # Phone OTP sign-in (WhatsApp)
├── onboarding/              # Personal vs Professional choice
├── delete-account/          # Public account deletion (store requirement); Settings links here
├── (legal)/privacy/  (legal)/terms/   # Public policy pages; layout.jsx shows NEXT_PUBLIC_SUPPORT_EMAIL
├── .well-known/assetlinks.json/   # Android App Links for the app (ANDROID_CERT_SHA256; 404 when unset)
├── (main)/                  # Signed-in routes — layout.jsx is the auth guard + nav (loot/[id] is public)
│   ├── feed/                # Nearby | Following | Trending | Fresh tabs
│   ├── nearby/  saved/  claims/  notifications/
│   ├── search/              # Discover: text search near you (searchLoot), or browse a category
│   ├── admin/reports/       # Loot admins (profile.isAdmin): the report queue — hide loot or reviews, or dismiss
│   ├── admin/verifications/ # Loot admins: business verification queue — look the number up, verify or reject
│   ├── map/                 # The best Nearby loot as pins (maplibre-gl, loaded in the browser only)
│   ├── location/            # Use my location, or pick an area + radius (when location is off)
│   ├── loot/[id]/           # Loot detail: public, server-rendered, with link preview tags and
│   │                        #   opengraph-image.jsx (the 1200×630 preview card); claim, save, share
│   ├── business/[id]/       # Business profile, rating and reviews (a hunter who redeemed there can review)
│   ├── profile/ (+ edit/)   settings/
│   ├── pro/setup/           # Set up a business + first branch (browser location or a preset area)
│   ├── pro/dashboard/       # My loot: Live / Drafts / Expired / Archived, publish, archive and boost
│   ├── pro/create/          # Create loot; publish now or save a draft
│   ├── pro/edit/[id]/       # Edit a draft or live loot (sends only the changes); add or remove its video
│   ├── pro/redeem/          # Redeem a customer's code by typing it
│   ├── pro/business/        # Edit the business profile (name, category, about, logo, banner); verification
│   ├── pro/branches/        # Add and remove branches (not edited in place: live loot keeps its location)
│   ├── pro/analytics/       # Analytics: 7/30/90-day totals and rates, one metric per day, top loot
│   └── pro/plans/           # Plans and boosts: current plan and usage, buy Pro, recent payments
└── api/health/              # Health check
```

Payments: the website is the only place Loot sells anything (the app may not, under Google Play's payments
policy). `hooks/use-billing.js` reads the plan (`getBilling`) and runs a purchase: `startCheckout` → Razorpay
Checkout (`payWithRazorpay` in the same file loads `checkout.js` once and resolves with the signed result, or null when closed)
→ `verifyCheckout`. Prices, limits and `boostFits` come from `@loot/shared`. When `billing.checkout.enabled` is
false the buy buttons are off. Analytics ranges beyond the plan link to `/pro/plans`.

## Data flow

```
Component → hook in src/hooks (useQuery / useMutation)
  → function in @loot/shared/api (one per REST endpoint)
    → apiRequest() in packages/shared/src/client.js (bearer token, refresh on 401)
      → apps/api /v1/...
```

- `src/lib/api.js` configures the client once (`NEXT_PUBLIC_API_URL`, tokens in `localStorage`
  under `loot_session`); `src/components/providers.jsx` imports it before anything else.
- Failures throw `ApiError` (`status`, `code`, `message`, `details`). Lists are `{ items, cursor }`.
- Query keys come from `queryKeys` in `@loot/shared/api` — never hand-write them.
- Feed hooks live together in `src/hooks/use-feeds.js`; import hooks and components from their own files
  (there are no barrel `index.js` files).
- The loot page is the one server component that reads the API: `src/lib/public-loot.js` fetches the loot
  without a session (the page, its metadata and its preview image). `LootDetailActions` then reads the
  visitor's own state in the browser. Signed out, `(main)/layout.jsx` gives it a public header in place of
  the nav (`PUBLIC_PAGES`).
- Reports: `components/ReportButton.jsx` (loot page, business page) opens a reason form in place and calls
  `reportContent`. Loot hidden by reports comes back with `hiddenAt` and is badged on My loot.
- Map: `(main)/map/page.jsx` imports `maplibre-gl` in an effect and points it at its worker with
  `setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href)` (Turbopack moves the
  file). Size the map container itself (`h-full w-full`): maplibre's CSS makes it `position: relative`. Tiles are
  `NEXT_PUBLIC_MAP_STYLE_URL` or `DEFAULT_MAP_STYLE_URL` from `@loot/shared`.
- Video: the loot page embeds Stream's player (`iframe`) once the video is `ready`.
- _More like this nearby_ (`MoreLikeThis` in `components/loot/LootCard.jsx`) ends the loot page. It reads the
  saved area or last GPS fix from `useGeoStore` and never calls `useGeo`, so a shared link doesn't ask for location.
- `NEXT_PUBLIC_ANDROID_APP_URL` (optional) adds a "Get the Android app" button to the business pages.
- Live updates: `hooks/use-realtime.jsx` wraps `createRealtimeClient` from `@loot/shared` (the app's
  `lib/realtime.jsx` does the same). `(main)/layout.jsx` opens one connection (anonymous on the public loot
  page; it reconnects when the account changes). `FeedList` watches its cards (`useWatchLoot`), cards and
  `LootOffer` read pushed status and stock (`useCountersFor`), `LootStats` keeps the loot page's counts live
  (`useLiveCounters`, polling while disconnected), `NewNearbyBanner` offers "new loot nearby" on Feed and
  Nearby, and a redemption refreshes Claims. Without the provider the hooks do nothing. The notifications
  page still polls.
- Notifications: the page lists the alerts inbox and, for personal accounts, two settings: _New loot near you_
  (`setNearbyAlerts` with the feed's location from `use-geo`; moved only when the user asks) and
  _Notifications in this browser_. Browser push is `src/lib/web-push.js` plus the service worker
  `public/sw.js` (served uncached by `next.config.js`): it subscribes with `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and
  registers the subscription as a push token (`platform: 'web'`). `(main)/layout.jsx` sends it again after
  each sign-in when notifications are already allowed; `signOut` removes it first. Without the key the
  setting is hidden.

Auth is phone OTP only. `src/lib/auth.js` owns `sendPhoneOtp`, `verifyPhoneOtp`,
`restoreSession()` (run once by `Providers`) and `signOut()`. Tabs share one session: a `storage`
listener in `lib/api.js` calls `followSessionFromOtherTab`, so a sign-out or account switch in one tab
reaches the others, and `Providers` resets the query cache whenever the signed-in user changes. Zustand `stores/auth.js` holds
`{ profile, business, isLoading, isInitialized, isNewUser }`; signed in means `profile !== null`.
`hooks/use-geo.js` holds the feed location (a small Zustand store): the browser's location, or an area
picked on `/location` (`PRESET_AREAS` from `@loot/shared`), which wins and is kept in `localStorage` with
the radius. Pages show `NeedsLocation` (`components/feed/LocationBar.jsx`) when `needsArea` is true.

The business pages share their inputs, chips, buttons, photo upload (`PhotoUpload`, also used for the profile
picture on `profile/edit`) and set-up prompt from `components/pro/form.jsx`;
setup and Branches share `components/pro/BranchFields.jsx`; create and edit share `components/pro/LootForm.jsx`, which checks and builds the body with `checkLootForm`
from `@loot/shared` (the app's `LootForm` uses the same function). Analytics charts are hand-built (no chart
library): one series in coral `#ff4d6d` (a little deeper than `var(--accent)`, which is too light for a data mark
on the card surface), clean ticks from `axisTicks`, a tooltip on hover and focus, and a
"See the numbers" table.

## Account types

- `personal` — nav: Feed / Nearby / Saved / Claims / Profile
- `professional` — nav: Feed / My loot / Create / Redeem / Profile (Business profile and Branches are
  linked from Profile and Settings), with a distinct accent and a "Business" badge

The API enforces account type (`403 account_type_required`); UI hiding is only cosmetic.

## Conventions

- `@/` maps to `src/` (`jsconfig.json`).
- Domain code (API calls, enums, geo, urgency tiers) comes from `@loot/shared` — don't copy it here.
- Every loot card shows urgency: countdown chip, "ending soon" pulse, claim count.
  Tiers come from `@loot/shared/ranking` (`urgencyTier`, `countdown`).
- Dark-first, high contrast, vertical scroll. No calendar/agenda/table aesthetics.
- The signed-in pages are dark only: `(main)/layout.jsx` wraps them in a `dark` class, so they stay dark when
  the site theme is light. The theme toggle is only on the landing page and sign-in. The accent is the coral
  `--accent` in the Loot tokens at the top of `globals.css`. The legacy palette below them is for unmigrated
  components and must not redefine a Loot token.
