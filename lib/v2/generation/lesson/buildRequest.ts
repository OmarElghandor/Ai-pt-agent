import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { loadConjugationSeed } from '@/lib/v2/content/conjugations/resolve';
import type { LessonPack } from '@/lib/v2/content/lesson';
import {
  chatCharacterFromSpec,
  grammarFocusLine,
  formatMicroStepLine,
  type DaySpec,
} from './daySpec';

export type KnownItem = { id: string; tl: string };

export type BuildRequestOptions = {
  daySpec: DaySpec;
  phase?: number;
  knownItems?: KnownItem[];
  existingImageKeys?: string[];
  targetLang?: string;
};

/** Total days on the path after the 2026-11-19 curriculum insert (phase 1 = 1–56). */
export const COURSE_DAYS = 116;

/** Numbers are introduced on this day; blocked in TL before it. */
export const NUMBERS_INTRO_DAY = 8;

/** Phase 1 ends at the A1 test (day 56); phase 2 runs 57–86; phase 3 from 87. */
export function phaseForDay(day: number): number {
  if (day <= 56) return 1;
  if (day <= 86) return 2;
  return 3;
}

export function verifiedLemmas(targetLang = 'pt-PT'): string[] {
  const seed = loadConjugationSeed();
  if (seed.target_lang && seed.target_lang !== targetLang) {
    // seed is the only conjugation file today
  }
  return seed.verbs.filter((v) => v.verified).map((v) => v.lemma).sort();
}

export function loadExistingImageKeys(): string[] {
  const indexPath = path.join(process.cwd(), 'content/v2/assets/index.json');
  if (!existsSync(indexPath)) return [];
  try {
    const raw = JSON.parse(readFileSync(indexPath, 'utf8')) as { keys?: string[] };
    return Array.isArray(raw.keys) ? raw.keys : [];
  } catch {
    return [];
  }
}

function filterImageKeys(keys: string[], category?: string): string[] {
  if (!category || keys.length < 40) return keys;
  const prefixes = [category, 'scene.', 'emotion.', 'verb.', 'place.'];
  return keys.filter((k) => prefixes.some((p) => k.startsWith(p) || k.includes(`.${category}`)));
}

