import { NextResponse, after } from 'next/server';
import { denyUnlessV2Admin } from '@/lib/v2/generation/adminGate';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { buildSceneImageExport } from '@/lib/v2/decks/levelsImages';
import {
  enqueueLevelsSceneImages,
  planLevelsSceneImages,
  type LevelsImageScope,
} from '@/lib/v2/decks/levelsSceneEnqueue';
import { sceneImageKey } from '@/lib/v2/decks/sentenceCard';
import {
  WORK_DECK_DRAIN_STEP_MAX,
  drainLevelsSceneStep,
} from '@/lib/v2/decks/sentenceImages';
import {
  collectLevelImageFailures,
  continueLevelImageBatch,
  countLevelsScopeJobsLeft,
  drainLevelsSceneUntilIdle,
  drainLevelsScopeUntilIdle,
  estimateLevelImageCostUsd,
  estimateLevelImageMinutes,
  getAllLevelBatchSnapshots,
  getLevelBatchSnapshot,
  isLevelsBatchLevel,
  levelImagesConcurrency,
  pauseLevelImageBatch,
  retryFailedLevelImages,
  startAllLevelsImageBatches,
  startDeckImageGeneration,
  startLevelImageBatch,
  type LevelsBatchLevel,
} from '@/lib/v2/decks/levelsImageBatch';
import { LEVELS_TAB } from '@/lib/v2/decks/importVocabLevels';
import {
  V2ImageFailureModel,
  V2ImageModel,
  V2OfficialDeckModel,
} from '@/lib/v2/mongo/models';

export const runtime = 'nodejs';
export const maxDuration = 300;

function parseScope(raw: string | null): LevelsImageScope {
  const s = (raw ?? 'A1').trim();
  return s || 'A1';
}

async function libraryGrid(opts: {
  level?: string;
  topic_id?: string;
  deck_key?: string;
  status?: string;
  missing_only?: boolean;
  /** Images with qa_note set — «راجعها» (22 §11). */
  review?: boolean;
}) {
  await connectMongo();
  const deckFilter: Record<string, unknown> = {
    tab: LEVELS_TAB,
    status: 'published',
    source: 'vocab_levels',
  };
  if (opts.level) deckFilter.level = opts.level;
  if (opts.topic_id) deckFilter.topic_id = opts.topic_id;
  if (opts.deck_key) deckFilter.key = opts.deck_key;

  const decks = await V2OfficialDeckModel().find(deckFilter).lean();
  const usages = new Map<
    string,
    Array<{ deck_key: string; level?: string; topic_id?: string }>
  >();

  const items: Array<{
    item_id: string;
    concept: string;
    scene: string;
    deck_key: string;
    level?: string;
    topic_id?: string;
  }> = [];

  for (const d of decks) {
    const deck_key = String(d.key ?? '');
    const level = d.level ? String(d.level) : undefined;
    const topic_id = d.topic_id ? String(d.topic_id) : undefined;
    for (const row of Array.isArray(d.items) ? d.items : []) {
      const r = row as {
        item_id?: string;
        concept?: string;
        concept_en?: string;
        sentences?: Array<{ image?: { scene?: string; key?: string } }>;
      };
      const concept = String(r.concept ?? r.concept_en ?? '').trim();
      const id = String(r.item_id ?? '');
      const scene = String(r.sentences?.[0]?.image?.scene ?? '').trim();
      if (!concept) continue;
      const key = sceneImageKey(concept);
      const list = usages.get(key) ?? [];
      list.push({ deck_key, level, topic_id });
      usages.set(key, list);
      items.push({ item_id: id, concept, scene, deck_key, level, topic_id });
    }
  }

  const keys = [...new Set(items.map((i) => sceneImageKey(i.concept)))];
  const imgs = keys.length
    ? await V2ImageModel()
        .find({ key: { $in: keys } })
        .select({
          key: 1,
          status: 1,
          url: 1,
          cost_usd: 1,
          prompt_override: 1,
          spec: 1,
          qa_note: 1,
          createdAt: 1,
        })
        .lean()
    : [];
  const byKey = new Map(imgs.map((d) => [String(d.key), d]));

  let review_count = 0;
  const grid = keys
    .map((key) => {
      const doc = byKey.get(key);
      const status = String(doc?.status ?? 'missing');
      const qa_note = doc?.qa_note ?? null;
      const hasNote = qa_note != null && qa_note !== '';
      if (hasNote) review_count += 1;
      const concept = key.replace(/^scene\./, '');
      const sample = items.find((i) => sceneImageKey(i.concept) === key);
      if (opts.status && status !== opts.status) return null;
      if (opts.missing_only && status === 'ready') return null;
      if (opts.review && !hasNote) return null;
      const scene =
        (doc?.prompt_override as string | undefined)?.trim() ||
        String(
          (doc?.spec as { setting?: string } | undefined)?.setting ?? '',
        ).trim() ||
        sample?.scene ||
        '';
      return {
        key,
        concept,
        scene,
        status,
        url: doc?.url ? String(doc.url) : null,
        cost_usd: Number(doc?.cost_usd ?? 0),
        qa_note,
        created_at: doc?.createdAt ?? null,
        used_in: (usages.get(key) ?? []).map((u) => ({
          deck: u.deck_key,
          level: u.level ?? null,
          topic_id: u.topic_id ?? null,
        })),
      };
    })
    .filter(Boolean);

  return { grid, keys, review_count };
}

