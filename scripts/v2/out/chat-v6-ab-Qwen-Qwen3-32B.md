# Free chat v6 · Praktika replay (dialogue 6)

Generated: 2026-11-29T23:29:09.037Z
V2_CHAT_MODEL: Qwen/Qwen3-32B
V2_CHAT_CORRECT_MODEL: Qwen/Qwen3.5-35B-A3B
V2_CHAT_HINT_MODEL: Qwen/Qwen3.5-35B-A3B

## 6 · Praktika replay

T1 learner: Olá, eu sou Omar.
  correction: no card
  grader_raw: { "has_error": false, "severity": "none", "corrected_tl": "Olá, eu sou Omar.", "changes": [], "main_error": null, "note_eg": "الجملة صحيحة تماماً", "ar": "مرحباً، أنا عمر." }
  Nour:
    [PT] Olá Omar! Bem-vindo!
    [EG] من نتاعك؟ منين أنت؟
  first_token_ms: 8690

T2 learner: Eu estou em Cairo, Egito.
  correction: no card
  grader_raw: (empty)
  Nour:
    [PT] No Cairo? Eu sou de Alexandria!
    [MIX] القاهرة بتاخد o زي "الـ" عندنا، فبنقول no Cairo.
    [PT] Moras lá ou estás de visita?
  first_token_ms: 571

T3 learner: مش عارف أقولها إزاي. عايز أقول إني بحب الحياة.
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] Gosto da vida أو Adoro a vida إذا كنت تحبها بقوة.
    [MIX] Gosto = أحب (بشكل عام)، وadoro = أحب بجنون 😊.
    [MIX] جرب تقول: Gosto da vida em Alexandria! لو تحب الحياة في الإسكندرية.
  first_token_ms: 1066

T4 learner: Eu amo o vida no Cairo.
  correction: no card
  grader_raw: (empty)
  Nour:
    [PT] A vida no Cairo tem muita energia, é verdade.
    [MIX] vida مؤنث زي «الحياة» عندنا، عشان كده a vida.
    [PT] De que é que gostas mais lá?
  first_token_ms: 428

T5 learner: عايزك تعلميني أقول الاتجاهات.
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] أهم تلات حاجات: à direita ➡️، à esquerda ⬅️، em frente ⬆️.
    [MIX] الـ à هنا زي «على» + «الـ» مع بعض.
    [MIX] جرب تقول: O banco é à esquerda! لو البنك على يمينك.
  first_token_ms: 981

T6 learner: Vai em frente, vira esquerda a rua.
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] Vai em frente e vira à esquerda na rua 😊.
    [MIX] الـ à محتاجة تبقا بعدين، فجرب تقولها: Vira à direita no semáforo لو تحب تدلل على الضوء.
    [EG] أينك تروح؟ 😄
  first_token_ms: 889

hint:
  tl: Vou para a direita no semáforo, obrigada.
  ar: أنا سأذهب يمينًا في الإشارة الضوئية، شكرًا.

T7 learner: Eu vou de casa esquerda depois em frente.
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] Vai para a esquerda e depois segue em frente 😊.
    [MIX] كلمة de هنا خطا، أنت عايز تقول "من" أو "إلى"، فنستعمل para.
    [MIX] جرب تقول: Vou para a esquerda, depois para a frente. منين أنت؟
  first_token_ms: 783

T8 learner: Sim.
  correction: no card
  grader_raw: { "has_error": false, "severity": "none", "corrected_tl": "Sim.", "changes": [], "main_error": null, "note_eg": "لا يوجد خطأ — الجملة صحيحة.", "ar": "نعم." }
  Nour:
    [PT] Então, depois de virar à esquerda, vais em frente?
    [EG] كده نفهم إنك عايز تمشي في خط مستقيم بعد التحول 😊.
    [EG] منين تحب تروح؟
  first_token_ms: 821

T9 learner: Eu vou da escola para casa indo em frente, depois viro esquerda.
  correction: no card
  grader_raw: (empty)
  Nour:
    [MIX] Vais da escola para casa em frente e depois viras à esquerda ✅.
    [EG] جميل! جرب تقولها بسرعة زي واحد متنقل 😊.
    [EG] منين تروح من بعد؟
  first_token_ms: 536

hint:
  tl: Após a escola, vou ao supermercado.
  ar: بعد المدرسة، ذاهب إلى السوبرماركت.

T10 learner: Após a escola, vou ao supermercado.
  correction: no card
  grader_raw: (empty)
  Nour:
    [PT] Após a escola, vais ao supermercado? É bom!
    [MIX] الكلمة ao = a + o، زي «إلى» + «الـ» عندنا.
    [EG] أيش تشتري هناك؟ 😊
  first_token_ms: 12656

## Hard checks

- average first token: 2742 ms (limit 2000)
- total usd (turns): $0.0013
- correction parallel: yes (correct fired alongside turn; reply awaited first)
- failures: 6-praktika T3: >2 Egyptian lines (3); 6-praktika T5: >2 Egyptian lines (3); 6-praktika T6: >2 Egyptian lines (3); 6-praktika T7: >2 Egyptian lines (3); 6-praktika T9: >2 Egyptian lines (3); avg first token 2742ms >= 2000
