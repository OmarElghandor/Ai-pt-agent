import type { ReviewQuestion } from './types';

function asRt(opt: unknown): { text: string; lang?: string }[] | null {
  if (!Array.isArray(opt) || !opt.length) return null;
  if (
    opt.every(
      (s) =>
        s &&
        typeof s === 'object' &&
        typeof (s as { text?: unknown }).text === 'string',
    )
  ) {
    return opt as { text: string; lang?: string }[];
  }
  return null;
}

export function optionLabel(opt: unknown): string {
  const rt = asRt(opt);
  if (rt) return rt.map((s) => s.text).join('');
  if (typeof opt === 'string') return opt;
  if (opt && typeof opt === 'object' && !Array.isArray(opt)) {
    const row = opt as {
      label?: unknown;
      ar?: unknown;
      tl?: unknown;
      text?: unknown;
    };
    for (const key of ['label', 'ar', 'tl', 'text'] as const) {
      const v = row[key];
      if (typeof v === 'string' && v.trim()) return v;
    }
  }
  return typeof opt === 'string' ? opt : '';
}

export function optionIsArabic(opt: unknown): boolean {
  const rt = asRt(opt);
  if (rt) return rt.some((s) => s.lang === 'ar' || s.lang === 'eg');
  if (opt && typeof opt === 'object' && !Array.isArray(opt)) {
    const row = opt as { ar?: unknown; lang?: unknown };
    if (typeof row.ar === 'string' && row.ar.trim()) return true;
    if (row.lang === 'ar' || row.lang === 'eg') return true;
  }
  return false;
}

export function optionsFromQuestion(
  q: ReviewQuestion,
): Array<{ id: string; label: string; ar?: boolean }> {
  const raw = q.options;
  if (!Array.isArray(raw)) return [];
  // Always index-based ids — grading uses `answer` as an array index.
  return raw.map((o, i) => ({
    id: String(i),
    label: optionLabel(o),
    ar: optionIsArabic(o),
  }));
}

/** Resolve a chip/choice id to an option index (index string or raw option id). */
export function resolveOptionIndex(q: ReviewQuestion, id: string): number {
  const asNum = Number(id);
  if (Number.isInteger(asNum) && asNum >= 0) return asNum;
  const opts = optionsFromQuestion(q);
  const byUiId = opts.findIndex((o) => o.id === id);
  if (byUiId >= 0) return byUiId;
  const raw = q.options;
  if (!Array.isArray(raw)) return -1;
  return raw.findIndex(
    (o) =>
      o &&
      typeof o === 'object' &&
      !Array.isArray(o) &&
      String((o as { id?: unknown }).id) === id,
  );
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

export function tilesFromQuestion(q: ReviewQuestion | null | undefined): string[] {
  if (!q) return [];
  if (Array.isArray(q.tiles) && q.tiles.length > 0) {
    return q.tiles.map(String);
  }
  if (Array.isArray(q.options) && q.options.length > 0) {
    return q.options.map((o) => optionLabel(o)).filter(Boolean);
  }
  return [];
}

export function imageUrlFromOption(opt: unknown): string | null {
  if (!opt || typeof opt !== 'object' || Array.isArray(opt)) return null;
  const url = (opt as { image_url?: unknown }).image_url;
  return typeof url === 'string' && url.trim() ? url : null;
}
