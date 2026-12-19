export type LessonItemImageSource = {
  type?: string;
  image?: { url?: string | null } | null;
  media?: { image?: string | null } | null;
};

export type LessonImageAspect = '1:1' | '4:3';

/** Phrase cards are 4:3; words and other items are 1:1. */
export function lessonItemImageAspect(
  item: LessonItemImageSource | null | undefined,
): LessonImageAspect {
  return item?.type === 'phrase' ? '4:3' : '1:1';
}

/** Ready picture url: `image.url`, else an http `media.image`. */
export function lessonItemImageUrl(
  item: LessonItemImageSource | null | undefined,
): string | null {
  if (!item) return null;
  const fromImage = item.image?.url;
  if (typeof fromImage === 'string' && fromImage.trim()) return fromImage.trim();
  const media = item.media?.image;
  if (typeof media === 'string' && media.startsWith('http')) return media;
  return null;
}
