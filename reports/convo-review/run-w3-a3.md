# W3 A3 leave and resume

Window: `3-2-1` · 2732 ms

## Turns

| scene | beat | kind | speaker | Omar | verdict | score | errors | shown | next | model | ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.s1.b1 | act | — | Bom dia! | correct | 100 | — | ack:تمام ✓ · hint:حلوة a todos دي، كده الكل هيرد عليك 😄 | w3.s1.b2 | none | 2 |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.s1.b2 | reply | Bom dia! Tudo bem? | Tudo bem, obrigado. | correct | 100 | — | ack:صح ✓ | w3.s1.b3 | none | 0 |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.s1.b3 | follow_up | Tudo bem! | E tu? | correct | 100 | — | ack:كده ✓ | w3.s1.b4 | none | 0 |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.s1.b4 | act_open | Um café. | Queria um café, por favor. | correct | 100 | — | ack:تمام ✓ | w3.s1.b5 | none | 1 |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.s1.b5 | reply | Com leite? | Com leite, por favor. | correct | 100 | — | ack:صح ✓ | w3.s1.b6 | none | 1 |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.s1.b6 | reply | Mais alguma coisa? | Queria um pastel de nata, por favor. | correct | 100 | — | ack:كده ✓ | w3.s1.b7 | none | 1 |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.s1.b7 | reply | Um pastel de nata. Mais alguma coisa? | Só isto, obrigado. | correct | 100 | — | ack:تمام ✓ | w3.s2.b8 | none | 0 |
| 👋 تياجو داخل الكافيه | w3.s2.b8 | reply | Olá! Bom dia! Como se chama? | امبارح اتفرجت على ماتش | chat | n/a | — | hint:ههه طيب 🙂 · chips:continue/done | w3.s2.b8 | live | 1 |
| 👋 تياجو داخل الكافيه | w3.s2.b8 | reply | Olá! Bom dia! Como se chama? | (empty) | correct | n/a | — | — | w3.s2.b8 | none | 0 |
| 👋 تياجو داخل الكافيه | w3.s2.b8 | reply | Olá! Bom dia! Como se chama? | Sim. | wrong_meaning | 60 | missing_target | hint:بيسألك عن حاجة تخصك إنت | w3.s2.b8 | scorer | 1617 |
|  | w3.s2.b8 | act | — | (empty) | quit | n/a | — | — | END | none | 0 |

## PASS/FAIL

| check | result | reason |
| --- | --- | --- |
| correct first answers make no live model call | PASS |  |
| no question counter / ترجم / اختار in shown lines | PASS |  |
| character lines use only known words (validator) | PASS | حلوة in «حلوة a todos دي، كده الكل هيرد عليك 😄» |
| narration does not contain its accepted answer | PASS |  |
| no third attempt on a beat | PASS |  |
| comebacks at most 3, different moments | PASS | used=0 moments= |
| unclear / Arabic / nudge are not attempts | PASS |  |
| answer log one entry per attempt with source convo | PASS | logs=8 attempts=8 |
| resume continues at same beat | PASS | expected w3.s2.b8 got w3.s2.b8 |
| ≥80 correct_form moves on / <80 wrong path | PASS | no correct_form in this run |

**All checks passed**
