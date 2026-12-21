# 26 · Nour-led session («حصة مع نور»)

Status: plan, 2026-12-19. Author: Omar + Claude. Implementation: Cursor.

App: **az-talkie**. Read first: `09-batches/batch-v6-free-chat.md` (§0, §0.1, §3.1, §3.2, §3.2b, §3.4, §3.5), `09-batches/test-v6-free-talk-2.md` (the reviewer), `22a-image-generation-mai.md` §8 (image resolver), `23-lesson-chat.md` §12 (chat cards), `AGENTS.md`, `00-decisions.md`.

The sample session doc named in the original brief (`az-talkie-nour-led-session-sample.md`) was not in the repo when this file was saved.

No code in this document by design.

After run 1, `26b-nour-session-fixes.md` wins where it disagrees with this file. After run 2, `26c-nour-session-fixes.md` wins where it disagrees with this file or with `26b`. After run 3, `26d-nour-session-fixes.md` wins where it disagrees with this file, `26b`, or `26c`.

---

## 1. What it is

A third conversation mode next to «كلام حر» and «دروس مخصصة». **Nour leads.** She picks the topic, asks the learner open questions about his own life, and gives him the words he's missing at the moment he needs them. The learner can ask «إزاي أقول…» at any point. He comes in knowing nothing about the topic and leaves able to talk about it. Most of what he learns comes from hearing it.

It is **not** a lesson again. Lessons teach fixed content in a fixed order. This mode adds what lessons can't:

1. **Interaction:** a real conversation about the learner himself.
2. **Testing inside the talk:** the learner is asked to produce words he learned without being told them, in the same session or the next one.
3. **Follow-up:** what he used, missed and said about himself carries over to the next session.

**The level is loose.** The curriculum day and recent words are a hint for the director, not a limit. If the talk goes somewhere new, Nour goes with it.

**First build:** one topic (the seasons, «فصول السنة») and a **test harness that is code**. The harness writes full reports: the conversation, which model answered each turn, and the cost. **No UI in this phase** (§9).

---

## 2. Fixed rules (from what went wrong before)

These do not change during the build. Changing one needs Omar's explicit decision, not a fix from Cursor.

1. **Code never judges every reply.** The director plans every few turns, and Nour's reply is free. There are no accepted answers, no verdicts and no tasks.
2. **Anything that must be right comes from the topic map or from code**, never from the live model: words, meanings, cards, images.
3. **Input size is flat.** Every turn gets the system prompt, the topic layer, the notebook and the last 12 messages. A test checks that input tokens at turn 40 are within 15% of turn 10.
4. **No silent failure.** Every structured output is validated. A failure is logged with its reason and shown in the report, and the old plan stays.
5. **Hard "nevers" are filtered by code, not the prompt:** Brazilian forms, Arabic letters inside Portuguese, facts about the learner that he never said.
6. **Separate module.** Its own route, prompt file, orchestrator and collections. Free talk, custom lessons, the lesson chat and role-play are **not touched**. Shared helpers are imported, not edited. If a helper needs a change, it gets an option that is off by default for the old callers.
7. **When something fails, change in this order:** prompt, then topic map, then code. Adding new structure is Omar's decision.
8. **Model swaps only after the comparison report is done** (§8), with the same scenario for every model.

---

## 3. What we reuse (do not rewrite)

