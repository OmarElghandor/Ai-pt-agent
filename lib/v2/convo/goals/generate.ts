import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { V2ConvoGoalBankModel } from '@/lib/v2/mongo/models';
import { FREE_TALK_PERSONA_ID } from '@/lib/v2/convo/tutor/types';
import {
  ensureTeachOnGoals,
  filterPlannerGoals,
} from '@/lib/v2/convo/tutor/plannerChecks';
import { keywordsFromExamples } from './keywords';
import type { ConvoGoal, ConvoGoalBank } from './types';
import { validateGoals } from './validate';

export type GoalGenerator = (input: {
  topicSlug: string;
  topicLabel: string;
  targetLang: string;
  /** When true, a previous attempt failed planner checks — fix the named problems. */
  retryNote?: string;
}) => Promise<ConvoGoal[]>;

/** Minimum goals after planner checks; below → retry then chat fallback. */
export const PLANNER_MIN_GOALS = 4;

function slugifyTopic(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 48) || 'topic';
}

/** Extract a topic label from «Quero falar de X» / chip «Sobre X». */
export function extractTopicLabel(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  const m =
    t.match(
      /(?:quero\s+falar\s+(?:de|sobre)|vamos\s+falar\s+(?:de|sobre)|sobre)\s+(.+?)[.!?]*$/i,
    ) ?? t.match(/^sobre\s+(.+)$/i);
  if (!m?.[1]) return null;
  const label = m[1].replace(/^o\s+meu\s+/i, '').replace(/^a\s+/i, '').trim();
  return label || null;
}

export function topicSlugFromLabel(label: string): string {
  return slugifyTopic(label);
}

/** Deterministic stub generator for tests / offline fallback (always has teach). */
export function stubGenerateGoals(input: {
  topicSlug: string;
  topicLabel: string;
}): ConvoGoal[] {
  const label = input.topicLabel.trim() || input.topicSlug;
  const base = [
    {
      intent_en: `say they like ${label}`,
      intent_eg: `يقول إنه بيحب ${label}`,
      examples: [`Gosto de ${label}.`, `Eu gosto de ${label}.`],
      frame: `Gosto de ___.`,
      eg: `قول بتحب إيه`,
      chips: [`Gosto de ${label}.`, 'Gosto muito.', 'Não gosto.'],
      teach_tl: `Gosto de ${label} 👉`,
      teach_ar: `بحب ${label}`,
      teach_eg: `gosto de = بحب · ${label}`,
    },
    {
      intent_en: `say why ${label} matters to them`,
      intent_eg: `يقول ليه ${label} مهم`,
      examples: [`Porque é fixe.`, `Porque gosto.`],
      frame: `Porque ___.`,
      eg: `قول ليه`,
      chips: ['Porque é fixe.', 'Porque é importante.'],
      teach_tl: 'Porque é fixe 👉',
      teach_ar: 'لأنها حلوة',
      teach_eg: 'porque = لأن · é fixe = حلوة',
    },
    {
      intent_en: `ask the character about ${label}`,
      intent_eg: `يسألها عن ${label}`,
      examples: [`E tu?`, `Gostas de ${label}?`],
      frame: `Gostas de ___?`,
      eg: `اسألها بتحب؟`,
      chips: [`Gostas de ${label}?`, 'E tu?'],
      teach_tl: `Gostas de ${label}? 👉`,
      teach_ar: `بتحبي ${label}؟`,
      teach_eg: 'gostas de = بتحب (إنتَ)',
    },
    {
      intent_en: `say how often they do something related`,
      intent_eg: `يقول بيعملها كل قد إيه`,
      examples: ['Às vezes.', 'Todos os dias.', 'Ao fim de semana.'],
      frame: `___ .`,
      eg: `قول كل قد إيه`,
      chips: ['Às vezes.', 'Todos os dias.', 'Nunca.'],
      teach_tl: 'Todos os dias 👉',
      teach_ar: 'كل يوم',
      teach_eg: 'todos os dias = كل يوم',
    },
    {
      intent_en: `say where they do something related to ${label}`,
      intent_eg: `يقول فين بيعمل حاجة متعلقة بـ ${label}`,
      examples: ['Em casa.', 'No centro.', 'Perto de mim.'],
      frame: `___ .`,
      eg: `قول فين`,
      chips: ['Em casa.', 'No centro.', 'Perto de mim.'],
      teach_tl: 'Em casa 👉',
      teach_ar: 'في البيت',
      teach_eg: 'em casa = في البيت',
    },
    {
      intent_en: `wrap up the ${label} chat`,
      intent_eg: `يخلّص الكلام عن الموضوع`,
      examples: ['Fixe!', 'Obrigado.', 'Até logo!'],
      frame: `___!`,
      eg: `قول خلاص أو شكراً`,
      chips: ['Fixe!', 'Obrigado.', 'Até logo!'],
      teach_tl: 'Obrigado! 👉',
      teach_ar: 'شكراً',
      teach_eg: 'obrigado = شكراً (للراجل) · obrigada للست',
    },
  ];
  return base.map((b, i) => ({
    id: `${input.topicSlug}.g${i + 1}`,
    intent_eg: b.intent_eg,
    intent_en: b.intent_en,
    examples_tl: b.examples,
    keywords: keywordsFromExamples(b.examples),
    help: { frame_tl: b.frame, eg: b.eg, chips: b.chips },
    teach: {
      tl: b.teach_tl,
      ar: b.teach_ar,
      meaning_eg: b.teach_eg,
    },
  }));
}

