# 24 · SRS and progress counts audit

Status: findings + fix plan, 2026-12-15. App: **az-talkie**. Author: Omar + Claude. Implementation: Cursor.
Checked against repo `Ai-pt-agent` at commit `3edc273` (pushed main). The level-week grid in Omar's screenshot («الأسبوع ٨ · ٦ ديكات · اتعلمت ٦ من ٦٠», tiles with 30% / 20%) was not pushed yet; its numbers come from the same stage fields audited here.

Read with: `15-practice-engine.md` §6 (stages), `17-item-weights.md` §8.3 and §9.1, `12-custom-decks.md` §2.6, `21-vocab-levels.md` §6.2.1, `23-weekly-home.md` §3.

No code in this document by design.

---

## 1. Why the numbers are wrong

### F1 · A card becomes «راجعتها» on the same day it's first seen (main cause)
- Rule (`15` §6): stage 2 needs a correct recognition **on a later local day** than the introduction.
- Code: the check compares with `stage_at`. A new item is created with `stage: 1, stage_at: null`, and the `seen` evidence never writes `stage_at` (it only acts when stage < 1, which never happens). So `stage_at` stays empty, the "later day" check is skipped, and the **first** «متوسط» or «سهل» on a brand-new card moves it to stage 2 at once.
- Effect: every deck session marks most new cards as studied/learned the same day. «اتعلمت ٦ من ٦٠» and the 30% / 20% tiles count cards the learner saw for the first time today.
- Same bug for lesson items: seen in the lesson, then a card the same day → stage 2.

### F2 · Deck-only items can never reach «اتحفظت»
- Level, work-deck and themed items that aren't lesson items are never in review questions, and card ratings never count as production (`fromCard`). So they stop at stage 2 (or 3 through «عارفها») forever.
- `tryGraduate` and stage 4 accept "interval ≥ 21 alone" only for ids starting with `ugc.`. `12` §2.6 says **every deck-only item** graduates on interval ≥ 21 alone. Level items (`vocab_levels` source) and work-deck items are left out.
- Effect: «اتحفظت» on a level deck or level week is always 0, however long the learner studies.

### F3 · «متوسط» on a new card schedules later than «سهل»
- New card: «سهل» → 1 day (first ladder step). «متوسط» → `ceil(max(0,1) × 1.2)` = **2 days**.
- The easier answer comes back sooner. From interval 1 onward the order is right again.

### F4 · «عارفها» is counted as graduated in some screens
- «عارفها» sets the card's `masteryLevel` to `mastered` at once (by design: it leaves review with a check in 21 days) and the stage to 3.
- Deck detail (`decks/detail.ts`), the cards module counts (`progress/cards.ts`) and the work tab read `masteryLevel === 'mastered'` as «اتخرّجت». So one tap on «عارفها» shows a card as graduated, while the stage-based counts show it as stage 3.

### F5 · Four different definitions of "learned"
| Screen | "Learned" means today |
|---|---|
| Levels tab, cards home "continue", week tiles | stage ≥ 2 |
| Work tab | `isLearned(levels)` (heard / said counters) |
| Deck detail, cards counts | `masteryLevel === 'mastered'` |
| Home «بتقولها · بتفهمها» | `levels.said ≥ 2` / `levels.understood or heard ≥ 2` (not stage, not `target`) |

So the same card is counted differently on home, in the deck and in the week. `17` §9.1 says home counts are produce / understand items **learned** by the §8.3 rule.

### F6 · Percentages on tiles
- `23` §3 and `11` §2: counts, not percentages. The tiles show «30%». Omar decides if % comes back; until then counts only.

---

## 2. The fix

### 2.1 One function for every count
One pure function, `itemProgress(state, target, today)`, used by **every** counter (deck tiles, level tab, work tab, deck detail, week counts, home, cards end screen). It returns:

| Field | Rule |
|---|---|
| `seen` | a state exists (stage ≥ 1) |
| `studied` («درستها» / «اتعلمت») | stage ≥ 2 |
| `recalled` («افتكرتها») | stage ≥ 3 |
| `learned` («اتحفظت» / «بتقولها» or «بتفهمها») | produce: stage 4 · understand: stage ≥ 2 held ≥ 21 days (`17` §8.3) |
| `due` | `card.dueAt` ≤ now and not `learned` |

- `masteryLevel` is **only** a scheduling flag (leave review / know check). No screen counts it.
- `levels` counters (heard / said) are only for the old "conversation topics" colours. No progress count uses them.
- A deck's numbers = this function over the deck's item ids. A week's numbers = over the week's item ids. Nothing else.

