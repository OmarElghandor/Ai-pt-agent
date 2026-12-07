# Pack 5-4-3

status: ready · val_ok: true · beats: 22 · scenes: 4

(frozen fixture; no critic)

# Pack · window [5, 4, 3] · `5-4-3`

Status: **ready** · version 1 · 22 beats · 4 scenes

## Scene · ☕ الصبح في كافيه مانويل

| beat | kind | narration_eg | line | accepted | hint | covers | requires |
| --- | --- | --- | --- | --- | --- | --- | --- |
| w5.s1.b1 | act_open | الساعة ٨ الصبح، واقف قدام كاونتر كافيه مانويل وعايز تشرب حاجة قبل الشغل. | **manuel:** Bom dia! | Queria um café, por favor. · Queria um galão, por favor. · Queria um chá, por favor. · Queria uma água, por favor. · Bom dia! Queria um café, por favor. | اطلب مشروبك بأدب | phrase.order_coffee, pattern.queria_um_uma, word.coffee, word.galao, word.tea, word.water | — |
| w5.s1.b2 | reply | — | **manuel:** Com leite? | Com leite, por favor. · Sim, com leite. · Sim, por favor. · Não, obrigado. | بيسألك لو عايز حاجة تتضاف على مشروبك | phrase.with_milk, word.milk | drink∈café,chá |
| w5.s1.b3 | act_open | في الفاترينة باستيل دي ناتا وتوست وكيكة، وريحتهم حلوة وإنت جعان. | **manuel:** Mais alguma coisa? | Queria um pastel de nata, por favor. · Queria uma torrada, por favor. · Queria um bolo, por favor. · Um pastel de nata, por favor. | بيسألك لو عايز حاجة تتاكل معاه | phrase.anything_else, word.pastel_de_nata, word.toast, word.cake | — |
| w5.s1.b4 | reply | — | **manuel:** Pronto. Mais alguma coisa? | Só isto, obrigado. · Não, só isto, obrigado. | مش عايز حاجة زيادة | phrase.anything_else, phrase.thats_all | — |
| w5.s1.b5 | reply | مانويل حط طلبك على الكاونتر قدامك. | **manuel:** Aqui tem. | Pronto, obrigado. · Obrigado. | هو ناولك طلبك | phrase.ok_thanks | — |
| w5.s1.b6 | reply | — | **manuel:** De nada. O café aqui é bom, não é? | Gosto de café. · Sim, gosto de café. · Sim, gosto muito de café. | رد عليه وقوله إحساسك ناحية المشروب | phrase.youre_welcome, phrase.i_like_coffee | — |
| w5.s1.b7 | act | خلّصت فطارك وعايز تعرف هتدفع كام قبل ما تمشي. | — | Quanto é? · Quanto é, por favor? | عايز تعرف المطلوب منك | phrase.how_much_is_it | — |
| w5.s1.b7b | reply | مانويل حطلك ورقة الحساب وإنت جهزت تدفع. | **manuel:** Aqui está a conta. | Pronto, obrigado. · Obrigado. | خدت الحساب ودفعت، اشكره | phrase.ok_thanks | — |
| w5.cb.order_coffee | comeback | عصر نفس اليوم، رجعت كافيه مانويل وعايز حاجة سخنة. | **manuel:** Boa tarde! | Queria um chá, por favor. · Queria um café, por favor. · Queria um galão, por favor. · Boa tarde! Queria um chá, por favor. | اطلب بأدب | phrase.order_coffee, pattern.queria_um_uma, word.tea | — |
| w5.cb.thats_all | comeback | طلبت حاجة سخنة عند مانويل بالعصر وخلّصت طلباتك. | **manuel:** Um chá. Mais alguma coisa? | Só isto, obrigado. · Não, só isto, obrigado. | مش عايز حاجة زيادة | phrase.thats_all | — |

## Scene · 🌆 بعد الشغل، في الشارع مع تياجو

| beat | kind | narration_eg | line | accepted | hint | covers | requires |
| --- | --- | --- | --- | --- | --- | --- | --- |
| w5.s2.b8 | act | خرجت من الشغل ومحتاج تعدّي على السوبر ماركت، وتياجو معدّي جنبك في الشارع. | — | Onde fica o supermercado? · Olá! Onde fica o supermercado? · Tiago, onde fica o supermercado? | محتاج تعرف مكان المحل | phrase.where_is_x, word.supermarket | — |
| w5.s2.b9 | reply | تياجو أشار لك على المحل وهو مستعجل. | **tiago:** Está ali. Até amanhã! | Obrigado! Até amanhã! · Obrigado, até amanhã! · Obrigado! Adeus! · Obrigado, adeus! | هو ساعدك وإنت ماشي | phrase.its_over_there, phrase.see_you_tomorrow, phrase.bye | — |

