/**
 * Mongo store for shared conversation-review packs (21).
 * Live row = ready | flagged | building (one per window_key).
 * Failed rebuilds with an existing ready go to status flagged_attempt.
 */
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  V2ConvoReviewPackModel,
  V2_CONVO_REVIEW_LIVE_STATUSES,
  type V2ConvoReviewPackDoc,
} from '@/lib/v2/mongo/models';
import { seedPackByWindowKey } from './seedPacks';
import type { ConvoPack, ConvoPackStatus } from './types';
import { windowDaysFromKey } from './windowKey';

const LIVE_STATUSES: ConvoPackStatus[] = [...V2_CONVO_REVIEW_LIVE_STATUSES];

const STALE_BUILDING_MS = 10 * 60 * 1000;

export function packDocToConvoPack(
  doc: V2ConvoReviewPackDoc | Record<string, unknown>,
): ConvoPack {
  return {
    window_key: String(doc.window_key),
    window_days: Array.isArray(doc.window_days)
      ? (doc.window_days as number[])
      : windowDaysFromKey(String(doc.window_key)),
    version: String(doc.version ?? '1'),
    status: (doc.status as ConvoPackStatus) ?? 'draft',
    scenes: (doc.scenes as ConvoPack['scenes']) ?? [],
    beats: (doc.beats as ConvoPack['beats']) ?? [],
    comebacks: (doc.comebacks as ConvoPack['comebacks']) ?? {},
    warnings: Array.isArray(doc.warnings)
      ? (doc.warnings as string[])
      : [],
  };
}

/** Prefer ready over building/flagged for the live window row. */
export async function getPackByWindowKey(
  windowKey: string,
): Promise<ConvoPack | null> {
  if (!mongoConfigured()) return null;
  await connectMongo();
  const docs = await V2ConvoReviewPackModel()
    .find({ window_key: windowKey, status: { $in: LIVE_STATUSES } })
    .lean();
  if (!docs.length) return null;
  const ready = docs.find((d) => d.status === 'ready');
  if (ready) return packDocToConvoPack(ready);
  const building = docs.find((d) => d.status === 'building');
  if (building) return packDocToConvoPack(building);
  return packDocToConvoPack(docs[0]!);
}

/** Upsert the live ready pack. Never changes seed keys unless force. */
export async function saveReadyPack(
  pack: ConvoPack,
  opts?: {
    force?: boolean;
    build_usage?: unknown;
    build_cost_usd?: number;
  },
): Promise<ConvoPack> {
  await connectMongo();
  const existing = await V2ConvoReviewPackModel()
    .findOne({
      window_key: pack.window_key,
      status: { $in: LIVE_STATUSES },
    })
    .lean();
  if (
    existing &&
    existing.status === 'ready' &&
    seedPackByWindowKey(pack.window_key) &&
    !opts?.force
  ) {
    return packDocToConvoPack(existing);
  }

  // Remove other live rows for this window (building/flagged) then upsert ready
  await V2ConvoReviewPackModel().deleteMany({
    window_key: pack.window_key,
    status: { $in: ['building', 'flagged'] },
  });

  await V2ConvoReviewPackModel().findOneAndUpdate(
    { window_key: pack.window_key, status: 'ready' },
    {
      $set: {
        window_key: pack.window_key,
        window_days: pack.window_days,
        version: pack.version === 'flagged' ? '1' : pack.version,
        status: 'ready',
        scenes: pack.scenes,
        beats: pack.beats,
        comebacks: pack.comebacks ?? {},
        warnings: pack.warnings ?? [],
        ...(opts?.build_usage
          ? {
              build_usage: opts.build_usage,
              build_cost_usd: opts.build_cost_usd ?? 0,
            }
          : {}),
      },
    },
    { upsert: true, returnDocument: 'after' },
  );
  return { ...pack, status: 'ready' };
}

/**
 * Store a failed build for review without touching an existing ready pack.
 * If no ready exists, also set the live row to flagged (learner sees flagged).
 */
