/**
 * Enqueue levels / work-deck scene image jobs — reuses sentence image drain (21 L5).
 */

import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  V2ImageModel,
  V2JobModel,
  V2OfficialDeckModel,
} from '@/lib/v2/mongo/models';
import { sceneImageKey } from './sentenceCard';
import {
  buildLevelsImageSpec,
  paletteForIndex,
  planLevelsImages,
  sortLevelsDecksForImages,
  type LevelsImageItem,
  type LevelsImageMeta,
} from './levelsImages';
import {
  customDeckImageModelId,
} from './images';
import { WORK_DECK_SENTENCE_QUALITY } from './sentenceImages';
import { LEVELS_TAB } from './importVocabLevels';
import {
  WORK_DECK_KEY,
  WORK_DECK_TAB,
  ensureWorkDeckForSceneImages,
} from './importWorkDeck';

export const LEVELS_SCENE_JOB_SOURCE = 'levels_scenes';

/** Scope for admin single-key force regen from the study card UI. */
export const SCENE_REGEN_SCOPE = 'regen';

export type LevelsImageScope =
  | 'A1'
  | 'A2'
  | 'B1'
  | 'work'
  | 'all_missing'
  | string;

type SceneSentenceRow = {
  tl?: string;
  image?: true | 'after_stage_2' | { scene?: string; key?: string } | null;
  person?: string;
  grammar?: { person?: string };
  meaning?: { en?: string; ar?: string };
};

type SceneDeckItemRow = {
  item_id?: string;
  concept?: string;
  concept_en?: string;
  tl?: string;
  meaning?: { en?: string };
  sentences?: SceneSentenceRow[];
};

function sentenceScene(image: SceneSentenceRow['image']): string {
  if (image && typeof image === 'object' && image !== null) {
    return String(image.scene ?? '').trim();
  }
  return '';
}

/**
 * Pictured main line on the card face (`sentences[0].tl`).
 * Image *generation* uses authored English `image.scene` instead — PT dialogue
 * is a bad visual brief for the model.
 */
export function workDeckMainScenePrompt(item: {
  tl?: string;
  sentences?: Array<{ tl?: string } | null | undefined> | null;
}): string {
  const s0 = item.sentences?.[0];
  return String(s0?.tl ?? item.tl ?? '').trim();
}

/** Authored EN visual brief for the pictured main (`sentences[0].image.scene`). */
export function workDeckAuthoredScenePrompt(item: {
  sentences?: Array<{
    image?: true | 'after_stage_2' | { scene?: string; key?: string } | null;
  } | null | undefined> | null;
}): string {
  return sentenceScene(item.sentences?.[0]?.image);
}

function metaFromDeckImage(image: unknown): LevelsImageMeta {
  const img = (image ?? {}) as { style?: string; palettes?: string[] };
  return {
    style: String(img.style ?? 'loose watercolour illustration'),
    palettes: Array.isArray(img.palettes)
      ? img.palettes.map(String)
      : ['teal', 'sand', 'coral'],
  };
}

function collectSceneItems(
  decks: Array<{ items?: unknown; image?: unknown; target_lang?: unknown }>,
  opts?: { sceneFrom?: 'authored_en' | 'main_tl' },
): {
  meta: LevelsImageMeta;
  items: LevelsImageItem[];
  target_lang: string;
} {
  const sceneFrom = opts?.sceneFrom ?? 'authored_en';
  const first = decks[0]!;
  const meta = metaFromDeckImage(first.image);
  const items: LevelsImageItem[] = [];
  let index = 0;
  for (const d of decks) {
    for (const row of Array.isArray(d.items) ? d.items : []) {
      const r = row as SceneDeckItemRow;
      const id = String(r.item_id ?? '');
      const concept = String(r.concept ?? r.concept_en ?? '').trim();
      if (!id || !concept) continue;
      const sent = r.sentences?.[0];
      const tl = String(sent?.tl ?? r.tl ?? id).trim();
      const scene =
        sceneFrom === 'main_tl'
          ? workDeckMainScenePrompt(r)
          : sentenceScene(sent?.image);
      if (!scene) continue;
      items.push({
        item_id: id,
        concept,
        index: index++,
        scene,
        person: sent?.person ?? sent?.grammar?.person ?? null,
        tl: tl || id,
        meaning_en: String(
          r.meaning?.en ?? sent?.meaning?.en ?? '',
        ).trim(),
      });
    }
  }
  return {
    meta,
    items,
    target_lang: String(first.target_lang ?? 'pt-PT'),
  };
}

