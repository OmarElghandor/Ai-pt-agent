# 00 · Decisions (single source of truth)

If any other doc disagrees with this file, this file wins. Each line is a decision, not a suggestion. Decisions marked **(new)** came after the detailed Arabic docs were written and are not in them yet.

## 0. Platform (new, 2026-10-19)

- **(new) Product brand:** the shipped app name is **A-Z Talkie** (PWA short name **Talkie**, npm package `a-z-talkie`). **Langify** in this pack means only the legacy Expo/Express product and its Mongo collections; do not use Langify as the current product name in UI, metadata, or learner-facing copy.
- **Everything in v2 is built from scratch in one repo: `ai-agent-talk`** (folder `ai-pt-agent`). That covers content, renderer, cards, practice, the daily loop, generation, and the native mobile clients.
  - Stack: Next.js 16 App Router, React 19, Tailwind 4, zod 4, Mongoose 9, the Anthropic SDK, plus the existing TTS and STT routes. Native learners: Expo (managed) + Expo Router + EAS (`20-mobile-rn-plan.md`). Read the repo's `AGENTS.md` first, because this Next.js version differs from what models know.
- **(changed 2026-12-18) Clients:** v2 ships as a **mobile-first web app (PWA)** and as **native iOS + Android apps** (one Expo codebase, two stores). The Next.js app on Vercel (`aztalkie.com`) is the **only backend**; native apps call `/api/v2/*` only. Admin, generation and library admin stay web-only. Detail: `20-mobile-rn-plan.md`.
- **(changed 2026-12-18) Direction:** layout direction follows the learner's **UI language** (`ui_locale`): `ar-*` → RTL, `en` / `pt` / `de` / `es` → LTR. Not hardcoded. The web sets `dir` from `ui_locale`; the native app sets the platform layout direction at start (reload once when direction flips). Logical start/end sides only. Content segments still carry their own language/direction (rich text). The PWA remains designed at 390px width and centered on wider screens. The Stitch designs are the visual target.
- The `langify` repo (Express backend plus the Expo app) is **legacy and frozen**. **(changed 2026-11-09)** v2 owns its users and signs them in with Google (§0b). Langify `users` is read only once, at first sign-in, to link an existing account. v2 never writes Langify collections.
- All v2 data lives in this repo's own collections, prefixed `v2_`.
- The grader and the reactor are internal modules called by v2's own answer route. There is no cross-service HTTP and no shared secret.
- The old `/lessons` and `/chat` pages keep working until v2 replaces them; then they're removed.

## 0b. Accounts and sign-in (new, 2026-11-09)

Full detail: `10-auth.md`. Tasks: `10-auth-tasks.md`.

- **Sign-in (changed 2026-11-24):** email/password + username (Better Auth username plugin), and social: Google (required), Apple and Facebook when env is set. Google scopes stay `openid email profile`. Better Auth + MongoDB adapter in this repo; Auth.js / NextAuth not used for new work. Next.js 16 uses `proxy` (not `middleware`) for the early redirect. Email verification is enabled but does not block the first session.
- **(changed 2026-12-18) Native sign-in:** the iOS/Android apps use the Better Auth Expo plugin; the session token lives in the device secure store and is sent as a header on every `/api/v2/*` call. Trusted origin includes the app scheme `aztalkie://`. **Sign in with Apple is required on iOS** (App Store guideline 4.8 next to Google). Apple "hide my email" addresses do not Langify-link; that is acceptable.
- **Collections:** `v2_users`, `v2_auth_sessions`, `v2_auth_accounts`, `v2_auth_verifications`. `v2_users` holds name, email, email_verified, picture, optional `username`, `role` (learner | admin), `gender` (m | f | null), `coach_dialect`, `motivations`, `proficiency`, `reminders`, `practice`, `onboarded_at`, `langify_user_id`, optional `ui_locale`, optional `active_course`, optional push token, created and last-seen.
- **Every learner document is keyed by the v2 user id.** A migration rekeys any docs still keyed by a Langify id (dry run, then idempotent real run).
- **Langify link (once):** on first Google (or verified email) sign-in, if the email is verified and matches a Langify `users` email, store `langify_user_id` via `lib/langifyRead`. Never write Langify. A failed read never blocks sign-in.
- **Who is the user:** one server helper from the session. The user id never comes from the request body, query or headers.
- **Protection:** `/api/v2/*` (except auth + public health + `GET /api/v2/auth/providers`) and `(v2)` pages (except landing + sign-in + sign-up + privacy + terms + delete-account) require a signed-in user. `proxy` only redirects early; the helper is the real guard. Admin pages/APIs need `role: admin` from `ADMIN_EMAILS` applied on sign-in.
- **Sessions:** DB-backed, httpOnly Secure SameSite=Lax, 60 days rolling. Full-page social redirect (no popup). Sign-out deletes the session.
- **UI (Lumina):** `/sign-in` and `/sign-up` (RTL Stitch layout, Lumina tokens). One-time onboarding (6 steps): name → gender → dialect → motivation → proficiency → daily minutes, then day 1. No guest mode for v1. Settings: name, gender, dialect, daily minutes, sign out, delete account.
- **Deletion:** "امسح حسابي" deletes the v2 user, sessions, accounts, and every v2 document keyed by their id. Langify and shared content are untouched.
- **Env (server only):** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `ADMIN_EMAILS`; optional `APPLE_CLIENT_ID` / `APPLE_CLIENT_SECRET` / `APPLE_APP_BUNDLE_IDENTIFIER`, `FACEBOOK_CLIENT_ID` / `FACEBOOK_CLIENT_SECRET`. Dev-only test sign-in route; must not be reachable in production.

## 0d. Language pairs and courses (new, 2026-12-18)

Full detail: `20-mobile-rn-plan.md` §2.9–§2.12. Applies to web and native.

- **Three language axes (never mix in code):** `ui_locale` (UI chrome), `target_lang` (what is learned), `helper_lang` (coach explanations). UI strings live in shared translation files; the server never sends learner-facing UI sentences (error codes + params only). Content (lessons, coach lines) belongs to the pair/course.
- **Pair = helper → target** with its own parallel agent folder (copied, not shared). Existing Egyptian → European Portuguese agent is **untouched** and registered as pair `arz-pt-PT`. Launch order after that: `arz-en` (main product), then `arz-de`, then `en-de`.
- **Course = pair + audience + curriculum.** Progress and item state are keyed by user + course. The learner's `active_course` on `v2_users` is the only source of pair/course for a request (missing → `arz-pt-PT-portugal`). Clients cannot pick another pair via headers.
- **Shared engine, separate content:** screens, SRS, mic scoring, role-play/free-chat mechanics are one codebase; only agent + curriculum differ per course.
- Repo layout for mobile: `packages/shared` + `apps/mobile`; web stays at repo root until a later optional move (`20` §2.2).

## 0e. Egypt launch (new, 2026-12-19)

These override older wording in this file and in `20-mobile-rn-plan.md` about Portuguese-private listings, Library in native v1, feature-unlock subscriptions, iPad, and background audio.

- **Launch courses:** Portuguese (`arz-pt-PT-portugal`) and English (`arz-en`) both go `live` for the Egypt launch. English stays `dev` until Track C content exists; until then the listing names Portuguese only.
- **Nothing is locked behind the subscription.** Every feature is open to every learner. Free users get daily usage limits; subscribers get higher limits. Lessons, cards, SRS reviews, and micro clips stay unlimited. Limits live in one server config; counters increment only after a successful model/speech reply.
- **No Library in native v1.** Episodes are hidden; background audio is off. Micro clips stay, reached from home and Cards. Server library routes stay.
- **iPad is off for v1.** Native app is iPhone and Android phone only; UI stays light.
- **AI consent:** before the first mic or chat send, the app discloses what is sent, to whom, and gets permission. Consent is stored with a date on `v2_users`.

## 0c. Admin dashboard (new, 2026-11-21)

Full detail: `15-admin-dashboard.md`. Tasks D0–D8. Where that doc disagrees with older per-lesson admin pages or with `12` about who may generate decks, **15 and this section win**.

- **Shell:** `/v2-admin` is a full-screen admin app (not the 390px learner frame). RTL Egyptian UI chrome; mint tokens only. Guarded by `role: admin` / `denyUnlessV2Admin`. Side rail: الرئيسية · الدروس · الكروت · الصور · الشغل · التكلفة · المكتبة · الشخصيات.
- **Paid work:** nothing paid runs without an admin click. Every paid step shows an estimate first. Same input hash → reuse (never pay twice). Changing an earlier stage marks later ones **stale** (amber); nothing rebuilds automatically until Omar clicks.
- **Standard cards before the lesson:** a day's standard cards may be built straight from approved core-items, with no lesson run. Same stable item ids written once into the item bank; the lesson `items` stage later fills only missing fields and never overwrites existing card fields. Function words get no card (§5). Situation decks appear on their day from the item bank whether or not the lesson exists; unpublished lessons still never unlock early.
- **Admin themed decks:** Omar may generate a deck from a topic (same generator and checks as `12` §2.3–§2.4, no learner quota). Result is a draft official deck (`v2_official_decks`, `status: draft`, `origin: admin_topic`); learners never see it until published.
- **Images:** one bulk image queue for lessons, standard cards, themed/learner decks, and library. Pre-lesson `image_specs` may run from core-items alone (`spec_source: pre_lesson`) and are **kept by default** when the lesson is later generated (not rewritten automatically). Deck images use the deck pipeline; lesson images use the lesson pipeline (§10 / `12` §2.10).
- **Jobs and cost:** every paid action is a background job on the existing job runner. Batches group many jobs; closing the tab never cancels work. Cost totals must match job logs.

## 1. Product shape

- Audience: Egyptian Arabic speakers living in Portugal, A0–A1. Target language: European Portuguese (pt-PT). Later: English and German on the same engine.
- **(changed 2026-11-01) Lesson size: at most 14 core items.** Bigger lessons are split into two lessons, one after the other. **(changed 2026-11-11)** The plan was **114 days** with phase 1 = days 1–54. **(changed 2026-11-19)** Phase 1 was **days 1–56** (A1 test on day 56); total course **116**. **(changed 2026-12-15)** Phase 1 is now **days 1–62** (picture-card splits + A1 test on day 62); total course **122** days; phases 2–3 are days 63–122. Earlier mappings stay in `04`; this file and `04` are current.
- **(new 2026-11-11) Everyday words.** Phase 1 must teach the words people use in every conversation, not only the words of each situation: where (aqui · aí · ali · lá · em cima de…), describing (bom · caro · assim · como · igual), comparing (mais … do que · melhor), quantity (todos · ninguém · nada · cada), not knowing (Não sei · Acho que…) and conversation fillers (Então · Pois · Olha · Pronto).
  - They're added to existing days as items or ready-made chunks only where the day stays at 14 items or fewer. Otherwise they get their own day: **45** Adjetivos 2, **48** Aqui e Ali, **49** Comparativos, **51** Saber e Conhecer, **53** Todos e Ninguém (numbers after the 2026-11-19 insert).
  - Fillers, occasions and polite requests are micro chains, not lesson items. Full list: `04` ("كلام كل يوم").
  - These words are taught as items. They are **not** added to `function-words.json`, so the generator won't use them before they're taught.
- **(changed 2026-10-25)** 90 days, ordered **grammar-first**. Each day is one grammar unit, following the unit order of Practice Portuguese A1: regular present -ar → -er → -ir, then ser/estar, then the irregulars, then the past. The unit is taught **inside a street situation** that needs it, and the situation supplies the phrases, the words and the character conversation.
  - Anything urgent for a resident (Queria…, O que é isto?, Fui ao…, Dói-me…) comes early as a **ready-made chunk**, and its rule comes later in its place in the order. Numbers are the one exception, with their own days. **(changed 2026-12-15: numbers are picture cards over days 8, 9 and 11; see §4 "Concrete word groups are taught as picture cards".)**
  - Each week is **6 lesson days + 1 light day** (story when the week has one; week 4 light has no story). Study order uses `seq` (day ids unchanged). Full plan: `04-curriculum.md`. Week progress + lesson deck tiles on **home** (`23-weekly-home.md`); light/story have no deck tile.
