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
  | 'missing_ask'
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

function foldPt(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

function editDistanceFolded(a: string, b: string): number {
  const x = foldPt(a);
  const y = foldPt(b);
  if (x === y) return 0;
  if (Math.abs(x.length - y.length) > 2) return 99;
  const m = x.length;
  const n = y.length;
  const dp = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) dp[j] = j;
  for (let i = 1; i <= m; i++) {
    let prev = dp[0]!;
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const tmp = dp[j]!;
      const cost = x[i - 1] === y[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j]! + 1, dp[j - 1]! + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[n]!;
}

/**
 * A wrong form of a *table* verb: accent-dropped match (estao≠estão) or
 * near-miss of a verified conjugation that shares the lemma stem.
 * Nouns like «estação» / «isto» must not match «estar».
 */
export function findWrongTableVerbForm(
  text: string,
  index: VerbIndex = getPlannerVerbIndex(),
): string | null {
  const tokens = tokenizePt(text);
  for (const token of tokens) {
    if (token.length < 3) continue;
    if (index.formToLemma.has(token)) continue; // verified form — ok

    const foldedToken = foldPt(token);
    for (const [form, lemma] of index.formToLemma) {
      if (form.length < 3) continue;
      const lemmaStem = foldPt(lemma).slice(0, 3);
      if (!foldedToken.startsWith(lemmaStem)) continue;

      const foldedForm = foldPt(form);
      // Accent-only miss: folded equal, raw differs (estao vs estão).
      if (foldedToken === foldedForm && token !== form) {
        return `${token}~${lemma}`;
      }
      const lenDiff = Math.abs(foldedToken.length - foldedForm.length);
      // Nouns like estação≈estavas (d=2) — only allow a single edit.
      if (lenDiff > 1) continue;
      const d = editDistanceFolded(token, form);
      if (d === 1) return `${token}~${lemma}`;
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
  const shape = validateGoal(goal, 'goal', {
    requireTeach: true,
    requireAsk: true,
  });
  if (shape.length) {
    const teachIssue = shape.find((i) => i.path.includes('teach'));
    if (teachIssue) return { ok: false, reason: 'no_teach', detail: teachIssue.message };
    if (shape.some((i) => i.path.includes('ask_tl') || i.path.includes('ask_ar')))
      return { ok: false, reason: 'missing_ask', detail: shape[0]?.message };
    if (shape.some((i) => i.rule === 'examples'))
      return { ok: false, reason: 'missing_examples' };
    if (shape.some((i) => i.rule === 'keywords'))
      return { ok: false, reason: 'missing_keywords' };
    return { ok: false, reason: 'shape', detail: shape[0]?.message };
  }
  if (!goal.ask_tl?.trim()) {
    return { ok: false, reason: 'missing_ask', detail: 'ask_tl required' };
  }
  if (!(goal.examples_tl ?? []).some((e) => e.trim())) {
    return { ok: false, reason: 'missing_examples' };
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