export async function GET(req: Request) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  const url = new URL(req.url);
  const view = url.searchParams.get('view');
  if (view === 'library') {
    const grid = await libraryGrid({
      level: url.searchParams.get('level') ?? undefined,
      topic_id: url.searchParams.get('topic_id') ?? undefined,
      deck_key: url.searchParams.get('deck_key') ?? undefined,
      status: url.searchParams.get('status') ?? undefined,
      missing_only: url.searchParams.get('missing_only') === '1',
      review:
        url.searchParams.get('review') === '1' ||
        url.searchParams.get('qa_note') === '1',
    });
    return NextResponse.json(grid);
  }

  if (view === 'export') {
    const rows = await V2ImageModel()
      .find({ key: { $regex: /^scene\./ }, status: 'ready' })
      .select({ key: 1, url: 1, prompt_override: 1, spec: 1 })
      .lean();
    const map = buildSceneImageExport(
      rows.map((d) => ({
        key: String(d.key),
        url: d.url ? String(d.url) : null,
        scene:
          (d.prompt_override as string | undefined) ??
          String((d.spec as { setting?: string })?.setting ?? ''),
      })),
    );
    return NextResponse.json({ images: map });
  }

  if (view === 'failures') {
    const levelParam = (url.searchParams.get('level') ?? 'all').trim();
    const level =
      levelParam === 'all'
        ? 'all'
        : isLevelsBatchLevel(levelParam)
          ? levelParam
          : null;
    if (!level) {
      return NextResponse.json(
        { error: 'level must be A1, A2, B1, or all' },
        { status: 400 },
      );
    }
    const payload = await collectLevelImageFailures(level);
    return NextResponse.json(payload);
  }

  if (view === 'batches') {
    const levels = await getAllLevelBatchSnapshots();
    return NextResponse.json({
      levels,
      concurrency: levelImagesConcurrency(),
    });
  }

  const scope = parseScope(url.searchParams.get('scope'));
  const planned = await planLevelsSceneImages(scope);
  const batch =
    isLevelsBatchLevel(scope) ? await getLevelBatchSnapshot(scope) : null;

  if (!planned) {
    const jobs_left = await countLevelsScopeJobsLeft(String(scope));
    return NextResponse.json({
      scope,
      n_missing: 0,
      ready: 0,
      reused: 0,
      total: 0,
      keys: [],
      decks: [],
      jobs_left,
      busy: jobs_left > 0 || Boolean(batch?.busy),
      batch,
      concurrency: levelImagesConcurrency(),
    });
  }

  const decks = await V2OfficialDeckModel()
    .find({
      tab: LEVELS_TAB,
      status: 'published',
      source: 'vocab_levels',
      ...(scope === 'A1' || scope === 'A2' || scope === 'B1'
        ? { level: scope }
        : scope === 'all_missing'
          ? {}
          : scope.includes('.')
            ? scope.match(/^a[123]\.g\d+$/i)
              ? { topic_id: scope }
              : { key: scope }
            : { key: scope }),
    })
    .select({ key: 1, title_tl: 1, topic_id: 1, level: 1 })
    .lean();

  const jobs_left = await countLevelsScopeJobsLeft(planned.loaded.scope);
  const total = planned.plan.ready + planned.plan.n_missing;
  const estimate_usd =
    batch?.estimate_usd ?? estimateLevelImageCostUsd(planned.plan.n_missing);
  const estimate_minutes =
    batch?.estimate_minutes ??
    estimateLevelImageMinutes(planned.plan.n_missing);

  return NextResponse.json({
    scope: planned.loaded.scope,
    n_missing: planned.plan.n_missing,
    ready: planned.plan.ready,
    reused: planned.plan.reused,
    total,
    keys: planned.plan.keys,
    estimate_usd,
    estimate_minutes,
    jobs_left,
    busy: jobs_left > 0 || Boolean(batch?.busy),
    decks: decks.map((d) => ({
      key: String(d.key),
      title_tl: String(d.title_tl ?? ''),
      topic_id: d.topic_id ? String(d.topic_id) : null,
      level: d.level ? String(d.level) : null,
    })),
    drain_step_max: WORK_DECK_DRAIN_STEP_MAX,
    batch,
    concurrency: levelImagesConcurrency(),
  });
}

