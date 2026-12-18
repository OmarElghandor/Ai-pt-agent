import { apiFetch } from '../lib/api';

function eventId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `evt_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function postProgressEvent(
  body: Record<string, unknown>,
): Promise<void> {
  try {
    await apiFetch('/api/v2/progress/events', {
      method: 'POST',
      body: JSON.stringify({
        event_id: eventId(),
        target_lang: 'pt-PT',
        ...body,
      }),
    });
  } catch {
    // best-effort; offline queue is MB11
  }
}

export function markChatResume(
  day: number,
  resume: { step_id: string; item_index?: number; turn_index?: number },
  targetLang: string,
): void {
  void postProgressEvent({
    kind: 'resume_set',
    day,
    target_lang: targetLang,
    resume: {
      step_id: resume.step_id,
      ...(typeof resume.item_index === 'number'
        ? { item_index: resume.item_index }
        : {}),
      ...(typeof resume.turn_index === 'number'
        ? { turn_index: resume.turn_index }
        : {}),
    },
  });
}

export function markStepDone(
  day: number,
  stepId: string,
  resume: { item_index?: number; turn_index?: number },
  targetLang: string,
): void {
  void postProgressEvent({
    kind: 'step_done',
    day,
    target_lang: targetLang,
    step_id: stepId,
    resume: {
      step_id: stepId,
      ...(typeof resume.item_index === 'number'
        ? { item_index: resume.item_index }
        : {}),
      ...(typeof resume.turn_index === 'number'
        ? { turn_index: resume.turn_index }
        : {}),
    },
  });
}

export function markLessonFinished(day: number, targetLang: string): void {
  void postProgressEvent({
    kind: 'lesson_finished',
    day,
    target_lang: targetLang,
  });
}
