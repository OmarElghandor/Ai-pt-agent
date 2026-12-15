/**
 * Stable ids / refs for set values (never array index).
 * Numbers: `<set_id>#<n>` · Words: value id (authored or `<set_id>.<slug(tl)>`).
 */

export type SetValueLike = {
  tl: string;
  ar?: string;
  tl_f?: string;
  n?: number;
  id?: string;
  image?: unknown;
};

/** Slug for generated word-set value ids — stable across rebuilds. */
export function slugTl(tl: string): string {
  return tl
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_')
    .slice(0, 48) || 'value';
}

/** Word-set value id: authored id, else `<set_id>.<slug(tl)>`. */
export function wordSetValueId(
  setId: string,
  value: Pick<SetValueLike, 'tl' | 'id'>,
): string {
  if (typeof value.id === 'string' && value.id.trim()) return value.id.trim();
  return `${setId}.${slugTl(value.tl)}`;
}

/** Bank / flashcard id for a set value (picture-cards and words-set members). */
export function setValueCardId(
  set: { id: string; set_type?: string },
  value: Pick<SetValueLike, 'tl' | 'id' | 'n'>,
): string {
  if (typeof value.id === 'string' && value.id.trim()) return value.id.trim();
  if (set.set_type === 'number' && typeof value.n === 'number') {
    return `num.${value.n}`;
  }
  return wordSetValueId(set.id, value);
}

/** True when the set teaches each value as its own vocab-flow card. */
export function isCardsPresent(set: {
  present?: string | null;
}): boolean {
  return set.present === 'cards';
}

/** Stable ref for SRS / tests / audio. */
export function setValueRef(
  set: { id: string; set_type?: string },
  value: SetValueLike,
  index?: number,
): string {
  if (set.set_type === 'number' || typeof value.n === 'number') {
    const n = value.n;
    if (typeof n !== 'number' || !Number.isFinite(n)) {
      // Fallback only if authored number value lacks n (should not happen).
      return `${set.id}#${index ?? 0}`;
    }
    return `${set.id}#${n}`;
  }
  return wordSetValueId(set.id, value);
}

/** Parse `numbers.11_20#12` or any `<set_id>#<n>`. */
export function parseNumberSetValueRef(
  ref: string,
): { setId: string; n: number } | null {
  const m = /^([^#]+)#(-?\d+)$/.exec(ref.trim());
  if (!m) return null;
  return { setId: m[1]!, n: Number(m[2]) };
}

export function isSetValueCardId(id: string): boolean {
  // Generated: set.months.janeiro — at least set.<name>.<slug>
  if (/^set\.[^.]+\.[^.]+/.test(id)) return true;
  return false;
}
