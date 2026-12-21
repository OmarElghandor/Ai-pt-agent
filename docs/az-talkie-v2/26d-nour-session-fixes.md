# 26d · Nour session · fixes after run 3 (config A, commits 1a20044 · 027828c · 3451b4f, 2026-12-21)

Amends `26`, `26b` and `26c`. Where they disagree, **this doc wins**. No code in this document by design.

**Verdict.**
- **The structure works now:**
  - routing is right (4 real teach turns, and «porque» goes to chat);
  - facts survive between sessions;
  - the follow-up template opens S2;
  - memory probes are injected and answered;
  - there is no Egyptian on chat turns;
  - the cost is real (~$0.077 per S1).
- **What's left is conversation quality,** and one simulator problem that makes S1 run 1 partly invalid as a test.
- **Two of the 26c targets were badly set by me** (the opener repeat and director ≤ teach); §1 replaces them.
- **Plan:** one small round (N10), a smoke run, then **one** A run (S1 + S2 × 1). After that, open the matrix. The director cost question is answered by configs C and D, not by more A runs.

---

## 1. Reading of the 26c table

| Fail | Real? | Decision |
|---|---|---|
| S2 r2 T6, two Egyptian lines | real (code) | E27 |
| Invented facts | **partly** | **Real:** «يا عمرو» (wrong name), «واتفرج على مباراة للزمالك» (invented), «انت بتشوف ماتش بنفيكا وانت في مصر؟!» (assumes he lives in Egypt), S2 r2 T6 the beach walk. **Over-calls:** S1 r1 T4 (a claim about Alexandria's weather, not about him), S1 r2 T19 (a question, not a claim). Fix with E21, E24, E25, E26 and H23. |
| «هنبني الجملة كده» ×3 | **not a fail** | It's the Build header, by design, on 3 how-to turns. H22 leaves it out of the repeat metric. |
| Director cost > teach | **target wrong** | After routing got fixed, teach is small, so "director ≤ teach" can never pass. New target: **director ≤ 40% of product cost per S1**. The matrix (C and D) decides whether the director moves off Max. |

What the table didn't catch (from reading the transcripts):

1. **The simulator answered in Arabic from T2 to T22 in S1 r1**, and often in Fusha («بذهب للشاطئ»). So Nour was on `react_arabic` for half the session, and the learner barely tried Portuguese. That run says little about real use (H21).
2. **Question loops that differ in wording:** «Em que altura do ano vais à praia?» ×3, then «Tu vais à praia em junho e setembro?» ×4, then «Tu vais à praia porque gosto de nadar?» ×3, which is also wrong Portuguese. The 80% similarity check misses these (E22).
3. **Dwelling:** S1 r1 talked about the beach from T6 to T21 and reached rain only at T29 (E22).
4. **Repeated Egyptian openers:** «أكيد،» starts about 15 Egyptian lines in S1 r1, and «أنا فاهمة يا عمر» about 6 in S1 r2 (E23).
5. **Nour's own bio drifts:** «وأنا كمان من الإسكندرية» in S1 r1, «زيّي» in S1 r2 (E24).
6. **Wrong season:** S2 r1 «Agora é na primavera» in December (E26).
7. **Truncation is still there:** «Quando vais à pra?» (E28).
8. Some S2 replies end with **no question**, so the learner gets no prompt (T4, T7, T9 of S2 r1) (E29).

---

## 2. Harness

**H21 · The simulator must try Portuguese**
- On free-play turns the simulator writes Portuguese (broken is fine) or a Portuguese/Egyptian mix. **Arabic-only is allowed only on scripted Arabic turns, and at most once in 6 free turns when it lacks a word.** Arabic is Egyptian, never Fusha.
- A free-play message with no Portuguese token, beyond that allowance, is regenerated once, then logged `sim_arabic_only`.
- A new metric `learner_pt_share` (the share of learner turns with Portuguese) is printed per session.
- **A session with `learner_pt_share` under 0.6 is marked INVALID** and its quality metrics are not scored.

**H22 · Metric calibration**
- The opener-repeat metric leaves out the Build header line on `teach:howto` turns, and template lines (opening, close).
- A new **Egyptian-opener metric**: the most repeated first 2 words of Egyptian lines on non-teach turns, with their count.
- The director target becomes **director ≤ 40% of product cost**, per S1 run.

**H23 · Reviewer categories**
- Split `invented_fact` into three:
  - `invented_fact` (a claim about the learner he never made);
  - `wrong_name`;
  - `wrong_world` (a wrong fact about the world, the season or the date).
- **A question is not a claim**, and a claim about a place (its weather, for example) is not a learner fact.
- Only `invented_fact` and `wrong_name` fail the hard check. `wrong_world` is scored.

---

## 3. Engine

**E21 · The learner's name**
- The learner line carries the name in Latin and in Arabic (`Omar` / `عمر`).
- `nour.session.md`: «Call him only by this name, or by nothing.»
- **Code check:** an Arabic word in Nour's reply that is 1–2 letters away from the Arabic name but not equal to it (e.g. «عمرو») triggers one regeneration. If it's still there, the word is replaced with the right name, and `wrong_name` is logged.

**E22 · Question loops and dwelling**
- **Question repeat by meaning:** a Nour question whose content words (without stop words, normalized) overlap ≥60% with any of her **last 6** questions triggers one regeneration, with «you already asked this; ask about something new from the plan». If it's still similar, keep it and log `repeat_question`.
- **Dwelling:** when the same plan word sits in Nour's question 3 replies in a row, or the learner gave the same answer twice, an early director run fires with `stuck` and must return a new focus or `next_layer`.
- **Pacing:** the forced move after 3 blocks (26b E5) becomes **2 blocks** when the learner is not struggling.

**E23 · Varied Egyptian openers**
- If the first word or two of an Egyptian line («أكيد»، «أنا فاهمة») were used to open one of Nour's last 3 Egyptian lines, code drops those words (and the comma after them) and logs `eg_opener_trimmed`.
- `nour.session.md`: «Your Egyptian line reacts to what he actually said, in a new way each time.»

**E24 · Nour's fixed bio**
- A short persona card in `nour.session.md`, which Omar approves. Proposed (Omar can change any line):
  - from **Cairo** (not Alexandria);
  - in Lisbon for 6 years;
  - works in a café near the river;
  - a Sporting fan;
  - likes walking by the Tejo.
- Nour says nothing about her life that contradicts the card. The reviewer field `nour_inconsistent` checks against the card.

**E25 · Memory answers use the facts only**
- A `react_arabic` turn whose message starts with «فاكر / فاكرة / تفتكر» gets the facts list in the trailer, with «answer only from these facts; add nothing».
- **Code check:** after the reply, a learner habit or place that isn't in the facts list (by the facts' key terms) triggers one regeneration, then the line is dropped and `invented_fact` is logged.
- This fixes S2 r2 T6 «بتمشّي على الشاطئ».

