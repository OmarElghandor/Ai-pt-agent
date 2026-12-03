# Free chat v6 · two modes (§0)

Generated: 2026-12-03T01:58:02.067Z
V2_CHAT_MODEL: (default Qwen/Qwen3-235B-A22B-Instruct-2507)
V2_CHAT_TEACH_MODEL: (same as V2_CHAT_MODEL)
V2_CHAT_CORRECT_MODEL: (default Qwen/Qwen3-235B-A22B-Instruct-2507)
V2_CHAT_HINT_MODEL: (default Qwen/Qwen3-235B-A22B-Instruct-2507)
V2_CHAT_TRANSLATE_MODEL: (default Qwen/Qwen3-235B-A22B-Instruct-2507)
learner_line: Learner: Omar / عمر, gender male, level A1, studied up to day 1.


reviewer_calibration: catch_rate=100% · caught=[brazilian, card_wrong, wrong_explanation, egyptian_issues, build_gloss_errors] · missed=[—] · model=claude-sonnet-5-5

## F4 · My day

T1 learner: Olá Nour!
  correction: no card
  grader_raw: {"has_error":false,"severity":"none","corrected_tl":"Olá Nour!","changes":[],"main_error":null,"note_eg":"","ar":""}
  Nour:
    [PT] Olá! Como estás?
    [PT] Espero que tenhas tido um bom dia.
  teach: no · explanation: no
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 611
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1537 out=47
  model: Qwen/Qwen3-235B-A22B-Instruct-2507
  turn_usd: $0.00016

T2 learner: Hoje acordei cedo e fui trabalhar.
  correction: no card
  grader_raw: { "has_error": false, "severity": "none", "corrected_tl": "Hoje acordei cedo e fui trabalhar.", "changes": [], "main_error": null, "note_eg": "", "ar": "اليوم استيقظت مبكرًا ورفعت شغلي" }
  Nour:
    [PT] Boa! Também costumo acordar cedo.
    [PT] Trabalhar de manhã dá um ritmo bom ao dia.
  teach: no · explanation: no
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 253
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1589 out=45
  model: Qwen/Qwen3-235B-A22B-Instruct-2507
  turn_usd: $0.00017

T3 learner: Trabalhei muito, estou cansado.
  correction: no card
  grader_raw: {"has_error":false,"severity":"none","corrected_tl":"Trabalhei muito, estou cansado.","changes":[],"main_error":null,"note_eg":"","ar":""}
  Nour:
    [PT] Isso, trabalhar cansa mesmo.
    [PT] Depois de um dia assim, só apetece descansar.
    [PT] Olha, amanhã será outro dia.
  teach: no · explanation: no
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 283
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1644 out=50
  model: Qwen/Qwen3-235B-A22B-Instruct-2507
  turn_usd: $0.00018

T4 learner: E tu, o que fizeste hoje?
  correction: no card
  grader_raw: {"has_error":false,"severity":"none","corrected_tl":"E tu, o que fizeste hoje?","changes":[],"main_error":null,"note_eg":"","ar":""}
  Nour:
    [PT] Hoje limpei a casa e fiz umas compras no mercado.
    [PT] Depois almocei com uma amiga perto do rio.
    [PT] Estive a descansar agora há pouco.
  teach: no · explanation: no
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 324
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1712 out=70
  model: Qwen/Qwen3-235B-A22B-Instruct-2507
  turn_usd: $0.00019

T5 learner: Depois do trabalho fui ao supermercado comprar pão.
  correction: no card
  grader_raw: { "has_error": false, "severity": "none", "corrected_tl": "Depois do trabalho fui ao supermercado comprar pão.", "changes": [], "main_error": null, "note_eg": "", "ar": "بعد الشغل رحت للسوبرماركت أشري خبز" }
  Nour:
    [PT] Boa ideia, pão fresco é sempre bom.
    [PT] Eu também passo no supermercado depois do trabalho.
    [PT] Às vezes esqueço e só me lembro à noite.
  teach: no · explanation: no
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 439
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1791 out=57
  model: Qwen/Qwen3-235B-A22B-Instruct-2507
  turn_usd: $0.00019

T6 learner: Ontem eu vai ao ginásio.
  correction [error]: corrected: Ontem eu fui ao ginásio. | ar: أنا رحت على الجيمس يوم امبارح. | note_eg: —
  grader_raw: { "has_error": true, "severity": "error", "corrected_tl": "Ontem eu fui ao ginásio.", "changes": [ { "from": "vai", "to": "fui" } ], "main_error": { "from": "vai", "to": "fui", "type": "grammar/verb_form" }, "note_eg": "قلت 'eu vai' والصواب 'eu fui' لأنك بتتكلم عن الأمس.\nالفعل 'ir' في الماضي يصير 'fui'.", "ar": "أنا رحت على الجيمس يوم امبارح." }
  Nour:
    [PT] Ficaste cansado depois do ginásio?
    [PT] Eu também ia, mas agora prefiro caminhar perto do rio.
    [PT] Andar ajuda a limpar a cabeça.
  teach: no · explanation: no
  task: no
  card: yes
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 518
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1866 out=52
  model: Qwen/Qwen3-235B-A22B-Instruct-2507
  turn_usd: $0.00020

nour_pt_mistakes: 5 (reviewer · claude-sonnet-5-5)
### Reviewer

