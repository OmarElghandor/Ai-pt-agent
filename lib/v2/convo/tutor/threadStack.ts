import { FREE_TALK_PERSONA_ID } from './types';
import {
  TUTOR_EXPLAINED_MAX,
  TUTOR_THREAD_STACK_MAX,
  type TutorPendingPoint,
  type TutorThread,
  type TutorThreadGoal,
  type TutorThreadType,
} from './threadTypes';
import type { ConvoSession } from '@/lib/v2/convo/session';

export type TutorThreadStackSession = Pick<
  ConvoSession,
  | 'threads'
  | 'active_thread'
  | 'explained'
  | 'persona_id'
  | 'paused_for_pack_id'
>;

/** Normalize Arabic for «نرجع» / «كمّل» detection. */
function normalizeAr(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[ًٌٍَُِّْ]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');
}

const RETURN_PATTERNS = [
  /نرجع/,
  /نرجَع/,
  /كمّل/,
  /كمل/,
  /كملي/,
  /ارجع/,
  /رجعنا/,
  /خلينا نكمل/,
  /تعالى نكمل/,
];

export function isReturnToMainRequest(text: string): boolean {
  const n = normalizeAr(text);
  if (!n) return false;
  return RETURN_PATTERNS.some((re) => re.test(n));
}

export function emptyTutorThreadFields(): Pick<
  ConvoSession,
  'threads' | 'active_thread' | 'explained' | 'persona_id'
> {
  return {
    threads: [],
    active_thread: 0,
    explained: [],
    persona_id: FREE_TALK_PERSONA_ID,
  };
}

export function ensureTutorThreadFields(session: ConvoSession): void {
  if (!Array.isArray(session.threads)) session.threads = [];
  if (typeof session.active_thread !== 'number') session.active_thread = 0;
  if (!Array.isArray(session.explained)) session.explained = [];
  if (!session.persona_id) session.persona_id = FREE_TALK_PERSONA_ID;
  // Free-talk path no longer uses pack pause.
  session.paused_for_pack_id = null;
}

export function activeTutorThread(
  session: TutorThreadStackSession,
): TutorThread | null {
  const threads = session.threads ?? [];
  if (threads.length === 0) return null;
  const idx = Math.min(
    Math.max(0, session.active_thread ?? 0),
    threads.length - 1,
  );
  return threads[idx] ?? null;
}

export function mainTutorThread(
  session: TutorThreadStackSession,
): TutorThread | null {
  return session.threads?.[0] ?? null;
}

export function sideTutorThread(
  session: TutorThreadStackSession,
): TutorThread | null {
  return session.threads?.[1] ?? null;
}

export function createTutorThread(opts: {
  type: TutorThreadType;
  topic_slug: string;
  title: string;
  goals?: TutorThreadGoal[];
  pending_point?: TutorPendingPoint | null;
}): TutorThread {
  return {
    type: opts.type,
    topic_slug: opts.topic_slug,
    title: opts.title,
    goals: opts.goals ?? [],
    plan_pointer: 0,
    nudge_off_plan: 0,
    pending_point: opts.pending_point ?? null,
  };
}

export function setThreadPendingPoint(
  session: TutorThreadStackSession,
  point: TutorPendingPoint | null,
): void {
  const t = activeTutorThread(session);
  if (!t) return;
  t.pending_point = point;
}

/**
 * Push a side thread. If already at max depth, replaces the side thread.
 * Saves pending point on the paused main thread beforehand (caller should
 * have set it). Returns `'pushed' | 'replaced'`.
 */
export function pushOrReplaceSideThread(
  session: TutorThreadStackSession,
  side: TutorThread,
): 'pushed' | 'replaced' {
  ensureTutorThreadFields(session as ConvoSession);
  const threads = session.threads!;
  if (threads.length === 0) {
    // No main yet — this becomes the main thread.
    session.threads = [side];
    session.active_thread = 0;
    return 'pushed';
  }
  if (threads.length === 1) {
    session.threads = [threads[0]!, side];
    session.active_thread = 1;
    return 'pushed';
  }
  // Replace side (index 1); keep main.
  session.threads = [threads[0]!, side];
  session.active_thread = 1;
  return 'replaced';
}

