# W654 mistakes

Window: `6-5-4` · 2940 ms

## Turns

| scene | beat | kind | speaker | Omar | verdict | score | errors | shown | next | model | path | ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ☕ الصبح في كافيه مانويل | w6.s1.b1 | act_open | — | Queria um torrada, por favor. | correct_fixed | 90 | agreement | ack:تمام ✓ · fix:Queria uma torrada, por favor. · hint:قولها تاني · repeat | w6.s1.b2 | none | local | 66 |
| ☕ الصبح في كافيه مانويل | w6.s1.b2 | reply | Pronto. Mais alguma coisa? | Um café e um copo de sumo, por favor. | correct | 100 | — | ack:صح ✓ | w6.s1.b3 | none | exact | 0 |
| ☕ الصبح في كافيه مانويل | w6.s1.b3 | reply | Com açúcar ou sem açúcar? | Tudo bem | wrong_meaning | 60 | missing_target | hint:بيسألك القهوة حلوة ولا سادة | w6.s1.b3 | none | cache | 69 |
| ☕ الصبح في كافيه مانويل | w6.s1.b3 | reply | Com açúcar ou sem açúcar? | Com açúcar, por favor. | correct | 100 | — | ack:كده ✓ | w6.s1.b4 | none | exact | 0 |
| ☕ الصبح في كافيه مانويل | w6.s1.b4 | reply | Pronto, aqui tem o café! | عايز قهوة | unclear | n/a | — | hint:قولها بالبرتغالي 🙂 | w6.s1.b4 | none | unclear | 1 |
| ☕ الصبح في كافيه مانويل | w6.s1.b4 | reply | Pronto, aqui tem o café! | Boa noite! | wrong_meaning | 60 | meaning_wrong,missing_target | hint:علّق على القهوة وقوله إنها من النوع اللي بتحبه | w6.s1.b4 | none | cache | 54 |
| ☕ الصبح في كافيه مانويل | w6.s1.b4 | reply | Pronto, aqui tem o café! | Gosto de café. | correct | 100 | — | ack:تمام ✓ | w6.s1.b5 | none | exact | 0 |
| ☕ الصبح في كافيه مانويل | w6.s1.b5 | act | — | (empty) | unclear | n/a | — | hint:جرّب تاني 🙂 | w6.s1.b5 | none | unclear | 0 |
| ☕ الصبح في كافيه مانويل | w6.s1.b5 | act | — | Queria um bolo, por favor. | wrong_meaning | 60 | missing_target | hint:عايز تعرف الحساب بعد ما خلصت | w6.s1.b5 | none | cache | 53 |
| ☕ الصبح في كافيه مانويل | w6.s1.b5 | act | — | Então, quanto é? | nudge | n/a | — | hint:تمام، بس لو وصّلت الكلام بكلمة قبلها هتبقى أحلى | w6.s1.b5 | none | exact | 0 |
| ☕ الصبح في كافيه مانويل | w6.s1.b5 | act | — | Então, quanto é? | nudge | n/a | — | hint:تمام، بس لو وصّلت الكلام بكلمة قبلها هتبقى أحلى | w6.s1.b5 | none | exact | 0 |
| ☕ الصبح في كافيه مانويل | w6.s1.b5 | act | — | Entãa, quanto é? | correct | 97 | — | ack:صح ✓ | w6.s1.b6 | none | cache | 49 |
| ☕ الصبح في كافيه مانويل | w6.s1.b6 | reply | Está aqui. | Pronto | wrong_meaning | 60 | missing_target | hint:دفعت وخلّصت، قوله تمام وشكره | w6.s1.b6 | none | cache | 61 |
| ☕ الصبح في كافيه مانويل | w6.s1.b6 | reply | Está aqui. | Pronto, obrigado. | correct | 100 | — | ack:كده ✓ | w6.s2.b7 | none | exact | 0 |
| 🚶 الكافيه زحمة | w6.s2.b7 | act | — | Queria um bolo, por favor. | wrong_meaning | 60 | meaning_wrong | hint:الممر ضيق وعايز تعدّي من وراه بأدب | w6.s2.b7 | none | cache | 51 |
| 🚶 الكافيه زحمة | w6.s2.b7 | act | — | Com licença. | correct | 100 | — | ack:صح ✓ | w6.s2.b8 | none | exact | 0 |
| 🚶 الكافيه زحمة | w6.s2.b8 | act | Obrigada! | De nada. | correct | 100 | — | ack:كده ✓ | w6.s3.b9 | none | exact | 0 |
| 🛒 بين الرفوف في السوبر ماركت | w6.s3.b9 | act | — | Tudo bem | wrong_meaning | 60 | missing_target | hint:عايز تعرف مكان الحاجة اللي بتدور عليها | w6.s3.b9 | none | cache | 72 |
| 🛒 بين الرفوف في السوبر ماركت | w6.s3.b9 | act | — | Onde fica a fruta? | correct | 100 | — | ack:صح ✓ | w6.s3.b10 | none | exact | 0 |
| 🛒 بين الرفوف في السوبر ماركت | w6.s3.b10 | act | Está lá atrás. | O que é isto? | correct | 100 | — | ack:كده ✓ | w6.s3.b11 | none | exact | 0 |
| 🛒 بين الرفوف في السوبر ماركت | w6.s3.b11 | act_open | É uma laranja. Tem também tomates e bananas. | Um quilo de laranja, por favor. | correct_fixed | 90 | agreement | ack:كده ✓ · fix:Um quilo de laranjas, por favor. · hint:قولها تاني · repeat | w6.s3.b12 | none | local | 61 |
| 🛒 بين الرفوف في السوبر ماركت | w6.s3.b12 | act | Pronto. | Quanto custa isso? | correct | 100 | — | ack:كده ✓ | w6.s3.b13 | none | exact | 0 |
| 🛒 بين الرفوف في السوبر ماركت | w6.s3.b13 | reply | Está no saco, ali. Mais alguma coisa? | Então, só isto, obrigado. | correct | 100 | — | ack:كده ✓ | w6.s4.b14 | none | exact | 0 |
| 🧾 عند الكاشير | w6.s4.b14 | reply | Boa tarde! Precisa de saco? | Pode dar-me um copo? | wrong_meaning | 70 | wrong_item | hint:الفاكهة كتير ومفيش معاك حاجة تشيلها فيها | w6.s4.b14 | none | cache | 52 |
| 🧾 عند الكاشير | w6.s4.b14 | reply | Boa tarde! Precisa de saco? | Pode dar-me um saco? | correct | 100 | — | ack:تمام ✓ | w6.s4.b15 | none | exact | 0 |
| 🧾 عند الكاشير | w6.s4.b15 | reply | Aqui tem o saco. Boa tarde! | Obrigado. | correct | 100 | — | ack:تمام ✓ | w6.cb.excuse_me | none | exact | 0 |
| 🚶 الكافيه زحمة | w6.cb.excuse_me | comeback | Bom dia! | Com licenço. | correct | 97 | — | ack:صح ✓ | w6.cb.bag | none | cache | 59 |
| 🧾 عند الكاشير | w6.cb.bag | comeback | Precisa de saco? | Pode dar-me um saco? | correct | 100 | — | ack:كده ✓ | END | none | exact | 0 |

