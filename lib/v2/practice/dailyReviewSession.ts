/**
 * Daily flashcard review: two sessions a day (21-daily-review §1–§2).
 * Pure helpers — persistence and Mongo live on the caller.
 */

import { localDateString, startOfLocalDay } from '@/lib/v2/progress/localDate';
import { toArDigits } from '@/lib/v2/formatAr';
import {
  reviewSessionCapForLevel,
  type StudyLevel,
} from './studyLevels';

export type DailyReviewSlot = 'morning' | 'evening';

export type DailyReviewCardKind = 'new' | 'due' | 'morning_miss';

export type DailyReviewCard = {
  item_id: string;
  kind: DailyReviewCardKind;
};

export type DailyReviewSplit = {
  morning: DailyReviewCard[];
  evening: DailyReviewCard[];
  /** Due/new that did not fit either session cap — roll to tomorrow morning by priority. */
  leftover: DailyReviewCard[];
  new_count: number;
  review_count: number;
};

export type DailyReviewSessionStatus = 'pending' | 'open' | 'done';

export type DailyReviewDayState = {
  morning_status: DailyReviewSessionStatus;
  evening_status: DailyReviewSessionStatus;
  morning_ended_at: string | null;
  morning_miss_ids: string[];
  soft_lock_ack: boolean;
  evening_notified: boolean;
};

export type DailyReviewHomeRow = {
  slot: DailyReviewSlot;
  status: 'done' | 'ready' | 'locked';
  count: number;
  /** Approximate minutes (≈30s/card). */
  minutes: number;
  /** Local clock hour for locked evening unlock, or null. */
  unlock_hour: number | null;
  label: string;
};

/** Layer A home row while work deck is intensive (25 §5). */
export type DailyReviewWorkHomeRow = {
  status: 'done' | 'ready';
  count: number;
  minutes: number;
  label: string;
  href: string;
  deck_ref: string;
};

export type DailyReviewHomeCard = {
  title: string;
  morning: DailyReviewHomeRow;
  evening: DailyReviewHomeRow;
  /** Present while the work deck is intensive. */
  work_row?: DailyReviewWorkHomeRow | null;
  quiet_line: string;
  both_done: boolean;
  both_done_line: string | null;
  next_line: string | null;
  streak_extra_mark: boolean;
  evening_notification: string | null;
  level_label: string | null;
  nudge: { kind: 'down' | 'up'; message: string } | null;
  counts: {
    new: number;
    review: number;
    morning_misses: number;
    morning: number;
    evening: number;
  };
};

const DEFAULT_SESSION_CAP = 30;
const DEFAULT_GAP_HOURS = 4;
const EVENING_HOUR = 18;
const SECONDS_PER_CARD = 30;

export function reviewSessionCap(
  env: NodeJS.ProcessEnv = process.env,
  level?: StudyLevel,
): number {
  if (level) return reviewSessionCapForLevel(level, env);
  const raw = env.REVIEW_SESSION_CAP?.trim();
  if (raw) {
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) return Math.floor(n);
  }
  return DEFAULT_SESSION_CAP;
}

