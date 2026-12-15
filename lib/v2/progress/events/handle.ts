import {
  MAX_ACTIVE_MINUTES_PER_EVENT,
  type ProgressEvent,
} from '@/lib/v2/progress/events/types';
import {
  createEmptyLesson,
  type ActivityDayRecord,
  type LessonProgressRecord,
  type ProgressStore,
} from '@/lib/v2/progress/events/store';
import {
  nextLocalDate,
  resolveLearnerTimezone,
  userLocalDate,
} from '@/lib/v2/progress/userLocalDate';
import { enqueueConvoReviewPackBuild } from '@/lib/v2/convoReview/ensurePack';
import { convoReviewWindow } from '@/lib/v2/convoReview/windowKey';
import { PHASE1_STORY_DAYS } from '@/lib/v2/practice/window';

export type HandleProgressEventOpts = {
  userId: string;
  timezone?: string | null;
  now?: Date;
  store: ProgressStore;
  /**
   * Admin session + client `?dev=1` (via body `dev: true`).
   * Allows writing progress on locked/scheduled days outside day 1.
   */
  allowDevUnlock?: boolean;
  /** Optional hook when streak-eligible activity first lands (P11). */
  onStreakActivity?: (args: {
    userId: string;
    localDate: string;
    timezone: string;
  }) => Promise<void>;
};

/**
 * Lock guard (13 §3): step_done / lesson_opened must not mutate locked or
 * future-scheduled days except day 1 and admin+dev. Due scheduled days
 * (opens_on <= today) may promote to available.
 */
export function lessonProgressWritable(
  lesson: Pick<LessonProgressRecord, 'day' | 'status' | 'opens_on'>,
  opts: { localDate: string; allowDevUnlock?: boolean },
): boolean {
  if (
    lesson.status === 'available' ||
    lesson.status === 'in_progress' ||
    lesson.status === 'completed'
  ) {
    return true;
  }
  if (lesson.day === 1) return true;
  if (opts.allowDevUnlock) return true;
  if (
    lesson.status === 'scheduled' &&
    lesson.opens_on &&
    lesson.opens_on <= opts.localDate
  ) {
    return true;
  }
  return false;
}

export type HandleProgressEventResult = {
  duplicate: boolean;
  local_date: string;
  lesson?: LessonProgressRecord;
  next_day?: LessonProgressRecord | null;
  deck?: unknown;
  activity?: ActivityDayRecord;
};

async function bumpActivity(
  store: ProgressStore,
  userId: string,
  localDate: string,
  patch: Partial<ActivityDayRecord> & { markStreak?: boolean },
): Promise<ActivityDayRecord> {
  const existing = (await store.getActivity(userId, localDate)) ?? {
    user_id: userId,
    local_date: localDate,
    minutes: 0,
    lesson_steps_done: 0,
    cards_rated: 0,
    conversation_turns: 0,
    questions_answered: 0,
    counts_for_streak: false,
  };
  const next: ActivityDayRecord = {
    ...existing,
    minutes: existing.minutes + (patch.minutes ?? 0),
    lesson_steps_done:
      existing.lesson_steps_done + (patch.lesson_steps_done ?? 0),
    cards_rated: existing.cards_rated + (patch.cards_rated ?? 0),
    conversation_turns:
      existing.conversation_turns + (patch.conversation_turns ?? 0),
    questions_answered:
      existing.questions_answered + (patch.questions_answered ?? 0),
    counts_for_streak:
      existing.counts_for_streak || Boolean(patch.markStreak),
  };
  return store.upsertActivity(next);
}

async function ensureLesson(
  store: ProgressStore,
  userId: string,
  targetLang: string,
  day: number,
): Promise<LessonProgressRecord> {
  const existing = await store.getLesson(userId, targetLang, day);
  if (existing) return existing;
  return store.upsertLesson(
    createEmptyLesson({ user_id: userId, target_lang: targetLang, day }),
  );
}

/**
 * Promote scheduled days whose opens_on <= today to available.
 */
export async function promoteScheduledDays(
  store: ProgressStore,
  userId: string,
  targetLang: string,
  today: string,
  days: number[],
): Promise<void> {
  for (const day of days) {
    const doc = await store.getLesson(userId, targetLang, day);
    if (!doc) continue;
    if (doc.status === 'scheduled' && doc.opens_on && doc.opens_on <= today) {
      doc.status = 'available';
      doc.opens_on = null;
      await store.upsertLesson(doc);
    }
  }
}

