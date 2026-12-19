import type {
  ReviewSession,
  ReviewStep,
  ReviewTodayResponse,
} from '@a-z-talkie/shared';

export function toReviewSession(data: ReviewTodayResponse): ReviewSession {
  return {
    local_date: data.local_date,
    budget_minutes: data.budget_minutes ?? 14,
    window: (data.window ?? []).map((w) => ({
      day: w.day,
      position: w.position ?? 0,
    })),
    steps: (data.steps ?? []) as ReviewStep[],
    rounds_total: data.rounds_total ?? 1,
    rounds_done: data.rounds_done ?? 0,
    status: data.status ?? 'open',
    resume: data.resume ?? { round: 1, step: 0 },
    empty: data.empty,
    empty_reason: data.empty_reason,
    completed_days: data.completed_days,
    current_day: data.current_day,
    learner_name: data.learner_name,
    kind: data.kind,
    week: data.week ?? undefined,
    locked: data.locked,
    opens_after_day: data.opens_after_day,
    week_counts_before: data.week_counts_before ?? null,
    week_counts_after: data.week_counts_after ?? null,
  };
}
