import mongoose from 'mongoose';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  V2JobModel,
  V2StoryModel,
  type V2JobDoc,
  type V2JobFailureCode,
  type V2JobKind,
} from '@/lib/v2/mongo/models';
import type { Item } from '@/lib/v2/content/items';
import type { LessonPack } from '@/lib/v2/content/lesson';
import { modeForPreset, type Page } from '@/lib/v2/content/page';
import {
  depIdStrings,
  depsReadyWithEdges,
  hardDep,
  requeueFailedAndUnblock,
  softDep,
  type DepEdge,
} from '@/lib/v2/generation/batches/deps';
import { buildLessonBrief, type LessonBrief } from './brief';
import { inputHash, itemIdTypeTl, type KnownIdTl } from './hash';
import type { StoryHandoff } from './handoffs';
import { getDaySpec } from './daySpec';
import {
  getLessonVersion,
  resetDraftForRegen,
  setDraftHandoff,
  updateDraft,
} from './save';
import type { OutlineResult, OutlinePagePlan } from './stages/types';
import type { PartialLessonData } from './stages/types';

export function lessonIdFor(day: number, targetLang = 'pt-PT'): string {
  return `${targetLang}.d${String(day).padStart(2, '0')}`;
}

export type JobFailureView = {
  code: V2JobFailureCode;
  message_eg: string;
  detail?: string | null;
  raw_output?: unknown;
  attempt: number;
  at: Date | string;
};

export type JobView = {
  id: string;
  kind: V2JobKind;
  lesson_id: string;
  day: number;
  target_lang: string;
  version: number;
  page_index: number | null;
  page_id: string | null;
  depends_on: string[];
  input_hash: string | null;
  status: string;
  progress: unknown;
  error: string | null;
  batch_id?: string | null;
  blocked_by?: string | null;
  failure?: JobFailureView | null;
  provider?: string | null;
  model?: string | null;
  started_at?: Date | string | null;
  finished_at?: Date | string | null;
  input?: unknown;
  output?: unknown;
  handoff?: unknown;
  tokens?: unknown;
  over_budget?: boolean;
  usd_estimate?: number | null;
  issues?: unknown;
  attempts?: unknown[];
  not_before?: Date | string | null;
};

export function docToJobView(doc: V2JobDoc): JobView {
  const failureRaw = (doc as { failure?: JobFailureView | null }).failure;
  return {
    id: String(doc._id),
    kind: doc.kind as V2JobKind,
    lesson_id: doc.lesson_id,
    day: doc.day,
    target_lang: doc.target_lang,
    version: doc.version,
    page_index: doc.page_index ?? null,
    page_id: doc.page_id ?? null,
    depends_on: depIdStrings(doc.depends_on as unknown[]),
    input_hash: doc.input_hash ?? null,
    status: doc.status,
    progress: doc.progress ?? null,
    error: doc.error ?? null,
    batch_id: (doc as { batch_id?: string | null }).batch_id ?? null,
    blocked_by: (doc as { blocked_by?: mongoose.Types.ObjectId | null })
      .blocked_by
      ? String((doc as { blocked_by: mongoose.Types.ObjectId }).blocked_by)
      : null,
    failure: failureRaw
      ? {
          code: failureRaw.code,
          message_eg: failureRaw.message_eg,
          detail: failureRaw.detail ?? null,
          raw_output: failureRaw.raw_output,
          attempt: failureRaw.attempt,
          at: failureRaw.at,
        }
      : null,
    provider: doc.provider ?? null,
    model: doc.model ?? null,
    started_at: doc.started_at ?? null,
    finished_at: doc.finished_at ?? null,
    input: doc.input ?? null,
    output: doc.output ?? null,
    handoff: doc.handoff ?? null,
    tokens: doc.tokens ?? null,
    over_budget: doc.over_budget ?? false,
    usd_estimate: doc.usd_estimate ?? null,
    issues: doc.issues ?? null,
    attempts: (doc.attempts as unknown[]) ?? [],
    not_before: (doc as { not_before?: Date | null }).not_before ?? null,
  };
}

export function hashItemsJob(
  brief: LessonBrief,
  known: KnownIdTl[],
  planSlice: unknown,
): string {
  return inputHash({ kind: 'items', brief, known, planSlice });
}

export function hashStoryJob(
  brief: LessonBrief,
  items: KnownIdTl[],
  planSlice: unknown,
): string {
  return inputHash({ kind: 'story', brief, items, planSlice });
}

export function hashOutlineJob(
  brief: LessonBrief,
  items: KnownIdTl[],
  pagePlan: unknown,
  storyHandoff?: unknown,
): string {
  return inputHash({ kind: 'outline', brief, items, pagePlan, storyHandoff });
}

export function hashPageJob(
  brief: LessonBrief,
  entry: OutlinePagePlan,
  allowedItems: Item[],
): string {
  return inputHash({ kind: 'page', brief, entry, allowedItems });
}

export function hashQuestionsJob(
  brief: LessonBrief,
  itemRefs: KnownIdTl[],
  outlinePages: unknown,
  rwPhraseIds?: string[],
): string {
  return inputHash({
    kind: 'questions',
    brief,
    itemRefs,
    outlinePages,
    rwPhraseIds: rwPhraseIds ?? [],
  });
}

export function hashMicroJob(
  brief: LessonBrief,
  itemRefs: KnownIdTl[],
  microStep: unknown,
): string {
  return inputHash({ kind: 'micro', brief, itemRefs, microStep });
}

