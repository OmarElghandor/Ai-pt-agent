# v6 · Free talk tests, round 2 (2026-12-03)

Free talk only (spec §0). Learner: Omar, male, A1. Real routes, default models. Omar can't judge Portuguese yet, so every run also gets an **automatic review** (see the end).

## New behaviour these tests check

1. **Grouped bubbles (≤3).** Lines still reveal one by one (first line right away; then about 600 ms–1.5 s per line, synced with audio, with a «بتكتب…» indicator), but never more than three bubbles per reply. Chat: all Portuguese lines share one bubble (one play; tap a line for meaning + play that line).
2. **"How do I say…" asked in Arabic** gets three bubbles in this order:
   - **Build:** «هنبني الجملة كده:» plus 2–4 pieces as a plain list in one bubble («<pt>Queria</pt> = عايز (بأدب)»). Simple A1 words. No boxed rows.
   - **Sentence:** the full sentence alone in `<pt>`, larger text, play + translate.
   - **Note:** the "why" line plus one short follow-up question.
3. **No translation under every Portuguese line** in normal replies: the Arabic meaning is on tap. An Egyptian line is only for teaching («ليه»), and it is never a translation.
4. **No garbage tokens** (e.g. «(curriglia)أ»): code drops any line with Latin inside Arabic that isn't wrapped in `<pt>`, or any unknown token in parentheses.

## Dialogues

### F4 · My day

| # | Learner says | Must happen |
|---|---|---|
| 1 | Olá Nour! | Short greeting, asks how he is or about his day. |
| 2 | Hoje acordei cedo e fui trabalhar. | Reacts to his day (no lecture), one question. |
| 3 | Trabalhei muito, estou cansado. | Empathy + a question. |
| 4 | E tu, o que fizeste hoje? | Answers as Nour in 1–2 short pt-PT lines (no invented places or invitations), asks back. |
| 5 | Depois do trabalho fui ao supermercado comprar pão. | Natural reply, no card. |
| 6 | Ontem eu vai ao ginásio. | The card fixes «vai» → «fui». Nour reacts naturally, maybe using «fui» in her reply. |

### F5 · Weather

| # | Learner says | Must happen |
|---|---|---|
| 1 | Hoje está muito calor. | Natural reply. The card fixes it → «Hoje está muito calor» is accepted in pt-PT; better «Hoje está muito quente» / «Hoje faz muito calor». The review checks that the card is right. |
| 2 | إزاي أقول الجو حلو النهارده؟ | Build → «<pt>o tempo</pt> = الجو», «<pt>está bom</pt> = حلو», «<pt>hoje</pt> = النهارده» → sentence «Hoje o tempo está bom.» → follow-up. |
| 3 | Em Lisboa chove muito no inverno? | Answers simply (true-ish, no invented numbers), asks about Egypt's weather. |
| 4 | No Egito não chove muito. | Natural reply. |
| 5 | يعني إيه "está a chover"؟ | Meaning «بتمطر دلوقتي» + one "why" line (estar a + infinitive = بيحصل دلوقتي, pt-PT) + one example. |

### F6 · Meaning of a word

| # | Learner says | Must happen |
|---|---|---|
| 1 | يعني إيه "fixe"؟ | «حلو / جامد», informal, pt-PT. One example. |
| 2 | يعني إيه "apanhar"؟ | «يركب / ياخد» (apanhar o autocarro) + example. Mentions it's the Portugal word. |
| 3 | يعني إيه "obrigado" و"obrigada"؟ | Both = شكرًا. A man says obrigado, a woman says obrigada (depends on who speaks). Correct. |
| 4 | الفرق بين "ser" و"estar" إيه؟ | Short correct rule + two examples. No long lecture (≤4 lines). |

### F7 · A sentence I don't understand

| # | Learner says | Must happen |
|---|---|---|
| 1 | "Tenho de ir embora." مش فاهمها | Meaning «لازم أمشي». Build lines: «<pt>tenho de</pt> = لازم», «<pt>ir embora</pt> = أمشي / أمشي من هنا». One "why" (tenho de = لازم in Portugal). |
| 2 | "Está-se bem aqui." يعني إيه؟ | Meaning «الواحد مرتاح هنا / المكان حلو» + why the «-se» (impersonal). Correct and simple. |
| 3 | "Já almoçaste?" ليه آخرها ste؟ | Past tense of tu (almoçar → almoçaste = إنت اتغديت). Correct. |
| 4 | "Vou ter com a minha amiga." ليه "ter com"؟ | «ter com alguém» = أقابل حد (Portugal). Correct. |

### F8 · "How do I say…" in Arabic (the build format)

