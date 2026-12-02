# كلام حر · two-mode acceptance

Generated: 2026-12-02T01:14:36.669Z

## F1 · Praktika free-chat replay

T1 learner: Olá! Chamo-me Omar.
  correction: no card
  grader_raw: {"has_error":false,"severity":"none","corrected_tl":"Olá! Chamo-me Omar.","changes":[],"main_error":null,"note_eg":"","ar":""}
  Nour:
    [PT] Olá, Omar! Tudo bem?
    [PT] Chamo-me Nour, sou do Egito, como tu.
    [PT] Estás a gostar de aprender português?
    [EG] إنت فين بتحب تتعلم؟
  teach: no · explanation: no
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 733
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1364 out=63
  model: Qwen/Qwen3-235B-A22B-Instruct-2507
  turn_usd: $0.00016

T2 learner: Eu é do Egito, mas moro em Lisboa.
  correction: no card
  grader_raw: (empty)
  Nour:
    [PT] Olá, Omar! Que bom saber que moras em Lisboa!
    [PT] Eu também moro aqui há anos.
    [PT] O que é que gostas de fazer na cidade?
    [EG] إنت عايز تروتح فين كمان غير لشبونة؟
  teach: no · explanation: no
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 940
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1449 out=69
  model: Qwen/Qwen3-235B-A22B-Instruct-2507
  turn_usd: $0.00017

T3 learner: مش عارف أقول "أنا بحب الحياة"
  correction: no card
  grader_raw: (empty)
  Nour:
    [PT] Gosto da vida.
    [MIX] في البرتغالي مش بنقول «أنا بحب» زي العربي، بنستخدم gostar de، يعني دايماً في de بعد الفعل.
    [PT] Eu gosto muito de Lisboa.
    [EG] إنت بتحب إيه أكتر حاجة في الحياة هنا يا عمر؟
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1683
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1758 out=81
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00246
  cached_in: 1024
  uncached_in: 734

T4 learner: Eu gosto da vida em Lisboa porque é bonito.
  correction: no card
  grader_raw: (empty)
  Nour:
    [PT] Lisboa é mesmo bonita, especialmente no outono.
    [PT] Adoro caminhar perto do rio quando o sol está baixo.
    [PT] Qual é a tua parte favorita da cidade?
    [EG] إنت عايز تمشي فين وقت الظهر؟
  teach: no · explanation: no
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 2442
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1649 out=71
  model: Qwen/Qwen3-235B-A22B-Instruct-2507
  turn_usd: $0.00019

T5 learner: علّميني الاتجاهات
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] Direita يمين، esquerda شمال، em frente على طول.
    [EG] دي أهم تلات كلمات عشان تمشي في الشارع من غير ما تضيع.
    [PT] Vira à direita e vai em frente.
    [EG] إنت بتضيع كتير في شوارع لشبونة ولا بتعرف طريقك كويس يا عمر؟
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1542
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1947 out=89
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00281
  cached_in: 1024
  uncached_in: 923

T6 learner: O café é a direita do supermercado
  correction [error]: corrected: O café está à direita do supermercado. | ar: القهوة على يمين السوبرماركت. | note_eg: بنستخدم 'está' لما نوصف مكان حاجة، مش 'é'. مثال: O café está aqui.
  grader_raw: { "has_error": true, "severity": "error", "corrected_tl": "O café está à direita do supermercado.", "changes": [ { "from": "é", "to": "está" }, { "from": "a direita", "to": "à direita" } ], "main_error": { "from": "é", "to": "está", "type": "vocabulary/wrong_word" }, "note_eg": "بنستخدم 'está' لما نوصف مكان حاجة، مش 'é'. مثال: O café está aqui.", "ar": "القهوة على يمين السوبرماركت." }
  Nour:
    [PT] Muito bem! Agora consigo encontrar o café.
    [PT] Queres ir tomar um galão juntos?
    [PT] Vamos caminhar um pouco depois?
    [EG] إنت عايز تمشي فين الأول؟
  teach: no · explanation: no
  task: no
  card: yes
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 803
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1855 out=60
  model: Qwen/Qwen3-235B-A22B-Instruct-2507
  turn_usd: $0.00020

