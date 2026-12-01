/**
 * 14h combined lesson job: script → tokens → audio (one background job).
 */
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  V2LibraryBriefModel,
  V2LibraryEpisodeModel,
} from '@/lib/v2/mongo/libraryModels';
import {
  assertAudioVoicesReady,
  estimateAudioLines,
  runAudioBuild,
  startAudioBuild,
} from './audio';
import { briefContentHash } from './briefEditor';
import { normalizeBriefInput } from './briefRules';
import {
  enqueueJob,
  finishJob,
  markJobRunning,
  mongoJobStore,
  type JobRecord,
  type JobStore,
} from './jobs';
import { runScriptJob, ScriptError, startScriptGenerate } from './scriptGenerate';
import { runTokensJob, startTokensJob } from './tokensGenerate';
import { LIBRARY_LANG } from './types';
import type { CallModel } from './scriptModel';
import type { ElevenLabsClient } from './elevenlabs';
import { resolveVoice } from './voiceResolve';

function requireMongo() {
  if (!mongoConfigured()) throw new Error('MongoDB not configured');
}

async function setProgress(
  store: JobStore,
  jobId: string,
  progress: string,
  extra: Record<string, unknown> = {},
) {
  const cur = await store.get(jobId);
  await store.update(jobId, {
    result: { ...(cur?.result ?? {}), progress, ...extra },
  });
}

function hashFromBriefDoc(brief: {
  type: string;
  format?: string | null;
  target_level: number;
  intro_eg?: string;
  cast?: unknown;
  places?: unknown;
  beats?: unknown;
  must_have_phrases?: unknown;
  moments?: unknown;
  linked_episode?: string | null;
  notes_admin?: string;
}): string {
  return briefContentHash(
    normalizeBriefInput({
      type: brief.type,
      format: brief.format,
      target_level: brief.target_level,
      intro_eg: brief.intro_eg ?? '',
      cast: brief.cast,
      places: brief.places ?? [],
      beats: brief.beats ?? [],
      must_have_phrases: brief.must_have_phrases ?? [],
      moments: brief.moments ?? [],
      linked_episode: brief.linked_episode ?? null,
      notes_admin: brief.notes_admin,
    }),
  );
}

export type LessonPlan =
  | { action: 'need_confirm'; brief_hash: string; message: string }
  | { action: 'full'; brief_hash: string }
  | { action: 'audio_only'; brief_hash: string }
  | { action: 'noop'; brief_hash: string; message: string };

/** Pure regen rules (14h §2). */
export function planLessonRun(opts: {
  brief_hash: string;
  script_brief_hash: string | null | undefined;
  has_script: boolean;
  audio_incomplete: boolean;
  confirm_rescript?: boolean;
}): LessonPlan {
  const briefChanged =
    !!opts.script_brief_hash && opts.script_brief_hash !== opts.brief_hash;
  if (briefChanged && !opts.confirm_rescript) {
    return {
      action: 'need_confirm',
      brief_hash: opts.brief_hash,
      message: 'هيكتب السكريبت من جديد',
    };
  }
  if (!opts.has_script || briefChanged) {
    return { action: 'full', brief_hash: opts.brief_hash };
  }
  if (opts.audio_incomplete) {
    return { action: 'audio_only', brief_hash: opts.brief_hash };
  }
  return {
    action: 'noop',
    brief_hash: opts.brief_hash,
    message: 'الدرس جاهز — مفيش حاجة ناقصة',
  };
}

export type StartLessonResult =
  | { ok: true; job: JobRecord; plan: LessonPlan }
  | { ok: false; conflict: true; job: JobRecord }
  | { ok: false; need_confirm: true; message: string; brief_hash: string }
  | { ok: false; noop: true; message: string };

