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
 * Missing model, or cached tokens with no cached_input price → null ("cost unknown").
 * Never guesses.
 */
export function sessionCostUsd(
  modelId: string,
  usage: UsageForSessionCost,
  table: SessionPriceTable = loadSessionPrices(),
): number | null {
  const row = table.models[modelId];
  if (!row) return null;
  const cachedIn = usage.cached_input_tokens ?? 0;
  if (cachedIn > 0 && row.cached_input == null) return null;
  const input = usage.input_tokens ?? 0;
  const output = usage.output_tokens ?? 0;
  const uncached = Math.max(0, input - cachedIn);
  const cachedRate = row.cached_input ?? 0;
  return (
    (uncached / 1_000_000) * row.input +
    (cachedIn / 1_000_000) * cachedRate +
    (output / 1_000_000) * row.output
  );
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
