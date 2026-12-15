import { wordSetValueId } from '@/lib/v2/content/setHelpers';
import {
  DEFAULT_DAY_SPEC_LANG,
  getDaySpec,
  listDaySpecs,
  type DaySpec,
} from './daySpec';

export type CoreItemKind = 'word' | 'phrase' | 'pattern' | 'verb' | 'set';

/** Frequency / reuse tier (00 §4, 2026-11-19). */
export type CoreItemPriority = 'essential' | 'useful' | 'situational';

const CORE_ITEM_PRIORITIES = new Set<CoreItemPriority>([
  'essential',
  'useful',
  'situational',
]);

/** Hard cap per day (00 §1 — split lessons larger than this). */
export const MAX_CORE_ITEMS_PER_DAY = 14;

/** Image kind for prompts and QA (19-image-kinds-themes.md). */
export type ImageKind = 'object' | 'action' | 'scene';

/** Hand-authored image scene description on a core item or day story. */
export type AuthoredImage = {
  ratio: '1:1' | '4:3' | '16:9';
  characters: string[];
  /** Scene description only — code adds STYLE + ref line + must_avoid. */
  prompt: string;
  /** object | action | scene — defaults from characters / item kind when missing. */
  kind?: ImageKind;
  /** Colour theme id from content/v2/image-themes.json (scene/action only). */
  theme?: string;
  /** Human-approved reference; keep when iterating style. */
  approved?: boolean;
};

const IMAGE_KINDS = new Set<ImageKind>(['object', 'action', 'scene']);

/** Default kind when authored JSON omits it (19 §2). */
export function defaultImageKind(opts: {
  characters?: string[];
  itemKind?: string;
}): ImageKind {
  const n = opts.characters?.length ?? 0;
  if (n === 0) return 'object';
  if (n >= 2) return 'scene';
  if (opts.itemKind === 'verb') return 'action';
  return 'action';
}

export type CoreItem = {
  id: string;
  kind: CoreItemKind;
  tl: string;
  eg: string;
  /** High-frequency / reuse tier — required on every core item. */
  priority: CoreItemPriority;
  /** Phrase: learner says vs hears. Copied onto phrase items. */
  role?: 'said' | 'heard';
  /** Said phrase that answers this heard line (id). */
  replies_to?: string;
  /**
   * Noun plural TL. Copied onto word items (core wins over the model).
   * `null` = no plural examples for that noun.
   */
  plural_tl?: string | null;
  /** Pattern: explicit word ids for holes (code uses these when present). */
  fills?: string[];
  /** Pattern template kind — code builds slots/examples. */
  pattern_kind?:
    | 'article_def'
    | 'article_indef'
    | 'plural_def'
    | 'polite_request'
    | 'chamo_me';
  /**
   * Alternatives of each other (e.g. time-of-day greetings).
   * Story needs ≥1 member; the rest must appear on the phrases page.
   */
  variant_group?: string;
  /** Alternate TL forms (never slash-joined in tl). */
  variant_tl?: string[];
  /** Feminine TL when the phrase changes with speaker gender. */
  tl_f?: string;
  /** Egyptian context tip copied onto phrase items (not the MSA ar). */
  context_eg?: string;
  /** Hand-authored image prompt (scene description). */
  image?: AuthoredImage;
  /**
   * Core phrase: item ids this sentence builds on (authored override).
   * When absent, code computes uses from shared content words.
   */
  uses?: string[];
  /** Verb: surface forms the day needs (volto, volta…). */
  forms_tl?: string[];
  /** set: authored values (code-owned). */
  values?: Array<{
    tl: string;
    ar: string;
    tl_f?: string;
    n?: number;
    id?: string;
    image?: AuthoredImage;
  }>;
  /** set: optional Egyptian note. */
  note_eg?: string;
  /** set: Egyptian teach lines above the grid / before picture cards. */
  teach_eg?: string[];
  set_type?: 'number' | 'words';
  /** cards = one card per value + grid recap; grid (default) = one set step. */
  present?: 'cards' | 'grid';
  ordered?: boolean;
  /** Pattern: authored example TLs (model writes none). */
  examples_tl?: string[];
  /** Pattern: MSA glosses matching examples_tl. */
  examples_ar?: string[];
  /** Pattern: authored near-misses (forms + why). */
  common_mistakes?: Array<{ wrong: string; right: string; why_eg: string }>;
  /** Authored MSA meaning — overrides model ar when set. */
  ar?: string;
  /** Pattern: authored slots (literal + holes, including kind=number). */
  slots?: unknown[];
  /** @deprecated Prefer variant_tl — accepted on load then normalized. */
  variants?: string[];
};

