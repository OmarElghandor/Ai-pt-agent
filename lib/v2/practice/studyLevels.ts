/**
 * Study levels for daily review (21-daily-review §3).
 * Reuses practice.pace; numbers win over older 21-vocab-levels §4.1 defaults.
 */

import type { PracticePace } from './newCardBudget';
import { normalizePracticePace } from './newCardBudget';
import { toArDigits } from '@/lib/v2/formatAr';

export type StudyLevel = PracticePace;

const SESSION_CAP_DEFAULTS: Record<StudyLevel, number> = {
  light: 20,
  normal: 30,
  intense: 40,
};

const SESSION_CAP_ENV: Record<StudyLevel, string> = {
  light: 'REVIEW_SESSION_CAP_LIGHT',
  normal: 'REVIEW_SESSION_CAP_NORMAL',
  intense: 'REVIEW_SESSION_CAP_INTENSE',
};

/** Expected minutes shown in UI (never raw card counts). */
export const STUDY_LEVEL_MINUTES: Record<StudyLevel, number> = {
  light: 15,
  normal: 30,
  intense: 60,
};

export const STUDY_LEVEL_LABEL_AR: Record<StudyLevel, string> = {
  light: 'خفيف',
  normal: 'عادي',
  intense: 'مكثّف',
};

/** Max sessions offered per level (optional second/third). */
export function sessionsForLevel(level: StudyLevel): {
  default: number;
  max: number;
} {
  if (level === 'light') return { default: 1, max: 2 };
  if (level === 'intense') return { default: 2, max: 3 };
  return { default: 2, max: 2 };
}

export function reviewSessionCapForLevel(
  level: StudyLevel,
  env: NodeJS.ProcessEnv = process.env,
): number {
  const key = SESSION_CAP_ENV[level];
  const raw = env[key]?.trim();
  if (raw) {
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) return Math.floor(n);
  }
  const fallback = env.REVIEW_SESSION_CAP?.trim();
  if (fallback) {
    const n = Number(fallback);
    if (Number.isFinite(n) && n > 0) return Math.floor(n);
  }
  return SESSION_CAP_DEFAULTS[level];
}

/** Map onboarding / settings minutes → study level. */
export function studyLevelFromMinutes(minutes: number): StudyLevel {
  const m = Math.round(minutes);
  if (m <= 15) return 'light';
  if (m <= 35) return 'normal';
  return 'intense';
}

/** Preferred display minutes for a level (onboarding options). */
export function minutesForStudyLevel(level: StudyLevel): number {
  return STUDY_LEVEL_MINUTES[level];
}

export function studyLevelHomeLabel(level: StudyLevel): string {
  const mins = STUDY_LEVEL_MINUTES[level];
  return `${STUDY_LEVEL_LABEL_AR[level]} · ~${toArDigits(mins)} دقيقة`;
}

/**
 * Effective pace for `localDate`: pending_pace applies from pending_pace_from.
 * Until that date, keep current pace.
 */
export function effectiveStudyLevel(opts: {
  pace?: unknown;
  pending_pace?: unknown;
  pending_pace_from?: unknown;
  localDate: string;
}): StudyLevel {
  const current = normalizePracticePace(opts.pace);
  const pending = opts.pending_pace;
  const from =
    typeof opts.pending_pace_from === 'string' ? opts.pending_pace_from : null;
  if (
    (pending === 'light' || pending === 'normal' || pending === 'intense') &&
    from &&
    opts.localDate >= from
  ) {
    return pending;
  }
  return current;
}

/** Next local date YYYY-MM-DD (calendar +1, no TZ). */
export function nextLocalDate(localDate: string): string {
  const [y, m, d] = localDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() + 1);
  return dt.toISOString().slice(0, 10);
}

/**
 * Schedule a pace change from the next local day.
 * Returns patch fields for v2_users.practice.
 */
export function scheduleStudyLevelChange(opts: {
  currentPace: StudyLevel;
  nextPace: StudyLevel;
  localDate: string;
}): {
  pace: StudyLevel;
  pending_pace: StudyLevel | null;
  pending_pace_from: string | null;
} {
  if (opts.nextPace === opts.currentPace) {
    return {
      pace: opts.currentPace,
      pending_pace: null,
      pending_pace_from: null,
    };
  }
  return {
    pace: opts.currentPace,
    pending_pace: opts.nextPace,
    pending_pace_from: nextLocalDate(opts.localDate),
  };
}

/**
 * Apply pending pace when the local date reaches pending_pace_from
 * (call when loading today's budget / home).
 */
export function applyPendingStudyLevel(opts: {
  pace?: unknown;
  pending_pace?: unknown;
  pending_pace_from?: unknown;
  localDate: string;
}): {
  pace: StudyLevel;
  pending_pace: StudyLevel | null;
  pending_pace_from: string | null;
  changed: boolean;
} {
  const current = normalizePracticePace(opts.pace);
  const pending = opts.pending_pace;
  const from =
    typeof opts.pending_pace_from === 'string' ? opts.pending_pace_from : null;
  if (
    (pending === 'light' || pending === 'normal' || pending === 'intense') &&
    from &&
    opts.localDate >= from
  ) {
    return {
      pace: pending,
      pending_pace: null,
      pending_pace_from: null,
      changed: pending !== current,
    };
  }
  return {
    pace: current,
    pending_pace:
      pending === 'light' || pending === 'normal' || pending === 'intense'
        ? pending
        : null,
    pending_pace_from: from,
    changed: false,
  };
}

export const NUDGE_DOWN_MESSAGE =
  'المراجعات بتتراكم، تحب تنزل لـ خفيف لفترة؟';
export const NUDGE_UP_MESSAGE =
  'ماشاء الله، ثابت في المراجعات. تحب ترفع المستوى؟';

/**
 * Go-down nudge once after 3 consecutive days with leftover > one session cap.
 * `shown` prevents showing again.
 */
export function shouldShowNudgeDown(opts: {
  overflowDaysInARow: number;
  alreadyShown: boolean;
}): boolean {
  if (opts.alreadyShown) return false;
  return opts.overflowDaysInARow >= 3;
}

/**
 * Go-up nudge once after 7 clean days on light or normal.
 */
export function shouldShowNudgeUp(opts: {
  cleanDaysInARow: number;
  level: StudyLevel;
  alreadyShown: boolean;
}): boolean {
  if (opts.alreadyShown) return false;
  if (opts.level === 'intense') return false;
  return opts.cleanDaysInARow >= 7;
}

/** Overflow = leftover cards strictly greater than one session's cap. */
export function dayHadOverflow(opts: {
  leftoverCount: number;
  sessionCap: number;
}): boolean {
  return opts.leftoverCount > opts.sessionCap;
}

export function dayWasClean(opts: {
  leftoverCount: number;
  morningDone: boolean;
  eveningDone: boolean;
  sessionsExpected: number;
}): boolean {
  if (opts.leftoverCount > 0) return false;
  if (opts.sessionsExpected >= 2) {
    return opts.morningDone && opts.eveningDone;
  }
  return opts.morningDone;
}
