import type { Item, Person, Tense } from '@/lib/v2/content/items';
import {
  loadConjugationSeed,
  resolveForm,
} from '@/lib/v2/content/conjugations/resolve';
import { isCardsPresent, setValueCardId } from '@/lib/v2/content/setHelpers';
import type { CoreItem } from './coreItems';
import { coreItemsThroughDay } from './coreItems';
import { listDaySpecs } from './daySpec';
import { normToken, tokenizeRaw } from './storyTokens';

const TENSES: Tense[] = ['inf', 'pres', 'pret', 'imperf', 'fut', 'cond', 'imp'];
const PERSONS: Person[] = ['eu', 'tu', 'ele', 'nos', 'eles'];

function addTlTokens(out: Set<string>, tl: string | undefined | null): void {
  if (!tl?.trim()) return;
  for (const t of tokenizeRaw(tl)) {
    const n = normToken(t);
    if (n) out.add(n);
  }
}

type SetValueRow = {
  tl?: string;
  tl_f?: string;
  n?: number;
  id?: string;
};

function setValuesOf(item: Item | CoreItem): SetValueRow[] {
  if ('kind' in item && (item as CoreItem).kind === 'set') {
    return (item as CoreItem).values ?? [];
  }
  if ('type' in item && (item as Item).type === 'set') {
    return (
      (item as Extract<Item, { type: 'set' }>).values as SetValueRow[]
    ) ?? [];
  }
  return [];
}

function isSetItem(item: Item | CoreItem): boolean {
  if ('kind' in item && (item as CoreItem).kind === 'set') return true;
  if ('type' in item && (item as Item).type === 'set') return true;
  return false;
}

function setPresentOf(item: Item | CoreItem): string | undefined {
  if ('present' in item && typeof (item as { present?: string }).present === 'string') {
    return (item as { present?: string }).present;
  }
  return undefined;
}

function setTypeOf(item: Item | CoreItem): string | undefined {
  if ('set_type' in item && typeof (item as { set_type?: string }).set_type === 'string') {
    return (item as { set_type?: string }).set_type;
  }
  return undefined;
}

/**
 * Story highlight / digest id for a set value:
 * cards or words sets → value id; grid sets → set id.
 */
export function storySetValueId(
  set: { id: string; set_type?: string; present?: string | null },
  value: SetValueRow,
): string {
  // Grid sets (incl. number sets without present:cards) tag the set id.
  if (set.present === 'grid' || (!isCardsPresent(set) && set.set_type === 'number')) {
    return set.id;
  }
  if (isCardsPresent(set) || set.set_type === 'words') {
    return setValueCardId(
      { id: set.id, set_type: set.set_type },
      { id: value.id, n: value.n, tl: value.tl ?? '' },
    );
  }
  // Default / unspecified present → grid
  return set.id;
}

/** Every set value surface for allowed tokens / digest / autofix. */
export function storySetValueEntries(
  item: Item | CoreItem,
): Array<{ id: string; tl: string; tl_f?: string }> {
  if (!isSetItem(item)) return [];
  const setMeta = {
    id: item.id,
    set_type: setTypeOf(item),
    present: setPresentOf(item),
  };
  const out: Array<{ id: string; tl: string; tl_f?: string }> = [];
  for (const v of setValuesOf(item)) {
    if (!v.tl?.trim()) continue;
    const id = storySetValueId(setMeta, v);
    out.push({
      id,
      tl: v.tl.trim(),
      ...(v.tl_f?.trim() ? { tl_f: v.tl_f.trim() } : {}),
    });
  }
  return out;
}

/** Extract speakable TL strings from an item or core row. */
function tlsFromItem(item: Item | CoreItem): string[] {
  const out: string[] = [];
  if ('tl' in item && typeof item.tl === 'string' && item.tl.trim()) {
    out.push(item.tl);
  }
  const plural =
    'plural_tl' in item
      ? (item as { plural_tl?: string | null }).plural_tl
      : undefined;
  if (typeof plural === 'string' && plural.trim()) out.push(plural);
  const tlF =
    'tl_f' in item ? (item as { tl_f?: string }).tl_f : undefined;
  if (typeof tlF === 'string' && tlF.trim()) out.push(tlF);
  const variantTl =
    'variant_tl' in item
      ? (item as { variant_tl?: string[] }).variant_tl
      : 'variants' in item
        ? (item as { variants?: string[] }).variants
        : undefined;
  if (Array.isArray(variantTl)) {
    for (const v of variantTl) {
      if (typeof v === 'string' && v.trim()) out.push(v);
    }
  }
  // Set values are today's words — never extras.
  for (const entry of storySetValueEntries(item)) {
    out.push(entry.tl);
    if (entry.tl_f) out.push(entry.tl_f);
  }
  return out;
}

