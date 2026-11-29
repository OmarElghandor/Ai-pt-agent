/**
 * OpenAI image price tables (USD).
 * - Flat size×quality table: pre-run estimates (admin confirm buttons).
 * - Token rates: post-run accounting from the API `usage` block.
 */

export type ImageQuality = 'low' | 'medium' | 'high';
export type ImageSizeKey = '1024x1024' | '1536x1024' | '1024x1536';

/** model → size → quality → USD per image (pre-run estimate only) */
export const IMAGE_PRICE_USD: Record<
  string,
  Partial<Record<ImageSizeKey, Partial<Record<ImageQuality, number>>>>
> = {
  'gpt-image-2.5-flare-2026-09-08': {
    '1024x1024': { low: 0.011, medium: 0.042, high: 0.167 },
    '1536x1024': { low: 0.016, medium: 0.063, high: 0.25 },
    '1024x1536': { low: 0.016, medium: 0.063, high: 0.25 },
  },
  'gpt-image-2.5-flare': {
    '1024x1024': { low: 0.011, medium: 0.042, high: 0.167 },
    '1536x1024': { low: 0.016, medium: 0.063, high: 0.25 },
    '1024x1536': { low: 0.016, medium: 0.063, high: 0.25 },
  },
  'gpt-image-1': {
    '1024x1024': { low: 0.011, medium: 0.042, high: 0.167 },
    '1536x1024': { low: 0.016, medium: 0.063, high: 0.25 },
    '1024x1536': { low: 0.016, medium: 0.063, high: 0.25 },
  },
};

/**
 * Token rates USD per 1M tokens (OpenAI pricing, GPT Image 2 / 2.5 flare).
 * Batch halves these — see IMAGE_TOKEN_RATES_BATCH.
 */
export type ImageTokenRates = {
  text_input: number;
  image_input: number;
  image_output: number;
};

export const IMAGE_TOKEN_RATES: ImageTokenRates = {
  text_input: 5,
  image_input: 8,
  image_output: 30,
};

export const IMAGE_TOKEN_RATES_BATCH: ImageTokenRates = {
  text_input: 2.5,
  image_input: 4,
  image_output: 15,
};

const DEFAULT_MODEL = 'gpt-image-2.5-flare-2026-09-08';

export function imageModelId(): string {
  return process.env.OPENAI_IMAGE_MODEL?.trim() || DEFAULT_MODEL;
}

export function estimateImageCostUsd(opts: {
  model?: string;
  size: ImageSizeKey | string;
  quality: ImageQuality | string;
}): number {
  const model = opts.model || imageModelId();
  const size = opts.size as ImageSizeKey;
  const quality = opts.quality as ImageQuality;
  const byModel = IMAGE_PRICE_USD[model] ?? IMAGE_PRICE_USD[DEFAULT_MODEL];
  const bySize = byModel?.[size] ?? byModel?.['1024x1024'];
  const price = bySize?.[quality] ?? bySize?.medium ?? 0.042;
  return price;
}

/** Shape returned by OpenAI Images API `usage` (and our normalized form). */
export type ImageApiUsage = {
  input_tokens?: number;
  output_tokens?: number;
  total_tokens?: number;
  input_tokens_details?: {
    text_tokens?: number;
    image_tokens?: number;
  };
  output_tokens_details?: {
    image_tokens?: number;
  };
};

/**
 * Post-run cost from real token usage. Falls back to flat estimate when usage
 * is missing (older responses / failed parse).
 */
export function costFromUsageUsd(opts: {
  model?: string;
  usage?: ImageApiUsage | null;
  size?: ImageSizeKey | string;
  quality?: ImageQuality | string;
  batch?: boolean;
}): number {
  const usage = opts.usage;
  if (!usage) {
    if (opts.size && opts.quality) {
      return estimateImageCostUsd({
        model: opts.model,
        size: opts.size,
        quality: opts.quality,
      });
    }
    return 0;
  }

  const rates = opts.batch ? IMAGE_TOKEN_RATES_BATCH : IMAGE_TOKEN_RATES;
  const textIn =
    usage.input_tokens_details?.text_tokens ??
    Math.max(
      0,
      (usage.input_tokens ?? 0) -
        (usage.input_tokens_details?.image_tokens ?? 0),
    );
  const imageIn = usage.input_tokens_details?.image_tokens ?? 0;
  const imageOut =
    usage.output_tokens_details?.image_tokens ?? usage.output_tokens ?? 0;

  // If details are absent but totals exist, treat all input as image+text split
  // unknown → bill remaining input as image input (conservative).
  let textTokens = textIn;
  let imageInTokens = imageIn;
  if (
    !usage.input_tokens_details &&
    typeof usage.input_tokens === 'number' &&
    usage.input_tokens > 0
  ) {
    textTokens = 0;
    imageInTokens = usage.input_tokens;
  }

  const usd =
    (textTokens / 1_000_000) * rates.text_input +
    (imageInTokens / 1_000_000) * rates.image_input +
    (imageOut / 1_000_000) * rates.image_output;

  return Math.round(usd * 10_000) / 10_000;
}

/** Split helpers for admin cost rollups. */
export function splitUsageCostUsd(
  usage: ImageApiUsage | null | undefined,
  opts?: { batch?: boolean },
): { refs_usd: number; output_usd: number; text_usd: number } {
  if (!usage) return { refs_usd: 0, output_usd: 0, text_usd: 0 };
  const rates = opts?.batch ? IMAGE_TOKEN_RATES_BATCH : IMAGE_TOKEN_RATES;
  const textIn = usage.input_tokens_details?.text_tokens ?? 0;
  const imageIn =
    usage.input_tokens_details?.image_tokens ??
    (!usage.input_tokens_details ? (usage.input_tokens ?? 0) : 0);
  const imageOut =
    usage.output_tokens_details?.image_tokens ?? usage.output_tokens ?? 0;
  return {
    text_usd: Math.round((textIn / 1_000_000) * rates.text_input * 10_000) / 10_000,
    refs_usd:
      Math.round((imageIn / 1_000_000) * rates.image_input * 10_000) / 10_000,
    output_usd:
      Math.round((imageOut / 1_000_000) * rates.image_output * 10_000) / 10_000,
  };
}
