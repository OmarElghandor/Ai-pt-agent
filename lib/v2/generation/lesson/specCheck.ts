/**
 * Pure lesson-vs-day-spec check. No model, no DB, no day-specific branches.
 */
import type { Item } from '@/lib/v2/content/items';
import type { LessonPack, Question } from '@/lib/v2/content/lesson';
import type { Page } from '@/lib/v2/content/page';
import { setValueCardId } from '@/lib/v2/content/setHelpers';
import {
  buildVocabFlow,
  collectVocabCardIds,
} from '@/lib/v2/vocabFlow/buildFlow';
import type { DaySpec, DaySpecItem } from './daySpec';
import { loadSpecRules } from './daySpec';

export type SpecCheckLesson = {
  items: LessonPack['items'];
  /** May include null holes from sparse drafts. */
  pages: Array<Page | null | undefined>;
  questions: LessonPack['questions'];
  story?: {
    cast: string[];
    lines: Array<{ tl: string; ids?: string[] }>;
  };
};

export type SpecCheckResult = {
  missing: string[];
  wrong: string[];
};

/** Lowercase + NFC + strip punctuation + collapse whitespace. */
export function normalizeSpecText(s: string): string {
  return s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function itemFieldTl(item: Item | undefined): string | undefined {
  if (!item) return undefined;
  if ('tl' in item && typeof item.tl === 'string') return item.tl;
  return undefined;
}

function itemFieldTlF(item: Item | undefined): string | undefined {
  if (!item) return undefined;
  if ('tl_f' in item && typeof (item as { tl_f?: string }).tl_f === 'string') {
    return (item as { tl_f: string }).tl_f;
  }
  return undefined;
}

function itemFieldAr(item: Item | undefined): string | undefined {
  if (!item) return undefined;
  if ('ar' in item && typeof (item as { ar?: string }).ar === 'string') {
    return (item as { ar: string }).ar;
  }
  return undefined;
}

function containsNorm(haystack: string, needle: string): boolean {
  const h = normalizeSpecText(haystack);
  const n = normalizeSpecText(needle);
  if (!n) return false;
  return h.includes(n);
}

function textsContain(haystacks: string[], needle: string): boolean {
  const n = normalizeSpecText(needle);
  if (!n) return false;
  return haystacks.some((h) => normalizeSpecText(h).includes(n));
}

/** Walk unknown JSON for TL strings; optionally skip wrong:true segments. */
function collectTlStrings(
  value: unknown,
  opts: { skipWrong?: boolean } = {},
  out: string[] = [],
): string[] {
  if (value == null) return out;
  if (typeof value === 'string') return out;
  if (Array.isArray(value)) {
    for (const v of value) collectTlStrings(v, opts, out);
    return out;
  }
  if (typeof value !== 'object') return out;
  const obj = value as Record<string, unknown>;

  // Rt segment
  if (
    typeof obj.text === 'string' &&
    (obj.lang === 'tl' || obj.lang === undefined)
  ) {
    if (!(opts.skipWrong && obj.wrong === true)) {
      if (obj.lang === 'tl') out.push(obj.text);
    }
  }

  // Option with wrong:true — skip its label TL when skipWrong
  if (opts.skipWrong && obj.wrong === true) {
    // Still walk other keys except label/text that are the wrong form
    for (const [k, v] of Object.entries(obj)) {
      if (k === 'label' || k === 'text') continue;
      collectTlStrings(v, opts, out);
    }
    return out;
  }

  if (typeof obj.tl === 'string') out.push(obj.tl);
  if (typeof obj.tl_f === 'string') out.push(obj.tl_f);

  for (const [k, v] of Object.entries(obj)) {
    if (k === 'tl' || k === 'tl_f' || k === 'text') continue;
    collectTlStrings(v, opts, out);
  }
  return out;
}

function collectAllLessonTl(lesson: SpecCheckLesson): string[] {
  const out: string[] = [];
  for (const item of lesson.items) {
    const tl = itemFieldTl(item);
    if (tl) out.push(tl);
    const tlF = itemFieldTlF(item);
    if (tlF) out.push(tlF);
    if (
      item.type === 'set' &&
      Array.isArray((item as { values?: Array<{ tl?: string; tl_f?: string }> }).values)
    ) {
      for (const v of (item as { values: Array<{ tl?: string; tl_f?: string }> })
        .values) {
        if (v.tl) out.push(v.tl);
        if (v.tl_f) out.push(v.tl_f);
      }
    }
    if (
      'forms_tl' in item &&
      Array.isArray((item as { forms_tl?: string[] }).forms_tl)
    ) {
      out.push(...((item as { forms_tl: string[] }).forms_tl));
    }
  }
  for (const page of lesson.pages) {
    if (page) collectTlStrings(page, {}, out);
  }
  for (const q of lesson.questions) {
    collectTlStrings(q, {}, out);
  }
  for (const line of lesson.story?.lines ?? []) {
    if (line.tl) out.push(line.tl);
  }
  return out;
}

/** TL strings that are allowed to hold forbidden forms (wrong:true segments). */
function collectWrongOnlyTl(lesson: SpecCheckLesson): Set<string> {
  const wrongSegs: string[] = [];
  const walk = (value: unknown) => {
    if (value == null || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      for (const v of value) walk(v);
      return;
    }
    const obj = value as Record<string, unknown>;
    if (
      typeof obj.text === 'string' &&
      obj.lang === 'tl' &&
      obj.wrong === true
    ) {
      wrongSegs.push(obj.text);
    }
    if (obj.wrong === true) {
      if (typeof obj.label === 'string') wrongSegs.push(obj.label);
      else if (Array.isArray(obj.label)) {
        for (const seg of obj.label) {
          if (
            seg &&
            typeof seg === 'object' &&
            typeof (seg as { text?: string }).text === 'string' &&
            ((seg as { lang?: string }).lang === 'tl' ||
              (seg as { lang?: string }).lang == null)
          ) {
            wrongSegs.push((seg as { text: string }).text);
          }
        }
      }
    }
    for (const v of Object.values(obj)) walk(v);
  };
  for (const page of lesson.pages) {
    if (page) walk(page);
  }
  for (const q of lesson.questions) walk(q);
  return new Set(wrongSegs.map(normalizeSpecText).filter(Boolean));
}

function collectAllowedTlExcludingWrong(lesson: SpecCheckLesson): string[] {
  const out: string[] = [];
  for (const item of lesson.items) {
    const tl = itemFieldTl(item);
    if (tl) out.push(tl);
    const tlF = itemFieldTlF(item);
    if (tlF) out.push(tlF);
  }
  for (const page of lesson.pages) {
    if (page) collectTlStrings(page, { skipWrong: true }, out);
  }
  for (const q of lesson.questions) {
    collectTlStrings(q, { skipWrong: true }, out);
  }
  for (const line of lesson.story?.lines ?? []) {
    if (line.tl) out.push(line.tl);
  }
  return out;
}

function patternPageExampleTls(
  pages: Array<Page | null | undefined>,
  items: Item[],
): string[] {
  const page = pages.find((p) => p?.preset === 'pattern');
  if (!page) return [];
  const byId = new Map(items.map((i) => [i.id, i]));
  const out: string[] = [];
  for (const b of page.blocks) {
    if (b.type !== 'examples') continue;
    const raw = (b as { items?: unknown }).items;
    if (!Array.isArray(raw)) continue;
    for (const entry of raw) {
      if (typeof entry === 'string') {
        const item = byId.get(entry);
        const tl = itemFieldTl(item);
        out.push(tl ?? entry);
      } else if (entry && typeof entry === 'object') {
        const ref =
          'ref' in entry && typeof (entry as { ref?: string }).ref === 'string'
            ? (entry as { ref: string }).ref
            : null;
        if (ref) {
          const item = byId.get(ref);
          out.push(itemFieldTl(item) ?? ref);
          continue;
        }
        const tl = (entry as { tl?: string }).tl;
        if (tl) out.push(tl);
      }
    }
  }
  return out;
}

function cardIdsFromPages(pages: Array<Page | null | undefined>): string[] {
  const ids: string[] = [];
  for (const page of pages) {
    if (!page) continue;
    if (
      page.preset !== 'vocab_flow' &&
      page.preset !== 'dictionary' &&
      page.preset !== 'phrases'
    ) {
      continue;
    }
    for (const block of page.blocks) {
      if (block.type !== 'cards' || !Array.isArray(block.items)) continue;
      for (const id of block.items) {
        if (typeof id === 'string') ids.push(id);
      }
    }
  }
  return ids;
}

function realWorldIdsInOrder(items: Item[]): string[] {
  return items
    .filter(
      (i) =>
        Boolean((i as { real_world?: boolean }).real_world) ||
        i.id.startsWith('phrase.rw.'),
    )
    .map((i) => i.id);
}

function resolveFlowToken(token: string, rwIds: string[]): string | null {
  const m = /^rw:(\d+)$/i.exec(token);
  if (m) {
    const idx = Number(m[1]);
    return Number.isInteger(idx) ? (rwIds[idx] ?? null) : null;
  }
  return token;
}

/** Expand a cards-set flow token into value ids (+ optional set recap id). */
function expandFlowEntryForCards(
  entry: string,
  spec: DaySpec,
): string[] {
  const core = spec.items.find((i) => i.id === entry);
  if (!core || core.kind !== 'set' || core.present !== 'cards') {
    return [entry];
  }
  const setType = core.set_type === 'number' ? 'number' : 'words';
  const valueIds = (core.values ?? []).map((v) =>
    setValueCardId({ id: core.id, set_type: setType }, v),
  );
  return [...valueIds, core.id];
}

/** Spec.flow entries that must appear in order inside content ids. */
function flowOrderMatches(
  specFlow: string[],
  contentIds: string[],
  rwIds: string[],
  spec?: DaySpec,
): boolean {
  let cursor = 0;
  for (const entry of specFlow) {
    const resolved = resolveFlowToken(entry, rwIds);
    if (!resolved) return false;
    const expanded = spec
      ? expandFlowEntryForCards(resolved, spec)
      : [resolved];
    for (const id of expanded) {
      const at = contentIds.indexOf(id, cursor);
      if (at < 0) return false;
      cursor = at + 1;
    }
  }
  return true;
}

function questionTestsIds(questions: Question[]): Set<string> {
  const ids = new Set<string>();
  for (const q of questions) {
    const tests = q.tests;
    if (!tests) continue;
    if (typeof tests === 'string') {
      ids.add(tests);
      continue;
    }
    if (Array.isArray(tests)) {
      for (const t of tests) {
        if (typeof t === 'string') ids.add(t);
      }
    }
  }
  return ids;
}

function vocabItemStepIds(lesson: SpecCheckLesson): string[] {
  const vocabPage = lesson.pages.find((p) => p?.preset === 'vocab_flow');
  if (!vocabPage) return [];
  const cardIds = collectVocabCardIds(vocabPage.blocks);
  const storyLines = (lesson.story?.lines ?? []).map((line, index) => ({
    index,
    speaker: 'learner',
    tl: line.tl,
    ids: line.ids,
  }));
  const cast = (lesson.story?.cast ?? []).map((id) => ({
    id,
    name: id,
  }));
  const slides = buildVocabFlow({
    itemIds: cardIds,
    items: lesson.items,
    storyLines,
    cast,
    rand: () => 0.42,
  });
  return slides
    .filter((s): s is Extract<typeof s, { kind: 'item' }> => s.kind === 'item')
    .map((s) => s.itemId);
}

function mustCoverOk(
  specItem: DaySpecItem,
  story: SpecCheckLesson['story'],
): boolean {
  if (!story?.lines?.length) return false;
  if (specItem.kind === 'pattern') {
    for (const line of story.lines) {
      if ((line.ids ?? []).includes(specItem.id)) return true;
      for (const ex of specItem.examples_tl ?? []) {
        if (containsNorm(line.tl, ex)) return true;
      }
    }
    return false;
  }
  return textsContain(
    story.lines.map((l) => l.tl),
    specItem.tl,
  );
}

/**
 * Compare a stored lesson to its day file.
 * Returns human-readable miss strings in `missing` / `wrong`.
 */
export function checkLessonAgainstSpec(
  spec: DaySpec,
  lesson: SpecCheckLesson,
): SpecCheckResult {
  const missing: string[] = [];
  const wrong: string[] = [];
  const byId = new Map(lesson.items.map((i) => [i.id, i]));
  const allTl = collectAllLessonTl(lesson);
  const allowedTl = collectAllowedTlExcludingWrong(lesson);
  const wrongOnlyNorm = collectWrongOnlyTl(lesson);
  const tested = questionTestsIds(lesson.questions);
  const stepIds = vocabItemStepIds(lesson);
  const stepSet = new Set(stepIds);
  const rwIds = realWorldIdsInOrder(lesson.items);
  const patternExamples = patternPageExampleTls(lesson.pages, lesson.items);
  const cardIds = cardIdsFromPages(lesson.pages);

  // --- per core item ---
  for (const core of spec.items) {
    const hit = byId.get(core.id);
    if (!hit) {
      missing.push(`item ${core.id} missing`);
      continue;
    }

    if (core.kind === 'pattern') {
      for (const ex of core.examples_tl ?? []) {
        if (!textsContain(patternExamples, ex)) {
          missing.push(`item ${core.id} examples_tl "${ex}" missing`);
        }
      }
    } else {
      const lessonTl = itemFieldTl(hit);
      if (
        lessonTl == null ||
        normalizeSpecText(lessonTl) !== normalizeSpecText(core.tl)
      ) {
        wrong.push(`item ${core.id} tl wrong`);
      }
      if (core.tl_f) {
        const lessonTlF = itemFieldTlF(hit);
        if (
          lessonTlF == null ||
          normalizeSpecText(lessonTlF) !== normalizeSpecText(core.tl_f)
        ) {
          wrong.push(`item ${core.id} tl_f wrong`);
        }
      }

      if (core.kind === 'set' && core.present === 'cards') {
        const setType = core.set_type === 'number' ? 'number' : 'words';
        for (const v of core.values ?? []) {
          const vid = setValueCardId({ id: core.id, set_type: setType }, v);
          if (!stepSet.has(vid)) {
            missing.push(`item ${vid} not in vocab_flow`);
          }
        }
      } else if (!stepSet.has(core.id)) {
        missing.push(`item ${core.id} not in vocab_flow`);
      }

      for (const v of core.values ?? []) {
        if (!textsContain(allTl, v.tl)) {
          missing.push(`item ${core.id} value "${v.tl}" missing`);
        }
        if (v.tl_f && !textsContain(allTl, v.tl_f)) {
          missing.push(`item ${core.id} value tl_f "${v.tl_f}" missing`);
        }
      }
      for (const form of core.forms_tl ?? []) {
        if (!textsContain(allTl, form)) {
          missing.push(`item ${core.id} forms_tl "${form}" missing`);
        }
      }
    }

    if (core.ar) {
      const lessonAr = itemFieldAr(hit);
      if (
        lessonAr == null ||
        normalizeSpecText(lessonAr) !== normalizeSpecText(core.ar)
      ) {
        wrong.push(`item ${core.id} ar wrong`);
      }
    }

    if (core.priority === 'essential') {
      const testedOk =
        tested.has(core.id) ||
        [...tested].some(
          (t) => t === core.id || t.startsWith(`${core.id}.`),
        );
      if (!testedOk) {
        missing.push(`item ${core.id} essential untested`);
      }
    }
  }

  // Flow order (when authored)
  if (spec.flow?.length) {
    if (!flowOrderMatches(spec.flow, stepIds, rwIds, spec)) {
      wrong.push('flow order');
    }
  }

  // Pages (ignore null holes from sparse drafts)
  const shipped = lesson.pages
    .filter((p): p is Page => Boolean(p))
    .map((p) => p.preset);
  const expected = spec.pages ?? [];
  if (
    shipped.length !== expected.length ||
    !shipped.every((p, i) => p === expected[i])
  ) {
    wrong.push(
      `pages [${shipped.join(', ')}] !== spec.pages [${expected.join(', ')}]`,
    );
  }

  // Question count
  if (spec.questions?.count != null) {
    if (lesson.questions.length > spec.questions.count) {
      wrong.push(
        `questions.length ${lesson.questions.length} > spec.questions.count ${spec.questions.count}`,
      );
    }
  }

  // Story must_cover
  for (const id of spec.story?.must_cover ?? []) {
    const core = spec.items.find((i) => i.id === id);
    if (!core) {
      missing.push(`must_cover ${id} unknown`);
      continue;
    }
    if (!mustCoverOk(core, lesson.story)) {
      missing.push(`must_cover ${id}`);
    }
  }

  // Story cast
  if (spec.story?.cast?.length) {
    const got = lesson.story?.cast ?? [];
    const same =
      got.length === spec.story.cast.length &&
      got.every((c, i) => c === spec.story.cast[i]);
    if (!same) {
      wrong.push(
        `story cast [${got.join(', ')}] !== [${spec.story.cast.join(', ')}]`,
      );
    }
  }

  // Authored real_world
  if (spec.real_world?.length) {
    const itemTls = lesson.items
      .map((i) => itemFieldTl(i))
      .filter((t): t is string => Boolean(t));
    for (const [i, rw] of spec.real_world.entries()) {
      if (!textsContain(itemTls, rw.tl)) {
        missing.push(`real_world[${i}] tl "${rw.tl}" missing`);
      }
    }
  }

  // Recycle never a card
  for (const id of spec.recycle_ids ?? []) {
    if (cardIds.includes(id)) {
      wrong.push(`recycle ${id} is a card`);
    }
  }

  // Forbidden TL
  const forbidden: string[] = [];
  for (const core of spec.items) {
    for (const m of core.common_mistakes ?? []) {
      if (m.wrong) forbidden.push(m.wrong);
    }
  }
  try {
    const rules = loadSpecRules() as { forbidden_tl?: string[] };
    for (const f of rules.forbidden_tl ?? []) {
      if (f) forbidden.push(f);
    }
  } catch {
    // rules missing — ignore
  }

  for (const phrase of forbidden) {
    const n = normalizeSpecText(phrase);
    if (!n) continue;
    // Present in allowed (non-wrong) TL?
    const inAllowed = allowedTl.some((t) => normalizeSpecText(t).includes(n));
    if (!inAllowed) continue;
    // Entirely excused only if every occurrence is solely in wrong segments —
    // if it appears in allowed surfaces, it's wrong.
    // Also: if the normalized phrase equals a wrong-only segment and does not
    // appear elsewhere, skip. inAllowed already means it appeared outside.
    void wrongOnlyNorm;
    wrong.push(`forbidden_tl "${phrase}"`);
  }

  return { missing, wrong };
}