/** Authored real-world phrase — used verbatim; job is skipped (00 §4). */
export type AuthoredRealWorldPhrase = {
  tl: string;
  tl_f?: string;
  ar: string;
  eg_note: string;
  tag: string;
  /** ≥1 of today's core item ids this phrase builds on (required). */
  uses: string[];
};

export type CoreItemsDay = {
  day: number;
  title_tl?: string;
  is_story: boolean;
  /** Phase test day (A1 on day 62) — no new items. */
  is_test?: boolean;
  core_items: CoreItem[];
  recycle_ids: string[];
  note?: string;
  /** Hand-authored story scene image prompt. */
  story_image?: AuthoredImage;
  /**
   * Authored «بيقولوها كده» phrases — when present, the real_world job
   * is skipped and these are used verbatim (still checked/enriched by code).
   */
  real_world?: AuthoredRealWorldPhrase[];
  /**
   * Authored vocab-flow order: item ids and `rw:N` refs to `real_world`.
   * Patterns are omitted (grammar page). When set, code uses it verbatim
   * and only inserts micro checks (00 §4, 2026-11-14).
   */
  flow?: string[];
};

export type CoreItemsFile = {
  version: number;
  lang: string;
  note?: string;
  days: CoreItemsDay[];
};

export type CoreItemsValidationIssue = {
  path: string;
  rule: string;
  message: string;
};

const ARTICLE_PREFIX_RE = /^(o|a|os|as|um|uma|uns|umas)\s+/i;