| Turn | Issue | Quote | Suggested fix |
|---|---|---|---|
| T3 | pt_errors | Isso, trabalhar cansa mesmo. | Pois, trabalhar cansa mesmo. ("Isso," as an opener is unnatural) |
| T3 | pt_errors | amanhã será outro dia | amanhã é outro dia (future "será" sounds stiff here) |
| T4 | pt_errors | Estive a descansar agora há pouco. | Estive a descansar há pouco. ("agora há pouco" is a bit redundant/Brazilian-leaning) |
| T6 | pt_errors | Ficaste cansado depois do ginásio? | Nour ignores the learner's error and does not model the correct form naturally; acceptable, but the reply to "Ontem eu v |
| T6 | pt_errors | Eu também ia, mas agora prefiro caminhar | Eu também ia, mas agora prefiro caminhar... is fine, but "ia" (imperfect of ir) can be confused with the learner's error |
| T6 | egyptian_issues | أنا رحت على الجيمس يوم امبارح. | أنا روحت الچيم إمبارح. (روحت is the natural Egyptian form; ‘ginásio’ = جيم/النادي, ‘على الجيمس’ is wrong, plural/odd) |
| T6 | egyptian_issues | note_eg: "" | note_eg is empty: should explain eu vai → eu fui (pretérito de ir, 1st person) in Egyptian Arabic |
| T6 | card_wrong | note_eg: "" | The card has the right corrected_tl (Ontem eu fui ao ginásio.) but is missing the Egyptian explanation of the error (vai |

reviewer totals: pt_errors=5 · brazilian=0 · wrong_explanation=0 · egyptian_issues=2 · card_wrong=1 · build_gloss_errors=0

dialogue_cost: $0.0011 · avg_first_token_ms: 405 · p50: 324 · p95: 611 · teach_turns: 0/6 · models: Qwen/Qwen3-235B-A22B-Instruct-2507

### F4 PASS/FAIL

| Dialogue | Result |
|---|---|
| F4 | FAIL — F4: reviewer card_wrong ×1 |

explanations to check:
- (none)

translate probe: Ficaste cansado depois do ginásio? Eu também ia,
  ar: تعبت من الجيم؟ أنا كمان كنت اروح،

## F5 · Weather

T1 learner: Hoje está muito calor.
  correction: no card
  grader_raw: {"has_error":true,"severity":"spelling/accent","corrected_tl":"Hoje está muito calor.","changes":[{"from":"calor","to":"calor"}],"main_error":{"from":"calor","to":"calor","type":"spelling/accent"},"note_eg":"انتبه للعلامة: à","ar":""}
  Nour:
    [PT] Faz mesmo calor! O sol está forte.
  teach: no · explanation: no
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 642
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1538 out=27
  model: Qwen/Qwen3-235B-A22B-Instruct-2507
  turn_usd: $0.00015

T2 learner: إزاي أقول الجو حلو النهارده؟
  correction: no card
  grader_raw: (empty)
  Nour:
    [EG] هنبني الجملة كده:
    [MIX] Hoje = النهارده
    [MIX] está = الجو بيبقى
    [MIX] bom tempo = حلو
    [PT] Hoje está bom tempo.
    [MIX] هنا في لشبونة bom tempo معناها دايماً شمس وحرارة حلوة، مش برد.
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1287
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=2074 out=88
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00301
  cached_in: 1024
  uncached_in: 1050

T3 learner: Em Lisboa chove muito no inverno?
  correction: no card
  grader_raw: { "has_error": false, "severity": "none", "corrected_tl": "Em Lisboa chove muito no inverno?", "changes": [], "main_error": null, "note_eg": "", "ar": "في لشبونة تمطر كتير في الشتاء؟" }
  Nour:
    [PT] Chove bastante, sim. Mas nem todo dia.
    [PT] Os invernos são mais húmidos do que no Egito.
    [PT] Depois da chuva, o céu fica super limpo.
  teach: no · explanation: no
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 630
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1690 out=71
  model: Qwen/Qwen3-235B-A22B-Instruct-2507
  turn_usd: $0.00019

T4 learner: No Egito não chove muito.
  correction: no card
  grader_raw: { "has_error": false, "severity": "none", "corrected_tl": "No Egito não chove muito.", "changes": [], "main_error": null, "note_eg": "", "ar": "في مصر ما بتمطرش كتير." }
  Nour:
    [PT] Sim, em Lisboa chove mais do que no Egito.
    [PT] Às vezes o céu fica cinzento uns dias seguidos.
    [PT] Depois, o sol volta e tudo fica brilhante.
  teach: no · explanation: no
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 329
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=1764 out=73
  model: Qwen/Qwen3-235B-A22B-Instruct-2507
  turn_usd: $0.00020

T5 learner: يعني إيه "está a chover"؟
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] Está a chover معناها «بتنزل مطر دلوقتي»، يعني المطر شغال في اللحظة دي.
    [MIX] في البرتغالي بتاع البرتغال، لما عايز تقول حاجة بتحصل دلوقتي، بتستخدم estar a وبعدها الفعل، مش زي البرازيليين.
    [PT] Olha pela janela, está a chover.
    [EG] إنت في إسكندرية كنت بتسمع صوت المطر كتير ولا لأ؟
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1726
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=2330 out=112
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00355
  cached_in: 1024
  uncached_in: 1306

nour_pt_mistakes: 2 (reviewer · claude-sonnet-5-5)
### Reviewer

