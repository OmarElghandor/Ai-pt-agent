import {
  V2ActivityDayModel,
  V2CardDeckModel,
  V2ConvoSessionModel,
  V2ItemStateModel,
  V2LessonProgressModel,
  V2ReviewSessionModel,
} from '@/lib/v2/mongo/models';
import {
  computeMasterySummary,
  masteryLineEg,
} from '@/lib/v2/practice/masterySummary';
import type { V2User } from '@/lib/v2/auth/types';
import { normalizeStreak } from '@/lib/v2/auth/types';
import { countHomeNumbers } from '@/lib/v2/progress/levels';
import { listOpenWeakSpots } from '@/lib/v2/progress/weak/list';
import {
  mergeLearnerPath,
  resolveLearnerCurrentDay,
} from '@/lib/v2/progress/learnerPath';
import { buildPathPayload } from '@/lib/v2/path';
import { buildDaySteps } from '@/lib/v2/progress/daySteps';
import type { LessonProgressRecord } from '@/lib/v2/progress/events/store';
import { buildStepView } from '@/lib/v2/progress/stepView';
import { userLocalDate } from '@/lib/v2/progress/userLocalDate';
import {
  graceDaysLeft,
  streakGraceLine,
} from '@/lib/v2/progress/streak/compute';
import type { ItemState } from '@/lib/v2/progress/types';
import { loadCoreItemsFile } from '@/lib/v2/generation/lesson/coreItems';
import { loadPlan } from '@/lib/v2/generation/lesson/plan';
import { weeksFromPlan } from '@/lib/v2/progress/weeks';
import {
  buildWeeksSummaryBlock,
  countableItemsByIntroducedDay,
  type WeekItemState,
  type WeeksSummaryBlock,
} from '@/lib/v2/progress/weekCounts';

export type CurrentDayStepsSummary = {
  done: number;
  total: number;
  next_step: { id: string; title: string; href: string | null } | null;
  last_done_step: { id: string; title: string; href: string | null } | null;
  started: boolean;
  last_step_done_at: string | null;
  practised: boolean;
  total_minutes: number;
  first_step_href: string | null;
  practice_href: string | null;
  day_map_href: string;
  completed: boolean;
};

export type MeSummary = {
  name: string;
  gender: string | null;
  onboarded: boolean;
  target_lang: string;
  current_day: number | null;
  current_day_title_ar: string | null;
  current_day_title_tl: string | null;
  bakra: boolean;
  completed_days: number;
  current_day_steps: CurrentDayStepsSummary | null;
  streak: {
    current: number;
    best: number;
    today_counts: boolean;
    grace_left: number;
    grace_line: string | null;
    /** Both daily flashcard sessions done (21-daily-review). */
    daily_review_both?: boolean;
  };
  levels: { understood: number; said: number };
  deck: { left: number; total: number; done: boolean };
  /** Path-home dual flashcard sessions (21-daily-review). */
  daily_review?: {
    morning_done: boolean;
    evening_done: boolean;
    morning_count: number;
    evening_count: number;
    both_done: boolean;
  } | null;
  /** Daily review session (16). */
  review: {
    budget_minutes: number;
    rounds_total: number;
    rounds_done: number;
    done: boolean;
    in_progress: boolean;
  } | null;
  mastery: {
    mastered_words: number;
    mastered_phrases: number;
    recalled: number;
    reviewing: number;
    mastered_today: number;
    line_eg: string;
  };
  weak_spots: Array<{
    problem: string;
    title_ar: string;
    example: { wrong: string; right: string } | null;
  }>;
  last_conversation: { label: string; at: string | null } | null;
  suggestion: {
    kind: 'topic' | 'problem' | 'deck' | 'convo' | 'review';
    text: string;
  } | null;
  /** Week progress + deck tiles (23-weekly-home). */
  weeks: WeeksSummaryBlock;
};

const cache = new Map<string, { at: number; value: MeSummary }>();
const CACHE_MS = 60_000;

export function invalidateMeSummary(userId: string): void {
  cache.delete(userId);
}

