import type { ReviewQuestion } from '@a-z-talkie/shared';

export type PracticeOption = {
  index: number;
  label: string;
};

export function optionsFromQuestion(q: ReviewQuestion): PracticeOption[] {
  const raw = q.options;
  if (!Array.isArray(raw)) return [];
  return raw.map((o, index) => ({
    index,
    label: optionLabel(o),
  }));
}

export function optionLabel(o: unknown): string {
  if (typeof o === 'string') return o;
  if (o && typeof o === 'object' && !Array.isArray(o)) {
    const rec = o as Record<string, unknown>;
    for (const key of ['label', 'tl', 'ar', 'text', 'eg']) {
      if (typeof rec[key] === 'string' && rec[key]) return String(rec[key]);
    }
  }
  return String(o ?? '');
}

export function correctOptionIndex(q: ReviewQuestion): number {
  if (typeof q.answer === 'number') return q.answer;
  const raw = q.options;
  if (!Array.isArray(raw)) return 0;
  const hit = raw.findIndex(
    (o) =>
      o &&
      typeof o === 'object' &&
      !Array.isArray(o) &&
      (o as { correct?: unknown }).correct === true,
  );
  return hit >= 0 ? hit : 0;
}

export function promptText(q: ReviewQuestion | null | undefined): string {
  if (!q) return '';
  if (typeof q.prompt_eg === 'string' && q.prompt_eg.trim()) return q.prompt_eg;
  if (typeof q.situation_eg === 'string' && q.situation_eg.trim()) {
    return q.situation_eg;
  }
  if (typeof q.prompt_tl === 'string' && q.prompt_tl.trim()) return q.prompt_tl;
  if (typeof q.prompt_ar === 'string' && q.prompt_ar.trim()) return q.prompt_ar;
  const prompt = (q as { prompt?: unknown }).prompt;
  if (typeof prompt === 'string') return prompt;
  return '';
}
