import {
  LessonPlayResponseSchema,
  type LessonPlayResponse,
} from '@a-z-talkie/shared';
import { apiFetch } from '../lib/api';

export async function fetchLessonPlay(day: number): Promise<LessonPlayResponse> {
  const res = await apiFetch(`/api/v2/lessons/${day}/play`);
  if (!res.ok) throw new Error(`play_${res.status}`);
  const parsed = LessonPlayResponseSchema.safeParse(await res.json());
  if (!parsed.success) throw new Error('play_shape');
  return parsed.data;
}

export type DayStepView = {
  id: string;
  kind: 'page' | 'practice' | 'questions' | 'find_image';
  title: string;
  subtitle?: string;
  minutes: number;
  href: string | null;
  present?: boolean;
  counted?: boolean;
};

export type DayStepsView = {
  displaySteps: DayStepView[];
  questionsAfterId: string | null;
  situation?: { tl: string; eg: string };
  totalCountedMinutes: number;
};

export function asDaySteps(steps: unknown): DayStepsView {
  const rec = steps && typeof steps === 'object' ? (steps as Record<string, unknown>) : {};
  const display = Array.isArray(rec.displaySteps)
    ? (rec.displaySteps as DayStepView[])
    : Array.isArray(rec.steps)
      ? (rec.steps as DayStepView[]).filter((s) => s.present !== false)
      : [];
  return {
    displaySteps: display,
    questionsAfterId:
      typeof rec.questionsAfterId === 'string' ? rec.questionsAfterId : null,
    situation:
      rec.situation && typeof rec.situation === 'object'
        ? (rec.situation as { tl: string; eg: string })
        : undefined,
    totalCountedMinutes:
      typeof rec.totalCountedMinutes === 'number' ? rec.totalCountedMinutes : 0,
  };
}

export async function fetchLessonProgress(day: number): Promise<{
  doneIds: string[];
  nextStepId: string | null;
}> {
  try {
    const res = await apiFetch(`/api/v2/progress/lesson/${day}`);
    if (!res.ok) return { doneIds: [], nextStepId: null };
    const raw = (await res.json()) as {
      steps?: Array<{ id?: string; status?: string }>;
      step_view?: { next_step?: { id?: string } | null };
    };
    const doneIds = (raw.steps ?? [])
      .filter((s) => s.status === 'done' && s.id)
      .map((s) => String(s.id));
    return {
      doneIds,
      nextStepId: raw.step_view?.next_step?.id ?? null,
    };
  } catch {
    return { doneIds: [], nextStepId: null };
  }
}
