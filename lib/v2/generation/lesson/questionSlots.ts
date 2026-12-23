import type { Item } from '@/lib/v2/content/items';
import type { Question } from '@/lib/v2/content/lesson';
import { findImageTargetIds } from '@/lib/v2/findImage/buildRounds';
import type { CoreItem } from './coreItems';
import { resolveGrammarFocusPatternIds } from './grammarFocus';
import type { OutlinePagePlan, OutlineResult } from './stages/types';
import {
  isSetQuestionType,
  parseNumberValueRef,
  planTypesForSet,
  setQuestionBudget,
  type SetBankItem,
} from './setQuestions';
import {
  IMAGE_QUESTION_TYPES,
  imageFallbackType,
  skillForQuestionType,
  type QuestionType,
} from './questionTypes';

export type QuestionUse = 'lesson' | 'practice' | 'both';

export type PlannedSlot = {
  slot_id: string;
  type: QuestionType;
  skill: ReturnType<typeof skillForQuestionType>;
  tests: string;
  page_index: number;
  page_id: string;
  use: QuestionUse;
  /** Item image key or story scene key for image question types. */
  image_ref?: string;
  /** Same-skill type the player uses until image_ref is ready. */
  fallback_type?: QuestionType;
  /** True when image media may not be ready yet (player uses fallback_type). */
  image_fallback?: boolean;
};

export type SlotPlanResult = {
  slots: PlannedSlot[];
  warnings: string[];
};

export type ImageReadyFn = (itemId: string) => boolean;

/**
 * Day-spec `questions.count` is the TOTAL seat budget (2026-12-09 cutover):
 * set (budget per day; see setQuestionBudget) + real_world (1/phrase) + 2/pattern + rest core.
 * Never exceed count; use fewer if a seat cannot be filled.
 */
const MIN_SLOTS = 8;
const MAX_SLOTS = 15;
/** @deprecated Alias of MAX_SLOTS — count already includes RW. */
const MAX_WITH_RW = 15;
const SET_PER_MAX = 3 as const;
/** Real-world seats are last inside the day total — never more than 3. */
const RW_SLOT_MAX = 3;

/** Relative weight per skill when picking a coverage type (balance). */
const SKILL_WEIGHT = {
  listening: 4,
  writing: 4,
  speaking: 4,
  reading: 1.5,
  grammar: 3,
} as const;

const QUOTA = {
  listening: { min: 3, max: 4 },
  writing: { min: 3, max: 4 },
  speaking: { min: 3, max: 4 },
  grammar: { min: 2, max: 3 },
  reading: { min: 0, max: 2 },
} as const;

function itemTl(item: Item): string {
  return 'tl' in item && typeof item.tl === 'string' ? item.tl : '';
}