export async function loadLevelsSceneItems(scope: LevelsImageScope): Promise<{
  scope: string;
  meta: LevelsImageMeta;
  items: LevelsImageItem[];
  target_lang: string;
} | null> {
  await connectMongo();

  if (scope === 'work') {
    // UI ↔ DB only: auto-sync bundled v3 scenes into Mongo when missing/legacy.
    await ensureWorkDeckForSceneImages();
    const decksRaw = await V2OfficialDeckModel()
      .find({
        tab: WORK_DECK_TAB,
        status: 'published',
        source: 'work_deck',
        key: WORK_DECK_KEY,
      })
      .lean();
    if (!decksRaw.length) return null;
    // Generation prompt = authored EN scene of the pictured main (not PT tl).
    const collected = collectSceneItems(decksRaw, {
      sceneFrom: 'authored_en',
    });
    return {
      scope: 'work',
      ...collected,
    };
  }

  const filter: Record<string, unknown> = {
    tab: LEVELS_TAB,
    status: 'published',
    source: 'vocab_levels',
  };
  let scopeLabel = scope;
  if (scope === 'A1' || scope === 'A2' || scope === 'B1') {
    filter.level = scope;
  } else if (scope === 'all_missing') {
    scopeLabel = 'all_missing';
  } else if (scope.includes('.')) {
    if (scope.match(/^a[123]\.g\d+$/i)) {
      filter.topic_id = scope;
      scopeLabel = scope;
    } else {
      filter.key = scope;
      scopeLabel = scope;
    }
  } else if (scope) {
    filter.key = scope;
  } else {
    return null;
  }

  const decksRaw = await V2OfficialDeckModel().find(filter).lean();
  if (!decksRaw.length) return null;

  const decks = sortLevelsDecksForImages(decksRaw);
  const collected = collectSceneItems(decks);

  return {
    scope: scopeLabel,
    ...collected,
  };
}

function storedScenePromptFromDoc(doc: {
  prompt_override?: unknown;
  prompt?: unknown;
  spec?: unknown;
}): string {
  const override = String(doc.prompt_override ?? '').trim();
  if (override) return override;
  const prompt = String(doc.prompt ?? '').trim();
  if (prompt) return prompt;
  const intent = String(
    (doc.spec as { intent?: string } | null | undefined)?.intent ?? '',
  ).trim();
  return intent;
}

export async function planLevelsSceneImages(
  scope: LevelsImageScope,
  opts?: { force?: boolean },
) {
  const loaded = await loadLevelsSceneItems(scope);
  if (!loaded) return null;
  const isWork = loaded.scope === 'work';
  const keys = [
    ...new Set(loaded.items.map((i) => sceneImageKey(i.concept))),
  ];
  const imgs = keys.length
    ? await V2ImageModel()
        .find({ key: { $in: keys } })
        .select({
          key: 1,
          status: 1,
          generating_started_at: 1,
          ...(isWork
            ? { prompt_override: 1, prompt: 1, 'spec.intent': 1 }
            : {}),
        })
        .lean()
    : [];
  const statusByKey = new Map(
    imgs.map((d) => [String(d.key), String(d.status ?? 'missing')]),
  );
  const started = new Map(
    imgs.map((d) => [String(d.key), d.generating_started_at]),
  );
  // الشغل: never free-reuse levels-ready scene.* keys — prompt must be the
  // pictured main sentence. A1/A2/B1 keep cross-deck reuse.
  const globalReady = isWork
    ? new Set<string>()
    : new Set(
        (
          await V2ImageModel()
            .find({ key: { $regex: /^scene\./ }, status: 'ready' })
            .select({ key: 1 })
            .lean()
        ).map((d) => String(d.key)),
      );
  const storedPromptByKey = isWork
    ? new Map(
        imgs.map((d) => [
          String(d.key),
          storedScenePromptFromDoc(d as {
            prompt_override?: unknown;
            prompt?: unknown;
            spec?: unknown;
          }),
        ]),
      )
    : undefined;
  const plan = planLevelsImages({
    scope: loaded.scope,
    meta: loaded.meta,
    items: loaded.items,
    statusByKey,
    generatingStartedAtByKey: started,
    globalReadyKeys: globalReady,
    ...(isWork
      ? {
          requirePromptMatch: true,
          storedPromptByKey,
        }
      : {}),
    force: Boolean(opts?.force),
  });
  return { loaded, plan };
}

