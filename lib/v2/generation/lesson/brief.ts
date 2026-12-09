import { phaseForDay } from './buildRequest';
import type { AuthoredRealWorldPhrase, CoreItem } from './coreItems';
import {
  chatCharacterFromSpec,
  formatMicroStepLine,
  grammarFocusLine,
  isNoNewItemsSpec,
  type DayPromptNotes,
  type DaySpec,
} from './daySpec';
import type { DayDigest } from './handoffs';

export type LessonBrief = {
  day: number;
  phase: number;
  week: number;
  title_tl: string;
  title_ar: string;
  situation_eg: string;
  situation_tl: string;
  rule_eg: string;
  grammar_focus: string;
  /** Raw grammar id from the day spec, or null. */
  grammar_id: string | null;
  max_words: number;
  chat_character: string;
  early_chunks_tl: string[];
  /** Core items from the day spec (source of truth). */
  core_items: CoreItem[];
  /** Surface tl strings derived from core_items (prompt convenience). */
  core_items_tl: string[];
  /** Always from the day spec. */
  core_items_source: 'day_spec';
  /** Recycle ids from the day spec. */
  recycle_ids: string[];
  /** Story days / test / empty core — no new items. */
  no_new_items: boolean;
  /** Verbatim from spec.pages — outline may not add or remove. */
  planned_presets: string[];
  /** Previous day's day_digest + new items, when available. */
  yesterday: DayDigest | null;
  /** day>1 but no previous assemble digest loaded. */
  yesterday_missing: boolean;
  micro_step: string;
  tomorrow: { tl: string; eg: string } | null;
  /** Authored question count from the day spec (8–15), or null. */
  questions_count: number | null;
  /**
   * Authored real-world phrases from the day spec (when present, job is skipped).
   */
  authored_real_world: AuthoredRealWorldPhrase[] | null;
  /**
   * Authored vocab-flow order from the day spec (`flow`: ids + `rw:N`).
   */
  authored_flow: string[] | null;
  prompt_notes: DayPromptNotes;
  can_do: string[];
  example_tl: string;
  story_outline: string[];
  max_new_words: number | null;
  must_cover: string[];
  /** Admin-visible non-blocking warnings. */
  warnings: string[];
};

export function maxWordsForPhase(phase: number): number {
  if (phase <= 1) return 7;
  if (phase <= 2) return 10;
  return 14;
}

/** Grammar page (pattern/compare) only when grammar is set AND today has a new pattern. */
export function dayEmitsGrammarPage(
  grammar: { id: string } | null | undefined,
  coreItems: Array<{ kind: string }>,
  pages?: string[],
): boolean {
  if (!grammar) return false;
  if (pages && !pages.includes('pattern') && !pages.includes('compare')) {
    return false;
  }
  return coreItems.some((c) => c.kind === 'pattern');
}

const GRAMMAR_PRESETS = new Set(['pattern', 'compare']);

/**
 * Prefer spec.pages verbatim. Only drop pattern/compare when grammar is absent
 * (defensive — lint should already catch mismatches).
 */
export function filterPlannedPresets(
  presets: string[],
  emitGrammar: boolean,
): string[] {
  if (emitGrammar) return presets;
  return presets.filter((p) => !GRAMMAR_PRESETS.has(p));
}

function itemsAsCore(spec: DaySpec): CoreItem[] {
  return spec.items.map((item) => {
    const { slots: _s, singular_tl: _sg, ...rest } = item;
    return rest as CoreItem;
  });
}