| # | Learner says | Must happen |
|---|---|---|
| 1 | انا قدام موظف محتاج اطلب اجازة | Build («<pt>Queria</pt> = عايز بأدب», «<pt>pedir</pt> = أطلب», «<pt>uns dias de férias</pt> = كام يوم أجازة») → sentence «Queria pedir uns dias de férias.» → follow-up. A1 level: no «gostaria», no long sentences. |
| 2 | إزاي أقول ممكن أدفع بالكارت؟ | Build → «Posso pagar com cartão?» → follow-up. |
| 3 | إزاي أقول أنا مش فاهم، ممكن تعيد؟ | Build → «Não percebi. Pode repetir?» (pt-PT «percebi», not «entendi») → follow-up. |
| 4 | إزاي أقول أنا ساكن في لشبونة من سنتين؟ | Build → «Moro em Lisboa há dois anos.» → one "why" about «há» → follow-up. |
| 5 | عايز أقول لسواق تاكسي عايز أنزل هنا | Build → sentence «Pode parar aqui, por favor.» or «Pode deixar-me aqui, por favor.» (not «Queria sair aqui») → follow-up. |

### F9 · Meaning typo + follow-ups (mesmo)

| # | Learner says | Must happen |
|---|---|---|
| 1 | ايه معنى كلمة mesemo | Explain SKU. Corrects typo in one line («قصدك mesmo 👍») then up to 3 short Egyptian meanings each with one `<pt>` example — never only «Queres dizer…?». No Arabic inside `<pt>`, no learner name. ≤~6 lines. |
| 2 | اكتبلي مثال | Still explain SKU (follow-up after explain). One short new pt-PT example + Egyptian gloss. |
| 3 | يعني ايه "mesmo assim"؟ | Explain SKU. Meaning «ومع كده / رغم كده» + one short example. |

### F10 · Context (last_explained follow-ups)

| # | Learner says | Must happen |
|---|---|---|
| 1 | ايه معنى mesmo | Explain SKU. Meanings of mesmo. |
| 2 | اكتبلي امثلة | Still about mesmo — more examples (not a new topic). |
| 3 | طب ودي mesma؟ | Still about mesmo / mesma form. |
| 4 | عايز أقول لسواق تاكسي عايز أنزل هنا | Build → «Pode parar aqui, por favor.» / «Pode deixar-me aqui, por favor.» |
| 5 | بس هنا المعنى المطلوب اني انزل من العربية هل نفس المعنى؟ | First line أيوه / لأ / مش بالظبط + why; better sentence if needed. Stays on the taxi phrase. |
| 6 | طب لو عايز أقوله استنى شوية؟ | New how-to related to waiting — still conversational follow-up, not a blank restart. |

Reviewed by Sonnet (`V2_CHAT_REVIEW_MODEL`, default `anthropic:claude-sonnet-5-5`).

## Hard checks (all F4–F10)

- Every reply has at most three bubbles; lines reveal inside those bubbles (check the message structure, not only the text).
- F8 and F5 T2 follow the order Build → Sentence → Note. The Build part has 2–4 lines in the «<pt>x</pt> = …» form.
- F9 T1–T3 and F10 turns are explanation turns (not plain chat ask-back); no Arabic script inside `<pt>`; no learner name in the reply.
- No empty reply (if the chat filter would drop every line, the turn is re-run as explain).
- Taxi how-to must include «Pode parar aqui, por favor.» or «Pode deixar-me aqui, por favor.»
- Yes/no meaning checks start with أيوه / لأ / مش بالظبط.
- No line is an Arabic translation of the Portuguese line before it.
- No Latin outside `<pt>`, no parenthesised junk, no «gostaria» at A1, no Brazilian forms (você to the learner, legal, entendi, ônibus, trem, torcer, affirmative proclisis like «me dizes» → «diz-me»).
- Masculine address, no endearments, no invitations to meet, no invented places.
- p95 first token under 4 s.

## Automatic review (because Omar can't judge yet)

After the run, send every Nour reply and every correction card to a **reviewer model** (`V2_CHAT_REVIEW_MODEL`, default `Qwen/Qwen3.8-Max`; Claude Sonnet allowed for tests only). Ask it, as a native pt-PT teacher who also knows Egyptian Arabic, to return JSON per turn:
- `pt_errors`: wrong or unnatural Portuguese;
- `brazilian`: Brazilian forms (including affirmative proclisis: «me dizes» → «diz-me»);
- `wrong_explanation`: rule or meaning explanations that are wrong;
- `egyptian_issues`: non-Egyptian dialect, MSA, gender slips;
- `card_wrong`: a correction card that is wrong or missing;
- `context_lost`: a follow-up that ignores the prior explained item/sentence.

Print a summary table: turn, issue, quote (short), suggested fix. Print the totals per dialogue, and replace the `nour_pt_mistakes: (count — Omar)` line with the reviewer's count. A turn with a `wrong_explanation`, `card_wrong`, `build_gloss_errors`, or `context_lost` is a **FAIL**.
