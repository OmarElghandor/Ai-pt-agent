# MB13 · Beta & store ship checklist

Code scaffolding for store compliance landed with MB13 and the 20r store-readiness pass. Items marked **Omar** are ops / console work that cannot finish in the repo alone.

## App compliance (code)

- [x] In-app account deletion — Settings → امسح حسابي → `POST /api/v2/me/delete`
- [x] Privacy link — Settings → `/privacy` on `API_BASE_URL`
- [x] Terms link — Settings / paywall → `/terms`
- [x] AI consent before first mic/chat send; settings can re-read it
- [x] Report AI reply — chat, role-play, review conversation, explain, practice feedback
- [x] Force-update gate + `min-app-version`
- [x] Sentry tags (version, locale, course, user)
- [x] Mic permission strings (ar + en) via Expo `locales`
- [x] Background audio off (no Library episodes in native v1)
- [x] Paywall + entitlements; subscription sold as higher daily limits
- [x] Store listing copy — `docs/az-talkie-v2/store-listings.md`
- [x] iPad off; light UI
- [x] Usage limits (`LIMIT_REACHED`) on paid model/speech routes

## Omar — before closed test

- [ ] `eas login` + real EAS project id in `app.json`
- [ ] Apple Developer + Google Play (organization preferred)
- [ ] Sign in with Apple enabled for iOS builds; Apple env + 6-month secret renewal on the calendar
- [ ] Google / Apple OAuth redirect `aztalkie://`
- [ ] RevenueCat `premium` entitlement + `default` offering + `REVENUECAT_WEBHOOK_SECRET`; EAS env `EXPO_PUBLIC_REVENUECAT_IOS_API_KEY` and `EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY` (see `docs/az-talkie-v2/26-paywall.md` PW4)
- [ ] Sentry DSN + org/project; EAS env for `EXPO_PUBLIC_SENTRY_DSN` / `EXPO_PUBLIC_SENTRY_ENV`. Builds currently set `SENTRY_DISABLE_AUTO_UPLOAD=true` until org/project/auth token are real
- [ ] `npm run build:preview` → TestFlight + Play internal/closed track
- [ ] Recruit ≥12 Egyptian testers for Play closed test (14 continuous days)
- [ ] Screenshots per `store-listings.md` (ar + en, phone only)
- [ ] App Store privacy nutrition labels + Play Data safety form
- [ ] Account deletion web URL: https://aztalkie.com/delete-account
- [ ] Demo review account (email/password) with progress past day 3
- [ ] Age rating: general; no UGC chat between learners
- [ ] Android submit: internal/draft now; closed-test track for M6; production at launch

## Done when (plan)

Closed test ≥14 days with ≥12 testers; listings + screenshots in both languages; both stores accept the production build; `arz-en` live for public launch.
