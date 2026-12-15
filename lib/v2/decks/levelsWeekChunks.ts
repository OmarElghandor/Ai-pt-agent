/**
 * Pure browse helper: group path-ordered level decks into weeks of N.
 * Client-safe — do not import levelsTab / Mongo from here.
 */

export type LevelsWeekChunkDeck = {
  total: number;
  learned: number;
};

export type LevelsWeekChunk<T extends LevelsWeekChunkDeck = LevelsWeekChunkDeck> = {
  week: number;
  decks: T[];
  total: number;
  learned: number;
};

/** Browse UI: path-ordered decks in groups of `size` (default 6). */
export function chunkLevelsDecks<T extends LevelsWeekChunkDeck>(
  decks: readonly T[],
  size = 6,
): LevelsWeekChunk<T>[] {
  const n = Math.max(1, Math.floor(size));
  const chunks: LevelsWeekChunk<T>[] = [];
  for (let i = 0; i < decks.length; i += n) {
    const slice = decks.slice(i, i + n) as T[];
    let total = 0;
    let learned = 0;
    for (const d of slice) {
      total += d.total;
      learned += d.learned;
    }
    chunks.push({
      week: chunks.length + 1,
      decks: [...slice],
      total,
      learned,
    });
  }
  return chunks;
}