export function hashDailyUseJob(
  brief: LessonBrief,
  itemRefs: KnownIdTl[],
  recycle: unknown,
): string {
  return inputHash({ kind: 'daily_use', brief, itemRefs, recycle });
}

export function hashRealWorldJob(
  brief: LessonBrief,
  itemRefs: KnownIdTl[],
  authored: unknown,
): string {
  return inputHash({ kind: 'real_world', brief, itemRefs, authored });
}

export function hashContinuityJob(
  brief: LessonBrief,
  pageSummaries: unknown,
): string {
  return inputHash({ kind: 'continuity', brief, pageSummaries });
}

export function hashAssembleJob(upstreamHashes: string[]): string {
  return inputHash({ kind: 'assemble', upstreamHashes: [...upstreamHashes].sort() });
}

/** Mark done jobs stale when their recomputed hash differs. */
export async function markStaleByHash(
  jobs: V2JobDoc[],
  recompute: (job: V2JobDoc) => string | null,
): Promise<string[]> {
  const staleIds: string[] = [];
  for (const job of jobs) {
    if (job.status !== 'done') continue;
    const next = recompute(job);
    if (next == null) continue;
    if (job.input_hash && job.input_hash !== next) {
      await V2JobModel().updateOne(
        { _id: job._id, status: 'done' },
        { $set: { status: 'stale', input_hash: next } },
      );
      staleIds.push(String(job._id));
    }
  }
  return staleIds;
}

export type EnqueueDagResult = {
  lesson_id: string;
  day: number;
  version: number;
  target_lang: string;
  jobIds: string[];
};

/**
 * Create draft + full job DAG for a day.
 * Reuses the existing day×lang version in place (no bump).
 * Page count starts as placeholder (1); after outline, expand page jobs.
 */
export async function enqueueLessonDag(opts: {
  day: number;
  targetLang?: string;
  known: KnownIdTl[];
  /** Tag all jobs with this bulk batch id (24). */
  batchId?: string;
}): Promise<EnqueueDagResult> {
  if (!mongoConfigured()) throw new Error('MongoDB not configured');
  await connectMongo();
  const target_lang = opts.targetLang ?? 'pt-PT';
  const lesson_id = lessonIdFor(opts.day, target_lang);
  const spec = getDaySpec(target_lang, opts.day);
  const brief = buildLessonBrief(spec);
  const batchFields = opts.batchId ? { batch_id: opts.batchId } : {};

  const draft = await resetDraftForRegen({
    day: opts.day,
    targetLang: target_lang,
    pack: {
      lesson: {
        id: lesson_id,
        target_lang,
        day: opts.day,
        kind: 'lesson',
        pages: [],
      },
      items: [],
      pages: [],
      questions: [],
    },
    meta: {
      regen_round: 0,
      flagged: false,
      timing: [],
      job_graph: true,
      text_ready: false,
      ...(opts.batchId ? { batch_id: opts.batchId } : {}),
    },
  });

  const version = draft.version;
  const Job = V2JobModel();

  // Wipe prior DAGs / stories so regenerate cannot race old version jobs.
  await Job.deleteMany({ day: opts.day, target_lang });
  await V2StoryModel().deleteMany({ day: opts.day, target_lang });

  const { markPacksStaleForLesson } = await import(
    '@/lib/v2/generation/pack/save'
  );
  await markPacksStaleForLesson({
    day: opts.day,
    targetLang: target_lang,
    lessonVersion: version,
    force: true,
    reason: `lesson regenerated at v${version}`,
  });

  const itemsHash = hashItemsJob(brief, opts.known, {
    core_items: brief.core_items.map((c) => ({
      id: c.id,
      kind: c.kind,
      tl: c.tl,
    })),
    recycle_ids: brief.recycle_ids,
    no_new_items: brief.no_new_items,
    early: brief.early_chunks_tl ?? [],
  });

  // Hard/soft edges per 24 §4.1
  const itemsJob = await Job.create({
    kind: 'items',
    lesson_id,
    day: opts.day,
    target_lang,
    version,
    status: 'queued',
    depends_on: [],
    input_hash: itemsHash,
    ...batchFields,
  });

  const storyJob = await Job.create({
    kind: 'story',
    lesson_id,
    day: opts.day,
    target_lang,
    version,
    status: 'queued',
    depends_on: [hardDep(itemsJob._id)],
    input_hash: '',
    ...batchFields,
  });

  // story → outline is soft (day continues without a story)
  const outlineJob = await Job.create({
    kind: 'outline',
    lesson_id,
    day: opts.day,
    target_lang,
    version,
    status: 'queued',
    depends_on: [softDep(storyJob._id), hardDep(itemsJob._id)],
    input_hash: '',
    ...batchFields,
  });

  const microJob = await Job.create({
    kind: 'micro',
    lesson_id,
    day: opts.day,
    target_lang,
    version,
    status: 'queued',
    depends_on: [hardDep(outlineJob._id)],
    input_hash: '',
    ...batchFields,
  });

  const dailyJob = await Job.create({
    kind: 'daily_use',
    lesson_id,
    day: opts.day,
    target_lang,
    version,
    status: 'queued',
    depends_on: [hardDep(outlineJob._id)],
    input_hash: '',
    ...batchFields,
  });

  const realWorldJob = await Job.create({
    kind: 'real_world',
    lesson_id,
    day: opts.day,
    target_lang,
    version,
    status: 'queued',
    depends_on: [hardDep(itemsJob._id)],
    input_hash: '',
    ...batchFields,
  });

  // outline hard; real_world soft for questions
  const questionsJob = await Job.create({
    kind: 'questions',
    lesson_id,
    day: opts.day,
    target_lang,
    version,
    status: 'queued',
    depends_on: [hardDep(outlineJob._id), softDep(realWorldJob._id)],
    input_hash: '',
    ...batchFields,
  });

  const continuityJob = await Job.create({
    kind: 'continuity',
    lesson_id,
    day: opts.day,
    target_lang,
    version,
    status: 'queued',
    depends_on: [
      hardDep(outlineJob._id),
      softDep(microJob._id),
      softDep(dailyJob._id),
      softDep(questionsJob._id),
      softDep(realWorldJob._id),
    ],
    input_hash: '',
    ...batchFields,
  });

  const assembleJob = await Job.create({
    kind: 'assemble',
    lesson_id,
    day: opts.day,
    target_lang,
    version,
    status: 'queued',
    depends_on: [
      softDep(continuityJob._id),
      softDep(microJob._id),
      softDep(dailyJob._id),
      softDep(questionsJob._id),
      softDep(realWorldJob._id),
      hardDep(outlineJob._id),
    ],
    input_hash: '',
    ...batchFields,
  });

  const langCheckJob = await Job.create({
    kind: 'lang_check',
    lesson_id,
    day: opts.day,
    target_lang,
    version,
    status: 'queued',
    depends_on: [softDep(assembleJob._id)],
    input_hash: '',
    ...batchFields,
  });

  const chatScriptJob = await Job.create({
    kind: 'chat_script',
    lesson_id,
    day: opts.day,
    target_lang,
    version,
    status: 'queued',
    depends_on: [softDep(assembleJob._id)],
    input_hash: '',
    ...batchFields,
  });

  await updateDraft({
    day: opts.day,
    targetLang: target_lang,
    version,
    meta: {
      job_graph: true,
      regen_round: 0,
    },
    mergeMeta: true,
  });

  return {
    lesson_id,
    day: opts.day,
    version,
    target_lang,
    jobIds: [
      String(itemsJob._id),
      String(storyJob._id),
      String(outlineJob._id),
      String(questionsJob._id),
      String(microJob._id),
      String(dailyJob._id),
      String(realWorldJob._id),
      String(continuityJob._id),
      String(assembleJob._id),
      String(langCheckJob._id),
      String(chatScriptJob._id),
    ],
  };
}

