/**
 * Shared model resolution for convo-review pack build + critic.
 * Default: Anthropic Claude Sonnet. Live turns stay on Qwen.
 */

export type PackBuildUsage = {
  label?: string;
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
  /** Parsed JSON character length (for comparing against output_tokens). */
  json_chars?: number;
  /** Whether extended thinking was disabled on this call. */
  thinking?: 'disabled' | 'default';
  model: string;
  duration_ms: number;
  cost_usd?: number;
};

export function resolveConvoPackModel(): { provider: string; model: string } {
  const raw = process.env.V2_CONVO_PACK_MODEL?.trim();
  if (raw) {
    const colon = raw.indexOf(':');
    if (colon > 0) {
      return {
        provider: raw.slice(0, colon),
        model: raw.slice(colon + 1),
      };
    }
    // Bare model id — assume Anthropic Sonnet family if it looks like Claude
    if (/claude|sonnet|haiku|opus/i.test(raw)) {
      return { provider: 'anthropic', model: raw };
    }
    return { provider: 'kimi', model: raw };
  }
  return { provider: 'anthropic', model: 'claude-sonnet-5-5' };
}
