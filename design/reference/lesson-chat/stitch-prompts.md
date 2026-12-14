# az-talkie · Lesson chat mode · Stitch prompts

How to use: paste **Prompt 0** first in a new Stitch project (it sets the design system), then each screen prompt in order in the same project so the screens share one look. Example day: «في الكافيه» (Bom dia · Diga · um café · uma água · Queria…, por favor). Story characters: Inês (barista) and the learner.

## Prompt 0 · Design system and the chat rules (paste first)

Mobile app "az-talkie", a language-learning app for Egyptian Arabic speakers learning European Portuguese. RTL Arabic interface; Portuguese text is LTR inside it. We are designing a LESSON played as a chat with a teacher called Nour. It must feel like a calm teacher sitting next to you, not like a messaging app and not a feed of stacked messages.

Colours (light mode, "Stitch mint"): app background soft mint paper #f8faf9 with two very faint blurred orbs of #89f5e7 and #7bf9ca at low opacity; cards white #ffffff with hairline border #e2efea and soft shadow 0 8px 24px rgba(6,31,28,0.06); primary teal #00685f (buttons, progress, active), pressed #008378; soft teal fill #d8f4ed; tip/coach wash #defaf3; text ink #061f1c, secondary text #3d4947; neutral outlines #bcc9c6; success #006c4f; near-miss and corrections use warm sand-gold #b8955a — never red for learner mistakes. Radii: cards 28px, rows 14px, chips fully round. Spacing 4/8/12/16/24/32.

Type: Portuguese in Newsreader serif (big and elegant on cards), Arabic in Noto Sans Arabic, UI in Inter/Manrope.

Chat rules for every screen:
- Nour's bubbles are on the right (RTL start), on the tip wash #defaf3, no tail, radius 20px, Egyptian Arabic text; Portuguese words inside her lines are teal #00685f in Newsreader. Her small round avatar (a friendly illustrated young woman, watercolour style) appears only once at the top of each group of her bubbles. A tiny animated sound-wave icon on the bubble that is playing.
- The learner's bubbles are on the left, small, white with hairline border, no avatar — they are just the reply chip he tapped («تمام», «تاني»).
- Lesson content (word cards, checks, story) are full-width white cards inside the thread, clearly "lesson material", visually heavier than bubbles.
- Bubbles from the same speaker are 4px apart; a speaker change or a card gets 20–24px.
- Reply chips sit under the latest piece: fully round, outlined #bcc9c6, the main one filled teal with white text.
- A three-dot typing indicator in a small Nour bubble shows before her lines.
- Header: back arrow, the day title «في الكافيه» with "Dia 3" small, a thin segmented progress bar (one segment per lesson step: القصة · الكلمات · القاعدة · لاقي الصورة · القصة تاني · الأسئلة), a small two-option toggle «شات | صفحات» with شات active, and a speaker/mute icon for Nour's voice.
- Images are hand-drawn ink + soft watercolour, Lisbon details, object-focused for words.
- Everything must be buildable in React Native: no blur-heavy glass, no web-only effects, no hover states.

## Prompt 1 · Lesson start and the story card

Screen: the first moment of the lesson in chat mode. Header as in the design system, progress on the first segment (القصة). Thread: a Nour group of 2 bubbles: «النهارده هنروح الكافيه مع إينيس 👋» and «اسمع الأول وبس، متقلقش لو مفهمتش كل حاجة.» (the second one playing, sound-wave icon). Under it a big STORY CARD inside the chat: a 16:9 watercolour scene of a small Lisbon café counter with a barista (Inês) and a customer; under the image a compact dialogue list of 4 lines with small speaker avatars and names, Portuguese only, the current line highlighted with #d8f4ed: «Inês: Bom dia! Diga.» / «Eu: Bom dia. Queria um café, por favor.» / «Inês: Mais alguma coisa?» / «Eu: Uma água também.». Each line has a small «المعنى» tap pill (one line shows its Arabic meaning revealed under it in muted text). Card footer: play/pause, a thin playback bar, and a teal button «خلصت». No reply chips yet (the card's button is the action).

## Prompt 2 · Word turn with a story hook (the core screen)

Screen: middle of the word flow, progress on الكلمات. Top of the thread (scrolled): a compact collapsed row of an earlier word card (small square thumbnail, «Bom dia» in serif, play icon) and the learner's small bubble «تمام» on the left. Then a Nour group with ONE short bubble that points to the story: «فاكر إينيس قالت إيه أول ما شافتك؟». Then a WORD CARD: 1:1 watercolour picture of a smiling barista leaning on the counter, ready to take an order; under it «Diga!» big in Newsreader with a round teal play button beside it; a small "من القصة" strip under it in #defaf3 showing the line «Inês: Bom dia! Diga.» with a tiny play icon; then the Arabic meaning «اتفضل، تحب تطلب إيه؟» in muted text. Under the card, reply chips: «تمام» (filled teal), «تاني», «يعني إيه؟». Show a lot of air; it must look like a teacher showing you one thing, not a chat log.

## Prompt 3 · Phrase card after its words + «يعني إيه؟» opened