T7 learner: E a farmácia é esquerda
  correction [error]: corrected: E a farmácia é à esquerda. | ar: والصيدلية على اليسار. | note_eg: بنقول 'à esquerda' مش 'esquerda' بس.
  grader_raw: { "has_error": true, "severity": "error", "corrected_tl": "E a farmácia é à esquerda.", "changes": [ { "from": "é esquerda", "to": "é à esquerda" } ], "main_error": { "from": "esquerda", "to": "à esquerda", "type": "grammar/preposition" }, "note_eg": "بنقول 'à esquerda' مش 'esquerda' بس.", "ar": "والصيدلية على اليسار." }
  Nour:
    [PT] Ótimo, agora já sei onde é a farmácia!
    [PT] Depois vamos à esquerda e tomamos um café.
    [PT] Queres ir agora?
    [EG] إنت عايز تروح على الفارماسيا دلوقتي؟
  teach: no · explanation: no
  task: no
  card: yes
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 723
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1933 out=69
  model: Qwen/Qwen3-235B-A22B-Instruct-2507
  turn_usd: $0.00021

T8 learner: Sim
  correction: no card
  grader_raw: {"has_error": false, "severity": "none", "corrected_tl": "Sim", "changes": [], "main_error": null, "note_eg": "", "ar": ""}
  Nour:
    [PT] Então vamos!
    [PT] A farmácia está ali, viramos à esquerda.
    [PT] Depois tomo um café enquanto tu fazes o que precisas.
    [EG] إنت عايز حاجة من الفارماسيا ولا عايز تكمل مشي؟
  teach: no · explanation: no
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 879
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=2012 out=73
  model: Qwen/Qwen3-235B-A22B-Instruct-2507
  turn_usd: $0.00022

T9 learner: Para ir à estação, vira à direita e depois vai sempre em frente.
  correction: no card
  grader_raw: { "has_error": false, "severity": "none", "corrected_tl": "Para ir à estação, vira à direita e depois vai sempre em frente.", "changes": [], "main_error": null, "note_eg": "", "ar": "" }
  Nour:
    [PT] Boa! Agora já sei como chegar à estação.
    [PT] Vamos caminhar juntos?
    [PT] Queres ir agora ou esperar um pouco?
    [EG] إنت عايز تمشي إزاي؟
  teach: no · explanation: no
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 336
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=2111 out=62
  model: Qwen/Qwen3-235B-A22B-Instruct-2507
  turn_usd: $0.00022

hint:
  tl: Vamos esperar um pouco.
  ar: هنتاخير شوية

T10 learner: Vamos esperar um pouco.
  correction: no card
  grader_raw: {"has_error":false,"severity":"none","corrected_tl":"Vamos esperar um pouco.","changes":[],"main_error":null,"note_eg":"","ar":""}
  Nour:
    [PT] Claro, podemos descansar um pouco.
    [PT] Aqui há um banco. Vamos sentar?
    [PT] Queres beber alguma coisa?
    [EG] إنت عايز تشرب حاجة قبل ما نكمل؟
  teach: no · explanation: no
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 851
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=2189 out=62
  model: Qwen/Qwen3-235B-A22B-Instruct-2507
  turn_usd: $0.00023

nour_pt_mistakes: (count — Omar)
dialogue_cost: $0.0069 · avg_first_token_ms: 1093 · p50: 851 · p95: 2442 · teach_turns: 2/10 · models: Qwen/Qwen3-235B-A22B-Instruct-2507, Qwen/Qwen3.8-Max

### F1 PASS/FAIL

| Dialogue | Result |
|---|---|
| F1 | PASS |

