# 26c · Nour session · fixes after run 2 (config A rerun, git `a5cac81`, 2026-12-20)

Amends `26-nour-led-session.md` and `26b-nour-session-fixes.md`. Where they disagree, **this doc wins**. No code in this document by design. Configs B–D stay closed.

**Verdict:** the run summary is correct. N6/N7 made the reports trustworthy and fixed the facts problem: both gym probes passed, and the layers moved. What still fails comes mostly from **code** (routing, filters, the simulator and the follow-up path), not from Nour's style. One more A rerun is the right next step, but only after the fixes below, and only after the harness fixes are checked on the stored transcripts at no cost.

---

## 0. Answers to the six questions

1. **Another A rerun?** Yes, after N8 and N9. First re-report the four stored transcripts through the fixed report builder (no model calls) to prove the harness fixes. Then do one live A run (S1 + S2 × 2).
2. **`react_arabic` with two Egyptian lines?** Code enforces one. Keep the first Egyptian line, drop the rest, log `extra_eg_dropped`. Never trust the model to count.
3. **Simulator skipping the probe?** Scripted turns that have exact text (greeting, probes, «مش فاهم», the how-to questions, the close) are **injected verbatim by the harness**, with no simulator call. Only free-play turns and turns with an instruction (such as "answer in Arabic only") use the simulator.
4. **Why the S2 opening fell back?** We can't tell from the report, and that is itself the bug (H11). Likely causes:
   - the 2 PT + 1 EG check rejected a valid opening because of the unclosed-tag or line-split issue;
   - the facts check compared English facts with Portuguese text and found no match.

   Either way, the fallback must never be the first-session opening (E14).
5. **Invented facts, real or over-calls?** Both:
   - **Real:** «أنت بتحب الماتشات», «pensava que eras de Lisboa», asking about «summer work» he never mentioned. These are claims about the learner.
   - **Over-calls:** most of the others.

   So the hard check counts only **learner-directed** claims, as classified by a stronger reviewer (H10).
6. **Is 235B good enough as reviewer?** No. It quoted transliteration Nour never wrote and flagged correct Portuguese as wrong. A reviewer must be stronger than the model it judges. Use `Qwen/Qwen3.8-Max` (its price is already in the table). Claude Sonnet is allowed later for spot checks, once its price row exists.

**Out of scope for this round (Omar, 2026-12-20): Brazilian vs pt-PT.**
- The reviewer's `brazilian` field and the Brazilian-form hard check become **info only**. They are printed, but they never fail a session and never count toward a target.
- No fix in this round deals with Brazilian forms.
- The existing code filter stays as it is, with no new work on it.

---

## 1. Harness bugs (fix first)

**H9 · Scripted turns are injected verbatim**
- An event with exact text is sent as is, with no simulator call. It is marked `scripted` in the report.
- An event with an instruction goes to the simulator. If the output fails the instruction twice, the harness sends a fixed fallback line from the scenario file and logs `sim_fallback`.
- The greeting (S1 T1, S2 T1) is exact text, sent verbatim, so it needs no fallback: «Olá, Nour! Tudo bem?» in S1 and «Olá Nour» in S2.
- Fallback lines for the Arabic-only turns (copy into the scenario file exactly as written):
  - **S1 T29:** «في إسكندرية الجو مختلف شوية عن هنا»
  - **S1 T30:** «أنا بحب الربيع أكتر حاجة»
  - **S1 T31:** «الصراحة أنا مش متعود على المطر الكتير ده»
- Probes are always exact text, so the probe count is never 0 of 0 again.