## Scene · 🛒 جوه السوبر ماركت

| beat | kind | narration_eg | line | accepted | hint | covers | requires |
| --- | --- | --- | --- | --- | --- | --- | --- |
| w5.s3.b10 | act | دخلت السوبر ماركت. موظف واقف بيرتب الرفوف وإنت عايز تلفت نظره. | — | Com licença. · Com licença, por favor. | هو مشغول وإنت عايز تقاطعه بأدب | phrase.excuse_me_pass | — |
| w5.s3.b11 | act_open | الموظف بصلك. محتاج تعرف مكان حاجة من اللي في قايمتك: عيش أو جبنة أو رز أو بيض. | **funcionario_supermercado:** Sim? | Onde fica o pão? · Onde fica o queijo? · Onde fica o arroz? · Onde fica o ovo? | محتاج تعرف مكان حاجة على الرف | phrase.where_is_x, word.bread, word.cheese, word.rice, word.egg, pattern.article_gender | — |
| w5.s3.b12 | act | مشيت ناحية الرف ورا، ومسكت حاجة حمرا في إيدك مش عارف إيه هي. | **funcionario_supermercado:** Está lá atrás. | O que é isto? · Com licença, o que é isto? | عايز تعرف اسم اللي ماسكه | phrase.at_the_back, phrase.what_is_this | — |
| w5.s3.b13 | act | اتضح إنها حاجة حلوة وعجبتك، وعايز تاخد واحدة. | **funcionario_supermercado:** É uma maçã. | Queria uma maçã, por favor. · Uma maçã, por favor. | اطلب واحدة بأدب | word.apple, pattern.queria_um_uma, pattern.article_gender | — |
| w5.cb.where_is | comeback | يوم تاني في السوبر ماركت، ومحتاج تعرف مكان اللبن. | **funcionario_supermercado:** Bom dia! | Onde fica o leite? · Bom dia! Onde fica o leite? · Com licença, onde fica o leite? | محتاج تعرف مكانه على الرف | phrase.where_is_x, word.milk | — |
| w5.cb.what_is_this | comeback | في السوبر ماركت ولقيت حاجة صفرا في إيدك مش عارف إيه هي. | **funcionario_supermercado:** Sim? | O que é isto? · Com licença, o que é isto? | عايز تعرف الحاجة اللي ماسكها | phrase.what_is_this | — |
| w5.cb.excuse_me | comeback | في ممر ضيق في السوبر ماركت، موظف واقف بعربية البضاعة قدامك وإنت عايز تعدّي. | — | Com licença. · Com licença, por favor. | عايز تعدّي من جنبه بأدب | phrase.excuse_me_pass | — |

## Scene · 🧾 عند الكاشير

| beat | kind | narration_eg | line | accepted | hint | covers | requires |
| --- | --- | --- | --- | --- | --- | --- | --- |
| w5.s4.b14 | reply | وصلت الكاشير وحطيت مشترياتك على الشريط. | **caixa:** Boa tarde! Um saco? | Sim, um saco, por favor. · Um saco, por favor. · Boa tarde! Sim, um saco, por favor. · Não, obrigado. | بتسألك لو محتاج حاجة تشيل فيها المشتريات | word.bag | — |
| w5.s4.b15 | act | الكاشير خلّصت تعدّ مشترياتك وإنت عايز تعرف المطلوب منك. | — | Então, quanto é? · Então, quanto é, por favor? | عايز تعرف الحساب بعد ما خلّصتوا | phrase.then_how_much, word.entao | — |
| w5.s4.b16 | reply | الكاشير ناولتك الإيصال والأكياس. | **caixa:** Aqui tem a conta. Pronto. | Pronto, obrigado. · Obrigado. · Obrigado, boa tarde! | هي خلّصت خدمتك وإنت ماشي | phrase.ok_thanks | — |

## Comebacks

- `phrase.order_coffee` → `w5.cb.order_coffee`
- `pattern.queria_um_uma` → `w5.cb.order_coffee`
- `word.tea` → `w5.cb.order_coffee`
- `phrase.thats_all` → `w5.cb.thats_all`
- `phrase.where_is_x` → `w5.cb.where_is`
- `word.milk` → `w5.cb.where_is`
- `phrase.what_is_this` → `w5.cb.what_is_this`
- `phrase.excuse_me_pass` → `w5.cb.excuse_me`