/** Chat-thread fallback when planner cannot produce ≥4 valid goals. */
export function chatFallbackBank(topicSlug: string, topicLabel: string): ConvoGoalBank {
  return {
    source: 'generated',
    topic_id: topicSlug,
    goals: [],
    suggested_words: [],
    scene: {
      character_id: FREE_TALK_PERSONA_ID,
      time_of_day: 'morning',
    },
    title_tl: topicLabel,
    intro_eg: `يلا نتكلم عن ${topicLabel} — من غير خطة، كلام عادي.`,
  };
}

/**
 * Run planner checks: ensure teach, drop bad goals. Retry once if under min.
 */
export async function planGoalsWithChecks(opts: {
  topicSlug: string;
  topicLabel: string;
  targetLang: string;
  generator: GoalGenerator;
}): Promise<{
  goals: ConvoGoal[];
  chatFallback: boolean;
  dropped: Array<{ id: string; reason: string }>;
}> {
  const run = async (retryNote?: string) => {
    const raw = await opts.generator({
      topicSlug: opts.topicSlug,
      topicLabel: opts.topicLabel,
      targetLang: opts.targetLang,
      ...(retryNote ? { retryNote } : {}),
    });
    const withTeach = ensureTeachOnGoals(raw);
    return filterPlannerGoals(withTeach);
  };

  let { kept, dropped } = await run();
  if (kept.length < PLANNER_MIN_GOALS) {
    const note = dropped
      .slice(0, 5)
      .map((d) => `${d.id}:${d.reason}`)
      .join('; ');
    const second = await run(
      note
        ? `Previous goals failed planner checks (${note}). Every goal needs teach, examples, keywords; pt-PT only; no /; verb forms of table verbs must match the verified table.`
        : 'Need at least 4 valid goals with teach beats.',
    );
    kept = second.kept;
    dropped = [...dropped, ...second.dropped];
  }

  if (kept.length < PLANNER_MIN_GOALS) {
    return { goals: [], chatFallback: true, dropped };
  }
  return { goals: kept, chatFallback: false, dropped };
}

export async function getCachedGoalBank(
  targetLang: string,
  topicSlug: string,
): Promise<ConvoGoalBank | null> {
  if (!mongoConfigured()) return null;
  await connectMongo();
  const doc = await V2ConvoGoalBankModel()
    .findOne({ target_lang: targetLang, topic_slug: topicSlug })
    .lean();
  if (!doc || !Array.isArray((doc as { goals?: unknown }).goals)) return null;
  const goals = (doc as { goals: ConvoGoal[] }).goals;
  const withTeach = ensureTeachOnGoals(goals);
  const { kept } = filterPlannerGoals(withTeach);
  if (kept.length < PLANNER_MIN_GOALS) return null;
  const { ok } = validateGoals(kept, { requireTeach: true });
  if (!ok) return null;
  return {
    source: 'generated',
    topic_id: topicSlug,
    goals: kept,
    suggested_words: [],
    scene: {
      character_id: FREE_TALK_PERSONA_ID,
      time_of_day: 'morning',
    },
  };
}

