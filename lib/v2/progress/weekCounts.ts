/**
 * Week studied/mastered counts (23-weekly-home §3, §6).
 * Pure helpers — no DB. Summary wires indexed item_state reads.
 */

import { NO_CARD_LEMMAS, SET_ITEM_IDS } from '@/lib/v2/content/flashcards';
import { isCustomItemId } from '@/lib/v2/decks/keys';
import type { CoreItem } from '@/lib/v2/generation/lesson/coreItems';
import { storySceneKey } from '@/lib/v2/images/keys';
import type { LearnerPathStatus } from '@/lib/v2/progress/learnerPath';
import { lessonDayDeckCards } from '@/lib/v2/progress/lessonDayDeckCards';
import type { CurriculumWeek } from '@/lib/v2/progress/weeks';
import { weekOfDay } from '@/lib/v2/progress/weeks';

export type ItemTarget = 'produce' | 'understand';

export type WeekItemState = {
  item_id: string;
  stage: number;
  stage_at: string | null;
};

export type WeekDayDeckStatus = 'locked' | 'open' | 'in_progress' | 'completed';

export type WeekDayDeckSummary = {
  day: number;
  /** Study-order number for «Dia N» badges. */
  seq: number;
  status: WeekDayDeckStatus;
  deck_id: string;
  deck_total: number;
  deck_studied: number;
  deck_mastered: number;
  title_tl: string;
  title_ar: string;
  image_key: string;
  is_story: boolean;
  is_light: boolean;
};

export type WeekProgressSummary = {
  number: number;
  first: number;
  last: number;
  first_seq: number;
  last_seq: number;
  length: number;
  /** Lesson days only (usually 6). */
  lesson_count: number;
  lesson_days: number[];
  story_day: number | null;
  light_day: number | null;
  total: number;
  studied: number;
  mastered: number;
  has_verbs: boolean;
  days: WeekDayDeckSummary[];
};

export type NextWeekSummary = {
  number: number;
  first: number;
  first_seq: number;
  opens_after_day: number;
  /** Seq of the day after which this week opens (for «بيفتح بعد Dia N»). */
  opens_after_seq: number;
  days: Array<{
    day: number;
    seq: number;
    title_tl: string;
    title_ar: string;
    is_story: boolean;
    is_light: boolean;
  }>;
};

export type WeekReviewStatus =
  | 'locked'
  | 'ready'
  | 'in_progress'
  | 'done';

export type WeekReviewSummary = {
  status: WeekReviewStatus;
  week: number;
  opens_after_day: number | null;
  /** Seq of the gate day — use for «Dia N» labels. */
  opens_after_seq: number | null;
  rounds_done: number;
  rounds_total: number;
  done_at: string | null;
};

export type WeeksSummaryBlock = {
  current_week: {
    number: number;
    first: number;
    last: number;
    first_seq: number;
    last_seq: number;
    length: number;
    lesson_count: number;
    story_day: number | null;
    light_day: number | null;
  } | null;
  weeks: WeekProgressSummary[];
  next_week: NextWeekSummary | null;
  week_review: WeekReviewSummary | null;
  /** Coach daily review hidden when weekly was started today. */
  replaces_daily?: boolean;
};

const LEARNED_HOLD_DAYS = 21;

/** Local-date difference in whole days (YYYY-MM-DD). */
export function localDateDiffDays(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.floor((b - a) / 86_400_000);
}

export function isItemStudied(stage: number): boolean {
  return stage >= 2;
}

/**
 * Mastered per 17 §8.3:
 * produce → stage 4; understand → stage 2 held ≥ 21 days.
 */
export function isItemMastered(opts: {
  stage: number;
  stage_at: string | null;
  target: ItemTarget;
  todayLocalDate: string;
}): boolean {
  if (opts.target === 'understand') {
    if (opts.stage < 2 || !opts.stage_at) return false;
    return localDateDiffDays(opts.stage_at, opts.todayLocalDate) >= LEARNED_HOLD_DAYS;
  }
  return opts.stage >= 4;
}

/** Core items that count toward a week's word totals (cards only). */
export function isWeekCountableCoreItem(item: CoreItem): boolean {
  if (isCustomItemId(item.id)) return false;
  if (item.id.startsWith('level.') || item.id.startsWith('vocab.')) return false;
  if (SET_ITEM_IDS.has(item.id) || item.id.startsWith('word.numbers_')) {
    return false;
  }
  if (item.kind === 'pattern' || item.kind === 'set') return false;
  if (item.kind !== 'word' && item.kind !== 'phrase' && item.kind !== 'verb') {
    return false;
  }
  const lemma = item.tl
    .normalize('NFC')
    .toLowerCase()
    .replace(/^(o|a|os|as|um|uma)\s+/i, '')
    .trim();
  if (NO_CARD_LEMMAS.has(lemma)) return false;
  return true;
}

