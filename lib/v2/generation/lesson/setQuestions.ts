/**
 * Code-owned set questions — one concrete value each, no model text.
 * Refs: numbers → `<set_id>#<n>`; words → value id (never array index).
 */
import type { Item, SetItem, SetValue } from '@/lib/v2/content/items';
import {
  parseNumberSetValueRef,
  setValueRef,
  wordSetValueId,
} from '@/lib/v2/content/setHelpers';
import type { Question, Skill } from '@/lib/v2/content/lesson';
import type { QuestionType } from './questionTypes';
import { skillForQuestionType } from './questionTypes';

type QuestionUse = 'lesson' | 'practice' | 'both';

type PlannedSlot = {
  type: QuestionType | string;
  tests: string;
  page_index: number;
  page_id: string;
  use: QuestionUse;
};

export type SetBankItem = Extract<Item, { type: 'set' }>;

/** Teen ↔ decade confusable pairs (13/30, 14/40, …). */
export const TEEN_TY_PAIRS: ReadonlyArray<readonly [number, number]> = [
  [13, 30],
  [14, 40],
  [15, 50],
  [16, 60],
  [17, 70],
  [18, 80],
  [19, 90],
];

export const SET_QUESTION_TYPES = [
  'listen_digit',
  'digit_to_word',
  'dictation_digits',
  'number_feminine',
  'listen_pick_ar',
  'cue_ar_to_tl',
  'set_next',
] as const;

export type SetQuestionType = (typeof SET_QUESTION_TYPES)[number];

export function isSetQuestionType(type: string): boolean {
  return (SET_QUESTION_TYPES as readonly string[]).includes(type);
}

/** @deprecated alias */
export function isNumberQuestionType(type: string): boolean {
  return isSetQuestionType(type);
}

export function parseNumberValueRef(
  ref: string,
): { setId: string; n: number } | null {
  return parseNumberSetValueRef(ref);
}

export function numberValueRef(setId: string, n: number): string {
  return `${setId}#${n}`;
}

function coerceEg(text: string) {
  return [{ text, lang: 'eg' as const }];
}

function coerceTl(text: string) {
  return [{ text, lang: 'tl' as const }];
}

function coerceAr(text: string) {
  return [{ text, lang: 'ar' as const }];
}

