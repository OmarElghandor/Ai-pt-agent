import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  V2LibraryBriefModel,
  V2LibraryEpisodeModel,
} from '@/lib/v2/mongo/libraryModels';
import { simpleListStatus, type SimpleListStatus } from './briefEditor';
import { assertCastVoices } from './voiceResolve';
import {
  LIBRARY_LANG,
  LIBRARY_STAGES,
  LIBRARY_TYPES,
  STAGE_BUCKETS,
  type LibraryStage,
  type LibraryType,
  type StageBucket,
} from './types';

export type EpisodeStageChip = {
  status: string;
  stale: boolean;
};

export type EpisodeListRow = {
  slug: string;
  number: number | null;
  title_tl: string | null;
  title_ar: string | null;
  intro_eg: string | null;
  type: LibraryType;
  format: string | null;
  layout: string | null;
  target_level: number;
  measured_level: number | null;
  sort_order: number;
  version: number;
  status: string;
  stages: Record<LibraryStage, EpisodeStageChip>;
  bucket: StageBucket | null;
  warnings: number;
  total_cost_usd: number;
  updated_at: string | null;
  /** Missing LIBRARY_VOICE_* keys for this cast. */
  voices_missing: string[];
  voices_status: 'all_set' | 'missing';
  /** 14h list status: مسودة / فيه درس / منشور. */
  simple_status: SimpleListStatus;
};

export type EpisodeListFilters = {
  type?: LibraryType;
  level?: number;
  bucket?: StageBucket;
  format?: string;
  voices?: 'all_set' | 'missing';
  q?: string;
};

type StageLike = { status?: string; stale?: boolean } | undefined;
type StagesLike = Partial<Record<LibraryStage, StageLike>> | undefined;

function chip(s: StageLike): EpisodeStageChip {
  return { status: s?.status ?? 'none', stale: Boolean(s?.stale) };
}

/** One bucket per episode, most advanced first (14d §2.1 filters). */
export function stageBucket(stages: StagesLike): StageBucket | null {
  const st = stages ?? {};
  if (st.publish?.status === 'published') return 'published';
  const briefOk = st.brief?.status === 'approved';
  const reviewOk = st.review?.status === 'approved';
  const audioReady = st.audio?.status === 'ready' && !st.audio?.stale;
  const voicesOk = st.voices?.status === 'ok';
  if (briefOk && reviewOk && audioReady && voicesOk) return 'ready_to_publish';
  if (reviewOk && !audioReady) return 'needs_audio';
  if (st.script?.status === 'ready' && !reviewOk) return 'needs_review';
  return null;
}

export function totalCostUsd(costs: unknown): number {
  if (!costs || typeof costs !== 'object') return 0;
  const c = costs as Record<string, unknown>;
  if (typeof c.total_usd === 'number') return c.total_usd;
  let sum = 0;
  for (const [k, v] of Object.entries(c)) {
    if (k.endsWith('_usd') && typeof v === 'number') sum += v;
  }
  return sum;
}

type EpisodeLike = {
  slug: string;
  version: number;
  status: string;
  type: LibraryType;
  format?: string | null;
  layout?: string | null;
  target_level: number;
  measured_level?: number | null;
  title_tl?: string | null;
  title_ar?: string | null;
  intro_eg?: string | null;
  sort_order: number;
  cast?: { voice_key?: string }[];
  stages?: StagesLike;
  lines?: unknown[];
  warnings?: unknown[];
  costs?: unknown;
  updatedAt?: Date | string | null;
};

export function castVoicesMissing(
  cast: { voice_key?: string }[] | undefined,
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const keys = (cast ?? [])
    .map((c) => c.voice_key)
    .filter((k): k is string => Boolean(k));
  return assertCastVoices(keys, { env }).missing;
}

export function buildEpisodeRow(
  ep: EpisodeLike,
  brief?: { number?: number; format?: string; layout?: string } | null,
  env: NodeJS.ProcessEnv = process.env,
): EpisodeListRow {
  const stages = {} as Record<LibraryStage, EpisodeStageChip>;
  for (const s of LIBRARY_STAGES) stages[s] = chip(ep.stages?.[s]);
  const voices_missing = castVoicesMissing(ep.cast, env);
  return {
    slug: ep.slug,
    number: brief?.number ?? null,
    title_tl: ep.title_tl ?? null,
    title_ar: ep.title_ar ?? null,
    intro_eg: ep.intro_eg ?? null,
    type: ep.type,
    format: ep.format ?? brief?.format ?? null,
    layout: ep.layout ?? brief?.layout ?? null,
    target_level: ep.target_level,
    measured_level: ep.measured_level ?? null,
    sort_order: ep.sort_order,
    version: ep.version,
    status: ep.status,
    stages,
    bucket: stageBucket(ep.stages),
    warnings: Array.isArray(ep.warnings) ? ep.warnings.length : 0,
    total_cost_usd: totalCostUsd(ep.costs),
    updated_at: ep.updatedAt ? new Date(ep.updatedAt).toISOString() : null,
    voices_missing,
    voices_status: voices_missing.length ? 'missing' : 'all_set',
    simple_status: simpleListStatus(ep),
  };
}