export function countItemsProgress(
  itemIds: string[],
  stateById: Map<string, WeekItemState>,
  targetById: Map<string, ItemTarget> | Record<string, ItemTarget>,
  todayLocalDate: string,
): { total: number; studied: number; mastered: number } {
  const targetMap =
    targetById instanceof Map
      ? targetById
      : new Map(Object.entries(targetById));

  let studied = 0;
  let mastered = 0;
  for (const id of itemIds) {
    const st = stateById.get(id);
    const stage = st?.stage ?? 1;
    const stage_at = st?.stage_at ?? null;
    const target = targetMap.get(id) ?? 'produce';
    if (isItemStudied(stage)) studied += 1;
    if (
      isItemMastered({ stage, stage_at, target, todayLocalDate })
    ) {
      mastered += 1;
    }
  }
  // Mastered ⊆ studied (understand at stage 2+21 is studied; produce stage 4 is).
  if (mastered > studied) mastered = studied;
  return { total: itemIds.length, studied, mastered };
}

export function mapLearnerStatusToDeckStatus(
  status: LearnerPathStatus | string,
): WeekDayDeckStatus {
  if (status === 'completed') return 'completed';
  if (status === 'in_progress') return 'in_progress';
  if (status === 'available') return 'open';
  return 'locked';
}

export type DayMetaForWeeks = {
  day: number;
  seq?: number;
  title_tl: string;
  title_ar: string;
  is_story: boolean;
  is_light?: boolean;
  learner_status: LearnerPathStatus | string;
};

/**
 * Items introduced on a specific day (first appearance), countable only.
 */
export function countableItemsByIntroducedDay(
  coreDays: Array<{ day: number; is_story?: boolean; core_items: CoreItem[] }>,
): Map<number, string[]> {
  const intro = new Map<string, number>();
  const byDay = new Map<number, string[]>();
  for (const d of coreDays) {
    if (d.is_story) continue;
    for (const item of d.core_items ?? []) {
      if (!isWeekCountableCoreItem(item)) continue;
      if (intro.has(item.id)) continue;
      intro.set(item.id, d.day);
      const list = byDay.get(d.day) ?? [];
      list.push(item.id);
      byDay.set(d.day, list);
    }
  }
  return byDay;
}

export function buildWeekProgress(opts: {
  week: CurriculumWeek;
  dayMeta: DayMetaForWeeks[];
  itemsByDay: Map<number, string[]>;
  stateById: Map<string, WeekItemState>;
  targetById?: Map<string, ItemTarget> | Record<string, ItemTarget>;
  todayLocalDate: string;
  targetLang?: string;
}): WeekProgressSummary {
  const targetById = opts.targetById ?? new Map();
  const lang = opts.targetLang ?? 'pt-PT';
  const lessonDays =
    opts.week.lesson_days.length > 0
      ? opts.week.lesson_days
      : opts.week.days.filter((day) => {
          const meta = opts.dayMeta.find((d) => d.day === day);
          return meta ? !meta.is_story : true;
        });
  const lessonDaySet = new Set(lessonDays);

  const weekItemIds: string[] = [];
  const seen = new Set<string>();
  for (const day of lessonDays) {
    for (const id of opts.itemsByDay.get(day) ?? []) {
      if (seen.has(id)) continue;
      seen.add(id);
      weekItemIds.push(id);
    }
  }

  const counts = countItemsProgress(
    weekItemIds,
    opts.stateById,
    targetById,
    opts.todayLocalDate,
  );

  const has_verbs = weekItemIds.some((id) => id.startsWith('verb.'));

  const days: WeekDayDeckSummary[] = opts.week.days.map((day, i) => {
    const meta = opts.dayMeta.find((d) => d.day === day);
    const is_story = Boolean(meta?.is_story);
    const is_light = Boolean(meta?.is_light);
    const isLesson = lessonDaySet.has(day);
    const dayIds = isLesson ? (opts.itemsByDay.get(day) ?? []) : [];
    const deck = lessonDayDeckCards({ day, itemIds: dayIds });
    const deckCounts = countItemsProgress(
      deck.item_ids,
      opts.stateById,
      targetById,
      opts.todayLocalDate,
    );
    const seq =
      meta?.seq ??
      opts.week.seqs[i] ??
      day;
    return {
      day,
      seq,
      status: mapLearnerStatusToDeckStatus(meta?.learner_status ?? 'locked'),
      deck_id: deck.deck_id,
      deck_total: deckCounts.total,
      deck_studied: deckCounts.studied,
      deck_mastered: deckCounts.mastered,
      title_tl: meta?.title_tl ?? `Dia ${seq}`,
      title_ar: meta?.title_ar ?? '',
      image_key: storySceneKey(day, lang),
      is_story,
      is_light,
    };
  });

  return {
    number: opts.week.number,
    first: opts.week.first,
    last: opts.week.last,
    first_seq: opts.week.first_seq,
    last_seq: opts.week.last_seq,
    length: opts.week.length,
    lesson_count: opts.week.lesson_count,
    lesson_days: [...opts.week.lesson_days],
    story_day: opts.week.story_day,
    light_day: opts.week.light_day,
    total: counts.total,
    studied: counts.studied,
    mastered: counts.mastered,
    has_verbs,
    days,
  };
}

