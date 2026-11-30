/**
 * Pure helpers for learner library home (L-home2).
 */

export type HomeEpisode = {
  slug: string;
  title_ar: string;
  title_tl: string;
  format: string;
  layout: 'stage' | 'transcript';
  target_level: number;
  duration_sec?: number | null;
  image_url?: string | null;
  finished: boolean;
  last_line?: number;
  updated_at?: string | null;
};

export const FORMAT_CHIPS = [
  { id: 'all', label: 'الكل', formats: null as string[] | null },
  { id: 'situation', label: 'مواقف', formats: ['situation'] },
  { id: 'phone_call', label: 'مكالمات', formats: ['phone_call'] },
  { id: 'chat', label: 'دردشة', formats: ['chat'] },
  { id: 'radio', label: 'راديو', formats: ['radio'] },
  { id: 'class', label: 'حصة', formats: ['class'] },
  { id: 'gym', label: 'الجيم', formats: ['gym'] },
  { id: 'queue', label: 'طابور', formats: ['queue'] },
] as const;

export const LEVEL_CHIPS = [
  { level: 0, label: 'الكل' },
  { level: 1, label: 'سهل جداً' },
  { level: 2, label: 'سهل' },
  { level: 3, label: 'متوسط' },
  { level: 4, label: 'أصعب شوية' },
  { level: 5, label: 'صعب' },
] as const;

export function filterHomeEpisodes(
  episodes: HomeEpisode[],
  opts: { q?: string; formatId?: string; level?: number },
): HomeEpisode[] {
  const q = (opts.q ?? '').trim().toLowerCase();
  const chip = FORMAT_CHIPS.find((c) => c.id === (opts.formatId ?? 'all'));
  const formats: readonly string[] | null = chip?.formats ?? null;
  const level = opts.level && opts.level > 0 ? opts.level : null;
  return episodes.filter((e) => {
    if (formats && !formats.includes(e.format)) return false;
    if (level != null && e.target_level !== level) return false;
    if (!q) return true;
    return (
      e.title_ar.toLowerCase().includes(q) ||
      e.title_tl.toLowerCase().includes(q) ||
      e.slug.toLowerCase().includes(q)
    );
  });
}

/** Most recently updated unfinished episode. */
export function continueEpisode(
  episodes: HomeEpisode[],
): HomeEpisode | null {
  const open = episodes.filter((e) => !e.finished && (e.last_line ?? 0) > 0);
  if (!open.length) return null;
  return [...open].sort((a, b) =>
    String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')),
  )[0]!;
}

export function groupByLevel(
  episodes: HomeEpisode[],
): { level: number; label: string; items: HomeEpisode[] }[] {
  const out: { level: number; label: string; items: HomeEpisode[] }[] = [];
  for (const chip of LEVEL_CHIPS) {
    if (chip.level === 0) continue;
    const items = episodes.filter((e) => e.target_level === chip.level);
    if (items.length) out.push({ level: chip.level, label: chip.label, items });
  }
  return out;
}