export type PopSideResult = {
  popped: TutorThread;
  main: TutorThread;
  reopen: { eg: string; tl: string };
};

/**
 * Pop the side thread and reopen the main from its pending point.
 * Template only — no model call (§3.4).
 */
export function popSideThread(
  session: TutorThreadStackSession,
): PopSideResult | null {
  ensureTutorThreadFields(session as ConvoSession);
  const threads = session.threads ?? [];
  if (threads.length < 2) return null;
  const main = threads[0]!;
  const popped = threads[1]!;
  session.threads = [main];
  session.active_thread = 0;
  return {
    popped,
    main,
    reopen: buildReopenFromPending(main),
  };
}

/** «طيب نرجع: …» + pending point. */
export function buildReopenFromPending(thread: TutorThread): {
  eg: string;
  tl: string;
} {
  const pending = thread.pending_point;
  const question = pending?.tl?.trim() || '';
  const egBase = 'طيب نرجع';
  if (!question) {
    return {
      eg: `${egBase}: كنا بنتكلم عن ${thread.title}.`,
      tl: '',
    };
  }
  // Prefer Egyptian cue when present; always include the pending PT question.
  const egCue = pending?.eg?.trim();
  const eg = egCue
    ? `${egBase}: ${egCue}`
    : `${egBase}: كنا بنقول — ${question}`;
  return { eg, tl: question };
}

/**
 * True when the learner's message answers the *paused* main thread's
 * pending point (while a side thread is active).
 */
export function answersPausedPendingPoint(
  session: TutorThreadStackSession,
  learnerText: string,
): boolean {
  const threads = session.threads ?? [];
  if (threads.length < 2) return false;
  const main = threads[0]!;
  const pending = main.pending_point?.tl?.trim();
  if (!pending) return false;
  return messageAnswersPending(learnerText, pending);
}

/** Loose match: learner text shares content words with the pending ask. */
export function messageAnswersPending(
  learnerText: string,
  pendingTl: string,
): boolean {
  const msg = learnerText.trim().toLowerCase();
  if (!msg || msg.length < 2) return false;
  const pending = pendingTl.trim().toLowerCase();
  if (!pending) return false;

  // Exact / containment of a short pending question without the ?.
  const pendingCore = pending.replace(/[?؟!.]+$/g, '').trim();
  if (pendingCore && msg.includes(pendingCore)) return true;

  const stop = new Set([
    'o',
    'a',
    'os',
    'as',
    'um',
    'uma',
    'de',
    'do',
    'da',
    'dos',
    'das',
    'e',
    'ou',
    'é',
    'é',
    'que',
    'qual',
    'onde',
    'como',
    'o',
    'à',
    'ao',
    'em',
    'no',
    'na',
    'nos',
    'nas',
    'tu',
    'você',
    'voce',
  ]);
  const words = pendingCore
    .split(/[^a-zà-ü0-9]+/i)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !stop.has(w));
  if (words.length === 0) return false;
  const hits = words.filter((w) => msg.includes(w)).length;
  return hits >= Math.min(2, words.length);
}

/** Mark an item/rule as explained this session (max 10, oldest dropped). */
export function markExplained(
  session: TutorThreadStackSession,
  id: string,
): void {
  ensureTutorThreadFields(session as ConvoSession);
  const next = [
    ...(session.explained ?? []).filter((x) => x !== id),
    id,
  ];
  session.explained = next.slice(-TUTOR_EXPLAINED_MAX);
}

export function goalsFromIds(
  ids: string[],
  move: TutorThreadGoal['move'] = 'teach',
): TutorThreadGoal[] {
  return ids.map((id) => ({ id, move, correct_uses: 0, stuck: 0 }));
}

/** Clamp stack size after load (corrupt / old docs). */
export function normalizeThreadStack(session: ConvoSession): void {
  ensureTutorThreadFields(session);
  if (session.threads.length > TUTOR_THREAD_STACK_MAX) {
    session.threads = session.threads.slice(0, TUTOR_THREAD_STACK_MAX);
  }
  if (session.active_thread >= session.threads.length) {
    session.active_thread = Math.max(0, session.threads.length - 1);
  }
  if (session.explained.length > TUTOR_EXPLAINED_MAX) {
    session.explained = session.explained.slice(-TUTOR_EXPLAINED_MAX);
  }
}