/** After outline finishes, create page jobs and wire continuity/assemble deps. */
export async function expandPageJobs(opts: {
  day: number;
  targetLang: string;
  version: number;
  outline: OutlineResult;
  items: Item[];
}): Promise<void> {
  await connectMongo();
  const lesson_id = lessonIdFor(opts.day, opts.targetLang);
  const Job = V2JobModel();
  const brief = buildLessonBrief(
    getDaySpec(opts.targetLang ?? 'pt-PT', opts.day),
  );

  const outlineJob = await Job.findOne({
    lesson_id,
    version: opts.version,
    kind: 'outline',
  });
  const microJob = await Job.findOne({
    lesson_id,
    version: opts.version,
    kind: 'micro',
  });
  const dailyJob = await Job.findOne({
    lesson_id,
    version: opts.version,
    kind: 'daily_use',
  });
  const realWorldJob = await Job.findOne({
    lesson_id,
    version: opts.version,
    kind: 'real_world',
  });
  const continuityJob = await Job.findOne({
    lesson_id,
    version: opts.version,
    kind: 'continuity',
  });
  const assembleJob = await Job.findOne({
    lesson_id,
    version: opts.version,
    kind: 'assemble',
  });

  if (!outlineJob || !continuityJob || !assembleJob) return;

  // Remove any existing page/critic jobs for this version (keep day-level questions).
  await Job.deleteMany({
    lesson_id,
    version: opts.version,
    kind: { $in: ['page', 'critic'] },
  });

  // Drop legacy per-page questions jobs if any remain from older graphs.
  await Job.deleteMany({
    lesson_id,
    version: opts.version,
    kind: 'questions',
    page_index: { $ne: null },
  });

  const batchId = (outlineJob as { batch_id?: string }).batch_id;
  const batchFields = batchId ? { batch_id: batchId } : {};

  const pageIds: mongoose.Types.ObjectId[] = [];
  const criticIds: mongoose.Types.ObjectId[] = [];
  for (const entry of opts.outline.pages) {
    // Story pointers (intro + test) are owned by story/assemble — no LLM page/critic.
    // real_world is code-built from its own soft job — no LLM page/critic.
    const isStoryPointer =
      entry.role === 'intro' ||
      entry.role === 'test' ||
      (entry.index === 0 && entry.preset === 'story');
    if (isStoryPointer || entry.preset === 'real_world') continue;

    const allowedIds = new Set([...entry.introduces, ...entry.assumes]);
    const allowed = opts.items.filter((i) => allowedIds.has(i.id));
    const hash = hashPageJob(brief, entry, allowed);
    // outline → page is hard
    const pageJob = await Job.create({
      kind: 'page',
      lesson_id,
      day: opts.day,
      target_lang: opts.targetLang,
      version: opts.version,
      page_index: entry.index,
      page_id: entry.page_id,
      status: 'queued',
      depends_on: [hardDep(outlineJob._id)],
      input_hash: hash,
      ...batchFields,
    });
    pageIds.push(pageJob._id as mongoose.Types.ObjectId);

    // page → critic soft (one page fail doesn't kill the day via critic)
    const criticJob = await Job.create({
      kind: 'critic',
      lesson_id,
      day: opts.day,
      target_lang: opts.targetLang,
      version: opts.version,
      page_index: entry.index,
      page_id: entry.page_id,
      status: 'queued',
      depends_on: [softDep(pageJob._id)],
      input_hash: inputHash({ kind: 'critic', brief, entry, pageHash: hash }),
      ...batchFields,
    });
    criticIds.push(criticJob._id as mongoose.Types.ObjectId);
  }

  let questionsJob = await Job.findOne({
    lesson_id,
    version: opts.version,
    kind: 'questions',
    $or: [{ page_index: null }, { page_index: { $exists: false } }],
  });
  const qDeps: DepEdge[] = [
    hardDep(outlineJob._id),
    ...(realWorldJob ? [softDep(realWorldJob._id)] : []),
  ];
  const rwIdsForHash = opts.items
    .filter(
      (i) =>
        i.id.startsWith('phrase.rw.') ||
        (i as { real_world?: boolean }).real_world,
    )
    .map((i) => i.id);
  if (!questionsJob) {
    questionsJob = await Job.create({
      kind: 'questions',
      lesson_id,
      day: opts.day,
      target_lang: opts.targetLang,
      version: opts.version,
      status: 'queued',
      depends_on: qDeps,
      input_hash: hashQuestionsJob(
        brief,
        itemsAsKnown(opts.items),
        opts.outline.pages,
        rwIdsForHash,
      ),
      ...batchFields,
    });
  } else {
    await Job.updateOne(
      { _id: questionsJob._id },
      {
        $set: {
          input_hash: hashQuestionsJob(
            brief,
            itemsAsKnown(opts.items),
            opts.outline.pages,
            rwIdsForHash,
          ),
          depends_on: qDeps,
          ...batchFields,
        },
      },
    );
  }

  const contDeps: DepEdge[] = [
    ...criticIds.map((id) => softDep(id)),
    softDep(questionsJob._id),
    ...(microJob ? [softDep(microJob._id)] : []),
    ...(dailyJob ? [softDep(dailyJob._id)] : []),
    ...(realWorldJob ? [softDep(realWorldJob._id)] : []),
    hardDep(outlineJob._id),
  ];

  await Job.updateOne(
    { _id: continuityJob._id },
    { $set: { depends_on: contDeps, ...batchFields } },
  );

  // pages soft for assemble; outline hard
  const assembleDeps: DepEdge[] = [
    softDep(continuityJob._id),
    ...pageIds.map((id) => softDep(id)),
    ...criticIds.map((id) => softDep(id)),
    softDep(questionsJob._id),
    ...(microJob ? [softDep(microJob._id)] : []),
    ...(dailyJob ? [softDep(dailyJob._id)] : []),
    ...(realWorldJob ? [softDep(realWorldJob._id)] : []),
    hardDep(outlineJob._id),
  ];

  await Job.updateOne(
    { _id: assembleJob._id },
    { $set: { depends_on: assembleDeps, ...batchFields } },
  );
}

