/**
 * Resolves which cards a home week-deck tile shows for a lesson day (23 §5).
 * Today: situation deck (`day:{n}`) from countable items introduced that day.
 * Later: can switch to level sentence cards without changing home UI.
 */

export type LessonDayDeckCards = {
  /** Href target for the existing deck screen. */
  deck_id: string;
  /** Item ids that count on the tile bar. */
  item_ids: string[];
  total: number;
};

/**
 * Single entry point for home deck-tile card membership.
 * Home/summary must not query situation-deck listings directly — call this.
 */
export function lessonDayDeckCards(opts: {
  day: number;
  /** Countable item ids for this lesson day (already filtered). */
  itemIds: readonly string[];
}): LessonDayDeckCards {
  const item_ids = [...opts.itemIds];
  return {
    deck_id: `day:${opts.day}`,
    item_ids,
    total: item_ids.length,
  };
}