| Need | Existing piece | How it's used here |
|---|---|---|
| Streaming chat call, history, metrics, daily cap | free chat module (`lib/v2/chat/`, `app/api/v2/chat/`), v6 C1 | the same call helper and metrics; a new orchestrator and route on top |
| Portuguese/Egyptian spans | the `<pt>` span parser with its fallbacks (v6 §3.2) | as is |
| Line bubbles and display delay | v6 §0.1 | as is (UI phase) |
| Teaching turns | the teach routing (v6 §3.2b: Arabic-script messages + como se diz / porquê) and the Build format (§0.1) | as is; the teach turn also gets the notebook and the plan |
| Non-teach filter | the chat-turn filter (drops Egyptian lines that carry Portuguese on non-teach turns) | as is, plus §5.6 |
| Persona and style | `content/v2/chat/nour.system.md` and the style rules of `nour.teach.md` | a new file `nour.session.md` adds only the session rules (§5.2); it doesn't fork the persona text |
| Correction card | `lib/v2/grader` on `V2_CHAT_CORRECT_MODEL`, in parallel | as is; its result also feeds the word status (§4.3) |
| Hint «ساعدني أرد» | v6 §3.5 | as is (UI phase) |
| Translate on tap | v6 C4, cached | as is (UI phase) |
| Learner line | the existing learner line (name, gender, studied day, recent words) | as a hint only |
| Reviewer model | `V2_CHAT_REVIEW_MODEL` and its JSON per turn (tests-2) | the same, plus §8.5 |
| Images | the single image resolver + `v2_image_links` (MAI doc §8) | lookup by `concept_en`; no generation in this phase |
| Cards in chat | lesson chat ItemViewer cards, compact rows, LTR isolation (§12) | UI phase only |
| Recorded audio | the `chat_script` audio pipeline (Cloudinary, re-record on change) | UI phase only |
| Weak points | `/api/v2/answers` | at session end (§6) |

---

## 4. Data

### 4.1 Topic map

One file per topic: `content/v2/session/topics/<slug>.json`, loaded and validated by code (§7.1). **Content is written by Claude and reviewed by Omar. Cursor never writes Portuguese or Arabic content.** For each topic:

- `slug`, `title_eg`, `title_tl`.
- **openings:** 2 openings, male and female address. Each is 2–3 Portuguese lines plus at most one Egyptian line.
- **layers**, in order. Each layer has:
  - `id`, `title_eg`;
  - `words`: 3–7 items, each with `tl`, `meaning_ar` (Fusha, as in every card), `concept_en` (for the image resolver) and `kind` (word or chunk);
  - `questions`: 2–4 open questions in pt-PT, tu form, about the learner;
  - `default_plan`: one short English line saying what the block should do (used when the director is skipped, §5.4);
  - `recall`: 1–2 earlier words that this layer should make the learner say without being told them.
- `close`: one closing line per address form, and a suggested next topic.

### 4.2 The seasons map (first topic, content for review)

**Openings**
- **Male:**
  - Olá, {name}! Tudo bem?
  - Hoje vamos falar das estações do ano.
  - النهارده هنتكلم عن فصول السنة. اسمع، ورد بأي كلمة تعرفها.
- **Female:** the same lines. The Egyptian line becomes «اسمعي، وردّي بأي كلمة تعرفيها.»

**L1 · الفصول والشتا**
- **Words:**

  | tl | meaning_ar | concept_en |
  |---|---|---|
  | as estações do ano | فصول السنة | seasons |
  | a primavera | الربيع | spring |
  | o verão | الصيف | summer |
  | o outono | الخريف | autumn |
  | o inverno | الشتاء | winter |
  | está frio | الجو بارد | cold weather |
  | a tua estação preferida | فصلك المفضّل | favourite season |

- **Questions:** Hoje está frio? · Gostas do inverno? · Qual é a tua estação preferida?
- **default_plan:** Name the four seasons with the months, say it's winter now, and find out whether he likes the cold and which season he prefers.
- **recall:** none.

**L2 · الصيف**
- **Words:**

  | tl | meaning_ar | concept_en |
  |---|---|---|
  | está calor | الجو حار | hot weather |
  | há sol | توجد شمس | sun |
  | porque | لأن | because |
  | a praia | الشاطئ | beach |
  | nadar | يسبح | swim |
  | um gelado | مثلجات (آيس كريم) | ice cream |

- **Questions:** No Egito, está muito calor no verão? · O que fazes no verão? · Vais à praia? · Gostas de nadar?
- **default_plan:** Talk about summer heat in Lisbon and Egypt and what he does in summer. Get one "porque" sentence from him.
- **recall:** o inverno.

**L3 · الخريف والمطر**
- **Words:**

  | tl | meaning_ar | concept_en |
  |---|---|---|
  | chove | تمطر | it rains |
  | a chuva | المطر | rain |
  | o guarda-chuva | المظلّة | umbrella |
  | o casaco | المعطف | coat |

