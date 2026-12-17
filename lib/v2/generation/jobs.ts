import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2JobModel } from '@/lib/v2/mongo/models';
import type { Item } from '@/lib/v2/content/items';
import type { Page } from '@/lib/v2/content/page';
import type { Micro, Question, SpeakPrompt } from '@/lib/v2/content/lesson';
import { allowIdsForPage } from './lesson/pageAllow';
import { buildLessonBrief } from './lesson/brief';
import { itemIdTypeTl } from './lesson/hash';
import {
  claimReadyJobs,
  enqueueLessonDag,
  enqueueQuestionsRegen,
  enqueueStoryRegen,
  expandPageJobs,
  IMAGE_JOB_KINDS,
  linkStoryIntoLesson,
  hashAssembleJob,
  hashContinuityJob,
  hashDailyUseJob,
  hashMicroJob,
  hashOutlineJob,
  hashQuestionsJob,
  hashRealWorldJob,
  hashStoryJob,
  itemsAsKnown,
  lessonIdFor,
  listJobsForVersion,
  loadDraftData,
  requeueJob,
  requeueStale,
  type ClaimJobsFilter,
  type JobView,
} from './lesson/graph';
import {
  processImageJob,
  processImageSpecsJob,
} from './runImageJobs';
import {
  buildDayDigest,
  buildItemDigest,
  buildMicroHandoff,
  buildOutlineHandoff,
  buildPageDigest,
  buildQuestionDigest,
  buildStoryHandoff,
  handoffKey,
  neighborStubs,
  newAndRecycleDigest,
  phraseDigest,
  selectKnownForDay,
  type DayDigest,
  type MicroHandoff,
  type PageDigest,
  type StoryHandoff,
} from './lesson/handoffs';
import { coreTlById } from './lesson/coreItems';
import { getDaySpec } from './lesson/daySpec';
import { loadKnownItemMap, loadKnownItems } from './lesson/registry';
import { progressFromExtras } from './lesson/tiers';
import {
  getLatestLesson,
  setDraftHandoff,
  updateDraft,
  updateDraftFields,
  updateDraftPage,
} from './lesson/save';
import { runAssembleJob } from './lesson/jobs/runAssemble';
import { runLangCheckJob } from './lesson/jobs/runLangCheck';
import { runContinuityJob } from './lesson/jobs/runContinuity';
import { runCriticJob } from './lesson/jobs/runCritic';
import { runDailyUseJob } from './lesson/jobs/runDailyUse';
import { runItemsJob } from './lesson/jobs/runItems';
import { runMicroJob } from './lesson/jobs/runMicro';
import { runOutlineJob } from './lesson/jobs/runOutline';
import { runPageJob } from './lesson/jobs/runPage';
import { runQuestionsJob } from './lesson/jobs/runQuestions';
import { runRealWorldJob } from './lesson/jobs/runRealWorld';
import { runStoryJob } from './lesson/jobs/runStory';
import { runChatScriptJob } from './lesson/jobs/runChatScript';
import {
  realWorldPhrasesToItems,
  type RealWorldHandoff,
} from './lesson/realWorldBuild';
import { fixDialoguePage } from './lesson/dialogueChecks';
import { storyIdFor } from '@/lib/v2/content/story';
import { modeForPreset } from '@/lib/v2/content/page';
import {
  finishJobError,
  finishJobFailed,
  finishJobSkipped,
  finishJobSuccess,
  markJobStarted,
} from './lesson/jobs/persist';
import { buildInputMeta } from './lesson/jobs/call';
import { printTimingTable, type CallTiming } from './lesson/cost';
import type { OutlineResult } from './lesson/stages/types';
import { assembleLessonPack, pagesMapFromSparse } from './lesson/stages/assemble';

const LEASE_MS = 10 * 60 * 1000;

export type EnqueueResult = {
  jobId: string;
  day: number;
  version: number;
  target_lang: string;
  lesson_id: string;
  jobIds: string[];
};

export async function enqueueGenerateLesson(opts: {
  day: number;
  targetLang?: string;
  batchId?: string;
}): Promise<EnqueueResult> {
  const target_lang = opts.targetLang ?? 'pt-PT';
  const known = await loadKnownItems({ day: opts.day, targetLang: target_lang });
  const dag = await enqueueLessonDag({
    day: opts.day,
    targetLang: target_lang,
    known,
    batchId: opts.batchId,
  });
  return {
    jobId: dag.jobIds[0]!,
    day: dag.day,
    version: dag.version,
    target_lang: dag.target_lang,
    lesson_id: dag.lesson_id,
    jobIds: dag.jobIds,
  };
}

export async function enqueueGeneratePack(opts: {
  day: number;
  targetLang?: string;
}): Promise<{
  jobId: string;
  day: number;
  version: number;
  target_lang: string;
  pack_id: string;
  lesson_version: number;
  jobIds: string[];
}> {
  const { enqueuePackDag } = await import('./pack/graph');
  const dag = await enqueuePackDag(opts);
  return {
    jobId: dag.jobIds[0]!,
    day: dag.day,
    version: dag.version,
    target_lang: dag.target_lang,
    pack_id: dag.pack_id,
    lesson_version: dag.lesson_version,
    jobIds: dag.jobIds,
  };
}

export async function enqueueAndStartGeneratePack(opts: {
  day: number;
  targetLang?: string;
}): Promise<{
  jobId: string;
  day: number;
  version: number;
  target_lang: string;
  pack_id: string;
  lesson_version: number;
  jobIds: string[];
}> {
  const enqueued = await enqueueGeneratePack(opts);
  const workerId = `admin-pack-${process.pid}-${Date.now().toString(36)}`;
  void runWorkerUntilIdle(workerId, {
    maxEmptyRounds: 3,
    idleMs: 1500,
    deadlineMs: 120_000,
  }).catch((err) => {
    console.error(
      '[v2-gen] pack worker failed',
      err instanceof Error ? err.message : err,
    );
  });
  return enqueued;
}

export async function enqueueGenerateConvoPack(opts: {
  day: number;
  targetLang?: string;
}): Promise<{
  jobId: string;
  day: number;
  version: number;
  target_lang: string;
  pack_id: string;
  lesson_version: number;
  jobIds: string[];
}> {
  const { enqueueConvoDag } = await import('./convo/graph');
  const dag = await enqueueConvoDag(opts);
  return {
    jobId: dag.jobIds[0]!,
    day: dag.day,
    version: dag.version,
    target_lang: dag.target_lang,
    pack_id: dag.pack_id,
    lesson_version: dag.lesson_version,
    jobIds: dag.jobIds,
  };
}

export async function enqueueAndStartGenerateConvoPack(opts: {
  day: number;
  targetLang?: string;
}): Promise<{
  jobId: string;
  day: number;
  version: number;
  target_lang: string;
  pack_id: string;
  lesson_version: number;
  jobIds: string[];
}> {
  const enqueued = await enqueueGenerateConvoPack(opts);
  const workerId = `admin-convo-${process.pid}-${Date.now().toString(36)}`;
  // Match prepare's CONVO_WAIT_MS (10 min). A 3-min drain dies while the
  // outer prepare_day job is blocked waiting for text_ready (concurrency=1).
  void runWorkerUntilIdle(workerId, {
    maxEmptyRounds: 3,
    idleMs: 1500,
    deadlineMs: 600_000,
  }).catch((err) => {
    console.error(
      '[v2-gen] convo worker failed',
      err instanceof Error ? err.message : err,
    );
  });
  return enqueued;
}

export function jobConcurrency(): number {
  const n = Number(process.env.V2_JOB_CONCURRENCY);
  // Default serial (1). Set V2_JOB_CONCURRENCY>1 only for deliberate parallel drains.
  return Number.isFinite(n) && n > 0 ? n : 1;
}

export async function enqueueAndStartGenerateLesson(opts: {
  day: number;
  targetLang?: string;
}): Promise<EnqueueResult> {
  const enqueued = await enqueueGenerateLesson(opts);
  const workerId = `admin-${process.pid}-${Date.now().toString(36)}`;
  const { LESSON_TEXT_KINDS } = await import('./prepare/lessonDag');
  void runWorkerUntilIdle(workerId, {
    maxEmptyRounds: 3,
    idleMs: 2000,
    deadlineMs: 280_000,
    filter: {
      day: enqueued.day,
      version: enqueued.version,
      targetLang: enqueued.target_lang,
      kinds: LESSON_TEXT_KINDS,
    },
  }).catch((err) => {
    console.error(
      '[v2-gen] inline worker failed',
      err instanceof Error ? err.message : err,
    );
  });
  return enqueued;
}

async function heartbeat(jobId: string, workerId: string) {
  await V2JobModel().updateOne(
    { _id: jobId, worker_id: workerId, status: 'running' },
    { $set: { lease_expires_at: new Date(Date.now() + LEASE_MS) } },
  );
}

