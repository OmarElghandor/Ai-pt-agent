import { imageKeyForConcept } from '@/lib/v2/decks/images';
import { readyMap } from '@/lib/v2/images/rehydrate';
import type { TopicMap, TopicWord } from './topicMap';
import { allTopicWords } from './topicMap';

export type TopicImageHit = {
  tl: string;
  concept_en: string;
  key: string;
  url: string | null;
};

export type TopicImageReport = {
  total: number;
  with_image: number;
  missing: TopicImageHit[];
  hits: TopicImageHit[];
};

type ReadyLookup = (
  keys: string[],
) => Promise<Map<string, { key: string; url: string }>>;

/** Lookup only. Never generates. */
export async function lookupTopicWordImage(
  word: TopicWord,
  lookup: ReadyLookup = readyMap,
): Promise<TopicImageHit> {
  const key = imageKeyForConcept(word.concept_en);
  const found = await lookup([key]);
  const link = found.get(key);
  return {
    tl: word.tl,
    concept_en: word.concept_en,
    key,
    url: link?.url ?? null,
  };
}

export async function reportTopicImages(
  map: TopicMap,
  lookup: ReadyLookup = readyMap,
): Promise<TopicImageReport> {
  const words = allTopicWords(map);
  const keys = words.map((word) => imageKeyForConcept(word.concept_en));
  const found = await lookup(keys);
  const hits: TopicImageHit[] = words.map((word) => {
    const key = imageKeyForConcept(word.concept_en);
    return {
      tl: word.tl,
      concept_en: word.concept_en,
      key,
      url: found.get(key)?.url ?? null,
    };
  });
  const missing = hits.filter((hit) => !hit.url);
  return {
    total: hits.length,
    with_image: hits.length - missing.length,
    missing,
    hits,
  };
}
