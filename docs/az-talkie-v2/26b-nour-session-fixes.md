# 23b · Nour session · fixes after run 1 (config A, 2026-12-20)

Reports read: A · S1 runs 1–2, A · S2 runs 1–2 (git `6bfcfbd`). Amends `az-talkie-nour-session-spec.md`. Where they disagree, **this doc wins**. No code in this document by design.

**Verdict:** every hard check is green, but several checks and metrics are broken, so the green means nothing yet.
- **S1 run 1** reads well: it follows the layers, the memory probe passes, and Nour answers every «إزاي أقول» correctly.
- **S1 run 2** and **S2 run 2** loop: the same question 3–5 times, near-yes/no questions, and very little Portuguese.

**Do not run configs B–D yet.** Fix the harness first (H1–H8) so the reports tell the truth, then fix the engine (E1–E8), then rerun **config A only**, 2 runs. The matrix comes after that.

---

## 1. What the numbers already show

- **Speed:**
  - chat TTFT 0.26–1.45 s, teach TTFT 1.2–2.3 s;
  - flat input: chat 2.0–3.1k tokens and teach 3.4–4.3k from turn 1 to 40. ✓
- **Chat turn cost:** ~$0.00025.
- **Teach turn cost:** ~$0.006 (T3 of S1 r1, the only Max turn with a price).
- **Teach routing is the main cost and quality problem.** S1 r1 sent **14 of 40** turns to Max. Each director run costs ~$0.006 (an estimate, until H1 is fixed).
- **Estimated config A cost: ~$0.15 per 40-turn session.** About 60% of that is teach turns that shouldn't be teach turns (E1). After E1, the estimate is ~$0.08–0.09.

---

## 2. Harness and report bugs (fix first)

**H1 · Cost unknown whenever cached tokens > 0**
- Every Max call with `cached 1024/1088` shows "cost unknown". The one with `cached 0` shows a price, so the cached-input price is missing from `prices.json`.
- Correct, director, simulator and reviewer are unknown too.
- Fix:
  - when a model has no cached price, use its input price and add a `cached_price_missing` warning to the report;
  - check that every model id used in the run is in the table **before** the run starts, and stop with a clear message if one is missing.

**H2 · The `<pt>` tags break**
- Many Nour lines open `<pt>` and never close it, and the report shows `dropped extra_question: </pt>`.
- The one-question filter splits the raw text on «?», so the closing tag becomes its own "question" and gets dropped. The reviewer then counts the unclosed tag as a `pt_error`.
- Fix: the filter works on **parsed spans and lines**, never on raw text, and the tags are re-serialized after filtering.
- Test: a reply «<pt>Gostas do verão?</pt>» stays exactly the same.

**H3 · The one-question filter drops statements**
- It drops everything after the first «?», including statements and Egyptian lines: «É de março a maio.», «Gosto do sol também!», «Ai, Omar, eu sou do Sporting!», «إنت جدع يا عمر!».
- Fix:
  - drop only the **extra questions**, never statements;
  - if the kept question isn't the last line, move it to the end.
- Test: «A. B? C. D?» becomes «A. C. B?» or «A. B? C.», whichever keeps the plan question. It never becomes «A. B?» alone.

**H4 · The reviewer didn't run**
- "Reviewer: none" in 3 of the 4 sessions. Because of that, `level_drift` shows 0.00 instead of n/a, and the memory probes count 0 of 0 even though S1 T35 answered correctly and S2 r1 T6 failed.
- Fix:
  - the reviewer runs on every session;
  - a reviewer failure is logged with its error;
  - every metric that depends on it shows `n/a (reviewer failed)`;
  - memory probes are scored on **every** scripted probe turn.

**H5 · The invented-fact hard check ignores the reviewer, and the reviewer mixes up two things**
- Fix 1: the hard check fails when the reviewer flags `invented_fact`.
- Fix 2: redefine `invented_fact` in the reviewer prompt as **a claim about the learner** (his life, his habits, what he said) that he never said. Nour talking about **her own** life is allowed (persona), and so is using the learner's name from the learner line.
- Add a separate soft field `nour_inconsistent` for Nour contradicting her own earlier statements.
- Pass the learner line and the facts list to the reviewer.
- **Reviewer findings are written in English**, not in Portuguese.