export async function listJobsForVersion(
  day: number,
  version: number,
  targetLang = 'pt-PT',
): Promise<JobView[]> {
  if (!mongoConfigured()) return [];
  await connectMongo();
  const docs = await V2JobModel()
    .find({ day, target_lang: targetLang, version })
    .sort({ kind: 1, page_index: 1 });
  return docs.map(docToJobView);
}

const CLAIM_WINDOW = 300;

async function tryClaimJob(
  jobId: mongoose.Types.ObjectId | string,
  workerId: string,
  lease: Date,
): Promise<JobView | null> {
  const now = new Date();
  const updated = await V2JobModel().findOneAndUpdate(
    {
      _id: jobId,
      status: 'queued',
      $or: [
        { not_before: { $exists: false } },
        { not_before: null },
        { not_before: { $lte: now } },
      ],
    },
    {
      $set: {
        status: 'running',
        worker_id: workerId,
        lease_expires_at: lease,
      },
      $unset: { not_before: 1 },
    },
    { returnDocument: 'after' },
  );
  return updated ? docToJobView(updated as V2JobDoc) : null;
}

/** Image jobs — only claimed when `filter.kinds` includes them (admin images button). */
export const IMAGE_JOB_KINDS: readonly V2JobKind[] = ['image_specs', 'image'];

/**
 * Claim up to `limit` ready queued jobs.
 * Round-robin across days so one day's fan-out cannot starve others (24 §5).
 *
 * Default (no `kinds` filter): **skips image / image_specs**. Lesson text never
 * waits on images (`00` §10); image drains pass `kinds` explicitly.
 */
export type ClaimJobsFilter = {
  day?: number;
  version?: number;
  targetLang?: string;
  kinds?: V2JobKind[];
  batchId?: string;
  /** Only jobs that belong to some bulk batch (24). */
  hasBatchId?: boolean;
  /** When true, skip round-robin and use FIFO (legacy single-day drains). */
  fifo?: boolean;
};

/**
 * Round-robin: pick the oldest ready job from each day in turn.
 * Pure helper exported for tests.
 */
export function pickRoundRobinByDay<T extends { day: number; id: string }>(
  ready: T[],
  limit: number,
): T[] {
  if (limit <= 0 || !ready.length) return [];
  const byDay = new Map<number, T[]>();
  for (const job of ready) {
    const list = byDay.get(job.day) ?? [];
    list.push(job);
    byDay.set(job.day, list);
  }
  const days = [...byDay.keys()].sort((a, b) => a - b);
  const claimed: T[] = [];
  const claimedIds = new Set<string>();
  while (claimed.length < limit) {
    let progressed = false;
    for (const day of days) {
      if (claimed.length >= limit) break;
      const list = byDay.get(day);
      if (!list?.length) continue;
      const next = list.shift()!;
      if (claimedIds.has(next.id)) continue;
      claimed.push(next);
      claimedIds.add(next.id);
      progressed = true;
    }
    if (!progressed) break;
  }
  return claimed;
}

