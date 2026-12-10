/**
 * Lazy flashcard TTS cache keys (21 §8.4).
 * Audio is per target language — keys include lang + item id + clip kind.
 */

export type FlashcardAudioPart = 'sentence' | 'word';

export function flashcardAudioKey(
  lang: string,
  itemId: string,
  part: FlashcardAudioPart,
): string {
  const l = lang.trim();
  const id = itemId.trim();
  return `audio.${l}.${id}.${part}`;
}

export function parseFlashcardAudioKey(
  key: string,
): { lang: string; item_id: string; part: FlashcardAudioPart } | null {
  const m = /^audio\.([^.]+)\.(.+)\.(sentence|word)$/.exec(key.trim());
  if (!m) return null;
  return { lang: m[1]!, item_id: m[2]!, part: m[3] as FlashcardAudioPart };
}