function maybeCompleteFromQuestions(
  lesson: LessonProgressRecord,
  now: Date,
): boolean {
  if (lesson.status === 'completed') return false;
  const total = lesson.day_questions.total;
  if (total <= 0) return false;
  if (lesson.day_questions.answered < total) return false;
  lesson.status = 'completed';
  lesson.completed_at = now;
  lesson.times_completed = (lesson.times_completed ?? 0) + 1;
  lesson.resume = null;
  return true;
}

/**
 * Enqueue the conversation-review pack for the window that applies after
 * day N is completed (21 §7.1 / §7.2 build-ahead).
 */
function enqueueNextConvoReviewPack(opts: {
  completedDay: number;
}): void {
  try {
    // Treat 1..completedDay as completed for window math (story days skipped inside).
    const completedDays = Array.from(
      { length: opts.completedDay },
      (_, i) => i + 1,
    );
    const currentDay = opts.completedDay + 1;
    const win = convoReviewWindow({
      currentDay,
      completedDays,
      storyDays: PHASE1_STORY_DAYS,
    });
    if (!win.key) return;
    enqueueConvoReviewPackBuild({
      windowKey: win.key,
      windowDays: win.days,
    });
  } catch (err) {
    console.error(
      '[convo-review] enqueue after complete failed',
      err instanceof Error ? err.message : err,
    );
  }
}

/**
 * After day N completes: mark 1..N-1 completed when their question counts
 * are already satisfied but status stuck (gap → empty /review window).
 */
async function repairPriorCompletedDays(
  store: ProgressStore,
  opts: {
    userId: string;
    targetLang: string;
    upToDay: number;
    now: Date;
  },
): Promise<void> {
  const { loadStudyOrder } = await import('@/lib/v2/progress/studyOrder');
  const index = loadStudyOrder(opts.targetLang);
  const upToSeq = index.byDay.get(opts.upToDay)?.seq;
  const priors =
    upToSeq != null
      ? index.days.filter((d) => d.seq < upToSeq).map((d) => d.day)
      : Array.from({ length: Math.max(0, opts.upToDay - 1) }, (_, i) => i + 1);
  for (const day of priors) {
    const prior = await store.getLesson(opts.userId, opts.targetLang, day);
    if (!prior || prior.status === 'completed') continue;
    if (maybeCompleteFromQuestions(prior, opts.now)) {
      await store.upsertLesson(prior);
    }
  }
}

/** Light days have no questions — open completes them and schedules the next seq day. */
async function completeLightDayIfNeeded(
  store: ProgressStore,
  lesson: LessonProgressRecord,
  timezone: string,
  localDate: string,
  now: Date,
): Promise<{ lesson: LessonProgressRecord; nextDay: LessonProgressRecord | null }> {
  const { isLightDay, loadStudyOrder } = await import(
    '@/lib/v2/progress/studyOrder'
  );
  const index = loadStudyOrder(lesson.target_lang);
  if (!isLightDay(index, lesson.day)) {
    return { lesson, nextDay: null };
  }
  if (lesson.status === 'completed') {
    return { lesson, nextDay: null };
  }
  lesson.status = 'completed';
  lesson.completed_at = now;
  lesson = await store.upsertLesson(lesson);
  const nextDay = await scheduleNextDay(store, lesson, timezone, localDate);
  return { lesson, nextDay };
}

async function scheduleNextDay(
  store: ProgressStore,
  lesson: LessonProgressRecord,
  timezone: string,
  today: string,
): Promise<LessonProgressRecord | null> {
  const { loadStudyOrder, nextDayInSeq } = await import(
    '@/lib/v2/progress/studyOrder'
  );
  const index = loadStudyOrder(lesson.target_lang);
  const nextDayId = nextDayInSeq(index, lesson.day);
  if (nextDayId == null) return null;
  let next =
    (await store.getLesson(lesson.user_id, lesson.target_lang, nextDayId)) ??
    createEmptyLesson({
      user_id: lesson.user_id,
      target_lang: lesson.target_lang,
      day: nextDayId,
      status: 'locked',
    });
  if (next.status === 'locked' || next.status === 'scheduled') {
    next.status = 'scheduled';
    next.opens_on = nextLocalDate(today, timezone);
    // Never open same day.
    if (next.opens_on <= today) {
      next.opens_on = nextLocalDate(today, timezone);
    }
  }
  return store.upsertLesson(next);
}

