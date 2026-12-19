import {
  lessonItemImageUrl,
  type FindImageItem,
  type Rt,
  type RtSegment,
} from '@a-z-talkie/shared';

export type LessonItem = FindImageItem & {
  n?: number;
  tl_f?: string;
  media?: { image?: string | null } | null;
  set_type?: 'number' | 'words';
  values?: Array<{
    id?: string;
    tl?: string;
    ar?: string;
    n?: number;
    image?: { url?: string | null } | null;
  }>;
  teach_eg?: string[];
  note_eg?: string;
  slots?: Array<{
    tl?: string;
    kind?: string;
    name_eg?: string;
    group?: string;
  }>;
  examples?: string[];
};

export type LessonPage = {
  id: string;
  preset?: string;
  role?: string;
  story_id?: string;
  pill?: string;
  title?: Rt;
  subtitle?: Rt;
  explain?: Rt;
  quiz?: string[];
  check?: string[];
  blocks?: LessonBlock[];
  controls?: Array<{
    id: string;
    type: string;
    options?: string[];
    tips?: Rt[];
  }>;
};

export type LessonBlock = {
  id: string;
  type: string;
  text?: Rt;
  title?: Rt;
  body?: Rt;
  kind?: string;
  items?: Array<string | { ref: string }>;
  pattern?: string;
  examples?: string[];
  cols?: Array<{ label?: Rt }>;
  rows?: Array<{ label?: Rt }>;
  cells?: Array<Array<{ ref: string } | Rt>>;
  pairs?: Array<{ left: string; right: string; note?: Rt }>;
  lines?: Array<{ speaker?: string; tl?: string; ar?: string } | string>;
};

export type LessonQuestion = {
  id: string;
  type?: string;
  skill?: string;
  prompt?: unknown;
  options?: unknown[];
  answer?: unknown;
  accepted?: unknown;
  near_miss?: unknown;
  hint?: unknown;
  tiles?: unknown;
  tests?: unknown;
  feedback_eg?: unknown;
  why_wrong_eg?: unknown;
  use?: string;
};

export type LessonPackView = {
  lesson?: {
    situation?: { tl?: string; eg?: string };
    story_id?: string;
    target_lang?: string;
  };
  items: LessonItem[];
  pages: LessonPage[];
  questions: LessonQuestion[];
};

export type StoryView = {
  id?: string;
  version?: number;
  cast?: Array<{ id: string; name: string; role?: string }>;
  image?: { url?: string | null } | null;
  lines: Array<{
    speaker: string;
    tl: string;
    ar?: string | null;
    audio?: { normal?: string | null; slow?: string | null } | null;
  }>;
};

export function asPack(pack: unknown): LessonPackView {
  const rec = pack && typeof pack === 'object' ? (pack as Record<string, unknown>) : {};
  return {
    lesson:
      rec.lesson && typeof rec.lesson === 'object'
        ? (rec.lesson as LessonPackView['lesson'])
        : undefined,
    items: Array.isArray(rec.items) ? (rec.items as LessonItem[]) : [],
    pages: Array.isArray(rec.pages) ? (rec.pages as LessonPage[]) : [],
    questions: Array.isArray(rec.questions)
      ? (rec.questions as LessonQuestion[])
      : [],
  };
}

export function asStory(story: unknown): StoryView | null {
  if (!story || typeof story !== 'object') return null;
  const rec = story as Record<string, unknown>;
  const lines = Array.isArray(rec.lines) ? rec.lines : [];
  return {
    id: typeof rec.id === 'string' ? rec.id : undefined,
    version: typeof rec.version === 'number' ? rec.version : undefined,
    cast: Array.isArray(rec.cast)
      ? (rec.cast as StoryView['cast'])
      : undefined,
    image:
      rec.image && typeof rec.image === 'object'
        ? (rec.image as StoryView['image'])
        : null,
    lines: lines as StoryView['lines'],
  };
}

export function itemById(
  items: readonly LessonItem[],
  id: string | undefined,
): LessonItem | null {
  if (!id) return null;
  return items.find((item) => item.id === id) ?? null;
}

export function itemTl(item: LessonItem | null | undefined): string {
  return item && typeof item.tl === 'string' ? item.tl : '';
}

export function itemAr(item: LessonItem | null | undefined): string {
  return item && typeof item.ar === 'string' ? item.ar : '';
}

export function itemImage(item: LessonItem | null | undefined): string | null {
  return lessonItemImageUrl(item);
}

/** Spoken TL for an item id, `setId#n`, or a word-set value id. */
export function itemSpeech(
  items: readonly LessonItem[],
  ref: string | undefined,
): string {
  if (!ref) return '';
  const hashed = /^([^#]+)#(-?\d+)$/.exec(ref.trim());
  if (hashed) {
    const set = itemById(items, hashed[1]);
    const n = Number(hashed[2]);
    const value = set?.values?.find((entry) => entry.n === n);
    return value?.tl ?? '';
  }
  const direct = itemById(items, ref);
  if (direct) return itemTl(direct);
  for (const item of items) {
    if (item.type !== 'set' || !item.values) continue;
    const hit = item.values.find((value) => value.id === ref);
    if (hit?.tl) return hit.tl;
  }
  return '';
}

export function asRt(value: unknown): Rt | null {
  if (!Array.isArray(value) || !value.length) return null;
  const segs = value.filter(
    (seg): seg is RtSegment =>
      Boolean(seg) &&
      typeof seg === 'object' &&
      typeof (seg as RtSegment).text === 'string',
  );
  return segs.length ? segs : null;
}

export function plainText(value: unknown): string {
  if (typeof value === 'string') return value;
  const rt = asRt(value);
  if (rt) return rt.map((s) => s.text).join('');
  return '';
}

export function speakerName(
  speaker: string,
  cast: StoryView['cast'],
): string {
  const hit = cast?.find((c) => c.id === speaker);
  if (hit?.name) return hit.name;
  if (speaker === 'learner') return '';
  return speaker;
}

export function isLearnerSpeaker(
  speaker: string,
  cast: StoryView['cast'],
): boolean {
  if (speaker === 'learner') return true;
  return cast?.some((c) => c.id === speaker && c.role === 'learner') ?? false;
}
