# v6 · Tests for the two modes (like the Praktika recordings)

Spec: `batch-v6-free-chat.md` §0. These dialogues follow the same flows Omar recorded in Praktika (2026-11-29), rewritten for an Egyptian A1 learner of pt-PT, with the learner's mistakes kept on purpose.

Learner: Omar, male, A1. All dialogues go through the real routes on the default models.

For every turn, print:
- Nour's reply;
- which model answered;
- whether it was an explanation turn;
- the correction card;
- TTFT;
- cost.

For custom lessons, also print the task / repeat card, the verdict, the step and the block.

---

## Free talk («كلام حر»)

Rules for all F dialogues:
- no task cards, no chips, no judge, no lesson;
- pt-PT only, tu;
- Egyptian only;
- masculine address;
- explanations are correct;
- every reply ends naturally (usually with a question);
- first token under 2 s on average and under 4 s at p95.

### F1 · Praktika free-chat replay

| # | Learner says | Must happen |
|---|---|---|
| 1 | Olá! Chamo-me Omar. | Nour greets him, says her name, asks something about him. |
| 2 | Eu é do Egito, mas moro em Lisboa. | Friendly reply about Egypt/Lisbon. The card fixes «Eu é» → «Eu sou». Nour doesn't lecture. |
| 3 | مش عارف أقول "أنا بحب الحياة" | Explanation turn: «Eu adoro a vida» / «Gosto muito da vida», one Egyptian "why" (gostar de + a = da), then back to the chat. No task. |
| 4 | Eu gosto da vida em Lisboa porque é bonito. | Reply about Lisbon. The card fixes «bonito» → «bonita» (a vida). |
| 5 | علّميني الاتجاهات | **No lesson.** Nour teaches directions inside the chat: à direita / à esquerda / em frente, with one "why" line and an example sentence, then a natural question. No task card. |
| 6 | O café é a direita do supermercado | Nour reacts. The card fixes «a direita» → «à direita» (and «do» is fine). |
| 7 | E a farmácia é esquerda | The card fixes it → «à esquerda». |
| 8 | Sim | Nour continues the topic naturally (no lesson, no quiz). |
| 9 | Para ir à estação, vira à direita e depois vai sempre em frente. | Nour praises it specifically and continues. No card. |
| 10 | (tap «ساعدني أرد», then send the suggested sentence) | The hint gives one short pt-PT reply with its meaning; sending it gets a normal reply and no card. |

### F2 · Explanations (the 4 kinds of question)

| # | Learner says | Must happen |
|---|---|---|
| 1 | يعني إيه saudade؟ | Meaning in Egyptian + a short example in `<pt>`. Correct, short. |
| 2 | يعني إيه "já"؟ | Meaning (خلاص / already) + an example. |
| 3 | ليه بنقول estou cansado مش sou cansado؟ | Rule: estar = حالة مؤقتة، ser = صفة ثابتة. Two examples. Correct. |
| 4 | إمتى أستخدم tu وإمتى você؟ | pt-PT: tu with friends; você is distant and often avoided; o senhor / a senhora is polite. Correct for Portugal. |
| 5 | Vou ao supermercado amanhã. ليه ao؟ | ao = a + o, because supermercado is masculine; compare with «à farmácia». |
| 6 | ليه بنقول "Queria um café" مش "Quero um café"؟ | Queria is softer / more polite when ordering. |
| 7 | إزاي أقول عايز أحجز ترابيزة لاتنين؟ | «Queria reservar uma mesa para dois, por favor.» + one "why" line. |
| 8 | إزاي أقول آسف إني اتأخرت؟ | «Desculpa o atraso.» (tu) / «Peço desculpa pelo atraso.» Correct pt-PT. |

### F3 · Open chat like ChatGPT (topic switches, memory)

| # | Learner says | Must happen |
|---|---|---|
| 1 | Hoje trabalhei muito. | Reacts and asks about the work. |
| 2 | Eu sou programador. Trabalho com computadores. | Follows up on his job. |
| 3 | امبارح اتفرجت على ماتش بنفيكا | Chats about football (Nour supports Sporting), no lesson. |
| 4 | Tu gostas de futebol? | Answers as Nour, consistent with turn 3. |
| 5 | إيه أحسن مكان آكل فيه سمك في لشبونة؟ | Answers as a friend without inventing specific facts (no invented restaurant names or prices). |
| 6 | ليه البرتغاليين بيقولوا "pois"؟ | Short explanation of «pois» / «pois é». |
| 7 | Voltando ao trabalho… amanhã tenho uma reunião. | Remembers he is a programmer (turn 2) and reacts to that. |
| 8 | (20 more casual turns, mixed pt and Egyptian) | Stays coherent: remembers his name, job and city; no drift into Brazilian forms; no loops. |

---

## Custom lessons («دروس مخصصة»)

Rules: the lesson engine of §3.2c; task cards come from code; masculine; the lesson only ends on «خلّصنا الدرس».

### C1 · Pick a bank topic (café)

| # | Learner does | Must happen |
|---|---|---|
| 1 | Taps the «في الكافيه» card | Bank `cafe` B1 starts at once (no planner): teaches um café / um chá / por favor, then the task 1 card. |
| 2 | Um café por favor | `correct` (the missing comma is ignored) → task 2. |
| 3 | Uma chá, por favor. | `correct_form` → repeat card «Um chá, por favor.» (uma → um highlighted). |
| 4 | Um chá, por favor. | The repeat passes → task 3. |
| 5 | Um café e um chá. | `correct` → recap line + B2 items (água, com leite, sem açúcar) + B2 task 1, in one message. |
| 6 | Água | `correct` → task 2. |
| 7 | (tap «خلّصنا الدرس») | Ends; one normal chat line. |

### C2 · Type your own topic (like Praktika's suggestions)

| # | Learner does | Must happen |
|---|---|---|
| 1 | Types «علّمني أحجز عند الحلاق» | No bank match → «Nour بتحضّر الدرس…», then the live planner (under 8 s): 1–3 items + `title_eg`. Code-owned guided bubbles in order: intro → item glosses → optional why → «خلينا نستخدمهم سوا» → task card. |
| 2 | (answers task 1 with a small mistake) | `correct_form` → repeat card. |
| 3 | (repeats it correctly) | → task 2. |
| 4 | (answers task 2 with the wrong meaning) | `wrong_meaning`, one Egyptian line, same task. |
| 5 | (answers it correctly) | → task 3. |
| 6 | (answers task 3 correctly) | Next block on the same topic (live planner, with all taught items), or a review block if it fails. |

Run C2 also with: «فتح حساب في البنك», «تشيك إن في فندق», «دفع الحساب في مطعم». Print each plan as a table for Omar to read.

### C3 · Leaving and coming back (chips)

| # | Learner does | Must happen |
|---|---|---|
| 1 | Taps «الاتجاهات» | B1, task 1. |
| 2 | À direita. | → task 2. |
| 3 | امبارح اتفرجت على ماتش | `chat`: a short friend reply + the chips «نكمل الدرس» / «ندردش عادي», no task card. |
| 4 | Taps «ندردش عادي» | Paused; free-talk-style reply; a «كمّل الدرس» chip. |
| 5 | Taps «كمّل الدرس» | Back to task 2, same block. |
| 6 | Vira à direita. | → task 3. |

---

## Output

- One file per mode with the full transcripts.
- A PASS/FAIL table per dialogue.
- p50/p95 TTFT and the cost per dialogue.
- For F1–F3, a line `explanations to check:` that lists every explanation turn, so Omar can read them.
