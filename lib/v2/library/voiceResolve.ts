/**
 * Resolve library cast keys → ElevenLabs voice ids from env only (14d / catalog epic).
 * Empty env = missing status; never throws.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';

export type VoiceMeta = {
  key: string;
  who?: string;
  gender?: 'm' | 'f';
  role?: string;
  age_feel?: string;
  env_key: string;
  accent?: string;
  stability?: unknown;
  similarity?: unknown;
  style?: unknown;
  approved?: boolean;
  kind: 'cast' | 'pool' | 'narrator' | 'learner' | 'learner_f';
};

export type ResolvedVoice = {
  key: string;
  envKey: string;
  status: 'set' | 'missing';
  voiceId: string | null;
  settings: {
    stability?: unknown;
    similarity?: unknown;
    style?: unknown;
  };
  meta: VoiceMeta;
};

let cachedMeta: VoiceMeta[] | null = null;

function defaultEnvKey(key: string): string {
  return `LIBRARY_VOICE_${key.toUpperCase()}`;
}

function kindFromRole(
  role: string | undefined,
  key: string,
  fromPool: boolean,
): VoiceMeta['kind'] {
  if (fromPool || role === 'pool' || key.startsWith('pool_')) return 'pool';
  if (role === 'narrator' || key === 'narrator') return 'narrator';
  if (role === 'learner_f' || key === 'learner_f') return 'learner_f';
  if (role === 'learner' || key === 'yassin') return 'learner';
  return 'cast';
}

export function loadVoiceMetaFromDisk(
  root = process.cwd(),
): VoiceMeta[] {
  if (cachedMeta) return cachedMeta;
  const raw = JSON.parse(
    readFileSync(path.join(root, 'content/v2/library/voices.json'), 'utf8'),
  ) as {
    cast: Array<Record<string, unknown>>;
    pool: Array<Record<string, unknown>>;
  };
  const mapOne = (
    v: Record<string, unknown>,
    fromPool: boolean,
  ): VoiceMeta => {
    const key = String(v.key);
    const role = v.role ? String(v.role) : undefined;
    return {
      key,
      who: v.who != null ? String(v.who) : undefined,
      gender: v.gender === 'm' || v.gender === 'f' ? v.gender : undefined,
      role,
      age_feel: v.age_feel != null ? String(v.age_feel) : undefined,
      env_key:
        v.env_key != null ? String(v.env_key) : defaultEnvKey(key),
      accent: v.accent != null ? String(v.accent) : undefined,
      stability: v.stability,
      similarity: v.similarity,
      style: v.style,
      approved: Boolean(v.approved),
      kind: kindFromRole(role, key, fromPool),
    };
  };
  cachedMeta = [
    ...(raw.cast ?? []).map((v) => mapOne(v, false)),
    ...(raw.pool ?? []).map((v) => mapOne(v, true)),
  ];
  return cachedMeta;
}

/** Test seam: clear disk cache. */
export function clearVoiceMetaCache(): void {
  cachedMeta = null;
}

export function readEnvVoiceId(
  envKey: string,
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  const v = env[envKey];
  if (v == null || !String(v).trim()) return null;
  return String(v).trim();
}

export function resolveVoice(
  key: string,
  opts?: { env?: NodeJS.ProcessEnv; meta?: VoiceMeta[] },
): ResolvedVoice {
  const metaList = opts?.meta ?? loadVoiceMetaFromDisk();
  const meta = metaList.find((m) => m.key === key);
  const envKey = meta?.env_key ?? defaultEnvKey(key);
  const voiceId = readEnvVoiceId(envKey, opts?.env ?? process.env);
  const fallbackMeta: VoiceMeta = meta ?? {
    key,
    env_key: envKey,
    kind: kindFromRole(undefined, key, key.startsWith('pool_')),
  };
  return {
    key,
    envKey,
    status: voiceId ? 'set' : 'missing',
    voiceId,
    settings: {
      stability: fallbackMeta.stability,
      similarity: fallbackMeta.similarity,
      style: fallbackMeta.style,
    },
    meta: fallbackMeta,
  };
}

