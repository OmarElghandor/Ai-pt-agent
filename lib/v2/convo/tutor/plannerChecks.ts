import { findBrazilianLeak } from '@/lib/v2/convo/output/checks';
import {
  loadConjugationSeed,
  resolveForm,
  type SeedFile,
} from '@/lib/v2/content/conjugations/resolve';
import type { Person, Tense } from '@/lib/v2/content/items';
import type { ConvoGoal } from '@/lib/v2/convo/goals/types';
import { validateGoal } from '@/lib/v2/convo/goals/validate';

const PERSONS: Person[] = ['eu', 'tu', 'ele', 'nos', 'eles'];
const TENSES: Tense[] = ['pres', 'pret', 'imperf', 'fut', 'cond', 'imp'];

export type PlannerDropReason =
  | 'no_teach'
  | 'slash_in_tl'
  | 'brazilian'
  | 'wrong_table_verb'
  | 'missing_examples'
  | 'missing_keywords'
  | 'shape';

export type PlannerGoalCheck = {
  ok: boolean;
  reason?: PlannerDropReason;
  detail?: string;
};

type VerbIndex = {
  lemmas: Set<string>;
  /** lowercase verified form → lemma */
  formToLemma: Map<string, string>;
  /** lemma → verified forms (lowercase) */
  formsByLemma: Map<string, Set<string>>;
};

let cachedIndex: VerbIndex | null = null;

export function resetPlannerVerbIndexCache(): void {
  cachedIndex = null;
}

function buildVerbIndex(seed: SeedFile = loadConjugationSeed()): VerbIndex {
  const lemmas = new Set<string>();
  const formToLemma = new Map<string, string>();
  const formsByLemma = new Map<string, Set<string>>();

  for (const verb of seed.verbs) {
    if (!verb.verified) continue;
    const lemma = verb.lemma.toLowerCase();
    lemmas.add(lemma);
    const forms = new Set<string>();
    forms.add(lemma);
    formToLemma.set(lemma, lemma);
    for (const tense of TENSES) {
      for (const person of PERSONS) {
        const id = `verb.${verb.lemma}:${tense}:${person}`;
        const resolved = resolveForm(id, seed);
        if (!resolved?.tl) continue;
        const tl = resolved.tl.toLowerCase();
        forms.add(tl);
        formToLemma.set(tl, lemma);
      }
    }
    formsByLemma.set(lemma, forms);
  }
  return { lemmas, formToLemma, formsByLemma };
}

export function getPlannerVerbIndex(
  seed?: SeedFile,
): VerbIndex {
  if (!cachedIndex || seed) {
    cachedIndex = buildVerbIndex(seed ?? loadConjugationSeed());
  }
  return cachedIndex;
}

/** Tokenize PT surfaces for planner checks. */
export function tokenizePt(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFC')
    .match(/[a-zà-üãõáéíóúâêôç]+/gi)
    ?.map((t) => t.toLowerCase()) ?? [];
}

/**
 * A wrong form of a *table* verb: token shares a stem with a verified lemma
 * (prefix ≥ 3 chars of the lemma, or lemma is prefix of token) but is not a
 * verified form. Verbs outside the table are ignored.
 */
export function findWrongTableVerbForm(
  text: string,
  index: VerbIndex = getPlannerVerbIndex(),
): string | null {
  const tokens = tokenizePt(text);
  for (const token of tokens) {
    if (token.length < 3) continue;
    if (index.formToLemma.has(token)) continue; // verified form — ok

    for (const lemma of index.lemmas) {
      if (lemma.length < 3) continue;
      const stem = lemma.slice(0, Math.min(4, lemma.length));
      const looksRelated =
        token.startsWith(stem) ||
        lemma.startsWith(token.slice(0, Math.min(4, token.length)));
      if (!looksRelated) continue;
      // Related to a table lemma but not a verified form → drop.
      const forms = index.formsByLemma.get(lemma);
      if (forms && !forms.has(token)) {
        // Avoid flagging unrelated words that share a short stem (e.g. "esta" vs estar)
        // Require token length close to lemma forms, or token starts with full lemma.
        if (token.startsWith(lemma) || lemma.startsWith(token) || token.length >= lemma.length) {
          return `${token}~${lemma}`;
        }
      }
    }
  }
  return null;
}

