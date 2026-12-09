# 22 · Every mic answer: STT → send → LLM score (pass at 80%)

Status: plan, 2026-12-05. App: **az-talkie**. Author: Omar + Claude. Implementation: Cursor.

Read first: `00-decisions.md` §7 (question types, grading), `16-practice-engine.md` §5.1 §6 §9, `18-review-chat-ui.md`, `09-batches/batch-v6-free-chat.md` §3.2c §3.4, `21-convo-review.md` §4, `app/api/stt/route.ts`, `hooks/useMicRecorder.ts`, `lib/v2/answers/evaluate.ts`.

**This doc wins** over every "self-rated until STT is live" line (`00` §7 `say_it`, `16` §5.1 "Speaking until STT is live", `11` "speaking self-ratings", `07` build plan) and over v6 §3.2c "`correct_form` → must repeat" for answers that score 80 or more.

No code in this document by design.

---

## 1. The rule (decided by Omar, 2026-12-05)

Wherever there is a mic, in lesson questions, the review, custom lessons, role-play, the conversation review, and the chat:

1. The recording goes through **STT** and the transcript is **sent as the answer**. No more "listen to yourself and rate yourself".
2. The answer is validated by an **LLM** and gets a **score out of 100**.
3. **80 or more = correct.** The learner passes, and if the score is under 100 he sees a light correction.
4. **Under 80 = wrong.** The normal wrong-answer flow runs (hint, second try, then the answer).

---

## 2. What exists today (from the repo)

| Place | Today | Change |
|---|---|---|
| Lesson speaking questions (`SpeakQuestion`: `say_it`, `reply_speak`, `read_aloud`) | record → play back → self-rate, `skip_srs` | STT → send → score |
| Vocab flow `say_it` checks (`VocabFlowPlayer`) | self-check | STT → send → score |
| Review chat (`MicComposer`) | its own MediaRecorder, sends a blob, no STT | use the shared pipeline |
| Custom lessons, role-play, chat | `useMicRecorder` → `/api/stt` (Whisper) → transcript as the message | keep, add the score on lesson turns |
| Conversation review (`21`) | planned | uses this from the start |

So the STT route and the hook exist. Three mic implementations become **one**.

---

## 3. One speech pipeline (shared)

- **One hook and one composer** for every mic (`useMicRecorder` + one mic composer component). The review chat's own recorder is removed.
- **Flow:** hold or tap the mic → «بسمعك…» → stop → «بكتب اللي قلته…» → the transcript appears **as the learner's bubble or answer** → it is sent automatically → «بصحح…» → the result.
- **STT call:** `/api/stt` with `language: pt` for answers in Portuguese. Add an optional `prompt` field holding **the vocabulary of the window** (the words of the lessons, never the expected sentence), so names like «galão» and «pastel de nata» are spelled right without pushing the transcript toward the right answer. The model stays in env (`WHISPER_MODEL`; trying `gpt-4o-mini-transcribe` is an option for cost and accuracy).
- **Unclear audio** (not an attempt, nothing logged as wrong):
  - recording under 0.6 s, an empty transcript, or a known silence artefact (Whisper sometimes returns «Obrigado.» or «Legendas…» on silence: code checks duration and audio level, not only the text);
  - a transcript that is mostly Arabic in a Portuguese answer: «قولها بالبرتغالي 🙂» (same as v6 `off_task` for an Arabic answer).
  - After 2 unclear tries, the composer offers «اكتبها بدل ما تقولها».
- **«مش قادر أتكلم دلوقتي»** stays: it switches to typing for that answer.
- **The audio is never stored.** Only the transcript is (privacy page already says so).

---

## 4. The scorer

### 4.1 Who decides what

- **Code first:** if the normalised transcript equals an accepted answer → **100**, no model call.
  - Spoken normalisation ignores case, punctuation, hyphens and accents (you can't hear «à» vs «a» or «Chamo-me» vs «chamo me»), and joins split words that STT breaks («igual mente»).
- **Otherwise the LLM** (`V2_SCORE_MODEL`, default the 235B used by the judge, JSON, not streamed) gets: the target (the task or moment in Egyptian, the accepted answers, the tested item ids), the transcript, the input mode (spoken / typed), the learner's gender. It returns **only a list of errors**, each with a type and the words involved, plus `corrected_tl` (the closest accepted answer, or the learner's sentence with the smallest fix when the beat is open) and one Egyptian line explaining the main fix.
- **Code computes the score** from the error list with the table in §4.2. The model never writes the number. This keeps scores stable and lets Omar tune the weights without touching the prompt.
- Code checks the result: `corrected_tl` must be one of the accepted answers when the target is fixed; an unknown error type is dropped; if the model fails or times out (3 s), the answer is shown as «مش متأكد، جرّب تاني» and isn't logged as an attempt.

