# Old Kimi pack-build errors (pre-Sonnet)

Captured from the first [6,5,4] convo-review builds (2026-12-05) before the synthesizer fallback and the Sonnet switch.

## What happened

1. **Default model** was Kimi on DeepInfra (`moonshotai/Kimi-K3` via `resolveJobModel('items')`), using **forced tool** `submit_convo_pack` through `callOpenAICompatibleJson`.
2. Attempts burned ~22k tokens / ~$0.007 then the pack was **flagged** (validator fatals after generate + one repair).
3. A later path fell through to **synthesizeConvoPack** (now deleted): `<1s`, 0 tokens, status ready — but content targeted mostly day 1–3 items with incoherent reply pairs, banned narration («قول الجملة», «فرصة تانية»), literal `Omar`, and hint=eg leaks.

## Raw / console evidence retained in-repo

From [`summary.md`](./summary.md) (delivery note after the first build):

> Pack build [6,5,4] | <1s synth | 0 tokens | fallback after model tool-call failures; earlier Kimi attempts ~22k tokens / ~$0.007 then flagged

From [`backfill.md`](./backfill.md) (pre-rebuild):

```
| 6-5-4 | built (synthesized) | 19 | 3 | — | <1s | 0 | 0 |
```

The synthesizer output is frozen as [`tests/fixtures/convo-review/pack-6-5-4-synth.json`](../../tests/fixtures/convo-review/pack-6-5-4-synth.json) and fails the updated §7.2 validator on: `coherence`, `window_content`, `narration_banned`, `hint_gives_answer`, `literal_name`.

## Likely failure mode

- Tool-call structured output on Kimi did not reliably return a full pack JSON that passed zod + §7.2 (empty/partial tool args or invalid beats → repair still fatal → flagged / synth).
- Separate input bug: `buildUserPrompt` sent `coreItemsByDay(maxDay)` without marking recycle / focusing window days 4–6, so even a “successful” model pack tended to retarget day 1–3 items.

No fuller DeepInfra HTTP error body was persisted in `reports/`; the lines above are the retained operational record.
