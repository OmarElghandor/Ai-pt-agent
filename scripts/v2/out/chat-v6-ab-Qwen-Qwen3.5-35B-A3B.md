# Free chat v6 · Praktika replay (dialogue 6)

Generated: 2026-11-29T23:25:18.935Z
V2_CHAT_MODEL: Qwen/Qwen3.5-35B-A3B
V2_CHAT_CORRECT_MODEL: Qwen/Qwen3.5-35B-A3B
V2_CHAT_HINT_MODEL: Qwen/Qwen3.5-35B-A3B

## 6 · Praktika replay

T1 learner: Olá, eu sou Omar.
  correction: no card
  grader_raw: { "has_error": false, "severity": "none", "corrected_tl": "Olá, eu sou Omar.", "changes": [], "main_error": null, "note_eg": "الجملة صحيحة تماماً", "ar": "مرحباً، أنا عمر." }
  Nour:
    [PT] Olá, Omar! Bem-vindo a Lisboa.
    [PT] Como estás a gostar da cidade?
    [MIX] أهلاً بيك يا عمر، Portugal جميل جداً.
  first_token_ms: 799

T2 learner: Eu estou em Cairo, Egito.
  correction [error]: corrected: Eu estou no Cairo, no Egito. | ar: أنا في القاهرة، في مصر. | note_eg: بنقول no Cairo و no Egito — من preposição com nomes المدن. مش em Cairo.
  grader_raw: { "has_error": true, "severity": "error", "corrected_tl": "Eu estou no Cairo, no Egito.", "changes": [ { "from": "em Cairo", "to": "no Cairo" }, { "from": "Egito", "to": "no Egito" } ], "main_error": { "from": "em Cairo", "to": "no Cairo", "type": "grammar/preposition" }, "note_eg": "بنقول no Cairo و no Egito — من preposição com nomes المدن. مش em Cairo.", "ar": "أنا في القاهرة، في مصر." }
  Nour:
    [PT] No Cairo? Eu sou de Alexandria!
    [MIX] القاهرة بتاخد o زي «الـ» عندنا، فبنقول no Cairo.
    [PT] Moras lá ou estás de visita?
  first_token_ms: 379

T3 learner: مش عارف أقولها إزاي. عايز أقول إني بحب الحياة.
  correction: no card
  grader_raw: (empty)
  Nour:
    [PT] Eu gosto da vida no Cairo.
    [MIX] gosto هي اللي بنقولها عشان «بحب» حاجة، وa vida مؤنث.
    [PT] O que é que mais gostas no Cairo?
  first_token_ms: 404

T4 learner: Eu amo o vida no Cairo.
  correction [error]: corrected: Gosto da vida no Cairo. O que é que mais gostas no Cairo? | ar: أحب الحياة في القاهرة. ما هو الشيء الذي تحبه أكثر في القاهرة؟ | note_eg: بنقول Gosto da مش Gosto a — من الفعل gostar + preposition de
  grader_raw: { "has_error": true, "severity": "error", "corrected_tl": "Gosto da vida no Cairo. O que é que mais gostas no Cairo?", "changes": [ { "from": "gosto a vida", "to": "Gosto da vida" } ], "main_error": { "from": "gosto a vida", "to": "Gosto da vida", "type": "grammar/preposition" }, "note_eg": "بنقول Gosto da مش Gosto a — من الفعل gostar + preposition de", "ar": "أحب الحياة في القاهرة. ما هو الشيء الذي تحبه أكثر في القاهرة؟" }
  Nour:
    [PT] A vida no Cairo tem muita energia, é verdade.
    [MIX] vida مؤنث زي «الحياة» عندنا، عشان كده a vida وgosto مش amo هنا.
    [PT] De que é que gostas mais lá?
  first_token_ms: 323

T5 learner: عايزك تعلميني أقول الاتجاهات.
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] أهم تلات حاجات: à direita ➡️، à esquerda ⬅️، em frente ⬆️.
    [MIX] الـ à هنا زي «على» + «الـ» مع بعض.
    [PT] Imagina: estás na estação e o café é à direita. Onde é o café?
  first_token_ms: 347

T6 learner: Vai em frente, vira esquerda a rua.
  correction [error]: corrected: Vai em frente, vira à esquerda na rua. | ar: امشِ للأمام، ثم انعطف يسارًا في الشارع. | note_eg: بنقول vira à esquerda مش vira esquerda — لازم preposition à و na. من الفعل virar.
  grader_raw: { "has_error": true, "severity": "error", "corrected_tl": "Vai em frente, vira à esquerda na rua.", "changes": [ { "from": "vira esquerda a rua", "to": "vira à esquerda na rua" } ], "main_error": { "from": "vira esquerda a rua", "to": "vira à esquerda na rua", "type": "grammar/preposition" }, "note_eg": "بنقول vira à esquerda مش vira esquerda — لازم preposition à و na. من الفعل virar.", "ar": "امشِ للأمام، ثم انعطف يسارًا في الشارع." }
  Nour:
    [PT] Vai em frente e vira à esquerda na rua.
    [MIX] à esquerda لازم نضيف a أو à قبلها عشان المعنى يكون واضح زي «على اليسار».
    [PT] Tenta agora: o banco é à esquerda. Como chegas lá?
  first_token_ms: 381

