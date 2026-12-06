/**
 * Weight rows for official work-deck pool items (20 T2).
 * Same formula as core items; never for learner custom (status custom).
 */

import type { CoreItemKind, CoreItemPriority } from '@/lib/v2/generation/lesson/coreItems';
import type { CustomItemPos } from '@/lib/v2/decks/keys';
import { computeWeight } from './compute';
import {
  inPalavrasSet,
  lookupFreqRank,
  PALAVRAS_FALLBACK_RANK,
  type FreqRankMap,
} from './freq';
import type { ItemWeightRow } from './buildRows';

export type WorkPoolWeightInput = {
  id: string;
  tl: string;
  pos: CustomItemPos;
  priority: CoreItemPriority;
  survival?: boolean;
  status?: string;
  source?: string;
};

function kindFromPos(pos: CustomItemPos): CoreItemKind {
  if (pos === 'verb') return 'verb';
  if (pos === 'phrase') return 'phrase';
  return 'word';
}

/**
 * Build weight rows for official work-deck pool items.
 * Skips ids already covered by core rows. Learner custom (non-official) skipped.
 */
export function buildWorkDeckPoolWeightRows(opts: {
  items: WorkPoolWeightInput[];
  /** Core item ids that already have weight rows — skip. */
  coreIds: Set<string>;
  freqMap?: FreqRankMap;
  palavrasSet?: Set<string>;
  lang?: string;
}): ItemWeightRow[] {
  const freqMap = opts.freqMap ?? new Map();
  const palavrasSet = opts.palavrasSet ?? new Set<string>();
  const lang = opts.lang ?? 'pt-PT';
  const rows: ItemWeightRow[] = [];

  for (const item of opts.items) {
    if (opts.coreIds.has(item.id)) continue;
    // Only official pool (work_deck). Learner custom keeps fixed 30.
    if (item.status && item.status !== 'official') continue;
    if (item.source && item.source !== 'work_deck') continue;

    const priority = item.priority;
    const survival = Boolean(item.survival);
    let freq_rank = lookupFreqRank(item.tl, freqMap);
    const inPalavras = inPalavrasSet(item.tl, palavrasSet);
    let rankForPoints = freq_rank;
    if (rankForPoints == null && inPalavras) {
      rankForPoints = PALAVRAS_FALLBACK_RANK;
    }

    const kind = kindFromPos(item.pos);
    const reuse_count = 0;
    const { weight, weight_why } = computeWeight({
      priority,
      freq_rank: rankForPoints,
      reuse_count,
      survival,
      kind,
    });
    if (freq_rank == null && inPalavras) {
      weight_why.push('in-1000-palavras');
    }

    rows.push({
      item_id: item.id,
      lang,
      day: 0,
      tl: item.tl,
      kind,
      priority,
      survival,
      freq_rank,
      reuse_count,
      weight,
      weight_why,
      needs_review: freq_rank == null && !inPalavras,
    });
  }

  rows.sort(
    (a, b) =>
      b.weight - a.weight || a.item_id.localeCompare(b.item_id),
  );
  return rows;
}
