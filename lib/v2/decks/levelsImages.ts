/**
 * Levels scene images — style + palette + scene, no spec-writing model (21 §8).
 */

import type { ImageSpec } from '@/lib/v2/generation/images/templates';
import { mergeMustAvoid } from '@/lib/v2/images/forbidden';
import { sceneImageKey } from './sentenceCard';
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
  concept: string;
  index: number;
  scene: string;
  person?: string | null;
  tl: string;
  /** English example sentence for level-card meaning QA (22 §5.0). */
  meaning_en: string;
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

/** Sort deck lean rows: topic_order → deck_order (path order, 21 §8.3). */
export function sortLevelsDecksForImages<
  T extends { topic_order?: unknown; deck_order?: unknown },
>(decks: T[]): T[] {
  return [...decks].sort((a, b) => {
    const ta = Number(a.topic_order ?? 0);
    const tb = Number(b.topic_order ?? 0);
    if (ta !== tb) return ta - tb;
    return Number(a.deck_order ?? 0) - Number(b.deck_order ?? 0);
  });
}

/** Build the image prompt/spec from authored fields only — never call a model. */
export function buildLevelsImageSpec(opts: {
  style: string;
  palette: string;
  scene: string;
  person?: string | null;
  /** Card English sentence — context for meaning QA (22 §5.0 Q2). */
  meaning_en?: string;
}): ImageSpec {
  const gender = PERSON_GENDER[opts.person ?? ''] ?? 'person';
  const subject =
    gender === 'man'
      ? 'one anonymous adult man'
      : gender === 'woman'
        ? 'one anonymous adult woman'
        : 'one anonymous adult';
  const avoid = mergeMustAvoid(undefined);
  const meaning = (opts.meaning_en ?? '').trim();
  const scene = opts.scene.trim();
  return {
    type: 'scene',
    subject: `${subject} in the scene: ${scene}`,
    setting: scene || 'everyday place',
    framing: 'medium 1:1',
    // Meaning QA judges the scene; sentence is context only (22 §5.0 Q2).
    intent: scene,
    ...(meaning ? { qa_context: meaning } : {}),
    must_show: [subject, scene].filter(Boolean),
    must_avoid: avoid,
    characters: [],
  };
}

/** Scenes that need the blank-text prompt line (22 §5.0). */
const BLANK_TEXT_SCENE_RE =
  /\b(clock|calendar|planner|book|sign|screen|phone|menu|ticket|note|banknote|page)s?\b/i;

export const LEVEL_BLANK_TEXT_LINE =
  'Any clock, calendar, book, sign, screen or paper is blank or has marks only, no numbers or letters.';

export function sceneNeedsBlankTextLine(scene: string): boolean {
  return BLANK_TEXT_SCENE_RE.test(scene);
}

export type LevelsImagePlan = {
  scope: string;
  keys: string[];
  to_generate: SentenceImagePlanItem[];
  ready: number;
  n_missing: number;
  reused: number;
  reused_keys: string[];
  specs: Map<string, ImageSpec>;
};

/** Normalize stored vs intended scene prompts for equality checks. */
export function normalizeScenePrompt(raw: string | null | undefined): string {
  return String(raw ?? '').trim().replace(/\s+/g, ' ');
}