function shuffleInPlace<T>(arr: T[], rand: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

function optionCount(nValues: number): number {
  return Math.min(4, Math.max(2, nValues));
}

/** Neighbours ±1/±2 plus teen/ty pairs when both known. */
export function digitDistractors(
  n: number,
  known: Set<number>,
  need = 3,
): number[] {
  const out: number[] = [];
  const push = (x: number) => {
    if (x === n || out.includes(x) || !known.has(x)) return;
    out.push(x);
  };
  for (const [teen, ty] of TEEN_TY_PAIRS) {
    if (n === teen) push(ty);
    if (n === ty) push(teen);
  }
  for (const d of [1, -1, 2, -2, 3, -3, 10, -10]) push(n + d);
  for (const k of [...known].sort((a, b) => a - b)) {
    if (out.length >= need) break;
    push(k);
  }
  return out.slice(0, need);
}

function knownNs(sets: SetBankItem[]): Set<number> {
  const out = new Set<number>();
  for (const s of sets) {
    for (const v of s.values) {
      if (typeof v.n === 'number') out.add(v.n);
    }
  }
  return out;
}

function pickValue(
  set: SetBankItem,
  preferTlF: boolean,
  rand: () => number,
): SetValue {
  const pool = preferTlF ? set.values.filter((v) => v.tl_f) : set.values;
  const list = pool.length ? pool : set.values;
  return list[Math.floor(rand() * list.length)]!;
}

function valueRef(set: SetBankItem, value: SetValue, index: number): string {
  return setValueRef(set, value, index);
}

function findValueIndex(set: SetBankItem, value: SetValue): number {
  return set.values.findIndex((v) => v === value || (v.tl === value.tl && v.n === value.n));
}

/** Noun gender from article / gender field. */
export function nounGender(item: Item): 'm' | 'f' | null {
  if (item.type !== 'word' && item.type !== 'phrase') return null;
  const g = (item as { gender?: string }).gender;
  if (g === 'm' || g === 'f') return g;
  const tl = 'tl' in item ? String(item.tl) : '';
  if (/^(a|as|uma|umas)\s+/i.test(tl)) return 'f';
  if (/^(o|os|um|uns)\s+/i.test(tl)) return 'm';
  return null;
}

/** Bare noun without article for combining with number/adj. */
export function bareNounTl(item: Item): string | null {
  if (!('tl' in item) || typeof item.tl !== 'string') return null;
  return item.tl.replace(/^(o|a|os|as|um|uma|uns|umas)\s+/i, '').trim() || null;
}

/**
 * Pick a known noun of the requested gender from bank (today / recycle / earlier).
 */
export function pickKnownNoun(
  bank: Item[],
  gender: 'm' | 'f',
  rand: () => number,
  excludeIds?: Set<string>,
): Item | null {
  const pool = bank.filter((i) => {
    if (excludeIds?.has(i.id)) return false;
    if (i.type !== 'word') return false;
    if (nounGender(i) !== gender) return false;
    return Boolean(bareNounTl(i));
  });
  if (!pool.length) return null;
  return pool[Math.floor(rand() * pool.length)]!;
}

/** How many set question seats for one set given day set count. */
export function setQuestionBudget(
  setCountOnDay: number,
  valueCount: number,
): number {
  if (valueCount <= 2) return 1;
  if (setCountOnDay >= 2) return 2;
  return 3;
}

export function planTypesForSet(
  set: SetBankItem,
  count: number,
): SetQuestionType[] {
  const hasTlF = set.values.some((v) => v.tl_f);
  const ordered = Boolean(set.ordered);
  const isNumber = set.set_type === 'number';
  const candidates: SetQuestionType[] = [];
  if (isNumber) {
    candidates.push('listen_digit', 'digit_to_word');
    if (hasTlF) candidates.push('number_feminine');
    else candidates.push('dictation_digits');
    if (ordered) candidates.push('set_next');
  } else {
    candidates.push('listen_pick_ar', 'cue_ar_to_tl');
    if (ordered) candidates.push('set_next');
    if (hasTlF) candidates.push('number_feminine');
  }
  return candidates.slice(0, Math.max(0, count));
}

export type BuildSetQuestionOpts = {
  set: SetBankItem;
  daySets: SetBankItem[];
  /** Full bank for gender nouns (today + recycle + earlier). */
  bank?: Item[];
  type: SetQuestionType;
  index: number;
  page_index: number;
  page_id: string;
  use?: QuestionUse;
  rand?: () => number;
};

function sameSetOptions<T>(
  correct: T,
  others: T[],
  nOpts: number,
  rand: () => number,
  key: (t: T) => string,
): { options: T[]; answer: number } | null {
  const seen = new Set<string>();
  const raw: T[] = [];
  const push = (t: T) => {
    const k = key(t);
    if (!k || seen.has(k)) return;
    seen.add(k);
    raw.push(t);
  };
  push(correct);
  for (const o of shuffleInPlace([...others], rand)) {
    if (raw.length >= nOpts) break;
    push(o);
  }
  if (raw.length < 2) return null;
  const shuffled = shuffleInPlace(raw, rand);
  const answer = shuffled.findIndex((t) => key(t) === key(correct));
  if (answer < 0) return null;
  return { options: shuffled, answer };
}

/**
 * Build one fully-formed set question (prompt, options, answer, accepted).
 */
export function buildSetQuestion(opts: BuildSetQuestionOpts): Question | null {
  const rand = opts.rand ?? Math.random;
  const set = opts.set;
  if (!set.values.length) return null;
  const nOpts = optionCount(set.values.length);
  const bank = opts.bank ?? [];

  if (opts.type === 'number_feminine') {
    const withF = set.values.filter((v) => v.tl_f);
    if (!withF.length) return null;
    const v = withF[Math.floor(rand() * withF.length)]!;
    const idx = findValueIndex(set, v);
    const ref = valueRef(set, v, idx);
    const noun = pickKnownNoun(bank, 'f', rand);
    if (!noun) return null; // skip template when no known feminine noun
    const nounBare = bareNounTl(noun)!;
    const correct = `${v.tl_f} ${nounBare}`;
    const wrongMasc = `${v.tl} ${nounBare}`;
    const others = set.values
      .filter((x) => x.tl_f && x.tl !== v.tl)
      .map((x) => `${x.tl_f} ${nounBare}`);
    const packed = sameSetOptions(
      correct,
      [wrongMasc, ...others],
      nOpts,
      rand,
      (t) => t,
    );
    if (!packed) return null;
    return {
      id: `q.day.${opts.index}`,
      type: 'number_feminine',
      skill: skillForQuestionType('number_feminine'),
      use: opts.use ?? 'both',
      page_index: opts.page_index,
      page_id: opts.page_id,
      tests: [ref],
      prompt: [
        ...coerceEg('اختار الصح مع المؤنث:'),
        { text: ' ', lang: 'eg' as const },
        ...coerceTl(
          set.set_type === 'number' && typeof v.n === 'number'
            ? `${v.n} + ${nounBare}`
            : nounBare,
        ),
      ],
      options: packed.options.map((t) => coerceTl(t)),
      answer: packed.answer,
      accepted: [correct, v.tl_f!],
    };
  }

  if (opts.type === 'set_next') {
    if (!set.ordered || set.values.length < 2) return null;
    // Never ask "after" the last value
    const maxI = set.values.length - 2;
    const i = Math.floor(rand() * (maxI + 1));
    const cur = set.values[i]!;
    const next = set.values[i + 1]!;
    const ref = valueRef(set, next, i + 1);
    const packed = sameSetOptions(
      next.tl,
      set.values.filter((_, j) => j !== i + 1).map((x) => x.tl),
      nOpts,
      rand,
      (t) => t,
    );
    if (!packed) return null;
    return {
      id: `q.day.${opts.index}`,
      type: 'set_next',
      skill: 'reading' as Skill,
      use: opts.use ?? 'both',
      page_index: opts.page_index,
      page_id: opts.page_id,
      tests: [ref],
      prompt: [
        ...coerceEg('إيه اللي بعد '),
        ...coerceTl(cur.tl),
        ...coerceEg('؟'),
      ],
      options: packed.options.map((t) => coerceTl(t)),
      answer: packed.answer,
      accepted: [next.tl],
    };
  }

  const v = pickValue(set, false, rand);
  const idx = findValueIndex(set, v);
  const ref = valueRef(set, v, idx);
  const skill: Skill = skillForQuestionType(
    opts.type === 'listen_pick_ar'
      ? 'listen_meaning'
      : opts.type === 'cue_ar_to_tl'
        ? 'read_meaning'
        : (opts.type as QuestionType),
  );
  const base = {
    id: `q.day.${opts.index}`,
    type: opts.type,
    skill,
    use: opts.use ?? ('both' as QuestionUse),
    page_index: opts.page_index,
    page_id: opts.page_id,
    tests: [ref],
  };

  if (opts.type === 'listen_digit') {
    if (typeof v.n !== 'number') return null;
    const known = knownNs(opts.daySets.length ? opts.daySets : [set]);
    const distractors = digitDistractors(v.n, known, nOpts - 1);
    const digits = shuffleInPlace([v.n, ...distractors].slice(0, nOpts), rand);
    while (digits.length < Math.min(nOpts, known.size)) {
      const extra = [...known].find((x) => !digits.includes(x));
      if (extra == null) break;
      digits.push(extra);
    }
    if (digits.length < 2) return null;
    const answer = digits.indexOf(v.n);
    return {
      ...base,
      prompt: {
        audio_ref: ref,
        eg: `اسمع واختار الرقم`,
      },
      options: digits.map((d) => coerceTl(String(d))),
      answer,
      accepted: [String(v.n)],
    };
  }

  if (opts.type === 'digit_to_word') {
    if (typeof v.n !== 'number') return null;
    const packed = sameSetOptions(
      v.tl,
      set.values.filter((x) => x.tl !== v.tl).map((x) => x.tl),
      nOpts,
      rand,
      (t) => t,
    );
    if (!packed) return null;
    return {
      ...base,
      prompt: [
        ...coerceEg('شوف الرقم واختار الكلمة:'),
        { text: ' ', lang: 'eg' as const },
        ...coerceTl(String(v.n)),
      ],
      options: packed.options.map((t) => coerceTl(t)),
      answer: packed.answer,
      accepted: [v.tl],
    };
  }

  if (opts.type === 'listen_pick_ar') {
    const packed = sameSetOptions(
      v.ar,
      set.values.filter((x) => x.ar !== v.ar).map((x) => x.ar),
      nOpts,
      rand,
      (t) => t,
    );
    if (!packed) return null;
    return {
      ...base,
      type: 'listen_pick_ar',
      skill: 'listening',
      prompt: {
        audio_ref: ref,
        eg: 'اسمع واختار المعنى',
      },
      options: packed.options.map((t) => coerceAr(t)),
      answer: packed.answer,
      accepted: [v.ar],
    };
  }

  if (opts.type === 'cue_ar_to_tl') {
    const packed = sameSetOptions(
      v.tl,
      set.values.filter((x) => x.tl !== v.tl).map((x) => x.tl),
      nOpts,
      rand,
      (t) => t,
    );
    if (!packed) return null;
    const cue =
      set.set_type === 'number' && typeof v.n === 'number'
        ? String(v.n)
        : v.ar;
    return {
      ...base,
      type: 'cue_ar_to_tl',
      skill: 'reading',
      prompt: [
        ...coerceEg(
          set.set_type === 'number'
            ? 'شوف الرقم واختار الكلمة:'
            : 'شوف المعنى واختار الكلمة:',
        ),
        { text: ' ', lang: 'eg' as const },
        ...(set.set_type === 'number' ? coerceTl(cue) : coerceAr(cue)),
      ],
      options: packed.options.map((t) => coerceTl(t)),
      answer: packed.answer,
      accepted: [v.tl],
    };
  }

  // dictation_digits
  if (typeof v.n !== 'number') return null;
  return {
    ...base,
    prompt: {
      audio_ref: ref,
      eg: 'اسمع واكتب الرقم',
    },
    accepted: [String(v.n), v.tl],
    answer: String(v.n),
  };
}

/** @deprecated use buildSetQuestion */
export const buildNumberQuestion = buildSetQuestion;

export function assembleSetSlotQuestion(
  slot: PlannedSlot,
  opts: {
    bank: Item[];
    index: number;
    rand?: () => number;
  },
): Question | null {
  if (!isSetQuestionType(slot.type)) return null;
  const sets = opts.bank.filter((i): i is SetBankItem => i.type === 'set');
  let set = sets.find((i) => i.id === slot.tests);
  if (!set) {
    const parsed = parseNumberSetValueRef(slot.tests);
    if (parsed) {
      set = sets.find((i) => i.id === parsed.setId);
    } else {
      // word value id → parent set
      set = sets.find((s) =>
        s.values.some(
          (v, i) =>
            setValueRef(s, v, i) === slot.tests ||
            wordSetValueId(s.id, v) === slot.tests,
        ),
      );
    }
  }
  if (!set) return null;
  return buildSetQuestion({
    set,
    daySets: sets,
    bank: opts.bank,
    type: slot.type as SetQuestionType,
    index: opts.index,
    page_index: slot.page_index,
    page_id: slot.page_id,
    use: slot.use,
    rand: opts.rand,
  });
}

/** @deprecated */
export const assembleNumberSlotQuestion = assembleSetSlotQuestion;

/**
 * Replace pack questions that test sets with fresh code-built ones.
 */
export function rebuildSetQuestionsInPack(
  questions: Question[],
  bank: Item[],
  opts?: { rand?: () => number },
): Question[] {
  const sets = bank.filter((i): i is SetBankItem => i.type === 'set');
  if (!sets.length) return questions;

  const setIds = new Set(sets.map((s) => s.id));
  const nonSet = questions.filter((q) => {
    const tests = Array.isArray(q.tests) ? q.tests : [];
    const t0 = String(tests[0] ?? '');
    if (isSetQuestionType(String(q.type ?? ''))) return false;
    if (parseNumberSetValueRef(t0) && setIds.has(parseNumberSetValueRef(t0)!.setId)) {
      return false;
    }
    if (setIds.has(t0)) return false;
    // word value refs belonging to today's sets
    for (const s of sets) {
      if (s.set_type === 'words') {
        for (const v of s.values) {
          if (wordSetValueId(s.id, v) === t0) return false;
        }
      }
    }
    return true;
  });

  const page =
    questions.find((q) => q.page_id)?.page_id ??
    nonSet[0]?.page_id ??
    'p0';
  const page_index =
    questions.find((q) => typeof q.page_index === 'number')?.page_index ?? 0;

  const built: Question[] = [];
  let index = nonSet.length;
  const setCount = sets.length;
  for (const set of sets) {
    const budget = setQuestionBudget(setCount, set.values.length);
    const types = planTypesForSet(set, budget);
    for (const type of types) {
      const q = buildSetQuestion({
        set,
        daySets: sets,
        bank,
        type,
        index,
        page_index,
        page_id: page,
        use: 'both',
        rand: opts?.rand,
      });
      if (q) {
        built.push(q);
        index += 1;
      }
    }
  }
  return [...nonSet, ...built];
}

/** @deprecated */
export const rebuildNumberQuestionsInPack = rebuildSetQuestionsInPack;

/** Resolve TL spoken for a set id, `setId#n`, or word value id. */
export function resolveSetSpeech(
  ref: string,
  bank: Item[] | ReadonlyMap<string, Item>,
): string | null {
  const get = (id: string): Item | undefined => {
    if (Array.isArray(bank)) return bank.find((i) => i.id === id);
    return bank.get(id);
  };
  const allSets = (): SetBankItem[] => {
    if (Array.isArray(bank)) {
      return bank.filter((i): i is SetBankItem => i.type === 'set');
    }
    return [...bank.values()].filter((i): i is SetBankItem => i.type === 'set');
  };

  const parsed = parseNumberSetValueRef(ref);
  if (parsed) {
    const set = get(parsed.setId);
    if (!set || set.type !== 'set') return null;
    const v = set.values.find((x) => x.n === parsed.n);
    return v?.tl ?? null;
  }
  const direct = get(ref);
  if (direct?.type === 'set') return direct.tl;
  if (direct && 'tl' in direct) return String(direct.tl);

  for (const s of allSets()) {
    if (s.set_type === 'number') continue;
    for (const v of s.values) {
      if (wordSetValueId(s.id, v) === ref) return v.tl;
    }
  }
  return null;
}

/** @deprecated */
export const resolveNumberSpeech = resolveSetSpeech;
