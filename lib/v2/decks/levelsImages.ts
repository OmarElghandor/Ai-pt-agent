/**
 * Levels sentence images — style + palette + scene, no spec-writing model (21 §8).
 */

import type { ImageSpec } from '@/lib/v2/generation/images/templates';
import { mergeMustAvoid } from '@/lib/v2/images/forbidden';
import { levelsSentenceImageKey } from './sentenceCard';
import {
  needsSentenceImageGenerate,
  type SentenceImagePlanItem,
  type SentenceSlot,
} from './sentenceImages';

export type LevelsImageMeta = {
  style: string;
  palettes: string[];
};

export type LevelsImageItem = {
  item_id: string;
  index: number;
  scene: string;
  person?: string | null;
  tl: string;
};

const PERSON_GENDER: Record<string, 'man' | 'woman' | 'person'> = {
  eu: 'person',
  tu: 'person',
  ele: 'man',
  ela: 'woman',
  voce: 'person',
  você: 'person',
  nos: 'person',
  nós: 'person',
  voces: 'person',
  vocês: 'person',
  eles: 'man',
  elas: 'woman',
};

/** Rotate palettes by item index (21 §8). */
export function paletteForIndex(
  palettes: string[],
  index: number,
): string {
  if (!palettes.length) return '';
  return palettes[index % palettes.length]!;
}

/** Build the image prompt/spec from authored fields only — never call a model. */
export function buildLevelsImageSpec(opts: {
  style: string;
  palette: string;
  scene: string;
  person?: string | null;
}): ImageSpec {
  const gender = PERSON_GENDER[opts.person ?? ''] ?? 'person';
  const subject =
    gender === 'man'
      ? 'one anonymous adult man'
      : gender === 'woman'
        ? 'one anonymous adult woman'
        : 'one anonymous adult';
  const avoid = mergeMustAvoid(undefined);
  return {
    type: 'action',
    subject: `${subject} in the scene: ${opts.scene.trim()}`,
    setting: opts.scene.trim() || 'everyday place',
    framing: 'medium 1:1',
    intent: `${opts.style.trim()} · palette ${opts.palette.trim()} · ${opts.scene.trim()}`,
    must_show: [subject, opts.scene.trim()].filter(Boolean),
    must_avoid: avoid,
    characters: [],
  };
}

export type LevelsImagePlan = {
  scope: string;
  keys: string[];
  to_generate: SentenceImagePlanItem[];
  ready: number;
  n_missing: number;
  specs: Map<string, ImageSpec>;
};

/**
 * Pure planner for a picked deck or whole level scope.
 * Ready keys never regenerate; N counts only the picked scope.
 */
export function planLevelsImages(opts: {
  scope: string;
  meta: LevelsImageMeta;
  items: LevelsImageItem[];
  statusByKey: Map<string, string> | Record<string, string>;
  generatingStartedAtByKey?:
    | Map<string, Date | string | number | null | undefined>
    | Record<string, Date | string | number | null | undefined>;
  nowMs?: number;
}): LevelsImagePlan {
  const statusMap =
    opts.statusByKey instanceof Map
      ? opts.statusByKey
      : new Map(Object.entries(opts.statusByKey));
  const startedMap =
    opts.generatingStartedAtByKey instanceof Map
      ? opts.generatingStartedAtByKey
      : new Map(Object.entries(opts.generatingStartedAtByKey ?? {}));

  const to_generate: SentenceImagePlanItem[] = [];
  const specs = new Map<string, ImageSpec>();
  const keys: string[] = [];
  let ready = 0;

  for (const item of opts.items) {
    const slot: SentenceSlot = 1;
    const key = levelsSentenceImageKey(item.item_id, slot);
    keys.push(key);
    const status = statusMap.get(key) ?? 'missing';
    const started = startedMap.get(key);
    const stale =
      status === 'generating' &&
      (started == null ||
        Date.now() - new Date(started as string | number | Date).getTime() >
          5 * 60 * 1000);
    if (status === 'ready') {
      ready += 1;
      continue;
    }
    if (!needsSentenceImageGenerate(status, Boolean(stale))) continue;

    const palette = paletteForIndex(opts.meta.palettes, item.index);
    const spec = buildLevelsImageSpec({
      style: opts.meta.style,
      palette,
      scene: item.scene,
      person: item.person,
    });
    specs.set(key, spec);
    to_generate.push({
      item_id: item.item_id,
      concept_en: item.item_id,
      slot,
      key,
      tl: item.tl,
      ar: '',
      status,
      action: 'generate',
    });
  }

  return {
    scope: opts.scope,
    keys,
    to_generate,
    ready,
    n_missing: to_generate.length,
    specs,
  };
}
