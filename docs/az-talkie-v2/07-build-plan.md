# 07 · Build plan (repo: ai-agent-talk)

Nine phases, all in the `ai-agent-talk` repo (folder `ai-pt-agent`). Run each phase in its own Cursor Agent chat. Each phase lists the docs to read, the tasks, a "done when" checklist and a prompt to paste. Phases 0 → 1 → 2 come first; they're the backbone. After that, 3, 4 and 6 can run in parallel.

Every chat starts with: "Read `AGENTS.md`, then `docs/az-talkie-v2/00-decisions.md` (the tie-breaker) and `01-architecture.md`. Build v2 under `app/(v2)`, `app/api/v2`, `lib/v2`, `components/v2`. Don't change the old `/lessons` and `/chat` pages unless the task says so."

> **Status (2026-10-27):** Phases 0–3 are done and pushed. Phase 3 shipped as a job DAG (brief → items → outline → pages/questions/micro/daily_use → critic → continuity → lang_check → assemble) on Kimi K3, about $0.28 per day. It uses the core items file `content/v2/plan/pt-PT.core-items.json`, pattern examples derived by code (`derived: true`), heard/said roles on phrases, question direction set by code (read_meaning · recall_tl · listen · writing), block-level critic reruns, lang_check patches (never regenerate) and a publish gate. Pipeline changes are frozen: change it only when the same issue shows up in 3+ days. Phase 4 is done (tests green after two stale Phase 3 tests were updated).
>
> **Design change (2026-10-27):** the look moved to **Warm Editorial** (Stitch export v5). Before Phase 5, run the "Migration from v4" steps at the end of `05-design-system.md` (a token, font and component swap), then build Phase 5 on the new references.
>
> **Status (2026-10-23):** Phases 0 and 1 are done. The conjugation seed is reviewed for ser, estar, ir, ter, dormir, falar, querer, poder, fazer, dizer, ver, sair, ficar and chegar (`verified: true`). The rule engine handles spelling changes (cheguei, fiquei, conheço, protejo) and computes `irregular` per form. Phases 2, 3 and 4 run in parallel, each on its own branch or worktree (`v2-phase2`, `v2-phase3`, `v2-phase4`), merged one at a time.

> If Cursor already made a plan for "stateless grade/react endpoints with a shared secret", drop it. In the single-repo setup, the grader and the reactor are internal modules (Phase 6).

---

## Phase 0 · Foundations

**Read:** 00 (§0), 01, 05.

**Tasks**
- A route group `app/(v2)` with its own layout:
  - `dir="rtl"`, `lang="ar"`, a paper background and a centered app column (max 480px);
  - fonts through `next/font` (Barlow Condensed, Lalezar, Newsreader, IBM Plex Sans Arabic, Work Sans);
  - the tab bar المسار · الكروت · المكتبة · أنا.
  - Pages: `/path`, `/cards`, `/library`, `/me`.
- Design tokens as CSS variables plus Tailwind 4 `@theme`, exactly as in `05`.
- Core components in `components/v2`:
  - RichText (per-segment `dir` and isolate, group colors);
  - AudioButton (normal and slow, using the existing `/api/tts`);
  - Chip, SkillChip, TitleBadge, Panel, RuleRow, ExampleRow, StickyNote, CaptionBar, ProgressDots, buttons.
- `/v2-dev`: one page showing every component and state.
- A PWA manifest and icons (installable).
- A `V2_ENABLED` flag.

**Done when**
- `/v2-dev` matches the look of `design/reference/01-content-page-possessives.png` for the shared parts (originally built against the v4 SER-ESTAR screen; see the migration in 05).
- The mixed line «الجبنة = o queijo» renders in the right order.
- No hex values appear outside the tokens file.
- No horizontal scroll at 360px.

**Prompt**
> Read AGENTS.md, docs/az-talkie-v2/00-decisions.md (§0), 01-architecture.md and 05-design-system.md. Create the v2 route group app/(v2) with an RTL layout, fonts via next/font, the design tokens as CSS variables exposed through Tailwind 4 @theme, and the tab bar (المسار · الكروت · المكتبة · أنا) with empty pages. Build the core components listed in 05 under components/v2, starting with RichText (array of {text, lang: eg|ar|tl, bold?, group?}, each segment its own span with dir and unicode-bidi isolate). Add a /v2-dev page showing every component and state, and a PWA manifest. Match design/reference/01-grammar-page-guided-SER-ESTAR.png.

---

## Phase 1 · Content schema, conjugations, lessons API

**Read:** 00 (§2–3), 02, `examples/day06-example.json`.

**Tasks**
- Types and zod schemas in `lib/v2/content/`: lesson, page, the 14 blocks, the 5 item types, rt, steps and controls.
- A validator with every rule in the "التحقق" section of `02`:
  - every ref resolves;
  - every form id exists in `v2_conjugations`;
  - targets point to real blocks or parts;
  - guided pages have 12–20 steps, no ask in the first 3, an ask at least every 4;
  - table cell counts match the columns;
  - each ask has exactly one correct option;
  - group values come from the list;
  - mixed text uses rt;
  - mobile limits per block are respected.