function docToState(doc: Record<string, unknown>): ItemState {
  const levels = (doc.levels ?? {}) as Record<string, number>;
  const card = (doc.card ?? {}) as Record<string, unknown>;
  return {
    user_id: String(doc.user_id),
    item_id: String(doc.item_id),
    target_lang: String(doc.target_lang ?? 'pt-PT'),
    introducedDay: Number(doc.introducedDay ?? 1),
    usedCorrectlyIn: Array.isArray(doc.usedCorrectlyIn)
      ? (doc.usedCorrectlyIn as string[])
      : [],
    levels: {
      heard: levels.heard ?? 0,
      understood: levels.understood ?? 0,
      said: levels.said ?? 0,
      used: levels.used ?? 0,
    },
    skills: {},
    card: {
      interval: Number(card.interval ?? 0),
      dueAt: null,
      masteryLevel: card.masteryLevel === 'mastered' ? 'mastered' : 'learning',
      consecutiveCorrect: 0,
      face: 'recognize',
      knowCheckDueAt: null,
    },
    lastImplicitReviewLocalDate: null,
    weakToolIds: [],
    stage: ([1, 2, 3, 4].includes(Number(doc.stage))
      ? Number(doc.stage)
      : 1) as 1 | 2 | 3 | 4,
    stage_at: (doc.stage_at as string | null) ?? null,
  };
}

