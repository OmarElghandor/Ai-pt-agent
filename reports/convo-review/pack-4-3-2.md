# Pack 4-3-2

status: ready · val_ok: true · beats: 22 · scenes: 5

(frozen fixture; no critic)

# Pack · window [4, 3, 2] · `4-3-2`

Status: **ready** · version 1 · 22 beats · 5 scenes

## Scene · ☕ الصبح، كافيه مانويل زحمة

| beat | kind | narration_eg | line | accepted | hint | covers | requires |
| --- | --- | --- | --- | --- | --- | --- | --- |
| w4.s1.b1 | act | الصبح بدري، داخل كافيه مانويل والزحمة كبيرة. الناس واقفة قدامك وعايز توصل للكاونتر. | — | Com licença. · Com licença! | الناس واقفة قدامك، اتأسف بأدب وإنت معدّي | phrase.excuse_me_pass | — |
| w4.s1.b2 | reply | — | **manuel:** Bom dia! Tudo bem? | Tudo bem, obrigado. · Tudo bem, obrigado. E tu? · Estou bem, obrigado. | مانويل بيسأل عن حالك | phrase.how_are_you, phrase.fine_thanks | — |
| w4.s1.b3 | follow_up | رديت على مانويل، بس لسه ما سألتوش عن حاله هو كمان. اسأله. | — | E tu? · Tudo bem? · E tu, tudo bem? | رجّعله اهتمامه بحالك بنفس الأسلوب | phrase.how_are_you, rw.day2.e_tu | prev∌E tu |
| w4.s1.b4 | act_open | وصلت الكاونتر وبصيت على المنيو. نفسك في مشروب سخن. | **manuel:** Estou bem, obrigado. Então? | Queria um café, por favor. · Um café, por favor. · Queria um café, se faz favor. · Queria um chá, por favor. · Um chá, por favor. | اطلب مشروبك بأدب | word.entao, phrase.order_coffee, pattern.queria_um_uma, word.coffee, word.tea | — |
| w4.s1.b5 | reply | — | **manuel:** Com leite? | Com leite, por favor. · Sim, com leite. · Sim, por favor. · Não, obrigado. | بيسألك عن حاجة بتتحط في المشروب | phrase.with_milk, word.milk | drink∈café,chá |
| w4.s1.b6 | reply | بصيت على الفاترينة وقررت إن مشروبك كفاية النهارده. | **manuel:** Mais alguma coisa? | Só isto, obrigado. · Não, só isto, obrigado. | خلصت طلبك وعايز تقفله بأدب | phrase.anything_else, phrase.thats_all | — |
| w4.s1.b7 | act | استلمت مشروبك وعايز تعرف المطلوب منك تدفعه. | — | Quanto é? · Quanto é, se faz favor? | لسه ما عرفتش المطلوب منك تدفعه | phrase.how_much_is_it | — |
| w4.s1.b8 | reply | مانويل حطلك ورقة الحساب على الكاونتر وإنت جهزت تدفع. | **manuel:** Aqui está a conta. | Pronto, obrigado. · Pronto, obrigado! | خدت الحساب ودفعت، اشكره وإنت خلصت | phrase.ok_thanks | — |

## Scene · 👋 تياجو قاعد جنبك

| beat | kind | narration_eg | line | accepted | hint | covers | requires |
| --- | --- | --- | --- | --- | --- | --- | --- |
| w4.s2.b9 | reply | تياجو قعد جنبك على الترابيزة وطلب منك السكر، وإنت ناولته إياه. | **tiago:** Obrigado! | De nada. · De nada! | هو اللي اتساعد وشكرك، رد بأدب | phrase.youre_welcome | — |
| w4.s2.b10 | reply | — | **tiago:** Gosto muito de café. E tu? | Gosto de café. · Eu gosto de café. · Também gosto de café. | بيسألك عن ذوقك في المشروبات | rw.day2.e_tu, phrase.i_like_coffee | — |
| w4.s2.b11 | act | تليفونك رن، ولازم تخرج برا دقيقة وترجع. قول لتياجو. | — | Já volto! · Já volto. | قوله إنك مش هتتأخر | phrase.ill_be_back, verb.voltar | — |

## Scene · 🌤 العصر، الأسانسير مع كارلوس