export async function enqueueLevelsSceneImages(
  scope: LevelsImageScope,
  opts?: { force?: boolean },
): Promise<{
  ok: boolean;
  scope: string;
  enqueued: number;
  reused: number;
  keys: string[];
  n_missing: number;
  force: boolean;
}> {
  const force = Boolean(opts?.force);
  if (!mongoConfigured()) {
    return {
      ok: false,
      scope,
      enqueued: 0,
      reused: 0,
      keys: [],
      n_missing: 0,
      force,
    };
  }
  const planned = await planLevelsSceneImages(scope, { force });
  if (!planned) {
    return {
      ok: false,
      scope,
      enqueued: 0,
      reused: 0,
      keys: [],
      n_missing: 0,
      force,
    };
  }
  const { loaded, plan } = planned;
  await connectMongo();

  if (!force && plan.reused_keys.length) {
    await V2ImageModel().updateMany(
      { key: { $in: plan.reused_keys } },
      { $addToSet: { used_by: `levels:${loaded.scope}` } },
    );
  }

  const model = customDeckImageModelId();
  const quality = WORK_DECK_SENTENCE_QUALITY;
  const job_ids: string[] = [];
  const keys: string[] = [];

  for (const row of plan.to_generate) {
    const spec = plan.specs.get(row.key);
    if (!spec) continue;

    if (force) {
      await V2JobModel().updateMany(
        {
          kind: 'image',
          status: { $in: ['queued', 'running', 'paused'] },
          'input.key': row.key,
          'input.source': LEVELS_SCENE_JOB_SOURCE,
        },
        {
          $set: { status: 'failed', error: 'superseded by force regenerate' },
          $unset: { worker_id: 1, lease_expires_at: 1 },
        },
      );
    } else {
      const openJob = await V2JobModel()
        .findOne({
          kind: 'image',
          status: { $in: ['queued', 'running'] },
          'input.key': row.key,
          'input.source': LEVELS_SCENE_JOB_SOURCE,
        })
        .select({ _id: 1 })
        .lean();
      if (openJob) continue;
    }

    const scenePrompt = String(spec.intent ?? '').trim();
    // الشغل: pin prompt_override to authored EN image.scene so a stale PT
    // main-sentence override never wins. Levels force-regen: authored scene.
    const pinPrompt =
      force || loaded.scope === 'work'
        ? { prompt_override: scenePrompt || null, qa_note: null }
        : {};
    await V2ImageModel().findOneAndUpdate(
      { key: row.key },
      {
        $set: {
          status: 'queued',
          reason: null,
          spec,
          type: spec.type,
          kind: 'content',
          prompt: spec.intent,
          ...pinPrompt,
        },
        $addToSet: { used_by: `levels:${loaded.scope}` },
        $setOnInsert: { key: row.key, cost_usd: 0, version: 1 },
        ...(force ? { $unset: { generating_started_at: 1 } } : {}),
      },
      { upsert: true },
    );

    const job = await V2JobModel().create({
      kind: 'image',
      status: 'queued',
      lesson_id: `levels.${loaded.scope}`,
      day: 0,
      target_lang: loaded.target_lang,
      version: 1,
      attempts: [],
      input: {
        key: row.key,
        item_id: row.item_id,
        scope: loaded.scope,
        source: LEVELS_SCENE_JOB_SOURCE,
        manifest_source: 'scene',
        aspect: '1:1',
        quality,
        model,
        sentence_slot: 1,
        ...(force ? { force: true } : {}),
        ...(force || loaded.scope === 'work'
          ? scenePrompt
            ? { prompt_override: scenePrompt }
            : {}
          : {}),
      },
    });
    job_ids.push(String(job._id));
    keys.push(row.key);
  }

  return {
    ok: true,
    scope: loaded.scope,
    enqueued: keys.length,
    reused: force ? 0 : plan.reused_keys.length,
    keys,
    n_missing: plan.n_missing,
    force,
  };
}

async function loadSceneImageMetaForKey(key: string): Promise<LevelsImageMeta> {
  const concept = key.replace(/^scene\./, '').trim();
  const defaults = metaFromDeckImage(null);
  if (!concept || !mongoConfigured()) return defaults;

  await connectMongo();
  // Prefer the work deck when it owns this concept; else any levels deck.
  const work = await V2OfficialDeckModel()
    .findOne({
      tab: WORK_DECK_TAB,
      status: 'published',
      source: 'work_deck',
      key: WORK_DECK_KEY,
      'items.concept_en': concept,
    })
    .select({ image: 1 })
    .lean();
  if (work) return metaFromDeckImage(work.image);

  const levels = await V2OfficialDeckModel()
    .findOne({
      tab: LEVELS_TAB,
      status: 'published',
      source: 'vocab_levels',
      $or: [{ 'items.concept': concept }, { 'items.concept_en': concept }],
    })
    .select({ image: 1 })
    .lean();
  if (levels) return metaFromDeckImage(levels.image);
  return defaults;
}