export async function handleProgressEvent(
  event: ProgressEvent,
  opts: HandleProgressEventOpts,
): Promise<HandleProgressEventResult> {
  const now = opts.now ?? new Date();
  const timezone = resolveLearnerTimezone(opts.timezone);
  const localDate = userLocalDate(timezone, now);
  const { store, userId } = opts;

  const prior = await store.getIdempotency(userId, event.event_id);
  if (prior) {
    return {
      duplicate: true,
      local_date: localDate,
      ...(prior.result as object),
    };
  }

  let lesson: LessonProgressRecord | undefined;
  let nextDay: LessonProgressRecord | null | undefined;
  let deck: unknown;
  let activity: ActivityDayRecord | undefined;
  let markStreak = false;

  switch (event.kind) {
    case 'lesson_opened': {
      lesson = await ensureLesson(
        store,
        userId,
        event.target_lang,
        event.day,
      );
      if (
        !lessonProgressWritable(lesson, {
          localDate,
          allowDevUnlock: opts.allowDevUnlock,
        })
      ) {
        console.info('[progress] lesson_opened blocked (locked/scheduled)', {
          userId,
          day: event.day,
          status: lesson.status,
        });
        break;
      }
      if (lesson.status === 'scheduled' && lesson.opens_on && lesson.opens_on <= localDate) {
        lesson.status = 'available';
        lesson.opens_on = null;
      }
      if (lesson.status === 'locked') {
        // Day 1 safety, or admin+dev unlock.
        if (event.day === 1 || opts.allowDevUnlock) {
          lesson.status = 'available';
        }
      }
      if (
        lesson.status === 'available' ||
        lesson.status === 'in_progress' ||
        lesson.status === 'completed'
      ) {
        const firstStart =
          lesson.status === 'available' || !lesson.started_at;
        if (lesson.status === 'available') lesson.status = 'in_progress';
        lesson.last_opened_at = now;
        if (!lesson.started_at) lesson.started_at = now;
        if (event.lesson_version != null) {
          lesson.lesson_version = event.lesson_version;
        }
        if (event.steps?.length) {
          const byId = new Map(lesson.steps.map((s) => [s.id, s]));
          lesson.steps = event.steps.map((s) => {
            const prev = byId.get(s.id);
            if (prev?.status === 'done') return prev;
            return {
              id: s.id,
              status: s.present ? (prev?.status ?? 'not_started') : 'skipped',
              done_at: prev?.done_at ?? null,
            };
          });
        }
        if (event.day_questions_total != null) {
          lesson.day_questions.total = event.day_questions_total;
        }
        // Build-ahead: when today's lesson starts, the window after finishing
        // it is known — start that pack now (not on learner wait).
        if (firstStart) {
          enqueueNextConvoReviewPack({ completedDay: event.day });
        }
      }
      lesson = await store.upsertLesson(lesson);
      {
        const light = await completeLightDayIfNeeded(
          store,
          lesson,
          timezone,
          localDate,
          now,
        );
        lesson = light.lesson;
        if (light.nextDay) nextDay = light.nextDay;
      }
      break;
    }
    case 'resume_set': {
      lesson = await ensureLesson(
        store,
        userId,
        event.target_lang,
        event.day,
      );
      if (
        !lessonProgressWritable(lesson, {
          localDate,
          allowDevUnlock: opts.allowDevUnlock,
        })
      ) {
        break;
      }
      if (lesson.status === 'scheduled' && lesson.opens_on && lesson.opens_on <= localDate) {
        lesson.status = 'available';
        lesson.opens_on = null;
      }
      if (lesson.status === 'available') {
        lesson.status = 'in_progress';
        if (!lesson.started_at) lesson.started_at = now;
      }
      if (lesson.status === 'locked' && (event.day === 1 || opts.allowDevUnlock)) {
        lesson.status = 'available';
      }
      if (lesson.status === 'locked') break;
      lesson.resume = event.resume;
      lesson.last_opened_at = now;
      lesson = await store.upsertLesson(lesson);
      break;
    }
    case 'step_done': {
      lesson = await ensureLesson(
        store,
        userId,
        event.target_lang,
        event.day,
      );
      if (
        !lessonProgressWritable(lesson, {
          localDate,
          allowDevUnlock: opts.allowDevUnlock,
        })
      ) {
        console.info('[progress] step_done blocked (locked/scheduled)', {
          userId,
          day: event.day,
          step_id: event.step_id,
          status: lesson.status,
        });
        break;
      }
      if (lesson.status === 'scheduled' && lesson.opens_on && lesson.opens_on <= localDate) {
        lesson.status = 'available';
        lesson.opens_on = null;
      }
      if (lesson.status === 'locked' && (event.day === 1 || opts.allowDevUnlock)) {
        lesson.status = 'available';
      }
      if (lesson.status === 'completed') {
        // Replay: update resume/steps without touching completed_at.
      } else if (lesson.status === 'available') {
        lesson.status = 'in_progress';
        if (!lesson.started_at) lesson.started_at = now;
      } else if (lesson.status === 'locked') {
        // Still locked after guard — should not happen; refuse write.
        console.info('[progress] step_done blocked (still locked)', {
          userId,
          day: event.day,
          step_id: event.step_id,
        });
        break;
      }
      const idx = lesson.steps.findIndex((s) => s.id === event.step_id);
      if (idx >= 0) {
        lesson.steps[idx] = {
          ...lesson.steps[idx]!,
          status: 'done',
          done_at: now,
        };
      } else {
        lesson.steps.push({
          id: event.step_id,
          status: 'done',
          done_at: now,
        });
      }
      if (event.resume) lesson.resume = event.resume;
      else lesson.resume = { step_id: event.step_id };
      lesson.last_opened_at = now;
      lesson = await store.upsertLesson(lesson);
      activity = await bumpActivity(store, userId, localDate, {
        lesson_steps_done: 1,
        markStreak: true,
      });
      markStreak = true;
      break;
    }
    case 'day_question_answered': {
      lesson = await ensureLesson(
        store,
        userId,
        event.target_lang,
        event.day,
      );
      if (event.total != null) lesson.day_questions.total = event.total;
      if (event.answered_count != null) {
        lesson.day_questions.answered = Math.max(
          lesson.day_questions.answered,
          event.answered_count,
        );
      } else {
        lesson.day_questions.answered += 1;
      }
      if (event.first_try_correct) {
        lesson.day_questions.first_try_correct += 1;
        if (event.skill) {
          lesson.day_questions.per_skill[event.skill] =
            (lesson.day_questions.per_skill[event.skill] ?? 0) + 1;
        }
      }
      const newlyCompleted = maybeCompleteFromQuestions(lesson, now);
      lesson = await store.upsertLesson(lesson);
      if (newlyCompleted) {
        await repairPriorCompletedDays(store, {
          userId,
          targetLang: event.target_lang,
          upToDay: lesson.day,
          now,
        });
        nextDay = await scheduleNextDay(store, lesson, timezone, localDate);
        enqueueNextConvoReviewPack({ completedDay: lesson.day });
      }
      activity = await bumpActivity(store, userId, localDate, {
        questions_answered: 1,
        markStreak: true,
      });
      markStreak = true;
      break;
    }
    case 'lesson_finished': {
      lesson = await ensureLesson(
        store,
        userId,
        event.target_lang,
        event.day,
      );
      // Safety net after أسئلة اليوم end CTA: complete only if counts already
      // satisfied (prefer day_question_answered). Never fake-complete total=0.
      if (lesson.status !== 'completed') {
        const newlyCompleted = maybeCompleteFromQuestions(lesson, now);
        if (newlyCompleted) {
          lesson = await store.upsertLesson(lesson);
          await repairPriorCompletedDays(store, {
            userId,
            targetLang: event.target_lang,
            upToDay: lesson.day,
            now,
          });
          nextDay = await scheduleNextDay(store, lesson, timezone, localDate);
          enqueueNextConvoReviewPack({ completedDay: lesson.day });
        }
      } else {
        // Already complete: still repair gaps behind this day.
        await repairPriorCompletedDays(store, {
          userId,
          targetLang: event.target_lang,
          upToDay: lesson.day,
          now,
        });
      }
      // Replay finish: leave completed_at; times_completed only via questions path.
      break;
    }
    case 'deck_opened': {
      const date = event.local_date ?? localDate;
      const existing = await store.getDeck(userId, date);
      if (existing) {
        deck = existing;
      } else if (event.cards?.length) {
        deck = await store.upsertDeck({
          user_id: userId,
          local_date: date,
          cards: event.cards.map((c) => ({
            item_id: c.item_id,
            slot: c.slot,
          })),
          status: 'open',
          built_at: now,
          done_at: null,
        });
      } else {
        deck = null;
      }
      break;
    }
    case 'card_rated': {
      const date = event.local_date ?? localDate;
      let d = await store.getDeck(userId, date);
      if (d) {
        const card = d.cards.find((c) => c.item_id === event.item_id);
        if (card && !card.rating) {
          card.rating = event.rating;
          card.hint = event.hint;
          card.rated_at = now;
        }
        const allRated =
          d.cards.length > 0 && d.cards.every((c) => Boolean(c.rating));
        if (allRated) {
          d.status = 'done';
          d.done_at = now;
          markStreak = true;
        }
        deck = await store.upsertDeck(d);
      }
      activity = await bumpActivity(store, userId, localDate, {
        cards_rated: 1,
        markStreak,
      });
      break;
    }
    case 'problem_session_finished': {
      activity = await bumpActivity(store, userId, localDate, {
        questions_answered: event.questions_answered,
        markStreak: true,
      });
      markStreak = true;
      break;
    }
    case 'convo_finished': {
      if (event.day != null) {
        lesson = await ensureLesson(
          store,
          userId,
          event.target_lang,
          event.day,
        );
        lesson.practice.times += 1;
        lesson.practice.last_at = now;
        lesson.practice.said = event.said;
        lesson.practice.understood = event.understood;
        lesson.practice.best_said = Math.max(
          lesson.practice.best_said,
          event.said,
        );
        lesson = await store.upsertLesson(lesson);
      }
      const turns = event.learner_turns;
      activity = await bumpActivity(store, userId, localDate, {
        conversation_turns: turns,
        markStreak: turns >= 5,
      });
      markStreak = turns >= 5;
      break;
    }
    case 'active_minutes': {
      const mins = Math.min(event.minutes, MAX_ACTIVE_MINUTES_PER_EVENT);
      if (event.day != null) {
        lesson = await ensureLesson(
          store,
          userId,
          event.target_lang,
          event.day,
        );
        lesson.minutes += mins;
        lesson = await store.upsertLesson(lesson);
      }
      activity = await bumpActivity(store, userId, localDate, {
        minutes: mins,
      });
      break;
    }
    case 'review_step_answered': {
      activity = await bumpActivity(store, userId, localDate, {
        questions_answered: 1,
      });
      if (event.correct && event.pairs?.length) {
        try {
          const { V2CoveragePlanModel } = await import(
            '@/lib/v2/mongo/models'
          );
          const { applyCoverageResult } = await import('@/lib/v2/practice');
          const planDoc = await V2CoveragePlanModel()
            .findOne({
              user_id: userId,
              lesson_day: event.lesson_day,
            })
            .lean();
          if (planDoc) {
            const plan = {
              user_id: userId,
              lesson_day: event.lesson_day,
              pairs: (planDoc.pairs ?? []).map((p) => ({
                item_id: String(p.item_id),
                skill: p.skill as import('@/lib/v2/practice').CoverageSkill,
                form: p.form ?? undefined,
                status: p.status as
                  | 'open'
                  | 'covered'
                  | 'carried_to_weak',
                answer_id:
                  typeof (p as { answer_id?: string }).answer_id === 'string'
                    ? (p as { answer_id?: string }).answer_id
                    : undefined,
              })),
            };
            const updated = applyCoverageResult({
              plan,
              questionType: event.question_type,
              item_id: event.item_id,
              answer_id: event.answer_id,
            });
            await V2CoveragePlanModel().updateOne(
              { user_id: userId, lesson_day: event.lesson_day },
              { $set: { pairs: updated.pairs } },
            );
          }
        } catch {
          // coverage update best-effort
        }
      }
      try {
        const { V2ReviewSessionModel } = await import(
          '@/lib/v2/mongo/models'
        );
        const stepSet: Record<string, unknown> = {
          [`steps.${event.step_index}.result`]: {
            correct: event.correct,
            at: now.toISOString(),
          },
          'resume.step': Number(event.step_index) + 1,
        };
        if (event.answer_id) {
          stepSet[`steps.${event.step_index}.answer_id`] = event.answer_id;
        }
        const reviewFilter =
          event.review_kind === 'week' && event.week != null
            ? {
                user_id: userId,
                kind: 'week' as const,
                week: event.week,
                local_date: localDate,
              }
            : {
                user_id: userId,
                local_date: localDate,
                $or: [{ kind: 'day' as const }, { kind: { $exists: false } }],
              };
        await V2ReviewSessionModel().updateOne(reviewFilter, {
          $set: stepSet,
        });
      } catch {
        // session update best-effort
      }
      break;
    }
    case 'review_round_done': {
      try {
        const { V2ReviewSessionModel } = await import(
          '@/lib/v2/mongo/models'
        );
        const reviewFilter =
          event.review_kind === 'week' && event.week != null
            ? {
                user_id: userId,
                kind: 'week' as const,
                week: event.week,
                local_date: localDate,
              }
            : {
                user_id: userId,
                local_date: localDate,
                $or: [{ kind: 'day' as const }, { kind: { $exists: false } }],
              };
        const sess = await V2ReviewSessionModel()
          .findOne(reviewFilter)
          .lean();
        if (sess) {
          const roundsDone = Math.max(
            Number(sess.rounds_done ?? 0),
            event.round,
          );
          const done = roundsDone >= Number(sess.rounds_total ?? 1);
          await V2ReviewSessionModel().updateOne(reviewFilter, {
            $set: {
              rounds_done: roundsDone,
              status: done ? 'done' : 'open',
              resume: {
                round: done ? roundsDone : roundsDone + 1,
                step: 0,
              },
              ...(done ? { done_at: now } : {}),
            },
          });
          if (event.round === 1) {
            // Rest day (story / light) weekly review never adds to the streak (23 §2 / §7.4).
            let onRestDay = false;
            try {
              const { isRestDay, loadStudyOrder } = await import(
                '@/lib/v2/progress/studyOrder'
              );
              const { learnerCurrentDay } = await import(
                '@/lib/v2/progress/learnerDay'
              );
              const cur = await learnerCurrentDay(userId, event.target_lang);
              onRestDay = isRestDay(loadStudyOrder(event.target_lang), cur);
            } catch {
              onRestDay = false;
            }
            if (!onRestDay) {
              activity = await bumpActivity(store, userId, localDate, {
                markStreak: true,
              });
              markStreak = true;
            } else {
              activity = await bumpActivity(store, userId, localDate, {});
            }
          }
          if (
            done &&
            event.review_kind === 'week' &&
            event.week != null
          ) {
            try {
              const { snapshotWeekReviewAfterCounts } = await import(
                '@/lib/v2/practice/weekReviewStore'
              );
              await snapshotWeekReviewAfterCounts({
                user_id: userId,
                week: event.week,
                local_date: localDate,
              });
            } catch {
              // best-effort
            }
          }
        }
      } catch {
        // best-effort
      }
      break;
    }
    case 'micro_clip_started':
    case 'micro_clip_finished':
    case 'micro_clip_reviewed': {
      // Progress docs live in v2_micro_progress; events are audit-only (no streak).
      activity = await bumpActivity(store, userId, localDate, {});
      break;
    }
    default: {
      const _exhaustive: never = event;
      void _exhaustive;
    }
  }

  const resultPayload = {
    lesson,
    next_day: nextDay,
    deck,
    activity,
  };

  await store.saveIdempotency(userId, event.event_id, event.kind, resultPayload);

  if (markStreak) {
    try {
      const { isRestDay, loadStudyOrder } = await import(
        '@/lib/v2/progress/studyOrder'
      );
      const { learnerCurrentDay } = await import(
        '@/lib/v2/progress/learnerDay'
      );
      const targetLang =
        'target_lang' in event && typeof event.target_lang === 'string'
          ? event.target_lang
          : 'pt-PT';
      const cur = await learnerCurrentDay(userId, targetLang);
      if (isRestDay(loadStudyOrder(targetLang), cur)) {
        markStreak = false;
      }
    } catch {
      /* keep markStreak */
    }
  }

  if (markStreak && opts.onStreakActivity) {
    await opts.onStreakActivity({ userId, localDate, timezone });
  }

  return {
    duplicate: false,
    local_date: localDate,
    ...resultPayload,
  };
}