export async function claimReadyJobs(
  workerId: string,
  limit: number,
  filter?: ClaimJobsFilter,
): Promise<JobView[]> {
  await connectMongo();
  const lease = new Date(Date.now() + 10 * 60 * 1000);
  const claimed: JobView[] = [];
  const claimedIds = new Set<string>();
  let skippedDeps = 0;
  let scanned = 0;

  const scope: Record<string, unknown> = {};
  if (filter?.day != null) scope.day = filter.day;
  if (filter?.version != null) scope.version = filter.version;
  if (filter?.targetLang) scope.target_lang = filter.targetLang;
  if (filter?.batchId) scope.batch_id = filter.batchId;
  else if (filter?.hasBatchId) {
    scope.batch_id = { $exists: true, $nin: [null, ''] };
  }
  if (filter?.kinds?.length) {
    scope.kind = { $in: filter.kinds };
  } else {
    scope.kind = { $nin: [...IMAGE_JOB_KINDS] };
  }

  // Reclaim expired — never leave killed mid-job as running
  await V2JobModel().updateMany(
    { status: 'running', lease_expires_at: { $lt: new Date() }, ...scope },
    { $set: { status: 'queued' }, $unset: { worker_id: 1, lease_expires_at: 1 } },
  );

  const now = new Date();
  const notBeforeReady = {
    $or: [
      { not_before: { $exists: false } },
      { not_before: null },
      { not_before: { $lte: now } },
    ],
  };

  const useRoundRobin = !filter?.fifo && filter?.day == null;

  if (!useRoundRobin) {
    // Legacy / single-day: zero-dep roots first, then FIFO window
    const roots = await V2JobModel()
      .find({
        status: 'queued',
        kind: { $exists: true },
        ...scope,
        $and: [
          notBeforeReady,
          {
            $or: [
              { depends_on: { $exists: false } },
              { depends_on: { $size: 0 } },
              { depends_on: [] },
            ],
          },
        ],
      })
      .sort({ createdAt: 1 })
      .limit(limit);

    for (const job of roots) {
      if (claimed.length >= limit) break;
      scanned += 1;
      const view = await tryClaimJob(job._id, workerId, lease);
      if (view) {
        claimed.push(view);
        claimedIds.add(view.id);
      }
    }

    if (claimed.length < limit) {
      const queued = await V2JobModel()
        .find({
          status: 'queued',
          kind: { $exists: true },
          ...scope,
          ...notBeforeReady,
        })
        .sort({ createdAt: 1 })
        .limit(CLAIM_WINDOW);

      for (const job of queued) {
        if (claimed.length >= limit) break;
        const id = String(job._id);
        if (claimedIds.has(id)) continue;
        scanned += 1;
        if (!(await depsReadyWithEdges(job.depends_on as unknown[]))) {
          skippedDeps += 1;
          continue;
        }
        const view = await tryClaimJob(job._id, workerId, lease);
        if (view) {
          claimed.push(view);
          claimedIds.add(view.id);
        }
      }
    }
  } else {
    // Round-robin across days (24 §5)
    const queued = await V2JobModel()
      .find({
        status: 'queued',
        kind: { $exists: true },
        ...scope,
        ...notBeforeReady,
      })
      .sort({ createdAt: 1 })
      .limit(CLAIM_WINDOW);

    const ready: { id: string; day: number; _id: mongoose.Types.ObjectId }[] =
      [];
    for (const job of queued) {
      scanned += 1;
      if (!(await depsReadyWithEdges(job.depends_on as unknown[]))) {
        skippedDeps += 1;
        continue;
      }
      ready.push({
        id: String(job._id),
        day: job.day,
        _id: job._id as mongoose.Types.ObjectId,
      });
    }

    const picks = pickRoundRobinByDay(ready, limit);
    for (const pick of picks) {
      const view = await tryClaimJob(pick._id, workerId, lease);
      if (view) {
        claimed.push(view);
        claimedIds.add(view.id);
      }
    }
  }

  if (claimed.length === 0 && scanned > 0) {
    console.info(
      `[v2-gen:claim] claimed=0 skipped_deps=${skippedDeps} scanned=${scanned} window=${CLAIM_WINDOW}`,
    );
  } else if (claimed.length > 0) {
    console.info(
      `[v2-gen:claim] claimed=${claimed.length} kinds=${claimed.map((j) => j.kind).join(',')} skipped_deps=${skippedDeps} scanned=${scanned}`,
    );
  }

  return claimed;
}

export async function requeueJob(jobId: string): Promise<JobView | null> {
  await connectMongo();
  const { requeued } = await requeueFailedAndUnblock(jobId);
  if (!requeued.length) return null;
  const doc = await V2JobModel().findById(jobId);
  return doc ? docToJobView(doc as V2JobDoc) : null;
}

/**
 * Requeue (or create) the day-level questions job for the latest lesson version,
 * then requeue assemble + lang_check so page.check / practice stay in sync.
 */