hint:
  tl: Chego a pé à esquerda.
  ar: أصل مشياً على اليسار.

T7 learner: Eu vou de casa esquerda depois em frente.
  correction [error]: corrected: Vou da casa, depois em frente e à esquerda. | ar: أذهب من المنزل، ثم أمامًا ثم على اليسار. | note_eg: بنقول da casa (من البيت) و à esquerda (على اليسار) — لازم نستخدم preposition و conjunction.
  grader_raw: { "has_error": true, "severity": "error", "corrected_tl": "Vou da casa, depois em frente e à esquerda.", "changes": [ { "from": "Eu vou de casa esquerda", "to": "Vou da casa, depois em frente e à esquerda" }, { "from": "depois em frente", "to": "depois em frente e" } ], "main_error": { "from": "de casa esquerda", "to": "da casa ... e à esquerda", "type": "grammar/preposition" }, "note_eg": "بنقول da casa (من البيت) و à esquerda (على اليسار) — لازم نستخدم preposition و conjunction.", "ar": "أذهب 
  Nour:
    [PT] Vou da esquerda e depois vou em frente.
    [MIX] da هنا بتجمع de + a زي «من الـ» في العربية.
    [PT] Se o banco é à esquerda, como dizes isto?
  first_token_ms: 760

T8 learner: Sim.
  correction [error]: corrected: Vou da esquerda e depois vou em frente. Se o banco é à esquerda, como dizes isto? | ar: أنا آتي من اليسار ثم أذهب للأمام. إذا كان البنك على اليسار، كيف تقول هذا؟ | note_eg: حذف الكلمات الزائدة: da de a — الجملة تبدأ بـ Se مباشرة
  grader_raw: { "has_error": true, "severity": "error", "corrected_tl": "Vou da esquerda e depois vou em frente. Se o banco é à esquerda, como dizes isto?", "changes": [ { "from": "da de a Se", "to": "Se" } ], "main_error": { "from": "da de a Se", "to": "Se", "type": "grammar/sentence_structure" }, "note_eg": "حذف الكلمات الزائدة: da de a — الجملة تبدأ بـ Se مباشرة", "ar": "أنا آتي من اليسار ثم أذهب للأمام. إذا كان البنك على اليسار، كيف تقول هذا؟" }
  Nour:
    [PT] Ótimo! E se o banco for à direita?
    [MIX] à direita هي نفس الفكرة بس في الجهة التانية.
    [PT] Tenta dizer: "Vou da direita e depois em frente".
  first_token_ms: 389

T9 learner: Eu vou da escola para casa indo em frente, depois viro esquerda.
  correction [error]: corrected: Vou da direita e depois em frente. | ar: أذهب إلى اليمين ثم أواصل للأمام. | note_eg: بنقول para a direita مش da direita — من preposição de اتجاه.
  grader_raw: { "has_error": true, "severity": "error", "corrected_tl": "Vou da direita e depois em frente.", "changes": [ { "from": "Vou da direita", "to": "Vou para a direita" } ], "main_error": { "from": "da direita", "to": "para a direita", "type": "grammar/preposition" }, "note_eg": "بنقول para a direita مش da direita — من preposição de اتجاه.", "ar": "أذهب إلى اليمين ثم أواصل للأمام." }
  Nour:
    [PT] Vou da escola para casa, indo em frente e depois viro à esquerda.
    [MIX] à esquerda لازم نضيف à قبلها عشان نقول «على اليسار» زي ما قلنا.
    [PT] E se a escola fosse à direita? Como dizes?
  first_token_ms: 754

hint:
  tl: Se a escola fosse à direita, dizia «vou virar à direita».
  ar: لو كانت المدرسة على اليمين، أقول «سأتحول يميناً».

T10 learner: Se a escola fosse à direita, dizia «vou virar à direita».
  correction [error]: corrected: Vou da escola para casa, indo em frente e depois viro à esquerda. E se a escola fosse à direita? Como dizes? | ar: أذهب من المدرسة إلى المنزل، أذهب للأمام ثم ألتفت لليسار. وماذا لو كانت المدرسة على اليمين؟ كيف تقول؟ | note_eg: نقصت نقطة وعلامة استفهام: à esquerda. E se
  grader_raw: { "has_error": true, "severity": "error", "corrected_tl": "Vou da escola para casa, indo em frente e depois viro à esquerda. E se a escola fosse à direita? Como dizes?", "changes": [ { "from": "à esquerda à E se", "to": "à esquerda. E se" } ], "main_error": { "from": "à esquerda à E se", "to": "à esquerda. E se", "type": "grammar/sentence_structure" }, "note_eg": "نقصت نقطة وعلامة استفهام: à esquerda. E se", "ar": "أذهب من المدرسة إلى المنزل، أذهب للأمام ثم ألتفت لليسار. وماذا لو كانت المدرسة عل
  Nour:
    [PT] Se a escola fosse à direita, diria «vou virar à direita».
    [MIX] diria هي صيغة الماضي/المستقبل للمخاطبة، وvirar لازم يكون مع à كمان.
    [PT] Imagina: o museu é à direita. O que dizes?
  first_token_ms: 371

## Hard checks

- average first token: 491 ms (limit 2000)
- total usd (turns): $0.0026
- correction parallel: yes (correct fired alongside turn; reply awaited first)
- failures: none
