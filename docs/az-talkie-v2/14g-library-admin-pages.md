# 14g · Library admin pages (layout and behaviour)

Status: plan, 2026-11-30. Author: Omar + Claude. Implementation: Cursor.

Companion to `14d-library-admin.md` (stages and rules) and `14e` / `14f`. This file is the page-level plan: what each admin screen shows, where, and how it behaves. Where it disagrees with `14d` §2 about layout, **this file wins**; the stage rules in `14d` §1 stay.

Voice ids come only from env (`.env.library.example`), so every voice screen here is read-only for ids.

No code in this document by design.

---

## 0. Shared shell

- Lives inside the existing `/v2-admin` layout and guard. Desktop-first (1280–1440), still usable at 768.
- RTL chrome, Egyptian UI text; Portuguese content LTR in the target font (`--font-v2-target`).
- Theme tokens only. Status colours: done = success, running = primary, stale / missing = attention, failed = danger (system errors only).
- Library sub-nav (tabs under the admin header): **الحلقات** · **الأصوات** (badge: N missing) · **اللحظات** · **التكلفة**.
- Every paid action shows its estimate before it runs and runs as a background job; buttons for a stage are disabled while its job runs, with inline progress.
- Loading: skeleton rows. Errors: inline card with the message and "حاول تاني".

---

## 1. Episodes list — `/v2-admin/library`

**Header**
- Title "المكتبة · الحلقات" and counts: "٢٦ حلقة · ٣ منشورة".
- Actions: "استورد من الملفات" (import briefs), "حلقة جديدة", and a quiet "التكلفة" link.

**Summary strip** (four clickable cards that set the stage filter):
- محتاجة مراجعة · مستنية أصوات · جاهزة للنشر · منشورة — each with its count.

**Filter bar**
- Search (ar / tl title, slug), format select, level select, stage select, voices select (كل الأصوات موجودة / ناقص أصوات).

**Table, grouped by level** (collapsible group headers: "سهل جداً · ٥"):

| Column | Content |
|---|---|
| ⠿ | drag handle (reorder inside the level only) |
| # | episode number |
| العنوان | ar title, tl title under it in small target font |
| الشكل | format icon + label |
| العرض | layout chip: stage / transcript |
| المراحل | 8 small dots in stage order, coloured by status; amber ring = stale; hover shows the stage name and status |
| تحذيرات | count, amber when > 0 |
| الأصوات | ✓ or "ناقص ٢" in amber (hover lists the missing keys) |
| التكلفة | total so far |
| آخر تعديل | relative time |
| ⋯ | open · preview · duplicate brief · hide / unhide |

- Row click opens the episode page.
- Empty state: "مفيش حلقات لسه" + "استورد من الملفات".
- Import result appears as a toast: "اتعمل ٢٦ · اتساب ٠ (متعدّل)".

---

## 2. Episode page — `/v2-admin/library/[slug]`

### 2.1 Layout

