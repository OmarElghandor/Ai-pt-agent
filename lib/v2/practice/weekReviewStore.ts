/**
 * «مراجعة الأسبوع» sessions (23-weekly-home §7).
 * Reuses buildReviewSession with a week window.
 */

import { connectMongo, mongoConfigured } from '@/lib/mongo';
import {
  V2AnswersModel,
  V2CoveragePlanModel,
  V2ItemStateModel,
  V2LessonProgressModel,
  V2PracticeQuestionsModel,
  V2ReviewSessionModel,
} from '@/lib/v2/mongo/models';
import { localDateString } from '@/lib/v2/progress/localDate';
import { loadPlan } from '@/lib/v2/generation/lesson/plan';
import { loadCoreItemsFile } from '@/lib/v2/generation/lesson/coreItems';
import {
  weeksFromPlan,
  weekOfDay,
  type CurriculumWeek,
} from '@/lib/v2/progress/weeks';
import {
  countableItemsByIntroducedDay,
  countItemsProgress,
  weekReviewOpensAfter,
  type WeekItemState,
} from '@/lib/v2/progress/weekCounts';
import {
  PHASE1_STORY_DAYS,
  WEEK_REVIEW_MINUTES,
  buildCoveragePlan,
  buildReviewSession,
  buildWeekPracticeWindow,
  passedPairsFromAnswerLog,
  resolveStepSeconds,
  type BankItem,
  type CoverageItemKind,
  type CoveragePlan,
} from '@/lib/v2/practice';
import {
  getLatestLessonPack,
  getPublishedLesson,
} from '@/lib/v2/content/getPublishedLesson';
import { PRACTICE_QUESTION_BUILDER_VERSION } from '@/lib/v2/review/questions';
import { REVIEW_BUILDER_VERSION } from '@/lib/v2/practice/reviewStore';

export type WeekReviewSession = {
  kind: 'week';
  week: number;
  local_date: string;
  window: Array<{ day: number; position: 1 | 2 | 3 }>;
  budget_minutes: number;
  has_lesson_today: boolean;
  steps: unknown[];
  rounds_total: number;
  rounds_done: number;
  status: 'open' | 'done';
  resume: { round: number; step: number };
  builder_version?: string;
  locked?: boolean;
  opens_after_day?: number | null;
  week_counts_before?: { studied: number; mastered: number; total: number } | null;
  week_counts_after?: { studied: number; mastered: number; total: number } | null;
  replaces_daily?: boolean;
};

async function getLessonForPractice(day: number, targetLang = 'pt-PT') {
  return (
    (await getPublishedLesson(day)) ??
    (await getLatestLessonPack(day, targetLang))
  );
}

function coverageBankItems(items: BankItem[]): BankItem[] {
  return items.filter(
    (i) => !i.derived && (i.type === 'pattern' || Boolean(i.tl?.trim())),
  );
}

function curriculumWeeks(): CurriculumWeek[] {
  const plan = loadPlan();
  return weeksFromPlan(
    plan.days.map((d) => ({
      day: d.day,
      seq: d.seq,
      week: d.week,
      is_story: !!d.is_story,
      is_light: !!d.is_light,
      is_test: !!d.is_test,
    })),
  );
}

async function loadCompletedDays(
  userId: string,
  targetLang: string,
): Promise<number[]> {
  const docs = await V2LessonProgressModel()
    .find({
      user_id: userId,
      target_lang: targetLang,
      status: 'completed',
    })
    .select('day')
    .lean();
  return docs.map((d) => Number(d.day)).filter((d) => d >= 1);
}

