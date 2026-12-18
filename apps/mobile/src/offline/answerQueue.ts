import {
  documentDirectory,
  getInfoAsync,
  readAsStringAsync,
  writeAsStringAsync,
} from 'expo-file-system/legacy';
import { apiFetch } from '../lib/api';

export type QueuedAnswer = {
  id: string;
  path: string;
  body: Record<string, unknown>;
  enqueuedAt: string;
};

function queueUri(): string {
  const root = documentDirectory;
  if (!root) throw new Error('documentDirectory unavailable');
  return `${root}offline-answers.json`;
}

async function readQueue(): Promise<QueuedAnswer[]> {
  const uri = queueUri();
  const info = await getInfoAsync(uri);
  if (!info.exists) return [];
  try {
    const raw = await readAsStringAsync(uri);
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as QueuedAnswer[]) : [];
  } catch {
    return [];
  }
}

async function writeQueue(items: QueuedAnswer[]): Promise<void> {
  await writeAsStringAsync(queueUri(), JSON.stringify(items));
}

function newId(): string {
  return `q_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Persist an answers POST for later flush (FIFO). */
export async function enqueueAnswer(
  body: Record<string, unknown>,
  path = '/api/v2/answers',
): Promise<QueuedAnswer> {
  const item: QueuedAnswer = {
    id: newId(),
    path,
    body,
    enqueuedAt: new Date().toISOString(),
  };
  const q = await readQueue();
  q.push(item);
  await writeQueue(q);
  return item;
}

export async function peekAnswerQueue(): Promise<QueuedAnswer[]> {
  return readQueue();
}

/**
 * Send queued answers in order. Stops on first failure so order is preserved.
 */
export async function flushAnswerQueue(): Promise<{
  sent: number;
  remaining: number;
}> {
  const q = await readQueue();
  if (!q.length) return { sent: 0, remaining: 0 };
  let sent = 0;
  const remaining: QueuedAnswer[] = [];
  let failed = false;
  for (const item of q) {
    if (failed) {
      remaining.push(item);
      continue;
    }
    try {
      const res = await apiFetch(item.path, {
        method: 'POST',
        body: JSON.stringify(item.body),
      });
      if (!res.ok) {
        failed = true;
        remaining.push(item);
        continue;
      }
      sent += 1;
    } catch {
      failed = true;
      remaining.push(item);
    }
  }
  await writeQueue(remaining);
  return { sent, remaining: remaining.length };
}

/**
 * POST answers; on network failure enqueue and return `{ queued: true }`.
 */
export async function postAnswerOrQueue(
  body: Record<string, unknown>,
): Promise<{ ok: true; queued?: boolean; response?: unknown }> {
  try {
    const res = await apiFetch('/api/v2/answers', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      if (res.status >= 500 || res.status === 0) {
        await enqueueAnswer(body);
        return { ok: true, queued: true };
      }
      throw new Error(`answers_${res.status}`);
    }
    const response = await res.json().catch(() => ({}));
    return { ok: true, response };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.startsWith('answers_4')) throw err;
    await enqueueAnswer(body);
    return { ok: true, queued: true };
  }
}