| beat | kind | narration_eg | line | accepted | hint | covers | requires |
| --- | --- | --- | --- | --- | --- | --- | --- |
| w4.s3.b12 | act | العصر، قابلت كارلوس المدير قدام الأسانسير. سلّم عليه واسأله عن حاله بأدب. | — | Boa tarde! Como está? · Boa tarde, como está? · Como está? | الطريقة المؤدبة للاطمئنان على حاله | phrase.how_are_you_formal | — |
| w4.s3.b13 | reply | — | **carlos:** Estou bem, obrigado. E o senhor? | Estou bem, obrigado. · Bem, obrigado. · Tudo bem, obrigado. | رجّعلك الاهتمام بأدب، طمّنه عليك | rw.day2.e_o_senhor, phrase.im_fine | — |
| w4.cb.com_licenca | comeback | الأسانسير زحمة وعايز تنزل في الدور اللي جاي. | — | Com licença. · Com licença! | فيه ناس واقفة قدامك، اتأسف وإنت معدّي | phrase.excuse_me_pass | — |
| w4.cb.de_nada | comeback | فتحت الباب لإينيش وهي داخلة المكتب ومعاها حاجات كتير. | **ines:** Obrigada! | De nada. · De nada! | هي اللي اتساعدت وشكرتك | phrase.youre_welcome | — |

## Scene · 🥤 آخر النهار في الكافيه

| beat | kind | narration_eg | line | accepted | hint | covers | requires |
| --- | --- | --- | --- | --- | --- | --- | --- |
| w4.s4.b14 | act_open | العصر، رجعت كافيه مانويل وإنت جعان وعطشان. نفسك في حاجة من الفاترينة أو عصير. | **manuel:** Boa tarde! Então? | Queria um copo de sumo, por favor. · Um copo de sumo, se faz favor. · Queria um copo de sumo de laranja, por favor. · Queria uma torrada, por favor. · Queria um bolo, por favor. | اطلب حاجة تاكلها أو عصير في كوباية بأدب | word.glass, word.juice, word.toast, word.cake, pattern.queria_um_uma | — |
| w4.s4.b15 | reply | مانويل حطلك طلبك قدامك وإنت عايز تعرف الحساب. | **manuel:** Aqui tem. | Então, quanto é? · Então, quanto é, se faz favor? | ابدأ بحرف ربط يبين إنك بتنتقل للدفع، وبعدين اسأل عن الحساب | word.entao, phrase.then_how_much | — |
| w4.s4.b16 | reply | دفعت ومشي من الكافيه، وهتيجي بكرة تاني. | **manuel:** Aqui está a conta. Até amanhã! | Obrigado, até amanhã! · Até amanhã! · Até amanhã, Manuel! | اشكره وودّعه، هتشوفه بكرة الصبح | phrase.see_you_tomorrow | — |
| w4.cb.quanto | comeback | تاني يوم في الكافيه، خلصت أكلك وعايز تعرف حسابه. | **manuel:** Aqui tem o bolo. | Quanto é? · Então, quanto é? | لسه ما عرفتش المطلوب منك تدفعه | phrase.how_much_is_it | — |
| w4.cb.thats_all | comeback | تاني يوم الصبح في الكافيه، طلبت قهوتك ومش محتاج أي حاجة تانية. | **manuel:** Mais alguma coisa? | Só isto, obrigado. · Não, só isto, obrigado. | خلصت طلبك وعايز تقفله بأدب | phrase.thats_all | — |

## Scene · 🌙 بالليل، على السلم

| beat | kind | narration_eg | line | accepted | hint | covers | requires |
| --- | --- | --- | --- | --- | --- | --- | --- |
| w4.s5.b17 | reply | بالليل، دونا جراسا نازلة السلم وإنت طالع البيت. | **graca:** Boa noite! | Adeus! · Adeus, Dona Graça! · Boa noite, Dona Graça! Adeus! | كل واحد ماشي في طريقه، ودّعها وإنت معدّي | phrase.bye | — |
| w4.cb.formal | comeback | الصبح، دونا جراسا واقفة قدام باب العمارة. | — | Bom dia! Como está? · Bom dia, Dona Graça! Como está? · Como está? | هي كبيرة في السن، اطمن على حالها بأدب | phrase.how_are_you_formal | — |

## Comebacks

- `phrase.excuse_me_pass` → `w4.cb.com_licenca`
- `phrase.how_much_is_it` → `w4.cb.quanto`
- `phrase.youre_welcome` → `w4.cb.de_nada`
- `phrase.how_are_you_formal` → `w4.cb.formal`
- `phrase.thats_all` → `w4.cb.thats_all`