export async function startLessonGenerate(
  slug: string,
  opts: {
    lang?: string;
    confirm_rescript?: boolean;
    by?: string;
    store?: JobStore;
  } = {},
): Promise<StartLessonResult> {
  const lang = opts.lang ?? LIBRARY_LANG;
  requireMongo();
  await connectMongo();
  const brief = await V2LibraryBriefModel()
    .findOne({ target_lang: lang, slug })
    .lean();
  if (!brief) throw new ScriptError('brief not found', 404, 'not_found');
  if (brief.status !== 'approved') {
    throw new ScriptError(
      'احفظ الـ brief الأول (لازم يكون صالح)',
      400,
      'brief_not_ready',
    );
  }
  const episode = await V2LibraryEpisodeModel()
    .findOne({ target_lang: lang, slug })
    .sort({ version: -1 })
    .lean();
  if (!episode) throw new ScriptError('episode not found', 404, 'not_found');

  const brief_hash = hashFromBriefDoc(
    brief as Parameters<typeof hashFromBriefDoc>[0],
  );
  const lines = (episode.lines ?? []) as {
    tl?: string;
    audio_key?: string | null;
    audio_stale?: boolean;
  }[];
  const has_script =
    (episode.stages as { script?: { status?: string } })?.script?.status ===
      'ready' || lines.length > 0;
  const audioEst = estimateAudioLines(
    lines.map((l) => ({
      tl: l.tl ?? '',
      audio_key: l.audio_key,
      audio_stale: l.audio_stale,
    })),
  );
  const audio_incomplete =
    audioEst.build_chars > 0 ||
    (episode.stages as { audio?: { status?: string } })?.audio?.status !==
      'ready';

  const plan = planLessonRun({
    brief_hash,
    script_brief_hash: (episode as { script_brief_hash?: string | null })
      .script_brief_hash,
    has_script,
    audio_incomplete,
    confirm_rescript: opts.confirm_rescript,
  });

  if (plan.action === 'need_confirm') {
    return {
      ok: false,
      need_confirm: true,
      message: plan.message,
      brief_hash: plan.brief_hash,
    };
  }
  if (plan.action === 'noop') {
    return { ok: false, noop: true, message: plan.message };
  }

  const store = opts.store ?? mongoJobStore();
  const enq = await enqueueJob(
    'library_lesson',
    slug,
    {
      lang,
      params: {
        plan: plan.action,
        brief_hash: plan.brief_hash,
        by: opts.by ?? null,
        confirm_rescript: !!opts.confirm_rescript,
      },
    },
    store,
  );
  if (!enq.ok) return { ok: false, conflict: true, job: enq.job };
  return { ok: true, job: enq.job, plan };
}

function voicesLine(
  castKeys: string[],
  env: NodeJS.ProcessEnv = process.env,
): { line: string; missing: string[]; apiKeyMissing: boolean } {
  const parts: string[] = [];
  const missing: string[] = [];
  for (const key of castKeys) {
    const resolved = resolveVoice(key, { env });
    const envKey = resolved.envKey;
    if (resolved.status === 'set') {
      parts.push(`${key} ✓`);
    } else {
      parts.push(`${key} ✗ (${envKey})`);
      missing.push(envKey);
    }
  }
  const apiKeyMissing = !String(env.ELEVENLABS_API_KEY ?? '').trim();
  return {
    line: `الأصوات: ${parts.join(' · ') || '—'}`,
    missing,
    apiKeyMissing,
  };
}

export function formatVoicesStatusLine(
  castKeys: string[],
  env: NodeJS.ProcessEnv = process.env,
): string {
  return voicesLine(castKeys, env).line;
}