Screen: a phrase turn. Above: collapsed rows for «um café» and «uma água». Nour bubble: «خلينا نحط الكلمتين دول في جملة.» Then a PHRASE CARD: 4:3 watercolour picture of the customer ordering at the counter with a coffee cup and a glass of water on it; «Queria um café, por favor.» in Newsreader with play button, the words "um café" softly underlined in teal because the learner just learned them; Arabic meaning under it. Then the learner's small bubble «يعني إيه؟» on the left, followed by a Nour group of one bubble: «Queria معناها "كنت عايز"، بس البرتغاليين بيستخدموها عشان الطلب يبقى مؤدب.» Then chips under it: «تمام» and «تاني» (the «يعني إيه؟» chip is gone because it was used).

## Prompt 4 · Micro check: correct and wrong (two screens side by side)

Screen A (correct): Nour bubble «سؤال صغير قبل ما نكمل.» Then a MICRO CHECK CARD: a big round play button with "اسمع واختار الصورة", and 3 square watercolour picture options in a row (coffee cup, glass of water, croissant). The coffee cup is selected and marked correct: teal #006c4f border, a small check badge, the other two faded. Card is locked (no more taps). Under it a tiny line in success colour «um café ✓». No Nour bubble after it (correct answers usually get only the tick). Then the next Nour bubble starting with the typing indicator.

Screen B (wrong): the same check where the learner picked the croissant: that option has a sand-gold #b8955a border and soft gold wash, the correct coffee cup gets a teal outline. Under the card a short Nour bubble «قريبة! دي الصورة الصح، اسمعها تاني.» and below it the compact word row of «um café» re-shown with its play button pulsing softly. No red anywhere.

## Prompt 5 · The rule (pattern) turn

Screen: progress on القاعدة. Nour group with 2 bubbles: «فيه حاجة اتكررت في الجمل… خدت بالك؟» and «لما تطلب حاجة: Queria + الحاجة + por favor.» Then a PATTERN CARD: a top band in #defaf3 with the pattern written as chips: [Queria] + [الحاجة] + [por favor], Queria in teal; under it 3 example rows, each with a tiny watercolour icon, the Portuguese sentence with the changing part highlighted in teal bold and a play icon: «Queria um café, por favor.» / «Queria uma água, por favor.» / «Queria um pastel de nata, por favor.» Chips under the card: «تمام», «مثال تاني».

## Prompt 6 · Halfway breather and «لاقي الصورة»

Screen A (breather): a Nour bubble «شفنا ٦ من ١٢. خد نفسك، الباقي أسهل 🙂» and under it a light row of 6 small rounded chips with the words seen so far (Bom dia · Diga · um café · uma água · por favor · obrigado), each with a tiny play icon. One chip «كمّل».

Screen B (game): progress on لاقي الصورة. Nour bubble «يلا نلعب حاجة سريعة: هتسمع وتختار الصورة.» Then a GAME CARD: a 2×2 grid of watercolour pictures, a big play button above, a small counter «٣ من ٦», one picture just answered with a teal check. Below, nothing else — the game card is the action.

## Prompt 7 · Story again (test) and story questions

Screen: progress on القصة تاني. Nour bubble «دلوقتي اسمع القصة تاني من غير ترجمة. هتستغرب قد إيه فاهم.» The STORY CARD again in test mode: same scene image, the dialogue lines shown in Portuguese only, no «المعنى» pills, a playback bar, a calm label «من غير وقفات». Below it, after the story ended, a STORY QUESTION card: «إينيس سألتك إيه في الأول؟» with 3 answer rows as full-width rounded options in Arabic, one selected correct in teal. A counter «١ من ٣».

## Prompt 8 · أسئلة اليوم inside the chat

Screen: progress on the last segment الأسئلة. Nour bubble «آخر حاجة: شوية أسئلة على النهارده كله.» Above (scrolled), two answered question cards collapsed to one-line rows each with a small result mark (teal tick, and one gold dot for a near-miss with a one-line why: «بنقول uma água مش um água»). The current QUESTION CARD: "رتّب الجملة" with word tiles «Queria» «um» «café,» «por» «favor.» to tap into a line, and a teal button «تأكيد». A small counter «٥ من ١٢». A quiet Nour bubble between earlier questions: «ماشي كويس، فاضل ٧». It should feel lighter than a test: no timers, no scores on screen.

## Prompt 9 · Lesson end

Screen: Nour group: «خلصت يوم ٣! 🎉» and «بكرة هنتكلم عن الأسعار والفلوس.» Then an END CARD: title «النهارده اتعلمت» with a row of word chips (6–8 words with tiny thumbnails), a small line «٤ كلمات طلعت مرحلة» with a mint progress mark, and a teaser tile for tomorrow «بكرة · Quanto custa?» showing a lock-with-clock icon and «بكرة». Primary button «رجوع للطريق», secondary text button «راجع الكلمات».

## Prompt 10 · Resume and mode switch