explanations to check:
- F1 T3: مش عارف أقول "أنا بحب الحياة" → <pt>Gosto da vida.</pt> / في البرتغالي مش بنقول «أنا بحب» زي العربي، بنستخدم <pt>gostar de</pt>، يعني دايماً في <pt>de</pt> بعد الفعل. / <pt>Eu gosto muito de Lisbo
- F1 T5: علّميني الاتجاهات → <pt>Direita</pt> يمين، <pt>esquerda</pt> شمال، <pt>em frente</pt> على طول. / دي أهم تلات كلمات عشان تمشي في الشارع من غير ما تضيع. / <pt>Vira à direita e vai em fre

## F2 · Explanations (4 kinds)

T1 learner: يعني إيه saudade؟
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] Saudade هي الحنين لحد أو مكان مش معاك دلوقتي، أعمق من «وحشتني» بتاعتنا.
    [MIX] مثلاً أقولك: Tenho saudades de Alexandria.
    [MIX] إنت عندك saudades من إيه في مصر يا عمر؟
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1308
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1581 out=74
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00213
  cached_in: 1024
  uncached_in: 557

T2 learner: يعني إيه "já"؟
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] Já معناها «بالفعل» أو «خلص»، يعني الحاجة حصلت أو اتعملت.
    [MIX] مثلاً: Eu já comi.
    [MIX] إنت já أكلت النهاردة يا عمر ولا لسه؟
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1393
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1677 out=61
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00222
  cached_in: 1024
  uncached_in: 653

T3 learner: ليه بنقول estou cansado مش sou cansado؟
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] Estou من estar وبنستخدمه للحالة اللي بتتغير، زي التعب أو الجوع.
    [MIX] Sou من ser وده للصفات الثابتة فيكي، يعني لو قلت sou cansado كأنك بتقول إنك شخص تعبان بطبعك.
    [MIX] عشان كده دايماً بنقول Estou cansado.
    [EG] إنت تعبان النهاردة يا عمر ولا كويس؟
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1365
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1763 out=117
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00264
  cached_in: 1024
  uncached_in: 739

T4 learner: إمتى أستخدم tu وإمتى você؟
  correction: no card
  grader_raw: (empty)
  Nour:
    [PT] Com amigos e gente nova, usa sempre tu.
    [PT] Nos cafés, lojas, estações, também usas tu.
    [PT] Só usas você com alguém muito mais velho ou num emprego formal.
  teach: no · explanation: no
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1149
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1764 out=97
  model: Qwen/Qwen3-235B-A22B-Instruct-2507
  turn_usd: $0.00042

T5 learner: Vou ao supermercado amanhã. ليه ao؟
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] Ao دي اختصار لـ a مع o، لأن supermercado مذكر.
    [MIX] يعني دايماً بنقول Vou ao supermercado مش Vou a supermercado.
    [MIX] لو رايح مكان مؤنث زي a praia، بتقول Vou à praia.
    [EG] إنت عايز تشتري إيه من السوبر ماركت بكرة يا عمر؟
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1737
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1985 out=118
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00301
  cached_in: 1024
  uncached_in: 961

T6 learner: ليه بنقول "Queria um café" مش "Quero um café"؟
  correction: no card
  grader_raw: {"has_error": false, "severity": "none", "corrected_tl": "Por que dizemos \"Queria um café\" em vez de \"Quero um café\"?", "changes": [{"from": "ليه", "to": "Por que"}, {"from": "بنقول", "to": "dizemos"}, {"from": "مش", "to": "em vez de"}], "main_error": null, "note_eg": "بنقول \"Queria\" لأنها طريقة أكثر تهذيبًا من \"Quero\" لما نطلب حاجة.", "ar": "لماذا نقول \"كنت أريد قهوة\" بدلًا من \"أريد قهوة\"؟"}
  Nour:
    [MIX] Quero مش غلط، بس queria ألطف وأنعم، وده اللي الناس بتستخدمه هنا في الكافيهات عشان تطلب بأدب.
    [EG] زي ما نقول بالبلدي «كنت عايز» بدل «عايز» على طول.
    [MIX] مثلاً: Queria uma bica, por favor.
    [EG] إنت بتشرب قهوة كتير النهاردة يا عمر؟
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1909
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=2134 out=101
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00318
  cached_in: 1024
  uncached_in: 1110

