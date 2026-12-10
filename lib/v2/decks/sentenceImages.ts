/**
 * Work-deck sentence images — plan + enqueue (20 §2.6b / T4a).
 *
 * Keys: `sentence.<concept_en>.<n>` (n = 1 | 2). Medium quality; model from
 * CUSTOM_DECK_IMAGE_MODEL. Never force-regenerate ready/generating/flagged.
 * Pure planner is testable without Mongo or any image API.
 */

import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { mergeMustAvoid } from '@/lib/v2/images/forbidden';
import {
  estimateImageCostUsd,
  type ImageQuality,
} from '@/lib/v2/images/pricing';
import type { ImageSpec } from '@/lib/v2/generation/images/templates';
import {
  V2CustomItemModel,
  V2ImageModel,
  V2JobModel,
  V2OfficialDeckModel,
} from '@/lib/v2/mongo/models';
import {
  customDeckImageDailyLimit,
  customDeckImageModelId,
} from './images';
import { WORK_DECK_KEY, WORK_DECK_TAB } from './importWorkDeck';
import { sentenceImageKey, workDeckConceptFor } from './sentenceCard';

/** Sentence scenes always use medium (20 §2.2b / §2.6b). */
export const WORK_DECK_SENTENCE_QUALITY: ImageQuality = 'medium';

/** Admin drain step: at most this many images per Vercel invocation. */
export const WORK_DECK_DRAIN_STEP_MAX = 2;

/** Per-image timeout inside drain_step (route maxDuration is 60s; 2× parallel). */
export const WORK_DECK_IMAGE_TIMEOUT_MS = 25_000;