/** Level first, then the order Omar set. */
export function sortEpisodeRows(rows: EpisodeListRow[]): EpisodeListRow[] {
  return [...rows].sort(
    (a, b) =>
      a.target_level - b.target_level ||
      a.sort_order - b.sort_order ||
      a.slug.localeCompare(b.slug),
  );
}

export function filterEpisodeRows(
  rows: EpisodeListRow[],
  f: EpisodeListFilters,
): EpisodeListRow[] {
  const q = f.q?.trim().toLowerCase();
  return rows.filter((r) => {
    if (f.type && r.type !== f.type) return false;
    if (f.level && r.target_level !== f.level) return false;
    if (f.bucket && r.bucket !== f.bucket) return false;
    if (f.format && r.format !== f.format) return false;
    if (f.voices && r.voices_status !== f.voices) return false;
    if (q) {
      const hay = `${r.slug} ${r.title_ar ?? ''} ${r.title_tl ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/** Parse query-string filters; unknown values are ignored. */
export function parseEpisodeFilters(params: URLSearchParams): EpisodeListFilters {
  const out: EpisodeListFilters = {};
  const type = params.get('type');
  if (type && (LIBRARY_TYPES as readonly string[]).includes(type)) {
    out.type = type as LibraryType;
  }
  const level = Number(params.get('level'));
  if (Number.isInteger(level) && level >= 1 && level <= 5) out.level = level;
  const bucket = params.get('stage') ?? params.get('bucket');
  if (bucket && (STAGE_BUCKETS as readonly string[]).includes(bucket)) {
    out.bucket = bucket as StageBucket;
  }
  const format = params.get('format');
  if (format) out.format = format;
  const voices = params.get('voices');
  if (voices === 'all_set' || voices === 'missing') out.voices = voices;
  const q = params.get('q');
  if (q?.trim()) out.q = q.trim();
  return out;
}

/** Counts for the summary strip cards (14g §1). */
export function bucketCounts(
  rows: EpisodeListRow[],
): Record<StageBucket, number> {
  const out: Record<StageBucket, number> = {
    needs_review: 0,
    needs_audio: 0,
    ready_to_publish: 0,
    published: 0,
  };
  for (const r of rows) {
    if (r.bucket && r.bucket in out) out[r.bucket] += 1;
  }
  return out;
}

/** Latest version of each episode, joined with its brief number. */
export async function listEpisodes(
  filters: EpisodeListFilters = {},
  lang: string = LIBRARY_LANG,
): Promise<EpisodeListRow[]> {
  if (!mongoConfigured()) throw new Error('MongoDB not configured');
  await connectMongo();
  const [episodes, briefs] = await Promise.all([
    V2LibraryEpisodeModel().find({ target_lang: lang }).lean(),
    V2LibraryBriefModel()
      .find({ target_lang: lang })
      .select('slug number format layout')
      .lean(),
  ]);
  const latest = new Map<string, (typeof episodes)[number]>();
  for (const e of episodes) {
    const cur = latest.get(e.slug);
    if (!cur || e.version > cur.version) latest.set(e.slug, e);
  }
  const numberBySlug = new Map(briefs.map((b) => [b.slug, b]));
  const rows = [...latest.values()].map((e) =>
    buildEpisodeRow(
      e as unknown as EpisodeLike,
      numberBySlug.get(e.slug) as {
        number?: number;
        format?: string;
        layout?: string;
      },
    ),
  );
  return sortEpisodeRows(filterEpisodeRows(rows, filters));
}

/** Episode (latest version unless given) plus its brief, for the admin page. */
export async function getEpisodeWithBrief(
  slug: string,
  opts: { version?: number; lang?: string } = {},
) {
  if (!mongoConfigured()) throw new Error('MongoDB not configured');
  await connectMongo();
  const lang = opts.lang ?? LIBRARY_LANG;
  const episode = opts.version
    ? await V2LibraryEpisodeModel()
        .findOne({ target_lang: lang, slug, version: opts.version })
        .lean()
    : await V2LibraryEpisodeModel()
        .findOne({ target_lang: lang, slug })
        .sort({ version: -1 })
        .lean();
  const brief = await V2LibraryBriefModel()
    .findOne({ target_lang: lang, slug })
    .lean();
  if (!episode && !brief) return null;
  return { episode, brief };
}