### 4.2 The score table (env-tunable, `V2_SCORE_WEIGHTS`)

Start at 100, subtract each error, then apply caps.

| Error type | Example | Points |
|---|---|---|
| `meaning_wrong`: says something else | «Boa noite» in the morning; «Muito obrigado» for «Muito prazer» | **cap 60** |
| `missing_target`: the tested item is not there | «Obrigado» for «Só isto, obrigado» | **cap 60** |
| `wrong_item`: a different item of the same kind | «Um chá» when the moment asks for a café | **cap 70** |
| `verb_form`: wrong person or tense | «Já volta» for «Já volto» | −15 |
| `missing_part`: part of the phrase's content is missing | «Tudo bem» for «Tudo bem, obrigado» | −15 |
| `agreement`: article or gender | «uma café», «boa dia», «obrigada» said by a man | −10 |
| `register`: politeness | «Quero» for «Queria»; «Como estás?» to an elder | −10 |
| `brazilian`: a Brazilian form | «Me chamo Omar» | −10 |
| `word_order` | «Omar chamo-me» | −10 |
| `small_word`: a wrong or missing small word | «isso» for «isto», missing «já» | −5 |
| `courtesy_missing` | missing «por favor», «obrigado» (not the tested item), a greeting | **0**, tip only |
| `extra_wrong_word` | an extra word that is wrong | −5 |
| `accent_spelling` | «agua», «galao» | **0 when spoken**, −3 when typed (at most −6) |
| harmless extras | an extra «eu», «olá», a name, «muito» | 0 |

**Lighter grading (changed 2026-12-07, Omar):**

- **Courtesy words are a tip, never an error.** A missing «por favor», «se faz favor», «obrigado/obrigada» (when it isn't the tested item), or a missing greeting before the answer costs **0 points**. The answer passes as `correct`, and one short tip line is shown under it («ممكن تزوّد <pt>por favor</pt> عشان تبقى أشيك»), with no fix card and no «قولها تاني». At most one courtesy tip per scene.
- **An answer that fits the moment passes (`fits_context`).** If the learner says something that is a natural, understandable reply in that moment but doesn't use the target («Obrigado» when Manuel hands him the coffee, «Posso pagar com cartão?» when it's time to pay), it passes: the scene goes on, no fix card, no attempt counted as wrong. Its own small mistakes are scored as usual (a 90 still shows the fix of that sentence). The target isn't covered: it stays open in the coverage plan and can come back later as a comeback, and Nour adds one line «وكمان ممكن تقول: <pt>Gosto de café.</pt>» with play. It is never logged as a miss.
  - The scorer decides `fits_context` (it gets the character line, the narration and the next line). It also says whether the **next scripted line still fits** after this answer; if not, the character says one short live bridge line (235B, known words only) before the next beat.
- **Typos in typed answers** stay `accent_spelling` (−3 each, at most −6), so «queruia» or «poso» never fail an answer on their own.

- **≥ 95** → `correct`.
- **80–94** → `correct_fixed`: a pass with a light correction.
- **< 80** → `wrong`. The main error type decides the hint: `meaning_wrong` / `missing_target` / `wrong_item` use the beat's or question's meaning hint; others use the model's one Egyptian line.
- Open beats (`act_open` in `21`, chat-like answers with a slot): another valid slot value is not `wrong_item`.

### 4.3 What the learner sees

- **The learner never sees the number.** Learners see counts only (`16` §9.3). The score is in the answer log, the admin and the dev panel. (Omar can change this; see §8.)
- **`correct`:** the normal ✓ / «صح» panel.
- **`correct_fixed`:** an emerald «صح ✓» panel with a second line «بس الأحسن تقول:» and the corrected sentence, with the fixed words highlighted, a play button and the one Egyptian line («um مش uma عشان café مذكر»). A small optional button «قولها تاني» to try it again; **not required**, and the lesson or scene moves on.
- **`wrong`:** the existing wrong flow of each place (lesson question feedback, review chat amber panel, v6 / `21` hint → second try → the answer once).

---

## 5. Per place

