import { generateText } from 'ai';
import { z } from 'zod';
import { extractJson } from '@/lib/generation/claudeClient';
import { getV2ChatTeachModel } from '@/lib/model';
import {
  functionWordSets,
  normToken,
} from '@/lib/v2/generation/lesson/functionWords';
import { freeTextTokens } from '@/lib/v2/grader/freeText';
import { normalizeAcceptedEntry } from './accepted';
import type {
  AcceptedTl,
  ChatLessonItem,
  ChatLessonPlan,
  ChatLessonState,
} from './types';

const ARABIC_RE =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const VOCE_RE = /\bvoc[eê]\b/i;

/** Live planner budget per attempt. */
export const PLANNER_TIMEOUT_MS = 20000;

/** Extra A1 / scene tokens allowed in accepted answers beyond function-words.json. */
export const EXTRA_A1_LESSON = new Set(
  [
    'favor',
    'sff',
    'porfavor',
    // Common situation nouns (not taught as items; OK in answers)
    'farmacia',
    'supermercado',
    'banco',
    'escola',
    'jardim',
    'cafe',
    'museu',
    'estacao',
    'bilhete',
    'paragem',
    'autocarro',
    'metro',
    'comboio',
    'sopa',
    'peixe',
    'pao',
    'conta',
    'leite',
    'acucar',
    'agua',
    'euros',
    'isto',
    'fica',
    'segue',
    'muito',
  ].map(normToken),
);

/**
 * Verb / content forms that must appear in items even if also listed as
 * function words (e.g. «como» as "I eat").
 */
const MUST_TEACH_EVEN_IF_FW = new Set(
  [
    'como',
    'comes',
    'come',
    'comemos',
    'comem',
    'vou',
    'vais',
    'vai',
    'vamos',
    'vao',
    'vão',
    'queria',
    'querias',
    'queremos',
    'quero',
    'queres',
    'quer',
    'estou',
    'estas',
    'estamos',
    'faco',
    'faço',
    'fazes',
    'fazemos',
  ].map(normToken),
);

/** Task eg that looks like bare translate-this, not a situation. */
const TRANSLATE_TASK_RE =
  /^(ترجم|translate(\s+this)?|قول\s*(ده|هذا|ها)?\s*بالبرتغال|نقولها\s*بالبرتغال|بالبرتغالي\s*:)/i;

const ItemSchema = z.object({
  tl: z.string().min(1),
  eg: z.string().min(1),
});

const AcceptedEntrySchema = z.union([
  z.string().min(1),
  z.object({
    tl: z.string().min(1),
    extra: z.boolean().optional(),
    gender: z.enum(['m', 'f']).optional(),
  }),
]);

const TaskSchema = z.object({
  eg: z.string().min(1),
  accepted_tl: z.array(AcceptedEntrySchema).min(1).max(6),
  item_indexes: z.array(z.number().int().min(0)).min(1),
});

const PlanSchema = z.object({
  topic_eg: z.string().min(1),
  title_eg: z.string().min(1),
  items: z.array(ItemSchema).min(1).max(3),
  tasks: z.tuple([TaskSchema, TaskSchema, TaskSchema]),
  /** Optional / unused for topic switching. */
  suggested_next_topic_eg: z.string().optional(),
});

const PLANNER_SYSTEM = `You plan a tiny European Portuguese (pt-PT, «tu» only) mini-lesson for an Egyptian A1 learner.
Return ONLY JSON:
{
  "topic_eg": "short Egyptian topic",
  "title_eg": "short Egyptian block title (e.g. يمين وشمال)",
  "items": [{ "tl": "Portuguese chunk", "eg": "short Egyptian meaning" }],  // 1–3
  "tasks": [  // EXACTLY 3
    {
      "eg": "Egyptian situation + what they should say (NOT «translate this»)",
      "accepted_tl": ["full pt-PT sentence", "..."],  // 1–6 variants, tu form
      "item_indexes": [0]
    }
  ]
}
Rules:
- topic_eg and title_eg are both required (Egyptian).
- title_eg is a short block label (a few words), not a full sentence.
- Every content word in accepted_tl must appear in the items (small words ao/do/da/o/a/é/está/… are ok).
- Verb forms used as content (como, vou, queria…) MUST be taught in items even if they look like small words.
- No Arabic letters inside accepted_tl. No «você». No Brazilian.
- Tasks are situations («صاحبك سألك…»), never "translate this Arabic sentence" / ترجم.
- Tasks build on the items only. Task text is Egyptian; never put the Portuguese answer inside eg.`;

