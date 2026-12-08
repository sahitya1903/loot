@AGENTS.md

# Loot — mobile app

Consumer app for **Loot** (Expo / React Native). Read `../../CLAUDE.md` for product
positioning, forbidden vocabulary, and the account model before working here.

- Plain JavaScript only (`.js`/`.jsx`) — no TypeScript, same as the rest of the repo.
- Android and iOS only: `app.json` sets `platforms` without `web`, and `react-native-web` is not installed.
  The browser version of Loot is `apps/web` (Next.js). This app relies on native-only modules
  (`expo-secure-store`, `expo-notifications`), so don't add Expo web support.
- If an Expo command creates a `tsconfig.json` here, delete it: it overrides `jsconfig.json` and the `@/`
  import alias stops resolving.
- Shared domain code (REST client for apps/api, domain constants, query keys, geo and ranking
  helpers) comes from `@loot/shared` (`packages/shared`). Don't copy those into this app — import them.
- Before calling any `@loot/shared` API function, configure the client once at startup with
  `configureLootClient({ baseUrl, tokenStore, onSessionExpired })`. Keep tokens in
  `expo-secure-store`, not AsyncStorage. See `apps/web/src/lib/api.js` for the web equivalent.
- There is no Firebase. Sign-in is phone OTP against apps/api (`sendOtp`, `verifyOtp`).
- If Metro (or Next's Turbopack) can't resolve `@loot/shared`, the workspace links were created
  through a differently-cased repo path than the folder's real name on disk. Delete
  `node_modules/@loot` and run `npm install` from the repo root using the folder's exact casing.
- Install packages from the repo root workspace: `npx expo install <pkg>` inside this folder
  resolves SDK-compatible versions; npm workspaces hoists them to the root `node_modules`.

## Structure

- `src/app/` — Expo Router routes only. `(tabs)/` holds the tab screens; personal accounts see
  Feed/Saved/Claims/Profile, business accounts Feed/My loot/Redeem/Profile (`href: null` hides the rest).
  The Feed tab (`index.jsx`) switches between Nearby, Trending and Following (Following is hidden for
  business accounts, which can't follow). The loot screen's business name opens `business/[id].jsx` (the public
  profile: about, rating, Follow, live loot); `components/FollowButton.jsx` is shared by both. The loot screen
  ends with *More like this nearby* (`getSimilarLoot`).
  `search.jsx` searches live loot near the feed's location (`searchLoot`), opened from the search button in the
  Feed header. The loot screen ends with *Report this loot* (`components/ReportPanel.jsx`, also used for reviews); report
  review happens on the website. It links to the business's reviews (`reviews/[businessId].jsx`: the list,
  and the hunter's own stars + text once they've redeemed there; Claims offers *Rate* on redeemed claims).
  `map.jsx` (map button in the tabs header) pins the best Nearby loot on MapLibre (`@maplibre/maplibre-react-native`,
  OpenFreeMap tiles, `EXPO_PUBLIC_MAP_STYLE_URL` overrides). It's native code: Expo Go can't load it, so the
  screen requires it in a try/catch and shows a "needs the full app" message there; use a development build.
  `alerts.jsx` is the alerts inbox, opened from the bell (`components/AlertsBell.jsx`) in the Feed header; for
  personal accounts it starts with the *New loot near you* setting (the feed's location, 1/2/5 km).
  The root `_layout.jsx` gates signed-in screens with `Stack.Protected` and holds the splash until the
  session and location are loaded.
- `src/lib/` — `api.js` (client config, SecureStore tokens, API URL), `auth.jsx` (session), `location.jsx`
  (GPS or a chosen area, persisted), `realtime.jsx` (Socket.io hooks over `createRealtimeClient` from
  `@loot/shared`, shared with the website: watched loot, live counters with REST polling fallback,
  new-loot-nearby, redemption updates), `paging.js` (cursor lists), `errors.js` (API error copy), `push.jsx` (expo-notifications: registers
  the push token after sign-in, removes it on sign-out, opens the loot when a push is tapped).
- Push needs a development or EAS build with `google-services.json` (see `app.config.js` and DEPLOY.md);
  Expo Go can't receive remote pushes on Android. Without it, registration is skipped quietly.
- `src/components/` — shared UI (`ui.jsx`, `LootCard`, `Countdown`, `RedemptionCard`, `LootList`, `LootForm` for
  new and edited loot, `BranchFields` for onboarding and Branches); theme tokens in `src/theme.js`.
- `app/business/analytics.jsx` (opened from My loot): 7/30/90-day totals and rates, one metric per day as
  columns (tap one for its number), a "See the numbers" table and the top loot, from `getBusinessAnalytics`.
- Plans and boosts: My loot shows the plan (`getBilling`) and lets a Pro business spend a boost credit
  (`spendBoostCredit`). The app sells nothing: Google Play requires Play Billing for digital goods, so don't add
  a price, a buy button or a link to the website's checkout. Saying it's "on the Loot website" is fine.
- Validate forms with the zod schemas from `@loot/shared` (the API parses with the same ones).
- The Redeem tab scans claim QR codes with `expo-camera` (`codeFromQrPayload` from `@loot/shared` reads them); the
  camera closes when the tab loses focus. The plugin in `app.json` turns off Android audio recording.
- Video: *Edit loot* (`business/edit-loot/[id].jsx`) adds one video of up to 60 s (`expo-image-picker` with
  `['videos']`, `uploadLootVideo`), polling while Stream encodes it; the loot screen plays it with `expo-video`.
  When the API has no Stream settings the button reports video unavailable.
- Business verification: *Edit business* (`business/edit.jsx`) submits a registration number and shows the
  status; admins approve it on the website.
- Photos (loot, logo, banner, profile picture): `components/PhotoButton.jsx` picks one with `expo-image-picker` (library only; its camera and
  microphone permissions are off in `app.json`) and uploads it with `uploadPhoto` from `@loot/shared`.
- `EXPO_PUBLIC_API_URL` overrides the API URL (see `.env.example`); `app.config.js` derives cleartext and ABIs from it.
  `EXPO_PUBLIC_WEB_URL` is the website, used for the privacy policy and terms links and for Share on a loot
  (each hidden when unset). Share sends the website's public loot page, which link previews read. With an
  https website, `app.config.js` adds an Android App Links intent filter for `/loot/` on its host; Expo Router
  opens those links on `loot/[id]` (the website serves `/.well-known/assetlinks.json`).
  `EXPO_PUBLIC_SENTRY_DSN` turns on Sentry error reporting (initialised in the root `_layout.jsx`).
