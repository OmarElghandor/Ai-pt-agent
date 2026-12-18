import {
  listLatestLessonSummaries,
  listPublishedLessonSummaries,
} from '@/lib/v2/content/getPublishedLesson';
import { loadPlan } from '@/lib/v2/generation/lesson/plan';

export type PathDayStatus = 'published' | 'draft' | 'reviewed' | 'locked';

export type PathDayRow = {
  day: number;
  seq: number;
  week: number;
  title_tl: string;
  title_ar: string;
  situation_eg: string;
  situation_tl?: string;
  is_story: boolean;
  is_light?: boolean;
  is_test?: boolean;
  status: PathDayStatus;
  version?: number;
  href: string | null;
};

export type PathPayload = {
  days: PathDayRow[];
  target_lang: string;
  dev: boolean;
};

export type PathWeekPayload = {
  week: number;
  days: PathDayRow[];
  /** First unlocked day that is still the focus stop (SSR: first unlocked). */
  currentDay: number | null;
  unlockedCount: number;
};

/** Days belonging to one curriculum week, in seq order. */
export function weekDays(days: PathDayRow[], week: number): PathDayRow[] {
  return days
    .filter((d) => d.week === week)
    .sort((a, b) => a.seq - b.seq || a.day - b.day);
}

/**
 * Current week = week of the first unlocked day; if every unlocked day is past
 * the last unlocked week's end, use the latest unlocked week; if none unlocked, week 1.
 */
export function resolveCurrentWeek(days: PathDayRow[]): number {
  const unlocked = days.filter((d) => d.status !== 'locked');
  if (!unlocked.length) {
    return days[0]?.week ?? 1;
  }
  const firstUnlocked = unlocked.reduce((a, b) =>
    a.seq <= b.seq ? a : b,
  );
  return firstUnlocked.week;
}

/** First unlocked day in the week (SSR current stop), by seq. */
export function resolveCurrentDay(weekRows: PathDayRow[]): number | null {
  const unlocked = weekRows.filter((d) => d.status !== 'locked' && d.href);
  if (!unlocked.length) return null;
  return unlocked.reduce((a, b) => (a.seq <= b.seq ? a : b)).day;
}

export function buildWeekPathPayload(days: PathDayRow[]): PathWeekPayload {
  const week = resolveCurrentWeek(days);
  const rows = weekDays(days, week);
  return {
    week,
    days: rows,
    currentDay: resolveCurrentDay(rows),
    unlockedCount: rows.filter((d) => d.status !== 'locked').length,
  };
}

/**
 * Merge curriculum plan with Mongo lesson status for the path home list.
 * Any day with a lesson document unlocks (published preferred; else latest draft/reviewed).
 */
export async function buildPathPayload(opts?: {
  targetLang?: string;
  dev?: boolean;
}): Promise<PathPayload> {
  const target_lang = opts?.targetLang ?? 'pt-PT';
  const dev = Boolean(opts?.dev);
  const plan = loadPlan();

  const [published, latest] = await Promise.all([
    listPublishedLessonSummaries(target_lang),
    listLatestLessonSummaries(target_lang),
  ]);
  const publishedByDay = new Map(published.map((s) => [s.day, s]));
  const latestByDay = new Map(latest.map((s) => [s.day, s]));

  const days: PathDayRow[] = plan.days.map((d) => {
    if (d.is_light) {
      return {
        day: d.day,
        seq: d.seq,
        week: d.week,
        title_tl: d.title_tl,
        title_ar: d.title_ar,
        situation_eg: d.situation_eg,
        situation_tl: d.generation?.situation_tl,
        is_story: false,
        is_light: true,
        is_test: false,
        status: 'published',
        href: '/path',
      };
    }

    const pub = publishedByDay.get(d.day);
    const row = pub ?? latestByDay.get(d.day);
    const situation_tl =
      row?.situation?.tl ?? d.generation?.situation_tl;

    if (row) {
      const status: PathDayStatus =
        row.status === 'published'
          ? 'published'
          : row.status === 'reviewed'
            ? 'reviewed'
            : 'draft';
      return {
        day: d.day,
        seq: d.seq,
        week: d.week,
        title_tl: d.title_tl,
        title_ar: d.title_ar,
        situation_eg: row.situation?.eg ?? d.situation_eg,
        situation_tl,
        is_story: d.is_story,
        is_light: false,
        is_test: Boolean(d.is_test),
        status,
        version: row.version,
        href: `/day/${d.day}/chat`,
      };
    }

    return {
      day: d.day,
      seq: d.seq,
      week: d.week,
      title_tl: d.title_tl,
      title_ar: d.title_ar,
      situation_eg: d.situation_eg,
      situation_tl: d.generation?.situation_tl,
      is_story: d.is_story,
      is_light: false,
      is_test: Boolean(d.is_test),
      status: 'locked',
      href: null,
    };
  });

  return { days, target_lang, dev };
}
