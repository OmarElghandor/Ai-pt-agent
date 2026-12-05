import { randomUUID } from 'node:crypto';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2ChatSessionModel } from '@/lib/v2/mongo/models';
import { chatDayKey } from './dailyCap';
import type { ChatLessonState } from './lesson/types';
import type {
  ChatLastExplained,
  ChatMessage,
  ChatMode,
  ChatSession,
} from './types';

function nowIso(): string {
  return new Date().toISOString();
}

function normalizeMode(mode: unknown): ChatMode {
  return mode === 'custom' ? 'custom' : 'free';
}

function fromDoc(doc: {
  _id: string;
  user_id: string;
  status: 'open' | 'closed';
  mode?: ChatMode | string | null;
  messages?: ChatMessage[];
  day_key?: string;
  day_learner_count?: number;
  day_teach_count?: number;
  lesson?: ChatLessonState | null;
  last_bank_topic_id?: string | null;
  last_bank_block_index?: number | null;
  used_filler_ids?: string[] | null;
  last_explained?: ChatLastExplained | null;
  createdAt?: Date;
  updatedAt?: Date;
}): ChatSession {
  const le = doc.last_explained;
  return {
    id: String(doc._id),
    user_id: doc.user_id,
    status: doc.status,
    mode: normalizeMode(doc.mode),
    messages: Array.isArray(doc.messages) ? doc.messages : [],
    day_key: doc.day_key || chatDayKey(),
    day_learner_count: doc.day_learner_count ?? 0,
    day_teach_count: doc.day_teach_count ?? 0,
    lesson: doc.lesson ?? null,
    last_bank_topic_id: doc.last_bank_topic_id ?? null,
    last_bank_block_index:
      typeof doc.last_bank_block_index === 'number'
        ? doc.last_bank_block_index
        : null,
    used_filler_ids: Array.isArray(doc.used_filler_ids)
      ? doc.used_filler_ids
      : [],
    last_explained:
      le && typeof le.item === 'string' && typeof le.learner_wanted === 'string'
        ? { item: le.item, learner_wanted: le.learner_wanted }
        : null,
    created_at: (doc.createdAt ?? new Date()).toISOString(),
    updated_at: (doc.updatedAt ?? new Date()).toISOString(),
  };
}

let indexesReady: Promise<void> | null = null;

/** Drop pre-§0 unique open index (user_id+status) so free+custom can both be open. */
async function ensureChatSessionIndexes(): Promise<void> {
  if (!indexesReady) {
    indexesReady = (async () => {
      await connectMongo();
      const col = V2ChatSessionModel().collection;
      try {
        const indexes = await col.indexes();
        for (const idx of indexes) {
          const key = idx.key as Record<string, number>;
          const keys = Object.keys(key);
          // Old: { user_id: 1, status: 1 } unique partial open — conflicts with two modes.
          if (
            idx.unique &&
            keys.length === 2 &&
            keys.includes('user_id') &&
            keys.includes('status') &&
            !keys.includes('mode') &&
            idx.name
          ) {
            await col.dropIndex(idx.name);
            console.info('[chat/session] dropped legacy open index', idx.name);
          }
        }
      } catch (err) {
        console.warn('[chat/session] index migrate', err);
      }
      await V2ChatSessionModel().syncIndexes();
    })();
  }
  await indexesReady;
}

export async function findOpenChatSession(
  userId: string,
  mode: ChatMode = 'free',
): Promise<ChatSession | null> {
  if (!mongoConfigured()) return null;
  await connectMongo();
  await ensureChatSessionIndexes();
  const doc = await V2ChatSessionModel()
    .findOne({ user_id: userId, status: 'open', mode })
    .lean();
  return doc ? fromDoc(doc as never) : null;
}

export async function getChatSession(
  sessionId: string,
  userId: string,
): Promise<ChatSession | null> {
  if (!mongoConfigured()) return null;
  await connectMongo();
  const doc = await V2ChatSessionModel()
    .findOne({ _id: sessionId, user_id: userId })
    .lean();
  return doc ? fromDoc(doc as never) : null;
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code: number }).code === 11000
  );
}