**H6 · Simulator problems**
1. **False `sim_leak`** on «Ola, Nour! Tudo bem?». The allowed list must include the A1 core (olá, tudo, bem, sim, não, obrigado…), names (Nour, Omar, Lisboa, Alexandria, Egito, Portugal) and accent-free spellings.
2. **Echoing:** it repeats Nour's question back as its answer («Em Alexandria, está calor no verão?»), and it repeats its own sentence 5 times in a row (S2 r2). New checks, each regenerated once, then logged:
   - a learner message that overlaps more than 70% with Nour's last line;
   - a message equal to one of the learner's last 3 messages.
3. **Off-turn greetings:** «olá nour tudo bem» at T7 and «إزيك يا عمر؟» at T31. The prompt says: «Answer what Nour just asked. Greet only at turn 1. You are Omar; you are talking to Nour.»
4. **Scripted "Arabic only" turns** (T29–31) must be **answers in Egyptian to Nour's question**, never «إزاي أقول…». The harness writes the instruction as: «Answer Nour's last question in Egyptian Arabic only, as a statement, no question.»

**H7 · Metric bugs**
- `recall_rate` 1.50 is impossible. Count unique recall targets, and a recall only once.
- `top_closer` picks the opening line. Compute it over Nour's replies after turn 1, using the last line of each reply.
- **Weak words are wrong:** o verão, nadar and chove are "weak" although they were used correctly. A word is struggled only when a correction card **changed that word's own span** (or its article or contraction: do/da/à).

**H8 · Show the routing in the report**
- Under each Nour reply, add the route reason: `teach:howto`, `teach:why`, `react_arabic`, `not_understood`, `chat`.
- Add a count per route to the session end.

---

## 3. Engine fixes (after H1–H8)

**E1 · Teach routing is too wide (the main issue)**

Today every Arabic message goes to Max with the Build format:
- a fact («أنا من إسكندرية»، «بروح الجيم») becomes a translation lesson instead of a reaction;
- «مش فاهم» gets a 6-line Egyptian lecture;
- the Benfica turn gets Build;
- «فاكرة أنا منين؟» gets Build;
- «إزيك» gets Build.

That gives «هنبني الجملة كده» 7 times in one session, pushes the ratio to 0.65 PT:EG, and doubles the cost.

New routing **in session mode only** (free talk keeps v6 §3.2b unchanged):

| Learner message | Route | Model | What Nour does |
|---|---|---|---|
| «إزاي أقول…», como se diz / como digo | `teach:howto` | teach | Build format, as today |
| «ليه…»، «يعني إيه…»، «الفرق…»، porquê | `teach:why` | teach | short explanation (≤3 Egyptian lines) + one example |
| «مش فاهم»، «مش فاهمة»، não percebi | `not_understood` | chat | one Egyptian line saying what she asked, then the **same question in simpler Portuguese**, no lists |
| any other Arabic message (a fact, an answer, a chat line, a memory question) | `react_arabic` | chat | react to the meaning like a friend, then give **one** Portuguese line with what he said («بنقولها: <pt>Sou de Alexandria.</pt>»), then continue in Portuguese |
| Portuguese or mixed | `chat` | chat | as today |

- `react_arabic` and `not_understood` allow exactly one Egyptian line on the chat model. The non-teach filter lets that one line through and still drops any others.
- **Memory questions** («فاكرة…؟») are `react_arabic`. Nour answers from the facts list in one Egyptian line + one Portuguese line. No Build.

**E2 · Learner facts are lost between director runs**

Each director run returns 2–3 facts, and that list **replaces** the old one. That's how the gym fact disappeared and S2 r1 failed its probe. On top of that, the director fills the list with session notes («Omar said خلاص», «showing consolidation…»).

- **Facts are cumulative, in code.** The director returns `new_facts` and optionally `updated_facts` (each with a source index). Code merges them, and nothing is removed unless the learner contradicts it.
- **Facts are only about the learner's life:** where he's from, family, work, routine, likes and dislikes, plans. The prompt gives 3 good examples and 3 bad ones (session behaviour, his sentences, his mistakes).
- Session notes go to a separate field, `progress_notes` (≤60 words), shown to Nour.
- Code rejects a fact whose text quotes a Portuguese sentence of the learner, or that mentions «said», «asked», «repeated» or «showing».

**E3 · The follow-up opening quoted a mistake**

S2 r2 opened with «Lembras-te do 'gosto de gelado porque calor'?», which praises a wrong sentence. S2 r1 opened with no fact at all.
- The opening uses `where_we_stopped` + 1 life fact.
- It never quotes the learner's sentences.
- 2 Portuguese lines + 1 Egyptian line, checked by §5.6 and the facts check.