function normTl(tl: string): string {
  return tl.replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Structural + curriculum checks for the core-items plan file. */
export function validateCoreItemsFile(
  file: CoreItemsFile,
): CoreItemsValidationIssue[] {
  const issues: CoreItemsValidationIssue[] = [];
  if (!file?.days?.length) {
    issues.push({
      path: 'days',
      rule: 'empty_file',
      message: 'core-items file has no days',
    });
    return issues;
  }

  const idOwner = new Map<string, number>();
  const tlOwner = new Map<string, { day: number; id: string }>();

  for (const day of file.days) {
    const n = day.core_items?.length ?? 0;
    if (n > MAX_CORE_ITEMS_PER_DAY) {
      issues.push({
        path: `days[${day.day}].core_items`,
        rule: 'core_items_cap',
        message: `day ${day.day} has ${n} core_items (max ${MAX_CORE_ITEMS_PER_DAY})`,
      });
    }
    for (const [i, item] of (day.core_items ?? []).entries()) {
      const path = `days[${day.day}].core_items[${i}]`;
      if (!item?.id) {
        issues.push({ path, rule: 'missing_id', message: 'item missing id' });
        continue;
      }
      if (
        !item.priority ||
        !CORE_ITEM_PRIORITIES.has(item.priority as CoreItemPriority)
      ) {
        issues.push({
          path: `${path}.priority`,
          rule: 'priority_required',
          message: `${item.id} needs priority essential|useful|situational`,
        });
      }
      const prev = idOwner.get(item.id);
      if (prev != null) {
        issues.push({
          path,
          rule: 'duplicate_id',
          message: `id ${item.id} already on day ${prev}`,
        });
      } else {
        idOwner.set(item.id, day.day);
      }

      if (item.tl && item.kind !== 'set' && item.kind !== 'pattern') {
        const key = normTl(item.tl);
        const other = tlOwner.get(key);
        if (other && other.id !== item.id) {
          issues.push({
            path,
            rule: 'duplicate_tl',
            message: `tl "${item.tl}" duplicates ${other.id} (day ${other.day})`,
          });
        } else if (!other) {
          tlOwner.set(key, { day: day.day, id: item.id });
        }
      }

      if (item.kind === 'word' && item.tl && ARTICLE_PREFIX_RE.test(item.tl)) {
        const hasPluralKey = Object.prototype.hasOwnProperty.call(
          item,
          'plural_tl',
        );
        if (!hasPluralKey) {
          issues.push({
            path: `${path}.plural_tl`,
            rule: 'plural_tl_required',
            message: `${item.id} has an article but no plural_tl (string or null)`,
          });
        } else if (
          item.plural_tl != null &&
          typeof item.plural_tl !== 'string'
        ) {
          issues.push({
            path: `${path}.plural_tl`,
            rule: 'plural_tl_type',
            message: `${item.id} plural_tl must be string or null`,
          });
        }
      }
    }

    const todayIds = new Set((day.core_items ?? []).map((c) => c.id));
    const usesOf = new Map<string, string[]>();
    for (const item of day.core_items ?? []) {
      if (item.uses?.length) usesOf.set(item.id, item.uses);
    }

    for (const [ri, rw] of (day.real_world ?? []).entries()) {
      const rwPath = `days[${day.day}].real_world[${ri}]`;
      const uses = Array.isArray(rw?.uses) ? rw.uses : [];
      if (uses.length < 1) {
        issues.push({
          path: rwPath,
          rule: 'real_world_uses_missing',
          message: `real_world phrase "${rw?.tl ?? ri}" has no uses`,
        });
      } else {
        const bad = uses.filter((id) => !todayIds.has(id));
        if (bad.length) {
          issues.push({
            path: rwPath,
            rule: 'real_world_uses_unknown',
            message: `real_world uses unknown ids: ${bad.join(', ')}`,
          });
        }
        usesOf.set(`rw:${ri}`, uses);
      }
    }

    if (day.flow?.length) {
      const flowIndex = new Map<string, number>();
      day.flow.forEach((entry, i) => {
        if (entry && !flowIndex.has(entry)) flowIndex.set(entry, i);
      });
      const recycle = new Set(day.recycle_ids ?? []);
      for (const [key, uses] of usesOf.entries()) {
        const selfIdx = flowIndex.get(key);
        if (selfIdx == null) continue; // not in flow — skip
        for (const u of uses) {
          const uIdx = flowIndex.get(u);
          if (uIdx == null) {
            // Recycled ids are never cards/flow entries today.
            if (recycle.has(u)) continue;
            issues.push({
              path: `days[${day.day}].flow`,
              rule: 'flow_uses_missing',
              message: `${key} uses ${u} but ${u} is not in flow`,
            });
          } else if (uIdx > selfIdx) {
            issues.push({
              path: `days[${day.day}].flow`,
              rule: 'flow_uses_after',
              message: `${key} uses ${u} which appears after it in flow`,
            });
          }
        }
      }
    }
  }
  return issues;
}

/** Normalize legacy `variants` → `variant_tl` on each core item. */
function normalizeCoreItem(item: CoreItem): CoreItem {
  const legacy = (item as CoreItem & { variants?: string[] }).variants;
  const variant_tl = [
    ...new Set([...(item.variant_tl ?? []), ...(legacy ?? [])]),
  ];
  const next: CoreItem = { ...item };
  if (variant_tl.length) next.variant_tl = variant_tl;
  delete (next as { variants?: string[] }).variants;
  return next;
}

function coreDayFromSpec(spec: DaySpec): CoreItemsDay {
  return {
    day: spec.day,
    title_tl: spec.title.tl,
    is_story: spec.kind === 'story',
    is_test: spec.kind === 'test',
    core_items: spec.items.map((item) => {
      const { singular_tl: _sg, ...rest } = item;
      return normalizeCoreItem(rest as CoreItem);
    }),
    recycle_ids: [...spec.recycle_ids],
    story_image: spec.story.image,
    ...(spec.real_world?.length ? { real_world: [...spec.real_world] } : {}),
    ...(spec.flow?.length ? { flow: [...spec.flow] } : {}),
  };
}

let cached: CoreItemsFile | null = null;

/**
 * @deprecated Use listDaySpecs / getDaySpec for generation.
 * Aggregates day files for non-generation readers (weights, convo level maps).
 */
export function loadCoreItemsFile(_filePath?: string): CoreItemsFile {
  if (cached) return cached;
  const specs = listDaySpecs(DEFAULT_DAY_SPEC_LANG);
  const raw: CoreItemsFile = {
    version: 1,
    lang: DEFAULT_DAY_SPEC_LANG,
    note: 'Aggregated from content/v2/spec (shim)',
    days: specs.map(coreDayFromSpec),
  };
  const issues = validateCoreItemsFile(raw);
  const fatals = issues.filter((i) =>
    [
      'empty_file',
      'core_items_cap',
      'duplicate_id',
      'priority_required',
    ].includes(i.rule),
  );
  if (fatals.length) {
    throw new Error(
      `Invalid day-spec aggregate: ${fatals
        .map((i) => `${i.rule}: ${i.message}`)
        .join('; ')}`,
    );
  }
  cached = raw;
  return raw;
}

/** Test helper — clear module cache between tests if needed. */
export function resetCoreItemsCache(): void {
  cached = null;
}

/**
 * @deprecated Use getDaySpec(lang, day) for generation.
 */
export function getCoreItemsDay(
  day: number,
  _filePath?: string,
): CoreItemsDay {
  return coreDayFromSpec(getDaySpec(DEFAULT_DAY_SPEC_LANG, day));
}

/**
 * First core-items row for an id across the curriculum (any day).
 * Used to stub recycle ids missing from the registry.
 */
export function findCoreItemById(
  id: string,
  _filePath?: string,
): CoreItem | null {
  const file = loadCoreItemsFile();
  for (const day of file.days) {
    const hit = day.core_items?.find((c) => c.id === id);
    if (hit) return { ...hit };
  }
  return null;
}

function asAuthoredImage(
  value: unknown,
  itemKind?: string,
): AuthoredImage | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<AuthoredImage> & { kind?: string; theme?: string };
  if (
    (v.ratio !== '1:1' && v.ratio !== '4:3' && v.ratio !== '16:9') ||
    typeof v.prompt !== 'string' ||
    !v.prompt.trim() ||
    !Array.isArray(v.characters)
  ) {
    return null;
  }
  const characters = v.characters.map(String);
  const kindRaw = typeof v.kind === 'string' ? v.kind : undefined;
  const kind: ImageKind =
    kindRaw && IMAGE_KINDS.has(kindRaw as ImageKind)
      ? (kindRaw as ImageKind)
      : defaultImageKind({ characters, itemKind });
  const theme =
    typeof v.theme === 'string' && v.theme.trim() ? v.theme.trim() : undefined;
  return {
    ratio: v.ratio,
    characters,
    prompt: v.prompt.trim(),
    kind,
    ...(theme && kind !== 'object' ? { theme } : {}),
    ...(v.approved === true ? { approved: true } : {}),
  };
}

