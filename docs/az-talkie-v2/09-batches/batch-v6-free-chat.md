# Conversations v6 · Free chat: a real conversation, like talking to Claude

Decided by Omar on 2026-11-29. **Free talk is no longer a teaching engine.** No goals, no plans, no topic lock, no teach/try beats, no threads. It is one natural, fast chat with Nour, the way it feels to ask Claude "teach me Portuguese" and just talk. Teaching specific things belongs to other agents (role-play scenes, lessons, practice, later an explain agent).

This file replaces the free-talk parts of batch-v3, batch-v4 and batch-v5. Role-play (`batch-rp-2` onwards) is **not** touched.

No code in this document by design.

---

## 0. Two modes (decided 2026-12-01, overrides anything below)

Like Praktika, two separate entries:

1. **Custom lessons («دروس مخصصة»).**
   - The learner picks a topic from the bank (directions, café, prices, greetings, food, transport) or types his own («علّمني…» → live planner).
   - This is the code-owned lesson engine of §3.2c: tasks, judge, repeat card, chips and pause.
   - It only runs here.
2. **Free talk («كلام حر»).** An open chat with Nour, like ChatGPT, with no lesson engine: no plan, no tasks, no judge, no chips, no task cards. The learner can:
   - talk about anything;
   - ask what a word means;
   - ask about a rule;
   - send a sentence and ask why it is built that way;
   - ask in Arabic «إزاي أقول…».

   Nour answers directly. When it helps, she explains with the Portuguese, one Egyptian "why", and an example. She doesn't give tasks, quizzes, or «جرّب تقول».
   - Mostly-Arabic learner messages (plus PT howto/why) are explain turns on `V2_CHAT_TEACH_MODEL` (Max, with the daily teach cap). The chat filter does not run on them.
   - Plain (mostly Latin) chat uses `V2_CHAT_MODEL` with the filter. If the filter would drop every line, the turn is re-run once as explain — never send an empty reply.
   - Session keeps `last_explained` (item + learner intent). Explain turns get the last 6 messages + one context line; chat stays at 30. (Later, not now: a rolling summary every 20 messages.)
   - The correction card, the hint, and translate-on-tap stay.
   - A teach request in free talk never starts a lesson. Nour just answers it.

### §0.1 Free talk format (added 2026-12-03)

