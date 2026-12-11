# 22 · Image generation with MAI-Image-2.7-Flash

Status: decided 2026-12-10. Author: Omar + Claude. Implementation: Cursor.

Read first: `21-vocab-levels.md` §8, `19-image-kinds-themes.md`, `00-decisions.md` §10, `12-custom-decks.md` §2.10.
Where this document disagrees with `21` §8.3 about how a generation run works (retry, concurrency, budget), **this document wins**.

No code in this document by design.

---

## 1. Why

- The current model costs about $0.04–0.05 per image. The 2,790 level flashcards would cost about $110–140.
- Omar tested MAI-Image-2.7-Flash with a real level-card prompt. The result matched the scene, the ink + watercolour style and the palette, with no text. It costs about $0.01 per image, so about $30 for all levels.
- Lessons and flashcards teach many of the same words. Today each would get its own picture. One picture per meaning is cheaper and keeps the app consistent.

## 2. What we're building

1. **One image model setting** for level flashcards (and, later, anything else that chooses it): MAI-Image-2.7-Flash through Vercel AI Gateway.
2. **An admin page** that generates images one after another **in the background, on production**. It keeps going when the admin closes the tab, and survives a deploy.
3. **A budget guard**: if real spend goes more than **20% above the expected spend**, generation stops by itself.
4. **No automatic retries.** Every failure goes to one list in the database. Omar regenerates the whole list later, in one click.
5. **The lesson style**, not a separate flashcard style (§5).
6. **Lesson ↔ flashcard mapping**: a lesson word uses the flashcard image for the same meaning instead of generating its own (§8).

## 3. Model setting

- Provider: Vercel AI Gateway. Model id: `microsoft/mai-image-2.7-flash`. The key lives in the existing env secrets, never in the database or the client.
- Settings come from env, shown read-only on the admin page:
  - `LEVEL_IMAGE_PROVIDER` = `vercel-gateway`
  - `LEVEL_IMAGE_MODEL` = `microsoft/mai-image-2.7-flash`
  - `LEVEL_IMAGE_EXPECTED_COST` = expected dollars per image (set from the G0 measurement, start at 0.011)
  - `LEVEL_IMAGE_BUDGET_MARGIN` = 0.20
  - `LEVEL_IMAGE_CONCURRENCY` = 2
- The provider sits behind one small adapter ("generate one image from prompt + optional reference image + size → image bytes + cost"). Changing model later is an env change, not a rewrite.
- Lessons and custom decks keep their own model settings for now. Moving them to MAI is a separate decision after the level run.
- Sizes: `object` 1:1. `scene` and `action` on a flashcard are 1:1 too (one card size). If 4:3 is needed later, use the nearest size the model supports; G0 checks which ones it accepts.

## 4. Cost per image is measured, not guessed

The model charges per token, so the exact price per image is only known after calling it.

- Every call records its real cost: from the gateway's reported cost if it gives one, otherwise from the returned token counts × the model price.
- The cost is saved on the image row (`v2_images.cost`) and added to the run's total.
- G0 measures 20 images (mix of objects and scenes) and Omar sets `LEVEL_IMAGE_EXPECTED_COST` from the average.

## 5. Style: the same as lessons

Flashcard images use the lesson image rules from `19`. The level `image.style` and `palettes` in the vocab JSON files are no longer used for prompts.

- **Base (all kinds)** from `19` §3.
- **`object`** (concrete nouns): base + object add-on. The thing alone, 55–65% of the frame, white watercolour paper, soft shadow, no people, no hands, no background. The object style anchor (`style-anchor-object.png`) is attached as a reference image.
- **`action`** (verbs, adjectives with a person) and **`scene`** (everything else): base + scene/action add-on + the theme line from `image-themes.json` (`19` §4).
- **No recurring cast** on flashcards. People are anonymous adults, as in custom decks (`12` §2.10). The cast reference sheets are for lessons only.
- **Themes on flashcards:** picked at random when missing, saved on the item so a regenerate keeps it. Two cards next to each other in a deck never share a theme.
- The `must_avoid` list and the Haiku QA from `19` §6 apply unchanged.

### 5.1 Content needed (Claude, not Cursor)

Each item in `content/v2/vocab/pt-PT.vocab-groups.*.json` gets:
- `example.image.kind`: `object`, `action` or `scene`.
- For `object`: `example.image.subject` (what to draw, in English, e.g. "one whole orange with a small green leaf on the stem").
- The existing `scene` stays for `action` and `scene`.

