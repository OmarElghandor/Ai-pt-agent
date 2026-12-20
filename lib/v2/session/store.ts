import { randomUUID } from 'node:crypto';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2NourSessionModel } from '@/lib/v2/mongo/models';
import { chatDayKey } from '@/lib/v2/chat/dailyCap';
import { coerceLearnerFacts } from './factSource';
import type { NourSession } from './types';

const memory = new Map<string, NourSession>();

export function useMemorySessionStore(): boolean {
  return process.env.V2_SESSION_MEMORY_STORE === '1' || !mongoConfigured();
}

function clone(session: NourSession): NourSession {
  return structuredClone(session);
}

export async function saveNourSession(session: NourSession): Promise<void> {
  if (useMemorySessionStore()) {
    memory.set(session.id, clone(session));
    return;
  }
  await connectMongo();
  await V2NourSessionModel().updateOne(
    { _id: session.id },
    {
      $set: {
        user_id: session.user_id,
        topic: session.topic,
        layer_index: session.layer_index,
        messages: session.messages,
        status: session.status,
        word_facts: session.word_facts,
        corrections: session.corrections,
        events: session.events,
        notebook: session.notebook,
        metrics: session.metrics,
        director_logs: session.director_logs,
        drops: session.drops,
        end_summary: session.end_summary,
        day_key: session.day_key,
        day_learner_count: session.day_learner_count,
        nour_reply_count: session.nour_reply_count,
        not_understood_in_block: session.not_understood_in_block,
        arabic_only_streak: session.arabic_only_streak,
        last_director_message_index: session.last_director_message_index,
        pending_director: session.pending_director,
        pending_director_decision: session.pending_director_decision,
        pending_director_log: session.pending_director_log,
        director_skip_streak: session.director_skip_streak,
        recall_armed_at: session.recall_armed_at,
        weak_points_written: session.weak_points_written,
        follow_up: session.follow_up,
        blocks_in_layer: session.blocks_in_layer,
        opening_diag: session.opening_diag ?? null,
        last_build_tl: session.last_build_tl ?? null,
        last_early_director_turn: session.last_early_director_turn ?? null,
        truncated_count: session.truncated_count ?? 0,
      },
    },
    { upsert: true },
  );
}

/** Merge director fields onto the latest saved session so a turn write is not clobbered. */
export async function patchDirectorState(
  sessionId: string,
  userId: string,
  patch: {
    pending_director: NourSession['pending_director'];
    pending_director_decision: NourSession['pending_director_decision'];
    pending_director_log: NourSession['pending_director_log'];
    log: NourSession['director_logs'][number];
    metrics: NourSession['metrics'][number] | null;
    last_director_message_index: number;
  },
): Promise<void> {
  const latest = await getNourSession(sessionId, userId);
  if (!latest) return;
  latest.pending_director = patch.pending_director;
  latest.pending_director_decision = patch.pending_director_decision;
  latest.pending_director_log = patch.pending_director_log;
  latest.director_logs.push(patch.log);
  if (patch.metrics) latest.metrics.push(patch.metrics);
  latest.last_director_message_index = patch.last_director_message_index;
  latest.not_understood_in_block = 0;
  latest.arabic_only_streak = 0;
  latest.director_skip_streak = 0;
  await saveNourSession(latest);
}

export async function getNourSession(
  sessionId: string,
  userId: string,
): Promise<NourSession | null> {
  if (useMemorySessionStore()) {
    const hit = memory.get(sessionId);
    if (!hit || hit.user_id !== userId) return null;
    return clone(hit);
  }
  await connectMongo();
  const doc = await V2NourSessionModel()
    .findOne({ _id: sessionId, user_id: userId })
    .lean();
  if (!doc) return null;
  return fromDoc(doc as Record<string, unknown>);
}

export async function countSessionLearnerMessagesToday(
  userId: string,
): Promise<number> {
  const day = chatDayKey();
  if (useMemorySessionStore()) {
    let total = 0;
    for (const session of memory.values()) {
      if (session.user_id === userId && session.day_key === day) {
        total += session.day_learner_count;
      }
    }
    return total;
  }
  await connectMongo();
  const rows = await V2NourSessionModel()
    .find({ user_id: userId, day_key: day })
    .select({ day_learner_count: 1 })
    .lean();
  return rows.reduce(
    (sum, row) => sum + Number(row.day_learner_count ?? 0),
    0,
  );
}

export function newSessionId(): string {
  return randomUUID();
}

export function clearMemorySessions(): void {
  memory.clear();
}

function fromDoc(doc: Record<string, unknown>): NourSession {
  return {
    id: String(doc._id),
    user_id: String(doc.user_id),
    topic: String(doc.topic),
    layer_index: Number(doc.layer_index ?? 0),
    messages: (doc.messages as NourSession['messages']) ?? [],
    status: doc.status === 'closed' ? 'closed' : 'active',
    word_facts: (doc.word_facts as NourSession['word_facts']) ?? [],
    corrections: (doc.corrections as NourSession['corrections']) ?? [],
    events: (doc.events as NourSession['events']) ?? [],
    notebook: (() => {
      const notebook = (doc.notebook as NourSession['notebook']) ?? {
        summary: '',
        learner_facts: [],
        block_plan: { focus: '', introduce: [], recall: [], revisit: null },
        style_notes: [],
      };
      return {
        ...notebook,
        learner_facts: coerceLearnerFacts(
          notebook.learner_facts,
          String(doc._id ?? 'session'),
        ),
      };
    })(),
    metrics: (doc.metrics as NourSession['metrics']) ?? [],
    director_logs: (doc.director_logs as NourSession['director_logs']) ?? [],
    drops: (doc.drops as NourSession['drops']) ?? [],
    end_summary: (doc.end_summary as NourSession['end_summary']) ?? null,
    day_key: String(doc.day_key ?? chatDayKey()),
    day_learner_count: Number(doc.day_learner_count ?? 0),
    nour_reply_count: Number(doc.nour_reply_count ?? 0),
    not_understood_in_block: Number(doc.not_understood_in_block ?? 0),
    arabic_only_streak: Number(doc.arabic_only_streak ?? 0),
    last_director_message_index: Number(doc.last_director_message_index ?? 0),
    pending_director:
      (doc.pending_director as NourSession['pending_director']) ?? null,
    pending_director_decision:
      (doc.pending_director_decision as NourSession['pending_director_decision']) ??
      null,
    pending_director_log:
      (doc.pending_director_log as NourSession['pending_director_log']) ?? null,
    director_skip_streak: Number(doc.director_skip_streak ?? 0),
    recall_armed_at:
      doc.recall_armed_at == null ? null : Number(doc.recall_armed_at),
    weak_points_written: Boolean(doc.weak_points_written),
    follow_up: Boolean(doc.follow_up),
    blocks_in_layer: Number(doc.blocks_in_layer ?? 0),
    opening_diag: (doc.opening_diag as NourSession['opening_diag']) ?? null,
    last_build_tl:
      typeof doc.last_build_tl === 'string' ? doc.last_build_tl : null,
    last_early_director_turn:
      doc.last_early_director_turn == null
        ? null
        : Number(doc.last_early_director_turn),
    truncated_count: Number(doc.truncated_count ?? 0),
  };
}