/** Authored image on a core item for this day (by item id, or set value id). */
export function getAuthoredItemImage(
  day: number,
  itemId: string,
  filePath?: string,
): AuthoredImage | null {
  const entry = getCoreItemsDay(day, filePath);
  const item = entry.core_items.find((c) => c.id === itemId);
  if (item) return asAuthoredImage(item?.image, item?.kind);
  // Set value cards (words sets + present:cards including numbers): image on the value.
  for (const core of entry.core_items) {
    if (core.kind !== 'set') continue;
    if (core.set_type === 'number' && core.present !== 'cards') continue;
    for (const v of core.values ?? []) {
      const vid =
        (typeof v.id === 'string' && v.id.trim()) ||
        (core.set_type === 'number' && typeof v.n === 'number'
          ? `num.${v.n}`
          : wordSetValueId(core.id, v));
      if (vid === itemId) {
        return asAuthoredImage(v.image as AuthoredImage | undefined, 'word');
      }
    }
  }
  return null;
}

/** Authored story scene image for this day. */
export function getAuthoredStoryImage(
  day: number,
  filePath?: string,
): AuthoredImage | null {
  const entry = getCoreItemsDay(day, filePath);
  return asAuthoredImage(entry.story_image);
}

/** Story days, phase tests, and empty-core days introduce no new items. */
export function isNoNewItemsDay(entry: CoreItemsDay): boolean {
  return (
    entry.is_story ||
    Boolean(entry.is_test) ||
    (entry.core_items?.length ?? 0) === 0
  );
}

