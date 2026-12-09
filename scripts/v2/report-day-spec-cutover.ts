/**
 * Cutover report: pages, flow, questions, patterns, recycle cards.
 * Usage: npx tsx scripts/v2/report-day-spec-cutover.ts 2 8 39
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { connectMongo, mongoConfigured } from '@/lib/mongo';
import type { Item } from '@/lib/v2/content/items';
import { getDaySpec } from '@/lib/v2/generation/lesson/daySpec';
import { getLatestLesson } from '@/lib/v2/generation/lesson/save';
import { buildVocabFlow } from '@/lib/v2/vocabFlow/buildFlow';

function loadEnv(name: string) {
  const p = resolve(process.cwd(), name);
  if (!existsSync(p)) return;
  for (const raw of readFileSync(p, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    if (!k || process.env[k] !== undefined) continue;
    let v = line.slice(eq + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    process.env[k] = v;
  }
}

loadEnv('.env.local');
loadEnv('.env');

type PageLike = {
  id?: string;
  preset?: string;
  blocks?: Array<{
    type?: string;
    items?: string[];
    examples?: Array<{ tl?: string; id?: string }>;
    lines?: Array<{ tl?: string }>;
  }>;
};

type QLike = {
  id?: string;
  type?: string;
  tests?: string;
  skill?: string;
};

function resolveFlowToken(
  token: string,
  rwIds: string[],
): string | null {
  const m = /^rw:(\d+)$/i.exec(token);
  if (m) {
    // flow `rw:N` is 0-based into real_world / handoff order
    const idx = Number(m[1]);
    return Number.isInteger(idx) ? (rwIds[idx] ?? null) : null;
  }
  return token;
}

/** Spec.flow entries that appear in order inside the shipped content ids. */
function flowOrderCheck(
  specFlow: string[] | null | undefined,
  contentIds: string[],
  rwIds: string[],
): { entry: string; resolved: string | null; ok: boolean }[] {
  if (!specFlow?.length) return [];
  let cursor = 0;
  return specFlow.map((entry) => {
    const resolved = resolveFlowToken(entry, rwIds);
    if (!resolved) {
      return { entry, resolved: null, ok: false };
    }
    const at = contentIds.indexOf(resolved, cursor);
    if (at < 0) return { entry, resolved, ok: false };
    cursor = at + 1;
    return { entry, resolved, ok: true };
  });
}

function primaryTestsId(tests: unknown): string {
  if (typeof tests === 'string') return tests;
  if (Array.isArray(tests) && typeof tests[0] === 'string') return tests[0];
  return '';
}

function questionSource(
  testsRaw: unknown,
  opts: {
    coreIds: Set<string>;
    rwIds: Set<string>;
    numberIds: Set<string>;
    patternIds: Set<string>;
  },
): 'core' | 'real_world' | 'number_set' | 'pattern' | 'other' {
  const tests = primaryTestsId(testsRaw);
  if (!tests) return 'other';
  if (opts.numberIds.has(tests) || tests.startsWith('numbers.')) {
    return 'number_set';
  }
  if (opts.rwIds.has(tests) || tests.startsWith('phrase.rw.')) {
    return 'real_world';
  }
  const root = tests.replace(/\.ex\.\d+$/, '');
  if (
    opts.patternIds.has(tests) ||
    opts.patternIds.has(root) ||
    tests.startsWith('pattern.')
  ) {
    return 'pattern';
  }
  if (opts.coreIds.has(tests) || opts.coreIds.has(root)) return 'core';
  return 'other';
}