### 2.2 Stage rules (`stages.ts`)
- **First evidence writes `stage_at`:** when a state is created (lesson seen, first card, micro clip), `stage_at` = that local date, even though the stage stays 1. Stage 1 → 2 then really needs a later day.
- **Deck-only items graduate on interval alone:** an item is "deck-only" when it isn't a core lesson item (source `vocab_levels`, work deck, themed, custom). For them: stage 3 → 4 when `card.interval ≥ 21` on a later day than stage 3, with no situations needed; `tryGraduate` uses the same check (not only `ugc.`). Lesson items keep the full rule (situations).
- **Deck-only items reach stage 3 from cards:** since they never get review questions, a correct «سهل» on a later day than stage 2 counts as recall for them (stage 3). Lesson items still need production in review.
- «عارفها» stays → stage 3, never 4.

### 2.3 Scheduling (`srs.ts`)
- «متوسط» on a new card = 1 day (same as «سهل»'s first step); from then on `max(1, ceil(interval × 1.2))`, never more than the «سهل» result for the same card.

### 2.4 Repair existing data
- **Replay, don't guess.** Every answer is in the answer log with its item, rating, local date and time. A one-time job rebuilds `stage`, `stage_at`, `first_recognition_at`, `first_recall_at` and graduation for every user × item by replaying their answers in order with the fixed rules. Card intervals and due dates are **not** touched (the learner's schedule stays).
- Dry run first: report per user how many items change stage (e.g. «2 → 1: 54 · 3 → 4: 0»). Omar approves, then it writes.
- After the replay, the summary and deck caches are cleared.

### 2.5 Labels
- Tiles and week headers show counts only: «٣ من ١٠» and the two-fill bar (`23` §3). No «%».
- Words on screen match the function: «درستها» = studied, «اتحفظت» = learned. «اتعلمت» is replaced by «درستها» everywhere, so the same word always means the same rule.

---

## 3. Check table (must hold after the fix)

| Case | studied | learned |
|---|---|---|
| New level card, «سهل» today | no | no |
| Same card, «سهل» again tomorrow | yes | no |
| Level card rated right on 5 different days until interval ≥ 21 | yes | **yes** |
| Lesson word seen in the lesson + card «سهل» the same day | no | no |
| Lesson word: card next day + correct writing in review two days later | yes (stage 3) | no |
| Lesson word: interval ≥ 21 + used right in 2 situations | yes | yes |
| «عارفها» on a new card | yes (stage 3) | no |
| understand item at stage 2 for 21 days | yes | yes |
| «صعب» on a stage 3 item | stays studied (stage 2) | no |
| New card: «متوسط» vs «سهل» | both due tomorrow | — |

The same item gives the same answer on home, in its deck, in its level deck and in its week.

---

## 4. Tasks for Cursor

> Read docs/az-talkie-v2/24-srs-counts-audit.md (whole), 15-practice-engine.md §6, 17-item-weights.md §8.3 §9.1, 12-custom-decks.md §2.6 and AGENTS.md. Implement task **R-x only**. Only `/api/v2/answers` writes item state. Every progress count must go through `itemProgress`. Counts, not percentages. Write the tests the task asks for, including every row of §3 that the task touches. Stop when "Done when" is met and list the files you changed.

**R1 · Stage and scheduling rules** (§2.2, §2.3)
- `stage_at` on first evidence; deck-only stage 3 from cards and stage 4 / graduation on interval alone; «متوسط» first step.
- Tests: every row of §3 as a unit test on the pure functions.
- Done when: all §3 rows pass.

**R2 · One counting function everywhere** (§2.1, §2.5)
- `itemProgress` and its use in the levels tab, work tab, deck detail, cards counts, cards home continue, week counts and home «بتقولها · بتفهمها»; remove the other definitions; tiles and headers show counts, «درستها» / «اتحفظت».
- Tests: one seeded user with items in a lesson, a level deck and the work deck gives the same studied / learned for each item on every screen's data; no «%» in tile or week output.
- Done when: Omar's home, level tab and week grid show the same numbers for the same deck.

**R3 · Replay repair** (§2.4)
- Dry-run report per user, then write after Omar approves; caches cleared; intervals and due dates unchanged.
- Tests: replaying a seeded answer log gives the §3 results; running it twice changes nothing; due dates are identical before and after.
- Done when: Omar sees the dry-run report, approves, and his week 8 grid shows the corrected counts.