export async function createChatSession(
  userId: string,
  mode: ChatMode = 'free',
  opts?: { lesson?: ChatLessonState | null },
): Promise<ChatSession> {
  if (!mongoConfigured()) {
    throw new Error('MongoDB not configured');
  }
  await connectMongo();
  await ensureChatSessionIndexes();
  const id = randomUUID();
  const day_key = chatDayKey();
  const created = nowIso();
  const lesson = opts?.lesson ?? null;
  try {
    await V2ChatSessionModel().create({
      _id: id,
      user_id: userId,
      status: 'open',
      mode,
      messages: [],
      day_key,
      day_learner_count: 0,
      day_teach_count: 0,
      ...(lesson
        ? {
            lesson,
            last_bank_topic_id: lesson.bank_topic_id ?? null,
            last_bank_block_index: lesson.block_index ?? 0,
          }
        : {}),
    });
  } catch (err) {
    // Unique partial index on (user_id, mode, status=open) — concurrent starts.
    if (isDuplicateKeyError(err)) {
      const existing = await findOpenChatSession(userId, mode);
      if (existing) return existing;
    }
    throw err;
  }
  return {
    id,
    user_id: userId,
    status: 'open',
    mode,
    messages: [],
    day_key,
    day_learner_count: 0,
    day_teach_count: 0,
    lesson,
    last_bank_topic_id: lesson?.bank_topic_id ?? null,
    last_bank_block_index: lesson ? (lesson.block_index ?? 0) : null,
    last_explained: null,
    created_at: created,
    updated_at: created,
  };
}

/** Persist / clear free-talk last_explained after an explain turn. */
export async function setLastExplained(
  sessionId: string,
  userId: string,
  lastExplained: ChatLastExplained | null,
): Promise<ChatSession | null> {
  if (!mongoConfigured()) return null;
  await connectMongo();
  const updated = await V2ChatSessionModel()
    .findOneAndUpdate(
      { _id: sessionId, user_id: userId, status: 'open' },
      { $set: { last_explained: lastExplained } },
      { returnDocument: 'after' },
    )
    .lean();
  return updated ? fromDoc(updated as never) : null;
}

/** Close open session for this mode and create a fresh open one. */
export async function startFreshChatSession(
  userId: string,
  mode: ChatMode = 'free',
  opts?: { lesson?: ChatLessonState | null },
): Promise<ChatSession> {
  if (!mongoConfigured()) {
    throw new Error('MongoDB not configured');
  }
  await connectMongo();
  await ensureChatSessionIndexes();
  // Close matching mode; also legacy docs without mode (treated as free).
  const closeFilter =
    mode === 'free'
      ? {
          user_id: userId,
          status: 'open' as const,
          $or: [
            { mode: 'free' as const },
            { mode: { $exists: false } },
            { mode: null },
          ],
        }
      : { user_id: userId, status: 'open' as const, mode: 'custom' as const };
  await V2ChatSessionModel().updateMany(closeFilter, {
    $set: { status: 'closed' },
  });
  try {
    return await createChatSession(userId, mode, opts);
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      // Last resort: close every open session for this user, then retry once.
      await V2ChatSessionModel().updateMany(
        { user_id: userId, status: 'open' },
        { $set: { status: 'closed' } },
      );
      try {
        return await createChatSession(userId, mode, opts);
      } catch (err2) {
        if (isDuplicateKeyError(err2)) {
          const existing = await findOpenChatSession(userId, mode);
          if (existing) return existing;
        }
        throw err2;
      }
    }
    throw err;
  }
}

export async function startOrResumeChatSession(opts: {
  userId: string;
  fresh?: boolean;
  mode?: ChatMode;
  lesson?: ChatLessonState | null;
}): Promise<{ session: ChatSession; resumed: boolean }> {
  const mode = opts.mode === 'custom' ? 'custom' : 'free';
  if (opts.fresh) {
    const session = await startFreshChatSession(opts.userId, mode, {
      lesson: opts.lesson ?? null,
    });
    return { session, resumed: false };
  }
  const open = await findOpenChatSession(opts.userId, mode);
  if (open) return { session: open, resumed: true };
  try {
    const session = await createChatSession(opts.userId, mode, {
      lesson: opts.lesson ?? null,
    });
    return { session, resumed: false };
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      const again = await findOpenChatSession(opts.userId, mode);
      if (again) return { session: again, resumed: true };
    }
    throw err;
  }
}

/**
 * Count learner messages for this user today across all chat sessions
 * (open + closed) so a fresh chat still respects the daily cap.
 */