export async function insertFlaggedAttempt(
  pack: ConvoPack,
  opts?: {
    warnings?: string[];
    build_usage?: unknown;
    build_cost_usd?: number;
  },
): Promise<ConvoPack> {
  await connectMongo();
  const warnings = opts?.warnings ?? pack.warnings ?? [];
  const attempted_at = new Date();

  await V2ConvoReviewPackModel().create({
    window_key: pack.window_key,
    window_days: pack.window_days,
    version: `attempt-${attempted_at.toISOString()}`,
    status: 'flagged_attempt',
    scenes: pack.scenes,
    beats: pack.beats,
    comebacks: pack.comebacks ?? {},
    warnings,
    attempted_at,
    ...(opts?.build_usage
      ? {
          build_usage: opts.build_usage,
          build_cost_usd: opts.build_cost_usd ?? 0,
        }
      : {}),
  });

  const ready = await V2ConvoReviewPackModel()
    .findOne({ window_key: pack.window_key, status: 'ready' })
    .lean();
  if (ready) {
    return packDocToConvoPack(ready);
  }

  // No ready — live row becomes flagged
  return markPackFlagged(pack.window_key, pack.window_days, warnings, {
    scenes: pack.scenes,
    beats: pack.beats,
    comebacks: pack.comebacks,
    build_usage: opts?.build_usage,
    build_cost_usd: opts?.build_cost_usd,
  });
}

export async function markPackFlagged(
  windowKey: string,
  windowDays: number[],
  warnings: string[],
  draft?: Pick<ConvoPack, 'scenes' | 'beats' | 'comebacks'> & {
    build_usage?: unknown;
    build_cost_usd?: number;
  },
): Promise<ConvoPack> {
  await connectMongo();

  // Never overwrite a ready pack — archive as attempt instead
  const ready = await V2ConvoReviewPackModel()
    .findOne({ window_key: windowKey, status: 'ready' })
    .lean();
  if (ready) {
    await V2ConvoReviewPackModel().create({
      window_key: windowKey,
      window_days: windowDays,
      version: `attempt-${new Date().toISOString()}`,
      status: 'flagged_attempt',
      scenes: draft?.scenes ?? [],
      beats: draft?.beats ?? [],
      comebacks: draft?.comebacks ?? {},
      warnings,
      attempted_at: new Date(),
      ...(draft?.build_usage
        ? {
            build_usage: draft.build_usage,
            build_cost_usd: draft.build_cost_usd ?? 0,
          }
        : {}),
    });
    return packDocToConvoPack(ready);
  }

  await V2ConvoReviewPackModel().deleteMany({
    window_key: windowKey,
    status: { $in: ['building'] },
  });

  const doc = await V2ConvoReviewPackModel().findOneAndUpdate(
    { window_key: windowKey, status: { $in: ['flagged', 'building', 'draft'] } },
    {
      $set: {
        window_key: windowKey,
        window_days: windowDays,
        version: 'flagged',
        status: 'flagged',
        scenes: draft?.scenes ?? [],
        beats: draft?.beats ?? [],
        comebacks: draft?.comebacks ?? {},
        warnings,
        ...(draft?.build_usage
          ? {
              build_usage: draft.build_usage,
              build_cost_usd: draft.build_cost_usd ?? 0,
            }
          : {}),
      },
    },
    { upsert: true, returnDocument: 'after' },
  );
  return packDocToConvoPack(doc!);
}

function isStaleBuilding(doc: {
  status?: string;
  beats?: unknown;
  updatedAt?: Date;
  createdAt?: Date;
}): boolean {
  if (doc.status !== 'building') return false;
  const beats = Array.isArray(doc.beats) ? doc.beats : [];
  if (beats.length === 0) return true;
  const ts = doc.updatedAt ?? doc.createdAt;
  if (!ts) return true;
  return Date.now() - new Date(ts).getTime() > STALE_BUILDING_MS;
}

/**
 * Claim the build lock for a window.
 * Never mutates an existing ready row — force rebuilds run without wiping ready.
 */
export async function claimPackBuild(opts: {
  windowKey: string;
  windowDays: number[];
  /** Rebuild even if ready/flagged (does not wipe ready content). */
  force?: boolean;
}): Promise<
  | { claimed: true; keepReady?: ConvoPack }
  | { claimed: false; pack: ConvoPack }
