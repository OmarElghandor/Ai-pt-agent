/**
 * Conversation-review sessions (21 §5) — user × local_date.
 */
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { localDateString } from '@/lib/v2/progress';
import {
  V2ConvoReviewSessionModel,
  type V2ConvoReviewSessionDoc,
} from '@/lib/v2/mongo/models';
import { ensureConvoReviewPack } from './ensurePack';
import { personaliseConvoPack } from './personalise';
import type { ConvoBeat, ConvoPack } from './types';
import type { ConvoReviewSessionState } from './engine/types';
import { convoReviewWindow } from './windowKey';
import { PHASE1_STORY_DAYS } from '@/lib/v2/practice/window';

export type StartConvoReviewResult =
  | { status: 'empty' }
  | { status: 'building'; window_key: string; window_days: number[] }
  | { status: 'flagged'; window_key: string }
  | {
      status: 'ready';
      window_key: string;
      window_days: number[];
      session: ConvoReviewSessionState;
      pack: ConvoPack;
      beatsById: Record<string, ConvoBeat>;
    };

function docToState(
  doc: V2ConvoReviewSessionDoc | Record<string, unknown>,
): ConvoReviewSessionState {
  return {
    id: String(doc._id),
    user_id: String(doc.user_id),
    local_date: String(doc.local_date),
    window_key: String(doc.window_key),
    pack_version: String(doc.pack_version),
    beat_order: Array.isArray(doc.beat_order)
      ? (doc.beat_order as string[])
      : [],
    current_beat_index: Number(doc.current_beat_index ?? 0),
    attempts: (doc.attempts as Record<string, number>) ?? {},
    slots: (doc.slots as Record<string, string>) ?? {},
    results: (doc.results as ConvoReviewSessionState['results']) ?? {},
    missed_targets: Array.isArray(doc.missed_targets)
      ? (doc.missed_targets as string[])
      : [],
    previous_answer: String(doc.previous_answer ?? ''),
    learner_name: String(doc.learner_name ?? 'Omar'),
    learner_gender: doc.learner_gender === 'f' ? 'f' : 'm',
    status: (doc.status as ConvoReviewSessionState['status']) ?? 'open',
    pending_comebacks: [],
    comebacks_used: [],
    courtesy_tip_scene_id:
      typeof doc.courtesy_tip_scene_id === 'string'
        ? doc.courtesy_tip_scene_id
        : undefined,
    pass_count: Number(doc.pass_count ?? 0) || 0,
  };
}

export async function persistConvoReviewSession(
  state: ConvoReviewSessionState,
): Promise<void> {
  if (!mongoConfigured()) return;
  await connectMongo();
  await V2ConvoReviewSessionModel().updateOne(
    { _id: state.id },
    {
      $set: {
        beat_order: state.beat_order,
        current_beat_index: state.current_beat_index,
        attempts: state.attempts,
        slots: state.slots,
        results: state.results,
        missed_targets: state.missed_targets,
        previous_answer: state.previous_answer,
        status: state.status,
        resume_beat_id: state.beat_order[state.current_beat_index],
        courtesy_tip_scene_id: state.courtesy_tip_scene_id,
        pass_count: state.pass_count ?? 0,
      },
    },
  );
}

export async function startOrResumeConvoReview(opts: {
  userId: string;
  currentDay: number;
  completedDays: number[];
  learnerName?: string;
  learnerGender?: 'm' | 'f';
  timeZone?: string;
  weakItemIds?: string[];
  /** Force a specific window (play harness). */
  windowKey?: string;
  windowDays?: number[];
  now?: Date;
  /** Default true for UI (return building + background build). False for scripts. */
  asyncBuild?: boolean;
}): Promise<StartConvoReviewResult> {
  const win = opts.windowKey
    ? {
        key: opts.windowKey,
        days: opts.windowDays ?? opts.windowKey.split('-').map(Number),
      }
    : (() => {
        const w = convoReviewWindow({
          currentDay: opts.currentDay,
          completedDays: opts.completedDays,
          storyDays: PHASE1_STORY_DAYS,
        });
        return { key: w.key, days: w.days };
      })();

  if (!win.key || !win.days.length) {
    return { status: 'empty' };
  }

  const ensured = await ensureConvoReviewPack({
    windowKey: win.key,
    windowDays: win.days,
    asyncBuild: opts.asyncBuild !== false,
  });

  if (ensured.pack.status === 'building') {
    return {
      status: 'building',
      window_key: win.key,
      window_days: win.days,
    };
  }
  if (ensured.pack.status === 'flagged') {
    return { status: 'flagged', window_key: win.key };
  }

  const pack = ensured.pack;
  if (pack.status !== 'ready' || !pack.beats.length) {
    return { status: 'flagged', window_key: win.key };
  }

  await connectMongo();
  const now = opts.now ?? new Date();
  const local_date = localDateString(now, opts.timeZone ?? 'UTC');
  const name = opts.learnerName?.trim() || 'Omar';
  const gender = opts.learnerGender === 'f' ? 'f' : 'm';

  const existing = await V2ConvoReviewSessionModel()
    .findOne({ user_id: opts.userId, local_date })
    .lean();

  if (
    existing &&
    existing.window_key === win.key &&
    existing.status === 'open'
  ) {
    const personalised = personaliseConvoPack({
      pack,
      learnerName: name,
      learnerGender: gender,
      weakItemIds: opts.weakItemIds,
    });
    const state = docToState(existing);
    // Keep saved beat_order / index for resume; refresh beatsById from pack
    return {
      status: 'ready',
      window_key: win.key,
      window_days: win.days,
      session: state,
      pack,
      beatsById: personalised.beatsById,
    };
  }

  const personalised = personaliseConvoPack({
    pack,
    learnerName: name,
    learnerGender: gender,
    weakItemIds: opts.weakItemIds,
  });

  if (existing) {
    await V2ConvoReviewSessionModel().deleteOne({ _id: existing._id });
  }

  const created = await V2ConvoReviewSessionModel().create({
    user_id: opts.userId,
    local_date,
    window_key: win.key,
    pack_version: pack.version,
    beat_order: personalised.beatOrder,
    current_beat_index: 0,
    attempts: {},
    slots: {},
    results: {},
    missed_targets: [],
    previous_answer: '',
    learner_name: name,
    learner_gender: gender,
    status: 'open',
    resume_beat_id: personalised.beatOrder[0],
  });

  return {
    status: 'ready',
    window_key: win.key,
    window_days: win.days,
    session: docToState(created),
    pack,
    beatsById: personalised.beatsById,
  };
}

export async function loadConvoReviewSession(
  sessionId: string,
): Promise<ConvoReviewSessionState | null> {
  if (!mongoConfigured()) return null;
  await connectMongo();
  const doc = await V2ConvoReviewSessionModel().findById(sessionId).lean();
  if (!doc) return null;
  return docToState(doc);
}
