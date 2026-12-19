import type { CardRating } from '@a-z-talkie/shared';
import * as Crypto from 'expo-crypto';
import { postAnswerOrQueue } from '../offline/answerQueue';
import { apiFetch } from '../lib/api';

function answerId(): string {
  return Crypto.randomUUID();
}

export async function postCardReview(opts: {
  day: number;
  item_id: string;
  rating: CardRating;
  deck_id?: string;
  hint?: boolean;
  early_review?: boolean;
  target_lang?: string;
  /** Daily curriculum session also closes the morning/evening slot. */
  daily?: boolean;
}): Promise<{ queued?: boolean }> {
  const result = await postAnswerOrQueue({
    kind: 'card_review',
    answer_id: answerId(),
    day: opts.day,
    item_id: opts.item_id,
    rating: opts.rating,
    deck_id: opts.deck_id,
    hint: opts.hint === true,
    early_review: opts.early_review === true,
    target_lang: opts.target_lang ?? 'pt-PT',
  });
  if (opts.daily) {
    const res = await apiFetch(
      `/api/v2/cards/${encodeURIComponent(opts.item_id)}/review`,
      {
        method: 'POST',
        body: JSON.stringify({ rating: opts.rating }),
      },
    );
    if (!res.ok) throw new Error(`card_review_${res.status}`);
  }
  return { queued: result.queued };
}
