/**
 * Load shared new-card budget inputs for session builders (U1).
 */

import { getAuthDb } from '@/lib/v2/auth/getAuthDb';
import { findV2UserDoc } from '@/lib/v2/auth/v2UserDoc';
import { normalizePractice, type V2User } from '@/lib/v2/auth/types';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2ItemStateModel } from '@/lib/v2/mongo/models';
import {
  backlogClearedFromDue,
  estimateNormalDue,
  RETURN_AFTER_BREAK_LINE,
  type DailyNewLedger,
  type PracticePace,
} from './newCardBudget';
import {
  computeEffectiveAutomaticCap,
  loadOrInitDailyLedger,
  loadUserPace,
} from './sharedNewBudget';

export type TodayNewBudgetContext = {
  pace: PracticePace;
  ledger: DailyNewLedger;
  effectiveAutomaticCap: number;
  dueToday: number;
  normalDue: number;
  daysAway: number;
  backlogCleared: boolean;
  returnAfterBreakLine: string | null;
};

function daysBetweenLocalDates(a: string, b: string): number {
  const ta = new Date(`${a}T12:00:00Z`).getTime();
  const tb = new Date(`${b}T12:00:00Z`).getTime();
  return Math.max(0, Math.floor((tb - ta) / 86400000));
}

function practiceDueHistory(
  practice: V2User['practice'] | null | undefined,
  rawPractice?: Record<string, unknown> | null,
): number[] {
  const fromNormalized = practice as { due_counts_last_7?: unknown } | null;
  const raw =
    rawPractice?.due_counts_last_7 ??
    fromNormalized?.due_counts_last_7;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((n) => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0))
    .slice(-7);
}

export async function countDueCardsNow(
  userId: string,
  now: Date,
): Promise<number> {
  if (!mongoConfigured()) return 0;
  await connectMongo();
  const dueAtLte = now.toISOString();
  const n = await V2ItemStateModel().countDocuments({
    user_id: userId,
    opt_in_card: { $ne: false },
    $or: [
      { 'card.dueAt': { $lte: dueAtLte } },
      { 'card.dueAt': null },
    ],
    'card.masteryLevel': { $ne: 'mastered' },
  });
  return n;
}

export async function loadTodayNewBudgetContext(opts: {
  userId: string;
  local_date: string;
  timeZone?: string;
  now?: Date;
}): Promise<TodayNewBudgetContext> {
  const now = opts.now ?? new Date();
  const tz = opts.timeZone ?? 'UTC';
  const pace = await loadUserPace(opts.userId);
  const ledger = await loadOrInitDailyLedger(opts.userId, opts.local_date);
  const dueToday = await countDueCardsNow(opts.userId, now);

  let daysAway = 0;
  let normalDue = 20;
  try {
    const db = await getAuthDb();
    const doc = await findV2UserDoc(db, opts.userId);
    const practiceRaw = (doc as Record<string, unknown> | null)?.practice as
      | Record<string, unknown>
      | undefined;
    const practice = normalizePractice(practiceRaw, {
      local_date: opts.local_date,
    });
    normalDue = estimateNormalDue(
      practiceDueHistory(practice, practiceRaw ?? null),
    );
    const streak = doc?.streak as { last_active_day?: string | null } | null;
    const last = streak?.last_active_day ?? null;
    if (last && last < opts.local_date) {
      daysAway = daysBetweenLocalDates(last, opts.local_date);
    }
  } catch {
    normalDue = estimateNormalDue([]);
  }

  const backlogCleared = backlogClearedFromDue({
    daysAway,
    dueToday,
    normalDue,
  });
  const effectiveAutomaticCap = computeEffectiveAutomaticCap({
    pace,
    dueToday,
    normalDue,
    daysAway,
    backlogCleared,
  });

  return {
    pace,
    ledger,
    effectiveAutomaticCap,
    dueToday,
    normalDue,
    daysAway,
    backlogCleared,
    returnAfterBreakLine:
      daysAway >= 3 && !backlogCleared ? RETURN_AFTER_BREAK_LINE : null,
  };
}

export async function persistDueCountSnapshot(opts: {
  userId: string;
  local_date: string;
  dueToday: number;
}): Promise<void> {
  try {
    const db = await getAuthDb();
    const doc = await findV2UserDoc(db, opts.userId);
    const practice = normalizePractice(
      (doc as Record<string, unknown> | null)?.practice,
      { local_date: opts.local_date },
    );
    const hist = practiceDueHistory(practice);
    if (hist[hist.length - 1] === opts.dueToday) return;
    const next = [...hist, opts.dueToday].slice(-7);
    const { updateV2UserDoc } = await import('@/lib/v2/auth/v2UserDoc');
    await updateV2UserDoc(db, opts.userId, {
      'practice.due_counts_last_7': next,
    });
  } catch {
    // best-effort rolling average
  }
}