- **(new)** Lesson titles are the Portuguese unit titles (e.g. "Verbos -AR 1", "Possessivos"), shown with an Arabic translation and the situation under them.
  - When a day covers more than one of their units, the extra unit titles are listed on it.
  - Story days, the second parts of split lessons, and days **45, 48, 49, 51, 53 and 54** have our own titles.
  - We reuse only the topic order and names, never their content.
  - Plan fields: `title_tl`, `title_ar`, `situation_eg`, `example_tl`, `rule_eg`, `extra_units_tl`, `early_chunks_tl`.
- **(new)** Days 1–62 are labeled **A1**, and phase 2 (from day 63) starts **A2**. This is aligned with the CIPLE A2 exam that residents need.
- SER vs ESTAR is now days 19–23. `examples/day06-example.json` is the ESTAR day, which is **day 22** in the new order. The file keeps its name, but its `day` is 22.
- A normal day has these steps, about 10 minutes in all: see the place (words) → situation phrases → one small rule → self-test → conversation with a character → review. Each step is one or more **pages**.
- **(changed 2026-11-14)** The "Library" (المكتبة) is the **stories and podcasts** module (`14-library.md`): real-life episodes anyone can open, not locked to the learner's day. The older book-order idea (rules, tenses, verb cards, picture dictionary) becomes a later tab **"المراجع"** inside المكتبة if still wanted; until then that tab does not exist. Detail: §1c.

## 1c. Library (stories and podcasts) (new, 2026-11-14)

Full detail: `14-library.md`, content `14b-library-content.md`, design `14c-library-design.md`, admin `14d-library-admin.md`. Where those docs and this section disagree with older §1 about المكتبة, with §10 about TTS (for the library only), or with §5b / `12` about every deck being public, **14 and this section win**.

- **Episodes:** 3–5 minute **stories** (illustrated scene, text-first) and **podcasts** (audio-first: calls, friends talking). One ordered list by level (1–5: سهل جداً · سهل · متوسط · أصعب شوية · صعب), then Omar's sort. No unlocks, no CEFR labels, no day gate. The curriculum never reads episodes.
- **Real, not drills:** each episode is a full situation from start to end (generic places, no brands). **Real moments** (side exchanges textbooks skip) are required in the brief: learner asks / is asked / hears; minimum 2 on level 1, 3 on levels 2–5. Moment bank is Egyptian descriptions only (`14b`); Portuguese comes from the model unless Omar adds `must_say`.
- **Language notes** (`14c` §2): 0–3 short Egyptian notes between lines (`notes` with `after_line`, `eg` as `rt`, optional `focus`). Extra words and facts outside the curriculum and the 1000-word list are welcome. Notes never pause audio. Note surface uses the mint note tokens, not attention gold.
- **Script → tokens → audio → images → publish** are admin-built (`14d`). Learners never trigger paid generation.
- **Audio (library only):** **ElevenLabs** with character timings, pre-generated per line, stitched for the player. Lessons, cards, in-lesson stories and talk keep Azure TTS (§10). Env: `ELEVENLABS_API_KEY`, `LIBRARY_TTS_MODEL`, monthly char cap.
- **Player:** transcript follows audio (sentence + word highlight); tap a word → meaning sheet + **"ضيفها لكروتي"** into the private **"من المكتبة"** deck (`12` private `saved` kind). Resume from last line; end screen with moment lines worth saving.
- **Images:** existing lesson image pipeline; keys `library.pt-PT.<slug>.scene-N` / `.cover`; no place badges. Publish does not require images.
- **Admin:** `/v2-admin/library` (`14d`), `role: admin` only.

## 2. Language and text

- The target-language field is always `tl` (feminine variant `tl_f`). Never name a field `pt`. The lesson has `target_lang` (`pt-PT`, later `en-GB`, `de-DE`).
- Two Arabic registers:
  - Meanings (`ar`, `ar_f`) are in simple Modern Standard Arabic (فصحى بسيطة).
  - Explanations, tips, coach lines, captions (`eg`) are in Egyptian Arabic.
- **(changed) Pronunciation `say` is retired.** Do not show Arabic-letter transliteration in the UI, and do not fill `say` in generation. Learners hear pronunciation from TTS audio of `tl`. Optional legacy `say` / `ipa` fields on old packs may remain in storage unused; the model must never write them.
- Any text that mixes Arabic and the target language is **rich text** (`rt`): a list of segments, each `{text, lang: eg|ar|tl, bold?, group?}`. The app sets direction per segment. Never build mixed strings by concatenation.
- Conjugated verb forms are **never written by an LLM**. They come from a verified conjugation table and are referenced by id `verb.<lemma>:<tense>:<person>`. Tenses: `inf, pres, pret, imperf, fut, cond, imp`. Persons: `eu, tu, ele, nos, eles` (always 5 rows; no vós). `ele` displays as "ele / ela / você"; o senhor uses the `ele` form.

## 3. Content model

- Four layers: **lesson → page → block → item**. Full spec: `02-content-schema.md`, example: `examples/day06-example.json`.
- Items are written once in the lesson's item bank: `word`, `phrase`, `sentence`, `form`, `pattern`. Blocks only reference items by id. Item ids are semantic and stable forever (`food.cheese`, `phrase.ask_price`, `verb.falar`).
- Exactly **14 block types**, closed list: heading, cards, table, compare, vs_pairs, formula, examples, tip, rules_list, dialogue, scene, panel, timeline, practice. No new block types without updating this file. Blocks never nest.
- Colors are **meanings**, never hex values in JSON: `group` ∈ `a, b, c, m, f, verb, prep, pron, neg, neutral`. In a comparison, the sides are a, b, c in order.
- Page `mode`:
  - `sections` **(new 2026-10-31, replaces `guided` for every grammar page: compare, pattern, conjugation)**: three parts, explain → examples → check. No steps, no autoplay, no asks. See §4 "Grammar pages".
  - `guided`: **retired 2026-10-31.** No new page uses it. Old drafts with steps are converted to `sections` on regeneration.
  - `explore`: controls (`reveal_axis`, `swap`, `unlock`) with `locked_until`.
  - `static`: everything visible.
- Target addressing inside a page: `b2`, `b2/col:0`, `b2/row:3`, `b2/cell:r:c`, `b2/entry:col:i`, `b4/item:2`.
- `cover` (the "غطّي" self-test) hides one of `meaning | tl | endings`.
- **(changed 2026-11-13) No `scene` page in new lessons.** The outline never plans one; the story scene image stays in the StoryPlayer only. Legacy packs with a scene page skip it at render time.
- Presets (block order per page type): vocab_flow, phrases, compare, conjugation, pattern, dictionary, scene, story, real_world, free. `dictionary` and `phrases` remain valid for legacy packs; new days use `vocab_flow`.

- **(new 2026-10-24)** Lesson generation runs in resumable stages, as a background job:
  1. **Outline:** item bank plus the page plan. This is the order contract: for each page, what it `introduces` and what it `assumes`, its purpose and its handoff.
  2. **Pages:** generated in parallel, each one aware of the full outline, and assembled by outline index.
  3. **Crafted questions.**
  4. **Continuity pass:** regenerates only the flagged pages.

  A page may never use an item before the page that introduces it. Generation is text only for now: `image_spec` is stored, but images and audio are deferred (audio plays on demand through `/api/tts`).

### 3d. الدرس كشات (lesson chat mode) (new 2026-12-13)

Full spec: `23-lesson-chat.md`. Design refs: `design/reference/lesson-chat/`.

- **Second renderer, same pack.** Every lesson can be played as a chat with the teacher. Page mode stays. Chat mode walks the same day order (story → vocab_flow with micro checks → pattern → لاقي الصورة → story test → أسئلة اليوم) and the same items; nothing is regenerated for chat. Answers still go through `POST /api/v2/answers`; steps still go through `v2_lesson_progress`. A day finished in one mode is finished in both.
- **Default mode is chat** for every learner. The lesson header toggles «شات / صفحات»; the choice is remembered per user and can change mid-lesson without losing position (same step, same item index inside vocab_flow).
- **Teacher is Nour** (same bilingual persona as free talk). She speaks Egyptian to explain; Portuguese only for items already introduced or being introduced. Her lines play automatically and are **recorded once** per lesson (Egyptian TTS + pt-PT TTS), stored with the pack; mute is remembered. Template-bank lines are recorded once per variant.
- **Turn structure (not a message feed).** A turn is: 0–1 teacher filler → one content piece → one learner action. The next turn never appears until the learner acts (view renders only up to the current turn index). Hard rules: at most 2 teacher bubbles in a row; at most 1 filler between two content pieces (about half of transitions get a filler); fillers ≤ ~12 Egyptian words; no filler repeats in a lesson; no two consecutive fillers of the same type; a filler must point at something real; the teacher never gives the next item's meaning before its card.
- **Advance is a floating down arrow** (changed 2026-12-14, `23` §12). Optional chips are «يعني إيه؟» when a why line exists (and pattern «مثال تاني»). No «تاني» chip — replay is on the card’s «اسمع». Micro checks and questions use the answer as the action; the arrow is dimmed until then. Chat embeds the same page-mode components (StoryPlayer, vocab_flow cards, SectionsPage, FindImageStep, question types), not a parallel card stack.
- **Teacher fillers (`chat_script`).** Soft job after assemble, keyed by transition; failing lines drop; failed/legacy packs fall back to a code template bank. Authored override via day-spec `prompt_notes.chat` / fixed lines. Types include `open`, `after_story`, `hook`, `bridge`, `build`, `notice`, `use`, `check_in`, `react_ok`, `react_miss`, `breather`, `before_rule`, `before_game`, `before_replay`, `before_questions`, `resume`, `close`. Reactions: miss always bubbles; correct ~1 in 3; day questions lighter still.
- **Resume** stores `turn_index` inside the step. Reopening shows a short recap (`resume` filler + last item + continue / restart chips), not a faded full thread.
- **Story characters stay inside the StoryPlayer card** — they never become chat bubbles beside Nour.

### 3e. حصة مع نور (Nour-led session) (new 2026-12-19)

Full spec: `26-nour-led-session.md`. After run 1, `26b-nour-session-fixes.md` wins where the two disagree. After run 2, `26c-nour-session-fixes.md` wins where it disagrees with either file. After run 3, `26d-nour-session-fixes.md` wins where it disagrees with `26`, `26b`, or `26c`.

- **Third conversation mode**, next to «كلام حر» and «دروس مخصصة». Nour leads: she picks the topic, asks the learner about his own life, and gives him missing words at the moment he needs them. He can ask «إزاي أقول…» at any point. It is not a lesson: no fixed order, no accepted answers, no verdicts, no tasks.
- **What this mode adds:** a real conversation about the learner; testing inside the talk (he is asked to produce words he learned, without being told them); follow-up (what he used, missed and said about himself carries to the next session). The curriculum day and recent words are a hint, not a limit.
- **First build:** one topic (the seasons) and a code test harness with full reports. After N11, `26d` starts the UI: a text chat screen first, then cards with images, then voice.
- **Fixed rules:**
  1. Code never judges every reply. The director plans every few turns; Nour's reply is free.
  2. Words, meanings, cards and images come from the topic map or from code, never from the live model.
  3. Input size is flat: system prompt, topic layer, notebook, last 12 messages. Turn-40 input tokens stay within 15% of turn 10.
  4. No silent failure. Structured output is validated; a failure is logged with its reason and the old plan stays.
  5. Hard nevers are filtered by code: Brazilian forms, Arabic letters inside Portuguese, facts about the learner he never said.
  6. Separate module: own route, prompt file, orchestrator and collections. Free talk, custom lessons, the lesson chat and role-play are not touched. Shared helpers are imported; a needed change is an option that is off by default for old callers.
  7. When something fails, change prompt, then topic map, then code. New structure is Omar's decision.
  8. Model swaps only after the comparison report, with the same scenario for every model.

## 4. Page experience