export function nonVerbCoreIds(core: CoreItem[]): string[] {
  return core.filter((c) => c.kind !== 'verb').map((c) => c.id);
}

export function verbCoreItems(core: CoreItem[]): CoreItem[] {
  return core.filter((c) => c.kind === 'verb');
}

/** All core items for days 1..throughDay (inclusive) — recycle works without prior lessons. */
export function coreItemsThroughDay(
  throughDay: number,
  filePath?: string,
): CoreItem[] {
  const file = loadCoreItemsFile(filePath);
  const byId = new Map<string, CoreItem>();
  for (const d of file.days) {
    if (d.day > throughDay) continue;
    for (const c of d.core_items ?? []) {
      if (!byId.has(c.id)) byId.set(c.id, c);
    }
  }
  return [...byId.values()];
}

/**
 * Core items for one curriculum week (uses `week` from day specs,
 * not fixed 7-day arithmetic — weeks 4/5 have 8 days, week 7 has 5).
 */
export function coreItemsForWeek(
  week: number,
  _filePath?: string,
): CoreItem[] {
  const byId = new Map<string, CoreItem>();
  for (const spec of listDaySpecs(DEFAULT_DAY_SPEC_LANG)) {
    if (spec.week !== week) continue;
    for (const c of coreDayFromSpec(spec).core_items) {
      if (!byId.has(c.id)) byId.set(c.id, c);
    }
  }
  return [...byId.values()];
}

export function coreTlById(
  throughDay: number,
  filePath?: string,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const c of coreItemsThroughDay(throughDay, filePath)) {
    if (c.tl) map.set(c.id, c.tl);
  }
  return map;
}

export function coreItemAsKnownStub(c: CoreItem): {
  id: string;
  type: string;
  tl: string;
  plural_tl?: string;
  gender?: 'm' | 'f' | 'n';
} {
  const type =
    c.kind === 'verb'
      ? 'form'
      : c.kind === 'pattern'
        ? 'pattern'
        : c.kind === 'word'
          ? 'word'
          : c.kind === 'set'
            ? 'set'
            : 'phrase';
  const stub: {
    id: string;
    type: string;
    tl: string;
    plural_tl?: string;
    gender?: 'm' | 'f' | 'n';
  } = { id: c.id, type, tl: c.tl };
  if (c.kind === 'word') {
    if (/^(a|as|uma|umas)\s+/i.test(c.tl.trim())) stub.gender = 'f';
    else if (/^(o|os|um|uns)\s+/i.test(c.tl.trim())) stub.gender = 'm';
    else stub.gender = 'n';
    if (typeof c.plural_tl === 'string' && c.plural_tl.trim()) {
      stub.plural_tl = c.plural_tl;
    }
  }
  return stub;
}