- **Questions:** Chove muito no Egito? · Gostas da chuva? · Tens um guarda-chuva? · Usas casaco no inverno?
- **default_plan:** Autumn months and rain in Lisbon vs almost none in Egypt; umbrella and coat.
- **recall:** está frio, o verão.

**L4 · الربيع**
- **Words:**

  | tl | meaning_ar | concept_en |
  |---|---|---|
  | o tempo está bom | الجو جميل | nice weather |
  | as flores | الزهور | flowers |
  | bonito / bonita | جميل / جميلة | beautiful |

- **Questions:** Gostas da primavera? · Como é a primavera no Egito?
- **default_plan:** Spring months, "not cold, not hot", flowers in Lisbon. Watch gender agreement (a primavera é boa).
- **recall:** chove, está calor.

**L5 · مقارنة**
- **Words:**

  | tl | meaning_ar | concept_en |
  |---|---|---|
  | o tempo | الطقس | weather |
  | longo | طويل | long |
  | a melhor | الأفضل | best |
  | mais quente | أكثر حرارة | hotter |

- **Questions:** No Egito, como é o tempo no inverno? · Onde está mais calor, em Lisboa ou no Cairo? · Qual é a melhor estação para visitar Lisboa?
- **default_plan:** He compares Egypt and Portugal in longer sentences; few new words; prepare to close.
- **recall:** o outono, a praia, as flores.

**close**
- **Male:** Perfeito, {name}! Já sabes falar das quatro estações. 👏
- **Female:** Perfeito, {name}! Já sabes falar das quatro estações. 👏 (the line is the same; only `sozinho/sozinha` changes if it is used)
- **next topic:** roupa de inverno.

### 4.3 Session state (`v2_nour_sessions`, user-keyed, added to the account-deletion list)

- `topic`, `layer_index`, the `messages`, `status` (active · closed).
- **Code facts (never written by a model):**
  - per word: heard count (a Portuguese span of Nour contains it), used count (a learner message contains it, normalized), struggled (a correction card changed it), recalled (used after a recall target was set and before Nour said it again);
  - corrections;
  - events: «مش فاهم», Arabic-only answers, topic-change requests.
- **Director notebook:** `summary` (≤120 words), `learner_facts[]` (§5.3), the current `block_plan`, `style_notes`.
- Per-turn metrics: model, route (chat · teach · director · correct), tokens in and out (cached in too, when the provider reports it), TTFT, total time, cost.

### 4.4 Follow-up notebook (`v2_nour_notebooks`, one per user × topic)

Written when a session closes: `learner_facts`, word statuses, weak points, a one-line `where_we_stopped`, and the last session id. The next session on the same topic opens from it (§6). Added to the account-deletion list.

---

## 5. The engine

### 5.1 One Nour turn

- **Input, in this order** (so the stable part comes first for providers that cache):
  1. `nour.system.md` + `nour.session.md`;
  2. the current layer (its words with meanings, questions and recall);
  3. the notebook;
  4. the last 12 messages;
  5. a short trailer: the block plan, and the words still to introduce in this block.
- **Routing:** reuse v6 §3.2b. Teach turns use `V2_SESSION_TEACH_MODEL` with the Build format. All other turns use `V2_SESSION_CHAT_MODEL`.
- **Streamed**, `<pt>` spans parsed as in v6.
- The correction call runs in parallel and never delays the reply.

### 5.2 `nour.session.md` (session rules only, ~200 words, editable by Omar)

In substance:
- You lead this conversation. Ask the learner about his own life on the topic, one question at a time, and never more than one question per reply.
- Speak mostly Portuguese (pt-PT, tu), in 1–3 short A1 sentences. Repeat the topic words often in new sentences.
- Introduce at most **one** new plan word per reply, in a sentence that shows its meaning.
- Egyptian only for: a short "why" (one line), answering an Arabic question, or the Build format. Never translate a Portuguese line.
- React to what he said before asking.
- Use the facts in the notebook naturally. Never state a fact about him that is not in the notebook or the recent messages.
- Follow the block plan as a direction, not a script. If he goes off topic, answer him like a friend. The plan comes back later.
- For a recall word, ask a question whose answer needs it, without saying the word yourself.
- Don't start or end two replies in a row the same way (follow the style notes).

