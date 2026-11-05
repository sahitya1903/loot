# PLAN — Launch Loot, with the website keeping pace with the app

Decision (2026-12-08): the website gets the same business tools as the Android app, built
step by step alongside it, instead of pointing businesses to Android. Every feature step lists
its API, mobile and web parts; a step is done only when all its parts are done.

## Order and why

1. **Launch blockers + deploy first.** WhatsApp template approval, Play review and the Play
   closed test (12 testers × 14 days for personal developer accounts) take calendar time, so
   start them before feature work.
2. **Shared helpers before web business work.** Both apps need the same formatting and form
   logic; it belongs in `@loot/shared` (CLAUDE.md rule), not copied into `apps/web`.
3. **Web business catch-up.** The web has no business side at all (`/pro` is a placeholder), so
   it first gets what mobile already has: onboarding, My loot, create/publish/archive, redeem.
4. **Business features in both apps together.** From here each feature ships on mobile and web
   at once. The API is shared, so web work is UI only.
5. **Growth, then money and scale.**

## Notes per area

- **Web business onboarding** needs a branch location without a phone's GPS: browser geolocation
  plus a typed address, with latitude/longitude editable (map pin picker later with the map view).
- **Web QR redeem** is optional: typing the code stays the main path on a laptop; a webcam
  scanner (BarcodeDetector or a small library) can come later.
- **Web push** is not Expo: it needs a service worker, VAPID keys and a second sender beside
  `expoPush.js` in the alerts fan-out. Scheduled with the "new loot near you" work.
- **Web area picker**: mobile falls back to preset areas when location is denied; the web has
  no fallback yet. Move `PRESET_AREAS` into `@loot/shared` and use it in both.