function patternPageExamples(
  pages: PageLike[],
  items: Item[],
): string[] {
  const page = pages.find((p) => p.preset === 'pattern');
  if (!page?.blocks) return [];
  const byId = new Map(items.map((i) => [i.id, i]));
  const out: string[] = [];
  for (const b of page.blocks) {
    if (b.type !== 'examples') continue;
    const raw = (b as { items?: string[]; examples?: unknown }).items
      ?? (b as { examples?: unknown }).examples;
    if (!Array.isArray(raw)) continue;
    for (const entry of raw) {
      if (typeof entry === 'string') {
        const item = byId.get(entry);
        const tl =
          item && 'tl' in item && typeof item.tl === 'string'
            ? item.tl
            : entry;
        out.push(tl);
      } else if (entry && typeof entry === 'object') {
        const ref =
          'ref' in entry && typeof (entry as { ref?: string }).ref === 'string'
            ? (entry as { ref: string }).ref
            : null;
        if (ref) {
          const item = byId.get(ref);
          const tl =
            item && 'tl' in item && typeof item.tl === 'string'
              ? item.tl
              : ref;
          out.push(tl);
          continue;
        }
        const tl = (entry as { tl?: string }).tl;
        if (tl) out.push(tl);
      }
    }
  }
  return out;
}

