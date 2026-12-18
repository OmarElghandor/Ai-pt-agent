import { shouldForceNoCard } from '@/lib/v2/content/flashcards';
import { ItemSchema, type Item } from '@/lib/v2/content/items';
import { isCardsPresent, setValueCardId } from '@/lib/v2/content/setHelpers';
import { validateLessonPack } from '@/lib/v2/content/validate';
import type { LessonBrief } from '../brief';
import {
  findCoreItemById,
  nonVerbCoreIds,
  verbCoreItems,
  type CoreItem,
} from '../coreItems';
import { runGenerationChecks } from '../generationChecks';
import type { KnownIdTl } from '../hash';
import { checkTlCollisions } from '../registry';
import { appendPromptNote, getDaySpec } from '../daySpec';
import { buildItemsSystemPrompt } from '../prompts';
import {
  ItemsJobSchema,
  clozeAppearsInTl,
} from '../schemas/items';
import { normalizeOutlineItems } from '../stages/types';
import {
  fatal,
  fix,
  formatRetryHints,
  warning,
  type JobOutcomeExtras,
  type TierIssue,
} from '../tiers';
import { splitPlainToRt } from '../coerceRt';
import {
  ensurePatternSkeleton,
  ensurePluralPairItems,
  fillPatternsInBank,
} from '../patternFill';
import {
  applyCorePluralTl,
  attachKnownPatternExamples,
  injectPatternFillWords,
  seedRecyclePatternFillWords,
} from '../patternBankHydrate';
import {
  resolvePatternKind,
  slotsForKind,
} from '../patternTemplates';
import { ensureHeardReplies } from '../heardReplies';
import { normalizeWordMeanings } from '../normalizeAr';
import { callJobTool } from './call';

export {
  applyCorePluralTl,
  attachKnownPatternExamples,
  injectPatternFillWords,
  seedRecyclePatternFillWords,
} from '../patternBankHydrate';

/** Set has_card explicitly: false for pattern/derived/recycle/set items. */
function applyHasCardFlags(items: Item[], recycleIds: Set<string>): Item[] {
  return items.map((item) => {
    if (shouldForceNoCard(item, { recycleIds })) {
      return { ...item, has_card: false } as Item;
    }
    if (
      item.type === 'word' ||
      item.type === 'phrase' ||
      item.type === 'verb'
    ) {
      const existing = (item as { has_card?: boolean }).has_card;
      if (existing === false) return item;
      return { ...item, has_card: true } as Item;
    }
    return { ...item, has_card: false } as Item;
  });
}

const ARABIC_RE = /[\u0600-\u06FF]/
const LATIN_RE = /[A-Za-zÀ-ÿ]/

/**
 * Flatten rt arrays to a plain string, preserving every character.
 * Never delete Latin from mixed Arabic+Latin — keep the full text.
 */
function asPlainArabicString(value: unknown): unknown {
  let text: string | undefined;
  if (typeof value === 'string') {
    text = value;
  } else if (Array.isArray(value)) {
    text = value
      .map((seg) => {
        if (typeof seg === 'string') return seg;
        if (seg && typeof seg === 'object' && 'text' in seg) {
          return String((seg as { text: unknown }).text ?? '');
        }
        return '';
      })
      .join('');
  } else {
    return value;
  }
  if (!(ARABIC_RE.test(text) && LATIN_RE.test(text))) return text;
  const segs = splitPlainToRt(text, 'mixed');
  return segs.map((s) => s.text).join('') || text;
}