- **(changed 2026-11-24)** The look is **Lumina White Theme v2** globally across v2 (path, lessons, cards, questions, talk, admin): pure white canvas, botanical teal primary, emerald progress/success, restrained terracotta accents, IBM Plex Sans / IBM Plex Sans Arabic / Inter. Refs: `design/lumina/DESIGN.md`, token tables in `05-design-system.md`. Content pages still follow the layout structure of the older Stitch screens in `design/reference/`, but colors and chrome follow Lumina. **Daily review** is a coach chat — see `18-review-chat-ui.md` (wins over `16-practice-engine.md` §2.1 for the review session only). Guided behaviour still follows `prototypes/ser-estar.html`. **(changed 2026-11-09, superseded 2026-11-24)** Calm Kit. Warm Editorial and the v4 navy look are archived; don't copy those colors.
- **(changed 2026-10-27, superseded 2026-11-09)** The look was briefly **Warm Editorial** (Stitch export v5). Kept here for history only.
- **(changed 2026-10-31) Grammar pages have no autoplay.** The rest of this bullet describes the retired guided mode and is kept only for history. Guided pages autoplay: a deep-teal caption bar pinned at the bottom shows one Egyptian sentence per step, with the tutor's voice, chapter segments, pause and speed. The current block gets a pale-yellow highlight. Parts not revealed yet are shown faint at 20% opacity, not hidden, so the learner always sees the whole poster. Playback stops only at `ask` steps. "الصفحة كلها" reveals everything at once.
- Explore pages: the learner drives with controls (a person dial, verb swap chips). Each control has a short tip. Practice blocks unlock when all options of a control have been seen.
- Few taps. Never one tap per line.
- **(new 2026-10-29) Story first.** Every non-story day has this shape:
  1. **Story (intro):** page 0 is a `story` page with a `dialogue` block. It plays in the StoryPlayer and presents the day's situation with today's items in context.
     - **Changed 2026-10-29: no questions.** The learner only watches and tries to understand. Every line plays by itself, the learner's lines included.
     - The meaning is hidden. A tap on "فهمت؟ دوس تشوف المعنى" shows it for that line.
     - There are no turns, no asks and no tips.
     - Nothing is "taught" yet.
  2. **Detail pages:** the dictionary, phrases, grammar (compare / pattern / conjugation) pages break down what was said in the story. They may point back to a story line ("من القصة").
  3. **Story again (test), changed 2026-10-31:** the same dialogue plays again from start to end **without stopping**.
     - **Never ask the learner anything while the story is playing,** in either mode. A question in the middle breaks the listening.
     - In this replay the meaning is hidden by default, with no hint and no tips. Per-line reveal is off.
     - When the last line ends, the end screen shows **3–4 short questions about the story**, then the result. For example:
       - "إينيس سألتك إيه؟"
       - "إنت رديت بإيه لما سألتك Tudo bem?"
       - the meaning of one line.
     - It is not a separate generated page. The app reuses page 0 in test mode.
  4. Then questions, practice and micro as before.
  - **Weekly story days (7, 16, 23, 31, 40, 51, 61)** stay as they are: a full story, with no detail pages.
- **(new 2026-10-30) Story builder.** The story is generated by its own job, before the outline, and the rest of the day is built from it.
  - **Order:** brief → items → **story** → outline → pages / questions / micro / daily_use → critic → continuity → lang_check → assemble. The outline and the page jobs receive the story as input.
  - **Storage:** each day has one story document per language, in its own file or collection (for example `stories/pt-PT/day-03`), with its own version and status. The lesson does not copy the lines. Page 0 and the test replay point to it by `story_id`. The publish gate checks the story document together with the lesson.
  - **Speaker on every line.** The model writes the cast and the lines, and every line names its speaker:
    - **Cast:** exactly two people on normal days, the learner and one character from the plan. Each cast entry has an id, a display name and a role.
    - **(new 2026-11-02) Gender and voice:** every cast entry has `gender` (m | f) and a `voice`. They are used for TTS and for gendered forms (obrigado / obrigada, cansado / cansada).
      - **Recurring characters** (yassin, ines, rita, manuel, sofia, carlos) take gender and voice from one character registry in code. A model value that disagrees is overwritten.
      - **New characters:** the model returns their gender, and code assigns a voice for that gender that isn't already used in the story.
      - **The learner's gender** comes from `v2_users.gender` (set in onboarding / settings), defaulting to m until it's set. Learner lines are stored with both forms when they differ (`tl` + `tl_f`), and the player picks one by the profile. The learner's voice follows the same gender.
      - **Narrator:** a fixed neutral voice.
      - Each line's audio cache key includes the voice, so changing a voice never plays stale audio.
    - **Narration:** if it is needed, it uses the speaker `narrator`.
    - **What the view takes from the speaker:** the bubble side (learner on the left, the character on the right), the voice, and which lines the after-story questions ask about.
  - **Line shape:** `speaker`, `tl` as a plain string, `ids` (the items the line uses), and `extra` (words or chunks that are not in the lesson). The story has 6–10 lines, and the learner speaks 2–4 of them. There are no tips and no asks.
  - **(changed 2026-11-01) The story never blocks the day.** It is a soft job. Only structure is fatal; everything about content is a warning in the review report.
    - **Fatal (structure only):**
      - the output doesn't parse;
      - there are fewer than 4 lines;
      - a line has an empty `tl`;
      - a speaker is not in the cast.
    - **Auto-fixed by code, silently:**
      - unknown ids dropped;
      - a `replies_to` that doesn't point at an earlier line from the other speaker dropped;
      - "/" removed from `tl`;
      - lines with two sentences split;
      - punctuation normalized.
    - **Warnings only, shown in the review report, never retried:**
      - a must-cover item is missing;
      - the grammar focus is used fewer than 2 times;
      - extras are over 15%;
      - two time-of-day greetings are used as hellos;
      - there is a bare-noun line;
      - a line is too long;
      - the line count is outside 6–10.
  - **What the story must cover** is one list that code builds and puts in the prompt as MUST_COVER:
    - today's phrases;
    - the grammar pattern;
    - **one** member of each `variant_group`, picked by code. The prompt never lists the other members.
    - Words are optional: the dictionary page owns them.
  - **Extra content is allowed** up to about 15% of the tokens: words outside today, recycle and earlier days. Each extra is listed in the line's `extra` field with an Arabic gloss. Extras are never tested and never get a card.
  - **Retry and fallback:**
    - One retry, and only when there's a structure fatal.
    - If the retry fails too, the day continues **without a story**: page 0 and the replay are skipped, the outline orders pages by core items, and the day is flagged "story missing".
    - Generating the story again later is a separate admin action that never reruns the rest of the day.
    - Nothing downstream may wait on a failed story.
  - **Code owns:**
    - the Arabic of each line, checked by lang_check;
    - the after-story questions (3–4), built from the lines: "what did <character> ask" and "what did you reply to <line>" (3 options: the right line plus 2 said phrases of the same role from today or recycle, never from a future day), and one line meaning;
    - the bubble sides;
    - the scene image prompt.
  - **The outline follows the story:**
    - Detail pages come in the order in which their items first appear in the story.
    - ItemViewer examples and page tips quote real story lines by index. A tip that quotes a line that doesn't exist is rejected.
    - The code that appends a story page at the end is removed.
  - **Audio is lazy:**
    - Nothing is generated at build time.
    - The first time a line plays, TTS runs with that speaker's voice. The audio key is saved on the line in the story document: `audio.normal`, and `audio.slow` on the first slow play.
    - Later plays read the saved key.
    - There is one in-flight lock per line, so two first plays don't generate twice.
    - If `tl` changes, the saved audio is cleared.
  - **Reading on weekly story days (new 2026-10-31):**
    - After the story there is one short reading text (60–120 words): a description of a person, a place or a day, written by code-checked generation from that week's items only.
    - It is followed by 3 questions (read_meaning / true-false).
    - It is stored in the story document as `reading`.
  - **Weekly story days** use the same builder and storage, but the story is longer:
    - 12–20 lines in 2–3 scenes, from recycle only, with `max_new_words` from the plan;
    - each scene gets its own image.

- **(new 2026-10-31) Greeting variant groups.** Core items that are alternatives of each other (bom dia / boa tarde / boa noite) share a `variant_group`.
  - The story must use at least one member of each group. The others appear on the phrases page.
  - Two different time-of-day greetings used as hellos in the same scene is a **warning** (changed 2026-11-01: not fatal). A greeting used as a farewell in the last two lines is fine.
  - A character asking for something the learner already said is a **warning** in the review report.
- **(new 2026-10-31) Stop rule.**
  - Only fatal issues block publishing.
  - Critic medium and low issues go to the review report and are not auto-fixed.
  - Each day gets one repair round. After it, the day is published or flagged.
  - No full-day regeneration unless the brief or the core items changed.
- **(new 2026-10-31) Grammar pages** (compare, pattern, conjugation) use mode `sections`. A page has three parts, top to bottom.
  1. **الشرح (explain):**
     - The rule's main block shows right away: the formula, the compare table or the conjugation table.
     - Under it, the explanation: 2–4 short Egyptian sentences, with the TL words highlighted.
     - The explanation is read by TTS once when the page opens. A small button pauses or replays it.
     - Nothing else plays by itself.
  2. **الأمثلة (examples):**
     - Under the explanation is one arrow button, "الأمثلة ⌄".
     - One tap shows **all** the examples at once. There is no one-by-one reveal.
     - Each example plays its audio on tap.
     - Pattern pages get 3–5 examples, from code (patternFill).
     - The conjugation person dial and verb swap chips, if the page has them, live inside this part.
  3. **فهمت؟ (check):**
     - Under the examples are 2–3 simple questions about the rule only: choose the form, choose the article, or what the sentence means.
     - Each answer shows right or wrong at once, with a one-line why. A wrong answer also highlights the example it relates to.
     - The answers go to `/api/v2/answers` like every other question. They do not block the next page.
     - The questions are the page's own questions from the questions job (`page_index` = this page). Code picks the 2–3 that test the rule.
  - **Common mistakes (new 2026-10-31):** the explain part ends with 1–2 wrong → right pairs, for example ❌ Sou cansado → ✓ Estou cansado.
    - The wrong form is a `wrong: true` segment, and the checker accepts it.
    - Each pair also becomes a known near_miss in the grader and in the error taxonomy, with the same why line.
    - Generation picks pairs typical of Arabic and English speakers.
  - **What generation writes for a grammar page:**
    - the main block;
    - `explain` (rt, 2–4 sentences);
    - the examples (from code where possible);
    - the check question ids.
  - There are no steps, chapters or asks. All step-order, ask-spacing and step-count checks are removed for these pages.
  - This section overrides the guided rules in `02-content-schema.md`.

- **(new 2026-10-31) Formality.** Never teach "when in doubt, use você". In Portugal, você face to face can sound rude.
  - The safe polite form is o senhor / a senhora, or the verb with no pronoun (Pode ajudar? / Como está?).
  - tu is for friends, family and people your age who offer it ("Podes tratar-me por tu").

- **(new 2026-11-02) "بيقولوها كده" — real-world phrases.** Every lesson gets one extra page with **4–5 phrases people really say** in that situation in Lisbon, beyond the core items. For example, at the café: Uma bica e um pastel de nata · Pode trazer um copo de água? · A conta, se faz favor · Tem leite sem lactose?
  - **Where it sits (changed 2026-11-13): inside the `vocab_flow`, not on its own page.** The real-world phrases are woven into the middle of the flow:
    - each one comes right after the core item or chunk it relates to (for example "Sou novo aqui" after "Chamo-me Omar"); if nothing relates, they spread evenly across the second half of the flow;
    - each one is an item card with a small "بيقولوها كده" tag, using the same card as core phrases (no image unless it has one);
    - they take part in the micro checks like any other item seen;
    - the page's tip becomes a tip card inside the flow, placed right after the real-world phrase it explains. The tip must be about today's situation (no Quero → Queria tip on a day with no ordering).
    - There is no separate `real_world` page in new lessons. Legacy packs that have one keep rendering it until regenerated.
  - **Exposure, not teaching:**
    - They don't count toward the 14 core items.
    - They're not in the story's MUST_COVER.
    - They don't get cards by default; each has "ضيفها للكروت".
    - **(changed 2026-11-03) They're in the day's questions:** 2–3 extra slots, on top of the core slots (one per core item; see §7). Types:
      - `listen_meaning`;
      - `situation_choice`, a new type: a short Egyptian situation, for example "الجرسون سألك عايز حاجة تانية، ترد إزاي؟", answered by picking one of 3 TL lines;
      - at most one `say_it`.
      Each real-world phrase is tested at most once. The answers count for SRS on item × skill like any other item, and a wrong answer offers "ضيفها للكروت".
  - **Generated by a small `real_world` job** (one call, non-fatal):
    - Input: the situation, the core items, the known items and the phase.
    - Output, for each phrase: `tl` (and `tl_f` when it changes by gender), `ar`, `eg_note` (when and why to say it, in one Egyptian line) and a short `tag` (أسلوب مهذب، نصيحة لشبونية، الحساب…). The page also gets one tip that compares a common mistake with the local habit (for example Quero → Queria).
    - Code adds the audio keys, the image (only if the item asks) and the category chips. The chips appear only when there are 2 or more categories.
  - **Checks:**
    - pt-PT only, with no "/" in `tl` (use `tl_f`);
    - at most phase max_words + 4;
    - at most 2 words that aren't known, each glossed;
    - no duplicate of a core item;
    - at least 2 of the phrases use today's grammar or core words.
    - A failing phrase is dropped. If fewer than 3 are left, the page is hidden for that day, and the day still ships. **(changed 2026-12-09: no minimum of 3, authored phrases skip these checks, and the "at least 2 use today's grammar" rule is removed; see §4 "Authored real-world phrases are trusted".)**
  - **Authored override:** the day spec may carry `real_world: [...]` for a day. It's used verbatim and the job is skipped, like authored image prompts.
  - **Look:** `design/reference/17-real-world-phrases.png`. Don't copy from the Stitch file:
    - "Lesson Active" and the streak flame in the header;
    - 8 phrases (we show 4–5);
    - "/" inside a phrase;
    - the broken image icon.

