# Conversations v5 · Tutor talk: one bilingual friend who teaches, explains and follows you

Decided by Omar on 2026-11-27. **This replaces the free-talk part of batch-v4 (one chat, locked topic, goal-forced replies).** Role-play (scenes on the free-talk engine, `batch-rp-2` onwards) is **not** changed by this file. Where this file disagrees with batch-v3 or batch-v4 about free talk, **this file wins**.

No code in this document by design. Cursor writes the code.

---

## 1. What is wrong with free talk today (read from the code, 2026-11-27)

1. **Teaching is authored only.** `goals/teach.ts` says the model never invents a teach beat, and only `goals/pt-PT.topic-direcoes.json` has `teach` fields (12 goals). Every other topic, generated topics included, asks without teaching. An A1 learner is asked to say things nobody showed him.
2. **The goal is a cage, not a direction.** The character "may not ask about anything else" until the current goal is done, and escalation is counted in turns (2 → ask directly, 3 → help, 4 → give it). The learner feels a script.
3. **No way to step aside and come back.** A mid-chat request changes the locked topic or opens a pack (`paused_for_pack_id`). The old topic and its pending point are lost.
4. **"How do I say X" and rule questions get one line.** The coach prompt (`sideChannel/coachCall.ts`) says «ما تشرحش قواعد، وما تطوّلش». The learner gets the sentence, never the why.
5. **Two voices.** A Portuguese character plus an Egyptian coach on the side. For free talk, where teaching *is* the conversation, this splits one person in two.
6. **The level guard deletes words** and regenerates. Replies come out stiff. A new word should be explained, not removed.

## 2. What stays (reuse, do not rewrite)

- The router and Arabic topic-request patterns (`router/`, `sideChannel/topicRequest.ts`), the greetings detection.
- The goal schema (`ConvoGoal`) and its loaders: authored banks win, then cached generated banks, then a new generation.
- Code goal check (fuzzy examples + keywords, several goals per message) and the keyword plausibility check on model-reported goals.
- Constant-size prompt, last 3 exchanges, streaming, the inline tag parser, the stream filter / final-text-wins rule, the output script guard, the flat-prompt budget test.
- Correction card under the learner bubble, one error at a time, always corrected even when understood.
- Resume (reopen line + pending point), voice-first UI, dev ⋯ menu, metrics, `V2_CONVO_MODEL`.
- The verified conjugation table (`content/v2/conjugations`). **Verb forms are never written by a model** (00 §2) — this applies to every explanation below.
- Progress writes only through `POST /api/v2/answers`.

## 3. The design

### 3.1 One persona, two languages

- Free talk has **one** speaker: a friend who lives in Lisbon and speaks both Egyptian and pt-PT. The persona is **Nour** (the Egyptian friend in `characters.json`), so mixing Egyptian and Portuguese is natural for her.
- **No partner switcher in free talk.** The Inês / Tiago / Nour switch is removed from the free-talk screen; free talk always uses `persona_id` from config (default `nour`). Inês, Tiago and the rest of the cast stay in role-play scenes, where they speak pt-PT only.
- A reply is a sequence of segments, each tagged Egyptian or pt-PT (rich text, 00 §2). Egyptian segments explain, joke and react; pt-PT segments are what the learner hears and copies.
- Audio: pt-PT segments use the persona's Azure pt-PT voice. Egyptian segments use the Egyptian TTS already behind `/api/tts` with `lang: 'ar'` (OmniTTS on RunPod, `arz`); there is no separate coach voice today. Egyptian audio must never block the bubble or the pt-PT audio: request it in parallel, and if it is not ready, play the pt-PT parts and keep a play button on the Egyptian part. The bubble is one bubble.
- The yellow side coach note is **not used** in free talk. (Role-play keeps it.)
- Balance by level: early in a thread more Egyptian, then less. Rule: once an item is taught, the persona stops translating it.

### 3.2 Threads (what we are talking about now)

