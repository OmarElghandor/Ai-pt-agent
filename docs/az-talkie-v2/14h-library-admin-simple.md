# 14h · Library admin, simple version

Status: decided 2026-12-01. Author: Omar + Claude. Implementation: Cursor.

**This file replaces `14g` (admin pages) and the admin UI parts of `14d` §2.** The full stage pipeline was too complex to use. What stays from `14d`, `14e`, `14f`: the data shapes, the generation rules (script, tokens, audio, images), the checks, the env voices. What goes: the stage stepper, approvals, per-line rewrite, token hand-edits, the voices / moments / cost pages, the side rail.

No code in this document by design.

---

## 1. Two pages only

### 1.1 List — `/v2-admin/library`

- A simple table: number · title (ar / tl) · format · level · status (مسودة / فيه درس / منشور) · voices (✓ or "ناقص N") · last generated.
- Button "استورد من الملفات" (imports the brief files once; skips briefs already in the DB).
- Row click → episode page. Nothing else.

### 1.2 Episode — `/v2-admin/library/[slug]`

Top to bottom:

1. **Title line:** number, title, format, level, and a "معاينة" link (opens the learner player; works once a lesson exists).
2. **Text area** (full width, tall, monospace), pre-loaded with the episode's brief as pretty JSON: format, level, setup, cast (role → voice key), beats, moments (direction, text, must_say), notes, linked episode. Omar edits it freely.
   - Saved with "حفظ" or automatically before any generation.
   - Validated on save; an invalid brief shows one red line under the text area with the problem ("cast[1].voice: مش موجود في الأصوات") and nothing is generated.
   - A small "رجّع للأصل" link reloads the brief from its file.
3. **Voices line** under the text area: "الأصوات: carlos ✓ · yassin ✗ (LIBRARY_VOICE_YASSIN)". Read from env, no editing.
4. **Two buttons:**
   - **ولّد الدرس** — runs the whole chain in one background job: script → tokens → audio (§2).
   - **ولّد الصور** — runs the image job (§3).
   Each button shows a spinner and a one-line progress text while running ("بيكتب السكريبت…", "بيحلل الكلمات…", "بيعمل الصوت ١٢ من ٣٤…") and is disabled while its job runs.
5. **Result box** (after the first generation):
   - the script, read-only, as a simple list: speaker · tl · ar (and `tl_f` when different);
   - warnings as a short amber list (from the checks in `14` §2.6, `14e` §4.4, `14c` §2), information only, never blocking;
   - the hook line marked with ★;
   - an audio player for the stitched file when audio exists;
   - the images as thumbnails when they exist;
   - cost of the last run (text / audio / images).
6. **انشر / اخفي** switch at the bottom. Publishing needs a script and audio; if audio is missing, the switch is disabled with the reason.

That's the whole admin.

---

## 2. "ولّد الدرس" — what it does

One job, steps in order, each from `14d` / `14e` rules:

1. Save and validate the brief.
2. **Script:** one model call (`LIBRARY_SCRIPT_MODEL`) with the brief, the format beat template (`14e` §2.1), the level row (`14e` §5), the human-speech rules (`14e` §4.1), notes rule (`14c` §2). Output: lines (speaker, tl, tl_f, ar, beat, moment, delivery, cut, backchannel), notes, hook_line. One retry on a fatal (no parse, under 15 lines, unknown speaker). Checks → warnings.
3. **Tokens:** one call (`LIBRARY_TOKENS_MODEL`); conjugation-table flags; `say` by code; the model also marks up to 5 key words (`key: true`) for the word chips (`14f` §4), replacing manual starring.
4. **Audio** (ElevenLabs, `14` §2.7, `14e` §4.3): only if every cast voice and `ELEVENLABS_API_KEY` are set. Otherwise the job ends here with "اتعمل السكريبت والكلمات — الصوت مستني: LIBRARY_VOICE_YASSIN". Pressing the button again later re-runs only what's needed (see below).
5. Save everything as the episode's current version; status becomes "فيه درس".

**Regeneration rules (automatic, no extra buttons):**
- If the brief changed since the last script → the whole chain runs again (a confirm asks first: "هيكتب السكريبت من جديد").
- If the brief didn't change and only audio is missing or incomplete → it skips script and tokens and builds only the missing audio lines.
- Audio lines whose text, voice and settings didn't change are never regenerated (cost guard from `14` §2.7 stays, including the monthly cap; hitting the cap stops with a clear message).

## 3. "ولّد الصور"

- Builds the image manifest from the episode: two portraits for stage layout (`14f` §5), 1–3 scenes for transcript layout, one cover for podcasts that need it.
- Specs are built by code from the brief and the script; generation, QA and Cloudinary through the existing image pipeline.
- Only missing images are generated; a small "اعمل الصور من جديد" link under the thumbnails regenerates all (with confirm).
- Works only after a script exists (the button is disabled before).

---

## 4. Data

No change from `14` §3 / `14d` §3 except: `starred tokens` → `key` set by the model; no review/approval fields; one `current` version plus `published` version per episode (publishing copies current → published).

---

## 5. Cursor prompt

> Read docs/az-talkie-v2/14h-library-admin-simple.md (whole; it replaces 14g and the admin UI of 14d §2), then 14-library.md §2.6–2.7, 14d §3–4, 14e §2.1, §4, §5, 14f §4–5, and AGENTS.md. Remove or hide any admin UI already built for the stage stepper, approvals, per-line rewrite, token editing, voices/moments/cost pages; keep the underlying modules (script, tokens, audio, images, voice registry from env) and reuse them. Build the two pages in §1 and the two jobs in §2–§3. Tests (stubbed model and ElevenLabs): invalid brief generates nothing; a missing voice stops after tokens without calling ElevenLabs; pressing again with the same brief builds only missing audio; a changed brief regenerates the script after confirm; unchanged audio lines are never rebuilt; publish is disabled without audio. Commit locally, don't push. Done when Omar opens episode 09, edits one beat in the text area, presses "ولّد الدرس" and sees the script with warnings, then (after filling the env) presses it again and gets audio, then "ولّد الصور" gives two portraits, then publishes it and it plays on his phone.