Screen A: a lesson reopened mid-way. The earlier thread is visible but faded and collapsed (story card as one compact row, word rows), then a thin centred divider «كمّلنا من هنا», then the current Nour bubble and word card fully bright. Screen B: the same lesson with the header toggle switched to «صفحات», showing the familiar page-style word card full screen (to show both modes share the same content), and a small toast «هتكمل من نفس المكان». Also show the header mute icon in its muted state with a tiny caption «صوت نور مقفول».

---

# Round 2 (2026-12-14) · missing screens and fixes

Paste these in the same Stitch project as export 29, so they reuse its look.

## Prompt R2-0 · Keep these rules on every screen (paste first)

Use exactly the screens already made in this project as the style reference. On every screen: the same header as the "lesson end" and "أسئلة اليوم" screens (back arrow, «في الكافيه · Dia 3» centred, speaker icon; under it the «شات | صفحات» toggle and the segmented step bar filling from the right, with the current step's name above it and a counter like «٢ / ٦»). Nour always uses the watercolour portrait avatar, never a letter. Primary colour #00685f only; near-miss uses #b8955a; no red, no brown. A tapped reply chip becomes a small white learner bubble with a hairline border on the left; only real spoken or typed answers use the filled teal bubble.

## Prompt R2-1 · Lesson start and the story card

Progress on step 1 «القصة» («١ / ٦»). Nour group of 2 bubbles: «النهارده هنروح الكافيه مع إينيس 👋» and «اسمع الأول وبس، متقلقش لو مفهمتش كل حاجة.» (second one playing, small sound-wave icon). Under it the same STORY CARD as the story replay screen, but in watch mode: 16:9 watercolour café scene, 4 dialogue lines with small speaker avatars (Inês: Bom dia! Diga. / Eu: Bom dia. Queria um café, por favor. / Inês: Mais alguma coisa? / Eu: Uma água também.), the current line highlighted in #d8f4ed, a small «المعنى» pill on each line with one line showing its Arabic meaning under it in muted text, a playback bar, and a teal button «خلصت» at the bottom of the card. No reply chips.

## Prompt R2-2 · Word turn with a story hook (the most important screen)

Progress on step 2 «الكلمات». At the top, already scrolled: a compact one-line row for an earlier word (small square watercolour thumbnail, «Bom dia» in Newsreader, play icon) and a small learner bubble «تمام» on the left. Then ONE short Nour bubble that points back to the story: «فاكر إينيس قالت إيه أول ما شافتك؟». Then a WORD CARD: a 1:1 watercolour picture of a smiling barista leaning on the counter ready to take an order; under it «Diga!» big in Newsreader with a round teal play button; a slim «من القصة» strip in #defaf3 with the line «Inês: Bom dia! Diga.» and a tiny play icon; then the Arabic meaning «اتفضل، تحب تطلب إيه؟» in muted text. Under the card, 3 round reply chips: «تمام» filled teal, «تاني» and «يعني إيه؟» outlined. Lots of space around the card: it should feel like a teacher showing one thing, not a chat log.

## Prompt R2-3 · Phrase card with «يعني إيه؟» opened

Progress on «الكلمات». Above: two compact rows for «um café» and «uma água». Nour bubble: «خلينا نحط الكلمتين دول في جملة.» Then a PHRASE CARD: 4:3 watercolour picture of a customer ordering at a Lisbon café counter, a coffee cup and a glass of water on it; «Queria um café, por favor.» in Newsreader with a play button, «um café» softly underlined in teal; Arabic meaning under it. Then the small learner bubble «يعني إيه؟» on the left, then one Nour bubble: «Queria بتخلّي الطلب مؤدب، زي "كنت عايز" بالظبط.» Under it only two chips: «تمام» and «تاني».

## Prompt R2-4 · Micro check, correct and wrong (two screens)

Screen A: progress on «الكلمات». Nour bubble «سؤال صغير قبل ما نكمل.» Then a MICRO CHECK CARD: a big round teal play button with «اسمع واختار الصورة» under it, and 3 square watercolour pictures in a row (coffee cup, glass of water, croissant) with NO text labels on the pictures. The coffee cup is chosen and correct: #006c4f border and a small check badge; the other two faded; the card is locked. Under the card a tiny success line «um café ✓». No Nour bubble after it; below, a small Nour typing indicator (three dots) for the next turn.

Screen B: the same check, the learner chose the croissant: it gets a #b8955a border and a soft gold wash, the coffee cup gets a teal outline. Under the card one Nour bubble «قريبة! دي الصورة الصح، اسمعها تاني.» and under it the compact row of «um café» with its play button glowing softly. No red anywhere.

## Prompt R2-5 · Fixes to two existing screens

1. The «لاقي الصورة» game screen: remove the Arabic word written on each picture; the 4 options are pictures only (it is a listening game, the label gives the answer away). Keep the play button, the «٣ من ٦» counter and the check badge.
2. The rule screen: Nour's second bubble says the rule in words only: «لما تطلب حاجة بتبدأ بـ Queria وتخلّص بـ por favor.» Remove the formula from her bubble; the [Queria] + [الحاجة] + [por favor] chips stay only in the card band.
