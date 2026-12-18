# 25 · Three review layers: work · general · level week

Status: plan, 2026-12-18. App: **az-talkie**. Author: Omar + Claude. Implementation: Cursor.
Checked against repo `Ai-pt-agent` at commit `6b2b319`.

Read with: `21-daily-review.md` (two sessions, study levels), `21-vocab-levels.md` §4 (budget), §6 (deck study, §6.2.1 session end), `20-work-deck-tab.md` §2.3 / §2.3b (work deck review, intensive ladder), `24-srs-counts-audit.md` (`itemProgress`, stages). Where this doc disagrees with them about **which cards enter which review**, this doc wins; task RL0 writes the pointers.

No code in this document by design.

---

## 1. Why

Omar needs to move faster and wants each kind of study kept apart, so one doesn't drown the other:
1. the words he needs **for work** (course on 2027-01-18),
2. a **general review** of the cards he studies from the levels,
3. a **deep review of one level week** (6 decks) when he wants to go deep on that week.

## 2. The three layers

All three share **one SRS state per item** (one rating anywhere moves the item; counts everywhere come from `itemProgress`). What is separate is the **queue**, the **entry point** and the **new-card budget**.

| Layer | Entry | Cards in the queue | New cards | Ladder |
|---|---|---|---|---|
| **A · «راجع كلام الشغل»** | work tab + a row on home | work-deck items only | own limit: `WORK_DECK_NEW_PER_DAY` (10), not from the level budget | intensive (`20` §2.3b) until `intensive_until`, then normal |
| **B · «مراجعة النهارده»** (morning + evening) | home card | levels path + «ذاكر» decks + lesson items + themed / custom «ذاكر» decks. **No work-deck items.** | the study-level budget (`21-vocab-levels` §4) | normal |
| **C · «مراجعة كروت الأسبوع N»** | levels tab, inside each level week (6 decks) | that week's 6 decks only (§4) | optional, from the week's decks only (§4.2) | normal (early-review half step for not-due cards) |

### 2.1 Isolation rules
- **Work items never enter B or C** while the work deck is intensive. This replaces the line in `21-daily-review.md` §1 that puts the work tab into the combined morning/evening queue.
- **An item that sits in the work deck and in a level deck** belongs to layer A until `intensive_until`. After that date it moves to B (and can appear in C) with its state unchanged.
- **One review per card per day across layers:** a card rated today in A, B or C is not shown again today in another layer's queue. Layer C shows «N كارت اتراجع النهارده» instead.
- The study-level budget is shared only by B and C. Layer A's new cards never reduce it, and B's shrink rule (`21-vocab-levels` §4.3) never cuts A.

## 3. Same session rules in every layer (fixes the repeating card)

Found in the repo: in «ذاكر», «متوسط» sends the card to the end of the queue (the deck session uses the work deck's `hardAtEnd` plan); with the hint open only «صعب» / «متوسط» are allowed, so every hinted card comes back; and when saving a rating fails, the whole queue is restored to an old snapshot, so cards already answered come back.

Rules for A (outside its intensive in-session rule below), B, C and «ذاكر الديك ده»:
- The queue is built **once** when the session starts and only gets shorter.
- **«سهل»، «متوسط»، «عارفها» = the card leaves the session.**
- **«صعب»** = comes back **once**, 3–5 cards later (or at the end if fewer are left). «صعب» again = leaves, due tomorrow.
- A card is never shown more than **3 times** in one session.
- With the hint open, «متوسط» is allowed and the card leaves like any «متوسط».
- **A failed save** puts back only that one card (at the end of the queue) and shows the error. It never restores an older queue.
- Layer A while intensive keeps its in-session rule from `20` §2.3b («صعب» back after ~5 cards, at most twice; «متوسط» once at the end), still capped at 3 shows.

## 4. Layer C · «مراجعة كروت الأسبوع N»

### 4.1 What a level week is
The levels tab already groups path-ordered decks into weeks of 6 decks (`levelsWeekChunks`). Layer C uses exactly those groups: week N = its 6 decks' items. Different from the curriculum «مراجعة الأسبوع» on home (`23` §7), which is question-based; this one is cards only.

### 4.2 The queue («بعمق»)
Built once, in this order, highest priority score first inside each part:
1. the week's **due** cards;
2. the week's **studied, not learned** cards (stage 2–3) that aren't due yet. These count as early reviews: correct = half the normal step, wrong = due tomorrow;
3. only if the learner taps **«ضيف كروت جديدة من الأسبوع»**: up to 10 unseen cards from the week's decks, deck order. They use the study-level budget first and are never blocked; past the budget the cost line of `21-vocab-levels` §6.3 shows once.
- Learned (stage 4) cards are not in the queue.
- Cap: **40 cards per session**. If more are left, the end screen offers «كمّل · N كارت» (a new session with the rest).
- End screen: «خلصت مراجعة كروت الأسبوع N» · reviewed · new · for tomorrow, and the week's counts before → after («درستها ٢٤ → ٣١ · اتحفظت ٤ → ٤»). Buttons «تمام» and «كمّل» (if any are left). No restart button.

### 4.3 Where it lives
- A full-width button under each level week's deck tiles: «راجع كروت الأسبوع ٨ · ٢٢ كارت». The number = parts 1 + 2 of §4.2 right now.
- If both are 0: «مفيش حاجة تتراجع في الأسبوع ده دلوقتي» with «ضيف كروت جديدة».
- Taking it does not replace «مراجعة النهارده» and doesn't count for the streak (the streak stays B's).

