# MB13 · Beta & store ship checklist

Code scaffolding for store compliance landed with MB13. Items marked **Omar** are ops / console work that cannot finish in the repo alone.

## App compliance (code)

- [x] In-app account deletion — Settings → امسح حسابي → `POST /api/v2/me/delete`
- [x] Privacy link — Settings → `/privacy` on `API_BASE_URL`
- [x] Report AI reply (B6) — long-press on chat / role-play bubbles → `POST /api/v2/reports` `kind: ai_reply`
- [x] Force-update gate + `min-app-version`
- [x] Sentry tags (version, locale, course, user)
- [x] Mic permission strings (ar + en) in `app.json` / expo-audio plugin
- [x] Background audio mode declared for library
- [x] Paywall + entitlements (MB12)
- [x] Store listing copy — `docs/az-talkie-v2/store-listings.md`

## Omar — before closed test

- [ ] `eas login` + real EAS project id in `app.json`
- [ ] Apple Developer + Google Play (organization preferred)
- [ ] Sign in with Apple enabled for iOS builds
- [ ] Google / Apple OAuth redirect `aztalkie://`
- [ ] RevenueCat + `talkie_premium_6m` + webhook secret
- [ ] Sentry DSN + org
- [ ] `npm run build:preview` → TestFlight + Play internal/closed track
- [ ] Recruit ≥12 Egyptian testers for Play closed test (14 continuous days)
- [ ] Screenshots per `store-listings.md` (ar + en)
- [ ] App Store privacy nutrition labels + Play Data safety form
- [ ] Account deletion also reachable from a web link (Play requirement)
- [ ] Age rating: general; no UGC chat between learners

## Done when (plan)

Closed test ≥14 days with ≥12 testers; listings + screenshots in both languages; both stores accept the production build; `arz-en` live for public launch.
