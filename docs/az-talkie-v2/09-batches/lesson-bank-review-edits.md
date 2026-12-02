# Lesson bank · review edits (2026-12-01)

Edits to `content/v2/chat/lessons/` after reading `scripts/v2/out/lesson-bank-review.md`. Anything not listed here is approved as is. Rule behind most edits: **every content word in an accepted answer must be taught in that block's items, or in an earlier block of the same topic.** Extra accepted variants are fine; they are not taught, only accepted.

## General

- **Gender in answers:** `Obrigado` / `Obrigada` follows the learner's gender. Store both; the code shows and accepts the right one. The same goes for any future adjective about the learner (cansado/cansada).
- **Remove duplicates** that differ only in the final period (directions B1 T2 and T3); normalization already ignores punctuation.
- **After the last block of a topic,** the lesson still continues (§3.2c): the live planner makes the next block on the same topic with all taught items as input. If it fails, code builds a review block from the topic's own tasks (3 tasks picked from earlier blocks, shuffled). The lesson never runs out.

## cafe

- **Keywords:** remove «عربية» (in Egyptian it means "car" or "Arabic").
- **B1 item:** «um café» = «قهوة (إسبريسو صغير)», because in Portugal *um café* is an espresso.
- **B1 T3:** almost the same as T1. Replace it with: «عايز قهوة وشاي. اطلبهم من فضلك.» Accepted: «Um café e um chá, por favor.» · «Um café e um chá.»
- **B2 item:** «com leite» = «بلبن», not «بحليب» (Egyptians say قهوة باللبن).
- **B2 T2:** add «Um café com leite, por favor.»
- **B2 T3:** add «Um café sem açúcar, por favor.»

## directions

- **B1 T1:** «farmácia» and «está» are not taught. New situation: «صاحبك سألك الصيدلية فين، وهي على يمينكم. قوله على اليمين.» Accepted: «À direita.» · «É à direita.» · «Está à direita.» · «A farmácia está à direita.» · «A farmácia fica à direita.» (R1's line «a farmacia á direta» still gives `correct_form` with the repeat «A farmácia está à direita.»)
- **B2 T2 / T3:** add «Fica perto.» / «Fica longe.»
- **B3:** the items are not how people give directions. New items:
  - «na primeira» = «في أول شارع»;
  - «na segunda» = «في تاني شارع»;
  - «ao lado do / da» = «جنب».

  Tasks:
  - T1: «صاحبك عايز يروح المحطة، ولازم يلف يمين في أول شارع. قوله.» Accepted: «Vira na primeira à direita.» · «Vira na primeira rua à direita.»
  - T2: «قوله يلف شمال في تاني شارع.» Accepted: «Vira na segunda à esquerda.» · «Vira na segunda rua à esquerda.»
  - T3: «صاحبك سألك الصيدلية فين، وهي جنب الكافيه. قوله.» Accepted: «É ao lado do café.» · «Fica ao lado do café.» · «Está ao lado do café.»
- **B4 T3:** was a duplicate of T2 (museum only). New: «اسأل فين المحطة والمتحف.» Accepted: «Onde fica a estação e o museu?» · «Onde é a estação e o museu?»

## greetings

- **B1 T2:** «بالظهر» → «بعد الضهر». Remove «Olá!» from the accepted answers, because the task asks for مساء الخير.
- **B2 item:** «Estou bem» = «أنا كويس».
- **B2 T3:** gender rule (Obrigado / Obrigada). Add «Muito obrigado.» / «Muito obrigada.» as accepted.

## ordering-food

- **B1 item:** «Queria» = «عايز (بأدب)».
- **B1 T3:** a duplicate of T1. New: «عايز شوربة وسمك. اطلبهم.» Accepted: «Queria a sopa e o peixe.» · «Queria a sopa e o peixe, por favor.»
- **B2 item:** «está bom» = «حلو».
- **B2 T2:** «الأكل عجبك. قول للجرسون إنه حلو.» Accepted: «Está bom.» · «Está muito bom.»
- **B2 T1 / T3:** add «A conta.» / «Mais pão.»

## prices

- **B1 item:** «euros» is never used in a task. Replace it with «isto» = «ده».
- **B1 T3:** a duplicate of T1. New: «شاورت على شنطة وعايز تعرف سعرها. اسأل.» Accepted: «Quanto custa isto?» · «Quanto é isto?» · «Quanto custa?»

## transport

- **B1 T2:** replace «O autocarro.» with «De autocarro.» (keep «Vou de autocarro.»).
- **B2 items:**
  - «um bilhete» = «تذكرة» (the answer uses *um*);
  - «Onde é a paragem?» = «فين محطة الأتوبيس؟» (taught as one phrase, because «onde» is not taught in this topic);
  - «Quando chega?» = «هيوصل امتى؟».
- **B2 T1:** add «Um bilhete.»
- **B2 T2:** accepted «Onde é a paragem?» · «Onde fica a paragem?»
