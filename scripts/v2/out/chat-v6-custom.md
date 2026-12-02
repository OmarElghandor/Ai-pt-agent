# دروس مخصصة · two-mode acceptance

Generated: 2026-12-02T01:14:36.669Z

## C1 · Bank café

T1 learner: (open bank lesson)
  nour: قهوة (إسبريسو صغير) = <pt>um café</pt>
شاي = <pt>um chá</pt>
من فضلك = <pt>por favor</pt>
كده إنتي جاهز تطلب حاجة من الكافيه
قول <pt>um café</pt> أو <pt>um chá</pt> مع <pt>por favor</pt> علشان تكون لطيف
  model: Qwen/Qwen3-235B-A22B-Instruct-2507 · explanation: no · teach: yes
  task: إنت في كافيه وعايز قهوة. اطلب قهوة من فضلك. · step: task1 · block: 1
  ttft: 362 · cost: $0.0002

T2 learner: Um café por favor
  correction: no card
  grader_raw: (empty)
  Nour:
    [EG] إنت فهمت بسرعة
    [PT] Boa!
  teach: yes · explanation: no
  task: yes · عايز شاي. اطلب شاي من فضلك.
  card: no
  lesson_card: task: عايز شاي. اطلب شاي من فضلك.
  verdict: correct / code
  attempts: 0 · repeat_attempts: —
  lesson status: active · topic: في الكافيه · block: 0 · step: task2
  first_token_ms: 1531
  planner_ms: —
  judge_ms: 0 (timeout 6000)
  tokens: in=1865 out=17
  model: Qwen/Qwen3-235B-A22B-Instruct-2507 (teach)
  turn_usd: $0.00018
  cached_in: 0
  uncached_in: 1865

T3 learner: Uma chá, por favor.
  correction: no card
  grader_raw: (empty)
  Nour:
    [EG] قريبة! قولها تاني كده
  teach: yes · explanation: no
  task: yes · Um chá, por favor.
  card: no
  lesson_card: repeat: Um chá, por favor.
  verdict: correct_form / code
  attempts: 0 · repeat_attempts: 0
  lesson status: active · topic: في الكافيه · block: 0 · step: task2
  first_token_ms: 440
  planner_ms: —
  judge_ms: 0 (timeout 6000)
  tokens: in=1916 out=11
  model: Qwen/Qwen3-235B-A22B-Instruct-2507 (teach)
  turn_usd: $0.00018
  cached_in: 0
  uncached_in: 1916

T4 learner: Um chá, por favor.
  correction: no card
  grader_raw: (empty)
  Nour:
    [EG] بصّح، إنت قلت كلامك صح
    [PT] Boa!
  teach: yes · explanation: no
  task: yes · عايز قهوة وشاي. اطلبهم من فضلك.
  card: no
  lesson_card: task: عايز قهوة وشاي. اطلبهم من فضلك.
  verdict: correct / code
  attempts: 0 · repeat_attempts: —
  lesson status: active · topic: في الكافيه · block: 0 · step: task3
  first_token_ms: 273
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1923 out=23
  model: Qwen/Qwen3-235B-A22B-Instruct-2507 (teach)
  turn_usd: $0.00019
  cached_in: 0
  uncached_in: 1923

T5 learner: Um café e um chá.
  correction: no card
  grader_raw: (empty)
  Nour:
    [EG] جرب تطلب حاجة من الكافيه كده
    [MIX] مياه = água
    [MIX] بلبن = com leite
    [MIX] من غير سكر = sem açúcar
  teach: yes · explanation: no
  task: yes · عايز مياه. اطلب مياه من فضلك.
  card: no
  lesson_card: task: عايز مياه. اطلب مياه من فضلك.
  verdict: correct / code
  attempts: 0 · repeat_attempts: —
  lesson status: active · topic: في الكافيه · block: 1 · step: task1
  first_token_ms: 2106
  planner_ms: 0
  judge_ms: 0 (timeout 6000)
  tokens: in=2083 out=86
  model: Qwen/Qwen3-235B-A22B-Instruct-2507 (teach)
  turn_usd: $0.00023
  planner_plan: {"topic_eg":"في الكافيه","items":[{"tl":"água","eg":"مياه"},{"tl":"com leite","eg":"بلبن"},{"tl":"sem açúcar","eg":"من غير سكر"}],"tasks":[{"eg":"عايز مياه. اطلب مياه من فضلك.","accepted_tl":["Água, por favor.","Uma água, por favor."],"item_indexes":[0]},{"eg":"عايز قهوة بلبن. قوله كده.","accepted_tl":["Um café com leite.","Café com leite, por favor.","Um café com leite, por favor."],"item_indexes":[1]},{"eg":"عايز القهوة من غير سكر. قوله.","accepted_tl":["Sem açúcar.","Um café sem açúcar.","Um café sem açúcar, por favor."],"item_indexes":[2]}]}
  cached_in: 0
  uncached_in: 2083