async function weekCountsForUser(
  userId: string,
  week: CurriculumWeek,
  today: string,
): Promise<{ studied: number; mastered: number; total: number }> {
  const itemsByDay = countableItemsByIntroducedDay(loadCoreItemsFile().days);
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const day of week.lesson_days.length ? week.lesson_days : week.days) {
    if (day === week.story_day || day === week.light_day) continue;
    for (const id of itemsByDay.get(day) ?? []) {
      if (seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
  }
  if (!ids.length) return { total: 0, studied: 0, mastered: 0 };
  const docs = await V2ItemStateModel()
    .find({ user_id: userId, item_id: { $in: ids } })
    .select({ item_id: 1, stage: 1, stage_at: 1 })
    .lean();
  const stateById = new Map<string, WeekItemState>();
  for (const d of docs) {
    stateById.set(String(d.item_id), {
      item_id: String(d.item_id),
      stage: Number((d as { stage?: number }).stage ?? 1),
      stage_at: ((d as { stage_at?: string | null }).stage_at as string | null) ?? null,
    });
  }
  return countItemsProgress(ids, stateById, {}, today);
}

function mapWeekDoc(doc: Record<string, unknown>): WeekReviewSession {
  return {
    kind: 'week',
    week: Number(doc.week),
    local_date: String(doc.local_date),
    window: (doc.window as WeekReviewSession['window']) ?? [],
    budget_minutes: Number(doc.budget_minutes ?? WEEK_REVIEW_MINUTES),
    has_lesson_today: Boolean(doc.has_lesson_today),
    steps: (doc.steps as unknown[]) ?? [],
    rounds_total: Number(doc.rounds_total ?? 3),
    rounds_done: Number(doc.rounds_done ?? 0),
    status: doc.status === 'done' ? 'done' : 'open',
    resume: {
      round: Number(
        (doc.resume as { round?: number } | undefined)?.round ??
          Math.max(1, Number(doc.rounds_done ?? 0) + 1),
      ),
      step: Number((doc.resume as { step?: number } | undefined)?.step ?? 0),
    },
    builder_version: String(doc.builder_version ?? REVIEW_BUILDER_VERSION),
    week_counts_before:
      (doc.week_counts_before as WeekReviewSession['week_counts_before']) ?? null,
    week_counts_after:
      (doc.week_counts_after as WeekReviewSession['week_counts_after']) ?? null,
    replaces_daily: true,
  };
}

/** Whether a week review started today should hide coach daily review. */
export async function weekReviewReplacesDailyToday(opts: {
  user_id: string;
  local_date: string;
}): Promise<boolean> {
  if (!mongoConfigured()) return false;
  await connectMongo();
  const doc = await V2ReviewSessionModel()
    .findOne({
      user_id: opts.user_id,
      kind: 'week',
      local_date: opts.local_date,
    })
    .select('status')
    .lean();
  return Boolean(doc);
}

export async function getOrCreateWeekReview(opts: {
  user_id: string;
  week: number;
  currentDay: number;
  timeZone?: string;
  target_lang?: string;
  now?: Date;
  /** Past week repeat — always build a fresh session. */
  repeat?: boolean;
}): Promise<WeekReviewSession> {
  if (!mongoConfigured()) throw new Error('MongoDB not configured');
  await connectMongo();
  const now = opts.now ?? new Date();
  const tz = opts.timeZone ?? 'UTC';
  const target_lang = opts.target_lang ?? 'pt-PT';
  const local_date = localDateString(now, tz);
  const weeks = curriculumWeeks();
  const week = weeks.find((w) => w.number === opts.week);
  if (!week) {
    return {
      kind: 'week',
      week: opts.week,
      local_date,
      window: [],
      budget_minutes: 0,
      has_lesson_today: false,
      steps: [],
      rounds_total: 0,
      rounds_done: 0,
      status: 'open',
      resume: { round: 1, step: 0 },
      locked: true,
      opens_after_day: null,
    };
  }

  const completedDaysAll = await loadCompletedDays(opts.user_id, target_lang);
  const gate = weekReviewOpensAfter(week, completedDaysAll);
  if (!gate.open) {
    return {
      kind: 'week',
      week: week.number,
      local_date,
      window: [],
      budget_minutes: 0,
      has_lesson_today: false,
      steps: [],
      rounds_total: 0,
      rounds_done: 0,
      status: 'open',
      resume: { round: 1, step: 0 },
      locked: true,
      opens_after_day: gate.opens_after_day,
    };
  }

  if (!opts.repeat) {
    const open = await V2ReviewSessionModel()
      .findOne({
        user_id: opts.user_id,
        kind: 'week',
        week: week.number,
        status: 'open',
      })
      .lean();
    if (open && Array.isArray(open.steps) && open.steps.length > 0) {
      return mapWeekDoc(open as unknown as Record<string, unknown>);
    }
  }

  const window = buildWeekPracticeWindow({
    weekDays: week.lesson_days.length ? week.lesson_days : week.days,
    storyDays: PHASE1_STORY_DAYS,
  });
  if (!window.length) {
    return {
      kind: 'week',
      week: week.number,
      local_date,
      window: [],
      budget_minutes: 0,
      has_lesson_today: false,
      steps: [],
      rounds_total: 0,
      rounds_done: 0,
      status: 'open',
      resume: { round: 1, step: 0 },
      locked: false,
      opens_after_day: gate.opens_after_day,
    };
  }

  const countsBefore = await weekCountsForUser(
    opts.user_id,
    week,
    local_date,
  );

  const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
  const recentAnswers = await V2AnswersModel()
    .find({
      user_id: opts.user_id,
      createdAt: { $gte: threeDaysAgo },
    })
    .select('question_id first_try verdict lesson_day source skill tests')
    .lean()
    .catch(() => []);
  const recentQuestionIds = new Set(
    recentAnswers.map((a) => String(a.question_id)).filter(Boolean),
  );
  const flaggedDocs = await V2PracticeQuestionsModel()
    .find({ status: 'flagged' })
    .select('id')
    .lean()
    .catch(() => []);
  const flaggedQuestionIds = new Set(
    flaggedDocs.map((d) => String(d.id)).filter(Boolean),
  );

  let timeOverrides: { user?: Record<string, number> } | null = null;
  try {
    const { V2UserLevelModel } = await import('@/lib/v2/mongo/models');
    const levelDoc = await V2UserLevelModel()
      .findOne({ user_id: opts.user_id })
      .select('time_by_type')
      .lean();
    if (levelDoc?.time_by_type && typeof levelDoc.time_by_type === 'object') {
      timeOverrides = {
        user: levelDoc.time_by_type as Record<string, number>,
      };
    }
  } catch {
    /* optional */
  }

  const plans: CoveragePlan[] = [];
  const itemsByDay = new Map<number, BankItem[]>();
  const craftedByDay = new Map<
    number,
    import('./stepBuilders').CraftedQuestion[]
  >();
  const taughtItems: BankItem[] = [];

  for (const w of window) {
    const planDoc = await V2CoveragePlanModel()
      .findOne({ user_id: opts.user_id, lesson_day: w.day })
      .lean();
    const published = await getLessonForPractice(w.day, target_lang);
    const bankItems: BankItem[] = (published?.pack.items ?? []).map((it) => {
      const image = (it as { image?: { url?: string } }).image;
      return {
        id: it.id,
        type: it.type,
        tl: 'tl' in it ? String((it as { tl?: string }).tl ?? '') : '',
        ar: 'ar' in it ? String((it as { ar?: string }).ar ?? '') : '',
        day: w.day,
        has_card: Boolean((it as { has_card?: boolean }).has_card),
        image_url: image?.url ?? null,
        examples: Array.isArray((it as { examples?: unknown }).examples)
          ? (it as { examples: unknown[] }).examples.map(String)
          : undefined,
        derived: Boolean((it as { derived?: boolean }).derived),
      };
    });
    itemsByDay.set(w.day, bankItems);
    taughtItems.push(...bankItems);
    craftedByDay.set(
      w.day,
      (published?.pack.questions ?? []) as import('./stepBuilders').CraftedQuestion[],
    );

    if (!planDoc || (planDoc.pairs ?? []).length === 0) {
      const lessonAnswers = recentAnswers.filter(
        (a) =>
          Number(a.lesson_day) === w.day &&
          a.first_try === true &&
          a.verdict === 'correct',
      );
      const passedInLesson = passedPairsFromAnswerLog(
        lessonAnswers.map((a) => ({
          first_try: Boolean(a.first_try),
          verdict: String(a.verdict),
          lesson_day: a.lesson_day ?? undefined,
          source: (a as { source?: string }).source,
          skill: a.skill ?? undefined,
          tests: (a as { tests?: { item_ids?: string[]; pattern_ids?: string[] } })
            .tests,
        })),
        w.day,
      );
      const coverageItems = coverageBankItems(bankItems).map((i) => ({
        id: i.id,
        kind: (i.type === 'pattern'
          ? 'pattern'
          : i.type === 'phrase'
            ? 'phrase'
            : i.type === 'form'
              ? 'verb'
              : 'word') as CoverageItemKind,
        has_image: Boolean(i.has_card && i.image_url),
      }));
      const plan = buildCoveragePlan({
        user_id: opts.user_id,
        lesson_day: w.day,
        items: coverageItems,
        passedInLesson,
      });
      if (plan.pairs.length > 0) {
        await V2CoveragePlanModel().updateOne(
          { user_id: opts.user_id, lesson_day: w.day },
          { $set: { pairs: plan.pairs } },
          { upsert: true },
        );
      }
      plans.push(plan);
    } else {
      plans.push({
        user_id: opts.user_id,
        lesson_day: w.day,
        pairs: (planDoc.pairs ?? []).map((p) => ({
          item_id: p.item_id,
          skill: p.skill as CoveragePlan['pairs'][0]['skill'],
          form: p.form ?? undefined,
          status: p.status as CoveragePlan['pairs'][0]['status'],
          answer_id: (p as { answer_id?: string }).answer_id,
        })),
      });
    }
  }

  const built = buildReviewSession({
    window,
    budgetMinutes: WEEK_REVIEW_MINUTES,
    plans,
    itemsByDay,
    craftedByDay,
    taughtItems,
    currentDay: opts.currentDay,
    recentQuestionIds,
    flaggedQuestionIds,
    seed: `${opts.user_id}:week:${week.number}:${local_date}${opts.repeat ? `:${now.getTime()}` : ''}`,
  });

  if (built.steps.length === 0) {
    return {
      kind: 'week',
      week: week.number,
      local_date,
      window,
      budget_minutes: WEEK_REVIEW_MINUTES,
      has_lesson_today: false,
      steps: [],
      rounds_total: 0,
      rounds_done: 0,
      status: 'open',
      resume: { round: 1, step: 0 },
      week_counts_before: countsBefore,
      replaces_daily: true,
    };
  }

  const doc = {
    user_id: opts.user_id,
    local_date,
    kind: 'week' as const,
    week: week.number,
    week_counts_before: countsBefore,
    week_counts_after: null as null,
    window,
    budget_minutes: WEEK_REVIEW_MINUTES,
    has_lesson_today: false,
    builder_version: REVIEW_BUILDER_VERSION,
    steps: built.steps.map((s) => ({
      kind: s.kind,
      lesson_day: s.lesson_day,
      pairs: s.pairs,
      slot_reason: s.slot_reason,
      estimated_seconds: timeOverrides
        ? resolveStepSeconds(s.type, timeOverrides)
        : s.estimated_seconds,
      round: s.round,
      question_id:
        s.question_id ?? (s.payload.question_id as string | undefined),
      question_version: PRACTICE_QUESTION_BUILDER_VERSION,
      question: { ...s.payload },
      answer_id: null,
      result: null,
    })),
    rounds_total: built.rounds_total,
    rounds_done: 0,
    resume: { round: 1, step: 0 },
    status: 'open' as const,
    built_at: now,
  };

  try {
    await V2ReviewSessionModel().create(doc);
  } catch (err) {
    if (
      err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code: number }).code === 11000
    ) {
      const again = await V2ReviewSessionModel()
        .findOne({
          user_id: opts.user_id,
          kind: 'week',
          week: week.number,
          local_date,
        })
        .lean();
      if (again) return mapWeekDoc(again as unknown as Record<string, unknown>);
    }
    throw err;
  }

  return {
    ...mapWeekDoc(doc as unknown as Record<string, unknown>),
    replaces_daily: true,
  };
}

/** Snapshot after counts when a week review finishes. */
export async function snapshotWeekReviewAfterCounts(opts: {
  user_id: string;
  week: number;
  local_date: string;
}): Promise<void> {
  const weeks = curriculumWeeks();
  const week = weeks.find((w) => w.number === opts.week);
  if (!week) return;
  const after = await weekCountsForUser(opts.user_id, week, opts.local_date);
  await V2ReviewSessionModel().updateOne(
    {
      user_id: opts.user_id,
      kind: 'week',
      week: opts.week,
      local_date: opts.local_date,
    },
    { $set: { week_counts_after: after } },
  );
}

export function resolveWeekNumberForCurrentDay(currentDay: number): number | null {
  const w = weekOfDay(curriculumWeeks(), currentDay);
  return w?.number ?? null;
}