export async function runLessonJob(
  jobId: string,
  slug: string,
  opts: {
    lang?: string;
    store?: JobStore;
    callModel?: CallModel;
    client?: ElevenLabsClient;
    upload?: (buf: Buffer, id: string) => Promise<string>;
    env?: NodeJS.ProcessEnv;
    by?: string;
    plan?: 'full' | 'audio_only';
    brief_hash?: string;
  } = {},
): Promise<void> {
  const lang = opts.lang ?? LIBRARY_LANG;
  const store = opts.store ?? mongoJobStore();
  const env = opts.env ?? process.env;
  const now = new Date();
  await markJobRunning(store, jobId, now);

  const job = await store.get(jobId);
  const plan =
    opts.plan ??
    ((job?.params?.plan as 'full' | 'audio_only' | undefined) || 'full');
  const brief_hash =
    opts.brief_hash ?? (job?.params?.brief_hash as string | undefined);

  requireMongo();
  await connectMongo();

  try {
    if (plan === 'full') {
      await setProgress(store, jobId, 'بيكتب السكريبت…');
      const scriptStart = await startScriptGenerate(slug, {
        lang,
        force: true,
        by: opts.by,
        store,
      });
      if (!scriptStart.ok) {
        throw new Error('سكريبت شغال دلوقتي — استنى');
      }
      await runScriptJob(scriptStart.job.id, slug, {
        lang,
        store,
        callModel: opts.callModel,
        by: opts.by,
      });
      const scriptJob = await store.get(scriptStart.job.id);
      if (scriptJob?.status !== 'done') {
        throw new Error(scriptJob?.error || 'فشل السكريبت');
      }

      if (brief_hash) {
        const ep = await V2LibraryEpisodeModel()
          .findOne({ target_lang: lang, slug })
          .sort({ version: -1 });
        if (ep) {
          ep.set('script_brief_hash', brief_hash);
          await ep.save();
        }
      }

      await setProgress(store, jobId, 'بيحلل الكلمات…');
      const tokensStart = await startTokensJob(slug, {
        lang,
        by: opts.by,
        store,
      });
      if (!tokensStart.ok) {
        throw new Error('تحليل الكلمات شغال دلوقتي — استنى');
      }
      await runTokensJob(tokensStart.job.id, slug, {
        lang,
        store,
        callModel: opts.callModel,
        by: opts.by,
      });
      const tokensJob = await store.get(tokensStart.job.id);
      if (tokensJob?.status !== 'done') {
        throw new Error(tokensJob?.error || 'فشل تحليل الكلمات');
      }
    }

    const episode = await V2LibraryEpisodeModel()
      .findOne({ target_lang: lang, slug })
      .sort({ version: -1 })
      .lean();
    if (!episode) throw new Error('episode not found');

    const castKeys = (
      ((episode.cast as { voice_key?: string }[]) ?? []).map(
        (c) => c.voice_key ?? '',
      ) as string[]
    ).filter(Boolean);
    const fromLines = [
      ...new Set(
        ((episode.lines as { speaker?: string }[]) ?? [])
          .map((l) => l.speaker)
          .filter(Boolean) as string[],
      ),
    ];
    const keys = castKeys.length ? castKeys : fromLines;
    const gate = assertAudioVoicesReady(keys, {
      env,
      requireApiKey: opts.client == null,
    });

    if (!gate.ok) {
      const { missing, apiKeyMissing } = voicesLine(keys, env);
      const wait = [
        ...missing,
        ...(apiKeyMissing ? ['ELEVENLABS_API_KEY'] : []),
      ];
      const message = `اتعمل السكريبت والكلمات — الصوت مستني: ${wait.join(', ')}`;
      await finishJob(
        store,
        jobId,
        {
          status: 'done',
          result: {
            progress: message,
            audio_skipped: true,
            missing_voices: gate.missing,
            api_key_missing: gate.apiKeyMissing,
            plan,
          },
        },
        new Date(),
      );
      return;
    }

    const lines = (episode.lines ?? []) as {
      tl: string;
      audio_key?: string | null;
      audio_stale?: boolean;
    }[];
    const est = estimateAudioLines(lines);
    const toBuild = est.lines.filter((l) => !l.ready).length;
    await setProgress(
      store,
      jobId,
      toBuild > 0
        ? `بيعمل الصوت ٠ من ${toBuild}…`
        : 'بيجمع الصوت…',
      { audio_total: toBuild },
    );

    const audioStart = await startAudioBuild(slug, {
      lang,
      store,
      env,
      requireApiKey: opts.client == null,
    });
    if (!audioStart.ok) {
      throw new Error('صوت شغال دلوقتي — استنى');
    }
    await runAudioBuild(audioStart.job.id, slug, {
      lang,
      store,
      client: opts.client,
      upload: opts.upload,
    });
    const audioJob = await store.get(audioStart.job.id);
    if (audioJob?.status !== 'done') {
      throw new Error(audioJob?.error || 'فشل الصوت');
    }

    await finishJob(
      store,
      jobId,
      {
        status: 'done',
        result: {
          progress: 'خلص',
          plan,
          audio_built: true,
        },
      },
      new Date(),
    );
  } catch (e) {
    await finishJob(
      store,
      jobId,
      {
        status: 'failed',
        error: e instanceof Error ? e.message : String(e),
        result: { progress: 'فشل', plan },
      },
      new Date(),
    );
  }
}
