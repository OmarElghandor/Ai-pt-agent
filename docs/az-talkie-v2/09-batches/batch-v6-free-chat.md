# Conversations v6 · Free chat: a real conversation, like talking to Claude

Decided by Omar on 2026-11-29. **Free talk is no longer a teaching engine.** No goals, no plans, no topic lock, no teach/try beats, no threads. It is one natural, fast chat with Nour, the way it feels to ask Claude "teach me Portuguese" and just talk. Teaching specific things belongs to other agents (role-play scenes, lessons, practice, later an explain agent).

This file replaces the free-talk parts of batch-v3, batch-v4 and batch-v5. Role-play (`batch-rp-2` onwards) is **not** touched.

No code in this document by design.

---

## 1. Why

Every version that put structure on free talk (goal lists, director/judge, locked topics, code-owned teach and try beats) made it feel like a quiz and still broke in new ways. The structure was the problem. Claude is good at this when you let it talk: it follows you, explains when you ask, corrects you kindly, and keeps the context. We give the model that freedom and remove the constraints.

## 2. The product

- One screen, one partner: **Nour**, an Egyptian friend who lives in Lisbon and speaks Egyptian Arabic and European Portuguese.
- The learner writes or speaks anything: Portuguese, Egyptian, or a mix.
- Voice-first, with text. Fast. Good enough to film for marketing.
- **The difference from Praktika and the like:** those apps are translated into Arabic; ours is built for Egyptians. Nour is an Egyptian teacher-friend: between the Portuguese she drops short Egyptian **teacher inserts** — why something is said this way, how it differs from how we'd say it in Arabic, a sound we don't have, a habit of people in Portugal. Not a translation of what she just said.

## 3. The whole design

### 3.1 One model call per turn

- **Model:** `V2_CHAT_MODEL`, default Claude Haiku. Qwen is not used for free chat.
- **Streamed**, plain text. No tags, no JSON, no hidden lines.
- **Input:** system prompt (cached); short learner line; last 30 messages. That's all.

### 3.2 What code still does (only plumbing)

- Teacher inserts rendered by script (Arabic → note style; Latin → conversation).
- Language segments for audio by script; TTS sentence-by-sentence.
- Translate on tap (cached call). Save and resume. Daily cap and cost log.
- Safety: model's judgment + system prompt. No code filters on the reply.

### 3.3 What is removed from free chat

Goals, planner, router/topic lock, threads, teach/try, level guard, anti-robot/Brazilian regen, explain cards, side coach, facts mechanism. Role-play keeps what it uses.

### 3.4 Corrections (side helper, never blocks the chat)

Friend-style correction in the reply. Correction card for severity `accent` and `error`; write to `/api/v2/answers` only for `error`. Parallel grader. Egyptian explanation sheet. «مش صح؟» report.

### 3.5 «ساعدني أرد» (hint, on demand)

One short pt-PT suggestion + Arabic + play. Nothing until the button is pressed.

### 3.6 Other agents = other prompts (later)

Same engine, different system prompt files. Custom-lesson agent is a later batch.

## 4. The system prompt

Kept in `content/v2/chat/nour.system.md`. Code inserts the learner line below it. Nothing else.

## 5. UI

Reuse free-talk chrome without topic chip, survival chips, partner switcher, mission UI. Correction card under learner bubble. Optional starter chips on empty chat. STT without language hint. «محادثة جديدة» in ⋯ menu. Explicit female OmniTTS speaker for Nour's Egyptian audio.

## 6. Acceptance

Script plays 5 scripted conversations through the real API. Transcripts to `scripts/v2/out/` and pasted in chat (not commit message). Hard checks: no empty reply; correction never delays reply; first token under 2s average; no Arabic-letter PT transliteration; no Brazilian «você» to the learner.

## 7. Steps

C1–C7 as in the build plan. One commit each: `free chat v6: C<n> <title>`. Do not push. Do not touch role-play.