export function reviewSessionGapHours(
  env: NodeJS.ProcessEnv = process.env,
): number {
  const raw = env.REVIEW_SESSION_GAP_HOURS?.trim();
  if (raw) {
    const n = Number(raw);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return DEFAULT_GAP_HOURS;
}

export function emptyDailyReviewDayState(): DailyReviewDayState {
  return {
    morning_status: 'pending',
    evening_status: 'pending',
    morning_ended_at: null,
    morning_miss_ids: [],
    soft_lock_ack: false,
    evening_notified: false,
  };
}

/**
 * Split today's candidates into morning / evening / leftover.
 * `newIds` and `dueIds` must already be priority-sorted (highest first).
 * New cards only go in morning. Evening gets leftover due + morning misses.
 */
export function splitDailyReviewQueue(opts: {
  newIds: string[];
  dueIds: string[];
  morningMissIds?: string[];
  sessionCap?: number;
}): DailyReviewSplit {
  const cap = Math.max(1, Math.floor(opts.sessionCap ?? DEFAULT_SESSION_CAP));
  const newIds = uniqueKeepOrder(opts.newIds);
  const dueIds = uniqueKeepOrder(opts.dueIds).filter(
    (id) => !newIds.includes(id),
  );
  const missIds = uniqueKeepOrder(opts.morningMissIds ?? []).filter(
    (id) => !newIds.includes(id),
  );

  const morning: DailyReviewCard[] = [];
  const seen = new Set<string>();

  for (const id of newIds) {
    if (morning.length >= cap) break;
    if (seen.has(id)) continue;
    seen.add(id);
    morning.push({ item_id: id, kind: 'new' });
  }
  for (const id of dueIds) {
    if (morning.length >= cap) break;
    if (seen.has(id)) continue;
    seen.add(id);
    morning.push({ item_id: id, kind: 'due' });
  }

  const evening: DailyReviewCard[] = [];
  const leftover: DailyReviewCard[] = [];

  for (const id of missIds) {
    if (seen.has(id) && !morning.some((c) => c.item_id === id)) {
      // already placed elsewhere
    }
    if (evening.some((c) => c.item_id === id)) continue;
    if (evening.length < cap) {
      evening.push({ item_id: id, kind: 'morning_miss' });
    } else {
      leftover.push({ item_id: id, kind: 'morning_miss' });
    }
  }

  for (const id of dueIds) {
    if (morning.some((c) => c.item_id === id)) continue;
    if (evening.some((c) => c.item_id === id)) continue;
    if (evening.length < cap) {
      evening.push({ item_id: id, kind: 'due' });
    } else {
      leftover.push({ item_id: id, kind: 'due' });
    }
  }

  // New cards that did not fit morning roll to tomorrow (not evening).
  for (const id of newIds) {
    if (morning.some((c) => c.item_id === id)) continue;
    leftover.push({ item_id: id, kind: 'new' });
  }

  return {
    morning,
    evening,
    leftover,
    new_count: morning.filter((c) => c.kind === 'new').length,
    review_count:
      morning.filter((c) => c.kind === 'due').length +
      evening.filter((c) => c.kind === 'due' || c.kind === 'morning_miss')
        .length,
  };
}

/**
 * Merge morning misses into an existing evening queue (after morning ends).
 * Misses go to the front; then remaining due; respect cap; overflow → leftover.
 */
export function mergeMorningMissesIntoEvening(opts: {
  evening: DailyReviewCard[];
  morningMissIds: string[];
  sessionCap?: number;
}): { evening: DailyReviewCard[]; leftover: DailyReviewCard[] } {
  const cap = Math.max(1, Math.floor(opts.sessionCap ?? DEFAULT_SESSION_CAP));
  const missCards: DailyReviewCard[] = uniqueKeepOrder(opts.morningMissIds).map(
    (id) => ({ item_id: id, kind: 'morning_miss' as const }),
  );
  const rest = opts.evening.filter(
    (c) => !opts.morningMissIds.includes(c.item_id),
  );
  const merged = [...missCards, ...rest];
  const seen = new Set<string>();
  const evening: DailyReviewCard[] = [];
  const leftover: DailyReviewCard[] = [];
  for (const c of merged) {
    if (seen.has(c.item_id)) continue;
    seen.add(c.item_id);
    if (evening.length < cap) evening.push(c);
    else leftover.push(c);
  }
  return { evening, leftover };
}

/** Ratings that count as a morning miss for the evening session (صعب / again). */
export function isMorningMissRating(rating: string | null | undefined): boolean {
  return rating === 'again';
}

export function morningMissIdsFromRatings(
  ratings: Array<{ item_id: string; rating?: string | null }>,
): string[] {
  return ratings
    .filter((r) => isMorningMissRating(r.rating))
    .map((r) => r.item_id);
}

/**
 * Evening unlock = max(morningEnded + gap, local 18:00 that day).
 * If morning never ended, unlock is still local 18:00 (soft lock still applies).
 */
export function eveningUnlockAt(opts: {
  localDate: string;
  timeZone?: string;
  morningEndedAt?: Date | string | null;
  gapHours?: number;
  eveningHour?: number;
}): Date {
  const tz = opts.timeZone ?? 'UTC';
  const gap = opts.gapHours ?? DEFAULT_GAP_HOURS;
  const hour = opts.eveningHour ?? EVENING_HOUR;
  const sixPm = localDateAtHour(opts.localDate, hour, tz);

  if (!opts.morningEndedAt) return sixPm;
  const ended =
    typeof opts.morningEndedAt === 'string'
      ? new Date(opts.morningEndedAt)
      : opts.morningEndedAt;
  if (Number.isNaN(ended.getTime())) return sixPm;
  const afterGap = new Date(ended.getTime() + gap * 60 * 60 * 1000);
  return afterGap.getTime() > sixPm.getTime() ? afterGap : sixPm;
}

export function eveningGate(opts: {
  now: Date;
  unlockAt: Date;
  softLockAck: boolean;
  morningDone: boolean;
}): {
  ready: boolean;
  locked: boolean;
  soft_lock_needed: boolean;
  can_start_early: boolean;
} {
  if (!opts.morningDone) {
    // First session of the day is always morning — evening not offered yet.
    return {
      ready: false,
      locked: true,
      soft_lock_needed: false,
      can_start_early: false,
    };
  }
  if (opts.now.getTime() >= opts.unlockAt.getTime()) {
    return {
      ready: true,
      locked: false,
      soft_lock_needed: false,
      can_start_early: false,
    };
  }
  if (opts.softLockAck) {
    return {
      ready: true,
      locked: false,
      soft_lock_needed: false,
      can_start_early: true,
    };
  }
  return {
    ready: false,
    locked: true,
    soft_lock_needed: true,
    can_start_early: true,
  };
}

/**
 * If morning was never started, the first session is morning regardless of clock.
 */
export function resolvePlaySlot(opts: {
  morningStatus: DailyReviewSessionStatus;
  eveningStatus: DailyReviewSessionStatus;
  requested?: DailyReviewSlot | null;
}): DailyReviewSlot {
  if (opts.morningStatus !== 'done') return 'morning';
  if (opts.requested === 'morning') return 'morning';
  return 'evening';
}

export function approxSessionMinutes(cardCount: number): number {
  return Math.max(1, Math.round((cardCount * SECONDS_PER_CARD) / 60));
}

export function localUnlockHour(
  unlockAt: Date,
  timeZone = 'UTC',
): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: 'numeric',
      hourCycle: 'h23',
    }).formatToParts(unlockAt);
    const h = parts.find((p) => p.type === 'hour')?.value;
    if (h != null) return Number(h);
  } catch {
    // fall through
  }
  return unlockAt.getUTCHours();
}

