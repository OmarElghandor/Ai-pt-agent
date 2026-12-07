# Pack · window [7, 6, 5] · `7-6-5`

Status: **flagged** · version flagged · 14 beats · 4 scenes

## Scene · 🛒 العصر، قدام السوبر ماركت

| beat | kind | narration_eg | line | accepted | hint | covers | requires | critic |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| w7.s1.b1 | reply | الساعة ٥ العصر. واقف قدام باب السوبر ماركت وجارتك دونا جراسا شافتك. | **dona_graca:** Boa tarde! Também está no supermercado? | Sim, estou no supermercado. · Boa tarde! Sim, estou no supermercado. · Sim, estou aqui no supermercado. | قولها أيوه وقولها إنت فين دلوقتي | word.supermarket | — | — |

## Scene · 🥖 جوه السوبر ماركت، بين الرفوف

| beat | kind | narration_eg | line | accepted | hint | covers | requires | critic |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| w7.s2.b1 | act | دخلت السوبر ماركت وفيه موظف واقف جنب الرفوف. لفت انتباهه بأدب. | — | Com licença. · Com licença, se faz favor. | عايز تقاطعه بأدب قبل ما تسأل | phrase.excuse_me_pass | — | — |
| w7.s2.b2 | act_open | الموظف بص لك مستني. عايز تعرف مكان حاجة من قايمتك: العيش أو الجبنة أو الرز أو اللبن. | **funcionario_supermercado:** Sim? | Onde fica o pão? · Onde fica o queijo? · Onde fica o arroz? · Onde fica o leite? | اسأله عن مكان الحاجة اللي اخترتها | phrase.where_is_x, word.bread, word.cheese, word.rice | — | — |
| w7.s2.b3 | reply | — | **funcionario_supermercado:** Está ali. Mais alguma coisa? | Sim. Onde fica a maçã? · Onde fica a maçã? · E a maçã? Onde fica? | لسه عايز تعرف مكان الفاكهة الحمرا الشهيرة | phrase.its_over_there, word.apple, pattern.article_gender | product∈pão,queijo,arroz,leite | — |
| w7.s2.b4 | act | ماشي ناحية الرف ومسكت علبة في إيدك ومش عارف اللي جواها. اسأل الموظف. | **funcionario_supermercado:** Está lá atrás. | O que é isto? · Com licença, o que é isto? | حاجة في إيدك وعايز تعرف هي إيه | phrase.at_the_back, phrase.what_is_this | — | — |
| w7.s2.b5 | reply | — | **funcionario_supermercado:** São ovos. Precisa de ovos? | Sim, queria ovos, por favor. · Queria ovos, por favor. · Sim, queria uma dúzia de ovos, por favor. | قوله أيوه واطلب اللي في إيدك بأدب | word.egg, pattern.plural_s | — | — |
| w7.s2.b6 | comeback | في سوبر ماركت تاني، عايز تعرف مكان الجبنة. | **funcionario_supermercado:** Boa tarde! Sim? | Onde fica o queijo? · Com licença, onde fica o queijo? | اسأله عن مكان حاجة بعينها | phrase.where_is_x, word.cheese | — | — |
| w7.s2.b7 | comeback | في سوبر ماركت تاني، ماسك حاجة غريبة ومش عارف اسمها. | **funcionario_supermercado:** Boa tarde! | O que é isto? · Boa tarde! O que é isto? | حاجة في إيدك وعايز تعرف هي إيه | phrase.what_is_this | — | — |

## Scene · 🍌 قسم الفاكهة والخضار

| beat | kind | narration_eg | line | accepted | hint | covers | requires | critic |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| w7.s3.b1 | act_open | الموظف شاورلك على قسم الفاكهة والخضار. اطلب من اللي قدامك على الرف. | **funcionario_supermercado:** Pronto. A fruta está ali. | Queria bananas, por favor. · Queria laranjas, por favor. · Queria tomates, por favor. · Queria batatas, por favor. | اطلب أكتر من واحدة من النوع اللي تحبه | word.fruit, word.banana, word.orange, word.tomato, word.potato | — | — |
| w7.s3.b2 | act | الموظف ماسك الحاجات اللي طلبتها في إيده. عايز تعرف تمنها. | — | Quanto custa isso? · Quanto custa isso, se faz favor? · Com licença, quanto custa isso? | عايز تعرف تمن اللي معاه | phrase.how_much_does_it_cost | — | — |
| w7.s3.b3 | comeback | في سوبر ماركت قريب، الموظف ماسك فاكهة عجبتك. | **funcionario_supermercado:** Boa tarde! | Quanto custa isso? · Boa tarde! Quanto custa isso? | عايز تعرف تمن اللي معاه | phrase.how_much_does_it_cost | — | — |

## Scene · 🧾 عند الكاشير

| beat | kind | narration_eg | line | accepted | hint | covers | requires | critic |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| w7.s4.b1 | reply | وصلت الكاشير وحطيت مشترياتك على الشريط. | **caixa:** Boa tarde! Precisa de saco? | Sim, pode dar-me um saco? · Pode dar-me um saco, por favor? · Sim, um saco, por favor. | اطلب منها بأدب حاجة تشيل فيها مشترياتك | phrase.need_a_bag, phrase.give_me_bag, verb.dar, word.bag | — | — |
| w7.s4.b2 | act | خدت الكيس وخلصت الحساب. شكر الكاشيرة قبل ما تمشي. | **caixa:** Aqui tem. Boa tarde! | Pronto, obrigado. · Obrigado, boa tarde! · Obrigado! | أنت اللي استلمت الحاجة، اشكرها | phrase.ok_thanks | — | — |
| w7.s4.b3 | comeback | عند كاشير سوبر ماركت تاني، إيدك مليانة مشتريات وماعندكش كيس. | **caixa:** Boa tarde! Precisa de saco? | Sim, pode dar-me um saco? · Pode dar-me um saco, por favor? | اطلب منها حاجة تشيل فيها بأدب | phrase.give_me_bag, verb.dar | — | — |

## Comebacks

- `phrase.where_is_x` → `w7.s2.b6`
- `word.cheese` → `w7.s2.b6`
- `phrase.what_is_this` → `w7.s2.b7`
- `phrase.how_much_does_it_cost` → `w7.s3.b3`
- `phrase.give_me_bag` → `w7.s4.b3`
- `verb.dar` → `w7.s4.b3`

## Warnings
- unknown_word: unknown Portuguese word «batatas» in accepted «Queria batatas, por favor.» (w7.s3.b1)
- coherence: Scene ends immediately after learner reply with no next character line from Dona Graça to acknowledge or continue the conversation. (w7.s1.b1)
- coherence: Scene ends after learner says 'Sim, queria ovos, por favor.' with no response from the employee to acknowledge the order or close the interaction. (w7.s2.b5)
- coherence: Scene opener uses 'Pronto. A fruta está ali.' which feels like a continuation rather than a scene start; also next_character_line is null but next_narration_eg exists, creating a gap before b2. (w7.s3.b1)
- coherence: Scene ends after learner asks 'Quanto custa isso?' with no character response. Before day 8, price questions can be answered with handing the bill, but here there is no next beat or character line at all. (w7.s3.b2)
