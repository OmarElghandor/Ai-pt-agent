# 21 · Conversation review («راجع بالكلام»): the last 3 lessons as one live conversation

Status: plan, 2026-12-05. App: **az-talkie** (A-Z Talkie). Author: Omar + Claude. Implementation: Cursor.

Read first: `16-practice-engine.md` (window §3, coverage plan §5.1, stages §6, answer log §9), `09-batches/batch-v6-free-chat.md` §3.2c (checker, judge, verdicts, repeat card, chips) and §0.1 / §3.2 (spans, audio, translate on tap), `roleplay-scenes-guide.md`, `content/v2/plan/pt-PT.core-items.json` days 1–3, `AGENTS.md`.

No code in this document by design.

---

## 0. The one rule: a conversation, not a question bank

The practice engine asks questions. This mode reviews the **same things** (the last 3 lessons, weak points first), but the learner lives a short day in Lisbon and talks to the people of the lessons. Every rule below serves this. A pack or a turn that breaks one of these is wrong, even if it "covers" an item.

1. **Every learner turn answers a person or acts in the scene.** Never "translate", never "اختار", no options, no MCQ, no question counter («السؤال ٥ من ١٠»).
2. **The scene moves forward after every turn:** the time, the place or the people change. The same prompt is never asked twice.
3. **Nour's Egyptian set-up lines describe the moment and the intent, not the answer.** «دونا جراسا الكبيرة في السن دخلت… اسألها عن حالها بأدب» is right. «قول صباح الخير بالبرتغالي» is wrong.
4. **Characters react to what the learner actually said:** they echo the drink he ordered, they answer his question, they reply to his "E tu?".
5. **A mistake is corrected inside the flow** (one Egyptian line + the right sentence to say once), the scene goes on, and the missed item **comes back later in a different moment** (a comeback beat), never the same question again.
6. **Character lines use only what the learner has been taught** (core items, real-world phrases, function words, names). Nothing new is taught here.

---

## 1. The feature in one paragraph

From the مراجعة tab, the learner taps **«راجع بالكلام»**. A conversation opens in the chat screen: Nour (the Egyptian coach) sets a moment in one or two Egyptian lines, a character from the lessons (Manuel at the café, Inês and Tiago at work, Carlos the manager, Dona Graça the neighbour) speaks Portuguese, and the learner answers by voice or text. Code checks every answer against the beat's accepted answers. A correct answer gets a short Egyptian «تمام ✓» and the scene continues. A near answer gets «قولها تاني» with the fixed words highlighted. A wrong answer gets a one-line hint, then the answer. Every answer is logged to the answer log, covers coverage-plan pairs, moves stages, and misses go to weak spots. The conversation is **built in the background** for the learner's window (the last 3 completed lessons), shared by all learners with the same window, and personalised on tap (weak items first, gender, name). About 8–10 minutes, 10–17 learner turns.

---

## 2. What is reused and what is new

| Piece | Reused from | Change |
|---|---|---|
| Window (last 3 completed lessons, positions) | `16` §3 | none |
| Coverage plan, pairs, last chance | `16` §5.1–5.2 | convo answers cover pairs (§6) |
| Answer log, stages, weak spots | `16` §6, §9; `/api/v2/answers` | new `source: convo` (already in the enum) |
| Checker (exact / accent), judge (235B JSON), verdicts, repeat card «قولها تاني», max 2 attempts, chips «نكمل» / «ندردش عادي» | v6 §3.2c | verdicts reused as is; adds `nudge` (§4.2) |
| Chat screen, spans, audio line by line, translate on tap, «ساعدني أرد», mic + text | v6 §0.1, §3.2, §5 | header and end card (§8) |
| Nour persona, Egyptian TTS, cast voices (Azure pt-PT per character) | free chat, role-play | none |
| Fillers (praise lines by gender, no repeats) | `content/v2/chat/lessons/fillers.json` | add a `convo_ack` set (short) |

**New:**

- **Convo packs** (`v2_convo_packs`, shared content, not user-keyed): the scenes and beats for one window.
- **Convo sessions** (`v2_convo_sessions`, one per user × local date, user-keyed, joins the A5 deletion list): the personalised beat order and the progress.
- **The beat engine** (code): walks the beats, branches, slots, follow-ups, comebacks.
- **The background pack builder** (a job) and a simple admin page.

---

## 3. Anatomy of a pack

A pack = one window (e.g. days [3, 2, 1]) → 2–5 **scenes** (a place and a time: «الكافيه الصبح», «الأسانسير العصر», «باب العمارة بالليل») → **beats**.

### 3.1 Lines (what the learner sees and hears)