export async function enqueueQuestionsRegen(opts: {
  day: number;
  targetLang?: string;
}): Promise<{
  day: number;
  version: number;
  target_lang: string;
  questionsJobId: string;
  requeued: string[];
}> {
  if (!mongoConfigured()) {
    throw new Error('MongoDB not configured');
  }
  await connectMongo();
  const target_lang = opts.targetLang ?? 'pt-PT';
  const day = opts.day;

  const latest = await V2JobModel()
    .find({ day, target_lang, kind: { $exists: true } })
    .sort({ version: -1 })
    .limit(1);
  if (!latest[0]) {
    throw new Error(`No jobs for day ${day} — generate the lesson first`);
  }
  const version = latest[0].version as number;
  const lesson_id = lessonIdFor(day, target_lang);

  const draft = await getLessonVersion(day, version, target_lang);
  if (!draft) {
    throw new Error(`No lesson draft day=${day} v${version}`);
  }
  const data = draft.data as PartialLessonData & { outline?: OutlineResult };
  const items = (data.items ?? []) as Item[];
  const outline =
    (data.outline as OutlineResult | undefined) ??
    (draft.meta?.outline as OutlineResult | undefined);
  if (!outline?.pages?.length) {
    throw new Error('outline/items required — finish outline before regenerating questions');
  }
  if (!items.length) {
    throw new Error('outline/items required — item bank is empty');
  }
  // Ensure outline is on data for the questions worker
  if (!(data.outline as OutlineResult | undefined)?.pages?.length) {
    await updateDraft({
      day,
      targetLang: target_lang,
      version,
      pack: { ...data, outline },
    });
  }

  const Job = V2JobModel();
  const outlineJob = await Job.findOne({
    lesson_id,
    version,
    kind: 'outline',
  });
  if (!outlineJob) {
    throw new Error('outline job missing for this version');
  }

  const brief = buildLessonBrief(getDaySpec(target_lang, day));
  const realWorldJob = await Job.findOne({
    lesson_id,
    version,
    kind: 'real_world',
  });
  const qDeps = [outlineJob._id, realWorldJob?._id].filter(
    Boolean,
  ) as mongoose.Types.ObjectId[];
  const rwIdsForHash = items
    .filter(
      (i) =>
        i.id.startsWith('phrase.rw.') ||
        (i as { real_world?: boolean }).real_world,
    )
    .map((i) => i.id);
  let questionsJob = await Job.findOne({
    lesson_id,
    version,
    kind: 'questions',
    $or: [{ page_index: null }, { page_index: { $exists: false } }],
  });

  if (!questionsJob) {
    questionsJob = await Job.create({
      kind: 'questions',
      lesson_id,
      day,
      target_lang,
      version,
      status: 'queued',
      depends_on: qDeps,
      input_hash: hashQuestionsJob(
        brief,
        itemsAsKnown(items),
        outline.pages,
        rwIdsForHash,
      ),
    });
  } else {
    await Job.updateOne(
      { _id: questionsJob._id },
      {
        $set: {
          status: 'queued',
          depends_on: qDeps,
          input_hash: hashQuestionsJob(
            brief,
            itemsAsKnown(items),
            outline.pages,
            rwIdsForHash,
          ),
        },
        $unset: { error: 1, worker_id: 1, lease_expires_at: 1 },
      },
    );
  }

  const requeued: string[] = ['questions'];
  const questionsJobId = String(questionsJob._id);
  const qOid = questionsJob._id as mongoose.Types.ObjectId;

  const assembleJob = await Job.findOne({ lesson_id, version, kind: 'assemble' });
  if (assembleJob) {
    const deps = (assembleJob.depends_on ?? []).map(String);
    if (!deps.includes(questionsJobId)) {
      await Job.updateOne(
        { _id: assembleJob._id },
        {
          $set: {
            status: 'queued',
            depends_on: [...(assembleJob.depends_on ?? []), qOid],
          },
          $unset: { error: 1, worker_id: 1, lease_expires_at: 1 },
        },
      );
    } else {
      await requeueJob(String(assembleJob._id));
    }
    requeued.push('assemble');
  }

  const langCheckJob = await Job.findOne({
    lesson_id,
    version,
    kind: 'lang_check',
  });
  if (langCheckJob) {
    await requeueJob(String(langCheckJob._id));
    requeued.push('lang_check');
  }

  return {
    day,
    version,
    target_lang,
    questionsJobId,
    requeued,
  };
}

/**
 * Requeue only the story job for the latest version.
 * Never requeues outline / pages / questions / assemble.
 * After success, processLessonJob calls linkStoryIntoLesson when outline is already done.
 */
/** Re-queue (or create) the soft chat_script job alone (23 C3). */
export async function enqueueChatScriptRegen(opts: {
  day: number;
  targetLang?: string;
  version?: number;
}): Promise<{ jobId: string; day: number; version: number }> {
  if (!mongoConfigured()) {
    throw new Error('MongoDB not configured');
  }
  await connectMongo();
  const target_lang = opts.targetLang ?? 'pt-PT';
  const day = opts.day;
  const Job = V2JobModel();
  let version = opts.version;
  if (version == null) {
    const latest = await Job.find({ day, target_lang, kind: { $exists: true } })
      .sort({ version: -1 })
      .limit(1);
    if (!latest[0]) {
      throw new Error(`No jobs for day ${day} — generate the lesson first`);
    }
    version = latest[0].version as number;
  }
  const lesson_id = lessonIdFor(day, target_lang);
  const assembleJob = await Job.findOne({
    lesson_id,
    version,
    kind: 'assemble',
  });
  if (!assembleJob || (assembleJob.status !== 'done' && assembleJob.status !== 'skipped')) {
    throw new Error('assemble must be done before regenerating chat_script');
  }

  let chatJob = await Job.findOne({
    lesson_id,
    version,
    kind: 'chat_script',
  });
  if (!chatJob) {
    chatJob = await Job.create({
      kind: 'chat_script',
      lesson_id,
      day,
      target_lang,
      version,
      status: 'queued',
      depends_on: [assembleJob._id],
      input_hash: '',
    });
  } else {
    await Job.updateOne(
      { _id: chatJob._id },
      {
        $set: {
          status: 'queued',
          depends_on: [assembleJob._id],
        },
        $unset: { error: 1, worker_id: 1, lease_expires_at: 1 },
      },
    );
  }
  return { jobId: String(chatJob._id), day, version };
}

