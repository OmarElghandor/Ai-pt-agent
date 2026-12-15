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

| Week | Lesson days (day ids, in order) | Light / story |
|---|---|---|
| 1 | 1–6 | story 7 |
| 2 | 8–15 | story 16 |
| 3 | 17–22 | story 23 |
| 4 | 24–27, then **light day 221**, then 28–30 | story 31 |
| 5 | 32–39 | story 40 |
| 6 | 41–50 | story 51 |
| 7 | 52–60 | story 61 |
| — | test day 62, after week 7, alone (end of A1) | |

- `seq` for phase 1 runs 1–63 (62 plan days + week 4's light day 221). Day 221 has `seq` immediately after day 27. The test day is seq 63.
- Phase 2 then starts at week 8+, 6 + story.
- Story days: 7, 16, 23, 31, 40, 51, 61. A story only moves **later**, never earlier.
- Weeks 2 and 5–7 are longer than 6 lessons because of picture-card splits (2026-12-15).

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

Top to bottom:

1. **Hero** + PathRoadmap (serpentine week map) — restored; light/story day shows «يوم راحة».
2. **«مراجعة النهارده»** card — unchanged, except replaced when weekly review is taken that day.
3. **«مهام الأسبوع»** — small collapsible card only (counts + today’s lesson + «مراجعة الأسبوع»). No Stitch deck grid on home.
4. The footer stays as it is today.

---

## 4b. Flashcards «المستويات» browse weeks (UI only)

On the **المستويات** tab, path-ordered level decks are grouped into collapsible sections of **6 decks** (`chunkLevelsDecks`). Each section: «الأسبوع N», progress counts + bar on the header, **open by default**. Not curriculum `seq` weeks — browse grouping only. Search keeps a flat filtered grid.

---

## 5. Deck tile cards (resolver)

- Card membership for week/lesson tiles goes through **`lessonDayDeckCards`** so the source can later switch without UI changes. Today it returns the situation deck (`day:{n}`).
- Home does not show the Stitch deck grid; learners open decks from الكروت.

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
