# 20 · Work deck tab: «Mãos à obra» with its own review

Status: plan, 2026-11-28. App: **az-talkie** (A-Z Talkie). Author: Omar + Claude. Implementation: Cursor.

Read first: `12-custom-decks.md` (official decks §6, deck review §2.6, tabs §2.7), `17-item-weights.md` (weight §4, priority score §6, cards §7), `00-decisions.md` §5, `AGENTS.md`. Where this doc disagrees with `12` §2.7 about the deck tabs, **this doc wins**, and task T0 writes the change into `00` and `12`.

No code in this document by design.

---

## 1. The feature in one paragraph

The flashcards module gets a new tab, **«الشغل»**, that holds one official deck: **«Mãos à obra» · كلام الشغل والتعليمات** (153 items: everyday action verbs, instruction chunks, classroom survival phrases, position words, descriptions, work objects). The tab has **its own review session**, separate from the daily deck and from the other decks, ranked by item weight. Goal: Omar is ready to follow a hands-on course taught in Portuguese on **2027-01-18**, and every learner gets the everyday "do this, put that there, it doesn't work" language that lessons cover late.

Source data: `pt-PT.deck.everyday-actions.json` (Omar places it next to `pt-PT.core-items.json`).

---

## 2. Decisions

### 2.1 A tab, not just a deck

- Deck tabs become: **المواقف · الشغل · الأفعال · مواضيع · من المتعلمين**.
- Official decks get an optional field `tab`. «Mãos à obra» has `tab: work`. A deck with a `tab` shows **only** in its tab, never in «مواضيع».
- This keeps the door open for later decks with their own tab (e.g. a technical solar deck) without new code: a new tab id + its label is config, not a new screen.

### 2.2 Items and weights

- Import follows `12` §2.1: each word is first looked up in the official item banks. If it exists as a lesson item, the deck points at that id. Otherwise it becomes an item in the shared pool with `status: official`.
- The JSON gives `priority`, `target`, `survival` per item. These are **authored values**: imported as approved (Omar already reviewed them), editable later in admin.
- **The weight job computes `weight` for these items with the same formula as core items** (`17` §4): priority + frequency + survival + chunk. `reuse_count` counts lessons that use the item (0 for most). The fixed weight 30 of `17` §4 stays only for learner-made custom items.
- For an item that already exists in core-items, the core item's authored values win; the JSON values are ignored for it.
- `group` from the JSON is kept on the deck's item list (not on the item), so the same word can sit in different groups in different decks.

### 2.2b Sentence cards (decided 2026-12-06, replaces word-only cards for this deck)

A bare word card ("apertar = يشدّ") didn't stick. Each card is now **a sentence with the target highlighted**, and its picture shows that sentence's situation.

**Data (JSON v2):**
- Every item has `sentences`: exactly 2, each with `tl`, `ar`, `highlight` (an exact substring of `tl`), and for verbs `person` (eu · nós · ele) and `tense` (pres · pret). `example_tl` / `example_ar` are gone.
- Verbs carry `conj` with **eu and nós only**, presente and perfeito (e.g. aperto / apertamos · apertei / apertámos). Other persons are not shown: they are close to the infinitive and easy to guess. Impersonal verbs (funcionar, faltar, avariar) carry the ele form with a short Egyptian note instead.
- Verb sentences use eu or nós forms, so the learner meets the forms he'll actually say.
- Sentences prefer high-frequency words and recurring frames (eu, nós, não, já, aqui, isto, tudo, hoje, está, preciso, tenho de…), so each card also reviews other common words for free.
- Each sentence has `image`: `true` for the first sentence, `"after_stage_2"` for the second (see images below).

**The card (layout revised 2026-12-07: the sentence appears once only; front image dropped 2026-12-08 for retrieval-first / `00` §5):**
- **Front, top to bottom:** the sentence **once**, highlight in the primary colour; the audio buttons (اسمع · بطيء). No picture, no Arabic, no second copy of the sentence.
- **Back, top to bottom** (answer reveal; picture first):
  1. the situation picture;
  2. the sentence **once** with highlight, then audio;
  3. the sentence's Arabic, once, right under the sentence;
  4. **the word block:** for verbs the **infinitive** large (apertar) with its meaning, then the form line «aperto = أنا · حاضر», then the eu/nós table (presente, perfeito) with the form used in the sentence marked; for other items the item `tl` (with article) and meaning;
  5. the `eg_note` line, if any, once;
  6. **«مثال تاني»:** the item's other sentence, small, with its own highlight, audio button and Arabic. For verbs it usually shows the other person/tense (eu ↔ nós, presente ↔ perfeito), so the learner sees the verb in a second conjugation.