- Models `v2_conjugations` and `v2_lessons`.
- A conjugation seed in `content/v2/conjugations/` for the day 1–30 verbs (ser, estar, ter, ir, querer, poder, fazer, falar, comer, abrir, morar, chegar, beber, viver, partir, decidir, dormir, gostar, ficar, dizer, ver, sair), tenses pres and pret, with the irregular flag. Note the source in the seed file.
- A script that loads `examples/day06-example.json` as a published Day 6.
- GET `/api/v2/lessons/[day]`, which resolves form ids to text.

**Done when**
- Day 6 passes.
- Five broken copies each fail with a clear message: a bad ref, a bad form id, an ask in step 2, a wrong cell count, a raw mixed string.
- The route returns Day 6 with forms resolved.
- Tests are in `tests/` and wired into `npm test`.

**Prompt**
> Read docs/az-talkie-v2/00-decisions.md (§2–3), 02-content-schema.md (Arabic text, English field names) and examples/day06-example.json. In lib/v2/content, write zod schemas and TypeScript types for the content model and a validator implementing every rule in the "التحقق" section. Add Mongoose models v2_conjugations and v2_lessons, a conjugation seed for the verbs listed in 07-build-plan Phase 1, a script to load Day 6, and GET /api/v2/lessons/[day] that resolves form ids. Add tests: Day 6 passes; five broken variants fail with clear messages.

---

## Phase 2 · Page player

**Read:** 02, 05, 06 (S3), `prototypes/ser-estar.html`, `prototypes/verb-endings.html`, reference images 01–05.

**Tasks**
- One React component per block type (14) in `components/v2/blocks/`.
- A Page player with three modes:
  - **guided:** autoplay steps; highlight the target; unrevealed parts at 20% opacity; the caption bar plays the tip through TTS; asks pause, post the answer and continue; chapters, pause, speed and "الصفحة كلها".
  - **explore:** `reveal_axis` (the person dial), `swap` (recompute forms from conjugations), `unlock` with `locked_until`.
  - **static.**
- Cover and Quiz.
- The routes `/day/[day]` (the day map, S2) and `/day/[day]/page/[pageId]` (the player).
- The prototypes are plain HTML and JS: port their behaviour and timing directly.

**Done when**
- Day 6 page 1 plays like `ser-estar.html`: autoplay, stops only at asks, and the caption bar never covers content.
- Page 2 behaves like `verb-endings.html`.
- Every block type has a fixture on `/v2-dev`.