- **(new 2026-11-09) One vocabulary flow, with micro checks.** The dictionary and phrases pages are merged into **one ItemViewer flow** for the day's words and phrases, so items never come all in a row with no time to think.
  - **Order:** items follow their first appearance in the story. A phrase comes right after the words it uses, for example o café → o leite → "Queria um café com leite".
  - **Chunks of 3:** after every 3 items there is a **micro check**, one quick question on what was just seen. A check never comes right after another check, and the flow always ends with one.
  - **Micro check types (code-built, no model), rotating so no two in a row share a type:**
    - `pick_image`: hear an item, tap 1 of 3 pictures (only when images are ready);
    - `pick_meaning`: see the TL, pick 1 of 3 Arabic meanings;
    - `pick_tl`: see the Arabic, pick 1 of 3 TL items;
    - `choose_article`: o / a (or os / as) for a noun just seen;
    - `complete_phrase`: the phrase just seen with one missing word, and 3 chips;
    - `say_it`: say the item aloud **(replaced by `22`)**: STT → shared scorer; ≥ 80 passes (was: self-check until STT is live).

    The distractors come only from items already seen in the flow or from earlier days.
  - **Variety between steps.** The flow mixes three screen kinds, so it never feels like a list:
    - an **item card** (word: 1:1 picture; phrase: 4:3 conversation picture with the story line under it);
    - a **phrase in use** card, which shows the story line where the phrase is said, with the speaker's avatar and a play button;
    - a **micro check**.

    Long days (more than 9 items) get a halfway breather card: "شفت ٦ من ١٢ · كمّل", with the 6 items as small chips that play on tap.
  - **Feedback:** each check gives an instant answer with a one-line why, and a wrong answer shows the item card again briefly. Checks never block. The first try is posted to `/api/v2/answers` as type `micro_check`, and it counts as an implicit review, not a test.
  - **Pages:** the separate dictionary and phrases presets become one `vocab_flow` page in the outline. Legacy packs that still have `dictionary` / `phrases` keep those pages until regenerated. The "بيقولوها كده" phrases are part of this flow (changed 2026-11-13). Grammar comes after it, then "لاقي الصورة".
  - **Order: every sentence comes after the items it uses (2026-11-14).** The flow is a chain of small clusters: 1–3 words or short chunks, then a sentence that uses them (a core phrase or a real-world phrase). A sentence never comes before the items it uses, and there are never more than 3 items in a row without a sentence or a check.
    - **Authored order wins:** a day in core-items may carry `flow: [...]`, an ordered list of item ids and `rw:N` references to that day's `real_world` entries. Patterns are not in the flow (they belong to the grammar page). When `flow` exists, code uses it as is and only inserts the micro checks.
    - **Without `flow`, code builds the order:**
      - every sentence (core phrase or real-world) has `uses` (the core item ids it builds on); for core phrases, code computes it from shared words and the authored value overrides;
      - each sentence goes right after the last item it uses;
      - items with no sentence are grouped by story order.
    - **Every real-world phrase must have `uses`** (at least one of today's items). The `real_world` job must return it. A phrase without a valid `uses` is dropped, so no sentence ever sits in the flow without context. **(changed 2026-12-09: authored phrases keep their `uses` as written and are never dropped for it.)**
    - Real-world phrases are never grouped at the end of the flow.
  - **"من القصة" on item cards (2026-11-13):** an item card shows the story line only when it adds something, meaning the normalized line is longer than the item itself (for example "Muito prazer, Omar!" for Muito prazer). If the line is just the item ("Boa noite!" on the Boa noite card), the "من القصة" block is hidden. The same item never appears twice in the flow.
  - Micro checks don't count toward the day's questions, and the day question planner may still test the same items in other types.

- **(new 2026-11-03) "لاقي الصورة" step.** A short listening game after the grammar page and before the story replay. The day order becomes: story → detail pages (vocab_flow, real-world phrases, grammar) → **لاقي الصورة** → the story again (test) → أسئلة اليوم.
  - **It never generates images.** It reuses lesson image links (`items[].image.url`, filled from ready `v2_images` on read), and never requests or queues generation.
  - **Built entirely by code, with no model call.** There are up to 6 rounds. Each round plays one of today's carded words or phrases (audio) and shows 4 picture slots, one right and three distractors, from today's (and recycled) carded items. A missing `url` shows the calm ImageSlot placeholder; once the link exists in the DB it appears on the next load. Items from the same `variant_group` can be distractors here, because the pictures differ by time of day.
  - **What it uses:** words (1:1 images) on vocabulary days, and phrases (4:3 conversation images) on phrase days. Day 1, for example, plays Bom dia / Boa tarde / Boa noite against the morning, afternoon and night scenes.
  - **After each answer:**
    - The right card shows "صح!" with `tl` · meaning, and a wrong pick shows "مش دي" with that item's `tl` · meaning struck through. The learner can tap again until they're right; only the first try counts.
    - A short note card is built by code from the item when there's a fact to show (for words: the article's gender, "o + مذكر · زي o queijo و o pão"); otherwise there's no note.
  - **Skipped when** fewer than 4 carded words/phrases exist on the lesson (same `has_card` rule as the image manifest). Missing ready urls do **not** hide the step — cards show placeholders until images are ready.
  - **Scoring:** first-try answers go to `/api/v2/answers` as listening for item × skill.
  - **No duplicates:** the day question planner doesn't add `listen_pick_image` for items already played here.
  - **Look:** `design/reference/18-find-image-step.png`. Don't copy from the Stitch file:
    - the mixed photo styles (all pictures are our lesson images);
    - the empty "اختيار" labels (unanswered cards show no label);
    - the duplicated "لاقي الصورة" header;
    - "سؤال معجمي".
    - Arabic-letter transliteration under the word (`say` is retired).

- **(new 2026-11-19) Essential items: high-frequency words get their own place everywhere.** Every core item has `priority`: `essential` (high-frequency verbs, function words with meaning, and conversation chunks used in almost every conversation: precisar, ficar, esperar, dizer, chegar, sair, voltar, pedir, então, pronto, claro, não me lembro…), `useful`, or `situational` (tied to one place: o galão, a avaria).
  - **In the lesson:** an essential item is never only part of a sentence. It always gets **its own item card** in the vocab flow (a verb card shows the infinitive plus the 1–2 forms the day needs, for example precisar → preciso de / precisa de), then appears in the sentence that uses it. It is always the target of at least one micro check.
  - **Spread:** essential items are introduced across many days (1–2 per lesson), each in a situation where it's natural, and then they're **recycled on purpose**: they're added to `recycle_ids` of the next 3 lessons where they fit, and the story MUST_COVER takes 1–2 due essential items when the situation allows.
  - Essential items count toward the 14-item limit like any other item.
- **(new 2026-11-23) Item weights** (full detail: `17-item-weights.md`). Every core item also has authored `target` (`produce` · `understand`) and `survival` (bool, default false), plus a **computed** `weight` (0–100) from priority, frequency rank, reuse across later lessons, survival, and whether it is a phrase/chunk. Code owns `freq_rank`, `reuse_count`, `weight`, and `weight_why`; the model never writes them. Custom-only items (`12`) get a fixed weight of 30. The weight is per item (same for every learner); learner need stays on the learner's progress and multiplies into a shared **priority score** for both cards and review.

- **(new 2026-12-09) Lesson consistency: no repeats, short is fine.** Where older lines in this file disagree, this bullet wins.
  - **Cards are for new items only.** The vocab flow and `outline.introduces` contain only today's core items and today's real-world phrases. Recycled items never get a card or an `introduces` entry. They appear only in the story, in at most 3 questions, and in micro. The recycle strip runs after the vocab_flow merge and again in assemble.
  - **A grammar page only for a new rule.** The pattern page exists only when today's core items include a `pattern` item and `grammar` is set on the day spec. A recycled pattern never makes a page. When `grammar` is null, the prompt says "none" and never falls back to `rule_eg`.
  - **Short lessons are fine.** A day with few new items stays short, with no padding and no repeated rule. The question count is the number of core items plus real-world phrases, kept between 8 and 15. This replaces "exactly 12 slots" in §7.
  - **Micro tool only when the day has its own step.** If `micro_step` is empty, the tool part is skipped (morning and evening stay). Split days never copy the first half's step or grammar.
  - **Story extras from other days are fine.** The story may use words from any day when the scene needs them. Only today's items go in `line.ids` and get highlighted; the rest are plain text with a translation. Every line has a real Arabic translation, never a cut-off piece of the Portuguese.
- **(new 2026-12-09) Authored real-world phrases are trusted.** Where §4 "بيقولوها كده" disagrees, this wins.
  - Phrases written in the day spec skip all content checks. They are dropped only when `tl` or `ar` is empty, and their `uses` stay as written.
  - There is no minimum of 3. Real-world shows whenever there is at least 1 phrase, and is skipped only on story days or with 0 phrases.
  - Model-written phrases keep the per-phrase checks, but the set rule "at least 2 must reuse today's core or grammar" is removed.
  - The authored `flow` (with `rw:N`) is always honored.
- **(new 2026-12-14) Related words are taught as one set.** Numbers, weekdays, months, seasons, parts of the day, ordinals, colours, family, pronouns, question words, place words, demonstratives, quantifiers and opposite pairs are one core item of kind `set` (`set_type`: number | words) with every member as a value (`tl`, `ar`, optional `tl_f`, `n`, and for word sets an `id` + image so each member still gets its own flashcard). A set is one step in the vocab flow: its `teach_eg` lines, then a grid of all members, tap to hear; after the set, a micro-check on **one value** (never the set label). Questions on sets are built by code from the values. A word or verb `tl` never lists several words ("·", "/", "…", commas); gender forms go in `tl_f`. Max 13 values per set; a set counts as one core item. Replaces `number_set` (2026-12-09). The day-spec linter enforces all of this.
  - **Stable value refs:** number sets use `<set_id>#<n>` (e.g. `numbers.11_20#12`); word sets use the value id (authored, or generated `<set_id>.<slug(tl)>`). Never key SRS, tests or audio by array position.
  - **Flashcards:** every words-set value gets a card (no image → placeholder). Number sets: no per-value cards unless `present: "cards"`. The set item itself never has a card.
  - **Question budget:** 1 set in the day → up to 3 questions; ≥2 sets → 2 each; a set with 2 values → 1. Options = `min(4, |values|)`. Gender template uses a known noun of matching gender (today / recycle / earlier); skip if none.
  - Pattern slots of kind `number` take only numbers. When a pattern has `examples_tl`, those are its examples and the model writes none. Pattern distractors come from the pattern’s own forms and `common_mistakes`.
  - Number spread (still code-owned values): days 8, 9, 11 (and 100+ with hours). Ids: `numbers.1_10`, `numbers.11_20`, `numbers.tens`, `numbers.100_plus`.
