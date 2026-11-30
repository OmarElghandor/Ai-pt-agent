# Free chat v6 · Praktika replay (dialogue 6)

Generated: 2026-11-29T23:24:34.208Z
V2_CHAT_MODEL: Qwen/Qwen3-235B-A22B-Instruct-2507
V2_CHAT_CORRECT_MODEL: Qwen/Qwen3.5-35B-A3B
V2_CHAT_HINT_MODEL: Qwen/Qwen3.5-35B-A3B

## 6 · Praktika replay

T1 learner: Olá, eu sou Omar.
  correction: no card
  grader_raw: { "has_error": false, "severity": "none", "corrected_tl": "Olá, eu sou Omar.", "changes": [], "main_error": null, "note_eg": "الجملة صحيحة تماماً", "ar": "مرحباً، أنا عمر." }
  Nour:
    [PT] Olá, Omar! Eu sou a Nour.
    [EG] منين انت؟
    [PT] Onde é que tu vens?
  first_token_ms: 795

T2 learner: Eu estou em Cairo, Egito.
  correction [error]: corrected: Olá, Omar! Eu sou a Nour. De onde é que tu vens? Eu estou no Cairo, no Egito. | ar: مرحباً، عمر! أنا نور. من أين جئت؟ أنا في القاهرة، في مصر. | note_eg: بنقول de onde مش onde — من الفعل vir. بنقول no Cairo مش em Cairo — من preposição no.
  grader_raw: { "has_error": true, "severity": "error", "corrected_tl": "Olá, Omar! Eu sou a Nour. De onde é que tu vens? Eu estou no Cairo, no Egito.", "changes": [ { "from": "Onde é que tu vens?", "to": "De onde é que tu vens?" }, { "from": "em Cairo, Egito", "to": "no Cairo, no Egito" } ], "main_error": { "from": "Onde é que tu vens?", "to": "De onde é que tu vens?", "type": "grammar/preposition" }, "note_eg": "بنقول de onde مش onde — من الفعل vir. بنقول no Cairo مش em Cairo — من preposição no.", "ar": "مر
  Nour:
    [PT] No Cairo? Eu sou de Alexandria!
    [MIX] القاهرة بتاخد o زي «الـ» عندنا، فبنقول no Cairo.
    [PT] Moras lá ou estás de visita?
  first_token_ms: 363

T3 learner: مش عارف أقولها إزاي. عايز أقول إني بحب الحياة.
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] قول بس: Eu adoro a vida.
    [MIX] الـ adoro ده معناه بحب برضو، بس أقوى شوية.
    [PT] Tu gostas da vida no Cairo?
  first_token_ms: 724

T4 learner: Eu amo o vida no Cairo.
  correction [error]: corrected: Eu adoro a vida. Adoro. Tu gostas da vida no Cairo? | ar: أنا أحب الحياة. أحب. هل تحب الحياة في القاهرة؟ | note_eg: الخطأ في جنس الكلمة: a vida مش o vida — من الفعل amar. Also fix capitalization: Adoro.
  grader_raw: { "has_error": true, "severity": "error", "corrected_tl": "Eu adoro a vida. Adoro. Tu gostas da vida no Cairo?", "changes": [ { "from": "adoro Tu", "to": "Adoro. Tu" }, { "from": "Eu amo o vida", "to": "Eu amo a vida" } ], "main_error": { "from": "o vida", "to": "a vida", "type": "grammar/agreement" }, "note_eg": "الخطأ في جنس الكلمة: a vida مش o vida — من الفعل amar. Also fix capitalization: Adoro.", "ar": "أنا أحب الحياة. أحب. هل تحب الحياة في القاهرة؟" }
  Nour:
    [PT] A vida no Cairo tem muita energia, é verdade.
    [MIX] vida مؤنث زي «الحياة» عندنا، عشان كده a vida.
    [PT] Gostas de que partes da cidade?
  first_token_ms: 398

T5 learner: عايزك تعلميني أقول الاتجاهات.
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] أهم تلات حاجات: à direita ➡️، à esquerda ⬅️، em frente ⬆️.
    [MIX] الـ à هنا زي «على» + «الـ» مع بعض.
    [PT] Imagina: estás na estação e o café é à direita. Onde é o café?
  first_token_ms: 277

T6 learner: Vai em frente, vira esquerda a rua.
  correction [error]: corrected: Vai em frente, vira à esquerda na rua. | ar: امش قدماً، ثم انعطف يساراً في الشارع. | note_eg: بنقول vira à esquerda مش vira esquerda — لازم preposition à و na. من الفعل virar.
  grader_raw: { "has_error": true, "severity": "error", "corrected_tl": "Vai em frente, vira à esquerda na rua.", "changes": [ { "from": "vira esquerda a rua", "to": "vira à esquerda na rua" } ], "main_error": { "from": "vira esquerda a rua", "to": "vira à esquerda na rua", "type": "grammar/preposition" }, "note_eg": "بنقول vira à esquerda مش vira esquerda — لازم preposition à و na. من الفعل virar.", "ar": "امش قدماً، ثم انعطف يساراً في الشارع." }
  Nour:
    [PT] Vai em frente e vira à esquerda na rua.
    [MIX] الجملة مفهومة، بس نقول e بدل ما تكرر vai، ونستخدم na (em + a) عشان نوصل الجملة.
    [PT] Depois da esquerda, o que é que tu vês?
  first_token_ms: 603

