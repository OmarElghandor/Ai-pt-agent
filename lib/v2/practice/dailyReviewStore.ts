/**
 * Persist daily review morning/evening split on v2_card_decks (21-daily-review D1).
 */

import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2CardDeckModel, V2SessionModel } from '@/lib/v2/mongo/models';
import { localDateString } from '@/lib/v2/progress/localDate';
import {
  buildDailyReviewHomeCard,
  emptyDailyReviewDayState,
  eveningGate,
  eveningUnlockAt,
  mergeMorningMissesIntoEvening,
  morningMissIdsFromRatings,
  resolvePlaySlot,
  reviewSessionCap,
  splitDailyReviewQueue,
  type DailyReviewCard,
  type DailyReviewDayState,
  type DailyReviewHomeCard,
  type DailyReviewSlot,
  type DailyReviewSplit,
} from './dailyReviewSession';
import type { CardBucket } from '@/lib/v2/progress';

export type StoredDailyReview = DailyReviewSplit & DailyReviewDayState;

function asCards(raw: unknown): DailyReviewCard[] {
  if (!Array.isArray(raw)) return [];
  const out: DailyReviewCard[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const id = String((row as { item_id?: unknown }).item_id ?? '');
    if (!id) continue;
    const kind = (row as { kind?: string }).kind;
    const k =
      kind === 'new' || kind === 'due' || kind === 'morning_miss'
        ? kind
        : 'due';
    out.push({ item_id: id, kind: k });
  }
  return out;
}

function asStatus(
  raw: unknown,
): DailyReviewDayState['morning_status'] {
  if (raw === 'open' || raw === 'done' || raw === 'pending') return raw;
  return 'pending';
}

export function parseStoredDailyReview(
  raw: unknown,
): StoredDailyReview | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const morning = asCards(o.morning);
  const evening = asCards(o.evening);
  const leftover = asCards(o.leftover);
  return {
    morning,
    evening,
    leftover,
    new_count: Number(o.new_count ?? morning.filter((c) => c.kind === 'new').length),
    review_count: Number(
      o.review_count ??
        morning.filter((c) => c.kind === 'due').length +
          evening.filter((c) => c.kind !== 'new').length,
    ),
    morning_status: asStatus(o.morning_status),
    evening_status: asStatus(o.evening_status),
    morning_ended_at:
      typeof o.morning_ended_at === 'string'
        ? o.morning_ended_at
        : o.morning_ended_at instanceof Date
          ? o.morning_ended_at.toISOString()
          : null,
    morning_miss_ids: Array.isArray(o.morning_miss_ids)
      ? o.morning_miss_ids.map(String)
      : [],
    soft_lock_ack: Boolean(o.soft_lock_ack),
    evening_notified: Boolean(o.evening_notified),
  };
}

export function splitFromTodayQueue(opts: {
  queue: Array<{ item_id: string; bucket: string }>;
  sessionCap?: number;
  level?: 'light' | 'normal' | 'intense';
}): DailyReviewSplit {
  const newIds: string[] = [];
  const dueIds: string[] = [];
  for (const q of opts.queue) {
    // Curriculum "recent" + unified extraNew use recent; due-like buckets → due.
    if (q.bucket === 'recent') newIds.push(q.item_id);
    else dueIds.push(q.item_id);
  }
  return splitDailyReviewQueue({
    newIds,
    dueIds,
    sessionCap:
      opts.sessionCap ?? reviewSessionCap(process.env, opts.level),
  });
}

export function storedFromSplit(split: DailyReviewSplit): StoredDailyReview {
  return {
    ...split,
    ...emptyDailyReviewDayState(),
  };
}

export async function ensureDailyReviewOnDeck(opts: {
  user_id: string;
  local_date: string;
  queue: Array<{ item_id: string; bucket: string }>;
}): Promise<StoredDailyReview> {
  if (!mongoConfigured()) {
    return storedFromSplit(splitFromTodayQueue({ queue: opts.queue }));
  }
  await connectMongo();
  const existing = await V2CardDeckModel()
    .findOne({ user_id: opts.user_id, local_date: opts.local_date })
    .select({ daily_review: 1 })
    .lean();
  const parsed = parseStoredDailyReview(
    (existing as { daily_review?: unknown } | null)?.daily_review,
  );
  if (parsed && (parsed.morning.length > 0 || parsed.evening.length > 0)) {
    return parsed;
  }
  const stored = storedFromSplit(splitFromTodayQueue({ queue: opts.queue }));
  await V2CardDeckModel().updateOne(
    { user_id: opts.user_id, local_date: opts.local_date },
    { $set: { daily_review: stored } },
    { upsert: false },
  );
  return stored;
}

