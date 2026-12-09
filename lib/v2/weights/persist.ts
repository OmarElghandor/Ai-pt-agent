/**
 * Load frequency map + upsert weight rows (17 W1). Never on the answer path.
 */

import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { loadCoreItemsFile } from '@/lib/v2/generation/lesson/coreItems';
import {
  V2CustomItemModel,
  V2FrequencyWordModel,
  V2ItemWeightModel,
} from '@/lib/v2/mongo/models';
import { buildWeightRows, type ItemWeightRow } from './buildRows';
import {
  buildFreqRankMap,
  buildPalavrasSet,
  type FreqRankMap,
} from './freq';
import { weightOrDefault } from './lookup';
import {
  buildWorkDeckPoolWeightRows,
  type WorkPoolWeightInput,
} from './workDeckRows';

const DEFAULT_PALAVRAS_PATH = path.join(
  process.cwd(),
  'content/v2/frequency/1000-palavras.json',
);

export async function loadFreqRankMap(lang: string): Promise<FreqRankMap> {
  if (!mongoConfigured()) return new Map();
  await connectMongo();
  const docs = await V2FrequencyWordModel()
    .find({ lang })
    .select({ word: 1, rank: 1 })
    .lean()
    .exec();
  return buildFreqRankMap(
    docs.map((d) => ({ word: String(d.word), rank: Number(d.rank) })),
  );
}

/** Load curated 1000-palavras membership from disk (optional). */
export function loadPalavrasSet(filePath = DEFAULT_PALAVRAS_PATH): Set<string> {
  if (!existsSync(filePath)) return new Set();
  const data = JSON.parse(readFileSync(filePath, 'utf8')) as Array<{
    tl?: string;
    freq_heads?: string[];
  }>;
  return buildPalavrasSet(data);
}

export type RecomputeItemWeightsResult = {
  lang: string;
  count: number;
  flagged: number;
  top: ItemWeightRow[];
};

async function loadOfficialPoolItems(
  lang: string,
): Promise<WorkPoolWeightInput[]> {
  const docs = await V2CustomItemModel()
    .find({
      target_lang: lang,
      status: 'official',
      source: { $in: ['work_deck', 'vocab_levels'] },
    })
    .select({
      id: 1,
      tl: 1,
      pos: 1,
      priority: 1,
      survival: 1,
      status: 1,
      source: 1,
    })
    .lean()
    .exec();
  return docs.map((d) => ({
    id: String(d.id),
    tl: String(d.tl),
    pos: d.pos as WorkPoolWeightInput['pos'],
    priority: (d.priority as WorkPoolWeightInput['priority']) ?? 'situational',
    survival: Boolean(d.survival),
    status: String(d.status ?? 'official'),
    source: String(d.source ?? 'work_deck'),
  }));
}

/**
 * Recompute every core item weight (+ official work / vocab-levels pool)
 * into v2_item_weights.
 */
export async function recomputeItemWeights(opts?: {
  lang?: string;
  throughDay?: number;
  topN?: number;
  /** In-memory official pool (tests): work_deck and/or vocab_levels. */
  workPoolItems?: WorkPoolWeightInput[];
}): Promise<RecomputeItemWeightsResult> {
  if (!mongoConfigured() && !opts?.workPoolItems) {
    throw new Error('Mongo is not configured (MONGODB_URI)');
  }
  if (mongoConfigured()) await connectMongo();

  const file = loadCoreItemsFile();
  const lang = opts?.lang ?? file.lang ?? 'pt-PT';
  const freqMap = mongoConfigured()
    ? await loadFreqRankMap(lang)
    : new Map();
  const palavrasSet = loadPalavrasSet();
  const coreRows = buildWeightRows({
    file,
    freqMap,
    palavrasSet,
    lang,
    throughDay: opts?.throughDay,
  });
  const coreIds = new Set(coreRows.map((r) => r.item_id));

  const poolItems =
    opts?.workPoolItems ??
    (mongoConfigured() ? await loadOfficialPoolItems(lang) : []);
  const workRows = buildWorkDeckPoolWeightRows({
    items: poolItems,
    coreIds,
    freqMap,
    palavrasSet,
    lang,
  });

  const rows = [...coreRows, ...workRows].sort(
    (a, b) =>
      b.weight - a.weight || a.day - b.day || a.item_id.localeCompare(b.item_id),
  );

  if (mongoConfigured()) {
    const now = new Date();
    const ops = rows.map((row) => ({
      updateOne: {
        filter: { item_id: row.item_id, lang: row.lang },
        update: {
          $set: {
            item_id: row.item_id,
            lang: row.lang,
            day: row.day,
            tl: row.tl,
            kind: row.kind,
            priority: row.priority,
            survival: row.survival,
            freq_rank: row.freq_rank,
            reuse_count: row.reuse_count,
            weight: row.weight,
            weight_why: row.weight_why,
            needs_review: row.needs_review,
            updated_at: now,
          },
        },
        upsert: true,
      },
    }));

    if (ops.length) {
      await V2ItemWeightModel().bulkWrite(ops, { ordered: false });
    }
  }

  const topN = opts?.topN ?? 50;
  return {
    lang,
    count: rows.length,
    flagged: rows.filter((r) => r.needs_review).length,
    top: rows.slice(0, topN),
  };
}

/** Runtime lookup used by builders. Stored work-deck weights win; learner custom → 30. */
export async function weightForItemId(
  itemId: string,
  lang = 'pt-PT',
): Promise<number> {
  if (!mongoConfigured()) {
    return weightOrDefault(itemId, null);
  }
  await connectMongo();
  const row = await V2ItemWeightModel()
    .findOne({ item_id: itemId, lang })
    .select({ weight: 1 })
    .lean()
    .exec();
  return weightOrDefault(itemId, row?.weight as number | undefined);
}
