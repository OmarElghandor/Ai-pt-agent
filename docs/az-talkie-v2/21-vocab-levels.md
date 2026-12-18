# 21 · Vocabulary levels tab «المستويات» + one card budget for all decks

Status: plan, 2026-12-09 (rev. 5, 2026-12-11: sessions end §6.2.1 + task U3; rev. 4: small decks, one daily budget, free deck study, deck choice screen, English base + image library). App: **az-talkie** (A-Z Talkie). Author: Omar + Claude. Implementation: Cursor.

Read first: `20-work-deck-tab.md` (whole: tab field, sentence cards, image admin page), `17-item-weights.md` (§4 weight, §6 priority score, §7 cards), `16-practice-engine.md` (§2.2 time budget), `12-custom-decks.md` (§2.1 item lookup, §2.6 deck review, §6 official decks), `00-decisions.md` §2 (verified conjugation table) and §5, `AGENTS.md`.

Where this doc disagrees with `20` §2.3 (the work deck's own 10 new a day) or `12` §2.6 (per-deck daily caps), **this doc wins** (§4 replaces them with one budget). The work deck keeps its intensive ladder (`20` §2.3b).

This feature **reuses the work-deck machinery** (official deck with a `tab`, sentence cards, the shared priority score, the one-button image page). Build on it; do not fork it.

No code in this document by design.

---

## 1. The feature in one paragraph

The flashcards module gets a tab **«المستويات»** with three levels: **A1** (23 topics, 68 decks, 690 items), **A2** (30 topics, 90 decks, 900 items), **B1** (40 topics, 120 decks, 1,200 items). A **topic** is a theme (e.g. «في البيت»); it holds 2–3 small **decks** of about 10 items each (e.g. «البيت والأوض» · «العفش» · «يومك في البيت»). Every card is one sentence with the target highlighted, its Arabic, and a picture. The learner has **one daily review** that covers every deck and is kept to a size he can finish, **plus full freedom** to open any deck and study it on its own.

---

## 2. Source data

Three files from Omar, placed in `content/v2/vocab/`: `pt-PT.vocab-groups.A1.json`, `.A2.json`, `.B1.json`.

**Shape (schema `az-talkie.vocab-groups/1`):**
- Top: `target_lang`, `level`, `meaning_langs` (`ar`, `en`), `codes` (tense and person labels in ar/en), `image` (`style` + `palettes`), `groups`.
- Group (= topic): `id` (e.g. `a1.g05`), `order`, `slug`, `title` {ar, en}, `decks`, `items`.
- Deck: `id` (e.g. `a1.g05.d2`), `order`, `title` {ar, en}, `item_count`, `item_ids` (in study order).
- Item: `id` (e.g. `pt.cama`), `deck`, `concept`, `transfer` (yes / adapt / no), `pivot` {lang, word, sentence}, `tl`, `pos`, `gender`, `priority`, `target`, `meaning` {ar, en}, `example` { `tl`, `highlight`, `grammar` {tense, person} or null, `meaning` {ar, en}, `image` {scene, key} }.
- Tense codes: `pres`, `pret`, `imp`, `imperf`, `fut`, `cond`, `subj`. Person codes: `eu`, `tu`, `ele`, `ela`, `voce`, `nos`, `voces`, `eles`, `elas`.
- Every learner-facing text is a map keyed by language. **The app reads the learner's UI language key** (today `ar`), never a hard-coded field. Store every key that exists.
- `tl` may carry a sense note in brackets («peso (corpo)»). The card shows `tl` without the bracket; admin shows it with the bracket.

---

## 3. Topics and decks

- Tab id `levels`, label «المستويات». Deck tabs become: **المواقف · المستويات · الشغل · الأفعال · مواضيع · من المتعلمين**.
- Each small deck is an **official deck** with `tab: levels`, `level`, `topic_id`, `topic_order`, `deck_order`. 278 decks in total. The topic is a grouping record (title + order), not a deck.
- All level decks are auto-added to every learner (no «ضيفه»), but **none is "started"** until the learner reaches it on the path or opens it himself (§5).
- Import follows `12` §2.1 with **exact matching only**: an item whose `tl` (without bracket) equals an official lesson item's `tl` points at that id; near matches are listed in the import report, never merged. A matched item keeps the core item's authored `priority` / `target`; the deck's sentence lives on the deck item list, so lessons are not affected.
- Unmatched items go to the shared pool with `status: official`, `source: vocab_levels`, authored `priority` / `target` imported as approved. The weight job (`17` §4) computes `weight` / `weight_why` for them.
- **Conjugation check:** for every example with `grammar`, the importer checks the highlighted form against the verified table (lemma = item `tl` for verbs; chunks skipped). A mismatch is **flagged** («تصريف محتاج مراجعة») in the import report and admin, never auto-corrected, never fatal.

---

## 4. One daily budget for new cards (all decks, all tabs)

**Problem:** lessons, «الشغل» and «المستويات» each add new cards on their own, so a learner can get 30 new cards a day. Each new card brings about 8 reviews over the next two months, so that becomes about an hour of cards a day after a month. The learner drowns.

**Rule:** one number of **new cards per day for the whole app**, shared by every source.

### 4.1 Pace (learner setting, shown as time)

| Pace | New cards a day (all sources) | Cards time after a month |
|---|---|---|
| خفيف | 5 | ~10 min |
| عادي (default) | 8 | ~20 min |
| مكثّف | 12 | ~30 min |

- Stored on `v2_users.practice.pace` (default `normal`), values from env (`NEW_PER_DAY_LIGHT=5`, `NEW_PER_DAY_NORMAL=8`, `NEW_PER_DAY_INTENSE=12`).
- The settings line shows minutes, never counts: «عادي · حوالي ٢٠ دقيقة كروت في اليوم».

### 4.2 Who takes the budget, in this order
1. **Items the learner picked himself today** in deck study (§6): they come first, because he chose them.
2. **Today's lesson items** (they are new anyway; `16`).
3. **An intensive deck** while it's intensive (the work deck until `intensive_until`).
4. **The levels path** (§5).

So on a lesson day the path usually adds 0–2 cards; on a day with no lesson it takes most of the budget.

### 4.3 The budget shrinks when reviews pile up
- `normal_due` = the learner's average due cards per day over the last 7 days (min 20).
- Today's due ≤ 1.5 × `normal_due` → full budget.
- Today's due between 1.5× and 2× → half the budget (rounded down).
- Today's due > 2× → **0 automatic new cards** until it's back under 1.5×.
- This only limits **automatic** new cards (sources 2–4). Cards the learner picks in deck study are never blocked (§6.3).

### 4.4 Coming back after a break
- After 3+ days away: no automatic new cards until the backlog is cleared, and the backlog is spread over up to 3 days, highest priority score first.
- One calm line, no numbers: «رجعت 👋 هنراجع اللي فات على كام يوم».
- No backlog counts anywhere (`00` §5).

---

## 5. The path (automatic new cards in «المستويات»)

- **Starting level:** first time the tab opens, the learner picks «أبدأ من A1 · A2 · B1» (default A1). Changeable in the tab header.
- The path walks topics in order and the decks inside each topic in order. New path cards come from the **current deck** only, highest priority score first.
- **The next deck opens when 80% of the current deck's items have reached «راجعتها» (stage 2)**, not when they were merely shown. So the learner never stacks deck after deck he hasn't absorbed.
- Items already at «افتكرتها» or above from lessons count as done and are never shown as new.
- Locked decks show a lock on the path, but **any deck can still be opened for study or browsing** (§6). Studying a deck off-path doesn't move the path pointer; if that deck's items are already learned when the path reaches it, the path skips ahead.

---

## 6. Three ways to study

### 6.0 Opening a deck: «تصفّح» or «ذاكر» (decided 2026-12-09)

Opening any deck that the learner hasn't started (any tab) shows **one screen** before any card:
- deck title, topic, number of cards, 3 small picture previews;
- what each choice means, one line each, with time: «ذاكر: الكروت تدخل مراجعتك اليومية · حوالي +٣ دقايق في اليوم» and «تصفّح: تقلّب الكروت بس، من غير ما تدخل المراجعة»;
- two buttons: **«ذاكر»** (primary) and **«تصفّح»**.

**The choice sets the deck's state for this learner**, and the engine reads that state:

| State | Set by | In «مراجعة النهارده»? |
|---|---|---|
| `none` | default | no |
| `browsing` | «تصفّح» | **no**; no item state is written |
| `studying` | «ذاكر», or the path reaching the deck (§5) | **yes**: its due cards always; its not-yet-learned cards as learner-picked new cards (§4.2.1), within the daily budget |
| `paused` | «وقّف المذاكرة» in the deck menu | due cards of items already learned stay (they're in the SRS); its not-yet-learned cards leave the new queue |

Rules:
- «ذاكر» starts a deck-study session right away (§6.2). Cards not learned today are fed into the next days' daily reviews as learner-picked new cards, ahead of the path, until the deck is done.
- With several decks in `studying`, their new cards share the budget in the order the learner started them (oldest first); the deck screen shows «بتذاكر ٣ ديكات · الجديد بيتقسم بينهم». No hard limit.
- Reopening a deck in `studying` skips the choice screen and shows «كمّل المذاكرة · ٦ من ١٠» with a small «تصفّح» link. A `browsing` deck reopens on the choice screen with «تصفّح» preselected.
- «ضيفه للمذاكرة» on a card while browsing (§6.4) adds that card only; the deck stays `browsing`.
- Path decks enter `studying` automatically when the path reaches them; no choice screen for the path.
- Stored per user × deck in `v2_user_decks`: `state`, `started_at`, `paused_at`.

### 6.1 «مراجعة النهارده» (the daily commitment)
- One session for **all due cards from every deck** (lessons, «الشغل», «المستويات», custom decks), ranked by the shared priority score (`17` §6), plus today's automatic new cards from §4.2.
- Shown with its time: «مراجعة النهارده · ~١٨ دقيقة».
- This is what counts for the streak. Due cap and the "drop from the bottom" rule of `17` §7.3 apply.
- Replaces the separate daily review entries of each tab. Tabs keep their deck lists for study and browsing.

### 6.2 «ذاكر الديك ده» (free study of one deck)
- From any deck (any tab), the learner can study it on its own: its due cards first, then its not-yet-learned cards in the deck's order.
- He can review cards early here; an early correct answer counts as a review but moves the interval less (half the normal step).
- New cards learned here go into the same SRS and **use the day's budget first** (§4.2.1).

### 6.2.1 A study session ends (decided 2026-12-11)

Bug seen by Omar: after the last card of a deck, the session starts the same cards again and never lets him out. A deck session must end, and the SRS takes over from there.

**The session queue is built once, when the session starts:**
- the deck's **due** cards (due today or overdue), then
- its **not-yet-learned** cards in the deck's order.
- Cards already learned and **not due** are **not** in the queue. They come back through «مراجعة النهارده» on their due date.

**Inside the session:** **(changed 2026-12-18)** advance rules for «ذاكر», daily review, week review and early review are owned by `25-review-layers.md` §3 (that doc wins): «سهل» / «متوسط» / «عارفها» leave; «صعب» comes back once then leaves; max 3 shows; hint allows «متوسط» and it leaves; a failed save requeues only that card. Layer A while intensive keeps `20` §2.3b. Nothing is added to the queue while the session runs — it only gets shorter.

**When the queue is empty, the session ends** on a summary screen:
- «خلصت «العفش» النهارده» · new cards learned · cards reviewed · cards for tomorrow.
- «المراجعة الجاية: بكرة» (or the next due date of this deck's cards).
- Buttons: **«تمام»** (back to the deck list) and a small **«تصفّح الكروت»** (browse, §6.4, writes nothing).
- No button that restarts the same cards.

**Reopening the deck the same day:**
- If it has due or unlearned cards → «كمّل المذاكرة · N كارت» (a new session with only those).
- If not → «مفيش حاجة تتذاكر دلوقتي · المراجعة الجاية بكرة», with «تصفّح» and a small **«راجع بدري»**.

**«راجع بدري» (early review) is the only way to see learned, not-due cards:**
- Only when the learner taps it, never automatically.
- One pass: each card at most once (no wrong-answer repeat), then the summary screen.
- Correct = half the normal step (§6.2); wrong = due tomorrow.
- Doesn't use the new-card budget and doesn't count for the streak.

**Same rule for «مراجعة النهارده» (§6.1):** its queue is built once from today's due cards + today's new cards, wrong answers come back once, and it ends on its own summary screen. Finishing it shows «خلصت مراجعة النهارده 🔥».

### 6.3 Freedom with a clear cost, never a wall
- When the learner is past today's budget in deck study, one quiet line appears above the next new card: «لو كمّلت، مراجعة بكرة هتزيد حوالي ٥ دقايق». He can continue.
- The estimate = extra new cards × the average review time × the expected reviews in the next 7 days (from the ladder).
- Tomorrow, §4.3 reduces automatic new cards on its own. No blocking, no warning dialogs.

### 6.4 «تصفّح» (browse without learning)
- A button inside any deck flips through all its cards (front + back) without touching the SRS.
- Each card has «ضيفه للمذاكرة»: it then enters as a new card picked by the learner (§4.2.1).

### 6.5 «كمّل من حيث وقفت»
- A pinned card at the top of the flashcards module: the last deck the learner opened, with its progress («العفش · ٦ من ٩ · ذاكر»). One tap continues where he stopped.
- Under it, the last 3 opened decks as small chips.
- Stored per user: `last_decks` (deck id, last opened, mode) in `v2_user_decks`.

---

## 7. The card

Same screen as `20` §2.2b, with one sentence:
- **Front:** picture; `example.tl` once with the highlight in the primary colour; audio (اسمع · بطيء). No Arabic.
- **Back:** the sentence's meaning in the UI language; the word block (`tl` + meaning; nouns with article and gender); for verbs the grammar line from the file's `codes` («apanhou = هي · ماضٍ»), then a small table of that tense from the verified conjugation table for eu · tu · ele/ela · nós · vocês, with the used form marked. If the table doesn't know the verb, the line only.
- **Recall check (produce items, stage 2+):** every second review blanks the highlight with the Arabic underneath; the learner types or says the missing part (`20` §2.2b rules). understand items never get it.

---

## 8. Images (language-neutral) and audio

### 8.1 Every card has an English base (decided 2026-12-09)
- Every item carries `concept` (a stable id made from its English meaning, unique across all levels, e.g. `bed`, `to-catch-transport`), `meaning.en`, and `pivot` { `lang: en`, `word`, `sentence` } = the English word and the English version of the example sentence.
- **English is the base for every other language.** A new target language is built by translating the pivot, never by writing cards from scratch (§11).
- **Import rule for every flashcard source** (levels, work deck, lesson items, official themed decks): an item without `meaning.en` and an English example sentence is not ready. The levels files already have both for all 2,790 items. For older sources, task X0 backfills them once.

### 8.2 Images belong to the concept, not to Portuguese
- Image key: **`scene.<concept>`** (in the file as `example.image.key`). Not `sentence.<item id>`.
- Prompt = file `image.style` + one palette (rotated by item index) + `example.image.scene`. **No model call to write the spec.** The scene describes the situation in English, so it fits any language. The person's gender follows `grammar.person`. Medium quality. No text or letters in the image, so the picture works under any language.
- Generated from admin only.

### 8.3 Admin: «مكتبة الصور» (image library)
- **Generate:** generalise «صور كروت الشغل» (`20` §2.6b) to a picker: one deck, one topic, a whole level, or «كل الناقص». The same one button «ولّد الصور الناقصة (N)», the same rules (missing / failed / stuck only, the page drives the work, 2 in parallel, real cost).
- **Per-level buttons (decided 2026-12-10):** at the top of the library, one row per level: «ولّد كل صور A1 (N)», «ولّد كل صور A2 (N)», «ولّد كل صور B1 (N)».
  - N = that level's keys with no ready image (missing / failed / stuck > 5 min). Next to it: the estimated cost (N × the medium-quality price from the image-cost plan) and estimated time.
  - One press, one confirm showing N and the cost. Then a **server-side job** runs it (a level is 690–1,200 images, too long for a page-driven loop): 2–4 in parallel (env `LEVEL_IMAGES_CONCURRENCY`, default 3), retries a failed key once, writes each URL to `v2_images` as it finishes.
  - The row shows live progress: «A1 · ٤١٢ من ٦٩٠ · فشل ٣ · التكلفة لحد دلوقتي $…», plus «وقّف» / «كمّل» and «جرّب الفاشلة تاني».
  - Closing the page does not stop the job. Pressing again while it runs is refused («فيه توليد شغال للمستوى ده»). One job per level; levels can run at the same time.
  - Order inside a level: topic order → deck order → item order, so the first decks of the path get their pictures first.
  - A key already ready (from any level or language) is skipped at zero cost.
- **Library view:** every image in one searchable grid. Each tile shows the image, its key, the concept, the English scene, the Cloudinary link (copy button), status, cost, created date, and **«مستخدمة في»**: every deck and language that uses it. Filters: level, topic, deck, status, language, «من غير صورة».
- **Links are stored once** on `v2_images` (key → Cloudinary URL + scene + prompt + model + quality + cost). Cards never store their own URL; they look it up by key. So a regenerated image updates every card in every language.
- Tile actions: regenerate (with a confirm showing the cost), edit the scene text (marks the image stale), flag, replace by upload.
- **Reuse is automatic:** when any deck in any language is imported, items whose `scene.<concept>` image is ready get it at zero cost. N on the generate button counts only keys with no ready image.
- Export: «نزّل الخريطة» downloads a JSON of key → URL + scene, so another environment or app version can import the same images without generating again.

### 8.4 Audio
- Lazy, per language: Azure voice of the deck's target language, sentence and item `tl`. Audio is **not** shared across languages (the words differ); its key includes the language: `audio.<lang>.<item id>.<sentence|word>`.

---

## 9. What the learner sees in «المستويات»

- Header: current level, topic and deck («A1 · في البيت · العفش»), «بتقولها N · بتفهمها M» across all level decks, the pace line, and the level switch.
- One section per level → topics in order → their decks as rows with title and «N من M»; the current deck highlighted; locked decks with a lock (still openable).
- Each deck row: «ذاكر» · «تصفّح».
- Milestone line (`17` §9.1). No CEFR promise beyond the level names.

---

## 10. Admin

- Levels → topics → decks → items: weights, `weight_why`, conjugation flags, the import report (matches, near matches, flags).
- Edit item text, sentence, highlight, meanings, `priority`, `target` (weight recomputes); move an item between decks of the same topic; re-run import by key (never duplicates).
- Per learner (existing learner view): today's budget, which source used it, and today's due vs `normal_due`.

---

## 11. Other languages from the same base

The levels files are the **first** language built on concepts. The English product (Egyptian Arabic → English) and later German reuse them; nothing is written from scratch.

- **Per item `transfer`:**
  - `yes` (2,606 items): translate the pivot word and sentence into the new target language, keep the same scene → **same image**, same deck, same topic.
  - `adapt` (161 items): grammar chunks, Portuguese idioms, street talk, politeness forms. The meaning transfers, but the target language writes its own natural phrase for the same concept (e.g. «estar a + infinitivo» → English «-ing»). The scene and image stay when the new sentence keeps the situation.
  - `no` (23 items): Portugal-only (NIF, Loja do Cidadão, bica, francesinha, AIMA…). Skipped; the target language can add its own local deck instead.
- **English as a target is almost free:** the pivot already is the English card (`pivot.word`, `pivot.sentence`) with its Arabic meaning. Only `adapt` items need a human look.
- **Other targets** (German…): a translation job takes the pivot + scene + `grammar` (tense/person) and writes `tl`, `example.tl`, `highlight` in the target language, keeping `concept`, deck, topic, `priority`, `target`, Arabic meanings and image key. Its output goes through the same import checks and an admin review before publishing. Conjugated forms follow that language's verified table, as for Portuguese.
- Levels are re-checked per language (a word that is A1 in Portuguese may be A2 elsewhere), but the concept ids and decks stay, so progress reports can compare languages.
- This section sets the data shape only. The English and German builds get their own plan when they start.

---

## 12. Tasks for Cursor

One task per session, in order, tests included, stop at "Done when". Prompt for each task:

> Read docs/az-talkie-v2/21-vocab-levels.md (whole), 20-work-deck-tab.md, 17-item-weights.md, 16-practice-engine.md §2.2, 12-custom-decks.md, 00-decisions.md §2 §5 and AGENTS.md. Implement task **L-x only**. Reuse the work-deck code (official deck `tab`, sentence card, priority score, image page); do not write a second version of any of them. The user id always comes from the session helper. Only `/api/v2/answers` writes item state. Never write Portuguese or Arabic content yourself; it comes from the JSON files or from Omar. Read learner-facing text by the UI language key, never a hard-coded `ar`. Write the tests the task asks for. Stop when "Done when" is met and list the files you changed.

**L0 · Docs**
- Copy this doc into `docs/az-talkie-v2/21-vocab-levels.md`; add the `levels` tab to `12` §2.7; mark `20` §2.3 "10 new a day" and `12` §2.6 per-deck caps as replaced by §4; add a line to `00` §5.
- Done when: docs updated, nothing else changed.

**L1 · Import**
- One-command import of the three files: topics, 278 official decks (`tab: levels`, `level`, `topic_id`, orders, `item_ids`), items with exact matching, `codes` and `image` stored, idempotent; import report (matches, near matches, conjugation flags).
- Tests: a matched item keeps the core item's authored values and its sentence lives on the deck list; re-run creates no duplicates; a highlight not in its sentence fails naming the item; every item belongs to exactly one deck; `en` meanings are stored.
- Done when: admin shows A1 68 decks, A2 90, B1 120 and the report.

**L2 · Weights**
- Extend the weight job to these items.
- Done when: each level's top 20 in admin are essential items.

**U1 · One daily budget** (before L3; touches lessons, work deck and levels)
- §4: pace setting, one budget, source order, shrink rule, return-after-break, the work deck's own 10/day removed (its intensive ladder stays).
- Tests:
  - normal pace with a lesson of 8 items and nothing picked: the levels path adds 0 new cards that day;
  - no lesson: the path adds up to 8;
  - due at 1.6 × normal: automatic new = half; at 2.1 ×: 0;
  - cards picked in deck study are counted first and are never blocked;
  - after 4 days away: no automatic new until the backlog is cleared, backlog spread over ≤ 3 days, highest scores first;
  - the work deck never adds more than its share of the one budget.
- Done when: Omar's admin learner view shows one budget per day and which sources used it.

**L3 · Path and tab**
- §5 and §9: starting level, topic → deck order, the 80%-at-stage-2 unlock, skip of already-learned items, the tab layout.
- Tests: day 1 on A1 gives cards from `a1.g01.d1` only; `d2` opens only when 80% of `d1` is at stage 2; an item «افتكرتها» from lessons is never new; choosing B1 starts at `b1.g01.d1`; a locked deck can be opened for study.
- Done when: Omar opens «المستويات», picks A1, and his first new card is from «تحيات».

**U2 · Deck screen, daily review, deck study, browse, continue**
- §6.0: the choice screen and deck states (`none`, `browsing`, `studying`, `paused`) on `v2_user_decks`; §6.1–6.5: one «مراجعة النهارده» across all decks that only takes new cards from `studying` decks and the other sources, «ذاكر» with early review and the cost line, «تصفّح» with «ضيفه للمذاكرة», «وقّف المذاكرة», «كمّل من حيث وقفت» + last 3 decks.
- Tests:
  - first open of an unstarted deck shows the choice screen; a `studying` deck reopens on «كمّل المذاكرة»;
  - a `browsing` deck adds nothing to the daily review and writes no item state;
  - a `studying` deck's unlearned cards appear as new cards in the next days' reviews, ahead of the path, within the budget;
  - two `studying` decks share new cards oldest-started first;
  - `paused` keeps due reviews of learned items and drops its new cards;
  - a path deck becomes `studying` without the screen;
  - the daily review ranks due cards from lessons, work and levels in one list; an early correct review moves the interval half a step; the cost line appears only past the budget and never blocks; «ضيفه للمذاكرة» adds one card only; the pinned card opens the last deck at the next unseen card.
- Done when: Omar studies «العفش» on its own past his budget, sees the cost line, continues, and tomorrow's daily review shows those cards with fewer automatic new ones.

**U3 · Sessions end (bug fix, urgent)**
- §6.2.1 for deck study, «راجع بدري» and «مراجعة النهارده».
- Tests:
  - a deck of 10 new cards, all answered right → the session shows exactly 10 cards and ends on the summary screen;
  - one card wrong twice → shown 2 times, then leaves the session and is due tomorrow; no card is shown more than 3 times;
  - learned, not-due cards are never in a deck session unless «راجع بدري» is tapped;
  - reopening a finished deck the same day shows «مفيش حاجة تتذاكر دلوقتي», not the cards;
  - «راجع بدري» shows each card once, ends, uses no new-card budget;
  - the daily review ends after its queue is empty.
- Done when: Omar finishes a level deck on his phone, lands on the summary screen, taps «تمام», and reopening the deck doesn't restart it.

**L4 · Card**
- §7 on the existing sentence card.
- Tests: «Ela apanhou o autocarro às oito.» shows «apanhou = هي · ماضٍ»; a verb unknown to the table shows the line only; an understand item never gets the blank; the `en` key shows English meanings.
- Done when: Omar reviews five A1 cards on his phone and each back is right.

**X0 · English base for every flashcard** (can run any time after L1)
- §8.1: store `concept`, `transfer`, `pivot` and `meaning.en` on items from the levels files; for older sources (work deck, lesson items, official themed decks) without `meaning.en` or an English example, a one-time backfill job writes them with a cheap model from the Portuguese + Arabic, marks them `en_status: draft`, and lists them in admin for approval. Concept ids for those items come from the approved English meaning, unique across everything.
- Tests: an item with `meaning.en` is never sent to the model; re-running the backfill skips approved items; two items with the same English meaning get different concept ids; an import of a new deck without `meaning.en` fails naming the items.
- Done when: admin shows 0 flashcard items without an English base, and the backfilled ones are approved by Omar.

**L5 · Image library**
- §8.2–8.3: keys `scene.<concept>`, prompts from style + palette + scene, the picker (deck / topic / level / all missing), the three per-level buttons with a server-side job (progress, stop / continue, retry failed, cost and time estimate), the library grid with link, «مستخدمة في», filters, regenerate / edit scene / flag / upload, automatic reuse on import, the key → URL export.
- Tests (stub model): no spec-writing model call; palettes rotate; ready keys never regenerate; N counts only keys without a ready image in the picked scope; importing a second deck that shares a concept reuses the image at zero cost; regenerating a key updates every card that uses it; the export lists every ready key with its URL.
  - per-level job: closing the page doesn't stop it; a second press while it runs is refused; stop then continue resumes without regenerating finished keys; keys are processed in topic → deck → item order; a failed key is retried once and then listed.
- Done when: Omar presses «ولّد كل صور A1», closes the page, comes back later, the row shows 690 of 690 (or the failed ones listed), and the library shows each image with its link and the decks using it.

**L6 · Audio**
- §8.4, per language keys.
- Done when: every A1 card plays its sentence and its word.