T7 learner: إزاي أقول عايز أحجز ترابيزة لاتنين؟
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] قول Queria reservar uma mesa para dois, por favor.
    [MIX] Queria ألطف في الطلب زي ما اتكلمنا، وpara dois معناها لاتنين.
    [MIX] Uma mesa دي الترابيزة.
    [EG] رايح تاكل فين بكرة يا عمر؟
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1651
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=2265 out=77
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00327
  cached_in: 1024
  uncached_in: 1241

T8 learner: إزاي أقول آسف إني اتأخرت؟
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] قول Desculpa o atraso.
    [EG] دي أسهل طريقة تقولها، يعني «آسف على التأخير».
    [MIX] لو عايز توضح إنك اتأخرت، تقول Desculpa, cheguei atrasado.
    [EG] في حد مستنيك يا عمر ولا بتقولها عادي؟
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1771
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=2370 out=74
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00343
  cached_in: 1024
  uncached_in: 1346

nour_pt_mistakes: (count — Omar)
dialogue_cost: $0.0203 · avg_first_token_ms: 1535 · p50: 1393 · p95: 1909 · teach_turns: 7/8 · models: Qwen/Qwen3.8-Max, Qwen/Qwen3-235B-A22B-Instruct-2507

### F2 PASS/FAIL

| Dialogue | Result |
|---|---|
| F2 | PASS |

explanations to check:
- F2 T1: يعني إيه saudade؟ → <pt>Saudade</pt> هي الحنين لحد أو مكان مش معاك دلوقتي، أعمق من «وحشتني» بتاعتنا. / مثلاً أقولك: <pt>Tenho saudades de Alexandria.</pt> / إنت عندك <pt>saudades</pt> 
- F2 T2: يعني إيه "já"؟ → <pt>Já</pt> معناها «بالفعل» أو «خلص»، يعني الحاجة حصلت أو اتعملت. / مثلاً: <pt>Eu já comi.</pt> / إنت <pt>já</pt> أكلت النهاردة يا عمر ولا لسه؟
- F2 T3: ليه بنقول estou cansado مش sou cansado؟ → <pt>Estou</pt> من <pt>estar</pt> وبنستخدمه للحالة اللي بتتغير، زي التعب أو الجوع. / <pt>Sou</pt> من <pt>ser</pt> وده للصفات الثابتة فيكي، يعني لو قلت <pt>sou cans
- F2 T5: Vou ao supermercado amanhã. ليه ao؟ → <pt>Ao</pt> دي اختصار لـ <pt>a</pt> مع <pt>o</pt>، لأن <pt>supermercado</pt> مذكر. / يعني دايماً بنقول <pt>Vou ao supermercado</pt> مش <pt>Vou a supermercado</pt>
- F2 T6: ليه بنقول "Queria um café" مش "Quero um café"؟ → <pt>Quero</pt> مش غلط، بس <pt>queria</pt> ألطف وأنعم، وده اللي الناس بتستخدمه هنا في الكافيهات عشان تطلب بأدب. / زي ما نقول بالبلدي «كنت عايز» بدل «عايز» على طول.
- F2 T7: إزاي أقول عايز أحجز ترابيزة لاتنين؟ → قول <pt>Queria reservar uma mesa para dois, por favor.</pt> / <pt>Queria</pt> ألطف في الطلب زي ما اتكلمنا، و<pt>para dois</pt> معناها لاتنين. / <pt>Uma mesa</pt> دي
- F2 T8: إزاي أقول آسف إني اتأخرت؟ → قول <pt>Desculpa o atraso.</pt> / دي أسهل طريقة تقولها، يعني «آسف على التأخير». / لو عايز توضح إنك اتأخرت، تقول <pt>Desculpa, cheguei atrasado.</pt> / في حد مستنيك يا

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
