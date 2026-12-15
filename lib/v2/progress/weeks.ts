/**
 * Curriculum weeks from the plan (23-weekly-home §2).
 * Weeks come from each day's `week` field; days ordered by `seq`.
 */

export type PlanDayForWeeks = {
  day: number;
  seq?: number;
  week?: number;
  /** Story / weekly day that closes the week. */
  is_story: boolean;
  /** Light / no-deck day — kept on the calendar week, excluded from lesson_days. */
  is_light?: boolean;
  is_test?: boolean;
};

export type CurriculumWeek = {
  number: number;
  /** Day ids in seq order. */
  days: number[];
  /** Seq numbers in the same order as `days`. */
  seqs: number[];
  /** Lesson days only (excludes story / light / test). Target: 6 per week. */
  lesson_days: number[];
  first: number;
  last: number;
  /** First / last seq in the week (for «Dia N–M» chips). */
  first_seq: number;
  last_seq: number;
  /** Total calendar days in the week buffer (incl. story/light). */
  length: number;
  /** Count of lesson days — use for chips (usually 6). */
  lesson_count: number;
  /** Story day that ends the week; null if light-only close or mid-plan. */
  story_day: number | null;
  /** Light day (may or may not also be a story). */
  light_day: number | null;
};

function seqOf(d: PlanDayForWeeks): number {
  return typeof d.seq === 'number' && Number.isFinite(d.seq) ? d.seq : d.day;
}

/**
 * Build weeks from plan days.
 * Prefer grouping by `week` field; fall back to story/light flush for old fixtures.
 */
export function weeksFromPlan(planDays: PlanDayForWeeks[]): CurriculumWeek[] {
  const sorted = [...planDays]
    .filter((d) => Number.isFinite(d.day) && d.day >= 1)
    .sort((a, b) => seqOf(a) - seqOf(b) || a.day - b.day);

  if (!sorted.length) return [];

  const hasWeekField = sorted.every(
    (d) => typeof d.week === 'number' && Number.isFinite(d.week),
  );

  if (hasWeekField) {
    return weeksFromWeekField(sorted);
  }
  return weeksFromStoryFlush(sorted);
}

function toCurriculumWeek(
  weekNum: number,
  buf: PlanDayForWeeks[],
): CurriculumWeek {
  const days = buf.map((d) => d.day);
  const seqs = buf.map((d) => seqOf(d));
  const story = buf.find((d) => d.is_story)?.day ?? null;
  const light = buf.find((d) => d.is_light)?.day ?? null;
  const lesson_days = buf
    .filter((d) => !d.is_story && !d.is_light && !d.is_test)
    .map((d) => d.day);
  return {
    number: weekNum,
    days,
    seqs,
    lesson_days,
    first: days[0]!,
    last: days[days.length - 1]!,
    first_seq: seqs[0]!,
    last_seq: seqs[seqs.length - 1]!,
    length: buf.length,
    lesson_count: lesson_days.length,
    story_day: story,
    light_day: light,
  };
}

function weeksFromWeekField(sorted: PlanDayForWeeks[]): CurriculumWeek[] {
  const byWeek = new Map<number, PlanDayForWeeks[]>();
  for (const d of sorted) {
    const w = d.week!;
    const list = byWeek.get(w) ?? [];
    list.push(d);
    byWeek.set(w, list);
  }
  const weekNums = [...byWeek.keys()].sort((a, b) => a - b);
  return weekNums.map((n) => toCurriculumWeek(n, byWeek.get(n)!));
}

/** Legacy: close a week on each story (or light) day; then packs of 7. */
function weeksFromStoryFlush(sorted: PlanDayForWeeks[]): CurriculumWeek[] {
  const lightDays = new Set(
    sorted.filter((d) => d.is_light).map((d) => d.day),
  );

  const lastCloser = sorted.reduce<number | null>((acc, d) => {
    if (!d.is_story && !d.is_light) return acc;
    const s = seqOf(d);
    return acc == null || s > acc ? s : acc;
  }, null);

  const weeks: CurriculumWeek[] = [];
  let buf: PlanDayForWeeks[] = [];
  let weekNum = 1;

  const flush = () => {
    if (!buf.length) return;
    weeks.push(toCurriculumWeek(weekNum, buf));
    weekNum += 1;
    buf = [];
  };

  for (const d of sorted) {
    buf.push(d);
    if (d.is_story || d.is_light) {
      flush();
      continue;
    }
    if (
      lastCloser != null &&
      seqOf(d) > lastCloser &&
      buf.length >= 7
    ) {
      flush();
    }
  }

  if (buf.length) flush();
  void lightDays;
  return weeks;
}

/** Week that contains `day`, or null if outside the plan. */
export function weekOfDay(
  weeks: CurriculumWeek[],
  day: number,
): CurriculumWeek | null {
  for (const w of weeks) {
    if (w.days.includes(day)) return w;
  }
  return null;
}

/** Convenience: weeks + lookup from plan days. */
export function buildWeekIndex(planDays: PlanDayForWeeks[]): {
  weeks: CurriculumWeek[];
  weekOf: (day: number) => CurriculumWeek | null;
} {
  const weeks = weeksFromPlan(planDays);
  return {
    weeks,
    weekOf: (day: number) => weekOfDay(weeks, day),
  };
}
