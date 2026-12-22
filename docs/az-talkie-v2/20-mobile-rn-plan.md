# 20 · Mobile app (iOS + Android, React Native)

Status: plan, 2026-12-18 (rev 5.1: adopted into repo — doc cross-refs fixed, repo name = `ai-agent-talk`, B-task inventory, STT = `/api/v2/stt`, MB0 web stays at repo root; rev 5 content otherwise unchanged). Author: Omar + Claude. Implementation: Cursor.

Read first: `AGENTS.md`, `00-decisions.md` (§0 platform, §0b accounts, §0d pairs/courses), `10-auth.md`, `05-design-system.md`. Where this doc disagrees with older `00` wording about “PWA only” or “RTL forced”, **`00` (after MB0) and this doc agree**: native apps + PWA; direction follows `ui_locale`. §2.9–§2.12 apply to the web too.

No code in this document by design (except the §11 API audit table and shared schema paths named by MB1).

---

## 1. What we are building

- **One React Native app, two stores** (App Store + Google Play), for **learners only**. The admin dashboard, library admin and generation pipeline stay on the web. Nobody generates content from a phone.
- **No second backend.** The existing Next.js app on Vercel (`aztalkie.com`) stays the only server. The mobile app calls the same `/api/v2/*` routes the PWA calls. Every rule already in the docs (user id from the session only, `v2_` collections, grader/reactor inside the answer route) holds unchanged.
- **The interface is multilingual from the first screen** (§2.9): every UI string comes from translation files, and the layout works in both right-to-left (Arabic) and left-to-right (English and others).
- **Each language pair has its own parallel agent** (§2.11) and **each course has its own curriculum** (§2.12). The existing Egyptian → Portuguese agent and curriculum are not changed.
- **Main product pair: Egyptian Arabic → English** (`arz-en`). Then Egyptian Arabic → German (`arz-de`), then English → German (`en-de`).
- The PWA is not removed. It becomes the web version and the place where web payments happen (§6).

## 2. Decisions

### 2.1 Framework and tooling

- **Expo (managed) + Expo Router + EAS** (Build, Submit, Update). Current SDK at time of writing is 58; start on the newest stable SDK, New Architecture only.
- **Development builds, not Expo Go.** Google/Apple sign-in, native audio and in-app purchases need native modules that Expo Go can't load.
- **EAS Update** for JS-only fixes, including translation fixes. Native changes go through a store build.
- **Crash + error reporting** from day one (Sentry or equivalent), tagged with app version, UI language, pair, course and user id.

### 2.2 Repo layout (decided MB0)

Workspace inside **`ai-agent-talk`** (npm `a-z-talkie`):

- **Web stays at repo root** (not moved under `apps/web` yet) so Vercel keeps deploying `aztalkie.com` with zero Root Directory change. Treat the root Next.js app as the web client + API.
- `apps/mobile` — the Expo app.
- `packages/shared` — everything both apps must agree on: zod schemas of API requests/responses, lesson/card/practice/library content types, the tag scheme parsers (per pair, §2.11), **the translation files (§2.9)**, the pair and course registry (§2.11–§2.12), theme tokens, the item-state stage names.

Rule: **a content or API shape is defined once, in `shared`; a UI string is defined once, in the translation files.** The mobile app never re-declares a type or hardcodes a string.

A later physical move of the Next app into `apps/web` is optional and only after Vercel Root Directory is set; it is not required to start mobile.

### 2.3 Sign-in

- **Better Auth Expo plugin** on the server (added to the existing Better Auth config) and its client in the app; the session token lives in the device secure store and is sent with every API call.
- **Google sign-in** on both platforms, through the system browser and back into the app via its own URL scheme (`aztalkie://`).
- **Sign in with Apple on iOS.** App Store guideline 4.8 requires an equivalent privacy-friendly login next to Google; in practice reviewers expect Sign in with Apple and reject e-learning apps without it. This closes the "Apple sign-in: decide after pilot" open item in `00` §11 for iOS.
  - Apple "hide my email" addresses won't match Langify emails; the Langify link simply doesn't happen for them. That's acceptable.
