import { extractPtOnly } from '@/lib/v2/chat/parsePtSpans';
import { lookupTopicWordImage } from './images';
import { normalizeTopicTl, type TopicWord } from './topicMap';
import { textContainsWord } from './facts';
import type { PlanWord, SessionCard, WordFact } from './types';

export async function cardsForReply(opts: {
  reply: string;
  planWords: PlanWord[];
  facts: WordFact[];
  lookup?: Parameters<typeof lookupTopicWordImage>[1];
}): Promise<{ cards: SessionCard[]; facts: WordFact[] }> {
  const pt = extractPtOnly(opts.reply) || opts.reply;
  const cards: SessionCard[] = [];
  let facts = opts.facts;

  for (const word of opts.planWords) {
    const fact = facts.find(
      (row) => normalizeTopicTl(row.tl) === normalizeTopicTl(word.tl),
    );
    if (fact?.shown) continue;
    if (!textContainsWord(pt, word.tl)) continue;
    const image = await lookupTopicWordImage(
      {
        tl: word.tl,
        meaning_ar: word.meaning_ar,
        concept_en: word.concept_en,
        kind: 'word',
      } satisfies TopicWord,
      opts.lookup,
    );
    cards.push({
      tl: word.tl,
      meaning_ar: word.meaning_ar,
      concept_en: word.concept_en,
      image_url: image.url,
    });
    facts = facts.map((row) =>
      normalizeTopicTl(row.tl) === normalizeTopicTl(word.tl)
        ? { ...row, shown: true }
        : row,
    );
  }

  return { cards, facts };
}