- **(new 2026-12-15) Concrete word groups are taught as picture cards; phase 1 is now 62 days.** A `set` has `present: "cards"` or `"grid"`.
  - **cards:** each member is its own card in the vocab flow like any word (1:1 picture, word, Arabic, audio), with micro checks every 3 cards and the grid as a recap at the end. Each member gets its own flashcard and counts toward the 14-item limit. Used for: numbers to 100 (days 8, 9, 11), caro · barato, o senhor · a senhora, bom/mau · novo/velho · fácil/difícil, the seasons, ordinals 1–3, weekdays, parts of the day, quarter/half/noon/midnight (clock pictures), family (two lessons), colours (6 + 4 over two lessons), place adjectives, este · esse · aquele, aqui · aí · ali · lá, place prepositions, melhor · pior · maior · mais pequeno.
  - **grid:** one step with the teach lines and a grid of all members; counts as one item. Used for function words and abstract groups where a picture doesn't help: pronouns, question words, frequency, months, relative days, antes · depois, 100+, grande · pequeno, degree words, igual / diferente / parecido, isto · isso · aquilo, o outro, quantifiers.
  - **Numbers:** day 8 is 1–10 with prices (É um euro · São + number + euros), day 9 is 11–20 with prices and cents (dezasseis = dez + seis), day 10 is paying, day 11 is tens to 100 with vinte e um and age. zero comes with phone numbers (day 32). Number **card** images show the Western digit as the subject (not a countable pile of objects); see `19` §7.
  - **Lessons split to keep the 14-item limit:** Que Horas São? (41) + Horários e Números Grandes (42); A Família (45) + Possessivos 2 (46); Adjetivos 2 (49) + Assim e Como (50); Aqui e Ali (53) + Em Cima e Debaixo (54).
  - Stories are days 7, 16, 23, 31, 40, 51, 61 and the A1 test is day 62. Every new picture comes from an authored prompt on the value.
- **(new 2026-12-09) One spec file per day.** `content/v2/spec/<lang>/day-NN.json` is the only input generation reads about a day, with global rules in `content/v2/spec/rules.json`. It replaces `plan/<lang>.days.json` and `plan/<lang>.core-items.json`, which are deleted after the migration. Pages, grammar, items, flow, recycle, micro step, story must-cover, question count and per-job `prompt_notes` are decided in the day file; jobs may not add or remove pages or rewrite items. `npm run lint:days` must pass before generation. Problems are fixed in the spec, then the lesson is regenerated. Full detail: `20-day-spec.md`.

## 5. Flashcards

- Cards exist for words, phrases and verbs. Function words get no cards.
- A card enters on the day its item is introduced (`introducedDay`).
- **Daily cap (legacy 9 / 4 / 2):** 15 cards, about 3 minutes, made of 9 from the last 7 days, 4 from weak items and 2 older ones. If a slot can't be filled, it goes to recent items. Missed days never pile up into a backlog, and backlog counts are never shown. **(replaced 2026-11-21 for the home daily loop)** The home daily cards + review session follow §5c and `16-practice-engine.md` instead of this fixed 15 / 9·4·2 mix. **(replaced 2026-12-10 for flashcard daily counts / session size / streak)** The home flashcard commitment is **two sessions a day** (صبح / ليل) built from **all decks** (curriculum, «الشغل», official and custom), with study levels — detail and tie-breaker: `21-daily-review.md`. Question/coach «مراجعة النهارده» on the footer tab stays §5c / `16` / `18`. Per-deck "review this deck" entries remain for extra practice (§5b, `12`, `20`).
- A correct use of the item inside a lesson or practice counts as an implicit review.
- **(changed 2026-10-28)** Buttons: **صعب** (= again: the card comes back later in this session and its interval resets) / **متوسط** (= hard) / **سهل** (= easy). The API values stay again | hard | easy | know; only the labels change. There is also a "عارفها" option that skips an item the learner already knows. After a hint, only صعب and متوسط are enabled.
- **(new 2026-11-19) Essential items come first in review.** **(extended 2026-11-23 by `17`; daily flashcard queue 2026-12-10 by `21-daily-review`)** Ranking for the home flashcard sessions and deck review uses the shared **priority score** (item weight × learner need), highest first; essential items start at weight ≥ 60 so they stay first without a separate rule. Detail: `17` §6–§8; session split and caps: `21-daily-review.md`.
  - Essential items get one extra early step on the ladder (1 → 2 → 4 → 7 → 14 → 21) and need correct use in **3** different situations to graduate (others need 2).
  - A wrong answer on an essential item puts it in "اللي بتغلط فيه" right away (others need 2 misses).
  - **`essential` must be derived from `priority === 'essential'`** (never hardcoded false). Gap until W4 wires the priority score into the cards builder.