export function resolveAllVoices(
  opts?: { env?: NodeJS.ProcessEnv; meta?: VoiceMeta[] },
): ResolvedVoice[] {
  const metaList = opts?.meta ?? loadVoiceMetaFromDisk();
  return metaList.map((m) => resolveVoice(m.key, opts));
}

/** Male learner = yassin; female profile = learner_f. */
export function resolveLearnerVoiceKey(
  profileGender: 'm' | 'f' | null | undefined,
): 'yassin' | 'learner_f' {
  return profileGender === 'f' ? 'learner_f' : 'yassin';
}

export function assertCastVoices(
  castKeys: string[],
  opts?: { env?: NodeJS.ProcessEnv; meta?: VoiceMeta[] },
): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
  for (const key of castKeys) {
    const r = resolveVoice(key, opts);
    if (r.status === 'missing') missing.push(key);
  }
  return { ok: missing.length === 0, missing };
}

/**
 * Assign pool voices for one-off roles. Each pool key at most once per episode.
 * Throws a clear Error if not enough pool voices of the needed gender.
 */
export function assignPoolVoices(
  needed: { gender: 'm' | 'f'; slot: string }[],
  opts?: { env?: NodeJS.ProcessEnv; meta?: VoiceMeta[]; requireSet?: boolean },
): Record<string, string> {
  const metaList = opts?.meta ?? loadVoiceMetaFromDisk();
  const used = new Set<string>();
  const out: Record<string, string> = {};
  for (const need of needed) {
    const candidates = metaList.filter(
      (m) =>
        m.kind === 'pool' &&
        m.gender === need.gender &&
        !used.has(m.key) &&
        (!opts?.requireSet || resolveVoice(m.key, opts).status === 'set'),
    );
    if (!candidates.length) {
      throw new Error(
        `no free pool_${need.gender} voice for slot ${need.slot}`,
      );
    }
    const pick = candidates[0]!;
    used.add(pick.key);
    out[need.slot] = pick.key;
  }
  return out;
}

/** TTS globals from env (never from content placeholders). */
export function resolveLibraryTtsSettings(
  env: NodeJS.ProcessEnv = process.env,
): {
  apiKey: string | null;
  model: string | null;
  outputFormat: string;
  monthlyCharLimit: number;
  speedByLevel: Record<number, number>;
  scriptModel: string | null;
  tokensModel: string | null;
} {
  const speed = (n: number, fallback: number) => {
    const raw = env[`LIBRARY_SPEED_L${n}`];
    const v = raw != null && raw !== '' ? Number(raw) : fallback;
    return Number.isFinite(v) ? v : fallback;
  };
  const limitRaw = env.LIBRARY_TTS_MONTHLY_CHAR_LIMIT;
  return {
    apiKey: env.ELEVENLABS_API_KEY?.trim() || null,
    model: env.LIBRARY_TTS_MODEL?.trim() || null,
    outputFormat: env.LIBRARY_TTS_OUTPUT_FORMAT?.trim() || 'mp3_44100_128',
    monthlyCharLimit:
      limitRaw && Number.isFinite(Number(limitRaw))
        ? Number(limitRaw)
        : 200000,
    speedByLevel: {
      1: speed(1, 0.85),
      2: speed(2, 0.9),
      3: speed(3, 0.95),
      4: speed(4, 1),
      5: speed(5, 1),
    },
    scriptModel: env.LIBRARY_SCRIPT_MODEL?.trim() || null,
    tokensModel: env.LIBRARY_TOKENS_MODEL?.trim() || null,
  };
}

export function speedForLevel(
  level: number,
  env: NodeJS.ProcessEnv = process.env,
): number {
  const s = resolveLibraryTtsSettings(env).speedByLevel;
  return s[level] ?? s[3] ?? 1;
}