T6 learner: Água, por favor.
  correction: no card
  grader_raw: (empty)
  Nour:
    [EG] إنت فهمت المطلوب كله
    [PT] Boa!
  teach: yes · explanation: no
  task: yes · عايز قهوة بلبن. قوله كده.
  card: no
  lesson_card: task: عايز قهوة بلبن. قوله كده.
  verdict: correct / code
  attempts: 0 · repeat_attempts: —
  lesson status: active · topic: في الكافيه · block: 1 · step: task2
  first_token_ms: 2737
  planner_ms: —
  judge_ms: 0 (timeout 6000)
  tokens: in=2020 out=20
  model: Qwen/Qwen3-235B-A22B-Instruct-2507 (teach)
  turn_usd: $0.00019
  cached_in: 0
  uncached_in: 2020

T7 learner: خلّصنا الدرس (quit_lesson)
  Nour:
    [EG] بصّح، بكرة نكمل ونطلب كرواسون كمان
  card: (none)
  verdict: — / —
  attempts: 0 · repeat_attempts: —
  lesson status: done · topic:  · block: — · step: done
  judge_ms: — · planner_ms: — · ttft: 283
  trailer:
(App note — not the learner's words: they ended the lesson with «خلّصنا الدرس». Reply as normal free chat. Do not recap the lesson or offer another task.)

Address the learner in Egyptian with their gender from the learner line: a man is إنت / قول / عايز, a woman is إنتي / قولي / عايزة.

nour_pt_mistakes: (count — Omar)
dialogue_cost: $0.0012 · avg_first_token_ms: 1242 · p50: 440 · p95: 2737 · teach_turns: 5/6 · models: Qwen/Qwen3-235B-A22B-Instruct-2507

### C1 PASS/FAIL

| Dialogue | Result |
|---|---|
| C1 | PASS |

## C2 · Live planner · حلاق

T1 learner: علّمني أحجز عند الحلاق
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] عايز أحجز = quero marcar
    [MIX] قصّة شعر = um corte de cabelo
    [MIX] لإنهاردة = para hoje
    [MIX] quero marcar معناها "عايز أحجز"، زي ما تقول "أنا عايز أحجز".
    [MIX] قول quero marcar um corte de cabelo para hoje.
  teach: yes · explanation: no
  task: yes · دخلت صالون الحلاق وعايز تقوله إنك عايز تحجز. إيه اللي تقوله؟
  card: no
  lesson_card: task: دخلت صالون الحلاق وعايز تقوله إنك عايز تحجز. إيه اللي تقوله؟
  verdict: — / —
  attempts: 0 · repeat_attempts: —
  lesson status: active · topic: حجز عند الحلاق · block: 0 · step: task1
  first_token_ms: 912
  planner_ms: 4931
  judge_ms: — (timeout 6000)
  tokens: in=1819 out=53
  model: Qwen/Qwen3-235B-A22B-Instruct-2507 (teach)
  turn_usd: $0.00019
  planner_plan: {"topic_eg":"حجز عند الحلاق","items":[{"tl":"quero marcar","eg":"عايز أحجز"},{"tl":"um corte de cabelo","eg":"قصّة شعر"},{"tl":"para hoje","eg":"لإنهاردة"}],"tasks":[{"eg":"دخلت صالون الحلاق وعايز تقوله إنك عايز تحجز. إيه اللي تقوله؟","accepted_tl":["Quero marcar."],"item_indexes":[0]},{"eg":"الحلاق سألك عايز تعمل إيه بالظبط. قله إنك عايز قصّة شعر.","accepted_tl":["Quero um corte de cabelo."],"item_indexes":[0,1]},{"eg":"الحلاق سألك عايز الميعاد إمتى. قله إنك عايز تحجز قصّة شعر لإنهاردة.","accepted_tl":["Quero marcar um corte de cabelo para hoje."],"item_indexes":[0,1,2]}]}
  cached_in: 0
  uncached_in: 1819

