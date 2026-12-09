/**
 * Browser cache for progressive levels tab loads (meta + A1/A2/B1).
 */
import type {
  LevelsTabHome,
  LevelsTabMeta,
  LevelsDeckRow,
  LevelsLevelSection,
} from '@/lib/v2/decks';
import type { VocabLevel } from '@/lib/v2/decks/importVocabLevels';

const PREFIX = 'v2.levels.';
const TTL_MS = 10 * 60 * 1000; // 10 minutes

type CacheEntry<T> = { at: number; data: T };

function storage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function read<T>(key: string): T | null {
  const s = storage();
  if (!s) return null;
  try {
    const raw = s.getItem(PREFIX + key);
    if (!raw) return null;
    const entry = JSON.parse(raw) as CacheEntry<T>;
    if (!entry?.at || Date.now() - entry.at > TTL_MS) {
      s.removeItem(PREFIX + key);
      return null;
    }
    return entry.data;
  } catch {
    return null;
  }
}

function write<T>(key: string, data: T): void {
  const s = storage();
  if (!s) return;
  try {
    const entry: CacheEntry<T> = { at: Date.now(), data };
    s.setItem(PREFIX + key, JSON.stringify(entry));
  } catch {
    // Quota / private mode — ignore.
  }
}

export function clearLevelsHomeCache(): void {
  const s = storage();
  if (!s) return;
  const keys: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (k?.startsWith(PREFIX)) keys.push(k);
  }
  for (const k of keys) s.removeItem(k);
}

export function getCachedLevelsMeta(): LevelsTabMeta | null {
  return read<LevelsTabMeta>('meta');
}

export function setCachedLevelsMeta(meta: LevelsTabMeta): void {
  write('meta', meta);
}

export function getCachedLevelsBand(
  level: VocabLevel,
): LevelsTabHome | null {
  return read<LevelsTabHome>(`band.${level}`);
}

export function setCachedLevelsBand(
  level: VocabLevel,
  home: LevelsTabHome,
): void {
  write(`band.${level}`, home);
}

export function mergeLevelsHome(
  meta: LevelsTabMeta,
  bands: Partial<Record<VocabLevel, LevelsTabHome>>,
): LevelsTabHome {
  const levels: LevelsLevelSection[] = [];
  const decks: LevelsDeckRow[] = [];
  for (const lv of ['A1', 'A2', 'B1'] as VocabLevel[]) {
    const band = bands[lv];
    if (!band?.levels?.length) continue;
    levels.push(...band.levels);
    decks.push(...(band.decks ?? []));
  }
  return {
    empty: meta.empty && decks.length === 0,
    needs_starting_level: meta.needs_starting_level,
    starting_level: meta.starting_level,
    path_deck_key: meta.path_deck_key,
    path_topic_title: meta.path_topic_title,
    path_deck_title: meta.path_deck_title,
    say_count: meta.say_count,
    understand_count: meta.understand_count,
    pace: meta.pace,
    pace_line: meta.pace_line,
    levels,
    topics: levels.flatMap((l) => l.topics),
    decks,
  };
}

const LEVELS: VocabLevel[] = ['A1', 'A2', 'B1'];

/**
 * Load meta then each band. Calls `onUpdate` after meta and after each band
 * so the UI can paint A1 before A2/B1 finish.
 */
export async function loadLevelsHomeProgressive(opts: {
  signal?: AbortSignal;
  onUpdate: (home: LevelsTabHome) => void;
  force?: boolean;
}): Promise<LevelsTabHome> {
  if (opts.force) clearLevelsHomeCache();

  let meta = opts.force ? null : getCachedLevelsMeta();
  if (!meta) {
    const res = await fetch('/api/v2/levels-deck', { signal: opts.signal });
    if (!res.ok) throw new Error(`meta ${res.status}`);
    meta = (await res.json()) as LevelsTabMeta;
    setCachedLevelsMeta(meta);
  }

  const bands: Partial<Record<VocabLevel, LevelsTabHome>> = {};
  for (const lv of LEVELS) {
    if (!opts.force) {
      const cached = getCachedLevelsBand(lv);
      if (cached) bands[lv] = cached;
    }
  }

  let home = mergeLevelsHome(meta, bands);
  opts.onUpdate(home);

  if (meta.needs_starting_level) {
    return home;
  }

  // Fetch missing bands: A1 first, then A2+B1 in parallel.
  const missing = LEVELS.filter((lv) => !bands[lv]);
  async function fetchBand(lv: VocabLevel) {
    const res = await fetch(
      `/api/v2/levels-deck?level=${encodeURIComponent(lv)}`,
      { signal: opts.signal },
    );
    if (!res.ok) throw new Error(`level ${lv} ${res.status}`);
    const data = (await res.json()) as LevelsTabHome;
    setCachedLevelsBand(lv, data);
    bands[lv] = data;
    home = mergeLevelsHome(meta!, bands);
    opts.onUpdate(home);
  }

  if (missing.includes('A1')) {
    await fetchBand('A1');
  }
  const rest = missing.filter((lv) => lv !== 'A1');
  if (rest.length) {
    await Promise.all(rest.map((lv) => fetchBand(lv)));
  }

  return home;
}