Claude prepares these files; Cursor only reads them. Until they exist, code falls back to `19` §2 defaults (noun → object with the English meaning as subject; verb → action; the rest → scene).

## 6. Image keys

- `object` items use the shared key **`word.<concept>`**, the same key space as lesson word images and custom decks. One orange picture for the whole app.
- `action` and `scene` items keep **`scene.<concept>`** (`21` §8.2).
- Before any generation, a key that is already `ready` is reused for free and counted as "reused" on the page.

## 7. The admin page

`/v2-admin` → الصور → **«توليد الصور»**.

### 7.1 Before a run

- Picker: one level, one topic, one deck, or "all missing".
- Counts for the choice: total items · already ready (reused) · covered by a lesson image through the mapping (§8) · **to generate** · already in the failures list.
- Expected cost = to generate × `LEVEL_IMAGE_EXPECTED_COST`, and the stop line (expected × 1.2).
- Button «ابدأ التوليد (N صورة · ≈ $X)», with one confirmation.
- Only one run at a time. While a run is active, the start button is disabled and shows the active run.

### 7.2 During a run

- Progress: done / total, generated · reused · failed, spent so far vs expected so far, estimated time left.
- Order: topic → deck → item, so a whole deck is finished before the next one starts.
- Buttons: «وقّف» (pause after the current images finish) and «كمّل».
- The page reads progress from the database (polling). Closing it changes nothing.

### 7.3 After a run

- A summary line per run: when, who started it, counts, real cost, and why it ended (finished · paused by admin · **stopped by budget**).
- Run history kept in the database.

## 8. Lesson ↔ flashcard mapping

Goal: a lesson word that has the same meaning as a flashcard uses that flashcard's image. No second picture is generated.

### 8.1 What gets mapped

- Lesson **words** (`object`) and **verbs** (`action`) in `content/v2/plan/pt-PT.core-items.json`.
- Lesson **phrases** (`scene` with two cast members) are **never** mapped. They depend on the lesson moment and the cast.

### 8.2 How the map is built

A script (run from admin or the command line) builds `content/v2/image-map.json`, one row per lesson item:
- lesson item id · flashcard item id · shared image key · match type (`exact`: same Portuguese word and same English meaning; `meaning`: same concept, different form) · status (`auto` · `approved` · `rejected`).
- `exact` matches become `auto` and are used right away.
- `meaning` matches wait for Omar's approval in admin («ربط صور الدروس»): lesson word and its current picture next to the flashcard picture, approve or reject.
- Words with no match are listed so Omar can see what lessons still need their own image.

### 8.3 How lessons use it

When a lesson needs a word image, the lookup order is:
1. a mapped flashcard key (`auto` or `approved`) that is `ready` → use it;
2. the lesson's own key if it's already `ready` → use it;
3. only if neither exists **and the item is not mapped**, generate with the lesson pipeline.

A mapped item whose flashcard image is not ready yet shows the placeholder; it does **not** trigger a lesson generation.

Existing lesson pictures are kept. Admin can replace one with the mapped flashcard picture («استخدم صورة الفلاش كارد») one by one or for a whole day.

## 9. Background generation on production

- A run is a row in `v2_image_runs`. Each image to make is a row in `v2_image_jobs` (run id, key, item ids, kind, built prompt, status `queued` · `working` · `done` · `failed`).
- A worker route, called every minute by Vercel Cron, claims a few queued jobs with a lock, up to `LEVEL_IMAGE_CONCURRENCY` at a time, and stays inside the function time limit. A job stuck in `working` for more than 10 minutes goes back to `queued` once; the second time it goes to the failures list.
- For each job: build the prompt (§5) → call the model → upload to Cloudinary (`public_id` = key) → write `v2_images` (status, URL, cost, `used_by`) → Haiku QA → mark done.
- When a key becomes ready, every flashcard and every mapped lesson item using it shows the picture at once.
- The worker checks the run's state before each claim, so «وقّف» and the budget stop take effect within a minute.

## 10. Budget guard

Checked after every image, on the real cost (§4):

- **Rate check:** spent so far > (images generated so far × expected cost) × 1.2 → stop. Starts after the first 10 images, so one expensive image doesn't stop the run.
- **Total check:** spent so far > the run's expected total × 1.2 → stop, regardless.
- On stop: the run becomes `stopped_budget`, queued jobs stay queued, and the page shows a red line with the numbers (expected per image, real per image, spent, expected). «كمّل» after a budget stop needs a second confirmation and resets the check from that point.
- Extra safety net: a monthly budget on the Vercel AI Gateway key, set by Omar in the Vercel dashboard, a bit above the full run's expected cost.