/**
 * Pure planner for a picked scope.
 * Ready keys never regenerate unless `force` — then every key with a scene is
 * queued (override-all on levels-images).
 * الشغل (`requirePromptMatch`): ready only when stored prompt matches item.scene
 * (authored EN image.scene); mismatched PT main-sentence overrides regenerate.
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
  /** Ready keys elsewhere — reuse at zero cost (shared concept). */
  globalReadyKeys?: Set<string>;
  /**
   * Stored prompt per key (prompt_override → prompt → spec.intent).
   * Used when `requirePromptMatch` is set (الشغل).
   */
  storedPromptByKey?: Map<string, string> | Record<string, string>;
  /**
   * When true, a ready key is only skipped if its stored prompt equals
   * item.scene (normalized). Used for work-deck main-sentence prompts.
   */
  requirePromptMatch?: boolean;
  /** Force-regenerate ready keys too (admin «أعد توليد الكل»). */
  force?: boolean;
}): LevelsImagePlan {
  const statusMap =
    opts.statusByKey instanceof Map
      ? opts.statusByKey
      : new Map(Object.entries(opts.statusByKey));
  const startedMap =
    opts.generatingStartedAtByKey instanceof Map
      ? opts.generatingStartedAtByKey
      : new Map(Object.entries(opts.generatingStartedAtByKey ?? {}));
  const storedPromptMap =
    opts.storedPromptByKey instanceof Map
      ? opts.storedPromptByKey
      : new Map(Object.entries(opts.storedPromptByKey ?? {}));
  const now = opts.nowMs ?? Date.now();
  const globalReady = opts.globalReadyKeys ?? new Set<string>();
  const requirePromptMatch = Boolean(opts.requirePromptMatch);
  const force = Boolean(opts.force);

  const to_generate: SentenceImagePlanItem[] = [];
  const specs = new Map<string, ImageSpec>();
  const keys: string[] = [];
  const reused_keys: string[] = [];
  let ready = 0;

  const seenKey = new Set<string>();

  for (const item of opts.items) {
    const concept = item.concept.trim();
    if (!concept) continue;
    const scene = item.scene.trim();
    if (!scene) continue;
    const slot: SentenceSlot = 1;
    const key = sceneImageKey(concept);
    if (seenKey.has(key)) continue;
    seenKey.add(key);
    keys.push(key);
    let status = statusMap.get(key) ?? 'missing';
    if (status !== 'ready' && globalReady.has(key)) {
      status = 'ready';
    }
    const started = startedMap.get(key);
    const stale =
      status === 'generating' &&
      (started == null ||
        now - new Date(started as string | number | Date).getTime() >
          5 * 60 * 1000);
    if (status === 'ready' && !force) {
      if (requirePromptMatch) {
        const stored = normalizeScenePrompt(storedPromptMap.get(key));
        const wanted = normalizeScenePrompt(scene);
        if (!stored || stored !== wanted) {
          // Wrong prompt (e.g. levels EN scene on a shared key) → regenerate.
          status = 'missing';
        } else {
          ready += 1;
          if (!statusMap.has(key) || statusMap.get(key) !== 'ready') {
            reused_keys.push(key);
          }
          continue;
        }
      } else {
        ready += 1;
        if (!statusMap.has(key) || statusMap.get(key) !== 'ready') {
          reused_keys.push(key);
        }
        continue;
      }
    }
    if (!force && !needsSentenceImageGenerate(status, Boolean(stale))) continue;

    if (status === 'ready') ready += 1;

    const palette = paletteForIndex(opts.meta.palettes, item.index);
    const spec = buildLevelsImageSpec({
      style: opts.meta.style,
      palette,
      scene,
      person: item.person,
      meaning_en: item.meaning_en,
    });
    specs.set(key, spec);
    to_generate.push({
      item_id: item.item_id,
      concept_en: concept,
      slot,
      key,
      tl: item.tl,
      ar: '',
      status: force && status === 'ready' ? 'ready' : status,
      action: 'generate',
    });
  }

  return {
    scope: opts.scope,
    keys,
    to_generate,
    ready,
    n_missing: to_generate.length,
    reused: reused_keys.length,
    reused_keys,
    specs,
  };
}

/** Export ready scene keys → url + scene for other envs (21 §8.3). */
export function buildSceneImageExport(
  rows: Array<{ key: string; url?: string | null; scene?: string | null }>,
): Record<string, { url: string; scene: string }> {
  const out: Record<string, { url: string; scene: string }> = {};
  for (const row of rows) {
    const key = row.key.trim();
    const url = (row.url ?? '').trim();
    if (!key.startsWith('scene.') || !url) continue;
    out[key] = {
      url,
      scene: (row.scene ?? '').trim(),
    };
  }
  return out;
}