**E26 · The world and the learner line**
- The learner line adds «lives in Lisbon» and the current month and season, from the server date: «Now: December, winter».
- `nour.session.md`: «Never assume he lives in Egypt. Never call the season anything but the one in the learner line.»

**E27 · One Egyptian line, enforced everywhere**
- The one-Egyptian-line rule runs in the **final serializer** for every non-teach route, after all other filters and regenerations.
- S2 r2 T6 slipped through because the rule ran before the memory regeneration.

**E28 · Cut words**
- After the stream ends, if the last Portuguese token of a line is 1–3 letters long and isn't in the known-words list (A1 core + map words + words seen in the session), the line is dropped, the reply is regenerated once, and `truncated_line` is logged.
- This catches «à pra?» even when the finish reason looks normal.

**E29 · Every reply hands the turn back**
- On `chat` and `react_arabic` turns, a reply with no question gets the next question of the current layer's `questions` list (one not asked yet) added by code, and `added_question` is logged.
- Only the close may end without a question.

---

## 4. Task N10 and the runs

**N10 · H21–H23, E21–E29**
- Tests:
  - a free-play Arabic-only simulator message beyond the allowance regenerates;
  - a session with `learner_pt_share` 0.4 is INVALID;
  - the Build header is not counted as a repeated opener;
  - «يا عمرو» triggers regeneration and then replacement;
  - «Tu vais à praia em junho e setembro?» after «Em junho e setembro, vais à praia?» counts as a repeat;
  - 3 questions on «a praia» in a row trigger `stuck`;
  - «أكيد،» opening the 2nd Egyptian line in 3 replies is trimmed;
  - a memory answer with «الشاطئ» not in the facts regenerates;
  - the learner line holds «December, winter»;
  - two Egyptian lines after a regeneration end as one;
  - «à pra?» is dropped and regenerated;
  - a `chat` reply with no question gets a layer question added;
  - free talk tests still pass unchanged.
- Omar approves the E24 bio before this task runs live.

**Runs, in this order**
1. **Smoke** × 1, reviewer `sample`.
2. **Config A**, S1 + S2 × **1**, reviewer `full`.

**A passes when:**
- `learner_pt_share` ≥ 0.6;
- 0 `invented_fact` and 0 `wrong_name` (after Omar reads the quotes);
- no `repeat_question` left after regeneration;
- every layer reached in S1;
- the top Egyptian opener ≤ 3;
- director ≤ 40% of product cost (scored, not blocking);
- every earlier 26c target still passes.

**Then the matrix opens:** B, C, D and B-skip, S1 + S2 × 1 each, reviewer `full`. It answers two questions:
- can the director leave Max (C, D)?
- can teach leave Max (B)?