**E4 · Recall targets are dropped almost every time**

`dropped words: recall:…` shows up in nearly every director run, so the recall rate is 0.
- A recall word is valid when it was **heard at least twice in this session or in the notebook**, and wasn't used by the learner in the last 4 turns.
- Drop the "must be from an earlier layer" rule.
- Log the reason for every drop.

**E5 · The director never decides to move on**

`decision` is missing from every director output, the validator accepted that, and in S1 r2 the session stayed on L1/L2 for 40 turns.
- `decision` is required.
- Code moves `layer_index` on `next_layer`.
- **Pacing rule (code):** after 3 blocks in the same layer, the next run must return `next_layer` or `wrap` unless code facts show a struggle (a struggled word repeated, or a «مش فاهم» in the last block). Otherwise code moves on by itself and logs `forced_next_layer`.
- The trailer tells Nour the current layer, so she stops drifting back.

**E6 · The director turned the session into a quiz**

After the «مش فاهم» turns, its style notes said «only yes/no», «sim ou não», «4–5 words max». Nour obeyed, and the session became a binary drill, which is the opposite of §1.
- The director prompt says: never ask for yes/no questions or for word limits. To simplify, use shorter Portuguese and one Egyptian hint.
- Code drops a style note that contains «yes/no», «sim ou não», «binary» or «only one word», and logs it.
- `nour.session.md` wins over the style notes.

**E7 · Nour repeats herself, and the replies are too thin to learn from by listening**
- **Repeat check (code):** if Nour's question is ≥80% similar to one of her last 3 questions, regenerate once with «you already asked this; react to what he said and move the talk forward». If it's still similar, keep it and log `repeat_question`.
- **Minimum input:** on `chat` and `react_arabic` turns, at least **2 Portuguese sentences**: one statement that models the language (about her, Lisbon, or a recast of what he said) and one question. One-line replies like «E depois?» or «Há sol em Alexandria no verão?» go against the listening goal. Add this rule to `nour.session.md`. Code logs `thin_reply` when a reply has fewer than 2 Portuguese sentences (log only, no regeneration).
- Add a metric: average Portuguese words per Nour reply.

**E8 · The close**
- Today the close is the template line only, and the director's close plan is never used.
- Close = the template line + one Egyptian line built from the end summary («النهارده اتعلمت تقول … و … وبكرة نتكلم عن …») + «Até amanhã!».
- Still template-built, with no model call.

---

## 4. Tasks for Cursor

Same rules as the spec §9: one task at a time, one commit each, do not push, no content writing, no lesson, image or deck generation.

**N6 · Harness and report fixes** (H1–H8)
- Tests:
  - cached tokens with no cached price use the input price and warn;
  - a model missing from the table stops the run before it starts;
  - «<pt>Gostas do verão?</pt>» survives the filter unchanged;
  - «A. B? C. D?» keeps both statements;
  - a reviewer failure makes the dependent metrics n/a;
  - the simulator echo and self-repeat checks regenerate once;
  - «Ola Nour tudo bem» is not a leak;
  - `recall_rate` never goes above 1;
  - a correction that only changes «do» marks only the word next to it as struggled.
- Done when: rerunning the stored A · S1 r1 transcript through the report builder (no model calls) gives a full cost with no "unknown", and correct `top_closer`, weak words and probe counts.

**N7 · Engine fixes** (E1–E8)
- Tests:
  - «أنا من إسكندرية» routes to `react_arabic` on the chat model, with one Egyptian line and one Portuguese line;
  - «مش فاهم» routes to `not_understood`;
  - «إزاي أقول…» still routes to `teach:howto`;
  - facts accumulate across 3 director runs and a fact is never lost without a contradiction;
  - a fact like «Omar said خلاص» is rejected;
  - the follow-up opening never contains a learner sentence;
  - a recall word heard twice is kept;
  - a missing `decision` fails validation;
  - 3 blocks in one layer with no struggle force `next_layer`;
  - a «sim ou não» style note is dropped;
  - a repeated question regenerates once;
  - free talk tests still pass unchanged.
- Done when: config A · S1 + S2 × 2 runs, rerun with real models, show:
  - teach turns ≤8 of 40 in S1;
  - both memory probes passing in both runs;
  - no question repeated 3 times;
  - PT:EG ratio ≥1.5;
  - every layer reached in at least one S1 run;
  - real cost with no "unknown".

**Then** Omar reads the new A reports. If they pass, run the full matrix (spec §8.4).
