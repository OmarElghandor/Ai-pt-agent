# 23 · Lesson chat mode («الدرس كشات»)

Status: C0–C1.1 + C2/C3 core implemented (2026-12-14); C1.2 polish in progress. Author: Omar + Claude. Implementation: Cursor.

App: **az-talkie**. Read first: `00-decisions.md` (§3 story first, vocab_flow, micro checks, «لاقي الصورة», day questions; §3d), `20-day-spec.md`, `11-profile-progress.md` §3.

No code in this document by design.

---

## 1. The feature in one paragraph

Every lesson gets a **second way to play it**: as a chat with a teacher who walks the learner through the day step by step. Nothing is removed. The **page mode** stays as it is, and the **chat mode** is a second renderer of the **same lesson pack**: the same story, the same items in the same `flow` order, the same micro checks, the same pattern page, «لاقي الصورة», the story replay and أسئلة اليوم. What chat mode adds is the **teacher's voice between the pieces**: short Egyptian lines that prepare what's coming, connect it to what was just seen, react to answers, and give the learner a moment to breathe. The goal is that it feels like a teacher sitting next to you, **not a feed of messages stacked one after another**.

---

## 2. What stays the same, what changes

| | Page mode (today) | Chat mode (new) |
|---|---|---|
| Content | lesson pack | **the same lesson pack**, nothing regenerated |
| Order | story → vocab_flow (with micro checks) → pattern → لاقي الصورة → story test → أسئلة اليوم | **the same order** |
| Progress | `v2_lesson_progress.steps` + `resume` | **the same steps**. `resume` also stores the chat position (§7) |
| Answers | `/api/v2/answers` | the same, same types |
| New | — | **teacher lines** (`chat_script`, §5) and **reply chips** (§4.3) |

- **Chat is the default mode for every learner (decided 2026-12-13).** The learner switches to pages from the lesson header (a toggle, «شات / صفحات»). The choice is remembered per user and can be changed at any step; switching keeps the position.
- A day finished in one mode is finished in both.

---

## 3. The teacher

- **The teacher is Nour (decided 2026-12-13)**, the same bilingual persona as free talk, so the learner meets one face across the app.
- She speaks **Egyptian** to explain and **Portuguese** only for items the lesson has already introduced or is introducing right now.
- **Her lines play automatically and are recorded once (decided 2026-12-13).** Egyptian parts go through the Egyptian TTS, Portuguese parts through the normal pt-PT TTS. The audio is generated once per lesson when the chat script is generated (and again only when a line is edited or regenerated), stored on Cloudinary with the link in the pack, and every learner hears the same file. A line plays while it appears (same display-delay sync as free talk §0.1). The learner can mute Nour from the header; mute is remembered.
- Template-bank lines (§5.2) are recorded once too, per template variant.
- Her bubbles sit on one side with a small avatar shown **once per turn**, not on every bubble.

---

## 4. The chat rhythm (the core of this feature)

The problem to avoid: teacher bubble, word card, teacher bubble, word card… a wall of messages that the learner only scrolls. The fix is a **turn structure** plus a few hard rules.

### 4.1 A turn

The chat is a sequence of **turns**. A turn is:

1. **0–1 teacher filler** (a short line, §5);
2. **one content piece** (a word card, a phrase card, a micro check, a pattern card, the story card…);
3. **one learner action** that ends the turn: the floating down arrow (§12.2), an answer to a check/question, or finishing an embedded card (story / لاقي الصورة).

The next turn **never appears until the learner acts**. This is what makes it a conversation: the learner always takes a turn — usually by tapping the down arrow.

### 4.2 Hard rules

- **At most 2 teacher bubbles in a row**, then a content piece or a learner action must come.
- **At most 1 filler between two content pieces.** Many transitions get **no filler at all**: inside a small cluster (word → word → sentence) the second word usually comes with no line, or with a 3-word line. Target: fillers on about **half** of the transitions, not all.
- **A filler is short:** at most ~12 words in Egyptian, one idea.
- **No filler repeats** within a lesson, and no two consecutive fillers share a type (§5.1).
- **A filler must point at something real:** the story line where the item was said, the item just seen, the next item, the learner's last answer. A filler that would fit any lesson ("يلا نكمل") is allowed only as the rare short bridge, at most 2 per lesson.
- **The teacher never says the item's meaning before the card shows it** (the card is where the learner meets it, with Portuguese first, like everywhere in the app).
- **Typing indicator** before each teacher bubble, its length scaled to the bubble (≈ 0.4–1.2 s), so lines don't arrive all at once. A "skip waits" setting makes it instant.