- Graduation: for lesson / official items, interval ≥ 21 days **and** correct use in 2 different situations (`usedCorrectlyIn`). **(changed 2026-11-12)** Custom-only items (`source: custom`) graduate on interval ≥ 21 alone; the situations condition is dropped because lessons never use them. Official items keep the full rule even when reviewed from a custom deck. Graduation maps to `masteryLevel: mastered`, and graduated cards leave review.
- **(new) Retrieval first.** The front shows only the target word plus audio: a speaker button and a slow (turtle) button. Audio does not autoplay on the front. "محتاج تلميح" shows the word inside a sentence with no Arabic, and using it forces the rating to صعبة. Flipping plays the word once. The back shows the answer first (meaning, pronunciation, picture), then details.
- **(new) Verb card back** is a conjugation poster, 5 rows. Endings are colored by class: -ar orange, -er blue, -ir green. Irregular forms are purple with ⚡ (in pt-PT usually just `eu`, like DURMO). Regular forms are marked "عادي". Then examples and one tip.
- **(new) Deck listing:**
  - Hero on path home (see `21-daily-review.md`): **"مراجعة النهارده"** = the two flashcard sessions (صبح / ليل) from all decks. Footer tab **"مراجعة"** stays the question/coach review (§5c / `16` / `18`). Cards module still lists warm-up and deck tabs. **(changed 2026-11-12; flashcard daily queue 2026-12-10)** Per-deck sessions remain for extra practice (§5b, `12`, `20`); they are not a second daily new budget.
  - A "اللي بتغلط فيه" row.
  - **(changed 2026-11-20; extended 2026-11-28; extended 2026-12-09)** Tabs: المواقف (situation decks, auto-built per day, newest first, **all open** — no day locks; opening a day with no cards yet generates a standalone items bank from that day's core_items, separate from full lesson publish) · **المستويات** (official A1/A2/B1 vocab decks with their own review session; `21-vocab-levels.md`) · **الشغل** (official work deck with its own review session; `20-work-deck-tab.md`) · الأفعال (verb tiles colored by class, ⚡ for irregular) · **مواضيع** (official themed decks that have no `tab`) · **من المتعلمين** (learner-generated public decks).
  - **(new 2026-12-06; rev. 2026-12-14)** Work deck «الشغل» (`20`): sentence cards (two sentences per item with highlight; pictured main is always `sentences[0]`, second is «مثال تاني»), intensive SRS ladder until `intensive_until` (Mãos à obra → 2027-01-18). Images are language-neutral **`scene.<concept_en>`**; generation prompt = authored English `sentences[0].image.scene` via `buildLevelsImageSpec` (visual of the pictured main — not Portuguese `sentences[0].tl`). Ready reuse only when the stored prompt matches that EN scene. Generated from levels-images as server batch scope `work` (same queue as A1/A2/B1). Detail: `20-work-deck-tab.md`.
  - **(new 2026-12-09; rev. 4)** Vocabulary levels «المستويات» (`21-vocab-levels.md`): topics hold small official decks (`tab: levels`, ~278 decks across A1/A2/B1); sentence cards + shared priority score; **one shared new-card budget for all decks/tabs** (`21` §4) replaces per-deck / work-deck 10-new-a-day caps; free deck study and browse with «ذاكر»/«تصفّح» (`21` §6); path unlock at 80% stage 2; English base (`concept` / `pivot` / `meaning.en`) + concept-keyed image library `scene.<concept>` (`21` §8). **Level image generate** («ولّد كل صور A1/A2/B1») is a **server-side job** per level (`LEVEL_IMAGES_CONCURRENCY`, default 3) — not a page-driven drain loop. Detail: `21-vocab-levels.md`.
  - A collapsed "اتخرّجت ✓ N" row.
  - Progress is shown as a count of graduated cards, never a percentage.
  - Deck detail lists items with no Arabic meanings, so the list itself works as a self-test.
  - **(new 2026-11-13)** Deck detail has "ابدأ المجموعة من الأول": resets **this learner's** card SRS for that deck's items only (shared decks / other users untouched). Same control for situation, verb, weak, custom and official decks.
  - **(changed 2026-11-12)** Learners can create decks from a topic ("اعمل مجموعة"); full rules in §5b and `12-custom-decks.md`.

## 5c. Practice engine (new, 2026-11-21; footer tab + answer log 2026-11-22)

Full detail: `16-practice-engine.md`. Where that doc disagrees with older §5 daily-deck notes or with `11` §5.1 about the home daily mix, **16 and this section win**. **(2026-12-10)** Where `21-daily-review.md` disagrees about flashcard daily counts, session size, the unified flashcard queue or streak for those sessions, **`21-daily-review` wins**.

- **30-minute daily budget** (default; `v2_users.practice.daily_minutes`, env `PRACTICE_DAILY_MINUTES`). Review takes the largest share (14 min with a new lesson, 21 without); cards are a shorter warm-up (6 / 9). Of time freed when there is no lesson, review gets 70% and cards 30%; cards stay at least 3 minutes at any size. Time is planned, not enforced (no on-screen timer). **Flashcard home commitment** size and split follow `21-daily-review.md` (study level + `REVIEW_SESSION_CAP`), not this warm-up minute split alone.
- **Review first in priority and on بكرة suggestions.** Order suggested: cards warm-up → lesson → review. Review is never skipped in suggestions.
- **(new 2026-12-10) Flashcard streak:** finishing one of the two daily flashcard sessions counts for the day; finishing both adds an extra home mark only. Detail: `21-daily-review.md`.
- **Grammar and sentence building:** at least 40% of review time; `build_sentence` for every phrase; 4 checks per pattern; cumulative grammar from lessons before the window.
- **Window:** the 3 most recent completed **core** lessons before the current day (story days skipped). Shared by cards and review; built once a day.
- **Mastery stages** on `v2_item_state`: اتعرّفت → راجعتها → افتكرتها → اتحفظت (different local day per advance). Cards and micro checks / «لاقي الصورة» are recognition only. Only `/api/v2/answers` writes stages (and records the answer id on each move).
- **Reuse-only screens:** every step uses the existing card, day-question, micro-check, or `FindImageStep` UI. No new screens.
- **(new 2026-11-22) Footer tab "مراجعة":** tab order **المسار · مراجعة · الكروت · اتكلّم · المكتبة**; first tap of the day builds and saves today's review session (idempotent); unfinished-review dot (no number); empty window shows the empty state and saves nothing. Home entry opens the same session.
- **(new 2026-11-22) Answer log:** every attempt → `v2_answers` via `/api/v2/answers` only, linked to a stable question id; code-built questions live in shared `v2_practice_questions`; `v2_user_level` feeds the builder and admin (learners see counts only, never percentages).
- **Writers:** answers → item state/stages **and** the answer log; progress/events → card decks, review sessions, coverage plans, activity. Streak: one finished daily flashcard session (`21-daily-review`) **or** review round 1 **or** other streak-eligible activity (`11` §7.2).

## 5d. Speech answers and conversation review (new, 2026-12-05)

- **(new 2026-12-05) Speech answers.** Every mic answer (lesson questions, vocab flow, review chat, custom lessons, role-play, conversation review, chat) goes through STT; the transcript is the answer. An LLM returns an error list; **code** computes the score from env-tunable weights. **≥ 80 passes** (`correct` / `correct_fixed` with an optional light correction); under 80 is wrong. Learners never see the percentage. Typed answers use the same scorer. Free chat (كلام حر) has no score. This wins over every "self-rated until STT is live" line. Detail: `22-speech-answers.md`.
- **(changed 2026-12-07) Lighter grading.** Missing courtesy (`por favor` / `se faz favor` / `obrigado` when not the tested item / a greeting) is `courtesy_missing`: **0 points**, tip only, no fix card. A natural reply that fits the moment but skips the target is `fits_context`: the scene continues, no miss logged, target stays open for a later comeback, Nour tips «وكمان ممكن تقول…». Detail: `22` §4.2, `21` §4.
- **(new 2026-12-05) Conversation review «راجع بالكلام».** A second way to review the window (last 3 completed lessons): one live Lisbon-day conversation with lesson characters, not a question bank. Packs are shared per window and built in the background; on tap, code personalises (weak items first, gender, name). Every answer is scored by `22` (≥ 80 pass). Misses go to weak spots and come back later in a different moment. Entry is the first card in the مراجعة tab; MCQ rounds still run after and skip what the conversation covered. Detail: `21-convo-review.md`.

## 5b. Custom decks (new, 2026-11-12; images 2026-11-13)

Full detail: `12-custom-decks.md`. Where that doc and this section disagree with older §5 deck notes or with §10 about custom-deck images, **12 and this section win**.

- **Shared items, not copies.** Generated words live in `v2_custom_items` (one doc per language × normalised lemma × POS, id like `ugc.pt-PT.chuva.noun`). The same word in two decks is one item. Before creating a custom item, code checks official lesson banks; if the word already exists (`food.cheese`, `weather.rain`), the deck references that id. Card SRS stays in `v2_item_state` (`source: custom` for UGC). Promotion never migrates progress — official decks keep the same item ids.
- **Item shape:** `tl` (nouns with article), optional `tl_f`, `pos`, `gender`, `ar` (simple MSA), optional `eg_note` (Egyptian), short `example_tl` / `example_ar`, `concept_en` (English slug for the image key only, never shown), and `image = { key, url }` when ready. Do not fill `say` (`00` §2). Verbs show the infinitive only; conjugation poster only if the lemma is in the verified table.
- **Generation:** Haiku via env (`CUSTOM_DECK_MODEL`), one non-streamed JSON call, 20 s timeout, one parse retry. Topic blocklist in code first; model may set `topic_ok: false` (sexual, insults, hate, violence, drugs, politics, real person). Checks drop bad words (Brazilian forms, `/` in `tl`, noun article/gender, Arabic `ar`, example rules, `concept_en` slug, duplicates); top-up once if under 15; fail under 15 after top-up without counting quota. Quotas via `customDeckQuota(user)` (env caps now; plans later). Failed / rejected / "ضيفه" don't count.
- **Learner flow:** find existing public deck by title/tags first (no model) → generate → preview (remove only, ≥15 to save) → save to "مجموعاتي" and publish to "من المتعلمين". Public by default; **no private switch in v1** for topic-generated decks.
- **(new 2026-11-14) Private library deck:** each learner gets one automatic private deck **"من المكتبة"** (`kind: saved`, `visibility: private`) for words saved from library episodes (`14` §2.10). It never appears in "من المتعلمين", has no report button, and can't be promoted. Detail in `12`.
- **Review:** not mixed into the daily 15. Per-deck session: due first, then ≤10 new/day. Same card UI (picture or placeholder); ratings through `POST /api/v2/answers`. Custom items never feed weak spots by problem; curriculum / planner / distractors / known-items ignore them. A finished custom / official themed session with ≥10 cards rated counts for the streak (`11` §7.2).
- **Public list:** sort by `added_count`, "الجديد", search titles/tags; tiles show titles, word count, "ضافوه N" (no creator name). Add/remove from "مجموعاتي"; report (deck or wrong picture, optional item id) → auto-hide at 3 reports from different learners (adders keep it). Admin hide/delete/remove word.
- **Images (`12` §2.10):** cheap model from env (`CUSTOM_DECK_IMAGE_MODEL`, start GPT Image 2) at **low** quality, 1:1, edits endpoint + style-anchor only — **no cast, no character sheets**. Nouns, verbs and adjectives only (phrases none). Specs from code templates using `concept_en`. Keys `word.<concept_en>` reused when ready. Auto-queue when `added_count` ≥ `CUSTOM_DECK_IMAGE_THRESHOLD` (start 5); **admin may generate for any deck at any time** after seeing missing count and estimated cost. Same Haiku QA + meaning check; Cloudinary; `v2_images.used_by` includes deck ids; deck `images_status` (none | queued | partial | ready); global daily image cap (`CUSTOM_DECK_IMAGE_DAILY_LIMIT`). Wrong-picture reports flag/hide the key. Learners never trigger images; image cost is separate from the deck quota.
- **A5:** `v2_user_decks` and `v2_deck_reports` are user-keyed and deleted; public `v2_custom_decks` stay with `created_by` cleared. **Images are shared content and are never deleted with an account.**
- **Promotion (`12` §6):** admin creates draft `v2_official_decks` on the same item ids; edit/reorder/add/rename; may regenerate images with the **lesson** pipeline's model and quality (same keys); publish → "مواضيع", items `status: official`, source deck `promoted` and leaves "من المتعلمين". **No native check before publish in v1.** No automatic language twins (pool is per language; images reuse global keys). Official themed decks also come from published **لقطات** micro series (`source: micro`) — see §5d / `19`.

## 5d. لقطات / Micro clips (new, 2026-11-26)

Full detail: `19-micro-clips.md`. Where that doc and this section disagree with `12` §6 about where official themed decks come from, **19 and this section win**.

- **One connected sheet per clip** (6–10 lines on one idea), not a feed of separate beats. Four layouts: `list`, `pairs`, `scene`, `rule` (conjugation by induction: rule card + regular verbs only; ending highlight from the verified table, never the model).
- **Portuguese first, always:** hear and see `tl` first; a reveal shows only the Arabic. Listening mode («وضع السمع») hides Portuguese text too; never Arabic-first. No quiz or self-rating inside the clip.
- **RN-safe primitives only** (`19` §3.3b): percent-based scene boxes, solid placeholder bars (no blur), overlay dimming (no masks/clip-path), tap/long-press, opacity/scale/translate, Cloudinary PNG/WebP, separate AR/TL text elements.
- **Where it lives (changed 2026-11-26):** footer tab **لقطات** (`/micro` topics list); home card «لقطة النهارده»; flashcards **مواضيع** still has «اتفرج» / «راجع»; optional in-lesson chip. Player is full-screen under `(flow)` (no footer while playing).
- **Items:** shared ids via `12` §2.1 into `v2_item_state`. Finish → seen (`اتعرّفت`) + series deck; deck session ≤10 new/day. Not in the curriculum daily deck or the 3-lesson review window. Progress via `/api/v2/progress/events`; only `/api/v2/answers` writes item state. Streak from finished series deck sessions (≥10 rated), not from clips alone.
- **Content (changed 2026-11-26):** generated **once per language** (shared). Admin can generate/review/publish; a learner tap on a series may **ensure** missing clips + images exist (`POST …/ensure`), then open the player — same idea as situation-deck generate-if-missing. Series → official deck with `source: micro`. Verb forms only from the verified conjugation table.

## 6. Daily loop and gaps

- 3 micro units a day:
  - Morning: a phrase plus a mission.
  - Midday: the next tool in a series.
  - Evening: a check-in plus due cards.
- Series are linked units. Example: "اطلب أي حاجة" goes Queria + noun → quantity → verb → Podia → Pode. Series listed in `03` and `04`.
- Four levels per item: سمعها (heard), فهمها (understood), قالها (said), استخدمها (used in a real exchange). The home screen shows "بتفهم N · بتقول M".
- «احكي يومك»: a daily speaking task that reuses recent items.
- Weekly situation test.
- A "نواقصك" (gaps) screen.

## 7. Question bank and SRS

- SRS is scheduled per **item × skill**, not per question. Skills: listening, reading, speaking, writing.
- Code generates mechanical questions from the item bank. Claude writes the crafted questions per day (one per core item at least, see §7).
- Session mix: 40% due, 30% weak, 20% today, 10% stretch. A session is 10–12 questions.
- Validation is layered: code first (exact match, normalisation, accents, known alternatives), and an LLM only for what code can't decide.
- **(new 2026-11-01) The day's question set.** Each lesson has **one question per core item at least, plus 2–3 real-world** (8–18 in all, changed 2026-11-26), built by one day-level `questions` job, not one job per page. The same set is reused later by the practice agent and by review sessions. Each question carries `use: lesson | practice | both`.
  - **Code plans the slots first:** type, skill and the item each question tests. The model only writes the Egyptian scenario line, and the rubric for open answers. Code builds everything mechanical: options, blanks, tiles, answers, near misses and image refs.
  - **Skill quotas (planner targets, not runtime checks):** the planner is plain code and always produces them. Unit tests check the planner; a generated lesson is never failed for quotas.

    | Skill | Count | Types |
    |---|---|---|
    | Listening | 3–4 | `listen_meaning` (audio → Arabic meaning), `listen_pick_tl` (audio → which TL line), `listen_pick_image` (audio → one of 3–4 pictures), `dictation` (type what you hear) |
    | Writing | 3–4 | `translate_write` (Egyptian situation → type the TL line), `fill_blank_write` (type the missing word), `describe_image_write` (one sentence about a picture), `reply_write` (reply to a short message) |
    | Speaking | 3–4 | `say_it` (Egyptian situation → speak), `reply_speak` (hear a line → answer aloud), `describe_image_speak` (say one sentence about a picture), `read_aloud` (pronunciation) |
    | Grammar | 2–3 | `fill_blank_choice` (sentence with a gap + 3–4 chips), `build_sentence` (put tiles in order; code adds 1–2 distractor tiles, e.g. a wrongly placed `me`) |
    | Reading | 0–2 | `read_meaning` (only if the skills above leave room) |

    Grammar questions use only today's patterns and grammar focus. Every pattern gets at least 2 questions, and they are the pool for the grammar page's `check` (2–3).
  - **Real-world phrases (2026-11-03, changed 2026-11-26):** 2–3 slots **on top of** the core slots, as in §4 "بيقولوها كده". They never take a core seat. They point at the page that shows them (the `vocab_flow` in new lessons), never at a page id the lesson doesn't have. If the `real_world` job failed or the page is hidden, these slots are simply not added.
  - **Size and coverage (changed 2026-11-26): today's lesson first, for every lesson.**
    - **Every core item of today is tested at least once as the answer**: phrases, patterns **and words** (o sumo, o copo…). Being a distractor doesn't count. An untested core item is a **fatal** coverage issue.
    - **Recycle items never get a question of their own** on a lesson day. They appear only inside today's questions (a pattern frame such as "Queria um ___", or the situation line). Only days with no core items (weekly story / test days) test the recycle bank.
    - **Seats:** core seats = clamp(core items, 8, 16), raised to fit today's pattern pairs. Real-world extras (2–3) come on top. Hard cap 18. **(changed 2026-12-09: the count is core items + real-world phrases, kept between 8 and 15; see §4 "Lesson consistency".)**
    - **Order of filling:** (1) grammar pairs for today's patterns, (2) one question per core item, the type chosen to keep listening / writing / speaking balanced (reading ≤ 2), (3) only if seats are left: a second question for today's items, essential items first, then the least-tested. No item gets a second question before every item has its first.
    - **Distractors** come from today's items first (same type), and only then from earlier days.
    - `reply_*` is planned only when the item has a real line to answer (`replies_to` as an id or the TL of a bank item). The stimulus is never the answer itself; without one, the item gets `say_it` / `translate_write` instead.
    - A question on an item outside today's lesson is a **fatal** (`off_lesson`) coverage issue on days that have core items.
    - A pattern's word hole never takes an adverb or filler (então, pronto…).
    - Grammar slots (`fill_blank_choice`, `build_sentence`) always test the **pattern**, using its examples, never a plain phrase.
    - Open types fit the item: `reply_*` and `say_it` test phrases; `read_aloud`, `dictation` and `listen_pick_*` can test words.
    - No two questions share the same (type, tests).
    - No more than 2 questions test the same item.
    - The questions follow the order of the day: story, then the detail pages.
  - **Images:**
    - Picture questions use the lesson's generated images: word images, example images and the story scene.
    - A picture question is created only when its image exists (status ready). Otherwise code swaps it for a non-image type of the same skill, so the quotas still hold.
    - Distractor pictures are other items' images from today or recycle.
  - **Options:**
    - Options are deduped by meaning.
    - Items from the same `variant_group` (bom dia / boa tarde / boa noite) can be distractors only if the prompt gives the context that decides between them, for example "الساعة ٩ بالليل".
    - Never show two options whose Arabic is identical or a substring of each other.
    - **What the prompt may show depends on the type:**
      - Meaning types (`listen_meaning`, `read_meaning`, `listen_pick_*`): never the Arabic answer.
      - Production types (`translate_write`, `say_it`, `fill_blank_*`, `build_sentence`): the meaning or situation is the cue, so it may show the Arabic, but never the Portuguese answer.
      - `dictation` and `read_aloud`: no rule.
  - **(new 2026-11-01) The questions job never fails on content.**
    - Every slot has a code template prompt, for example translate_write: «اكتب بالبرتغالي: {eg}». The model only rewrites it as a short situation.
    - If the model's fill for a slot is missing or breaks a rule, code silently uses the template for that slot, and it's listed as a warning.
    - The job is fatal only when the model output doesn't parse at all. Even then, after one retry, the day ships with all-template prompts.
    - Nothing downstream waits on the model fills.
  - **Grading:**
    - Exact types (choice, tiles, blank) are graded by code.
    - `dictation`, `translate_write` and `fill_blank_write` are graded by code against accepted forms and near misses (accents and normalization included). The LLM grader runs only when code can't decide.
    - Open types (`describe_image_*`, `reply_*`, `say_it`) are graded by the Phase 6 grader against the rubric: the item ids that must appear, the accepted answers and the near misses.
    - Speaking uses STT, then the same grader. **(replaced by `22`)** Every mic answer goes through STT and the shared scorer (≥ 80 pass; score from error weights, not the model). The old "سجّل واسمع نفسك" self-rating path is retired; spoken answers now count for speaking SRS. Detail: `22-speech-answers.md`.

## 8. Progress and errors

- **(changed)** Progress lives in new v2 collections in `ai-agent-talk`, not in Langify's `UserProgress`. State per item is one document per user × item (`v2_item_state`): `introducedDay`, `usedCorrectlyIn`, the 4 levels, and SRS state per skill (plus the card SRS). This replaces the old embedded `flashcardProgress` array. Errors are a separate append-only collection (`v2_errors`). The error taxonomy below keeps the same top-level names as Langify's `errorTypes`.
- Error taxonomy, two levels. The **top level** stays the existing `errorTypes` enum:
  - grammar | vocabulary | spelling | pronunciation
- **(changed 2026-11-12)** The **second level is a closed problem list** (`content/v2/problems.<lang>.json`), not the old free scopes (verb_form, agreement, …). Full rules: §8b and `11-profile-progress.md`.
- Code classifies first (accents, known common-mistake pairs, Brazilian forms), then a Qwen background job labels the rest. Special non-problems: `slip`, `unsure`. The answer route never waits on the classifier.
- **(changed 2026-11-12)** Weak spots are **per problem**, not per tool scope. Open / improving / resolved rules live in §8b.

## 8b. Learner progress (new, 2026-11-12)

Full detail: `11-profile-progress.md`. Where that doc and this section disagree with older progress notes, **that doc and this section win**.

- **Two writers only.**
  - `POST /api/v2/answers` writes `v2_item_state`, `v2_errors`, and the answer log `v2_answers` (stages + linked question ids). The classifier job (after answers) only adds a problem label on the error and updates `v2_weak_spots` / `v2_problem_requests`.
  - `POST /api/v2/progress/events` is the only writer of lesson progress, card-deck progress, review sessions, coverage plans and activity days (idempotent `event_id`). Conversation routes keep their own session docs and report results through these two routes.
- **User id from the session only.** No progress route reads a user id from body, query or headers.
- **One local date:** `v2_users.timezone` (browser at sign-in, default Europe/Lisbon) decides "today" for unlocks, the daily deck, activity and the streak.
- **Lesson progress** (`v2_lesson_progress`, one doc per user × language × day): status `locked | scheduled | available | in_progress | completed`; `opens_on` for scheduled; steps, resume, scores, practice fields, minutes.
  - **Completed** = every day question answered once (right or wrong). Earlier steps do not block. No minimum score. Weekly story days: completed when the reading's questions are answered.
  - **(changed 2026-12-18) All content days are open:** sequential unlock is off. Any day with a generated lesson is `available` on the path and accepts progress writes; completing day N opens N+1 as `available` immediately (no `scheduled` / بكرة gate). Days without content stay non-clickable. Replays, cards, نواقصك, conversations on completed lessons and free chat are never limited.
  - Content regeneration never breaks progress: completed stays completed; new items appear as new.
  - **Step ticks, next-step resume, and the home stations hero:** `13-step-progress.md` (where it disagrees with `11` on those points, **13 wins**).
- **Problems and weak spots.** Words are reviewed on cards (item SRS). Problems (rules/patterns) are reviewed in "نواقصك". One mistake can feed both. Weak slots in the daily card deck come from item misses, not problems.
- **Daily cards + review** (`16` / §5c): `v2_card_decks` (time-budgeted window mix) and `v2_review_sessions` (coverage-sized review); `v2_coverage_plans` per lesson; answer log `v2_answers`; shared `v2_practice_questions`; per-user `v2_user_level`. Ratings/answers go to answers (SRS + stages + log) and to progress events (sessions / coverage). No backlog.
- **Activity** (`v2_activity_days`) and **streak** on `v2_users`: a day counts for the streak after a real learning action (lesson step, **finished daily cards or review round 1**, نواقصك session, conversation with ≥5 learner turns, **or** a finished custom / official themed deck session with ≥10 cards rated — `12` / `11` §7.2 / `16`). **Two grace days** in any rolling 7-day window; the shown count is active days only. Calm Kit, no flame. No Langify progress import — every learner starts at day 1.
- **Summary:** `GET /api/v2/me/summary` for home, path and settings (indexed reads only; optional 60s cache). No percentages, no backlog counts.
- New user-keyed collections join the account-deletion list (A5): `v2_lesson_progress`, `v2_weak_spots`, `v2_card_decks`, `v2_activity_days`, `v2_problem_requests`, `v2_review_sessions`, `v2_coverage_plans`, `v2_answers`, `v2_user_level`. (`v2_practice_questions` is shared content and is not deleted with an account.)

## 9. Practice agent

- **(new 2026-11-07) Conversations v3 — two modes only.** Free talk («اتكلّم») is goal-directed live dialogue: code owns goals and steering; the model writes every character line. Role-play («رول بلاي») is the Module A pack engine (task days only; day 33 is the reference). This replaces the «اتكلّم / اتعلّم» split and the free-chat threads / open-mode distinction from batches 9–10. Full rules: `09-batches/batch-v3-two-modes.md` — where it disagrees with `09-conversations.md` or earlier batches on mode shape, **that file wins**.
- **(changed 2026-11-30) Free chat v6.** Free talk is no longer a teaching engine: one natural streamed chat with Nour (`lib/v2/chat`, `/api/v2/chat`). Default model for chat / correct / hint / translate is **`Qwen/Qwen3-235B-A22B-Instruct-2507`** on DeepInfra (`V2_CHAT_MODEL`, `V2_CHAT_CORRECT_MODEL`, `V2_CHAT_HINT_MODEL`, `V2_CHAT_TRANSLATE_MODEL`). **(changed 2026-12-01, §0)** Two separate entries: **كلام حر** (free talk) and **دروس مخصصة** (custom lessons). Free talk has no planner, tasks, judge, chips, or task cards — a teach request never starts a lesson; Nour just answers. Explanation questions (meaning, rule, why, «إزاي أقول…») use **`V2_CHAT_TEACH_MODEL`** = **`Qwen/Qwen3.8-Max`** with no chat filter; plain chat uses `V2_CHAT_MODEL` with the filter (Egyptian lines that contain Portuguese are dropped). Correction card, hint, and translate-on-tap stay. The **code-owned continuous lesson** (§3.2c in `09-batches/batch-v6-free-chat.md`) runs **only** in **دروس مخصصة**: bank topic cards or «علّمني…» → live planner; 3-task blocks, judge, repeat card, chips, «خلّصنا الدرس». Role-play is unchanged. Where free-talk rules in batch-v3 / batch-v4 / batch-v5 disagree, **`09-batches/batch-v6-free-chat.md` wins** (§0 overrides anything below it in that file). **(added 2026-12-03, §0.1)** Free talk: per-line bubbles; «how do I say» = Build → Sentence → Follow-up; no Arabic under PT (tap for meaning); code drops garbage lines; tests `09-batches/test-v6-free-talk-2.md` (F4–F8) with `V2_CHAT_REVIEW_MODEL`. **(changed 2026-12-04)** Opening كلام حر always starts a new empty session (no resume); دروس مخصصة still resumes.
- **(changed)** One answer route (`/api/v2/answers`) owns validation and progress writes. The grader and the reactor are pure modules (`lib/v2/grader`, `lib/v2/reactor`) that never write state.
- **(new)** The grader uses Claude Haiku, non-streamed, with an 8s timeout. On a timeout, an error or invalid JSON, the verdict is `unclear` and it is never counted as a learner error. `arabic_only` is detected in code before any model call.
- **(new)** Max 2 attempts per speaking or writing beat. After the second miss, the coach gives the correct sentence, the character continues, and the beat is recorded as wrong. The reactor returns non-streamed JSON: `character_tl`, `coach_eg`, `advance`.
- **(new)** Beat fields follow the `tl` rule:
  - `prompt_tl`.
  - Reading: `question_eg`.
  - Listening: `audio_tl` (hidden line), `question_eg`, and options `{id, label, lang: tl|ar|num, correct}`.
- Grader: one non-streamed JSON call. Output:
  - `verdict`: correct, near_miss, wrong, off_topic, arabic_only or unclear
  - `items_used_correctly`
  - `errors` (max 3)
  - `main_error`
  - `corrected_tl`
  - `feedback_ar`
  - **(new)** `skill`, echoed back
- Reactor: Prompt 4 with SOURCE always `code`, so there's no hidden VERDICT line. Inputs: MAIN_ERROR, CORRECTED_PT, WEAK_SPOT. It corrects **one** error only.
- Modes: practice, daily (with Inês), open_question, assessment.
- **(new) Four skills inside one conversation.** Each beat has exactly one skill, and the screen changes with it. Listening and reading are graded by code (closed answers) and never go to the LLM. Speaking (STT) and writing go code first, then the grader.

  | Skill | In the story | The learner | Feeds |
  |---|---|---|---|
  | listening | The character speaks with text hidden until answered | Picks or types what they understood | بتفهم |
  | reading | A written thing: receipt, sign, label, menu | Answers about it | بتفهم |
  | speaking | The character asks | Answers by voice | بتقول |
  | writing | A friend's message, a note, a form | Types the answer (accent key row) | بتقول |

- **(new)** "مش قادر أتكلم دلوقتي" switches a speaking beat to writing, and it counts for writing only.
- **(new 2026-11-19) Practice leans on essential items.**
  - Every practice pack and free conversation gets `ESSENTIAL_TARGETS`: up to 6 essential items the learner has met but not graduated, weak ones and due ones first.
  - The pack generator must build at least 40% of the speaking and writing beats so that answering naturally needs one of them. The character also uses them in its own lines.
  - The reactor nudges the learner toward an essential item when it would fit and they didn't use it ("ممكن تقولها بـ precisar").
  - Correct use of an essential item in practice counts as a situation for graduation.
  - The end screen lists the essential items used correctly.
- **(new)** Packs have 8–14 beats, so the mix is a proportion: by default 30% speaking, 30% listening, 20% reading, 20% writing, rounded, with at least one beat of each skill. The mix is passed into generation (`skill_mix`), which shifts weight toward the learner's weak skill.
- **(new)** Two visible voices:
  - The character speaks in white bubbles, target language only. The meaning is behind "معناها؟"; the pronunciation in Arabic letters is shown.
  - The coach appears only in a yellow sticky note above the input, in Egyptian, with a skill chip.
  - Corrections show one error, in amber, never red. The character waits until the learner says it right.
- **(new)** Lesson end: a 2×2 grid of skill results, "بتفهم +N · بتقول +M", a "استخدمت صح" chip list, one focus note (it becomes tomorrow's card), and a button to keep chatting.

## 10. Images and media

- One style for everything: Warm Storybook plus an adult line, with no childish cues. Exact style block in `03`.
- **(new 2026-11-26) Image kinds and colour themes:** see `19-image-kinds-themes.md`, which wins over this section where they differ. Word images are now `object` (the thing alone on white paper, no people, no setting); people images (`scene`, `action`) rotate between the colour themes in `content/v2/image-themes.json` (fourteen), never the same theme twice in a lesson. The one-palette-per-lesson rule below no longer applies to images.
- **(new 2026-11-13) Custom-deck images** follow `12` §2.10 / §5b: cheap model and **low** quality from env, 1:1, style-anchor only, **no cast sheets**, nouns/verbs/adjectives only, `word.<concept_en>` reuse, auto at popularity threshold, admin any time, own daily image cap. They do **not** use this section's lesson pipeline model, medium quality, cast rotation, lesson visual brief, or per-lesson admin tab. On promotion, an admin may regenerate those keys with the lesson pipeline.
- **(changed 2026-11-02)** Recurring cast of nine, of mixed ages and backgrounds, in `content/v2/characters.json`: yassin (learner, late 20s), ines (28), tiago (24), nour (Egyptian friend, early 30s), sofia (35), rita (45), carlos (50), manuel (60), graca (Dona Graça, 72). Each has a reference sheet, a gender, a fixed voice and home places.
  - **Rotation:** a lesson uses 2–4 cast members chosen by place (office: ines, tiago, carlos, rita; home building: graca, carlos; café: manuel, nour, tiago; and so on).
  - **Image pairs rotate:** the same pair at most twice in a row. The learner (yassin) appears in at most about two thirds of a lesson's images; some images show two other cast members talking.
  - Over a week, every cast member appears at least once, and no one is in more than 40% of the images.
  - Background extras vary in age and look.
- `image_spec` fields: type, subject, characters, pose, expression, setting, framing, light, must_show, must_avoid.
- Type templates: object, action, emotion, place, scene, story_panel. Images with characters get the reference sheets; images without characters get a style-anchor image.
- Model: `gpt-image-2.5-flare-2026-09-08` through the edits endpoint (with references). **Quality tiers (2026-11-28):** word kinds (`object` / `action` / `emotion`) → **low**; phrases / `place` / `scene` / `story_panel` → **medium**; character sheets and style anchors → **high**. Override via `IMAGE_QUALITY_TIERS` JSON. Custom decks stay on `CUSTOM_DECK_IMAGE_MODEL` + `CUSTOM_DECK_IMAGE_QUALITY` (low). Every image gets a vision QA pass with Haiku; word kinds retry only on text/person-count fails, else flag. Cost is logged from API token usage (+ Haiku). Lesson pipeline daily cap: `LESSON_IMAGE_DAILY_LIMIT` (default 80). **Batch (2026-11-28):** OpenAI Batch supports `/v1/images/edits` for 2.5-flare at ~½ token rates (`lib/v2/images/batchClient.ts`, `IMAGE_USE_BATCH=1`); 2.6 models do not. Budget: about $30–45 for 90 days.
- No text inside generated images.
- **(new 2026-11-02) Image pipeline: each lesson owns its images.**
  - **Separate from text generation.** Lesson text never waits for images, and a lesson can be published without them: picture questions show their fallback type, and image slots show a calm placeholder. Images run from an admin button per lesson.
  - **The image list is built by code** from the lesson (the lesson's *image manifest*):
    1. every `word` and every `phrase` with a card → one image. Phrases are 4:3 (a conversation needs width), words are 1:1;
    2. the story scene → one 16:9 `scene` (weekly stories: one per scene);
    3. the scene page image, if the lesson has one;
    4. any extra `image_ref` a question slot uses (4:3 examples, at most 3 per lesson).

    (Changed 2026-11-02: phrases do get images. They're the ItemViewer hero.)
  - **Keys are global and reused:** `word.coffee`, `story.pt-PT.day-01.scene`. If a key is already ready, the lesson reuses it and pays nothing. Word images have no language in them, so English and German reuse them later.
  - **Specs come from the whole lesson, not the single word (changed 2026-11-02).**
    - **Step 1, the lesson visual brief** (part of the same `image_specs` call): from the situation, the story setting, the cast and the time of day of each story line, the model writes one brief for the lesson:
      - the place;
      - the cast with their outfits (from the sheets);
      - the light for each time of day;
      - one line on what the lesson is about, for example "greetings and introductions at the office on the first day".
    - **Step 2, one spec per image, written against that brief** and using the item's own context (`context_eg`, `replies_to`, and the story line where it's said and by whom):
      - **phrase:** a conversation between two people from the lesson's cast, in the lesson's place, at the right time of day for the phrase. The speaker is mid-gesture (waving, shaking hands, handing something over), and the listener is reacting. Bom dia = morning light at the office entrance. Boa tarde = afternoon. Boa noite = evening, leaving work, both waving, never someone sleeping.
      - **verb:** a person doing the action, mid-movement, in the lesson's place.
      - **emotion or adjective:** a person in the lesson's place clearly showing the state, with the cause visible when there is one.
      - **noun:** the object in use in the lesson's situation, for example a coffee being put on the café counter. The object is the clear centre of the frame, with a person's hand or a person when that helps.
      - **story scene:** the whole scene as a conversation, as before.
    - **Never:**
      - literal or symbolic shortcuts (a smiling sun for Bom dia, a sleeping woman for Boa noite);
      - mascots or faces on objects;
      - icons or symbols inside speech bubbles;
      - sticker-style isolated characters with no place;
      - a person who isn't in the lesson's cast, unless they're a background extra.
    - **Same world, different moments (changed 2026-11-02).** The cast, the outfits and the style stay the same across a lesson, but **no two images may look alike.** The visual brief includes a **shot plan**: one row per image, each a distinct moment of the lesson's day. Every row picks:
      - **moment:** a different beat, for example arriving with a coffee in the morning, back from lunch by the lift, leaving at night with coats on under the street lights;
      - **spot:** a different place within the setting (entrance, desk, coffee machine, lift, the street outside);
      - **shot:** close two-shot (waist-up, faces large), over-the-shoulder, medium, or wide. At most one wide shot per lesson, and close or medium is the default;
      - **interaction:** a different gesture (handshake, wave from a distance, a hand on the shoulder, offering a coffee, holding the door);
      - **emotion:** a different feeling (a warm smile, laughing, a shy first meeting, tired but friendly at night);
      - **detail:** one small story prop (a visitor badge, a coffee cup, an umbrella, a laptop bag).
      - **The two people always interact:** eye contact, bodies turned toward each other, faces readable. Never two people standing side by side looking at the viewer, and never one person just walking past.
    - **(new 2026-11-03) What stays fixed, and what changes.** The prompt is built from three parts:
      1. **STYLE_CORE (fixed forever):** the ink linework, the watercolour wash, the paper grain, the proportions and faces, the character sheets, and "no text".
      2. **Lesson palette (one per lesson, rotated):** one of 8 named palettes, chosen by place and time, and never the same palette on two lessons in a row:
         - morning ochre & sky blue;
         - café terracotta & cream;
         - market green & tomato red;
         - rainy slate blue & yellow raincoat;
         - sunset coral & lilac;
         - night indigo & lamp gold;
         - seaside teal & sand;
         - winter grey-green & wool red.
         The palette is also stored on the lesson and used for its cover and its dictionary card tint.
      3. **Per-image variation line:** the light and time of day, the weather (sun, overcast, light rain, wind), the season detail (scarf, short sleeves, Christmas lights) and one accent colour taken from the lesson palette for a key object or piece of clothing.
    - **(changed 2026-11-03) Generic places, no landmarks.** Images must be reusable for every target language (pt-PT now; English and German later). So:
      - no recognisable landmarks, monuments or city views;
      - no country-specific details: no trams, no azulejo, no flags, no national foods as decoration, no readable or national signage;
      - places are described generically: an office lobby, a café counter, a supermarket aisle, a pharmacy, a bus stop, a park, a building staircase, a kitchen.
      - **Cast descriptions** in `characters.json` describe appearance only, with no nationality, except where the story needs it.
      - **Items that are culture-specific by meaning** (pastel de nata, galão, bica) are the only exception: the object itself may be shown, in a neutral setting.
      - **Variety comes from** the palette, the light, the weather, the spot, the shot and the interaction, never from landmarks.
      - Code always appends to `must_avoid`: recognisable landmarks, city skylines, trams, decorative tiles, flags, national symbols, readable signage.
    - **Variety check (code):** no two images in a lesson share the same spot + shot + interaction. If they do, the spec is rewritten once with the conflict named. Light must match each phrase's time of day, and an image of Olá isn't allowed to borrow the night light from Boa noite.
    - Code turns each spec into the final prompt with the `03` templates and the style block. Character images always attach the cast's reference sheets.
    - The story scene spec comes from the story builder (learner on the left, the character on the right, mid-conversation, a recognizable place).
    - Code turns each spec into the final prompt with the `03` templates and the style block.
  - **Characters:**
    - Every image with a person uses the reference sheets.
    - The learner in images is yassin for now.
    - **Character sheets come first.** An image whose character has no sheet is blocked with the reason "no sheet", and never generated without it.
  - **Generation:** the image model from env through the edits endpoint, medium quality, then Haiku vision QA (no text, right person count, clear subject, style), **plus a meaning check (new 2026-11-02):** given the item's meaning and the spec, "does this image clearly show <spec one-liner> (for example: two colleagues greeting each other in the evening as they leave work)?" A "no" counts as a QA failure. QA failure gets one automatic retry, and then the image is flagged for the admin. Concurrency is 2, and cost is logged per image.
  - **Storage (changed 2026-11-02): Cloudinary.**
    - Upload is server-side and signed (env `CLOUDINARY_URL`), into folder `az-talkie/v2/images`, with `public_id` = the image key and overwrite + invalidate on regenerate. Character sheets go in `az-talkie/v2/characters`. (Legacy assets may still use `langify/v2/…`.)
    - The DB keeps `public_id`, `version` and `secure_url`. The version in the URL busts caches after a regenerate.
    - **Each item stores its link:** `items[].image = { key, url }`. It's written when the image becomes ready, and refreshed on the lesson and story documents that use the key (`used_by`). The player reads `url` directly, and a missing `url` means the placeholder.
    - Sizes come from Cloudinary transformations, never from re-generating: `c_fill,ar_1:1` for words, `ar_4:3` for examples, `ar_16:9` for scenes, plus `f_auto,q_auto` and a width per screen (for example 600 for cards, 1200 for scenes).
    - Reference images for the edits call are downloaded from their Cloudinary URLs (cached in memory per job).
    - A `v2_images` collection holds key, type, spec, prompt, status (missing / queued / generating / ready / flagged / failed / blocked), url, qa, cost, version, and the lessons that use the image.
    - `content/v2/assets/index.json` is no longer written at runtime.
  - **Admin, per lesson → "الصور" tab:**
    - The manifest as cards: preview, status and the reason.
    - "ولّد الصور الناقصة", which shows the count and estimated cost first.
    - Per image: regenerate, edit spec, approve a flagged image, or upload a replacement.
    - A global "الشخصيات" page generates or uploads the reference sheets at high quality.
- **(new 2026-10-30) Story scene image.** Code builds it from the story's setting and cast. It uses the agreed cartoon style at 16:9, through the `scene` template, with the reference sheets of both people.
  - The image shows the whole scene, not one object: a conversation between the two people, mid-conversation and facing each other.
  - The learner is on the left and the character on the right, matching the bubble sides.
  - The place must be clearly recognizable.
  - There is no text in the image.
  - Weekly story days get one image like this per scene.
- Audio: Azure TTS pt-PT, cached. Whether Azure pronunciation assessment supports pt-PT is still unknown; check before building scoring on it.
- **(new 2026-11-14) Library audio exception:** the library module (`14` §2.7, §1c) uses **ElevenLabs** for pre-generated episode audio only. Everything else (lessons, cards, in-lesson stories, talk) keeps Azure TTS above.

## 11. Open items

- Approve the pronunciation letter table (section 2) with a native speaker.
- Character sheets for rita, manuel, sofia and carlos.
- Native review of weeks 1–2 before release.
- Pilot: generate days 1–3 end to end before the rest.
- Test Google sign-in in an installed iPhone PWA and Android before the pilot (`10-auth.md`).
- ~~Apple sign-in: decide after pilot~~ — **closed 2026-12-18 for iOS native:** Sign in with Apple is required next to Google (`20-mobile-rn-plan.md` §2.3). Still configure Apple/Facebook OAuth consoles + env before those buttons ship in production; email magic link: decide after the pilot.
- Native mobile: follow `20-mobile-rn-plan.md` (MB0–MB13). Open product inputs before Track C: `arz-en` brief (A1 vs A2 start, US vs UK accent); Google Play personal vs organization account.
- Guest mode (try day 1 before signing in): decide after the pilot.
- Langify users who signed up with an email that isn't a Google account: how they reach their old progress, if at all.
