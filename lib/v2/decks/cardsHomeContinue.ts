/**
 * «كمّل من حيث وقفت» + last deck chips (21 §6.5).
 */

import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  V2CustomDeckModel,
  V2OfficialDeckModel,
  V2ItemStateModel,
  V2UserDeckModel,
} from '@/lib/v2/mongo/models';
import { getAuthDb } from '@/lib/v2/auth/getAuthDb';
import { findV2UserDoc } from '@/lib/v2/auth/v2UserDoc';
import { normalizePractice, type V2User } from '@/lib/v2/auth/types';
import { itemProgress } from '@/lib/v2/progress/itemProgress';
import { userLocalDate } from '@/lib/v2/progress/userLocalDate';

export type CardsContinueChip = {
  deck_id: string;
  deck_ref: string;
  title_ar: string;
  title_tl: string;
  learned: number;
  total: number;
  mode: 'study' | 'browse';
  mode_label: string;
};

export type CardsHomeContinue = {
  pinned: CardsContinueChip | null;
  chips: CardsContinueChip[];
};

function stageOf(doc: Record<string, unknown> | undefined): number {
  if (!doc) return 1;
  const n = Number(doc.stage ?? 1);
  return [1, 2, 3, 4].includes(n) ? n : 1;
}

function deckRefFor(kind: string, bareId: string): string {
  if (kind === 'official') return `official:${bareId}`;
  if (kind === 'situation') return bareId;
  return kind === 'custom' ? `custom:${bareId}` : `official:${bareId}`;
}

function modeLabel(mode: 'study' | 'browse'): string {
  return mode === 'study' ? 'ذاكر' : 'تصفّح';
}

export async function buildCardsHomeContinue(opts: {
  userId: string;
  local_date: string;
}): Promise<CardsHomeContinue> {
  const empty: CardsHomeContinue = { pinned: null, chips: [] };
  if (!mongoConfigured()) return empty;
  await connectMongo();

  let practice: V2User['practice'] | null = null;
  try {
    const db = await getAuthDb();
    const userDoc = await findV2UserDoc(db, opts.userId);
    practice = normalizePractice(userDoc?.practice, {
      local_date: opts.local_date,
    });
  } catch {
    return empty;
  }

  const last = Array.isArray(practice?.last_decks) ? practice!.last_decks! : [];
  if (last.length === 0) return empty;

  const userDecks = await V2UserDeckModel()
    .find({ user_id: opts.userId, deck_id: { $in: last.map((c) => c.deck_id) } })
    .select({ deck_id: 1, deck_kind: 1 })
    .lean();
  const kindById = new Map(
    userDecks.map((d) => [String(d.deck_id), String(d.deck_kind ?? 'official')]),
  );

  const chips: CardsContinueChip[] = [];

  for (const entry of last.slice(0, 3)) {
    const bareId = String(entry.deck_id ?? '').trim();
    if (!bareId) continue;
    const kind = kindById.get(bareId) ?? 'official';
    let title_tl = '';
    let title_ar = '';
    let item_ids: string[] = [];

    if (kind === 'custom') {
      const deck = await V2CustomDeckModel().findById(bareId).lean();
      if (!deck) continue;
      title_tl = String(deck.title_tl ?? '');
      title_ar = String(deck.title_ar ?? '');
      item_ids = (deck.item_ids ?? []).map(String);
    } else {
      const deck = await V2OfficialDeckModel().findById(bareId).lean();
      if (!deck) continue;
      title_tl = String(deck.title_tl ?? '');
      title_ar = String(deck.title_ar ?? '');
      item_ids = (deck.item_ids ?? []).map(String);
    }

    let learned = 0;
    if (item_ids.length) {
      const today = userLocalDate('Africa/Cairo');
      const states = await V2ItemStateModel()
        .find({ user_id: opts.userId, item_id: { $in: item_ids } })
        .select({ item_id: 1, stage: 1, stage_at: 1, 'card.dueAt': 1 })
        .lean();
      for (const st of states) {
        const rec = st as Record<string, unknown>;
        if (
          itemProgress(
            {
              stage: stageOf(rec),
              stage_at: (rec.stage_at as string | null) ?? null,
              card: (rec.card as { dueAt?: string | null }) ?? null,
            },
            'produce',
            today,
          ).studied
        ) {
          learned += 1;
        }
      }
    }

    const mode = entry.mode === 'browse' ? 'browse' : 'study';
    chips.push({
      deck_id: bareId,
      deck_ref: deckRefFor(kind, bareId),
      title_ar: title_ar || title_tl || bareId,
      title_tl,
      learned,
      total: item_ids.length,
      mode,
      mode_label: modeLabel(mode),
    });
  }

  return {
    pinned: chips[0] ?? null,
    chips,
  };
}