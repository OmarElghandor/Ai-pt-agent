import type { Item, PatternSlot } from '@/lib/v2/content/items';
import type { CoreItem } from './coreItems';
import {
  CHAMO_ME_NAMES,
  resolvePatternKind,
  slotsForKind,
  type PatternKind,
} from './patternTemplates';

type WordItem = Extract<Item, { type: 'word' }>;

/** Adverbs / fillers (então, pronto, aqui…) never fill a pattern's word hole. */
const NON_FILL_POS = new Set(['adverb', 'conjunction', 'interjection', 'filler']);
function isNounLike(w: Item): boolean {
  const pos = (w as { pos?: string }).pos;
  return !pos || !NON_FILL_POS.has(pos);
}
type PatternItem = Extract<Item, { type: 'pattern' }> & {
  kind?: PatternKind;
};

function isHole(
  slot: PatternSlot,
): slot is Exclude<PatternSlot, { tl: string }> {
  if (slot == null || typeof slot !== 'object') return false;
  if ('tl' in slot && typeof (slot as { tl?: unknown }).tl === 'string') {
    return false;
  }
  return true;
}

function articleFor(
  kind: 'article_um_uma' | 'article_o_a' | 'article_os_as',
  gender: 'm' | 'f' | 'n' | undefined,
): string {
  const g = gender === 'f' ? 'f' : 'm';
  if (kind === 'article_um_uma') return g === 'f' ? 'uma' : 'um';
  if (kind === 'article_os_as') return g === 'f' ? 'as' : 'os';
  return g === 'f' ? 'a' : 'o';
}

function stripArticlePrefix(tl: string): string {
  return tl.replace(/^(o|a|os|as|um|uma|uns|umas)\s+/i, '').trim() || tl;
}

function wordPluralTl(word: WordItem): string | null {
  const raw =
    (typeof word.plural_tl === 'string' && word.plural_tl.trim()) ||
    (typeof word.plural === 'string' && word.plural.trim()) ||
    '';
  if (!raw) return null;
  return stripArticlePrefix(raw);
}

/** Fixed Portuguese slot → simple MSA fragment for derived ar. */
const FIXED_SLOT_AR: Record<string, string> = {
  queria: 'أريد',
  'por favor': 'من فضلك',
  'por favor.': 'من فضلك.',
  ', por favor.': '، من فضلك.',
  ', por favor': '، من فضلك',
  'chamo-me': 'اسمي',
};

function fixedSlotAr(tl: string): string {
  const key = tl.trim().toLowerCase().replace(/\s+/g, ' ');
  if (FIXED_SLOT_AR[key]) return FIXED_SLOT_AR[key]!;
  const bare = key.replace(/^,\s*/, '').replace(/[.!?,]+$/, '');
  if (FIXED_SLOT_AR[bare]) {
    const base = FIXED_SLOT_AR[bare]!;
    if (tl.trim().startsWith(',')) return `، ${base.replace(/^،\s*/, '')}`;
    return base;
  }
  return '';
}

function hasIndefiniteArticle(slots: PatternSlot[]): boolean {
  return slots.some(
    (s) => isHole(s) && (s.kind ?? 'word') === 'article_um_uma',
  );
}

function hasPoliteTail(slots: PatternSlot[]): boolean {
  return slots.some((s) => !isHole(s) && /por favor/i.test(s.tl));
}

function stripAl(ar: string): string {
  return ar.replace(/^ال/, '').trim() || ar;
}