- A **thread** = a topic the learner is in, plus a small plan. Types: `topic` (directions, the café, my work…), `howto` (a sentence the learner asked for, practised for 2–3 turns), `rule` (a grammar point the learner asked about, practised for 2–3 turns), `chat` (no plan, just talking).
- **The plan is a checklist, not a script:** 6–8 items for a topic, in 2–3 steps of 2–3 items, ending with one small real situation that uses them together (directions: Nour sends you to her house and you tell her where you are).
- **Where the plan comes from:** an authored bank if one exists, then a lesson's core-items if the topic maps to a lesson, then the cache, then **one planner call** (Haiku, non-streamed, validated, cached per language × topic slug, like v3 V7). The planner must return, for every goal, a `teach` beat (tl, ar, meaning_eg) — so teaching works on every topic, not only directions. Authored `teach` still wins.
- Planner checks (code): pt-PT only, no "/" in tl, no Brazilian forms, every goal has examples, keywords and teach. **Verb forms:** the verified table has only ~41 verbs, so the check applies only to forms of lemmas that are in the table (a wrong form of a table verb → drop the goal). Verbs outside the table are allowed and not checked; they are never shown as a conjugation table. A goal that fails is dropped; under 4 goals → retry once → else fall back to a `chat` thread with a coach-free opener.

### 3.3 The rhythm inside a thread

Each item moves through three moves. Code holds which move each item is in.

**(changed 2026-11-28, after the first live runs) Code owns the teach and try beats; the live model owns only the reaction.** When the live model wrote teach and try lines, it taught the wrong things, asked questions the learner could not answer, talked about the lesson («Vamos aprender…») instead of teaching, and drifted out of Egyptian. This is the same split that made the café role-play work:
- The **planner** writes, once per topic, for each item: the teach line (EG meaning + PT item), the try question (`ask_tl`, answerable with only what was taught so far) and 2–3 accepted answers (`examples_tl`). The first items are the most basic words of the topic; question frames come later. Code validates them and emits them as written.
- The **live model** writes only the reaction to the learner: one short Egyptian segment, plus one PT recast if there was a mistake. Max 2 segments, no question (code appends the next beat). In the talk move and for off-plan messages it replies freely (max 2 sentences, ending with a question).
- **Code stitches** reaction + plan beat into one bubble: a miss → the recast + the same try again; a success → the next item's teach + try; after every 2 items done, one talk turn before the next teach, so it doesn't feel like a drill.
- Persona rules: Egyptian only (no راح / كيف / شو), tu form only in pt-PT, never talk about the lesson itself.