- Then the rating buttons.
- **Pictured main (changed 2026-12-14):** the SRS state stays **on the item**. With one shared `scene.<concept>` image, the card **always** shows `sentences[0]` as the main line under the picture and `sentences[1]` as «مثال تاني» — so the image and the main sentence stay mind-connected. (Older “rotate which sentence is main” applied when each sentence had its own image.)
- **Recall check (produce items only):** from stage 2 on, every second review shows the main sentence with the highlighted part blanked and the Arabic sentence under it (still no front picture); the learner types or says the missing part. Accepted: the exact form, ignoring case and accents for the first two weeks, then accents count. understand items never get the blank.

**Images:**
- One situation image per concept, **of the situation** (people doing the action in a generic place), not an isolated object. No text in the image, no recurring cast, generic places.
- Key: **`scene.<concept_en>`** (same space as vocab levels). Generation prompt = authored English **`sentences[0].image.scene`** (visual of the pictured main) via `buildLevelsImageSpec`. Card face stays `sentences[0].tl` — do not feed Portuguese dialogue to the image model.
- Quality: medium (scenes), per the image-cost plan tiers.
- Authored English `image.scene` may still live on the first sentence in JSON for reference; generation ignores it. The second sentence may still carry `after_stage_2` as a content flag but does not own a separate image.

### 2.3 The tab's own review

- One entry: **«راجع كلام الشغل»** at the top of the tab, plus the deck tile under it. **(2026-12-10)** This is **extra practice** outside the two daily sessions; the home daily queue is owned by `21-daily-review.md`.
- **Session = due cards first, then new cards.** **(changed 2026-12-09)** The work deck's own **10 new cards a day** (`WORK_DECK_NEW_PER_DAY`) is **replaced by `21-vocab-levels` §4** (shared budget) and **study-level numbers in `21-daily-review.md` §3**. The intensive ladder (§2.3b) stays. At the default shared pace the 153 items still introduce over a short stretch before 2027-01-18 when this deck is intensive.
- **Order: priority score** (`17` §6: weight × learner need), highest first. So essential + survival items (Não percebi, Pode repetir?, Cuidado!, Está bem assim?) come first, situational words last.
- **No session size cap other than due + new** for this tab entry; if due cards pass 40 in one day, the lowest scores wait for tomorrow (same "drop from the bottom" rule as `17` §7.3). Daily morning/evening caps live in `21-daily-review.md`.
- **Group filter (optional chips):** «الكل · أفعال · تعليمات · الفصل · المكان · وصف · حاجات». Default «الكل». A filter narrows the same session; it never changes the SRS.
- Same card screen, same buttons (صعب / متوسط / سهل / عارفها), front = `tl` + audio. **understand** items never get the Arabic → Portuguese direction (`17` §7.5).
- Ratings go through `POST /api/v2/answers` like every card.

### 2.3b Intensive ladder (decided 2026-12-02)

This deck is studied intensively before a fixed date, so its items use **shorter intervals** than the normal ladder.

- Official decks get two optional fields: `ladder: intensive` and `intensive_until` (a date). «Mãos à obra»: `intensive`, until **2027-01-18**.
- **Inside the session:** a card rated «صعب» or missed comes back in the same session after about 5 other cards, at most twice. A «متوسط» comes back once at the end of the session.
- **Intensive ladder (days):** 1 → 2 → 3 → 5 → 8 → 12. «سهل» skips one step; «عارفها» skips two. A miss goes back to step 1 (not to zero), «صعب» drops one step.
- **Graduation while intensive:** none. Items stay in rotation at most 12 days apart until the end date, so nothing drops out before the course.
- **After `intensive_until`:** each item moves to the normal ladder at the step nearest its current interval (12 → 14), and the normal graduation rules apply from there.
- **Shared items:** an item that is also a lesson item follows the intensive ladder while the deck is intensive, wherever it's reviewed (one SRS state, one ladder). After the end date it returns to its own ladder.
- **Due load:** the 40-due-a-day cap of §2.3 rises to **60** while the deck is intensive (env `WORK_DECK_DUE_CAP_INTENSIVE`).
- The ladder steps are config (env or deck field), not hard-coded, so a later intensive deck (e.g. a technical deck) reuses them.

### 2.4 Separate from the daily deck, one SRS

- Items in this tab are **never added** to the daily curriculum deck (`12` §2.6 stays). **(2026-12-10)** They **do** enter the unified daily flashcard queue in `21-daily-review.md` when due/new, ranked with everything else; this tab's own session stays for extra practice.
- Item state is still **one per user × item**. If «fazer» is both a lesson item and in this deck, reviewing it in either place updates the same state.
- **No double review in one day:** an item already rated today anywhere is skipped in the other session.
- Graduation: official lesson items keep their own rule; deck-only items follow `12` §2.6 (interval ≥ 21 days) for produce, `17` §8.3 for understand.