export function buildLessonBrief(
  spec: DaySpec,
  opts?: { phase?: number; yesterday?: DayDigest | null },
): LessonBrief {
  const ph = opts?.phase ?? phaseForDay(spec.day);
  const core_items = itemsAsCore(spec);
  const recycle_ids = [...spec.recycle_ids];
  const no_new_items = isNoNewItemsSpec(spec);
  const emitGrammar = dayEmitsGrammarPage(spec.grammar, core_items, spec.pages);
  // Day-spec `pages` is authoritative order — never drop/reorder presets here.
  // lint:days already rejects pattern pages without grammar / pattern items.
  void emitGrammar;
  const planned_presets = [...spec.pages];
  const yesterday = opts?.yesterday ?? null;
  const yesterday_missing = spec.day > 1 && yesterday == null;
  const warnings: string[] = [];
  if (yesterday_missing) warnings.push('yesterday_missing');
  if (no_new_items) warnings.push('no_new_items');

  return {
    day: spec.day,
    phase: ph,
    week: spec.week,
    title_tl: spec.title.tl,
    title_ar: spec.title.ar,
    situation_eg: spec.situation.eg,
    situation_tl: spec.situation.tl,
    rule_eg: spec.grammar?.rule_eg || '(none)',
    grammar_focus: grammarFocusLine(spec),
    grammar_id: spec.grammar?.id ?? null,
    max_words: maxWordsForPhase(ph),
    chat_character: chatCharacterFromSpec(spec),
    early_chunks_tl: [...(spec.early_chunks_tl ?? [])],
    core_items,
    core_items_tl: core_items.map((c) => c.tl),
    core_items_source: 'day_spec',
    recycle_ids,
    no_new_items,
    planned_presets,
    yesterday,
    yesterday_missing,
    micro_step: formatMicroStepLine(spec),
    tomorrow: spec.tomorrow ? { ...spec.tomorrow } : null,
    questions_count: spec.questions?.count ?? null,
    authored_real_world:
      spec.real_world && spec.real_world.length > 0
        ? [...spec.real_world]
        : null,
    authored_flow: spec.flow && spec.flow.length > 0 ? [...spec.flow] : null,
    prompt_notes: { ...(spec.prompt_notes ?? {}) },
    can_do: [...(spec.can_do ?? [])],
    example_tl: spec.example_tl ?? '',
    story_outline: [...(spec.story.outline ?? [])],
    max_new_words: spec.story.max_new_words ?? null,
    must_cover: [...(spec.story.must_cover ?? [])],
    warnings,
  };
}

/** Compact DAY header for prompts (every job). */
export function formatLessonBrief(brief: LessonBrief): string {
  const early =
    brief.early_chunks_tl.length > 0
      ? brief.early_chunks_tl.join(' · ')
      : '(none)';
  const coreIds =
    brief.core_items.length > 0
      ? brief.core_items.map((c) => c.id).join(', ')
      : '(none)';
  const coreTl =
    brief.core_items_tl.length > 0
      ? brief.core_items_tl.join(' · ')
      : '(none)';
  const recycle =
    brief.recycle_ids.length > 0
      ? brief.recycle_ids.join(', ')
      : '(none)';
  const presets =
    brief.planned_presets.length > 0
      ? brief.planned_presets.join(', ')
      : '(none)';
  const yesterday = brief.yesterday
    ? `introduced: ${brief.yesterday.introduced_ids.slice(0, 12).join(', ') || '(none)'} · rule: ${brief.yesterday.rule}`
    : '(none)';
  const qCount =
    brief.questions_count != null ? String(brief.questions_count) : '(formula)';
  return `DAY
day: ${brief.day}
phase: ${brief.phase}
week: ${brief.week}
title_tl: ${brief.title_tl}
title_ar: ${brief.title_ar}
situation_eg: ${brief.situation_eg}
rule_eg: ${brief.rule_eg}
grammar_focus: ${brief.grammar_focus}
max_words: ${brief.max_words}
early_chunks_tl: ${early}
core_items: ${coreIds}
core_items_tl: ${coreTl}
core_items_source: ${brief.core_items_source}
recycle_ids: ${recycle}
recycle_note: story/dialogue/context on lesson days; day questions test core_items (+ real-world) only
no_new_items: ${brief.no_new_items ? 'yes' : 'no'}
planned_presets: ${presets}
questions_count: ${qCount}
chat_character: ${brief.chat_character}
yesterday: ${yesterday}
yesterday_missing: ${brief.yesterday_missing ? 'yes' : 'no'}
warnings: ${brief.warnings.length ? brief.warnings.join('; ') : '(none)'}
micro_step: ${brief.micro_step}`;
}
