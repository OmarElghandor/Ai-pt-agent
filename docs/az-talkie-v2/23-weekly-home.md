# 23 · Lessons and review by week, week progress and deck tiles on home

Status: plan, 2026-12-15 (rev. 2: 6 + 1 weeks, light day, `seq`). App: **az-talkie** (A-Z Talkie). Author: Omar + Claude. Implementation: Cursor.
Design reference: Stitch export 30 («الكروت» grouped by «الأسبوع ١ · ٧ أيام», deck tiles with a day badge, picture, `title_tl`, `title_ar`, card count and a bar). We use that layout **on home**, not in the flashcards module.

Read first: `13-step-progress.md` (home hero, shared day-step list), `16-practice-engine.md` (§3 window, §5 review builder, §6 stages, §10 home), `17-item-weights.md` §8.3 and §9.1 (what "learned" means, «بتقولها · بتفهمها»), `11-profile-progress.md` §3 and §7, `00-decisions.md` §1 (story day closes each week) and §5 (situation decks), `AGENTS.md`.

**Out of scope, unchanged:** the flashcards module («الكروت»: its tabs, decks, sessions, levels, daily budget). Home links into it; nothing inside it changes (except removing the temporary Stitch week grid from «الدروس» so weeks live only on home).

No code in this document by design.

---

## 1. The feature in one paragraph

The course is shown **week by week**. A week is 6 lesson days plus 1 light day (the story day, the week's rest). Home shows the current week open: its days, how many of its words the learner has **studied** and **mastered**, the **situation decks** of its lessons (one tile per lesson day, opening the existing deck), and a **«مراجعة الأسبوع»** session that reviews the whole week. Past weeks are folded with their counts; the next week is folded and locked.

---

## 2. What a week is (rev. 2026-12-15: 6 study days + 1 light day)

Decided by Omar, 2026-12-15:
- **A week = 6 lesson days + 1 light day = 7 days.**
- **The light day is the story day.** No new words that day: the week's story and «مراجعة الأسبوع» (§7) only. It's the week's rest. Week 4's light day has no story (review only).
- **Streak:** the light day never breaks the streak, never adds to it, and never uses one of the 2 grace days of the week (`11` §7.2), whether the learner opens the app or not.

### 2.1 Study order (`seq`), without renumbering days

Phase 1 day ids stay. Unlocking, "current day", the review window (`16` §3) and the path all follow `seq`, not the day id. The learner sees **«Dia {seq}»**. Admin shows both («seq 30 · day 28»).

| Week | Lesson days (day ids, in order) | Light day |
|---|---|---|
| 1 | 1–6 | story 7 |
| 2 | 8–13 | story 14 |
| 3 | 15–20 | story 21 |
| 4 | 22–27 | **light day 221** (no story): «مراجعة الأسبوع» only |
| 5 | 28, 30, 31, 32, 33, 34 | story 29 |
| 6 | 35, 36, 37, 39, 40, 41 | story 38 |
| 7 | 42, 43, 44, 45, 47, 48 | story 46 |
| 8 | 49, 50, 51, 52, 53, 54 | story 55 |
| — | test day 56, after week 8, alone (end of A1) | |

- `seq` for phase 1 runs 1–57 (56 plan days + week 4's light day 221). Day 221 has `seq` immediately after day 27. The test day is seq 57.
- Phase 2 then starts at week 9, 6 + story.
- A story only moves **later**, never earlier.

### 2.2 What the week holds

- The header shows «الأسبوع ٥ · ٧ أيام · Dia 29–35» (seq numbers).
- **Week items** = the core items introduced on the week's lesson days. Light days add no items. Function words have no card and are not counted (`00` §5).
- The learner's **current week** = the week of the current day (the first `seq` that isn't `completed`).
- Weeks and `seq` come from the plan through **one shared function** (next to the shared day-step list of `13` §3). No screen computes them itself.

---

## 3. Week progress: studied and mastered

Two counts per week, from `v2_item_state` stages (`16` §6), over the week's items:

| Count | Label | Counts an item when |
|---|---|---|
| **studied** | «درستها» | stage ≥ 2 **راجعتها** |
| **mastered** | «اتحفظت» | produce: stage 4 **اتحفظت** · understand: learned as `17` §8.3 (stage 2 held ≥ 21 days) |

- Mastered ≤ studied ≤ total. Stage 1 is not studied. Counts, **not percentages**. Custom / level-deck words are not counted.
- Shown as «٣٨ كلمة · درستها ٢٤ · اتحفظت ٦» and one bar with two fills (mastered dark, studied light).
- Source: `weeks` on `GET /api/v2/me/summary` (`lib/v2/progress/weekCounts.ts`), same 60-second cache.

---

## 4. Home layout

Top to bottom. Existing pieces stay as they are.

1. **Hero** (today's lesson, `13` §5): unchanged shape; on a light day shows «يوم راحة» with optional story + «مراجعة الأسبوع».
2. **«مراجعة النهارده»** card (`16` §10 / `21-daily-review.md`): unchanged, except replaced when weekly review is taken that day.
3. **Weeks list (new):** current week open (header, progress, days row, deck tiles, «مراجعة الأسبوع»); past weeks folded; next week folded and locked. **Replaces PathRoadmap** on home.
4. The footer stays as it is today.

Deck tiles live on home only — not in the flashcards «الدروس» tab.

---

## 5. Deck tiles: lesson decks on home

- One tile per lesson day of the week. Card counts come through **one resolver** (`lessonDayDeckCards`) so the source can later switch from situation decks to level sentence cards without UI changes. Today the resolver returns the situation deck (`day:{n}`).
- Tile: day badge (**seq**), picture, `title_tl`, `title_ar`, «N كارت», two-fill bar. No percentages.
- States follow lesson progress. Tap opens the existing deck screen. Light days get no deck tile.
- Week verbs: extra tile «الأفعال · الأسبوع N» → `/cards?tab=verbs` (unfiltered if no week filter yet).

---

## 6. Summary block `weeks`

On `GET /api/v2/me/summary`: current / past / next week, studied/mastered, per lesson-day deck rows, `week_review`, optional `replaces_daily`. Indexed reads only.

---

## 7. «مراجعة الأسبوع» (weekly review)

- Window = the week's lesson days (via existing review builder; `kind: week`).
- Opens when the week's last lesson day is completed (on the light day). Does not block the next week.
- ~15 minutes / 3 rounds; replaces «مراجعة النهارده» that local day.
- End screen: before → after week counts. Round 1 counts for streak on a normal day; on the light day streak is unchanged.
- Repeatable for past weeks.

---

## 8. What doesn't change

- Flashcards study/browse sessions, levels, daily budget.
- Daily review window (`16` §3), except it uses `seq` order and skips light days, and except replacement by weekly review.
- Lesson unlocking rate (one new day per local day) — next day follows `seq`, not `day + 1`.
- Hero station logic (`13`), aside from the light-day rest presentation.

---

## 9. Tasks

**W0 · Docs** — this file; pointers in `00` §1 and `16` §10.

**W1 · Study order, weeks and the light day** — `seq`, `week`, `kind: light`; shared study-order helpers; unlock / current day / review window / «Dia {seq}»; light-day streak rule.

**W2 · Summary block `weeks`** — studied / mastered; deck resolver abstraction.

**W3 · Home weeks list and deck tiles** — replace PathRoadmap; strip week grid from CardsHome.

**W4 · «مراجعة الأسبوع»** — week window, replace daily, end counts, streak, light day.
