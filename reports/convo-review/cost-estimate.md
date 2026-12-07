# Convo-review pack cost estimate

Measured **one** live build of window `7-6-5` after cost controls
(`--live --max-usd 1.5 --yes`, 2026-12-07).

## Measured `7-6-5`

| | |
| --- | --- |
| Status | flagged (ended dirty; still a full gen+critic+repair path) |
| **Total** | **$0.5974** |
| Sonnet first gen | $0.3796 · `cache_write=16233` · `cache_read=0` (cold prefix) |
| Qwen critic ×4 | ≈ $0.1246 |
| Qwen full repair | $0.0515 |
| Qwen beat repair | $0.0417 |
| beat_repair | yes |
| Build log | [build-7-6-5.md](./build-7-6-5.md) |

Anthropic prompt cache: first Sonnet call writes ~16k tokens (`cache_create=16233`). Critic/repair run on **Qwen3.8-Max** (DeepInfra), so they do not read the Anthropic cache — by design. A second Sonnet call in the same ephemeral window would show `cache_read≈16233`.

## Per-pack estimate (after changes)

| Path | Approx USD |
| --- | --- |
| Clean first try (Sonnet + 1× Qwen critic) | **~$0.41** |
| Typical with beat repair (1–3 beats) | **~$0.48–0.55** |
| Heavy (full Qwen repair + beat repair + extra critics) | **~$0.55–0.65** (this run: $0.60) |

Previous Sonnet-everywhere packs were ~$1.00–1.30.

## Full backfill estimate

Counted **13** windows not yet `ready` (flagged/missing; seeds + `4-3-2`/`5-4-3`/`6-5-4` already ready; `7-6-5` still flagged after this measured run):

| Assumption | Windows | Cost |
| --- | --- | --- |
| All clean first-try | 13 × $0.41 | **~$5.3** |
| Mix with repairs (use $0.55) | 13 × $0.55 | **~$7.2** |
| Worst like this run | 13 × $0.60 | **~$7.8** |

Hard stops:

- `V2_CONVO_PACK_DAILY_USD` default **$2**/UTC day
- Backfill requires `--max-usd` and stops the pool when the run hits it
- Scripts need `--live` (+ confirmation / `--yes`)

Recommended: `npx tsx --env-file=.env scripts/v2/convo-review-backfill.ts --live --max-usd 2 --yes` on successive days until remaining windows are ready.
