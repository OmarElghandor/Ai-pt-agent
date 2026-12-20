import { readFileSync } from 'node:fs';
import path from 'node:path';

export type ModelPriceRow = {
  input: number;
  output: number;
  cached_input?: number;
};

export type SessionPriceTable = {
  date: string;
  source: string;
  models: Record<string, ModelPriceRow>;
  tts?: { azure_pt?: number };
};

export type UsageForSessionCost = {
  input_tokens?: number | null;
  output_tokens?: number | null;
  cached_input_tokens?: number | null;
};

export type SessionCostResult = {
  usd: number | null;
  warnings: string[];
};

const PRICES_PATH = path.join(
  process.cwd(),
  'content',
  'v2',
  'session',
  'prices.json',
);

let cached: SessionPriceTable | null = null;

export function loadSessionPrices(opts?: { fresh?: boolean }): SessionPriceTable {
  if (cached && !opts?.fresh) return cached;
  cached = JSON.parse(readFileSync(PRICES_PATH, 'utf8')) as SessionPriceTable;
  return cached;
}

export function clearSessionPricesCache(): void {
  cached = null;
}

/**
 * Cost from real usage × prices.json.
 * Missing model → null ("cost unknown").
 * Cached tokens with no cached_input price use the input price and warn
 * `cached_price_missing` (26b H1).
 */
export function sessionCostDetails(
  modelId: string,
  usage: UsageForSessionCost,
  table: SessionPriceTable = loadSessionPrices(),
): SessionCostResult {
  const row = table.models[modelId];
  if (!row) return { usd: null, warnings: [] };
  const cachedIn = usage.cached_input_tokens ?? 0;
  const warnings: string[] = [];
  let cachedRate = row.cached_input;
  if (cachedIn > 0 && cachedRate == null) {
    cachedRate = row.input;
    warnings.push('cached_price_missing');
  }
  const input = usage.input_tokens ?? 0;
  const output = usage.output_tokens ?? 0;
  const uncached = Math.max(0, input - cachedIn);
  const usd =
    (uncached / 1_000_000) * row.input +
    (cachedIn / 1_000_000) * (cachedRate ?? 0) +
    (output / 1_000_000) * row.output;
  return { usd, warnings };
}

export function sessionCostUsd(
  modelId: string,
  usage: UsageForSessionCost,
  table: SessionPriceTable = loadSessionPrices(),
): number | null {
  return sessionCostDetails(modelId, usage, table).usd;
}

export function formatSessionCost(usd: number | null): string {
  if (usd == null) return 'cost unknown';
  return `$${usd.toFixed(6)}`;
}

/** TTS estimate: character count × price per 1M characters. Missing price → null. */
export function sessionTtsEstimateUsd(
  characters: number,
  table: SessionPriceTable = loadSessionPrices(),
): number | null {
  const price = table.tts?.azure_pt;
  if (price == null) return null;
  return (characters / 1_000_000) * price;
}

export function missingPriceModels(
  modelIds: string[],
  table: SessionPriceTable = loadSessionPrices(),
): string[] {
  const missing: string[] = [];
  for (const id of modelIds) {
    const key = id.trim();
    if (!key) continue;
    if (!table.models[key] && !missing.includes(key)) missing.push(key);
  }
  return missing;
}

export function assertPriceModels(
  modelIds: string[],
  table: SessionPriceTable = loadSessionPrices(),
): void {
  const missing = missingPriceModels(modelIds, table);
  if (missing.length === 0) return;
  throw new Error(
    `prices.json is missing model id${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}`,
  );
}
