# 26 · Paywall (iOS + Android), store-compliant

Status: plan + implemented (PW0–PW3), 2026-12-22. App: **az-talkie** (A-Z Talkie). Author: Omar + Claude.
Read with: `20-mobile-rn-plan.md` §6, `00-decisions.md` §0e, `mb13-ship-checklist.md`.

No code in this document by design.

---

## 1. Goal and decisions

**Goal (Omar, 2026-12-22):** the paywall and price plans exist so the app is **ready to ship**. Revenue from the first ~500 users is not a goal; the launch is a market test, and committed learners may get a longer trial.

**Decided by Omar (2026-12-22):**
1. **Prices follow Leya AI (Egypt store):** yearly **EGP 1,799.99**, 3 months **EGP 1,299.99** (configured in App Store Connect / Google Play only, never hardcoded in app or translations).
2. **Free trial: 14 days**, to be revisited later. Trial length lives in the store config, so changing it needs no app build (§4).
3. **What the subscription sells** (`00-decisions.md` §0e): nothing is locked; the subscription gives **higher daily limits** with Nour.
4. **Trial on the yearly and the monthly plan** (O1). Per-plan eligibility is checked at runtime from the store.
5. **Plans may grow to 3 months, 6 months and yearly** (O2) — the plan list is config-driven from the RevenueCat offering, not hardcoded.
6. **First users (O3 = c):** the paywall is built but **hidden behind a server flag** (`V2_PAYWALL_ENABLED`, `V2_PAYWALL_LAUNCH_DATE`, `V2_PAYWALL_MIN_USERS`, with optional `V2_PAYWALL_PREVIEW_EMAILS` for QA/store review) until a user count or a date that Omar sets.
7. **Committed learners (O4):** a learner who reaches **`streak.current >= 10`** (with the existing 2-day grace window) gets a one-time longer trial, granted on the server (`v2_entitlements`, `source: 'promo'`, `period_type: 'trial'`), never overwriting an active paid store/web subscription.
8. **Where the paywall opens (O5):** from an **upgrade button on the header's end side**, when the **trial ends** (once), **after onboarding**, from the **`LIMIT_REACHED` sheet**, and from **Settings → Subscription**.
9. **Monthly plan: EGP 300** (Q1, configured in stores only).
10. **The 10-day streak gives +14 days** (Q2).
11. **While the paywall is hidden, every learner gets the subscriber limits** (Q3).
12. **The upgrade button follows the screen direction** (Q4): top left in Arabic (RTL), top right in English (LTR) — logical end side.
13. **O6 — Trial-ending reminder toggle:** **kept** (local notification 2 days before the trial ends via `expo-notifications`).
14. **O7 — Subscription service:** **keep RevenueCat** (`react-native-purchases` + `/api/v2/webhooks/revenuecat`).

**Still open (Omar):**
- Q5 · Prices for 3 / 6 months, if those plans are added.

## 2. Store rules the paywall must meet

