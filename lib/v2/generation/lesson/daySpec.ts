/**
 * Day spec loader — one file per day under content/v2/spec/<lang>/day-NN.json.
 * Generation reads this module only (never the deprecated plan/core-items shim).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** Local image shape — mirrors coreItems.AuthoredImage (avoid circular import). */
export type DayAuthoredImage = {
  ratio: '1:1' | '4:3' | '16:9';
  characters: string[];
  prompt: string;
  kind?: 'object' | 'action' | 'scene';
  theme?: string;
  approved?: boolean;
};

export type DayAuthoredRealWorld = {
  tl: string;
  tl_f?: string;
  ar: string;
  eg_note: string;
  tag: string;
  uses: string[];
};

export type DayCoreItemPriority = 'essential' | 'useful' | 'situational';

export type DayCoreItemKind =
  | 'word'
  | 'phrase'
  | 'pattern'
  | 'verb'
  | 'set';

export type DayKind = 'lesson' | 'story' | 'test' | 'light';

export type DaySetValue = {
  tl: string;
  ar: string;
  tl_f?: string;
  n?: number;
  id?: string;
  image?: DayAuthoredImage;
};

export type DayGrammar = {
  id: string;
  rule_eg: string;
  layout?: string;
  pattern_ids: string[];
};

export type DayMicroStep = {
  series: string;
  step: number;
  of: number;
  previous: string | null;
  today: string;
};

export type DayStory = {
  cast: string[];
  must_cover: string[];
  outline?: string[];
  max_new_words?: number;
  image?: DayAuthoredImage;
};

export type DayPromptNotes = {
  story?: string;
  items?: string;
  pages?: string;
  questions?: string;
  micro?: string;
  real_world?: string;
  /** Lesson chat teacher fillers (23). */
  chat?: string;
};

export type DaySpecItem = {
  id: string;
  kind: DayCoreItemKind;
  tl: string;
  eg: string;
  priority: DayCoreItemPriority;
  role?: 'said' | 'heard';
  replies_to?: string;
  plural_tl?: string | null;
  fills?: string[];
  pattern_kind?:
    | 'article_def'
    | 'article_indef'
    | 'plural_def'
    | 'polite_request'
    | 'chamo_me';
  variant_group?: string;
  variant_tl?: string[];
  tl_f?: string;
  context_eg?: string;
  image?: DayAuthoredImage;
  uses?: string[];
  forms_tl?: string[];
  values?: DaySetValue[];
  note_eg?: string;
  /** set: Egyptian teach lines shown above the grid / before picture cards. */
  teach_eg?: string[];
  set_type?: 'number' | 'words';
  /** cards = one card per value + grid recap; grid (default) = one set step. */
  present?: 'cards' | 'grid';
  ordered?: boolean;
  examples_tl?: string[];
  /** Pattern: MSA glosses matching examples_tl (same order/length). */
  examples_ar?: string[];
  /** Pattern: authored near-misses for distractors / grammar page. */
  common_mistakes?: Array<{ wrong: string; right: string; why_eg: string }>;
  /** Authored MSA meaning — overrides model ar when set (e.g. word.entao). */
  ar?: string;
  slots?: unknown[];
  singular_tl?: string;
};

export type DaySpec = {
  spec_version: number;
  lang: string;
  day: number;
  /** Study order (1…); unlocking and «Dia N» follow seq, not day id. */
  seq: number;
  week: number;
  phase: number;
  kind: DayKind;
  title: { tl: string; ar: string };
  situation: { eg: string; tl: string };
  example_tl: string;
  can_do: string[];
  grammar: DayGrammar | null;
  pages: string[];
  items: DaySpecItem[];
  real_world: DayAuthoredRealWorld[] | null;
  flow: string[] | null;
  recycle_ids: string[];
  early_chunks_tl: string[];
  micro_step: DayMicroStep | null;
  story: DayStory;
  questions: { count: number } | null;
  prompt_notes: DayPromptNotes;
  /** Authored chat fillers (23); used verbatim when present. */
  chat_script?: Record<
    string,
    { type: string; eg: string; why?: string } | null
  > | null;
  tomorrow: { tl: string; eg: string } | null;
  source: { book_pages?: string[]; extra_units_tl?: string[] };
};