export async function buildMeSummary(user: V2User): Promise<MeSummary> {
  const hit = cache.get(user.id);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;

  const today = userLocalDate(user.timezone);
  const streak = normalizeStreak(user.streak);

  const [
    pathBase,
    completedCount,
    itemDocs,
    deck,
    activity,
    spots,
    lastConvo,
    reviewDoc,
  ] = await Promise.all([
    buildPathPayload(),
    V2LessonProgressModel().countDocuments({
      user_id: user.id,
      status: 'completed',
    }),
    V2ItemStateModel().find({ user_id: user.id }).lean(),
    V2CardDeckModel().findOne({ user_id: user.id, local_date: today }).lean(),
    V2ActivityDayModel()
      .findOne({ user_id: user.id, local_date: today })
      .lean(),
    listOpenWeakSpots(user.id, { limit: 3, includeImproving: true }),
    V2ConvoSessionModel()
      .findOne({ user_id: user.id })
      .sort({ updatedAt: -1 })
      .select({ module: 1, pack_id: 1, updatedAt: 1 })
      .lean(),
    V2ReviewSessionModel()
      .findOne({
        user_id: user.id,
        local_date: today,
        $or: [{ kind: 'day' }, { kind: { $exists: false } }],
      })
      .lean(),
  ]);

  const learnerDays = await mergeLearnerPath({
    userId: user.id,
    timezone: user.timezone,
    days: pathBase.days,
  });
  const currentDay = resolveLearnerCurrentDay(learnerDays);
  const currentRow = learnerDays.find((d) => d.day === currentDay) ?? null;
  const bakra = Boolean(currentRow?.bakra);

  let current_day_steps: CurrentDayStepsSummary | null = null;
  if (currentDay != null) {
    const [lessonDoc, shared] = await Promise.all([
      V2LessonProgressModel()
        .findOne({
          user_id: user.id,
          target_lang: user.target_lang || 'pt-PT',
          day: currentDay,
        })
        .lean(),
      buildDaySteps({ day: currentDay }),
    ]);
    const progress = lessonDoc
      ? ({
          status: lessonDoc.status as LessonProgressRecord['status'],
          steps: (lessonDoc.steps ?? []).map((s) => ({
            id: s.id,
            status: s.status as LessonProgressRecord['steps'][number]['status'],
            done_at: s.done_at ? new Date(s.done_at as Date) : null,
          })),
        } satisfies Pick<LessonProgressRecord, 'status' | 'steps'>)
      : null;
    const view = buildStepView(progress, shared?.steps ?? []);
    const practised = Boolean(
      lessonDoc?.practice &&
        typeof (lessonDoc.practice as { times?: number }).times === 'number' &&
        (lessonDoc.practice as { times: number }).times > 0,
    );
    const firstCounted = (shared?.steps ?? []).find((s) => s.counted);
    current_day_steps = {
      done: view.done,
      total: view.total,
      next_step: view.nextStep
        ? {
            id: view.nextStep.id,
            title: view.nextStep.title,
            href: view.nextStep.href,
          }
        : null,
      last_done_step: view.lastDoneStep
        ? {
            id: view.lastDoneStep.id,
            title: view.lastDoneStep.title,
            href: view.lastDoneStep.href,
          }
        : null,
      started: view.started,
      last_step_done_at: view.lastStepDoneAt
        ? view.lastStepDoneAt.toISOString()
        : null,
      practised,
      total_minutes: shared?.totalCountedMinutes ?? 0,
      first_step_href: firstCounted?.href ?? null,
      practice_href: null,
      day_map_href: `/day/${currentDay}`,
      completed: progress?.status === 'completed',
    };
  }

  const levels = countHomeNumbers(
    itemDocs.map((d) => docToState(d as unknown as Record<string, unknown>)),
    { today },
  );

  const deckCards = deck?.cards ?? [];
  const rated = deckCards.filter((c) => c.rating).length;
  const deckDone = deck?.status === 'done' || (deckCards.length > 0 && rated >= deckCards.length);

  const masteryComputed = computeMasterySummary(
    itemDocs.map((d) => ({
      item_id: String(d.item_id),
      stage: (d as { stage?: number }).stage ?? 1,
      stage_at: (d as { stage_at?: string | null }).stage_at ?? null,
      item_type: String(d.item_id).startsWith('phrase.')
        ? 'phrase'
        : String(d.item_id).startsWith('pattern.')
          ? 'pattern'
          : 'word',
    })),
    today,
  );

  const review =
    reviewDoc != null
      ? {
          budget_minutes: Number(reviewDoc.budget_minutes ?? 14),
          rounds_total: Number(reviewDoc.rounds_total ?? 1),
          rounds_done: Number(reviewDoc.rounds_done ?? 0),
          done: reviewDoc.status === 'done',
          in_progress:
            reviewDoc.status === 'open' &&
            Number(reviewDoc.rounds_done ?? 0) > 0,
        }
      : {
          budget_minutes: 14,
          rounds_total: 3,
          rounds_done: 0,
          done: false,
          in_progress: false,
        };

  let suggestion: MeSummary['suggestion'] = null;
  if (bakra && !activity?.counts_for_streak) {
    suggestion = {
      kind: 'review',
      text: 'النهارده بكرة على الدرس — ابدأ بمراجعة النهارده',
    };
  } else if (spots[0]) {
    suggestion = {
      kind: 'problem',
      text: `${spots[0].title_ar} لسه بيلخبطوك، ٥ دقايق؟`,
    };
  } else {
    suggestion = {
      kind: 'topic',
      text: 'موضوع أصفر يستاهل تمرين سريع',
    };
  }

  const plan = loadPlan();
  const curriculumWeeks = weeksFromPlan(
    plan.days.map((d) => ({
      day: d.day,
      seq: d.seq,
      week: d.week,
      is_story: !!d.is_story,
      is_light: !!d.is_light,
      is_test: !!d.is_test,
    })),
  );
  const coreFile = loadCoreItemsFile();
  const itemsByDay = countableItemsByIntroducedDay(coreFile.days);
  const stateById = new Map<string, WeekItemState>();
  for (const d of itemDocs) {
    const id = String(d.item_id);
    stateById.set(id, {
      item_id: id,
      stage: ([1, 2, 3, 4].includes(Number((d as { stage?: number }).stage))
        ? Number((d as { stage?: number }).stage)
        : 1) as number,
      stage_at: ((d as { stage_at?: string | null }).stage_at as string | null) ?? null,
    });
  }
  const completedDaySet = new Set(
    learnerDays
      .filter((d) => d.learner_status === 'completed')
      .map((d) => d.day),
  );
  const dayMeta = learnerDays.map((d) => ({
    day: d.day,
    seq: d.seq,
    title_tl: d.title_tl,
    title_ar: d.title_ar,
    is_story: d.is_story,
    is_light: Boolean(d.is_light),
    learner_status: d.learner_status,
  }));
  const currentWeekNum =
    currentDay != null
      ? curriculumWeeks.find((w) => w.days.includes(currentDay))?.number
      : null;
  let weekReviewSession: {
    status: 'locked' | 'ready' | 'in_progress' | 'done';
    rounds_done: number;
    rounds_total: number;
    done_at: string | null;
  } | null = null;
  let replacesDaily = false;
  if (currentWeekNum != null) {
    const weekSess = await V2ReviewSessionModel()
      .findOne({
        user_id: user.id,
        kind: 'week',
        week: currentWeekNum,
      })
      .sort({ updatedAt: -1 })
      .lean();
    if (weekSess) {
      const rounds_done = Number(weekSess.rounds_done ?? 0);
      const rounds_total = Number(weekSess.rounds_total ?? 3);
      weekReviewSession = {
        status:
          weekSess.status === 'done'
            ? 'done'
            : rounds_done > 0
              ? 'in_progress'
              : 'ready',
        rounds_done,
        rounds_total,
        done_at: weekSess.done_at
          ? new Date(weekSess.done_at as Date).toISOString().slice(0, 10)
          : null,
      };
      if (String(weekSess.local_date) === today) {
        replacesDaily = true;
      }
    }
  }

  const weeks = {
    ...buildWeeksSummaryBlock({
      weeks: curriculumWeeks,
      currentDay,
      dayMeta,
      itemsByDay,
      stateById,
      todayLocalDate: today,
      completedDays: completedDaySet,
      targetLang: user.target_lang || 'pt-PT',
      weekReview: weekReviewSession,
    }),
    replaces_daily: replacesDaily,
  };

  if (replacesDaily && weeks.week_review?.status !== 'locked') {
    suggestion = {
      kind: 'review',
      text: 'النهارده مراجعة الأسبوع — كمّل الجولات',
    };
  }

  const reviewForSummary = replacesDaily ? null : review;

  const summary: MeSummary = {
    name: user.name,
    gender: user.gender,
    onboarded: Boolean(user.onboarded_at),
    target_lang: user.target_lang || 'pt-PT',
    current_day: currentDay,
    current_day_title_ar: currentRow?.title_ar ?? null,
    current_day_title_tl: currentRow?.title_tl ?? null,
    bakra,
    completed_days: completedCount,
    current_day_steps,
    streak: {
      current: streak.current,
      best: streak.best,
      today_counts: Boolean(activity?.counts_for_streak),
      grace_left: graceDaysLeft(streak),
      grace_line: streakGraceLine(streak),
      daily_review_both:
        Boolean(
          (deck as { daily_review?: { morning_status?: string; evening_status?: string } } | null)
            ?.daily_review,
        ) &&
        (deck as { daily_review?: { morning_status?: string; evening_status?: string } })
          .daily_review?.morning_status === 'done' &&
        (deck as { daily_review?: { morning_status?: string; evening_status?: string } })
          .daily_review?.evening_status === 'done',
    },
    levels: {
      understood: levels.understands,
      said: levels.says,
    },
    deck: {
      left: Math.max(0, deckCards.length - rated),
      total: deckCards.length,
      done: deckDone,
    },
    daily_review: (() => {
      const dr = (
        deck as {
          daily_review?: {
            morning_status?: string;
            evening_status?: string;
            morning?: unknown[];
            evening?: unknown[];
          };
        } | null
      )?.daily_review;
      if (!dr) return null;
      return {
        morning_done: dr.morning_status === 'done',
        evening_done: dr.evening_status === 'done',
        morning_count: Array.isArray(dr.morning) ? dr.morning.length : 0,
        evening_count: Array.isArray(dr.evening) ? dr.evening.length : 0,
        both_done:
          dr.morning_status === 'done' && dr.evening_status === 'done',
      };
    })(),
    review: reviewForSummary,
    mastery: {
      ...masteryComputed,
      line_eg: masteryLineEg(masteryComputed),
    },
    weak_spots: spots.map((s) => ({
      problem: s.problem,
      title_ar: s.title_ar,
      example: s.example,
    })),
    last_conversation: lastConvo
      ? {
          label: String(
            (lastConvo as { pack_id?: string }).pack_id ??
              (lastConvo as { module?: string }).module ??
              'محادثة',
          ),
          at: lastConvo.updatedAt
            ? new Date(lastConvo.updatedAt as Date).toISOString()
            : null,
        }
      : null,
    suggestion,
    weeks,
  };

  cache.set(user.id, { at: Date.now(), value: summary });
  return summary;
}