function lemmaFromItem(item: Item | CoreItem): string | null {
  if (item.id.startsWith('verb.')) {
    // verb.falar or verb.falar:pres:eu
    const rest = item.id.slice('verb.'.length);
    return rest.split(':')[0] || null;
  }
  if ('lemma' in item && typeof (item as { lemma?: string }).lemma === 'string') {
    return (item as { lemma: string }).lemma;
  }
  if ('type' in item && (item as Item).type === 'form') {
    const form = item as Item & { lemma?: string };
    return form.lemma ?? null;
  }
  return null;
}

/**
 * Build the set of normalized content tokens allowed in today's story.
 * = today core + recycle + all prior days (lessons ∪ core file) + conjugations.
 * Never depends on yesterday digest.
 */
export function buildStoryAllowedVocab(opts: {
  day: number;
  coreItems: CoreItem[];
  recycleIds: string[];
  /** Today's generated bank + any known map values. */
  items: Item[];
  /** Prior+registry map (from loadKnownItemMap). */
  knownById?: Map<string, Item>;
  targetLang?: string;
}): Set<string> {
  const tokens = new Set<string>();
  const byId = new Map<string, Item | CoreItem>();

  for (const c of opts.coreItems) byId.set(c.id, c);
  for (const item of opts.items) byId.set(item.id, item);

  // Any-day curriculum words may appear as plain text (highlights = today only).
  // Include the full core file so future/other-day TL is not flagged as extras.
  {
    const maxDay = Math.max(
      opts.day,
      ...listDaySpecs('pt-PT').map((d) => d.day),
    );
    for (const c of coreItemsThroughDay(maxDay)) {
      if (!byId.has(c.id)) byId.set(c.id, c);
    }
  }

  // Known map (lessons day < today + registry) — never shrink if empty
  if (opts.knownById) {
    for (const [id, item] of opts.knownById) {
      byId.set(id, item);
    }
  }

  // Recycle ids must resolve
  for (const id of opts.recycleIds) {
    const hit = byId.get(id) ?? opts.knownById?.get(id);
    if (hit) byId.set(id, hit);
  }

  const lemmas = new Set<string>();

  for (const [id, item] of byId) {
    // Pattern example ids are not story-usable ids, but their surface forms
    // may still appear via the parent pattern template — skip adding as ids only.
    if (/^pattern\..+\.ex\.\d+$/.test(id)) continue;

    for (const tl of tlsFromItem(item)) addTlTokens(tokens, tl);

    const lemma = lemmaFromItem(item);
    if (lemma) lemmas.add(lemma);
  }

  // Core file always wins for plurals / templates — draft items often omit plural_tl
  // and pattern.tl, which would otherwise shrink the allowed set.
  const coreUnion = [
    ...coreItemsThroughDay(opts.day),
    ...opts.coreItems,
  ];
  for (const c of coreUnion) {
    if (/^pattern\..+\.ex\.\d+$/.test(c.id)) continue;
    for (const tl of tlsFromItem(c)) addTlTokens(tokens, tl);
    if (c.kind === 'verb' && c.tl) {
      const lemma = c.id.startsWith('verb.')
        ? c.id.slice('verb.'.length).split(':')[0]
        : null;
      if (lemma) lemmas.add(lemma);
    }
  }

  // Conjugations for allowed lemmas
  try {
    const seed = loadConjugationSeed();
    for (const lemma of lemmas) {
      if (!seed.verbs.some((v) => v.lemma === lemma)) continue;
      for (const tense of TENSES) {
        for (const person of PERSONS) {
          const form = resolveForm(`verb.${lemma}:${tense}:${person}`, seed);
          if (form?.tl) addTlTokens(tokens, form.tl);
        }
      }
    }
  } catch {
    // Seed missing in some test envs — ignore
  }

  return tokens;
}

