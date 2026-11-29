import { randomUUID } from 'node:crypto';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2ChatSessionModel } from '@/lib/v2/mongo/models';
import { chatDayKey } from './dailyCap';
import type { ChatMessage, ChatSession } from './types';

function nowIso(): string {
  return new Date().toISOString();
}

function fromDoc(doc: {
  _id: string;
  user_id: string;
  status: 'open' | 'closed';
  messages?: ChatMessage[];
  day_key?: string;
  day_learner_count?: number;
  createdAt?: Date;
  updatedAt?: Date;
}): ChatSession {
  return {
    id: String(doc._id),
    user_id: doc.user_id,
    status: doc.status,
    messages: Array.isArray(doc.messages) ? doc.messages : [],
    day_key: doc.day_key || chatDayKey(),
    day_learner_count: doc.day_learner_count ?? 0,
    created_at: (doc.createdAt ?? new Date()).toISOString(),
    updated_at: (doc.updatedAt ?? new Date()).toISOString(),
  };
}

export async function findOpenChatSession(
  userId: string,
): Promise<ChatSession | null> {
  if (!mongoConfigured()) return null;
  await connectMongo();
  const doc = await V2ChatSessionModel()
    .findOne({ user_id: userId, status: 'open' })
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

export async function createChatSession(userId: string): Promise<ChatSession> {
  if (!mongoConfigured()) {
    throw new Error('MongoDB not configured');
  }
  await connectMongo();
  const id = randomUUID();
  const day_key = chatDayKey();
  const created = nowIso();
  await V2ChatSessionModel().create({
    _id: id,
    user_id: userId,
    status: 'open',
    messages: [],
    day_key,
    day_learner_count: 0,
  });
  return {
    id,
    user_id: userId,
    status: 'open',
    messages: [],
    day_key,
    day_learner_count: 0,
    created_at: created,
    updated_at: created,
  };
}

/** Close open session (kept in DB) and create a fresh open one. */
export async function startFreshChatSession(
  userId: string,
): Promise<ChatSession> {
  if (!mongoConfigured()) {
    throw new Error('MongoDB not configured');
  }
  await connectMongo();
  await V2ChatSessionModel().updateMany(
    { user_id: userId, status: 'open' },
    { $set: { status: 'closed' } },
  );
  return createChatSession(userId);
}

export async function startOrResumeChatSession(opts: {
  userId: string;
  fresh?: boolean;
}): Promise<{ session: ChatSession; resumed: boolean }> {
  if (opts.fresh) {
    const session = await startFreshChatSession(opts.userId);
    return { session, resumed: false };
  }
  const open = await findOpenChatSession(opts.userId);
  if (open) return { session: open, resumed: true };
  const session = await createChatSession(opts.userId);
  return { session, resumed: false };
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
    (sum, d) => sum + (typeof d.day_learner_count === 'number' ? d.day_learner_count : 0),
    0,
  );
}

export async function appendChatMessages(opts: {
  sessionId: string;
  userId: string;
  messages: ChatMessage[];
  /** Increment today's learner-message counter by this many. */
  learnerDelta?: number;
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

  const updated = await V2ChatSessionModel()
    .findOneAndUpdate(
      { _id: opts.sessionId, user_id: opts.userId, status: 'open' },
      {
        $push: { messages: { $each: opts.messages } },
        $set: {
          day_key,
          day_learner_count,
        },
      },
      { new: true },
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