**H10 · Reviewer: stronger model, clearer fields**
- `V2_SESSION_REVIEW_MODEL` = `Qwen/Qwen3.8-Max` (there's no fallback to 235B).
- Every `invented_fact` finding carries a `target` field: `learner` or `nour`.
  - Only `target: learner` counts for the hard check.
  - `target: nour` goes to the soft field `nour_inconsistent`, and only when it contradicts something she said earlier.
- The reviewer gets: the learner line, the facts list, and which lines are **templates** (opening, close, filler). Template lines are not reviewed.
- Quotes must be copied from Nour's text exactly. A quote not found in her reply is dropped and logged as `reviewer_bad_quote`.
- Remove `card_wrong` unless the card's corrected sentence is wrong or the meaning changed. "Card shown" or "card on a later turn" is not a finding.

**H11 · Follow-up opening is visible in the report**
- At the start of S2 the report prints:
  - notebook found (yes/no) and its facts count;
  - follow-up attempted (yes/no);
  - the raw model output;
  - each check with ✓ or ✗ and its reason;
  - the path used: `followup_model`, `followup_template` or `first_session`.
- `first_session` on a topic that has a notebook is a **hard FAIL**.

**H12 · Summary averages per scenario**
- `summary.md` has one row per config × scenario, averaged over its runs. Every metric is averaged, not copied from the first row.
- Cost columns:
  - per session;
  - per Nour reply;
  - normalized "per 40 replies" (per-reply cost × 40), labelled as normalized.

**H13 · Simulator: no greetings, no loops, no Franco**
- After turn 1, a free-play message that is mainly a greeting (olá, tudo bem, إزيك) is regenerated once, then logged.
- The simulator sees its own last 3 messages with «don't repeat these». A message ≥80% similar to one of them is regenerated once.
- Arabic is in Arabic script only. A message with Latin-script Arabic (ezzay, akoul, a2ol) is regenerated once.
- The `sim_leak` tokenizer strips punctuation and accents before matching. «Olá, Nour! Tudo bem?» must not be a leak.
- If loops are still above 3 per session after this, switch only the simulator to Max (it's test overhead) and note it in the report header.

**H14 · Fact source ids are namespaced**
- `source_index` becomes `session_id:index`, so a fact from S1 can't be confused with message 5 of S2. The fact check resolves it against that session.
- The report shows facts with their session.

**H15 · Weak words, the right way**
- A word is struggled only when the correction changed **that word's own tokens**, or the article or contraction attached to it (do/da/no/na/à before it).
- A season word next to a changed preposition elsewhere in the sentence is not struggled.
- Test: «Gosto verão» corrected to «Gosto do verão» marks «o verão» as struggled (the article). «no verão faz calor» corrected to «no verão está calor» does **not** mark «o verão».

**H16 · Prices: warnings, not stops, for non-product rows**
- Omar adds the Max cached-input price and a `tts.azure_pt` row.
- The preflight still stops on a missing product model.
- A missing TTS or cached price is a warning in the header, priced as today.

**Check before the live run:** re-report the 4 stored transcripts with H10–H15, using only the reviewer calls on Max (a few cents) and no Nour, director or simulator calls.

---

## 2. Engine bugs

**E9 · `porque` is not a why-question**
- `teach:why` matches «ليه», «يعني إيه», «الفرق», «porquê» **with the accent**, «por que» **at the start of a question**, and «porque é que…?» **when the message ends with «?»**.
- A plain «porque» inside a statement is `chat`.
- Tests:
  - «Gosto do verão porque há sol.» → `chat`;
  - «Porque é que dizes do?» → `teach:why`;
  - «ليه do مش de؟» → `teach:why`.

**E10 · Chat turns keep no Egyptian at all**
- On `chat`, **every** Egyptian line is dropped, including pure Egyptian lines (`dropPureEg` on).
- Mixed lines are dropped too, as in v6.
- The only Egyptian on a chat turn is the correction card and the cards, which are separate UI.
- Add to `nour.session.md`: «On normal turns write Portuguese only. A recast of his sentence is a pure Portuguese line.»

**E11 · `not_understood` must keep the Portuguese question**
- The one-question filter **prefers a Portuguese question**. On `not_understood` and `react_arabic` it never keeps an Egyptian question if a Portuguese one exists.
- If the reply has no Portuguese question after filtering, regenerate once. If there's still none, append the last Portuguese question Nour asked, rewritten by code only when it's from the map's questions (else repeat it as is), and log `nu_no_pt_question`.

**E12 · Exactly one Egyptian line on `react_arabic` and `not_understood`** (code, see answer 2)

**E13 · Franco-Arabic how-to**
- Route a message to `teach:howto` when it holds ezzay / izay / ezay / azay plus a2ol / a2oul / akol / a2ool, in any order and case.
- This is a backup: the simulator shouldn't produce it after H13, but real learners will.

**E14 · Follow-up opening fallback**
- If the model opening fails its checks twice, use a **follow-up template**, never the first-session opening. Copy the lines exactly:
  - «Olá de novo, {name}!»
  - «Da última vez falámos sobre {title_tl}.» (`title_tl` from the topic map, e.g. «as estações do ano»)
  - **Male:** «أهلاً بيك تاني! المرة اللي فاتت وقفنا عند {last_layer_title_eg}، يلا نكمّل من هنا.»
  - **Female:** «أهلاً بيكي تاني! المرة اللي فاتت وقفنا عند {last_layer_title_eg}، يلا نكمّل من هنا.»
- `{last_layer_title_eg}` is the `title_eg` of the last layer reached, taken from the topic map (e.g. «الخريف والمطر»). The notebook stores `last_layer_id` on close.
- `where_we_stopped` (written by the director, in English) is **never** put into the learner's text. It stays an input for the model opening only.
- The facts check matches on the fact's key terms (place names, gym, rain…), normalized, not on a whole English sentence.

**E15 · Repeat check covers statements too**
- Today only questions are checked. Extend it to the **first Portuguese line** of a reply: ≥80% similar to the first line of one of Nour's last 3 replies → regenerate once with «you already said this; react to his new message».
- This catches «Gosto da chuva, mas não todos os dias.» ×4.

**E16 · Thin reply after filtering**
- When filters leave a `chat` or `react_arabic` reply with fewer than 2 Portuguese sentences, **regenerate once** (changes E7, which only logged).
- Then log `thin_reply` if it's still thin.

**E17 · Nour never quizzes about grammar**
- Add to `nour.session.md`: «Never ask him a question about grammar or about which word is right (há or tem, do or da). Explain grammar only when he asks.»
- Code logs `grammar_quiz` when a Nour question contains a quoted Portuguese word plus «ou» / «ولا», and the reviewer adds the same field.

**E18 · The correction must not change the meaning**
- The grader gets Nour's last line and the last Build sentence as context.
- When the learner's sentence is close to the last Build sentence (≥60% token overlap), the card corrects **toward that sentence**.
- When the corrected sentence would change the meaning (the grader says so in a new `meaning_changed` field), or the overlap between the learner's text and the correction is under 40%, **no card is shown**. Log `card_suppressed`.
- Test: «ozeio mais a primavera» after the Build «Gosto mais da primavera do que do inverno.» → the card shows the Build sentence, never «Odeio…».

**E19 · Cut lines**
- When a stream ends with a length or stop reason that isn't a normal finish, the last line is dropped if it's not a full sentence, and `truncated_line` is logged. This catches «vais à pra».
- Raise `max_tokens` on chat turns if it shows up more than once per session.

**E20 · Director cost down**

The director now costs as much as teach (~$0.049 per S1). Without changing quality:
- the input is the compact map (current and next layer only), the notebook, the code facts, and the messages since its last run (not the extra 12 before them);
- early triggers can't fire twice within 3 turns.

Target: director ≤60% of its current cost per S1. Skip-mode stays a matrix option, as planned.

---

## 3. Tasks for Cursor

Same rules as the spec: one task at a time, one commit each, do not push, no content writing, no lesson, image or deck generation.

**N8 · Harness fixes** (H9–H16)
- Tests:
  - a scripted probe is sent verbatim with no simulator call;
  - a reviewer quote not found in Nour's text is dropped;
  - a `target: nour` finding doesn't fail the hard check;
  - template lines are not reviewed;
  - `first_session` on a topic with a notebook is a FAIL;
  - summary rows average every metric per scenario;
  - «Olá, Nour! Tudo bem?» is not a leak;
  - a Franco-Arabic simulator message is regenerated;
  - namespaced source ids resolve per session;
  - the H15 weak-word cases.
- Done when: the 4 stored transcripts are re-reported with the Max reviewer (no other model calls), and the new report shows the follow-up path, per-scenario averages and learner-directed invented facts only.

**N9 · Engine fixes** (E9–E20)
- Tests:
  - the E9 routing cases;
  - a chat reply with a pure Egyptian line ends with none;
  - a `not_understood` reply keeps the Portuguese question over an Egyptian one;
  - `react_arabic` with 2 Egyptian lines keeps 1;
  - the E13 Franco how-to routes to `teach:howto`;
  - the follow-up template is used after 2 failed openings;
  - a repeated first line regenerates once;
  - a thin reply regenerates once;
  - «há ou tem?» from Nour logs `grammar_quiz`;
  - the E18 card case;
  - a cut last line is dropped;
  - director input contains only the current and next layer;
  - free talk tests still pass unchanged.
- Done when: the live A rerun below passes.

---

## 4. What the A rerun must show (S1 + S2 × 2, Max reviewer)

| Check | Target |
|---|---|
| True teach turns in S1 | ≤ 6 of 40, and no `porque` statement routed to `teach:why` |
| Memory probes | asked verbatim and passed: S1 ×2, S2 ×2 (4 of 4) |
| PT:EG ratio | ≥ 1.5 in every S1 run |
| Egyptian on `chat` turns | 0 lines |
| `react_arabic` / `not_understood` | ≤ 1 Egyptian line every time; every `not_understood` reply has a Portuguese question |
| S2 opening | path `followup_model` or `followup_template` in both runs |
| Invented facts (learner-directed, Max reviewer) | 0 hard fails after Omar reads the quoted turns |
| Opener repeated 3+ times | none |
| `thin_reply` after regeneration | ≤ 2 per session |
| `grammar_quiz` | 0 |
| Correction cards that change meaning | 0 (`card_suppressed` logged instead) |
| Director cost | ≤ teach cost in each S1 run |
| Product cost | printed per session, per reply and normalized per 40, with no "unknown" |

If all pass, Omar reads S1 r1 and S2 r1 in full. If they read like a teacher-friend leading the talk, the matrix (B, C, D, B-skip) can start, with the Max reviewer in every config.