- Onboarding: **interface language** (pre-selected from the phone's language) → **course** (only `live` courses are shown; with one live course the step is skipped) → **goal question** if the course has one (§2.12) → name → gender → reminder time → day 1. "امسح حسابي" is reused as in `10-auth.md`; in-app account deletion is a store requirement on both stores.

### 2.4 Look, fonts

- Theme tokens from `05-design-system.md` move into `packages/shared` and both apps read them.
- Styling: NativeWind if its current release supports the Tailwind version the web uses; otherwise plain style objects built from the same tokens. Decide in the M1 spike.
- Fonts embedded in the app: the Arabic + Latin pair from `05-design-system.md`. The font is picked per script, not per screen, so a Latin-script word inside an Arabic line uses the Latin face and the reverse.
- Stitch designs stay the visual target. They were drawn RTL; each screen gets an LTR check in M1 (§2.10).

### 2.5 Audio (the most important native part)

- **Recording:** native recording for every mic (lesson questions, review, role-play, free chat). Phones record AAC/m4a, the browser records webm/opus — the STT route must accept both (server task B4).
- **Playback queue:** one shared audio player service that plays target-language segments and helper-language segments in order, fetches them in parallel, and never lets the helper fetch block the target audio (same rule as the web). Which voice/engine plays each segment comes from the pair config (§2.11): Egyptian → OmniTTS; pt-PT, English and German → their own Azure voices (accent per course: e.g. US or UK English, chosen in the course config).
- **Voice-first chat:** hold-to-talk and tap-to-talk; the call screen keeps the screen awake.
- **Library:** episodes play with lock-screen / notification controls and keep playing with the screen off; the transcript highlight follows playback position. Episode audio is downloaded once and cached.
- **Audio session rules:** pause on phone calls and headphone unplug, duck other apps' audio while the tutor speaks, respect the iOS silent switch for UI sounds only.

### 2.6 Streaming, network, offline

- Chat replies stream as on the web. Confirm in the M0 spike that the app reads the existing streaming routes chunk by chunk; if not, use a streaming-capable fetch library, not a server change.
- **Online-only:** free chat, role-play, review conversation, generation-on-demand.
- **Works offline once opened:** lessons already loaded, flashcards (including the verbs deck), downloaded library episodes, micro clips seen, **and all translation files** (they ship inside the app, §2.9). Answers given offline are queued and sent in order when back online.
- Images come from Cloudinary at the size the screen needs, cached on disk.

### 2.7 Notifications

- v1: **local** daily reminder at a time the learner picks in onboarding, written in the learner's interface language.
- v1 also: **local «جلسة الليل جاهزة · N كارت» notification** (`21-daily-review` §1). The summary endpoint returns the evening session's open time and card count; the app reschedules the local notification every time home loads or a session ends. No server push needed for it.
- Later: server push. Needs a push-token field and `ui_locale` on `v2_users` (B7) so the server sends the text in the right language.

### 2.8 Versioning and forced update

- Every request carries app version, platform and **UI language** in headers. The pair and course are **not** taken from headers — the server reads them from the user (§2.11).
- A public `min-app-version` endpoint; below it the app shows one blocking screen with a store button.

### 2.9 Languages (i18n)

Three different "languages" exist in az-talkie and must never be mixed up in code:

| Name in code | What it is | Example | Who decides |
|---|---|---|---|
| **UI language** (`ui_locale`) | buttons, titles, menus, errors, onboarding, paywall, notifications | `ar-EG`, `en` | the learner, in onboarding/settings |
| **Target language** (`target_lang`) | the language being learned | `en`, `de`, `pt-PT` | part of the pair |
| **Helper language** (`helper_lang`) | the coach's explanations, hints, «ممكن تقول…», translations under sentences | Egyptian Arabic, English | part of the pair (§2.11) |

Rules:

- **No UI text in components, ever.** Every visible string is a key in the translation files (`packages/shared/i18n/<locale>/…json`), grouped by area (auth, home, lesson, cards, practice, talk, library, settings, paywall, errors). A lint rule fails the build on a raw string in a component; a test fails when a key exists in the source locale but is missing in another.
- **Source locale is `ar-EG`** (the copy already written in the docs). Second locale at launch: **`en`** (needed by the `en-de` course and non-Arab users). More locales are just new folders; no code change.
- **One i18n library used by both web and mobile** (i18next family is the safe choice: works in Next.js and React Native, supports Arabic's six plural forms and context). Keys and files are shared; only the loader differs per app.
- **Plurals and gender through the library, not string building.** Arabic plurals ("كلمة / كلمتين / ٣ كلمات / ١١ كلمة") and addressing the learner by gender («إنت / إنتي», «خلّصت / خلّصتي») use the library's plural + context features, fed by the learner's `gender` from `v2_users`. Never concatenate translated pieces.
- **Numbers, dates, prices** formatted with the platform's locale formatting (Arabic-Indic or Western digits per locale setting; EGP prices from the store, already localized).
- **The server never sends UI sentences.** API errors and statuses come back as codes (`QUOTA_REACHED`, `LESSON_GENERATING`…) with parameters; the app turns them into text. Exception: content (lessons, chat replies, coach lines) — that belongs to the pair and course, not the UI.
- **Existing Egyptian UI strings in the web app** (side rail labels, "ادخل بحساب Google", "امسح حسابي", footer, buttons) move into the `ar-EG` file in M1-web; the web then reads them the same way.
- **Coach templates in code** (reopen line «طيب نرجع: …», off-plan nudge «تعالى نكمّل…», plan-done note) are **not** UI strings: they belong to the pair's agent and live in that agent's own folder (§2.11). The existing Egyptian templates stay exactly where they are.
- **UI language and pair are independent but defaulted together:** Arabic UI pre-selects an Arabic-helper course, English UI an English-helper course; the learner can override either.
- **Store listings** (name, subtitle, description, screenshots) in Arabic and English.
- Changing UI language in settings: same direction → instant; different direction → the app restarts itself once (§2.10) after a one-line confirmation.

### 2.10 Direction: RTL and LTR (replaces "RTL forced at app start")

- **Direction follows the UI language**: `ar-*` → RTL, `en` / `pt` / `de` / `es` → LTR. Not hardcoded anywhere.
- On mobile, the app sets the platform's layout direction from the UI language at start. When the learner switches to a language with the other direction, the app reloads once — the native layout direction can't flip live reliably. This is rare and acceptable.
- **Layout uses logical sides only:** start/end, never left/right, for margin, padding, position, borders, text alignment and swipe direction. A lint rule flags left/right in styles. Same rule on the web (logical CSS properties, `dir` on the root from the UI language — the current hardcoded `dir="rtl"` is removed).
- **What flips with direction:** back/forward arrows, chevrons, progress bars and the day map path, carousel swipe direction (vocab carousel, flashcards, micro clips), the call screen's controls order, chat bubble sides (learner on the end side, character on the start side).
- **What never flips:** media controls (play/seek follow the timeline convention), the audio waveform, images and illustrations, logos, the Google/Apple buttons, verb tables, and anything inside a target-language segment.
- **Mixed text (bidi):** every content segment carries its language from the pair's tag scheme, and each segment is rendered with its own direction, whatever the UI direction is. An English or German word inside an Arabic sentence keeps its LTR order; punctuation stays with the right side. With an English helper everything is LTR, but the per-segment rendering is the same code. This matters most in: chat bubbles, explain cards, the transcript highlight, flashcard backs, hints.
- **Testing:** every screen is checked in both directions (§8). A **pseudo-locale** (English text made 30% longer, LTR) and running the Arabic app in LTR by mistake are the two quick checks that catch truncated buttons and wrong-side icons.

### 2.11 Language pairs — parallel agents

**Decision (Omar, 2026-12-07):** each language pair gets its own parallel agent, built **beside** the existing one; the existing Egyptian → Portuguese agent is **not changed**.

**Pair order (decided 2026-12-07):**

| Order | Pair id | Helper → target | Role |
|---|---|---|---|
| — | `arz-pt-PT` | Egyptian → European Portuguese | existing, untouched (Omar's own use, Portugal audience) |
| 1 | `arz-en` | Egyptian → English | **main product pair**, Egypt market |
| 2 | `arz-de` | Egyptian → German | Egypt market |
| 3 | `en-de` | English → German | English-speaking learners |

`en-pt-PT` is not planned.

- **Pair registry** (one file in `shared`): for each pair — id, helper and target language, status (`dev` / `beta` / `live`), the agent folder it uses, the course(s) it serves (§2.12), tag set, TTS engine/voice per language, STT languages to accept, persona names.
- **One folder per agent, copied, not shared.** A new pair starts as a copy of an existing agent folder (prompts, persona cards, coach templates, explain-card rules, tag parser config, test scripts) and is then rewritten for its languages. No `if (pair === …)` branches inside the existing agent. The two Egyptian-helper pairs (`arz-en`, `arz-de`) copy from `arz-pt-PT`, keeping the Egyptian coaching voice; `en-de` copies from `arz-de` once that one is stable.
- **Routing in one place.** Each conversation/answer/generation route asks the registry which agent serves the current user's pair and calls it. This dispatcher is the only new code the existing flow sees; with no pair set, it returns the existing agent, so today's behaviour is identical.
- **The server decides the pair, not the client.** The pair comes from the signed-in user's `active_course` (B10). A request can't pick another one, same rule as the user id.
- **Tags:** the existing `ar` / `arz` / `pt` scheme stays untouched for `arz-pt-PT`. Each new pair declares its own tag set in the registry (`arz-en`: `ar` / `arz` / `en`; `arz-de`: `ar` / `arz` / `de`; `en-de`: `en` / `de`). The shared parser reads the tag set from the registry; renderers only see "helper segment" vs "target segment".
- **Models and costs:** each agent picks its own models in its folder. English is the language most models handle best, so `arz-en` may run on cheaper models than Portuguese needed — test it, don't assume.
- **Tests:** each agent keeps its own test set. The existing `arz-pt-PT` tests must pass unchanged after the dispatcher lands — that is the proof nothing existing moved.
- **Known trade-off (accepted):** a fix in one agent doesn't reach the others automatically. Keep a short **pair parity checklist** in the registry doc listing behaviours every agent must have (correction always shown, never a closed ending, simple language, hint shows a word or two not the answer, mic scoring at 80%…), and tick it per pair before going `live`.

### 2.12 Courses — a curriculum per audience (new)

**Decision (Omar, 2026-12-07):** the curriculum is reviewed and rebuilt per course, because the learner is different. Someone in Egypt learning English to speak it is not the same person as someone living in Portugal learning to handle daily life. Same principle as before ("the user learns, the user uses"), applied to each audience's real life.

- **A course** = a pair + an audience + its own curriculum. Most pairs have one course; a pair can have more later (e.g. German for moving to Germany vs German exam prep). The learner picks a **course**; the course points to its pair (and so its agent).
- **Everything "what to learn" is per course, not per target language:** core-items (words, phrases, grammar, weights), lesson order and situations, role-play scenes, library episode situations, micro-clip series, free-chat topic bank, custom-lesson topic bank, practice/review question themes. This replaces the rev-3 idea that core-items are shared by target language.
- **The existing `arz-pt-PT` curriculum is untouched** and becomes course `arz-pt-PT-portugal`.
- **Each course starts with a course brief** (one doc per course, written and approved before any generation): who the learner is, why they learn, where they'll use it, the situations that matter most, the level target, what to leave out. Generation reads the brief; reviews check against it.
- **First draft of the three briefs, for Omar to correct** (assumptions, not decisions):
  - `arz-en` — Egyptians who need to *speak* English: work (meetings, emails read aloud, interviews, customers, freelancing calls), daily conversation, travel, small talk with foreigners, understanding videos. Many already know school English passively, so the gap is speaking confidence and listening, not grammar from zero; placement matters (start at A1 or A2). Settings are Egypt and international (office, call, airport, hotel), not life abroad.
  - `arz-de` — Egyptians learning German to move to Germany (work, Ausbildung, study, family). Two needs: life in Germany (Amt, flat, doctor, work, bank) and the official exam the move usually needs (Goethe / telc levels A1–B1). The brief must say how far the course goes toward exam format (exam-style practice as a separate track inside the course, not mixed into lessons).
  - `en-de` — English speakers living in or moving to Germany: daily life and work, same situation list as `arz-de` but explained in English; exam track optional.
- **Shared engine, separate content.** Screens, practice engine, SRS stages, 80% mic scoring, role-play/free-chat mechanics are the same code for every course. Only content and the agent differ.
- **Images:** the watercolour style stays; backgrounds follow the course's world (Lisbon for Portugal, Egypt/international for `arz-en`, German cities for the German courses). An image can be reused across courses only when the item and setting both fit (e.g. object-focused vocab images); scene images are per course.
- **Progress:** item states are keyed by user + course (curricula differ, so item ids differ). Switching course keeps the old course's progress for when the learner comes back. Optional later: map shared words by a lemma id so a German word learned in one German course counts in the other.
- **Review before generation, per course:** the rule "review lesson data before generation so nothing is generated twice" applies to every course. A native or fluent reviewer per target language is far easier to find for English and German than it was for European Portuguese — plan one for each course's first 2 weeks before release.
- **Admin:** the language switch becomes a **course switch**; generation, images and decks run per course.

### 2.13 Backend = the web service, API-first (new, rev 5)

- The Next.js app on Vercel is the **only backend**. The mobile app talks to it **only through `/api/v2/*`** over HTTPS with the session token header (B1). No direct Mongo, Cloudinary admin or model-provider calls from the app; no keys in the app except public ones (Sentry DSN, RevenueCat public key).
- **Every learner screen must have its data behind an API route.** Anything the web pages get today through server components reading the DB directly, or through server actions, is invisible to the app. Task MB1 lists every learner page with its data source; each gap gets a route (B11) that the web page then also uses, so both clients read the same thing.
- **The server owns every rule:** unlocking by `seq`, session queues (morning / evening, layers A / B / C, week review), SRS stages and `itemProgress` counts, the 80% mic score, entitlements, the active course. The app shows what the API returns and never recomputes a count or a queue. Only `/api/v2/answers` writes item state — same rule as the web.
- **Contract in one place:** request and response shapes for every route the app calls live as schemas in `packages/shared` (§2.2). The web routes validate their output with them; a contract test calls each route on a seeded test user and checks the shape. A route change that breaks the schema fails the web build, not the phone.
- **Old app versions:** a field is only ever added to a response, never renamed or removed, while any supported app version reads it. Breaking changes go through `min-app-version` (§2.8).

### 2.14 Shared logic: lift, then port (new, rev 5)

The fastest way to "generate the whole app" without two diverging products:

1. **Lift.** Pure logic that today lives inside web React components moves into `packages/shared` first, with the web switched to import it and all existing web tests passing unchanged. Candidates already known from the docs and code: the lesson chat turn builder and filler rotation (`23-lesson-chat` §4–§6, `lib/v2/lessonChat/buildTurns.ts`), the deck session queue rules (`advanceDeckSessionQueue` in `lib/v2/decks/sessionEnd.ts`, `25-review-layers` §3), the tag parser and segment splitter, the week grouping display helpers, `buildMeSummary` display mapping, number / date formatting, reply-chip logic, the answer-result display mapping.
2. **Port.** The mobile screen is then built from the shared logic + React Native components + the screen's Stitch design. The screen's own doc stays the spec; the mobile task only adds what is native (audio, gestures, safe areas, haptics, keyboard).
3. **Rule:** if Cursor finds itself re-writing logic that exists on the web, it stops and lifts it instead. No `if (Platform…)` inside shared logic; platform differences live in the app layer.

## 3. Screen map — what ships in mobile v1

In priority order (build order follows this). Rev 5 adds what was decided after 2026-12-07; each screen's own doc is its spec.

1. **Sign-in and onboarding:** Google, Apple on iOS; UI language → course → goal question → name → gender → **study level** (minutes per day, `21-daily-review` §3) → reminder time. Settings: UI language, course, study level, Nour's voice on/off, lesson mode (chat / pages). Delete account, privacy link.
2. **Home** (`23-weekly-home`, `21-daily-review` §2, `25-review-layers` §5): the «مراجعة النهارده» card at the top (morning / evening rows, «كلام الشغل» row while the work deck is intensive, level label); the current week open (days by `seq`, studied / mastered counts, one deck tile per lesson day, the week's verbs tile, «مراجعة الأسبوع»); the light-day hero «يوم راحة»; past weeks folded, next week locked. All from `GET /api/v2/me/summary`.
3. **Lesson player** (`23-lesson-chat`): **chat mode is the default** — Nour's bubbles with her recorded audio playing on appear, the floating down arrow, past steps collapsed, the embedded StoryPlayer, item cards, micro checks, pattern, لاقي الصورة, story test, أسئلة اليوم, close summary, resume recap. **Pages mode** behind the slides icon, same position on switch.
4. **Flashcards module:** levels tab (weeks of 6 decks, «راجع كروت الأسبوع N»), «الشغل» tab with its own review, verbs tab, themed and custom decks; deck open screen «ذاكر / تصفّح»; one session screen with the session rules of `25-review-layers` §3; end screens with before → after counts.
5. **Review sessions** on the same session and practice screens: morning / evening (layer B), work words (A), level week (C), «مراجعة الأسبوع» (question-based).
6. Practice engine (chat-style review over the last-3-lessons window), with the mic answers of `22-speech-answers` (STT → 80% score).
7. Role-play call.
8. Conversations: «دروس مخصصة» and «كلام حر».
9. Library (player + transcript + tap word → deck).
10. Micro clips.
11. Review conversation (last-3-lessons, background prepared).
12. Paywall + subscription status.

Not in mobile: admin dashboard, library admin, image pipeline (MAI), bulk generation, characters admin, regenerate buttons, **live classes (the English spin-off stays web for v1, §9 q12)**, the photo-to-flashcards feature (add it to mobile when it exists — the camera is its natural home). The admin stays Arabic-only; it does not need i18n.

## 4. Phases

Rough sizes assume Omar alone with Cursor, part-time. Google's closed test (§7) runs in parallel to M6. **The `arz-en` course (track C) is on the critical path for the public launch** in Egypt: the app shell (M0–M5) can be built and beta-tested on `arz-pt-PT`, but the store launch waits for `arz-en` to be `live`.

**M0 · Prep and spikes (≈1 week)**
- Apple Developer and Google Play accounts (§7); reserve "A-Z Talkie" / bundle id on both stores now.
- Workspace split (§2.2) with the web app still deploying to Vercel unchanged.
- Spikes on a real iPhone and Android phone: Google sign-in round trip; record 5 s → STT → reply; stream one free-chat reply; play mixed Arabic/target audio queue; render one mixed bubble in both RTL and LTR UI, and switch UI language with a direction change (reload) without losing the session.
- Done when: all spikes work on both phones, results written into this doc.

**M1 · Skeleton + i18n foundation (≈1–1.5 weeks)**
- i18n library wired in `shared`, `ar-EG` + `en` files, missing-key test, no-raw-string and no-left/right lint rules, pseudo-locale.
- Expo Router tabs, theme tokens, fonts, direction from UI language, auth + onboarding + settings + delete account, version headers, forced-update screen, error reporting.
- **M1-web:** move the web's hardcoded UI strings into `ar-EG`, `dir` from UI language, logical CSS sides. Can run in parallel.
- Done when: a new account goes sign-in → onboarding → empty home on both platforms in Arabic and in English, with correct direction in each, and the lint rules pass.

**M2a · Home and lesson (≈2–3 weeks)** — screens 2–3: weekly home + sessions card, lesson chat mode with Nour's audio, pages mode.
- Done when: a lesson day completes end to end in chat mode on a phone, in both UI languages, switching to pages and back mid-lesson keeps the position, and progress shows on the web with the same account.

**M2b · Cards and review sessions (≈2 weeks)** — screens 4–5, the evening-session local notification.
- Done when: morning and evening sessions, the work layer and a level-week review all run on a phone; counts on home match the web for the same account.
- **Internal build for Omar from here** (TestFlight + Play internal track) on `arz-pt-PT`, so he studies on the phone toward 2027-01-18 while the rest is built (§9 q13).

**M3 · Practice and voice (≈2–3 weeks)** — screens 6–8, the shared audio player, mic flow with the 80% scoring, streaming chat.
- Done when: a 30-minute daily session (review + one role-play) runs on a phone with no web fallback, in both directions.

**M4 · Library, micro clips, review conversation (≈2 weeks)** — screens 9–11, background audio, downloads, offline answer queue.

**M5 · Payments (≈1–2 weeks)** — §6, screen 12. Paywall copy in both languages; prices from the store.

**M6 · Beta (≥2 weeks, partly parallel)** — TestFlight for iOS, Google closed test with ≥12 testers for 14 continuous days. Testers are Egyptian learners on the `arz-en` course (beta) — they are the launch audience.

**M7 · Store submission and launch** — listings in Arabic and English, screenshots per language and direction, privacy labels / data safety form. Launch with `arz-en` live. Then the launch push with the €1,000 budget.

**Track C · Courses and agents, parallel to M0–M5**
- **C1** Pair + course registry, dispatcher, `active_course` (B10). Existing agent and curriculum registered as `arz-pt-PT` / `arz-pt-PT-portugal`, untouched. Done when: all existing tests pass unchanged and nothing visible changed.
- **C2** `arz-en` course brief (§2.12), approved by Omar. Then the `arz-en` curriculum: situation list, core-items with weights, lesson order, placement (A1 / A2 start), role-play scenes, free-chat and custom-lesson topic banks, library situations, micro-clip series. Reviewed before any generation.
- **C3** `arz-en` agent: copy the `arz-pt-PT` folder, rewrite prompts, persona, coach templates, explain rules and tests for English; tags `ar` / `arz` / `en`; English Azure voice.
- **C4** Generate `arz-en` days 1–3 end to end (lessons, cards, questions, images in the new settings), review, then the rest in batches.
- **C5** Run the free chat, custom-lesson, role-play and review test scripts for `arz-en`; tick the pair parity checklist; `beta` for M6, `live` for M7.
- **C6 (after launch)** `arz-de`: brief (incl. the exam-track decision), curriculum, agent copied from `arz-pt-PT`, same C2–C5 steps.
- **C7 (after `arz-de`)** `en-de`: brief, curriculum (can start from `arz-de`'s situation list), agent copied from `arz-de`, English UI default.

## 5. Server changes (web repo, small)

Inventory (2026-12-18, MB0): what already exists vs still to do.

- **B1** Better Auth: Expo plugin, Apple provider, app scheme as a trusted origin. Session can arrive as a header as well as a cookie; the session helper is still the only source of the user id.
  - **Partial:** Apple (and Facebook) providers already wired when env is set (`lib/v2/auth`). Cookie sessions work for the PWA. **Still needed:** Better Auth Expo plugin, `aztalkie://` in trusted origins, session token via Authorization header for the native client.
- **B2** `min-app-version` endpoint; log the version and UI-language headers. **Done (MB3/MB8):** `GET /api/v2/min-app-version`; mobile force-update gate + shared schema.
- **B3** Entitlements (§6): `v2_entitlements` keyed by v2 user id; the paywall check reads only this. One subscription covers every course. **Done (MB12 core):** `GET|POST /api/v2/entitlements`, `POST /api/v2/webhooks/revenuecat`, shared `isEntitlementActive`.
- **B4** STT for mobile: **`POST /api/v2/stt`** (new v2 route; mobile never calls legacy `/api/stt`). Accepts m4a/AAC as well as webm/opus, and the languages listed for the user's pair. Legacy [`app/api/stt`](../../app/api/stt/route.ts) may keep serving the PWA until it is switched over. **Done (MB1):** v2 route added; pair-specific language allow-list still soft (Whisper hint only).
- **B5** Audio and image URLs returned by the API are absolute and cacheable. **Partial / audit in MB1.**
- **B6** "Report this reply" endpoint for AI messages (§7), storing pair and course too. **Done (MB13):** `POST /api/v2/reports` with `kind: 'ai_reply'`; mobile long-press on chat/role-play bubbles.
- **B7** `ui_locale` and push token on `v2_users`; onboarding writes `ui_locale`. **Not started.**
- **B8** API errors become codes + parameters (§2.9); no learner-facing UI sentence is built on the server. **Not started** (many routes still return free-text `error` strings).
- **B9** Coach templates stay inside each agent's folder in its helper language; the existing Egyptian templates are not moved. **N/A / keep as-is.**
- **B10** `active_course` on `v2_users` (missing = `arz-pt-PT-portugal`), the pair + course registry, and the dispatcher in front of the agents (§2.11). Content and item-state reads default a missing course field to `arz-pt-PT-portugal` — no migration of existing documents. **Not started.**
- **B11** API audit (§2.13): every learner page's data behind a `/api/v2` route; server-component DB reads and server actions used by learner pages get a route, and the web page switches to it. **Done (MB1 core)** — see §11; paywall still a gap (B3).
- **B12** `GET /api/v2/me/summary` returns everything home needs in one call: the weeks block (`23-weekly-home` §6), both daily sessions with counts and the evening open time, the work-layer row, the study level. Supports a cheap "not changed" response so the app can refresh home often.
  - **Done (core):** route exists at `app/api/v2/me/summary`; home and cards already fetch it. Cheap "not changed" / ETag may still be added later.
- **B13** The lesson pack response includes the chat script with Nour's audio URLs (absolute, cacheable) and the turn index in `resume`, so the app plays chat mode with no extra calls.
  - **Done (MB1 route):** `GET /api/v2/lessons/[day]/play` returns pack + story + `chat_script` + `resume` (incl. `turn_index`). Absolute URL hardening can continue in MB6.
- **B14** Per-user rate limits on the model-backed routes (chat, STT, review conversation), returned as error codes (B8), so a looping app build can't run up the bill. **Not started.**

## 6. Payments

- **Inside the apps, digital subscriptions must use App Store / Google Play billing.** Egypt is not in Google's billing-choice markets (currently UK, EEA, US), and Apple has no equivalent there, so the app can't offer Vodafone Cash / InstaPay inside it, nor link or point to the website's option.
- **Use a subscription service (RevenueCat or similar)**: handles both stores, receipts, renewals, and sends server webhooks that write `v2_entitlements`.
- **Web payments stay possible:** the 6-month InstaPay / Vodafone Cash package is sold on `aztalkie.com`; the entitlement sits on the account and the app shows the learner as subscribed. Apple allows this only when the same subscription is also available as an in-app purchase, so the app must still offer it.
- Prices set per store in EGP with the store fee built in; the web package can be cheaper, but the app must not say so. `en-de` learners outside Egypt get store prices in their own currency.
- One entitlement truth: the server's `v2_entitlements` decides access, never the app alone.
- **Paywall spec & store rules (PW0–PW4):** see [`26-paywall.md`](./26-paywall.md) for config-driven RevenueCat offerings, per-plan trial eligibility, server launch flag, 10-day streak +14d promo, paywall layout, entry points, and Settings subscription card.

## 7. Stores: rules that affect the timeline

- **Google Play account type:** a new **personal** account must run a closed test with at least 12 testers opted in for 14 continuous days before production; an **organization** account (D-U-N-S, weeks to verify) is exempt. Start recruiting 12+ Egyptian testers for `arz-en` before M6.
- Apple: Sign in with Apple (§2.3), in-app account deletion, microphone permission text localized (Arabic + English), privacy nutrition labels.
- Google: data safety form, current target API level (EAS defaults), account deletion also reachable from a web link.
- **AI content:** a long-press "report this reply" on every AI bubble (B6), label from translation files.
- Age rating: general audience; no user-to-user chat.

## 8. Testing

- Real devices for audio and sign-in; simulators for layout.
- Device matrix: one recent iPhone, one older small iPhone, one mid-range Android common in Egypt, one low-end Android.
- **Direction matrix:** every screen in `ar-EG` (RTL), `en` (LTR) and the pseudo-locale. Screenshot tests of the main screens in both directions catch regressions.
- **Course matrix:** each `live` course runs its agent's test scripts; the existing `arz-pt-PT` set is the regression guard for every change to the dispatcher or shared code.
- Network: the daily session on a throttled 3G profile — the main market is Egypt.

## 9. Open decisions (Omar)

1. ~~Repo~~ — **decided MB0:** workspace in `ai-agent-talk`; web at repo root; `apps/mobile` + `packages/shared`.
2. Google Play account: personal (14-day test) or organization (D-U-N-S).
3. ~~When to start~~ — **decided:** now, parallel to remaining web polish; MB1/MB2 before heavy RN screens.
4. ~~v1 scope~~ — **decided (default):** screens 1–8 for store launch; library / micro clips / review conversation in the first update.
5. ~~Subscription service~~ — **decided (default):** RevenueCat.
6. ~~Helper language vs UI language~~ — decided: parallel agent per pair (§2.11).
7. ~~Launch UI languages~~ — **decided (default):** `ar-EG` + `en` at launch.
8. ~~Launch pairs~~ — decided: `arz-en` is the main pair and the launch course; then `arz-de`, then `en-de`.
9. `arz-en` brief: correct the draft audience in §2.12; start level (A1 from zero, or A2 with a placement check); US or UK English accent. **Still open — needed before Track C generation.**
10. `arz-de` brief: does the course include an exam-prep track (Goethe / telc), and up to which level?
11. ~~`arz-pt-PT` visibility~~ — **decided (default):** private / Omar-only in store listings; still the default when `active_course` is missing.
12. ~~Live classes~~ — **decided:** web only for v1.
13. ~~Internal phone build~~ — **decided:** from M2b on `arz-pt-PT` before `arz-en` is ready.

## 10. Build tasks for Cursor (rev 5)

Copy this doc to `docs/az-talkie-v2/20-mobile-rn-plan.md`. One task per Cursor session, in order. Prompt for every task:

> Read docs/az-talkie-v2/20-mobile-rn-plan.md (whole), the screen docs the task names, and AGENTS.md. Implement task **MB-x only**. The web app is the only backend: the mobile app calls only `/api/v2/*`; change server code only for the B-task the task names, and never change an existing response field. Shapes come from `packages/shared`; UI text only from the translation files; logical start/end sides only. If logic already exists on the web, lift it into `packages/shared` (web tests must still pass) instead of rewriting it. Do not generate or regenerate lessons, images, cards or audio, and no model calls in tests. Write the tests the task asks for. Stop when "Done when" is met and list the files you changed.

**MB0 · Docs and workspace**
- Do: this doc into the repo, `00` updated (§0 platform + §0d pairs/courses); workspace with web at repo root, `apps/mobile`, `packages/shared`; Vercel still deploys the web unchanged.
- Done when: `aztalkie.com` would still deploy from repo root with no visible change, and an empty Expo app builds for both platforms.

**MB1 · API audit and contract (B11)**
- Do: a table in this doc of every learner screen → its routes; routes for any gap; shared schemas for every route the app will call; a contract test per route on a seeded test user.
- Done when: every row of §3 has its routes listed, all contract tests pass, and the web pages that had direct DB reads now use the routes.

**MB2 · Lift shared logic (§2.14)**
- Do: move the known candidates into `packages/shared`; the web imports them.
- Done when: all existing web tests pass unchanged and the lifted modules have no web or React DOM import.
- **Done (2026-12-18):** lifted into `@a-z-talkie/shared` — deck session queue (`advanceDeckSessionQueue` + relearn plans), convo tag parser, RT types/schemas + segment direction, lesson-chat pure helpers (types, fillers, template bank, react policy, resume/chips, mode map), UI direction helpers. Web files under `lib/v2/…` re-export from shared. **Still on web (heavy deps):** `buildLessonChatTurns`, week count builders, `buildMeSummary` — lift when their dependency trees are ready. Guard test: `tests/shared/lifted-logic.test.ts`.

**MB3 · Skeleton, sign-in, onboarding, i18n, direction (M1, B1, B2, B7)**
- Done when: a new account goes sign-in → onboarding (with study level) → empty home on both platforms, in Arabic RTL and English LTR, and the lint rules pass.
- **Done (core, 2026-12-18):** Expo Router tabs + sign-in / onboarding / settings / force-update; shared `ar-EG`+`en` i18n catalog; Lumina tokens; Better Auth `expo()` plugin + `aztalkie://` trusted origin; `ui_locale` / `active_course` on `v2_users`; `GET /api/v2/min-app-version`. Device OAuth round-trip still needs a development build + Google/Apple console redirect URIs (`aztalkie://`). No-raw-string lint deferred to a later polish pass.

**MB4 · Audio and mic service (§2.5, B4)**
- Do: the shared player queue, recording, upload to STT, audio session rules, cache.
- Done when: on both real phones a mixed Egyptian / target queue plays in order, a 5-second answer comes back scored, and a phone call pauses playback.
- **Done (core, 2026-12-18):** pure queue in `packages/shared/src/audio`; speech classifier lifted to `packages/shared/src/speech` (web re-exports); mobile `apps/mobile/src/audio` — `PlaybackQueue` (parallel prefetch, target-before-helper), `MicRecorder` → `POST /api/v2/stt` (m4a), session modes (duck / silent-switch / interrupt pause via AppState), disk cache. Unit tests: `tests/shared/audio-queue.test.ts`. Real-device “Done when” still needs a development build on phones.

**MB5 · Home (screen 2, B12)**
- Done when: home on the phone shows the same weeks, counts, tiles and session rows as the web for the same account, in both directions; tiles open the right deck.
- **Done (core, 2026-12-18):** mobile home fetches `GET /api/v2/me/summary` + `GET /api/v2/daily-review`; shared `WeeksSummaryBlock` / `DailyReviewHome` schemas; i18n `home.*` keys (ar-EG + en); greeting/streak, daily session rows, week missions + progress bar + day tiles (lesson → `/day/[day]/chat`, deck → `/cards/deck/[id]`). Lesson/deck/review screens are stubs until MB6/MB7. Device parity check still needs a signed-in account on a phone.

**MB6 · Lesson player (screen 3, B13)**
- Done when: M2a's "Done when".
- **Done (core, 2026-12-18):** `GET /api/v2/lessons/[day]/play` now includes pre-built `turns` + `chat_steps` (server `buildLessonChatTurns`). Mobile chat player: Nour bubbles + audio queue, content cards (item / story / check / pattern / find-image / end), down-arrow gating, resume gate, mute + chat/pages toggle (pages lists steps and jumps back into chat at that step), progress events (`lesson_opened` / `resume_set` / `step_done` / `lesson_finished`). Shared session cursor lifted. Full parity with web StoryPlayer / FindImage / answer POST still polish; device end-to-end needs a published day + signed-in account.

**MB7 · Flashcards and review sessions (screens 4–5, local notifications)**
- Done when: M2b's "Done when", and the session rules of `25` §3 hold on the phone (same tests as the web, run against the shared queue logic).
- **Done (core, 2026-12-18):** Cards tab (continue / lessons / work) from `decks` + `cards/home` + `work-deck`. Shared `ReviewSession` for morning/evening (`daily-review?play=1`), situation `day:` sessions, official/custom via `custom-decks/.../session`, week via `levels/week-session`. Client queue uses `advanceDeckSessionQueue` + `POST /api/v2/answers` (`card_review`); failed save → `requeueFailedSaveCard`. Evening local notification via `expo-notifications` rescheduled on home load. Tests: `tests/shared/deck-session-rules.test.ts`. Device check still needs a signed-in account with cards.

**MB8 · Internal release**
- Do: EAS builds, TestFlight + Play internal track, Sentry, `min-app-version`.
- Done when: Omar installs the app from TestFlight and Play and studies a full day on it.
- **Done (scaffold, 2026-12-18):** `apps/mobile/eas.json` profiles (`development` / `preview` internal / `production`); npm scripts for build + submit; `@sentry/react-native` init with tags (`app_version`, `platform`, `ui_locale`, `course`, `pair`, user id) — gated on `EXPO_PUBLIC_SENTRY_DSN`; force-update gate uses shared `MinAppVersionSchema` + `needsForceUpdate`; runtimeVersion / EAS Update placeholders in `app.json`. **Omar still needs to:** `eas login` → replace `REPLACE_WITH_EAS_PROJECT_ID` / Sentry org → `npm run build:preview` → submit iOS TestFlight + Play internal → install and study a day.

**MB9 · Practice engine with mic answers (screen 6)**
- Do: chat-style review over the last-3-lessons window; mic answers via STT → 80% score (`22-speech-answers`).
- Done when: a speaking step records → `/api/v2/stt` → `POST /api/v2/answers` with `use_score` / `input_mode: spoken`, and pass/fail follows the ≥80 band without showing the number.
- **Done (core, 2026-12-18):** Talk tab → `/practice` loads `GET /api/v2/review/today`; shared `ReviewTodayResponseSchema` + `composerForType` / `SPEECH_PASS_SCORE` (80) in `@a-z-talkie/shared`; mobile `MicBar` → `MicRecorder` → open answers with `use_score`; closed/chips/text composers; amber feedback, never raw score. Tests: `tests/shared/practice-composer.test.ts`. Device check still needs a signed-in account with completed days.

**MB10 · Role-play and conversations, streaming (screens 7–8, B14)**
- Do: role-play call (catalog + convo NDJSON); كلام حر / دروس مخصصة (chat SSE); mic on both.
- Done when: M3's "Done when" — practice + one role-play on a phone without web fallback.
- **Done (core, 2026-12-18):** Talk hub → practice / free chat / custom topics / role-play. Shared `parseSseChunk` + `readNdjsonStream`, chat + scene catalog schemas; mobile SSE free/custom chat and NDJSON role-play call with mic. Route catalog fixed to `convo/*` for role-play. Tests: `tests/shared/stream-parsers.test.ts`. B14 rate limits still open. Device check still needs a signed-in account + model keys.

**MB11 · Library, micro clips, review conversation, offline queue (screens 9–11)**
- Done when: an episode keeps playing with the screen off with lock-screen controls, and answers given offline arrive in order after reconnecting.
- **Done (core, 2026-12-18):** Library tab → episodes + micro daily/series; episode player with shared `resolveClockState` + `library` audio session (`shouldPlayInBackground`); micro clip reveal + progress; offline FIFO answer queue (`postAnswerOrQueue` / flush on library load) with shared `applyFlushResults`. Review conversation still web-only (screen 11 polish). Lock-screen Now Playing metadata needs a stitched `audio_url` on the episode payload + OS media controls on a device build. Tests: `tests/shared/library-clock.test.ts`, `tests/shared/offline-queue.test.ts`.

**MB12 · Payments (screen 12, B3)**
- Done when: a sandbox purchase on each store writes `v2_entitlements` through the webhook and unlocks the app; a web-paid account shows as subscribed on the phone.
- **Done (core, 2026-12-18):** `v2_entitlements` model; `GET /api/v2/entitlements` (source of truth); RevenueCat webhook → upsert; web grant via `V2_ENTITLEMENTS_GRANT_SECRET`; mobile Me → `/paywall` with status + subscribe/restore; `react-native-purchases` + `EXPO_PUBLIC_REVENUECAT_API_KEY` (no-op until key + store products). Tests: `tests/shared/entitlements.test.ts`. **Superseded/extended by `26-paywall.md` (PW0–PW4)** — config-driven offerings (`premium` entitlement, `default` offering) replace `talkie_premium_6m`. **Omar still needs:** store products + RevenueCat offering, webhook secret, sandbox purchase on TestFlight/Play.

**MB13 · Beta and store (M6–M7)**
- Done when: the closed test has run 14 days with ≥12 testers, listings and screenshots exist in both languages, and both stores accept the build.
- **Done (scaffold, 2026-12-18):** Settings delete-account + privacy link; B6 AI reply reports (API + long-press on free chat / role-play); store listing copy `docs/az-talkie-v2/store-listings.md`; ops checklist `docs/az-talkie-v2/mb13-ship-checklist.md`. **Omar still owns:** EAS/store accounts, ≥12 Play testers × 14 days, screenshots, privacy labels, production submit.

---

## 11. API audit (MB1 / B11)

Source of truth in code: `packages/shared/src/api/routeCatalog.ts` (`LEARNER_SCREEN_ROUTES`). Shared zod schemas live under `packages/shared/src/api/`. Contract tests: `tests/v2-api-contracts.test.ts`.

| §3 | Screen | Routes | Status |
|---|---|---|---|
| 1 | Sign-in / onboarding / settings / delete | `/api/auth/*`, `GET /api/v2/auth/providers`, `GET\|PATCH /api/v2/me`, `POST /api/v2/me/delete` | partial — Expo header session still B1 |
| 2 | Home | `GET /api/v2/me/summary`, `GET /api/v2/path` | ready |
| 3 | Lesson player | `GET /api/v2/lessons/[day]/play` (+ pack/answers/progress) | ready — shared loader `lib/v2/apiLoaders/lessonPlay.ts` |
| 4 | Flashcards | `cards/*`, `decks/*`, `work-deck`, `levels-*`, `custom-decks/*`, `answers` | ready |
| 5 | Review sessions | `daily-review`, `review/today`, `review/week`, `levels/week-session`, `answers` | ready |
| 6 | Practice + mic | `review/today`, `answers`, **`POST /api/v2/stt`** | ready (MB9) — mobile Talk → `/practice`; PWA may still use `/api/stt` |
| 7 | Role-play | `roleplay/catalog`, `convo/start`, `convo/turn`, `convo/end`, `stt` | ready (MB10) |
| 8 | Conversations | `chat/start`, `chat/turn`, `chat/lesson-topics`, `stt` | ready (MB10) |
| 9 | Library | `library/home`, `library/episodes`, `library/episodes/[slug]`, `library/progress` | ready (MB11) — mobile player + background session |
| 10 | Micro clips | `micro/daily`, `micro/series`, `micro/series/[slug]`, clip progress | ready (MB11) |
| 11 | Review conversation | `convo-review/start`, `convo-review/turn`, `pack-status` | ready on web; mobile deferred |
| 12 | Paywall | `entitlements`, `webhooks/revenuecat` | ready (MB12) — sandbox purchase still Omar |

**Web pages switched to shared loaders (same data as the routes):** lesson chat (`day/[day]/chat`), library home, library episode. Gaps page already shared `listOpenWeakSpots` with `GET /api/v2/gaps`. Path home still composes `buildMeSummary` + `buildPathPayload` in the server component; mobile home should use `me/summary` only.

**B4 update:** `POST /api/v2/stt` exists and accepts m4a/AAC filenames as well as webm.
