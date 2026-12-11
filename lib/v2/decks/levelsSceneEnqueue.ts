/**
 * Enqueue levels scene image jobs — reuses sentence image drain (21 L5).
 */

import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  V2ImageModel,
  V2JobModel,
  V2OfficialDeckModel,
} from '@/lib/v2/mongo/models';
import { sceneImageKey } from './sentenceCard';
import {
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

export const LEVELS_SCENE_JOB_SOURCE = 'levels_scenes';

export type LevelsImageScope =
  | 'A1'
  | 'A2'
  | 'B1'
  | 'all_missing'
  | string;

export async function loadLevelsSceneItems(scope: LevelsImageScope): Promise<{
  scope: string;
  meta: LevelsImageMeta;
  items: LevelsImageItem[];
  target_lang: string;
} | null> {
  await connectMongo();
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

  const first = decks[0]!;
  const image = (first.image ?? {}) as {
    style?: string;
    palettes?: string[];
  };
  const meta: LevelsImageMeta = {
    style: String(image.style ?? 'loose watercolour illustration'),
    palettes: Array.isArray(image.palettes)
      ? image.palettes.map(String)
      : ['teal', 'sand', 'coral'],
  };

  const items: LevelsImageItem[] = [];
  let index = 0;
  for (const d of decks) {
    for (const row of Array.isArray(d.items) ? d.items : []) {
      const r = row as {
        item_id?: string;
        concept?: string;
        concept_en?: string;
        tl?: string;
        sentences?: Array<{
          tl?: string;
          image?: { scene?: string };
          person?: string;
          grammar?: { person?: string };
          meaning?: { en?: string; ar?: string };
        }>;
      };
      const id = String(r.item_id ?? '');
      const concept = String(r.concept ?? r.concept_en ?? '').trim();
      if (!id || !concept) continue;
      const sent = r.sentences?.[0];
      const scene = String(sent?.image?.scene ?? '').trim();
      if (!scene) continue;
      items.push({
        item_id: id,
        concept,
        index: index++,
        scene,
        person: sent?.person ?? sent?.grammar?.person ?? null,
        tl: String(sent?.tl ?? r.tl ?? id),
        meaning_en: String(sent?.meaning?.en ?? '').trim(),
      });
    }
  }

  return {
    scope: scopeLabel,
    meta,
    items,
    target_lang: String(first.target_lang ?? 'pt-PT'),
  };
}

export async function planLevelsSceneImages(scope: LevelsImageScope) {
  const loaded = await loadLevelsSceneItems(scope);
  if (!loaded) return null;
  const keys = [
    ...new Set(loaded.items.map((i) => sceneImageKey(i.concept))),
  ];
  const imgs = keys.length
    ? await V2ImageModel()
        .find({ key: { $in: keys } })
        .select({ key: 1, status: 1, generating_started_at: 1 })
        .lean()
    : [];
  const statusByKey = new Map(
    imgs.map((d) => [String(d.key), String(d.status ?? 'missing')]),
  );
  const started = new Map(
    imgs.map((d) => [String(d.key), d.generating_started_at]),
  );
  const globalReady = new Set(
    (
      await V2ImageModel()
        .find({ key: { $regex: /^scene\./ }, status: 'ready' })
        .select({ key: 1 })
        .lean()
    ).map((d) => String(d.key)),
  );
  const plan = planLevelsImages({
    scope: loaded.scope,
    meta: loaded.meta,
    items: loaded.items,
    statusByKey,
    generatingStartedAtByKey: started,
    globalReadyKeys: globalReady,
  });
  return { loaded, plan };
}

export async function enqueueLevelsSceneImages(scope: LevelsImageScope): Promise<{
  ok: boolean;
  scope: string;
  enqueued: number;
  reused: number;
  keys: string[];
  n_missing: number;
}> {
  if (!mongoConfigured()) {
    return { ok: false, scope, enqueued: 0, reused: 0, keys: [], n_missing: 0 };
  }
  const planned = await planLevelsSceneImages(scope);
  if (!planned) {
    return { ok: false, scope, enqueued: 0, reused: 0, keys: [], n_missing: 0 };
  }
  const { loaded, plan } = planned;
  await connectMongo();

  if (plan.reused_keys.length) {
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
        },
        $addToSet: { used_by: `levels:${loaded.scope}` },
        $setOnInsert: { key: row.key, cost_usd: 0, version: 1 },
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
      },
    });
    job_ids.push(String(job._id));
    keys.push(row.key);
  }

  return {
    ok: true,
    scope: loaded.scope,
    enqueued: keys.length,
    reused: plan.reused_keys.length,
    keys,
    n_missing: plan.n_missing,
  };
}