function allowedContentTokens(plan: ChatLessonPlan): Set<string> {
  const fw = functionWordSets('pt-PT');
  const allowed = new Set<string>([...fw.tokens, ...EXTRA_A1_LESSON]);
  for (const item of plan.items) {
    for (const t of freeTextTokens(item.tl)) {
      allowed.add(normToken(t));
    }
  }
  return allowed;
}

function itemTokenSet(plan: ChatLessonPlan): Set<string> {
  const out = new Set<string>();
  for (const item of plan.items) {
    for (const t of freeTextTokens(item.tl)) {
      out.add(normToken(t));
    }
  }
  return out;
}

function answerHasUnknownWord(
  ans: string,
  plan: ChatLessonPlan,
): string | null {
  const allowed = allowedContentTokens(plan);
  const inItems = itemTokenSet(plan);
  const fw = functionWordSets('pt-PT');
  for (const tok of freeTextTokens(ans)) {
    const n = normToken(tok);
    if (!n) continue;
    if (MUST_TEACH_EVEN_IF_FW.has(n) && !inItems.has(n)) {
      return `must_teach:${n}`;
    }
    if (fw.tokens.has(n) && !MUST_TEACH_EVEN_IF_FW.has(n)) continue;
    if (!allowed.has(n)) return `unknown_word:${n}`;
  }
  return null;
}

export type PlanValidation =
  | { ok: true; plan: ChatLessonPlan }
  | { ok: false; reason: string };

export function validateChatLessonPlan(
  raw: unknown,
  opts?: {
    /**
     * `live` (default): drop answers with unknown words vs this plan's items.
     * `bank`: keep answers (cumulative word rule runs separately).
     */
    mode?: 'live' | 'bank';
  },
): PlanValidation {
  const mode = opts?.mode ?? 'live';
  const parsed = PlanSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, reason: `schema:${parsed.error.issues[0]?.message}` };
  }
  const data = parsed.data;
  for (const task of data.tasks) {
    for (const idx of task.item_indexes) {
      if (idx < 0 || idx >= data.items.length) {
        return { ok: false, reason: 'item_index' };
      }
    }
    if (TRANSLATE_TASK_RE.test(task.eg.trim())) {
      return { ok: false, reason: 'translate_task' };
    }
  }

  const plan = data as ChatLessonPlan;
  const cleanedTasks = plan.tasks.map((task) => {
    const kept: AcceptedTl[] = [];
    for (const ans of task.accepted_tl) {
      const entry = normalizeAcceptedEntry(ans);
      if (ARABIC_RE.test(entry.tl) || VOCE_RE.test(entry.tl)) continue;
      if (
        mode === 'live' &&
        !entry.extra &&
        answerHasUnknownWord(entry.tl, plan)
      ) {
        continue;
      }
      kept.push(
        entry.extra || entry.gender ? entry : entry.tl,
      );
    }
    return { ...task, accepted_tl: kept };
  }) as ChatLessonPlan['tasks'];

  for (let i = 0; i < cleanedTasks.length; i++) {
    if (cleanedTasks[i]!.accepted_tl.length === 0) {
      return { ok: false, reason: `no_accepted_answers:task${i}` };
    }
  }

  return {
    ok: true,
    plan: { ...plan, tasks: cleanedTasks },
  };
}

function itemKey(tl: string): string {
  return tl
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim();
}

/** Reject plans that repeat already-taught item tls. */
export function planRepeatsTaught(
  plan: ChatLessonPlan,
  taughtItems: ChatLessonItem[],
): boolean {
  if (!taughtItems.length) return false;
  const taught = new Set(taughtItems.map((it) => itemKey(it.tl)));
  return plan.items.some((it) => taught.has(itemKey(it.tl)));
}

