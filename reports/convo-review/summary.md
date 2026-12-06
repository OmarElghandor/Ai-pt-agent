# Convo-review · pack mechanics + scorer (phone-ready)

## Packs (live)

| window | status | notes |
| --- | --- | --- |
| 4-3-2 | **ready** | Restored from flagged + bolo accepted on w4.s4.b14; prior body → `flagged_attempt` |
| 5-4-3 | **ready** | Restored + pay beat after «Quanto é?» (w5.s1.b7); prior → `flagged_attempt` |
| 6-5-4 | **ready** | Claude rebuild |

Ready packs are no longer overwritten by failed force rebuilds (`flagged_attempt` + keep ready).

## Build mechanics shipped

1. **Ready protection** — live row `ready|flagged|building`; failed rebuilds → `flagged_attempt`
2. **Beat-level repair** — after full repair, 1–3 failing beats get a targeted LLM replace
3. **Prompt cache** — shared cached block = rules + seed packs (byte-identical for pack/repair/critic); variable REPAIR/critic text only after
4. **Smaller JSON** — code assigns beat ids; derives comebacks map; prompt asks `{scenes,beats}` only
5. **Backfill** — concurrency 4, skip ready, reclaim stale `building`, columns include `beat_repair`

See [backfill.md](./backfill.md) when the run finishes.

## Scorer (before phone)

| Item | Status |
| --- | --- |
| temperature 0 | yes |
| `v2_score_cache` | yes |
| local near-miss before cache/LLM | yes (path order fixed) |
| bands ≥95 `correct` / 80–94 `correct_fixed` | yes |
| mistakes ×2 identical scores | **yes** (28/28) |

### Mistakes [6,5,4] path timing (run b, warm cache)

| path | n | p50 ms | p95 ms |
| --- | --- | --- | --- |
| overall | 28 | 0 | 66 |
| exact | 15 | 0 | 0 |
| local | 2 | 61 | 66 |
| cache | 9 | 54 | 69 |
| unclear | 2 | 0 | 1 |

Run a (cold LLM): llm p50 ≈ 3.6s, p95 ≈ 6.2s. Reports: [run-w654-mistakes-a.md](./run-w654-mistakes-a.md) · [run-w654-mistakes-b.md](./run-w654-mistakes-b.md).

## Cache / cost (pack builds)

**Prompt cache fixed.** Sample from backfill (9-8-6):

| call | cache_read | cache_write |
| --- | --- | --- |
| pack (first) | 0 | 16233 |
| critic | 16233 | 0 |
| repair | 16233 | 0 |
| beat-repair | 16233 | 0 |

Per-pack cost ≈ **$1.00–1.30**. `json_chars` still ~½ of `out` on full packs; beat-repair payloads much smaller (`json_chars≈2.2k`).

Backfill stopped when Anthropic credits ran out; see [backfill.md](./backfill.md). Ready through **6-5-4** for phone.
