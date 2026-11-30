# 14e · Library formats, script structure and progression

Status: plan, 2026-11-29. Author: Omar + Claude. Implementation: Cursor.

Companion to `14-library.md`, `14b-library-content.md`, `14c-library-design.md` and `14d-library-admin.md`. Where this file disagrees with them about episode types, script shape, line fields, voice delivery or the catalog, **this file wins**. Reference inspiration: a two-host video podcast (two people on a sofa chatting about a topic, short subtitle lines, word echo) and a short phone-call podcast video (two people on the phone, a surprising question as the hook).

No code in this document by design.

---

## 1. Rules for every episode

- **Length: 3–5 minutes**, whatever the format or level (level 1 ≈ 3 min, level 5 ≈ 5 min).
- **Who speaks is always clear.** Every line has one speaker from the cast. A format with more than two speakers introduces each one by name in their first line or the line before it ("Bom dia, eu sou a Teresa…", "Temos uma chamada da Sofia…").
- **The transcript is always on screen.** The current line is highlighted and scrolls into view, the current word is underlined (`14` §2.8). Meanings stay hidden by default; the transcript itself never hides.
- **One fixed ElevenLabs voice per character**, the same in every episode (`14b` §1). Audio is generated once from admin, uploaded to Cloudinary, and never generated again unless the line or the voice changes (`14` §2.7, `14d` LA7).
- **Sounds human, not read** (§4).
- **Real, not training** (`14` §2.3, §2.3b, `14c` §2): extra words and facts are welcome, real moments are required.

---

## 2. Formats

The episode `type` (story | podcast) still decides the screen layout (`14c`). The new field **`format`** decides how the script is built. Each format has a fixed beat template that the script prompt follows and the admin brief editor pre-fills.

| Format | Arabic label | Type (screen) | Speakers | What it is |
|---|---|---|---|---|
| `situation` | موقف | story | 2–3 | A real errand from start to end (café, pharmacy, supermarket) |
| `gym` | في الجيم | story | 2–4 | A gym session with its small exchanges (a `situation` with its own template) |
| `queue` | في الطابور | story | 2–3 | Strangers waiting in a line, killing time |
| `phone_call` | مكالمة | podcast | 2 (+ recorded voice) | A call: landlord, health centre, customer service |
| `chat` | دردشة | podcast | 2 fixed hosts | Two hosts chatting about a topic, like a video podcast |
| `radio` | راديو | podcast | host + 1–2 callers | A short radio segment with listeners calling in |
| `class` | المدرّس بيشرح | story | teacher + 2 students | A teacher explains a practical topic to a small class |

### 2.1 Beat templates

Each template is a list of beats in order. The brief fills in the content; the model must keep the order. Moments (`14` §2.3b) are placed inside the beats, never stacked at the start or the end.