> {
  await connectMongo();

  const seed = seedPackByWindowKey(opts.windowKey);
  if (seed && !opts.force) {
    const existing = await getPackByWindowKey(opts.windowKey);
    if (existing?.status === 'ready') {
      return { claimed: false, pack: existing };
    }
    const saved = await saveReadyPack(seed);
    return { claimed: false, pack: saved };
  }

  const live = await V2ConvoReviewPackModel()
    .findOne({
      window_key: opts.windowKey,
      status: { $in: LIVE_STATUSES },
    })
    .lean();

  if (live?.status === 'ready' && !opts.force) {
    return { claimed: false, pack: packDocToConvoPack(live) };
  }

  // Keep ready intact on force rebuild — build in memory / parallel
  if (live?.status === 'ready' && opts.force) {
    return { claimed: true, keepReady: packDocToConvoPack(live) };
  }

  if (live?.status === 'flagged' && !opts.force) {
    // Rebuild flagged live rows without --force
    await V2ConvoReviewPackModel().findOneAndUpdate(
      { _id: live._id },
      {
        $set: {
          status: 'building',
          version: 'building',
          scenes: [],
          beats: [],
          comebacks: {},
          warnings: [],
        },
      },
    );
    return { claimed: true };
  }

  if (live?.status === 'building') {
    if (isStaleBuilding(live) || opts.force) {
      await V2ConvoReviewPackModel().findOneAndUpdate(
        { _id: live._id },
        {
          $set: {
            status: 'building',
            version: 'building',
            window_days: opts.windowDays,
            scenes: [],
            beats: [],
            comebacks: {},
            warnings: [],
          },
        },
      );
      return { claimed: true };
    }
    return { claimed: false, pack: packDocToConvoPack(live) };
  }

  // No live row — insert building
  try {
    await V2ConvoReviewPackModel().create({
      window_key: opts.windowKey,
      window_days: opts.windowDays,
      version: 'building',
      status: 'building',
      scenes: [],
      beats: [],
      comebacks: {},
      warnings: [],
    });
    return { claimed: true };
  } catch (err) {
    if (
      err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code: number }).code === 11000
    ) {
      const doc = await getPackByWindowKey(opts.windowKey);
      if (!doc) throw err;
      if (doc.status === 'building') {
        return { claimed: false, pack: doc };
      }
      return { claimed: false, pack: doc };
    }
    throw err;
  }
}

/** Append usage onto the live building/flagged/ready row so daily spend sums mid-build. */
export async function appendPackBuildUsage(
  windowKey: string,
  usage: Array<{ cost_usd?: number }>,
): Promise<void> {
  if (!mongoConfigured()) return;
  await connectMongo();
  const add = usage.reduce((s, u) => s + (u.cost_usd ?? 0), 0);
  if (!(add > 0)) return;
  await V2ConvoReviewPackModel().findOneAndUpdate(
    { window_key: windowKey, status: { $in: LIVE_STATUSES } },
    {
      $inc: { build_cost_usd: add },
      $push: { build_usage: { $each: usage } },
    },
  );
}

export async function waitForPack(
  windowKey: string,
  opts?: { timeoutMs?: number; pollMs?: number },
): Promise<ConvoPack> {
  const timeoutMs = opts?.timeoutMs ?? 180_000;
  const pollMs = opts?.pollMs ?? 800;
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const pack = await getPackByWindowKey(windowKey);
    if (pack && (pack.status === 'ready' || pack.status === 'flagged')) {
      return pack;
    }
    await new Promise((r) => setTimeout(r, pollMs));
  }
  const last = await getPackByWindowKey(windowKey);
  if (last) return last;
  throw new Error(`pack build timed out for ${windowKey}`);
}

/** Drop unique index on window_key if still present from older schema. */
export async function ensureConvoReviewPackIndexes(): Promise<void> {
  await connectMongo();
  const col = V2ConvoReviewPackModel().collection;
  try {
    const indexes = await col.indexes();
    for (const idx of indexes) {
      if (
        idx.name &&
        idx.name !== '_id_' &&
        idx.unique &&
        !String(idx.name).includes('live_window') &&
        idx.key &&
        Object.keys(idx.key as object).length === 1 &&
        (idx.key as { window_key?: number }).window_key === 1 &&
        !idx.partialFilterExpression
      ) {
        console.info('[convo-review] dropping legacy unique index', idx.name);
        await col.dropIndex(idx.name);
      }
    }
    // Create partial unique if missing (avoid syncIndexes — can hang on conflicts)
    const hasLive = indexes.some((i) =>
      String(i.name).includes('live_window'),
    );
    if (!hasLive) {
      await col.createIndex(
        { window_key: 1 },
        {
          unique: true,
          partialFilterExpression: {
            status: { $in: ['ready', 'flagged', 'building'] },
          },
          name: 'v2_convo_review_live_window_unique',
          background: true,
        },
      );
    }
  } catch (err) {
    console.warn(
      '[convo-review] index ensure:',
      err instanceof Error ? err.message : err,
    );
  }
}