async function loadYesterdayDigest(
  day: number,
  targetLang: string,
): Promise<DayDigest | null> {
  if (day <= 1) return null;
  const prev = await getLatestLesson(day - 1, targetLang);
  const handoffs = (prev?.meta as { handoffs?: Record<string, unknown> } | undefined)
    ?.handoffs;
  const digest = handoffs?.assemble as DayDigest | undefined;
  return digest ?? null;
}

async function loadPrevMicroHandoff(
  day: number,
  targetLang: string,
  series: string | undefined,
): Promise<MicroHandoff | null> {
  if (day <= 1 || !series) return null;
  const prev = await getLatestLesson(day - 1, targetLang);
  const handoffs = (prev?.meta as { handoffs?: Record<string, unknown> } | undefined)
    ?.handoffs;
  const micro = handoffs?.micro as MicroHandoff | undefined;
  if (micro && micro.series === series) return micro;
  return null;
}

export async function runWorkerBatch(
  workerId: string,
  filter?: ClaimJobsFilter,
  opts?: { concurrency?: number },
): Promise<number> {
  const concurrency = opts?.concurrency ?? jobConcurrency();
  let processed = 0;
  console.info(
    `[v2-gen:batch] start worker=${workerId} concurrency=${concurrency}${
      filter?.day != null ? ` day=${filter.day} v=${filter.version ?? '*'}` : ''
    }${filter?.kinds?.length ? ` kinds=${filter.kinds.join(',')}` : ''}`,
  );
  for (let round = 0; round < 40; round++) {
    const batch = await claimReadyJobs(workerId, concurrency, filter);
    console.info(
      `[v2-gen:batch] round=${round} claimed=${batch.length} processed_so_far=${processed}`,
    );
    if (batch.length === 0) break;
    // Parallel within the claimed batch (text default concurrency=1 stays serial).
    const settled = await Promise.allSettled(
      batch.map((job) => processLessonJob(job, workerId)),
    );
    for (let i = 0; i < settled.length; i++) {
      const result = settled[i]!;
      if (result.status === 'fulfilled') {
        processed += 1;
      } else {
        const job = batch[i]!;
        const message =
          result.reason instanceof Error
            ? result.reason.message
            : String(result.reason);
        console.error('[v2-gen] job failed', job.id, job.kind, message);
      }
    }
  }
  console.info(`[v2-gen:batch] end worker=${workerId} processed=${processed}`);
  return processed;
}

/**
 * Drain ready jobs until idle (for admin `after()`). Retries a few empty
 * rounds so dependents that become ready after a finish are claimed without
 * needing a separate `v2:worker` process.
 */
export async function runWorkerUntilIdle(
  workerId: string,
  opts?: {
    maxEmptyRounds?: number;
    idleMs?: number;
    deadlineMs?: number;
    concurrency?: number;
    filter?: ClaimJobsFilter;
  },
): Promise<number> {
  const maxEmpty = opts?.maxEmptyRounds ?? 3;
  const idleMs = opts?.idleMs ?? 2000;
  const deadline =
    opts?.deadlineMs != null ? Date.now() + opts.deadlineMs : null;
  let total = 0;
  let empty = 0;
  console.info(`[v2-gen:drain] start worker=${workerId}`);
  while (empty < maxEmpty) {
    if (deadline != null && Date.now() >= deadline) {
      console.info(`[v2-gen:drain] deadline hit worker=${workerId} total=${total}`);
      break;
    }
    const n = await runWorkerBatch(workerId, opts?.filter, {
      concurrency: opts?.concurrency,
    });
    total += n;
    if (n === 0) {
      empty += 1;
      if (empty < maxEmpty) {
        await new Promise((r) => setTimeout(r, idleMs));
      }
    } else {
      empty = 0;
    }
  }
  console.info(`[v2-gen:drain] end worker=${workerId} total=${total}`);
  return total;
}

const IMAGE_DRAIN_KINDS = ['image_specs', 'image'] as const;

export async function enqueueAndStartLessonImages(opts: {
  day: number;
  targetLang?: string;
  keys?: string[];
  force?: boolean;
}): Promise<import('@/lib/v2/images').EnqueueLessonImagesResult> {
  const { enqueueLessonImages } = await import('@/lib/v2/images');
  const enqueued = await enqueueLessonImages(opts);
  if (enqueued.jobIds.length === 0) return enqueued;

  const workerId = `admin-img-${process.pid}-${Date.now().toString(36)}`;
  void runWorkerUntilIdle(workerId, {
    maxEmptyRounds: 3,
    idleMs: 2000,
    deadlineMs: 280_000,
    concurrency: 2,
    filter: {
      day: enqueued.day,
      targetLang: enqueued.target_lang,
      kinds: [...IMAGE_DRAIN_KINDS],
    },
  }).catch((err) => {
    console.error(
      '[v2-gen] image worker failed',
      err instanceof Error ? err.message : err,
    );
  });
  return enqueued;
}

