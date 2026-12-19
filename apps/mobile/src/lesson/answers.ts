import { AnswerResponseSchema, type AnswerResponse } from '@a-z-talkie/shared';
import * as Crypto from 'expo-crypto';
import { apiFetch } from '../lib/api';

function answerId(): string {
  return Crypto.randomUUID();
}

function timezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return 'UTC';
  }
}

async function postAnswer(body: Record<string, unknown>): Promise<AnswerResponse> {
  const res = await apiFetch('/api/v2/answers', {
    method: 'POST',
    headers: { 'x-timezone': timezone() },
    body: JSON.stringify({ answer_id: answerId(), ...body }),
  });
  const raw = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`answers_${res.status}`);
  const parsed = AnswerResponseSchema.safeParse(raw);
  return parsed.success ? parsed.data : (raw as AnswerResponse);
}

export function postLessonClosedAnswer(opts: {
  day: number;
  skill: string;
  optionIndex: number;
  correctIndex: number;
  questionId: string;
  questionType: string;
  itemId?: string;
}): Promise<AnswerResponse> {
  return postAnswer({
    kind: 'closed',
    day: opts.day,
    skill: opts.skill,
    option_index: opts.optionIndex,
    correct_index: opts.correctIndex,
    question_id: opts.questionId,
    question_type: opts.questionType,
    ...(opts.itemId ? { item_id: opts.itemId } : {}),
  });
}

export function postLessonOpenAnswer(opts: {
  day: number;
  skill: string;
  text: string;
  questionId: string;
  questionType: string;
  accepted?: unknown;
  nearMiss?: unknown;
  inputMode: 'spoken' | 'typed';
  itemId?: string;
  hintEg?: string;
}): Promise<AnswerResponse> {
  return postAnswer({
    kind: 'open',
    day: opts.day,
    skill: opts.skill,
    text: opts.text,
    question_id: opts.questionId,
    question_type: opts.questionType,
    accepted: opts.accepted,
    near_miss: opts.nearMiss,
    input_mode: opts.inputMode,
    use_score: opts.inputMode === 'spoken',
    ...(opts.itemId ? { item_id: opts.itemId } : {}),
    ...(opts.hintEg ? { hint_eg: opts.hintEg } : {}),
  });
}

export function postPageQuizAnswer(opts: {
  day: number;
  pageId: string;
  questionId: string;
  optionIndex: number;
}): Promise<AnswerResponse> {
  return postAnswer({
    kind: 'page_quiz',
    day: opts.day,
    page_id: opts.pageId,
    question_id: opts.questionId,
    option_index: opts.optionIndex,
  });
}