| Turn | Issue | Quote | Suggested fix |
|---|---|---|---|
| T2 | pt_errors | Hoje está bom tempo. | Hoje está bom tempo / Está bom tempo hoje is acceptable; more natural: Hoje está um dia bonito / Hoje está bom tempo (fi |
| T2 | wrong_explanation | bom tempo معناها دايماً شمس وحرارة حلوة، مش برد | bom tempo معناها طقس حلو بشكل عام (مش مطر ولا عواصف)، مش بالضرورة شمس وحرارة |
| T2 | egyptian_issues | مش برد | الشرح غلط في المعنى؛ والصياغة المصرية OK لكن المحتوى مضلل |
| T2 | build_gloss_errors | <pt>está</pt> = الجو بيبقى | <pt>está</pt> = بـ/ـيبقى (فعل estar لوحده)، مش «الجو بيبقى» ولا «الجو» |
| T3 | pt_errors | super limpo | muito limpo (super é informal/estrangeirismo, pouco natural) |
| T4 | card_wrong | No Egito não chove muito. | Em pt-PT: «No Egito não chove muito» está correto; mas a correção «Egito» ok — sem erro. (nenhum card necessário) |
| T5 | brazilian | مش زي البرازيليين | الشرح مقبول؛ لكن البرازيليين بيستخدموا estar + gerúndio (está chovendo) وده صح — مفيش مشكلة في الشرح نفسه |
| T5 | egyptian_issues | إنت في إسكندرية كنت بتسمع صوت المطر كتير ولا لأ؟ | سؤال المتابعة بيفترض إن المتعلم من إسكندرية؛ لو مش متأكد: «في مصر كنت بتسمع...» |

reviewer totals: pt_errors=2 · brazilian=1 · wrong_explanation=1 · egyptian_issues=2 · card_wrong=1 · build_gloss_errors=1

dialogue_cost: $0.0071 · avg_first_token_ms: 923 · p50: 642 · p95: 1726 · teach_turns: 2/5 · models: Qwen/Qwen3-235B-A22B-Instruct-2507, Qwen/Qwen3.8-Max

### F5 PASS/FAIL

| Dialogue | Result |
|---|---|
| F5 | FAIL — F5: reviewer wrong_explanation ×1; F5: reviewer card_wrong ×1; F5: reviewer build_gloss_errors ×1 |

explanations to check:
- F5 T2: إزاي أقول الجو حلو النهارده؟ → هنبني الجملة كده: / <pt>Hoje</pt> = النهارده / <pt>está</pt> = الجو بيبقى / <pt>bom tempo</pt> = حلو / <pt>Hoje está bom tempo.</pt> / هنا في لشبونة <pt>bom tempo</pt> مع
- F5 T5: يعني إيه "está a chover"؟ → <pt>Está a chover</pt> معناها «بتنزل مطر دلوقتي»، يعني المطر شغال في اللحظة دي. /  / في البرتغالي بتاع البرتغال، لما عايز تقول حاجة بتحصل دلوقتي، بتستخدم <pt>estar 

translate probe: Está a chover estar a Olha pela janela,
  ar: لو لسه بتعدّ الشِباب نازِل من الجيران، اتصحّ لبَسِّك.

## F6 · Meaning of a word

T1 learner: يعني إيه "fixe"؟
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] Fixe دي كلمة بنستعملها كتير هنا في البرتغال، معناها حاجة حلوة أو جامدة.
    [MIX] البرازيليين بيقولوا حاجة تانية خالص، بس إنت هنا قول fixe وارتاح.
    [PT] Este café é muito fixe.
    [EG] إنت لسه في أول يوم، إيه أكتر كلمة عجبتك لحد دلوقتي؟
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1750
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=2100 out=97
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00526
  cached_in: 2048
  uncached_in: 52

T2 learner: يعني إيه "apanhar"؟
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] Apanhar معناها تمسك حاجة أو تاخد مواصلات، ودي كلمة بتسمعها كل يوم هنا في لشبونة.
    [MIX] مثلاً: Vou apanhar o elétrico.
    [EG] إنت بتاخد الترام كتير ولا بتفضل تمشي؟
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1261
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=2158 out=69
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00306
  cached_in: 1024
  uncached_in: 1134

T3 learner: يعني إيه "obrigado" و"obrigada"؟
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] Obrigado و obrigada معناهم شكرًا.
    [MIX] إنت راجل، فبتقول obrigado، ولو كنتِ بنت بتقول obrigada، يعني الكلمة بتتغير حسب اللي بيتكلم مش حسب اللي بتكلمه.
    [PT] Muito obrigado pela ajuda.
    [EG] بتنسى تقولها كتير ولا لسه بتتعود؟
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1481
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=2257 out=103
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00339
  cached_in: 1024
  uncached_in: 1233

T4 learner: الفرق بين "ser" و"estar" إيه؟
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] Ser للحاجات الثابتة اللي بتوصفك، و estar للحاجات اللي بتتغير زي حالتك أو مكانك.
    [EG] يعني إنت دايماً مصري، بس ممكن تكون تعبان النهارده.
    [PT] Eu sou egípcio.
    [PT] Hoje estou cansado.
    [EG] لسه بتلف في لشبونة ولا قاعد في البيت النهارده؟
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1485
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=2388 out=100
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00359
  cached_in: 1024
  uncached_in: 1364

nour_pt_mistakes: 0 (reviewer · claude-sonnet-5-5)
### Reviewer