export async function processLessonJob(
  job: JobView,
  workerId: string,
): Promise<void> {
  if (job.kind === 'prepare_day') {
    const { processPrepareDayJob } = await import('./prepare/runPrepareDay');
    console.info(
      `[v2-gen:job] start id=${job.id} kind=prepare_day day=${job.day}`,
    );
    const heartbeatTimer = setInterval(() => {
      void heartbeat(job.id, workerId);
    }, 60_000);
    try {
      await markJobStarted(job.id);
      await processPrepareDayJob({
        jobId: job.id,
        day: job.day,
        targetLang: job.target_lang,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await finishJobFailed(job.id, message);
      throw err;
    } finally {
      clearInterval(heartbeatTimer);
    }
    return;
  }

  if (String(job.kind).startsWith('pack_')) {
    const { processPackJob } = await import('./pack/process');
    console.info(
      `[v2-gen:job] start id=${job.id} kind=${job.kind} day=${job.day} v=${job.version} (pack)`,
    );
    const heartbeatTimer = setInterval(() => {
      void heartbeat(job.id, workerId);
    }, 60_000);
    try {
      await processPackJob(job, workerId);
    } finally {
      clearInterval(heartbeatTimer);
    }
    return;
  }

  if (job.kind === 'topic_angles') {
    const { processTopicAnglesJob } = await import(
      './convo/processTopicAngles'
    );
    console.info(
      `[v2-gen:job] start id=${job.id} kind=${job.kind} topic=${job.lesson_id} (topic_angles)`,
    );
    const heartbeatTimer = setInterval(() => {
      void heartbeat(job.id, workerId);
    }, 60_000);
    try {
      await processTopicAnglesJob(job, workerId);
    } finally {
      clearInterval(heartbeatTimer);
    }
    return;
  }

  if (String(job.kind).startsWith('convo_')) {
    const { processConvoJob } = await import('./convo/process');
    console.info(
      `[v2-gen:job] start id=${job.id} kind=${job.kind} day=${job.day} v=${job.version} (convo)`,
    );
    const heartbeatTimer = setInterval(() => {
      void heartbeat(job.id, workerId);
    }, 60_000);
    try {
      await processConvoJob(job, workerId);
    } finally {
      clearInterval(heartbeatTimer);
    }
    return;
  }

  if (job.kind === 'image_specs' || job.kind === 'image') {
    console.info(
      `[v2-gen:job] start id=${job.id} kind=${job.kind} day=${job.day} v=${job.version} (image)`,
    );
    const heartbeatTimer = setInterval(() => {
      void heartbeat(job.id, workerId);
    }, 60_000);
    try {
      if (job.kind === 'image_specs') {
        await processImageSpecsJob(job);
      } else {
        await processImageJob(job);
      }
    } finally {
      clearInterval(heartbeatTimer);
    }
    return;
  }

  const { jobCallContext, logLastFailedPrompt } = await import(
    './lesson/jobs/call'
  );
  console.info(
    `[v2-gen:job] start id=${job.id} kind=${job.kind} day=${job.day} v=${job.version}${
      job.page_id ? ` page=${job.page_id}` : ''
    }`,
  );

  const heartbeatTimer = setInterval(() => {
    void heartbeat(job.id, workerId);
  }, 60_000);

  try {
    await markJobStarted(job.id);
    await jobCallContext.run(
      {
        jobId: job.id,
        day: job.day,
        version: job.version,
        page_id: job.page_id,
      },
      async () => {
        try {
          await processLessonJobBody(job, workerId);
        } catch (err) {
          logLastFailedPrompt(err);
          throw err;
        }
      },
    );
  } catch (err) {
    const attempt = Array.isArray(job.attempts) ? job.attempts.length + 1 : 1;
    await finishJobError(job.id, err, { attempt });
    throw err;
  } finally {
    clearInterval(heartbeatTimer);
  }
}

async function processLessonJobBody(
  job: JobView,
  _workerId: string,
): Promise<void> {
  const yesterday = await loadYesterdayDigest(job.day, job.target_lang);
    const spec = getDaySpec(job.target_lang || 'pt-PT', job.day);
    const brief = buildLessonBrief(spec, { yesterday });
    await setDraftHandoff({
      day: job.day,
      targetLang: job.target_lang,
      version: job.version,
      key: 'brief',
      value: brief,
    });

    const draft = await loadDraftData(job.day, job.version, job.target_lang);
    const gen = {
      chat_character: brief.chat_character,
      micro_step: spec.micro_step ?? undefined,
      story_outline: spec.story.outline,
      max_new_words: spec.story.max_new_words,
      situation_tl: spec.situation.tl,
    };

    switch (job.kind) {
      case 'items': {
        const knownFull = await loadKnownItemMap({
          day: job.day,
          targetLang: job.target_lang,
        });
        const pool = [...knownFull.values()]
          .map((it) => ({
            id: it.id,
            type: it.type,
            tl: 'tl' in it && typeof it.tl === 'string' ? it.tl : '',
          }))
          .filter((r) => r.tl);
        const missingRecycle = brief.recycle_ids.filter(
          (id) => !knownFull.has(id),
        );
        if (missingRecycle.length) {
          brief.warnings.push(
            `recycle_not_in_known: ${missingRecycle.join(', ')}`,
          );
          await setDraftHandoff({
            day: job.day,
            targetLang: job.target_lang,
            version: job.version,
            key: 'brief',
            value: brief,
          });
        }
        const known = selectKnownForDay({
          pool,
          coreWords: brief.core_items_tl,
          earlyChunks: brief.early_chunks_tl,
          recycleIds: brief.recycle_ids,
        });
        const result = await runItemsJob({ brief, known, knownFull });
        if (result.fatals?.length) {
          throw new Error(
            result.fatals.map((f) => `${f.rule}: ${f.message}`).join('; '),
          );
        }
        const knownIds = new Set(known.map((k) => k.id));
        const digest = buildItemDigest({
          items: result.items,
          earlyChunks: brief.early_chunks_tl,
          recycleIds: brief.recycle_ids,
          knownIds,
          coreIds: new Set(brief.core_items.map((c) => c.id)),
          coreTlById: coreTlById(job.day),
        });
        await updateDraftFields({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          fields: { items: result.items },
        });
        await setDraftHandoff({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          key: 'items',
          value: digest,
        });
        const storyHash = hashStoryJob(
          brief,
          itemsAsKnown(result.items),
          {
            core_items: brief.core_items,
            recycle_ids: brief.recycle_ids,
            chat_character: brief.chat_character,
          },
        );
        await V2JobModel().updateOne(
          {
            day: job.day,
            target_lang: job.target_lang,
            version: job.version,
            kind: 'story',
          },
          { $set: { input_hash: storyHash } },
        );
        const rwHash = hashRealWorldJob(
          brief,
          itemsAsKnown(result.items),
          brief.authored_real_world,
        );
        await V2JobModel().updateOne(
          {
            day: job.day,
            target_lang: job.target_lang,
            version: job.version,
            kind: 'real_world',
          },
          { $set: { input_hash: rwHash } },
        );
        await finishJobSuccess({
          jobId: job.id,
          provider: result.provider,
          model: result.model,
          timing: result.timing,
          tokens: result.tokens,
          over_budget: result.over_budget,
          input: buildInputMeta({
            brief,
            userBody: result.userBody,
            systemModules: result.systemModules,
          }),
          output: { items: result.items },
          handoff: digest,
          issues: result.issues,
          attempts: [
            {
              attempt: result.retries + 1,
              finished_at: new Date(),
              output: { items: result.items },
              tokens: result.tokens,
              over_budget: result.over_budget,
              provider: result.provider,
              model: result.model,
              usd_estimate: result.timing.usd_estimate,
            },
          ],
          extraProgress: progressFromExtras({
            fatals: result.fatals ?? [],
            fixes: result.fixes ?? [],
            warnings: result.warnings ?? [],
            flagged: result.flagged ?? result.issues.length > 0,
            retries: result.retries ?? 0,
            auto_fix_count: result.auto_fix_count ?? 0,
          }),
        });
        if (result.flagged) {
          await updateDraft({
            day: job.day,
            targetLang: job.target_lang,
            version: job.version,
            meta: { flagged: true },
            mergeMeta: true,
          });
        }
        break;
      }
      case 'story': {
        const items = (draft.items ?? []) as Item[];
        const knownById = await loadKnownItemMap({
          day: job.day,
          targetLang: job.target_lang,
        });
        const result = await runStoryJob({
          brief,
          items,
          knownById,
          version: job.version,
          targetLang: job.target_lang,
        });
        const extras = progressFromExtras({
          fatals: result.fatals ?? [],
          fixes: result.fixes ?? [],
          warnings: result.warnings ?? [],
          flagged: result.flagged ?? false,
          retries: result.retries ?? 0,
          auto_fix_count: result.auto_fix_count ?? 0,
        });
        const inputMeta = buildInputMeta({
          brief,
          userBody: result.userBody,
          systemModules: result.systemModules,
        });

        if (result.skipped || !result.story) {
          // Soft skip: day continues without a story (00 §4).
          await updateDraft({
            day: job.day,
            targetLang: job.target_lang,
            version: job.version,
            meta: { story_missing: true, flagged: true },
            mergeMeta: true,
          });
          await setDraftHandoff({
            day: job.day,
            targetLang: job.target_lang,
            version: job.version,
            key: 'story',
            value: null,
          });
          const outlineHash = hashOutlineJob(
            brief,
            itemsAsKnown(items),
            brief.planned_presets.map((preset) => ({ preset })),
            undefined,
          );
          await V2JobModel().updateOne(
            {
              day: job.day,
              target_lang: job.target_lang,
              version: job.version,
              kind: 'outline',
            },
            { $set: { input_hash: outlineHash } },
          );
          await finishJobSkipped({
            jobId: job.id,
            provider: result.provider,
            model: result.model,
            timing: result.timing,
            tokens: result.tokens,
            over_budget: result.over_budget,
            input: inputMeta,
            output: {
              skipped: true,
              story_missing: true,
              fatals: result.fatals,
            },
            issues: result.issues,
            attempts: [
              {
                attempt: result.retries + 1,
                finished_at: new Date(),
                output: { skipped: true },
                tokens: result.tokens,
                over_budget: result.over_budget,
                provider: result.provider,
                model: result.model,
                usd_estimate: result.timing.usd_estimate,
              },
            ],
            extraProgress: extras,
            reason:
              result.fatals.map((f) => `${f.rule}: ${f.message}`).join('; ') ||
              'story structure failed after retry',
          });
          break;
        }

        const storyHandoff = buildStoryHandoff({
          id: result.story.id,
          setting: result.story.setting,
          cast: result.story.cast.map((c) => ({
            id: c.id,
            name: c.name,
            role: c.role,
          })),
          lines: result.story.lines.map((l) => ({
            speaker: l.speaker,
            tl: l.tl,
            ids: l.ids ?? [],
            ar: l.ar ?? undefined,
          })),
        });
        await updateDraft({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          meta: { story_missing: false },
          mergeMeta: true,
        });
        await setDraftHandoff({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          key: 'story',
          value: storyHandoff,
        });
        const outlineHash = hashOutlineJob(
          brief,
          itemsAsKnown(items),
          brief.planned_presets.map((preset) => ({ preset })),
          storyHandoff,
        );
        const outlineJob = await V2JobModel().findOne({
          day: job.day,
          target_lang: job.target_lang,
          version: job.version,
          kind: 'outline',
        });
        // Admin story regen: outline already done — re-link page 0 without re-running deps.
        if (outlineJob?.status === 'done') {
          await linkStoryIntoLesson({
            day: job.day,
            version: job.version,
            targetLang: job.target_lang,
            storyHandoff,
          });
        } else {
          await V2JobModel().updateOne(
            { _id: outlineJob?._id },
            { $set: { input_hash: outlineHash } },
          );
        }
        await finishJobSuccess({
          jobId: job.id,
          provider: result.provider,
          model: result.model,
          timing: result.timing,
          tokens: result.tokens,
          over_budget: result.over_budget,
          input: inputMeta,
          output: { story_id: result.story.id, lines: result.story.lines.length },
          handoff: storyHandoff,
          issues: result.issues,
          attempts: [
            {
              attempt: result.retries + 1,
              finished_at: new Date(),
              output: { story_id: result.story.id },
              tokens: result.tokens,
              over_budget: result.over_budget,
              provider: result.provider,
              model: result.model,
              usd_estimate: result.timing.usd_estimate,
            },
          ],
          extraProgress: extras,
        });
        break;
      }
      case 'outline': {
        const items = (draft.items ?? []) as Item[];
        const handoffs = (draft.meta as { handoffs?: Record<string, unknown> })
          ?.handoffs;
        const itemDigest =
          (handoffs?.items as { id: string; type: string; tl: string }[]) ??
          itemsAsKnown(items);
        const storyHandoff = handoffs?.story as StoryHandoff | undefined | null;
        const storyReady =
          storyHandoff &&
          typeof storyHandoff === 'object' &&
          Boolean((storyHandoff as StoryHandoff).story_id)
            ? (storyHandoff as StoryHandoff)
            : undefined;
        const itemsById = new Map(items.map((it) => [it.id, it]));
        const result = await runOutlineJob({
          brief,
          items: itemDigest.map((i) => {
            const full = itemsById.get(i.id);
            const known = itemIdTypeTl(
              full ?? { id: i.id, type: i.type, tl: i.tl },
            );
            return (
              known ?? {
                id: i.id,
                type: i.type,
                tl: i.tl,
              }
            );
          }),
          story: storyReady,
        });
        if (result.fatals?.length) {
          throw new Error(
            result.fatals.map((f) => `${f.rule}: ${f.message}`).join('; '),
          );
        }
        const story_id = storyReady?.story_id;
        const outline: OutlineResult = {
          ...result.outline,
          items,
        };
        const outlineHandoff = buildOutlineHandoff(outline);
        const stubPages = outline.pages.map((p, i) => {
          const isIntro =
            p.role === 'intro' || (i === 0 && p.preset === 'story');
          if (!isIntro || !story_id) return null;
          return {
            id: p.page_id,
            preset: 'story' as const,
            mode: modeForPreset('story'),
            role: 'intro' as const,
            story_id,
            title: [{ text: 'القصة', lang: 'eg' as const }],
            blocks: [],
          };
        });
        await updateDraft({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          pack: {
            ...draft,
            outline,
            lesson: {
              id: lessonIdFor(job.day, job.target_lang),
              target_lang: job.target_lang,
              day: job.day,
              kind: spec.kind === 'story' ? 'story' : 'lesson',
              ...(story_id ? { story_id } : {}),
              pages: outline.pages.map((p) => p.page_id),
              situation: outline.lesson?.situation,
              can_do: outline.lesson?.can_do,
              phase: outline.lesson?.phase ?? brief.phase,
              week: outline.lesson?.week ?? brief.week,
            },
            pages: stubPages,
          },
          meta: {
            outline,
            regen_round: 0,
            ...(story_id ? {} : { story_missing: true }),
          },
          mergeMeta: true,
        });
        await setDraftHandoff({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          key: 'outline',
          value: outlineHandoff,
        });
        await expandPageJobs({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          outline,
          items,
        });
        await finishJobSuccess({
          jobId: job.id,
          provider: result.provider,
          model: result.model,
          timing: result.timing,
          tokens: result.tokens,
          over_budget: result.over_budget,
          input: buildInputMeta({
            brief,
            userBody: result.userBody,
            systemModules: result.systemModules,
          }),
          output: outline,
          handoff: outlineHandoff,
          issues: result.issues,
        });
        break;
      }
      case 'page': {
        const outline = (draft.outline ??
          (draft.meta as { outline?: OutlineResult } | undefined)?.outline) as
          | OutlineResult
          | undefined;
        if (!outline) throw new Error('Missing outline for page job');
        const entry = outline.pages.find((p) => p.index === job.page_index);
        if (!entry) throw new Error(`Missing outline entry ${job.page_index}`);
        const items = (draft.items ?? []) as Item[];
        const isIntroStory =
          entry.role === 'intro' ||
          (entry.index === 0 && entry.preset === 'story');
        // Intro story may preview today's core + recycle before detail introduces.
        // A detail page with nothing introduced still may reuse earlier pages.
        const allowIds = isIntroStory
          ? null
          : new Set(allowIdsForPage(entry, outline.pages));
        const allowed = isIntroStory
          ? items
          : items.filter((i) => allowIds!.has(i.id));
        const { prev, next } = neighborStubs(outline.pages, entry.index);
        const metaPage = (draft.meta ?? {}) as {
          critic_notes?: Record<string, string[]>;
          critic_block_targets?: Record<string, string[]>;
        };
        const blockTargets =
          metaPage.critic_block_targets?.[String(entry.index)] ?? [];
        const pagesArr = (draft.pages as (Page | null)[]) ?? [];
        const existingPage = pagesArr[entry.index] ?? undefined;
        // Collect notes for targeted blocks (pageIndex:blockKey) or legacy page key
        const criticNotes: string[] = [];
        if (blockTargets.length) {
          for (const bk of blockTargets) {
            const notes =
              metaPage.critic_notes?.[`${entry.index}:${bk}`] ?? [];
            criticNotes.push(...notes);
          }
        } else {
          criticNotes.push(
            ...(metaPage.critic_notes?.[String(entry.index)] ?? []),
          );
        }
        const result = await runPageJob({
          brief,
          entry: isIntroStory
            ? { ...entry, role: 'intro', introduces: [] }
            : entry,
          allowedItems: allowed,
          allItems: items,
          outlinePages: outline.pages,
          prev,
          next,
          criticNotes: criticNotes.length ? criticNotes : undefined,
          existingPage:
            blockTargets.length && existingPage ? existingPage : undefined,
          blockTargets: blockTargets.length ? blockTargets : undefined,
        });
        // Clear one-shot block targets after use
        if (blockTargets.length) {
          await updateDraft({
            day: job.day,
            targetLang: job.target_lang,
            version: job.version,
            meta: {
              critic_block_targets: {
                ...(metaPage.critic_block_targets ?? {}),
                [String(entry.index)]: [],
              },
            },
            mergeMeta: true,
          });
        }
        const pageOut = result.page;
        const isStoryPointer =
          Boolean(pageOut?.story_id) ||
          pageOut?.preset === 'story' ||
          pageOut?.role === 'intro' ||
          isIntroStory;
        const blockN = pageOut?.blocks?.length ?? 0;
        const stepN = pageOut?.steps?.length ?? 0;
        if (result.fatals?.length) {
          throw new Error(
            result.fatals.map((f) => `${f.rule}: ${f.message}`).join('; '),
          );
        }
        if (!isStoryPointer && blockN < 1 && stepN < 1) {
          throw new Error(
            `page_empty: ${entry.page_id} has no blocks or steps`,
          );
        }
        const digest = buildPageDigest({
          index: entry.index,
          page: pageOut,
          taught_eg: result.taught_eg,
        });
        await updateDraftPage({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          pageIndex: entry.index,
          page: pageOut,
        });
        await setDraftHandoff({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          key: handoffKey('page', entry.index),
          value: digest,
        });
        await finishJobSuccess({
          jobId: job.id,
          provider: result.provider,
          model: result.model,
          timing: result.timing,
          tokens: result.tokens,
          over_budget: result.over_budget,
          input: buildInputMeta({
            brief,
            userBody: result.userBody,
            systemModules: result.systemModules,
            cachedExampleName: result.cachedExampleName,
          }),
          output: { page: pageOut, taught_eg: result.taught_eg },
          handoff: digest,
          issues: result.issues,
          attempts: [
            {
              attempt: result.attempts,
              finished_at: new Date(),
              output: { page: pageOut, taught_eg: result.taught_eg },
              tokens: result.tokens,
              over_budget: result.over_budget,
              provider: result.provider,
              model: result.model,
              usd_estimate: result.timing.usd_estimate,
            },
          ],
        });
        break;
      }
      case 'critic': {
        const outline = (draft.outline ??
          (draft.meta as { outline?: OutlineResult } | undefined)?.outline) as
          | OutlineResult
          | undefined;
        if (!outline) throw new Error('Missing outline for critic job');
        const entry = outline.pages.find((p) => p.index === job.page_index);
        if (!entry) throw new Error(`Missing outline entry ${job.page_index}`);
        const items = (draft.items ?? []) as Item[];
        const pages = (draft.pages as (Page | null)[]) ?? [];
        const page = pages[entry.index];
        if (!page) throw new Error(`Missing page ${entry.page_id} for critic`);
        const isIntroStory =
          entry.role === 'intro' ||
          (entry.index === 0 && entry.preset === 'story');
        const allowed = isIntroStory
          ? items
          : items.filter((i) =>
              new Set([...entry.introduces, ...entry.assumes]).has(i.id),
            );
        const result = await runCriticJob({
          brief,
          entry,
          page,
          allowedItems: allowed,
          allItems: items,
        });

        const meta = (draft.meta ?? {}) as {
          critic_regen?: Record<string, number>;
          critic_notes?: Record<string, string[]>;
          critic_block_targets?: Record<string, string[]>;
        };
        const { planBlockCriticRerun } = await import('./lesson/blockCritic');
        const plan = planBlockCriticRerun({
          pageIndex: entry.index,
          page,
          highs: result.high,
          critic_notes: meta.critic_notes,
          critic_regen: meta.critic_regen,
        });

        // High + resolvable block path + first pass → block regen; critic waits.
        if (plan.targets.length > 0) {
          await updateDraft({
            day: job.day,
            targetLang: job.target_lang,
            version: job.version,
            meta: {
              critic_notes: plan.meta.critic_notes,
              critic_regen: plan.meta.critic_regen,
              critic_block_targets: {
                ...(meta.critic_block_targets ?? {}),
                [String(entry.index)]: plan.targets,
              },
              flagged: true,
            },
            mergeMeta: true,
          });
          const siblings = await listJobsForVersion(
            job.day,
            job.version,
            job.target_lang,
          );
          const pageJob = siblings.find(
            (j) => j.kind === 'page' && j.page_index === entry.index,
          );
          if (pageJob) {
            await requeueJob(pageJob.id);
          }
          await V2JobModel().updateOne(
            { _id: job.id },
            {
              $set: {
                status: 'queued',
                depends_on: pageJob ? [pageJob.id] : job.depends_on,
                'progress.issues': plan.targets.map(
                  (t) =>
                    `critic:page.${entry.index}:block.${t}:requeue ${(plan.notesByBlock[t] ?? []).join('; ')}`,
                ),
              },
              $unset: { worker_id: 1, lease_expires_at: 1, error: 1 },
            },
          );
          break;
        }

        // After regen (or no block targets): deterministically fix dialogue, then warn.
        let finalIssues = result.issues;
        let pageForStore = page;
        const anyBlockRegen = Object.keys(meta.critic_regen ?? {}).some(
          (k) =>
            k.startsWith(`${entry.index}:`) && (meta.critic_regen?.[k] ?? 0) >= 1,
        );
        const dialogueHighs = result.high.filter((i) =>
          /heard phrase|dialogue id|token "|unknown speaker|max_words|dialogue line/i.test(
            i.message,
          ),
        );
        if (dialogueHighs.length > 0 || anyBlockRegen) {
          const fixed = fixDialoguePage(page, items);
          if (fixed.fixes.length) {
            pageForStore = fixed.page;
            await updateDraftPage({
              day: job.day,
              targetLang: job.target_lang,
              version: job.version,
              pageIndex: entry.index,
              page: pageForStore,
            });
            finalIssues = result.issues.filter(
              (i) =>
                !/heard phrase .+ must not appear on a learner line/i.test(
                  i.message,
                ),
            );
          }
        }

        const criticWarnings = [
          ...finalIssues.map((i) => ({
            path: i.path ?? `page.${entry.index}`,
            rule: 'critic',
            message: i.message,
            tier: 'warning' as const,
          })),
          ...plan.unresolvedHighs.map((i) => ({
            path: i.path ?? `page.${entry.index}`,
            rule: 'critic_no_block',
            message: i.message,
            tier: 'warning' as const,
          })),
        ];
        {
          const { mergeCriticIssues } = await import('./lesson/issueResolve');
          const prevIssues = (
            draft.meta as { critic_issues?: import('./lesson/issueResolve').CriticIssueRecord[] }
          )?.critic_issues;
          const critic_issues = mergeCriticIssues(
            prevIssues,
            entry.index,
            finalIssues.map((i) => ({
              path: i.path,
              message: i.message,
              severity: i.severity,
            })),
          );
          const hasUnresolvedHigh = critic_issues.some(
            (i) => i.severity === 'high' && !i.resolved_by,
          );
          await updateDraft({
            day: job.day,
            targetLang: job.target_lang,
            version: job.version,
            meta: {
              critic_notes: plan.meta.critic_notes,
              critic_regen: plan.meta.critic_regen,
              critic_issues,
              flagged: hasUnresolvedHigh,
            },
            mergeMeta: true,
          });
        }
        await setDraftHandoff({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          key: handoffKey('critic', entry.index),
          value: { issues: finalIssues },
        });
        await finishJobSuccess({
          jobId: job.id,
          provider: result.provider,
          model: result.model,
          timing: result.timing,
          tokens: result.tokens,
          over_budget: result.over_budget,
          input: buildInputMeta({
            brief,
            userBody: result.userBody,
            systemModules: result.systemModules,
          }),
          output: { issues: finalIssues },
          handoff: { issues: finalIssues },
          issues: criticWarnings.map(
            (w) => `${w.rule}: ${w.path}: ${w.message}`,
          ),
          extraProgress: progressFromExtras({
            fatals: [],
            fixes: [],
            warnings: criticWarnings,
            flagged: criticWarnings.length > 0,
            retries: 0,
            auto_fix_count: 0,
          }),
        });
        break;
      }
      case 'questions': {
        const outline = draft.outline as OutlineResult;
        const items = (draft.items ?? []) as Item[];
        if (!outline) throw new Error('Missing outline');
        const handoffs = (draft.meta as { handoffs?: Record<string, unknown> })
          ?.handoffs;
        const outlineHandoff = handoffs?.outline as
          | { plan_summary?: { index: number; title: string; introduces: string[] }[] }
          | undefined;
        const itemDigest = handoffs?.items as
          | { id: string; type: string; tl: string; role?: string }[]
          | undefined;
        const storyHandoff = handoffs?.story as
          | {
              item_first_index?: { id: string; line: number }[];
              item_order?: string[];
              ids?: string[];
            }
          | undefined;
        const storyItemOrder =
          storyHandoff?.item_first_index?.map((e) => e.id) ??
          storyHandoff?.item_order ??
          storyHandoff?.ids ??
          undefined;
        const coreItemIds = brief.core_items.map((c) => c.id);
        const realWorldHandoff = handoffs?.real_world as
          | RealWorldHandoff
          | null
          | undefined;
        const knownFull = await loadKnownItemMap({
          day: job.day,
          targetLang: job.target_lang,
        });
        const result = await runQuestionsJob({
          brief,
          outline: { ...outline, items },
          items,
          planSummary: outlineHandoff?.plan_summary,
          itemDigest,
          storyItemOrder,
          coreItemIds,
          realWorld: realWorldHandoff ?? null,
          knownFull,
        });
        // 00 §7: questions never fails on content — persist best-effort / templates.
        if (result.fatals?.length) {
          console.warn(
            `[v2-gen:questions] content issues demoted day=${job.day}`,
            result.fatals.map((f) => `${f.rule}: ${f.message}`).join('; '),
          );
        }
        const qDigest = buildQuestionDigest(result.questions);
        // Persist hydrated pattern examples so later stages see the same bank.
        const draftItemIds = new Set(items.map((i) => i.id));
        const bankGrew = result.items.some((i) => !draftItemIds.has(i.id));
        await updateDraftFields({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          fields: {
            questions: result.questions,
            ...(bankGrew ? { items: result.items } : {}),
          },
        });
        await setDraftHandoff({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          key: 'questions',
          value: qDigest,
        });
        const rwIdsForHash =
          realWorldHandoff &&
          !realWorldHandoff.hide &&
          realWorldHandoff.phrases.length >= 3
            ? realWorldHandoff.phrases.map((p) => p.id)
            : [];
        await V2JobModel().updateOne(
          { _id: job.id },
          {
            $set: {
              input_hash: hashQuestionsJob(
                brief,
                itemsAsKnown(items),
                outline.pages,
                rwIdsForHash,
              ),
            },
          },
        );
        await finishJobSuccess({
          jobId: job.id,
          provider: result.provider,
          model: result.model,
          timing: result.timing,
          tokens: result.tokens,
          over_budget: result.over_budget,
          input: buildInputMeta({
            brief,
            userBody: result.userBody,
            systemModules: result.systemModules,
          }),
          output: { questions: result.questions },
          handoff: qDigest,
          issues: result.issues,
          extraProgress: progressFromExtras({
            fatals: result.fatals ?? [],
            fixes: result.fixes ?? [],
            warnings: result.warnings ?? [],
            flagged: result.flagged ?? false,
            retries: result.retries ?? 0,
            auto_fix_count: result.auto_fix_count ?? 0,
          }),
        });
        if (result.flagged) {
          await updateDraft({
            day: job.day,
            targetLang: job.target_lang,
            version: job.version,
            meta: { flagged: true },
            mergeMeta: true,
          });
        }
        break;
      }
      case 'micro': {
        const items = (draft.items ?? []) as Item[];
        const microStep = gen.micro_step;
        const prevMicro = await loadPrevMicroHandoff(
          job.day,
          job.target_lang,
          microStep?.series,
        );
        const outlineForMicro = (draft.outline ??
          (draft.meta as { outline?: OutlineResult } | undefined)?.outline) as
          | OutlineResult
          | undefined;
        const introducedToday = outlineForMicro
          ? outlineForMicro.pages.flatMap((p) => p.introduces ?? [])
          : items
              .filter(
                (i) =>
                  typeof (i as { introduced_on_page?: number })
                    .introduced_on_page === 'number',
              )
              .map((i) => i.id);
        const result = await runMicroJob({
          brief,
          items,
          phraseDigest: phraseDigest(items),
          prevMicroHandoff: prevMicro,
          introducedToday,
        });
        // soft issues only
        const mHandoff = buildMicroHandoff({
          series: microStep?.series ?? 'unknown',
          step: microStep?.step ?? 0,
          micro: result.micro,
        });
        await updateDraftFields({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          fields: { micro: result.micro },
        });
        await setDraftHandoff({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          key: 'micro',
          value: mHandoff,
        });
        await V2JobModel().updateOne(
          { _id: job.id },
          {
            $set: {
              input_hash: hashMicroJob(brief, itemsAsKnown(items), microStep),
            },
          },
        );
        await finishJobSuccess({
          jobId: job.id,
          provider: result.provider,
          model: result.model,
          timing: result.timing,
          tokens: result.tokens,
          over_budget: result.over_budget,
          input: buildInputMeta({
            brief,
            userBody: result.userBody,
            systemModules: result.systemModules,
          }),
          output: { micro: result.micro },
          handoff: mHandoff,
          issues: result.issues,
        });
        break;
      }
      case 'real_world': {
        const items = (draft.items ?? []) as Item[];
        let result: Awaited<ReturnType<typeof runRealWorldJob>>;
        try {
          result = await runRealWorldJob({ brief, items });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          result = {
            handoff: {
              phrases: [],
              tip: {
                title_eg: 'نصيحة',
                wrong_tl: 'Quero',
                right_tl: 'Queria',
                body_eg: 'دي المهذبة في البرتغال.',
              },
              hide: true,
              issues: [`throw: ${msg}`],
              authored: false,
            },
            skipped: true,
            issues: [`throw: ${msg}`],
            timing: null,
            tokens: null,
            over_budget: false,
            model: 'error',
            provider: null,
            userBody: '',
            systemModules: [
              { name: 'core', version: '1' },
              { name: 'realWorld', version: '1' },
            ],
          };
        }
        const handoff = result.handoff as RealWorldHandoff;
        // Merge surviving rw phrases into the item bank (has_card:false).
        if (handoff.phrases.length) {
          const rwItems = realWorldPhrasesToItems(handoff.phrases);
          const existingIds = new Set(items.map((i) => i.id));
          const merged = [
            ...items,
            ...rwItems.filter((i) => !existingIds.has(i.id)),
          ];
          await updateDraftFields({
            day: job.day,
            targetLang: job.target_lang,
            version: job.version,
            fields: { items: merged },
          });
        }
        await setDraftHandoff({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          key: 'real_world',
          value: handoff,
        });
        await V2JobModel().updateOne(
          { _id: job.id },
          {
            $set: {
              input_hash: hashRealWorldJob(
                brief,
                itemsAsKnown(items),
                brief.authored_real_world,
              ),
            },
          },
        );
        const emptyTiming = {
          label: 'real_world',
          duration_ms: 0,
          input_tokens: 0,
          output_tokens: 0,
          usd_estimate: 0,
        };
        const emptyTokens = { system: 0, input: 0, output: 0 };
        const baseFinish = {
          jobId: job.id,
          provider: result.provider ?? 'none',
          model: result.model,
          timing: result.timing ?? emptyTiming,
          tokens: result.tokens ?? emptyTokens,
          over_budget: result.over_budget,
          input: buildInputMeta({
            brief,
            userBody: result.userBody || '(real_world)',
            systemModules: result.systemModules,
          }),
          output: {
            hide: handoff.hide,
            phrase_count: handoff.phrases.length,
            phrases: handoff.phrases,
            tip: handoff.tip,
          },
          issues: result.issues,
        };
        if (result.skipped || handoff.hide) {
          await finishJobSkipped({
            ...baseFinish,
            reason: handoff.hide
              ? 'real_world hidden (0 phrases or story day)'
              : 'real_world skipped',
          });
        } else {
          await finishJobSuccess({ ...baseFinish, handoff });
        }
        break;
      }
      case 'daily_use': {
        const items = (draft.items ?? []) as Item[];
        const digest = newAndRecycleDigest({
          items,
          recycleIds: brief.recycle_ids,
        });
        const result = await runDailyUseJob({
          brief,
          items,
          itemDigest: digest,
        });
        // soft issues only
        const lesson = draft.lesson;
        const fields: Record<string, unknown> = {
          speak_prompts: result.speak_prompts,
        };
        if (lesson) {
          fields.lesson = {
            ...lesson,
            can_do: result.can_do ?? lesson.can_do,
          };
        }
        await updateDraftFields({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          fields,
        });
        await setDraftHandoff({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          key: 'daily_use',
          value: digest,
        });
        await V2JobModel().updateOne(
          { _id: job.id },
          {
            $set: {
              input_hash: hashDailyUseJob(
                brief,
                itemsAsKnown(items),
                brief.recycle_ids,
              ),
            },
          },
        );
        await finishJobSuccess({
          jobId: job.id,
          provider: result.provider,
          model: result.model,
          timing: result.timing,
          tokens: result.tokens,
          over_budget: result.over_budget,
          input: buildInputMeta({
            brief,
            userBody: result.userBody,
            systemModules: result.systemModules,
          }),
          output: {
            speak_prompts: result.speak_prompts,
            can_do: result.can_do,
          },
          handoff: digest,
          issues: result.issues,
        });
        break;
      }
      case 'continuity': {
        const outline = draft.outline as OutlineResult | undefined;
        const items = (draft.items ?? []) as Item[];
        if (!outline) {
          await finishJobSuccess({
            jobId: job.id,
            provider: 'code',
            model: 'n/a',
            timing: {
              label: 'continuity',
              duration_ms: 0,
              input_tokens: 0,
              output_tokens: 0,
              usd_estimate: 0,
            },
            tokens: { system: 0, input: 0, output: 0 },
            issues: ['continuity: missing outline (skipped)'],
            extraProgress: {
              auto_fix_count: 0,
              warnings: [
                {
                  path: 'continuity',
                  rule: 'missing_outline',
                  message: 'skipped',
                  tier: 'warning',
                },
              ],
              retries: 0,
              flagged: true,
            },
          });
          break;
        }
        const handoffs = (draft.meta as { handoffs?: Record<string, unknown> })
          ?.handoffs;
        const pageDigests: PageDigest[] = outline.pages
          .map((p) => handoffs?.[handoffKey('page', p.index)] as PageDigest | undefined)
          .filter((d): d is PageDigest => !!d);
        // Fallback thin digests if missing
        const digests =
          pageDigests.length > 0
            ? pageDigests
            : ((draft.pages as (Page | null)[]) ?? [])
                .map((p, i) =>
                  p
                    ? buildPageDigest({ index: i, page: p, taught_eg: '' })
                    : null,
                )
                .filter((d): d is PageDigest => !!d);

        const regenRound = Number(
          (draft.meta as { regen_round?: number } | undefined)?.regen_round ?? 0,
        );
        const result = await runContinuityJob({
          brief,
          pageDigests: digests,
          regenRound,
        });

        // Continuity notes are WARNING only — never requeue pages.
        if (result.regenerate.length > 0 || (result.notes?.length ?? 0) > 0) {
          await updateDraft({
            day: job.day,
            targetLang: job.target_lang,
            version: job.version,
            meta: {
              flagged: true,
            },
            mergeMeta: true,
          });
        }

        await setDraftHandoff({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          key: 'continuity',
          value: {
            regenerate: [],
            notes: result.notes,
            suggested_regen: result.regenerate,
          },
        });
        await V2JobModel().updateOne(
          { _id: job.id },
          {
            $set: {
              input_hash: hashContinuityJob(brief, digests),
            },
          },
        );
        await finishJobSuccess({
          jobId: job.id,
          provider: result.provider,
          model: result.model,
          timing: result.timing,
          tokens: result.tokens,
          over_budget: result.over_budget,
          input: buildInputMeta({
            brief,
            userBody: result.userBody,
            systemModules: result.systemModules,
          }),
          output: {
            regenerate: result.regenerate,
            notes: result.notes,
          },
          handoff: {
            regenerate: result.regenerate,
            notes: result.notes,
          },
        });
        break;
      }
      case 'assemble': {
        const outline = draft.outline as OutlineResult;
        const items = (draft.items ?? []) as Item[];
        if (!outline) throw new Error('Missing outline');
        const knownPool = await loadKnownItems({
          day: job.day,
          targetLang: job.target_lang,
        });
        const allowedIds = new Set<string>([
          ...brief.core_items.map((c) => c.id),
          ...brief.recycle_ids,
          ...knownPool.map((k) => k.id),
        ]);
        const assembleHandoffs = (
          draft.meta as { handoffs?: Record<string, unknown> } | undefined
        )?.handoffs;
        const rawStoryHandoff = assembleHandoffs?.story as
          | StoryHandoff
          | null
          | undefined;
        const storyHandoff =
          rawStoryHandoff &&
          typeof rawStoryHandoff === 'object' &&
          Boolean(rawStoryHandoff.story_id)
            ? rawStoryHandoff
            : undefined;
        const storyMissing = Boolean(
          (draft.meta as { story_missing?: boolean } | undefined)?.story_missing,
        );
        const result = runAssembleJob({
          day: job.day,
          targetLang: job.target_lang,
          outline,
          items,
          pages: (draft.pages as (Page | null)[]) ?? [],
          questions: (draft.questions as Question[]) ?? [],
          micro: draft.micro as Micro | undefined,
          speak_prompts: draft.speak_prompts as SpeakPrompt[] | undefined,
          coreIds: brief.core_items.map((c) => c.id),
          coreItems: brief.core_items,
          allowedIds,
          recycleIds: brief.recycle_ids,
          chatCharacter: brief.chat_character,
          storyId: storyMissing
            ? undefined
            : storyHandoff?.story_id ??
              (draft.lesson as { story_id?: string } | undefined)?.story_id,
          storyLineIds: storyHandoff?.lines.map((l) => l.ids) ?? undefined,
          realWorld: assembleHandoffs?.real_world as
            | RealWorldHandoff
            | null
            | undefined,
          situationEg: brief.situation_eg,
          situationTl: spec.situation.tl,
          flow: brief.authored_flow,
          expectedPages: spec.pages,
          maxQuestions: brief.questions_count ?? spec.questions?.count ?? null,
          daySpec: spec,
          story: storyHandoff
            ? {
                cast: storyHandoff.cast.map((c) => c.id),
                lines: storyHandoff.lines.map((l) => ({
                  tl: l.tl,
                  ids: l.ids,
                })),
              }
            : null,
        });
        // Persist fixed pages from assemble dialogue fix
        if (result.pack.pages?.length) {
          for (const [i, p] of result.pack.pages.entries()) {
            await updateDraftPage({
              day: job.day,
              targetLang: job.target_lang,
              version: job.version,
              pageIndex: i,
              page: p,
            });
          }
        }
        const introduced = outline.pages
          .flatMap((p) => p.introduces ?? [])
          .filter((id) => !brief.recycle_ids.includes(id));
        const microStep = gen.micro_step
          ? `${gen.micro_step.series}:${gen.micro_step.step}`
          : null;
        const dayDigest = buildDayDigest({
          items,
          rule: brief.rule_eg,
          micro_step: microStep,
          story_beats: gen.story_outline ?? [],
          introduced_ids: [...new Set(introduced)],
        });
        const jobs = await listJobsForVersion(
          job.day,
          job.version,
          job.target_lang,
        );
        const upstream = jobs
          .filter((j) => j.kind !== 'assemble' && j.input_hash)
          .map((j) => j.input_hash!);
        const allJobsForTiming = await listJobsForVersion(
          job.day,
          job.version,
          job.target_lang,
        );
        const calls: CallTiming[] = [];
        for (const j of allJobsForTiming) {
          const prog = j.progress as { timing?: CallTiming } | null;
          if (prog?.timing) calls.push(prog.timing);
        }
        const specMisses =
          (result.spec_check?.missing.length ?? 0) +
          (result.spec_check?.wrong.length ?? 0);
        await updateDraft({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          pack: result.pack,
          meta: {
            flagged: result.flagged || specMisses > 0,
            issues: [...result.issues, ...result.warnings],
            ...(result.spec_check
              ? { spec_check: result.spec_check }
              : {}),
            // text_ready gated on lang_check job
            text_ready: false,
            timing: calls,
            regen_round:
              (draft.meta as { regen_round?: number } | undefined)?.regen_round ??
              0,
            outline:
              (draft.outline as OutlineResult | undefined) ??
              (draft.meta as { outline?: OutlineResult } | undefined)?.outline,
          },
          mergeMeta: true,
        });
        await setDraftHandoff({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          key: 'assemble',
          value: dayDigest,
        });
        await V2JobModel().updateOne(
          { _id: job.id },
          { $set: { input_hash: hashAssembleJob(upstream) } },
        );
        const allJobs = allJobsForTiming;
        console.info(
          `\n[v2-gen] Day ${job.day} budget table (per-kind budgets; example_tokens excluded from system)`,
        );
        console.info(
          '| kind | page | status | system | input | output | example | cache_r | cache_w | over | ms |',
        );
        console.info('|---|---|---|---:|---:|---:|---:|---:|---:|---|---:|');
        for (const j of allJobs) {
          const prog = j.progress as {
            timing?: CallTiming;
            tokens?: {
              system?: number;
              input?: number;
              output?: number;
              example_tokens?: number;
              cache_read_input_tokens?: number;
              cache_creation_input_tokens?: number;
            };
            over_budget?: boolean;
          } | null;
          const t = prog?.tokens;
          console.info(
            `| ${j.kind} | ${j.page_id ?? '—'} | ${j.status} | ${t?.system ?? '—'} | ${t?.input ?? '—'} | ${t?.output ?? '—'} | ${t?.example_tokens ?? '—'} | ${t?.cache_read_input_tokens ?? '—'} | ${t?.cache_creation_input_tokens ?? '—'} | ${prog?.over_budget ? 'YES' : 'no'} | ${prog?.timing?.duration_ms ?? '—'} |`,
          );
        }
        if (calls.length) printTimingTable(job.day, calls);
        console.info(
          `[v2-gen] day ${job.day} assemble done flagged=${result.flagged} jobs=${allJobs.length}`,
        );
        // Queue images: full missing set for bulk batches with include_images;
        // otherwise only authored-prompt keys (legacy single-day path).
        try {
          const { enqueueLessonImages } = await import('@/lib/v2/images');
          const { V2BatchModel } = await import('@/lib/v2/mongo/models');
          let enqueueAllMissing = false;
          if (job.batch_id) {
            const batch = await V2BatchModel()
              .findOne({ id: job.batch_id })
              .select({ include_images: 1 })
              .lean();
            enqueueAllMissing = Boolean(batch?.include_images);
          }
          if (enqueueAllMissing) {
            const imgQ = await enqueueLessonImages({
              day: job.day,
              targetLang: job.target_lang,
              batchId: job.batch_id ?? undefined,
              assembleJobId: job.id,
              confirmOverCap: true,
            });
            console.info(
              `[v2-gen] day ${job.day} batch-image enqueue keys=${imgQ.keys.length} missing=${imgQ.missingCount}`,
            );
          } else {
            const { storySceneKey } = await import('@/lib/v2/images/keys');
            const { getAuthoredItemImage, getAuthoredStoryImage } = await import(
              '@/lib/v2/generation/lesson/coreItems'
            );
            const authoredKeys: string[] = [];
            for (const it of result.pack.items ?? []) {
              if (getAuthoredItemImage(job.day, it.id)) authoredKeys.push(it.id);
            }
            if (getAuthoredStoryImage(job.day)) {
              authoredKeys.push(storySceneKey(job.day, job.target_lang));
            }
            if (authoredKeys.length) {
              const imgQ = await enqueueLessonImages({
                day: job.day,
                targetLang: job.target_lang,
                keys: authoredKeys,
              });
              console.info(
                `[v2-gen] day ${job.day} authored-image enqueue keys=${imgQ.keys.length} missing=${imgQ.missingCount}`,
              );
            }
          }
        } catch (err) {
          console.warn(
            `[v2-gen] day ${job.day} authored-image enqueue failed:`,
            err instanceof Error ? err.message : err,
          );
        }
        await finishJobSuccess({
          jobId: job.id,
          provider: 'anthropic',
          model: 'n/a',
          timing: {
            label: 'assemble',
            duration_ms: 0,
            input_tokens: 0,
            output_tokens: 0,
            usd_estimate: 0,
          },
          tokens: { system: 0, input: 0, output: 0 },
          over_budget: false,
          output: { flagged: result.flagged, issues: result.issues },
          handoff: dayDigest,
          issues: result.issues,
        });
        break;
      }
      case 'lang_check': {
        const items = (draft.items ?? []) as Item[];
        const pages = ((draft.pages as (Page | null)[]) ?? []).filter(
          (p): p is Page => Boolean(p),
        );
        const { getStoryVersion, saveStoryDoc } = await import(
          './lesson/storySave'
        );
        const storyDoc = await getStoryVersion({
          day: job.day,
          version: job.version,
          targetLang: job.target_lang,
        });
        const readingTl = storyDoc?.reading?.tl;
        const result = await runLangCheckJob({
          brief,
          pages,
          items,
          readingTl,
        });
        const { applyLangCheckPatches } = await import(
          './lesson/langCheckApply'
        );
        const {
          resolveCriticIssuesByPatches,
          recomputeFlaggedAfterLangCheck,
        } = await import('./lesson/issueResolve');
        const applied = applyLangCheckPatches(pages, items, result.patches, {
          max: 5,
          readingTl,
        });
        if (
          storyDoc?.reading &&
          applied.readingTl &&
          applied.readingTl !== storyDoc.reading.tl
        ) {
          await saveStoryDoc({
            ...storyDoc,
            reading: { ...storyDoc.reading, tl: applied.readingTl },
          });
        }
        const assembleIssues = (
          draft.meta as { issues?: import('@/lib/v2/content/validate').Issue[] }
        )?.issues;
        const hasDialogueFatal = (assembleIssues ?? []).some(
          (i) => i.rule === 'dialogue_check',
        );
        const discardedHighs = applied.discarded;
        const prevCritic = (
          draft.meta as {
            critic_issues?: import('./lesson/issueResolve').CriticIssueRecord[];
          }
        )?.critic_issues ?? [];
        const critic_issues = resolveCriticIssuesByPatches(
          prevCritic,
          applied.applied.map((p) => p.path),
        );
        const flagged = recomputeFlaggedAfterLangCheck({
          critic_issues,
          discardedCount: discardedHighs.length,
          assembleIssues,
        });
        const ready = discardedHighs.length === 0 && !hasDialogueFatal;
        const handoff = {
          patches: result.patches,
          applied: applied.applied,
          discarded: discardedHighs,
          text_ready: ready,
          resolved_critic: critic_issues.filter(
            (i) => i.resolved_by === 'lang_check',
          ).length,
        };
        if (applied.applied.length > 0) {
          await updateDraftFields({
            day: job.day,
            targetLang: job.target_lang,
            version: job.version,
            fields: {
              pages: applied.pages,
              items: applied.items,
            },
          });
        }
        await updateDraft({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          meta: {
            flagged,
            text_ready: ready,
            critic_issues,
            lang_check: handoff,
          },
          mergeMeta: true,
        });
        await setDraftHandoff({
          day: job.day,
          targetLang: job.target_lang,
          version: job.version,
          key: 'lang_check',
          value: handoff,
        });
        await finishJobSuccess({
          jobId: job.id,
          provider: result.provider,
          model: result.model,
          timing: result.timing,
          tokens: result.tokens,
          over_budget: result.over_budget,
          input: buildInputMeta({
            brief,
            userBody: result.userBody,
            systemModules: result.systemModules,
          }),
          output: handoff,
          handoff,
          issues: [
            ...applied.applied.map(
              (p) => `applied: ${p.path}: ${p.reason_eg}`,
            ),
            ...discardedHighs.map(
              (d) => `high: ${d.path}: ${d.rule} ${d.message}`,
            ),
          ],
          extraProgress: progressFromExtras({
            fatals: [],
            fixes: applied.applied.map((p) => ({
              path: p.path,
              rule: 'lang_check_applied',
              message: p.reason_eg,
              tier: 'fix' as const,
            })),
            warnings: discardedHighs.map((d) => ({
              path: d.path,
              rule: d.rule,
              message: d.message,
              tier: 'warning' as const,
            })),
            flagged,
            retries: 0,
            auto_fix_count: applied.applied.length,
          }),
        });
        break;
      }
      case 'chat_script': {
        try {
          const assembled = draft as unknown as import('@/lib/v2/content/lesson').LessonPack;
          const daySpec = getDaySpec(job.target_lang, job.day);
          const authored = daySpec.chat_script as
            | import('@/lib/v2/lessonChat').ChatScript
            | null
            | undefined;
          const result = await runChatScriptJob({
            pack: assembled,
            authored: authored ?? null,
            promptNote: daySpec.prompt_notes?.chat ?? null,
          });
          await updateDraft({
            day: job.day,
            targetLang: job.target_lang,
            version: job.version,
            pack: {
              ...assembled,
              chat_script: result.chat_script,
            },
            meta: {
              chat_script: {
                source: result.source,
                dropped: result.dropped,
              },
            },
            mergeMeta: true,
          });
          if (result.source === 'failed_templates') {
            await finishJobSkipped({
              jobId: job.id,
              output: result,
              issues: result.dropped.map(
                (d) => `${d.key}: ${d.reason}`,
              ),
            });
          } else {
            await finishJobSuccess({
              jobId: job.id,
              output: {
                source: result.source,
                filled: Object.values(result.chat_script).filter(Boolean)
                  .length,
                dropped: result.dropped,
              },
              handoff: result.chat_script,
            });
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          await finishJobSkipped({
            jobId: job.id,
            output: { error: msg },
            issues: [msg],
          });
        }
        break;
      }
      default:
        throw new Error(`Unknown job kind ${job.kind}`);
    }
}

export async function getJob(jobId: string) {
  if (!mongoConfigured()) return null;
  await connectMongo();
  const doc = await V2JobModel().findById(jobId);
  if (!doc) return null;
  const { docToJobView } = await import('./lesson/graph');
  return docToJobView(doc);
}

/** Full job document for admin panels. */
export async function getJobDetail(jobId: string) {
  if (!mongoConfigured()) return null;
  await connectMongo();
  const doc = await V2JobModel().findById(jobId).lean();
  if (!doc) return null;
  return {
    id: String(doc._id),
    kind: doc.kind,
    lesson_id: doc.lesson_id,
    day: doc.day,
    target_lang: doc.target_lang,
    version: doc.version,
    page_index: doc.page_index ?? null,
    page_id: doc.page_id ?? null,
    depends_on: (doc.depends_on ?? []).map((id) => String(id)),
    input_hash: doc.input_hash ?? null,
    status: doc.status,
    progress: doc.progress ?? null,
    error: doc.error ?? null,
    provider: doc.provider ?? null,
    model: doc.model ?? null,
    started_at: doc.started_at ?? null,
    finished_at: doc.finished_at ?? null,
    input: doc.input ?? null,
    output: doc.output ?? null,
    handoff: doc.handoff ?? null,
    attempts: doc.attempts ?? [],
    tokens: doc.tokens ?? null,
    over_budget: doc.over_budget ?? false,
    usd_estimate: doc.usd_estimate ?? null,
    issues: doc.issues ?? null,
  };
}

export async function getLatestJobsForDay(day: number, targetLang = 'pt-PT') {
  if (!mongoConfigured()) return [];
  await connectMongo();
  const latest = await V2JobModel()
    .find({ day, target_lang: targetLang, kind: { $exists: true } })
    .sort({ version: -1 })
    .limit(1);
  if (!latest[0]) return [];
  return listJobsForVersion(day, latest[0].version, targetLang);
}

/** @deprecated use getLatestJobsForDay — kept for old callers */
export async function getLatestJobForDay(day: number, targetLang = 'pt-PT') {
  const jobs = await getLatestJobsForDay(day, targetLang);
  const assemble = jobs.find((j) => j.kind === 'assemble');
  return assemble ?? jobs[0] ?? null;
}

export async function claimNextJob(workerId: string): Promise<JobView | null> {
  const batch = await claimReadyJobs(workerId, 1);
  return batch[0] ?? null;
}

export async function claimJobById(
  jobId: string,
  workerId: string,
): Promise<JobView | null> {
  await connectMongo();
  const lease = new Date(Date.now() + LEASE_MS);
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
  if (!updated) return null;
  const { docToJobView } = await import('./lesson/graph');
  return docToJobView(updated);
}

export async function reclaimExpiredLeases(): Promise<number> {
  await connectMongo();
  const res = await V2JobModel().updateMany(
    { status: 'running', lease_expires_at: { $lt: new Date() } },
    { $set: { status: 'queued' }, $unset: { worker_id: 1, lease_expires_at: 1 } },
  );
  return res.modifiedCount ?? 0;
}

/** Alias for processLessonJob (legacy name). */
export const processGenerateJob = processLessonJob;

export function summarizeJobGraph(jobs: JobView[]): {
  status: 'queued' | 'running' | 'done' | 'failed' | 'stale';
  version: number | null;
  text_ready: boolean;
  stale_count: number;
  failed_count: number;
} {
  if (jobs.length === 0) {
    return {
      status: 'queued',
      version: null,
      text_ready: false,
      stale_count: 0,
      failed_count: 0,
    };
  }
  const version = jobs[0]!.version;
  const stale_count = jobs.filter((j) => j.status === 'stale').length;
  const failed_count = jobs.filter((j) => j.status === 'failed').length;
  if (failed_count > 0) {
    return { status: 'failed', version, text_ready: false, stale_count, failed_count };
  }
  if (stale_count > 0) {
    return { status: 'stale', version, text_ready: false, stale_count, failed_count };
  }
  const langCheck = jobs.find((j) => j.kind === 'lang_check');
  const assemble = jobs.find((j) => j.kind === 'assemble');
  if (langCheck?.status === 'done') {
    const out = (langCheck.output ?? langCheck.handoff ?? {}) as {
      text_ready?: boolean;
      discarded?: unknown[];
    };
    const text_ready =
      typeof out.text_ready === 'boolean'
        ? out.text_ready
        : !Array.isArray(out.discarded) || out.discarded.length === 0;
    return {
      status: 'done',
      version,
      text_ready,
      stale_count,
      failed_count,
    };
  }
  // Legacy graphs without lang_check: assemble alone was ready.
  if (!langCheck && assemble?.status === 'done') {
    return { status: 'done', version, text_ready: true, stale_count, failed_count };
  }
  if (jobs.some((j) => j.status === 'running')) {
    return { status: 'running', version, text_ready: false, stale_count, failed_count };
  }
  return { status: 'queued', version, text_ready: false, stale_count, failed_count };
}

export {
  listJobsForVersion,
  requeueJob,
  requeueStale,
  enqueueQuestionsRegen,
  enqueueStoryRegen,
  printTimingTable,
  claimReadyJobs,
  IMAGE_JOB_KINDS,
};
export type { JobView } from './lesson/graph';
export type { LessonPack } from '@/lib/v2/content/lesson';