T2 learner: Quero marcars.
  correction: no card
  grader_raw: (empty)
  Nour:
    [EG] قريب! قولها تاني كده
  teach: yes · explanation: no
  task: yes · Quero marcar.
  card: no
  lesson_card: repeat: Quero marcar.
  verdict: correct_form / code
  attempts: 0 · repeat_attempts: 0
  lesson status: active · topic: حجز عند الحلاق · block: 0 · step: task1
  first_token_ms: 1829
  planner_ms: —
  judge_ms: 0 (timeout 6000)
  tokens: in=1895 out=10
  model: Qwen/Qwen3-235B-A22B-Instruct-2507 (teach)
  turn_usd: $0.00018
  cached_in: 0
  uncached_in: 1895

T3 learner: Quero marcar.
  correction: no card
  grader_raw: (empty)
  Nour:
    [EG] إنت فهمت!
    [PT] Isso!
  teach: yes · explanation: no
  task: yes · الحلاق سألك عايز تعمل إيه بالظبط. قله إنك عايز قصّة شعر.
  card: no
  lesson_card: task: الحلاق سألك عايز تعمل إيه بالظبط. قله إنك عايز قصّة شعر.
  verdict: correct / code
  attempts: 0 · repeat_attempts: —
  lesson status: active · topic: حجز عند الحلاق · block: 0 · step: task2
  first_token_ms: 1021
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1901 out=16
  model: Qwen/Qwen3-235B-A22B-Instruct-2507 (teach)
  turn_usd: $0.00018
  cached_in: 0
  uncached_in: 1901

T4 learner: quero pizza agora
  correction: no card
  grader_raw: (empty)
  Nour:
    [EG] إنت قلت "عايز بيتزا" بس إحنا عايزين نحجز عند الحلاق، مش ناكل.
  teach: yes · explanation: no
  task: yes · الحلاق سألك عايز تعمل إيه بالظبط. قله إنك عايز قصّة شعر.
  card: no
  lesson_card: task: الحلاق سألك عايز تعمل إيه بالظبط. قله إنك عايز قصّة شعر.
  verdict: wrong_meaning / code
  attempts: 1 · repeat_attempts: —
  lesson status: active · topic: حجز عند الحلاق · block: 0 · step: task2
  first_token_ms: 566
  planner_ms: —
  judge_ms: 0 (timeout 6000)
  tokens: in=1917 out=32
  model: Qwen/Qwen3-235B-A22B-Instruct-2507 (teach)
  turn_usd: $0.00019
  cached_in: 0
  uncached_in: 1917

T5 learner: Quero um corte de cabelo.
  correction: no card
  grader_raw: (empty)
  Nour:
    [EG] إنت فهمت جيد!
    [PT] Boa!
  teach: yes · explanation: no
  task: yes · الحلاق سألك عايز الميعاد إمتى. قله إنك عايز تحجز قصّة شعر لإنهاردة.
  card: no
  lesson_card: task: الحلاق سألك عايز الميعاد إمتى. قله إنك عايز تحجز قصّة شعر لإنهاردة.
  verdict: correct / code
  attempts: 0 · repeat_attempts: —
  lesson status: active · topic: حجز عند الحلاق · block: 0 · step: task3
  first_token_ms: 2101
  planner_ms: —
  judge_ms: 0 (timeout 6000)
  tokens: in=1980 out=18
  model: Qwen/Qwen3-235B-A22B-Instruct-2507 (teach)
  turn_usd: $0.00019
  cached_in: 0
  uncached_in: 1980

