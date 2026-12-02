# DeepInfra free-chat caching (probe note, 2026-12-01)

## What we send / read

- Request: `providerOptions.deepinfra.prompt_cache_key = v2-chat-${sessionId}` on DeepInfra turns ([`lib/v2/chat/stream.ts`](../../../lib/v2/chat/stream.ts)).
- Usage: [`extractUsageTokenCounts`](../../../lib/v2/chat/usageTokens.ts) reads `inputTokenDetails.cacheReadTokens`, legacy `cachedInputTokens`, and raw `prompt_tokens_details.cached_tokens`.
- UI: shows `cached` only when the value is non-null; otherwise prints `uncached = input − 0`.

## Finding

Caching metrics plumbing is correct. When the provider omits cache-read fields, the panel correctly shows uncached-only. Acceptance runs sometimes report `cached_in > 0` (prefix reuse), sometimes `—`. Teach/lesson trailers are ephemeral user messages after history, so more of the prompt changes per turn than a pure system-prefix cache would — that reduces hit rate but is intentional for §3.2c instructions.

No extra DeepInfra request option was missing beyond `prompt_cache_key`. Anthropic-style `cache_control` blocks are not used on this path (chat is DeepInfra Qwen by default).