### 2.8 Daily sessions and study levels

Moved to its own doc, `21-daily-review.md` (2026-12-10): two sessions a day, the home card and the three study levels apply to **all cards** (curriculum, «الشغل», custom and official decks), not only this deck. Where §2.3 here gives daily numbers for this deck (10 new a day, due cap 40 / 60), the learner's study level in `21-daily-review` decides instead; this deck keeps only its intensive ladder (§2.3b) and its own session entry in the tab.

### 2.5 What the learner sees

- Tab header: deck title, «بتقولها N · بتفهمها M» for this deck only (same counts as home, `17` §9.1), and today's line «النهارده: X للمراجعة · Y جديد».
- Group sections under the header, each with its title and «N من M» learned. No percentages, no backlog counts (`00` §5).
- End screen: the stage-up list in weight order (`17` §7.6).
- **Streak:** finishing a work-deck session (at least 10 cards rated) counts for the day (`12` §2.6).

### 2.6 Audio and images

- Audio: lazy through `/api/tts`, Azure pt-PT voice, like other cards. Examples also get a play button.
- Images: one situation image per concept (§2.2b), keys **`scene.<concept_en>`** (same space as vocab levels). Prompt = deck `image.style` + rotated palette + authored English **`sentences[0].image.scene`** via `buildLevelsImageSpec` — the visual brief for the pictured main (`sentences[0].tl` on the card). Admin batch and per-card regen use that EN scene, not the Portuguese line. No automatic threshold: the admin generates them from the levels-images library (§2.6b). Cards show the placeholder until then.

### 2.6b Admin: «ولّد كل صور الشغل» on levels-images (2026-12-13)

Work-deck image generate lives on **`/v2-admin/flashcards/levels-images`** (same page as A1/A2/B1), not the old page-driven «صور كروت الشغل» loop. `/v2-admin/flashcards/work-images` redirects here.

- One button: **«ولّد كل صور الشغل (N)»**. N = `scene.<concept_en>` keys whose `v2_images` doc is missing, failed, blocked, stuck `generating` for more than 5 minutes, **or ready with a stored prompt that does not match** the authored EN `sentences[0].image.scene`. A ready key is reused at zero cost **only** when `prompt_override` (else `prompt` / `spec.intent`) already equals that EN scene — so a Portuguese main-sentence override (or a mismatched levels scene on a shared slug) is never treated as done for الشغل.
- One press, one confirm showing N and cost. Then a **server-side batch** (`v2_levels_image_batches` level=`work`, job `source: levels_scenes`, `scope: work`) runs with the same drain / continue / stop / retry as levels. Closing the page does not stop the job.
- Progress line, وقّف / كمّل / جرّب الفاشلة تاني, failure download — same chrome as the level rows.
- Content: the page reads the official work deck from Mongo. If the deck is missing or still on the legacy shape (no authored `image.scene`), opening/status/generate **auto-imports** the bundled JSON (v3) — no separate admin import step.

### 2.7 Admin

- The deck appears in the existing official decks admin with its tab, groups, item weights and `weight_why`.
- Admin can edit an item's text, `priority`, `target`, `survival` (weight recomputes), reorder or remove items, and re-run the import (it updates by key, never duplicates).
- **«أعد استيراد الشغل»** (flashcards page) calls the same `importWorkDeck` as the CLI against `content/v2/plan/pt-PT.deck.everyday-actions.json`. Content is overwritten (including authored scenes); ready `scene.*` images stay until force regenerate succeeds.

---

## 3. Data changes

- `v2_official_decks`: add `tab` (nullable string) and, per item in the ordered list, `group`.
- Shared pool items from this import: `status: official`, `source: work_deck`, authored `priority` / `target` / `survival`, computed `weight` / `weight_why`.
- User-side: a per-user × deck counter for new cards today (reuse `v2_user_decks`). The work deck is **auto-added** to every learner's decks, so it needs no «ضيفه».

---

## 4. Tasks for Cursor

One task per session, in order, tests included, stop at "Done when". Prompt:

> Read docs/az-talkie-v2/20-work-deck-tab.md (whole), 12-custom-decks.md, 17-item-weights.md, 00-decisions.md §5 and AGENTS.md. Implement task **T-x only**. Do not start the next task. The user id always comes from the session helper. Only `/api/v2/answers` writes item state. The priority score function is the shared one from `17`; do not write a second version. Never write Portuguese or Arabic content yourself; it comes from the JSON or from Omar. Write the tests the task asks for. Stop when "Done when" is met and list the files you changed.

**T0 · Write the decisions**
- Copy this doc into `docs/az-talkie-v2/`; update `12` §2.7 (tabs list, `tab` field) and add a line to `00` §5.
- Done when: docs updated, nothing else changed.