| Turn | Issue | Quote | Suggested fix |
|---|---|---|---|
| T1 | wrong_explanation | معناها حاجة حلوة أو جامدة | fixe = 'fixe' يعني 'كويس/حلو/رائع' بالعامية (cool/great). مقبول، لكن 'جامدة' ممكن توحي بالصلابة؛ الأدق 'حلوة/كويسة/تحفة' |
| T1 | wrong_explanation | البرازيليين بيقولوا حاجة تانية خالص | الصياغة مبهمة؛ الأوضح: البرازيليون بيقولوا 'legal' أو 'massa' بدل fixe. |
| T1 | egyptian_issues | البرازيليين بيقولوا | البرازيليين = جمع غير صحيح نحويًا؛ الأدق 'البرازيليين' مقبول عاميًا، لكن الأفضل 'أهل البرازيل بيقولوا'. |
| T1 | egyptian_issues | قول fixe وارتاح | عامية مصرية سليمة؛ مفيش مشكلة. |
| T2 | wrong_explanation | معناها تمسك حاجة أو تاخد مواصلات | apanhar = يمسك/يلقط/يلحق (مواصلات)/ياخد (مرض). 'تمسك' كويس، لكن في المواصلات الأدق 'تلحق/تركب'. الأمر مقبول بشكل عام. |
| T3 | wrong_explanation | الكلمة بتتغير حسب اللي بيتكلم مش حسب اللي بتكلمه | الشرح صحيح (الجنس حسب المتكلم)، لكن التراكيب الأوضح: 'بتتغير حسب جنس المتكلم'. |
| T3 | egyptian_issues | ولو كنتِ بنت بتقول obrigada | الخطاب مختلط: بتخاطب المتعلم كراجل ثم 'كنتِ' مؤنث؛ الأفضل 'ولو بنت كانت بتقول' أو 'لو كانت بنت'. |
| T4 | wrong_explanation | Ser للحاجات الثابتة اللي بتوصفك | ser للهوية والصفات الدائمة والأصل والمهنة؛ estar للحالة المؤقتة والمكان. الشرح مبسط لكن مقبول. |
| T4 | egyptian_issues | قاعد في البيت النهارده | عامية سليمة؛ مفيش مشكلة. |

reviewer totals: pt_errors=0 · brazilian=0 · wrong_explanation=5 · egyptian_issues=4 · card_wrong=0 · build_gloss_errors=0

dialogue_cost: $0.0153 · avg_first_token_ms: 1494 · p50: 1481 · p95: 1750 · teach_turns: 4/4 · models: Qwen/Qwen3.8-Max

### F6 PASS/FAIL

| Dialogue | Result |
|---|---|
| F6 | FAIL — F6: reviewer wrong_explanation ×5 |

explanations to check:
- F6 T1: يعني إيه "fixe"؟ → <pt>Fixe</pt> دي كلمة بنستعملها كتير هنا في البرتغال، معناها حاجة حلوة أو جامدة. / البرازيليين بيقولوا حاجة تانية خالص، بس إنت هنا قول <pt>fixe</pt> وارتاح. /  / <pt>
- F6 T2: يعني إيه "apanhar"؟ → <pt>Apanhar</pt> معناها تمسك حاجة أو تاخد مواصلات، ودي كلمة بتسمعها كل يوم هنا في لشبونة. / مثلاً: <pt>Vou apanhar o elétrico.</pt> / إنت بتاخد الترام كتير ولا بتفض
- F6 T3: يعني إيه "obrigado" و"obrigada"؟ → <pt>Obrigado</pt> و <pt>obrigada</pt> معناهم شكرًا. / إنت راجل، فبتقول <pt>obrigado</pt>، ولو كنتِ بنت بتقول <pt>obrigada</pt>، يعني الكلمة بتتغير حسب اللي بيتكلم
- F6 T4: الفرق بين "ser" و"estar" إيه؟ → <pt>Ser</pt> للحاجات الثابتة اللي بتوصفك، و <pt>estar</pt> للحاجات اللي بتتغير زي حالتك أو مكانك. / يعني إنت دايماً مصري، بس ممكن تكون تعبان النهارده. /  / <pt>Eu sou

translate probe: Ser estar Eu sou egípcio. Hoje estou cansado.
  ar: انا مصري. النهاردة انا تعبان.

## F7 · A sentence I don't understand

T1 learner: "Tenho de ir embora." مش فاهمها
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] Tenho de ir embora يعني إنك لازم تمشي أو تسيب المكان اللي إنت فيه.
    [MIX] de ir embora دي بنقولها دايماً لما نكون عايزين نمشي من أي مكان.
    [EG] إنت فين دلوقتي، لسه في البيت ولا نزلت؟
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1614
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=2041 out=73
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00288
  cached_in: 1024
  uncached_in: 1017

T2 learner: "Está-se bem aqui." يعني إيه؟
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] Está-se bem aqui معناها إن المكان اللي إنت فيه مريح ومظبوط، يعني «هنا تمام» أو «هنا كويس».
    [EG] بنقولها لما نكون قاعدين في مكان ونسنا وعايزين نفضل، زي ما إنت قاعد في كافيه مثلاً وعايز تقول إنك مرتاح.
    [PT] Hoje está-se bem na esplanada.
    [EG] إنت قاعد في مكان حلو النهارده؟
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1532
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=2139 out=105
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00320
  cached_in: 1024
  uncached_in: 1115

