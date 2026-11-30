# DeepInfra Qwen chat instruct models (excl. 7B, embedding/ASR/TTS)

Queried from DeepInfra OpenAI models API. Prices USD / MTok.

| model | input | output | tags |
| --- | ---: | ---: | --- |
| `Qwen/Qwen3-32B` | 0.08 | 0.28 | chat, reasoning_effort, reasoning |
| `Qwen/Qwen3-235B-A22B-Instruct-2507` | 0.09 | 0.55 | chat, reasoning_effort |
| `Qwen/Qwen3-Next-80B-A3B-Instruct` | 0.09 | 1.1 | chat, reasoning_effort |
| `Qwen/Qwen3.5-9B` | 0.1 | 0.15 | chat, vlm, vision, reasoning_effort, reasoning |
| `Qwen/Qwen3.6-35B-A3B` | 0.1 | 0.95 | chat, vlm, vision, prompt_cache, reasoning_effort, reasoning |
| `Qwen/Qwen3.8-Flash` | 0.113 | 0.382 | chat, prompt_cache, reasoning_effort |
| `Qwen/Qwen3-14B` | 0.12000000000000001 | 0.24000000000000002 | chat, reasoning_effort, reasoning |
| `Qwen/Qwen3-30B-A3B` | 0.12000000000000001 | 0.5 | chat, reasoning_effort, reasoning |
| `Qwen/Qwen3.5-35B-A3B` | 0.14 | 1.0 | chat, vlm, vision, prompt_cache, reasoning_effort, reasoning |
| `Qwen/Qwen3-VL-30B-A3B-Instruct` | 0.15 | 0.6 | chat, vlm, vision, reasoning_effort |
| `Qwen/Qwen3-VL-235B-A22B-Instruct` | 0.2 | 0.8799999999999999 | chat, vlm, vision, prompt_cache, reasoning_effort |
| `Qwen/Qwen3.8-27B` | 0.2 | 2.5 | chat, vlm, vision, prompt_cache, reasoning_effort, reasoning |
| `Qwen/Qwen3.5-27B` | 0.26 | 2.5999999999999996 | chat, vlm, vision, reasoning_effort, reasoning |
| `Qwen/Qwen3-Coder-480B-A35B-Instruct-Turbo` | 0.3 | 1.0 | chat, prompt_cache |
| `Qwen/Qwen3.6-27B` | 0.32 | 3.2 | chat, vlm, vision, reasoning_effort, reasoning |
| `Qwen/Qwen2.5-72B-Instruct` | 0.36 | 0.4 | chat |
| `Qwen/Qwen3.5-397B-A17B` | 0.45 | 2.9999999999999996 | chat, vlm, vision, prompt_cache, reasoning_effort, reasoning |
| `Qwen/Qwen4-Max` | 1.4129999999999998 | 4.24 | chat, vlm, vision, prompt_cache, reasoning |
| `Qwen/Qwen3.8-Max` | 1.6500000000000001 | 4.9510000000000005 | chat, prompt_cache, reasoning_effort |
| `Qwen/Qwen3.7-Max` | 2.5 | 7.5 | chat, prompt_cache, reasoning_effort |

## A/B lock (dialogue 6)

- strongest affordable instruct: `Qwen/Qwen3-235B-A22B-Instruct-2507` ($0.09 / $0.55)
- mid MoE ~35B-A3B: `Qwen/Qwen3.5-35B-A3B` ($0.14 / $1.00)
- ~27–32B dense: `Qwen/Qwen3-32B` ($0.08 / $0.28)
- fixed correct/hint/translate: `Qwen/Qwen3.5-35B-A3B`
- excluded: Qwen2.5-7B*, thinking-only Max SKUs as chat turn default
