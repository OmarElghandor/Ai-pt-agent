/**
 * Shared model resolution, live gate, and daily spend cap for convo-review packs.
 * Sonnet = first generation only. Critic + repair default to Qwen3.8-Max.
 */
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2ConvoReviewPackModel } from '@/lib/v2/mongo/models';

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

export type ConvoModelRole = 'pack' | 'critic' | 'repair';

export class ConvoPackLiveRequiredError extends Error {
  constructor(reason: string) {
    super(
      `convo-review paid call blocked (${reason}). Pass --live (sets V2_CONVO_LIVE=1) after confirming cost.`,
    );
    this.name = 'ConvoPackLiveRequiredError';
  }
}

export class ConvoPackSpendCapError extends Error {
  readonly todayUsd: number;
  readonly capUsd: number;
  constructor(todayUsd: number, capUsd: number, detail?: string) {
    super(
      `[convo-review:spend-cap] today $${todayUsd.toFixed(4)} ≥ cap $${capUsd.toFixed(2)}${detail ? ` · ${detail}` : ''}`,
    );
    this.name = 'ConvoPackSpendCapError';
    this.todayUsd = todayUsd;
    this.capUsd = capUsd;
  }
}

/** In-process spend for the current build (not yet flushed to Mongo). */
let sessionSpendUsd = 0;
/** Optional per-run max (backfill --max-usd). */
let runMaxUsd: number | null = null;
let runSpendUsd = 0;

export function resetConvoPackSpendSession(): void {
  sessionSpendUsd = 0;
}

export function getConvoPackSessionSpendUsd(): number {
  return sessionSpendUsd;
}

export function addConvoPackSessionSpend(usd: number): void {
  const n = Number.isFinite(usd) ? Math.max(0, usd) : 0;
  sessionSpendUsd += n;
  runSpendUsd += n;
}

export function setConvoPackRunMaxUsd(max: number | null): void {
  runMaxUsd = max != null && Number.isFinite(max) ? max : null;
  runSpendUsd = 0;
}

export function getConvoPackRunSpendUsd(): number {
  return runSpendUsd;
}

export function isConvoPackLiveAllowed(): boolean {
  const v = process.env.V2_CONVO_LIVE?.trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'yes';
}

export function assertConvoPackLiveAllowed(reason: string): void {
  if (!isConvoPackLiveAllowed()) {
    throw new ConvoPackLiveRequiredError(reason);
  }
}

export function convoPackDailyCapUsd(): number {
  const raw = process.env.V2_CONVO_PACK_DAILY_USD?.trim();
  if (!raw) return 2;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : 2;
}

function startOfUtcDay(d = new Date()): Date {
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
}

/** Sum build_cost_usd for packs touched today (UTC). */
export async function sumTodayConvoPackSpendUsd(): Promise<number> {
  if (!mongoConfigured()) return sessionSpendUsd;
  await connectMongo();
  const since = startOfUtcDay();
  const rows = await V2ConvoReviewPackModel()
    .find({
      $or: [{ updatedAt: { $gte: since } }, { createdAt: { $gte: since } }],
      build_cost_usd: { $gt: 0 },
    })
    .select({ build_cost_usd: 1 })
    .lean();
  let sum = 0;
  for (const r of rows) {
    const c = Number((r as { build_cost_usd?: number }).build_cost_usd ?? 0);
    if (Number.isFinite(c)) sum += c;
  }
  return sum;
}

/**
 * Gate before a paid pack/critic/repair call.
 * Uses Mongo today's spend + in-process session + optional run max.
 */
export async function assertConvoPackSpendAllowed(opts?: {
  estimateUsd?: number;
  label?: string;
}): Promise<void> {
  assertConvoPackLiveAllowed(opts?.label ?? 'pack-call');
  const cap = convoPackDailyCapUsd();
  const estimate = opts?.estimateUsd ?? 0.15;
  const today = await sumTodayConvoPackSpendUsd();
  const projected = today + sessionSpendUsd + estimate;
  if (projected > cap + 1e-9) {
    console.error(
      `[convo-review:spend-cap] blocking ${opts?.label ?? 'call'} · today=${today.toFixed(4)} session=${sessionSpendUsd.toFixed(4)} est=${estimate} cap=${cap}`,
    );
    throw new ConvoPackSpendCapError(today + sessionSpendUsd, cap, opts?.label);
  }
  if (runMaxUsd != null && runSpendUsd + estimate > runMaxUsd + 1e-9) {
    console.error(
      `[convo-review:spend-cap] run max blocking ${opts?.label ?? 'call'} · run=${runSpendUsd.toFixed(4)} max=${runMaxUsd}`,
    );
    throw new ConvoPackSpendCapError(runSpendUsd, runMaxUsd, `run:${opts?.label}`);
  }
}

function parseProviderModel(
  raw: string | undefined,
  fallback: { provider: string; model: string },
): { provider: string; model: string } {
  const v = raw?.trim();
  if (!v) return fallback;
  const colon = v.indexOf(':');
  if (colon > 0) {
    return { provider: v.slice(0, colon), model: v.slice(colon + 1) };
  }
  if (/claude|sonnet|haiku|opus/i.test(v)) {
    return { provider: 'anthropic', model: v };
  }
  if (/^Qwen\//i.test(v) || /qwen/i.test(v)) {
    return { provider: 'openai-compatible', model: v };
  }
  return { provider: 'openai-compatible', model: v };
}

/** First generation only — Anthropic Sonnet by default (never openai-compatible:anthropic). */
export function resolveConvoPackModel(): { provider: string; model: string } {
  const resolved = parseProviderModel(process.env.V2_CONVO_PACK_MODEL, {
    provider: 'anthropic',
    model: 'claude-sonnet-5-5',
  });
  // Force Anthropic direct so prompt cache_control works.
  if (
    resolved.provider === 'openai-compatible' &&
    /claude|sonnet|anthropic/i.test(resolved.model)
  ) {
    const model = resolved.model.replace(/^anthropic\//i, '');
    return { provider: 'anthropic', model };
  }
  return resolved;
}

export function resolveConvoCriticModel(): { provider: string; model: string } {
  return parseProviderModel(process.env.V2_CONVO_CRITIC_MODEL, {
    provider: 'openai-compatible',
    model: 'Qwen/Qwen3.8-Max',
  });
}

export function resolveConvoRepairModel(): { provider: string; model: string } {
  return parseProviderModel(process.env.V2_CONVO_REPAIR_MODEL, {
    provider: 'openai-compatible',
    model: 'Qwen/Qwen3.8-Max',
  });
}

export function resolveConvoModel(
  role: ConvoModelRole,
): { provider: string; model: string } {
  if (role === 'critic') return resolveConvoCriticModel();
  if (role === 'repair') return resolveConvoRepairModel();
  return resolveConvoPackModel();
}

/** Rough pre-call estimates for the spend gate. */
export function estimateCallUsd(role: ConvoModelRole): number {
  if (role === 'pack') return 0.85;
  if (role === 'critic') return 0.08;
  return 0.12;
}