- **Narration** (Nour, Egyptian): sets the moment. One or two short lines. Never contains the full accepted answer.
- **Character line** (Portuguese, one character): what the person in the scene says. Arabic hidden, translate on tap. Played with the character's voice.
- **Reaction** (after the learner's answer): the ack or the correction (§4), then the next character line.

### 3.2 Learner turns (the beats)

| Kind | What happens | Skills it can cover |
|---|---|---|
| `reply` | A character says a Portuguese line; the learner answers it. | listening (the items in the character line) + speaking or writing (the answer) |
| `act` | Nour sets a moment; the learner says something to someone in the scene. | speaking or writing |
| `act_open` | Like `act`, but the learner chooses (any drink, any greeting that fits). Accepted answers have a **slot** (`{drink}`); the character echoes the chosen value. | speaking/writing + the pattern's "use" check |
| `follow_up` | Runs **only if** the previous answer missed an optional part (no «E tu?» → «ارجع اسأله هو كمان»). | speaking/writing |
| `comeback` | A second moment for the same target. Runs only after a miss on that target in this session, or when the target is weak (§5). | same as the target |

### 3.3 Beat fields

- `id` (stable, deterministic: window key + scene + beat), `scene`, `kind`, `speaker` (character id) for `reply`.
- `narration_eg` (optional), `line_tl` (for `reply`), `line_ar` (translate on tap).
- `accepted`: 1–5 pt-PT answers, with `{name}` (the learner's name) and slots allowed; `accepted_f` where the answer changes for a woman (obrigada, nova).
- `nudge`: answers that are fine Portuguese but not what the moment asks for (Olá to the manager, Tudo bem? to an elder). Optional.
- `hint_eg`: the one-line hint after a wrong meaning. Never contains the answer.
- `help_first_words`: what «ساعدني أرد» shows (one or two words only, e.g. «Queria um…»).
- `after_correct_eg` (optional): a one-line teacher insert shown instead of the plain ack («a todos بتخلي الكل يرد عليك»).
- `next_line`: the character's line after a correct answer, can use the slot («Um {drink}.»).
- `targets`: item ids + pattern ids, each with the skill it covers.
- `optional`: true for real-world-phrase beats; dropped first when the session is long.
- `requires`: for `follow_up` (the condition on the previous answer) and for slot branches (e.g. the «Com leite?» beat runs only if `{drink}` is café or chá).

---

## 4. One learner turn

**Updated 2026-12-05 by `22-speech-answers.md`:** every answer (spoken through STT, or typed) is scored out of 100 by the shared scorer. **≥ 80 passes** (a light correction is shown when under 95, and «قولها تاني» is optional, not forced). **< 80 is wrong** and runs the wrong path below. Where this section says `correct_form` → repeat card, read: ≥ 80 → pass with the fix shown.

**Updated 2026-12-07 (`22` §4.2, lighter grading):** a missing «por favor» / «obrigado» / greeting is only a tip under a passing answer. An answer that fits the moment but doesn't use the target (`fits_context`) passes; the scene goes on, Nour adds «وكمان ممكن تقول: …», and the target stays open for a later comeback.

### 4.1 Checking (same order as v6 §3.2c)

1. **Exact** match with an accepted answer (case and punctuation ignored, accents count) → `correct`.
2. **Accent-only or tiny form difference** → `correct_form` with the closest accepted answer.
3. Match with `nudge` → `nudge` (§4.2).
4. Otherwise the **judge** (235B JSON, the v6 judge with the beat as the task): `correct`, `correct_form` (+ `corrected_tl` ∈ accepted), `wrong_meaning`, `off_task`, `chat`, `quit`.
5. Slots: code reads the slot value from the matched answer (or the judge's `corrected_tl`) and stores it on the session.

### 4.2 What the learner gets

- **`correct`:** a small ✓ on his bubble, one short Egyptian ack from `convo_ack` (code, varied, gender-aware: «تمام ✓»، «بالظبط»، «حلو أوي») or the beat's `after_correct_eg`, then the next character line. **No model call.**
- **`nudge`:** not an attempt. One Egyptian line from the beat's nudge note («ده المدير… فيه طريقة أشيك») and the same moment again.
- **`correct_form`:** one short Egyptian line, then the **«قولها تاني»** card (the corrected sentence, changed words highlighted, play). The next message is checked against it. Max 2 failed repeats → the sentence plays and the scene goes on (`gave_answer`, miss type `form`).
- **`wrong_meaning`:** the beat's `hint_eg` (code). Second wrong → Nour gives the sentence once, the learner gets «قولها تاني» once, then the scene goes on (`gave_answer`, miss type `meaning`). A comeback for that target is queued later in the session.
- **`off_task`** (about the lesson: «يعني إيه galão؟», «ليه um مش uma؟», «مش فاهم»): Nour answers briefly (the v6 explain path on the teach model), then the same character line replays. Not an attempt.
- **`chat`** (outside the scene): a short friendly reply + chips **«نكمل المشهد»** / **«خلّصنا»**. Same rule as v6: two `chat` in a row with no reset end the session (progress is saved).
- **`quit`** or «خلّصنا»: the end card with what was done.
- **Stuck** («مش عارف», silence, or the hint button): «ساعدني أرد» shows `help_first_words` only. Using it makes the answer not first-try.

### 4.3 When the live model is used

- **Never on the correct path.** Acks, character lines, hints and comebacks are written in the pack or by code, so a correct turn is instant and free.
- **Only on:** the judge (when exact and accent checks fail), the one Egyptian line after `correct_form` / `wrong_meaning` when the pack line doesn't fit (optional, 235B with a trailer: beat, learner answer, verdict), and `off_task` / `chat` replies (teach model for explanations, 235B for chat).
- The prompt does not grow: each live call gets the system prompt + the beat trailer + the last 6 messages.

---

## 5. Personalising on tap (code only, no model, under 1 second)

1. **Window** = the learner's current window (`16` §3). Empty (day 1) → the existing empty-state card. Nothing saved.
2. **Pack** = the ready pack for that window key. **(changed 2026-12-05) If it doesn't exist, it is generated right then:** the page shows «بنجهّز المحادثة…», the build runs (§7.2, one build per window key, a second tap waits for the same build), and the conversation opens when it's ready. The page never shows "not ready" for a learner who has a window. Only a build that fails validation twice shows «المحادثة مش جاهزة النهارده» with a button to the MCQ review. The window always comes from the completed lessons (story days skipped), never from the current day number.
3. **Focus targets**, in this order: weak items in the window (`v2_weak_spots`, recent first-try misses), last-chance pairs of the position-3 lesson, uncovered plan pairs, essential items.
4. **Order:** scenes stay in story order. Inside a scene, beats stay in order. For each focus target, its comeback beat is added at the end of the scene where it fits (at most 3 comebacks per session).
5. **Length:** about 8–10 minutes (estimated 30 s per learner turn). If longer, drop `optional` beats first, then comebacks of non-weak targets. Never drop a beat that is the only cover of a core item.
6. **Fill:** the learner's name into `{name}`, the `accepted_f` set for a woman, masculine/feminine acks.
7. **Save** the session (`v2_convo_sessions`: pack id + version, beat order, current beat, attempts, slot values, results, status, resume point). Idempotent like the review: user × local date, a build lock, a second tap resumes.

---

## 6. Logging: answers, coverage, stages, weak spots

- Every judged attempt → `/api/v2/answers` with `source: convo`, `question_id` = beat id, `question_version` = pack version, `session_id`, `first_try`, the answer text (or transcript), verdict, `hint_used`, `time_ms`.
- **Skills:** a spoken answer is `speaking`, a typed answer is `writing`. A `reply` beat also covers `listening` of the items in the character line when the answer is `correct` or `correct_form` (he understood the line).
- **Coverage plan:** a correct first try covers the beat's target pairs (phrase speaking/writing, word writing, the pattern's "use" check for `act_open` with a pattern). `gave_answer` covers nothing and is a miss.
- **Stages (`16` §6):** a correct first-try production here is "a correct use in a conversation" (stage 3 evidence). Each scene counts as one **situation** for graduation, separate from the lesson's own situation.
- **Weak spots:** misses go to `v2_weak_spots` with the miss type: `meaning`, `form`, `article_gender` (um/uma), `accent`, `politeness` (only from nudges repeated twice), `time_of_day` (bom dia / boa tarde / boa noite). Tomorrow's personalisation (§5) and the MCQ review both read them.
- **No double work:** pairs covered here are removed from today's MCQ review plan if the MCQ session is built after the conversation (`16` §5.1 "removed from the plan").

---

## 7. Building packs in the background

### 7.1 When

- When a lesson becomes `completed`, the learner's next window is known. A job builds the pack for that window key if it doesn't exist yet. Most learners share windows, so most taps find a ready pack.
- The 3 packs of §9 are hand-written seeds for windows [1], [2, 1] and [3, 2, 1].

### 7.2 How

- **One model call** per pack (env `V2_CONVO_PACK_MODEL`, default the lesson-generation model). Input: the window's core items (tl, eg, tl_f, role heard/said, replies_to, variant_group, priority, forms), real-world phrases, the cast and each lesson's situation, the function words known by that day, the rules of §0, and the seed packs of §9 as examples. Output: the pack (scenes, beats, all fields of §3.3).
- **Code checks (fatal):**
  - every Portuguese word in character lines and accepted answers is known by the window's newest day (core items, real-world phrases, function words, names);
  - every core item with role `said` / produce is a learner target at least once; every `heard` item appears in a character line; every essential item has a comeback beat;
  - every `variant_group` (bom dia / boa tarde / boa noite) gets a moment with a clear time of day;
  - 1–5 accepted answers per beat, pt-PT only, «tu» between peers, «o senhor / a senhora» with elders and the manager, no Brazilian forms, no "/" in a sentence;
  - narration is Egyptian, contains no full accepted answer, and never uses «ترجم»، «اختار»، «السؤال»;
  - 10–17 learner turns, 2–5 scenes, never two `act` turns in a row with the same person and no character line between them;
  - at least one `act_open` with a slot when the window has a pattern with `fills`.
- **(added 2026-12-05, after the first [6,5,4] build) More fatal checks:**
  - **Window content:** at least 70% of the learner turns target items **introduced on the window's days**. Items from older days are allowed only as recycle (at most 3 turns). Every `said` / essential item of the position-1 lesson has a turn.
  - **Coherence:** in every `reply` beat, the accepted answers are a natural answer to the character line in that moment («Com leite?» → an answer about milk, never «Bom dia!»). Where the core item has `replies_to`, the pair must match. Checked by one **critic call** on the whole pack (JSON: beat id, ok / not ok, reason) plus code for the `replies_to` pairs.
  - **No generic narration:** «قول الجملة»، «فرصة تانية»، «جاوب»، «كمّل» and any narration under 4 words are banned. Every learner turn is inside a scene: no "cover" beats outside scenes.
  - **Hints never give the answer:** a hint that equals or contains the target item's `eg` meaning is rejected (the hint describes the need, not the translation).
  - **Names:** the learner's name is always `{name}`, never a literal name.
  - **Comebacks** are real moments in a later scene (with narration and a character), never «فرصة تانية».
- **(added 2026-12-06, after the Sonnet builds) More fatal checks:**
  - **Every `act` / `act_open` has `narration_eg`** describing the moment (why the learner speaks now). A character line alone («Pronto.», «De nada.») is not a moment.
  - **The scene reads as one dialogue.** The critic reads each scene in order with the first accepted answer filled in, and checks both directions: the answer fits the line before it, and the next character line fits the answer (a question the learner asks gets answered; nobody thanks the wrong person; «Mais alguma coisa?» never opens a scene).
  - **Fixed cast roles:** Manuel = café owner (café only), Inês and Tiago = colleagues, Carlos = the manager, Dona Graça = the neighbour. Other places (supermarket, shop) use **extras** from the cast sheet (`funcionaria_supermercado`, `caixa`…) with their own voice. A cast member outside their role → fatal.
  - **`covers` must be true:** a speaking target appears in at least one accepted answer; a listening target appears in the character line. No duplicates.
  - **Branches:** a follow-up that only fits some slot values has `requires` (e.g. «Com leite?» only after café or chá, never after galão).
- **(added 2026-12-06, second round) More fatal checks:**
  - **Any critic `fail` is fatal**, comeback beats included. A pack can't be `ready` with a failed beat.
  - **Last chance:** every essential / `said` item of the **position-3 lesson** has a main-scene turn (not only a comeback). Same for the newest lesson.
  - **Numbers and prices** (digits, «São … €», number words) only from the day numbers are taught (day 8). Before that, a price is never said; the scene moves on without it.
  - **Open slot → the continuation fits every slot value.** If the next beats assume one value (fruit, café), either the open beat offers only those values or the next beat has `requires`.
  - **Narration never talks about language** («اربط كلامك بكلمة»، «استخدم…»، «الأداة قبل الاسم»). It describes the moment only; grammar help lives in the hint and the fix line.
  - **Place words match the narration:** aqui / ali / lá atrás and isto / isso follow where the thing is in the narration.
- **Build ahead, never on a learner's wait:** a build takes 3–4 minutes, so the build for tomorrow's window starts when today's lesson **starts**, and all windows of generated lessons are backfilled. Building on tap stays as the last resort only.
- **No code-made packs.** A pack is written by the model (or is a hand-written seed). If the model fails, the pack is `flagged` and the learner gets the fallback screen (§5). There is no "synthesized" pack.
- One repair round with the failed checks listed. Still failing → the pack is flagged; learners on that window get the MCQ review only, and the admin sees it.

### 7.3 Admin (simple, like `14h-library-admin-simple.md`)

- A list of packs by window: status (ready / flagged / building), version, warnings.
- A pack page: a text area with the pack data, **«ولّد تاني»**, **«اعتمد»**, and **«جرّبها»** (plays the pack as a learner in the real chat screen, with a dev panel showing beat id, verdict and covered pairs).

---

## 8. UI

- **Entry:** in the مراجعة tab, the first card: «راجع بالكلام · ~٨ دقايق · الكافيه، الشغل، البيت» (scene names from the pack). Then the MCQ rounds as today.
- **Screen:** the existing chat screen (bubbles, mic first, text toggle, accent key, translate on tap, «ساعدني أرد»).
  - Header: back, «راجع بالكلام», and a scene chip («☕ الكافيه الصبح»). No counter, no percentage.
  - Character bubbles: avatar + name (Manuel, Inês…). Nour's lines: the teacher-note style.
  - A small scene divider between scenes («🌙 بالليل»).
  - Learner bubble marks: ✓ (correct first try), «قربت» (correct_form). Nothing red.
- **End card:** «اتكلمت مع ٤ أشخاص»، «١٢ جملة صح من أول مرة», chips of the items to revisit (they open the item card). Counts only.

---

## 9. The first three packs (seeds)

Learner: masculine forms shown; `accepted_f` uses obrigada / nova. `{name}` = the learner's name. «→» means the character's line after a correct answer.

### 9.1 Pack W1 · window [1] (the learner is on day 2)

Days: 1 (Apresentar-se). Cast: Inês, Carlos, Dona Graça. About 5 minutes.

**Scene 1 · ☀️ أول يوم في الشغل، الصبح**

| # | Kind | Line | Accepted | If wrong (hint) | Covers |
|---|---|---|---|---|---|
| 1 | act | Nour: «النهارده أول يوم ليك في الشغل. الساعة ٨ ونص الصبح، وإنت داخل المكتب والكل قاعد.» | Bom dia! · Bom dia a todos! · Olá, bom dia! — nudge: Olá! («فيه تحية مخصوص للوقت ده») | «لسه الصبح ☀️» | good_morning (speak); rw «Bom dia a todos» |
| 2 | reply | Inês: «Olá! Bom dia! Como se chama?» | Chamo-me {name}. · Olá! Chamo-me {name}. | «هي عايزة تعرفك… بتسألك عن حاجة تخصك إنت» | whats_your_name (listen); my_name_is, pattern chamo_me (speak) |
| 3 | reply | Inês: «Muito prazer! Chamo-me Inês.» | Igualmente. · Muito prazer! · Muito prazer, Inês! | «هي فرحانة إنها عرفتك؛ رد على نفس الإحساس» | nice_to_meet (listen); likewise (speak) |
| 4 | act, optional | Nour: «قولها إنك لسه جديد هنا.» | Sou novo aqui. · É o meu primeiro dia. | «جملة عن إنك جديد» | rw «Sou novo aqui» |

**Scene 2 · 🌤 العصر، قدام الأسانسير**

| # | Kind | Line | Accepted | If wrong (hint) | Covers |
|---|---|---|---|---|---|
| 5 | act | Nour: «الساعة ٣ العصر. الأسانسير فتح، وكارلوس المدير خارج منه ماسك ملف.» | Boa tarde! · Olá, boa tarde! — nudge: Olá! («ده المدير، سلّم بتحية الوقت») | «بقينا بعد الضهر 🌤» | good_afternoon (speak) |
| 6 | reply | Carlos: «Boa tarde! Como se chama?» | Chamo-me {name}. | «نفس اللي إينيش سألتهولك الصبح» | whats_your_name (listen); my_name_is (speak) |
| 7 | reply | Carlos: «Muito prazer.» | Igualmente. · Muito prazer. | «رد على كلمته بأدب» | likewise (speak) |

**Scene 3 · 🌙 بالليل، باب العمارة**

| # | Kind | Line | Accepted | If wrong (hint) | Covers |
|---|---|---|---|---|---|
| 8 | act | Nour: «الساعة ٩ بالليل، راجع البيت. دونا جراسا جارتك واقفة على باب العمارة.» | Boa noite! · Olá, boa noite! · Boa noite, Dona Graça! | «الدنيا ليل 🌙» | good_night (speak) |
| 9 | act | Graça: «Boa noite!» — Nour: «إنت لسه ساكن جديد ومتعرفش اسمها. اسألها.» | Como se chama? | «عايز تعرف اسمها» | whats_your_name (speak) |
| 10 | reply | Graça: «Chamo-me Graça. Muito prazer!» | Igualmente. · Muito prazer! | «زي ما رديت على إينيش» | likewise (speak) |
| 11 | act | Nour: «يوم طويل 😴 داخل تنام. ودّعها.» | Boa noite! · Boa noite, Dona Graça! | «نفس تحية الليل بتنفع للوداع» | good_night as farewell (speak) |

Comebacks (used only after a miss or for weak items): good_morning → «تاني يوم الصبح، داخل المكتب» (Bom dia!); my_name_is → a delivery man at the door: «Boa noite! Como se chama?»; likewise → Tiago at the coffee machine: «Muito prazer!».

### 9.2 Pack W2 · window [2, 1] (the learner is on day 3)

Days: 2 (Tudo Bem?), 1 (position 2). Cast: Tiago, Inês, Carlos, Dona Graça. About 7 minutes.

**Scene 1 · ☀️ تاني يوم، مطبخ المكتب**

| # | Kind | Line | Accepted | If wrong (hint) | Covers |
|---|---|---|---|---|---|
| 1 | act | Nour: «تاني يوم في الشغل، الصبح. داخل مطبخ المكتب، وتياجو واقف ماسك موزة.» | Bom dia! · Olá! · Olá, bom dia! | «لسه الصبح ☀️» | good_morning (speak) |
| 2 | reply | Tiago: «Bom dia! Tudo bem?» | Tudo bem, obrigado. · Tudo bem, obrigado. E tu? · Estou bem, obrigado. | «بيسألك عن حالك» | how_are_you (listen); fine_thanks (speak) |
| 3 | follow_up (if no «E tu?») | Nour: «تياجو قد سنك. ارجع اسأله هو كمان.» → Tiago: «Tudo bem!» | E tu? · Tudo bem? · E tu, tudo bem? | «نفس سؤاله، رجّعهوله» | rw «E tu?»; how_are_you (speak) |
| 4 | reply | Tiago: «Chamo-me Tiago. E tu?» | Chamo-me {name}. | «قالك اسمه وبيسألك عن اسمك» | my_name_is (speak) |
| 5 | reply | Tiago: «Muito prazer!» | Igualmente. · Muito prazer! | «رد على كلمته» | likewise (speak) |

**Scene 2 · 📞 اجتماع مع إينيش**

| # | Kind | Line | Accepted | If wrong (hint) | Covers |
|---|---|---|---|---|---|
| 6 | act | Nour: «إنت في اجتماع مع إينيش، وتليفونك رن. لازم تطلع دقيقة وترجع.» → Inês: «Até já!» | Já volto! · Já volto. | «قولها إنك راجع على طول» | ill_be_back, verb voltar «volto» (speak); rw «Até já!» (listen) |

**Scene 3 · 🌤 العصر، الأسانسير مع كارلوس**

| # | Kind | Line | Accepted | If wrong (hint) | Covers |
|---|---|---|---|---|---|
| 7 | act | Nour: «الساعة ٣، ودخلت الأسانسير لقيت كارلوس المدير جوه.» | Boa tarde! · Olá, boa tarde! — nudge: Olá! | «بقينا بعد الضهر 🌤» | good_afternoon (speak) |
| 8 | act | Carlos: «Boa tarde!» — Nour: «اسأله عن حاله، بأدب عشان ده المدير.» | Como está? · Boa tarde! Como está? — nudge: Tudo bem? («دي للصحاب، فيه طريقة أشيك») | «السؤال المؤدب عن الحال» | how_are_you_formal (speak) |
| 9 | reply | Carlos: «Estou bem, obrigado. E o senhor?» | Estou bem, obrigado. · Tudo bem, obrigado. · Bem, obrigado. | «رجّعلك السؤال» | rw «E o senhor?» (listen); im_fine (speak) |

**Scene 4 · 🌇 آخر اليوم**

| # | Kind | Line | Accepted | If wrong (hint) | Covers |
|---|---|---|---|---|---|
| 10 | reply | Nour: «الساعة ٦، إينيش لابسة الجاكيت وماشية.» Inês: «Até amanhã!» | Até amanhã! · Até amanhã, Inês! · Adeus! · Tchau! | «هتشوفها بكرة الصبح» | see_you_tomorrow (listen + speak) |

**Scene 5 · 🌙 بالليل، على السلم**

| # | Kind | Line | Accepted | If wrong (hint) | Covers |
|---|---|---|---|---|---|
| 11 | act | Nour: «الساعة ٩ بالليل، قابلت دونا جراسا على السلم نازلة بالشنطة. سلّم عليها واسألها عن حالها بأدب.» | Boa noite! Como está? · Boa noite, Dona Graça! Como está? · Como está? — nudge: Tudo bem? | «هي كبيرة في السن… السؤال المؤدب» | good_night, how_are_you_formal (speak) |
| 12 | reply | Graça: «Estou bem, obrigada. E o senhor?» | Estou bem, obrigado. · Bem, obrigado. · Tudo bem, obrigado. | «رجّعتلك السؤال» | im_fine (speak) |
| 13 | act | Nour: «هي نازلة وإنت طالع. ودّعها.» | Adeus! · Boa noite! · Até amanhã! · Tchau! | «سلام وإنت ماشي» | bye (speak) |

Comebacks: fine_thanks → Manuel at the café door: «Bom dia! Tudo bem?»; how_are_you_formal → Carlos in the corridor; see_you_tomorrow → Tiago leaving: «Até amanhã!»; ill_be_back → the doorbell rings during a call with Tiago.

### 9.3 Pack W3 · window [3, 2, 1] (the learner is on day 4)

Days: 3 (Conversação Básica, position 1), 2 (position 2), 1 (position 3, last chance). Cast: Manuel, Tiago, Dona Graça, Carlos. About 10 minutes. This is the reference pack: a full morning-to-night day that mixes the three lessons.

**Scene 1 · ☕ كافيه مانويل، الساعة ٨ الصبح**

| # | Kind | Line | Accepted | If wrong (hint) | Covers |
|---|---|---|---|---|---|
| 1 | act | Nour: «الساعة ٨ الصبح. داخل كافيه مانويل قبل الشغل، والكافيه فيه ناس.» | Bom dia! · Bom dia a todos! · Olá, bom dia! — nudge: Olá! | «لسه الصبح ☀️» | good_morning (speak) |
| 2 | reply | Manuel: «Bom dia! Tudo bem?» | Tudo bem, obrigado. · Tudo bem, obrigado. E tu? · Estou bem, obrigado. | «بيسألك عن حالك» | how_are_you (listen); fine_thanks (speak) |
| 3 | follow_up (if no «E tu?») | Nour: «مانويل قد سنك؛ ارجع اسأله هو كمان.» → Manuel: «Tudo bem!» | E tu? · Tudo bem? | «نفس سؤاله، رجّعهوله» | rw «E tu?» |
| 4 | act_open | Nour: «بص على المنيو واطلب المشروب اللي نفسك فيه.» → Manuel: «Um café.» / «Um galão.» / «Um chá.» / «Uma água.» | Queria {um/uma} {drink}, por favor. · Queria {um/uma} {drink}, se faz favor. — drink ∈ café, galão, chá, água — nudge: {Um/Uma} {drink}, por favor. («تمام، وبـ Queria تبقى أشيك») | «اطلب بأدب: الكلمة اللي بتبدأ بيها الطلب، وبعدين المشروب» | order_coffee, pattern queria_um_uma (use), the chosen drink word (speak) |
| 5 | reply, requires drink ∈ café, chá | Manuel: «Com leite?» | Com leite, por favor. · Sim, com leite. · Sim, por favor. · Não, obrigado. | «بيسألك عن حاجة تتحط في المشروب» | with_milk (listen); milk (speak) |
| 6 | reply | Nour: «شايف الباستيل دي ناتا في الفاترينة؟ 😋» Manuel: «Mais alguma coisa?» | Queria um pastel de nata, por favor. · Um pastel de nata, por favor. · E um pastel de nata. | «بيسألك عايز حاجة تانية» | anything_else (listen); pastel_de_nata (speak) |
| 7 | reply | Manuel: «Um pastel de nata. Mais alguma coisa?» | Só isto, obrigado. · Não, só isto, obrigado. | «مش عايز حاجة تانية» | anything_else (listen); thats_all (speak) |

`correct_form` examples on beat 4: «Queria uma café» → repeat «Queria um café, por favor.» (um highlighted, miss type `article_gender`); «Queria um agua» → «Queria uma água, por favor.» (uma and á highlighted).

**Scene 2 · 👋 تياجو داخل الكافيه**

| # | Kind | Line | Accepted | If wrong (hint) | Covers |
|---|---|---|---|---|---|
| 8 | reply | Nour: «باب الكافيه اتفتح ودخل شاب شكله زميل جديد في شغلك.» Tiago: «Olá! Bom dia! Como se chama?» | Chamo-me {name}. · Olá! Chamo-me {name}. · Bom dia! Chamo-me {name}. | «بيسألك عن حاجة تخصك إنت» | whats_your_name (listen); my_name_is (speak) |
| 9 | reply | Tiago: «Muito prazer!» | Igualmente. · Muito prazer! | «رد على كلمته» | nice_to_meet (listen); likewise (speak) |
| 10 | act | Nour: «لسه معرفتش اسمه. اسأله.» → Tiago: «Chamo-me Tiago.» | Como se chama? | «عايز تعرف اسمه» | whats_your_name (speak) |
| 11 | act_open | Tiago (to Manuel): «Um café, por favor.» — Nour, if water not ordered yet: «وإنت كمان عطشان 🥵»; else: «الجو برد، وعايز حاجة سخنة غير القهوة.» → Manuel: «Uma água.» / «Um chá.» | Queria uma água, por favor. · Uma água, se faz favor. · Uma água, por favor. (or the same with um chá) | «اطلب الحاجة اللي تروي عطشك» / «… اللي تدفّيك» | water or tea (speak); rw «Uma água, se faz favor» |

**Scene 3 · 👵 دونا جراسا في الكافيه**

| # | Kind | Line | Accepted | If wrong (hint) | Covers |
|---|---|---|---|---|---|
| 12 | act | Nour: «دونا جراسا جارتك الكبيرة في السن دخلت تشتري عيش. سلّم عليها واسألها عن حالها بأدب.» | Bom dia! Como está? · Bom dia, Dona Graça! Como está? · Como está? — nudge: Tudo bem? («هي كبيرة في السن… فيه طريقة أشيك») | «السؤال المؤدب عن الحال» | how_are_you_formal (speak) |
| 13 | reply | Graça: «Estou bem, obrigada. E o senhor?» | Estou bem, obrigado. · Bem, obrigado. · Tudo bem, obrigado. | «رجّعتلك السؤال» | rw «E o senhor?» (listen); im_fine (speak) |

**Scene 4 · 📞 تليفون والحساب**

| # | Kind | Line | Accepted | If wrong (hint) | Covers |
|---|---|---|---|---|---|
| 14 | act | Nour: «تليفونك رن؛ لازم تطلع برا دقيقة وترجع. قول لمانويل.» → Manuel: «Até já!» | Já volto! · Já volto. | «قوله إنك راجع على طول» | ill_be_back, voltar (speak); rw «Até já!» (listen) |
| 15 | act, optional | Nour: «رجعت وخلّصت، وعايز تدفع.» → Manuel: «Obrigado!» | A conta, se faz favor. · A conta, por favor. | «اطلب الورقة اللي فيها اللي هتدفعه» | rw «A conta, se faz favor» |
| 16 | act | Nour: «ماشي على الشغل، وهتعدّي عليه بكرة الصبح. ودّعه.» → Manuel: «Até amanhã!» | Até amanhã! · Obrigado, até amanhã! · Adeus! · Tchau! | «هتشوفه بكرة» | see_you_tomorrow / bye (speak) |

**Scene 5 · 🌤🌙 نفس اليوم بعدين**

| # | Kind | Line | Accepted | If wrong (hint) | Covers |
|---|---|---|---|---|---|
| 17 | act | Nour: «الساعة ٤ العصر، كارلوس المدير عدّى جنب مكتبك.» | Boa tarde! · Olá, boa tarde! — nudge: Olá! | «بقينا بعد الضهر 🌤» | good_afternoon (speak) |
| 18 | act | Nour: «الساعة ٩ بالليل، طالع البيت ودونا جراسا على الباب تاني.» | Boa noite! · Boa noite, Dona Graça! | «الدنيا ليل 🌙» | good_night (speak) |

Comebacks: order_coffee / article um-uma → back at the café the same evening, Manuel: «Boa noite!», Nour: «عايز حاجة سخنة قبل النوم» (Queria um chá, por favor.); thats_all → Manuel: «Mais alguma coisa?» at the evening visit; my_name_is → Carlos at 4 pm: «Boa tarde! Como se chama?»; good_morning → «بكرة الصبح، داخل المكتب».

`after_correct_eg` examples: beat 1 «Bom dia a todos» → «حلوة a todos دي، كده الكل هيرد عليك 😄»; beat 4 with galão → «galão ده قهوة بلبن في كوباية إزاز، طلب لشبونة الأصلي»; beat 13 → «E o senhor دي عشان إنت راجل؛ لو ست هتسمع E a senhora».

---

## 10. Tasks for Cursor

One task per session, in order, tests included, stop at "Done when". Prompt:

> Read docs/az-talkie-v2/21-convo-review.md (whole), 16-practice-engine.md §3 §5 §6 §9, 09-batches/batch-v6-free-chat.md §0.1 §3.2 §3.2c, and AGENTS.md. Implement task **CR-x only**. Reuse the v6 checker, judge, repeat card, chips and chat screen; do not fork them. The user id always comes from the session helper. Only `/api/v2/answers` writes item state, stages and the answer log; only `/api/v2/progress/events` writes session documents and coverage plans. Never write Portuguese or Arabic content yourself: copy pack text from §9 exactly. No percentages and no question counter for learners. Stop when "Done when" is met and list the files you changed.

**CR0 · Docs**
- Copy this doc to `docs/az-talkie-v2/21-convo-review.md`; add a line in `00-decisions.md` and a link in the README.
- Done when: docs updated, nothing else changed.

**CR1 · Pack model, validator, seeds**
- `v2_convo_packs` (shared): window key, version, status, scenes, beats with every §3.3 field.
- The §7.2 validator as a pure function, returning fatal checks and warnings.
- Seed files under `content/v2/convo-review/packs/` for windows [1], [2,1], [3,2,1], transcribed from §9, loaded by a script.
- Tests: the 3 seeds pass; a pack with an unknown word, a missing `heard` item, a narration that contains its answer, or a Brazilian form fails with the right check.
- Done when: the seeds load and pass.

**CR2 · Session and entry**
- `v2_convo_sessions`, the §5 personalisation, build on tap (idempotent, lock), resume, the empty state, «بنجهّز المحادثة…» when the pack is missing, the entry card in the مراجعة tab (§8).
- Tests: two quick taps make one session; a second tap resumes; a weak item adds its comeback; the length rule drops optional beats first and never drops a sole cover; a woman gets `accepted_f`.
- Done when: on day 4 Omar taps the card and sees pack W3 with his name.

**CR3 · Beat engine**
- §4: checker order, `nudge`, slots and slot echo, `requires` branches, `follow_up`, comebacks after a miss, acks from `convo_ack`, `after_correct_eg`, repeat card, hint first words, `off_task` / `chat` / `quit`, scene dividers, the cast voices.
- Live calls only as in §4.3, with the trailer in the dev panel.
- Tests: the dialogues of §11 pass; a correct turn makes no model call; no third attempt on a beat or a repeat.
- Done when: §11 A1–A3 pass on pack W3.

**CR4 · Logging**
- §6: answers with `source: convo`, skills (speaking / writing / listening), coverage pairs, stage evidence and situations, weak-spot miss types, removing covered pairs from a later MCQ build.
- Tests: one log entry per attempt; `gave_answer` is a miss; a typed answer is writing, a spoken one speaking; «Queria uma café» logs `article_gender`.
- Done when: after A2 Omar sees his misses in weak spots and tomorrow's pack has their comebacks.

**CR5 · Background builder and admin**
- The job on lesson completion (§7.1), the model call with the seeds as examples, the validator, one repair round, flagging.
- The admin list and pack page (§7.3) with «جرّبها».
- Tests: building twice for the same window makes one pack; a failed pack falls back to the MCQ review.
- Done when: a dry run builds window [4, 3, 2] and prints it as §9-style tables for Omar to read.

---

## 11. Acceptance dialogues (pack W3, Omar, male)

**A1 · All right**

| # | Omar says | Must happen |
|---|---|---|
| 1 | Bom dia a todos! | ✓, the «a todos» insert, Manuel: «Bom dia! Tudo bem?». No model call. |
| 2 | Tudo bem, obrigado. E tu? | ✓, the follow-up beat is skipped, Manuel: «Tudo bem!» then Nour's menu line. |
| 3 | Queria um galão, por favor. | ✓, Manuel: «Um galão.», beat 5 skipped (galão), Nour's pastel line. |
| 4–17 | the first accepted answer of each beat | Every turn ✓, scenes change, end card with counts. |

**A2 · Mistakes**

| # | Omar says | Must happen |
|---|---|---|
| 1 | Boa noite! | `wrong_meaning`: «لسه الصبح ☀️». Same moment. |
| 2 | Olá! | `nudge`, not an attempt. |
| 3 | Bom dia! | ✓ (not first try). Comeback for good_morning queued. |
| 4 | Tudo bem | `correct_form` → «قولها تاني»: «Tudo bem, obrigado.» |
| 5 | Tudo bem, obrigado. | Repeat passes → follow-up beat (no «E tu?»). |
| 6 | Queria uma café, por favor. | `correct_form`, um highlighted, `article_gender` logged. |
| 7 | Queria um café, por favor. | Manuel: «Um café.» then «Com leite?» (beat 5 runs for café). |
| 8 | يعني إيه leite؟ | `off_task`: a short explanation, then «Com leite?» replays. Not an attempt. |
| 9 | Com leite, por favor. | ✓. |
| 10 | Mais alguma coisa (echo) | `wrong_meaning`: «بيسألك عايز حاجة تانية». |
| 11 | Obrigado | Second wrong → `gave_answer`: the sentence plays, «قولها تاني» once, the scene goes on. |
| … | … | Comebacks for good_morning and thats_all appear later; at most 3. |

**A3 · Leaving and coming back**

| # | Omar does | Must happen |
|---|---|---|
| 1 | (on beat 8) امبارح اتفرجت على ماتش | `chat`: a short reply + «نكمل المشهد» / «خلّصنا». |
| 2 | taps «نكمل المشهد» | Tiago's line replays. |
| 3 | closes the app, taps the card again | Resumes at beat 8. |
| 4 | taps «خلّصنا» | End card; done beats are logged; the rest waits for tomorrow's session. |

---

## 12. Decisions and defaults

Decided (Omar, 2026-12-05):

1. A second way to review the window: an AI conversation, not questions. Same window (last 3 lessons), same validation, same weak-point saving.
2. The conversation is prepared in the background, then asked turn by turn; each answer is validated with «صح / غلط» in Egyptian.
3. Portuguese scenes with characters are mixed with Egyptian coaching, all inside one conversation.

Defaults (Omar can change them):

4. **Placement:** «راجع بالكلام» is the first card in the مراجعة tab; the MCQ rounds still run after it and skip what the conversation covered. (Other option: the conversation replaces the MCQ review on some days.)
5. **Packs are shared per window** and built when a lesson is completed; on tap, code only personalises.
6. **The correct path has no model call** (acks and lines are authored); the live model is used only for the judge, misses, side questions and chat.
7. **Length** about 8–10 minutes, at most 3 comebacks.
8. Speaking answers go through the chat's existing voice input; until a transcript is available, the learner types.