## 5. Home

The «مراجعة النهارده» card gets a third row while the work deck is intensive:
- «جلسة الصبح · …» / «جلسة الليل · …» (B, unchanged)
- **«كلام الشغل · ١٤ كارت · ~٧ دقايق»** with a start button, or ✓ when done (A).
- The quiet line under the rows counts B only.

## 6. Tasks for Cursor

Prompt:
> Read docs/az-talkie-v2/25-review-layers.md (whole), 21-daily-review.md, 21-vocab-levels.md §4 §6, 20-work-deck-tab.md §2.3 §2.3b, 24-srs-counts-audit.md and AGENTS.md. Implement task **RL-x only**. Only `/api/v2/answers` writes item state. Every count goes through `itemProgress`. Counts, not percentages. Reuse the existing session screen, session builders and `advanceDeckSessionQueue`; do not write second versions. Do not generate or regenerate lessons, images or cards, and no model calls in tests. Write the tests the task asks for. Stop when "Done when" is met and list the files you changed.

**RL0 · Docs**
- Copy this doc to `docs/az-talkie-v2/25-review-layers.md`; pointer lines in `21-daily-review.md` §1 (work tab no longer in the combined queue), `21-vocab-levels.md` §6.2.1 (§3 here) and `20-work-deck-tab.md` §2.3; README link.
- Done when: docs updated, nothing else changed.

**RL1 · Session rules (§3)**
- Deck study, daily sessions, week sessions and early review use the §3 rules; the work-deck intensive plan only in layer A; hint allows «متوسط» and it leaves; a failed save requeues only that card.
- Tests: «متوسط» and «سهل» leave the session; «صعب» comes back once, then leaves; no card shows more than 3 times; with the hint, «متوسط» leaves; a failed save after 3 further ratings puts back only the failed card and none of the 3; layer A keeps its intensive in-session rule.
- Done when: Omar studies a deck with «ذاكر», rates some cards «متوسط» and opens hints, and no card comes back except after «صعب» (once).

**RL2 · Work layer isolated (§2, §2.1, §5)**
- Work items leave the morning/evening queue; overlap items belong to A until `intensive_until`; one review per card per day across layers; A's new limit apart from the study-level budget; the home row.
- Tests: no work item in a morning or evening session; an item in both decks shows only in A before the date and in B after it, same state; a card rated in A today is not in B today; A's 10 new cards don't lower B's budget; B's shrink rule never cuts A; the home row count equals A's real queue.
- Done when: Omar's home shows «كلام الشغل · N كارت» as its own row and his morning session has no work cards.

**RL3 · Level-week review (§4)**
- The week button with its count, the queue of §4.2 (due → studied not due as early review → optional new), the 40 cap with «كمّل», the end screen with before → after counts.
- Tests: the queue holds only the week's 6 decks' items; due cards come before studied-not-due; a correct not-due card moves half a step; learned cards are excluded; new cards appear only after the tap, use the budget first and are never blocked; cards rated today elsewhere are skipped and counted; a session never exceeds 40; no restart button; it doesn't count for the streak.
- Done when: Omar opens week 8 in the levels tab, taps «راجع كروت الأسبوع ٨», finishes it, and sees the week's counts change on the end screen and in the week header.
