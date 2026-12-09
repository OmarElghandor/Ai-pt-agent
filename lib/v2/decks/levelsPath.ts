/**
 * Levels path pointer + unlock (21 §5). Pure helpers.
 */

export type VocabLevel = 'A1' | 'A2' | 'B1';

export type LevelsPathDeck = {
  key: string;
  level: VocabLevel;
  topic_id: string;
  topic_order: number;
  deck_order: number;
  item_ids: string[];
};

export type LevelsPathItemProgress = {
  /** Mastery stage 1–4 (16 §6). */
  stage: number;
};

/** 80% of items at stage ≥ 2 unlocks the next deck. */
export const PATH_UNLOCK_STAGE = 2;
export const PATH_UNLOCK_RATIO = 0.8;

/** Stage ≥ 3 («افتكرتها») counts as already learned — never shown as new. */
export const ALREADY_LEARNED_STAGE = 3;

export function normalizeStartingLevel(raw: unknown): VocabLevel {
  if (raw === 'A2' || raw === 'B1' || raw === 'A1') return raw;
  return 'A1';
}

/** Sort path order within one level: topic_order then deck_order. */
export function sortPathDecks(decks: LevelsPathDeck[]): LevelsPathDeck[] {
  return [...decks].sort((a, b) => {
    if (a.level !== b.level) {
      const order: VocabLevel[] = ['A1', 'A2', 'B1'];
      return order.indexOf(a.level) - order.indexOf(b.level);
    }
    if (a.topic_order !== b.topic_order) {
      return a.topic_order - b.topic_order;
    }
    if (a.deck_order !== b.deck_order) return a.deck_order - b.deck_order;
    return a.key.localeCompare(b.key);
  });
}

export function decksForStartingLevel(
  decks: LevelsPathDeck[],
  starting: VocabLevel,
): LevelsPathDeck[] {
  const order: VocabLevel[] = ['A1', 'A2', 'B1'];
  const startIdx = order.indexOf(starting);
  return sortPathDecks(decks).filter(
    (d) => order.indexOf(d.level) >= startIdx,
  );
}

export function deckStage2Ratio(
  itemIds: string[],
  progress: Map<string, LevelsPathItemProgress>,
): number {
  if (itemIds.length === 0) return 1;
  let ok = 0;
  for (const id of itemIds) {
    const st = progress.get(id)?.stage ?? 1;
    if (st >= PATH_UNLOCK_STAGE) ok += 1;
  }
  return ok / itemIds.length;
}

export function deckUnlocked(
  itemIds: string[],
  progress: Map<string, LevelsPathItemProgress>,
): boolean {
  return deckStage2Ratio(itemIds, progress) >= PATH_UNLOCK_RATIO;
}

/**
 * Path current deck: first deck (from starting level) that is not yet
 * 80%-at-stage-2. Earlier decks that are done are skipped (including when
 * items were learned from lessons).
 */
export function currentPathDeckKey(
  decks: LevelsPathDeck[],
  starting: VocabLevel,
  progress: Map<string, LevelsPathItemProgress>,
): string | null {
  const path = decksForStartingLevel(decks, starting);
  for (const deck of path) {
    if (!deckUnlocked(deck.item_ids, progress)) return deck.key;
  }
  return path[path.length - 1]?.key ?? null;
}

/** True when this deck is after the path pointer (shows a lock). */
export function isPathLocked(
  deckKey: string,
  decks: LevelsPathDeck[],
  starting: VocabLevel,
  progress: Map<string, LevelsPathItemProgress>,
): boolean {
  const path = decksForStartingLevel(decks, starting);
  const current = currentPathDeckKey(decks, starting, progress);
  if (!current) return false;
  const curIdx = path.findIndex((d) => d.key === current);
  const deckIdx = path.findIndex((d) => d.key === deckKey);
  if (deckIdx < 0 || curIdx < 0) return false;
  return deckIdx > curIdx;
}

/**
 * Path new cards: not yet introduced, and not already «افتكرتها»+ from lessons.
 * Items at stage ≥ 3 count as done even if somehow unintroduced.
 */
export function filterPathNewIds(opts: {
  item_ids: string[];
  progress: Map<string, LevelsPathItemProgress>;
  /** Item ids that already have card state / introduction. */
  introducedIds?: Set<string>;
}): string[] {
  const introduced = opts.introducedIds;
  return opts.item_ids.filter((id) => {
    const stage = opts.progress.get(id)?.stage ?? 1;
    if (stage >= ALREADY_LEARNED_STAGE) return false;
    if (introduced?.has(id)) return false;
    return true;
  });
}

export function pickMeaning(
  map: Record<string, string> | null | undefined,
  uiLang: string,
): string {
  if (!map) return '';
  const direct = (map[uiLang] ?? '').trim();
  if (direct) return direct;
  if (uiLang !== 'ar') {
    const ar = (map.ar ?? '').trim();
    if (ar) return ar;
  }
  for (const v of Object.values(map)) {
    const t = String(v ?? '').trim();
    if (t) return t;
  }
  return '';
}