T3 learner: "Já almoçaste?" ليه آخرها ste؟
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] almoçaste دي صيغة الماضي لما نتكلم مع إنت، يعني tu.
    [MIX] في البرتغالي، كل ضمير ليه نهاية فعل مختلفة، و -ste دي بتيجي في آخر الفعل لما نقول «إنت عملت».
    [PT] Ontem jantaste em casa?
    [MIX] إنت فاهم الفرق بين tu و você ولا لسه؟
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1559
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=2334 out=109
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00709
  cached_in: 1024
  uncached_in: 1310

T4 learner: "Vou ter com a minha amiga." ليه "ter com"؟
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] ter com في البرتغالي معناها إنك رايح تقابل حد أو تروح له، مش معناها «عندك» زي ما إنت متعود.
    [MIX] إحنا في مصر بنقول «هاروح لفلان» أو «هقابل فلان»، بس هنا دايماً بيستخدموا ter com عشان يقولوا إنهم رايحين لحد.
    [PT] Vou ter contigo mais tarde.
    [EG] صاحبتك دي برتغالية ولا مصرية؟
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1791
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=2410 out=117
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00371
  cached_in: 1024
  uncached_in: 1386

nour_pt_mistakes: 1 (reviewer · claude-sonnet-5-5)
### Reviewer

| Turn | Issue | Quote | Suggested fix |
|---|---|---|---|
| T1 | wrong_explanation | <pt>de ir embora</pt> دي بنقولها دايماً لما نكون عايزين نمشي من أي مكان | ir embora = يمشي/يمشي خلاص؛ «de» جاية من «ter de» (لازم)، مش من ir embora. التفسير مضلل |
| T1 | egyptian_issues | إنت فين دلوقتي، لسه في البيت ولا نزلت؟ | سؤال المتابعة مش مربوط بالجملة ومعناه مش منطقي؛ الأفضل سؤال PT بسيط زي «Para onde vais?» |
| T2 | wrong_explanation | المكان اللي إنت فيه مريح ومظبوط | «está-se bem» = الواحد بيبقى مرتاح هنا (impessoal/se)، مش «المكان مظبوط». الشرح لازم يوضح إنها مبنية للعام |
| T2 | wrong_explanation | لما نكون قاعدين في مكان ونسنا | «ونسنا» غلط/مش مفهومة؛ المقصود «ونسنا» = بنستأنس أو نكون مبسوطين |
| T2 | egyptian_issues | ونسنا | مش صياغة مصرية طبيعية؛ الأصح «ومرتاحين» |
| T2 | egyptian_issues | إنت قاعد في مكان حلو النهارده؟ | الصياغة مقبولة لكن بتخلط معنى الجملة؛ مفيش مشكلة جنس، بس أفضل «إنت مرتاح هناك دلوقتي؟» |
| T3 | wrong_explanation | -ste دي بتيجي في آخر الفعل لما نقول «إنت عملت» | -ste هي نهاية الـ pretérito perfeito لضمير tu فقط (-aste للأفعال -ar)، وليست لكل الأفعال؛ الشرح عام زيادة |
| T3 | egyptian_issues | كل ضمير ليه نهاية فعل مختلفة | صحيحة، لكن مفيش سؤال متابعة بيستخدم الجملة اللي الطالب سأل عنها؛ ومفيش ترجمة عربي تحت سطر PT الأخير غير مشكلة هنا |
| T4 | pt_errors | Vou ter contigo mais tarde. | الجملة صحيحة، لكن «ter com» دي عامية أو شبه قديمة؛ الأطبع «Vou ter com ela»/«Vou encontrar-me com ela». المثال بيستخدم c |
| T4 | wrong_explanation | مش معناها «عندك» زي ما إنت متعود | «ter com» = يروح يقابل/يلتقي بـ، مش «عندك»؛ والجملة بتفترض إن الطالب فاهم ter = يملك. التفسير مبسط ومضلل |
| T4 | wrong_explanation | هنا دايماً بيستخدموا <pt>ter com</pt> | غلط: مش «دايماً»؛ دي تعبير بعينه وليس القاعدة الوحيدة (ممكن encontrar-se com, ir ter com) |
| T4 | egyptian_issues | إحنا في مصر بنقول «هاروح لفلان» أو «هقابل فلان» | كويسة مصرياً؛ المشكلة إن المقارنة بتقول إن ter com = هقابل، وده تقريبي بس مقبول |
| T4 | egyptian_issues | صاحبتك دي برتغالية ولا مصرية؟ | سؤال متابعة بالعربي مش مرتبط بالدرس؛ الأفضل سؤال PT |

reviewer totals: pt_errors=1 · brazilian=0 · wrong_explanation=6 · egyptian_issues=6 · card_wrong=0 · build_gloss_errors=0

dialogue_cost: $0.0169 · avg_first_token_ms: 1624 · p50: 1559 · p95: 1791 · teach_turns: 4/4 · models: Qwen/Qwen3.8-Max

### F7 PASS/FAIL

| Dialogue | Result |
|---|---|
| F7 | FAIL — F7 T3: Brazilian form «você» in reply; F7: reviewer wrong_explanation ×6 |

