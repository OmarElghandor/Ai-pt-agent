# Free chat v6 · Lesson replay test R1 (UI session 2026-12-01 20:43)

Replays Omar's last UI lesson through the real turn route, then prints what happened next to what the UI did, so we can compare. Add it to `scripts/v2/chat-v6-acceptance.ts` as lesson dialogue **R1**. Spec: `batch-v6-free-chat.md` §3.2c.

## Setup

- Learner: Omar, male, A1, day 6 (same learner line as the UI).
- **Pinned plan** for this test only (so the tasks are the same on every run and the learner lines fit). The planner is not called for block 1; block 2 uses the pinned plan too.
  - **Block 1 · الاتجاهات:** items «à direita» = على اليمين, «à esquerda» = على الشمال, «vira» = لف.
    - Task 1: «إنت واقف في الشارع والصيدلية على يمينك. قولّي إن الصيدلية على اليمين.» Accepted: «A farmácia está à direita.», «A farmácia fica à direita.», «A farmácia é à direita.»
    - Task 2: «إنت ماشي مع صاحبك والصيدلية على يمينكم. قوله يلف يمين.» Accepted: «Vira à direita.»
    - Task 3: «صاحبك عايز يروح السوبرماركت وهو على شماله. قوله يلف شمال.» Accepted: «Vira à esquerda.»
  - **Block 2 · الاتجاهات (next step):** items «sempre em frente» = على طول, «perto» = قريب, «longe» = بعيد. Task 1: «صاحبك سألك فين المحطة وهي قدامه على طول. قوله يمشي على طول.» Accepted: «Vai sempre em frente.», «Segue sempre em frente.»
- The test starts from a clean session (also checks the E11000 fix: start a session when an old `open` one exists).

## Turns: learner line → what must happen (and what the UI did)

| # | Learner says | Must happen | UI on 2026-12-01 |
|---|---|---|---|
| 0 | (new chat while an old `open` session exists) | Old session closed or reused; no E11000. | E11000 duplicate key error |
| 1 | علّميني الاتجاهات | Block 1 starts. Nour teaches à direita / à esquerda / vira with the right meanings. Task 1 card from the plan. No `<task>` from the model. Trailer = the shrunk style rules + lesson lines. | Taught 2 items; trailer showed the old `nour.teach.md` |
| 2 | a farmacia á direta | `correct_form`. Repeat card «A farmácia está à direita.» (or another accepted answer), changed words highlighted. Lesson does not move on. No separate correction card. | Moved on to a new task; separate card |
| 3 | A farmácia está à esquerda. | Repeat 1 failed (esquerda ≠ direita). One Egyptian line: the direction is wrong (meaning right = يمين). Same repeat card. | «صح» and a new task «لف شمال» |
| 4 | vira à esquerda | Repeat 2 failed. Nour says the sentence, it plays, the lesson moves to task 2 («لف يمين»). | «Boa!» then Nour asked «نتعلم كلمة جديدة ولا نروح لموضوع تاني؟» |
| 5 | نكمل | Continue, not a topic: `off_task`. Brief reply, task 2 card again. Same topic, no planner call. | Café lesson started (planner 8.4 s) |
| 6 | Vira à direita | `correct` → task 3 card. | — |
| 7 | Vira à esquerda | `correct` → one-line recap of block 1, then block 2 items taught, then block 2 task 1 card, all in the same message. No question. Same topic. | — |
| 8 | (tap «خلّصنا الدرس») | Lesson ends, no recap; a normal chat reply. Next message «Olá!» is a normal chat turn. | — |

## Hard checks for R1

- No E11000 or any lesson-state error in the logs.
- The lesson stays `active` from turn 1 to turn 7 and ends only at turn 8.
- Every task text in the output equals a plan task; the model never writes `<task>`.
- No attempt or repeat counter goes above 2.
- Turn 2 never moves on without a repeat.
- Any Egyptian line that pairs à direita / à esquerda with a meaning matches the plan (direita = يمين).
- Turn 5 does not call the planner and does not change the topic.
- Turn 7 contains a recap line, the block 2 items and the block 2 task 1 card, with no question.
- The trailer for every turn is printed; it never contains the old text «TEACHING TURN» or «answering a task you gave them».
- No pronunciation talk, no meta lines («هيجيلك كارت»), masculine address only.

## Output

Print for each turn:
- Nour's reply;
- the card shown (task / repeat);
- verdict and its source (code or judge);
- attempts;
- step;
- block;
- TTFT;
- tokens;
- the trailer.

At the end, print the table above with a fourth column **"This run"**: PASS or FAIL per turn, plus one short line for each failure. Run it on Max (default), then the same turns with lesson reactions on 235B. Print the cost of the whole dialogue for each.