export async function loadDailyReviewHome(opts: {
  user_id: string;
  local_date: string;
  timeZone?: string;
  now?: Date;
}): Promise<DailyReviewHomeCard | null> {
  if (!mongoConfigured()) return null;
  await connectMongo();
  const deck = await V2CardDeckModel()
    .findOne({ user_id: opts.user_id, local_date: opts.local_date })
    .lean();
  if (!deck) return null;
  let stored = parseStoredDailyReview(
    (deck as { daily_review?: unknown }).daily_review,
  );
  if (!stored) {
    const cards = Array.isArray(deck.cards) ? deck.cards : [];
    stored = storedFromSplit(
      splitFromTodayQueue({
        queue: cards.map((c) => ({
          item_id: String(c.item_id),
          bucket: String((c as { slot?: string }).slot ?? 'window'),
        })),
      }),
    );
  }
  const tz = opts.timeZone ?? 'UTC';
  const now = opts.now ?? new Date();
  let level_label: string | null = null;
  let nudge: { kind: 'down' | 'up'; message: string } | null = null;
  try {
    const { loadUserPace } = await import('./sharedNewBudget');
    const {
      studyLevelHomeLabel,
      reviewSessionCapForLevel,
      shouldShowNudgeDown,
      shouldShowNudgeUp,
      dayHadOverflow,
      NUDGE_DOWN_MESSAGE,
      NUDGE_UP_MESSAGE,
      sessionsForLevel,
    } = await import('./studyLevels');
    const { getAuthDb } = await import('@/lib/v2/auth/getAuthDb');
    const { findV2UserDoc } = await import('@/lib/v2/auth/v2UserDoc');
    const { normalizePractice } = await import('@/lib/v2/auth/types');
    const pace = await loadUserPace(opts.user_id);
    level_label = studyLevelHomeLabel(pace);
    const cap = reviewSessionCapForLevel(pace);
    const db = await getAuthDb();
    const doc = await findV2UserDoc(db, opts.user_id);
    const practice = normalizePractice(
      (doc as Record<string, unknown> | null)?.practice,
      { local_date: opts.local_date },
    );
    const overflowStreak = practice?.overflow_days_streak ?? 0;
    const cleanStreak = practice?.clean_days_streak ?? 0;
    if (
      shouldShowNudgeDown({
        overflowDaysInARow: overflowStreak,
        alreadyShown: Boolean(practice?.nudge_down_shown),
      })
    ) {
      nudge = { kind: 'down', message: NUDGE_DOWN_MESSAGE };
    } else if (
      shouldShowNudgeUp({
        cleanDaysInARow: cleanStreak,
        level: pace,
        alreadyShown: Boolean(practice?.nudge_up_shown),
      })
    ) {
      nudge = { kind: 'up', message: NUDGE_UP_MESSAGE };
    }
    void dayHadOverflow;
    void sessionsForLevel;
    void cap;
  } catch {
    // level label optional
  }
  let work_row: import('./dailyReviewSession').DailyReviewWorkHomeRow | null =
    null;
  try {
    const { V2OfficialDeckModel, V2ItemStateModel, V2UserDeckModel } =
      await import('@/lib/v2/mongo/models');
    const { WORK_DECK_KEY, WORK_DECK_TAB } = await import(
      '@/lib/v2/decks/importWorkDeck'
    );
    const { isIntensiveActive } = await import(
      '@/lib/v2/progress/intensiveLadder'
    );
    const { newCardsByDayKey } = await import('@/lib/v2/decks/session');
    const {
      buildWorkHomeRow,
      countWorkLayerQueue,
      workDeckNewPerDay,
    } = await import('@/lib/v2/decks/reviewLayers');
    const workDeck = await V2OfficialDeckModel()
      .findOne({
        key: WORK_DECK_KEY,
        tab: WORK_DECK_TAB,
        status: 'published',
      })
      .select({ _id: 1, item_ids: 1, ladder: 1, intensive_until: 1 })
      .lean();
    if (workDeck && isIntensiveActive(workDeck, now)) {
      const deck_id = String(workDeck._id);
      const deck_ref = `official:${deck_id}`;
      const item_ids = ((workDeck.item_ids ?? []) as string[]).map(String);
      const states = await V2ItemStateModel()
        .find({ user_id: opts.user_id, item_id: { $in: item_ids } })
        .select({
          item_id: 1,
          lastCardReviewLocalDate: 1,
          card: 1,
        })
        .lean();
      const stateById = new Map(
        states.map((s) => {
          const card = (s.card ?? {}) as Record<string, unknown>;
          return [
            String(s.item_id),
            {
              dueAt: card.dueAt as string | Date | null | undefined,
              lastCardReviewLocalDate:
                typeof s.lastCardReviewLocalDate === 'string'
                  ? s.lastCardReviewLocalDate
                  : null,
              masteryLevel: card.masteryLevel as string | null | undefined,
              knowCheckDueAt: card.knowCheckDueAt as
                | string
                | Date
                | null
                | undefined,
              hasState: true,
            },
          ] as const;
        }),
      );
      const userDeck = await V2UserDeckModel()
        .findOne({ user_id: opts.user_id, deck_id })
        .select({ new_cards_by_day: 1 })
        .lean();
      const byDay =
        (userDeck?.new_cards_by_day as Record<string, number> | undefined) ??
        {};
      const alreadyNew = Number(byDay[newCardsByDayKey(opts.local_date)] ?? 0);
      const { count } = countWorkLayerQueue({
        item_ids,
        stateById,
        local_date: opts.local_date,
        now,
        alreadyNewToday: alreadyNew,
        newPerDay: workDeckNewPerDay(),
      });
      work_row = buildWorkHomeRow({ count, deck_ref });
    }
  } catch {
    work_row = null;
  }

  return buildDailyReviewHomeCard({
    split: {
      morning: stored.morning,
      evening: stored.evening,
      leftover: stored.leftover,
      new_count: stored.new_count,
      review_count: stored.review_count,
    },
    state: {
      morning_status: stored.morning_status,
      evening_status: stored.evening_status,
      morning_ended_at: stored.morning_ended_at,
      morning_miss_ids: stored.morning_miss_ids,
      soft_lock_ack: stored.soft_lock_ack,
      evening_notified: stored.evening_notified,
    },
    now,
    localDate: opts.local_date,
    timeZone: tz,
    tomorrowMorningCount: stored.leftover.length,
    level_label,
    nudge,
    work_row,
  });
}