function normalizeTl(tl: string): string {
  return tl
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[!.?,;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isCoreTestable(item: Item): boolean {
  // Real-world exposure phrases get dedicated extra slots (00 §4) —
  // never planned as regular core day slots.
  if ((item as { real_world?: boolean }).real_world) return false;
  if (item.id.startsWith('phrase.rw.')) return false;
  if (item.type === 'pattern') return true;
  if (
    item.type === 'word' ||
    item.type === 'verb' ||
    item.type === 'phrase' ||
    item.type === 'sentence'
  ) {
    return Boolean(itemTl(item));
  }
  return false;
}

function isDerivedEx(id: string): boolean {
  return /^pattern\..+\.ex\.\d+$/.test(id);
}

/** Ids that share coverage with a tested id (root + same normalized tl). */
export function coverageAliases(testId: string, bank: Item[]): Set<string> {
  const out = new Set<string>([testId]);
  const root = testId.replace(/\.ex\.\d+$/, '');
  if (root !== testId) out.add(root);
  // Concrete number value refs (numbers.1_10#8) cover the parent set.
  const numberRef = parseNumberValueRef(testId);
  if (numberRef) out.add(numberRef.setId);
  // Word-set value ids cover the parent set.
  for (const other of bank) {
    if (other.type !== 'set' || other.set_type === 'number') continue;
    for (const v of other.values) {
      const vid =
        (typeof v.id === 'string' && v.id.trim()) ||
        `${other.id}.${v.tl}`;
      // Exact match handled via wordSetValueId in rebuild; also check authored id.
      if (v.id === testId || vid === testId) {
        out.add(other.id);
        break;
      }
    }
  }
  const item = bank.find((i) => i.id === testId || i.id === numberRef?.setId);
  const tl = item ? normalizeTl(itemTl(item)) : '';
  if (!tl) return out;
  for (const other of bank) {
    if (!isCoreTestable(other)) continue;
    if (normalizeTl(itemTl(other)) === tl) {
      out.add(other.id);
      const otherRoot = other.id.replace(/\.ex\.\d+$/, '');
      if (otherRoot !== other.id) out.add(otherRoot);
    }
  }
  return out;
}

/** Prefer a core phrase with the same tl as a derived pattern.ex.N. */
export function preferCorePhraseForTests(
  testsId: string,
  bank: Item[],
  priorityIds?: Set<string>,
): string {
  if (!isDerivedEx(testsId)) return testsId;
  const derived = bank.find((i) => i.id === testsId);
  if (!derived) return testsId;
  const tl = normalizeTl(itemTl(derived));
  if (!tl) return testsId;
  const match = bank.find(
    (i) =>
      i.type === 'phrase' &&
      !isDerivedEx(i.id) &&
      normalizeTl(itemTl(i)) === tl &&
      (!priorityIds || priorityIds.has(i.id)),
  );
  return match?.id ?? testsId;
}

/** Prefer a derived pattern.ex.N for non-grammar types; keep root for grammar. */
export function testableIdForSlot(
  itemId: string,
  type: QuestionType,
  bank: Item[],
): string {
  if (!itemId.startsWith('pattern.') || isDerivedEx(itemId)) {
    return itemId;
  }
  if (type === 'fill_blank_choice' || type === 'build_sentence') {
    const derived = bank.find(
      (i) =>
        i.type === 'phrase' &&
        i.id.startsWith(`${itemId}.ex.`) &&
        isDerivedEx(i.id),
    );
    return derived?.id ?? itemId;
  }
  const derived = bank.find(
    (i) =>
      i.type === 'phrase' &&
      i.id.startsWith(`${itemId}.ex.`) &&
      isDerivedEx(i.id),
  );
  return derived?.id ?? itemId;
}

function introducedPage(
  itemId: string,
  outline: OutlinePagePlan[],
): { page_index: number; page_id: string } {
  for (const p of outline) {
    if (p.role === 'intro' || p.role === 'test') continue;
    if (p.introduces.includes(itemId)) {
      return { page_index: p.index, page_id: p.page_id };
    }
    // Derived pattern examples count as introduced with the pattern root
    const root = itemId.replace(/\.ex\.\d+$/, '');
    if (root !== itemId && p.introduces.includes(root)) {
      return { page_index: p.index, page_id: p.page_id };
    }
  }
  const firstDetail = outline.find(
    (p) => p.role !== 'intro' && p.role !== 'test' && !(p.index === 0 && p.preset === 'story'),
  );
  return {
    page_index: firstDetail?.index ?? 1,
    page_id: firstDetail?.page_id ?? 'p1',
  };
}

/**
 * Coverage order: core phrases → core words → story/bank remainder → recycle last.
 * Derived pattern.ex.N ids are omitted (covered via grammar / tl alias).
 */
function buildOrderedIds(opts: {
  bank: Item[];
  storyItemOrder?: string[];
  priorityIds?: string[];
}): string[] {
  const bank = opts.bank;
  const byId = new Map(bank.map((i) => [i.id, i]));
  const priority = opts.priorityIds ?? [];
  const prioritySet = new Set(priority);
  const seen = new Set<string>();
  const out: string[] = [];

  const push = (id: string) => {
    if (seen.has(id)) return;
    const item = byId.get(id);
    if (!item || !isCoreTestable(item)) return;
    if (item.type === 'pattern') return; // grammar phase
    if (isDerivedEx(id)) return;
    seen.add(id);
    out.push(id);
  };

  const phrases = priority.filter((id) => byId.get(id)?.type === 'phrase');
  const words = priority.filter((id) => {
    const t = byId.get(id)?.type;
    return t === 'word' || t === 'verb';
  });
  for (const id of phrases) push(id);
  for (const id of words) push(id);

  if (opts.storyItemOrder?.length) {
    for (const id of opts.storyItemOrder) push(id);
  }

  // Remaining bank testables that are still priority (e.g. sentences)
  for (const id of priority) push(id);

  // Recycle / extras last (anything testable not in priority)
  for (const item of bank) {
    if (prioritySet.has(item.id)) continue;
    push(item.id);
  }

  return out;
}

/**
 * Legacy formula when no day-spec count: clamp(core + real_world, 8, 15).
 * RW is inside the total, not stacked on top.
 */
export function slotTargetFor(
  coreItemCount: number,
  realWorldCount = 0,
): number {
  const total = Math.max(0, coreItemCount) + Math.max(0, realWorldCount);
  return Math.min(MAX_SLOTS, Math.max(MIN_SLOTS, total));
}

/** Core-only seat target (no real-world extras). */
function coreSlotTarget(coreItemCount: number): number {
  return slotTargetFor(coreItemCount, 0);
}

/**
 * The heard line a reply_* question plays. `replies_to` may be an item id
 * or the TL text of a bank item. Null when nothing real can be played —
 * then reply_* is never planned (never play the answer as the stimulus).
 */
export function resolveReplyStimulusId(tested: Item, bank: Item[]): string | null {
  const rt =
    'replies_to' in tested && typeof tested.replies_to === 'string'
      ? tested.replies_to.trim()
      : '';
  if (!rt) return null;
  const byId = bank.find((i) => i.id === rt);
  if (byId && byId.id !== tested.id) return byId.id;
  const norm = normalizeTl(rt);
  const byTl = bank.find(
    (i) => i.id !== tested.id && normalizeTl(itemTl(i)) === norm,
  );
  if (byTl) return byTl.id;
  // Same text as the tested item (e.g. Olá! → Olá!) is a valid echo.
  if (normalizeTl(itemTl(tested)) === norm) return tested.id;
  return null;
}

const REPLY_TYPES = new Set<QuestionType>(['reply_speak', 'reply_write']);
const PRODUCE_TYPES = new Set<QuestionType>([
  'say_it',
  'reply_speak',
  'translate_write',
  'reply_write',
  'describe_image_speak',
  'describe_image_write',
]);

/** Type is usable for this item (role, reply stimulus, cloze). */
function typeFitsItem(type: QuestionType, item: Item, bank: Item[]): boolean {
  const role =
    item.type === 'phrase' && 'role' in item
      ? (item as { role?: string }).role
      : undefined;
  if (role === 'heard' && PRODUCE_TYPES.has(type)) return false;
  if (REPLY_TYPES.has(type) && !resolveReplyStimulusId(item, bank)) return false;
  if (type === 'fill_blank_write' && item.type !== 'phrase' && item.type !== 'sentence') {
    return false;
  }
  return true;
}

/** Candidate types per item kind, in preference order. */
function coverTypesFor(item: Item): QuestionType[] {
  if (item.type === 'word' || item.type === 'verb') {
    return [
      'read_meaning',
      'listen_meaning',
      'listen_pick_tl',
      'translate_write',
      'listen_pick_image',
      'dictation',
      'say_it',
      'read_aloud',
    ];
  }
  return [
    'listen_meaning',
    'translate_write',
    'say_it',
    'reply_speak',
    'listen_pick_tl',
    'fill_blank_write',
    'dictation',
    'reply_write',
    'read_aloud',
    'read_meaning',
  ];
}

function isMustTestItem(item: Item | undefined): boolean {
  if (!item) return false;
  return item.type === 'phrase' || item.type === 'pattern' || item.type === 'sentence';
}

function countSkill(slots: PlannedSlot[], skill: string): number {
  return slots.filter((s) => s.skill === skill).length;
}

function itemCounts(slots: PlannedSlot[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const s of slots) {
    m.set(s.tests, (m.get(s.tests) ?? 0) + 1);
  }
  return m;
}

function hasTypeTests(slots: PlannedSlot[], type: string, tests: string): boolean {
  return slots.some((s) => s.type === type && s.tests === tests);
}

/** How many slots already cover this id (root + same-tl aliases). */
export function coveredCountFor(
  slots: PlannedSlot[],
  id: string,
  bank: Item[],
): number {
  const aliases = coverageAliases(id, bank);
  let n = 0;
  for (const s of slots) {
    const covered = coverageAliases(s.tests, bank);
    for (const a of aliases) {
      if (covered.has(a)) {
        n += 1;
        break;
      }
    }
  }
  return n;
}

function canAdd(
  slots: PlannedSlot[],
  type: QuestionType,
  tests: string,
  opts: {
    maxTotal: number;
    bank: Item[];
    forCoverage?: boolean;
    /** Items already covered by the day find-image step — no listen_pick_image. */
    findImageIds?: Set<string>;
  },
): boolean {
  if (slots.length >= opts.maxTotal) return false;
  if (hasTypeTests(slots, type, tests)) return false;
  if (coveredCountFor(slots, tests, opts.bank) >= 2) return false;
  if (
    type === 'listen_pick_image' &&
    opts.findImageIds?.has(tests)
  ) {
    return false;
  }
  const skill = skillForQuestionType(type);
  // Reading has a hard validation max — never exceed it.
  if (skill === 'reading' && countSkill(slots, skill) >= QUOTA.reading.max) {
    return false;
  }
  if (!opts.forCoverage && countSkill(slots, skill) >= QUOTA[skill].max) {
    return false;
  }
  return true;
}

function pushSlot(
  slots: PlannedSlot[],
  partial: Omit<PlannedSlot, 'slot_id' | 'skill'> & { skill?: PlannedSlot['skill'] },
): void {
  const skill = partial.skill ?? skillForQuestionType(partial.type);
  slots.push({
    ...partial,
    skill,
    slot_id: `s${slots.length}`,
  });
}

/**
 * Pick a pattern.ex.N for a grammar seat.
 * Prefers examples whose tl matches a today's core item (same-tl cover),
 * then unused examples, then pool order. Never reuses usedExIds when others exist.
 */
function grammarExampleId(
  patternId: string,
  bank: Item[],
  opts?: {
    /** Today's core / priority ids — same-tl overlap preferred. */
    priorityIds?: Set<string>;
    /** .ex ids already planned for this pattern — skip when alternatives exist. */
    usedExIds?: Set<string>;
  },
): string {
  const derived = bank
    .filter(
      (i) =>
        i.type === 'phrase' &&
        i.id.startsWith(`${patternId}.ex.`) &&
        isDerivedEx(i.id),
    )
    .sort((a, b) => a.id.localeCompare(b.id));
  const pattern = bank.find((i) => i.id === patternId && i.type === 'pattern');
  const exampleIds =
    pattern && pattern.type === 'pattern' && Array.isArray(pattern.examples)
      ? pattern.examples.filter((id): id is string => typeof id === 'string')
      : derived.map((d) => d.id);

  const pool = exampleIds.filter((id) => bank.some((i) => i.id === id));
  const used = opts?.usedExIds ?? new Set<string>();
  const unused = pool.filter((id) => !used.has(id));
  const candidates = unused.length ? unused : pool;

  const priority = opts?.priorityIds;
  if (priority?.size) {
    const coreTls = new Set<string>();
    for (const id of priority) {
      if (id.startsWith('pattern.') || id.startsWith('numbers.')) continue;
      const item = bank.find((i) => i.id === id);
      if (!item) continue;
      const tl = normalizeTl(itemTl(item));
      if (tl) coreTls.add(tl);
    }
    const overlap = candidates.find((id) => {
      const item = bank.find((i) => i.id === id);
      if (!item) return false;
      const tl = normalizeTl(itemTl(item));
      return Boolean(tl && coreTls.has(tl));
    });
    if (overlap) return overlap;
  }

  return (
    candidates[0] ||
    pool[0] ||
    derived[0]?.id ||
    testableIdForSlot(patternId, 'fill_blank_choice', bank) ||
    patternId
  );
}

/**
 * Plan exactly 12 day-level question slots (14 if core items > 15).
 * Must-test: phrases + patterns. Words fill remaining slots only.
 * Image types stay planned even when media is not ready (fallback_type on slot).
 */
/**
 * Extra 2–3 real-world slots atop the core plan (max 15 total).
 * Mix: listen_meaning, situation_choice, ≤1 say_it. Each phrase id once.
 */
/**
 * One question per real-world phrase, inside the day total (never on top).
 * Types rotate listen_meaning → situation_choice → say_it.
 */
export function planRealWorldSlots(opts: {
  phrases: Array<{ id: string }>;
  outlinePages: OutlinePagePlan[];
  /** Remaining seats in the day total. */
  maxSlots: number;
  hide?: boolean;
  /** @deprecated Ignored — RW is inside the total, not on top of core. */
  coreSlotCount?: number;
}): PlannedSlot[] {
  if (opts.hide || opts.phrases.length < 1 || opts.maxSlots < 1) return [];
  const count = Math.min(RW_SLOT_MAX, opts.maxSlots, opts.phrases.length);
  if (count < 1) return [];

  // Real-world phrases live inside the vocab_flow in new lessons (00 §4);
  // a separate real_world page only exists in legacy packs. Never point at
  // a page id that isn't in the lesson.
  const rwPage =
    opts.outlinePages.find((p) => p.preset === 'real_world') ??
    opts.outlinePages.find((p) => p.preset === 'vocab_flow') ??
    opts.outlinePages.filter((p) => p.role !== 'intro' && p.role !== 'test').at(-1) ??
    opts.outlinePages.at(-1);
  const page_index = rwPage?.index ?? 0;
  const page_id = rwPage?.page_id ?? 'p0_story';

  const rotate: QuestionType[] = [
    'listen_meaning',
    'situation_choice',
    'say_it',
  ];
  const slots: PlannedSlot[] = [];
  for (let i = 0; i < count; i++) {
    const phrase = opts.phrases[i];
    if (!phrase) break;
    pushSlot(slots, {
      type: rotate[i % rotate.length]!,
      tests: phrase.id,
      page_index,
      page_id,
      use: 'both',
    });
  }
  return slots;
}

/**
 * Code-owned set seats. Budget: 1 set→≤3; ≥2 sets→2 each; 2 values→1.
 * Types from planTypesForSet (numbers vs words).
 */
export function planSetSlots(opts: {
  sets: SetBankItem[];
  outlinePages: OutlinePagePlan[];
  maxSlots: number;
}): PlannedSlot[] {
  if (!opts.sets.length || opts.maxSlots < 1) return [];
  const page =
    opts.outlinePages.find((p) => p.preset === 'vocab_flow') ??
    opts.outlinePages.filter((p) => p.role !== 'intro' && p.role !== 'test').at(-1) ??
    opts.outlinePages.at(-1);
  const page_index = page?.index ?? 0;
  const page_id = page?.page_id ?? 'p0_story';
  const slots: PlannedSlot[] = [];
  const setCount = opts.sets.length;
  for (const set of opts.sets) {
    const budget = setQuestionBudget(setCount, set.values.length);
    const types = planTypesForSet(set, budget);
    for (const type of types) {
      if (slots.length >= opts.maxSlots) break;
      pushSlot(slots, {
        type: type as QuestionType,
        tests: set.id,
        page_index,
        page_id,
        use: 'both',
      });
    }
    if (slots.length >= opts.maxSlots) break;
  }
  return slots;
}

/** @deprecated */
export function planNumberSetSlots(opts: {
  sets: Array<{ id: string; has_tl_f?: boolean }>;
  outlinePages: OutlinePagePlan[];
  maxSlots: number;
  perSet?: number;
}): PlannedSlot[] {
  // Legacy shim — prefer planSetSlots with full SetBankItem[].
  const fakeSets: SetBankItem[] = opts.sets.map((s) => ({
    type: 'set',
    id: s.id,
    set_type: 'number',
    ordered: true,
    tl: s.id,
    values: s.has_tl_f
      ? [
          { tl: 'um', ar: '١', n: 1, tl_f: 'uma' },
          { tl: 'dois', ar: '٢', n: 2 },
          { tl: 'três', ar: '٣', n: 3 },
        ]
      : [
          { tl: 'um', ar: '١', n: 1 },
          { tl: 'dois', ar: '٢', n: 2 },
          { tl: 'três', ar: '٣', n: 3 },
        ],
  }));
  const all = planSetSlots({
    sets: fakeSets,
    outlinePages: opts.outlinePages,
    maxSlots: opts.maxSlots,
  });
  if (opts.perSet != null) {
    // Truncate per set to perSet
    const out: PlannedSlot[] = [];
    const by = new Map<string, number>();
    for (const s of all) {
      const n = by.get(s.tests) ?? 0;
      if (n >= opts.perSet) continue;
      by.set(s.tests, n + 1);
      out.push(s);
    }
    return out;
  }
  return all;
}

export function planQuestionSlots(opts: {
  outline: OutlineResult;
  items: Item[];
  /** Item ids in first-appearance order from the story (optional). */
  storyItemOrder?: string[];
  /** Today's brief.core_items ids — covered before recycle. */
  priorityIds?: string[];
  /**
   * Day-plan grammar_focus id (e.g. polite.queria). Patterns mapped from
   * focus count as today's grammar targets even when only in recycle.
   */
  grammarFocusId?: string;
  /** Core items for resolveGrammarFocusPatternIds fallback. */
  coreItems?: CoreItem[];
  /** Returns true when a picture for this item (or story scene) is ready. */
  imageReady?: ImageReadyFn;
  /** Prefer build_sentence for this pattern id (e.g. pattern.chamo_me). */
  preferBuildSentenceFor?: string[];
  /**
   * Soft real_world handoff phrases. One seat each inside `targetCount`.
   * Source of truth from handoffs.real_world.
   */
  rwPhrases?: Array<{ id: string }>;
  /** When true, skip rw seats (job skipped / hide). */
  rwHide?: boolean;
  /**
   * Day-spec `questions.count` — hard TOTAL for set + RW + pattern + core.
   * Never exceed; use fewer if a seat cannot be filled.
   */
  targetCount?: number | null;
}): SlotPlanResult {
  const warnings: string[] = [];
  const bank = opts.items;
  const outlinePages = [...opts.outline.pages].sort((a, b) => a.index - b.index);
  const priorityIds = opts.priorityIds ?? [];
  const prioritySet = new Set(priorityIds);
  const coreCount =
    priorityIds.length ||
    bank.filter((i) => isCoreTestable(i) && !isDerivedEx(i.id)).length;
  // Hard total — never inflate past the day-spec count.
  const authoredCap =
    opts.targetCount != null && Number.isFinite(opts.targetCount)
      ? Math.min(MAX_SLOTS, Math.max(1, Math.round(opts.targetCount)))
      : null;
  let maxTotal = authoredCap ?? coreSlotTarget(coreCount);
  const orderedIds = buildOrderedIds({
    bank,
    storyItemOrder: opts.storyItemOrder,
    priorityIds,
  });
  // 2026-11-26: today's lesson first. When the brief names core items, only
  // those get questions of their own — recycle items never take a seat
  // (they appear as pattern frames / context inside today's questions).
  // Story / test days (no core ids) keep testing the recycle bank.
  const todayOnly = prioritySet.size > 0;
  const inScope = (id: string) => !todayOnly || prioritySet.has(id);
  const mustCoverIds = orderedIds.filter((id) => {
    if (!inScope(id)) return false;
    const item = bank.find((i) => i.id === id);
    return item != null && isMustTestItem(item) && item.type !== 'pattern';
  });
  const wordIds = orderedIds.filter((id) => {
    if (!inScope(id)) return false;
    const item = bank.find((i) => i.id === id);
    return item?.type === 'word' || item?.type === 'verb';
  });
  /** Every non-pattern core item — essential first, then phrases, verbs, words. */
  const coverIdsRaw = orderedIds.filter(
    (id) => mustCoverIds.includes(id) || wordIds.includes(id),
  );
  const essentialIdsEarly = new Set(
    (opts.coreItems ?? [])
      .filter((c) => (c as { priority?: string }).priority === 'essential')
      .map((c) => c.id),
  );
  const coverRank = (id: string): number => {
    if (essentialIdsEarly.has(id)) return 0;
    const t = bank.find((i) => i.id === id)?.type;
    if (t === 'phrase' || t === 'sentence') return 1;
    if (t === 'verb') return 2;
    if (t === 'word') return 3;
    return 4;
  };
  const coverIds = [...coverIdsRaw].sort(
    (a, b) => coverRank(a) - coverRank(b) || coverIdsRaw.indexOf(a) - coverIdsRaw.indexOf(b),
  );
  // Without an authored cap, raise seats to fit coverage + RW room; with a cap, never exceed.
  if (todayOnly && authoredCap == null) {
    const rwRoom =
      opts.rwHide || !(opts.rwPhrases?.length)
        ? 0
        : Math.min(RW_SLOT_MAX, opts.rwPhrases.length);
    maxTotal = Math.min(
      MAX_SLOTS,
      Math.max(maxTotal, coverIds.length + rwRoom),
    );
  }
  const essentialIds = new Set(
    (opts.coreItems ?? [])
      .filter((c) => (c as { priority?: string }).priority === 'essential')
      .map((c) => c.id),
  );
  // 00 §7: grammar uses today's core patterns + grammar_focus-mapped patterns
  // (focus may recycle a pattern). Arbitrary recycle patterns stay out.
  const allPatterns = bank.filter(
    (i) => i.type === 'pattern' && !/\.ex\.\d+$/.test(i.id),
  );
  const focusPatternIds = opts.grammarFocusId
    ? resolveGrammarFocusPatternIds(
        opts.grammarFocusId,
        opts.coreItems ?? [],
      ).filter((id) => allPatterns.some((p) => p.id === id))
    : [];
  const todayPatternIdSet = new Set<string>([
    ...[...prioritySet].filter((id) =>
      allPatterns.some((p) => p.id === id),
    ),
    ...focusPatternIds,
  ]);
  const todayPatterns =
    todayPatternIdSet.size > 0
      ? allPatterns.filter((i) => todayPatternIdSet.has(i.id))
      : prioritySet.size > 0
        ? []
        : allPatterns;
  // Story / test days (no core ids): patterns are recycle only — 1 question
  // each, never the ≥2 pair that today's new patterns need.
  const recyclePatternsOnly =
    todayPatternIdSet.size === 0 && prioritySet.size === 0;
  const perPatternTarget = recyclePatternsOnly ? 1 : 2;
  /** Seats listening + writing + speaking need at their minimum. */
  const otherSkillMins = (total: number): number =>
    (['listening', 'writing', 'speaking'] as const).reduce(
      (n, k) =>
        n +
        (total >= 12
          ? QUOTA[k].min
          : Math.max(1, Math.floor((QUOTA[k].min * total) / 12))),
      0,
    );
  // Without an authored cap, raise for pattern pairs; with a cap, stay put.
  if (!recyclePatternsOnly && todayPatterns.length > 0 && authoredCap == null) {
    const need = Math.max(
      2 * todayPatterns.length + otherSkillMins(12),
      2 * todayPatterns.length + coverIds.length,
    );
    maxTotal = Math.min(MAX_SLOTS, Math.max(maxTotal, need));
  }
  /** Grammar seats left after the other skills' minimums. */
  const grammarBudget = recyclePatternsOnly
    ? Math.max(0, maxTotal - otherSkillMins(maxTotal))
    : Number.POSITIVE_INFINITY;
  const imageReady = opts.imageReady ?? (() => false);
  const preferBuild = new Set(opts.preferBuildSentenceFor ?? ['pattern.chamo_me']);

  const slots: PlannedSlot[] = [];
  const findImageIds = new Set(findImageTargetIds(bank));
  const daySets = bank.filter(
    (i): i is SetBankItem =>
      i.type === 'set' && (!todayOnly || prioritySet.has(i.id)),
  );
  // Fill order: set → 2/pattern → core (essential first) → RW last ≤3.
  // Budget: 1 set→≤3; ≥2→2 each; 2 values→1. Trim if pattern+essential need room.
  const patternSeatNeed = todayPatterns.length * perPatternTarget;
  const essentialOnceNeed = coverIds.filter((id) =>
    essentialIdsEarly.has(id),
  ).length;
  const idealSetSeats = daySets.reduce(
    (n, s) => n + setQuestionBudget(daySets.length, s.values.length),
    0,
  );
  const roomForSets = Math.max(
    0,
    maxTotal - patternSeatNeed - essentialOnceNeed,
  );
  const setSeatCap = Math.min(idealSetSeats, roomForSets, maxTotal);

  // 1) set seats (code-owned)
  const setSlots = planSetSlots({
    sets: daySets,
    outlinePages,
    maxSlots: setSeatCap,
  });
  for (const s of setSlots) {
    pushSlot(slots, {
      type: s.type,
      tests: s.tests,
      page_index: s.page_index,
      page_id: s.page_id,
      use: s.use,
    });
  }
  if (setSlots.length) {
    warnings.push(`set_slots +${setSlots.length}`);
  }

  const addOpts = { maxTotal, bank, findImageIds };
  const requireGrammar = todayPatterns.length > 0;
  /** Scale skill mins down for short lessons (still spread skills). */
  const skillMin = (skill: keyof typeof QUOTA): number => {
    if (skill === 'grammar' && !requireGrammar) return 0;
    if (skill === 'grammar' && recyclePatternsOnly) {
      return Math.min(QUOTA.grammar.min, grammarBudget);
    }
    if (skill === 'reading') return QUOTA.reading.min;
    if (maxTotal >= 12) return QUOTA[skill].min;
    return Math.max(1, Math.floor((QUOTA[skill].min * maxTotal) / 12));
  };

  const grammarCountForPattern = (patternId: string): number =>
    slots.filter(
      (s) =>
        s.skill === 'grammar' &&
        (s.tests === patternId ||
          s.tests.startsWith(`${patternId}.`) ||
          s.tests.replace(/\.ex\.\d+$/, '') === patternId),
    ).length;

  /** Keep image types; attach fallback metadata instead of swapping the type. */
  const imageMeta = (
    wanted: QuestionType,
    tests: string,
  ): Pick<PlannedSlot, 'image_ref' | 'fallback_type' | 'image_fallback'> => {
    if (!IMAGE_QUESTION_TYPES.has(wanted)) return {};
    const ready = imageReady(tests);
    const fb = imageFallbackType(wanted);
    if (!ready) {
      warnings.push(`image_fallback: ${wanted} keeps type, fallback=${fb} for ${tests}`);
    }
    return {
      image_ref: tests,
      fallback_type: fb,
      image_fallback: !ready,
    };
  };

  // 2) Grammar: ≥2 per today's pattern on distinct .ex ids (fatal coverage later).
  // Prefer .ex whose tl matches a core item so one seat covers both.
  for (const pattern of todayPatterns) {
    const page = introducedPage(pattern.id, outlinePages);
    const types: QuestionType[] = preferBuild.has(pattern.id)
      ? ['build_sentence', 'fill_blank_choice']
      : ['fill_blank_choice', 'build_sentence'];
    const usedExIds = new Set<string>();
    for (const type of types) {
      if (grammarCountForPattern(pattern.id) >= perPatternTarget) break;
      if (countSkill(slots, 'grammar') >= grammarBudget) break;
      const tests = grammarExampleId(pattern.id, bank, {
        priorityIds: prioritySet,
        usedExIds,
      });
      if (!canAdd(slots, type, tests, { ...addOpts, forCoverage: true })) continue;
      pushSlot(slots, {
        type,
        tests,
        page_index: page.page_index,
        page_id: page.page_id,
        use: 'lesson',
      });
      if (isDerivedEx(tests)) usedExIds.add(tests);
    }
  }

  // Ensure grammar min with any remaining today-pattern .ex (skip when no grammar page)
  while (
    requireGrammar &&
    countSkill(slots, 'grammar') < skillMin('grammar') &&
    slots.length < maxTotal
  ) {
    const usedByPattern = (pid: string) =>
      new Set(
        slots
          .filter(
            (s) =>
              s.skill === 'grammar' &&
              (s.tests === pid ||
                s.tests.startsWith(`${pid}.`) ||
                s.tests.replace(/\.ex\.\d+$/, '') === pid),
          )
          .map((s) => s.tests)
          .filter(isDerivedEx),
      );
    const candidate = todayPatterns.find((p) => {
      const t = grammarExampleId(p.id, bank, {
        priorityIds: prioritySet,
        usedExIds: usedByPattern(p.id),
      });
      return canAdd(slots, 'fill_blank_choice', t, { ...addOpts, forCoverage: true });
    });
    if (!candidate) break;
    const type: QuestionType = preferBuild.has(candidate.id)
      ? 'build_sentence'
      : 'fill_blank_choice';
    const tests = grammarExampleId(candidate.id, bank, {
      priorityIds: prioritySet,
      usedExIds: usedByPattern(candidate.id),
    });
    const page = introducedPage(candidate.id, outlinePages);
    if (!canAdd(slots, type, tests, { ...addOpts, forCoverage: true })) break;
    pushSlot(slots, {
      type,
      tests,
      page_index: page.page_index,
      page_id: page.page_id,
      use: 'both',
    });
  }

  // 3) Core coverage: essential first, then phrases / verbs / words.
  // Every essential must be seated before RW; seconds fill leftover seats.
  const skillScore = (skill: PlannedSlot['skill']): number =>
    countSkill(slots, skill) / SKILL_WEIGHT[skill];
  const typeUse = (type: QuestionType): number =>
    slots.filter((s) => s.type === type).length;

  const placeFor = (
    id: string,
    forCoverage: boolean,
  ): boolean => {
    const item = bank.find((i) => i.id === id);
    if (!item || item.type === 'pattern') return false;
    const candidates = coverTypesFor(item)
      .filter((t) => typeFitsItem(t, item, bank))
      .map((t, order) => ({ t, order }))
      .sort((a, b) => {
        const sa = skillScore(skillForQuestionType(a.t));
        const sb = skillScore(skillForQuestionType(b.t));
        if (sa !== sb) return sa - sb;
        const ua = typeUse(a.t);
        const ub = typeUse(b.t);
        if (ua !== ub) return ua - ub;
        return a.order - b.order;
      });
    for (const { t: type } of candidates) {
      if (!canAdd(slots, type, id, { ...addOpts, forCoverage })) continue;
      const page = introducedPage(id, outlinePages);
      pushSlot(slots, {
        type,
        tests: id,
        page_index: page.page_index,
        page_id: page.page_id,
        use: 'both',
        ...imageMeta(type, id),
      });
      return true;
    }
    return false;
  };

  for (const id of coverIds) {
    if (coveredCountFor(slots, id, bank) >= 1) continue;
    if (slots.length >= maxTotal) {
      if (todayOnly) {
        const msg = essentialIds.has(id)
          ? `uncovered_essential ${id}: no seat left`
          : `uncovered_core ${id}: no seat left`;
        warnings.push(msg);
      }
      continue;
    }
    if (!placeFor(id, true) && todayOnly) {
      warnings.push(
        essentialIds.has(id)
          ? `uncovered_essential ${id}: no fitting type`
          : `uncovered_core ${id}: no fitting type`,
      );
    }
  }

  // Second questions for today's items only, until seats remain for RW.
  // Leave up to RW_SLOT_MAX for real_world when phrases exist.
  const rwWanted =
    opts.rwHide || !(opts.rwPhrases?.length)
      ? 0
      : Math.min(RW_SLOT_MAX, opts.rwPhrases.length);
  const secondPool = todayOnly
    ? coverIds
    : coverIds.length > 0
      ? coverIds
      : bank.filter((i) => isDerivedEx(i.id) && Boolean(itemTl(i))).map((i) => i.id);
  while (slots.length < maxTotal - rwWanted) {
    const ranked = [...secondPool]
      .map((id, order) => ({
        id,
        order,
        n: coveredCountFor(slots, id, bank),
        ess: essentialIds.has(id) ? 0 : 1,
      }))
      .filter((x) => x.n < 2)
      .sort((a, b) => a.n - b.n || a.ess - b.ess || a.order - b.order);
    let added = false;
    for (const { id } of ranked) {
      if (placeFor(id, false) || placeFor(id, true)) {
        added = true;
        break;
      }
    }
    if (!added) break;
  }

  // 4) Real-world last — max 3, only leftover seats (never steals from core).
  const rwExtra = planRealWorldSlots({
    phrases: opts.rwPhrases ?? [],
    outlinePages,
    maxSlots: Math.max(0, maxTotal - slots.length),
    hide: opts.rwHide,
  });
  for (const s of rwExtra) {
    pushSlot(slots, {
      type: s.type,
      tests: s.tests,
      page_index: s.page_index,
      page_id: s.page_id,
      use: s.use,
    });
  }
  if (rwExtra.length) {
    warnings.push(`rw_slots +${rwExtra.length}`);
  }

  if (authoredCap == null && slots.length < MIN_SLOTS) {
    warnings.push(`slot_count ${slots.length} < min ${MIN_SLOTS}`);
  }
  if (slots.length > maxTotal) {
    warnings.push(`slot_count ${slots.length} > max ${maxTotal}`);
    slots.length = maxTotal;
  }
  for (const skill of ['listening', 'writing', 'speaking', 'grammar'] as const) {
    const min = skillMin(skill);
    if (min < 1) continue;
    if (countSkill(slots, skill) < min) {
      warnings.push(
        `skill_quota ${skill} ${countSkill(slots, skill)} < ${min}`,
      );
    }
  }

  return { slots, warnings };
}

export type QuotaCounts = {
  listening: number;
  writing: number;
  speaking: number;
  grammar: number;
  reading: number;
  total: number;
};

export function countQuestionSkills(
  questions: Array<{ skill: string }>,
): QuotaCounts {
  const counts: QuotaCounts = {
    listening: 0,
    writing: 0,
    speaking: 0,
    grammar: 0,
    reading: 0,
    total: questions.length,
  };
  for (const q of questions) {
    if (q.skill in counts && q.skill !== 'total') {
      counts[q.skill as keyof Omit<QuotaCounts, 'total'>] += 1;
    }
  }
  return counts;
}

/**
 * Pre-LLM check: today's patterns must have ≥2 grammar slots on derived .ex ids.
 * Returns fatal messages (empty when ok). Story/recycle days pass [] and skip.
 */
export function validatePlannedGrammarCoverage(
  slots: PlannedSlot[],
  todayPatternIds: string[],
  opts?: { items?: Item[] },
): string[] {
  const fatals: string[] = [];
  if (!todayPatternIds.length) return fatals;
  const bank = opts?.items ?? [];
  const grammar = slots.filter((s) => s.skill === 'grammar');
  const patternGrammar = grammar.filter((s) => !isSetQuestionType(s.type));
  for (const s of patternGrammar) {
    if (!isDerivedEx(s.tests)) {
      fatals.push(`grammar slot ${s.slot_id} tests bare/non-ex ${s.tests}`);
    }
  }
  for (const pid of todayPatternIds) {
    const forPattern = patternGrammar.filter(
      (s) =>
        s.tests === pid ||
        s.tests.startsWith(`${pid}.`) ||
        s.tests.replace(/\.ex\.\d+$/, '') === pid,
    );
    if (forPattern.length < 2) {
      fatals.push(
        `pattern ${pid} has ${forPattern.length} grammar questions (<2)`,
      );
    }
    const availableEx = bank.filter(
      (i) =>
        i.type === 'phrase' &&
        i.id.startsWith(`${pid}.ex.`) &&
        isDerivedEx(i.id),
    ).length;
    const distinctEx = new Set(
      forPattern.map((s) => s.tests).filter(isDerivedEx),
    );
    // Only require distinct .ex when the bank has ≥2 examples to choose from.
    if (
      forPattern.length >= 2 &&
      availableEx >= 2 &&
      distinctEx.size < 2
    ) {
      fatals.push(
        `pattern ${pid} grammar seats reuse the same example (${[...distinctEx].join(', ') || 'none'})`,
      );
    }
  }
  if (patternGrammar.length < 2) {
    fatals.push(`grammar ${patternGrammar.length} < 2`);
  }
  return fatals;
}

/**
 * Coverage checks for the day question set.
 * Fatals: count ≠ planned target, skill mins unmet, any untested core item
 * (phrases, patterns and words — 2026-11-26), and off-lesson tests when the
 * day has core items (recycle never gets its own seat).
 * Warnings: reading over max.
 */
export function validateDayQuestionQuotas(
  questions: Question[],
  coreItemIds: string[],
  opts?: {
    items?: Item[];
    maxTotal?: number;
    plannedCount?: number;
    /** Essential core ids — always fatal if untested. */
    essentialIds?: string[];
  },
): { ok: boolean; fatals: string[]; warnings: string[] } {
  const fatals: string[] = [];
  const warnings: string[] = [];
  const bank = opts?.items ?? [];
  const target =
    opts?.plannedCount ??
    opts?.maxTotal ??
    slotTargetFor(
      coreItemIds.filter((id) => {
        const item = bank.find((i) => i.id === id);
        return item != null && isCoreTestable(item);
      }).length || coreItemIds.length,
    );
  const counts = countQuestionSkills(questions);
  if (counts.total === 0) {
    fatals.push('total 0 questions');
  } else if (counts.total !== target) {
    fatals.push(`total ${counts.total} ≠ target ${target}`);
  }
  const total = counts.total;
  const scaledMin = (base: number) =>
    total >= 12 ? base : Math.max(1, Math.floor((base * total) / 12));
  // Day-spec count is a hard seat budget (set + RW + pattern + core).
  // Skill mins stay planner targets — warn when under, don't fail the day.
  const skillMiss = (skill: string, n: number, min: number) => {
    const msg = `${skill} ${n} < ${min}`;
    if (opts?.plannedCount != null) warnings.push(msg);
    else fatals.push(msg);
  };
  if (counts.listening < scaledMin(QUOTA.listening.min)) {
    skillMiss('listening', counts.listening, scaledMin(QUOTA.listening.min));
  }
  if (counts.writing < scaledMin(QUOTA.writing.min)) {
    skillMiss('writing', counts.writing, scaledMin(QUOTA.writing.min));
  }
  if (counts.speaking < scaledMin(QUOTA.speaking.min)) {
    skillMiss('speaking', counts.speaking, scaledMin(QUOTA.speaking.min));
  }
  const hasCorePattern = coreItemIds.some(
    (id) => id.startsWith('pattern.') && !/\.ex\.\d+$/.test(id),
  );
  if (hasCorePattern && counts.grammar < scaledMin(QUOTA.grammar.min)) {
    fatals.push(`grammar ${counts.grammar} < ${scaledMin(QUOTA.grammar.min)}`);
  }
  if (counts.reading > QUOTA.reading.max) {
    warnings.push(`reading ${counts.reading} > ${QUOTA.reading.max}`);
  }

  const tested = new Set<string>();
  const typeTests = new Set<string>();
  const perItem = new Map<string, number>();
  for (const q of questions) {
    const tests = Array.isArray(q.tests) ? q.tests.map(String) : [];
    for (const id of tests) {
      for (const a of coverageAliases(id, bank)) {
        tested.add(a);
      }
      perItem.set(id, (perItem.get(id) ?? 0) + 1);
    }
    const key = `${q.type}::${tests.join(',')}`;
    if (typeTests.has(key)) {
      fatals.push(`duplicate (type, tests)=${key}`);
    }
    typeTests.add(key);
  }
  for (const [id, n] of perItem) {
    const bankItem = bank.find((i) => i.id === id);
    if (
      id.startsWith('phrase.rw.') ||
      Boolean(bankItem && (bankItem as { real_world?: boolean }).real_world)
    ) {
      if (n > 1) fatals.push(`rw item ${id} tested ${n} times (>1)`);
    } else if (bankItem?.type === 'set' || id.startsWith('numbers.') || id.startsWith('set.')) {
      // Code-owned set may take up to 3 seats.
      if (n > SET_PER_MAX) {
        fatals.push(`set ${id} tested ${n} times (>${SET_PER_MAX})`);
      }
    } else if (n > 2) {
      fatals.push(`item ${id} tested ${n} times (>2)`);
    }
  }

  // When the day-spec count is a hard cap and every seat is filled, leftover
  // untested core items are warnings (fewer seats, never more) — except
  // today's patterns, which still need their grammar pair.
  const atAuthoredCap =
    opts?.plannedCount != null &&
    counts.total === opts.plannedCount &&
    counts.total <= MAX_SLOTS;
  for (const id of coreItemIds) {
    if (tested.has(id)) continue;
    const item = bank.find((i) => i.id === id);
    // set is covered by its dedicated seats (may be 0 if no room).
    if (item?.type === 'set' || id.startsWith('numbers.') || id.startsWith('set.')) continue;
    const msg =
      item?.type === 'word' || item?.type === 'verb'
        ? `untested word ${id}`
        : `untested ${item?.type ?? 'item'} ${id}`;
    const essential = Boolean(opts?.essentialIds?.includes(id));
    if (item?.type === 'pattern' || essential) {
      fatals.push(essential ? `untested essential ${id}` : msg);
    } else if (atAuthoredCap) {
      warnings.push(msg);
    } else if (isMustTestItem(item) || item?.type === 'word' || item?.type === 'verb') {
      fatals.push(msg);
    }
  }

  // A lesson-day question should test today's items, not an older lesson's.
  if (coreItemIds.length > 0) {
    const coreSet = new Set<string>();
    for (const id of coreItemIds) {
      for (const a of coverageAliases(id, bank)) coreSet.add(a);
    }
    for (const q of questions) {
      const tests = Array.isArray(q.tests) ? q.tests.map(String) : [];
      for (const t of tests) {
        const isRw =
          t.startsWith('phrase.rw.') ||
          bank.some((i) => i.id === t && (i as { real_world?: boolean }).real_world);
        const root = t.replace(/\.ex\.\d+$/, '');
        const onLesson =
          isRw ||
          coreSet.has(t) ||
          coreSet.has(root) ||
          [...coverageAliases(t, bank)].some((a) => coreSet.has(a));
        if (!onLesson) {
          fatals.push(`off_lesson ${q.id ?? '?'} tests ${t}`);
        }
      }
    }
  }

  const patterns = coreItemIds.filter(
    (id) => id.startsWith('pattern.') && !/\.ex\.\d+$/.test(id),
  );
  const exampleIdsFor = (pid: string): Set<string> => {
    const set = new Set<string>();
    const pat = bank.find((i) => i.id === pid && i.type === 'pattern');
    if (pat && pat.type === 'pattern' && Array.isArray(pat.examples)) {
      for (const ex of pat.examples) {
        if (typeof ex === 'string') {
          set.add(ex);
          for (const a of coverageAliases(ex, bank)) set.add(a);
        }
      }
    }
    for (const i of bank) {
      if (i.id.startsWith(`${pid}.ex.`)) {
        set.add(i.id);
        for (const a of coverageAliases(i.id, bank)) set.add(a);
      }
    }
    return set;
  };
  for (const pid of patterns) {
    const examples = exampleIdsFor(pid);
    const n = questions.filter((q) => {
      if (q.skill !== 'grammar') return false;
      const tests = Array.isArray(q.tests) ? q.tests.map(String) : [];
      return tests.some(
        (t) =>
          t === pid ||
          t.startsWith(`${pid}.`) ||
          t.replace(/\.ex\.\d+$/, '') === pid ||
          examples.has(t),
      );
    }).length;
    if (n < 2) fatals.push(`pattern ${pid} has ${n} grammar questions (<2)`);
  }

  return { ok: fatals.length === 0, fatals, warnings };
}