## Scorer path timing

| path | n | p50 ms | p95 ms |
| --- | --- | --- | --- |
| overall | 28 | 0 | 69 |
| cache | 9 | 54 | 72 |
| exact | 15 | 0 | 0 |
| local | 2 | 61 | 66 |
| unclear | 2 | 0 | 1 |

## PASS/FAIL

| check | result | reason |
| --- | --- | --- |
| correct first answers make no live model call | PASS |  |
| no question counter / ترجم / اختار in shown lines | PASS |  |
| character lines use only known words (validator) | PASS | ah in «Ah, olá!» |
| narration does not contain its accepted answer | PASS |  |
| no third attempt on a beat | PASS |  |
| comebacks at most 3, different moments | PASS | used=2 moments=s2,s4 |
| unclear / Arabic / nudge are not attempts | PASS |  |
| answer log one entry per attempt with source convo | PASS | logs=24 attempts=24 |
| ≥80 correct_fixed moves on / <80 wrong path | PASS | ≥80-ish=4 <80=7 scores=[w6.s1.b1:90/correct_fixed/agreement; w6.s1.b2:100/correct/—; w6.s1.b3:60/wrong_meaning/missing_target; w6.s1.b3:100/correct/—; w6.s1.b4:60/wrong_meaning/meaning_wrong,missing_target; w6.s1.b4:100/correct/—; w6.s1.b5:60/wrong_meaning/missing_target; w6.s1.b5:97/correct/—; w6.s1.b6:60/wrong_meaning/missing_target; w6.s1.b6:100/correct/—; w6.s2.b7:60/wrong_meaning/meaning_wrong; w6.s2.b7:100/correct/—; w6.s2.b8:100/correct/—; w6.s3.b9:60/wrong_meaning/missing_target; w6.s3.b9:100/correct/—; w6.s3.b10:100/correct/—; w6.s3.b11:90/correct_fixed/agreement; w6.s3.b12:100/correct/—; w6.s3.b13:100/correct/—; w6.s4.b14:70/wrong_meaning/wrong_item; w6.s4.b14:100/correct/—; w6.s4.b15:100/correct/—; w6.cb.excuse_me:97/correct/—; w6.cb.bag:100/correct/—] |

**All checks passed**
