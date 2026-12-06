# Build log · `4-3-2`

- status: **flagged**
- build_ms: 359453
- calls: 5
- tokens in/out: 42197 / 54370
- json_chars (sum of pack/repair payloads): 22012
- thinking: convo-review-pack=disabled, convo-review-critic=default, convo-review-repair=disabled, convo-review-critic=default, convo-review-critic=default
- cache read/write: 0 / 32726
- cost_usd: 1.0649

## Calls

| label | model | thinking | in | out | json_chars | cache_read | cache_write | cost_usd | ms |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| convo-review-pack | claude-sonnet-5-5 | disabled | 5845 | 22840 | 10409 | 0 | 16203 | 0.4209 | 152279 |
| convo-review-critic | claude-sonnet-5-5 | default | 8000 | 2909 | — | 0 | 0 | 0.0676 | 19755 |
| convo-review-repair | claude-sonnet-5-5 | disabled | 11798 | 23874 | 11603 | 0 | 16523 | 0.4555 | 156423 |
| convo-review-critic | claude-sonnet-5-5 | default | 8277 | 2365 | — | 0 | 0 | 0.0603 | 15207 |
| convo-review-critic | claude-sonnet-5-5 | default | 8277 | 2382 | — | 0 | 0 | 0.0606 | 15564 |

## First-try fatals

- covers_false: listening target «rw.day2.ate_ja» («Até já!») not in character line (w4.s2.b11)
- double_act: two act turns in a row with the same person and no character line (w4.s4.b16)
- missing_said_target: window-day item «phrase.thats_all» has no main-scene learner turn
- missing_heard: heard item «phrase.with_milk» never appears in a character line
- missing_said_target: core item «phrase.thats_all» (said) is never a learner target
- coherence: O Manuel diz «Tudo bem!» antes de o aluno perguntar «E tu?». A pergunta fica sem resposta, porque a linha seguinte é «Então?». (w4.s1.b3)
- coherence: «Então, quanto é?» não tem resposta nem entrega da conta na linha seguinte. O beat seguinte só traz uma narração de pagamento. (w4.s4.b15)

## Repair notes

- repair_applied
- trimmed accepted on w4.s4.b14

## Final failed checks

- covers_false: speaking target «word.cake» («o bolo») not in any accepted answer (w4.s4.b14)