**`situation`**
1. Arrive and greet (who is who is clear from the first two lines).
2. The main errand, step by step (from the brief's beats).
3. 2–4 real moments inside the errand.
4. Pay / finish.
5. A short natural goodbye.

**`gym`**
1. Arrive: locker or reception, one short exchange.
2. Warm-up or first machine: someone is on it → a moment ("quantas séries faltam?" as a situation in the brief, written by the model).
3. Sharing a machine or asking for a weight → moment.
4. Overheard: the trainer or two other people (a "hears" moment).
5. Someone asks the learner ("já acabou?").
6. Finish: a short goodbye to a regular.

**`queue`**
1. Someone joins the line; a first remark (the wait, the weather, how slow it is).
2. Small talk grows: where are you from, do you live near, what are you buying.
3. A shared reaction to something happening (the line stops, someone skips the line, a till opens).
4. "O próximo!" interrupts; a quick goodbye.

**`phone_call`**
1. Ring and answer; both sides say who they are.
2. The reason for the call.
3. Information exchange with at least one repair: repeating a number, spelling a name, "pode repetir?".
4. A decision or an appointment, confirmed back.
5. Goodbye on the phone.
- Optional recorded voice (narrator) at the start: a menu or a waiting message.
- The other side gets the phone filter in the player (`14` §2.7).

**`chat`** (the video-podcast pattern)
1. Greeting and 2–3 lines of banter about where they are or their week.
2. Topic announced.
3. **Word echo:** 4–6 key words of the topic, each said by one host and repeated by the other ("A primavera." "Primavera.").
4. 3–4 segments. Each segment: a question → a personal story in the past → a reaction or follow-up question → a small cultural fact → a preference ("e tu, preferes…?").
5. Wrap-up in two lines and "até à próxima".
- Hosts are fixed for every `chat` episode (§3). One host is Portuguese, one is Egyptian living in Portugal, so comparing Egypt and Portugal is natural.

**`radio`**
1. Host opens the segment: the show's fixed opening line, the time of day, the topic.
2. The topic in 3–4 lines.
3. First caller: introduced by name, says where they're calling from, tells their experience; the host reacts and asks one question.
4. Second caller (levels 4–5) with a different view.
5. Host gives one practical tip, thanks the callers, closes with the fixed closing line.
- Callers get the phone filter; the host doesn't.
- The host talks a bit faster and with more energy than other characters (voice settings, §4).

**`class`**
1. The teacher greets the class and asks a hook question.
2. Explanation in short, simple sentences, with 2–3 examples from real life.
3. A student asks a question; another tries an example and makes a small mistake; the teacher corrects it kindly.
4. A quick recap: three points, said slowly.
5. The teacher gives a small "mission" for this week and says goodbye.
- Topics are practical life knowledge, not grammar lessons: how the metro card works, how to read a supermarket receipt, Portuguese meal times, how to make an appointment at the health centre, how tipping works.

---

## 3. Recurring cast by format

Add these to the voice registry (`14b` §1.3) with placeholders. Gender in `characters.json`.

| Key | Who | Formats | ElevenLabs voice id |
|---|---|---|---|
| ines | host of `chat` (Portuguese) | chat, situations | already in 14b |
| nour | host of `chat` (Egyptian living in Portugal, speaks Portuguese) | chat | already in 14b |
| duarte | radio host, 40s, warm and energetic | radio | `<<VOICE_ID_DUARTE>>` |
| teresa | teacher, 50s, slow and clear | class | `<<VOICE_ID_TERESA>>` |
| yassin | the learner, also a student in `class` | all | already in 14b |
| tiago | young regular at the gym, also a student in `class` | gym, class | already in 14b |

The radio show and the class each have a fixed opening and closing line, written once by Omar in admin (`v2_library_settings`) and reused in every episode of that format, so learners recognise them.

---

## 4. Sounding human

The script and the audio pipeline both work on this. Nothing here may make a line harder to follow than its level allows.

### 4.1 In the script (the model writes these)

- **Fillers and backchannels:** short lines like "Pois.", "Sim, sim.", "Exato.", "A sério?" as their own lines from the listener. 1–3 per minute on levels 1–2, more on 4–5.
- **Interruptions:** a line can end cut off (marked `cut: true`, its text ends with "—") and the next speaker takes over. None on level 1, at most 2 per episode on levels 2–3, natural on 4–5.
- **Self-repair:** a speaker restarts a sentence ("Eu fui… quer dizer, nós fomos…"). Levels 3–5.
- **Laughs, sighs, surprise** go in the line field `delivery` (below), never as words in `tl`.

### 4.2 Line fields added to the script

- `delivery`: one value from a closed list: `neutral` (default), `happy`, `laughing`, `surprised`, `tired`, `annoyed`, `whisper`, `excited`, `hesitant`. At most one in three lines is not `neutral`.
- `cut`: true when the line is interrupted by the next one.
- `backchannel`: true for the short listener lines of §4.1.
- `pause_before`: `short` | `normal` | `long`, set by code, not the model (short after a backchannel or a cut, long at a segment change, normal otherwise). The model may suggest `long` for a dramatic beat.

`delivery`, `cut` and `backchannel` never show in the transcript. A cut line shows its text with the "—".

### 4.3 In the audio (code)

- **Voice settings are per character and fixed** (`14b` §1.3). `delivery` doesn't change the voice; it maps to:
  - an ElevenLabs audio tag (e.g. a laugh or sigh tag) **only if the model chosen in LA6 supports audio tags**; the tag list is a fixed mapping table in config, and tags are stripped from `tl`, tokens and timings;
  - otherwise a small speed change only (for example `excited` +5%, `tired` −5%), never a different voice.
- **Previous and next text** are passed as context for each line when the API supports it, so intonation flows (`14` §2.7).
- **Pauses** come from `pause_before` (for example short ≈ 150 ms, normal ≈ 350 ms, long ≈ 800 ms; tune by ear in LA7).
- **Cut lines** are trimmed so the next line starts about 100 ms before the cut line's audio ends (a light overlap), only on levels 3–5.
- **Backchannels** are generated a bit quieter (−3 dB) than normal lines.
- **Phone filter** for the far side of `phone_call` and for `radio` callers, as a playback setting (`14` §2.7).
- Optional ambience later (café noise, gym music, radio jingle) as separate looped files under the voices, never mixed into the line audio, so lines and timings stay clean. Not in v1.

### 4.4 Checks (warnings in the review, `14d` LA3)

- `delivery` value not in the list → set to `neutral`.
- More than one in three lines with a non-neutral `delivery`.
- An interruption on level 1, or more than 2 on levels 2–3.
- A backchannel longer than 4 words.
- A speaker not introduced by name in a format with more than two speakers.
- The beat order of the format template not followed (the model returns the beat number of each line; code checks the order).

---

## 5. Progression (التدرج)

The library list is sorted easy → hard (`14` §2.2) and not locked. The ladder below is what the generator targets for each level, on top of `14` §2.4 (vocabulary, tenses, sentence length).

| | L1 سهل جداً | L2 سهل | L3 متوسط | L4 أصعب شوية | L5 صعب |
|---|---|---|---|---|---|
| Length | ~3 min | 3–4 min | ~4 min | 4–5 min | ~5 min |
| Formats | situation, class | situation, gym, queue, class | phone_call, chat, gym, situation | radio, chat, phone_call, situation | chat, radio, phone_call |
| Speakers | 2 | 2–3 | 2–3 | 2–3 | 3 |
| Speed (14b §1.2) | slowest | slow | normal | normal | natural |
| Fillers / backchannels | few | some | normal | normal | natural |
| Interruptions | none | ≤2 | ≤2 | natural | natural |
| Self-repair | none | none | some | some | natural |
| Visual help | scene images | scene images | phone call: none | none | none |
| Real moments (min) | 2 | 3 | 3 | 3 | 3 |

Why this order: situations and the teacher come first because the place or the teacher explains half the meaning; queues and the gym add strangers and short fast exchanges; phone calls take away the picture; the podcast chat adds opinions and stories in the past; radio adds callers, energy and phone sound; level 5 brings three voices, interruptions and natural speed together.

**A storyline across the levels.** The `situation`, `phone_call` and `gym` episodes follow the learner's first months in Lisbon in order: the first coffee, the bakery, the metro, the supermarket, the pharmacy, calling about a flat, the gym, visiting the flat, the bank, the neighbours, the job interview. An episode may point back to an earlier one ("tu és o rapaz do terceiro andar?"). `chat`, `radio` and `class` episodes stand alone.

---

## 6. Catalog update

The 20 briefs of `14b` §3 get a `format`:

| # | Slug | Format |
|---|---|---|
| 01 | cafe-manha | situation |
| 02 | padaria-pao | situation |
| 03 | perguntar-metro | situation |
| 04 | carregar-cartao | situation |
| 05 | supermercado-completo | situation |
| 06 | mercado-fruta | situation |
| 07 | farmacia-dor | situation |
| 08 | almoco-prato-do-dia | situation |
| 09 | senhorio-chamada | phone_call |
| 10 | centro-saude-chamada | phone_call |
| 11 | encomenda-atrasada | phone_call |
| 12 | ginasio-dia | gym |
| 13 | banco-conta | situation |
| 14 | vizinhos-audios | phone_call (voice messages) |
| 15 | mecanico-barulho | situation |
| 16 | visita-apartamento | situation |
| 17 | amigos-rendas | chat (hosts: ines, nour; replaces the tiago/ines cast) |
| 18 | entrevista-trabalho | phone_call (video call) |
| 19 | fim-de-semana | chat (with carlos joining as a third voice) |
| 20 | eletricidade-fatura | phone_call |

Six new briefs to cover the new formats (Egyptian only, Omar reviews; same shape as `14b` §3):

**21 · `aula-metro` · class · L1**
- Setup: أول حصة في كورس "الحياة في لشبونة": المدرّسة بتشرح إزاي تستخدم المترو.
- Cast: teresa · yassin (طالب) · tiago (طالب)
- Beats: ١. سؤال افتتاحي: مين ركب المترو النهارده؟ ٢. الكارت، الشحن، الخطوط بالألوان. ٣. tiago يسأل عن الاشتراك الشهري؛ yassin يجرب يقول اسم محطة ويغلط في النطق والمدرّسة تصححه بلطف. ٤. ملخص ٣ نقط. ٥. مهمة الأسبوع: اركب خط جديد.
- Moments: يسمع: طالب بيهمس لزميله بسؤال · يتسأل: المدرّسة تسأله هو بييجي إزاي.

**22 · `fila-correios` · queue · L2**
- Setup: إنت في طابور البريد وهو واقف من ربع ساعة.
- Cast: yassin · graca (ست كبيرة قدامه) · pool_m_3 (راجل وراه) · pool_f_2 (الموظفة)
- Beats: ١. graca تعلّق على الطابور البطيء. ٢. دردشة: إنت ساكن هنا؟ منين؟ ٣. الراجل اللي وراه يسأل هو ده طابور الطرود ولا الجوابات. ٤. شباك جديد يفتح ورد فعل الكل. ٥. "O próximo!" وسلام.
- Moments: يتسأل: إنت آخر واحد؟ · يسمع: graca بتشتكي من الموظفين بهزار · يسأل: ده الطابور الصح للطرد ده؟

**23 · `aula-refeicoes` · class · L2**
- Setup: حصة عن مواعيد الأكل في البرتغال.
- Cast: teresa · yassin · tiago
- Beats: ١. سؤال: بتتغدى الساعة كام؟ ٢. الفطار الخفيف، الغدا متأخر، العشا ٨ بالليل، القهوة بعد الأكل. ٣. yassin يقارن بمصر؛ tiago يسأل عن "o lanche". ٤. ملخص. ٥. مهمة: جرّب "prato do dia".
- Moments: يسمع: tiago بيقول إنه جعان والكل يضحك · يتسأل: المدرّسة تسأله بتاكلوا إيه في رمضان؟

**24 · `estacoes-egito-portugal` · chat · L3**
- Setup: دردشة إينيس ونور عن الفصول والطقس هنا وفي مصر.
- Cast: ines · nour
- Beats: ١. سلام وكلام عن المطر النهارده. ٢. الموضوع: الفصول. ٣. ترديد الكلمات: الفصول الأربعة والحر والبرد. ٤. أجزاء: الصيف في البحر هنا وفي مصر · الشتا في البيوت الباردة · الخريف والأكل · الربيع. ٥. قفلة.
- Moments: نور يسأل: إزاي البيوت هنا مفيهاش تدفئة؟ · إينيس تسأل: بجد ٤٥ درجة؟

**25 · `radio-primeiro-emprego` · radio · L4**
- Setup: فقرة في الراديو الصبح: "أول شغل ليك في البرتغال".
- Cast: duarte (المذيع) · sofia (متصلة) · pool_m_1 (متصل)
- Beats: ١. افتتاحية البرنامج الثابتة والموضوع. ٢. ٣ سطور عن الموضوع. ٣. sofia تتصل وتحكي أول يوم شغل؛ المذيع يسأل سؤال. ٤. متصل تاني رأيه مختلف. ٥. نصيحة عملية وقفلة ثابتة.
- Moments: يسمع: المكالمة بتقطع وبيرجعوا · المذيع يقول الساعة كام ودرجة الحرارة.

**26 · `fila-ginasio-maquina` · gym · L2**
- Setup: نسخة أسهل من الجيم: أول يوم ليك، وبتسأل على كل حاجة.
- Cast: yassin · pool_f_3 (المدربة) · tiago (واحد بيتمرن)
- Beats: ١. الريسبشن واللوكر. ٢. المدربة تفرّجه على جهازين. ٣. جهاز عليه حد. ٤. يخلّص ويشكر.
- Moments: يسأل: لسه فاضلك كام جولة؟ · يسأل: محتاج الدامبل ده؟ · يتسأل: إنت جديد هنا؟

---

## 7. Changes to the admin tasks (`14d`)

- **LA1:** add `format` to briefs and episodes; add the new cast rows (duarte, teresa) to `voices.json` with placeholders; add the 6 new briefs; add the fixed opening/closing lines for `radio` and `class` to settings (empty, Omar fills them).
- **LA2:** the brief editor has a `format` select that pre-fills the beat template of §2.1 (editable); the speaker-count range and the level ladder of §5 are shown as hints.
- **LA3:** the script prompt includes the format's beat template, the level's row of §5, and the human-speech rules of §4.1; the output adds `beat`, `delivery`, `cut`, `backchannel` per line; the checks of §4.4 are warnings. Tests: a level-1 script with an interruption gets a warning; an unknown `delivery` becomes `neutral`; beats out of order get a warning.
- **LA6:** record whether the chosen model supports audio tags; the `delivery` → tag (or speed) mapping table in settings.
- **LA7:** `pause_before` by code, cut-line overlap on levels 3–5, backchannels −3 dB, tags stripped from timings. Tests: a tag never appears in a token or in the transcript; a cut line overlaps the next by ~100 ms only on levels 3–5.
- **L5 (player):** the transcript is always visible (no hide switch for the transcript itself; meanings keep their own switch); the speaker's name or avatar is on every line; the `radio` and `phone_call` far-side lines are marked with a small phone or radio icon.