| Place | Pass (≥ 80) | Fail (< 80) |
|---|---|---|
| Lesson questions `say_it`, `reply_speak`, `read_aloud` | correct; the fix shown in the feedback panel | wrong; the existing feedback and retry |
| Vocab flow `say_it` | correct (implicit review, like other micro checks) | wrong; the item card shows again briefly |
| Review chat (`18`) | correct or `correct_fixed` panel | amber near-miss / wrong panel as today |
| Custom lessons (v6 §3.2c) | `correct` or `correct_fixed` → **next task** (replaces the forced «قولها تاني» for these answers) | `wrong_meaning` path: hint, 2 tries, `gave_answer` |
| Role-play | the character replies; the fix appears as the correction card | the character still replies; the hint «ممكن تقول …» |
| Conversation review (`21`) | ✓ and the scene goes on; `after_correct_eg` or the fix line | hint, second try, the answer, comeback later |
| Free chat (كلام حر) | **no score** (no target): STT → send as the message; the correction card of v6 §3.4 stays | — |

- **Typed answers** in the same places go through the same scorer (one grader), with `accent_spelling` counting as in §4.2. The exact-match shortcut stays.
- `read_aloud`: the target is the shown sentence, so `missing_part` and `word_order` matter most; `register` doesn't apply.

---

## 6. Logging

- `/api/v2/answers` gets: the transcript, `input_mode` (spoken / typed), `score`, the error list, `corrected_tl`, and the verdict: `correct` | `correct_fixed` | `wrong` | `unclear`. `self_rated` is no longer written by new answers (old entries keep it).
- **SRS and stages:** `correct` and `correct_fixed` count as correct, first try if it was the first attempt. Spoken answers now feed **speaking** in SRS (the `skip_srs` flag goes away).
- **Errors:** every `correct_fixed` and `wrong` writes its errors to `v2_errors` with the type, so the existing weak spots learn from them. A `correct_fixed` with the same error type on the same item twice in 7 days marks the item weak in that skill.
- **Question stats** (`16` §9.3): average score per question in admin; the auto-flag rule also flags a question whose average score is under 50 after 20 first tries.
- **Admin:** per learner and per question, the score distribution and the most common error type.

---

## 7. Tasks for Cursor

One task per session, in order, tests included. Prompt:

> Read docs/az-talkie-v2/22-speech-answers.md (whole) and the files it lists. Implement task **SP-x only**. One mic pipeline and one scorer for the whole app: don't fork per screen. The model returns errors, code computes the score. Learners never see the score number. Never write Portuguese or Arabic content yourself. Stop when "Done when" is met and list the files you changed.

**SP0 · Docs.** Copy this doc in; mark the self-rating lines in `00`, `07`, `11`, `16` as replaced; note the §5 change in `09-batches/batch-v6-free-chat.md` §3.2c and `21` §4. Done when: docs updated, nothing else changed.

**SP1 · One mic pipeline.** The shared hook and composer of §3: states, auto-send, the `prompt` vocabulary field in `/api/stt`, the unclear rules (duration, level, artefacts, Arabic), «اكتبها بدل ما تقولها», «مش قادر أتكلم دلوقتي». Replace the review chat's own recorder. Tests: a silent recording is `unclear`, not an attempt; an Arabic transcript asks for Portuguese; two unclear tries offer typing. Done when: the same composer works in a lesson question, the review chat and a custom lesson.

**SP2 · The scorer.** `lib/v2/answers/score`: normalisation, the exact shortcut, the LLM error list, the §4.2 table and caps, thresholds from env, the result checks, the 3 s timeout. Tests: the golden set of §9 gives the expected band for every row; an exact answer makes no model call; a model failure is not an attempt. Done when: the golden set passes and prints a table (transcript, errors, score, band) for Omar.

**SP3 · Lesson questions and the review.** Wire `say_it`, `reply_speak`, `read_aloud`, vocab flow `say_it` and the review chat to SP1 + SP2; remove self-rating; add the `correct_fixed` panel (§4.3). Tests: a 90 shows the fix and passes; a 60 shows the wrong panel; no self-rating UI is left. Done when: Omar answers day 3's speaking questions by voice and sees pass / fix / wrong.

**SP4 · Chat engines.** Custom lessons, role-play and the conversation review use the scorer on task turns (§5): ≥ 80 moves on, < 80 runs the wrong path; free chat only gets STT. Tests: «Queria uma café, por favor.» passes with the um fix and the lesson moves on; «Um chá, por favor.» for a café task fails. Done when: R3 / V1 of the v6 tests pass with the new rule (V1 turns 4 and 7 now move on).