/** Cast names / ids to exclude from content token counts. */
export function castNameTokens(
  cast: { id: string; name: string }[],
): Set<string> {
  const out = new Set<string>();
  for (const c of cast) {
    for (const t of tokenizeRaw(c.name)) {
      const n = normToken(t);
      if (n) out.add(n);
    }
    const id = normToken(c.id);
    if (id && id !== 'learner' && id !== 'narrator') out.add(id);
  }
  return out;
}

/**
 * ITEM_DIGEST lines for the story prompt: skip pattern.*.ex.N;
 * patterns must show template tl (fall back to core file when draft omits tl).
 * Set values: `<value id or set id>: <tl>` (and tl_f as a second line).
 */
export function buildStoryItemDigestLines(
  items: Item[],
  coreItems: CoreItem[] = [],
): string[] {
  const coreById = new Map(coreItems.map((c) => [c.id, c]));
  const lines: string[] = [];
  const seenSetIds = new Set<string>();

  const emitSetValues = (item: Item | CoreItem) => {
    if (seenSetIds.has(item.id)) return;
    seenSetIds.add(item.id);
    for (const entry of storySetValueEntries(item)) {
      lines.push(`${entry.id}: ${entry.tl}`);
      if (entry.tl_f) lines.push(`${entry.id}: ${entry.tl_f}`);
    }
  };

  for (const item of items) {
    if (/^pattern\..+\.ex\.\d+$/.test(item.id)) continue;
    if (item.type === 'set' || isSetItem(item)) {
      emitSetValues(item);
      continue;
    }
    if (item.type === 'pattern') {
      const rawTl =
        'tl' in item && typeof (item as { tl?: string }).tl === 'string'
          ? (item as { tl: string }).tl
          : '';
      const coreTl = coreById.get(item.id)?.tl ?? '';
      const kind =
        'kind' in item && typeof (item as { kind?: string }).kind === 'string'
          ? (item as { kind: string }).kind
          : coreById.get(item.id)?.pattern_kind ?? '';
      const template = rawTl.trim() || coreTl.trim() || '(template missing)';
      lines.push(
        `${item.id} (pattern${kind ? `:${kind}` : ''}): ${template}`,
      );
      continue;
    }
    const tl =
      'tl' in item && typeof item.tl === 'string' ? item.tl : '';
    lines.push(`${item.id} (${item.type}): ${tl}`);
  }

  // Core sets not yet in the bank still belong in today's digest.
  for (const c of coreItems) {
    if (c.kind === 'set') emitSetValues(c);
  }

  return lines;
}

/** Highlight ids for today's set values (value id or set id for grid). */
export function storySetHighlightIds(
  items: Item[],
  coreItems: CoreItem[] = [],
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (item: Item | CoreItem) => {
    for (const entry of storySetValueEntries(item)) {
      if (seen.has(entry.id)) continue;
      seen.add(entry.id);
      out.push(entry.id);
    }
  };
  for (const item of items) add(item);
  for (const c of coreItems) add(c);
  return out;
}

/** Compact ALLOWED_PRIOR lines (id + tl) for prior/recycle, capped. */
export function buildAllowedPriorDigest(
  knownById: Map<string, Item>,
  opts: { day: number; recycleIds: string[]; todayIds: Set<string>; cap?: number },
): string[] {
  const cap = opts.cap ?? 80;
  const lines: string[] = [];
  const seen = new Set<string>();

  const add = (id: string, tl: string) => {
    if (opts.todayIds.has(id)) return;
    if (seen.has(id)) return;
    if (/^pattern\..+\.ex\.\d+$/.test(id)) return;
    seen.add(id);
    lines.push(`${id}: ${tl}`);
  };

  for (const id of opts.recycleIds) {
    const item = knownById.get(id);
    const tl =
      item && 'tl' in item && typeof item.tl === 'string' ? item.tl : '';
    if (tl) add(id, tl);
  }

  for (const c of coreItemsThroughDay(Math.max(0, opts.day - 1))) {
    if (c.tl) add(c.id, c.tl);
  }

  for (const [id, item] of knownById) {
    if (lines.length >= cap) break;
    const tl = 'tl' in item && typeof item.tl === 'string' ? item.tl : '';
    if (tl) add(id, tl);
  }

  return lines.slice(0, cap);
}
