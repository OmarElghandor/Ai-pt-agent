import type { LessonPack } from '@/lib/v2/content/lesson';
import type { ConvoItemSurface } from '@/lib/v2/convo/pack/schema';
import { getDaySpec, listDaySpecs } from '@/lib/v2/generation/lesson/daySpec';

/** Build tl surfaces for convo validation from lesson + core-items (incl. recycle). */
export function surfacesForDay(
  day: number,
  lesson: LessonPack,
): ConvoItemSurface[] {
  const byId = new Map<string, ConvoItemSurface>();
  for (const item of lesson.items ?? []) {
    if ('tl' in item && typeof item.tl === 'string') {
      byId.set(item.id, {
        id: item.id,
        tl: item.tl,
        ar: 'ar' in item && typeof item.ar === 'string' ? item.ar : undefined,
      });
    }
  }
  // Prior days + today from day specs.
  for (const spec of listDaySpecs('pt-PT')) {
    if (spec.day > day) continue;
    for (const c of spec.items) {
      if (!byId.has(c.id) && c.tl) {
        byId.set(c.id, { id: c.id, tl: c.tl });
      }
    }
  }
  const today = getDaySpec('pt-PT', day);
  for (const c of today.items) {
    if (!byId.has(c.id) && c.tl) {
      byId.set(c.id, { id: c.id, tl: c.tl });
    }
  }
  return [...byId.values()];
}
