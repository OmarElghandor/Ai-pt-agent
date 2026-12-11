/**
 * Image pricing (USD) — MAI-Image-2.7-Flash only (Vercel AI Gateway).
 * - Flat table: pre-run estimates (admin confirm buttons).
 * - Token rates: post-run accounting from usage when gateway cost is absent.
 */

export type ImageQuality = 'low' | 'medium' | 'high';
export type ImageSizeKey = '1024x1024' | '1536x1024' | '1024x1536';

/** Canonical model id on Vercel AI Gateway. */
export const MAI_DEFAULT_MODEL = 'microsoft/mai-image-2.7-flash';

/** Published AI Gateway rates (USD per 1M tokens). */
export const MAI_TOKEN_RATES = {
  input_per_m: 1.75,
  output_per_m: 10,
} as const;

/** Pre-run estimate (~$0.01/image from G0 / doc 22a). */
const MAI_FLAT: Partial<Record<ImageSizeKey, Partial<Record<ImageQuality, number>>>> =
  {
    '1024x1024': { low: 0.011, medium: 0.011, high: 0.011 },
    '1536x1024': { low: 0.011, medium: 0.011, high: 0.011 },
    '1024x1536': { low: 0.011, medium: 0.011, high: 0.011 },
  };

/** model → size → quality → USD per image (pre-run estimate only) */
export const IMAGE_PRICE_USD: Record<
  string,
  Partial<Record<ImageSizeKey, Partial<Record<ImageQuality, number>>>>
> = {
  [MAI_DEFAULT_MODEL]: { ...MAI_FLAT },
  'microsoft/mai-image-2.7': { ...MAI_FLAT },
};

/**
 * Always MAI. Optional `IMAGE_MODEL` / `LEVEL_IMAGE_MODEL` may only set another
 * `microsoft/mai-image-*` id; anything else is ignored.
 */
export function imageModelId(): string {
  const raw =
    process.env.IMAGE_MODEL?.trim() ||
    process.env.LEVEL_IMAGE_MODEL?.trim() ||
    '';
  if (raw && isMaiImageModel(raw)) return raw;
  return MAI_DEFAULT_MODEL;
}

/** True for MAI / Microsoft image models (the only supported family). */
export function isMaiImageModel(model?: string | null): boolean {
  const m = (model ?? '').toLowerCase();
  if (!m) return true;
  return m.includes('mai-image') || m.startsWith('microsoft/');
}

export function estimateImageCostUsd(opts: {
  model?: string;
  size: ImageSizeKey | string;
  quality: ImageQuality | string;
}): number {
  const model = opts.model || imageModelId();
  const size = opts.size as ImageSizeKey;
  const quality = opts.quality as ImageQuality;
  const byModel = IMAGE_PRICE_USD[model] ?? IMAGE_PRICE_USD[MAI_DEFAULT_MODEL];
  const bySize = byModel?.[size] ?? byModel?.['1024x1024'];
  return bySize?.[quality] ?? bySize?.medium ?? 0.011;
}

/** Usage shape from gateway / legacy attempt records. */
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

/** @deprecated OpenAI token tables removed — MAI uses MAI_TOKEN_RATES. */
export type ImageTokenRates = {
  text_input: number;
  image_input: number;
  image_output: number;
};

/** Kept empty-ish for import compatibility; prefer MAI_TOKEN_RATES. */
export const IMAGE_TOKEN_RATES: ImageTokenRates = {
  text_input: MAI_TOKEN_RATES.input_per_m,
  image_input: MAI_TOKEN_RATES.input_per_m,
  image_output: MAI_TOKEN_RATES.output_per_m,
};

export const IMAGE_TOKEN_RATES_BATCH: ImageTokenRates = {
  ...IMAGE_TOKEN_RATES,
};

/**
 * Post-run cost from token usage. Falls back to flat estimate when usage
 * is missing.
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

  const input = usage.input_tokens ?? 0;
  const output = usage.output_tokens ?? 0;
  const usd =
    (input / 1_000_000) * MAI_TOKEN_RATES.input_per_m +
    (output / 1_000_000) * MAI_TOKEN_RATES.output_per_m;
  return Math.round(usd * 10_000) / 10_000;
}

/** Split helpers for admin cost rollups. */
export function splitUsageCostUsd(
  usage: ImageApiUsage | null | undefined,
  _opts?: { batch?: boolean; model?: string },
): { refs_usd: number; output_usd: number; text_usd: number } {
  if (!usage) return { refs_usd: 0, output_usd: 0, text_usd: 0 };
  const input = usage.input_tokens ?? 0;
  const output = usage.output_tokens ?? 0;
  return {
    text_usd: 0,
    refs_usd:
      Math.round((input / 1_000_000) * MAI_TOKEN_RATES.input_per_m * 10_000) /
      10_000,
    output_usd:
      Math.round(
        (output / 1_000_000) * MAI_TOKEN_RATES.output_per_m * 10_000,
      ) / 10_000,
  };
}