/** Collapse repeated clauses in Egyptian context strings. */
export function dedupeContextEg(text: string): string {
  const parts = text
    .split(/[.،!؟]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return text.trim();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    const key = p.replace(/\s+/g, ' ').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out.join('. ').trim();
}

/**
 * Split slash TL ("Adeus! / Tchau!") into primary + variants.
 * Never leave "/" in item.tl.
 */
export function splitSlashTl(tl: string): { tl: string; variants: string[] } {
  if (!tl.includes('/')) return { tl: tl.trim(), variants: [] };
  const parts = tl
    .split(/\s*\/\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return { tl: tl.replace(/\//g, '').trim(), variants: [] };
  return { tl: parts[0]!, variants: parts.slice(1) };
}

function coerceItemMixedFields(item: Item): Item {
  const row = { ...(item as Record<string, unknown>) };
  for (const key of ['ar', 'ar_f', 'eg', 'context_eg', 'tip', 'note'] as const) {
    if (key in row) {
      let v = asPlainArabicString(row[key]);
      if (key === 'context_eg' && typeof v === 'string') {
        v = dedupeContextEg(v);
      }
      row[key] = v;
    }
  }
  if (typeof row.tl === 'string' && row.tl.includes('/')) {
    const split = splitSlashTl(row.tl);
    row.tl = split.tl;
    const existing = Array.isArray(row.variant_tl)
      ? (row.variant_tl as string[])
      : Array.isArray(row.variants)
        ? (row.variants as string[])
        : [];
    row.variant_tl = [...new Set([...existing, ...split.variants])];
    delete row.variants;
  }
  if (item.type === 'pattern' && Array.isArray(row.slots)) {
    row.slots = (row.slots as unknown[]).map((slot) => {
      if (!slot || typeof slot !== 'object') return slot;
      const s = { ...(slot as Record<string, unknown>) };
      if ('name_eg' in s) s.name_eg = asPlainArabicString(s.name_eg);
      if (!('kind' in s) && 'name_eg' in s) s.kind = 'word';
      return s;
    });
  }
  return row as Item;
}

function coerceBank(items: Item[]): Item[] {
  return items.map((it) => coerceItemMixedFields(it));
}

function plannedPresets(day: number): string[] {
  return [...getDaySpec('pt-PT', day).pages];
}

function formatCoreItemsBlock(core: CoreItem[]): string {
  if (!core.length) return '(none — no_new_items day; return empty items or recycle only)';
  return core
    .filter((c) => c.kind !== 'set')
    .map((c) => {
      const role = c.role ? ` | role=${c.role}` : '';
      const fills =
        c.fills?.length ? ` | fills=${c.fills.join(',')}` : '';
      const hint =
        c.kind === 'verb'
          ? `${c.id} | verb | ${c.tl} | eg_hint=${c.eg} (CODE injects — do not write)`
          : `${c.id} | ${c.kind} | ${c.tl} | eg_hint=${c.eg}${role}${fills}`;
      return hint;
    })
    .join('\n');
}

/** Copy role from core phrases onto bank phrases; default said. */
function applyPhraseRolesFromCore(items: Item[], core: CoreItem[]): Item[] {
  const roleById = new Map(
    core
      .filter((c) => c.kind === 'phrase' && c.role)
      .map((c) => [c.id, c.role!] as const),
  );
  return items.map((item) => {
    if (item.type !== 'phrase') return item;
    const fromCore = roleById.get(item.id);
    const role =
      fromCore ??
      (item as { role?: 'said' | 'heard' }).role ??
      'said';
    return { ...item, role } as Item;
  });
}

/** Code-injected verb lemma card (exact core id). ar from core eg; keep forms_tl. */
function verbLemmaStub(core: CoreItem): Item {
  const lemma = core.tl.split(/\s+/)[0] ?? core.tl;
  return {
    type: 'verb',
    id: core.id,
    tl: core.tl,
    lemma,
    ar: (core.eg ?? '').trim() || lemma,
    ...(core.forms_tl?.length ? { forms_tl: [...core.forms_tl] } : {}),
  };
}

/** Infer m/f from a leading Portuguese article on core tl. */
function genderFromArticleTl(tl: string): 'm' | 'f' | 'n' {
  if (/^(a|as|uma|umas)\s+/i.test(tl.trim())) return 'f';
  if (/^(o|os|um|uns)\s+/i.test(tl.trim())) return 'm';
  return 'n';
}

/** Minimal stub so required core ids are always present if the model omits them. */
function coreItemStub(core: CoreItem, _bank: Item[]): Item | null {
  if (core.kind === 'verb') return verbLemmaStub(core);
  if (core.kind === 'word') {
    const row: Extract<Item, { type: 'word' }> = {
      type: 'word',
      id: core.id,
      tl: core.tl,
      gender: genderFromArticleTl(core.tl),
      ar: '…',
    };
    if (typeof core.plural_tl === 'string' && core.plural_tl.trim()) {
      return { ...row, plural_tl: core.plural_tl };
    }
    return row;
  }
  if (core.kind === 'phrase') {
    const token =
      core.tl.replace(/[…!.?]+$/g, '').trim().split(/\s+/)[0] ?? core.tl;
    return {
      type: 'phrase',
      id: core.id,
      tl: core.tl,
      ar: '…',
      context_eg: 'في الشارع',
      cloze: token,
    };
  }
  if (core.kind === 'pattern') {
    const authoredEx =
      Array.isArray(core.examples_tl) && core.examples_tl.length
        ? core.examples_tl
            .map((_, i) => `${core.id}.ex.${i + 1}`)
        : [`${core.id}.ex.1`];
    const kind = resolvePatternKind(core.id, core.pattern_kind);
    const mistakes =
      Array.isArray(core.common_mistakes) && core.common_mistakes.length
        ? core.common_mistakes
        : undefined;
    if (kind) {
      return {
        type: 'pattern',
        id: core.id,
        kind,
        slots: slotsForKind(kind),
        examples: authoredEx,
        ...(mistakes ? { common_mistakes: mistakes } : {}),
      } as Item;
    }
    // Freeform: prefer authored slots (incl. kind=number); else head + word hole.
    if (Array.isArray(core.slots) && core.slots.length) {
      return {
        type: 'pattern',
        id: core.id,
        slots: core.slots as Extract<Item, { type: 'pattern' }>['slots'],
        examples: authoredEx,
        ...(mistakes ? { common_mistakes: mistakes } : {}),
      } as Item;
    }
    const head = core.tl.split(/\s+/)[0] ?? '…';
    return {
      type: 'pattern',
      id: core.id,
      slots: [
        { tl: head },
        { name_eg: 'كلمة', kind: 'word' },
      ],
      examples: authoredEx,
      ...(mistakes ? { common_mistakes: mistakes } : {}),
    } as Item;
  }
  if (core.kind === 'set') {
    const values = core.values ?? [];
    if (!values.length) return null;
    const teach =
      Array.isArray(core.teach_eg) && core.teach_eg.length
        ? core.teach_eg.filter((t) => typeof t === 'string' && t.trim())
        : undefined;
    const setType = core.set_type === 'number' ? 'number' : 'words';
    const present = core.present === 'cards' ? 'cards' : core.present === 'grid' ? 'grid' : undefined;
    const cardsMode = isCardsPresent({ present });
    return {
      type: 'set',
      id: core.id,
      set_type: setType,
      ...(present ? { present } : {}),
      ordered: Boolean(core.ordered),
      tl: core.tl,
      ar: core.ar || core.eg || core.tl,
      eg: core.eg,
      ...(core.note_eg ? { note_eg: core.note_eg } : {}),
      ...(teach?.length ? { teach_eg: teach } : {}),
      values: values.map((v) => ({
        tl: v.tl,
        ar: v.ar,
        ...(typeof v.n === 'number' ? { n: v.n } : {}),
        ...(v.tl_f ? { tl_f: v.tl_f } : {}),
        ...(setType === 'words' || cardsMode
          ? { id: setValueCardId({ id: core.id, set_type: setType }, v) }
          : v.id
            ? { id: v.id }
            : {}),
      })),
      has_card: false,
    } as Item;
  }
  return null;
}

/**
 * Flashcard rows for set values:
 * - words sets: every value
 * - present:cards (including number sets): every value
 */
export function wordCardsFromSets(coreItems: CoreItem[]): Item[] {
  const out: Item[] = [];
  for (const core of coreItems) {
    if (core.kind !== 'set') continue;
    const cardsMode = isCardsPresent(core);
    if (core.set_type === 'number' && !cardsMode) continue;
    const setType = core.set_type === 'number' ? 'number' : 'words';
    for (const v of core.values ?? []) {
      const id = setValueCardId({ id: core.id, set_type: setType }, v);
      const gender = /^(a|as|uma|umas)\s+/i.test(v.tl)
        ? ('f' as const)
        : /^(o|os|um|uns)\s+/i.test(v.tl)
          ? ('m' as const)
          : undefined;
      out.push({
        type: 'word',
        id,
        tl: v.tl,
        ar: v.ar,
        ...(v.tl_f ? { tl_f: v.tl_f } : {}),
        ...(typeof v.n === 'number' ? { n: v.n } : {}),
        ...(gender ? { gender } : {}),
        has_card: true,
      } as Item);
    }
  }
  return out;
}

/** Stamp pattern.kind from core / id inference onto bank patterns. */
function applyPatternKindsFromCore(
  items: Item[],
  coreItems: CoreItem[],
): Item[] {
  const coreKind = new Map(
    coreItems
      .filter((c) => c.kind === 'pattern')
      .map((c) => [c.id, resolvePatternKind(c.id, c.pattern_kind)] as const),
  );
  return items.map((it) => {
    if (it.type !== 'pattern') return it;
    const kind =
      resolvePatternKind(
        it.id,
        (it as { kind?: string }).kind ?? coreKind.get(it.id),
      ) ?? null;
    if (!kind) return it;
    return {
      ...it,
      kind,
      slots: slotsForKind(kind),
    } as Item;
  });
}

/** Verb lemma cards (verb.go) — not conjugated form ids (verb.go:present:eu). */
export function isVerbLemmaId(id: string): boolean {
  return /^verb\.[a-z_]+$/i.test(id) && !id.includes(':');
}

/** Patterns and verb lemmas are code-owned recycle — model must not invent MSA ar. */
export function isCodeOwnedRecycleId(id: string): boolean {
  return id.startsWith('pattern.') || isVerbLemmaId(id);
}

function knownHasMsaAr(item: Item | undefined): boolean {
  if (!item || !('ar' in item) || typeof item.ar !== 'string') return false;
  const ar = item.ar.trim();
  return Boolean(ar) && ar !== '…';
}

/** Recycle ids the model must still author (word/phrase lacking MSA ar). */
export function missingRecycleIdsForPrompt(
  recycleIds: string[],
  knownFull: Map<string, Item>,
): string[] {
  return recycleIds.filter((id) => {
    if (isCodeOwnedRecycleId(id)) return false;
    return !knownHasMsaAr(knownFull.get(id));
  });
}

function needsRecycleAr(row: Item): boolean {
  if (row.type === 'pattern') return false;
  if (isVerbLemmaId(row.id)) return false;
  if (
    row.type === 'word' &&
    (row as { pos?: string }).pos === 'verb'
  ) {
    return false;
  }
  return (
    row.type === 'word' || row.type === 'phrase' || row.type === 'sentence'
  );
}

function patternHasSlots(item: Item): boolean {
  if (item.type !== 'pattern') return false;
  const slots = (item as { slots?: unknown }).slots;
  return Array.isArray(slots) && slots.length > 0;
}

/**
 * Thin known/registry patterns are {type,id,tl} only. Ensure slots+examples
 * before validateLessonPack (which calls slots.entries()).
 */
export function completePatternItem(item: Item, bank: Item[] = []): Item {
  if (item.type !== 'pattern') return item;
  const existingSlots = (item as { slots?: unknown[] }).slots;
  const existingExamples = (item as { examples?: string[] }).examples;
  const hasSlots = Array.isArray(existingSlots) && existingSlots.length > 0;
  const hasExamples =
    Array.isArray(existingExamples) && existingExamples.length > 0;
  if (hasSlots && hasExamples) return item;

  const tl =
    typeof (item as unknown as { tl?: string }).tl === 'string'
      ? (item as unknown as { tl: string }).tl
      : '';
  const core =
    findCoreItemById(item.id) ??
    ({
      id: item.id,
      kind: 'pattern',
      tl: tl || item.id.replace(/^pattern\./, ''),
      eg: '',
    } as CoreItem);
  const stub = coreItemStub(core, bank);
  if (!stub || stub.type !== 'pattern') {
    const head = (tl || item.id.replace(/^pattern\./, '')).split(/\s+/)[0] ?? '…';
    return {
      type: 'pattern',
      id: item.id,
      slots: [
        { tl: head },
        { name_eg: 'كلمة', kind: 'word' },
      ],
      examples: [`${item.id}.ex.1`],
    } as Item;
  }
  return {
    ...item,
    type: 'pattern',
    id: item.id,
    ...(stub as { kind?: string }).kind
      ? { kind: (stub as { kind: string }).kind }
      : {},
    slots: hasSlots ? existingSlots! : stub.slots,
    examples: hasExamples ? existingExamples! : stub.examples,
  } as Item;
}

/**
 * Merge model bank with known/core recycle + today's verb/core stubs.
 * Every brief.recycle_ids entry is code-guaranteed when known or curriculum can resolve it.
 */
export function mergeRecycleAndVerbs(
  modelItems: Item[],
  brief: LessonBrief,
  knownFull: Map<string, Item>,
): Item[] {
  const byId = new Map<string, Item>();
  const recycleSet = new Set(brief.recycle_ids);
  for (const id of brief.recycle_ids) {
    const known = knownFull.get(id);
    if (known && knownHasMsaAr(known)) {
      byId.set(id, completePatternItem({ ...known, extra: undefined } as Item));
    }
  }
  for (const item of modelItems) {
    if (isVerbLemmaId(item.id)) continue;
    // Registry/known recycle wins when it has MSA ar; else accept model recycle.
    if (recycleSet.has(item.id) && byId.has(item.id)) continue;
    byId.set(item.id, completePatternItem(item));
  }
  for (const v of verbCoreItems(brief.core_items)) {
    byId.set(v.id, verbLemmaStub(v));
  }
  // set rows are code-owned (authored values) — never from the model.
  for (const core of brief.core_items) {
    if (core.kind !== 'set') continue;
    const stub = coreItemStub(core, [...byId.values()]);
    if (stub) byId.set(core.id, stub);
  }
  // Word-set values → flashcard word rows (every value, stable id).
  for (const card of wordCardsFromSets(brief.core_items)) {
    if (!byId.has(card.id)) byId.set(card.id, card);
  }
  // Guarantee recycle ids (patterns/verbs/words/phrases) — never depend on the model.
  for (const id of brief.recycle_ids) {
    if (byId.has(id)) continue;
    const known = knownFull.get(id);
    if (known) {
      byId.set(
        id,
        completePatternItem({ ...known, extra: undefined } as Item, [
          ...byId.values(),
        ]),
      );
      continue;
    }
    const core = findCoreItemById(id);
    if (!core) continue;
    const stub = coreItemStub(core, [...byId.values()]);
    if (stub) byId.set(id, completePatternItem(stub, [...byId.values()]));
  }
  // Guarantee core ids: words/phrases/verbs first, then patterns (need examples).
  let bank = [...byId.values()];
  for (const core of brief.core_items) {
    if (core.kind === 'pattern') continue;
    if (byId.has(core.id)) continue;
    const stub = coreItemStub(core, bank);
    if (stub) {
      byId.set(core.id, stub);
      bank = [...byId.values()];
    }
  }
  for (const core of brief.core_items) {
    if (core.kind !== 'pattern') continue;
    if (byId.has(core.id)) continue;
    const stub = coreItemStub(core, [...byId.values()]);
    if (stub) byId.set(core.id, completePatternItem(stub, [...byId.values()]));
  }
  // Final pass: any thin pattern that slipped through (known seed, etc.).
  for (const [id, item] of byId) {
    if (item.type === 'pattern' && !patternHasSlots(item)) {
      byId.set(id, completePatternItem(item, [...byId.values()]));
    }
  }
  // Bring prior-day pattern.*.ex into the bank (story/recycle roots alone are thin).
  let merged = attachKnownPatternExamples([...byId.values()], knownFull);
  // Pattern fills + plurals before first fillPatternsInBank pass.
  merged = injectPatternFillWords(merged, brief.core_items, knownFull);
  // Story days: core_items empty — seed nouns for recycled article/plural templates.
  merged = seedRecyclePatternFillWords(merged, knownFull, brief.day);
  merged = applyCorePluralTl(merged, brief.core_items);
  return fillPatternsInBank(merged, {
    coreItems: brief.core_items,
  });
}

export function validateItemsRules(
  items: Item[],
  known: KnownIdTl[],
  presets: string[],
  brief: LessonBrief,
): { fatals: TierIssue[]; fixes: TierIssue[]; warnings: TierIssue[] } {
  const fatals: TierIssue[] = [];
  const fixes: TierIssue[] = [];
  const warnings: TierIssue[] = [];

  for (const msg of checkTlCollisions(items, known)) {
    warnings.push(warning('items', 'tl_collision', msg));
  }

  const bankIds = new Set(items.map((i) => i.id));
  const required = nonVerbCoreIds(brief.core_items);
  for (const id of required) {
    if (!bankIds.has(id)) {
      fatals.push(fatal('items', 'core_id_missing', id));
    }
  }
  for (const v of verbCoreItems(brief.core_items)) {
    if (!bankIds.has(v.id)) {
      fatals.push(fatal('items', 'core_id_missing', `${v.id} (verb stub)`));
    }
  }

  const coreSet = new Set(brief.core_items.map((c) => c.id));
  const recycleSet = new Set(brief.recycle_ids);
  const knownSet = new Set(known.map((k) => k.id));
  const patternFillIds = new Set<string>();
  for (const c of brief.core_items) {
    if (c.kind === 'pattern' && c.fills?.length) {
      for (const id of c.fills) patternFillIds.add(id);
    }
  }
  for (const id of brief.recycle_ids) {
    const row = items.find((i) => i.id === id);
    if (!row) {
      fatals.push(fatal(id, 'recycle_missing', 'recycle id not in bank'));
      continue;
    }
    if (!needsRecycleAr(row)) continue;
    const ar = 'ar' in row && typeof row.ar === 'string' ? row.ar.trim() : '';
    if (!ar || ar === '…') {
      fatals.push(fatal(id, 'recycle_ar', 'recycle needs MSA ar (not eg hint)'));
    }
  }
  const extras = items.filter(
    (it) =>
      Boolean((it as { extra?: boolean }).extra) &&
      !(it as { derived?: boolean }).derived,
  );
  if (brief.no_new_items && extras.length > 0) {
    warnings.push(
      warning(
        'items',
        'no_new_items',
        `extras not allowed (${extras.map((e) => e.id).join(', ')})`,
      ),
    );
  } else if (extras.length > 2) {
    warnings.push(
      warning(
        'items',
        'extra_cap',
        `at most 2 extra items, got ${extras.length}`,
      ),
    );
  }

  for (const item of items) {
    if (recycleSet.has(item.id) || knownSet.has(item.id)) continue;
    if (coreSet.has(item.id)) continue;
    if (patternFillIds.has(item.id)) continue;
    if ((item as { extra?: boolean }).extra) continue;
    if ((item as { derived?: boolean }).derived) continue;
    if (/^pattern\..+\.ex\.\d+$/.test(item.id)) continue;
    if (item.id === 'pattern.day' && presets.includes('pattern')) continue;
    warnings.push(
      warning(
        item.id,
        'unplanned_id',
        'not core, recycle, known, or extra=true',
      ),
    );
  }

  for (const [i, item] of items.entries()) {
    const ok = ItemSchema.safeParse(item);
    if (!ok.success) {
      warnings.push(
        warning(
          `items[${i}]`,
          'item_schema',
          `${item.id}: ${ok.error.issues[0]?.message ?? 'invalid'}`,
        ),
      );
    }
  }
  if (presets.includes('pattern') && !brief.no_new_items) {
    const hasPattern = items.some((it) => it.type === 'pattern');
    if (!hasPattern) {
      warnings.push(
        warning('items', 'pattern_missing', 'pattern page planned but no pattern item'),
      );
    }
  }
  // Template patterns need derived .ex phrases for grammar / build_sentence.
  // Fatal only for today's core patterns; recycle-only → warning (story days).
  const corePatternIds = new Set(
    brief.core_items.filter((c) => c.kind === 'pattern').map((c) => c.id),
  );
  const bankIdSet = new Set(items.map((i) => i.id));
  for (const it of items) {
    if (it.type !== 'pattern') continue;
    const kind = resolvePatternKind(
      it.id,
      'kind' in it ? (it.kind as string | undefined) : undefined,
    );
    if (
      kind !== 'plural_def' &&
      kind !== 'article_def' &&
      kind !== 'article_indef' &&
      kind !== 'polite_request' &&
      kind !== 'chamo_me'
    ) {
      continue;
    }
    const exIds =
      Array.isArray(it.examples) && it.examples.length
        ? it.examples.filter((id): id is string => typeof id === 'string')
        : [];
    const live = exIds.filter((id) => bankIdSet.has(id));
    const scanned = items.some(
      (row) =>
        row.type === 'phrase' &&
        row.id.startsWith(`${it.id}.ex.`) &&
        /^pattern\..+\.ex\.\d+$/.test(row.id),
    );
    if (!live.length && !scanned) {
      const issue = {
        path: it.id,
        rule: 'pattern_examples_missing',
        message: `${kind} pattern has no in-bank derived examples`,
      };
      if (corePatternIds.has(it.id)) {
        fatals.push(fatal(issue.path, issue.rule, issue.message));
      } else {
        warnings.push(warning(issue.path, issue.rule, issue.message));
      }
    }
  }
  for (const item of items) {
    if (item.type === 'phrase') {
      const p = item as { context_eg?: string; cloze?: string; tl: string };
      if (!p.context_eg) {
        warnings.push(warning(item.id, 'phrase_context', 'needs context_eg'));
      }
      if (!p.cloze) {
        warnings.push(warning(item.id, 'phrase_cloze', 'needs cloze'));
      } else if (p.tl && !clozeAppearsInTl(p.tl, p.cloze)) {
        warnings.push(
          warning(item.id, 'phrase_cloze', `cloze "${p.cloze}" not in tl`),
        );
      }
    }
  }
  const stubPack = {
    lesson: {
      id: 'tmp',
      target_lang: 'pt-PT' as const,
      day: brief.day,
      kind: 'lesson' as const,
      pages: ['p1', 'p2', 'p3', 'p4'],
    },
    items,
    pages: [],
    questions: [],
  };
  const packCheck = validateLessonPack(stubPack, {
    mode: 'strict',
    coreIds: [...coreSet],
  });
  for (const iss of packCheck.issues) {
    if (iss.rule === 'core_id_missing') {
      fatals.push(fatal(iss.path, iss.rule, iss.message));
      continue;
    }
    if (iss.path.startsWith('items') && iss.severity === 'error') {
      if (
        iss.rule === 'unknown_item_ref' ||
        iss.rule === 'bad_ref' ||
        iss.rule === 'duplicate_item_id'
      ) {
        fixes.push(fix(iss.path, iss.rule, iss.message));
      } else {
        warnings.push(warning(iss.path, iss.rule, iss.message));
      }
    }
  }
  for (const iss of runGenerationChecks(
    stubPack as Parameters<typeof runGenerationChecks>[0],
  )) {
    if (iss.rule === 'rt_segment_lang' || iss.rule === 'raw_mixed_string') {
      continue; // deleted for model output
    }
    warnings.push(warning(iss.path, iss.rule, iss.message));
  }
  return { fatals, fixes, warnings };
}

export async function runItemsJob(opts: {
  brief: LessonBrief;
  known: KnownIdTl[];
  /** Full KNOWN payloads for recycle merge. */
  knownFull?: Map<string, Item>;
}): Promise<{
  items: Item[];
  issues: string[];
  fatals: TierIssue[];
  fixes: TierIssue[];
  warnings: TierIssue[];
  flagged: boolean;
  retries: number;
  auto_fix_count: number;
  timing: Awaited<ReturnType<typeof callJobTool>>['timing'];
  tokens: Awaited<ReturnType<typeof callJobTool>>['tokens'];
  over_budget: boolean;
  model: string;
  provider: Awaited<ReturnType<typeof callJobTool>>['provider'];
  userBody: string;
  systemModules: { name: string; version: string }[];
}> {
  const presets =
    opts.brief.planned_presets.length > 0
      ? opts.brief.planned_presets
      : plannedPresets(opts.brief.day);
  const knownFull = opts.knownFull ?? new Map<string, Item>();
  const knownLines =
    opts.known.length === 0
      ? '(none yet)'
      : opts.known.map((k) => `${k.id} (${k.type}): ${k.tl}`).join('\n');

  const daySpec = getDaySpec('pt-PT', opts.brief.day);
  let user = `STAGE: ITEMS ONLY
Return { "items": [...] } via submit_items.
Do not write say (retired).
Do not emit sets / numbers.* items — code owns them from the day spec.
no_new_items: ${opts.brief.no_new_items ? 'yes — return [] or only items you must not invent; code merges recycle' : 'no'}
At most 2 extras with "extra": true (0 when no_new_items).

PAGE_PLAN PRESETS: ${presets.join(', ') || '(none)'}
${presets.includes('pattern') && !opts.brief.no_new_items ? 'REQUIRED: include ≥1 pattern item (use a CORE pattern id when listed).' : ''}

CORE_ITEMS (create exactly these non-verb ids; eg = hint only; set omitted — code-owned)
${formatCoreItemsBlock(opts.brief.core_items)}

RECYCLE_IDS (prefer KNOWN payloads; if an id is listed under MISSING_RECYCLE below, CREATE it with MSA ar — never Egyptian eg as ar. pattern.* and verb.* are code-filled — do not invent ar for them)
${opts.brief.recycle_ids.join(', ') || '(none)'}

MISSING_RECYCLE (word/phrase only — write type + tl + MSA ar; do not copy eg hints; skip pattern/verb — code owns those)
${missingRecycleIdsForPrompt(opts.brief.recycle_ids, knownFull).join(', ') || '(none)'}

KNOWN_ITEMS (selected matches + recycle only; reuse these ids and tl exactly; do not redefine known ones)
${knownLines}
`;
  user = appendPromptNote(user, daySpec, 'items');

  const systemModules = [
    { name: 'core', version: '1' },
    { name: 'items', version: '1' },
  ];

  const emptyTiming = {
    label: 'items',
    duration_ms: 0,
    input_tokens: 0,
    output_tokens: 0,
    usd_estimate: 0,
  };

  const finish = (
    items: Item[],
    tiered: ReturnType<typeof validateItemsRules>,
    callMeta: {
      timing: Awaited<ReturnType<typeof callJobTool>>['timing'];
      tokens: Awaited<ReturnType<typeof callJobTool>>['tokens'];
      over_budget: boolean;
      model: string;
      provider: Awaited<ReturnType<typeof callJobTool>>['provider'];
    },
    retries: number,
  ) => {
    const extras: JobOutcomeExtras = {
      fatals: tiered.fatals,
      fixes: tiered.fixes,
      warnings: tiered.warnings,
      flagged: tiered.warnings.length > 0 || tiered.fatals.length > 0,
      retries,
      auto_fix_count: tiered.fixes.length,
    };
    return {
      items,
      issues: tiered.warnings.map(
        (w) => `${w.rule}: ${w.path}: ${w.message}`,
      ),
      ...extras,
      ...callMeta,
      userBody: user,
      systemModules,
    };
  };

  // Story / is_test days: skip LLM — bank is recycle + nothing new.
  if (opts.brief.no_new_items) {
    const items = coerceBank(
      mergeRecycleAndVerbs([], opts.brief, knownFull) as Item[],
    );
    const tiered = validateItemsRules(items, opts.known, presets, opts.brief);
    return finish(
      items,
      tiered,
      {
        timing: emptyTiming as Awaited<ReturnType<typeof callJobTool>>['timing'],
        tokens: { system: 0, input: 0, output: 0 },
        over_budget: false,
        model: 'code',
        provider: 'anthropic' as Awaited<
          ReturnType<typeof callJobTool>
        >['provider'],
      },
      0,
    );
  }

  /** Drop code-owned set rows the model must not emit. */
  const sanitizeItemsPayload = (data: unknown): unknown => {
    if (!data || typeof data !== 'object') return data;
    const items = (data as { items?: unknown }).items;
    if (!Array.isArray(items)) return data;
    return {
      ...(data as object),
      items: items.filter((raw) => {
        if (!raw || typeof raw !== 'object') return false;
        const row = raw as { id?: string; type?: string };
        if (row.type === 'set') return false;
        if (typeof row.id === 'string' && row.id.startsWith('numbers.')) {
          return false;
        }
        return true;
      }),
    };
  };

  let call = await callJobTool({
    kind: 'items',
    label: 'items',
    systemPrompt: buildItemsSystemPrompt(),
    brief: opts.brief,
    userBody: user,
    toolName: 'submit_items',
    toolDescription: 'Submit the day item bank.',
    schema: ItemsJobSchema,
    systemModules,
  });
  call = { ...call, data: sanitizeItemsPayload(call.data) };

  let retries = 0;
  let parsed = ItemsJobSchema.safeParse(call.data);
  if (!parsed.success || call.data == null) {
    const hints = formatRetryHints([
      fatal(
        'items',
        'schema',
        parsed.success
          ? 'missing top-level items'
          : parsed.error.issues[0]?.message ?? 'schema failed',
      ),
    ]);
    retries = 1;
    call = await callJobTool({
      kind: 'items',
      label: 'items:retry',
      systemPrompt: buildItemsSystemPrompt(),
      brief: opts.brief,
      userBody: `${user}\n\n${hints}\nUse exact CORE_ITEMS ids. No say. Phrases need context_eg+cloze. Do not emit sets / numbers.* (code-owned).`,
      toolName: 'submit_items',
      toolDescription: 'Submit the day item bank.',
      schema: ItemsJobSchema,
    });
    call = { ...call, data: sanitizeItemsPayload(call.data) };
    parsed = ItemsJobSchema.safeParse(call.data);
    if (!parsed.success || !Array.isArray((call.data as { items?: unknown })?.items)) {
      return finish(
        [],
        {
          fatals: [
            fatal(
              'items',
              'schema',
              'tool/schema failed after retry',
            ),
          ],
          fixes: [],
          warnings: [],
        },
        {
          timing: call.timing,
          tokens: call.tokens,
          over_budget: call.over_budget,
          model: call.model,
          provider: call.provider,
        },
        retries,
      );
    }
  }

  const processPayload = (data: { items: unknown[] }) => {
    const cleaned = data.items.map((raw) => {
      const { say: _drop, ...rest } = raw as Record<string, unknown>;
      return rest;
    });
    let items = coerceBank(
      mergeRecycleAndVerbs(
        normalizeOutlineItems(
          cleaned as { type: string; id: string }[],
        ) as Item[],
        opts.brief,
        knownFull,
      ) as Item[],
    );
    const coreOpts = { coreItems: opts.brief.core_items };
    items = applyPatternKindsFromCore(items, opts.brief.core_items);
    if (presets.includes('pattern')) {
      items = ensurePatternSkeleton(items, coreOpts);
    }
    // Fill words + plurals must land before pattern examples are composed.
    items = injectPatternFillWords(
      items,
      opts.brief.core_items,
      knownFull,
    );
    items = applyCorePluralTl(items, opts.brief.core_items);
    items = fillPatternsInBank(items, coreOpts);
    items = ensurePluralPairItems(items).bank;
    items = applyPhraseRolesFromCore(items, opts.brief.core_items);
    // Core phrase tl / variants / meaning hints win over model
    const coreById = new Map(
      opts.brief.core_items.map((c) => [c.id, c] as const),
    );
    items = items.map((it) => {
      const core = coreById.get(it.id);
      if (!core || (it.type !== 'phrase' && it.type !== 'word')) return it;
      const row = { ...(it as Record<string, unknown>) };
      if (core.tl) {
        const split = splitSlashTl(core.tl);
        row.tl = split.tl;
        const variants = [
          ...(core.variant_tl ?? []),
          ...((core.variants as string[] | undefined) ?? []),
          ...split.variants,
        ];
        if (variants.length) {
          row.variant_tl = [...new Set(variants)];
        }
      }
      if (core.variant_group) row.variant_group = core.variant_group;
      if (it.type === 'phrase' && core.tl_f) row.tl_f = core.tl_f;
      if (it.type === 'phrase' && core.context_eg) {
        row.context_eg = core.context_eg;
      }
      // Authored day-spec `ar` always wins over the model (e.g. word.entao).
      if (typeof core.ar === 'string' && core.ar.trim()) {
        row.ar = core.ar.trim();
      } else if (
        // eg is generator hint; when ar is placeholder, seed from eg for unique meanings
        // Never copy a slash-joined eg into ar.
        it.type === 'phrase' &&
        core.eg &&
        !core.eg.includes('/') &&
        (!row.ar || row.ar === '…' || String(row.ar).includes('/'))
      ) {
        row.ar = core.eg;
      }
      // Always prefer core eg for night greeting (single MSA meaning)
      if (
        !(typeof core.ar === 'string' && core.ar.trim()) &&
        it.id === 'phrase.good_night' &&
        core.eg &&
        !core.eg.includes('/')
      ) {
        row.ar = core.eg;
      }
      if (
        !(typeof core.ar === 'string' && core.ar.trim()) &&
        typeof row.ar === 'string' &&
        row.ar.includes('/')
      ) {
        row.ar = row.ar.split('/')[0]!.trim();
      }
      return row as Item;
    });
    // Copy role + replies_to from core when present
    const roleById = new Map(
      opts.brief.core_items
        .filter((c) => c.role)
        .map((c) => [c.id, c.role!] as const),
    );
    const repliesById = new Map(
      opts.brief.core_items
        .filter((c) => c.replies_to)
        .map((c) => [c.id, c.replies_to!] as const),
    );
    items = items.map((it) => {
      if (it.type !== 'phrase') return it;
      const role = roleById.get(it.id);
      const rt = repliesById.get(it.id);
      let next: Extract<Item, { type: 'phrase' }> = it;
      if (role) next = { ...next, role };
      if (rt) next = { ...next, replies_to: rt };
      // Clear wrong reverse replies_to (heard must not reply to its said reply)
      if (role === 'heard' && next.replies_to) {
        const { replies_to: _drop, ...rest } = next;
        next = rest;
      }
      return next;
    });
    // Idempotent: keep core plural_tl authoritative after later merges.
    items = applyCorePluralTl(items, opts.brief.core_items);
    const heard = ensureHeardReplies(items, {
      known: [...knownFull.values()],
      maxExtras: 2,
    });
    items = heard.items;
    items = coerceBank(items);
    normalizeWordMeanings(items);
    items = applyHasCardFlags(items, new Set(opts.brief.recycle_ids));
    return items;
  };

  let items = processPayload(parsed.data);
  let tiered = validateItemsRules(items, opts.known, presets, opts.brief);

  if (tiered.fatals.length && retries === 0) {
    retries = 1;
    const hints = formatRetryHints([...tiered.fatals, ...tiered.warnings]);
    call = await callJobTool({
      kind: 'items',
      label: 'items:retry',
      systemPrompt: buildItemsSystemPrompt(),
      brief: opts.brief,
      userBody: `${user}\n\n${hints}`,
      toolName: 'submit_items',
      toolDescription: 'Submit the day item bank.',
      schema: ItemsJobSchema,
    });
    parsed = ItemsJobSchema.safeParse(call.data);
    if (parsed.success) {
      items = processPayload(parsed.data);
      tiered = validateItemsRules(items, opts.known, presets, opts.brief);
    }
  }

  return finish(items, tiered, {
    timing: call.timing,
    tokens: call.tokens,
    over_budget: call.over_budget,
    model: call.model,
    provider: call.provider,
  }, retries);
}