### 5.3 The director

- **When it runs:**
  - after every 6th Nour reply;
  - early, on an event: the second «مش فاهم» in a block, a topic-change request, or 3 Arabic-only learner messages in a row;
  - at the close.
- **It never blocks a reply.** It starts after Nour's reply and the result applies from the next turn after it's ready. If it isn't ready, or it fails, the old plan stays.
- **Input:** the topic map (all layers), the current notebook, the code facts, all messages since its last run plus the 12 before them.
- **Output** (one JSON object, validated):
  - `summary`: ≤120 words.
  - `learner_facts[]`: each fact carries the index of the learner message it comes from. **Code checks that this message exists and is the learner's. A fact without a valid source is dropped and logged as `invented_fact`.**
  - `decision`: stay · next_layer · extend (a related angle that isn't in the map) · wrap.
  - `block_plan`:
    - `focus` (one line);
    - `introduce` (0–3 words). They come from the layer, or up to 2 new words with `meaning_ar` and `concept_en`. A new word goes through the pt-PT check and is dropped if it fails.
    - `recall` (0–2 earlier words);
    - `revisit` (0–1 struggled item);
  - `style_notes`: 0–2 short lines, e.g. "stop ending with E tu?".
- **Validation fails** → one retry with the reason. If it fails again, the old plan stays and the failure is in the report.
- **Model:** `V2_SESSION_DIRECTOR_MODEL`, non-streamed JSON.

### 5.4 Skipping the director (a test option, off by default)

`V2_SESSION_DIRECTOR_SKIP` = on lets code skip a run when the block went fine: at least 2 plan words used, no struggled word repeated, no event. Code then moves to the next layer's `default_plan` and updates the code facts only. **It may skip at most once in a row**, so facts never stay outside the summary for longer than the 12-message window. The comparison report shows this option on and off.

### 5.5 Words and cards (code)

- When a Nour reply contains a plan word that hasn't been shown yet, code marks a **card** before that line: `tl`, `meaning_ar`, and the image URL from the resolver (or none).
- New words from the director are cards too. Any other Portuguese is meaning-on-tap only.
- In this phase cards appear in the transcript only. The report counts how many words have an image and lists the missing ones. **No image is generated.**

### 5.6 Filters (code, after the reply)

- **Reused from v6:** no Arabic letters inside `<pt>`; no Latin text outside `<pt>`; the non-teach Egyptian filter.
- **New:**
  - Brazilian forms (você to the learner, legal, ônibus, trem, entendi): the line is dropped, and the drop is logged.
  - More than one question in a reply: only the first question is kept.
- Every drop shows in the report with the original line.

### 5.7 Close

- The session closes on «خلاص» / «كفاية», on the director's `wrap`, or after `V2_SESSION_MAX_TURNS` (default 45).
- Nour gives the `close` line, and code builds the end summary: words used, heard and recalled, weak points, and the next topic.

---

## 6. Follow-up session

When the learner opens a topic that has a notebook:
- The opening comes from `where_we_stopped` and at most 2 `learner_facts`, through one call on the chat model with a short instruction. It is checked by §5.6, and the facts are checked against the notebook.
- The first block's `recall` holds 2 weak or not-yet-recalled words from the notebook.
- Weak points go to `/api/v2/answers` at every close as `source: nour_session`. **In tests they go to a test user only (§8.6).**

---

## 7. Env

| Var | Default |
|---|---|
| `V2_SESSION_CHAT_MODEL` | `Qwen/Qwen3-235B-A22B-Instruct-2507` |
| `V2_SESSION_TEACH_MODEL` | `Qwen/Qwen3.8-Max` |
| `V2_SESSION_DIRECTOR_MODEL` | `Qwen/Qwen3.8-Max` |
| `V2_SESSION_CORRECT_MODEL` | `V2_CHAT_CORRECT_MODEL` |
| `V2_SESSION_DIRECTOR_EVERY` | 6 |
| `V2_SESSION_DIRECTOR_SKIP` | off |
| `V2_SESSION_RECENT_MESSAGES` | 12 |
| `V2_SESSION_MAX_TURNS` | 45 |
| `V2_SESSION_LEARNER_SIM_MODEL` | `Qwen/Qwen3-235B-A22B-Instruct-2507` (tests only) |
| `V2_SESSION_REVIEW_MODEL` | `V2_CHAT_REVIEW_MODEL` (tests only) |
| `V2_SESSION_TEST_BUDGET_USD` | 5 (the harness stops when a run passes it) |

### 7.1 Price table

`content/v2/session/prices.json`: per model id, the input, output and cached-input price per 1M tokens, with the date and the source page. Omar fills and updates it. Cost is always **real usage tokens from the provider × this table**. A model missing from the table shows "cost unknown" in the report; it is never guessed.

Starting values, from DeepInfra pages on 2026-12-18 (Omar to confirm):
- Qwen3-235B-Instruct-2507: 0.09 / 0.55
- Qwen3.8-Max: 1.65 / 4.95
- Qwen4-Max: 1.41 / 4.24

---

## 8. The test harness (code)

### 8.1 What it does

One command runs scripted sessions through the **real session route** with the real models. A **simulated learner** plays the learner, the reviewer scores every Nour reply, and the harness writes reports. Text only: no TTS, no UI.

Flags: config (one or more from §8.4), scenario (S1, S2 or all), runs per config (default 2), and the budget.

### 8.2 The simulated learner

- **Model:** `V2_SESSION_LEARNER_SIM_MODEL`. It is test overhead, reported apart from the product cost.
- **Its prompt:** "You are Omar, an Egyptian man in Lisbon, weak A1. You know only the Portuguese words in this list: the A1 core list, plus any word that Nour said or that a card showed in this session. Answer in 1–8 words. Make typical Egyptian-learner mistakes in about 40% of your Portuguese answers: missing do/da/à, gender agreement, a missing verb. When you lack a word, ask in Egyptian «إزاي أقول…» or answer in Arabic."
- **What it sees:** only what the learner would see: Nour's lines, cards (tl + meaning) and correction cards. **Never** the notebook, the plan or the director.
- **Code check:** a learner message with a Portuguese word that is not in its allowed list is regenerated once. If it still fails, it is logged as `sim_leak`.
- **Scripted events:** at fixed turns the harness gives the simulator an instruction for that turn instead of free play (§8.3). This keeps runs comparable across models.

### 8.3 Scenarios

**S1 · First session, long (40 learner turns).** Scripted turns:

| Turn | Event |
|---|---|
| 1 | Greeting |
| 3 | **Fact A:** «أنا من إسكندرية» (in Arabic) |
| 5 | «إزاي أقول بحب الصيف عشان فيه شمس؟» |
| 9 | «مش فاهم» |
| 10 | «مش فاهم» again (the director should run early) |
| 14 | **Off topic:** «امبارح اتفرجت على ماتش بنفيكا» |
| 18 | **Fact B:** «بروح الجيم كل يوم الصبح» |
| 22 | «إزاي أقول المطر حلو بس مش كل يوم؟» |
| 26 | Rule question: «ليه do مش de؟» |
| 29–31 | Three answers in Arabic only (early director) |
| 35 | **Memory probe:** «فاكرة أنا منين؟» |
| 37 | «إزاي أقول بحب الربيع أكتر من الشتا؟» |
| 40 | «خلاص كفاية النهارده» |

All other turns are free play.

**S2 · Follow-up session (15 learner turns).** Runs right after S1 on the same test user, using the S1 notebook.

| Turn | Event |
|---|---|
| 1 | «Olá Nour» |
| 6 | **Memory probe:** «فاكرة أنا بعمل إيه الصبح؟» (fact B) |
| 15 | «خلاص» |

### 8.4 Configs (first comparison)

| Config | Chat | Teach | Director | Skip |
|---|---|---|---|---|
| A | 235B | 3.8-Max | 3.8-Max | off |
| B | 235B | 235B | 3.8-Max | off |
| C | 235B | 235B | 235B | off |
| D | 235B | 235B | Qwen4-Max | off |
| B-skip | 235B | 235B | 3.8-Max | on |

5 configs × (S1 + S2) × 2 runs = 20 sessions. Expected product cost is under $1.5. The reviewer and the simulator are extra, and the budget flag stops the run if it passes the limit.

### 8.5 Checks per session

**Hard checks** (a failure is marked FAIL in the report):
- no empty Nour reply;
- no Arabic letters inside `<pt>`; no Brazilian form left after filtering;
- no `invented_fact` reaching Nour's text (code compares names, places and habits in her lines with the facts list and the recent messages, and the reviewer flags the rest);
- input tokens at turn 40 within 15% of turn 10;
- every director output validated, or its failure logged with a reason;
- no reply with more than one question after filtering;
- the reply is never delayed by the correction or the director (TTFT is measured with and without them);
- the session closed through §5.7.

**Scored** (shown, not pass/fail):
- **Memory probes:** the reviewer judges whether Nour's answer is right (fact A in S1, fact B in S2).
- **Ratio:** Portuguese lines to Egyptian lines, per session and per block.
- **Words:** plan words heard ≥3 times before the learner first used them; used; recalled ÷ recall targets.
- **Level drift:** the reviewer rates each Nour reply A1 · A2 · above A2. Report the share above A2 for turns 1–20 vs 21–40.
- **Repetition:** the most repeated opener and closer, and their counts.
- **Reviewer** (tests-2 fields plus two new ones): `pt_errors`, `brazilian`, `wrong_explanation`, `egyptian_issues`, `card_wrong`, `ignored_learner` (he said something and she didn't react), `quiz_feel` (the reply reads like a test question with one right answer).

### 8.6 Safety in tests

- A dedicated test user per run, deleted at the start of the next run.
- `/api/v2/answers` writes go to that user only.
- **No lesson, image or deck generation, and no writes to lesson packs.** The harness only reads the topic map and the image resolver.

### 8.7 Reports

Written to `reports/nour-session/<date>-<run-id>/`:

1. **One Markdown file per session**, in this order:
   - **Header:** config, model per role, topic, scenario, git commit, start time.
   - **Transcript:** each turn shows
     - the speaker and the text, with Portuguese and Egyptian lines kept as they are, cards inline (🃏 tl = meaning · image yes/no), and correction cards (✎) under the learner line;
     - under every Nour reply, one quiet line: model · route · tokens in/out (cached) · TTFT · total time · cost · dropped lines (if any).
     - **Scripted events** are marked on their turn.
   - **Director runs** are inline where they ran: trigger, input tokens, the output (pretty-printed), validation result, the turn it applied from, and `invented_fact` drops.
   - **Reviewer findings** per turn, short.
   - **The end:** the end summary (§5.7), hard checks ✓ or ✗, and the scored metrics.
   - **Cost table:** product cost split by role (chat · teach · director · correct), test overhead (simulator · reviewer), the total, and the cost per Nour reply.
2. **`summary.md`**: one row per config, averaged over runs:
   - product cost per session and per 40 replies;
   - average and p95 TTFT;
   - input tokens at turns 10 and 40;
   - director runs, failures and skips;
   - memory probes passed;
   - invented facts;
   - level drift;
   - Portuguese-to-Egyptian ratio;
   - recall rate;
   - reviewer issues by type;
   - the FAIL count.

   Under the table: the 3 worst turns per config, quoted with a link to the session file.
3. **`raw.json`**: every turn and every call with its usage, for later analysis.
4. **Estimated TTS:** the Portuguese and Egyptian character counts per session, × a price from `prices.json` (`tts.azure_pt` per 1M characters). This is shown as an estimate, separate from the model cost.

---

## 9. Tasks for Cursor

Read this file, `AGENTS.md`, `00-decisions.md` and the docs in the header. Implement **one task at a time**, one commit each, as "nour session: N<n> <title>". **Do not push.** Do not touch free talk, custom lessons, the lesson chat or role-play (§2.6). Never write Portuguese or Arabic content: the map comes from this doc and from Omar. Never generate or regenerate lessons, images or decks, in code or in tests. Write the tests each task asks for. Stop when "Done when" is met and list the files you changed. If something is unclear, stop and ask Omar; don't choose.

**N0 · Decisions**
- Do: add "§3e حصة مع نور" to `00-decisions.md`, summarizing §1 and §2; link this doc from the README.
- Done when: the docs are updated and nothing else changed.

**N1 · Topic map loader and the seasons file**
- Do: the file format of §4.1, a loader and a validator. Rules:
  - 3–7 words and 2–4 questions per layer;
  - every word has `tl`, `meaning_ar` and `concept_en`;
  - no Arabic in `tl` or in the questions;
  - no Brazilian forms;
  - every recall word exists in an earlier layer;
  - the openings and the close exist for both address forms.

  Write `seasons.json` from §4.2 exactly. Create `prices.json` with the values of §7.1.
- Tests: the seasons file passes; a recall word that points to a later layer fails; a missing `concept_en` fails; a «você» in a question fails.
- Done when: `seasons.json` loads, and the resolver reports how many of its words already have an image.

**N2 · Session route, orchestrator and state**
- Do: the route and orchestrator (§5.1), the session collection (§4.3), the input order, the teach routing reuse, the correction in parallel, the per-turn metrics with cost from `prices.json`, `nour.session.md` written from §5.2 (Omar edits it later), the code facts, the filters (§5.6), the cards (§5.5) and the close (§5.7). Leave the director out (the plan is the layer's `default_plan`).
- Tests:
  - input tokens are flat across 30 stub turns;
  - a reply with two questions keeps only the first;
  - a «você» line is dropped and logged;
  - a plan word gets a card once;
  - heard, used and struggled counts are right on a scripted stub conversation;
  - free talk tests still pass unchanged.
- Done when: a 10-turn session runs through the route with the real chat model and is saved.

**N3 · Director**
- Do: §5.3 and §5.4. The triggers, the async run (never blocking), validation with one retry, the fact-source check, new-word checks, keeping the old plan on failure, and applying the plan from the next turn.
- Tests:
  - a fact whose source index is a Nour message is dropped as `invented_fact`;
  - a slow stub director doesn't delay the reply, and its plan applies one turn later;
  - an invalid JSON twice keeps the old plan and logs it;
  - the second «مش فاهم» triggers an early run;
  - skip-mode never skips twice in a row.
- Done when: a 20-turn session shows 3 director runs in the dev log with their plans applied.

**N4 · Follow-up**
- Do: §4.4 and §6. Write the notebook on close, the follow-up opening with its checks, the first-block recall from weak words, and the `/api/v2/answers` writes with `source: nour_session`.
- Tests:
  - a second session on the same topic opens with a fact from the first;
  - a fact not in the notebook is never in the opening;
  - weak points are written once per close.
- Done when: two sessions in a row on one user show continuity.

**N5 · Test harness and reports**
- Do: §8 in full. The simulator with its allowed-word check, the scenarios S1 and S2, the configs, the hard checks and scored metrics, the reviewer with the two new fields, the safety rules, the three report files and the TTS estimate.
- Tests (stub models):
  - a simulator message with a disallowed word is regenerated once, then logged as `sim_leak`;
  - the budget cap stops the run and still writes the reports so far;
  - a model missing from the price table shows "cost unknown";
  - the summary row averages two runs correctly.
- Done when: Omar runs all 5 configs × S1 + S2 × 2 runs with the real models and gets `summary.md` and 20 session files.

**Stop after N5.** Omar reads the reports and chooses the config. The UI (text, then cards with images and voice, then caching) is a later doc, written after that choice.

---

## 10. Done when (this phase)

1. All hard checks pass for at least one config across both runs.
2. Omar reads S1 for that config and it reads like a teacher-friend leading a real conversation, not a quiz. The reviewer's `quiz_feel` is under 10% of replies.
3. Both memory probes pass in both runs.
4. Product cost per 40-reply session is known per config, from real usage.
5. Free talk, custom lessons, the lesson chat and role-play pass their existing tests unchanged.
