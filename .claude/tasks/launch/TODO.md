# TODO — launch (web keeps pace with the app)

## Step 0 — Today, no code
- [x] Commit the pending working-tree changes; push; confirm CI passes on GitHub
- [ ] Start: Meta WhatsApp app + `send_otp` template, Play Console account, Firebase project, domain

## Phase 1 — Launch blockers
- [x] 1. Block claiming your own loot — API 403 `own_loot` + test; hide Claim on mobile and web
- [x] 2. Play reviewer login — `REVIEW_PHONE_NUMBER` / `REVIEW_OTP_CODE` in env + auth service + test
- [x] 3. Account deletion — `DELETE /v1/me` + test; mobile Profile button; web Settings button; public web deletion page
- [x] 4. Privacy policy + terms pages (web); linked from landing footer, mobile Profile, web Settings
- [x] 5. Sentry in API, web and mobile (DSN from env, off locally)

## Phase 2 — Deploy
- [ ] 6. Atlas + Redis (`noeviction`) + API on Railway; `/ready` is ready
- [ ] 7. Website on Vercel; CORS_ORIGINS set; live sign-in works
- [ ] 8. Firebase push in EAS; preview APK; DEPLOY.md §7 checklist on two phones
  - On the phone also check: feed tabs (Nearby · Trending · Following) and Follow against the seeded API; a real
    push on the device build; the map (dev/EAS build only); the business profile screen and *More like this nearby*
- [ ] 9. Play internal test → start the 12-tester / 14-day closed test

## Phase 3a — Shared helpers + web business catch-up
- [x] 10. Move to `@loot/shared`: formatPrice, stockLabel, category/status labels, toE164, expiry presets + tonight(), PRESET_AREAS
- [x] 11. Web area picker (preset areas when location is denied), matching mobile
- [x] 12. Web business onboarding (business + first branch; browser location + address)
- [x] 13. Web "My loot" dashboard (status tabs, publish, archive) replacing the `/pro` placeholder
- [x] 14. Web create loot (same CreateLootBody validation as mobile)
- [x] 15. Web redeem by typing a code

## Phase 3b — Business features, mobile + web together
- [x] 16. Edit loot — mobile screen + web page (PATCH /v1/loot/:id exists)
- [x] 17. Manage branches + edit business profile — mobile + web (endpoints exist)
- [x] 18. QR scanner — mobile (expo-camera); web webcam scanner optional
- [x] 19. Image upload via R2 — API presigned URLs + mobile picker + web file input
- [x] 20. Profile picture — API + mobile + web

## Phase 4 — Growth
- [x] 21. Share previews — server-rendered web loot pages + preview images; mobile Share button; Android App Links
- [x] 22. Live updates on the website (counters, new loot nearby, redemption flips)
- [x] 23. Business analytics — API events + mobile screen + web dashboard page
- [x] 24. "New loot near you" alerts — API + mobile push + web push (service worker, VAPID)

## Phase 5 — Money and scale
- [x] 25. Razorpay boosts + Pro plans — API webhooks + mobile + web checkout
- [x] 26. Separate worker process + k6 load test (claim race, feed latency)
- [x] 27a. Reports + moderation queue, text search — both apps
- [x] 27b. Map view (OpenFreeMap tiles; provider swappable), personalised ranking, reviews, verification, automatic photo moderation (AWS Rekognition), loot video (Cloudflare Stream)
- [x] 27c. App business profiles, unused media cleanup, Voyage recommendations (*More like this nearby*, taste in ranking)