export async function enqueueStoryRegen(opts: {
  day: number;
  targetLang?: string;
}): Promise<{
  day: number;
  version: number;
  target_lang: string;
  storyJobId: string;
}> {
  if (!mongoConfigured()) {
    throw new Error('MongoDB not configured');
  }
  await connectMongo();
  const target_lang = opts.targetLang ?? 'pt-PT';
  const day = opts.day;

  const latest = await V2JobModel()
    .find({ day, target_lang, kind: { $exists: true } })
    .sort({ version: -1 })
    .limit(1);
  if (!latest[0]) {
    throw new Error(`No jobs for day ${day} — generate the lesson first`);
  }
  const version = latest[0].version as number;
  const lesson_id = lessonIdFor(day, target_lang);

  const Job = V2JobModel();
  const itemsJob = await Job.findOne({ lesson_id, version, kind: 'items' });
  if (!itemsJob || itemsJob.status !== 'done') {
    throw new Error('items job must be done before regenerating story');
  }

  const draft = await getLessonVersion(day, version, target_lang);
  if (!draft) {
    throw new Error(`No lesson draft day=${day} v${version}`);
  }
  const data = draft.data as PartialLessonData;
  const items = (data.items ?? []) as Item[];
  if (!items.length) {
    throw new Error('item bank is empty — finish items before regenerating story');
  }

  const spec = getDaySpec(target_lang, day);
  const brief = buildLessonBrief(spec);
  let storyJob = await Job.findOne({ lesson_id, version, kind: 'story' });
  const storyHash = hashStoryJob(brief, itemsAsKnown(items), {
    chat_character: brief.chat_character,
    grammar_focus: spec.grammar
      ? {
          id: spec.grammar.id,
          description: spec.grammar.rule_eg,
          layout: spec.grammar.layout,
        }
      : undefined,
    is_story: spec.kind === 'story',
  });

  if (!storyJob) {
    storyJob = await Job.create({
      kind: 'story',
      lesson_id,
      day,
      target_lang,
      version,
      status: 'queued',
      depends_on: [itemsJob._id],
      input_hash: storyHash,
    });
  } else {
    await Job.updateOne(
      { _id: storyJob._id },
      {
        $set: {
          status: 'queued',
          depends_on: [itemsJob._id],
          input_hash: storyHash,
        },
        $unset: { error: 1, worker_id: 1, lease_expires_at: 1, handoff: 1 },
      },
    );
  }

  return {
    day,
    version,
    target_lang,
    storyJobId: String(storyJob._id),
  };
}

/**
 * After a late story success (admin regen), attach story_id + page 0 without
 * re-running outline/pages/questions.
 */
export async function linkStoryIntoLesson(opts: {
  day: number;
  version: number;
  targetLang?: string;
  storyHandoff: StoryHandoff;
}): Promise<void> {
  await connectMongo();
  const target_lang = opts.targetLang ?? 'pt-PT';
  const lesson = await getLessonVersion(opts.day, opts.version, target_lang);
  if (!lesson) throw new Error(`No draft day=${opts.day} v${opts.version}`);
  const data = lesson.data as PartialLessonData & {
    outline?: OutlineResult;
    pages?: (Page | null)[];
    lesson?: Record<string, unknown>;
  };
  const outline = data.outline;
  if (!outline?.pages?.length) {
    // Outline not ready yet — handoff alone is enough; outline will pick it up.
    return;
  }

  const story_id = opts.storyHandoff.story_id;
  type OutlinePage = OutlineResult['pages'][number];
  let pages: OutlinePage[] = [...outline.pages];
  const hasIntro = pages.some(
    (p) => p.role === 'intro' || (p.index === 0 && p.preset === 'story'),
  );
  if (!hasIntro) {
    const intro: OutlinePage = {
      index: 0,
      page_id: 'p0_story',
      preset: 'story',
      mode: modeForPreset('story'),
      role: 'intro',
      title: 'القصة',
      purpose: 'شوف الموقف قبل التفصيل',
      introduces: [],
      assumes: [
        ...((data.lesson as { recycle_ids?: string[] } | undefined)
          ?.recycle_ids ?? []),
      ],
      handoff: `story_id:${story_id}`,
    };
    pages = [intro, ...pages].map((p, i) => ({
      ...p,
      index: i,
      page_id: `p${i}_${p.preset}`,
    }));
  } else {
    pages = pages.map((p) =>
      p.role === 'intro' || p.preset === 'story'
        ? { ...p, handoff: `story_id:${story_id}` }
        : p,
    );
  }

  const stubIntro = {
    id: pages[0]!.page_id,
    preset: 'story' as const,
    mode: modeForPreset('story'),
    role: 'intro' as const,
    story_id,
    title: [{ text: 'القصة', lang: 'eg' as const }],
    blocks: [] as Page['blocks'],
  };

  const existingPages = Array.isArray(data.pages) ? [...data.pages] : [];
  let nextPages: (Page | null)[] = existingPages.map((p) => p ?? null);
  if (!hasIntro) {
    nextPages = [stubIntro as unknown as Page, ...nextPages];
  } else {
    nextPages = nextPages.map((p, i) => {
      if (i === 0 || (p && p.preset === 'story')) {
        return { ...(p ?? {}), ...stubIntro, id: pages[0]!.page_id } as Page;
      }
      return p;
    });
    if (!nextPages[0]) nextPages[0] = stubIntro as unknown as Page;
  }

  const nextOutline: OutlineResult = { ...outline, pages };
  const prevLesson = (data.lesson ?? {}) as PartialLessonData['lesson'] &
    Record<string, unknown>;
  await updateDraft({
    day: opts.day,
    targetLang: target_lang,
    version: opts.version,
    pack: {
      ...data,
      outline: nextOutline,
      lesson: {
        ...prevLesson,
        id: lessonIdFor(opts.day, target_lang),
        target_lang,
        day: opts.day,
        kind: (prevLesson?.kind as 'lesson' | 'story' | 'review') ?? 'lesson',
        story_id,
        pages: pages.map((p) => p.page_id),
      },
      pages: nextPages,
    },
    meta: { story_missing: false, outline: nextOutline },
    mergeMeta: true,
  });
  await setDraftHandoff({
    day: opts.day,
    targetLang: target_lang,
    version: opts.version,
    key: 'story',
    value: opts.storyHandoff,
  });
}