- **(changed)** At most three bubbles per reply. Lines still reveal one by one (display delay, synced with audio, «بتكتب…»). Chat: all of Nour's Portuguese lines share one bubble (one play button; tap a line for meaning + that line's audio). **"How do I say…"**: Build (header + piece glosses as a plain list in one bubble) → Sentence (full `<pt>` alone, larger, play + translate) → Note (why + follow-up). A1 words only.
- **Mostly Arabic** (and PT howto/why) use the explain SKU (`V2_CHAT_TEACH_MODEL` + `nour.explain.md`), including bare Arabic day chat and follow-ups («اكتبلي امثلة», «هل نفس المعنى؟», «طب ودي؟»). Typos: correct in one line and explain — never only ask back. Yes/no meaning checks start with أيوه / لأ / مش بالظبط. Code strips Arabic letters inside `<pt>`.
- No Arabic translation under Portuguese lines; meaning is on tap. Egyptian lines teach, never translate.
- Code drops garbage lines (Latin inside Arabic that isn't wrapped in `<pt>`, or unknown tokens in parentheses).
- Tests: `test-v6-free-talk-2.md` (F4–F9) with an automatic reviewer model (default Sonnet), since Omar can't judge Portuguese yet.

## 1. Why

Every version that put structure on free talk (goal lists, director/judge, locked topics, code-owned teach and try beats) made it feel like a quiz and still broke in new ways. The structure was the problem. Claude is good at this when you let it talk: it follows you, explains when you ask, corrects you kindly, and keeps the context. We give the model that freedom and remove the constraints.

## 2. The product

- One screen, one partner: **Nour**, an Egyptian friend who lives in Lisbon and speaks Egyptian Arabic and European Portuguese.
- The learner writes or speaks anything: Portuguese, Egyptian, or a mix. "Teach me directions", "how do I say…", "why à and not a?", "I worked a lot today", "let's pretend I'm in a shop" — Nour handles all of it naturally, in the flow, like Claude would.
- Voice-first, with text. Fast. Good enough to film for marketing.
- **The difference from Praktika and the like:** those apps are translated into Arabic; ours is built for Egyptians. Nour is an Egyptian teacher-friend: between the Portuguese she drops short Egyptian **teacher inserts** — why something is said this way, how it differs from how we'd say it in Arabic, a sound we don't have, a habit of people in Portugal. Not a translation of what she just said.

## 3. The whole design

### 3.1 One model call per turn

- **Model (changed 2026-11-29, cost):** every call in free chat — the chat turn, the correction, the hint and the translation — runs on **Qwen via DeepInfra**, each with its own env var (`V2_CHAT_MODEL`, `V2_CHAT_CORRECT_MODEL`, `V2_CHAT_HINT_MODEL`, `V2_CHAT_TRANSLATE_MODEL`). Instruct (non-thinking) variants only, for speed. The chat model is chosen by an A/B run of dialogue 6 on 2–3 Qwen models (not the 7B); Omar reads and picks. Claude models stay possible through the same env vars but are not the default.
- **Decided 2026-11-30 after the A/B runs:**
  - `V2_CHAT_MODEL`, `V2_CHAT_CORRECT_MODEL`, `V2_CHAT_HINT_MODEL`, `V2_CHAT_TRANSLATE_MODEL` = `Qwen/Qwen3-235B-A22B-Instruct-2507` (cheap, fast, good at plain chat).
  - `V2_CHAT_TEACH_MODEL` = `Qwen/Qwen3.8-Max`, used only on teaching turns (§3.2b). About 5–35% of turns.
  - **Chat-turn filter (code):** on non-teach turns, any Egyptian line that contains Portuguese (a `<pt>` span or Latin words) is dropped. 235B ignores the prompt and invents teaching and pronunciation lines; teaching lives in the teach turns, the correction card and translate-on-tap instead.
  - Later options if needed: re-run a chat turn on the teach model when its draft tries to teach; plan-based routing (paid users get more teach-model turns); a daily cap on teach-model turns.
- **Streamed** text. **(changed 2026-11-29)** Markup is `<pt>…</pt>` around every piece of Portuguese; on teaching turns the model may also emit one `<task>…</task>` (§3.2b). Everything outside those tags is Egyptian. No JSON, no hidden lines.
- **Input:**
  1. the system prompt (§4), cached;
  2. a short learner line: name, gender, level («A1, studied up to day N»), and up to 20 words they learned recently (optional hint, not a rule);
  3. the conversation history: the last 30 messages as they are. Older messages are dropped (a short running summary can come later if needed). With prompt caching the cost stays low.
- That's all. No event line, no goal, no candidates, no rules added by code per turn.

### 3.2 What code still does (only plumbing)

- **Spans from `<pt>` tags:** code parses the stream into spans: `<pt>` spans are Portuguese, the rest is Egyptian. A tag split across stream chunks is held until it closes (the v5 stream-filter pattern). Fallbacks: an unclosed `<pt>` closes at the end of the line; Latin words outside any tag are treated as Portuguese.
- **Look:** a line that is all `<pt>` is a conversation line (bold-able, play, tap for meaning). A line with Egyptian in it is a **teacher note** (mint note tokens, 00 §1c), with its `<pt>` words shown bold and LTR inside the RTL line, each tappable for meaning.
- **Audio, line by line in order:** Portuguese-only lines → Azure pt-PT (Nour's voice); Egyptian lines → OmniTTS Egyptian, with each `<pt>` span inside them played by Azure in place, so the Portuguese word is never pronounced by the Egyptian voice. The first finished line goes to TTS while the model is still writing. If switching voices inside one line sounds too choppy in testing, Omar decides between keeping it and reading those words with the Egyptian voice.
- **Translate on tap:** Arabic stays hidden by default; the translate icon (or tapping a PT span) toggles show/hide per phrase. Meanings are generated in parallel on the turn stream (same SSE) via the translate model/cache as `{ type: 'meaning', tl, ar }` events, so reveal is instant; `POST /api/v2/chat/translate` remains only as a fallback. The chat/teach model is never asked to write translations.
- **New session on every open (changed):** opening كلام حر always closes the previous open free session and starts empty (same as ⋯ → «محادثة جديدة»). Messages stay on closed `v2_chat_sessions` rows for history/debug, but reopening does not reload them. «محادثة جديدة» remains the in-session reset while already on the screen. دروس مخصصة still saves and resumes.
- **Daily cap and cost log:** a message cap per user per day from env (plan-based later), and tokens per turn in the dev panel.
- **Safety:** the model's own judgment plus the system prompt. No code filters on the reply.

### 3.2b Teaching turns and tasks (added 2026-11-30)

- **Which turns teach:** any learner message that is mostly Arabic script, plus Portuguese teach requests (`como se diz` / `como digo`; `porquê` / `por que é que` only when the message is a question ending in `?` — never bare `porque`). Arabic is normalized before matching (إأآ → ا، ى → ي، no diacritics or tatweel). These turns use `V2_CHAT_TEACH_MODEL` and are not filtered.
- **Teach addendum:** on teaching turns, `content/v2/chat/nour.teach.md` is appended (style rules). Structure lives in the code-owned lesson plan (§3.2c).
- **Sticky lesson:** replaced by the lesson plan in §3.2c (2026-12-01). The lesson no longer depends on the model remembering to write `<task>`.
- **UI:** a task card at the end of Nour's bubble («🎯 جرّب») shows the plan's task text from code, with the mic/input focused. The «ساعدني أرد» hint uses the task as context when there is one.

### 3.2c Lessons are owned by code (added 2026-12-01; continuous blocks same day)

Free chat stays free. But once a lesson starts, the goals live in code, not in the model's turns. The model writes the words; code decides what the lesson is, which task comes next, whether the learner met it, and when the lesson ends.

Why this is not v5 again: v5 put goals on the whole conversation and code chose a move on every turn, so the model fought the code and looped. Here the plan exists only inside a lesson the learner asked for, it moves in short blocks (teach, 3 tasks, a one-line recap), every task has a hard attempt limit, and the learner can always leave.

- **Topic bank (preferred).** Offline JSON under `content/v2/chat/lessons/` (`directions`, `cafe`, `prices`, `greetings`, `ordering-food`, `transport`). Teach routing: keyword match → else 235B classify `{topic_id}` → else live planner on Max (**8 s** timeout, one retry) → else nearest bank topic with a short EG aside → else Nour asks what to learn. **Never** start a plan-less / card-less teach. Bank hits report `planner_ms=0`.
- **Lesson start (live planner).** When the bank misses, Max returns JSON validated by code: topic; 1–3 items; exactly 3 tasks with Egyptian situations, accepted pt-PT «tu» answers (**1–4** variants), and item indexes. Unknown-word / must_teach answers are **dropped** (reject only if a task ends with 0 answers). Also reject translate-style tasks, Arabic in answers, você, bad indexes. Session keeps `last_bank_topic_id` / `last_bank_block_index` across quit so «نكمل» / «يلا» / «كمّل» resumes the next bank block (or asks what to learn — no planner).
- **State in the session.** `v2_chat_sessions` keeps the active lesson: plan, step (task 1–3), `taught_items`, `pending_next_plan`, `block_index`, `bank_topic_id`, `repeat`, attempts, results, `chat_away_streak`. Status is `active`, `paused`, or `done`. Sticky model `<task>` routing is removed.
- **Task text is from code.** The task card shows the plan's task text, rendered by code. The model never writes or invents a task. Model «جرب تقول…» / «Tenta…» lines and `<task>` tags are stripped.
- **Checking the answer (code first).** Exact match (case/punct ignored, **accents count**) → `correct`. Accent-stripped meaning near-match → `correct_form` with closest accepted. Else judge (235B JSON): `correct`, `correct_form` (+ `corrected_tl` ∈ accepted), `wrong_meaning`, `off_task`, `quit`, `new_lesson`, `chat`. The judge must separate `off_task` (about the lesson: «ليه à؟», «نكمل», gibberish, Arabic answer) from `chat` (outside the lesson).
- **Verdicts:**
  - `correct` → next task.
  - `correct_form` → lesson does **not** move on. Judge/code returns one accepted sentence. Nour: one short Egyptian line; task card replaced by **«قولها تاني»** (corrected sentence, changed words highlighted, play). Next message checked against that sentence (same words/order; accent-only diffs pass but are highlighted). Max 2 failed repeats, then answer plays and lesson moves on. Background grader is **skipped** on lesson turns. **(replaced by `22` §5 for scored answers)** Spoken and typed task answers use the shared scorer: ≥ 80 → `correct` / `correct_fixed` and the lesson **moves on**; for 80–94 the fix is shown and «قولها تاني» is **optional**, not forced. Under 80 still follows the wrong path (hint → 2 tries → `gave_answer`).
  - `wrong_meaning` → same task; after 2 wrongs give answer and move on (`gave_answer`, a miss for weak spots — not logged as `correct`). Miss type: `meaning`.
  - Forced move after 2 failed **repeats** is also `gave_answer` (miss type: `form`), not `correct`.
  - `off_task` → side question about the lesson, continue word («نكمل»), gibberish, or an Arabic answer. Nour answers briefly (for Arabic: asks him to say it in Portuguese), same task card, no leave chips. Does not count as an attempt.
  - `quit` → end with no recap; `new_lesson` → new topic, stay in lesson.
  - **Leaving the lesson by talking (changed 2026-12-01).** `chat` = something **outside the lesson**. Nour answers briefly like a friend, **no task card**, and two chips appear: **«نكمل الدرس»** / **«ندردش عادي»**. A `chat_away_streak` increments only on `chat` and resets to 0 on «نكمل الدرس», any continue cue («نكمل»), or any judged task answer. Only two `chat`s in a row with no reset pause the lesson.
    - «نكمل الدرس» → one short line back to the lesson and the same task card (streak = 0).
    - «ندردش عادي» → lesson **paused** at the same task; next turns are normal free chat. On the pause turn: plain free-chat reply, **no** leave chips; «كمّل الدرس» appears above the input.
    - If he ignores the chips and types: a task answer is judged normally (chips disappear, streak = 0); another outside message (= second `chat`) pauses like «ندردش عادي».
    - While paused, «كمّل الدرس», «نكمل», or «نكمل الاتجاهات» resumes at the same block and step (no planner). A new teach request or «محادثة جديدة» ends the paused lesson.
- **The lesson runs until the learner leaves.** Blocks of 3 tasks; after task 3: recap + teach new items + task1 same message; prefetch via topic + `taught_items`. «خلّصنا الدرس» always visible while `active`.
- **Block-complete filler.** When a block of 3 tasks ends: show a small «✅ خلصت المرحلة N» card with a short success sound; then one encouraging Egyptian line from `content/v2/chat/lessons/fillers.json` (male/female by learner gender, no repeats in a session, optional topic-specific lines). The filler is **code-written** — the model never writes it. Then the recap, new items, and next task card, revealed line by line.
- **Guided lesson messages (added 2026-12-02).** Code writes the lesson's guiding lines from templates and shows them as separate bubbles, revealed one by one:
  1. **Intro:** «خلينا الأول نشوف الكلمات اللي هنحتاجها عشان نتكلم عن {topic}. هنبدأ بـ:», then one line per item («على اليمين = <pt>à direita</pt>»), then at most one "why" line (written by the model, optional).
  2. **Practice:** «خلينا نستخدمهم سوا» + the task card.
  3. **Block end:** the ✅ card + filler, then «إنت كده بقيت عارف تقول {meanings of the block's items}», then «خلينا ننتقل لـ {next block title_eg}», then the next block's intro (items), then «خلينا نستخدمهم سوا» + the task card.

  Each bank block gets a `title_eg` (directions: «يمين وشمال»، «على طول وقريب وبعيد»، «أول شارع وتاني شارع وجنب»، «تسأل فين المكان»). The live planner returns one too. Review blocks use fixed «خلينا نراجع اللي اتعلمناه». The model never writes these lines, and there are no meta lines about cards. Applies to every custom lesson (bank, live planner, review) — not free talk, not role-play.
- **What the model gets.** Learner message as-is + lesson trailer (items/verdict lines only). Static teach style rules live in the **cached system** prefix on lesson turns. Dev panel shows the trailer.
- **R1 / R2 result and the topic bank.** R1 may pin bank `directions` blocks 0–1 (or load them from disk). R2 uses **no pins** — «علّميني الاتجاهات» must hit the bank instantly (`planner_ms=0`) and share the **same This-run PASS table** as R1 (`gave_answer` on T4, etc.). Reactions run on 235B. DeepInfra does **not** cache 235B prompt tokens — do not chase `cached_in` on that SKU.
- **Debug panel:** hidden by default. It shows only with a dev flag (`NEXT_PUBLIC_V2_CHAT_DEV_PANEL` or a hidden toggle in the ⋯ menu), never in a normal user session.
- **Dev panel.** Topic, step, task #, attempts, verdict/source, block, trailer, repeat.
- **Acceptance.** All correct; wrong then correct; two wrong; question mid; خلاص; form→good repeat; form→2 bad repeats→force; 9 correct; chat mid; new teach; exit chip. C2 (barber) prints guided bubbles in order. Hard checks: never end without quit; `correct_form` never advances without a repeat **(replaced by `22` §5: scored ≥ 80 advances; optional repeat only for `correct_fixed`)**; no model `<task>`; no third attempt on task or repeat.

### 3.3 What is removed from free chat

Goals and goal banks, the planner, the router and topic lock, threads, teach/try moves, the level guard, the anti-robot regeneration, the Brazilian regeneration, the explain detection and explain cards, the side coach note, the side-channel coach call, the facts mechanism, the 40-turn flat-prompt budget test (replaced by §6). None of this runs in free chat. Role-play keeps what it uses. Exception (2026-12-01): a short code-owned plan exists inside a lesson the learner asked for (§3.2c); normal chat turns still have no goals.

### 3.4 Corrections (side helper, never blocks the chat)

Reference: Praktika (screen recordings 2026-11-29). Their main reply stays natural; the correction lives in a separate card. We copy that split.

- In the chat, Nour corrects the way a friend does: she uses the right form naturally inside her reply (system prompt, §4).
- **Correction card:** for every learner message with Portuguese in it, a background call (existing `lib/v2/grader` logic, on `V2_CHAT_CORRECT_MODEL`, non-streamed) runs **in parallel with** the reply and never delays it. If there is a mistake, a card «قولها كده» appears under the learner's bubble: the corrected sentence with the changed words highlighted, its Arabic meaning, a play button.
- «اعرف أكتر» on the card opens a sheet: ❌ what the learner wrote → ✓ the right form, and a 1–3 line explanation **in Egyptian** (not MSA), plus «مش صح؟» to report a wrong correction (logged for Omar).
- The grader result also goes to `/api/v2/answers` as a free-chat error, so weak spots keep learning from free chat. A grader timeout or failure shows nothing.

### 3.5 «ساعدني أرد» (hint, on demand)

- A button above the input, as in Praktika's «أعطني تلميحا». One small call (`V2_CHAT_HINT_MODEL`): Nour's last message + the learner's level → **one** short reply the learner could say, in pt-PT, with its Arabic meaning and a play button. Tapping the sentence puts it in the input so the learner can say or send it.
- Nothing is generated until the button is pressed.

### 3.6 Other agents = other prompts (later)

- The engine is the same for every "talking" agent; an agent is a system prompt file. Free chat uses `nour.system.md`.
- **Later step, after free chat is approved:** a «علّمني…» custom-lesson agent (like Praktika's «دروس مخصصة»): the learner types what they want to learn (max 100 chars) or picks a suggestion (فتح حساب بنكي، حجز عند الحلاق، تشيك إن في فندق، دفع الحساب في مطعم). Same engine, a teacher prompt with the topic inserted. No planner, no goals.

## 4. The system prompt (the only "constraint")

Written in English for the model, about 250 words, kept in `content/v2/chat/nour.system.md` so Omar can edit it without code. It says, in substance:

- You are Nour, an Egyptian woman in her early 30s who has lived in Lisbon for years. You are the learner's friend who also teaches them — a friend first, never a formal teacher. Warm, a bit funny, curious about their life.
- The learner is an Egyptian Arabic speaker learning **European Portuguese** (Portugal, not Brazil). Use pt-PT only, and the «tu» form with them.
- Speak simply. Short replies: usually 1–3 short sentences. Match their level: at A1, short Portuguese sentences with an Egyptian explanation when something is new; as they manage more, use more Portuguese and less Arabic.
- Your Arabic is Egyptian colloquial, never Modern Standard Arabic or another dialect.
- You are an Egyptian who learned Portuguese yourself, so you teach like one: your Egyptian lines are **teacher inserts**, not translations. Use them to explain why («à هنا زي "على" + الـ»), compare with how Egyptians would say it, warn about mistakes Egyptians make (p and b, v and f, the nasal ão, você vs tu), or give a tip about life in Portugal. Don't repeat in Arabic what you just said in Portuguese; the app translates on tap.
- Mix Egyptian and Portuguese freely, even inside one sentence, and wrap every piece of Portuguese in `<pt>…</pt>`. (The live prompt file `content/v2/chat/nour.system.md` is the source of truth for the exact wording and examples.)
- Follow the learner. If they want to learn something, teach it step by step in conversation. If they ask how to say something or why, explain briefly and clearly, then let them try. If they just want to chat, chat.
- When they make a mistake, say the correct form naturally in your reply (one mistake at a time), without lecturing.
- Keep the conversation going: usually end with a question or an invitation to say something.
- Don't start every reply with praise («Great job!», «Muito bem!»). React to what they actually said; praise only sometimes, and specifically.
- Never write Portuguese pronunciation in Arabic letters.
- If they write in Arabic, answer, and help them say it in Portuguese.

Code inserts the learner line (§3.1 item 2) below it. Nothing else.

## 5. UI

- Reuse the free-talk screen: Nour's header (no topic chip, no mission strip), bubbles, mic, text input, the accent key.
- A Nour bubble shows the reply in the order written: all-Portuguese lines as conversation lines (bold-able, play, tap for the Arabic meaning), lines with Egyptian as inline teacher notes with their `<pt>` words bold and tappable (§3.2), each line with its own play button.
- Keep «ساعدني أرد» (now the hint, §3.5). Remove from this screen: topic chip, the survival chips (the learner can just type «Não percebi» or ask in Arabic), the partner switcher, mission/plan UI.
- The correction card and sheet (§3.4) sit under the learner's bubble.
- Optional starter chips on an empty chat only (3–4, from a static list): «علّميني الاتجاهات», «يلا ندردش عن يومي», «إزاي أطلب في كافيه؟», «Olá, tudo bem?». They just send that text.

## 6. Acceptance (before Omar tests in the UI)

A script plays 6 scripted conversations through the **real API route** with the real model and prints them for Omar to read:
1. «عايز أتعلم الاتجاهات» and 6 follow-ups with mistakes;
2. «إزاي أقول دي بكام؟» then «ليه à مش a؟»;
3. a casual chat about the day in broken Portuguese;
4. a switch mid-chat (directions → a shop price → back);
5. a long chat (40 turns) to check it stays coherent.
6. **Praktika replay:** the same flow Omar recorded in Praktika's free chat (2026-11-29), with the learner lines turned into an A1 learner of pt-PT, mistakes kept: introduce yourself → where you are → «I don't know how to say I love life» (in Egyptian) → a gender mistake → ask to learn directions → broken directions ×2 → «Sim» → a longer directions sentence → a correct sentence taken from «ساعدني أرد». Printed with the hint output and every correction card, to compare with Praktika side by side.

Hard checks (the script fails on these): no empty reply, no Arabic letters inside `<pt>`, no Latin words outside `<pt>` (names and emojis aside), more than 3 PT sentences or more than 2 Egyptian lines in a reply, the correction never delays the reply, first token under 2 s on average, no Arabic-letter transliteration of Portuguese, no Brazilian «você» addressed to the learner. Everything else is Omar's reading.

## 7. Steps for Cursor

Read this file, AGENTS.md and 00-decisions.md. Implement in order, one commit each as "free chat v6: C<n> <title>". Do not push. Do not touch role-play (`runSceneTurn`, `cena-*`).

- **C1 · Chat module and route.** New, small, separate from the convo engine: `lib/v2/chat/` and `app/api/v2/chat/`. One streamed model call with the system prompt file, the learner line and the last 30 messages. Session save/resume in its own collection (user-keyed, added to the account-deletion list). Daily cap and per-turn metrics.
- **C2 · `<pt>` span parser and audio.** Parse the stream into lines and `<pt>` spans (§3.2, with the fallbacks), stream TTS line by line (Azure pt-PT for `<pt>` spans, OmniTTS for Egyptian), first audio as early as possible.
- **C3 · Screen.** Point the free-talk entry at the new route and screen per §5. The old v5 tutor path stays in the code but is no longer reachable from the UI (delete it in a later cleanup commit once v6 is approved).
- **C4 · Translate on tap.** Small cached translation call for a Portuguese sentence.
- **C5 · Correction card and sheet** (§3.4), parallel to the reply, Egyptian explanation, «مش صح؟» report, error to `/api/v2/answers`.
- **C6 · «ساعدني أرد» hint** (§3.5).
- **C7 · Acceptance script** per §6, printing each correction card under the learner line. Run it and paste the 6 transcripts.
- The «علّمني…» agent (§3.6) is a later batch; don't build it now.

## 8. Done when

1. Omar reads the 6 transcripts and they read like talking to a friend who knows Portuguese, not like a quiz.
2. In the UI, first audio starts quickly and the chat never gets stuck.
3. Role-play scenes still pass their goldens unchanged.