### 4.3 Reply chips (the learner's side)

Under the last piece of a turn, optional chips. They are **pre-written, no model call**. (Changed 2026-12-14: the floating down arrow of §12.2 is now the way to advance, and «تمام» / «كمّلي» are removed.)

- **«تاني»**: replay the audio of the card.
- **«يعني إيه؟» / «ليه كده؟»**: only when the item has an authored `why` line (from `chat_script` or the item's existing note). Shows one extra teacher bubble, then the same chips minus that one.
- On a micro check the answer itself is the action; no chips. Pattern may keep «مثال تاني».

The tapped chip stays in the chat as a small learner bubble (left side; Nour is on the right), so the history reads as a dialogue. Learner bubbles are short and quiet (no avatar, small).

### 4.4 Grouping and scroll

- Consecutive bubbles from the same speaker are tight (small gap, one avatar); a speaker change gets a larger gap. This alone removes most of the "stacked" feeling.
- The chat auto-scrolls to keep the **current piece** in view; older pieces stay readable above.
- Past word cards shrink to a compact row (picture thumbnail, Portuguese, play icon) once the learner moves 2 turns past them. Tapping expands them.
- Used chips disappear; only the chosen one stays as the learner's bubble.

---

## 5. Teacher fillers (`chat_script`)

### 5.1 Filler types

Each transition in the lesson may get one filler of one of these types. Examples are for a café day.

| Type | When | Example |
|---|---|---|
| `open` | start of the lesson, before the story | «النهارده هنروح الكافيه مع إينيس. اسمع الأول وبس، متقلقش لو مفهمتش كل حاجة.» |
| `after_story` | after the story card | «فهمت حاجة؟ تعالى نفكّها كلمة كلمة.» |
| `hook` | before an item, pointing at the story | «فاكر إينيس قالت إيه أول ما دخلت؟» |
| `bridge` | between items of one cluster | «ودي معاها على طول…» |
| `build` | before the sentence of a cluster | «خلينا نحط الكلمتين دول في جملة.» |
| `notice` | after a card, one small "look at this" | «لاحظ: café من غير o قبلها هنا.» |
| `use` | after a phrase, when to say it | «دي تقولها للجرسون أول ما يقولك Diga.» |
| `check_in` | before a micro check | «سؤال صغير قبل ما نكمل.» |
| `react_ok` | after a correct first try | «بالظبط 👌» / «حلو، دي هتحتاجها كل يوم.» |
| `react_miss` | after a wrong first try | «قريبة! بص على الصورة تاني.» (then the item card again, as today) |
| `breather` | halfway on long days (replaces the breather card) | «شفنا ٦ من ١٢. خد نفسك، الباقي أسهل.» |
| `before_rule` | before the pattern | «فيه حاجة اتكررت في الجمل… خدت بالك؟» |
| `before_game` | before لاقي الصورة | «يلا نلعب حاجة سريعة: هتسمع وتختار الصورة.» |
| `before_replay` | before the story test | «دلوقتي اسمع القصة تاني من غير ترجمة. هتستغرب قد إيه فاهم.» |
| `before_questions` | before أسئلة اليوم | «آخر حاجة: شوية أسئلة على النهارده كله.» |
| `resume` | reopening a lesson mid-way (added 2026-12-14) | «أهلاً بيك تاني! كنا واقفين عند جملة الطلب في الكافيه.» |
| `close` | end | «خلصت يوم ٣! بكرة هنتكلم عن…» (from `tomorrow`) |

- `react_ok` and `react_miss` are **not one per check**. After a correct answer the reaction is often just the card's check mark with no bubble; a bubble appears on about one in three correct answers, and always after a miss.
- In أسئلة اليوم, reactions are lighter still: a tick for correct, a one-line why for wrong (the existing why), a teacher bubble only every 3–4 questions («ماشي كويس، فاضل ٤»).

### 5.2 Where fillers come from

- **Generated once with the lesson**, as a new soft job `chat_script` that runs after assemble. It receives the final flow (items, checks, pattern, story lines with speakers) and returns, per transition, either nothing or one filler with its type, plus optional `why` lines for items.
- Stored in the lesson pack as `chat_script`, keyed by the transition (e.g. "before item X", "after check Y"), so regenerating it never touches the rest of the lesson.
- **Soft job:** if it fails, or for legacy packs, the chat runs with a **template bank in code** (short generic lines per type, a few variants each, rotated). The day still ships.
- **Authored override:** a day spec may carry `prompt_notes.chat` and fixed lines, used verbatim, like authored image prompts.

### 5.3 Checks (code, after the job)

A failing line is dropped (the transition just gets no filler):

- over ~12 words of Egyptian (or over 18 for `open` / `close`);
- contains Portuguese that is not an item already introduced at that point or the item being introduced next;
- gives the meaning of the next item before its card;
- duplicates an earlier filler in the lesson;
- two consecutive fillers of the same type (the second is dropped);
- more than ~60% of transitions filled (drop `bridge` lines first, then `notice`).

Admin shows the chat script in the lesson's review page with "play as learner in chat mode", edit or remove a line, and regenerate the job alone.

---

## 6. Each lesson part in chat

1. **Open:** `open` filler (1–2 bubbles max).
2. **Story:** the story is **one embedded card**, the existing StoryPlayer in a compact chat frame (scene image on top, lines inside the card, meaning on tap as today). Story characters **never** become chat bubbles; mixing Inês with the teacher in the same thread is confusing. The learner taps «خلصت» on the card to end the turn.
3. **vocab_flow:** each item is a turn: optional filler → item card (word 1:1 picture, phrase 4:3 picture + story line under it, as in the flow today, Portuguese audio plays on appear) → chips. "Phrase in use" cards stay as their own card type. Clusters follow the authored or code-built `flow` exactly.
4. **Micro checks:** the same check types, rendered as an inline interactive card. The answer is the learner's action. After it, the card locks showing the result, and the reaction rules of §5.1 apply. A wrong answer re-shows the item as a compact card under the check, as today.
5. **Pattern:** `before_rule` filler → the teacher states the rule in **at most 2 bubbles** (from the pattern's `rule_eg`) → the pattern card embedded with its examples → chip «مثال تاني» if there are more examples (advance via the down arrow, §12.2).
6. **لاقي الصورة:** `before_game` filler → the game as one embedded card; its result ends the turn.
7. **Story test:** `before_replay` filler → the same StoryPlayer card in test mode, no stops → the 3–4 story questions as cards.
8. **أسئلة اليوم:** `before_questions` filler → questions one card at a time in the chat, light reactions (§5.1). Same planner, same count.
9. **Close:** `close` filler + the day's end summary card (stage-ups, words learned) + «بكرة» teaser.

---

## 7. Progress and resume

- Steps are the same as page mode; chat mode marks them done at the same moments.
- `resume` gets one extra field, the **turn index** inside the step. Reopening a lesson in chat mode shows a short recap and continues from that turn (changed 2026-12-14, see §11 "Resume is a recap").
- Switching mode mid-lesson maps the position: same step, and inside vocab_flow the same item index.

---

## 8. React Native note

Everything here is ordinary list rendering: bubbles, cards, chips, a typing indicator. No web-only effects. The embedded StoryPlayer and checks are the same components as page mode, wrapped in a chat card frame, so the RN port reuses them.

---

## 9. Tasks for Cursor

Write the tests the task asks for. Stop when "Done when" is met and list the files you changed.

**C0 · Write the decisions** — **done**
- Do: add "§3d الدرس كشات" to `00-decisions.md` summarising §1, §4 and §5; link this doc from the README.
- Done when: docs updated, nothing else changed.

**C1 · Chat renderer on the existing pack (template fillers only)** — **done** (then fixed by C1.1)
- Do: the mode switch in the lesson header and the per-user setting; the turn builder that walks the existing day order and flow and produces turns; teacher bubbles, learner chip bubbles, typing indicator, grouping, collapsing of past cards; embedded StoryPlayer, item cards, micro checks, pattern, لاقي الصورة and questions as chat cards; the template filler bank with rotation.
- Tests: a turn never appears before the previous one's action; never more than 2 teacher bubbles in a row; no filler repeats in a lesson; a correct check gets a bubble at most about one time in three, a miss always; switching mode keeps the step and item index.
- Done when: day 3 plays end to end in chat mode with template fillers, and its progress matches a page-mode run.

**C1.1 · Fix the chat renderer (§12)** — **done**
- See §12.6.

**C1.2 · Chat polish (after C1.1)** — **current**
- Do: chip history; play/bake `audio_url`; resume + end §11 fidelity; DayMap opens chat by default; light avatar/answer-bubble polish; doc sync of §4.1 with §12.2.
- Done when: chips leave a quiet learner bubble; Nour uses stored audio when present; resume/end match §11; docs no longer contradict the arrow.

**C2 · `chat_script` job and checks** — **core done** (audio bake finished in C1.2)
- Do: the soft job of §5.2 after assemble, stored in the pack; the checks of §5.3; fallback to templates per missing transition; authored override from the day spec.
- Tests (stub model): a line with a Portuguese word not yet introduced is dropped; a line that gives the next item's meaning is dropped; a 20-word bridge is dropped; with 80% of transitions filled, bridges are dropped first down to 60%; a failed job ships the day with templates.
- Done when: day 3's chat script generates for Omar to review.

**C3 · Admin and resume** — **core done** (resume copy polish in C1.2)
- Do: chat script view in the lesson review page (play in chat mode, edit, remove, regenerate the job alone); the turn index in `resume` and the resume recap of §11.
- Done when: Omar edits a filler in admin and sees it in the learner's chat; leaving mid-flow and reopening lands on the same turn.

---

## 10. Decisions (2026-12-13)

1. **Teacher:** Nour.
2. **Default mode:** chat, for everyone. Pages stay available from the header toggle.
3. **Teacher audio:** plays automatically; recorded once per lesson and stored (§3). C2 generates and stores the audio of the kept lines; **template-bank bake is C1.2** (not done in C1).

---

## 11. Design reference (2026-12-14)

Stitch export `stitch_bilingual_grammar_notebook_app_29` (in the repo under `design/reference/lesson-chat/`). It has 7 screens:

| Folder | Screen | Use it for |
|---|---|---|
| `az_talkie_1` | story replay (test) + story question | §6.7 |
| `az_talkie_2` | halfway breather with word chips | §5.1 `breather` |
| `queria_por_favor_az_talkie` | rule turn with pattern card and 3 examples | §6.5 |
| `az_talkie_3` | «لاقي الصورة» game card | §6.6 |
| `az_talkie_6` | أسئلة اليوم, speaking question | §6.8 |
| `az_talkie_4` | lesson end | §6.9 |
| `az_talkie_5` | resume after leaving | §7 |

Not in this export yet (round 2 of the prompts): the lesson start with the story card, the **word turn with a story hook** (the core screen), the phrase card with «يعني إيه؟» opened, and the micro check in its correct and wrong states. Until they exist, build those from §4 and the shared rules below.

**Shared rules taken from the export:**

- **Colours come from the app tokens** (`v2.css` / the "theme design color theme" doc), not from the export's `DESIGN.md`: Stitch shifted the primary to `#004e47` and added a brown secondary `#775a25`. Use primary `#00685f`, and `#b8955a` only for near-miss.
- **One header for every chat screen**, the one in `az_talkie_4` / `_5` / `_6`: back arrow, «في الكافيه · Dia 3» centred, Nour's speaker icon; under it the «شات | صفحات» toggle and the segmented step bar. Add the current step's name above the bar, as in `az_talkie_3`, with the counter written «٤ / ٦» (not «٦ / ٤»). The bar fills from the right (RTL).
- **One avatar for Nour everywhere:** the watercolour portrait (from `az_talkie_2` / the rule screen), not a letter «N» / «ن» or the word «نور».
- **Two kinds of learner bubble:** a tapped reply chip is a small quiet bubble (white, hairline border); a **real answer** (spoken or typed) is the filled teal bubble of `az_talkie_6`, with the result line under it («ممتاز! ✓», or a gold near-miss line).
- **Resume is a recap, not a faded thread** (changes §7): reopening shows the small pill «رجعت للدرس · من مكان ما وقفت», a Nour line of a new filler type `resume` («أهلاً بيك تاني! كنا واقفين عند…»), the last item seen as one card with its meaning, and two chips «كمّل الدرس» / «اسمع القصة من الأول». The earlier thread isn't rebuilt; scrolling up loads it collapsed only if the learner asks for it.
- **Lesson end** follows `az_talkie_4` (Nour line using the learner's name, summary card with «اتضافوا لكروتك ✓», «رجوع للمسار», «راجع الكلمات تاني»), plus the **«بكرة» teaser tile** for the next day, which the export left out.

**Fixes to make in the build (don't copy from the export):**

- «لاقي الصورة» shows **pictures only**. The export writes the Arabic name on every picture («فنجان قهوة»), which gives the answer away in a listening game.
- The rule screen writes the pattern twice (in Nour's bubble and in the card band). Nour says the rule in words («لما تطلب حاجة بتبدأ بـ Queria وتخلّص بـ por favor»); the formula chips appear only in the card.
- The speaking question's counter reads «تحدث · ١٠ من ٣»; it is «٣ من ١٠».
- The sample answer in `az_talkie_6` is marked «ممتاز!» although the task asked for water and the answer orders a coffee. The real grader (`22-speech-answers.md`, 80% rule) judges against the task; don't copy the sample.

---

## 12. Fixes after the first build (day 8, 2026-12-14)

The first build rendered the whole lesson as one long page at once, with its own simplified cards. Chat mode is a **different way of revealing the same lesson**, not a different set of components. Where this section disagrees with §4 or §6, **this section wins**.

### 12.1 One turn at a time (the main bug)

- Opening the lesson shows **only the first turn** (Nour's `open` line + the story card). Nothing after it exists on screen yet.
- Each advance **appends exactly one turn** at the bottom: typing indicator → Nour's filler (if any) → the content piece. Then it waits.
- After appending, the chat scrolls so the **new turn starts near the top third** of the screen; earlier turns stay above.
- The "turn builder" may compute the whole list up front, but the view only renders turns up to the current index. The current index is what `resume` stores.

### 12.2 The down arrow (always there)

- A round **down-arrow button, centred, floating above the bottom edge**, is the main way to go to the next step. It is always visible in chat mode.
- **Tap = finish the current turn and append the next one** (§12.1). If Nour is still typing or her audio is still playing, a tap skips the wait and shows the content at once.
- If the learner has **scrolled up**, the first tap scrolls back to the current turn; the next tap advances.
- On a **micro check or a question**, the arrow is dimmed until the learner answers; after the answer it is active again. (A wrong answer still never blocks.)
- On the last turn the arrow becomes the end action (goes to the end card).
- Because of the arrow, the «تمام» / «كمّلي» chip is removed. The chips left are only the optional ones: «تاني» (replay) and «يعني إيه؟» when a `why` line exists. Changes §4.3.

### 12.3 The story uses the existing StoryPlayer

- The story turn (and the story replay in test mode) renders **the existing StoryPlayer component itself**, inside a chat card frame, with all its behaviour: speaker avatars and **display names from the cast** (Yassin, not `yassin`; the learner's name or «إنت», not `learner`), autoplay line by line with the right voice, the current line highlighted, meaning on tap («فهمت؟ دوس تشوف المعنى»), and test mode with no stops.
- If the player can't be embedded in the card at its full behaviour, the card shows the **story cover** (scene image, title, «اسمع القصة») and opens the existing StoryPlayer full screen; closing it returns to the chat and the arrow becomes active.
- No separate list renderer for the story, ever.

### 12.4 Vocab in the lesson's order, with the lesson's cards

- The chat walks **the exact same sequence as page mode's vocab_flow**: the same function that builds the flow (authored `flow` or code-built clusters) and the same positions of the micro checks and the breather. The chat only adds Nour's lines between them.
- Every item is rendered with **the same ItemViewer / VocabFlowPlayer card components** as page mode, not a text row:
  - word → 1:1 picture, Portuguese big, play button, meaning;
  - phrase → 4:3 picture, the «من القصة» line when it adds something, meaning;
  - phrase in use → the story line with the speaker's avatar and play;
  - `set` → SetCard (number digit grid or words grid; teach_eg as Nour bubbles in chat);
  - a missing image shows the same placeholder as page mode.
- The card shrinks to the compact row only after the learner is 2 turns past it (§4.4), never when it first appears.

### 12.5 Other bugs seen on day 8

- **Portuguese text must be LTR-isolated** inside the RTL chat everywhere (cards, chips, Nour's lines, the story). Today the punctuation jumps to the wrong side («?Tem troco para vinte euros», «!yassin: Bom dia»).
- **Micro checks and questions reuse the page-mode components.** The chat build showed duplicate options («euro · um · euro») and text answers drawn inside large empty picture tiles. Options must be distinct (fix it in the check builder, not only in the view), and text options render as text chips/rows.
- **The pattern card rendered empty.** It must be the existing pattern page component inside a card (§6.5).
- Fix the 2 runtime errors shown by the dev overlay before anything else.

### 12.6 Task C1.1 · Fix the chat renderer

- Do: §12.1–§12.5. Reuse StoryPlayer, the ItemViewer cards, the micro check and question components and the pattern component inside a shared chat card frame; add the floating down arrow; gate rendering by the current turn index; isolate Portuguese text as LTR.
- Tests: opening a day renders exactly one turn; each arrow tap adds exactly one turn; the arrow is dimmed on an unanswered check and active after it; the chat's item order equals page mode's vocab_flow order for days 3 and 8 (same ids, same check positions); the story turn mounts StoryPlayer; no micro check has duplicate options.
- Done when: day 8 plays turn by turn with the arrow, the story plays in StoryPlayer with real names, and every item shows its picture card in the lesson's order.