export async function requeueStale(
  day: number,
  version: number,
  targetLang = 'pt-PT',
): Promise<number> {
  await connectMongo();
  const res = await V2JobModel().updateMany(
    { day, target_lang: targetLang, version, status: 'stale' },
    {
      $set: { status: 'queued' },
      $unset: { error: 1, worker_id: 1, lease_expires_at: 1 },
    },
  );
  return res.modifiedCount ?? 0;
}

export async function loadDraftData(
  day: number,
  version: number,
  targetLang = 'pt-PT',
): Promise<PartialLessonData & { meta?: Record<string, unknown> }> {
  const lesson = await getLessonVersion(day, version, targetLang);
  if (!lesson) throw new Error(`No draft day=${day} v${version}`);
  return {
    ...(lesson.data as PartialLessonData),
    meta: lesson.meta as Record<string, unknown>,
  };
}

export function itemsAsKnown(items: Item[]): KnownIdTl[] {
  return items
    .map((i) => itemIdTypeTl(i))
    .filter((x): x is KnownIdTl => !!x);
}

/**
 * After a hand-edit of draft items, recompute hashes and mark done jobs stale
 * when their hash inputs changed.
 */
export async function rehashAfterItemEdit(opts: {
  day: number;
  version: number;
  targetLang?: string;
  items: Item[];
}): Promise<string[]> {
  await connectMongo();
  const target_lang = opts.targetLang ?? 'pt-PT';
  const spec = getDaySpec(target_lang, opts.day);
  const brief = buildLessonBrief(spec);
  const known = itemsAsKnown(opts.items);
  const lesson = await getLessonVersion(opts.day, opts.version, target_lang);
  if (!lesson) throw new Error('No lesson version');
  const data = lesson.data as PartialLessonData & {
    outline?: OutlineResult;
    pages?: unknown[];
  };
  const outline =
    data.outline ??
    (lesson.meta?.outline as OutlineResult | undefined) ??
    undefined;
  const jobs = await V2JobModel().find({
    day: opts.day,
    target_lang,
    version: opts.version,
  });

  return markStaleByHash(jobs, (job) => {
    switch (job.kind) {
      case 'story':
        return hashStoryJob(brief, known, {
          core_items: brief.core_items,
          recycle_ids: brief.recycle_ids,
        });
      case 'outline':
        return hashOutlineJob(
          brief,
          known,
          brief.planned_presets.map((preset) => ({ preset })),
          (lesson.meta as { handoffs?: { story?: unknown } } | undefined)
            ?.handoffs?.story,
        );
      case 'page': {
        if (!outline) return null;
        const entry = outline.pages.find((p) => p.index === job.page_index);
        if (!entry) return null;
        const allowedIds = new Set([...entry.introduces, ...entry.assumes]);
        const allowed = opts.items.filter((i) => allowedIds.has(i.id));
        return hashPageJob(brief, entry, allowed);
      }
      case 'questions': {
        const rwIds = opts.items
          .filter(
            (i) =>
              i.id.startsWith('phrase.rw.') ||
              (i as { real_world?: boolean }).real_world,
          )
          .map((i) => i.id);
        return hashQuestionsJob(brief, known, outline?.pages ?? [], rwIds);
      }
      case 'micro':
        return hashMicroJob(brief, known, spec.micro_step ?? undefined);
      case 'daily_use':
        return hashDailyUseJob(brief, known, brief.recycle_ids);
      case 'real_world':
        return hashRealWorldJob(brief, known, brief.authored_real_world);
      case 'continuity': {
        const pages = (data.pages as { id?: string; preset?: string }[]) ?? [];
        return hashContinuityJob(
          brief,
          pages
            .filter(Boolean)
            .map((p) => ({ id: p?.id, preset: p?.preset })),
        );
      }
      case 'assemble': {
        const upstream = jobs
          .filter((j) => j.kind !== 'assemble' && j.input_hash)
          .map((j) => j.input_hash!);
        return hashAssembleJob(upstream);
      }
      case 'items':
        return null; // hand-edit does not stale the items job itself
      default:
        return null;
    }
  });
}

export type { LessonPack };
