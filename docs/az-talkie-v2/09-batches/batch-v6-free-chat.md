# Conversations v6 · Free chat: a real conversation, like talking to Claude

Decided by Omar on 2026-11-29. **Free talk is no longer a teaching engine.** No goals, no plans, no topic lock, no teach/try beats, no threads. It is one natural, fast chat with Nour, the way it feels to ask Claude "teach me Portuguese" and just talk. Teaching specific things belongs to other agents (role-play scenes, lessons, practice, later an explain agent).

This file replaces the free-talk parts of batch-v3, batch-v4 and batch-v5. Role-play (`batch-rp-2` onwards) is **not** touched.

No code in this document by design.

---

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
  - `V2_CHAT_TEACH_MODEL` = `Qwen/Qwen3.8-Max`, used only on teaching turns: the learner's message is a teaching request (إزاي / ليه / علّميني / يعني إيه / عايز أتعلم / como se diz / como digo / porquê). About 5–35% of turns.
  - **Chat-turn filter (code):** on non-teach turns, any Egyptian line that contains Portuguese (a `<pt>` span or Latin words) is dropped. 235B ignores the prompt and invents teaching and pronunciation lines; teaching lives in the teach turns, the correction card and translate-on-tap instead.
  - Later options if needed: re-run a chat turn on the teach model when its draft tries to teach; plan-based routing (paid users get more teach-model turns); a daily cap on teach-model turns.
- **Streamed** text. **(changed 2026-11-29)** The only markup is `<pt>…</pt>` around every piece of Portuguese, so Nour can mix Egyptian and Portuguese inside one sentence the way Egyptians in Lisbon talk. Everything outside `<pt>` is Egyptian. No other tags, no JSON, no hidden lines.
- **Input:**
  1. the system prompt (§4), cached;
  2. a short learner line: name, gender, level («A1, studied up to day N»), and up to 20 words they learned recently (optional hint, not a rule);
  3. the conversation history: the last 30 messages as they are. Older messages are dropped (a short running summary can come later if needed). With prompt caching the cost stays low.
- That's all. No event line, no goal, no candidates, no rules added by code per turn.

### 3.2 What code still does (only plumbing)

- **Spans from `<pt>` tags:** code parses the stream into spans: `<pt>` spans are Portuguese, the rest is Egyptian. A tag split across stream chunks is held until it closes (the v5 stream-filter pattern). Fallbacks: an unclosed `<pt>` closes at the end of the line; Latin words outside any tag are treated as Portuguese.
- **Look:** a line that is all `<pt>` is a conversation line (bold-able, play, tap for meaning). A line with Egyptian in it is a **teacher note** (mint note tokens, 00 §1c), with its `<pt>` words shown bold and LTR inside the RTL line, each tappable for meaning.
- **Audio, line by line in order:** Portuguese-only lines → Azure pt-PT (Nour's voice); Egyptian lines → OmniTTS Egyptian, with each `<pt>` span inside them played by Azure in place, so the Portuguese word is never pronounced by the Egyptian voice. The first finished line goes to TTS while the model is still writing. If switching voices inside one line sounds too choppy in testing, Omar decides between keeping it and reading those words with the Egyptian voice.
- **Translate on tap:** a `<pt>` span or line shows its Arabic only when tapped, via one small cached translation call. The model is never asked to write translations.
- **Save and resume:** the session keeps the messages. Reopening shows the history and Nour continues; no template line needed.
- **Daily cap and cost log:** a message cap per user per day from env (plan-based later), and tokens per turn in the dev panel.
- **Safety:** the model's own judgment plus the system prompt. No code filters on the reply.

### 3.3 What is removed from free chat

Goals and goal banks, the planner, the router and topic lock, threads, teach/try moves, the level guard, the anti-robot regeneration, the Brazilian regeneration, the explain detection and explain cards, the side coach note, the side-channel coach call, the facts mechanism, the 40-turn flat-prompt budget test (replaced by §6). None of this runs in free chat. Role-play keeps what it uses.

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