**SP5 · Logging and admin.** §6. Tests: one log entry per attempt with score and errors; `correct_fixed` counts for SRS speaking; two same fixes in 7 days mark the item weak. Done when: Omar sees his scores per question in admin.

---

## 8. Decisions and defaults

Decided (Omar, 2026-12-05):

1. Every mic answer goes through STT and is sent as the answer.
2. An LLM validates it and it gets a score; **≥ 80% passes with a light correction, < 80% is wrong.**

Defaults (Omar can change them):

3. **The learner doesn't see the percentage**, only ✓ / «صح بس الأحسن تقول…» / wrong (this keeps the "counts only, no percentages" rule). Showing it is a one-flag change.
4. **The model lists errors and code computes the score**, so the same mistake always costs the same.
5. **Accents and punctuation don't count when spoken.**
6. **For 80–94 the repeat is optional** («قولها تاني» button), replacing the forced repeat of v6 §3.2c for these answers.
7. **Typed answers use the same scorer.**
8. Free chat has no score (no target); it keeps the correction card.

---

## 9. Golden set (days 1–3) for SP2

Learner: male unless noted. Spoken mode. "Band" is what the scorer must return.

| # | Target | Transcript | Expected errors | Score | Band |
|---|---|---|---|---|---|
| 1 | Bom dia! | bom dia | — | 100 | correct |
| 2 | Bom dia! | boa dia | agreement | 90 | correct_fixed |
| 3 | Bom dia! (morning) | boa noite | meaning_wrong | ≤ 60 | wrong |
| 4 | Chamo-me Omar. | chamo me omar | — (hyphen ignored) | 100 | correct |
| 5 | Chamo-me Omar. | me chamo Omar | brazilian | 90 | correct_fixed |
| 6 | Chamo-me Omar. | Omar | missing_target | ≤ 60 | wrong |
| 7 | Igualmente. | igual mente | — (joined) | 100 | correct |
| 8 | Tudo bem, obrigado. | tudo bem obrigada | agreement | 90 | correct_fixed |
| 9 | Tudo bem, obrigado. | tudo bem | missing_part | 85 | correct_fixed |
| 10 | Como está? (to an elder) | como estás | register | 90 | correct_fixed |
| 11 | Já volto! | já volta | verb_form | 85 | correct_fixed |
| 12 | Já volto! | volto | small_word | 95 | correct |
| 13 | Queria um café, por favor. | queria uma café por favor | agreement | 90 | correct_fixed |
| 14 | Queria um café, por favor. | quero um café | register; courtesy tip | 90 | correct_fixed |
| 15 | Queria um café, por favor. | um chá por favor | wrong_item | ≤ 70 | wrong |
| 16 | Queria um galão, por favor. | queria um galao | courtesy tip; accent 0 | 100 | correct |
| 17 | Só isto, obrigado. | só isso obrigado | small_word | 95 | correct |
| 18 | Só isto, obrigado. | obrigado | missing_target | ≤ 60 | wrong |
| 19 | Até amanhã! | até logo | wrong_item | ≤ 70 | wrong |
| 20 | Igualmente. (reply to Muito prazer) | muito obrigado | meaning_wrong | ≤ 60 | wrong |
| 21 | Estou bem, obrigado. | eu estou bem obrigado | — (harmless eu) | 100 | correct |
| 22 | Uma água, por favor. | um água por favor | agreement | 90 | correct_fixed |
| 23 | Boa tarde! | (0.4 s, «Obrigado.») | — | — | unclear |
| 24 | Boa tarde! | صباح الخير | — | — | unclear (ask in Portuguese) |
| 25 | Tudo bem, obrigada. (female learner) | tudo bem obrigado | agreement | 90 | correct_fixed |
| 26 | Queria um galão, por favor. (typed) | Queria um galao, por favor. | accent_spelling | 97 | correct |
| 27 | Gosto de café. (Manuel: «Pronto, aqui tem o café!») | obrigado | — | 100 | fits_context (+ «وكمان ممكن تقول») |
| 28 | Pronto, obrigado. (paying moment) | posso pagar com cartão? | — | 100 | fits_context |
| 29 | Queria um bolo, por favor. (typed) | Bom dia, queruia um bolo | accent_spelling; courtesy tip | 97 | correct |
