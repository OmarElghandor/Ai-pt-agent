/**
 * Persisted shared new-card budget helpers (21 §4 / U1).
 */

import { getAuthDb } from '@/lib/v2/auth/getAuthDb';
import { findV2UserDoc, updateV2UserDoc } from '@/lib/v2/auth/v2UserDoc';
import {
  normalizeDailyNewLedger,
  normalizePractice,
  type V2User,
} from '@/lib/v2/auth/types';
import { userLocalDate } from '@/lib/v2/progress/userLocalDate';
import {
  automaticNewAllowedAfterBreak,
  baseNewPerDay,
  emptyDailyNewLedger,
  normalizePracticePace,
  recordNewCards,
  remainingNewSlots,
  shrinkNewBudget,
  type DailyNewLedger,
  type NewCardSource,
  type PracticePace,
} from './newCardBudget';

export type { DailyNewLedger, NewCardSource, PracticePace };

function practiceFromDoc(
  doc: Record<string, unknown> | null | undefined,
  local_date: string,
): V2User['practice'] {
  return normalizePractice(doc?.practice, { local_date });
}

/** Learner pace from v2_users.practice (default normal); applies pending from next day. */
export async function loadUserPace(userId: string): Promise<PracticePace> {
  if (!userId) return 'normal';
  try {
    const db = await getAuthDb();
    const doc = await findV2UserDoc(db, userId);
    const tz =
      typeof doc?.timezone === 'string' ? String(doc.timezone) : undefined;
    const today = userLocalDate(tz);
    const practice = practiceFromDoc(
      (doc as Record<string, unknown> | null) ?? undefined,
      today,
    );
    const { applyPendingStudyLevel } = await import('./studyLevels');
    const applied = applyPendingStudyLevel({
      pace: practice?.pace,
      pending_pace: practice?.pending_pace,
      pending_pace_from: practice?.pending_pace_from,
      localDate: today,
    });
    if (applied.changed && doc) {
      await updateV2UserDoc(db, userId, {
        'practice.pace': applied.pace,
        'practice.pending_pace': null,
        'practice.pending_pace_from': null,
      }).catch(() => undefined);
    }
    return applied.pace;
  } catch {
    return 'normal';
  }
}

/**
 * Today's ledger on the user doc; rolls forward when `local_date` changes.
 * Persists an empty ledger when the calendar day turned over.
 */
export async function loadOrInitDailyLedger(
  userId: string,
  local_date: string,
): Promise<DailyNewLedger> {
  if (!userId) return emptyDailyNewLedger(local_date);
  const db = await getAuthDb();
  const doc = await findV2UserDoc(db, userId);
  const practice = practiceFromDoc(
    (doc as Record<string, unknown> | null) ?? undefined,
    local_date,
  );
  const stored = practice?.new_cards_today;
  if (stored && stored.local_date === local_date) {
    return stored;
  }
  const fresh = emptyDailyNewLedger(local_date);
  if (doc && practice) {
    await updateV2UserDoc(db, userId, {
      'practice.new_cards_today': fresh,
      'practice.pace': practice.pace,
    }).catch(() => undefined);
  }
  return fresh;
}

export function computeEffectiveAutomaticCap(opts: {
  pace?: PracticePace | unknown;
  dueToday: number;
  normalDue: number;
  daysAway: number;
  backlogCleared: boolean;
  env?: NodeJS.ProcessEnv;
}): number {
  const pace = normalizePracticePace(opts.pace);
  const base = baseNewPerDay(pace, opts.env);
  if (
    !automaticNewAllowedAfterBreak({
      daysAway: opts.daysAway,
      backlogCleared: opts.backlogCleared,
    })
  ) {
    return 0;
  }
  return shrinkNewBudget({
    base,
    dueToday: opts.dueToday,
    normalDue: opts.normalDue,
  });
}

export function remainingForSource(
  ledger: DailyNewLedger,
  effectiveAutomaticCap: number,
  source: NewCardSource,
): number {
  return remainingNewSlots(ledger, effectiveAutomaticCap, source);
}

/**
 * Reserve new-card slots on the user ledger (atomic read-modify-write).
 * Returns how many slots were actually taken (may be less than `count`).
 */
export async function takeAutomaticSlots(
  userId: string,
  source: NewCardSource,
  count: number,
  opts: {
    local_date: string;
    effectiveAutomaticCap: number;
  },
): Promise<number> {
  const want = Math.max(0, Math.floor(count));
  if (!userId || want === 0) return 0;

  const db = await getAuthDb();
  const doc = await findV2UserDoc(db, userId);
  if (!doc) return 0;

  const practice = practiceFromDoc(
    doc as Record<string, unknown>,
    opts.local_date,
  );
  if (!practice) return 0;

  const ledger =
    practice.new_cards_today?.local_date === opts.local_date
      ? practice.new_cards_today
      : emptyDailyNewLedger(opts.local_date);

  if (source === 'learner_picked') {
    const next = recordNewCards(ledger, source, want);
    await updateV2UserDoc(db, userId, {
      'practice.new_cards_today': next,
      'practice.pace': practice.pace,
    });
    return want;
  }

  const slots = remainingForSource(
    ledger,
    opts.effectiveAutomaticCap,
    source,
  );
  const take = Math.min(want, slots);
  if (take === 0) return 0;

  const next = recordNewCards(ledger, source, take);
  await updateV2UserDoc(db, userId, {
    'practice.new_cards_today': next,
    'practice.pace': practice.pace,
  });
  return take;
}