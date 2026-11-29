import { generateText } from 'ai';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import { ANTHROPIC_NO_THINKING, getExplainModel } from '@/lib/model';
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

/**
 * Bump when planner shape / ordering rules change so old Mongo banks miss.
 * Do not clear Mongo by hand — old docs without this version are never hit.
 */
export const GOAL_BANK_CACHE_VERSION = 2;

const PLANNER_SYSTEM = `You plan a short European Portuguese (pt-PT) conversation practice topic for Egyptian Arabic learners.
Return ONLY a JSON array of 4–6 goals. Each goal object:
{"id":"slug.g1","intent_eg":"...","intent_en":"...","examples_tl":["answer1","answer2"],"keywords":["..."],"ask_tl":"...?","ask_ar":"...","help":{"frame_tl":"...","eg":"...","chips":["..."]},"teach":{"tl":"item 👉","ar":"...","meaning_eg":"item = ..."}}
Rules:
- pt-PT only (tu). No Brazilian. No "/".
- Every goal needs teach (tl = the item + 👉, meaning_eg explains it), examples_tl (2–3 accepted learner answers), keywords, ask_tl (a question the learner answers using only items taught so far).
- Order: first goals = the most basic lexical items of the topic (e.g. directions: à direita, à esquerda, em frente). Question frames like «onde fica» come later.
- Topic-agnostic — pick natural basic-first items for whatever topic is given.`;

function parseGoalsJson(text: string): ConvoGoal[] {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = (fence?.[1] ?? text).trim();
  const start = body.indexOf('[');
  const end = body.lastIndexOf(']');
  if (start < 0 || end <= start) return [];
  try {
    const raw = JSON.parse(body.slice(start, end + 1)) as unknown;
    if (!Array.isArray(raw)) return [];
    return raw as ConvoGoal[];
  } catch {
    return [];
  }
}

/** Live Haiku planner (topic-agnostic). Falls back to stub if no keys. */
export const liveGoalGenerator: GoalGenerator = async (input) => {
  const hasKey =
    Boolean(process.env.ANTHROPIC_API_KEY?.trim()) ||
    Boolean(process.env.DEEPINFRA_API_KEY?.trim());
  if (!hasKey) return stubGenerateGoals(input);
  try {
    const out = await generateText({
      model: getExplainModel(),
      system: PLANNER_SYSTEM,
      prompt: [
        `topic: ${input.topicLabel}`,
        `slug: ${input.topicSlug}`,
        `lang: ${input.targetLang}`,
        input.retryNote ? `fix: ${input.retryNote}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      maxOutputTokens: 2500,
      providerOptions: ANTHROPIC_NO_THINKING,
    });
    const goals = parseGoalsJson(out.text);
    if (goals.length >= PLANNER_MIN_GOALS) return goals;
    console.warn(
      JSON.stringify({
        tag: 'v2_planner_fallback_stub',
        reason: 'parse_or_count',
        text_len: out.text.length,
        parsed: goals.length,
        finish: out.finishReason,
      }),
    );
  } catch (err) {
    console.warn(
      JSON.stringify({
        tag: 'v2_planner_fallback_stub',
        reason: 'error',
        message: err instanceof Error ? err.message : String(err),
      }),
    );
  }
  return stubGenerateGoals(input);
};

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
      ask_tl: `Gostas de ${label}?`,
      ask_ar: `بتحب ${label}؟`,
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
      ask_tl: 'Porquê?',
      ask_ar: 'ليه؟',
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
      ask_tl: 'E tu?',
      ask_ar: 'وإنتي؟',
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
      ask_tl: 'Com que frequência?',
      ask_ar: 'كل قد إيه؟',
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
      ask_tl: 'Onde?',
      ask_ar: 'فين؟',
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
      ask_tl: 'Tudo bem?',
      ask_ar: 'تمام؟',
    },
  ];
  return base.map((b, i) => ({
    id: `${input.topicSlug}.g${i + 1}`,
    intent_eg: b.intent_eg,
    intent_en: b.intent_en,
    examples_tl: b.examples,
    keywords: keywordsFromExamples(b.examples),
    ask_tl: b.ask_tl,
    ask_ar: b.ask_ar,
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
        ? `Previous goals failed planner checks (${note}). Every goal needs teach, ask_tl, examples_tl (2–3 accepted answers), keywords; basic lexical items first; pt-PT only; no /; verb forms of table verbs must match the verified table.`
        : 'Need at least 4 valid goals with teach + ask_tl; basic words first.',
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
    .findOne({
      target_lang: targetLang,
      topic_slug: topicSlug,
      cache_version: GOAL_BANK_CACHE_VERSION,
    })
    .lean();
  if (!doc || !Array.isArray((doc as { goals?: unknown }).goals)) return null;
  const goals = (doc as { goals: ConvoGoal[] }).goals;
  const withTeach = ensureTeachOnGoals(goals);
  const { kept } = filterPlannerGoals(withTeach);
  if (kept.length < PLANNER_MIN_GOALS) return null;
  const { ok } = validateGoals(kept, { requireTeach: true, requireAsk: true });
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
    {
      target_lang: opts.targetLang,
      topic_slug: opts.topicSlug,
      cache_version: GOAL_BANK_CACHE_VERSION,
    },
    {
      $set: {
        target_lang: opts.targetLang,
        topic_slug: opts.topicSlug,
        cache_version: GOAL_BANK_CACHE_VERSION,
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

  const generator = opts.generator ?? liveGoalGenerator;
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
  return `v${GOAL_BANK_CACHE_VERSION}::${lang}::${slug}`;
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
        scene: {
          character_id: FREE_TALK_PERSONA_ID,
          time_of_day: 'morning',
        },
      },
      fromCache: true,
    };
  }
  const generator = opts.generator ?? liveGoalGenerator;
  const planned = await planGoalsWithChecks({
    topicSlug,
    topicLabel: opts.topicLabel,
    targetLang,
    generator,
  });
  let goals = planned.goals;
  if (planned.chatFallback || goals.length < PLANNER_MIN_GOALS) {
    const stub = filterPlannerGoals(
      ensureTeachOnGoals(
        stubGenerateGoals({
          topicSlug,
          topicLabel: opts.topicLabel,
        }),
      ),
    ).kept;
    if (stub.length >= PLANNER_MIN_GOALS) {
      goals = stub;
    } else {
      return {
        bank: chatFallbackBank(topicSlug, opts.topicLabel),
        fromCache: false,
      };
    }
  }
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