explanations to check:
- F7 T1: "Tenho de ir embora." مش فاهمها → <pt>Tenho de ir embora</pt> يعني إنك لازم تمشي أو تسيب المكان اللي إنت فيه. /  / <pt>de ir embora</pt> دي بنقولها دايماً لما نكون عايزين نمشي من أي مكان. /  / إنت فين د
- F7 T2: "Está-se bem aqui." يعني إيه؟ → <pt>Está-se bem aqui</pt> معناها إن المكان اللي إنت فيه مريح ومظبوط، يعني «هنا تمام» أو «هنا كويس». /  / بنقولها لما نكون قاعدين في مكان ونسنا وعايزين نفضل، زي ما إ
- F7 T3: "Já almoçaste?" ليه آخرها ste؟ → <pt>almoçaste</pt> دي صيغة الماضي لما نتكلم مع إنت، يعني <pt>tu</pt>. /  / في البرتغالي، كل ضمير ليه نهاية فعل مختلفة، و <pt>-ste</pt> دي بتيجي في آخر الفعل لما نقو
- F7 T4: "Vou ter com a minha amiga." ليه "ter com"؟ → <pt>ter com</pt> في البرتغالي معناها إنك رايح تقابل حد أو تروح له، مش معناها «عندك» زي ما إنت متعود. /  / إحنا في مصر بنقول «هاروح لفلان» أو «هقابل فلان»، بس هنا دا

translate probe: ter com ter com Vou ter contigo mais
  ar: هبقى معاك بقى

## F8 · How do I say (build format)

T1 learner: انا قدام موظف محتاج اطلب اجازة
  correction: no card
  grader_raw: (empty)
  Nour:
    [EG] هنبني الجملة كده:
    [MIX] Queria = عايز (ألطف من quero)
    [MIX] pedir = أطلب
    [MIX] férias = إجازة
    [PT] Queria pedir férias.
    [MIX] هنا في الشغل دايماً بنبدأ بـ queria عشان نبقى مهذبين مع المدير أو الموظف.
    [EG] إنت عايز تطلب إجازة طويلة ولا أيام بس؟
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1266
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=2041 out=118
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00311
  cached_in: 1024
  uncached_in: 1017

T2 learner: إزاي أقول ممكن أدفع بالكارت؟
  correction: no card
  grader_raw: (empty)
  Nour:
    [EG] هنبني الجملة كده:
    [MIX] Posso = ممكن
    [MIX] pagar = أدفع
    [MIX] com cartão = بالكارت
    [PT] Posso pagar com cartão?
    [EG] هنا في البرتغال الناس بتدفع بالكارت في كل حتة، حتى لو المبلغ صغير.
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1397
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=2184 out=78
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00314
  cached_in: 1024
  uncached_in: 1160

T3 learner: إزاي أقول أنا مش فاهم، ممكن تعيد؟
  correction: no card
  grader_raw: (empty)
  Nour:
    [EG] هنبني الجملة كده:
    [MIX] Não percebo = مش فاهم
    [MIX] Podes = ممكن إنت
    [MIX] repetir = تعيد
    [PT] Não percebo, podes repetir?
    [MIX] احنا في البرتغال بنستخدم perceber عشان الفهم أكتر من entender، فـ دايماً قول não percebo بدل ما تقول não entendo زي البرازيليين.
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1643
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=2291 out=127
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00356
  cached_in: 1024
  uncached_in: 1267

T4 learner: إزاي أقول أنا ساكن في لشبونة من سنتين؟
  correction: no card
  grader_raw: (empty)
  Nour:
    [EG] هنبني الجملة كده:
    [MIX] Moro = ساكن
    [MIX] em Lisboa = في لشبونة
    [MIX] há dois anos = من سنتين
    [PT] Moro em Lisboa há dois anos.
    [MIX] لما بنقول «من» بمعنى مدة زمنية فاتت، بنستخدم há من الفعل haver، مش desde.
  teach: yes · explanation: yes
  task: no
  card: no
  lesson_card: (none)
  verdict: — / —
  attempts: — · repeat_attempts: —
  lesson status: — · topic: — · block: — · step: —
  first_token_ms: 1762
  planner_ms: —
  judge_ms: — (timeout 6000)
  tokens: in=2448 out=103
  model: Qwen/Qwen3.8-Max (teach) (explain)
  turn_usd: $0.00370
  cached_in: 1024
  uncached_in: 1424

nour_pt_mistakes: 0 (reviewer · claude-sonnet-5-5)
### Reviewer

