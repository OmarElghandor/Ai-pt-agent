/**
 * Code-owned number_set questions — one concrete value each, no model text.
 * Audio / tests ref: `<set_id>#<n>` (e.g. numbers.0_10#14).
 */
import type { Item } from '@/lib/v2/content/items';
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

export type NumberValue = { n: number; tl: string; tl_f?: string };

export type NumberSetBankItem = Extract<Item, { type: 'number_set' }>;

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

export function parseNumberValueRef(
  ref: string,
): { setId: string; n: number } | null {
  const m = /^(numbers\.[^#]+)#(-?\d+)$/.exec(ref.trim());
  if (!m) return null;
  return { setId: m[1]!, n: Number(m[2]) };
}

export function numberValueRef(setId: string, n: number): string {
  return `${setId}#${n}`;
}

export function isNumberQuestionType(type: string): boolean {
  return (
    type === 'listen_digit' ||
    type === 'digit_to_word' ||
    type === 'dictation_digits' ||
    type === 'number_feminine'
  );
}

/** Resolve TL spoken for a set id or `setId#n` value ref. */
export function resolveNumberSpeech(
  ref: string,
  bank: Item[] | ReadonlyMap<string, Item>,
): string | null {
  const parsed = parseNumberValueRef(ref);
  const get = (id: string): Item | undefined => {
    if (Array.isArray(bank)) return bank.find((i) => i.id === id);
    return bank.get(id);
  };
  if (parsed) {
    const set = get(parsed.setId);
    if (!set || set.type !== 'number_set') return null;
    const v = set.values.find((x: { n: number; tl: string }) => x.n === parsed.n);
    return v?.tl ?? null;
  }
  const set = get(ref);
  if (set?.type === 'number_set') return set.tl;
  return null;
}

function allValuesFromSets(sets: NumberSetBankItem[]): NumberValue[] {
  const out: NumberValue[] = [];
  const seen = new Set<number>();
  for (const s of sets) {
    for (const v of s.values) {
      if (seen.has(v.n)) continue;
      seen.add(v.n);
      out.push(v);
    }
  }
  return out;
}

function knownNs(sets: NumberSetBankItem[]): Set<number> {
  return new Set(allValuesFromSets(sets).map((v) => v.n));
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

function shuffleInPlace<T>(arr: T[], rand: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

function pickValue(
  set: NumberSetBankItem,
  preferTlF: boolean,
  rand: () => number,
): NumberValue {
  const pool = preferTlF
    ? set.values.filter((v) => v.tl_f)
    : set.values;
  const list = pool.length ? pool : set.values;
  return list[Math.floor(rand() * list.length)]!;
}

function coerceEg(text: string) {
  return [{ text, lang: 'eg' as const }];
}

function coerceTl(text: string) {
  return [{ text, lang: 'tl' as const }];
}

export type BuildNumberQuestionOpts = {
  set: NumberSetBankItem;
  /** All number_sets on the day (for distractors). */
  daySets: NumberSetBankItem[];
  type: Extract<
    QuestionType,
    'listen_digit' | 'digit_to_word' | 'dictation_digits' | 'number_feminine'
  >;
  index: number;
  page_index: number;
  page_id: string;
  use?: QuestionUse;
  rand?: () => number;
};

/**
 * Build one fully-formed number question (prompt, options, answer, accepted).
 */
export function buildNumberQuestion(
  opts: BuildNumberQuestionOpts,
): Question | null {
  const rand = opts.rand ?? Math.random;
  const set = opts.set;
  if (!set.values.length) return null;

  if (opts.type === 'number_feminine') {
    const withF = set.values.filter((v) => v.tl_f);
    if (!withF.length) return null;
    const v = withF[Math.floor(rand() * withF.length)]!;
    const ref = numberValueRef(set.id, v.n);
    const correct = `${v.tl_f} águas`;
    const wrongMasc = `${v.tl} águas`;
    const others = set.values
      .filter((x) => x.n !== v.n && x.tl_f)
      .map((x) => `${x.tl_f} águas`);
    const optionsRaw = [correct, wrongMasc, ...others].slice(0, 4);
    while (optionsRaw.length < 4) {
      const filler = set.values.find(
        (x) => !optionsRaw.includes(`${x.tl} águas`),
      );
      if (!filler) break;
      optionsRaw.push(`${filler.tl} águas`);
    }
    const shuffled = shuffleInPlace([...new Set(optionsRaw)], rand);
    const answer = shuffled.indexOf(correct);
    if (answer < 0) return null;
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
        ...coerceTl(`${v.n} + água`),
      ],
      options: shuffled.map((t) => coerceTl(t)),
      answer,
      accepted: [correct, v.tl_f!],
    };
  }

  const v = pickValue(set, false, rand);
  const ref = numberValueRef(set.id, v.n);
  const known = knownNs(opts.daySets.length ? opts.daySets : [set]);
  const skill: Skill = skillForQuestionType(opts.type);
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
    const distractors = digitDistractors(v.n, known, 3);
    const digits = shuffleInPlace([v.n, ...distractors].slice(0, 4), rand);
    while (digits.length < 4) {
      const extra = [...known].find((x) => !digits.includes(x));
      if (extra == null) break;
      digits.push(extra);
    }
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
    const pool = allValuesFromSets(opts.daySets.length ? opts.daySets : [set]);
    const words: string[] = [v.tl];
    for (const other of shuffleInPlace([...pool], rand)) {
      if (words.length >= 4) break;
      if (other.tl !== v.tl && !words.includes(other.tl)) words.push(other.tl);
    }
    const shuffled = shuffleInPlace(words.slice(0, 4), rand);
    const answer = shuffled.indexOf(v.tl);
    return {
      ...base,
      prompt: [
        ...coerceEg('شوف الرقم واختار الكلمة:'),
        { text: ' ', lang: 'eg' as const },
        ...coerceTl(String(v.n)),
      ],
      options: shuffled.map((t) => coerceTl(t)),
      answer,
      accepted: [v.tl],
    };
  }

  // dictation_digits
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

/** Prefer 3 seats: listen / digit→word / dictation; swap in feminine when tl_f. */
export function numberTypesForSet(hasTlF: boolean): QuestionType[] {
  if (hasTlF) {
    return ['listen_digit', 'digit_to_word', 'number_feminine'];
  }
  return ['listen_digit', 'digit_to_word', 'dictation_digits'];
}

/** Build PlannedSlot rows for planNumberSetSlots. */
export function planTypesForNumberSet(
  hasTlF: boolean,
  count: number,
): QuestionType[] {
  const types = numberTypesForSet(hasTlF);
  return types.slice(0, Math.max(0, count));
}

/**
 * Assemble from a planned slot that already names a number question type
 * and tests = set id (value chosen inside the builder).
 */
export function assembleNumberSlotQuestion(
  slot: PlannedSlot,
  opts: {
    bank: Item[];
    index: number;
    rand?: () => number;
  },
): Question | null {
  if (!isNumberQuestionType(slot.type)) return null;
  const set = opts.bank.find(
    (i): i is NumberSetBankItem =>
      i.type === 'number_set' && i.id === slot.tests,
  );
  if (!set) {
    // tests may already be setId#n from a prior rebuild
    const parsed = parseNumberValueRef(slot.tests);
    if (!parsed) return null;
    const found = opts.bank.find(
      (i): i is NumberSetBankItem =>
        i.type === 'number_set' && i.id === parsed.setId,
    );
    if (!found) return null;
    return buildNumberQuestion({
      set: found,
      daySets: opts.bank.filter(
        (i): i is NumberSetBankItem => i.type === 'number_set',
      ),
      type: slot.type as BuildNumberQuestionOpts['type'],
      index: opts.index,
      page_index: slot.page_index,
      page_id: slot.page_id,
      use: slot.use,
      rand: opts.rand,
    });
  }
  return buildNumberQuestion({
    set,
    daySets: opts.bank.filter(
      (i): i is NumberSetBankItem => i.type === 'number_set',
    ),
    type: slot.type as BuildNumberQuestionOpts['type'],
    index: opts.index,
    page_index: slot.page_index,
    page_id: slot.page_id,
    use: slot.use,
    rand: opts.rand,
  });
}

/**
 * Replace any pack questions that test numbers.* with fresh code-built ones.
 * Used by assemble (no model).
 */
export function rebuildNumberQuestionsInPack(
  questions: Question[],
  bank: Item[],
  opts?: { rand?: () => number },
): Question[] {
  const sets = bank.filter(
    (i): i is NumberSetBankItem => i.type === 'number_set',
  );
  if (!sets.length) return questions;

  const nonNumber = questions.filter((q) => {
    const tests = Array.isArray(q.tests) ? q.tests : [];
    const t0 = String(tests[0] ?? '');
    if (t0.startsWith('numbers.') || parseNumberValueRef(t0)) return false;
    if (isNumberQuestionType(String(q.type ?? ''))) return false;
    return true;
  });

  const page =
    questions.find((q) => q.page_id)?.page_id ??
    nonNumber[0]?.page_id ??
    'p0';
  const page_index =
    questions.find((q) => typeof q.page_index === 'number')?.page_index ?? 0;

  const built: Question[] = [];
  let index = nonNumber.length;
  for (const set of sets) {
    const hasTlF = set.values.some((v) => v.tl_f);
    const types = planTypesForNumberSet(hasTlF, 3);
    for (const type of types) {
      const q = buildNumberQuestion({
        set,
        daySets: sets,
        type: type as BuildNumberQuestionOpts['type'],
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
  return [...nonNumber, ...built];
}