T6 learner: Quero marcar um corte de cabelo para hoje.
  correction: no card
  grader_raw: (empty)
  Nour:
    [EG] جرب ترد على السؤال دلوقتي.
    [MIX] الساعة كام = a que horas
    [MIX] الساعة تلاتة = às três
    [MIX] تمام / كويس = está bem
  teach: yes · explanation: no
  task: yes · الحلاق قالك إزاي أسألك عن الميعاد، عايز تسأله «الساعة كام؟»
  card: no
  lesson_card: task: الحلاق قالك إزاي أسألك عن الميعاد، عايز تسأله «الساعة كام؟»
  verdict: correct / code
  attempts: 0 · repeat_attempts: —
  lesson status: active · topic: حجز عند الحلاق · block: 1 · step: task1
  first_token_ms: 300
  planner_ms: 5444
  judge_ms: 0 (timeout 6000)
  tokens: in=2152 out=112
  model: Qwen/Qwen3-235B-A22B-Instruct-2507 (teach)
  turn_usd: $0.00026
  planner_plan: {"topic_eg":"حجز عند الحلاق","items":[{"tl":"a que horas","eg":"الساعة كام"},{"tl":"às três","eg":"الساعة تلاتة"},{"tl":"está bem","eg":"تمام / كويس"}],"tasks":[{"eg":"الحلاق قالك إزاي أسألك عن الميعاد، عايز تسأله «الساعة كام؟»","accepted_tl":["A que horas?"],"item_indexes":[0]},{"eg":"الحلاق سألك تحب الميعاد الساعة كام، قله «الساعة تلاتة»","accepted_tl":["Às três."],"item_indexes":[1]},{"eg":"الحلاق قالك الميعاد الساعة تلاتة مظبوط، قله «تمام»","accepted_tl":["Está bem."],"item_indexes":[2]}]}
  cached_in: 0
  uncached_in: 2152

nour_pt_mistakes: (count — Omar)
dialogue_cost: $0.0012 · avg_first_token_ms: 1122 · p50: 912 · p95: 2101 · teach_turns: 6/6 · models: Qwen/Qwen3-235B-A22B-Instruct-2507

### C2 PASS/FAIL

| Dialogue | Result |
|---|---|
| C2 | PASS |

## C2c · Live planner · فندق

T1 learner: علّمني تشيك إن في فندق
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] تعمل تشيك إن = fazer o check-in
    [MIX] عايز / عايزة = quero
    [MIX] حجز = reserva
    [PT] Quero fazer o check-in.
    [PT] Tenho uma reserva.
    [EG] قولهم كده في الاستقبال، وإنت واقف قدامهم.
  teach: yes · explanation: no
  task: yes · وصلت الفندق وعايز تقول للريسبشن إنك عايز تعمل تشيك إن. تقول إيه؟
  card: no
  lesson_card: task: وصلت الفندق وعايز تقول للريسبشن إنك عايز تعمل تشيك إن. تقول إيه؟
  verdict: — / —
  attempts: 0 · repeat_attempts: —
  lesson status: active · topic: تشيك إن في فندق · block: 0 · step: task1
  first_token_ms: 1908
  planner_ms: 7453
  judge_ms: — (timeout 6000)
  tokens: in=1814 out=42
  model: Qwen/Qwen3-235B-A22B-Instruct-2507 (teach)
  turn_usd: $0.00019
  planner_plan: {"topic_eg":"تشيك إن في فندق","items":[{"tl":"fazer o check-in","eg":"تعمل تشيك إن"},{"tl":"quero","eg":"عايز / عايزة"},{"tl":"reserva","eg":"حجز"}],"tasks":[{"eg":"وصلت الفندق وعايز تقول للريسبشن إنك عايز تعمل تشيك إن. تقول إيه؟","accepted_tl":["Quero fazer o check-in.","Eu quero fazer o check-in."],"item_indexes":[0,1]},{"eg":"الريسبشن سألك لو عندك حجز. عايز تقوله إن عندك حجز. تقول إيه؟","accepted_tl":["Quero a reserva.","Eu quero a reserva."],"item_indexes":[1,2]},{"eg":"صاحبك سألك إنت عايز تعمل إيه دلوقتي في الفندق. قول له إنك عايز تعمل تشيك إن للحجز بتاعك. تقول إيه؟","accepted_tl":["Quero fazer o check-in da reserva.","Eu quero fazer o check-in da reserva."],"item_indexes":[0,1,2]}]}
  cached_in: 0
  uncached_in: 1814

nour_pt_mistakes: (count — Omar)
dialogue_cost: $0.0002 · avg_first_token_ms: 1908 · p50: 1908 · p95: 1908 · teach_turns: 1/1 · models: Qwen/Qwen3-235B-A22B-Instruct-2507

### C2c PASS/FAIL

| Dialogue | Result |
|---|---|
| C2c | PASS |

## Two-mode PASS/FAIL

| Dialogue | Result |
|---|---|
| F1 | PASS |
| F2 | PASS |
| C1 | PASS |
| C2 | PASS |
| C2c | PASS |

## Explanations to check (F1–F3)