1. **Teach:** "عشان نقول يمين بنقول **à direita** 👉" plus one short example line in pt-PT. (Omar's principle: we say it like this, then invite.)
2. **Try:** straight away, a tiny situation that needs it: "Imagina: estás na estação e o café é à direita. Onde é o café?"
3. **Talk:** a natural reply to what the learner said, then the conversation moves on.

- An item's try is passed when the learner's answer matches its accepted answers (code check, same as v3 goal check); the item is **done** after one more correct use, in a talk turn or a later try (2 uses in total). Then code moves the plan pointer forward (forward only — this is the one piece proven to stop repetition).
- **The current goal is a direction, not a lock.** The prompt says "lean toward …" and the persona may answer anything the learner says first. Code nudges only when the learner has been away from the plan for 3 of their messages: the next reply must bring back the current item (soft), and after 5 the persona says it plainly in Egyptian ("تعالى نكمّل الاتجاهات…"). No automatic "coach gives the answer" step.
- «مش عارف» / «مش فاهم» → the persona re-teaches the current item in a different way (a new example, a comparison, an emoji), then a simpler try. Never the bare answer first. After the second «مش عارف» on the same item: give it, ask the learner to repeat, mark it `assisted`, move on.
- When the plan is done: a short Egyptian note in the persona's voice ("كده إنت بتعرف توصف أي طريق 👏"), then the conversation **continues** on the same topic with weak items, or the persona offers 2 related topics as chips. Never a dead end. «خلّص» / «كفاية» ends with the summary.

### 3.4 Stepping aside and coming back (the thread stack)

- The session holds a **stack of at most 2 threads**: the main one and one side thread. Each paused thread keeps its plan pointer, its item moves and its **pending point** (the last question the persona asked in it).
- A new request mid-chat ("طب في محل عايز أسأل دي بكام؟", "عايز المضارع بتاع estar") pushes a side thread. The main thread is paused, not lost.
- A request while already in a side thread **replaces** the side thread (the stack never grows past 2).
- **Coming back:** when the side thread's short plan is done, or the learner says «نرجع» / «كمّل», or the learner answers the old pending point, code pops the side thread and the persona reopens the main one from its pending point ("طيب نرجع: كنا بنقول القهوة على اليمين ولا الشمال؟"). The reopen line is from a template + the pending point, no model call needed.
- Replaces `paused_for_pack_id` for free talk. Opening a role-play from free talk is a separate button, not a thread.

### 3.5 Explain answers: "how do I say", "why", "what is the rule"

This is new and required. The learner can ask in Egyptian at any time, and gets a full, short answer **with the why**, from the same persona, inside the chat. The answer is an **explain card** inside the persona's bubble.

**Detection (code first, cheapest first):**

| Learner asks | Example | Kind |
|---|---|---|
| How do I say X | «إزاي أقول دي بكام؟»، «ازاي اقول انا تعبان» | `howto` |
| What does X mean | «يعني إيه esquina؟» | `meaning` (answered from the item card when X is a known item, no model, as today) |
| Why is it like this | «ليه à مش a؟»، «ليه قال estou مش sou؟» | `why` |
| A rule | «عايز المضارع بتاع estar»، «امتى أستخدم ser؟»، «الفرق بين isto و aquilo» | `rule` |

Patterns live in one file next to `topicRequest.ts`. Anything not matched but in Arabic and containing a question word goes to the explain call with kind `unknown`, which may answer or hand back to the conversation.

**The explain card, `howto`:**
1. The sentence, big, in pt-PT, with play and slow-play, and the meaning. No `say` / Arabic-letter transliteration (00 §2: `say` is retired; pronunciation comes from TTS).
2. **Why it's built like this:** 2–4 Egyptian lines that take the sentence apart, each part coloured by its role (verb, noun, preposition, pronoun groups from 00 §3). Example for «Quanto custa isto?»: Quanto = قدّ إيه · custa = بيكلّف (من الفعل custar) · isto = ده، لحاجة قريبة منك — ولو بعيدة aquilo.
3. **One more example** in a nearby situation (Quanto custa aquilo? / Quanto custam?).
4. **Try it:** one tiny situation that needs the sentence ("قدّامك تيشيرت حلو… اسأل عن سعره").
5. If the sentence needs more than one try or opens a real situation, it becomes a `howto` side thread (3.4) for 2–3 turns, then back.

**The explain card, `rule` and `why`:**
1. The rule in **one** Egyptian line.
2. The rule's block: a conjugation table (5 rows, **from the verified table only**, coloured by class, irregulars marked ⚡), or a formula (à = a + a), or a two-column compare (ser vs estar). A verb that is not in the verified table never gets a table: the card shows examples only, and the request is logged so Omar can add the verb.
3. 2 examples, one of them using the learner's own last sentence when it fits.
4. One common mistake, wrong → right (❌ Sou cansado → ✓ Estou cansado), reusing the known near-miss pairs from 00 §4 when one exists.
5. "نجرّبها؟" → 2–3 quick tries in the chat as a `rule` side thread, then back to the main thread.

**Who writes it:**
- A separate **explain call** (model from `V2_EXPLAIN_MODEL`, default Claude Haiku — accuracy matters more than cost here; non-streamed JSON is fine because the card renders whole). It has its own small fixed prompt and gets: the question, the kind, the last 3 exchanges, the learner's level, and **grounding**: the matching core item / lesson rule (`rule_eg`, common-mistake pairs) when one exists.
- Code then: for verbs in the verified table, replaces any wrong form with the verified one (a form it can't map → the example is dropped); verbs outside the table are left as written, runs the pt-PT/Brazilian check, checks tables have 5 rows, adds audio keys and colours (never `say`). A failed check → one retry naming the problem → else a short answer (sentence + meaning + "هشرحهالك أكتر بعدين") and the chat continues.
- Grounded answers are cached per language × normalized question, so the second learner asking «ليه à مش a» costs nothing.
- An explain answer never counts as a learner mistake. Explaining an item marks it `taught` for that learner.

### 3.6 Corrections and feeling human

- Every reply reacts to the **meaning** first, then corrects one mistake with a natural recast, then moves on: "آه، بتحب القهوة الصبح! بنقولها **gosto de** café. E tu, bebes com leite?"
- The persona has a stable character in `personas.pt-PT.json`: how she talks, a few things about her life she can share (seeds), small humour. She remembers up to 5 facts the learner said in this session (existing facts mechanism) and uses them.
- **Anti-robot checks (code, on the output):**
  - the first 3 words of the reply may not repeat any of the last 3 replies;
  - a short banned list of stock tutor lines (e.g. «Muito bem! Agora…», «Ótimo! Vamos…», «Excelente!» as a whole opener);
  - praise at most every other reply, and specific when given ("قلت à direita من غير مساعدة").
  - One regeneration naming the problem, else strip the offending opener.
- Every reply ends with a question or an invitation (existing rule), never closes the talk.

### 3.7 Level guard, softened

- Free talk only: a word outside the learner's studied items + common words is **allowed** if the persona glosses it in Egyptian in the same reply, or it is shown underlined with «معناها؟» (existing behaviour). Regenerate only when there are more than 3 unglossed outside words.
- Role-play keeps the current guard.

### 3.8 Code layout (keep role-play safe)

- The free-talk tutor path is a **new orchestrator** (e.g. `lib/v2/convo/tutor/runTutorTurn.ts`) that `runFreeTurn.ts` calls at the top for non-scene sessions, the same way it already hands scenes to `runSceneTurn`. Do not rewrite the 1,900-line `runFreeTurn.ts` in place.
- New prompt builder and parser for the tutor (`buildTutorPrompt`, a segments parser). `buildGoalFree.ts` and `parseGoal.ts` are shared with scenes (`sceneMode`) and stay as they are, except for small shared helpers.

## 4. Session state (free talk)

Add to the session, keep the rest:
- `threads[]` (max 2): type, topic slug, title, goals with per-item move (`teach | try | talk | done | assisted`), plan pointer, nudge counter, pending point.
- `active_thread` index.
- `explained[]`: item ids and rule ids explained in this session (max 10, oldest dropped).
- `persona_id`.
Remove from the free-talk path: `teaching_mode` / `teach_shown_for` (replaced by per-item moves), `paused_for_pack_id`.

## 5. The per-turn prompt (constant size)

Six labelled parts, same order as today:
1. **PERSONA** (cached): persona card + rules (bilingual segments, react first, one correction, end with a question, no stock lines).
2. **THREAD** (cached per thread): topic title, place if any, facts (max 5).
3. **EVENT** (code): what happened — correct use of X, mistake Y with recast Z, «مش عارف», back from a side thread, explain just shown.
4. **NOW** (code): the current item and its move, e.g. "move: teach · item: à direita · teach line: … · then a tiny try". Or "move: talk · lean toward: em frente". Or "chat freely".
5. **LAST 3 EXCHANGES** (tl only, as today; Egyptian segments are not added).
6. **ANSWER** contract: segments, the `AR:` line, and the hidden `GOALS:` line (existing format, unchanged parser).

Nothing else is ever added. The 40-turn budget test gets a case with a side thread pushed and popped.

## 6. Prompt to paste into Cursor

Read this file first; for free talk it overrides batch-v3 and batch-v4. Then read batch-v4-one-chat.md, batch-rp-2-scenes-on-free-talk.md (role-play must keep working), `lib/v2/convo/turn/runFreeTurn.ts`, `lib/v2/convo/goals/*`, `lib/v2/convo/sideChannel/*`, AGENTS.md and 00-decisions.md. Implement V1–V9 in order, one commit each as "conversations v5: V<n> <title>", with tests. Do not change any content Portuguese. Do not push; Omar reviews and pushes. If something here is unclear, stop and ask Omar — don't choose.

- **V1 · Persona and bilingual reply.** Persona card for Nour in `personas.pt-PT.json`; free-talk replies become Egyptian + pt-PT segments in one bubble; Egyptian segments use `/api/tts` with `lang: 'ar'` (OmniTTS), fetched in parallel and never blocking the pt-PT audio (§3.1); no side coach note in free talk. Build it as the new tutor orchestrator and tutor prompt/parser from §3.8. Role-play unchanged.
  - Tests: a reply with mixed segments renders as one bubble; role-play still emits the coach note.
- **V2 · Thread state and the stack.** Session fields from §4; push, replace, pop; pending point saved per thread; template reopen line on pop.
  - Tests: push a side thread, answer the old pending point → pops back; a third request replaces the side thread; resume after server restart restores both threads.
- **V3 · Planner with teach beats.** Planner call for topics with no authored bank; every goal gets `teach`; code checks from §3.2; cache per language × slug. Lesson-mapped topics build from core-items and still get generated `teach` where missing.
  - Tests: a generated bank for «carros» has teach on every goal; a goal with a wrong form of a table verb is dropped, and a goal using a verb outside the table is kept; second request hits the cache.
- **V4 · The rhythm.** Per-item moves teach → try → talk → done; done after 2 correct uses; forward-only pointer; soft nudge at 3 off-plan messages, plain Egyptian nudge at 5; «مش عارف» re-teaches differently, second time gives it and marks assisted; plan done → note → continue or 2 chips.
  - Tests: scripted run of the directions bank; an off-plan stretch of 4 messages nudges once; no turn-count escalation remains in the free-talk path.
- **V5 · Explain detection.** Patterns for `howto`, `meaning`, `why`, `rule` (§3.5 table) next to `topicRequest.ts`; `meaning` for known items stays model-free.
  - Tests: «إزاي أقول دي بكام؟» → howto; «ليه à مش a؟» → why; «عايز المضارع بتاع estar» → rule (not a topic request); «عايز أتعلم الاتجاهات» → topic request (not rule).
- **V6 · Explain call and card.** `V2_EXPLAIN_MODEL` (default Haiku); grounding from core items / lesson rules / near-miss pairs; code fixes and checks from §3.5; cache by normalized question; the card UI inside the persona bubble (sentence, why with coloured parts, example, mistake pair, table/formula/compare block, try); «نجرّبها؟» pushes a `howto` or `rule` side thread.
  - Tests: the estar present table always equals the verified table even if the model writes a wrong form; a cached question makes no model call; an explain never writes a learner error.
- **V7 · Human feel.** Anti-robot checks from §3.6 with one regeneration; facts used; praise spacing.
  - Tests: three replies in a row never share an opener; a stock opener is regenerated or stripped.
- **V8 · Softened level guard** for free talk (§3.7); role-play keeps the current guard.
  - Tests: one glossed outside word passes; 4 unglossed words regenerate once.
- **V9 · Golden conversations (acceptance)** in the existing golden harness, run against Qwen and Haiku side by side (V7 of v4), transcripts printed for Omar.

## 7. Golden conversations

**Golden A · directions, a price on the way, a rule, and back** (level 18, typed). The Portuguese below is the target shape, not exact text.
1. «عايز أتعلم الاتجاهات» → directions thread. Nour teaches à direita / à esquerda with emoji, then a tiny try: "Estás na estação e o café é à direita. Onde é o café?"
2. «O café é a direita» → reacts, recasts «à direita» (one correction), next try.
3. «طب لو في محل وعايز أسأل دي بكام؟» → howto explain card: «Quanto custa isto?», the why (quanto · custa from custar · isto near / aquilo far), one more example, a try with a T-shirt. Side thread pushed.
4. «Quanto custa isto?» → reacts like a shop moment ("Dez euros! Barato, não?"), side thread done → pops: "نرجع: كنا عند المحطة… o café é à direita ou à esquerda?"
5. «ليه à مش a؟» → why card: à = a + a, direita is feminine → a direita → à direita; ao = a + o (ao lado); mistake pair ❌ a direita → ✓ à direita. Then «نجرّبها؟» → 2 tries → back to the pending point.
6. «مش عارف» on em frente → re-taught with a new example, simpler try.
7. Plan finished through the house-finding situation → the note → Nour offers 2 chips (o metro, perto/longe).
8. «كفاية» → summary: said, explained, weak.

Checks after every turn: one bubble, ends with a question or invitation, at most one correction, no repeated opener, no unglossed off-level words above the limit, the pending point of the main thread never lost.

**Golden B · a rule first.** «عايز المضارع بتاع estar» → rule card with the 5 verified forms (estou · estás · está · estamos · estão), ser vs estar mistake pair, 3 tries in chat, then Nour turns it into talk ("E tu, como estás hoje?") as a `chat` thread.

**Golden C · just chatting.** «Olá, tudo bem?» → greeting reply + "Sobre o que queres falar?" with chips; «اشتغلت النهارده كتير» → Nour reacts in Egyptian, gives «Hoje trabalhei muito» with a one-line why (trabalhei = past of trabalhar, eu form, from the table), invites the learner to say it, and the chat goes on about work.

## 8. Done when

1. Golden A plays end to end with the chosen model, and Omar reads it as a conversation with a friend, not a quiz.
2. Any topic, generated included, teaches before it asks.
3. «إزاي أقول…» and rule questions always return the sentence **and** the why, with verb forms from the verified table, and the chat returns to where it was.
4. Input tokens stay flat at turn 40 with a side thread pushed and popped.
5. Every role-play scene still passes its golden runs unchanged.
