# 26d · Nour session · simplify and ship (after run 3, 2026-12-21)

Decided by Omar on 2026-12-21. **Replaces every pass/fail target in `26b` and `26c` §4.** The code already written stays. What changes is **what blocks us**. No code in this document by design.

**Why:** the rules got so strict that each run fails on something small, and we keep going in circles instead of shipping. The feature works in structure now: the routing, the facts, the follow-up, the memory and the cost. From here we **ship it, use it, and improve it from real sessions**.

---

## 1. The teaching goals (a checklist, nothing blocks)

**(changed 2026-12-21) Nothing blocks a run.** The report shows these five as ✓ or ✗ at the top. A ✗ is something to read, not a reason to stop. They can break until we have real usage.

1. **He learns the topic words.** Every layer of the map is reached in S1, and most plan words are heard several times before he's asked to use them.
2. **He is asked to use them.** Nour's replies end with a question about him (except the close). Code adds a layer question when a reply has none (26d-old E29, kept).
3. **His mistakes get corrected, correctly.** «إزاي أقول» answers are right, and no correction card changes the meaning of what he said.
4. **Nour remembers him correctly.** She uses his right name, the memory probes are answered from his real facts, and she says nothing about him that he didn't say.
5. **Nothing looks broken.** No empty reply, no cut word, no broken tag.

**Everything else is logged and printed under them:**
- the PT:EG ratio;
- the number of Egyptian lines;
- repeated openers (Portuguese or Egyptian);
- thin replies;
- grammar questions from Nour;
- director cost;
- the reviewer's soft fields;
- Brazilian forms.

These are the list we improve later, from real use.

---

## 2. Places are neutral

- **Nour has no hometown and no city in her persona.** She talks about her life in general terms (what she likes, her routine, her day) and never names a city or a country unless the learner does first.
- **The learner line has no place.** It keeps only the name (Latin and Arabic), gender, level and the current month and season from the date.
- **The seasons map has no fixed places.** Replace these lines in `seasons.json` (content from this doc, as written):

| Layer | Old | New |
|---|---|---|
| L2 question | No Egito, está muito calor no verão? | Na tua cidade, está muito calor no verão? |
| L2 default_plan | …summer heat in Lisbon and Egypt… | …summer heat where he lives… |
| L3 question | Chove muito no Egito? | Chove muito na tua cidade? |
| L3 default_plan | …rain in Lisbon vs almost none in Egypt… | …rain where he lives… |
| L4 question | Como é a primavera no Egito? | Como é a primavera na tua cidade? |
| L5 question | No Egito, como é o tempo no inverno? | Na tua cidade, como é o tempo no inverno? |
| L5 question | Onde está mais calor, em Lisboa ou no Cairo? | Qual é a estação mais quente na tua cidade? |
| L5 question | Qual é a melhor estação para visitar Lisboa? | Qual é a melhor estação para passear? |
| L5 default_plan | He compares Egypt and Portugal… | He compares the seasons where he lives… |

- If the learner names a place, it becomes a normal fact and Nour can use it.

---

## 3. No regeneration at all

**(changed 2026-12-21) No reply is ever regenerated,** in the product or in tests (the simulator included). Every check either does a cheap fix in code or only logs.

**Code fixes (no model call):**
- extra Egyptian lines are dropped (keep the first);
- a wrong learner name is replaced with the right one;
- a line ending in a cut word is dropped;
- a repeated Egyptian opener word is trimmed;
- a reply without a question gets the next layer question added.

**Logged only:**
- a memory answer with a fact he never said;
- a repeated question;
- a thin reply;
- a grammar question from Nour;
- a simulator message with no Portuguese;
- everything in the §1 list.

**Pacing stays:** code moves to the next layer after 2 blocks when he isn't struggling, and the director runs early when Nour is stuck on the same word.

---

## 4. Task N10 (short)

- Do §1–§3:
  - turn the old blocking checks into logs;
  - apply the place changes to the persona, the learner line and `seasons.json`;
  - remove every regeneration (§3);
  - keep the code fixes and the added question.
- Tests:
  - a reply naming «Lisboa» when the learner never did is logged;
  - the learner line has no place;
  - no path calls the model twice for the same turn;
  - «يا عمرو» is replaced with «عمر»;
  - free talk tests still pass unchanged.
- Done when: smoke × 1, then **config A, S1 + S2 × 1**, both run to the end and write their reports. The result of the §1 checklist doesn't matter for this.

## 4b. Result of the N10 run (47ee15a) and the last fixes, N11

Under §4 the run is **done**: smoke and A (S1 + S2) both ran to the end and wrote their reports. The old checks (INVALID, `repeat_question` as a fail, `learner_pt_share` ≥ 0.6) no longer gate anything. **Don't run A again for gates.**

**N11 · Four small fixes, then the UI**
1. **The name fix broke real words (urgent).** The edit-distance check matched شمس, مش, ما, من and لما as «near عمر» and wrote عمر into teaching lines («فيه عمر», «عمر كل يوم»).
   - Replace **only exact variants** from a short list generated from the name (for Omar: «عمرو»), as whole words only.
   - **No edit distance and no regeneration.**
   - Test: «فيه شمس»، «مش كل يوم»، «لما تقارن» stay unchanged, and «يا عمرو» becomes «يا عمر».
2. **Remove what's left of regeneration and gating.**
   - Every regeneration path still in the code goes: the name, the memory answer, the cut word, repeated questions and the simulator.
   - The report header shows only the §1 checklist (✓ / ✗) and the logs. No INVALID, no FAIL.
3. **The place changes weren't applied.**
   - The added questions still came from the old map («No Egito, como é o tempo no inverno?», «Onde está mais calor, em Lisboa ou no Cairo?»). Apply the §2 table to `seasons.json`, and put the §2 persona rule in `nour.session.md`.
   - Nour naming a city is logged only.
4. **Nour is a woman in Egyptian too.** Add to `nour.session.md`: «Your Egyptian uses feminine forms for yourself (عايزة، متحمسة، فاكرة).» Log only.
   - Seen: «كنت عايز أعرف»، «أنا متحمس».

**Done when:** the N11 tests pass and a **smoke × 1** runs to the end. Then the UI starts.

## 5. Next

- **Move to the UI phase now:** a text chat screen first, then cards with images, then voice.
- Omar uses it himself, and the logged items in §1 become the improvement list.
- The model matrix (B, C, D) runs later, only to lower the cost. It doesn't block the UI.
