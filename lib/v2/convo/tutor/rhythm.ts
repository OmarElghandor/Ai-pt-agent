import { messageCompletesGoal } from '@/lib/v2/convo/goals/check';
import type { ConvoGoal } from '@/lib/v2/convo/goals/types';
import type { TutorItemMove, TutorThread, TutorThreadGoal } from './threadTypes';

export const NUDGE_SOFT_AT = 3;
export const NUDGE_PLAIN_AT = 5;
export const CORRECT_USES_TO_DONE = 2;

export type RhythmEvent =
  | { kind: 'correct_use'; goalId: string; uses: number; nowDone: boolean }
  | { kind: 'off_plan' }
  | { kind: 'on_plan' }
  | { kind: 'stuck'; goalId: string; count: number }
  | { kind: 'assisted'; goalId: string }
  | { kind: 'plan_done' };

/** Current item from plan pointer (skips done/assisted). */
export function currentRhythmGoal(
  thread: TutorThread,
): TutorThreadGoal | null {
  for (let i = thread.plan_pointer; i < thread.goals.length; i++) {
    const g = thread.goals[i]!;
    if (g.move !== 'done' && g.move !== 'assisted') {
      return g;
    }
  }
  return null;
}

export function advancePlanPointer(thread: TutorThread): void {
  while (
    thread.plan_pointer < thread.goals.length &&
    (thread.goals[thread.plan_pointer]!.move === 'done' ||
      thread.goals[thread.plan_pointer]!.move === 'assisted')
  ) {
    thread.plan_pointer += 1;
  }
}

export function isPlanDone(thread: TutorThread): boolean {
  return (
    thread.goals.length > 0 &&
    thread.goals.every((g) => g.move === 'done' || g.move === 'assisted')
  );
}

/**
 * Record a correct use of a goal. Done after 2 uses. Pointer forward only.
 * Every 2 items done → schedule a talk turn before the next teach (§3.3).
 */
export function recordCorrectUse(
  thread: TutorThread,
  goalId: string,
): RhythmEvent | null {
  const g = thread.goals.find((x) => x.id === goalId);
  if (!g || g.move === 'done' || g.move === 'assisted') return null;
  g.correct_uses = (g.correct_uses ?? 0) + 1;
  if (g.move === 'teach') g.move = 'try';
  else if (g.move === 'try') g.move = 'talk';
  let nowDone = false;
  if (g.correct_uses >= CORRECT_USES_TO_DONE) {
    g.move = 'done';
    nowDone = true;
    advancePlanPointer(thread);
    thread.items_done_since_talk = (thread.items_done_since_talk ?? 0) + 1;
    if ((thread.items_done_since_talk ?? 0) >= 2) {
      thread.pending_talk_turn = true;
      thread.items_done_since_talk = 0;
    }
  }
  thread.nudge_off_plan = 0;
  return {
    kind: 'correct_use',
    goalId,
    uses: g.correct_uses,
    nowDone,
  };
}

/** Clear pending talk after the free-chat turn ran. */
export function clearPendingTalkTurn(thread: TutorThread): void {
  thread.pending_talk_turn = false;
}

/** Learner message away from current plan item. */
export function recordOffPlan(thread: TutorThread): number {
  thread.nudge_off_plan += 1;
  return thread.nudge_off_plan;
}

export function recordOnPlan(thread: TutorThread): void {
  thread.nudge_off_plan = 0;
}

/**
 * Advance move teach → try after teach was shown (without requiring a use).
 */
export function afterTeachShown(thread: TutorThread, goalId: string): void {
  const g = thread.goals.find((x) => x.id === goalId);
  if (g && g.move === 'teach') g.move = 'try';
}

/** Mark assisted and advance (second مش عارف). */
export function markAssistedAndAdvance(
  thread: TutorThread,
  goalId: string,
): void {
  const g = thread.goals.find((x) => x.id === goalId);
  if (!g) return;
  g.move = 'assisted';
  advancePlanPointer(thread);
  thread.nudge_off_plan = 0;
  thread.items_done_since_talk = (thread.items_done_since_talk ?? 0) + 1;
  if ((thread.items_done_since_talk ?? 0) >= 2) {
    thread.pending_talk_turn = true;
    thread.items_done_since_talk = 0;
  }
}

export type StuckState = Record<string, number>;

export function bumpStuck(stuck: StuckState, goalId: string): number {
  stuck[goalId] = (stuck[goalId] ?? 0) + 1;
  return stuck[goalId]!;
}

/** NOW line for the tutor prompt. */
export function formatNowLine(opts: {
  thread: TutorThread | null;
  defs: ConvoGoal[];
  softNudge?: boolean;
  plainNudge?: boolean;
}): string {
  if (!opts.thread || opts.thread.type === 'chat' || !opts.thread.goals.length) {
    return 'chat freely';
  }
  if (isPlanDone(opts.thread)) {
    return 'plan done — short Egyptian note, then continue with weak items or offer 2 related topic chips';
  }
  const cur = currentRhythmGoal(opts.thread);
  if (!cur) return 'chat freely';
  const def = opts.defs.find((d) => d.id === cur.id);
  const item = def?.examples_tl?.[0] ?? cur.id;
  const teachLine = def?.teach?.tl ?? '';
  if (opts.plainNudge) {
    return `move: talk · plain Egyptian nudge back to: ${item} (تعالى نكمّل…)`;
  }
  if (opts.softNudge) {
    return `move: talk · soft nudge — lean toward: ${item}`;
  }
  if (opts.thread.pending_talk_turn) {
    return 'move: talk · chat freely — max 2 short sentences, end with one question (code will teach next after this)';
  }
  if (cur.move === 'teach') {
    return `react only — code will append teach+try for: ${item}${teachLine ? ` (${teachLine})` : ''}`;
  }
  if (cur.move === 'try') {
    return `react only — recast if needed; code will append the same or next try for: ${item}`;
  }
  return `move: talk · lean toward: ${item} · max 2 sentences, end with a question`;
}

/** Check learner text against open defs; return completed goal ids (code check). */
export function goalsUsedInMessage(
  learnerText: string,
  defs: ConvoGoal[],
  threadGoals: TutorThreadGoal[],
): string[] {
  const openIds = new Set(
    threadGoals
      .filter((g) => g.move !== 'done' && g.move !== 'assisted')
      .map((g) => g.id),
  );
  const hit: string[] = [];
  for (const def of defs) {
    if (!openIds.has(def.id)) continue;
    if (messageCompletesGoal(learnerText, def)) hit.push(def.id);
  }
  return hit;
}

export function nudgeKind(
  offPlan: number,
): 'none' | 'soft' | 'plain' {
  if (offPlan >= NUDGE_PLAIN_AT) return 'plain';
  if (offPlan >= NUDGE_SOFT_AT) return 'soft';
  return 'none';
}

export function nextMoveAfter(move: TutorItemMove): TutorItemMove {
  if (move === 'teach') return 'try';
  if (move === 'try') return 'talk';
  return move;
}