function composeExampleTl(slots: PatternSlot[], word: WordItem): string {
  const hasArticleSlot = slots.some(
    (s) =>
      isHole(s) &&
      (s.kind === 'article_um_uma' ||
        s.kind === 'article_o_a' ||
        s.kind === 'article_os_as'),
  );
  const polite = hasPoliteTail(slots);
  const parts: string[] = [];
  for (const slot of slots) {
    if (!isHole(slot)) {
      if (/por favor/i.test(slot.tl)) continue; // re-append consistently below
      parts.push(slot.tl);
      continue;
    }
    const kind = slot.kind ?? 'word';
    if (kind === 'word') {
      if (!hasArticleSlot) {
        parts.push(articleFor('article_um_uma', word.gender));
      }
      parts.push(stripArticlePrefix(word.tl));
    } else if (kind === 'word_plural') {
      const pl = wordPluralTl(word);
      if (!pl) continue;
      if (!hasArticleSlot) {
        parts.push(articleFor('article_os_as', word.gender));
      }
      parts.push(pl);
    } else if (
      kind === 'article_um_uma' ||
      kind === 'article_o_a' ||
      kind === 'article_os_as'
    ) {
      parts.push(articleFor(kind, word.gender));
    }
  }
  let tl = parts
    .join(' ')
    .replace(/\s+([,.!?…])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (polite) {
    tl = `${tl.replace(/,?\s*por favor\.?\s*$/i, '').trim()}, por favor.`;
  }
  return tl;
}

function composeExampleAr(slots: PatternSlot[], word: WordItem): string {
  let meaning = word.ar?.trim() || word.tl;
  // Indefinite um/uma → strip ال from the filled word meaning
  if (hasIndefiniteArticle(slots)) meaning = stripAl(meaning);
  const polite = hasPoliteTail(slots);
  const parts: string[] = [];
  for (const slot of slots) {
    if (!isHole(slot)) {
      if (/por favor/i.test(slot.tl)) continue;
      const ar = fixedSlotAr(slot.tl);
      if (ar) parts.push(ar);
      continue;
    }
    const kind = slot.kind ?? 'word';
    if (kind === 'word' || kind === 'word_plural') {
      parts.push(meaning);
    }
  }
  let ar = parts.length
    ? parts
        .join(' ')
        .replace(/\s+([,.!?…،])/g, '$1')
        .replace(/\s{2,}/g, ' ')
        .trim()
    : meaning;
  if (polite) {
    ar = `${ar.replace(/،?\s*من فضلك\.?\s*$/u, '').trim()}، من فضلك`;
  }
  return ar;
}

/** Exported for unit tests. */
export function composePatternExample(
  slots: PatternSlot[],
  word: WordItem,
): { tl: string; ar: string } {
  return {
    tl: composeExampleTl(slots, word),
    ar: composeExampleAr(slots, word),
  };
}

function exampleId(patternId: string, n: number): string {
  return `${patternId}.ex.${n}`;
}

function coreKindMap(coreItems?: CoreItem[]): Map<string, PatternKind> {
  const map = new Map<string, PatternKind>();
  for (const c of coreItems ?? []) {
    if (c.kind !== 'pattern') continue;
    const k = resolvePatternKind(c.id, c.pattern_kind);
    if (k) map.set(c.id, k);
  }
  return map;
}

/**
 * Authored examples_tl → exact pattern.<id>.ex.N phrases (same order).
 * examples_ar[i] wins over the pattern eg hint when present.
 * Returns null when the pattern has no authored list.
 */
function authoredExampleRows(
  patternId: string,
  examplesTl: string[] | undefined,
  arHint?: string,
  examplesAr?: string[],
): { exampleIds: string[]; derived: Item[] } | null {
  if (!examplesTl?.length) return null;
  const exampleIds: string[] = [];
  const derived: Item[] = [];
  for (const [i, raw] of examplesTl.entries()) {
    const tl = typeof raw === 'string' ? raw.trim() : '';
    if (!tl) continue;
    const n = i + 1;
    const id = exampleId(patternId, n);
    exampleIds.push(id);
    const cloze = tl.replace(/[…!.?,]+$/g, '').trim().split(/\s+/)[0] ?? tl;
    const arFromList =
      Array.isArray(examplesAr) && typeof examplesAr[i] === 'string'
        ? examplesAr[i]!.trim()
        : '';
    derived.push({
      type: 'phrase',
      id,
      tl,
      ar: arFromList || arHint?.trim() || '…',
      context_eg: 'مثال على التركيبة',
      cloze,
      derived: true,
    } as Item);
  }
  if (!exampleIds.length) return null;
  return { exampleIds, derived };
}

/**
 * Code-owned pattern completion:
 * - when core.examples_tl is set, those strings become the only .ex.N rows
 * - else applies template slots / fills and builds 3–4 derived examples
 */
export function fillPatternsInBank(
  bank: Item[],
  opts?: { coreItems?: CoreItem[] },
): Item[] {
  // A pattern's word hole ("Queria um ___") never takes an adverb / filler
  // like então (2026-11-26).
  const words = bank.filter(
    (i): i is WordItem => i.type === 'word' && isNounLike(i),
  );
  const wordById = new Map(words.map((w) => [w.id, w]));
  const coreFills = new Map<string, string[]>();
  const coreExamplesTl = new Map<string, string[]>();
  const coreExamplesAr = new Map<string, string[]>();
  const coreEg = new Map<string, string>();
  const coreSlots = new Map<string, PatternSlot[]>();
  const coreMistakes = new Map<
    string,
    Array<{ wrong: string; right: string; why_eg: string }>
  >();
  const kinds = coreKindMap(opts?.coreItems);
  for (const c of opts?.coreItems ?? []) {
    if (c.kind !== 'pattern') continue;
    if (Array.isArray(c.fills) && c.fills.length) {
      coreFills.set(c.id, c.fills);
    }
    if (Array.isArray(c.examples_tl) && c.examples_tl.length) {
      coreExamplesTl.set(
        c.id,
        c.examples_tl.filter((t) => typeof t === 'string' && t.trim()),
      );
    }
    if (Array.isArray(c.examples_ar) && c.examples_ar.length) {
      coreExamplesAr.set(
        c.id,
        c.examples_ar.filter((t) => typeof t === 'string' && t.trim()),
      );
    }
    if (Array.isArray(c.slots) && c.slots.length) {
      coreSlots.set(c.id, c.slots as PatternSlot[]);
    }
    if (Array.isArray(c.common_mistakes) && c.common_mistakes.length) {
      coreMistakes.set(c.id, c.common_mistakes);
    }
    if (typeof c.eg === 'string' && c.eg.trim()) coreEg.set(c.id, c.eg);
  }
  const hasChamoMe = bank.some(
    (i) =>
      i.type === 'pattern' &&
      resolvePatternKind(
        i.id,
        (i as PatternItem).kind ?? kinds.get(i.id),
      ) === 'chamo_me',
  );
  /** Freeform patterns with empty/missing slots get a head + word hole. */
  const freeformSlots = (pattern: PatternItem): PatternSlot[] => {
    const tl =
      typeof (pattern as unknown as { tl?: string }).tl === 'string'
        ? (pattern as unknown as { tl: string }).tl
        : '';
    const head =
      (tl || pattern.id.replace(/^pattern\./, '')).split(/\s+/)[0] ?? '…';
    return [{ tl: head }, { name_eg: 'كلمة', kind: 'word' }];
  };

  const withFreeformSkeleton = (item: Item): Item => {
    if (item.type !== 'pattern') return item;
    const pattern = item as PatternItem;
    const kind =
      resolvePatternKind(pattern.id, pattern.kind ?? kinds.get(pattern.id)) ??
      null;
    if (kind != null) {
      const slots = slotsForKind(kind);
      const examples =
        Array.isArray(pattern.examples) && pattern.examples.length
          ? pattern.examples
          : [`${pattern.id}.ex.1`];
      return { ...pattern, kind, slots, examples } as Item;
    }
    const slots =
      Array.isArray(pattern.slots) && pattern.slots.length
        ? (pattern.slots as PatternSlot[])
        : freeformSlots(pattern);
    const examples =
      Array.isArray(pattern.examples) && pattern.examples.length
        ? pattern.examples
        : [`${pattern.id}.ex.1`];
    return { ...pattern, slots, examples } as Item;
  };

  if (
    !words.length &&
    !coreFills.size &&
    !hasChamoMe &&
    !coreExamplesTl.size
  ) {
    return bank.map(withFreeformSkeleton);
  }

  const derived: Item[] = [];
  const next = bank.map((item) => {
    if (item.type !== 'pattern') return item;
    const pattern = item as PatternItem;
    const kind =
      resolvePatternKind(pattern.id, pattern.kind ?? kinds.get(pattern.id)) ??
      null;

    // Authored day-spec slots win over template defaults for freeform patterns.
    const authoredSlots = coreSlots.get(pattern.id);
    let slots: PatternSlot[] =
      kind != null
        ? slotsForKind(kind)
        : authoredSlots?.length
          ? authoredSlots
          : ((pattern.slots ?? []) as PatternSlot[]);

    if (!slots.length) {
      slots = freeformSlots(pattern);
    }

    // Authored examples_tl wins — never invent fills/examples for this pattern.
    const authored = authoredExampleRows(
      pattern.id,
      coreExamplesTl.get(pattern.id),
      coreEg.get(pattern.id),
      coreExamplesAr.get(pattern.id),
    );
    if (authored) {
      derived.push(...authored.derived);
      const { tl: _dropTl, ...restPattern } = pattern as PatternItem & {
        tl?: string;
      };
      const mistakes = coreMistakes.get(pattern.id);
      return {
        ...restPattern,
        ...(kind != null ? { kind } : {}),
        slots,
        examples: authored.exampleIds,
        ...(mistakes?.length ? { common_mistakes: mistakes } : {}),
      } as Item;
    }

    // Name-slot patterns (Chamo-me + name) — no article, names not words
    if (kind === 'chamo_me') {
      const nameSlots = slots.map((slot) => {
        if (!isHole(slot)) return slot;
        if ((slot.kind ?? 'word') === 'name') {
          return {
            ...slot,
            kind: 'name' as const,
            fills: CHAMO_ME_NAMES.map((n) => n.tl),
          };
        }
        return slot;
      }) as PatternSlot[];
      const exampleIds: string[] = [];
      for (const [i, name] of CHAMO_ME_NAMES.slice(0, 4).entries()) {
        const n = i + 1;
        const id = exampleId(pattern.id, n);
        exampleIds.push(id);
        const tl = `Chamo-me ${name.tl}.`;
        const ar = `اسمي ${name.ar}`;
        derived.push({
          type: 'phrase',
          id,
          tl,
          ar,
          context_eg: 'مثال على التركيبة',
          cloze: 'Chamo-me',
          derived: true,
        } as Item);
      }
      const { tl: _dropTl, ...restPattern } = pattern as PatternItem & {
        tl?: string;
      };
      return {
        ...restPattern,
        kind,
        slots: nameSlots,
        examples: exampleIds,
      } as Item;
    }

    const needsPlural = kind === 'plural_def';
    // Listed fills that exist in bank; empty list must fall back to today's words
    // (?? does not treat [] as missing — that left plural_def with zero examples).
    // Also fall back when listed fills exist but none have plural_tl (stale inject).
    const listedInBank = coreFills
      .get(pattern.id)
      ?.filter((id) => wordById.has(id));
    const withPlural = (ids: string[]) =>
      ids.filter((id) => {
        const w = wordById.get(id);
        return w != null && wordPluralTl(w) != null;
      });
    let candidateIds =
      listedInBank && listedInBank.length > 0
        ? listedInBank
        : words.map((w) => w.id);
    let fillIds = needsPlural ? withPlural(candidateIds) : candidateIds;
    if (needsPlural && !fillIds.length && listedInBank && listedInBank.length > 0) {
      candidateIds = words.map((w) => w.id);
      fillIds = withPlural(candidateIds);
    }

    if (!fillIds.length) {
      // Keep prior live .ex (recycle/story) instead of wiping when no fill nouns.
      const liveEx = bank.filter(
        (i) =>
          i.type === 'phrase' &&
          i.id.startsWith(`${pattern.id}.ex.`) &&
          /^pattern\..+\.ex\.\d+$/.test(i.id) &&
          typeof (i as { tl?: string }).tl === 'string' &&
          Boolean((i as { tl: string }).tl.trim()),
      );
      if (liveEx.length) {
        const exampleIds = liveEx.map((i) => i.id).sort();
        for (const row of liveEx) {
          derived.push({ ...row } as Item);
        }
        return kind != null
          ? ({ ...pattern, kind, slots, examples: exampleIds } as Item)
          : ({ ...pattern, slots, examples: exampleIds } as Item);
      }
      const { examples: _dropEx, ...rest } = pattern as PatternItem & {
        examples?: string[];
      };
      return kind != null
        ? ({ ...rest, kind, slots, examples: [] } as Item)
        : ({ ...rest, slots, examples: [] } as Item);
    }

    slots = slots.map((slot) => {
      if (!isHole(slot)) return slot;
      const sk = slot.kind ?? 'word';
      if (sk === 'word' || sk === 'word_plural') {
        return {
          ...slot,
          kind: sk,
          fills: fillIds.slice(0, Math.max(4, fillIds.length)),
        };
      }
      return { ...slot, kind: sk, fills: undefined };
    }) as PatternSlot[];

    // Legacy free-form slots: auto-insert um/uma before word hole if no article.
    // Never for name / chamo_me patterns.
    if (!kind) {
      const hasName = slots.some((s) => isHole(s) && s.kind === 'name');
      const hasArticle = slots.some(
        (s) =>
          isHole(s) &&
          (s.kind === 'article_um_uma' ||
            s.kind === 'article_o_a' ||
            s.kind === 'article_os_as'),
      );
      const wordIdx = slots.findIndex(
        (s) => isHole(s) && (s.kind ?? 'word') === 'word',
      );
      if (!hasName && !hasArticle && wordIdx >= 0) {
        slots = [
          ...slots.slice(0, wordIdx),
          { name_eg: 'أداة', kind: 'article_um_uma' as const },
          ...slots.slice(wordIdx),
        ];
      }
    }

    const pickCount = Math.min(4, Math.max(3, Math.min(fillIds.length, 4)));
    const chosen = fillIds
      .slice(0, pickCount)
      .map((id) => wordById.get(id))
      .filter((w): w is WordItem => Boolean(w));
    const exampleIds: string[] = [];

    for (const [i, word] of chosen.entries()) {
      const n = i + 1;
      const id = exampleId(pattern.id, n);
      const tl = composeExampleTl(slots, word);
      const ar = composeExampleAr(slots, word);
      if (!tl.trim()) continue;
      exampleIds.push(id);
      const cloze =
        tl.replace(/[…!.?,]+$/g, '').trim().split(/\s+/)[0] ?? word.tl;
      derived.push({
        type: 'phrase',
        id,
        tl,
        ar,
        context_eg: 'مثال على التركيبة',
        cloze,
        derived: true,
      } as Item);
    }

    if (!exampleIds.length) {
      const liveEx = bank.filter(
        (i) =>
          i.type === 'phrase' &&
          i.id.startsWith(`${pattern.id}.ex.`) &&
          /^pattern\..+\.ex\.\d+$/.test(i.id) &&
          typeof (i as { tl?: string }).tl === 'string' &&
          Boolean((i as { tl: string }).tl.trim()),
      );
      if (liveEx.length) {
        const kept = liveEx.map((i) => i.id).sort();
        for (const row of liveEx) {
          derived.push({ ...row } as Item);
        }
        return kind != null
          ? ({ ...pattern, kind, slots, examples: kept } as Item)
          : ({ ...pattern, slots, examples: kept } as Item);
      }
      const { examples: _dropEx, ...rest } = pattern as PatternItem & {
        examples?: string[];
      };
      return kind != null
        ? ({ ...rest, kind, slots, examples: [] } as Item)
        : ({ ...rest, slots, examples: [] } as Item);
    }

    return {
      ...pattern,
      ...(kind != null ? { kind } : {}),
      slots,
      examples: exampleIds,
    } as Item;
  });

  const derivedIds = new Set(derived.map((d) => d.id));
  const cleaned = next.filter((i) => {
    if (derivedIds.has(i.id)) return false;
    if (
      i.type === 'phrase' &&
      /^pattern\..+\.ex\.\d+$/.test(i.id) &&
      next.some(
        (p) => p.type === 'pattern' && i.id.startsWith(`${p.id}.ex.`),
      )
    ) {
      return false;
    }
    return true;
  });

  return [...cleaned, ...derived];
}

/** Minimal pattern stub when PAGE_PLAN needs one and the model omitted it. */
export function ensurePatternSkeleton(
  bank: Item[],
  opts?: { coreItems?: CoreItem[] },
): Item[] {
  if (bank.some((it) => it.type === 'pattern')) {
    return fillPatternsInBank(bank, opts);
  }
  const words = bank.filter((i) => i.type === 'word');
  if (!words.length) return bank;
  const pattern: Item = {
    type: 'pattern',
    id: 'pattern.day',
    kind: 'polite_request',
    slots: slotsForKind('polite_request'),
    examples: ['pattern.day.ex.1'],
  } as Item;
  return fillPatternsInBank([...bank, pattern], opts);
}

/** Strip polite tail for writing accepted variants. */
export function stripPoliteTail(tl: string): string {
  return tl
    .replace(/,?\s*por favor\.?\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Build singular↔plural display items from words that have plural_tl.
 * Spec: pairs show the SAME item (o ovo / os ovos) — left = word id,
 * right = derived phrase.pl_<stem> with os/as + plural_tl.
 */
export function ensurePluralPairItems(bank: Item[]): {
  bank: Item[];
  pairs: { left: string; right: string }[];
} {
  const words = bank.filter((i): i is WordItem => i.type === 'word');
  const byId = new Map(bank.map((i) => [i.id, i]));
  const added: Item[] = [];
  const pairs: { left: string; right: string }[] = [];

  for (const word of words) {
    const plBare = wordPluralTl(word);
    if (!plBare) continue;
    const art = articleFor('article_os_as', word.gender);
    const pluralTl = `${art} ${plBare}`;
    const stem = word.id.replace(/^word\./, '') || word.id;
    const pluralId = `phrase.pl_${stem}`;
    if (!byId.has(pluralId) && !added.some((a) => a.id === pluralId)) {
      added.push({
        type: 'phrase',
        id: pluralId,
        tl: pluralTl,
        ar: word.ar,
        context_eg: 'صيغة الجمع',
        cloze: art,
        derived: true,
        has_card: false,
      } as Item);
    }
    pairs.push({ left: word.id, right: pluralId });
  }

  return { bank: [...bank, ...added], pairs };
}

/** Rewrite vs_pairs that look plural-related to same-item singular/plural. */
export function fixPluralVsPairs(
  page: {
    blocks: Array<
      | { type: string; pairs?: { left: string; right: string; note?: unknown }[] }
      | Record<string, unknown>
    >;
  },
  items: Item[],
): typeof page {
  const { pairs: canonical } = ensurePluralPairItems(items);
  if (!canonical.length) return page;
  const canByLeft = new Map(canonical.map((p) => [p.left, p]));
  const plIds = new Set(canonical.map((p) => p.right));

  return {
    ...page,
    blocks: page.blocks.map((block) => {
      if (block.type !== 'vs_pairs' || !Array.isArray(block.pairs)) return block;
      const nextPairs = block.pairs.map((pair, i) => {
        const left = String(pair.left ?? '');
        const right = String(pair.right ?? '');
        // Already a canonical same-item pair
        const hit = canByLeft.get(left);
        if (hit && (right === hit.right || plIds.has(right))) {
          return { ...pair, left: hit.left, right: hit.right };
        }
        // Replace with next canonical pair when either side is a plural-ish word
        const leftWord = items.find((it) => it.id === left && it.type === 'word');
        const rightWord = items.find((it) => it.id === right && it.type === 'word');
        const eitherHasPl =
          (leftWord && wordPluralTl(leftWord as WordItem)) ||
          (rightWord && wordPluralTl(rightWord as WordItem));
        if (eitherHasPl && leftWord) {
          const c = canByLeft.get(leftWord.id);
          if (c) return { ...pair, left: c.left, right: c.right };
        }
        // Pad thin plural compare pages from canonical list
        const fallback = canonical[i % canonical.length];
        if (
          fallback &&
          (left.startsWith('word.') || right.startsWith('word.')) &&
          left !== fallback.left
        ) {
          // Only rewrite when both sides are word ids that aren't a matched pair
          if (leftWord && rightWord && leftWord.id !== rightWord.id) {
            const c = canByLeft.get(leftWord.id) ?? fallback;
            return { ...pair, left: c.left, right: c.right };
          }
        }
        return pair;
      });
      return { ...block, pairs: nextPairs };
    }),
  };
}
