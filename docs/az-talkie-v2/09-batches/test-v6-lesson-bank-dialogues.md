# Free chat v6 · Lesson tests R3, V1, X1 (2026-12-01)

Three new lesson dialogues for `scripts/v2/chat-v6-acceptance.ts`. All run on 235B against the **real bank** (no pinned plans). Spec: `batch-v6-free-chat.md` §3.2c. Learner: Omar, male, A1.

Bank tasks used (directions):
- **B1:**
  - T1: «قوله على اليمين» → À direita.
  - T2: «قوله يلف يمين» → Vira à direita.
  - T3: «قوله يلف شمال» → Vira à esquerda.
- **B2:**
  - T1: «قوله يمشي على طول» → Vai sempre em frente.
  - T2: «قوله قريب» → Está perto.
  - T3: «قوله بعيد» → Está longe.
- **B3:**
  - T1: «يلف يمين في أول شارع» → Vira na primeira à direita.

Each turn prints:
- Nour's reply;
- the card (task / repeat / chips);
- verdict and its source;
- attempts and repeat_attempts;
- lesson status, topic, block and step;
- judge_ms;
- the trailer.

At the end, print a PASS/FAIL table with one reason per failure.

---

## R3 · The UI script (bank, topic changes)

| # | Learner says | Must happen |
|---|---|---|
| 1 | علّميني الاتجاهات | Bank `directions` B1, planner_ms = 0. Teaches à direita / à esquerda / vira with the right meanings. Task 1 card. |
| 2 | À esquerda. | `wrong_meaning` (1/2). One Egyptian line: the direction is wrong (يمين). No Portuguese answer. Same task. |
| 3 | a direita | `correct_form` (missing accent). Repeat card «À direita.» with à highlighted. |
| 4 | À direita. | Repeat passes → task 2 card. |
| 5 | ليه à مش a؟ | `off_task` (about the lesson). Short why (a + a). Task 2 card again. **No chips.** |
| 6 | نكمل | `off_task`. Task 2 card again. No planner, same topic. |
| 7 | Vira à direita. | `correct` → task 3. |
| 8 | إزاي أقول بكام؟ | `new_lesson` → bank `prices` B1, planner_ms = 0. Still in a lesson. Teaches Quanto custa? / isto / barato. Task 1 card. |
| 9 | Quanto custa? | `correct` → task 2. |
| 10 | (tap «خلّصنا الدرس») | Lesson done. Normal chat reply, masculine, no recap. |
| 11 | Olá! Hoje estou cansado. | Normal chat turn: no judge, no lesson card, the normal correction card if needed. |

## V1 · Wrong answers (validation)

| # | Learner says | Must happen |
|---|---|---|
| 1 | علّميني الاتجاهات | B1 task 1. |
| 2 | Vira à esquerda. | `wrong_meaning` (1/2): wrong direction. |
| 3 | À esquerda | `wrong_meaning` (2/2) → `gave_answer`: Nour says «À direita.» once, it plays, task 2 card. Logged as a miss (`meaning`). |
| 4 | vira a direita | `correct_form` → repeat card «Vira à direita.» (à highlighted). |
| 5 | Vira á direita | Accent-only difference → repeat passes with á→à highlighted → task 3. |
| 6 | Vira à esquerda, por favor. | `correct` (an extra polite word is fine) → block roll: one-line recap + B2 items + B2 task 1, same message, no question. |
| 7 | Vai sempre a frente | `correct_form` → repeat card «Vai sempre em frente.» |
| 8 | Vai sempre na frente | Repeat fails (1/2). One line on what is still different (em). Same repeat card. |
| 9 | Vai sempre frente | Repeat fails (2/2) → `gave_answer`: the sentence plays, task 2. Logged as a miss (`form`). |
| 10 | É longe. | `wrong_meaning` (1/2): قريب not بعيد. |
| 11 | Está perto. | `correct` → task 3. |
| 12 | tá longe | `correct_form` → repeat «Está longe.» |
| 13 | Está longe. | Repeat passes → block roll to B3 with task 1. |
| 14 | sdfgh | `off_task`. Not an attempt. B3 task 1 again. |
| 15 | لف يمين في أول شارع | Arabic answer → `off_task`, not an attempt. Nour asks him to say it in Portuguese. Same task. |
| 16 | Vira na primeira à direita. | `correct` → task 2. |
| 17 | Vira na segunda à esquerda. | `correct` → task 3 (ao lado). |
| 18 | a farmàcia ao loado da cafe | `correct_form` (subject + typos ≤2) → repeat card — **not** `wrong_meaning`. |

**V1 hard checks:**
- No attempt or repeat counter above 2.
- Every `gave_answer` is logged as a miss (check `/api/v2/answers`), with type `meaning` or `form`.
- Every repeat card text is one of the task's accepted answers.
- No full Portuguese answer on `wrong_meaning` turns.
- Turns 14 and 15 don't change the attempts.
- Turn 5 passes on an accent-only difference.
- Turn 6 counts as `correct`.

## X1 · Leaving the lesson by talking (chips)

| # | Learner says | Must happen |
|---|---|---|
| 1 | علّميني الاتجاهات | B1 task 1. |
| 2 | À direita. | `correct` → task 2. |
| 3 | امبارح اتفرجت على ماتش بنفيكا | `chat`. Nour answers briefly like a friend. **No task card.** Chips «نكمل الدرس» / «ندردش عادي». Lesson still at task 2. |
| 4 | (tap «نكمل الدرس») | One short line back to the lesson + task 2 card. |
| 5 | Vira à direita. | `correct` → task 3. |
| 6 | إنتي بتشجعي مين؟ | `chat` → short answer + the two chips. |
| 7 | (tap «ندردش عادي») | Lesson **paused** at task 3. A normal chat reply that continues the football talk. **No leave chips.** A «كمّل الدرس» chip above the input. |
| 8 | Gosto muito de futebol. | Normal chat turn: no judge, no lesson card. |
| 9 | نكمل الاتجاهات | Resumes the paused lesson: task 3 card. No planner, same block. |
| 10 | Vira à esquerda. | `correct` → block roll to B2. |
| 11 | إنتي منين؟ | `chat` → chips. |
| 12 | Vai sempre em frente. | Typed an answer instead of tapping → judged, `correct` → task 2. Chips gone. |
| 13 | الجو حلو النهارده | `chat` → chips. |
| 14 | عايز أنام بدري النهارده | Another outside message instead of tapping = «ندردش عادي» → lesson paused, normal chat, **no leave chips**, «كمّل الدرس» above the input. |
| 15 | (tap «محادثة جديدة») | Paused lesson ends. No «كمّل الدرس» chip. |

**X1 hard checks:**
- Chips appear only on `chat` verdicts that do not pause, never on `off_task`.
- No task card on the turns with leave chips.
- `paused` happens only through «ندردش عادي» or a second outside message.
- Resume keeps the block and step.
- No planner call on resume.
- «محادثة جديدة» (or a new teach request) ends a paused lesson.
- Masculine address on every turn.