export type SpecRules = {
  spec_version: number;
  /** Global TL strings that must not appear in lesson TL (except wrong:true segments). */
  forbidden_tl?: string[];
  lesson: {
    max_core_items: number;
    cards: string;
    pages: string;
    grammar_page: string;
  };
  questions: {
    min: number;
    max: number;
    formula: string;
    max_recycle_questions: number;
    max_per_item: number;
    real_world_each_at_most: number;
  };
  story: Record<string, unknown>;
  real_world: Record<string, unknown>;
  numbers: Record<string, unknown>;
  micro: Record<string, unknown>;
  prompt_notes: string;
};

const DEFAULT_LANG = 'pt-PT';

function specRoot(): string {
  return path.join(process.cwd(), 'content/v2/spec');
}

function dayFilePath(lang: string, day: number): string {
  const nn = String(day).padStart(2, '0');
  return path.join(specRoot(), lang, `day-${nn}.json`);
}

const IMAGE_KINDS = new Set(['object', 'action', 'scene']);

function defaultKind(opts: {
  characters?: string[];
  itemKind?: string;
}): DayAuthoredImage['kind'] {
  const n = opts.characters?.length ?? 0;
  if (n === 0) return 'object';
  if (n >= 2) return 'scene';
  if (opts.itemKind === 'verb') return 'action';
  return 'action';
}

function asAuthoredImage(
  value: unknown,
  itemKind?: string,
): DayAuthoredImage | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const v = value as Partial<DayAuthoredImage> & {
    kind?: string;
    theme?: string;
  };
  if (
    (v.ratio !== '1:1' && v.ratio !== '4:3' && v.ratio !== '16:9') ||
    typeof v.prompt !== 'string' ||
    !v.prompt.trim() ||
    !Array.isArray(v.characters)
  ) {
    return undefined;
  }
  const characters = v.characters.map(String);
  const kindRaw = typeof v.kind === 'string' ? v.kind : undefined;
  const kind =
    kindRaw && IMAGE_KINDS.has(kindRaw)
      ? (kindRaw as DayAuthoredImage['kind'])
      : defaultKind({ characters, itemKind });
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

function normalizeItem(raw: DaySpecItem): DaySpecItem {
  const legacy = (raw as DaySpecItem & { variants?: string[] }).variants;
  const variant_tl = [
    ...new Set([...(raw.variant_tl ?? []), ...(legacy ?? [])]),
  ];
  const image = asAuthoredImage(raw.image, raw.kind);
  const next: DaySpecItem = { ...raw };
  if (variant_tl.length) next.variant_tl = variant_tl;
  delete (next as { variants?: string[] }).variants;
  if (image) next.image = image;
  else delete next.image;
  if (!next.priority) next.priority = 'useful';
  return next;
}

function normalizeSpec(raw: DaySpec): DaySpec {
  const storyImage = asAuthoredImage(raw.story?.image);
  const seq =
    typeof raw.seq === 'number' && Number.isFinite(raw.seq) && raw.seq >= 1
      ? Math.floor(raw.seq)
      : raw.day;
  return {
    ...raw,
    seq,
    items: (raw.items ?? []).map(normalizeItem),
    real_world: raw.real_world?.length ? [...raw.real_world] : null,
    flow: raw.flow?.length ? [...raw.flow] : null,
    recycle_ids: [...(raw.recycle_ids ?? [])],
    early_chunks_tl: [...(raw.early_chunks_tl ?? [])],
    can_do: [...(raw.can_do ?? [])],
    pages: [...(raw.pages ?? [])],
    prompt_notes: raw.prompt_notes ?? {},
    chat_script: raw.chat_script ?? null,
    story: {
      cast: [...(raw.story?.cast ?? [])],
      must_cover: [...(raw.story?.must_cover ?? [])],
      ...(raw.story?.outline?.length ? { outline: [...raw.story.outline] } : {}),
      ...(raw.story?.max_new_words != null
        ? { max_new_words: raw.story.max_new_words }
        : {}),
      ...(storyImage ? { image: storyImage } : {}),
    },
    tomorrow: raw.tomorrow ?? null,
    source: raw.source ?? {},
  };
}

const dayCache = new Map<string, DaySpec>();
let rulesCache: SpecRules | null = null;
const listCache = new Map<string, DaySpec[]>();

export function resetDaySpecCache(): void {
  dayCache.clear();
  rulesCache = null;
  listCache.clear();
}