| Turn | Issue | Quote | Suggested fix |
|---|---|---|---|
| T1 | egyptian_issues | هنا في الشغل دايماً بنبدأ بـ queria عشان نبقى مهذبين مع المدير أو الموظف | Reads like a generic claim; fine in Egyptian, but the learner said he is in front of an employee/clerk (not at his own w |
| T1 | build_gloss_errors | Queria = عايز (ألطف من quero) | Queria = كنت عايز / عايز لو سمحت (بصيغة مهذبة) |
| T3 | wrong_explanation | بنستخدم perceber عشان الفهم أكتر من entender | perceber is the everyday pt-PT verb for 'understand' (entender also exists in PT); say perceber is more common in PT |
| T3 | wrong_explanation | دايماً قول não percebo بدل ما تقول não entendo زي البرازيليين | Don't say 'always' or frame entender as wrong: entender is correct in PT too, just perceber is more natural/common |
| T3 | egyptian_issues | احنا في البرتغال بنستخدم | Nour is not Portuguese-resident speaker framing; use الناس في البرتغال بتستخدم |
| T3 | build_gloss_errors | Podes = ممكن إنت | Podes = تقدر / ممكن (مخاطبة) |
| T4 | wrong_explanation | بنستخدم há من الفعل haver، مش desde | há + period of time = for/ago; desde is used with a starting point (desde 2022). Both are valid depending on whether you |
| T4 | egyptian_issues | لما بنقول «من» بمعنى مدة زمنية فاتت | Awkward; better: لما نقول «من سنتين» (مدة)، بنستخدم há |
| T4 | build_gloss_errors | Moro = ساكن | Moro = أسكن / ساكن (أنا) |

reviewer totals: pt_errors=0 · brazilian=0 · wrong_explanation=3 · egyptian_issues=3 · card_wrong=0 · build_gloss_errors=3

dialogue_cost: $0.0135 · avg_first_token_ms: 1517 · p50: 1397 · p95: 1762 · teach_turns: 4/4 · models: Qwen/Qwen3.8-Max

### F8 PASS/FAIL

| Dialogue | Result |
|---|---|
| F8 | FAIL — F8: reviewer wrong_explanation ×3; F8: reviewer build_gloss_errors ×3 |

explanations to check:
- F8 T1: انا قدام موظف محتاج اطلب اجازة → هنبني الجملة كده: / <pt>Queria</pt> = عايز (ألطف من <pt>quero</pt>) / <pt>pedir</pt> = أطلب / <pt>férias</pt> = إجازة / <pt>Queria pedir férias.</pt> /  / هنا في الشغل دايم
- F8 T2: إزاي أقول ممكن أدفع بالكارت؟ → هنبني الجملة كده: / <pt>Posso</pt> = ممكن / <pt>pagar</pt> = أدفع / <pt>com cartão</pt> = بالكارت / <pt>Posso pagar com cartão?</pt> / هنا في البرتغال الناس بتدفع بالكارت
- F8 T3: إزاي أقول أنا مش فاهم، ممكن تعيد؟ → هنبني الجملة كده: / <pt>Não percebo</pt> = مش فاهم / <pt>Podes</pt> = ممكن إنت / <pt>repetir</pt> = تعيد / <pt>Não percebo, podes repetir?</pt> / احنا في البرتغال بنستخدم
- F8 T4: إزاي أقول أنا ساكن في لشبونة من سنتين؟ → هنبني الجملة كده: / <pt>Moro</pt> = ساكن / <pt>em Lisboa</pt> = في لشبونة / <pt>há dois anos</pt> = من سنتين / <pt>Moro em Lisboa há dois anos.</pt> / لما بنقول «من» بمعن

translate probe: Moro em Lisboa há dois anos Moro em
  ar: أسكن في لشبونة من سنتين

## Per-teach-turn cost

- F5 T2: cached_in 1024 · uncached_in 1050 · $0.00301
- F5 T5: cached_in 1024 · uncached_in 1306 · $0.00355
- F6 T1: cached_in 2048 · uncached_in 52 · $0.00526
- F6 T2: cached_in 1024 · uncached_in 1134 · $0.00306
- F6 T3: cached_in 1024 · uncached_in 1233 · $0.00339
- F6 T4: cached_in 1024 · uncached_in 1364 · $0.00359
- F7 T1: cached_in 1024 · uncached_in 1017 · $0.00288
- F7 T2: cached_in 1024 · uncached_in 1115 · $0.00320
- F7 T3: cached_in 1024 · uncached_in 1310 · $0.00709
- F7 T4: cached_in 1024 · uncached_in 1386 · $0.00371
- F8 T1: cached_in 1024 · uncached_in 1017 · $0.00311
- F8 T2: cached_in 1024 · uncached_in 1160 · $0.00314
- F8 T3: cached_in 1024 · uncached_in 1267 · $0.00356
- F8 T4: cached_in 1024 · uncached_in 1424 · $0.00370

## Two-mode PASS/FAIL

| Dialogue | Result |
|---|---|
| F4 | FAIL — F4: reviewer card_wrong ×1 |
| F5 | FAIL — F5: reviewer wrong_explanation ×1; F5: reviewer card_wrong ×1; F5: reviewer build_gloss_errors ×1 |
| F6 | FAIL — F6: reviewer wrong_explanation ×5 |
| F7 | FAIL — F7 T3: Brazilian form «você» in reply; F7: reviewer wrong_explanation ×6 |
| F8 | FAIL — F8: reviewer wrong_explanation ×3; F8: reviewer build_gloss_errors ×3 |

## Explanations to check (F1–F3)

- F5 T2: إزاي أقول الجو حلو النهارده؟ → هنبني الجملة كده: / <pt>Hoje</pt> = النهارده / <pt>está</pt> = الجو بيبقى / <pt>bom tempo</pt> = حلو / <pt>Hoje está bom tempo.</pt> / هنا في لشبونة <pt>bom tempo</pt> مع
- F5 T5: يعني إيه "está a chover"؟ → <pt>Está a chover</pt> معناها «بتنزل مطر دلوقتي»، يعني المطر شغال في اللحظة دي. /  / في البرتغالي بتاع البرتغال، لما عايز تقول حاجة بتحصل دلوقتي، بتستخدم <pt>estar 
- F6 T1: يعني إيه "fixe"؟ → <pt>Fixe</pt> دي كلمة بنستعملها كتير هنا في البرتغال، معناها حاجة حلوة أو جامدة. / البرازيليين بيقولوا حاجة تانية خالص، بس إنت هنا قول <pt>fixe</pt> وارتاح. /  / <pt>
- F6 T2: يعني إيه "apanhar"؟ → <pt>Apanhar</pt> معناها تمسك حاجة أو تاخد مواصلات، ودي كلمة بتسمعها كل يوم هنا في لشبونة. / مثلاً: <pt>Vou apanhar o elétrico.</pt> / إنت بتاخد الترام كتير ولا بتفض
- F6 T3: يعني إيه "obrigado" و"obrigada"؟ → <pt>Obrigado</pt> و <pt>obrigada</pt> معناهم شكرًا. / إنت راجل، فبتقول <pt>obrigado</pt>، ولو كنتِ بنت بتقول <pt>obrigada</pt>، يعني الكلمة بتتغير حسب اللي بيتكلم
- F6 T4: الفرق بين "ser" و"estar" إيه؟ → <pt>Ser</pt> للحاجات الثابتة اللي بتوصفك، و <pt>estar</pt> للحاجات اللي بتتغير زي حالتك أو مكانك. / يعني إنت دايماً مصري، بس ممكن تكون تعبان النهارده. /  / <pt>Eu sou
- F7 T1: "Tenho de ir embora." مش فاهمها → <pt>Tenho de ir embora</pt> يعني إنك لازم تمشي أو تسيب المكان اللي إنت فيه. /  / <pt>de ir embora</pt> دي بنقولها دايماً لما نكون عايزين نمشي من أي مكان. /  / إنت فين د
- F7 T2: "Está-se bem aqui." يعني إيه؟ → <pt>Está-se bem aqui</pt> معناها إن المكان اللي إنت فيه مريح ومظبوط، يعني «هنا تمام» أو «هنا كويس». /  / بنقولها لما نكون قاعدين في مكان ونسنا وعايزين نفضل، زي ما إ
- F7 T3: "Já almoçaste?" ليه آخرها ste؟ → <pt>almoçaste</pt> دي صيغة الماضي لما نتكلم مع إنت، يعني <pt>tu</pt>. /  / في البرتغالي، كل ضمير ليه نهاية فعل مختلفة، و <pt>-ste</pt> دي بتيجي في آخر الفعل لما نقو
- F7 T4: "Vou ter com a minha amiga." ليه "ter com"؟ → <pt>ter com</pt> في البرتغالي معناها إنك رايح تقابل حد أو تروح له، مش معناها «عندك» زي ما إنت متعود. /  / إحنا في مصر بنقول «هاروح لفلان» أو «هقابل فلان»، بس هنا دا
- F8 T1: انا قدام موظف محتاج اطلب اجازة → هنبني الجملة كده: / <pt>Queria</pt> = عايز (ألطف من <pt>quero</pt>) / <pt>pedir</pt> = أطلب / <pt>férias</pt> = إجازة / <pt>Queria pedir férias.</pt> /  / هنا في الشغل دايم
- F8 T2: إزاي أقول ممكن أدفع بالكارت؟ → هنبني الجملة كده: / <pt>Posso</pt> = ممكن / <pt>pagar</pt> = أدفع / <pt>com cartão</pt> = بالكارت / <pt>Posso pagar com cartão?</pt> / هنا في البرتغال الناس بتدفع بالكارت
- F8 T3: إزاي أقول أنا مش فاهم، ممكن تعيد؟ → هنبني الجملة كده: / <pt>Não percebo</pt> = مش فاهم / <pt>Podes</pt> = ممكن إنت / <pt>repetir</pt> = تعيد / <pt>Não percebo, podes repetir?</pt> / احنا في البرتغال بنستخدم
- F8 T4: إزاي أقول أنا ساكن في لشبونة من سنتين؟ → هنبني الجملة كده: / <pt>Moro</pt> = ساكن / <pt>em Lisboa</pt> = في لشبونة / <pt>há dois anos</pt> = من سنتين / <pt>Moro em Lisboa há dois anos.</pt> / لما بنقول «من» بمعن

## Hard checks

- average first token (chat SKU): 397 ms (limit 2000)
- p50 first token (chat SKU): 329 ms
- p95 first token (chat SKU): 630 ms (limit 4000 for §0)
- all-turns TTFT (incl. Max explain): avg 1112 · p50 1287 · p95 1762 ms
- total usd (turns): $0.0539
- teach_turns: 14/23 (61%)
- F4: $0.0011 · avg 405 · p50 324 · p95 611 ms · teach 0/6 · models: Qwen/Qwen3-235B-A22B-Instruct-2507
- F5: $0.0071 · avg 534 · p50 630 · p95 642 ms · teach 2/5 · models: Qwen/Qwen3-235B-A22B-Instruct-2507, Qwen/Qwen3.8-Max
- F6: $0.0153 · avg 1494 · p50 1481 · p95 1750 ms · teach 4/4 · models: Qwen/Qwen3.8-Max
- F7: $0.0169 · avg 1624 · p50 1559 · p95 1791 ms · teach 4/4 · models: Qwen/Qwen3.8-Max
- F8: $0.0135 · avg 1517 · p50 1397 · p95 1762 ms · teach 4/4 · models: Qwen/Qwen3.8-Max
- correction timeouts: 0 / 18 Portuguese messages
- correction parallel: yes (correct fired alongside turn; reply awaited first)
- warnings: none
- failures: F4: reviewer card_wrong ×1; F5: reviewer wrong_explanation ×1; F5: reviewer card_wrong ×1; F5: reviewer build_gloss_errors ×1; F6: reviewer wrong_explanation ×5; F7 T3: Brazilian form «você» in reply; F7: reviewer wrong_explanation ×6; F8: reviewer wrong_explanation ×3; F8: reviewer build_gloss_errors ×3
