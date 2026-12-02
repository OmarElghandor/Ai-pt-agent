/**
 * Pure helpers for library cost page (14g §5).
 */

export type JobCostRow = {
  kind: string;
  episode_slug: string;
  usd: number;
  chars?: number;
  at: Date | string;
};

export type DailyBucket = {
  day: string; // YYYY-MM-DD
  script_usd: number;
  tokens_usd: number;
  rewrite_usd: number;
  elevenlabs_chars: number;
  image_usd: number;
};

export type EpisodeCostRow = {
  slug: string;
  text_usd: number;
  audio_usd: number;
  image_usd: number;
  total_usd: number;
};

export function monthKey(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function inMonth(at: Date | string, month: string): boolean {
  const d = typeof at === 'string' ? new Date(at) : at;
  if (Number.isNaN(d.getTime())) return false;
  return monthKey(d) === month;
}

export function buildDailyBars(
  jobs: JobCostRow[],
  month: string,
): DailyBucket[] {
  const map = new Map<string, DailyBucket>();
  for (const j of jobs) {
    if (!inMonth(j.at, month)) continue;
    const day = dayKey(typeof j.at === 'string' ? new Date(j.at) : j.at);
    const b = map.get(day) ?? {
      day,
      script_usd: 0,
      tokens_usd: 0,
      rewrite_usd: 0,
      elevenlabs_chars: 0,
      image_usd: 0,
    };
    if (j.kind === 'library_script') b.script_usd += j.usd;
    else if (j.kind === 'library_tokens') b.tokens_usd += j.usd;
    else if (j.kind === 'library_line_rewrite') b.rewrite_usd += j.usd;
    else if (j.kind === 'library_image') b.image_usd += j.usd;
    else if (
      j.kind === 'library_audio_line' ||
      j.kind === 'library_stitch' ||
      j.kind === 'library_voice_test'
    ) {
      b.elevenlabs_chars += j.chars ?? 0;
    }
    map.set(day, b);
  }
  return [...map.values()].sort((a, b) => a.day.localeCompare(b.day));
}

export function buildEpisodeCostTable(
  episodeCosts: { slug: string; costs: Record<string, unknown> }[],
  jobPerEpisode: Record<string, number>,
): EpisodeCostRow[] {
  const slugs = new Set([
    ...episodeCosts.map((e) => e.slug),
    ...Object.keys(jobPerEpisode),
  ]);
  const rows: EpisodeCostRow[] = [];
  for (const slug of slugs) {
    const costs =
      episodeCosts.find((e) => e.slug === slug)?.costs ?? {};
    const text =
      Number(costs.text_usd ?? costs.claude_usd ?? 0) ||
      0;
    const audio = Number(costs.audio_usd ?? costs.elevenlabs_usd ?? 0) || 0;
    const image = Number(costs.image_usd ?? 0) || 0;
    let total = Number(costs.total_usd ?? 0) || text + audio + image;
    if (!total && jobPerEpisode[slug]) total = jobPerEpisode[slug];
    rows.push({
      slug,
      text_usd: Math.round(text * 10000) / 10000,
      audio_usd: Math.round(audio * 10000) / 10000,
      image_usd: Math.round(image * 10000) / 10000,
      total_usd: Math.round(total * 10000) / 10000,
    });
  }
  return rows.sort((a, b) => b.total_usd - a.total_usd);
}

export function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}
