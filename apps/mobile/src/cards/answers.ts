import type { CardRating } from '@a-z-talkie/shared';
import { postAnswerOrQueue } from '../offline/answerQueue';

function answerId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `ans_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function postCardReview(opts: {
  day: number;
  item_id: string;
  rating: CardRating;
  deck_id?: string;
  hint?: boolean;
  early_review?: boolean;
  target_lang?: string;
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
  return { queued: result.queued };
}