export function buildDailyReviewHomeCard(opts: {
  split: DailyReviewSplit;
  state: DailyReviewDayState;
  now: Date;
  localDate: string;
  timeZone?: string;
  tomorrowMorningCount?: number;
  sessionCap?: number;
  /** Small level line under the title (21-daily-review §3). */
  level_label?: string | null;
  nudge?: { kind: 'down' | 'up'; message: string } | null;
  /** Layer A row while work intensive (25 §5). Quiet line stays B-only. */
  work_row?: DailyReviewWorkHomeRow | null;
}): DailyReviewHomeCard {
  const tz = opts.timeZone ?? 'UTC';
  const morningDone = opts.state.morning_status === 'done';
  const eveningDone = opts.state.evening_status === 'done';
  const unlockAt = eveningUnlockAt({
    localDate: opts.localDate,
    timeZone: tz,
    morningEndedAt: opts.state.morning_ended_at,
  });
  const gate = eveningGate({
    now: opts.now,
    unlockAt,
    softLockAck: opts.state.soft_lock_ack,
    morningDone,
  });
  const unlockHour = localUnlockHour(unlockAt, tz);
  const morningCount = opts.split.morning.length;
  const eveningCount = opts.split.evening.length;
  const missCount =
    opts.state.morning_miss_ids.length ||
    opts.split.evening.filter((c) => c.kind === 'morning_miss').length;

  const morningStatus: DailyReviewHomeRow['status'] = morningDone
    ? 'done'
    : 'ready';
  const eveningStatus: DailyReviewHomeRow['status'] = eveningDone
    ? 'done'
    : gate.ready
      ? 'ready'
      : 'locked';

  const morningRow: DailyReviewHomeRow = {
    slot: 'morning',
    status: morningStatus,
    count: morningCount,
    minutes: approxSessionMinutes(morningCount),
    unlock_hour: null,
    label: morningDone
      ? 'جلسة الصبح ✓'
      : `جلسة الصبح · ${toArDigits(morningCount)} كارت · ~${toArDigits(approxSessionMinutes(morningCount))} دقيقة`,
  };

  const eveningRow: DailyReviewHomeRow = {
    slot: 'evening',
    status: eveningStatus,
    count: eveningCount,
    minutes: approxSessionMinutes(eveningCount),
    unlock_hour: eveningStatus === 'locked' ? unlockHour : null,
    label: eveningDone
      ? 'جلسة الليل ✓'
      : eveningStatus === 'ready'
        ? `جاهزة · ${toArDigits(eveningCount)} كارت`
        : `جلسة الليل · تفتح الساعة ${toArDigits(unlockHour)}`,
  };

  const quiet = `${toArDigits(opts.split.new_count)} كارت جديد · ${toArDigits(opts.split.review_count)} مراجعة · ${toArDigits(missCount)} غلطات من الصبح`;

  const bothDone = morningDone && eveningDone;
  const tomorrow =
    opts.tomorrowMorningCount ??
    opts.split.leftover.length + (bothDone ? 0 : 0);

  let eveningNotification: string | null = null;
  if (
    morningDone &&
    !eveningDone &&
    gate.ready &&
    !opts.state.evening_notified
  ) {
    eveningNotification = `جلسة الليل جاهزة · ${toArDigits(eveningCount)} كارت`;
  }

  return {
    title: 'مراجعة النهارده',
    morning: morningRow,
    evening: eveningRow,
    work_row: opts.work_row ?? null,
    quiet_line: quiet,
    both_done: bothDone,
    both_done_line: bothDone ? 'خلصت مراجعة النهارده ✓' : null,
    next_line: bothDone
      ? `بكرة الصبح · ${toArDigits(Math.max(tomorrow, opts.split.leftover.length))} كارت`
      : null,
    streak_extra_mark: bothDone,
    evening_notification: eveningNotification,
    level_label: opts.level_label ?? null,
    nudge: opts.nudge ?? null,
    counts: {
      new: opts.split.new_count,
      review: opts.split.review_count,
      morning_misses: missCount,
      morning: morningCount,
      evening: eveningCount,
    },
  };
}