/** `generating` older than this is stale → included in «جرّب الفاشلة تاني». */
export const STALE_GENERATING_MS = 5 * 60 * 1000;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${label} timeout after ${ms}ms`)),
      ms,
    );
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export type SentenceSlot = 1 | 2;

/** `all` = both sentence slots (simplified §2.6b). Legacy modes kept for tests. */
export type SentenceImageMode = 'all' | 'first' | 'second' | 'failed';

export function isStaleGenerating(
  startedAt: Date | string | number | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (startedAt == null) return true;
  const t =
    typeof startedAt === 'number'
      ? startedAt
      : typeof startedAt === 'string'
        ? Date.parse(startedAt)
        : startedAt.getTime();
  if (!Number.isFinite(t)) return true;
  return nowMs - t >= STALE_GENERATING_MS;
}

export type DrainStepJobRef = { id: string; key: string };

/** Pure: pick ≤ max queued jobs for one page-driven drain step. */
export function planDrainStep(opts: {
  queued: DrainStepJobRef[];
  max?: number;
}): { to_process: DrainStepJobRef[]; left_after: number } {
  const max = Math.max(1, opts.max ?? WORK_DECK_DRAIN_STEP_MAX);
  const to_process = opts.queued.slice(0, max);
  return {
    to_process,
    left_after: Math.max(0, opts.queued.length - to_process.length),
  };
}

export type SentenceImageDeckItem = {
  item_id: string;
  concept_en: string;
  lemma?: string;
  pos?: string;
  sentences: Array<{ tl: string; ar: string }>;
};

export type SentenceImageStatusRow = {
  key: string;
  status: string;
  url?: string | null;
  cost_usd?: number;
};

export type SentenceImagePlanItem = {
  item_id: string;
  concept_en: string;
  slot: SentenceSlot;
  key: string;
  tl: string;
  ar: string;
  status: string;
  action: 'generate' | 'reuse' | 'skip_generating' | 'skip_flagged' | 'skip_ready' | 'skip_other';
};

export type SentenceImagePlan = {
  deck_id: string;
  mode: SentenceImageMode;
  quality: ImageQuality;
  model: string;
  /** Missing / failed that the mode will enqueue. */
  to_generate: SentenceImagePlanItem[];
  reused: SentenceImagePlanItem[];
  skipped_generating: SentenceImagePlanItem[];
  skipped_flagged: SentenceImagePlanItem[];
  /** Counts for the admin chip line: N / ready / failed */
  counts: {
    missing: number;
    ready: number;
    failed: number;
    flagged: number;
    blocked?: number;
    /** Keys that need generate (both slots): missing/failed/blocked/stale. */
    n_missing?: number;
    /** Phrases historically had no word image; sentence cards still get images (P=0). */
    no_image_phrases: number;
    n1: number;
    n2: number;
  };
  estimate_usd: number;
  /** Keys that would be enqueued (deduped). */
  keys: string[];
  /** True when a job for this deck is already queued/running. */
  job_active: boolean;
  /** How many of `to_generate` fit under the daily cap. */
  within_cap: number;
  over_cap: number;
  daily_cap_left: number;
};

function slotFromMode(mode: SentenceImageMode): SentenceSlot | 'failed' | 'all' {
  if (mode === 'all') return 'all';
  if (mode === 'first') return 1;
  if (mode === 'second') return 2;
  return 'failed';
}

/** N include: missing / failed / blocked / stale generating. Never ready or fresh generating. */
export function needsSentenceImageGenerate(
  status: string,
  staleGenerating: boolean,
): boolean {
  if (status === 'ready' || status === 'flagged') return false;
  if (status === 'generating') return staleGenerating;
  if (status === 'queued') return true;
  return (
    status === 'missing' ||
    status === 'failed' ||
    status === 'blocked' ||
    staleGenerating
  );
}

/**
 * Build a scene spec from the sentence itself (cheap model writes this at job time
 * in production; tests stub that call). Pure helper for enqueue.
 */
export function buildSentenceImageSpec(opts: {
  tl: string;
  ar: string;
  concept_en: string;
}): ImageSpec {
  const avoid = mergeMustAvoid(undefined);
  return {
    type: 'action',
    subject: `anonymous adult in the scene: "${opts.tl.trim()}"`,
    setting: 'everyday workplace or home',
    framing: 'medium 1:1',
    intent: `illustrate "${opts.tl.trim()}" (${opts.ar.trim()}) for ${opts.concept_en}`,
    must_show: ['one anonymous adult', 'action readable'],
    must_avoid: avoid,
    characters: [],
  };
}

/**
 * Pure planner — inject status rows; never hits an image API.
 */
export function planSentenceImages(opts: {
  deck_id: string;
  mode: SentenceImageMode;
  items: SentenceImageDeckItem[];
  statusByKey: Map<string, string> | Record<string, string>;
  /** When status is `generating`, age decides stale vs skip (retry only). */
  generatingStartedAtByKey?:
    | Map<string, Date | string | number | null | undefined>
    | Record<string, Date | string | number | null | undefined>;
  nowMs?: number;
  model?: string;
  quality?: ImageQuality;
  daily_cap_left?: number;
  job_active?: boolean;
  /** When true, ready keys are queued for regenerate (override on success). */
  force?: boolean;
}): SentenceImagePlan {
  const model = opts.model ?? customDeckImageModelId();
  const quality = opts.quality ?? WORK_DECK_SENTENCE_QUALITY;
  const force = Boolean(opts.force);
  const statusMap =
    opts.statusByKey instanceof Map
      ? opts.statusByKey
      : new Map(Object.entries(opts.statusByKey));
  const startedMap =
    opts.generatingStartedAtByKey instanceof Map
      ? opts.generatingStartedAtByKey
      : new Map(Object.entries(opts.generatingStartedAtByKey ?? {}));
  const nowMs = opts.nowMs ?? Date.now();
  const daily_cap_left =
    typeof opts.daily_cap_left === 'number' ? Math.max(0, opts.daily_cap_left) : Infinity;
  const job_active = Boolean(opts.job_active);
  const modeSlot = slotFromMode(opts.mode);

  const to_generate: SentenceImagePlanItem[] = [];
  const reused: SentenceImagePlanItem[] = [];
  const skipped_generating: SentenceImagePlanItem[] = [];
  const skipped_flagged: SentenceImagePlanItem[] = [];

  let ready = 0;
  let failed = 0;
  let flagged = 0;
  let blocked = 0;
  let missing = 0;
  let n1 = 0;
  let n2 = 0;
  let n_missing = 0;

  const counted = new Set<string>();
  const seenModeKeys = new Set<string>();

  for (const item of opts.items) {
    const concept = item.concept_en.trim().toLowerCase().replace(/\s+/g, '_');
    if (!concept) continue;
    const sentences = item.sentences ?? [];

    for (const slot of [1, 2] as SentenceSlot[]) {
      const sentence = sentences[slot - 1];
      if (!sentence?.tl?.trim()) continue;
      const key = sentenceImageKey(concept, slot);
      const status = statusMap.get(key) ?? 'missing';

      const staleGenerating =
        status === 'generating' &&
        isStaleGenerating(startedMap.get(key), nowMs);

      if (!counted.has(key)) {
        counted.add(key);
        if (status === 'ready') ready += 1;
        else if (status === 'failed') failed += 1;
        else if (status === 'flagged') flagged += 1;
        else if (status === 'blocked') blocked += 1;
        else if (status === 'generating' || status === 'queued') {
          /* in flight */
        } else missing += 1;

        if (needsSentenceImageGenerate(status, staleGenerating) || (force && status === 'ready')) {
          n_missing += 1;
          if (slot === 1) n1 += 1;
          else n2 += 1;
        }
      }

      const inMode =
        modeSlot === 'all'
          ? true
          : modeSlot === 'failed'
            ? status === 'failed' ||
              status === 'blocked' ||
              staleGenerating
            : slot === modeSlot;
      if (!inMode) continue;
      if (seenModeKeys.has(key)) continue;
      seenModeKeys.add(key);

      const row: SentenceImagePlanItem = {
        item_id: item.item_id,
        concept_en: concept,
        slot,
        key,
        tl: sentence.tl,
        ar: sentence.ar ?? '',
        status: staleGenerating ? 'stale_generating' : status,
        action: 'skip_other',
      };

      if (status === 'ready' && !force) {
        row.action = 'reuse';
        reused.push(row);
        continue;
      }
      if (status === 'generating' && !staleGenerating) {
        row.action = 'skip_generating';
        skipped_generating.push(row);
        continue;
      }
      if (status === 'flagged') {
        row.action = 'skip_flagged';
        skipped_flagged.push(row);
        continue;
      }
      if (
        needsSentenceImageGenerate(status, staleGenerating) ||
        (force && status === 'ready')
      ) {
        row.action = 'generate';
        to_generate.push(row);
      }
    }
  }

  const estimate_usd = to_generate.reduce(
    (sum) =>
      sum +
      estimateImageCostUsd({
        model,
        size: '1024x1024',
        quality,
      }),
    0,
  );

  const within_cap = Math.min(to_generate.length, daily_cap_left);
  const over_cap = Math.max(0, to_generate.length - within_cap);

  return {
    deck_id: opts.deck_id,
    mode: opts.mode,
    quality,
    model,
    to_generate,
    reused,
    skipped_generating,
    skipped_flagged,
    counts: {
      missing,
      ready,
      failed,
      flagged,
      blocked,
      n_missing,
      no_image_phrases: 0,
      n1,
      n2,
    },
    estimate_usd,
    keys: to_generate.map((t) => t.key),
    job_active,
    within_cap,
    over_cap,
    daily_cap_left: Number.isFinite(daily_cap_left) ? daily_cap_left : 9999,
  };
}

/**
 * Keys to enqueue for a mode.
 * Mode `all` (simplified §2.6b): no daily-cap / job_active gate; caller skips
 * keys that already have an open job.
 */
export function selectEnqueueKeys(opts: {
  plan: SentenceImagePlan;
  confirm_over_cap?: boolean;
  /** Skip job_active / daily-cap gates (default for mode `all`). */
  ignore_caps?: boolean;
}): {
  keys: string[];
  reused_keys: string[];
  skipped: string[];
  paused_at_cap: boolean;
  reason?: 'job_active' | 'nothing' | 'needs_confirm_over_cap';
} {
  const { plan } = opts;
  const ignoreCaps = opts.ignore_caps ?? plan.mode === 'all';
  if (plan.job_active && !ignoreCaps) {
    return {
      keys: [],
      reused_keys: plan.reused.map((r) => r.key),
      skipped: [
        ...plan.skipped_generating.map((s) => s.key),
        ...plan.skipped_flagged.map((s) => s.key),
      ],
      paused_at_cap: false,
      reason: 'job_active',
    };
  }
  if (plan.to_generate.length === 0) {
    return {
      keys: [],
      reused_keys: plan.reused.map((r) => r.key),
      skipped: [
        ...plan.skipped_generating.map((s) => s.key),
        ...plan.skipped_flagged.map((s) => s.key),
      ],
      paused_at_cap: false,
      reason: 'nothing',
    };
  }
  if (!ignoreCaps && plan.over_cap > 0 && !opts.confirm_over_cap) {
    if (plan.within_cap === 0) {
      return {
        keys: [],
        reused_keys: plan.reused.map((r) => r.key),
        skipped: [],
        paused_at_cap: true,
        reason: 'needs_confirm_over_cap',
      };
    }
    return {
      keys: plan.keys.slice(0, plan.within_cap),
      reused_keys: plan.reused.map((r) => r.key),
      skipped: [],
      paused_at_cap: true,
    };
  }
  return {
    keys: plan.keys,
    reused_keys: plan.reused.map((r) => r.key),
    skipped: [
      ...plan.skipped_generating.map((s) => s.key),
      ...plan.skipped_flagged.map((s) => s.key),
    ],
    paused_at_cap: false,
  };
}

export async function findWorkDeckId(): Promise<string | null> {
  if (!mongoConfigured()) return null;
  await connectMongo();
  const deck = await V2OfficialDeckModel()
    .findOne({
      $or: [{ key: WORK_DECK_KEY }, { tab: WORK_DECK_TAB }],
    })
    .select({ _id: 1 })
    .lean();
  return deck ? String(deck._id) : null;
}

export async function loadWorkDeckSentencePlan(opts: {
  mode: SentenceImageMode;
  deckId?: string;
  force?: boolean;
}): Promise<SentenceImagePlan | null> {
  if (!mongoConfigured()) return null;
  await connectMongo();

  const deck = opts.deckId
    ? await V2OfficialDeckModel().findById(opts.deckId).lean()
    : await V2OfficialDeckModel()
        .findOne({ $or: [{ key: WORK_DECK_KEY }, { tab: WORK_DECK_TAB }] })
        .lean();
  if (!deck) return null;

  const deckId = String(deck._id);
  const items: SentenceImageDeckItem[] = [];
  const keys: string[] = [];

  const rawEntries = (deck.items ?? []) as Array<{
    item_id?: string;
    concept_en?: string;
    tl?: string;
    pos?: string;
    sentences?: Array<{ tl?: string; ar?: string }>;
  }>;

  // Pool meta fallback when legacy deck entries lack concept_en.
  const needMetaIds = rawEntries
    .map((e) => (e.item_id ? String(e.item_id) : ''))
    .filter((id) => id.startsWith('ugc.'));
  const poolMeta = new Map<string, { concept_en?: string }>();
  if (needMetaIds.length) {
    const docs = await V2CustomItemModel()
      .find({ id: { $in: needMetaIds } })
      .select({ id: 1, concept_en: 1 })
      .lean();
    for (const d of docs) {
      poolMeta.set(String(d.id), {
        concept_en: d.concept_en ? String(d.concept_en) : undefined,
      });
    }
  }

  for (const entry of rawEntries) {
    const item_id = entry.item_id ? String(entry.item_id) : '';
    if (!item_id) continue;
    const concept = workDeckConceptFor(entry, poolMeta.get(item_id));
    if (!concept) continue;
    const sentences = Array.isArray(entry.sentences)
      ? entry.sentences
          .filter((s) => s?.tl)
          .map((s) => ({ tl: String(s!.tl), ar: String(s?.ar ?? '') }))
      : [];
    if (sentences.length === 0) continue;
    items.push({
      item_id,
      concept_en: concept,
      lemma: entry.tl ? String(entry.tl) : undefined,
      pos: entry.pos ? String(entry.pos) : undefined,
      sentences,
    });
    for (const slot of [1, 2] as SentenceSlot[]) {
      if (sentences[slot - 1]) keys.push(sentenceImageKey(concept, slot));
    }
  }

  const imageDocs = keys.length
    ? await V2ImageModel()
        .find({ key: { $in: keys } })
        .select({ key: 1, status: 1, url: 1, cost_usd: 1, generating_started_at: 1 })
        .lean()
    : [];
  const statusByKey = new Map(
    imageDocs.map((d) => [String(d.key), String(d.status)] as const),
  );
  const generatingStartedAtByKey = new Map(
    imageDocs.map((d) => [
      String(d.key),
      (d.generating_started_at as Date | undefined) ?? null,
    ] as const),
  );

  const job_active =
    (await V2JobModel().countDocuments({
      kind: 'image',
      status: { $in: ['queued', 'running'] },
      $or: [
        { lesson_id: `official.${deckId}` },
        {
          'input.deck_id': deckId,
          'input.source': 'work_deck_sentences',
        },
      ],
    })) > 0;

  const used = await countImagesGeneratedTodaySafe();
  const limit = customDeckImageDailyLimit();
  const daily_cap_left = Math.max(0, limit - used);

  return planSentenceImages({
    deck_id: deckId,
    mode: opts.mode,
    items,
    statusByKey,
    generatingStartedAtByKey,
    model: customDeckImageModelId(),
    quality: WORK_DECK_SENTENCE_QUALITY,
    daily_cap_left,
    job_active,
    force: Boolean(opts.force),
  });
}

async function countImagesGeneratedTodaySafe(): Promise<number> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return V2ImageModel().countDocuments({
    status: { $in: ['ready', 'flagged', 'failed'] },
    updatedAt: { $gte: start },
    cost_usd: { $gt: 0 },
  });
}

export type EnqueueSentenceImagesResult =
  | {
      ok: true;
      enqueued: number;
      keys: string[];
      reused: number;
      reused_keys: string[];
      paused_at_cap: boolean;
      quality: ImageQuality;
      model: string;
      estimate_usd: number;
      job_ids: string[];
    }
  | {
      ok: false;
      reason:
        | 'not_found'
        | 'job_active'
        | 'nothing'
        | 'needs_confirm_over_cap'
        | 'mongo';
      plan?: SentenceImagePlan;
    };

/**
 * Enqueue sentence image jobs. Does not call the image API — the open admin
 * page drives `drainWorkDeckSentenceStep` (≤2 per call).
 */
export async function enqueueWorkDeckSentenceImages(opts: {
  mode: SentenceImageMode;
  deckId?: string;
  confirm_over_cap?: boolean;
  /** Regenerate ready keys; successful generate overrides URL/spec. */
  force?: boolean;
}): Promise<EnqueueSentenceImagesResult> {
  if (!mongoConfigured()) return { ok: false, reason: 'mongo' };

  const force = Boolean(opts.force);
  const plan = await loadWorkDeckSentencePlan({
    mode: opts.mode,
    deckId: opts.deckId,
    force,
  });
  if (!plan) return { ok: false, reason: 'not_found' };

  const selected = selectEnqueueKeys({
    plan,
    confirm_over_cap: opts.confirm_over_cap,
    ignore_caps: plan.mode === 'all',
  });

  if (selected.reason === 'job_active') {
    return { ok: false, reason: 'job_active', plan };
  }
  if (selected.reason === 'needs_confirm_over_cap') {
    return { ok: false, reason: 'needs_confirm_over_cap', plan };
  }
  if (selected.keys.length === 0 && selected.reused_keys.length === 0) {
    // Mode `all`: still "ok" when jobs are already draining (continue).
    if (plan.mode === 'all' && plan.job_active) {
      return {
        ok: true,
        enqueued: 0,
        keys: [],
        reused: 0,
        reused_keys: [],
        paused_at_cap: false,
        quality: WORK_DECK_SENTENCE_QUALITY,
        model: customDeckImageModelId(),
        estimate_usd: 0,
        job_ids: [],
      };
    }
    return { ok: false, reason: 'nothing', plan };
  }

  await connectMongo();
  const deck = await V2OfficialDeckModel().findById(plan.deck_id).lean();
  if (!deck) return { ok: false, reason: 'not_found' };

  // Attach ready reused keys onto used_by (no cost). Skipped when force.
  if (selected.reused_keys.length) {
    await V2ImageModel().updateMany(
      { key: { $in: selected.reused_keys } },
      { $addToSet: { used_by: `official:${plan.deck_id}` } },
    );
  }

  const byKey = new Map(plan.to_generate.map((t) => [t.key, t]));
  const job_ids: string[] = [];
  const keys: string[] = [];
  const quality = WORK_DECK_SENTENCE_QUALITY;
  const model = customDeckImageModelId();

  for (const key of selected.keys) {
    const row = byKey.get(key);
    if (!row) continue;

    // Don't duplicate an open job for the same key.
    const openJob = await V2JobModel()
      .findOne({
        kind: 'image',
        status: { $in: ['queued', 'running'] },
        'input.key': key,
        'input.source': 'work_deck_sentences',
      })
      .select({ _id: 1 })
      .lean();
    if (openJob) continue;

    const spec = buildSentenceImageSpec({
      tl: row.tl,
      ar: row.ar,
      concept_en: row.concept_en,
    });

    await V2ImageModel().findOneAndUpdate(
      { key },
      {
        $set: {
          status: 'queued',
          reason: null,
          spec,
          type: spec.type,
          kind: 'content',
          ...(force ? { prompt_override: null } : {}),
        },
        $addToSet: { used_by: `official:${plan.deck_id}` },
        $setOnInsert: { key, cost_usd: 0, version: 1 },
      },
      { upsert: true },
    );

    const job = await V2JobModel().create({
      kind: 'image',
      status: 'queued',
      lesson_id: `official.${plan.deck_id}`,
      day: 0,
      target_lang: deck.target_lang ?? 'pt-PT',
      version: 1,
      attempts: [],
      input: {
        key,
        item_id: row.item_id,
        deck_id: plan.deck_id,
        source: 'work_deck_sentences',
        manifest_source: 'sentence',
        aspect: '1:1',
        force,
        quality,
        model,
        sentence_slot: row.slot,
      },
    });
    job_ids.push(String(job._id));
    keys.push(key);
  }

  if (
    keys.length === 0 &&
    selected.reused_keys.length === 0 &&
    !(plan.mode === 'all' && plan.job_active)
  ) {
    return { ok: false, reason: 'nothing', plan };
  }

  return {
    ok: true,
    enqueued: keys.length,
    keys,
    reused: selected.reused_keys.length,
    reused_keys: selected.reused_keys,
    paused_at_cap: selected.paused_at_cap,
    quality,
    model,
    estimate_usd: keys.reduce(
      (sum) =>
        sum +
        estimateImageCostUsd({ model, size: '1024x1024', quality }),
      0,
    ),
    job_ids,
  };
}

/** Pause queued work-deck sentence jobs (admin «وقّف» — page also stops drain calls). */
export async function pauseWorkDeckSentenceJobs(deckId: string): Promise<number> {
  if (!mongoConfigured()) return 0;
  await connectMongo();
  const res = await V2JobModel().updateMany(
    {
      kind: 'image',
      status: 'queued',
      'input.source': 'work_deck_sentences',
      'input.deck_id': deckId,
    },
    { $set: { status: 'paused', error: 'paused by admin' } },
  );
  return res.modifiedCount ?? 0;
}

/** Resume paused jobs («كمّل» — page resumes drain-step calls). */
export async function resumeWorkDeckSentenceJobs(deckId: string): Promise<number> {
  if (!mongoConfigured()) return 0;
  await connectMongo();
  const res = await V2JobModel().updateMany(
    {
      kind: 'image',
      status: 'paused',
      'input.source': 'work_deck_sentences',
      'input.deck_id': deckId,
    },
    {
      $set: { status: 'queued' },
      $unset: { error: 1 },
    },
  );
  return res.modifiedCount ?? 0;
}

export type DrainStepResult = {
  processed: number;
  ready: number;
  failed: number;
  left: number;
  done: boolean;
  keys: string[];
};

/**
 * One page-driven drain step for queued image jobs. Inject `processJob` in tests.
 */
export async function drainImageJobsStep(opts: {
  jobFilter: Record<string, unknown>;
  /** When set, reset stale generating images tagged with this used_by. */
  staleUsedBy?: string;
  max?: number;
  processJob?: (job: {
    id: string;
    key: string;
    input: Record<string, unknown>;
  }) => Promise<'ready' | 'failed' | 'skipped'>;
  timeoutMs?: number;
  workerIdPrefix?: string;
}): Promise<DrainStepResult> {
  if (!mongoConfigured()) {
    return { processed: 0, ready: 0, failed: 0, left: 0, done: true, keys: [] };
  }
  await connectMongo();

  const deckJobFilter = { kind: 'image' as const, ...opts.jobFilter };
  const workerPrefix = opts.workerIdPrefix ?? 'image-drain';

  // Reclaim this deck's expired running leases → queued.
  await V2JobModel().updateMany(
    {
      ...deckJobFilter,
      status: 'running',
      lease_expires_at: { $lt: new Date() },
    },
    {
      $set: { status: 'queued' },
      $unset: { worker_id: 1, lease_expires_at: 1 },
    },
  );

  // Reset stale generating images for this deck (older than 5 minutes).
  const staleBefore = new Date(Date.now() - STALE_GENERATING_MS);
  if (opts.staleUsedBy) {
  await V2ImageModel().updateMany(
    {
      status: 'generating',
      generating_started_at: { $lt: staleBefore },
      used_by: opts.staleUsedBy,
    },
    {
      $set: {
        status: 'failed',
        reason: 'stale generating reset',
      },
      $unset: { generating_started_at: 1 },
    },
  );
  }

  const max = Math.max(1, opts.max ?? WORK_DECK_DRAIN_STEP_MAX);
  const timeoutMs = opts.timeoutMs ?? WORK_DECK_IMAGE_TIMEOUT_MS;
  const queuedDocs = await V2JobModel()
    .find({
      ...deckJobFilter,
      status: 'queued',
      $or: [
        { not_before: { $exists: false } },
        { not_before: null },
        { not_before: { $lte: new Date() } },
      ],
    })
    .sort({ createdAt: 1 })
    .limit(max + 20)
    .select({ _id: 1, input: 1 })
    .lean();

  const queued: DrainStepJobRef[] = queuedDocs.map((d) => ({
    id: String(d._id),
    key: String((d.input as { key?: string } | undefined)?.key ?? ''),
  }));

  const { to_process } = planDrainStep({ queued, max });

  async function runOne(ref: DrainStepJobRef): Promise<{
    key: string;
    outcome: 'ready' | 'failed' | 'skipped' | 'missed';
  }> {
    if (!ref.key) return { key: '', outcome: 'missed' };

    if (opts.processJob) {
      const claimed = await V2JobModel().findOneAndUpdate(
        { _id: ref.id, status: 'queued' },
        {
          $set: {
            status: 'running',
            worker_id: `${workerPrefix}-${process.pid}`,
            lease_expires_at: new Date(Date.now() + 10 * 60 * 1000),
          },
        },
        { returnDocument: 'after' },
      );
      if (!claimed) return { key: ref.key, outcome: 'missed' };
      const outcome = await withTimeout(
        opts.processJob({
          id: ref.id,
          key: ref.key,
          input: (claimed.input as Record<string, unknown>) ?? {},
        }),
        timeoutMs,
        `stub ${ref.key}`,
      );
      if (outcome === 'ready') {
        await V2JobModel().updateOne(
          { _id: ref.id },
          {
            $set: {
              status: 'done',
              finished_at: new Date(),
              output: { key: ref.key, status: 'ready', stub: true },
            },
            $unset: { worker_id: 1, lease_expires_at: 1 },
          },
        );
        await V2ImageModel().updateOne(
          { key: ref.key },
          {
            $set: {
              status: 'ready',
              url: `stub://sentence/${ref.key}`,
            },
          },
        );
      } else if (outcome === 'failed') {
        await V2JobModel().updateOne(
          { _id: ref.id },
          {
            $set: {
              status: 'failed',
              finished_at: new Date(),
              error: 'stub failed',
            },
            $unset: { worker_id: 1, lease_expires_at: 1 },
          },
        );
        await V2ImageModel().updateOne(
          { key: ref.key },
          { $set: { status: 'failed' } },
        );
      } else {
        await V2JobModel().updateOne(
          { _id: ref.id },
          {
            $set: { status: 'done', finished_at: new Date() },
            $unset: { worker_id: 1, lease_expires_at: 1 },
          },
        );
      }
      return { key: ref.key, outcome };
    }

    const { claimJobById, processLessonJob } = await import(
      '@/lib/v2/generation/jobs'
    );
    const workerId = `${workerPrefix}-${process.pid}-${Date.now().toString(36)}`;
    const job = await claimJobById(ref.id, workerId);
    if (!job) return { key: ref.key, outcome: 'missed' };
    try {
      await withTimeout(
        processLessonJob(job, workerId),
        timeoutMs,
        `image ${ref.key}`,
      );
      const after = await V2JobModel()
        .findById(ref.id)
        .select({ status: 1, output: 1 })
        .lean();
      const outStatus = String(
        (after?.output as { status?: string } | undefined)?.status ??
          after?.status ??
          '',
      );
      if (outStatus === 'ready' || after?.status === 'done') {
        return { key: ref.key, outcome: 'ready' };
      }
      if (after?.status === 'failed' || outStatus === 'failed') {
        return { key: ref.key, outcome: 'failed' };
      }
      return { key: ref.key, outcome: 'skipped' };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await V2JobModel().updateOne(
        { _id: ref.id, status: { $in: ['running', 'queued'] } },
        {
          $set: {
            status: 'queued',
            error: message.slice(0, 400),
          },
          $unset: { worker_id: 1, lease_expires_at: 1 },
        },
      );
      return { key: ref.key, outcome: 'failed' };
    }
  }

  const settled = await Promise.allSettled(to_process.map((ref) => runOne(ref)));

  let ready = 0;
  let failed = 0;
  const keys: string[] = [];
  for (const item of settled) {
    if (item.status === 'fulfilled') {
      if (item.value.key) keys.push(item.value.key);
      if (item.value.outcome === 'ready') ready += 1;
      else if (item.value.outcome === 'failed') failed += 1;
    } else {
      failed += 1;
    }
  }

  const left = await V2JobModel().countDocuments({
    ...deckJobFilter,
    status: { $in: ['queued', 'running'] },
  });

  return {
    processed: keys.length,
    ready,
    failed,
    left,
    done: left === 0,
    keys,
  };
}