/** Last lesson day before the story day (weekly review unlock gate). */
export function lastLessonDayBeforeStory(week: CurriculumWeek): number | null {
  if (week.lesson_days.length) {
    return week.lesson_days[week.lesson_days.length - 1]!;
  }
  if (week.story_day == null) {
    const last = week.days[week.days.length - 1];
    return last ?? null;
  }
  const lessons = week.days.filter((d) => d !== week.story_day);
  return lessons.length ? lessons[lessons.length - 1]! : null;
}

export function weekReviewOpensAfter(
  week: CurriculumWeek,
  completedDays: ReadonlySet<number> | readonly number[],
): { open: boolean; opens_after_day: number | null } {
  const gate = lastLessonDayBeforeStory(week);
  if (gate == null) return { open: false, opens_after_day: null };
  const set =
    completedDays instanceof Set
      ? completedDays
      : new Set(completedDays);
  return { open: set.has(gate), opens_after_day: gate };
}

export function buildWeeksSummaryBlock(opts: {
  weeks: CurriculumWeek[];
  currentDay: number | null;
  dayMeta: DayMetaForWeeks[];
  itemsByDay: Map<number, string[]>;
  stateById: Map<string, WeekItemState>;
  targetById?: Map<string, ItemTarget> | Record<string, ItemTarget>;
  todayLocalDate: string;
  completedDays: ReadonlySet<number> | readonly number[];
  targetLang?: string;
  weekReview?: {
    status?: WeekReviewStatus;
    rounds_done?: number;
    rounds_total?: number;
    done_at?: string | null;
  } | null;
}): WeeksSummaryBlock {
  const current =
    opts.currentDay != null
      ? weekOfDay(opts.weeks, opts.currentDay)
      : opts.weeks[0] ?? null;

  if (!current) {
    return {
      current_week: null,
      weeks: [],
      next_week: null,
      week_review: null,
    };
  }

  const pastAndCurrent = opts.weeks.filter((w) => w.number <= current.number);
  const weeks = pastAndCurrent.map((w) =>
    buildWeekProgress({
      week: w,
      dayMeta: opts.dayMeta,
      itemsByDay: opts.itemsByDay,
      stateById: opts.stateById,
      targetById: opts.targetById,
      todayLocalDate: opts.todayLocalDate,
      targetLang: opts.targetLang,
    }),
  );

  const next = opts.weeks.find((w) => w.number === current.number + 1) ?? null;
  const next_week: NextWeekSummary | null = next
    ? {
        number: next.number,
        first: next.first,
        first_seq: next.first_seq,
        opens_after_day: current.last,
        opens_after_seq: current.last_seq,
        days: next.days.map((day, i) => {
          const meta = opts.dayMeta.find((d) => d.day === day);
          const seq = meta?.seq ?? next.seqs[i] ?? day;
          return {
            day,
            seq,
            title_tl: meta?.title_tl ?? `Dia ${seq}`,
            title_ar: meta?.title_ar ?? '',
            is_story: Boolean(meta?.is_story),
            is_light: Boolean(meta?.is_light),
          };
        }),
      }
    : null;

  const gate = weekReviewOpensAfter(current, opts.completedDays);
  let reviewStatus: WeekReviewStatus = gate.open ? 'ready' : 'locked';
  if (opts.weekReview?.status === 'done') reviewStatus = 'done';
  else if (opts.weekReview?.status === 'in_progress') {
    reviewStatus = 'in_progress';
  } else if (opts.weekReview?.status === 'ready' && gate.open) {
    reviewStatus = 'ready';
  }

  const gateSeq =
    gate.opens_after_day != null
      ? (opts.dayMeta.find((d) => d.day === gate.opens_after_day)?.seq ??
        current.seqs[current.days.indexOf(gate.opens_after_day)] ??
        gate.opens_after_day)
      : null;

  const week_review: WeekReviewSummary = {
    status: reviewStatus,
    week: current.number,
    opens_after_day: gate.opens_after_day,
    opens_after_seq: gateSeq,
    rounds_done: opts.weekReview?.rounds_done ?? 0,
    rounds_total: opts.weekReview?.rounds_total ?? 3,
    done_at: opts.weekReview?.done_at ?? null,
  };

  return {
    current_week: {
      number: current.number,
      first: current.first,
      last: current.last,
      first_seq: current.first_seq,
      last_seq: current.last_seq,
      length: current.length,
      lesson_count: current.lesson_count,
      story_day: current.story_day,
      light_day: current.light_day,
    },
    weeks,
    next_week,
    week_review,
  };
}
