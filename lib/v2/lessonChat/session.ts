import type { LessonChatTurn } from './types';

/**
 * Visible chat session cursor: only turns up to `activeIndex` are shown,
 * and the next turn appears only after `completeTurn`.
 */
export type LessonChatCursor = {
  activeIndex: number;
  completed: boolean;
};

export function startCursor(startIndex = 0): LessonChatCursor {
  return { activeIndex: Math.max(0, startIndex), completed: false };
}

export function visibleTurns(
  turns: LessonChatTurn[],
  cursor: LessonChatCursor,
): LessonChatTurn[] {
  return visibleWindow(turns, 0, cursor.activeIndex);
}

/**
 * Chat view window (§11 / C1.3): only turns from `historyFloor` through
 * `activeIndex`. Resume sets floor = startIndex so the earlier thread is
 * not rebuilt.
 */
export function visibleWindow(
  turns: LessonChatTurn[],
  historyFloor: number,
  activeIndex: number,
): LessonChatTurn[] {
  if (!turns.length) return [];
  const floor = Math.max(0, Math.min(historyFloor, turns.length - 1));
  const end = Math.min(Math.max(activeIndex, floor), turns.length - 1);
  return turns.slice(floor, end + 1);
}

/** Advance after the learner acts on the current turn. */
export function completeTurn(
  turns: LessonChatTurn[],
  cursor: LessonChatCursor,
): LessonChatCursor {
  if (cursor.completed) return cursor;
  if (cursor.activeIndex >= turns.length - 1) {
    return { ...cursor, completed: true };
  }
  return { activeIndex: cursor.activeIndex + 1, completed: false };
}

/** Next turn must not be visible until current is completed. */
export function assertTurnGating(
  turns: LessonChatTurn[],
  cursor: LessonChatCursor,
): { ok: true } | { ok: false; reason: string } {
  const visible = visibleTurns(turns, cursor);
  if (visible.length !== cursor.activeIndex + 1 && !cursor.completed) {
    if (turns.length === 0) return { ok: true };
    if (cursor.activeIndex >= turns.length) {
      return { ok: false, reason: 'active past end' };
    }
  }
  const next = turns[cursor.activeIndex + 1];
  if (next && visible.some((t) => t.index === next.index)) {
    return { ok: false, reason: 'next turn visible before action' };
  }
  return { ok: true };
}
