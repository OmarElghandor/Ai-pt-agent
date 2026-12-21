import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2NourNotebookModel } from '@/lib/v2/mongo/models';
import { useMemorySessionStore } from './store';
import { coerceLearnerFacts } from './factSource';
import { loadTopicMap } from './topicMap';
import type { LearnerFact, NourSession, WordFact } from './types';

export type NourNotebook = {
  user_id: string;
  topic: string;
  learner_facts: LearnerFact[];
  word_facts: WordFact[];
  weak_points: string[];
  where_we_stopped: string;
  last_session_id: string;
  last_layer_id?: string;
  learner_sentences?: string[];
};

const memory = new Map<string, NourNotebook>();

function key(userId: string, topic: string): string {
  return `${userId}::${topic}`;
}

export function notebookFromSession(session: NourSession): NourNotebook {
  const weak = session.word_facts
    .filter((fact) => fact.struggled)
    .map((fact) => fact.tl);
  const stopped =
    session.notebook.summary.trim() ||
    session.end_summary?.next_topic ||
    session.topic;
  const map = loadTopicMap(session.topic);
  const layer = map.layers[session.layer_index] ?? map.layers[0];
  return {
    user_id: session.user_id,
    topic: session.topic,
    learner_facts: coerceLearnerFacts(session.notebook.learner_facts, session.id),
    word_facts: session.word_facts,
    weak_points: weak,
    where_we_stopped: stopped,
    last_session_id: session.id,
    last_layer_id: layer?.id,
    learner_sentences: session.messages
      .filter((message) => message.role === 'user')
      .map((message) => message.text.trim())
      .filter((text) => /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(text)),
  };
}

export async function saveNourNotebook(notebook: NourNotebook): Promise<void> {
  if (useMemorySessionStore() || !mongoConfigured()) {
    memory.set(key(notebook.user_id, notebook.topic), structuredClone(notebook));
    return;
  }
  await connectMongo();
  await V2NourNotebookModel().updateOne(
    { user_id: notebook.user_id, topic: notebook.topic },
    { $set: notebook },
    { upsert: true },
  );
}

export async function getNourNotebook(
  userId: string,
  topic: string,
): Promise<NourNotebook | null> {
  if (useMemorySessionStore() || !mongoConfigured()) {
    const hit = memory.get(key(userId, topic));
    return hit ? structuredClone(hit) : null;
  }
  await connectMongo();
  const doc = await V2NourNotebookModel()
    .findOne({ user_id: userId, topic })
    .lean();
  if (!doc) return null;
  return {
    user_id: String(doc.user_id),
    topic: String(doc.topic),
    learner_facts: coerceLearnerFacts(
      (doc.learner_facts as LearnerFact[]) ?? [],
      String(doc.last_session_id ?? 'prior'),
    ),
    word_facts: (doc.word_facts as WordFact[]) ?? [],
    weak_points: (doc.weak_points as string[]) ?? [],
    where_we_stopped: String(doc.where_we_stopped ?? ''),
    last_session_id: String(doc.last_session_id ?? ''),
    last_layer_id:
      typeof doc.last_layer_id === 'string' ? doc.last_layer_id : undefined,
    learner_sentences: Array.isArray(doc.learner_sentences)
      ? (doc.learner_sentences as string[])
      : [],
  };
}

export function clearMemoryNotebooks(): void {
  memory.clear();
}

/** Two weak or not-yet-recalled words for the first follow-up block. */
export function followUpRecall(notebook: NourNotebook): string[] {
  const weak = notebook.word_facts
    .filter((fact) => fact.struggled)
    .map((fact) => fact.tl);
  const unrecalled = notebook.word_facts
    .filter((fact) => !fact.recalled && (fact.heard > 0 || fact.used > 0))
    .map((fact) => fact.tl);
  const picked: string[] = [];
  for (const tl of [...weak, ...unrecalled, ...notebook.weak_points]) {
    if (picked.includes(tl)) continue;
    picked.push(tl);
    if (picked.length === 2) break;
  }
  return picked;
}