export async function countLearnerMessagesToday(
  userId: string,
  dayKey: string = chatDayKey(),
): Promise<number> {
  if (!mongoConfigured()) return 0;
  await connectMongo();
  const docs = await V2ChatSessionModel()
    .find({ user_id: userId, day_key: dayKey })
    .select('day_learner_count')
    .lean();
  return docs.reduce(
    (sum, d) =>
      sum + (typeof d.day_learner_count === 'number' ? d.day_learner_count : 0),
    0,
  );
}

/** Teach-SKU explain turns for this user today (across sessions). */
export async function countTeachTurnsToday(
  userId: string,
  dayKey: string = chatDayKey(),
): Promise<number> {
  if (!mongoConfigured()) return 0;
  await connectMongo();
  const docs = await V2ChatSessionModel()
    .find({ user_id: userId, day_key: dayKey })
    .select('day_teach_count')
    .lean();
  return docs.reduce(
    (sum, d) =>
      sum +
      (typeof (d as { day_teach_count?: number }).day_teach_count === 'number'
        ? (d as { day_teach_count: number }).day_teach_count
        : 0),
    0,
  );
}

export async function appendChatMessages(opts: {
  sessionId: string;
  userId: string;
  messages: ChatMessage[];
  /** Increment today's learner-message counter by this many. */
  learnerDelta?: number;
  /** Increment today's teach-SKU explain counter by this many. */
  teachDelta?: number;
}): Promise<ChatSession | null> {
  if (!mongoConfigured()) return null;
  await connectMongo();
  const day_key = chatDayKey();
  const session = await getChatSession(opts.sessionId, opts.userId);
  if (!session || session.status !== 'open') return null;

  const resetDay = session.day_key !== day_key;
  const day_learner_count = resetDay
    ? opts.learnerDelta ?? 0
    : session.day_learner_count + (opts.learnerDelta ?? 0);
  const day_teach_count = resetDay
    ? opts.teachDelta ?? 0
    : session.day_teach_count + (opts.teachDelta ?? 0);

  const updated = await V2ChatSessionModel()
    .findOneAndUpdate(
      { _id: opts.sessionId, user_id: opts.userId, status: 'open' },
      {
        $push: { messages: { $each: opts.messages } },
        $set: {
          day_key,
          day_learner_count,
          day_teach_count,
        },
      },
      { returnDocument: 'after' },
    )
    .lean();
  return updated ? fromDoc(updated as never) : null;
}

export function lastAssistantText(session: ChatSession): string | null {
  for (let i = session.messages.length - 1; i >= 0; i -= 1) {
    const m = session.messages[i];
    if (m.role === 'assistant' && m.text.trim()) return m.text;
  }
  return null;
}

export async function setChatLesson(
  sessionId: string,
  userId: string,
  lesson: ChatLessonState | null,
  opts?: {
    /** Persist / clear last-bank resume pointers. */
    last_bank_topic_id?: string | null;
    last_bank_block_index?: number | null;
    used_filler_ids?: string[] | null;
  },
): Promise<ChatSession | null> {
  if (!mongoConfigured()) return null;
  await connectMongo();
  try {
    const $set: Record<string, unknown> = { lesson };
    if (opts && 'last_bank_topic_id' in opts) {
      $set.last_bank_topic_id = opts.last_bank_topic_id ?? null;
    } else if (lesson?.bank_topic_id) {
      $set.last_bank_topic_id = lesson.bank_topic_id;
      $set.last_bank_block_index = lesson.block_index ?? 0;
    }
    if (opts && 'last_bank_block_index' in opts) {
      $set.last_bank_block_index = opts.last_bank_block_index ?? null;
    }
    if (opts && 'used_filler_ids' in opts) {
      $set.used_filler_ids = opts.used_filler_ids ?? [];
    }
    const updated = await V2ChatSessionModel()
      .findOneAndUpdate(
        { _id: sessionId, user_id: userId, status: 'open' },
        { $set },
        { returnDocument: 'after', runValidators: true },
      )
      .lean();
    if (!updated) {
      console.warn('[chat/session] setChatLesson miss', { sessionId, userId });
    } else if (lesson && !(updated as { lesson?: unknown }).lesson) {
      console.warn('[chat/session] setChatLesson stripped lesson', {
        sessionId,
      });
    }
    return updated ? fromDoc(updated as never) : null;
  } catch (err) {
    console.error('[chat/session] setChatLesson failed', err);
    throw err;
  }
}

export async function clearChatLesson(
  sessionId: string,
  userId: string,
): Promise<ChatSession | null> {
  return setChatLesson(sessionId, userId, null);
}
