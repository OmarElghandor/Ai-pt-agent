import type { Skill } from '@/lib/v2/content/lesson';
import {
  itemProgress,
  type ItemTarget,
} from '@/lib/v2/progress/itemProgress';
import type { ItemLevels, ItemState } from './types';

export function emptyLevels(): ItemLevels {
  return { heard: 0, understood: 0, said: 0, used: 0 };
}

/**
 * Accent-only and fully correct answers count toward levels.
 * Mapping (00/03): listening → heard, reading → understood,
 * speaking/writing → said.
 */
export function bumpLevelsForSkill(
  state: ItemState,
  skill: Skill,
  correct: boolean,
): ItemState {
  if (!correct) return state;
  const levels = { ...state.levels };
  if (skill === 'listening') levels.heard += 1;
  else if (skill === 'reading' || skill === 'grammar') levels.understood += 1;
  else if (skill === 'speaking' || skill === 'writing') levels.said += 1;
  return { ...state, levels };
}

/**
 * Home «بتقولها N · بتفهمها M» via itemProgress (24 §2.1 / 17 §9.1).
 * produce learned → says; understand learned → understands.
 */
export function countHomeNumbers(
  states: ItemState[],
  opts?: {
    today: string;
    targetById?: Map<string, ItemTarget> | Record<string, ItemTarget>;
    now?: Date;
  },
): {
  understands: number;
  says: number;
} {
  const today =
    opts?.today ??
    new Date().toISOString().slice(0, 10);
  const targetMap =
    opts?.targetById instanceof Map
      ? opts.targetById
      : new Map(
          Object.entries(opts?.targetById ?? {}) as [string, ItemTarget][],
        );
  let understands = 0;
  let says = 0;
  for (const s of states) {
    const target = targetMap.get(s.item_id) ?? 'produce';
    const p = itemProgress(s, target, today, opts?.now);
    if (!p.learned) continue;
    if (target === 'understand') understands += 1;
    else says += 1;
  }
  return { understands, says };
}