export function loadSpecRules(): SpecRules {
  if (rulesCache) return rulesCache;
  const p = path.join(specRoot(), 'rules.json');
  rulesCache = JSON.parse(readFileSync(/*turbopackIgnore: true*/ p, 'utf8')) as SpecRules;
  return rulesCache;
}

export function getDaySpec(lang: string, day: number): DaySpec {
  const key = `${lang}:${day}`;
  const hit = dayCache.get(key);
  if (hit) return hit;
  const filePath = dayFilePath(lang, day);
  if (!existsSync(filePath)) {
    throw new Error(`Day spec not found: ${filePath}`);
  }
  const raw = JSON.parse(
    readFileSync(/*turbopackIgnore: true*/ filePath, 'utf8'),
  ) as DaySpec;
  if (raw.day !== day) {
    throw new Error(`Day mismatch in ${filePath}: expected ${day}, got ${raw.day}`);
  }
  const spec = normalizeSpec(raw);
  dayCache.set(key, spec);
  return spec;
}

/** Convenience for the current default language. */
export function getDaySpecPt(day: number): DaySpec {
  return getDaySpec(DEFAULT_LANG, day);
}

export function listDaySpecs(lang = DEFAULT_LANG): DaySpec[] {
  const cached = listCache.get(lang);
  if (cached) return cached;
  const dir = path.join(specRoot(), lang);
  if (!existsSync(dir)) {
    throw new Error(`Day spec dir missing: ${dir}`);
  }
  const days: DaySpec[] = [];
  for (const name of readdirSync(dir).sort()) {
    const m = /^day-(\d+)\.json$/.exec(name);
    if (!m) continue;
    days.push(getDaySpec(lang, Number(m[1])));
  }
  if (!days.length) {
    throw new Error(`No day specs in ${dir}`);
  }
  days.sort((a, b) => a.seq - b.seq || a.day - b.day);
  listCache.set(lang, days);
  return days;
}

export function isStoryKind(spec: DaySpec): boolean {
  return spec.kind === 'story';
}

export function isTestKind(spec: DaySpec): boolean {
  return spec.kind === 'test';
}

export function isLightKind(spec: DaySpec): boolean {
  return spec.kind === 'light';
}

export function isNoNewItemsSpec(spec: DaySpec): boolean {
  return (
    isStoryKind(spec) ||
    isTestKind(spec) ||
    isLightKind(spec) ||
    (spec.items?.length ?? 0) === 0
  );
}

/** First non-learner cast member, else ines. */
export function chatCharacterFromSpec(spec: DaySpec): string {
  for (const c of spec.story?.cast ?? []) {
    if (c && c !== 'learner') return c;
  }
  return 'ines';
}

/** Prompt line from spec.grammar only. */
export function grammarFocusLine(spec: DaySpec): string {
  const g = spec.grammar;
  if (!g) return 'none';
  return `${g.id} — ${g.rule_eg}${g.layout ? ` (layout: ${g.layout})` : ''}`;
}

export function formatMicroStepLine(spec: DaySpec): string {
  const micro = spec.micro_step;
  if (!micro) return '(none)';
  return `${micro.series} · step ${micro.step} of ${micro.of} · previous: ${micro.previous ?? 'none'} · today: ${micro.today}`;
}

/** Append day-only prompt_notes for a job, if present. */
export function appendPromptNote(
  base: string,
  spec: DaySpec,
  job: keyof DayPromptNotes,
): string {
  const note = spec.prompt_notes?.[job]?.trim();
  if (!note) return base;
  return `${base}\n\nDAY_PROMPT_NOTES (${job}):\n${note}`;
}

/**
 * CoreItem-shaped rows for consumers that don't need set values /
 * pattern slot machinery (singular_tl stays stripped).
 */
export function specItemsAsCore(spec: DaySpec): Array<Record<string, unknown>> {
  return spec.items.map((item) => {
    const { singular_tl: _sg, ...rest } = item;
    return rest as Record<string, unknown>;
  });
}

export function canGenerateSpec(spec: DaySpec): { ok: true } | { ok: false; reason: string } {
  if (!spec.kind) return { ok: false, reason: 'missing kind' };
  if (!spec.pages?.length) return { ok: false, reason: 'pages missing' };
  return { ok: true };
}

export const DEFAULT_DAY_SPEC_LANG = DEFAULT_LANG;
