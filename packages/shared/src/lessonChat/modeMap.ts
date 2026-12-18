import type { LessonChatTurn } from './types';

export type PlayMode = 'chat' | 'pages';

export const PLAY_MODE_KEY = 'v2.lesson.playMode';
export const NOUR_MUTE_KEY = 'v2.lesson.nourMute';
export const SKIP_WAITS_KEY = 'v2.lesson.skipWaits';

export function defaultPlayMode(): PlayMode {
  return 'chat';
}

/** Map a chat turn to page-mode resume fields. */
export function turnToResume(turn: LessonChatTurn): {
  step_id: string;
  item_index?: number;
  turn_index: number;
} {
  return {
    step_id: turn.stepId,
    item_index: turn.itemIndex,
    turn_index: turn.index,
  };
}

/** Find the turn index for a page-mode position (step + optional item index). */
export function resumeToTurnIndex(
  turns: LessonChatTurn[],
  resume: { step_id: string; item_index?: number; turn_index?: number } | null,
): number {
  if (!resume) return 0;
  if (
    typeof resume.turn_index === 'number' &&
    resume.turn_index >= 0 &&
    resume.turn_index < turns.length
  ) {
    return resume.turn_index;
  }
  const sameStep = turns.filter((t) => t.stepId === resume.step_id);
  if (!sameStep.length) return 0;
  if (typeof resume.item_index === 'number') {
    const match = sameStep.find((t) => t.itemIndex === resume.item_index);
    if (match) return match.index;
  }
  return sameStep[0]!.index;
}

/** Page-mode href for the current step (toggle to صفحات). */
export function pageHrefForStep(day: number, stepId: string): string {
  if (stepId === 'day_questions') return `/day/${day}/questions`;
  if (stepId === 'find_image') return `/day/${day}/find-image`;
  return `/day/${day}/page/${stepId}`;
}

export function chatHrefForDay(day: number): string {
  return `/day/${day}/chat`;
}