- **Header bar** (sticky): back to list · "09 · مكالمة مع صاحب الشقة" · format chip · level "متوسط (المقاس: متوسط)" · layout chip · status pill (مسودة / منشورة / مخفية) · actions **معاينة** (opens the learner player in preview mode, stage or transcript by layout) and **انشر** / **اخفي** (disabled with a tooltip listing what's missing).
- **Stage stepper** under the header (sticky): البريف · السكريبت · الكلمات · المراجعة · الأصوات · الصوت · الصور · النشر. Each step shows its status icon; stale shows an amber dot. Clicking scrolls to the section.
- **Two columns:** the main column (sections, ~70%) and a **side rail** (~30%, sticky) on the start side.

### 2.2 Side rail

- **الشخصيات:** each cast member: avatar or initial in their accent colour, name, role, voice key, voice status (✓ / ناقص).
- **أرقام:** target and measured level, line count, estimated length, characters for audio, cost so far (text / audio / images).
- **التحذيرات:** grouped list (script, moments, human-speech, level); each item jumps to its line.
- **الشغل الجاري:** running and failed jobs with retry.
- **السجل:** last 10 actions (who, what, when).

### 2.3 Sections (main column)

**a. البريف**
- Form in two columns: slug (locked after save), format (select; changing it re-fills the beat template after a confirm), type and layout (derived, read-only), target level, setup (`intro_eg`), places, linked episode.
- **Cast table:** role · voice key (select from the registry, filtered by gender) · learner flag · accent (auto, editable).
- **Beats:** ordered list, drag to reorder, add / remove; pre-filled from the format template.
- **Real moments:** rows with direction select (يسأل / يتسأل / يسمع / –), Egyptian text, optional `must_say`; "من البنك" opens the moment bank filtered by the episode's place; counter "٣ من ٣ مطلوبين".
- Footer: حفظ · **اعتمد البريف** (disabled under the moment minimum). Editing after approval asks once and marks Script stale.

**b. السكريبت**
- Empty state: button "ولّد السكريبت" with the estimate in a small line under it.
- **Line list** (the main working view), one row per line:
  - number · speaker chip in the accent colour · beat number · moment tag (if any) · delivery chip (if not neutral) · cut / backchannel icons;
  - tl (target font, LTR) with `tl_f` under it when different; ar under that;
  - a ☆ to set this line as `hook_line` (one at a time);
  - row actions on hover: تعديل (inline edit of tl / tl_f / ar / speaker / delivery), اكتب السطر ده تاني (with an optional instruction field), اسمع (browser speech preview);
  - inline amber warning text under the row when it has one.
- Language notes (14c §2) appear as note rows between lines, editable.
- Section toolbar: "اكتب اللحظة دي تاني" (choose a moment), "ولّد السكريبت كله تاني" (confirm, shows what goes stale), filter "السطور اللي فيها تحذيرات".
- Collapsed "الناتج الخام" box when the last run had a fatal problem.

**c. الكلمات**
- Button "حلّل الكلمات".
- Each line shown as token chips; flagged chips amber.
- Click a chip → small popover: lemma, POS, meaning in context, tense/person, `say`, chunk; edit fields; merge with next / split chunk; ★ star for word chips (max ~5 per episode, counter shown).
- Hand-edited chips have a small dot.

**d. المراجعة**
- **Level box:** target vs measured with the score parts as small bars; "اقبل المستوى المقاس".
- **Moments coverage:** each moment ✓ with line numbers, or "ناقصة" with a "اكتبها تاني" shortcut.
- **Read mode:** the script as the learner will see it (bubbles or stage captions by layout), with browser-speech playback to check rhythm.
- Button **اعتمد المراجعة**; a later edit reopens review for the edited lines only (shown in the list).

**e. الأصوات**
- Cast table: name · role · voice key · env key name (with copy) · status ✓ / ناقص · settings (read-only) · speed for this level.
- Banner when anything is missing: "ناقص في `.env.local`: LIBRARY_VOICE_CARLOS، LIBRARY_VOICE_YASSIN — ضيفهم واعمل restart".
- Pool voices assigned automatically; a select lets Omar swap to another unused pool voice of the same gender.
- Test play per voice appears once ElevenLabs is set (cached sample).

**f. الصوت**
- **Blocked state** (any voice missing or no API key): the banner from (e), and the build button disabled.
- **Estimate card:** characters (new / changed / unchanged), estimated credits, monthly cap used and left. Button **احسب التكلفة**, then **ابني الصوت**.
- **Line list** with per-line status (جاهز / متغير / بيتعمل / فشل), play, a thin waveform with token boundaries, "ابني السطر ده تاني" with its cost.
- **Full preview player** at the top of the section once stitched (the real learner player in preview mode).
- Failure: the failed line is highlighted with the error and retry; earlier lines stay.

**g. الصور**
- Stage layout: two **portrait** cards (one per main speaker). Transcript layout: 1–3 **scene** cards.
- Each card: preview or placeholder, status, the code-built spec (expandable, editable), generate / regenerate / upload; estimate first.

**h. النشر**
- Checklist with ✓ / ✗ and a jump link for each: البريف معتمد · المراجعة معتمدة · كل الأصوات موجودة · الصوت جاهز ومفيش سطور متغيرة · (الصور اختيارية).
- **انشر** / **انشر النسخة الجديدة** / **اخفي**. A published episode being edited shows a top banner "بتعدّل نسخة جديدة — المنشور لسه زي ما هو".

---

## 3. Voices — `/v2-admin/library/voices`

- Banner: "الـ IDs بتتقرا من `.env.local`. بعد أي تعديل اعمل restart."
- Filter: الكل / الناقص بس.
- Tables grouped: الطالب (yassin, learner_f) · الشخصيات · المذيعين والمدرّسة (ines, nour, duarte, teresa) · الراوي · الـ pool.
- Columns: key · مين · النوع · env key name (copy) · الحالة ✓ / ناقص · مستخدم في N حلقة (click → filtered list) · الإعدادات (stability, similarity, style, read-only here; edited in `voices.json`).
- Global box: model, output format, monthly cap, speeds per level — values shown from env, missing ones amber.
- Later (with ElevenLabs): "اسمع العينة" per voice and approve / reject.

---

## 4. Moment bank — `/v2-admin/library/moments`

- Tabs by place (cafe, padaria, supermarket, gym, phone_call, …).
- Rows: Egyptian text · `must_say` (optional) · used in N episodes · archive.
- "لحظة جديدة" inline row at the top of the tab. Archived moments are hidden by default (toggle to show).

---

## 5. Cost — `/v2-admin/library/cost`

- Month selector.
- ElevenLabs cap bar (characters used / cap).
- Daily bars for the month: Claude (script, tokens, rewrites), ElevenLabs, images.
- Table per episode: text cost, audio cost, image cost, total; sortable.

---

## 6. Tasks for Cursor

These are the UI for the phases already planned (catalog epic Phases 1, 2 and 4). Build them in this order, one commit each:

- **AP1** Shell, sub-nav, episodes list (§0, §1) with import, filters, grouping, reorder, summary strip.
- **AP2** Episode page frame: header, stepper, side rail, Brief section (§2.1–2.3a).
- **AP3** Script and Tokens sections (§2.3b–c).
- **AP4** Review and Voices sections, Voices page (§2.3d–e, §3).
- **AP5** Audio, Images and Publish sections (§2.3f–h) — Audio stays in the blocked state until env is filled.
- **AP6** Moment bank and Cost pages (§4, §5).

Each: tests for the states named in its sections (empty, running, failed, stale, blocked), and a "Done when" of Omar doing the matching steps for episode 09 in the browser.