**T1 · Import**
- A one-command import of `pt-PT.deck.everyday-actions.json` into an official deck with `tab: work`, groups kept per item; lookup in official banks first; authored fields imported as approved; idempotent re-run.
- Tests: a word that exists in core-items points at the official id and keeps the core item's authored values; re-running the import creates no duplicates; an item with `tl_f` keeps both forms; every item has a group.
- Done when: the deck exists in admin with 153 items (or fewer if some matched existing ones, with the matches listed).

**T1b · Sentences in the import**
- Import `sentences` and `conj` (§2.2b) from JSON v2 onto the deck's items; validate: exactly 2 sentences, `highlight` is a substring of `tl`, verbs have `person` + `tense` and a `conj`. For an item matched to a core item, the sentences live on the deck's item list (not on the core item), so lessons are not affected.
- Tests: a highlight not found in its sentence fails the import with the item named; a verb without `conj` fails; re-run replaces sentences without duplicates.
- Done when: the import loads 153 items with 306 sentences.

**T3c · Sentence card**
- §2.2b card (2026-12-07; front image removed 2026-12-08): front sentence once → audio (no picture); back picture → sentence → Arabic once, infinitive + form line + marked eu/nós table (or tl + meaning), eg_note, «مثال تاني» as the other sentence; rotation + blank recall.
- Tests: the sentence text appears once on the front; the back shows the infinitive for verbs; «مثال تاني» is the other sentence; two reviews rotate; understand never blanks; verb line is «form = person · tense»; missing `.2` image falls back to `.1`.
- Done when: Omar reviews «apertar» twice and sees «Eu aperto bem o parafuso» then «Nós apertámos tudo», each with its own highlight and the other as «مثال تاني».

**T2 · Weights**
- Extend the weight job to official deck items (§2.2); custom learner items keep 30.
- Tests: an essential + survival phrase scores higher than a situational noun; the work-deck items are never 30 unless their parts sum to it; the same input always gives the same weight.
- Done when: Omar sees the deck's top 20 in admin and they are the essential/survival items.

**T3 · The «الشغل» tab and its session**
- The tab (§2.1, §2.5), the session (§2.3) with the group filter, auto-add for every learner, no double review in a day (§2.4), streak count.
- Tests:
  - day 1 gives 10 new cards, and they are the 10 highest weights;
  - an item rated today in the daily deck does not appear in the work session the same day;
  - work-deck items never enter the daily deck;
  - a group filter only shows that group's cards;
  - an understand card never shows Arabic → Portuguese;
  - more than 40 due cards drops the lowest scores first.
- Done when: on his phone Omar opens «الشغل», finishes a session, and the first cards are Não percebi / Pode repetir? / Cuidado!.

**T3b · Intensive ladder**
- §2.3b: deck fields `ladder` and `intensive_until`, the in-session relearn, the intensive steps, no graduation while intensive, the move to the normal ladder after the date, the raised due cap.
- Tests:
  - a missed card reappears in the same session after ~5 cards, at most twice;
  - ratings walk 1 → 2 → 3 → 5 → 8 → 12 and never above 12 before the end date;
  - a miss on step 5 goes back to 1;
  - no item graduates before the end date;
  - the day after the end date a 12-day item continues on the normal ladder at 14;
  - a lesson item inside the deck follows the intensive ladder until the date, then its own.
- Done when: Omar misses «apertar» twice in one session and sees it again before the session ends, and tomorrow's session shows it again.

**T4a · «صور كروت الشغل» admin page**
- §2.6b: the page, the "missing" filter, enqueue (one queue per deck), **page-driven drain steps (≤2 images)**, pause / resume (stop/resume drain calls), retry failed + stale generating (≥5 min), daily cap handling, live grid, total cost at the end. Needs the image-cost plan Phase 1 fixes first; if they are not in the repo yet, do them in this task.
- Tests (stub image model — no real image API):
  - a key already ready is reused, costs nothing and is written onto the card;
  - the first-sentence button queues only `.1` keys, the second only `.2` keys;
  - a fresh `generating` key is skipped, never forced;
  - a `flagged` key is skipped by the main button;
  - pressing the button twice queues each key once;
  - «جرّب الفاشلة تاني» queues failed keys and stale `generating` (≥5 min);
  - a drain step processes at most 2 jobs and reports left/done;
  - the job pauses at the daily cap and resumes;
  - the call uses the deck model at medium quality.
- Done when: Omar opens the page, sees N1 and the estimated cost, presses the first button once, keeps the page open while it drains ≤2 per step, and every card's first sentence gets its picture; a second press shows N1 = 0.

**T4 · Audio**
- Audio on cards and examples (lazy, Azure pt-PT). Images are T4a.
- Done when: every card and every example plays audio.
