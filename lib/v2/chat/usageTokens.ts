/**
 * Extract input / cache token counts from AI SDK LanguageModelUsage.
 * DeepInfra reports hits as prompt_tokens_details.cached_tokens; the SDK
 * maps that to inputTokenDetails.cacheReadTokens.
 */
export function extractUsageTokenCounts(usage: unknown): {
  inputTokens: number | null;
  cachedInputTokens: number | null;
  uncachedInputTokens: number | null;
  outputTokens: number | null;
} {
  const u = usage as {
    inputTokens?: number;
    outputTokens?: number;
    cachedInputTokens?: number;
    inputTokenDetails?: {
      cacheReadTokens?: number;
      noCacheTokens?: number;
    };
    raw?: {
      prompt_tokens_details?: { cached_tokens?: number };
      prompt_tokens?: number;
    };
  } | null | undefined;

  if (!u) {
    return {
      inputTokens: null,
      cachedInputTokens: null,
      uncachedInputTokens: null,
      outputTokens: null,
    };
  }

  const inputTokens =
    typeof u.inputTokens === 'number'
      ? u.inputTokens
      : typeof u.raw?.prompt_tokens === 'number'
        ? u.raw.prompt_tokens
        : null;

  const fromDetails = u.inputTokenDetails?.cacheReadTokens;
  const fromLegacy = u.cachedInputTokens;
  const fromRaw = u.raw?.prompt_tokens_details?.cached_tokens;
  const cachedInput =
    typeof fromDetails === 'number'
      ? fromDetails
      : typeof fromLegacy === 'number'
        ? fromLegacy
        : typeof fromRaw === 'number'
          ? fromRaw
          : null;

  const fromNoCache = u.inputTokenDetails?.noCacheTokens;
  const uncachedInput =
    typeof fromNoCache === 'number'
      ? fromNoCache
      : inputTokens != null
        ? Math.max(0, inputTokens - (cachedInput ?? 0))
        : null;

  const outputTokens =
    typeof u.outputTokens === 'number' ? u.outputTokens : null;

  return {
    inputTokens,
    cachedInputTokens: cachedInput,
    uncachedInputTokens: uncachedInput,
    outputTokens,
  };
}