Both stores reject or remove apps for unclear subscription terms. Every rule below applies to every screen that sells the subscription (paywall, limit sheet's subscribe step, onboarding offer).

**Price and terms**
- The **amount actually billed and its period** (localized store price + period) is the biggest price text on the screen. A per-month figure may appear only smaller and clearly secondary.
- Every price comes from the store at runtime (RevenueCat offering, localized price string). **No price or trial length is typed into the app or the translation files.**
- Under the button, always: it **renews automatically**, the price per period, and **how to cancel** (in App Store / Google Play settings, naming the right one per platform).
- **Trial wording** (only when the learner is eligible for the selected plan, §3.3): length of the trial, that nothing is charged today, the **date** the first charge happens, and the amount then. The trial may not be shown bigger than the price that follows it.
- Links on the paywall itself: **Terms of Use** and **Privacy Policy** (web pages, same links in the store listing and in settings). **Restore purchases** button.
- What the subscription gives, stated honestly: the free vs subscriber daily limits side by side (numbers from the server config, read from the API). No "unlock everything" wording, since nothing is locked.

**Not allowed**
- Any mention of, link to, or hint at the web / InstaPay / Vodafone Cash package or its lower price (anti-steering; Egypt has no billing-choice exception).
- Claims we can't prove: no user counts, no "50x cheaper than a human tutor", no fake reviews or avatars implying real people.
- A hidden, delayed or tiny close button; a paywall that blocks the app; pre-selected add-ons; fake countdown timers.
- Hiding alternative plans or making the trial look like the only choice.

**Store-side requirements**
- Apple: subscription products submitted with an app version, each with a review screenshot of the paywall; subscription group with display names in Arabic and English; intro offer = free trial on the plans Omar chooses (yearly and monthly per O1).
- Google: one subscription with base plans (yearly, monthly, optional 3-month / 6-month), auto-renewing; free trial offer (14 days, eligibility "new customers only") on the plans Omar chooses.
- Both: in-app account deletion (done), and deleting the account does **not** cancel a store subscription — say so on the delete confirmation with a "manage subscription" button.

## 3. Screens

### 3.1 Where the paywall appears
- **After onboarding** (when `paywall_visible` and not already active): close («بعدين» / "Later") visible from the first frame; closing goes to home.
- **Upgrade button at the header's end side** (top left in Arabic RTL, top right in English LTR): opens the paywall from Home, Cards, and Talk when `paywall_visible && !active`.
- **When the trial ends**: shown **once**, on the first open after the trial end date (persisted in secure storage per user + expiry timestamp).
- **`LIMIT_REACHED` sheet**: its "Subscribe" button opens the paywall (shown only when `paywall_visible`).
- **Settings → «الاشتراك» / "Subscription":** status, plan, renewal or trial-end date, «إدارة الاشتراك» (opens the store's subscription page), restore, subscribe (when visible & not active).
- Never on normal app launch for returning users, never mid-lesson.

### 3.2 Paywall layout (top to bottom)
1. Close (X, or «بعدين» from onboarding) at the top start corner, always visible from frame 1.
2. Title: «اتكلم أكتر مع نور كل يوم» / "Practice more with Nour every day".
3. Free vs subscriber table: one row per limited kind (chat turns, role-play calls, review talk, mic answers, explain answers), two columns «مجاني / مشترك», numbers from the API. Line under it: «الدروس والكروت والمراجعة مفتوحين للكل، من غير حد.»
4. Config-driven plan cards from RevenueCat's current offering (`ANNUAL` sorted first & pre-selected with «الأوفر» / "Best value"; additional `SIX_MONTH` / `THREE_MONTH` / `MONTHLY` packages rendered automatically):
   - Billed store price per period — **largest price text**.
   - Trial line if eligible for that plan (dynamic duration from the store offer), strictly smaller.
   - Small secondary per-month figure (when period is not monthly), strictly smaller.
5. Main button: eligible for selected plan → «ابدأ {duration} مجانًا»; otherwise «اشترك».
6. Terms block (readable, never lighter than secondary text color):
   - Trial: nothing charged today, exact computed first billing date, billed price and period, auto-renew until cancelled.
   - No trial: auto-renews at billed price and period until cancelled.
   - Both: how to cancel in `App Store` (iOS) or `Google Play` (Android) settings at least 24 hours before renewal.
7. Toggle «فكّرني قبل ما التجربة تخلص» (on by default, shown only when selected plan has an eligible trial): local notification 2 days before the trial ends.
8. Footer links: «شروط الاستخدام» · «سياسة الخصوصية» · «استرجاع المشتريات».

All text comes from translation files (`ar-EG`, `en`); `{date}`, `{price}`, `{period}`, `{duration}`, and `{store}` are filled at runtime from the store offer and platform.

### 3.3 Trial eligibility
- On iOS: call RevenueCat `checkTrialOrIntroductoryPriceEligibility(productIds)`; show trial wording **only** for `INTRO_ELIGIBILITY_STATUS_ELIGIBLE` (2). Unknown/error/ineligible → `false`.
- On Android: Google Play omits `freePhase` on `defaultOption` when the account is ineligible; show trial wording **only** when `freePhase` exists with `amountMicros === 0`.
- Not eligible → **no trial wording anywhere** (CTA says «اشترك», no date line, no toggle).
- One promo trial grant ever per user (`promo_trial_granted_at` on `v2_entitlements`).

### 3.4 After purchase
- Success screen: «اشتراكك شغال» + trial end date if in trial. App polls `GET /api/v2/entitlements` (up to ~10 s) while showing "activating…", then continues quietly if webhook is still arriving.
- Cancel during trial → access stays until trial end date (`will_renew: false`), then free tier.
- Refund (`CANCELLATION` with `cancel_reason === 'CUSTOMER_SUPPORT'`) → access ends immediately.
- Billing issue → store grace period keeps subscriber tier with `billing_issue: true`; app shows «في مشكلة في الدفع» banner with "Manage subscription".

## 4. Server and config

- RevenueCat: entitlement `premium`, offering `default`. Plans and trial offers are managed in the stores + RevenueCat dashboard with no app rebuild required.
- Launch gate env vars (`lib/v2/entitlements/paywallGate.ts`):
  - `V2_PAYWALL_ENABLED` (`true` forces visible)
  - `V2_PAYWALL_LAUNCH_DATE` (ISO timestamp)
  - `V2_PAYWALL_MIN_USERS` (positive integer; cached `v2_users` count)
  - `V2_PAYWALL_PREVIEW_EMAILS` (comma-separated QA / store-review emails)
  - When hidden: `tier` resolves to `'subscriber'` for usage limits (`Q3`).
- Promo access (O4/Q2): `v2_entitlements` stores `source: 'promo'`, `period_type: 'trial'`, `promo_trial_granted_at`, `expires_at` (+14 days when `streak.current >= 10` and never previously granted, without overwriting active paid store/web access).
- Webhook (`/api/v2/webhooks/revenuecat`, constant-time `REVENUECAT_WEBHOOK_SECRET` check, fail closed 401) handles: `INITIAL_PURCHASE`, `RENEWAL`, `UNCANCELLATION`, `PRODUCT_CHANGE`, `NON_RENEWING_PURCHASE`, `CANCELLATION` (keep until expiry or immediate on `CUSTOMER_SUPPORT` refund), `EXPIRATION` (preserving `period_type`), `BILLING_ISSUE` (grace period), and `TEST` (no-op).
- `GET /api/v2/me/summary` returns `entitlement` and `usage` (including both tiers' limits) alongside the existing summary.

## 5. Tasks

- **PW0 · Docs** — `docs/az-talkie-v2/26-paywall.md` added; pointers from `20-mobile-rn-plan.md` §6, `README.md`, `mb13-ship-checklist.md`.
- **PW1 · Products and entitlement plumbing** — retire `talkie_premium_6m`, add `period_type` / `platform` / `will_renew` / `billing_issue` / `promo_trial_granted_at`, webhook events, paywall server gate, 10-day streak promo, summary fields, period-neutral `/terms`.
- **PW2 · Paywall screen** — dynamic RevenueCat plans, per-plan trial eligibility, §3.2 layout, platform cancel wording, restore, links, trial-ending reminder toggle, post-purchase activation polling.
- **PW3 · Entry points and settings** — logical-end upgrade button on Home/Cards/Talk, post-onboarding soft offer, one-time trial-ended offer, `LIMIT_REACHED` → paywall, Settings → Subscription card, delete-account store-cancellation notice + Manage button.
- **PW4 · Store setup (Omar, no code)** — App Store Connect group + products + 14-day free trial + review screenshots; Play subscription + base plans + 14-day offer (new customers); RevenueCat `premium` entitlement + `default` offering + webhook; env vars (`REVENUECAT_WEBHOOK_SECRET`, `V2_PAYWALL_ENABLED`, optional `V2_PAYWALL_PREVIEW_EMAILS`, `EXPO_PUBLIC_REVENUECAT_*`).
