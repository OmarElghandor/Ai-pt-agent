# W3 A2 mistakes

Window: `3-2-1` · 15360 ms

## Turns

| scene | beat | kind | speaker | Omar | verdict | score | errors | shown | next | model | ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.s1.b1 | act | — | Boa noite! | wrong_meaning | 60 | meaning_wrong | hint:لسه الصبح ☀️ | w3.s1.b1 | scorer | 1947 |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.s1.b1 | act | — | Olá! | nudge | n/a | — | hint:لسه الصبح ☀️ | w3.s1.b1 | none | 0 |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.s1.b1 | act | — | Bom dia! | correct | 100 | — | ack:تمام ✓ · hint:حلوة a todos دي، كده الكل هيرد عليك 😄 | w3.s1.b2 | none | 0 |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.s1.b2 | reply | Bom dia! Tudo bem? | Tudo bem | wrong_meaning | 60 | missing_target | hint:بيسألك عن حالك | w3.s1.b2 | scorer | 1436 |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.s1.b2 | reply | Bom dia! Tudo bem? | Tudo bem, obrigado. | correct | 100 | — | ack:صح ✓ | w3.s1.b3 | none | 0 |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.s1.b3 | follow_up | Tudo bem! | Queria uma café, por favor. | wrong_meaning | 70 | wrong_item,extra_wrong_word | hint:نفس سؤاله، رجّعهوله | w3.s1.b3 | scorer | 1832 |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.s1.b3 | follow_up | Tudo bem! | Queria um café, por favor. | gave_answer | 60 | missing_target,extra_wrong_word | hint:قولها تاني · repeat · gave:E tu? | w3.s1.b4 | scorer | 1891 |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.s1.b4 | act_open | Um café. | يعني إيه leite؟ | off_task | n/a | — | hint:اطلب بأدب: الكلمة اللي بتبدأ بيها الطلب، وبعدين المشروب | w3.s1.b4 | live | 0 |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.s1.b4 | act_open | Um café. | Com leite, por favor. | wrong_meaning | 60 | missing_target | hint:اطلب بأدب: الكلمة اللي بتبدأ بيها الطلب، وبعدين المشروب | w3.s1.b4 | scorer | 1577 |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.s1.b4 | act_open | Um café. | Mais alguma coisa | gave_answer | 60 | missing_target | hint:قولها تاني · repeat · gave:Queria um café, por favor. | w3.s1.b6 | scorer | 1155 |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.s1.b6 | reply | Mais alguma coisa? | Obrigado | wrong_meaning | 60 | missing_target | hint:بيسألك عايز حاجة تانية | w3.s1.b6 | scorer | 1498 |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.s1.b6 | reply | Mais alguma coisa? | Queria um pastel de nata, por favor. | correct | 100 | — | ack:كده ✓ | w3.s1.b7 | none | 1 |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.s1.b7 | reply | Um pastel de nata. Mais alguma coisa? | Só isto, obrigado. | correct | 100 | — | ack:تمام ✓ | w3.s2.b8 | none | 0 |
| 👋 تياجو داخل الكافيه | w3.s2.b8 | reply | Olá! Bom dia! Como se chama? | Chamo-me Omar. | correct | 100 | — | ack:كده ✓ | w3.s2.b9 | none | 0 |
| 👋 تياجو داخل الكافيه | w3.s2.b9 | reply | Muito prazer! | Igualmente. | correct | 100 | — | ack:تمام ✓ | w3.s2.b10 | none | 1 |
| 👋 تياجو داخل الكافيه | w3.s2.b10 | act | Chamo-me Tiago. | Como se chama? | correct | 100 | — | ack:صح ✓ | w3.s2.b11 | none | 0 |
| 👋 تياجو داخل الكافيه | w3.s2.b11 | act_open | Um café, por favor. | Queria uma água, por favor. | correct | 100 | — | ack:صح ✓ | w3.s3.b12 | none | 0 |
| 👵 دونا جراسا في الكافيه | w3.s3.b12 | act | — | Bom dia! Como está? | correct | 100 | — | ack:كده ✓ | w3.s3.b13 | none | 1 |
| 👵 دونا جراسا في الكافيه | w3.s3.b13 | reply | Estou bem, obrigada. E o senhor? | Estou bem, obrigado. | correct | 100 | — | ack:كده ✓ · hint:E o senhor دي عشان إنت راجل؛ لو ست هتسمع E a senhora | w3.s4.b14 | none | 0 |
| 📞 تليفون والحساب | w3.s4.b14 | act | Até já! | Já volto! | correct | 100 | — | ack:تمام ✓ | w3.s4.b15 | none | 0 |
| 📞 تليفون والحساب | w3.s4.b15 | act | Obrigado! | A conta, se faz favor. | correct | 100 | — | ack:تمام ✓ | w3.s4.b16 | none | 0 |
| 📞 تليفون والحساب | w3.s4.b16 | act | Até amanhã! | Até amanhã! | correct | 100 | — | ack:تمام ✓ | w3.s5.b17 | none | 0 |
| 🌤🌙 نفس اليوم بعدين | w3.s5.b17 | act | — | Boa tarde! | correct | 100 | — | ack:صح ✓ | w3.s5.b18 | none | 0 |
| 🌤🌙 نفس اليوم بعدين | w3.s5.b18 | act | — | Boa noite! | correct | 100 | — | ack:صح ✓ | w3.cb.order | none | 0 |
| ☕ كافيه مانويل، الساعة ٨ الصبح | w3.cb.order | comeback | Boa noite! | Queria um chá, por favor. | correct | 100 | — | ack:صح ✓ | END | none | 0 |

## PASS/FAIL

| check | result | reason |
| --- | --- | --- |
| correct first answers make no live model call | PASS |  |
| no question counter / ترجم / اختار in shown lines | PASS |  |
| character lines use only known words (validator) | PASS | حلوة in «حلوة a todos دي، كده الكل هيرد عليك 😄» |
| narration does not contain its accepted answer | PASS |  |
| no third attempt on a beat | PASS |  |
| comebacks at most 3, different moments | PASS | used=1 moments=s1 |
| unclear / Arabic / nudge are not attempts | PASS |  |
| answer log one entry per attempt with source convo | PASS | logs=23 attempts=23 |
| ≥80 correct_form moves on / <80 wrong path | PASS | no correct_form in this run |

**All checks passed**