/** Soft-lock copy (shown once). */
export const EVENING_SOFT_LOCK_MESSAGE =
  'الأحسن تكمّلها بالليل، هتفتكرها أحسن';

export const EVENING_SOFT_LOCK_CONTINUE = 'كمّل دلوقتي';
export const EVENING_SOFT_LOCK_WAIT = 'تمام، بالليل';

function uniqueKeepOrder(ids: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** Instant for YYYY-MM-DD at `hour`:00 in `timeZone`. */
export function localDateAtHour(
  localDate: string,
  hour: number,
  timeZone = 'UTC',
): Date {
  const noon = new Date(`${localDate}T12:00:00.000Z`);
  let cursor = noon;
  for (let i = 0; i < 3; i++) {
    const ld = localDateString(cursor, timeZone);
    if (ld === localDate) break;
    const [py, pm, pd] = ld.split('-').map(Number);
    const [ty, tm, td] = localDate.split('-').map(Number);
    const diff =
      Date.UTC(ty!, tm! - 1, td!) - Date.UTC(py!, pm! - 1, pd!);
    cursor = new Date(cursor.getTime() + diff);
  }
  const midnight = startOfLocalDay(cursor, timeZone, 0);
  return new Date(midnight.getTime() + hour * 60 * 60 * 1000);
}