export async function ackEveningSoftLock(opts: {
  user_id: string;
  local_date: string;
}): Promise<StoredDailyReview | null> {
  if (!mongoConfigured()) return null;
  await connectMongo();
  const updated = await V2CardDeckModel()
    .findOneAndUpdate(
      { user_id: opts.user_id, local_date: opts.local_date },
      { $set: { 'daily_review.soft_lock_ack': true } },
      { new: true },
    )
    .lean();
  return parseStoredDailyReview(
    (updated as { daily_review?: unknown } | null)?.daily_review,
  );
}

export async function markEveningNotified(opts: {
  user_id: string;
  local_date: string;
}): Promise<void> {
  if (!mongoConfigured()) return;
  await connectMongo();
  await V2CardDeckModel().updateOne(
    { user_id: opts.user_id, local_date: opts.local_date },
    { $set: { 'daily_review.evening_notified': true } },
  );
}

/**
 * After ratings land on the morning/evening queue, close the slot when all rated.
 * Returns whether streak should be marked (session just finished).
 */
export async function maybeCompleteDailyReviewSlot(opts: {
  user_id: string;
  local_date: string;
  slot: DailyReviewSlot;
  now?: Date;
  timeZone?: string;
}): Promise<{ completed: boolean; both_done: boolean }> {
  if (!mongoConfigured()) return { completed: false, both_done: false };
  await connectMongo();
  const deck = await V2CardDeckModel()
    .findOne({ user_id: opts.user_id, local_date: opts.local_date })
    .lean();
  const stored = parseStoredDailyReview(
    (deck as { daily_review?: unknown } | null)?.daily_review,
  );
  if (!stored) return { completed: false, both_done: false };

  const queue =
    opts.slot === 'morning' ? stored.morning : stored.evening;
  const statusKey =
    opts.slot === 'morning' ? 'morning_status' : 'evening_status';
  if (stored[statusKey] === 'done') {
    return {
      completed: false,
      both_done:
        stored.morning_status === 'done' && stored.evening_status === 'done',
    };
  }

  const sessionDoc = await V2SessionModel()
    .findOne({
      user_id: opts.user_id,
      kind: 'cards',
      local_date: opts.local_date,
    })
    .lean();
  const rated = new Map<
    string,
    { rating: string; rated_at: Date | null }
  >();
  for (const q of sessionDoc?.queue ?? []) {
    if (q.rating) {
      rated.set(String(q.item_id), {
        rating: String(q.rating),
        rated_at: q.rated_at ? new Date(q.rated_at) : null,
      });
    }
  }
  for (const c of deck?.cards ?? []) {
    if (c.rating) {
      rated.set(String(c.item_id), {
        rating: String(c.rating),
        rated_at: c.rated_at ? new Date(c.rated_at as Date) : null,
      });
    }
  }

  const morningEnded = stored.morning_ended_at
    ? new Date(stored.morning_ended_at)
    : null;
  const allRated =
    queue.length === 0 ||
    queue.every((c) => {
      const r = rated.get(c.item_id);
      if (!r) return false;
      // Evening morning_miss must be rated again after morning ended.
      if (
        opts.slot === 'evening' &&
        c.kind === 'morning_miss' &&
        morningEnded &&
        r.rated_at &&
        r.rated_at.getTime() <= morningEnded.getTime()
      ) {
        return false;
      }
      return true;
    });
  if (!allRated) return { completed: false, both_done: false };

  const now = opts.now ?? new Date();
  const patch: Record<string, unknown> = {
    [`daily_review.${statusKey}`]: 'done',
  };

  if (opts.slot === 'morning') {
    const misses = morningMissIdsFromRatings(
      queue.map((c) => ({
        item_id: c.item_id,
        rating: rated.get(c.item_id)?.rating,
      })),
    );
    const merged = mergeMorningMissesIntoEvening({
      evening: stored.evening,
      morningMissIds: misses,
      sessionCap: reviewSessionCap(),
    });
    patch['daily_review.morning_ended_at'] = now.toISOString();
    patch['daily_review.morning_miss_ids'] = misses;
    patch['daily_review.evening'] = merged.evening;
    if (merged.leftover.length) {
      patch['daily_review.leftover'] = [
        ...stored.leftover,
        ...merged.leftover,
      ];
    }
  }

  await V2CardDeckModel().updateOne(
    { user_id: opts.user_id, local_date: opts.local_date },
    { $set: patch },
  );

  const both =
    opts.slot === 'evening'
      ? stored.morning_status === 'done'
      : stored.evening_status === 'done';

  return { completed: true, both_done: both };
}

export function queueForSlot(
  stored: StoredDailyReview,
  slot: DailyReviewSlot,
): Array<{ item_id: string; bucket: CardBucket }> {
  const cards = slot === 'morning' ? stored.morning : stored.evening;
  return cards.map((c) => ({
    item_id: c.item_id,
    bucket: c.kind === 'new' ? ('recent' as const) : ('window' as const),
  }));
}

export function evaluateEveningAccess(opts: {
  stored: StoredDailyReview;
  now: Date;
  localDate: string;
  timeZone?: string;
}): ReturnType<typeof eveningGate> & { unlock_at: Date } {
  const unlock = eveningUnlockAt({
    localDate: opts.localDate,
    timeZone: opts.timeZone,
    morningEndedAt: opts.stored.morning_ended_at,
  });
  const gate = eveningGate({
    now: opts.now,
    unlockAt: unlock,
    softLockAck: opts.stored.soft_lock_ack,
    morningDone: opts.stored.morning_status === 'done',
  });
  return { ...gate, unlock_at: unlock };
}

export { resolvePlaySlot, localDateString };
