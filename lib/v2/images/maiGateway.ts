/**
 * Thin Vercel AI Gateway adapter for MAI image generation.
 * prompt + optional reference + size → image bytes + cost + latency.
 */
import { generateImage } from 'ai';
import {
  MAI_DEFAULT_MODEL,
  MAI_TOKEN_RATES,
  imageModelId,
  isMaiImageModel,
} from './pricing';

export { MAI_DEFAULT_MODEL, MAI_TOKEN_RATES, isMaiImageModel };

export type MaiImageSize = `${number}x${number}`;

export type MaiGenerateOpts = {
  prompt: string;
  /** Optional reference image(s) — object style anchor, etc. */
  references?: Array<Buffer | Uint8Array>;
  size?: MaiImageSize;
  model?: string;
  /** Default 0 — do not auto-retry failed provider calls. */
  maxRetries?: number;
};

export type MaiGenerateResult = {
  buffer: Buffer;
  mediaType: string;
  model: string;
  size: MaiImageSize | null;
  latency_ms: number;
  cost_usd: number;
  cost_source: 'gateway' | 'tokens' | 'unknown';
  usage: {
    input_tokens?: number;
    output_tokens?: number;
    total_tokens?: number;
  };
  provider_metadata: unknown;
  warnings: unknown[];
};

function gatewayApiKey(): string {
  const key = process.env.AI_GATEWAY_API_KEY?.trim();
  if (!key) {
    throw new Error(
      'AI_GATEWAY_API_KEY is not set (required for MAI via Vercel AI Gateway)',
    );
  }
  return key;
}

/** @deprecated Prefer imageModelId() — kept for spike / level env naming. */
export function levelImageModel(): string {
  return (
    process.env.LEVEL_IMAGE_MODEL?.trim() ||
    process.env.IMAGE_MODEL?.trim() ||
    imageModelId()
  );
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && !Number.isNaN(Number(value))) {
    return Number(value);
  }
  return undefined;
}

/** Prefer gateway-reported cost; else tokens × published rates. */
export function costFromMaiResult(opts: {
  providerMetadata: unknown;
  usage: {
    inputTokens?: number | null;
    outputTokens?: number | null;
    totalTokens?: number | null;
  };
}): { cost_usd: number; cost_source: MaiGenerateResult['cost_source'] } {
  const meta =
    opts.providerMetadata && typeof opts.providerMetadata === 'object'
      ? (opts.providerMetadata as Record<string, unknown>)
      : null;
  const gateway =
    meta && typeof meta.gateway === 'object' && meta.gateway
      ? (meta.gateway as Record<string, unknown>)
      : null;

  if (gateway) {
    for (const key of [
      'cost',
      'gatewayCost',
      'inferenceCost',
      'marketCost',
    ] as const) {
      const n = asNumber(gateway[key]);
      if (n != null && n >= 0) {
        return { cost_usd: round6(n), cost_source: 'gateway' };
      }
    }
  }

  const input = opts.usage.inputTokens ?? 0;
  const output = opts.usage.outputTokens ?? 0;
  if (input > 0 || output > 0) {
    const cost =
      (input / 1_000_000) * MAI_TOKEN_RATES.input_per_m +
      (output / 1_000_000) * MAI_TOKEN_RATES.output_per_m;
    return { cost_usd: round6(cost), cost_source: 'tokens' };
  }

  return { cost_usd: 0, cost_source: 'unknown' };
}

function round6(n: number): number {
  return Math.round(n * 1_000_000) / 1_000_000;
}

/**
 * Generate one image through Vercel AI Gateway (MAI by default).
 * Does not upload or write Mongo — caller owns persistence.
 */
export async function generateMaiImage(
  opts: MaiGenerateOpts,
): Promise<MaiGenerateResult> {
  gatewayApiKey(); // fail fast if missing
  const model = opts.model?.trim() || imageModelId();
  const size = opts.size ?? '1024x1024';
  const started = Date.now();

  const prompt =
    opts.references?.length
      ? {
          text: opts.prompt,
          images: opts.references.map((r) =>
            Buffer.isBuffer(r) ? r : Buffer.from(r),
          ),
        }
      : opts.prompt;

  const result = await generateImage({
    model,
    prompt,
    size,
    maxRetries: opts.maxRetries ?? 0,
  });

  const latency_ms = Date.now() - started;
  const usage = {
    input_tokens: result.usage?.inputTokens ?? undefined,
    output_tokens: result.usage?.outputTokens ?? undefined,
    total_tokens: result.usage?.totalTokens ?? undefined,
  };
  const { cost_usd, cost_source } = costFromMaiResult({
    providerMetadata: result.providerMetadata,
    usage: {
      inputTokens: result.usage?.inputTokens,
      outputTokens: result.usage?.outputTokens,
      totalTokens: result.usage?.totalTokens,
    },
  });

  const file = result.image;
  const uint8 = file.uint8Array;
  const buffer = Buffer.from(uint8);

  return {
    buffer,
    mediaType: file.mediaType || 'image/png',
    model,
    size,
    latency_ms,
    cost_usd,
    cost_source,
    usage,
    provider_metadata: result.providerMetadata,
    warnings: result.warnings ?? [],
  };
}

/** True when the error looks like the model rejected a reference image. */
export function isReferenceRejectedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = msg.toLowerCase();
  return (
    /reference|ref(erence)?\s*image|input.?image|edit|image.?input|unsupported.*(image|file|ref)/i.test(
      lower,
    ) || /invalid.*(image|file|reference)/i.test(lower)
  );
}