## 11. Failures: no retry, one list

- **No automatic retry**, for any reason.
- A failure goes to `v2_image_failures`: key, item ids, run id, kind, prompt, model, reason, error message, time, attempt count. Reasons: `provider_error` (API error, timeout, refusal) · `upload_error` · `qa_failed`.
- `qa_failed` keeps the generated picture's link, so Omar can approve it in place («اعتمدها») instead of regenerating.
- Admin tab **«الفاشلة (N)»**: grouped by reason, each row with item, prompt, picture if any, edit prompt, approve, remove from list.
- One button **«ولّد الفاشلة كلها (N · ≈ $X)»**: starts a normal run (§7, §9, §10) with exactly the rows in the list. Each row is tried once in that run. Rows that fail again stay in the list with attempt count + 1.

## 12. Tasks

**G0 · Spike (before anything else)**
- Call MAI-Image-2.7-Flash through the gateway with 20 prompts built from the lesson style: 10 objects with the object anchor attached, 10 scenes/actions with a theme.
- Record per image: cost, time, accepted sizes, whether the reference image is accepted, QA result.
- Done when: Omar has a table and the 20 pictures in admin, and sets `LEVEL_IMAGE_EXPECTED_COST`. If the reference image is not accepted, objects go text-only and Omar decides from the pictures.

**G1 · Provider adapter and settings** (§3, §4)
- Done when: one image can be generated from admin with cost saved on `v2_images`, and the model is changed only through env.

**G2 · Prompt builder with the lesson style** (§5, §6)
- Reuse the lesson style split from `19` (I2) and the themes (I3). Do not write a second style block.
- Tests: an object prompt has nothing about people or settings; a flashcard scene never uses the cast; regenerate keeps the saved theme; object keys are `word.<concept>`.

**G3 · Runs, jobs and the cron worker** (§9)
- Tests: two workers never take the same job; pause stops new claims; a stuck job is requeued once then sent to failures; a ready key is skipped and counted as reused.

**G4 · Budget guard** (§10)
- Tests: the run stops at 21% over on the rate check (after 10 images) and on the total check; no stop below 20%; continue after a budget stop needs the second confirmation.

**G5 · Failures list** (§11)
- Tests: a failed call is not retried; QA failure keeps the link; «ولّد الفاشلة كلها» tries each row once; rows failing again have attempt count 2.

**G6 · Admin page** (§7)
- Done when: Omar starts a run for one A1 deck from production, closes the tab, comes back and sees it finished with the real cost.

**G7 · Lesson mapping** (§8)
- Map script, approval screen, lesson lookup order.
- Tests: phrases are never mapped; a mapped item never triggers a lesson generation; an existing lesson picture is kept until replaced.

**C1 · Content (Claude)** (§5.1): `kind` and `subject` in the three vocab files, after G0 confirms the look.

### Order

G0 → G1 → G2 → G3 → G4 → G5 → G6 → first run: **A1 only** → Omar reviews → C1 if needed → A2 → B1 → G7.

## 13. Cost

| | images | expected | stop line (+20%) |
|---|---|---|---|
| A1 | 690 | ≈ $8 | ≈ $9 |
| A2 | 900 | ≈ $10 | ≈ $12 |
| B1 | 1,200 | ≈ $13 | ≈ $16 |
| All | 2,790 | ≈ $30 | ≈ $36 |

Before reuse and before Haiku QA. Reused keys and mapped lesson words lower the count; QA adds a small amount per image. The real figures come from G0.

## 14. Cursor prompt

> Read docs/az-talkie-v2/22-image-generation-mai.md (whole), 21-vocab-levels.md §8, 19-image-kinds-themes.md, 00-decisions.md §10, 12-custom-decks.md §2.10 and AGENTS.md. Implement task **G-x only**. Reuse the existing image pipeline (Cloudinary upload, v2_images, Haiku QA, the lesson style split and themes); do not write a second version of any of them. Never retry a failed image automatically; failures go to the failures list. Never write Portuguese, Arabic or image subject content yourself; it comes from the JSON files or from Omar. Secrets only from env. Write the tests the task asks for. Stop when "Done when" is met and list the files you changed.