/** Normalize phrase text for dedupe (ignore trailing punctuation / case). */
export function normalizePhraseKey(s: string): string {
  return s
    .trim()
    .replace(/[.!?…]+$/u, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/** Merge early_chunks_tl into NEW_ITEMS.phrases (deduped). */
export function mergePhrasesWithEarlyChunks(
  phrases: string[],
  earlyChunks: string[],
): string[] {
  const out = [...phrases];
  const seen = new Set(out.map(normalizePhraseKey));
  for (const chunk of earlyChunks) {
    const key = normalizePhraseKey(chunk);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(chunk);
  }
  return out;
}

/**
 * Compact DAY block for the cached system prefix (page / questions / continuity).
 */
export function formatCompactDayHeader(daySpec: DaySpec, phase?: number): string {
  const ph = phase ?? phaseForDay(daySpec.day);
  const early = (daySpec.early_chunks_tl ?? []).join(' · ') || '(none)';

  return `DAY
day: ${daySpec.day}
phase: ${ph}
week: ${daySpec.week}
title_tl: ${daySpec.title.tl}
title_ar: ${daySpec.title.ar}
situation_eg: ${daySpec.situation.eg}
rule_eg: ${daySpec.grammar?.rule_eg || '(none)'}
grammar_focus: ${grammarFocusLine(daySpec)}
early_chunks_tl: ${early}
chat_character: ${chatCharacterFromSpec(daySpec)}`;
}

/**
 * Micro-relevant day slices for stage C user message (no gold example).
 */
export function formatQuestionsDaySlice(daySpec: DaySpec): string {
  const micro = daySpec.micro_step;
  const microLine = micro
    ? `MICRO_STEP: ${micro.series} · step ${micro.step} of ${micro.of} · previous: ${micro.previous ?? 'none'} · today: ${micro.today}`
    : 'MICRO_STEP: (none specified)';
  const tomorrow = daySpec.tomorrow
    ? `tomorrow: ${daySpec.tomorrow.tl} · ${daySpec.tomorrow.eg}`
    : 'tomorrow: (next day in plan)';
  const phrases = mergePhrasesWithEarlyChunks(
    daySpec.items.filter((i) => i.kind === 'phrase').map((i) => i.tl),
    daySpec.early_chunks_tl ?? [],
  );
  const words =
    daySpec.items
      .filter((i) => i.kind === 'word' || i.kind === 'number_set')
      .map((i) => i.tl)
      .join(', ') || '(none)';
  const recycle = daySpec.recycle_ids.join(', ') || '(none)';

  return `${microLine}
${tomorrow}
NEW_ITEMS
words: ${words}
phrases: ${phrases.join(' · ') || '(none)'}
RECYCLE
${recycle}`;
}

export function buildDayRequest(opts: BuildRequestOptions): string {
  const { daySpec } = opts;
  const day = daySpec.day;
  const phase = opts.phase ?? phaseForDay(day);
  const kind = daySpec.kind === 'story' ? 'story' : daySpec.kind === 'test' ? 'test' : 'lesson';
  const verbs = verifiedLemmas(opts.targetLang ?? daySpec.lang ?? 'pt-PT');
  const known = opts.knownItems ?? [];
  const imageKeys = filterImageKeys(opts.existingImageKeys ?? loadExistingImageKeys());

  const canDo = (daySpec.can_do ?? []).join(' · ') || daySpec.grammar?.rule_eg || '(none)';
  const situationTl = daySpec.situation.tl;
  const situationEg = daySpec.situation.eg;
  const extraUnits =
    (daySpec.source?.extra_units_tl ?? []).join(' · ') || '(none)';
  const earlyChunks =
    (daySpec.early_chunks_tl ?? []).join(' · ') || '(none)';

  const newWords = daySpec.items
    .filter((i) => i.kind === 'word' || i.kind === 'number_set' || i.kind === 'verb')
    .map((i) => i.tl)
    .join(', ');
  const mergedPhrases = mergePhrasesWithEarlyChunks(
    daySpec.items.filter((i) => i.kind === 'phrase').map((i) => i.tl),
    daySpec.early_chunks_tl ?? [],
  );
  const newPhrases = mergedPhrases.join(' · ');
  const recycle = daySpec.recycle_ids.join(', ') || '(none)';
  const knownLines =
    known.length === 0
      ? '(none yet)'
      : known.map((k) => `${k.id}: ${k.tl}`).join(' · ');

  const pagePlan =
    daySpec.pages.map((p, i) => `${i + 1}. ${p}`).join('\n') ||
    '(choose presets that fit the situation)';

  const storyBlock =
    kind === 'story'
      ? `\nstory_outline:\n${(daySpec.story.outline ?? []).map((l) => `- ${l}`).join('\n') || '- (from plan)'}\nmax_new_words: ${daySpec.story.max_new_words ?? 3}\n`
      : '';

  const microLine = formatMicroStepLine(daySpec).startsWith('(')
    ? 'MICRO_STEP: (none specified)'
    : `MICRO_STEP: ${formatMicroStepLine(daySpec)}`;

  const tomorrow = daySpec.tomorrow
    ? `tomorrow: ${daySpec.tomorrow.tl} · ${daySpec.tomorrow.eg}`
    : 'tomorrow: (next day in plan)';

  return `Write day ${day} of ${COURSE_DAYS}.

DAY
kind: ${kind}
phase: ${phase} · week: ${daySpec.week}
title: ${daySpec.title.tl} · ${daySpec.title.ar}
situation: ${situationTl} · ${situationEg}
example_tl: ${daySpec.example_tl || '(none)'}
rule_eg: ${daySpec.grammar?.rule_eg || '(none)'}
extra_units_tl: ${extraUnits}
early_chunks_tl: ${earlyChunks}
can_do: ${canDo}
grammar_focus: ${grammarFocusLine(daySpec)}
chat_character: ${chatCharacterFromSpec(daySpec)}
${microLine}
${tomorrow}
${storyBlock}
NEW_ITEMS
words: ${newWords || '(none)'}
phrases: ${newPhrases || '(none)'}

KNOWN_ITEMS
${knownLines}

RECYCLE
${recycle}

VERB_TABLE
${verbs.join(', ')}

PAGE_PLAN
${pagePlan}

EXISTING_IMAGE_KEYS
${imageKeys.length ? imageKeys.join(', ') : '(none)'}

FIELD NAMES
Use schema field names: tl / tl_f (never pt), ar / ar_f, say (never say_ar), context_eg, eg for Egyptian explanations. lesson.target_lang = "pt-PT". lesson.day = ${day}. lesson.id = "pt-PT.d${String(day).padStart(2, '0')}".
`;
}

/** Collect known items from prior lesson packs (id + tl only). */
export function collectKnownItems(packs: LessonPack[]): KnownItem[] {
  const map = new Map<string, string>();
  for (const pack of packs) {
    for (const item of pack.items) {
      if (!item || typeof item !== 'object') continue;
      const id = (item as { id?: string }).id;
      const tl = (item as { tl?: string }).tl;
      if (id && tl && !map.has(id)) map.set(id, tl);
    }
  }
  return [...map.entries()].map(([id, tl]) => ({ id, tl }));
}
