import {
  AnswerResponseSchema,
  isSpeakingType,
  type AnswerResponse,
  type ReviewQuestion,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';

function answerId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `ans_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function timezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return 'UTC';
  }
}

export async function postOpenAnswer(opts: {
  day: number;
  question: ReviewQuestion;
  text: string;
  inputMode: 'spoken' | 'typed';
  useScore?: boolean;
}): Promise<AnswerResponse> {
  const q = opts.question;
  const qType = String(q.type ?? '');
  const res = await apiFetch('/api/v2/answers', {
    method: 'POST',
    headers: { 'x-timezone': timezone() },
    body: JSON.stringify({
      kind: 'open',
      answer_id: answerId(),
      day: opts.day,
      skill: String(
        q.skill ?? (isSpeakingType(qType) ? 'speaking' : 'writing'),
      ),
      text: opts.text,
      question_id: String(q.id ?? ''),
      question_type: qType,
      accepted: q.accepted,
      near_miss: q.near_miss,
      input_mode: opts.inputMode,
      use_score: opts.useScore !== false,
      hint_eg: typeof q.hint === 'string' ? q.hint : undefined,
    }),
  });
  const raw = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`answers_${res.status}`);
  }
  const parsed = AnswerResponseSchema.safeParse(raw);
  return parsed.success ? parsed.data : (raw as AnswerResponse);
}

export async function postClosedAnswer(opts: {
  day: number;
  question: ReviewQuestion;
  optionIndex: number;
  correctIndex: number;
}): Promise<AnswerResponse> {
  const q = opts.question;
  const res = await apiFetch('/api/v2/answers', {
    method: 'POST',
    headers: { 'x-timezone': timezone() },
    body: JSON.stringify({
      kind: 'closed',
      answer_id: answerId(),
      day: opts.day,
      skill: String(q.skill ?? 'reading'),
      option_index: opts.optionIndex,
      correct_index: opts.correctIndex,
      question_id: String(q.id ?? ''),
      question_type: String(q.type ?? ''),
    }),
  });
  const raw = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(`answers_${res.status}`);
  }
  const parsed = AnswerResponseSchema.safeParse(raw);
  return parsed.success ? parsed.data : (raw as AnswerResponse);
}