export async function saveGoalBankCache(opts: {
  targetLang: string;
  topicSlug: string;
  goals: ConvoGoal[];
}): Promise<void> {
  if (!mongoConfigured()) return;
  await connectMongo();
  await V2ConvoGoalBankModel().findOneAndUpdate(
    { target_lang: opts.targetLang, topic_slug: opts.topicSlug },
    {
      $set: {
        target_lang: opts.targetLang,
        topic_slug: opts.topicSlug,
        goals: opts.goals,
      },
    },
    { upsert: true },
  );
}

/**
 * Load cached goals or generate once and cache (shared across users).
 */
export async function ensureGeneratedGoalBank(opts: {
  topicLabel: string;
  targetLang?: string;
  generator?: GoalGenerator;
}): Promise<{ bank: ConvoGoalBank; fromCache: boolean }> {
  const targetLang = opts.targetLang ?? 'pt-PT';
  const topicSlug = topicSlugFromLabel(opts.topicLabel);
  const cached = await getCachedGoalBank(targetLang, topicSlug);
  if (cached) return { bank: cached, fromCache: true };

  const generator =
    opts.generator ?? (async (input) => stubGenerateGoals(input));
  const planned = await planGoalsWithChecks({
    topicSlug,
    topicLabel: opts.topicLabel,
    targetLang,
    generator,
  });
  if (planned.chatFallback) {
    return {
      bank: chatFallbackBank(topicSlug, opts.topicLabel),
      fromCache: false,
    };
  }
  const goals = planned.goals;
  const { ok, issues } = validateGoals(goals, { requireTeach: true });
  if (!ok) {
    const stub = filterPlannerGoals(
      stubGenerateGoals({ topicSlug, topicLabel: opts.topicLabel }),
    ).kept;
    const again = validateGoals(stub, { requireTeach: true });
    if (!again.ok || stub.length < PLANNER_MIN_GOALS) {
      return {
        bank: chatFallbackBank(topicSlug, opts.topicLabel),
        fromCache: false,
      };
    }
    await saveGoalBankCache({ targetLang, topicSlug, goals: stub });
    return {
      bank: {
        source: 'generated',
        topic_id: topicSlug,
        goals: stub,
        suggested_words: [],
        scene: {
          character_id: FREE_TALK_PERSONA_ID,
          time_of_day: 'morning',
        },
      },
      fromCache: false,
    };
  }
  await saveGoalBankCache({ targetLang, topicSlug, goals });
  return {
    bank: {
      source: 'generated',
      topic_id: topicSlug,
      goals,
      suggested_words: [],
      scene: {
        character_id: FREE_TALK_PERSONA_ID,
        time_of_day: 'morning',
      },
    },
    fromCache: false,
  };
}

/** In-memory cache for tests (no Mongo). */
const memoryBanks = new Map<string, ConvoGoal[]>();

export function memoryCacheKey(lang: string, slug: string): string {
  return `${lang}::${slug}`;
}

export function resetMemoryGoalBanks(): void {
  memoryBanks.clear();
}

export async function ensureGeneratedGoalBankMemory(opts: {
  topicLabel: string;
  targetLang?: string;
  generator?: GoalGenerator;
}): Promise<{ bank: ConvoGoalBank; fromCache: boolean }> {
  const targetLang = opts.targetLang ?? 'pt-PT';
  const topicSlug = topicSlugFromLabel(opts.topicLabel);
  const key = memoryCacheKey(targetLang, topicSlug);
  const hit = memoryBanks.get(key);
  if (hit) {
    return {
      bank: {
        source: 'generated',
        topic_id: topicSlug,
        goals: hit,
        suggested_words: [],
        scene: { character_id: 'ines', time_of_day: 'morning' },
      },
      fromCache: true,
    };
  }
  const generator =
    opts.generator ?? (async (input) => stubGenerateGoals(input));
  const planned = await planGoalsWithChecks({
    topicSlug,
    topicLabel: opts.topicLabel,
    targetLang,
    generator,
  });
  if (planned.chatFallback) {
    return {
      bank: chatFallbackBank(topicSlug, opts.topicLabel),
      fromCache: false,
    };
  }
  const goals = planned.goals;
  memoryBanks.set(key, goals);
  return {
    bank: {
      source: 'generated',
      topic_id: topicSlug,
      goals,
      suggested_words: [],
      scene: {
        character_id: FREE_TALK_PERSONA_ID,
        time_of_day: 'morning',
      },
    },
    fromCache: false,
  };
}