async function reportDay(day: number) {
  const spec = getDaySpec('pt-PT', day);
  const lesson = await getLatestLesson(day);
  const pages = (lesson?.data?.pages as PageLike[]) ?? [];
  const items = (lesson?.data?.items as Item[]) ?? [];
  const questions = (lesson?.data?.questions as QLike[]) ?? [];

  const byId = new Map(items.map((i) => [i.id, i]));
  const coreIds = new Set(spec.items.map((i) => i.id));
  const recycleIds = [...spec.recycle_ids];
  const numberIds = new Set(
    spec.items.filter((i) => i.kind === 'number_set').map((i) => i.id),
  );
  const patternIds = new Set(
    spec.items.filter((i) => i.kind === 'pattern').map((i) => i.id),
  );
  const rwIds = items
    .filter(
      (i) =>
        Boolean((i as { real_world?: boolean }).real_world) ||
        i.id.startsWith('phrase.rw.'),
    )
    .map((i) => i.id);

  const vocabPage = pages.find((p) => p.preset === 'vocab_flow');
  const cardIds =
    vocabPage?.blocks
      ?.filter((b) => b.type === 'cards')
      .flatMap((b) => (Array.isArray(b.items) ? b.items : [])) ?? [];

  const slides = buildVocabFlow({
    itemIds: cardIds.length ? cardIds : [...coreIds],
    items,
    flow: spec.flow ?? undefined,
    rwIds,
    computeOrder: !spec.flow?.length,
    rand: () => 0.42,
  });

  const flowSteps = slides
    .filter(
      (s) =>
        s.kind === 'item' ||
        s.kind === 'micro_check' ||
        s.kind === 'breather' ||
        s.kind === 'tip',
    )
    .map((s) => {
      if (s.kind === 'item') {
        const item = byId.get(s.itemId);
        const isRw =
          Boolean(s.realWorldTag) ||
          Boolean((item as { real_world?: boolean } | undefined)?.real_world) ||
          s.itemId.startsWith('phrase.rw.');
        const isNumber =
          item?.type === 'number_set' || s.itemId.startsWith('numbers.');
        return {
          kind: isNumber ? 'number_set' : isRw ? 'rw' : 'item',
          id: s.itemId,
        };
      }
      if (s.kind === 'micro_check') {
        return {
          kind: 'micro_check',
          id: s.itemId,
          checkType: s.checkType,
        };
      }
      return { kind: s.kind, id: null as string | null };
    });

  const contentOrder = flowSteps
    .filter((s) => s.kind === 'item' || s.kind === 'rw' || s.kind === 'number_set')
    .map((s) => s.id)
    .filter((id): id is string => Boolean(id));

  const flowCheck = flowOrderCheck(spec.flow, contentOrder, rwIds);

  const grouped: Record<
    string,
    Array<{ id?: string; type?: string; tests?: string }>
  > = {
    core: [],
    real_world: [],
    number_set: [],
    pattern: [],
    other: [],
  };
  for (const q of questions) {
    const testsId = primaryTestsId(q.tests);
    const src = questionSource(q.tests, {
      coreIds,
      rwIds: new Set(rwIds),
      numberIds,
      patternIds,
    });
    grouped[src]!.push({ id: q.id, type: q.type, tests: testsId || undefined });
  }

  const specExamples = spec.items
    .filter((i) => i.kind === 'pattern')
    .flatMap((i) =>
      (i.examples_tl ?? []).map((tl) => ({ pattern: i.id, tl })),
    );
  const shippedExamples = patternPageExamples(pages, items);

  const cardItemIds = items
    .filter(
      (i) =>
        i.has_card !== false &&
        i.type !== 'pattern' &&
        i.type !== 'number_set' &&
        !i.id.startsWith('pattern.') &&
        !i.id.startsWith('numbers.'),
    )
    .map((i) => i.id);
  const recycleAsCards = recycleIds.filter((id) => cardItemIds.includes(id));
  const todayCards = cardItemIds.filter((id) => coreIds.has(id));

  const testedIds = new Set<string>();
  const testedTls = new Set<string>();
  const normTl = (s: string) =>
    s
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[!.?,;:]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  for (const q of questions) {
    const id = primaryTestsId(q.tests);
    if (!id) continue;
    testedIds.add(id);
    testedIds.add(id.replace(/\.ex\.\d+$/, ''));
    const row = byId.get(id);
    if (row && 'tl' in row && typeof row.tl === 'string') {
      testedTls.add(normTl(row.tl));
    }
  }
  const testableCore = spec.items.filter(
    (i) => i.kind !== 'pattern' && i.kind !== 'number_set',
  );
  const untestedCoreIds = testableCore
    .map((i) => i.id)
    .filter((id) => {
      if (testedIds.has(id)) return false;
      const tl = spec.items.find((x) => x.id === id)?.tl;
      if (tl && testedTls.has(normTl(tl))) return false;
      return true;
    });
  // Pattern roots count as tested when any .ex is tested
  for (const p of spec.items.filter((i) => i.kind === 'pattern')) {
    if (![...testedIds].some((t) => t === p.id || t.startsWith(`${p.id}.`))) {
      untestedCoreIds.push(p.id);
    }
  }
  const essentialIds = new Set(
    spec.items
      .filter((i) => i.priority === 'essential')
      .map((i) => i.id),
  );
  const untestedEssentialIds = untestedCoreIds.filter((id) =>
    essentialIds.has(id),
  );

  const shippedPresets = pages.map((p) => p.preset ?? p.id);
  const pagesMatch =
    shippedPresets.length === spec.pages.length &&
    shippedPresets.every((p, i) => p === spec.pages[i]);

  return {
    day,
    version: lesson?.version ?? null,
    status: lesson?.status ?? null,
    spec_pages: spec.pages,
    shipped_pages: shippedPresets,
    pages_match_spec: pagesMatch,
    spec_questions_count: spec.questions?.count ?? null,
    shipped_questions: questions.length,
    questions_within_count:
      spec.questions?.count == null
        ? null
        : questions.length <= spec.questions.count,
    untested_core_ids: untestedCoreIds,
    untested_essential_ids: untestedEssentialIds,
    vocab_flow_steps: flowSteps,
    flow_order_check: {
      spec_flow: spec.flow,
      all_ok: flowCheck.length === 0 || flowCheck.every((r) => r.ok),
      entries: flowCheck,
    },
    questions_by_source: {
      core: grouped.core,
      real_world: grouped.real_world,
      number_set: grouped.number_set,
      pattern: grouped.pattern,
      other: grouped.other,
      counts: {
        core: grouped.core!.length,
        real_world: grouped.real_world!.length,
        number_set: grouped.number_set!.length,
        pattern: grouped.pattern!.length,
        other: grouped.other!.length,
      },
    },
    pattern_examples: {
      spec_examples_tl: specExamples,
      shipped_tl: shippedExamples,
    },
    recycle_as_cards: recycleAsCards,
    today_card_ids: todayCards,
    today_card_count: todayCards.length,
    core_item_ids: spec.items.map((i) => i.id),
  };
}

async function main() {
  const days = process.argv
    .slice(2)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n > 0);
  if (!days.length) {
    console.error('Usage: npx tsx scripts/v2/report-day-spec-cutover.ts 2 8 39');
    process.exit(1);
  }
  if (!mongoConfigured()) throw new Error('Mongo not configured');
  await connectMongo();

  const rows = [];
  for (const day of days) rows.push(await reportDay(day));

  console.log(JSON.stringify({ days: rows }, null, 2));
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