hint:
  tl: Vejo um café e um parque.
  ar: أرى مقهى وحديقة.

T7 learner: Eu vou de casa esquerda depois em frente.
  correction [error]: corrected: Eu vou da casa, depois em frente e à esquerda. | ar: أنا أذهب من المنزل، ثم في الأمام ثم على اليسار. | note_eg: بنقول da casa مش de casa — من preposição + artigo. وبنقول à esquerda مش na esquerda — من preposição + artigo.
  grader_raw: { "has_error": true, "severity": "error", "corrected_tl": "Eu vou da casa, depois em frente e à esquerda.", "changes": [ { "from": "de casa esquerda depois em frente", "to": "da casa, depois em frente e à esquerda" }, { "from": "na em a", "to": "à" } ], "main_error": { "from": "de casa esquerda depois em frente", "to": "da casa, depois em frente e à esquerda", "type": "grammar/sentence_structure" }, "note_eg": "بنقول da casa مش de casa — من preposição + artigo. وبنقول à esquerda مش na esquerda —
  Nour:
    [PT] De casa, vais à esquerda e depois em frente.
    [MIX] نقول de casa بدون vou هنا، ونستخدم vais علشان نكمل الجملة بسلاسة.
    [PT] Para onde é que tu vais assim?
  first_token_ms: 419

T8 learner: Sim.
  correction: no card
  grader_raw: { "has_error": false, "severity": "none", "corrected_tl": "Sim.", "changes": [], "main_error": null, "note_eg": "الجملة صحيحة تماماً", "ar": "نعم." }
  Nour:
    [PT] Boa! Então: vais à esquerda e em frente para onde?
    [EG] ممكن تقولي الوجهة؟ زي المترو، المقهى، الشغل...
    [PT] Precisas de ajuda com as palavras?
  first_token_ms: 396

T9 learner: Eu vou da escola para casa indo em frente, depois viro esquerda.
  correction [error]: corrected: Vou da escola para casa, indo em frente, depois viro à esquerda. | ar: أذهب من المدرسة إلى المنزل، سائراً في الأمام، ثم ألتفت إلى اليسار. | note_eg: بنقول viro à esquerda مش viro esquerda — لازم preposition à مع direction.
  grader_raw: { "has_error": true, "severity": "error", "corrected_tl": "Vou da escola para casa, indo em frente, depois viro à esquerda.", "changes": [ { "from": "Eu vou", "to": "Vou" }, { "from": "viro esquerda", "to": "viro à esquerda" } ], "main_error": { "from": "viro esquerda", "to": "viro à esquerda", "type": "grammar/preposition" }, "note_eg": "بنقول viro à esquerda مش viro esquerda — لازم preposition à مع direction.", "ar": "أذهب من المدرسة إلى المنزل، سائراً في الأمام، ثم ألتفت إلى اليسار." }
  Nour:
    [PT] Da escola para casa: vais em frente e depois viras à esquerda.
    [MIX] ممتاز، بس نقول viras بدل viro عشان انت اللي بيتكلم، مش أنا.
    [PT] É perto da escola?
  first_token_ms: 567

hint:
  tl: Sim, é muito perto!
  ar: نعم، هو قريب جداً!

T10 learner: Sim, é muito perto!
  correction [error]: corrected: Da escola para casa: vais em frente e depois viras à esquerda. É perto da escola? | ar: من المدرسة إلى المنزل: امشِ للأمام ثم انعطف يسارًا. هل هو قريب من المدرسة؟ | note_eg: حذفنا كلمة viro لأنها خطأ — الفعل الصحيح هو viras. انتبه للترتيب: viras à esquerda.
  grader_raw: { "has_error": true, "severity": "error", "corrected_tl": "Da escola para casa: vais em frente e depois viras à esquerda. É perto da escola?", "changes": [ { "from": "viras viro", "to": "" }, { "from": "viras à esquerda. viras viro É perto", "to": "viras à esquerda. É perto" } ], "main_error": { "from": "viras viro", "to": "", "type": "vocabulary/wrong_word" }, "note_eg": "حذفنا كلمة viro لأنها خطأ — الفعل الصحيح هو viras. انتبه للترتيب: viras à esquerda.", "ar": "من المدرسة إلى المنزل: امشِ للأ
  Nour:
    [PT] Boa! Então é fácil, não precisas de autocarro.
    [MIX] كده يبقى قريب برضو من casa؟
    [PT] Vais a pé todos os dias?
  first_token_ms: 859

## Hard checks

- average first token: 540 ms (limit 2000)
- total usd (turns): $0.0016
- correction parallel: yes (correct fired alongside turn; reply awaited first)
- failures: 6-praktika T6: Latin outside <pt> (em, a)
