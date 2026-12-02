import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { LearnerGenderLabel } from '../genderAddress';

export type FillerEntry = {
  id: string;
  m: string;
  f: string;
};

type FillersFile = {
  generic: FillerEntry[];
  by_topic?: Record<string, FillerEntry[]>;
};

let cached: FillersFile | null = null;

function loadFillers(): FillersFile {
  if (cached) return cached;
  try {
    const raw = readFileSync(
      join(process.cwd(), 'content/v2/chat/lessons/fillers.json'),
      'utf8',
    );
    cached = JSON.parse(raw) as FillersFile;
  } catch {
    cached = { generic: [] };
  }
  return cached;
}

function pickText(
  entry: FillerEntry,
  gender: LearnerGenderLabel | null | undefined,
): string {
  return gender === 'female' ? entry.f : entry.m;
}

/**
 * Pick a code-owned block-complete filler. Prefer unused topic lines, then
 * unused generic. Cycles only after all ids in the pool were used.
 */
export function pickBlockFiller(opts: {
  topicId?: string | null;
  gender?: LearnerGenderLabel | null;
  usedIds?: string[] | null;
}): { id: string; eg: string } | null {
  const file = loadFillers();
  const used = new Set(opts.usedIds ?? []);
  const topicPool =
    opts.topicId && file.by_topic?.[opts.topicId]
      ? file.by_topic[opts.topicId]!
      : [];
  const pools = [...topicPool, ...file.generic];
  if (!pools.length) return null;

  const fresh = pools.filter((e) => !used.has(e.id));
  const pool = fresh.length ? fresh : pools;
  const entry = pool[Math.floor(Math.random() * pool.length)]!;
  return { id: entry.id, eg: pickText(entry, opts.gender) };
}