- F1 T3: مش عارف أقول "أنا بحب الحياة" → <pt>Gosto da vida.</pt> / في البرتغالي مش بنقول «أنا بحب» زي العربي، بنستخدم <pt>gostar de</pt>، يعني دايماً في <pt>de</pt> بعد الفعل. / <pt>Eu gosto muito de Lisbo
- F1 T5: علّميني الاتجاهات → <pt>Direita</pt> يمين، <pt>esquerda</pt> شمال، <pt>em frente</pt> على طول. / دي أهم تلات كلمات عشان تمشي في الشارع من غير ما تضيع. / <pt>Vira à direita e vai em fre
- F2 T1: يعني إيه saudade؟ → <pt>Saudade</pt> هي الحنين لحد أو مكان مش معاك دلوقتي، أعمق من «وحشتني» بتاعتنا. / مثلاً أقولك: <pt>Tenho saudades de Alexandria.</pt> / إنت عندك <pt>saudades</pt> 
- F2 T2: يعني إيه "já"؟ → <pt>Já</pt> معناها «بالفعل» أو «خلص»، يعني الحاجة حصلت أو اتعملت. / مثلاً: <pt>Eu já comi.</pt> / إنت <pt>já</pt> أكلت النهاردة يا عمر ولا لسه؟
- F2 T3: ليه بنقول estou cansado مش sou cansado؟ → <pt>Estou</pt> من <pt>estar</pt> وبنستخدمه للحالة اللي بتتغير، زي التعب أو الجوع. / <pt>Sou</pt> من <pt>ser</pt> وده للصفات الثابتة فيكي، يعني لو قلت <pt>sou cans
- F2 T5: Vou ao supermercado amanhã. ليه ao؟ → <pt>Ao</pt> دي اختصار لـ <pt>a</pt> مع <pt>o</pt>، لأن <pt>supermercado</pt> مذكر. / يعني دايماً بنقول <pt>Vou ao supermercado</pt> مش <pt>Vou a supermercado</pt>
- F2 T6: ليه بنقول "Queria um café" مش "Quero um café"؟ → <pt>Quero</pt> مش غلط، بس <pt>queria</pt> ألطف وأنعم، وده اللي الناس بتستخدمه هنا في الكافيهات عشان تطلب بأدب. / زي ما نقول بالبلدي «كنت عايز» بدل «عايز» على طول.
- F2 T7: إزاي أقول عايز أحجز ترابيزة لاتنين؟ → قول <pt>Queria reservar uma mesa para dois, por favor.</pt> / <pt>Queria</pt> ألطف في الطلب زي ما اتكلمنا، و<pt>para dois</pt> معناها لاتنين. / <pt>Uma mesa</pt> دي
- F2 T8: إزاي أقول آسف إني اتأخرت؟ → قول <pt>Desculpa o atraso.</pt> / دي أسهل طريقة تقولها، يعني «آسف على التأخير». / لو عايز توضح إنك اتأخرت، تقول <pt>Desculpa, cheguei atrasado.</pt> / في حد مستنيك يا

## Hard checks

- average first token (chat SKU): 996 ms (limit 2000)
- p50 first token (chat SKU): 851 ms
- p95 first token (chat SKU): 2442 ms (limit 4000 for §0)
- all-turns TTFT (incl. Max explain): avg 1268 · p50 1308 · p95 2442 ms
- total usd (turns): $0.0297
- teach_turns: 21/31 (68%)
- F1: $0.0069 · avg 963 · p50 803 · p95 2442 ms · teach 2/10 · models: Qwen/Qwen3-235B-A22B-Instruct-2507, Qwen/Qwen3.8-Max
- F2: $0.0203 · avg 1149 · p50 1149 · p95 1149 ms · teach 7/8 · models: Qwen/Qwen3.8-Max, Qwen/Qwen3-235B-A22B-Instruct-2507
- C1: $0.0012 · avg 1242 · p50 440 · p95 2737 ms · teach 5/6 · models: Qwen/Qwen3-235B-A22B-Instruct-2507
- C2: $0.0012 · avg 1122 · p50 912 · p95 2101 ms · teach 6/6 · models: Qwen/Qwen3-235B-A22B-Instruct-2507
- C2c: $0.0002 · avg 1908 · p50 1908 · p95 1908 ms · teach 1/1 · models: Qwen/Qwen3-235B-A22B-Instruct-2507
- correction timeouts: 5 / 24 Portuguese messages
- correction parallel: yes (correct fired alongside turn; reply awaited first)
- warnings: C2c T1: wrong-gender address (عايزة) for male
- failures: none