/**
 * One page-driven drain step: claim ≤2 queued work-deck sentence jobs.
 */
export async function drainWorkDeckSentenceStep(opts: {
  deckId: string;
  max?: number;
  processJob?: (job: {
    id: string;
    key: string;
    input: Record<string, unknown>;
  }) => Promise<'ready' | 'failed' | 'skipped'>;
  timeoutMs?: number;
}): Promise<DrainStepResult> {
  return drainImageJobsStep({
    jobFilter: {
      'input.source': 'work_deck_sentences',
      'input.deck_id': opts.deckId,
    },
    staleUsedBy: `official:${opts.deckId}`,
    max: opts.max,
    processJob: opts.processJob,
    timeoutMs: opts.timeoutMs,
    workerIdPrefix: 'work-deck-drain',
  });
}

export async function drainLevelsSceneStep(opts: {
  scope: string;
  max?: number;
  processJob?: (job: {
    id: string;
    key: string;
    input: Record<string, unknown>;
  }) => Promise<'ready' | 'failed' | 'skipped'>;
  timeoutMs?: number;
}): Promise<DrainStepResult> {
  return drainImageJobsStep({
    jobFilter: {
      'input.source': 'levels_scenes',
      'input.scope': opts.scope,
    },
    staleUsedBy: `levels:${opts.scope}`,
    max: opts.max,
    processJob: opts.processJob,
    timeoutMs: opts.timeoutMs,
    workerIdPrefix: 'levels-scene-drain',
  });
}
