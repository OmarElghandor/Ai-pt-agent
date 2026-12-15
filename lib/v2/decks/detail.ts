import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  V2CustomDeckModel,
  V2CustomItemModel,
  V2ItemStateModel,
  V2OfficialDeckModel,
  V2UserDeckModel,
} from '@/lib/v2/mongo/models';
import { itemProgress } from '@/lib/v2/progress/itemProgress';
import {
  getDeckDetail,
  hydrateCardFaces,
  type DeckDetail,
  type DeckItemRow,
} from './curriculum';
import { isCustomItemId } from './keys';
import { filterItemIdsByDeckGroup } from './session';

export async function getAnyDeckDetail(opts: {
  user_id: string;
  deckId: string;
  currentDay: number;
  /** Official/work deck group id — filters the listing. */
  group?: string;
}): Promise<DeckDetail | null> {
  if (
    opts.deckId.startsWith('custom:') ||
    opts.deckId.startsWith('official:') ||
    /^[a-f0-9]{24}$/i.test(opts.deckId)
  ) {
    return getUgCDeckDetail(opts);
  }
  return getDeckDetail(opts);
}

/** Pure: resolve group title from official deck groups meta. */
export function resolveDeckGroupTitle(
  groups: Array<{ id?: string; title_ar?: string }>,
  group: string,
): string | undefined {
  const g = group.trim();
  if (!g) return undefined;
  const meta = groups.find((row) => String(row?.id ?? '') === g);
  const title = meta?.title_ar?.trim();
  return title || undefined;
}

async function getUgCDeckDetail(opts: {
  user_id: string;
  deckId: string;
  currentDay: number;
  group?: string;
}): Promise<DeckDetail | null> {
  if (!mongoConfigured()) return null;
  await connectMongo();

  let kind: 'custom' | 'official' = 'custom';
  let id = opts.deckId;
  if (opts.deckId.startsWith('custom:')) {
    id = opts.deckId.slice('custom:'.length);
    kind = 'custom';
  } else if (opts.deckId.startsWith('official:')) {
    id = opts.deckId.slice('official:'.length);
    kind = 'official';
  }

  let title_tl = '';
  let title_ar = '';
  let item_ids: string[] = [];
  let officialDeckItems: Array<{
    item_id?: string;
    group?: string;
    tl?: string;
    sentences?: Array<{ tl?: string }>;
  }> = [];
  let groupsMeta: Array<{ id?: string; title_ar?: string }> = [];
  let added_count = 0;

  if (kind === 'custom') {
    const deck = await V2CustomDeckModel().findById(id).lean();
    if (!deck) return null;
    // Promoted decks leave من المتعلمين but owners/adders can still open
    title_tl = deck.title_tl;
    title_ar = deck.title_ar;
    item_ids = deck.item_ids ?? [];
    added_count = deck.added_count ?? 0;
  } else {
    const deck = await V2OfficialDeckModel().findById(id).lean();
    if (!deck || deck.status !== 'published') return null;
    title_tl = deck.title_tl;
    title_ar = deck.title_ar;
    item_ids = deck.item_ids ?? [];
    officialDeckItems = Array.isArray(deck.items)
      ? (deck.items as typeof officialDeckItems)
      : [];
    groupsMeta = Array.isArray(deck.groups)
      ? (deck.groups as typeof groupsMeta)
      : [];
  }

  const group =
    opts.group && kind === 'official' ? opts.group.trim() : undefined;
  if (group) {
    item_ids = filterItemIdsByDeckGroup(
      item_ids,
      officialDeckItems,
      group,
    );
  }

  /** Work-deck sentence cards: prefer first sentence over lemma for the list. */
  const sentenceTlById = new Map<string, string>();
  for (const entry of officialDeckItems) {
    const itemId = entry.item_id ? String(entry.item_id) : '';
    if (!itemId) continue;
    const first = entry.sentences?.[0]?.tl?.trim();
    if (first) sentenceTlById.set(itemId, first);
  }

  const [states, userDeck, customItems] = await Promise.all([
    V2ItemStateModel()
      .find({ user_id: opts.user_id, item_id: { $in: item_ids } })
      .lean(),
    V2UserDeckModel()
      .findOne({ user_id: opts.user_id, deck_id: id })
      .lean(),
    V2CustomItemModel()
      .find({ id: { $in: item_ids.filter(isCustomItemId) } })
      .lean(),
  ]);
  const stateById = new Map(
    states.map((s) => [String(s.item_id), s] as const),
  );
  const tlById = new Map(customItems.map((c) => [c.id, c.tl] as const));

  // Core (non-ugc) official items need lesson faces for display tl.
  const coreIds = item_ids.filter((item_id) => !isCustomItemId(item_id));
  if (coreIds.length > 0) {
    const faces = await hydrateCardFaces(coreIds, 999);
    for (const [item_id, face] of faces) {
      if (face.tl) tlById.set(item_id, face.tl);
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  const items: DeckItemRow[] = item_ids.map((item_id) => {
    const st = stateById.get(item_id);
    const learned = itemProgress(
      st
        ? {
            stage: (st as { stage?: number }).stage ?? 1,
            stage_at: (st as { stage_at?: string | null }).stage_at ?? null,
            card: (st as { card?: { dueAt?: string | null } }).card ?? null,
          }
        : null,
      'produce',
      today,
    ).learned;
    const sentenceTl = sentenceTlById.get(item_id);
    return {
      item_id,
      tl: sentenceTl || tlById.get(item_id) || item_id,
      type: sentenceTl ? 'phrase' : 'word',
      status: learned ? 'graduated' : st ? 'reviewing' : 'new',
    };
  });

  const graduated = items.filter((i) => i.status === 'graduated').length;
  const group_title_ar = group
    ? resolveDeckGroupTitle(groupsMeta, group)
    : undefined;

  return {
    id: `${kind}:${id}`,
    kind,
    title_tl,
    title_ar,
    total: items.length,
    today: items.length - graduated,
    graduated,
    items,
    added: Boolean(userDeck),
    added_count,
    reportable: kind === 'custom',
    ...(group ? { group, group_title_ar } : {}),
  };
}