/**
 * When the work deck owns this concept, prefer authored EN image.scene over a
 * client-supplied PT main sentence (admin card regen still passes mainTl).
 */
async function resolveWorkAuthoredSceneForKey(
  key: string,
): Promise<string | null> {
  const concept = key.replace(/^scene\./, '').trim();
  if (!concept || !mongoConfigured()) return null;
  await connectMongo();
  const work = await V2OfficialDeckModel()
    .findOne({
      tab: WORK_DECK_TAB,
      status: 'published',
      source: 'work_deck',
      key: WORK_DECK_KEY,
      'items.concept_en': concept,
    })
    .select({ items: 1 })
    .lean();
  if (!work || !Array.isArray(work.items)) return null;
  const row = (work.items as SceneDeckItemRow[]).find(
    (i) => String(i.concept_en ?? i.concept ?? '').trim() === concept,
  );
  if (!row) return null;
  const authored = workDeckAuthoredScenePrompt(row);
  return authored || null;
}

/**
 * Force-regenerate one `scene.*` key. For الشغل-owned keys, uses authored EN
 * `image.scene` (not the PT card sentence). Rebuilds spec, queues force job.
 */
export async function regenerateOneSceneImage(opts: {
  key: string;
  scene: string;
  meaning_en?: string;
  person?: string | null;
}): Promise<{
  ok: boolean;
  key: string;
  job_id: string | null;
  error?: string;
}> {
  const key = opts.key.trim();
  let scene = opts.scene.trim();
  if (!key.startsWith('scene.')) {
    return { ok: false, key, job_id: null, error: 'key must be a scene.* image key' };
  }
  if (!mongoConfigured()) {
    return { ok: false, key, job_id: null, error: 'MongoDB not configured' };
  }

  await connectMongo();
  const workAuthored = await resolveWorkAuthoredSceneForKey(key);
  if (workAuthored) scene = workAuthored;
  if (!scene) {
    return { ok: false, key, job_id: null, error: 'scene required' };
  }
  const meta = await loadSceneImageMetaForKey(key);
  const palette = paletteForIndex(meta.palettes, 0) || meta.palettes[0] || 'teal';
  const spec = buildLevelsImageSpec({
    style: meta.style,
    palette,
    scene,
    person: opts.person ?? null,
    meaning_en: opts.meaning_en?.trim() || undefined,
  });

  const model = customDeckImageModelId();
  const quality = WORK_DECK_SENTENCE_QUALITY;

  // Cancel any open job for this key so force regen is not blocked.
  await V2JobModel().updateMany(
    {
      kind: 'image',
      status: { $in: ['queued', 'running', 'paused'] },
      'input.key': key,
      'input.source': LEVELS_SCENE_JOB_SOURCE,
    },
    {
      $set: { status: 'failed', error: 'superseded by regenerate_one' },
      $unset: { worker_id: 1, lease_expires_at: 1 },
    },
  );

  await V2ImageModel().findOneAndUpdate(
    { key },
    {
      $set: {
        status: 'queued',
        reason: null,
        spec,
        type: spec.type,
        kind: 'content',
        prompt: spec.intent,
        prompt_override: scene,
        qa_note: null,
      },
      $addToSet: { used_by: `levels:${SCENE_REGEN_SCOPE}` },
      $setOnInsert: { key, cost_usd: 0, version: 1 },
      $unset: { generating_started_at: 1 },
    },
    { upsert: true },
  );

  const job = await V2JobModel().create({
    kind: 'image',
    status: 'queued',
    lesson_id: `levels.${SCENE_REGEN_SCOPE}`,
    day: 0,
    target_lang: 'pt-PT',
    version: 1,
    attempts: [],
    input: {
      key,
      scope: SCENE_REGEN_SCOPE,
      source: LEVELS_SCENE_JOB_SOURCE,
      manifest_source: 'scene',
      aspect: '1:1',
      quality,
      model,
      force: true,
      prompt_override: scene,
      sentence_slot: 1,
    },
  });

  return { ok: true, key, job_id: String(job._id) };
}