**Prompt**
> Read docs/az-talkie-v2/02-content-schema.md, 05-design-system.md, 06-screens.md (S2, S3). Open prototypes/ser-estar.html and prototypes/verb-endings.html: port their behaviour and timing. Build the 14 block components in components/v2/blocks, a Page player with guided, explore and static modes, Cover and Quiz, and the routes /day/[day] and /day/[day]/page/[pageId] rendering Day 6 from /api/v2/lessons/6. Ask answers POST to /api/v2/answers (stub it if Phase 4 isn't done). Also apply the Phase 0 review decisions: compare panels side by side down to 360px, highlight only the active row, headers never dimmed, and the CaptionBar with labeled chapter segments. Resolved forms come with {stem, ending, irregular}: color endings by verb class and mark irregular forms purple with ⚡.

---

## Phase 3 · Lesson generation

**Read:** 03 (sections: برومبت Claude الثابت, رسالة الطلب لكل يوم, التحقق الآلي, نظام الصور, قوالب برومبت الصور, الإعدادات والتكلفة), the PAGES block at the end of 02, and 04.

**Tasks**
- `content/v2/plan/pt-PT.days.json` built from the days 1–30 table in `04` (grammar-first order; fields day, week, title_tl, title_ar, situation_eg, example_tl, rule_eg, extra_units_tl, early_chunks_tl, book_pages, is_story).
- `lib/v2/generation/lesson`:
  1. Build the request (plan + `VERB_TABLE` + `PAGE_PLAN`).
  2. Call Claude with the system prompt from `03`, with PAGE STEPS replaced by PAGES. Gold lessons in `examples/` go into the prompt as examples.
  3. Validate with the Phase 1 validator; retry once with the errors; then flag.
  4. Save as draft.
- Images:
  - Templates from `03`, with reference sheets or the style anchor.
  - The OpenAI image edits endpoint with the model from env.
  - Vision QA with Haiku: regenerate once on failure, then flag.
- Audio: warm through the existing TTS cache, as `warm:lesson-audio` does today.
- POST `/api/v2/admin/generate/lesson/[day]`, plus a simple `/v2-admin` page with the list, preview (in the Phase 2 player), and the draft → reviewed → published actions.
- Log tokens and cost per day.

**Done when**
- Days 1–3 generate, pass validation, have images and audio, render in the player and can be published.

**Prompt**
> Read the sections of docs/az-talkie-v2/03-generation-and-learning.md named in 07-build-plan Phase 3, the PAGES block at the end of 02-content-schema.md, and 04-curriculum.md. Create content/v2/plan/pt-PT.days.json from the days 1–30 table, and lib/v2/generation/lesson with the pipeline described in Phase 3 (system prompt text verbatim from 03, with PAGE STEPS replaced by PAGES; the model never writes conjugated forms). Add the admin route and a /v2-admin review page. Pilot days 1–3. VERB_TABLE in the request lists only verbs with verified: true. Run the validator in strict mode before saving. Use examples/day06-example.json (and gold days 1–3 when they exist) as the in-prompt examples.

### Phase 3 add-on · Story builder (2026-10-30)

**Read:** 00 §4 "Story first" and "Story builder", and 00 §10 "Story scene image".

**Tasks**
1. **Story document.**
   - A store of its own (file or collection), one document per day and language, with version, status, cast, setting, lines and image_spec.
   - Lessons point to it by `story_id`.
   - The admin preview shows it.
   - The publish gate checks it with the lesson.
2. **The `story` job** in the DAG, after items and before outline.
   - The model returns the cast, the setting and the lines. Every line has an explicit speaker, and may carry `ids` and `extra`.
   - Code adds the Arabic, the test-mode options, the bubble sides and the scene image prompt.
3. **Story checks.**
   - **Changed 2026-11-01:** see 00 §4 "The story never blocks the day".
     - Fatal is structure only: parse, at least 4 lines, an empty tl, an unknown speaker.
     - Content checks are warnings.
     - If the one retry fails, the day continues without a story.
4. **Outline from the story.**
   - Page 0 is the story in intro mode. After the detail pages comes a replay in test mode with the same `story_id`.
   - Detail pages follow the order in which items first appear in the story.
   - Tips and examples quote real line indexes.
   - Remove the "story_ending" append in runOutline.
5. **Lazy TTS cache.**
   - On first play, a server route generates the audio for one line with the speaker's voice and writes the key back to the story document, using a per-line lock.
   - Slow audio is generated on the first slow play.
   - A change to `tl` clears the line's audio.
6. **Weekly story days:** same job, with 12–20 lines in 2–3 scenes, recycle only, and one image_spec per scene.
7. **Tests:** a Day 3 fixture that passes, and one failing fixture per fatal rule.

**Done when**
- Day 3 regenerates with the story first, the story document passes every check, and the lesson's detail pages quote its lines.
- Playing a line for the first time saves its audio into the story document, and the second play makes no TTS call.

### Phase 3 add-on · No-interrupt story and sectioned grammar (2026-10-31)

**Read:** 00 §3 (page modes), 00 §4 ("Story again (test)" and "Grammar pages"), 05 (StoryPlayer interaction, SectionsPage), and 06 S3.

**Tasks**
1. **StoryPlayer.**
   - Remove learner turns and mid-story options in both modes. Every line plays through.
   - Test mode hides meanings and per-line reveal.
   - The end screen of test mode shows 3–4 after-story questions from the story document, then "فهمت n من N".
   - Answers are posted to `/api/v2/answers`, with scope story and the line index.
2. **Story builder.**
   - Replace the per-learner-line `options` with `after_questions` (3–4), built by code from the lines:
     - what the character asked;
     - what the learner replied to line i (right line plus 2 said distractors of the same role, today or recycle only);
     - one line meaning.
   - Fatal if there are fewer than 3.
3. **Mode `sections`** in the schema and validator, for compare, pattern and conjugation.
   - Page fields: the main block, `explain` (rt, 2–4 sentences), the examples block, and `check` (2–3 question ids with this page's `page_index`).
   - Remove steps, chapters, asks and every step check (count, ask spacing, reveal order) for these presets.
   - Old guided drafts convert on regeneration.
4. **Page job prompt for grammar presets:** write only the main block, `explain` and any examples that code can't fill.
   - patternFill gives pattern pages 3–5 examples.
   - The questions job must give each grammar page at least 3 rule questions. Code picks 2–3 for `check`.
5. **Player.** A SectionsPage component, as in 05:
   - TTS reads the explanation once on open, with a pause/replay chip;
   - the "الأمثلة" toggle shows all examples at once;
   - the check cards give inline feedback and never block "التالي".
6. **Critic and checks.** Drop the critic's step-order rules for grammar pages. New fatal rules:
   - `explain` missing, or longer than 4 sentences;
   - fewer than 3 examples on a pattern page;
   - fewer than 2 check questions.
7. **Tests:** Day 1's pattern page and Day 3's compare page as `sections` fixtures, plus the StoryPlayer test mode with after-story questions.

**Done when**
- Day 1 and Day 3 regenerate with no guided pages.
- The story plays start to end in both modes without a single stop.
- Grammar pages show explain → examples → check, and the only autoplay is the one-time explanation TTS.

### Phase 3 add-on · Day question set (2026-11-01)

**Read:** 00 §7 "The day's question set".

**Tasks**
1. Replace the per-page questions jobs with one day-level `questions` job.
   - **Code plans the slots:** 10–15 questions, the skill quotas, coverage and order.
   - **The model fills only:** the Egyptian prompts, and the rubrics for open answers.
   - **Code builds:** options, blanks (from the item's `cloze`), tiles, accepted answers, near misses (from the grammar page's `common_mistakes`) and image refs.
2. **New types** in the schema and validator:
   - listen_pick_tl, listen_pick_image, dictation;
   - translate_write, fill_blank_write, describe_image_write, reply_write;
   - say_it, reply_speak, describe_image_speak, read_aloud;
   - fill_blank_choice, build_sentence.
   - Each question also gets `use: lesson | practice | both`.
3. **Images:** picture types only when the image is ready. Otherwise code swaps in a same-skill fallback.
4. **No content fatals** (changed 2026-11-01):
   - The planner owns the quotas and the coverage: 12 slots (14 on big days), every phrase and pattern, words only in the remaining slots, and grammar slots on the pattern. It is checked by unit tests.
   - Each slot has a code template prompt. An invalid or missing model fill falls back to the template, and a warning is logged.
   - The answer-in-prompt rule depends on the type (00 §7).
   - The job fails only on unparseable output. After one retry it ships with template prompts.
5. **Player:**
   - a QuestionSession screen for "أسئلة اليوم" after the story test, with all types;
   - the grammar page `check` reuses 2–3 grammar questions;
   - the speaking fallback ("سجّل واسمع نفسك") until STT is live **(replaced by `22`)**: STT → shared scorer; no self-rating.
6. **Answers:** answers go to `/api/v2/answers` with skill and type. SRS updates item × skill (speaking only when graded by STT).

**Done when**
- Day 1 has 12–15 questions with 3+ listening, 3+ writing, 3+ speaking and 2+ grammar (at least 1 build_sentence with Chamo-me), every core item tested, and no duplicate options.

### Phase 3 add-on · Image pipeline per lesson (2026-11-02)

**Read:** 00 §10 "Image pipeline", and 03 (the style block, the image templates and the vision QA). Reuse `lib/v2/generation/images/*` (templates, openaiEdit, visionQa). Replace the pack walker and the runtime writes to the assets index.

**Tasks**
1. **Storage and model:**
   - a Cloudinary storage adapter (signed server upload, `public_id` = key, overwrite + invalidate), with a local-disk adapter for dev;
   - the `v2_images` collection;
   - When an image is ready, write `{ key, url }` onto `items[].image` (and the story scene) in every lesson and story listed in `used_by`. The player uses that url with a ratio transformation. GET `/api/v2/images/[key]` stays only as a fallback lookup.
2. **Manifest builder** (code) from a lesson and its story document: words with cards, the story scene(s), the scene page, and question image_refs (at most 3). Global keys; ready keys are reused.
3. **The `image_specs` job** (Kimi, one call per lesson), only for keys that have no spec. Its output is validated, and code fills defaults for missing fields. A failure leaves that key "missing spec", which is not fatal.
4. **Image jobs:**
   - one job per key, on the existing job queue with kind `image` and concurrency 2;
   - edits with reference sheets, or the style anchor when there are no people;
   - vision QA, one retry, then `flagged`;
   - "blocked" when a character has no sheet.
5. **Admin:**
   - the lesson "الصور" tab, as in 00;
   - the "الشخصيات" page for reference sheets at high quality, which unblocks the blocked images when a sheet is uploaded;
   - the cost estimate before a run, and the actual cost after.
6. **Player:**
   - ItemViewer, StoryPlayer, the scene page and picture questions read `/api/v2/images/[key]`;
   - when an image is missing, they show the fixed-ratio placeholder, and questions switch to their `fallback_type`.

**Done when**
- After uploading the yassin and ines sheets, Day 1's "ولّد الصور الناقصة" produces the story scene, passes QA, and the story player shows it.
- Day 3 (café) generates its word images, and Day 5 reuses any key it shares.
- Nothing in lesson text generation calls the image code.

### Phase 3 add-on · Real-world phrases page (2026-11-02)

**Read:** 00 §4 "بيقولوها كده", 06 S3, and the reference `17-real-world-phrases`.

**Tasks**
1. **`real_world` job:** one call per lesson, after items and in parallel with the pages. It is non-fatal, and a day with an authored `real_world` in core-items skips it. Code adds the audio keys and the categories (no `say`; retired in `00` §2).
2. **Checks as in 00:** a failing phrase is dropped, and the page is hidden when fewer than 3 phrases remain.
3. **Outline:** the page is inserted right after the dictionary page, or after the phrases page when there is no dictionary (preset `real_world`, mode static).
4. **Player:** the page as in 06, with the cover toggle, the chips and "+ للكروت" (it creates a card for that phrase for this user only).
5. **Questions (changed 2026-11-03):**
   - The questions job runs after `real_world`. The dependency is soft: if `real_world` failed, there are no extra slots.
   - The planner adds 2–3 real-world slots on top of the 12 core slots: `listen_meaning`, the new `situation_choice` type (an Egyptian situation plus 3 TL lines, with distractors from today's core and real-world phrases), and at most one `say_it`. Each phrase is tested at most once.
   - Answers update SRS for item × skill. A wrong answer shows "ضيفها للكروت".

**Done when**
- Day 3 (café) shows 4–5 natural phrases, with one tip and no slashes, and the day is unaffected if the job fails.
- Day 3's questions include 2–3 real-world slots, with at least one `situation_choice`.

### Phase 3 add-on · "لاقي الصورة" step (2026-11-03)

**Read:** 00 §4 "لاقي الصورة", 06 S3, and the reference `18-find-image-step`.

**Tasks**
1. **Builder (code only):**
   - up to 6 rounds from today's carded words or phrases (image-intended, same as the image manifest);
   - 3 distractors from today plus recycle;
   - shuffled positions, with no item used twice as the answer;
   - an optional note from item data (the article's gender for nouns);
   - cards may have a null `url` → ImageSlot placeholder until ready.

   It is built at request time from the lesson pack (rehydrated from ready `v2_images`). It never calls or queues image generation.
2. **Day map and outline:** the step comes after the grammar page and before the story replay. It is hidden only when fewer than 4 carded words/phrases exist — not when urls are still missing.
3. **Player:** a FindImageStep component as in 06, with autoplay once per round, retries allowed, and only the first try scored. Missing urls use ImageSlot placeholders.
4. **Answers:** POST `/api/v2/answers`, skill listening, type `find_image`.
5. **Question planner:** no `listen_pick_image` slot for items already played in this step.

**Done when**
- Day 1, with its greeting images ready, plays 6 rounds (Olá, Bom dia, Boa tarde, Boa noite…).
- Day 3 plays its food words with the article notes.
- A day with carded items but no ready urls still shows the step with placeholders.
- A day with fewer than 4 carded words/phrases hides the step.

### Phase 3 add-on · Vocabulary flow with micro checks (2026-11-09)

**Read:** 00 §4 "One vocabulary flow, with micro checks".

**Tasks**
1. **Outline:** replace the dictionary and phrases pages with one `vocab_flow` page. Items are ordered by their first appearance in the story, and each phrase comes after the words it uses. "بيقولوها كده" follows the flow, then grammar, then "لاقي الصورة".
2. **Flow builder (code only):**
   - after every 3 items, insert a micro check;
   - rotate the check types (pick_image only when images are ready; choose_article only for nouns; complete_phrase only right after a phrase);
   - never put two checks in a row, and always end with a check;
   - add a "phrase in use" card (the story line + speaker) after each phrase card;
   - add a halfway breather card when there are more than 9 items.
3. **Player:** ItemViewer cards, PhraseInUse card, MicroCheck card (instant feedback with a why line; a wrong answer briefly shows the item card again) and the breather card. The flow never blocks. Legacy packs without `vocab_flow` keep the separate dictionary + phrases ItemViewer pages.
4. **Answers:** the first try goes to POST `/api/v2/answers` with type `micro_check`, as an implicit review. It isn't counted in the day question set.

**Done when**
- Day 3 shows: 3 items → check → 3 items → phrase in use → check …, with no two checks or two identical check types in a row, and it ends with a check.

---

## Phase 4 · Progress, SRS, answers, cards engine

**Read:** 00 (§5–8), 03 (sections: الفلاش كاردز, الاستخدام اليومي, بنك الأسئلة, التقدم والأخطاء).

**Tasks**
- Models `v2_item_state`, `v2_errors`, `v2_sessions` and `v2_questions`.
- `lib/v2/answers`:
  1. Normalise the answer. Accent-only differences become spelling → accent.
  2. Exact match and known alternatives.
  3. Detect Arabic-only answers.
  4. Closed answers (choices, listening, reading) are decided here.
  5. Otherwise call the grader (Phase 6; stub until then).
  6. Classify the error, update the 4 levels and SRS, and count a correct use as an implicit card review.
- POST `/api/v2/answers`: the only writer of progress.
- The question bank: mechanical questions by code per item × skill, and the session builder (40/30/20/10).
- The cards engine:
  - GET `/api/v2/cards/today`: cap 15 with the 9/4/2 mix and no backlog.
  - POST `/api/v2/cards/[itemId]/review`: again, hard, easy, know; the graduation rule.
- Weak areas, by the rule in `00` §8.

**Done when**
- Unit tests cover:
  - the card mix with 0, 3 and 30 missed days (always ≤15, no backlog);
  - graduation needs both conditions;
  - the weak-area rule;
  - an accent-only mistake never calls a model;
  - a listening answer never calls a model.

**Prompt**
> Read docs/az-talkie-v2/00-decisions.md §5–8 and the sections of 03 named in 07-build-plan Phase 4. Build the v2 progress models, lib/v2/answers (layered validation), POST /api/v2/answers as the only writer of progress, the question bank and session builder, and the cards endpoints. Write the unit tests listed under "Done when". Item ids and skills must match lib/v2/content types exactly (skills: listening | reading | speaking | writing). Import the types; don't redefine them.

**Add-on after Phase 3 (2026-10-27)**
- Items with `derived: true` (pattern examples) and recycle items never get their own card. Derived items still count as correct uses of their pattern and words.
- Only items with `role: said` get speaking and writing questions. `heard` items get listening and reading only.
- Use the generated question types as-is (read_meaning, recall_tl, listen, writing). Mechanical questions made by code follow the same direction rules: show the stimulus, and never show the answer in the prompt.
- Store reports from the "report error" button in `v2_reports` ({item_id | question_id, day, note, user}). An item with 2+ reports gets hidden from new card mixes until it is reviewed in admin.

### Phase 4 add-on · Essential items engine (2026-11-19) — deferred

Content and `00` decisions landed with curriculum P0 1119 (`priority` on core items). **Do not start until a dedicated chat owns this add-on.** Spec: `00` §4 (lesson), §5 (cards), §9 (practice).

**Done when**
- Daily card queue (`GET /api/v2/cards/today`): inside the existing 9/4/2 / cap-15 mix, due **essential** items are picked first in each bucket.
- Essential SRS ladder is **1 → 2 → 4 → 7 → 14 → 21**; graduation for essentials needs **3** situations in `usedCorrectlyIn` (others stay at 2); a wrong answer on an essential puts it in "اللي بتغلط فيه" immediately (others still need 2 misses).
- Lesson generation / vocab flow: every essential gets its own item card and ≥1 micro check; code adds essentials to `recycle_ids` of the next 3 fitting lessons; story MUST_COVER includes 1–2 due essentials when the situation allows.
- Practice / free talk: packs get `ESSENTIAL_TARGETS` (≤6 unmet/weak/due essentials); ≥40% of speaking and writing beats require one; the reactor nudges when a fitting essential was skipped; the end screen lists essentials used correctly.

**Prompt**
> Read docs/az-talkie-v2/00-decisions.md §4 Essential items, §5 Essential items come first in review, and §9 Practice leans on essential items. Implement the Phase 4 add-on · Essential items engine in 07-build-plan.md. Reuse existing cards/SRS/answers/vocab-flow/MUST_COVER/pack/reactor paths — do not invent parallel progress stores. Ship unit tests for queue order, ladder, 3-situation graduation, first-miss weak spot, and the 40% speaking/writing beat quota.

---

## Phase 5 · Cards UI

**Read:** 00 (§5), 06 (S5–S7), reference images 08–10, the corrections in `05`.

**Tasks**
- `/cards`: the deck listing (situations and verbs tabs).
- `/cards/deck/[id]`: deck detail, with no Arabic meanings in the list.
- `/cards/review`: retrieval-first review (front, hint, back for verb, word and phrase), rating, end screen.

**Done when**
- A 15-card session runs end to end.
- The hint locks the rating to صعب or متوسط.
- The front never autoplays.
- An irregular `eu` form shows purple with ⚡.

**Prompt**
> Read docs/az-talkie-v2/00-decisions.md §5 and 06-screens.md S5–S7. Match design/reference/08-decks-listing.png (Warm Editorial), 09-flashcard-front.png and 10-flashcard-back.png, with the corrections in 05 ("Things the designs got wrong"). Build /cards, /cards/deck/[id] and /cards/review against the Phase 4 endpoints.

**Add-on (2026-10-28, after Phase 4 and the v5 design)**
- Phase 4 built only GET `/api/v2/cards/today` and POST `/api/v2/cards/[itemId]/review`. Add two read-only routes:
  - GET `/api/v2/decks` returns situation decks (one per published day: title_tl, title_ar, day, total, today, graduated, locked) and verb tiles (lemma, meaning, class, irregular, graduated).
  - GET `/api/v2/decks/[id]` returns the item rows. **No Arabic meanings in that payload.**
  - Both are computed from v2_item_state + published lessons. They write nothing.
- Don't change the Phase 4 contracts.
- **Hint used** → only صعب and متوسط are enabled (labels changed 2026-10-28: صعب = again, متوسط = hard, سهل = easy). "عارفها" sends the know rating.
- A small "فيه غلط" link on the card back posts to `/api/v2/reports`.
- **Card back by type:**
  - verb: 5-row conjugation poster from v2_conjugations (endings colored by class, irregular purple bolt);
  - word: colored article, plural and one example;
  - phrase: when you say it and the reply you'll hear. A heard phrase shows "هتسمعها" instead.
- **Session end:** "خلّصت ١٥ · بكرة N". Never a backlog. After done, /cards shows the hero card as done, with no restart.
- **Dev seed:** `npm run v2:seed-cards` creates a test user with item states across days 1–7 (new, due, weak, graduated), so every state can be seen without real study.
- Follow the Spacing and Icons sections in 05. Screens are checked at 390px.

---

## Phase 6 · Practice with four skills

**Read:** 00 (§9), 01 ("Flow of one practice beat"), 03 (the agent prompt section), 06 (S8), `docs/app-core-prompts-and-conversation-flow.md` (the old flow, for reuse).

**Tasks**
- **Packs** (`lib/v2/generation/pack`, `v2_packs`):
  - Reuse the old pack pipeline ideas. Each beat gets a `skill`; the mix comes from `skill_mix` (default 30/30/20/20, at least one of each).
  - Listening beats carry `audio_tl`, `question_eg` and options `{id, label, lang, correct}`.
  - Reading beats carry an artifact (receipt, sign, label or menu lines) plus `question_eg` and options.
  - Validate; retry once.
- **Grader** (`lib/v2/grader`): Haiku, JSON, 8s timeout, `unclear` on any failure. The output schema is in `00` §9 (with `corrected_tl` and `skill`). It's only called for speaking and writing.
- **Reactor** (`lib/v2/reactor`): Prompt 4 with SOURCE=code and no VERDICT line. Inputs: MAIN_ERROR, CORRECTED_TL, WEAK_SPOT, mode, skill, attempt. Output: `{character_tl?, coach_eg?, advance}`. Max 2 attempts.
- The answers route handles beats as described in `01`.
- **UI** `/practice/[day]`: S8 with all 9 states and the end screen. STT goes through the existing `/api/stt`. "مش قادر أتكلم دلوقتي" switches the beat to writing and counts for writing only.

**Done when**
- A Dia 3 pack plays through all four skills.
- A wrong answer shows one amber correction and the character waits; after attempt 2 the beat advances and is recorded wrong.
- The end screen shows per-skill counts.
- The focus error appears in the next day's cards.

**Prompt**
> Read docs/az-talkie-v2/00-decisions.md §9, 01-architecture.md ("Flow of one practice beat"), the agent section of 03, 06-screens.md S8, and docs/app-core-prompts-and-conversation-flow.md for the old flow you can reuse. Build v2 packs with skills, lib/v2/grader and lib/v2/reactor as pure modules (no DB writes), beat handling in /api/v2/answers, and the /practice/[day] screen with the 9 states and the end screen, as specified in Phase 6.

**Pointer (2026-11-19):** practice `ESSENTIAL_TARGETS`, the 40% speaking/writing quota, reactor nudges, and the essentials-used end screen are part of **Phase 4 add-on · Essential items engine** — implement there, not as a second pack pipeline.

**Add-on (2026-10-28, after Phases 3–5)**

*Pack generation reuses the Phase 3 job pipeline. Don't build a second one.*
- Packs are new job kinds in the same DAG and admin, running after the day's lesson is published:
  - pack_outline: beats with a skill, item ids and a role;
  - pack_beats: one job per 3–4 beats;
  - critic;
  - lang_check (patches only);
  - assemble.
- Same per-job model env (Kimi by default), same handoffs view, timing, publish gate, and block-level critic reruns.
- Packs use only the day's items plus recycle and KNOWN. There are no new items in practice. The character comes from the brief's chat_character.
- Reuse the Phase 3 code rules:
  - `say` is computed by code;
  - heard phrases are only on character lines, said phrases are only expected from the learner;
  - every heard line that expects an answer has a said reply in the bank;
  - the model writes plain strings, and code builds the rt segments;
  - ids are namespaced.
- **Listening beats:** the options are built by code from the bank (same direction rules as lesson questions). The model only picks the item and writes question_eg.
- **Reading beats:** the artifact is structured (`kind: receipt|sign|label|menu`, `lines[] {tl, ids}`), rendered by one component. No free text.
- **Speaking/writing beats:** `expected_tl` plus accepted variants, built by code (with and without the polite tail, accentless). The grader is called only when code can't decide.
- The old pack validator and `tests/lesson-packs.test.ts` ideas carry over. The old pack collections stay untouched.

*Grader and reactor*
- Model from env (`V2_GRADER_MODEL`, default claude-haiku-5-5; Kimi allowed). 8s timeout → `unclear`, never counted as a learner error.
- The reactor gets only one error. Its output `{character_tl?, coach_eg?, advance}` is validated by zod, and its character_tl goes through the same heard/said and allowed-words checks as packs. If a check fails, use the fallback coach line from the pack and don't show a character line.
- Both stay pure modules. Every write goes through POST /api/v2/answers, with answer_id idempotency and the Phase 4 implicit-review cap.

*Progress hooks*
- Correct speaking/writing beats add `usedCorrectlyIn` with the situation id `day:<n>` for days after introducedDay (Phase 4 rule) and raise said/used levels. Listening/reading raise heard/understood.
- The end-screen focus error is the Phase 4 weak-area path. It must appear in tomorrow's weak bucket (test this).
- "مش قادر أتكلم دلوقتي" switches the beat to writing and counts for writing only.

*UI*
- Follow 05 (Warm Editorial, Spacing, Icons, ImageSlot) and the layout of `design/stitch-html/11-practice-conversation.html`.
- Learner bubbles are deep teal. The coach uses a NoteCard.
- Corrections are amber, never red, one at a time.
- Screens are checked at 390px.

---

## Phase 7 · Path, day done, library, me and gaps, micro units

**Read:** 00 (§1, §6), 03 (sections: الميكرو ليرننج, الاستخدام اليومي ومعرفة النواقص), 04 (micro series), 06 (S1, S4, S9–S11).

**Tasks**
- `/path` (home).
- The day-done screen.
- `/library` with shelves and unlocks.
- `/me` with gaps.
- Micro units (3 a day from series state) as a bottom sheet.
- «احكي يومك».
- The weekly situation test.
- Reminders: in-app first. Web push is optional later (iOS only allows it for an installed PWA).

**Done when**
- A new user can go Day 1 → Day 3 through the path, gets micro units each day, and sees the "بتفهم · بتقول" numbers and gaps change.

**Prompt**
> Read docs/az-talkie-v2/00-decisions.md §1 and §6, the micro and daily-use sections of 03, and 06-screens.md S1, S4, S9–S11. Build the micro-unit logic and endpoints, and the /path, day done, /library and /me screens.

**Add-on (2026-10-29, after Phases 3–6)**

*Data already exists. Build screens and small read endpoints on top of it.*
- **Learner day:** use the Phase 5 rule (the highest day the learner started, default 1). Day N+1 unlocks when day N's last page is done. Practice unlocks after the last page (Phase 6 rule). Never unlock by calendar.
- **Micro units** come from the published lesson's `micro`:
  - morning: phrase + mission_eg;
  - midday: tool with step / of / notice / rule_eg / drills;
  - evening: a check-in plus the due cards from GET /api/v2/cards/today.
  - Series state = the `tool_id` + step per user (new `v2_micro_state`). Completing a unit goes through POST /api/v2/micro/[unitId]/done. Drill answers go through POST /api/v2/answers (kind: micro, with answer_id). Nothing else writes progress.
- **«احكي يومك»** uses the lesson's `speak_prompts` (prompt_eg, answer_tl, ids). Answers are speaking/writing beats graded exactly like Phase 6 (code first, then the grader; no reactor needed). It runs as a short flow, not a chat.
- **Day done (S4):**
  - the items introduced today (from the lesson);
  - the rule (`rule_eg`);
  - "هتراجعها بكره" = the `tomorrow` count from Phase 5;
  - calm streak dots;
  - the next step (practice, if not done, or tomorrow's situation).
- **/me and gaps (S10):**
  - the 4 levels as counts from v2_item_state;
  - skill bars from per-skill SRS;
  - نواقصك = Phase 4 weak areas, labeled in Egyptian. "اتمرّن عليها" opens a 10-question session from the Phase 4 session builder, filtered to that tool_id.
- **Weekly situation test:** on story days (7, 14, 21, 28), a 12-question session from the Phase 4 builder covering the week's items and all four skills. The result is stored in v2_sessions (kind: weekly_test) and shown on /me.
- **/library (S9):**
  - shelves from published lesson pages with `library: true`, unlocked when the learner's day ≥ the page's day;
  - the verb shelf = verbs met (Phase 5 rule), opening the verb poster;
  - stories open in the S3 player (static mode).
- **/path (S1):** greeting, "بتفهم N · بتقول M", today's day card, the 3 micro units with done states, and the week map (story day marked).
- **Onboarding:** one first-launch screen from `design/reference/00-onboarding.png` (with A-Z Talkie, not "Falou"), then /path. No placement test for now.
- **Reminders:** in-app only (a banner on /path for undone micro units). No push in this phase.
- **Design:** 05 (Warm Editorial, Spacing, Icons, ImageSlot). References: 13-learning-path, 06-day-map, 07-day-done, 00-onboarding. Checked at 390px.
- **Done-when test:** a seed user goes Day 1 → Day 3 through the path. Micro units appear and complete, and the levels and gaps on /me change.

---

## Phase 8 · QA and cut-over

- Native review of weeks 1–2: text, audio and the pronunciation letters.
- Check every image: no text inside, the right characters, an adult style.
- An RTL and small-screen pass at 360px; iOS Safari and Android Chrome; the installed PWA.
- Offline: today's and tomorrow's lesson JSON and audio are cached.
- Analytics events: page_started, ask_answered, page_completed, card_rated, beat_answered (with skill and verdict), micro_done.
- Cut-over: point `/` to `/path`. Then remove the old `/lessons` and `/chat` pages and the code only they use, in a separate PR.