export async function generateChatLessonPlan(opts: {
  learnerText?: string;
  /** Same-topic next block (never a different topic). */
  topicEg?: string;
  taughtItems?: ChatLessonItem[];
  /** Non-prod / acceptance: override planner SKU. */
  modelOverride?: string | null;
}): Promise<{
  plan: ChatLessonPlan | null;
  ms: number;
  attempts: number;
  rejects: string[];
}> {
  const started = Date.now();
  const model = getV2ChatTeachModel(opts.modelOverride ?? undefined);
  const taught = opts.taughtItems ?? [];
  const sameTopic = opts.topicEg?.trim();
  const learnerAsk =
    opts.learnerText?.trim().slice(0, 200) ||
    sameTopic ||
    'اتجاهات في الشارع';

  let attempts = 0;
  let lastReason = '';
  const rejects: string[] = [];
  for (let tryN = 0; tryN < 2; tryN++) {
    attempts += 1;
    try {
      const taughtBlock =
        taught.length > 0
          ? `Already taught in this lesson (do NOT repeat these items):\n${taught
              .map((it) => `- <pt>${it.tl}</pt> — ${it.eg}`)
              .join('\n')}\n`
          : '';
      const topicLine = sameTopic
        ? `Stay on the SAME topic: «${sameTopic}». Plan the next step further in that topic (new items only).\n`
        : '';
      const result = await Promise.race([
        generateText({
          model,
          system: PLANNER_SYSTEM,
          prompt:
            tryN === 0
              ? `${topicLine}${taughtBlock}Learner ask / context:\n${learnerAsk}\n\nPlan a 3-task mini-lesson.`
              : `${topicLine}${taughtBlock}Previous plan failed validation (${lastReason}). Fix and return JSON only.\nLearner ask / context:\n${learnerAsk}`,
          maxOutputTokens: 900,
          temperature: 0.3,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error('timeout')),
            PLANNER_TIMEOUT_MS,
          ),
        ),
      ]);
      const json = extractJson(result.text);
      const check = validateChatLessonPlan(json);
      if (check.ok) {
        if (sameTopic && planRepeatsTaught(check.plan, taught)) {
          lastReason = 'repeated_taught_item';
          rejects.push(lastReason);
          continue;
        }
        if (sameTopic) {
          check.plan.topic_eg = sameTopic;
        }
        return {
          plan: check.plan,
          ms: Date.now() - started,
          attempts,
          rejects,
        };
      }
      lastReason = check.reason;
      rejects.push(check.reason);
    } catch (err) {
      lastReason = err instanceof Error ? err.message : 'planner_error';
      rejects.push(lastReason);
    }
  }
  return { plan: null, ms: Date.now() - started, attempts, rejects };
}

export function newLessonState(
  plan: ChatLessonPlan,
  opts?: {
    taught_items?: ChatLessonItem[];
    block_index?: number;
    bank_topic_id?: string | null;
  },
): ChatLessonState {
  return {
    status: 'active',
    plan,
    // Teach + task1 same turn: start already on task1 after the first reply.
    step: 'task1',
    task_index: 0,
    attempts: 0,
    off_task_streak: 0,
    chat_away_streak: 0,
    results: [],
    taught_items: opts?.taught_items ?? [],
    pending_next_plan: null,
    block_index: opts?.block_index ?? 0,
    bank_topic_id: opts?.bank_topic_id ?? null,
    repeat: null,
  };
}

export function currentTask(lesson: ChatLessonState) {
  if (lesson.task_index < 0 || lesson.task_index > 2) return null;
  return lesson.plan.tasks[lesson.task_index] ?? null;
}

/** «نكمل» / «يلا» / «كمّل» — continue, never a new planner topic.
 * Do not use `\\b` after Arabic — JS word boundaries ignore Arabic letters.
 */
export function isLessonContinueCue(text: string): boolean {
  const t = text
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
  return (
    /^(نكمل|يلا|كمل)(?:\s|$)/u.test(t) ||
    /^(يلا\s+نكمل)(?:\s|$)/u.test(t)
  );
}
