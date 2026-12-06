# Convo-review backfill

Model: `anthropic:claude-sonnet-5-5` · concurrency=4

Stopped mid-run when Anthropic credit balance hit zero. Prompt cache **working** (`cache_read=16233` on critic/repair after first pack write).

## Table

| window | status | cost | ms | first-try fatals | beat_repair |
| --- | --- | --- | --- | --- | --- |
| 1 | existing | — | — | — | — |
| 2-1 | existing | — | — | — | — |
| 3-2-1 | existing | — | — | — | — |
| 4-3-2 | existing (restored ready) | — | — | — | — |
| 5-4-3 | existing (restored ready) | — | — | — | — |
| 6-5-4 | existing | 1.0089 | — | — | — |
| 8-6-5 | flagged (cleared stuck building) | — | — | credit abort | — |
| 9-8-6 | flagged | 1.0397 | 340161 | (see build log) | yes |
| 10-9-8 | flagged | 1.3074 | 445965 | (see build log) | yes |
| 11-10-9 | flagged | 1.0786 | 345084 | (see build log) | yes |
| 12-11-10 | flagged | 0.9986 | 359552 | (see build log) | no |
| 13-12-11 … | aborted | — | — | Anthropic credit too low | — |

## Prompt cache (sample from 9-8-6 / 10-9-8)

| call | cache_read | cache_write | notes |
| --- | --- | --- | --- |
| convo-review-pack (first) | 0 | 16233 | writes shared rules+seeds |
| convo-review-critic | 16233 | 0 | hit |
| convo-review-repair | 16233 | 0 | hit |
| convo-review-beat-repair | 16233 | 0 | hit |

Per-pack cost after cache ≈ **$1.00–1.30** (was ~$1.00 with no reads; reads cut repeat system tokens).

## json_chars vs out

Example pack=9-8-6: `json_chars=18421` vs `out=49025` (~2.7×). Beat-repair call: `json_chars=2227` vs `out=3305`.
