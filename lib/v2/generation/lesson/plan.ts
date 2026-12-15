/**
 * @deprecated Prefer getDaySpec from './daySpec'. This shim aggregates day
 * files for non-generation readers (path, admin lists, convo, practice).
 * It must NOT expose page_plan, new_items, generation.recycle, or a
 * grammar_focus that differs from spec.grammar — callers needing those
 * read getDaySpec.
 */
import {
  chatCharacterFromSpec,
  DEFAULT_DAY_SPEC_LANG,
  getDaySpec,
  listDaySpecs,
  type DaySpec,
} from './daySpec';

export type PagePlanEntry = {
  preset: string;
  focus?: string;
};

export type DayGeneration = {
  situation_tl?: string;
  can_do?: string[];
  /**
   * @deprecated Forbidden on shim — use getDaySpec().grammar.
   * Left optional so old types compile; always undefined from loadPlan.
   */
  grammar_focus?: {
    id: string;
    description: string;
    layout?: string;
  };
  chat_character?: string;
  dictionary_category?: string;
  micro_step?: {
    series: string;
    step: number;
    of: number;
    previous: string | null;
    today: string;
  };
  tomorrow?: { tl: string; eg: string };
  /** @deprecated Forbidden — use getDaySpec().items */
  new_items?: { words: string[]; phrases: string[] };
  core_items_tl?: string[];
  /** @deprecated Forbidden — use getDaySpec().recycle_ids */
  recycle?: string[];
  /** @deprecated Forbidden — use getDaySpec().pages */
  page_plan?: PagePlanEntry[];
  story_outline?: string[];
  max_new_words?: number;
};

export type DayPlan = {
  day: number;
  seq: number;
  week: number;
  title_tl: string;
  title_ar: string;
  situation_eg: string;
  example_tl: string;
  rule_eg: string;
  extra_units_tl: string[];
  early_chunks_tl: string[];
  book_pages: string[];
  is_story: boolean;
  is_light?: boolean;
  /** Phase test day (A1 on day 56). */
  is_test?: boolean;
  generation?: DayGeneration;
};

export type PlanFile = {
  target_lang: string;
  days: DayPlan[];
};

function dayPlanFromSpec(spec: DaySpec): DayPlan {
  const gen: DayGeneration = {
    situation_tl: spec.situation.tl,
    can_do: [...(spec.can_do ?? [])],
    chat_character: chatCharacterFromSpec(spec),
    ...(spec.micro_step
      ? {
          micro_step: {
            series: spec.micro_step.series,
            step: spec.micro_step.step,
            of: spec.micro_step.of,
            previous: spec.micro_step.previous,
            today: spec.micro_step.today,
          },
        }
      : {}),
    ...(spec.tomorrow
      ? { tomorrow: { tl: spec.tomorrow.tl, eg: spec.tomorrow.eg } }
      : {}),
    ...(spec.story.outline?.length
      ? { story_outline: [...spec.story.outline] }
      : {}),
    ...(spec.story.max_new_words != null
      ? { max_new_words: spec.story.max_new_words }
      : {}),
  };
  // Intentionally omit: page_plan, new_items, recycle, grammar_focus
  return {
    day: spec.day,
    seq: spec.seq,
    week: spec.week,
    title_tl: spec.title.tl,
    title_ar: spec.title.ar,
    situation_eg: spec.situation.eg,
    example_tl: spec.example_tl ?? '',
    rule_eg: spec.grammar?.rule_eg ?? '',
    extra_units_tl: [...(spec.source?.extra_units_tl ?? [])],
    early_chunks_tl: [...(spec.early_chunks_tl ?? [])],
    book_pages: [...(spec.source?.book_pages ?? [])],
    is_story: spec.kind === 'story',
    is_light: spec.kind === 'light',
    is_test: spec.kind === 'test',
    generation: gen,
  };
}

/**
 * @deprecated Use listDaySpecs / getDaySpec for generation.
 */
export function loadPlan(lang = DEFAULT_DAY_SPEC_LANG): PlanFile {
  const days = listDaySpecs(lang).map(dayPlanFromSpec);
  return { target_lang: lang, days };
}

/**
 * @deprecated Use getDaySpec(lang, day) for generation.
 */
export function getDayPlan(day: number, lang = DEFAULT_DAY_SPEC_LANG): DayPlan {
  return dayPlanFromSpec(getDaySpec(lang, day));
}

/**
 * @deprecated Use canGenerateSpec from './daySpec'.
 */
export function canGenerate(day: DayPlan): { ok: true } | { ok: false; reason: string } {
  try {
    const spec = getDaySpec(DEFAULT_DAY_SPEC_LANG, day.day);
    if (!spec.pages?.length) {
      return { ok: false, reason: 'pages missing' };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}