function goalTlSurfaces(goal: ConvoGoal): string[] {
  const out: string[] = [];
  if (goal.teach?.tl) out.push(goal.teach.tl);
  if (goal.teach?.tl_f) out.push(goal.teach.tl_f);
  for (const e of goal.examples_tl ?? []) out.push(e);
  if (goal.ask_tl) out.push(goal.ask_tl);
  if (goal.ask_tl_f) out.push(goal.ask_tl_f);
  if (goal.help?.frame_tl) out.push(goal.help.frame_tl);
  for (const c of goal.help?.chips ?? []) out.push(c);
  return out;
}

/**
 * Planner code checks (§3.2): teach required, no "/", no Brazilian,
 * table-verb forms only when lemma is verified.
 */
export function checkPlannerGoal(
  goal: ConvoGoal,
  index: VerbIndex = getPlannerVerbIndex(),
): PlannerGoalCheck {
  const shape = validateGoal(goal, 'goal', { requireTeach: true });
  if (shape.length) {
    const teachIssue = shape.find((i) => i.path.includes('teach'));
    if (teachIssue) return { ok: false, reason: 'no_teach', detail: teachIssue.message };
    if (shape.some((i) => i.rule === 'examples'))
      return { ok: false, reason: 'missing_examples' };
    if (shape.some((i) => i.rule === 'keywords'))
      return { ok: false, reason: 'missing_keywords' };
    return { ok: false, reason: 'shape', detail: shape[0]?.message };
  }

  for (const tl of goalTlSurfaces(goal)) {
    if (tl.includes('/')) {
      return { ok: false, reason: 'slash_in_tl', detail: tl };
    }
    const br = findBrazilianLeak(tl);
    if (br) return { ok: false, reason: 'brazilian', detail: br };
    const wrong = findWrongTableVerbForm(tl, index);
    if (wrong) return { ok: false, reason: 'wrong_table_verb', detail: wrong };
  }
  return { ok: true };
}

/** Drop failing goals; keep order. */
export function filterPlannerGoals(goals: ConvoGoal[]): {
  kept: ConvoGoal[];
  dropped: Array<{ id: string; reason: PlannerDropReason; detail?: string }>;
} {
  const index = getPlannerVerbIndex();
  const kept: ConvoGoal[] = [];
  const dropped: Array<{ id: string; reason: PlannerDropReason; detail?: string }> =
    [];
  for (const g of goals) {
    const check = checkPlannerGoal(g, index);
    if (check.ok) kept.push(g);
    else
      dropped.push({
        id: g.id,
        reason: check.reason ?? 'shape',
        detail: check.detail,
      });
  }
  return { kept, dropped };
}

/**
 * Fill missing teach from the first example (authored teach still wins).
 */
export function ensureTeachBeat(goal: ConvoGoal): ConvoGoal {
  if (
    goal.teach?.tl?.trim() &&
    goal.teach?.ar?.trim() &&
    goal.teach?.meaning_eg?.trim()
  ) {
    return goal;
  }
  const tl = goal.examples_tl?.[0]?.trim() || goal.ask_tl?.trim() || '';
  if (!tl) return goal;
  return {
    ...goal,
    teach: {
      tl: `${tl} 👉`,
      ar: goal.ask_ar?.trim() || goal.intent_eg,
      meaning_eg: goal.help?.eg?.trim() || goal.intent_eg,
    },
  };
}

export function ensureTeachOnGoals(goals: ConvoGoal[]): ConvoGoal[] {
  return goals.map(ensureTeachBeat);
}