export async function POST(req: Request) {
  const denied = await denyUnlessV2Admin();
  if (denied) return denied;
  if (!mongoConfigured()) {
    return NextResponse.json({ error: 'MongoDB not configured' }, { status: 503 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?:
      | 'generate_missing'
      | 'drain_step'
      | 'import_map'
      | 'start_level'
      | 'start_all_levels'
      | 'start_deck'
      | 'stop'
      | 'continue'
      | 'retry_failed'
      | 'add_to_failures';
    scope?: string;
    level?: string;
    key?: string;
    images?: Record<string, { url: string; scene?: string }>;
  };

  const levelRaw = body.level ?? body.scope ?? 'A1';
  const scope = parseScope(body.scope ?? levelRaw);

  if (body.action === 'add_to_failures') {
    const key = String(body.key ?? '').trim();
    if (!key.startsWith('scene.')) {
      return NextResponse.json(
        { error: 'key must be a scene.* image key' },
        { status: 400 },
      );
    }
    const img = await V2ImageModel().findOne({ key }).lean();
    if (!img) {
      return NextResponse.json({ error: 'image not found' }, { status: 404 });
    }
    const existing = await V2ImageFailureModel().findOne({ key }).lean();
    const attempt_count = Number(existing?.attempt_count ?? 0) + 1;
    await V2ImageFailureModel().findOneAndUpdate(
      { key },
      {
        $set: {
          key,
          reason: 'qa_failed',
          qa_note: img.qa_note ?? img.qa ?? null,
          url: img.url ? String(img.url) : null,
          prompt: img.prompt ? String(img.prompt) : null,
          attempt_count,
        },
      },
      { upsert: true },
    );
    return NextResponse.json({
      ok: true,
      key,
      attempt_count,
      message_eg: 'اتضافت للفاشلة — الصورة لسه ظاهرة للمتعلم',
    });
  }

  if (body.action === 'start_deck') {
    const deckScope = String(body.scope ?? '').trim();
    if (!deckScope || isLevelsBatchLevel(deckScope)) {
      return NextResponse.json(
        { error: 'scope must be a deck key (e.g. a1.g01.d1)' },
        { status: 400 },
      );
    }
    const started = await startDeckImageGeneration(deckScope);
    if (started.refused) {
      return NextResponse.json(
        {
          ok: false,
          refused: true,
          error: started.message_eg,
          message_eg: started.message_eg,
          scope: started.scope,
          n_missing: started.n_missing,
          estimate_usd: started.estimate_usd,
          estimate_minutes: started.estimate_minutes,
        },
        { status: 409 },
      );
    }
    if (started.pending_enqueue) {
      after(async () => {
        try {
          await enqueueLevelsSceneImages(started.scope);
          const r = await drainLevelsScopeUntilIdle({
            scope: started.scope,
          });
          console.info(
            '[v2-admin levels images] deck drain done',
            started.scope,
            `processed=${r.processed} done=${r.done}`,
          );
        } catch (err) {
          console.error(
            '[v2-admin levels images] deck drain failed',
            started.scope,
            err instanceof Error ? err.message : err,
          );
        }
      });
    }
    const jobsLeft = await countLevelsScopeJobsLeft(started.scope);
    return NextResponse.json({
      ...started,
      jobs_left: jobsLeft,
      drain: 'server',
      message_eg:
        started.message_eg ??
        `ولّد صور المجموعة (${started.n_missing})`,
    });
  }

  if (body.action === 'start_level') {
    if (!isLevelsBatchLevel(levelRaw)) {
      return NextResponse.json(
        { error: 'level must be A1, A2, or B1' },
        { status: 400 },
      );
    }
    const level = levelRaw as LevelsBatchLevel;
    const started = await startLevelImageBatch(level);
    if (started.refused) {
      return NextResponse.json(
        {
          ok: false,
          refused: true,
          error: started.message_eg,
          message_eg: started.message_eg,
        },
        { status: 409 },
      );
    }
    if (started.pending_enqueue) {
      after(async () => {
        try {
          await enqueueLevelsSceneImages(level);
          const r = await drainLevelsSceneUntilIdle({ level });
          console.info(
            '[v2-admin levels images] level drain done',
            level,
            `processed=${r.processed} done=${r.done}`,
          );
        } catch (err) {
          console.error(
            '[v2-admin levels images] level drain failed',
            level,
            err instanceof Error ? err.message : err,
          );
        }
      });
    }
    return NextResponse.json({
      ...started,
      drain: 'server',
      message_eg:
        started.message_eg ??
        `ولّد كل صور ${level} (${started.n_missing})`,
    });
  }

  if (body.action === 'start_all_levels') {
    const started = await startAllLevelsImageBatches();
    if (started.all_busy) {
      return NextResponse.json(
        {
          ok: false,
          refused: true,
          all_busy: true,
          error: started.message_eg,
          message_eg: started.message_eg,
          levels: started.levels,
          started_levels: started.started_levels,
          skipped: started.skipped,
        },
        { status: 409 },
      );
    }
    for (const level of started.started_levels) {
      after(async () => {
        try {
          await enqueueLevelsSceneImages(level);
          const r = await drainLevelsSceneUntilIdle({ level });
          console.info(
            '[v2-admin levels images] all-levels drain done',
            level,
            `processed=${r.processed} done=${r.done}`,
          );
        } catch (err) {
          console.error(
            '[v2-admin levels images] all-levels drain failed',
            level,
            err instanceof Error ? err.message : err,
          );
        }
      });
    }
    return NextResponse.json({
      ...started,
      drain: 'server',
    });
  }

  if (body.action === 'stop') {
    if (!isLevelsBatchLevel(levelRaw)) {
      return NextResponse.json({ error: 'bad level' }, { status: 400 });
    }
    const r = await pauseLevelImageBatch(levelRaw);
    return NextResponse.json({ ok: r.ok, paused_jobs: r.paused_jobs });
  }

  if (body.action === 'continue') {
    if (!isLevelsBatchLevel(levelRaw)) {
      return NextResponse.json({ error: 'bad level' }, { status: 400 });
    }
    const level = levelRaw as LevelsBatchLevel;
    // Paused → resume jobs then drain. Stuck running → kick drain only.
    const resumed = await continueLevelImageBatch(level);
    const snap = await getLevelBatchSnapshot(level);
    const kickRunning =
      !resumed.ok &&
      snap.status === 'running' &&
      (snap.stalled || snap.jobs_left > 0);
    if (resumed.ok || kickRunning) {
      after(async () => {
        try {
          await drainLevelsSceneUntilIdle({ level });
        } catch (err) {
          console.error(
            '[v2-admin levels images] continue drain failed',
            level,
            err instanceof Error ? err.message : err,
          );
        }
      });
      return NextResponse.json({
        ok: true,
        resumed_jobs: resumed.resumed_jobs,
        kicked_running: kickRunning,
        stalled: snap.stalled,
        message_eg: snap.stalled ? 'واقف · كمّل — إعادة تشغيل التوليد' : undefined,
      });
    }
    return NextResponse.json({
      ok: false,
      resumed_jobs: 0,
      error: 'no paused or running batch to continue',
    });
  }

  if (body.action === 'retry_failed') {
    if (!isLevelsBatchLevel(levelRaw)) {
      return NextResponse.json({ error: 'bad level' }, { status: 400 });
    }
    const r = await retryFailedLevelImages(levelRaw);
    if (r.ok && r.retried > 0) {
      after(async () => {
        try {
          await drainLevelsSceneUntilIdle({ level: levelRaw });
        } catch (err) {
          console.error(
            '[v2-admin levels images] retry drain failed',
            levelRaw,
            err instanceof Error ? err.message : err,
          );
        }
      });
    }
    return NextResponse.json(r);
  }

  if (body.action === 'drain_step') {
    // Kept for picker scopes / tests — not the primary level runner.
    const step = await drainLevelsSceneStep({
      scope,
      max: levelImagesConcurrency(),
    });
    return NextResponse.json({
      ok: true,
      ...step,
      drain_step_max: levelImagesConcurrency(),
    });
  }

  if (body.action === 'import_map' && body.images) {
    let imported = 0;
    for (const [key, row] of Object.entries(body.images)) {
      if (!key.startsWith('scene.') || !row.url?.trim()) continue;
      await V2ImageModel().findOneAndUpdate(
        { key },
        {
          $set: {
            status: 'ready',
            url: row.url.trim(),
            ...(row.scene ? { prompt_override: row.scene.trim() } : {}),
          },
          $setOnInsert: { key, cost_usd: 0, version: 1, kind: 'content' },
        },
        { upsert: true },
      );
      imported += 1;
    }
    return NextResponse.json({ ok: true, imported });
  }

  // Legacy picker: enqueue only; for A1/A2/B1 prefer start_level.
  if (isLevelsBatchLevel(scope) && body.action !== 'generate_missing') {
    // fall through to generate_missing behavior for backwards compat
  }

  const result = await enqueueLevelsSceneImages(scope);
  return NextResponse.json({
    ok: result.ok,
    scope: result.scope,
    n_missing: result.n_missing,
    enqueued: result.enqueued,
    reused: result.reused,
    keys: result.keys,
    message_eg: `ولّد الصور الناقصة (${result.n_missing})`,
    drain: isLevelsBatchLevel(scope) ? 'use_start_level' : 'page_driven',
  });
}
