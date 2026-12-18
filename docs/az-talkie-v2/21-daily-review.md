# 21 · Daily review: two sessions a day and study levels

Status: plan, 2026-12-10. App: **az-talkie**. Author: Omar + Claude. Implementation: Cursor.

**Scope: layer B («مراجعة النهارده»)** — levels path + «ذاكر» decks + lesson items + themed / custom «ذاكر» decks. **(changed 2026-12-18)** Work-deck items are **not** in this combined morning/evening queue while the work deck is intensive; they have their own layer A. See `25-review-layers.md` (wins on which cards enter which review).

Read first: `00-decisions.md` §5, `11-profile-progress.md` §5 and §7.2, `16-practice-engine.md` §4, `17-item-weights.md` §6–§7, `20-work-deck-tab.md` §2.3 and §2.3b, `25-review-layers.md`, `AGENTS.md`. Where this doc disagrees with older docs about daily card counts, session size, the daily deck or the streak, **this doc wins** — except queue membership vs work / week layers, where **`25` wins**.

No code in this document by design.

---

## 1. Two review sessions a day

One long session scatters focus, and a card missed in the morning sticks better when it comes back hours later than 5 cards later. So the day's cards are split into two short sessions.

- **«جلسة الصبح» and «جلسة بالليل»**, each capped at ~30 cards or ~15 minutes (env `REVIEW_SESSION_CAP`, default 30).
- **Morning:** today's new cards (up to the daily new limit) + the highest-priority due cards (shared priority score, `17` §6).
- **Evening:** the rest of today's due cards + every card missed or rated «صعب» in the morning session. The morning misses still get one in-session relearn (`20` §2.3b); the evening repeat is on top of it.
- **The evening session opens 4 hours after the morning one ends** (env `REVIEW_SESSION_GAP_HOURS`, default 4), or at 18:00 local time, whichever comes later. A push/in-app notification: «جلسة الليل جاهزة · ١٨ كارت».
- **Not a hard lock:** the learner can start the evening session early. The screen then says once «الأحسن تكمّلها بالليل، هتفتكرها أحسن» with «كمّل دلوقتي» and «تمام، بالليل».
- **If the morning session is skipped**, the first session of the day is the morning one, whatever the time. Cards never pile up across sessions: what is left at midnight rolls into tomorrow's morning session by priority.
- **Streak:** one finished session counts for the day. Finishing both gives a small extra mark on the home screen (e.g. a second dot), never a penalty for one.
- **Setting (later):** «جلسة واحدة / جلستين» in profile settings; default two.
- Applies to the daily curriculum deck, levels / «ذاكر» decks and custom decks: one combined morning and evening queue (layer B). **(changed 2026-12-18)** The «الشغل» tab is **not** in this queue while intensive — layer A in `25-review-layers.md`. After `intensive_until`, work items may join B.

## 2. Home screen: the sessions card

The two sessions are a main feature, so they sit at the top of the home screen, above the lesson path.

- **One card, «مراجعة النهارده»,** with two rows:
  - «جلسة الصبح · ٢٨ كارت · ~١٢ دقيقة» with a start button, or ✓ when done;
  - «جلسة الليل · تفتح الساعة ٨» (locked look, still tappable), then «جاهزة · ١٨ كارت» with a start button, then ✓.
- Under the rows, one quiet line: «X كارت جديد · Y مراجعة · Z غلطات من الصبح».
- After both: «خلصت مراجعة النهارده ✓» and the next session time («بكرة الصبح · ٢٥ كارت»).
- Counts come from the same session builder as the sessions themselves (no second calculation).
- No percentages, no backlog numbers (`00` §5).

## 3. Study levels

There is no single right number of daily cards: the steady review load is about 8–10× the new cards per day (Anki, WaniKani). So the learner picks a level by time and commitment, and the level sets the numbers.

| Level | New cards / day (all decks together) | Sessions | Cap per session | Expected time / day | Steady reviews / day |
|---|---|---|---|---|---|
| **خفيف** (light) | 5 | 1–2 (second optional) | 20 | ~10–15 min | ~40–50 |
| **عادي** (regular, default) | 10 | 2 | 30 | ~25–30 min | ~80–100 |
| **مكثّف** (intensive) | 20 | 2 (third optional) | 40 | ~50–60 min | ~160–200 |

- **Picked at onboarding** with one plain question: «قد إيه وقتك يوميًا؟» and the three options shown as minutes per day, not as card counts. Changeable any time in profile; the change applies from the next day.
- **Values are config** (env/table), not hard-coded, so they can be tuned after real usage.
- **The level is per learner, not per deck.** Deck-level rules stay: the work deck keeps its intensive ladder until its end date (`20` §2.3b); the new-card budget of the level is shared across decks, essential/high-weight cards first.
- **Never drop reviews to fit a level.** Lowering the level only lowers new cards; due reviews are still shown (overflow rolls to the next session/day by priority, §2.8).
- **Honest nudge, once:** if a learner leaves more than one session's cap undone 3 days in a row, show once: «المراجعات بتتراكم، تحب تنزل لـ خفيف لفترة؟» (yes / no). If they finish everything for 7 days in a row on خفيف or عادي, suggest once going up. Never automatic.
- **Home card (§2)** shows the level in small text («عادي · ~٣٠ دقيقة») and the session counts follow the level.

---

## 4. What stays per deck

- Each deck keeps its own ladder (the work deck's intensive ladder until its end date, `20` §2.3b) and its own "review this deck" entry for extra practice outside the two sessions.
- Card ranking inside a session is the shared priority score (`17` §6) over all decks.
- A card is never shown twice in one day across sessions or decks (`20` §2.4).

---

## 5. Tasks for Cursor

One task per session, in order, tests included, stop at "Done when".

**D0 · Write the decisions**
- Copy this doc into `docs/az-talkie-v2/21-daily-review.md`; mark the replaced parts of `00` §5, `11` §5 / §7.2, `16` §4, `17` §7 and `20` §2.3 with a pointer here; README link.
- Done when: docs updated, nothing else changed.

**D1 · Two sessions a day + home card**
- §1 and §2: the session builder splits the day's queue (all decks) into morning and evening by the rules above; evening opens after the gap or 18:00; morning misses go to the evening; soft lock with the one-time message; leftover rolls into tomorrow morning; streak counts one session, extra mark for two; the home card with both rows, counts and states; the evening notification.
- Tests:
  - new cards only appear in the morning session;
  - a card missed in the morning is in the evening session;
  - the evening session is not offered before the gap / 18:00, but starting it early works after the message;
  - with no morning session, the first session of the day is built as the morning one;
  - each session respects the cap; what is left rolls into tomorrow by priority;
  - the home card counts equal the sessions' real contents;
  - one session keeps the streak.
- Done when: on his phone Omar sees «مراجعة النهارده» at the top of home, finishes the morning session, sees «جلسة الليل · تفتح الساعة …», and in the evening gets the notification and his morning misses.

**D2 · Study levels**
- §3: the three levels as config; the onboarding question (minutes per day); the profile setting; the shared new-card budget across decks by priority; session caps and the optional extra session per level; the two one-time nudges; the level label on the home card.
- Tests: خفيف introduces at most 5 new cards a day across all decks; switching level applies from the next day; lowering the level never hides due reviews; the work deck keeps its intensive ladder whatever the level; the "go down" nudge appears once after 3 days of overflow and not again; the "go up" nudge appears once after 7 clean days.
- Done when: Omar switches between the three levels in profile and the next day's sessions and home card change accordingly.
